/**
 * Main Content Script Entrypoint (ESM loaded via loader.js).
 * Boots either the full Split Problem Workspace on problem pages or
 * the LeetCode Site-Wide UI across all other Codeforces pages.
 */

import { extractContestTimer, extractUserHandle, parseCodeforcesProblem } from './parser.js';
import { getProblemState, getSettings, saveProblemState, saveSettings } from '../shared/storage.js';
import { classifyCodeforcesPage } from '../shared/routes.js';
import { createLeetifyWorkspace } from '../ui/workspace.js';
import { mountSiteNavbar } from '../ui/site_navbar.js';
import { enhanceStatusPage, runPageEnhancers } from '../ui/site_enhancer.js';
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

async function bootProblemWorkspace(urlInfo) {
  const stmtEl = document.querySelector('.problem-statement');
  if (!stmtEl || document.getElementById('leetify-root')) return;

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

  setInterval(() => {
    workspace.updateContestTimer(extractContestTimer(document));
  }, 1000);

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings?.newValue) {
        const next = changes.settings.newValue;
        settings = { ...settings, ...next };
        root.setAttribute('data-theme', settings.theme === 'light' ? 'light' : 'dark');
        applyMode(settings.enabled !== false);
      }
    });
  }
}

async function bootSiteUi(pageInfo) {
  if (document.getElementById('leetify-site-navbar')) return;

  let settings = await getSettings();
  const handle = extractUserHandle(document);
  const origin = window.location.origin;
  let enhancedOnce = false;

  const navbar = mountSiteNavbar({
    origin,
    activeNavId: pageInfo.navId,
    handle,
    theme: settings.theme || 'dark',
    contestTimer: extractContestTimer(document),
    onToggleTheme: async () => {
      const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
      settings = await saveSettings({ theme: nextTheme });
      applySiteTheme(nextTheme);
    },
    onSwitchToClassic: async () => {
      settings = await saveSettings({ enabled: false });
      applySiteMode(false);
    }
  });

  function applySiteTheme(theme) {
    if (theme === 'light') {
      document.body.setAttribute('data-leetify-theme', 'light');
    } else {
      document.body.removeAttribute('data-leetify-theme');
    }
    navbar.setTheme(theme);
  }

  function applySiteMode(enabled) {
    if (enabled) {
      document.body.classList.add('leetify-site-active');
      applySiteTheme(settings.theme || 'dark');
      if (!enhancedOnce) {
        enhancedOnce = true;
        runPageEnhancers(pageInfo, settings, document, {
          origin,
          handle,
          onFetchProblemsetData: async ({ handle: userHandle, forceRefresh }) => {
            const res = await sendBgMessage({
              type: 'FETCH_PROBLEMSET_DATA',
              handle: userHandle,
              forceRefresh
            });
            return { apiResult: res.apiResult, statusByKey: res.statusByKey || {} };
          }
        });
      }
      const pill = document.getElementById('leetify-restore-pill');
      if (pill) pill.style.display = 'none';
    } else {
      document.body.classList.remove('leetify-site-active', 'leetify-hide-tags');
      const pill = ensureRestorePill(async () => {
        settings = await saveSettings({ enabled: true });
        applySiteMode(true);
      });
      pill.style.display = 'inline-flex';
    }
  }

  applySiteMode(settings.enabled !== false);

  setInterval(() => {
    navbar.updateContestTimer(extractContestTimer(document));
  }, 1000);

  // Re-style live status updates and async MathJax blocks on non-problem pages
  const pageContent = document.getElementById('pageContent');
  if (pageContent) {
    let timer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (settings.enabled !== false) {
          if (pageInfo.type === 'status') enhanceStatusPage(document);
        }
      }, 150);
    });
    obs.observe(pageContent, { childList: true, subtree: true });
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings?.newValue) {
        const next = changes.settings.newValue;
        settings = { ...settings, ...next };
        applySiteMode(settings.enabled !== false);
      }
    });
  }
}

export async function bootLeetify() {
  if (!document.querySelector('#body, #pageContent')) {
    await new Promise((resolve) => {
      let elapsed = 0;
      const t = setInterval(() => {
        elapsed += 100;
        if (document.querySelector('#body, #pageContent') || elapsed >= 2500) {
          clearInterval(t);
          resolve();
        }
      }, 100);
    });
  }

  const pageInfo = classifyCodeforcesPage(window.location.href, document);
  if (pageInfo.type === 'skip') return;

  if (pageInfo.type === 'problem' && pageInfo.problemInfo) {
    await bootProblemWorkspace(pageInfo.problemInfo);
    return;
  }

  await bootSiteUi(pageInfo);
}
