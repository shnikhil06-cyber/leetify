/**
 * MV3 Background Service Worker:
 * Handles cross-origin code execution (Local Runner, Judge0 CE, Wandbox, Godbolt),
 * Browser JS offscreen sandbox orchestration, and Codeforces public API queries.
 */

import { getLanguageById } from '../shared/languages.js';
import {
  buildBatchedStdin,
  canBatchSliceCases,
  evaluateRunResults,
  prepareStdinForCase,
  sliceBatchedStdout
} from '../shared/runner_utils.js';

const CACHE_TTL_MS = 60 * 60 * 1000;
let judge0LangCache = { at: 0, list: null };
let wandboxLangCache = { at: 0, list: null };

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str || '');
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function decodeBase64Utf8(b64) {
  if (!b64) return '';
  try {
    const binary = atob(b64.replace(/\s+/g, ''));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return b64;
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON body
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function checkLocalRunnerHealth(baseUrl = 'http://127.0.0.1:27121') {
  try {
    const res = await fetchJsonWithTimeout(`${baseUrl.replace(/\/+$/, '')}/health`, {}, 350);
    if (res.ok && res.json && res.json.ok) {
      return { connected: true, compilers: res.json.compilers || {} };
    }
  } catch {
    // not running
  }
  return { connected: false, compilers: {} };
}

async function runViaLocalRunner({ baseUrl, languageId, code, cases, prependTestCount }) {
  const cleanBase = (baseUrl || 'http://127.0.0.1:27121').replace(/\/+$/, '');
  const lang = getLanguageById(languageId);
  const stdins = cases.map((c) =>
    prepareStdinForCase(c.input, {
      hasTestCountHeader: c.hasTestCountHeader,
      prependTestCount
    })
  );

  const res = await fetchJsonWithTimeout(
    `${cleanBase}/run`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: lang.localLang,
        code,
        inputs: stdins
      })
    },
    30000
  );

  if (!res.ok || !res.json || !res.json.ok) {
    throw new Error(res.json?.error || `Local runner returned HTTP ${res.status}`);
  }

  return evaluateRunResults(cases, res.json.results || [], 'Local Runner');
}

async function ensureOffscreenDocument() {
  if (!chrome.offscreen) {
    throw new Error('Offscreen API unavailable in this browser.');
  }
  if (typeof chrome.runtime.getContexts === 'function') {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT']
    });
    if (contexts.length > 0) return;
  }
  try {
    await chrome.offscreen.createDocument({
      url: 'src/offscreen/offscreen.html',
      reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING],
      justification: 'Execute JavaScript solutions safely inside a sandboxed iframe.'
    });
  } catch (err) {
    if (!String(err?.message || '').includes('Only a single offscreen')) {
      throw err;
    }
  }
}

async function runJsSingleInSandbox(code, stdin) {
  await ensureOffscreenDocument();
  const resp = await chrome.runtime.sendMessage({
    target: 'offscreen',
    type: 'EXEC_JS',
    code,
    stdin
  });
  if (!resp || !resp.ok) {
    throw new Error(resp?.error || 'JS Sandbox execution failed');
  }
  return resp.result;
}

async function runViaBrowserJs({ code, cases, prependTestCount }) {
  const results = [];
  for (const c of cases) {
    const stdin = prepareStdinForCase(c.input, {
      hasTestCountHeader: c.hasTestCountHeader,
      prependTestCount
    });
    results.push(await runJsSingleInSandbox(code, stdin));
  }
  return evaluateRunResults(cases, results, 'Browser JS Sandbox');
}

async function resolveJudge0LanguageId(lang) {
  if (Date.now() - judge0LangCache.at > CACHE_TTL_MS || !judge0LangCache.list) {
    try {
      const res = await fetchJsonWithTimeout('https://ce.judge0.com/languages', {}, 6000);
      if (res.ok && Array.isArray(res.json)) {
        judge0LangCache = { at: Date.now(), list: res.json };
      }
    } catch {
      // use fallback
    }
  }

  if (Array.isArray(judge0LangCache.list)) {
    for (const pat of lang.judge0Match) {
      const matches = judge0LangCache.list.filter((item) => pat.test(item.name));
      if (matches.length > 0) {
        // Prefer highest id (newest compiler version)
        matches.sort((a, b) => b.id - a.id);
        return matches[0].id;
      }
    }
  }
  return lang.judge0FallbackId;
}

async function runSingleJudge0(judge0LangId, code, stdin) {
  const res = await fetchJsonWithTimeout(
    'https://ce.judge0.com/submissions?base64_encoded=true&wait=true',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language_id: judge0LangId,
        source_code: encodeBase64Utf8(code),
        stdin: encodeBase64Utf8(stdin)
      })
    },
    20000
  );

  if (!res.ok || !res.json) {
    throw new Error(`Judge0 CE HTTP ${res.status}: ${res.text?.slice(0, 200)}`);
  }

  const data = res.json;
  const statusId = data.status?.id;
  const stdout = decodeBase64Utf8(data.stdout);
  const stderr = decodeBase64Utf8(data.stderr);
  const compileOutput = decodeBase64Utf8(data.compile_output);
  const timeMs = data.time ? Math.round(parseFloat(data.time) * 1000) : null;
  const memoryKb = data.memory ?? null;

  if (statusId === 6) {
    return { status: 'CE', compileError: compileOutput || data.message || 'Compilation Error', stdout, stderr, timeMs, memoryKb };
  }
  if (statusId === 5) {
    return { status: 'TLE', stdout, stderr: stderr || 'Time Limit Exceeded', timeMs, memoryKb };
  }
  if (statusId && statusId >= 7) {
    return { status: 'RTE', stdout, stderr: stderr || data.message || data.status?.description || 'Runtime Error', timeMs, memoryKb };
  }
  return { status: 'OK', stdout, stderr, timeMs, memoryKb, exitCode: 0 };
}

async function resolveWandboxCompiler(lang) {
  if (Date.now() - wandboxLangCache.at > CACHE_TTL_MS || !wandboxLangCache.list) {
    try {
      const res = await fetchJsonWithTimeout('https://wandbox.org/api/list.json', {}, 6000);
      if (res.ok && Array.isArray(res.json)) {
        wandboxLangCache = { at: Date.now(), list: res.json };
      }
    } catch {
      // use fallback
    }
  }
  if (Array.isArray(wandboxLangCache.list)) {
    for (const pat of lang.wandboxMatch) {
      const match = wandboxLangCache.list.find((item) => pat.test(item.name));
      if (match) return match.name;
    }
  }
  return lang.wandboxFallback;
}

async function runSingleWandbox(compiler, options, langId, code, stdin) {
  const finalCode =
    langId === 'java' ? code.replace(/\bpublic\s+class\s+Main\b/, 'class Main') : code;
  const payload = { compiler, code: finalCode, stdin };
  if (options) payload.options = options;

  const res = await fetchJsonWithTimeout(
    'https://wandbox.org/api/compile.json',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    },
    20000
  );

  if (!res.ok || !res.json) {
    throw new Error(`Wandbox HTTP ${res.status}`);
  }

  const d = res.json;
  if (d.compiler_error && (!d.program_output && d.status !== '0')) {
    return { status: 'CE', compileError: d.compiler_error || d.compiler_message, stdout: '', stderr: '' };
  }
  if (d.signal) {
    return {
      status: /XCPU|KILL/i.test(d.signal) ? 'TLE' : 'RTE',
      stdout: d.program_output || '',
      stderr: d.program_error || `Terminated by signal ${d.signal}`
    };
  }
  if (d.status && String(d.status) !== '0') {
    return {
      status: 'RTE',
      stdout: d.program_output || '',
      stderr: d.program_error || `Exited with status ${d.status}`,
      exitCode: Number(d.status)
    };
  }
  return {
    status: 'OK',
    stdout: d.program_output || '',
    stderr: d.program_error || '',
    exitCode: 0
  };
}

async function runSingleGodbolt(lang, code, stdin) {
  const res = await fetchJsonWithTimeout(
    `https://godbolt.org/api/compiler/${encodeURIComponent(lang.godboltId)}/compile`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        source: code,
        lang: lang.godboltLang,
        options: {
          userArguments: lang.godboltOptions || '',
          compilerOptions: { executorRequest: true },
          executeParameters: { args: [], stdin }
        }
      })
    },
    20000
  );

  if (!res.ok || !res.json) {
    throw new Error(`Godbolt HTTP ${res.status}`);
  }

  const d = res.json;
  const buildErr = (d.buildResult?.stderr || []).map((x) => x.text).join('\n');
  if (d.buildResult && d.buildResult.code !== 0) {
    return { status: 'CE', compileError: buildErr || 'Compilation failed', stdout: '', stderr: '' };
  }
  const stdout = (d.stdout || []).map((x) => x.text).join('\n');
  const stderr = (d.stderr || []).map((x) => x.text).join('\n');
  const timeMs = d.execTime ? Math.round(Number(d.execTime)) : null;

  if (d.code !== 0) {
    return { status: 'RTE', stdout, stderr: stderr || `Exited with code ${d.code}`, timeMs, exitCode: d.code };
  }
  return { status: 'OK', stdout, stderr, timeMs, exitCode: 0 };
}

/**
 * Executes test cases against a remote single-stdin runner (supports smart batching
 * when `cases.length > 3` and every case belongs to a `t`-headed split sample).
 */
async function executeWithSingleStdinRunner({
  runnerLabel,
  runSingle,
  cases,
  prependTestCount,
  batchRemoteMultiCases
}) {
  if (batchRemoteMultiCases && cases.length > 3 && canBatchSliceCases(cases)) {
    const batchedStdin = buildBatchedStdin(cases);
    const singleRes = await runSingle(batchedStdin);
    if (singleRes.status !== 'OK') {
      return evaluateRunResults(cases, cases.map(() => singleRes), `${runnerLabel} (Batched)`);
    }
    const sliced = sliceBatchedStdout(singleRes.stdout, cases);
    if (sliced.sliced) {
      const expanded = sliced.perCaseOutputs.map((out, i) => ({
        status: 'OK',
        stdout: out,
        stderr: i === 0 ? singleRes.stderr : '',
        timeMs: i === 0 ? singleRes.timeMs : null,
        memoryKb: i === 0 ? singleRes.memoryKb : null,
        exitCode: 0
      }));
      return evaluateRunResults(cases, expanded, `${runnerLabel} (Batched)`);
    }
    // Line count mismatch in batch: fall through to isolated per-case execution for exact diagnostics!
  }

  // Parallel isolated runs (up to concurrency 3)
  const results = new Array(cases.length);
  let cursor = 0;
  const workerCount = Math.min(3, cases.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < cases.length) {
        const idx = cursor++;
        const stdin = prepareStdinForCase(cases[idx].input, {
          hasTestCountHeader: cases[idx].hasTestCountHeader,
          prependTestCount
        });
        results[idx] = await runSingle(stdin);
      }
    })
  );

  return evaluateRunResults(cases, results, runnerLabel);
}

async function handleRunCases(msg) {
  const {
    code,
    languageId,
    cases,
    runnerMode = 'auto',
    localRunnerUrl = 'http://127.0.0.1:27121',
    prependTestCount = true,
    batchRemoteMultiCases = true
  } = msg;

  const lang = getLanguageById(languageId);
  const errors = [];

  if (runnerMode === 'local' || runnerMode === 'auto') {
    const health = await checkLocalRunnerHealth(localRunnerUrl);
    if (health.connected) {
      try {
        return await runViaLocalRunner({
          baseUrl: localRunnerUrl,
          languageId,
          code,
          cases,
          prependTestCount
        });
      } catch (err) {
        if (runnerMode === 'local') throw err;
        errors.push(`Local Runner: ${err.message}`);
      }
    } else if (runnerMode === 'local') {
      throw new Error(`Local Runner is not reachable at ${localRunnerUrl}. Start runner/leetify_runner.py or switch runner in Settings.`);
    }
  }

  if (
    (runnerMode === 'browser_js' || runnerMode === 'auto') &&
    languageId === 'javascript'
  ) {
    try {
      return await runViaBrowserJs({ code, cases, prependTestCount });
    } catch (err) {
      if (runnerMode === 'browser_js') throw err;
      errors.push(`Browser JS: ${err.message}`);
    }
  } else if (runnerMode === 'browser_js') {
    throw new Error('Browser JS sandbox only supports JavaScript.');
  }

  const remoteOrder =
    runnerMode === 'judge0'
      ? ['judge0']
      : runnerMode === 'wandbox'
        ? ['wandbox']
        : runnerMode === 'godbolt'
          ? ['godbolt']
          : ['judge0', 'wandbox', 'godbolt'];

  for (const provider of remoteOrder) {
    try {
      if (provider === 'judge0') {
        const jLangId = await resolveJudge0LanguageId(lang);
        return await executeWithSingleStdinRunner({
          runnerLabel: 'Judge0 CE',
          runSingle: (stdin) => runSingleJudge0(jLangId, code, stdin),
          cases,
          prependTestCount,
          batchRemoteMultiCases
        });
      }
      if (provider === 'wandbox') {
        const compiler = await resolveWandboxCompiler(lang);
        return await executeWithSingleStdinRunner({
          runnerLabel: 'Wandbox',
          runSingle: (stdin) => runSingleWandbox(compiler, lang.wandboxOptions, lang.id, code, stdin),
          cases,
          prependTestCount,
          batchRemoteMultiCases
        });
      }
      if (provider === 'godbolt') {
        return await executeWithSingleStdinRunner({
          runnerLabel: 'Compiler Explorer',
          runSingle: (stdin) => runSingleGodbolt(lang, code, stdin),
          cases,
          prependTestCount,
          batchRemoteMultiCases
        });
      }
    } catch (err) {
      errors.push(`${provider}: ${err.message}`);
    }
  }

  throw new Error(`All code runners failed (${errors.join(' | ')})`);
}

const PROBLEMSET_CACHE_TTL_MS = 30 * 60 * 1000;
const USER_STATUS_CACHE_TTL_MS = 2 * 60 * 1000;
let problemsetMemCache = { at: 0, result: null };
let userStatusMemCache = { handle: '', at: 0, statusByKey: {} };

async function fetchProblemsetProblemsCached(forceRefresh = false) {
  if (!forceRefresh && problemsetMemCache.result && Date.now() - problemsetMemCache.at < PROBLEMSET_CACHE_TTL_MS) {
    return { result: problemsetMemCache.result, fetchedAt: problemsetMemCache.at };
  }

  if (!forceRefresh && typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const stored = await chrome.storage.local.get(['cfProblemsetCache']);
      const cached = stored.cfProblemsetCache;
      if (cached && cached.result && Date.now() - cached.at < PROBLEMSET_CACHE_TTL_MS) {
        problemsetMemCache = { at: cached.at, result: cached.result };
        return { result: cached.result, fetchedAt: cached.at };
      }
    } catch {
      // ignore storage read errors
    }
  }

  const res = await fetchJsonWithTimeout('https://codeforces.com/api/problemset.problems', {}, 20000);
  if (!res.ok || !res.json || res.json.status !== 'OK') {
    throw new Error(res.json?.comment || `Codeforces problemset API HTTP ${res.status}`);
  }

  const now = Date.now();
  problemsetMemCache = { at: now, result: res.json.result };
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      await chrome.storage.local.set({ cfProblemsetCache: { at: now, result: res.json.result } });
    } catch {
      // ignore storage quota errors; in-memory cache still works
    }
  }
  return { result: res.json.result, fetchedAt: now };
}

async function fetchUserProblemStatusMap(handle, forceRefresh = false) {
  if (!handle) return {};
  if (
    !forceRefresh &&
    userStatusMemCache.handle === handle &&
    Date.now() - userStatusMemCache.at < USER_STATUS_CACHE_TTL_MS
  ) {
    return userStatusMemCache.statusByKey;
  }

  const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=5000`;
  const res = await fetchJsonWithTimeout(url, {}, 18000);
  if (!res.ok || !res.json || res.json.status !== 'OK') {
    throw new Error(res.json?.comment || `Codeforces user.status HTTP ${res.status}`);
  }

  const statusByKey = {};
  for (const sub of res.json.result || []) {
    const p = sub.problem;
    if (!p?.contestId || !p?.index) continue;
    const key = `${p.contestId}${String(p.index).toUpperCase()}`;
    if (sub.verdict === 'OK') {
      statusByKey[key] = 'solved';
    } else if (statusByKey[key] !== 'solved') {
      statusByKey[key] = 'attempted';
    }
  }

  userStatusMemCache = { handle, at: Date.now(), statusByKey };
  return statusByKey;
}

async function fetchProblemsetData({ handle, forceRefresh = false }) {
  const [{ result: apiResult, fetchedAt }, statusByKey] = await Promise.all([
    fetchProblemsetProblemsCached(forceRefresh),
    handle ? fetchUserProblemStatusMap(handle, forceRefresh).catch(() => ({})) : Promise.resolve({})
  ]);
  return { apiResult, statusByKey, fetchedAt };
}

async function fetchUserSubmissions({ handle, contestId, problemIndex }) {
  if (!handle) return [];
  const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=150`;
  const res = await fetchJsonWithTimeout(url, {}, 12000);
  if (!res.ok || !res.json || res.json.status !== 'OK') {
    throw new Error(res.json?.comment || `Codeforces API HTTP ${res.status}`);
  }

  const cId = Number(contestId);
  const idx = String(problemIndex).toUpperCase();
  return res.json.result
    .filter((sub) => Number(sub.contestId) === cId && String(sub.problem?.index).toUpperCase() === idx)
    .slice(0, 30);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return false;

  (async () => {
    switch (msg.type) {
      case 'CHECK_LOCAL_RUNNER': {
        const health = await checkLocalRunnerHealth(msg.localRunnerUrl);
        sendResponse({ ok: true, ...health });
        break;
      }
      case 'RUN_CASES': {
        const summary = await handleRunCases(msg);
        sendResponse({ ok: true, summary });
        break;
      }
      case 'FETCH_SUBMISSIONS': {
        const submissions = await fetchUserSubmissions(msg);
        sendResponse({ ok: true, submissions });
        break;
      }
      case 'FETCH_PROBLEMSET_DATA': {
        const data = await fetchProblemsetData(msg);
        sendResponse({ ok: true, ...data });
        break;
      }
      default:
        sendResponse({ ok: false, error: `Unknown message type: ${msg.type}` });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });

  return true;
});
