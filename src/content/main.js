/**
 * Main Content Script Entrypoint (ESM loaded via loader.js).
 */

import { extractContestTimer, parseCodeforcesProblem, parseProblemUrl } from './parser.js';
import { getProblemState, getSettings, saveProblemState, saveSettings } from '../shared/storage.js';
import { createLeetifyWorkspace } from '../ui/workspace.js';
import { runViaCodeforcesCustomTest, submitSolutionToCodeforces } from './submitter.js';

function sendBgMessage(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp || !resp.ok) {
        reject(new Error(resp?.error || 'Background request failed'));
        return;
      }
      resolve(resp);
    });
  });
}

function ensureRestorePill(onEnable) {
  let pill = document.getElementById('leetify-restore-pill');
  if (pill) return pill;
  pill = document.createElement('button');
  pill.id = 'leetify-restore-pill';
  pill.type = 'button';
  pill.innerHTML = `<span class="lf-dot"></span><span>Leetify UI</span>`;
  pill.addEventListener('click', onEnable);
  document.body.appendChild(pill);
  return pill;
}

function hasPendingMathJax(stmtEl) {
  const rawText = stmtEl.textContent || '';
  if (rawText.includes('$$$')) return true;

  const mathMsg = document.getElementById('MathJax_Message');
  if (mathMsg && mathMsg.textContent.trim() !== '') return true;

  const texScripts = stmtEl.querySelectorAll('script[type^="math/tex"]');
  if (texScripts.length > 0) {
    const renderedCount = stmtEl.querySelectorAll('.MathJax, .MathJax_Display, .mjx-chtml').length;
    if (renderedCount < texScripts.length) return true;
  }

  return false;
}

function waitForMathJaxIfPresent(stmtEl) {
  return new Promise((resolve) => {
    if (!hasPendingMathJax(stmtEl)) {
      resolve();
      return;
    }

    let elapsed = 0;
    const interval = setInterval(() => {
      elapsed += 100;
      if (!hasPendingMathJax(stmtEl) || elapsed >= 3000) {
        clearInterval(interval);
        resolve();
      }
    }, 100);
  });
}

export async function bootLeetify() {
  const urlInfo = parseProblemUrl(window.location.href);
  if (!urlInfo) return;

  const stmtEl = document.querySelector('.problem-statement');
  if (!stmtEl) return;

  if (document.getElementById('leetify-root')) return;

  await waitForMathJaxIfPresent(stmtEl);

  let problem = parseCodeforcesProblem(document, window.location.href);
  if (!problem) return;

  let settings = await getSettings();
  const problemState = await getProblemState(urlInfo.problemKey);

  const root = document.createElement('div');
  root.id = 'leetify-root';
  document.body.appendChild(root);

  let workspace = null;

  function applyMode(enabled) {
    if (enabled) {
      document.body.classList.add('leetify-active');
      root.style.display = 'flex';
      const pill = document.getElementById('leetify-restore-pill');
      if (pill) pill.style.display = 'none';
    } else {
      document.body.classList.remove('leetify-active');
      root.style.display = 'none';
      const pill = ensureRestorePill(async () => {
        settings = await saveSettings({ enabled: true });
        applyMode(true);
      });
      pill.style.display = 'inline-flex';
    }
  }

  workspace = createLeetifyWorkspace({
    root,
    problem,
    initialSettings: settings,
    initialProblemState: problemState,
    onSaveSettings: async (patch) => {
      settings = await saveSettings(patch);
      return settings;
    },
    onSaveProblemState: async (key, patch) => {
      await saveProblemState(key, patch);
    },
    onCheckLocalRunner: async (localRunnerUrl) => {
      try {
        const res = await sendBgMessage({ type: 'CHECK_LOCAL_RUNNER', localRunnerUrl });
        return { connected: Boolean(res.connected), compilers: res.compilers || {} };
      } catch {
        return { connected: false, compilers: {} };
      }
    },
    onRunCases: async ({ code, languageId, cases, settings: curSettings }) => {
      if (curSettings.runnerMode === 'cf_customtest') {
        return runViaCodeforcesCustomTest({
          code,
          languageId,
          cases,
          problem,
          prependTestCount: curSettings.prependTestCountOnSingleRun,
          batchRemoteMultiCases: curSettings.batchRemoteMultiCases
        });
      }

      try {
        const res = await sendBgMessage({
          type: 'RUN_CASES',
          code,
          languageId,
          cases,
          runnerMode: curSettings.runnerMode,
          localRunnerUrl: curSettings.localRunnerUrl,
          prependTestCount: curSettings.prependTestCountOnSingleRun,
          batchRemoteMultiCases: curSettings.batchRemoteMultiCases
        });
        return res.summary;
      } catch (err) {
        // In auto mode, if all external runners failed and the user is logged into CF, try CF Custom Test
        if (curSettings.runnerMode === 'auto' && problem.handle) {
          return runViaCodeforcesCustomTest({
            code,
            languageId,
            cases,
            problem,
            prependTestCount: curSettings.prependTestCountOnSingleRun,
            batchRemoteMultiCases: curSettings.batchRemoteMultiCases
          });
        }
        throw err;
      }
    },
    onSubmitCode: async ({ code, languageId, tabSize }) => {
      return submitSolutionToCodeforces({ code, languageId, problem, tabSize });
    },
    onFetchSubmissions: async ({ handle, contestId, problemIndex }) => {
      const res = await sendBgMessage({
        type: 'FETCH_SUBMISSIONS',
        handle,
        contestId,
        problemIndex
      });
      return res.submissions || [];
    },
    onSwitchToClassic: async () => {
      settings = await saveSettings({ enabled: false });
      applyMode(false);
    }
  });

  applyMode(settings.enabled !== false);

  // Sync if MathJax finishes updating the original .problem-statement asynchronously
  let refreshTimer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      const updated = parseCodeforcesProblem(document, window.location.href);
      if (updated) {
        problem = updated;
        workspace.refreshStatement(updated);
      }
      if (!hasPendingMathJax(stmtEl)) {
        observer.disconnect();
      }
    }, 150);
  });
  observer.observe(stmtEl, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 15000);

  // Keep contest remaining countdown synced live from Codeforces' sidebar timer
  setInterval(() => {
    workspace.updateContestTimer(extractContestTimer(document));
  }, 1000);

  // Listen for popup toggles / theme updates
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings?.newValue) {
      const next = changes.settings.newValue;
      settings = { ...settings, ...next };
      root.setAttribute('data-theme', settings.theme === 'light' ? 'light' : 'dark');
      applyMode(settings.enabled !== false);
    }
  });
}
