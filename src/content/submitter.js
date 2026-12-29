/**
 * Same-origin Codeforces Custom Test runner & Solution Submitter.
 * Runs in the content script context so it shares the user's logged-in CF session.
 */

import { resolveCodeforcesProgramTypeId } from '../shared/languages.js';
import {
  buildBatchedStdin,
  canBatchSliceCases,
  evaluateRunResults,
  sliceBatchedStdout,
  prepareStdinForCase
} from '../shared/runner_utils.js';

let cachedCustomTestMeta = null;

function parseHtml(html) {
  return new DOMParser().parseFromString(html, 'text/html');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchCustomTestMeta(customTestUrl) {
  if (cachedCustomTestMeta && Date.now() - cachedCustomTestMeta.at < 10 * 60 * 1000) {
    return cachedCustomTestMeta;
  }

  const res = await fetch(customTestUrl, { credentials: 'include' });
  const html = await res.text();
  const doc = parseHtml(html);

  const csrfToken =
    doc.querySelector('meta[name="X-Csrf-Token"]')?.getAttribute('content') ||
    doc.querySelector('.csrf-token[data-csrf]')?.getAttribute('data-csrf') ||
    doc.querySelector('input[name="csrf_token"]')?.value ||
    '';

  const compilers = [];
  doc.querySelectorAll('select[name="programTypeId"] option').forEach((opt) => {
    compilers.push({ value: opt.value, label: opt.textContent.replace(/\s+/g, ' ').trim() });
  });

  if (compilers.length === 0) {
    throw new Error('Codeforces Custom Invocation requires being logged into Codeforces.');
  }

  cachedCustomTestMeta = { at: Date.now(), csrfToken, compilers };
  return cachedCustomTestMeta;
}

function parseStat(stat = '') {
  const timeMatch = stat.match(/(\d+)\s*ms/i);
  const memMatch = stat.match(/(\d+)\s*KB/i);
  return {
    timeMs: timeMatch ? Number(timeMatch[1]) : null,
    memoryKb: memMatch ? Number(memMatch[1]) : null
  };
}

async function runSingleCfCustomTest({ code, programTypeId, stdin, csrfToken, origin }) {
  const body = new URLSearchParams({
    action: 'submitSourceCode',
    csrf_token: csrfToken,
    sourceCode: code,
    programTypeId: String(programTypeId),
    input: stdin
  });

  const submitRes = await fetch(`${origin}/data/customtest`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: body.toString()
  });

  if (!submitRes.ok) {
    throw new Error(`Codeforces customtest HTTP ${submitRes.status}`);
  }

  const submitJson = await submitRes.json();
  if (submitJson.error) {
    throw new Error(submitJson.error);
  }

  const submitId = submitJson.customTestSubmitId;
  if (!submitId) {
    throw new Error('Codeforces did not return customTestSubmitId (check login or rate limit).');
  }

  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(attempt === 0 ? 500 : 650);
    const pollBody = new URLSearchParams({
      action: 'getVerdict',
      customTestSubmitId: String(submitId),
      csrf_token: csrfToken
    });
    const pollRes = await fetch(`${origin}/data/customtest`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: pollBody.toString()
    });
    if (!pollRes.ok) continue;
    const data = await pollRes.json();

    if (data.interval === false || (data.verdict && !/queue|running|testing/i.test(data.verdict))) {
      const { timeMs, memoryKb } = parseStat(data.stat || '');
      const verdict = String(data.verdict || '');
      if (/COMPILATION_ERROR/i.test(verdict)) {
        return { status: 'CE', compileError: data.output || verdict, stdout: '', stderr: '', timeMs, memoryKb };
      }
      if (/TIME_LIMIT/i.test(verdict)) {
        return { status: 'TLE', stdout: data.output || '', stderr: verdict, timeMs, memoryKb };
      }
      if (/RUNTIME_ERROR|MEMORY_LIMIT|CRASH/i.test(verdict)) {
        return { status: 'RTE', stdout: data.output || '', stderr: verdict, timeMs, memoryKb };
      }
      return {
        status: 'OK',
        stdout: data.output || '',
        stderr: '',
        timeMs,
        memoryKb,
        exitCode: 0
      };
    }
  }

  throw new Error('Timed out waiting for Codeforces Custom Invocation.');
}

export async function runViaCodeforcesCustomTest({
  code,
  languageId,
  cases,
  problem,
  prependTestCount = true,
  batchRemoteMultiCases = true
}) {
  const origin = new URL(problem.urlInfo.customTestUrl).origin;
  const meta = await fetchCustomTestMeta(problem.urlInfo.customTestUrl);
  const csrfToken = problem.csrfToken || meta.csrfToken;
  const programTypeId = resolveCodeforcesProgramTypeId(languageId, meta.compilers);

  if (batchRemoteMultiCases && cases.length > 1 && canBatchSliceCases(cases)) {
    const batchedStdin = buildBatchedStdin(cases);
    const singleRes = await runSingleCfCustomTest({
      code,
      programTypeId,
      stdin: batchedStdin,
      csrfToken,
      origin
    });
    if (singleRes.status !== 'OK') {
      return evaluateRunResults(cases, cases.map(() => singleRes), 'Codeforces Custom Test (Batched)');
    }
    const sliced = sliceBatchedStdout(singleRes.stdout, cases);
    if (sliced.sliced) {
      const expanded = sliced.perCaseOutputs.map((out, i) => ({
        status: 'OK',
        stdout: out,
        stderr: '',
        timeMs: i === 0 ? singleRes.timeMs : null,
        memoryKb: i === 0 ? singleRes.memoryKb : null,
        exitCode: 0
      }));
      return evaluateRunResults(cases, expanded, 'Codeforces Custom Test (Batched)');
    }
  }

  const results = [];
  for (const c of cases) {
    const stdin = prepareStdinForCase(c.input, {
      hasTestCountHeader: c.hasTestCountHeader,
      prependTestCount
    });
    results.push(
      await runSingleCfCustomTest({
        code,
        programTypeId,
        stdin,
        csrfToken,
        origin
      })
    );
  }
  return evaluateRunResults(cases, results, 'Codeforces Custom Test');
}

/**
 * Submits code directly to Codeforces using the user's authenticated browser session.
 */
export async function submitSolutionToCodeforces({ code, languageId, problem, tabSize = 4 }) {
  const submitUrl = problem.urlInfo.submitUrl;
  const formRes = await fetch(submitUrl, { credentials: 'include' });
  const formHtml = await formRes.text();
  const doc = parseHtml(formHtml);

  const form = doc.querySelector('form.submit-form');
  if (!form) {
    const redirectedLogin = /\/enter/i.test(formRes.url) || doc.querySelector('#enterForm');
    if (redirectedLogin) {
      throw new Error('NOT_LOGGED_IN');
    }
    throw new Error('Could not find Codeforces submit form (Cloudflare or contest registration check may be required).');
  }

  const compilers = [];
  form.querySelectorAll('select[name="programTypeId"] option').forEach((opt) => {
    compilers.push({ value: opt.value, label: opt.textContent.replace(/\s+/g, ' ').trim() });
  });
  const programTypeId = resolveCodeforcesProgramTypeId(languageId, compilers);

  const payload = new URLSearchParams();
  form.querySelectorAll('input[name], select[name]').forEach((field) => {
    const name = field.getAttribute('name');
    if (!name || name === 'source' || name === 'sourceFile') return;
    if (field.type === 'checkbox' && !field.checked) return;
    if (field.type === 'radio' && !field.checked) return;
    payload.set(name, field.value || '');
  });

  const csrfToken =
    payload.get('csrf_token') ||
    doc.querySelector('meta[name="X-Csrf-Token"]')?.getAttribute('content') ||
    problem.csrfToken ||
    '';

  if (csrfToken) payload.set('csrf_token', csrfToken);
  payload.set('action', 'submitSolutionForm');
  payload.set('programTypeId', programTypeId);
  payload.set('source', code);
  payload.set('tabSize', String(tabSize));

  if (problem.urlInfo.scope === 'problemset') {
    payload.set('submittedProblemCode', `${problem.urlInfo.contestId}${problem.urlInfo.problemIndex}`);
  } else {
    payload.set('submittedProblemIndex', problem.urlInfo.problemIndex);
  }

  // Carry over anti-bot tokens from page localStorage/globals if available
  try {
    const ftaa = window.localStorage?.getItem('ftaa') || '';
    const bfaa = window.localStorage?.getItem('bfaa') || '';
    if (ftaa && !payload.get('ftaa')) payload.set('ftaa', ftaa);
    if (bfaa && !payload.get('bfaa')) payload.set('bfaa', bfaa);
  } catch {
    // ignore
  }

  const actionPath = form.getAttribute('action') || submitUrl;
  const targetUrl = new URL(actionPath, submitUrl).href;
  const postUrl = csrfToken ? `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}csrf_token=${encodeURIComponent(csrfToken)}` : targetUrl;

  const postRes = await fetch(postUrl, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: payload.toString(),
    redirect: 'follow'
  });

  const resultHtml = await postRes.text();
  const resultDoc = parseHtml(resultHtml);

  const errorEls = resultDoc.querySelectorAll('.error');
  const errors = [...errorEls]
    .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (errors.length > 0) {
    throw new Error(errors.join(' | '));
  }

  // Extract latest submission ID from status table if present
  const firstRow = resultDoc.querySelector('table.status-frame-datatable tr[data-submission-id]');
  const submissionId = firstRow ? Number(firstRow.getAttribute('data-submission-id')) : null;

  return {
    ok: true,
    submissionId,
    statusPageUrl: postRes.url || problem.urlInfo.statusUrl
  };
}
