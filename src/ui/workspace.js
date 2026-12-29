/**
 * Renders and manages the full LeetCode-style split workspace inside #leetify-root.
 */

import { getDefaultTemplate, isLegacyDefaultTemplate, LANGUAGES } from '../shared/languages.js';
import { escapeHtml } from './syntax.js';
import { createCodeEditor } from './editor.js';

function getDifficultyMeta(rating) {
  if (!rating) return { label: 'Unrated', cls: '' };
  if (rating <= 1200) return { label: `*${rating} · Easy`, cls: 'lf-diff-easy' };
  if (rating <= 1800) return { label: `*${rating} · Medium`, cls: 'lf-diff-medium' };
  return { label: `*${rating} · Hard`, cls: 'lf-diff-hard' };
}

function cloneCases(cases) {
  return cases.map((c) => ({ ...c }));
}

function measureVisibleMathBounds(el) {
  let minLeft = Infinity;
  let maxRight = -Infinity;
  let minTop = Infinity;
  let maxBottom = -Infinity;

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let textNode;
  while ((textNode = walker.nextNode())) {
    if (!textNode.nodeValue || !textNode.nodeValue.trim()) continue;
    const parentEl = textNode.parentElement;
    if (!parentEl || parentEl.closest('.MJX_Assistive_MathML, mjx-assistive-mml, .MathJax_Preview, script')) {
      continue;
    }
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      minLeft = Math.min(minLeft, rect.left);
      maxRight = Math.max(maxRight, rect.right);
      minTop = Math.min(minTop, rect.top);
      maxBottom = Math.max(maxBottom, rect.bottom);
    }
  }

  // Also inspect SVG / element leaves (for MathJax SVG or border rules like fractions)
  el.querySelectorAll('svg, .mjx-line, [style*="border"]').forEach((child) => {
    if (child.closest('.MJX_Assistive_MathML, mjx-assistive-mml, .MathJax_Preview')) return;
    const rect = child.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      minLeft = Math.min(minLeft, rect.left);
      maxRight = Math.max(maxRight, rect.right);
      minTop = Math.min(minTop, rect.top);
      maxBottom = Math.max(maxBottom, rect.bottom);
    }
  });

  if (!Number.isFinite(minLeft) || !Number.isFinite(maxRight)) return null;
  return { minLeft, maxRight, minTop, maxBottom, width: maxRight - minLeft, height: maxBottom - minTop };
}

/**
 * Prevents MathJax 2/3 inline equations from collapsing to 0px and overlapping
 * following problem statement text.
 */
export function repairMathLayout(container) {
  if (!container) return;
  const inlineMath = container.querySelectorAll(
    '.lf-statement-content .MathJax:not(.MathJax_Display .MathJax), .lf-statement-content .mjx-chtml:not(.MJXc-display .mjx-chtml), .lf-statement-content mjx-container:not([display="true"])'
  );
  for (const el of inlineMath) {
    el.style.display = '';
    el.style.minWidth = '';
    el.style.marginRight = '';
    el.style.marginLeft = '';

    const bounds = measureVisibleMathBounds(el);
    if (!bounds || bounds.width <= 0) continue;

    const elRect = el.getBoundingClientRect();
    if (elRect.width < bounds.width - 1 || bounds.maxRight > elRect.right + 1 || bounds.minLeft < elRect.left - 1) {
      el.style.display = 'inline-block';
      el.style.minWidth = `${Math.ceil(bounds.width + 2)}px`;
      const afterRect = el.getBoundingClientRect();
      const afterBounds = measureVisibleMathBounds(el);
      if (afterBounds) {
        if (afterBounds.maxRight > afterRect.right + 1) {
          el.style.marginRight = `${Math.ceil(afterBounds.maxRight - afterRect.right + 2)}px`;
        }
        if (afterBounds.minLeft < afterRect.left - 1) {
          el.style.marginLeft = `${Math.ceil(afterRect.left - afterBounds.minLeft + 1)}px`;
        }
      }
    }
  }

  const displayMath = container.querySelectorAll(
    '.lf-statement-content .MathJax_Display, .lf-statement-content .MJXc-display, .lf-statement-content mjx-container[display="true"]'
  );
  for (const el of displayMath) {
    el.style.minHeight = '';
    const bounds = measureVisibleMathBounds(el);
    if (!bounds) continue;
    const elRect = el.getBoundingClientRect();
    if (bounds.height > elRect.height + 2) {
      el.style.minHeight = `${Math.ceil(bounds.height + 4)}px`;
    }
  }
}

export function createLeetifyWorkspace({
  root,
  problem,
  initialSettings,
  initialProblemState,
  onSaveSettings,
  onSaveProblemState,
  onRunCases,
  onSubmitCode,
  onFetchSubmissions,
  onCheckLocalRunner,
  onSwitchToClassic
}) {
  let settings = { ...initialSettings };
  let activeLeftTab = 'description'; // 'description' | 'submissions' | 'resources'
  let activeConsoleTab = 'testcase'; // 'testcase' | 'result'
  let activeCaseIndex = 0;
  let activeResultIndex = 0;
  let sampleDisplayModes = {}; // sampleIndex -> 'split' | 'raw'
  let tagsVisible = Boolean(settings.showTagsByDefault);

  const savedCodes = { ...(initialProblemState?.codes || {}) };
  for (const [langKey, codeVal] of Object.entries(savedCodes)) {
    if (isLegacyDefaultTemplate(codeVal)) {
      delete savedCodes[langKey];
    }
  }
  let currentLang = initialProblemState?.language || settings.defaultLanguage || 'cpp20';
  if (savedCodes[currentLang] === undefined) {
    savedCodes[currentLang] =
      settings.customTemplates?.[currentLang] ??
      getDefaultTemplate(currentLang, problem.hasTestCountHeader);
  }

  let testCases =
    Array.isArray(initialProblemState?.cases) && initialProblemState.cases.length > 0
      ? cloneCases(initialProblemState.cases)
      : cloneCases(problem.cases);

  if (testCases.length === 0) {
    testCases = [
      {
        id: 'custom-1',
        label: 'Case 1',
        input: '',
        expectedOutput: '',
        hasTestCountHeader: problem.hasTestCountHeader,
        outputSplitResolved: true,
        isCustom: true
      }
    ];
  }

  let lastRunSummary = null;
  let isRunning = false;
  let isSubmitting = false;
  let submissionsCache = null;
  let localRunnerHealth = { connected: false, compilers: {} };

  const iconUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('icons/icon48.png')
      : '';

  root.setAttribute('data-theme', settings.theme === 'light' ? 'light' : 'dark');
  root.style.setProperty('--lf-left-width', `${settings.splitRatioX || 46}%`);
  root.style.setProperty('--lf-editor-height', `${settings.splitRatioY || 64}%`);

  const diff = getDifficultyMeta(problem.rating);
  const urlInfo = problem.urlInfo || {};
  const problemCodeLabel = urlInfo.contestId ? `${urlInfo.contestId}${urlInfo.problemIndex}` : problem.title;

  root.innerHTML = `
    <header class="lf-topbar">
      <div class="lf-topbar-left">
        <a class="lf-brand" href="${escapeHtml(urlInfo.contestUrl || 'https://codeforces.com')}" title="Open Contest Page">
          ${iconUrl ? `<img class="lf-brand-logo" src="${escapeHtml(iconUrl)}" alt="" />` : ''}
          <span>Leetify</span>
        </a>
        <div class="lf-breadcrumb">
          <span>/</span>
          <a href="${escapeHtml(urlInfo.contestUrl || '#')}">${escapeHtml(problem.contestTitle || `Contest ${urlInfo.contestId || ''}`)}</a>
          <span>/</span>
          <strong>${escapeHtml(problemCodeLabel)}</strong>
        </div>
      </div>

      <div class="lf-topbar-center">
        <button type="button" class="lf-nav-btn lf-run-btn" id="lf-run-all-btn" title="Run all test cases (Cmd/Ctrl+Enter)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          <span>Run</span>
        </button>
        <button type="button" class="lf-nav-btn lf-submit-btn" id="lf-submit-btn" title="Submit solution to Codeforces (Cmd/Ctrl+Shift+Enter)">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
          <span>Submit</span>
        </button>
      </div>

      <div class="lf-topbar-right">
        <span class="lf-contest-timer-pill" id="lf-contest-timer" style="display:none;"></span>
        <button type="button" class="lf-runner-pill" id="lf-runner-pill" title="Configure execution runner">
          <span class="lf-status-dot"></span>
          <span id="lf-runner-label">Runner: Auto</span>
        </button>
        ${problem.handle ? `<span class="lf-user-pill" title="Logged in Codeforces handle">@${escapeHtml(problem.handle)}</span>` : ''}
        <button type="button" class="lf-nav-btn" id="lf-theme-btn" title="Toggle Dark/Light Theme">
          ${settings.theme === 'light' ? 'Dark' : 'Light'}
        </button>
        <button type="button" class="lf-nav-btn" id="lf-classic-btn" title="Switch back to Classic Codeforces UI">
          Classic CF
        </button>
      </div>
    </header>

    <main class="lf-workspace" id="lf-workspace-main">
      <section class="lf-pane lf-left-pane" id="lf-left-pane">
        <div class="lf-pane-tabs">
          <div class="lf-tabs-group">
            <button type="button" class="lf-tab-btn active" data-left-tab="description">Description</button>
            <button type="button" class="lf-tab-btn" data-left-tab="submissions">Submissions</button>
            <button type="button" class="lf-tab-btn" data-left-tab="resources">Links &amp; Editorial</button>
          </div>
        </div>
        <div class="lf-desc-scroll" id="lf-left-content"></div>
      </section>

      <div class="lf-resizer-x" id="lf-resizer-x" role="separator" aria-orientation="vertical"></div>

      <div class="lf-right-column" id="lf-right-column">
        <section class="lf-pane lf-editor-pane" id="lf-editor-pane"></section>

        <div class="lf-resizer-y" id="lf-resizer-y" role="separator" aria-orientation="horizontal"></div>

        <section class="lf-pane lf-console-pane" id="lf-console-pane">
          <div class="lf-pane-tabs">
            <div class="lf-tabs-group">
              <button type="button" class="lf-tab-btn active" data-console-tab="testcase">Testcase</button>
              <button type="button" class="lf-tab-btn" data-console-tab="result">
                <span>Test Result</span>
                <span id="lf-result-tab-badge"></span>
              </button>
            </div>
            <div class="lf-tabs-group" id="lf-console-header-right"></div>
          </div>
          <div class="lf-console-body" id="lf-console-body"></div>
        </section>
      </div>
    </main>
  `;

  const leftContentEl = root.querySelector('#lf-left-content');
  const editorPaneEl = root.querySelector('#lf-editor-pane');
  const consoleBodyEl = root.querySelector('#lf-console-body');
  const consoleHeaderRightEl = root.querySelector('#lf-console-header-right');
  const runAllBtn = root.querySelector('#lf-run-all-btn');
  const submitBtn = root.querySelector('#lf-submit-btn');
  const runnerPill = root.querySelector('#lf-runner-pill');
  const contestTimerEl = root.querySelector('#lf-contest-timer');
  const runnerLabel = root.querySelector('#lf-runner-label');
  const themeBtn = root.querySelector('#lf-theme-btn');
  const classicBtn = root.querySelector('#lf-classic-btn');
  const resultTabBadge = root.querySelector('#lf-result-tab-badge');

  function updateRunnerPillLabel() {
    const modeNames = {
      auto: localRunnerHealth.connected ? 'Auto (Local)' : 'Auto',
      local: localRunnerHealth.connected ? 'Local (Connected)' : 'Local (Offline)',
      cf_customtest: 'CF Custom Test',
      judge0: 'Judge0 CE',
      wandbox: 'Wandbox',
      godbolt: 'Godbolt',
      browser_js: 'Browser JS'
    };
    runnerLabel.textContent = `Runner: ${modeNames[settings.runnerMode] || 'Auto'}`;
    const dot = runnerPill.querySelector('.lf-status-dot');
    dot.style.background =
      settings.runnerMode === 'local' && !localRunnerHealth.connected ? 'var(--lf-red)' : 'var(--lf-green)';
  }

  function persistCases() {
    onSaveProblemState(urlInfo.problemKey, { cases: testCases, language: currentLang, codes: savedCodes });
  }

  function persistCode() {
    onSaveProblemState(urlInfo.problemKey, { codes: savedCodes, language: currentLang });
  }

  const editor = createCodeEditor(editorPaneEl, {
    initialLanguage: currentLang,
    initialCode: savedCodes[currentLang],
    fontSize: settings.fontSize,
    tabSize: settings.tabSize,
    onChange: (val) => {
      savedCodes[currentLang] = val;
      persistCode();
    },
    onLanguageChange: (newLang) => {
      currentLang = newLang;
      if (savedCodes[newLang] === undefined) {
        savedCodes[newLang] =
          settings.customTemplates?.[newLang] ??
          getDefaultTemplate(newLang, problem.hasTestCountHeader);
      }
      editor.setValue(savedCodes[newLang]);
      persistCode();
    },
    onReset: (langId) => {
      const tpl =
        settings.customTemplates?.[langId] ??
        getDefaultTemplate(langId, problem.hasTestCountHeader);
      savedCodes[langId] = tpl;
      editor.setValue(tpl);
      persistCode();
    },
    onRun: () => triggerRun(testCases),
    onSubmit: () => triggerSubmit(),
    onOpenSettings: () => openSettingsModal()
  });

  // ---------------- Left Pane Rendering ----------------
  function renderDescription() {
    const limitsParts = [];
    if (problem.timeLimit) limitsParts.push(`<span class="lf-pill">⏱ ${escapeHtml(problem.timeLimit)}</span>`);
    if (problem.memoryLimit) limitsParts.push(`<span class="lf-pill">💾 ${escapeHtml(problem.memoryLimit)}</span>`);

    const tagsSection =
      problem.tags.length > 0
        ? `
          <button type="button" class="lf-pill lf-tags-toggle" id="lf-toggle-tags-btn">
            ${tagsVisible ? 'Hide Topics' : `Show Topics (${problem.tags.length})`}
          </button>
        `
        : '';

    const tagsList =
      tagsVisible && problem.tags.length > 0
        ? `<div class="lf-tags-list">${problem.tags.map((t) => `<span class="lf-tag-chip">${escapeHtml(t)}</span>`).join('')}</div>`
        : '';

    const examplesHtml = problem.samples
      .map((sample) => {
        const mode = sampleDisplayModes[sample.sampleIndex] || (settings.autoSplitExamples ? 'split' : 'raw');
        const badgeText =
          sample.testCount > 1
            ? `Split into ${sample.testCount} test cases`
            : sample.hasTestCountHeader
              ? '1 test case (t=1 unwrapped)'
              : 'Single test case';

        let bodyContent = '';
        if (mode === 'raw') {
          bodyContent = `
            <div class="lf-split-cases-list">
              <div class="lf-io-grid">
                <div>
                  <div class="lf-io-box-label">
                    <span>Raw Input</span>
                    <button type="button" class="lf-mini-btn" data-copy-text="${escapeHtml(sample.rawInput)}">Copy</button>
                  </div>
                  <pre class="lf-io-pre">${escapeHtml(sample.rawInput)}</pre>
                </div>
                <div>
                  <div class="lf-io-box-label">
                    <span>Raw Output</span>
                    <button type="button" class="lf-mini-btn" data-copy-text="${escapeHtml(sample.rawOutput)}">Copy</button>
                  </div>
                  <pre class="lf-io-pre">${escapeHtml(sample.rawOutput)}</pre>
                </div>
              </div>
            </div>
          `;
        } else {
          const warnBanner =
            sample.outputConfidence === 'unsplit'
              ? `<div class="lf-warning-banner">Inputs were cleanly split into ${sample.testCount} cases, but the combined output has irregular multi-line blocks — showing the full raw expected output below for reference.</div>`
              : '';

          const cardsHtml = sample.cases
            .map((tc) => {
              const flatIdx = testCases.findIndex(
                (c) => c.sampleIndex === tc.sampleIndex && c.subIndex === tc.subIndex && !c.isCustom
              );
              const caseTitle =
                problem.samples.length > 1
                  ? sample.testCount > 1
                    ? `Case ${sample.sampleIndex}.${tc.subIndex}`
                    : `Case ${sample.sampleIndex}`
                  : `Case ${tc.subIndex}`;
              const outBlock = tc.outputSplitResolved
                ? `
                  <div>
                    <div class="lf-io-box-label">
                      <span>Output</span>
                      <button type="button" class="lf-mini-btn" data-copy-text="${escapeHtml(tc.expectedOutput)}">Copy</button>
                    </div>
                    <pre class="lf-io-pre">${escapeHtml(tc.expectedOutput)}</pre>
                  </div>
                `
                : `
                  <div>
                    <div class="lf-io-box-label"><span>Output (Unsplit)</span></div>
                    <pre class="lf-io-pre">${escapeHtml(sample.rawOutput)}</pre>
                  </div>
                `;

              return `
                <div class="lf-example-card">
                  <div class="lf-example-card-head">
                    <span class="lf-example-card-title">${escapeHtml(caseTitle)}</span>
                    <div class="lf-example-card-actions">
                      ${
                        flatIdx >= 0
                          ? `
                            <button type="button" class="lf-mini-btn" data-focus-case="${flatIdx}">Inspect</button>
                            <button type="button" class="lf-mini-btn" data-run-single-idx="${flatIdx}">▶ Run</button>
                          `
                          : ''
                      }
                    </div>
                  </div>
                  <div class="lf-io-grid">
                    <div>
                      <div class="lf-io-box-label">
                        <span>Input</span>
                        <button type="button" class="lf-mini-btn" data-copy-text="${escapeHtml(tc.input)}">Copy</button>
                      </div>
                      <pre class="lf-io-pre">${escapeHtml(tc.input)}</pre>
                    </div>
                    ${outBlock}
                  </div>
                </div>
              `;
            })
            .join('');

          bodyContent = `${warnBanner}<div class="lf-split-cases-list">${cardsHtml}</div>`;
        }

        return `
          <div class="lf-sample-group" data-sample-index="${sample.sampleIndex}">
            <div class="lf-sample-group-header">
              <div class="lf-sample-group-title">
                <span>Example ${sample.sampleIndex}</span>
                <span class="lf-split-badge">${escapeHtml(badgeText)}</span>
              </div>
              <div class="lf-mode-switch">
                <button type="button" class="${mode === 'split' ? 'active' : ''}" data-sample-mode="split" data-sample-idx="${sample.sampleIndex}">Split View</button>
                <button type="button" class="${mode === 'raw' ? 'active' : ''}" data-sample-mode="raw" data-sample-idx="${sample.sampleIndex}">Raw</button>
              </div>
            </div>
            ${bodyContent}
          </div>
        `;
      })
      .join('');

    leftContentEl.innerHTML = `
      <h1 class="lf-problem-title">${escapeHtml(problem.title)}</h1>
      <div class="lf-meta-row">
        <span class="lf-pill ${diff.cls}">${escapeHtml(diff.label)}</span>
        ${limitsParts.join('')}
        ${tagsSection}
      </div>
      ${tagsList}

      ${problem.epigraphHtml ? `<div class="lf-epigraph lf-statement-content">${problem.epigraphHtml}</div>` : ''}
      <div class="lf-statement-content">${problem.bodyHtml}</div>

      ${
        problem.inputSpecHtml
          ? `<h3 class="lf-section-heading">Input</h3><div class="lf-statement-content">${problem.inputSpecHtml}</div>`
          : ''
      }
      ${
        problem.outputSpecHtml
          ? `<h3 class="lf-section-heading">Output</h3><div class="lf-statement-content">${problem.outputSpecHtml}</div>`
          : ''
      }

      ${
        examplesHtml
          ? `<div class="lf-examples-section"><h3 class="lf-section-heading">Examples</h3>${examplesHtml}</div>`
          : ''
      }

      ${
        problem.noteHtml
          ? `<h3 class="lf-section-heading">Note</h3><div class="lf-statement-content">${problem.noteHtml}</div>`
          : ''
      }
    `;

    const toggleTagsBtn = leftContentEl.querySelector('#lf-toggle-tags-btn');
    if (toggleTagsBtn) {
      toggleTagsBtn.addEventListener('click', () => {
        tagsVisible = !tagsVisible;
        renderDescription();
      });
    }

    leftContentEl.querySelectorAll('[data-sample-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sIdx = Number(btn.getAttribute('data-sample-idx'));
        sampleDisplayModes[sIdx] = btn.getAttribute('data-sample-mode');
        renderDescription();
      });
    });

    leftContentEl.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const text = btn.getAttribute('data-copy-text') || '';
        try {
          await navigator.clipboard.writeText(text);
          const prev = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(() => {
            btn.textContent = prev;
          }, 1200);
        } catch {
          // ignore
        }
      });
    });

    leftContentEl.querySelectorAll('[data-focus-case]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-focus-case'));
        if (idx >= 0 && idx < testCases.length) {
          activeCaseIndex = idx;
          setConsoleTab('testcase');
        }
      });
    });

    leftContentEl.querySelectorAll('[data-run-single-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-run-single-idx'));
        if (idx >= 0 && idx < testCases.length) {
          activeCaseIndex = idx;
          triggerRun([testCases[idx]]);
        }
      });
    });

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => repairMathLayout(leftContentEl));
    } else {
      repairMathLayout(leftContentEl);
    }
  }

  async function renderSubmissions(forceReload = false) {
    if (!problem.handle) {
      leftContentEl.innerHTML = `
        <div class="lf-empty-state">
          <p>Log in to Codeforces to view your submissions for this problem.</p>
          <a class="lf-nav-btn" href="https://codeforces.com/enter" style="display:inline-flex;text-decoration:none;margin-top:8px;">Log in to Codeforces</a>
        </div>
      `;
      return;
    }

    if (!submissionsCache || forceReload) {
      leftContentEl.innerHTML = `<div class="lf-empty-state">Loading submissions for @${escapeHtml(problem.handle)}...</div>`;
      try {
        submissionsCache = await onFetchSubmissions({
          handle: problem.handle,
          contestId: urlInfo.contestId,
          problemIndex: urlInfo.problemIndex
        });
      } catch (err) {
        leftContentEl.innerHTML = `
          <div class="lf-empty-state">
            <p>Could not load submissions: ${escapeHtml(err.message)}</p>
            <button type="button" class="lf-nav-btn" id="lf-retry-subs-btn" style="margin-top:8px;">Retry</button>
          </div>
        `;
        leftContentEl.querySelector('#lf-retry-subs-btn')?.addEventListener('click', () => renderSubmissions(true));
        return;
      }
    }

    if (activeLeftTab !== 'submissions') return;

    const rows = (submissionsCache || [])
      .map((s) => {
        const isOk = s.verdict === 'OK';
        const verdictLabel = isOk ? 'Accepted' : (s.verdict || 'TESTING').replace(/_/g, ' ');
        const subUrl = `${new URL(urlInfo.contestUrl).origin}/contest/${s.contestId}/submission/${s.id}`;
        const memKb = Math.round((s.memoryConsumedBytes || 0) / 1024);
        const dt = new Date((s.creationTimeSeconds || 0) * 1000).toLocaleString();
        return `
          <tr>
            <td><span class="${isOk ? 'lf-verdict-ok' : 'lf-verdict-bad'}">${escapeHtml(verdictLabel)}</span></td>
            <td>${escapeHtml(s.programmingLanguage || '')}</td>
            <td>${s.timeConsumedMillis ?? '-'} ms</td>
            <td>${memKb} KB</td>
            <td><a href="${escapeHtml(subUrl)}" target="_blank" rel="noopener" style="color:var(--lf-accent);">#${s.id}</a><br><small style="color:var(--lf-text-muted);">${escapeHtml(dt)}</small></td>
          </tr>
        `;
      })
      .join('');

    leftContentEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <strong>Recent Submissions (@${escapeHtml(problem.handle)})</strong>
        <button type="button" class="lf-mini-btn" id="lf-refresh-subs-btn">Refresh</button>
      </div>
      ${
        rows
          ? `<table class="lf-sub-table"><thead><tr><th>Status</th><th>Language</th><th>Runtime</th><th>Memory</th><th>Submission</th></tr></thead><tbody>${rows}</tbody></table>`
          : `<div class="lf-empty-state">No submissions found yet for ${escapeHtml(problemCodeLabel)}.</div>`
      }
    `;

    leftContentEl.querySelector('#lf-refresh-subs-btn')?.addEventListener('click', () => renderSubmissions(true));
  }

  function renderResources() {
    const links = [
      { label: 'Contest Page', href: urlInfo.contestUrl },
      { label: 'Problem Submissions Status', href: urlInfo.statusUrl },
      { label: 'Codeforces Submit Page', href: urlInfo.submitUrl },
      { label: 'Codeforces Custom Invocation', href: urlInfo.customTestUrl },
      ...(problem.materials || [])
    ].filter((l) => l.href);

    leftContentEl.innerHTML = `
      <h3 class="lf-section-heading" style="margin-top:0;">Problem Links &amp; Editorial</h3>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
        ${links
          .map(
            (l) => `
          <a href="${escapeHtml(l.href)}" target="_blank" rel="noopener" class="lf-nav-btn" style="justify-content:space-between;height:38px;text-decoration:none;">
            <span>${escapeHtml(l.label)}</span>
            <span style="color:var(--lf-text-muted);">↗</span>
          </a>
        `
          )
          .join('')}
      </div>
    `;
  }

  function setLeftTab(tab) {
    activeLeftTab = tab;
    root.querySelectorAll('[data-left-tab]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-left-tab') === tab);
    });
    if (tab === 'description') renderDescription();
    else if (tab === 'submissions') renderSubmissions(false);
    else renderResources();
  }

  // ---------------- Console Rendering (Testcase / Test Result) ----------------
  function renderConsole() {
    if (activeCaseIndex >= testCases.length) activeCaseIndex = Math.max(0, testCases.length - 1);

    if (problem.hasTestCountHeader) {
      consoleHeaderRightEl.innerHTML = `
        <label class="lf-checkbox-pill" title="Codeforces multi-test solutions read 't' on line 1. Wrap single cases with '1' automatically when running.">
          <input type="checkbox" id="lf-prepend-t-chk" ${settings.prependTestCountOnSingleRun ? 'checked' : ''} />
          <span>Auto-prepend t=1</span>
        </label>
      `;
      consoleHeaderRightEl.querySelector('#lf-prepend-t-chk')?.addEventListener('change', (e) => {
        settings.prependTestCountOnSingleRun = e.target.checked;
        onSaveSettings({ prependTestCountOnSingleRun: settings.prependTestCountOnSingleRun });
      });
    } else {
      consoleHeaderRightEl.innerHTML = '';
    }

    if (activeConsoleTab === 'testcase') {
      renderTestcaseTab();
    } else {
      renderTestResultTab();
    }
  }

  function renderTestcaseTab() {
    const cur = testCases[activeCaseIndex];
    const pillsHtml = testCases
      .map((c, idx) => {
        const res = lastRunSummary?.caseResults?.find((r) => r.caseId === c.id);
        const dotClass = isRunning ? 'running' : res ? (res.passed ? 'pass' : 'fail') : '';
        return `
          <div class="lf-case-pill ${idx === activeCaseIndex ? 'active' : ''}" data-select-case="${idx}">
            ${dotClass ? `<span class="lf-pill-dot ${dotClass}"></span>` : ''}
            <span>${escapeHtml(c.label)}</span>
            ${
              testCases.length > 1 && c.isCustom
                ? `<span class="lf-pill-remove" data-remove-case="${idx}" title="Remove custom case">×</span>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    consoleBodyEl.innerHTML = `
      <div class="lf-case-pills-row">
        ${pillsHtml}
        <button type="button" class="lf-add-case-btn" id="lf-add-case-btn" title="Add custom test case">+ Add Case</button>
      </div>
      <div class="lf-case-editor-grid">
        <div>
          <div class="lf-field-label">
            <span>Input (${escapeHtml(cur.label)})</span>
            ${cur.hasTestCountHeader && settings.prependTestCountOnSingleRun ? '<span style="color:var(--lf-accent);">t=1 auto-added on single run</span>' : ''}
          </div>
          <textarea class="lf-case-textarea" id="lf-case-input-area">${escapeHtml(cur.input)}</textarea>
        </div>
        <div>
          <div class="lf-field-label">
            <span>Expected Output</span>
            ${cur.outputSplitResolved === false ? '<span style="color:var(--lf-amber);">Unsplit raw output</span>' : ''}
          </div>
          <textarea class="lf-case-textarea" id="lf-case-expected-area" placeholder="Optional expected output">${escapeHtml(cur.expectedOutput)}</textarea>
        </div>
      </div>
      <div class="lf-console-actions-bar">
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="lf-mini-btn" id="lf-run-this-case-btn" ${isRunning ? 'disabled' : ''}>▶ Run ${escapeHtml(cur.label)}</button>
          <button type="button" class="lf-mini-btn" id="lf-reset-cases-btn">Reset Samples</button>
        </div>
        <span style="font-size:11.5px;color:var(--lf-text-muted);">${testCases.length} test case${testCases.length === 1 ? '' : 's'} ready</span>
      </div>
    `;

    consoleBodyEl.querySelectorAll('[data-select-case]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-remove-case]')) return;
        activeCaseIndex = Number(el.getAttribute('data-select-case'));
        renderTestcaseTab();
      });
    });

    consoleBodyEl.querySelectorAll('[data-remove-case]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(el.getAttribute('data-remove-case'));
        testCases.splice(idx, 1);
        if (activeCaseIndex >= testCases.length) activeCaseIndex = testCases.length - 1;
        persistCases();
        renderTestcaseTab();
      });
    });

    consoleBodyEl.querySelector('#lf-add-case-btn')?.addEventListener('click', () => {
      const nextNum = testCases.filter((c) => c.isCustom).length + 1;
      testCases.push({
        id: `custom-${Date.now()}`,
        label: `Custom ${nextNum}`,
        input: '',
        expectedOutput: '',
        hasTestCountHeader: problem.hasTestCountHeader,
        outputSplitResolved: true,
        isCustom: true
      });
      activeCaseIndex = testCases.length - 1;
      persistCases();
      renderTestcaseTab();
    });

    consoleBodyEl.querySelector('#lf-case-input-area')?.addEventListener('input', (e) => {
      testCases[activeCaseIndex].input = e.target.value;
      persistCases();
    });

    consoleBodyEl.querySelector('#lf-case-expected-area')?.addEventListener('input', (e) => {
      testCases[activeCaseIndex].expectedOutput = e.target.value;
      testCases[activeCaseIndex].outputSplitResolved = true;
      persistCases();
    });

    consoleBodyEl.querySelector('#lf-run-this-case-btn')?.addEventListener('click', () => {
      triggerRun([testCases[activeCaseIndex]]);
    });

    consoleBodyEl.querySelector('#lf-reset-cases-btn')?.addEventListener('click', () => {
      testCases = cloneCases(problem.cases);
      activeCaseIndex = 0;
      persistCases();
      renderTestcaseTab();
    });
  }

  function renderTestResultTab() {
    if (isRunning) {
      consoleBodyEl.innerHTML = `
        <div class="lf-empty-state">
          <strong style="color:var(--lf-accent);">Running test cases...</strong>
          <p style="margin-top:6px;">Executing via ${escapeHtml(settings.runnerMode.toUpperCase())}</p>
        </div>
      `;
      return;
    }

    if (!lastRunSummary) {
      consoleBodyEl.innerHTML = `
        <div class="lf-empty-state">
          Click <strong>Run</strong> (or press <code>Cmd/Ctrl+Enter</code>) to execute your solution against all split test cases.
        </div>
      `;
      return;
    }

    if (lastRunSummary.error) {
      consoleBodyEl.innerHTML = `
        <div class="lf-result-summary">
          <span class="lf-verdict-title fail">Execution Error</span>
        </div>
        <div class="lf-error-box">${escapeHtml(lastRunSummary.error)}</div>
      `;
      return;
    }

    if (lastRunSummary.submissionBanner) {
      consoleBodyEl.innerHTML = lastRunSummary.submissionBanner;
      return;
    }

    const s = lastRunSummary;
    const verdictCls = s.overallOk ? 'pass' : s.overallVerdict === 'Executed' ? 'info' : 'fail';
    const caseResults = s.caseResults || [];
    if (activeResultIndex >= caseResults.length) activeResultIndex = 0;

    if (s.compileError) {
      consoleBodyEl.innerHTML = `
        <div class="lf-result-summary">
          <span class="lf-verdict-title fail">Compile Error</span>
          <span class="lf-result-meta">${escapeHtml(s.runnerName || '')}</span>
        </div>
        <div class="lf-error-box">${escapeHtml(s.compileError)}</div>
      `;
      return;
    }

    const cur = caseResults[activeResultIndex];
    const pillsHtml = caseResults
      .map(
        (r, idx) => `
      <button type="button" class="lf-case-pill ${idx === activeResultIndex ? 'active' : ''}" data-select-res="${idx}">
        <span class="lf-pill-dot ${r.passed ? 'pass' : 'fail'}"></span>
        <span>${escapeHtml(r.label)}</span>
      </button>
    `
      )
      .join('');

    const timeStr = cur?.timeMs !== null && cur?.timeMs !== undefined ? `${cur.timeMs} ms` : '';
    const memStr = cur?.memoryKb ? `${cur.memoryKb} KB` : '';
    const metricText = [timeStr, memStr].filter(Boolean).join(' · ');

    consoleBodyEl.innerHTML = `
      <div class="lf-result-summary">
        <div style="display:flex;align-items:baseline;gap:12px;">
          <span class="lf-verdict-title ${verdictCls}">${escapeHtml(s.overallVerdict)}</span>
          <span class="lf-result-meta">${s.passedCount} / ${s.totalCount} testcases passed</span>
        </div>
        <span class="lf-result-meta">${escapeHtml(s.runnerName || '')}${metricText ? ` · ${escapeHtml(metricText)}` : ''}</span>
      </div>

      <div class="lf-case-pills-row">${pillsHtml}</div>

      ${
        cur
          ? `
        ${cur.stderr ? `<div class="lf-error-box">${escapeHtml(cur.stderr)}</div>` : ''}
        <div class="lf-result-block">
          <div class="lf-field-label"><span>Input</span></div>
          <pre class="lf-result-pre">${escapeHtml(cur.input)}</pre>
        </div>
        <div class="lf-case-editor-grid">
          <div class="lf-result-block">
            <div class="lf-field-label"><span>Output (${escapeHtml(cur.status)})</span></div>
            <pre class="lf-result-pre ${cur.passed ? 'diff-pass' : 'diff-fail'}">${escapeHtml(cur.actualOutput || '(empty)')}</pre>
          </div>
          <div class="lf-result-block">
            <div class="lf-field-label"><span>Expected</span></div>
            <pre class="lf-result-pre">${escapeHtml(cur.expectedOutput || '(none)')}</pre>
          </div>
        </div>
      `
          : ''
      }
    `;

    consoleBodyEl.querySelectorAll('[data-select-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeResultIndex = Number(btn.getAttribute('data-select-res'));
        renderTestResultTab();
      });
    });
  }

  function setConsoleTab(tab) {
    activeConsoleTab = tab;
    root.querySelectorAll('[data-console-tab]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-console-tab') === tab);
    });
    renderConsole();
  }

  function updateResultBadge() {
    if (!lastRunSummary || lastRunSummary.error || lastRunSummary.submissionBanner) {
      resultTabBadge.textContent = '';
      return;
    }
    const { passedCount, totalCount, overallOk } = lastRunSummary;
    resultTabBadge.textContent = `${passedCount}/${totalCount}`;
    resultTabBadge.style.color = overallOk ? 'var(--lf-green)' : 'var(--lf-red)';
    resultTabBadge.style.fontSize = '11px';
  }

  // ---------------- Run & Submit Actions ----------------
  async function triggerRun(casesToRun) {
    if (isRunning) return;
    isRunning = true;
    runAllBtn.disabled = true;
    runAllBtn.querySelector('span').textContent = 'Running...';
    setConsoleTab('result');

    try {
      const summary = await onRunCases({
        code: editor.getValue(),
        languageId: editor.getLanguage(),
        cases: casesToRun,
        settings
      });
      lastRunSummary = summary;
      const firstFail = (summary.caseResults || []).findIndex((r) => !r.passed);
      activeResultIndex = firstFail >= 0 ? firstFail : 0;
    } catch (err) {
      lastRunSummary = { error: err?.message || String(err) };
    } finally {
      isRunning = false;
      runAllBtn.disabled = false;
      runAllBtn.querySelector('span').textContent = 'Run';
      updateResultBadge();
      renderConsole();
    }
  }

  async function triggerSubmit() {
    if (isSubmitting) return;
    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.querySelector('span').textContent = 'Submitting...';
    setConsoleTab('result');

    lastRunSummary = {
      submissionBanner: `<div class="lf-empty-state"><strong style="color:var(--lf-accent);">Submitting solution to Codeforces...</strong></div>`
    };
    renderConsole();

    try {
      const res = await onSubmitCode({
        code: editor.getValue(),
        languageId: editor.getLanguage(),
        tabSize: settings.tabSize
      });
      lastRunSummary = {
        submissionBanner: `
          <div class="lf-result-summary">
            <span class="lf-verdict-title pass">Submitted to Codeforces!</span>
            ${res.submissionId ? `<span class="lf-result-meta">Submission #${res.submissionId}</span>` : ''}
          </div>
          <p style="font-size:13px;color:var(--lf-text-secondary);margin-bottom:10px;">
            Your solution has been queued for judging. Open the <strong>Submissions</strong> tab on the left or inspect the status page directly.
          </p>
          <div style="display:flex;gap:8px;">
            <button type="button" class="lf-nav-btn" id="lf-open-subs-tab-btn">View in Submissions Tab</button>
            <a class="lf-nav-btn" href="${escapeHtml(res.statusPageUrl)}" target="_blank" rel="noopener" style="text-decoration:none;">Open CF Status ↗</a>
          </div>
        `
      };
      submissionsCache = null;
      renderConsole();
      consoleBodyEl.querySelector('#lf-open-subs-tab-btn')?.addEventListener('click', () => {
        setLeftTab('submissions');
        renderSubmissions(true);
      });
    } catch (err) {
      const isLoginErr = err?.message === 'NOT_LOGGED_IN';
      lastRunSummary = {
        submissionBanner: `
          <div class="lf-result-summary">
            <span class="lf-verdict-title fail">Submission Not Completed</span>
          </div>
          <div class="lf-error-box">${
            isLoginErr
              ? 'You are not logged in to Codeforces. Please log in first, then click Submit again.'
              : escapeHtml(err?.message || String(err))
          }</div>
          <div style="display:flex;gap:8px;">
            <a class="lf-nav-btn" href="${escapeHtml(isLoginErr ? 'https://codeforces.com/enter' : urlInfo.submitUrl)}" target="_blank" rel="noopener" style="text-decoration:none;">
              ${isLoginErr ? 'Log in to Codeforces ↗' : 'Open CF Submit Page (Code Copied) ↗'}
            </a>
          </div>
        `
      };
      try {
        await navigator.clipboard.writeText(editor.getValue());
      } catch {
        // ignore
      }
      renderConsole();
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = 'Submit';
    }
  }

  // ---------------- Settings Modal ----------------
  async function openSettingsModal() {
    localRunnerHealth = await onCheckLocalRunner(settings.localRunnerUrl);
    updateRunnerPillLabel();

    const modalBackdrop = document.createElement('div');
    modalBackdrop.className = 'lf-modal-backdrop';
    modalBackdrop.innerHTML = `
      <div class="lf-modal" role="dialog" aria-modal="true" aria-label="Leetify Settings">
        <div class="lf-modal-header">
          <span>Leetify Settings</span>
          <button type="button" class="lf-icon-btn" id="lf-close-modal">✕</button>
        </div>
        <div class="lf-modal-body">
          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Code Execution Runner</strong>
              <small>Auto prefers Local Runner → Browser JS → Judge0 → Wandbox → Godbolt</small>
            </div>
            <select class="lf-select" id="lf-set-runner">
              <option value="auto">Auto (Smart Fallback)</option>
              <option value="local">Local Runner (${localRunnerHealth.connected ? 'Connected' : 'Offline'})</option>
              <option value="cf_customtest">Codeforces Custom Test</option>
              <option value="judge0">Judge0 CE (Cloud)</option>
              <option value="wandbox">Wandbox (Cloud)</option>
              <option value="godbolt">Compiler Explorer (Cloud)</option>
              <option value="browser_js">Browser JS Sandbox</option>
            </select>
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Local Runner URL</strong>
              <small>Run <code>python3 runner/leetify_runner.py</code> for instant local C++/Python runs</small>
            </div>
            <input type="text" class="lf-input" id="lf-set-local-url" value="${escapeHtml(settings.localRunnerUrl)}" style="width:195px;" />
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Default Language</strong>
              <small>Used on newly opened problems</small>
            </div>
            <select class="lf-select" id="lf-set-lang">
              ${LANGUAGES.map((l) => `<option value="${l.id}">${escapeHtml(l.label)}</option>`).join('')}
            </select>
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Editor Font Size</strong>
              <small>Code font size in pixels</small>
            </div>
            <input type="number" min="11" max="22" class="lf-input" id="lf-set-fontsize" value="${settings.fontSize}" style="width:80px;" />
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Tab Size</strong>
              <small>Spaces per indentation level</small>
            </div>
            <select class="lf-select" id="lf-set-tabsize">
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
            </select>
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Auto-Split Multi-Test Examples</strong>
              <small>Show separate Input/Output cards per test case in Description</small>
            </div>
            <input type="checkbox" id="lf-set-autosplit" ${settings.autoSplitExamples ? 'checked' : ''} />
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Batch Remote Multi-Test Runs</strong>
              <small>Run >3 split cases in 1 remote request & slice stdout by line count</small>
            </div>
            <input type="checkbox" id="lf-set-batch" ${settings.batchRemoteMultiCases ? 'checked' : ''} />
          </div>

          <div class="lf-setting-row">
            <div class="lf-setting-label">
              <strong>Show Problem Tags by Default</strong>
              <small>Disabled by default to prevent spoilers</small>
            </div>
            <input type="checkbox" id="lf-set-tags" ${settings.showTagsByDefault ? 'checked' : ''} />
          </div>
        </div>
        <div class="lf-modal-footer">
          <button type="button" class="lf-nav-btn" id="lf-cancel-modal">Cancel</button>
          <button type="button" class="lf-nav-btn lf-submit-btn" id="lf-save-modal">Save Settings</button>
        </div>
      </div>
    `;

    root.appendChild(modalBackdrop);
    modalBackdrop.querySelector('#lf-set-runner').value = settings.runnerMode;
    modalBackdrop.querySelector('#lf-set-lang').value = settings.defaultLanguage;
    modalBackdrop.querySelector('#lf-set-tabsize').value = String(settings.tabSize);

    const close = () => modalBackdrop.remove();
    modalBackdrop.querySelector('#lf-close-modal').addEventListener('click', close);
    modalBackdrop.querySelector('#lf-cancel-modal').addEventListener('click', close);
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) close();
    });

    modalBackdrop.querySelector('#lf-save-modal').addEventListener('click', async () => {
      const next = {
        runnerMode: modalBackdrop.querySelector('#lf-set-runner').value,
        localRunnerUrl: modalBackdrop.querySelector('#lf-set-local-url').value.trim() || 'http://127.0.0.1:27121',
        defaultLanguage: modalBackdrop.querySelector('#lf-set-lang').value,
        fontSize: Math.min(22, Math.max(11, Number(modalBackdrop.querySelector('#lf-set-fontsize').value) || 13)),
        tabSize: Number(modalBackdrop.querySelector('#lf-set-tabsize').value) || 4,
        autoSplitExamples: modalBackdrop.querySelector('#lf-set-autosplit').checked,
        batchRemoteMultiCases: modalBackdrop.querySelector('#lf-set-batch').checked,
        showTagsByDefault: modalBackdrop.querySelector('#lf-set-tags').checked
      };
      settings = await onSaveSettings(next);
      editor.updateSettings({ fontSize: settings.fontSize, tabSize: settings.tabSize });
      localRunnerHealth = await onCheckLocalRunner(settings.localRunnerUrl);
      updateRunnerPillLabel();
      if (activeLeftTab === 'description') renderDescription();
      close();
    });
  }

  // ---------------- Resizable Splitters ----------------
  function initResizers() {
    const workspaceEl = root.querySelector('#lf-workspace-main');
    const resizerX = root.querySelector('#lf-resizer-x');
    const resizerY = root.querySelector('#lf-resizer-y');
    const rightCol = root.querySelector('#lf-right-column');

    resizerX.addEventListener('mousedown', (e) => {
      e.preventDefault();
      resizerX.classList.add('active');
      const rect = workspaceEl.getBoundingClientRect();

      const onMove = (ev) => {
        const pct = Math.min(72, Math.max(25, ((ev.clientX - rect.left) / rect.width) * 100));
        settings.splitRatioX = Math.round(pct * 10) / 10;
        root.style.setProperty('--lf-left-width', `${settings.splitRatioX}%`);
      };
      const onUp = () => {
        resizerX.classList.remove('active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        onSaveSettings({ splitRatioX: settings.splitRatioX });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    resizerY.addEventListener('mousedown', (e) => {
      e.preventDefault();
      resizerY.classList.add('active');
      const rect = rightCol.getBoundingClientRect();

      const onMove = (ev) => {
        const pct = Math.min(82, Math.max(25, ((ev.clientY - rect.top) / rect.height) * 100));
        settings.splitRatioY = Math.round(pct * 10) / 10;
        root.style.setProperty('--lf-editor-height', `${settings.splitRatioY}%`);
      };
      const onUp = () => {
        resizerY.classList.remove('active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        onSaveSettings({ splitRatioY: settings.splitRatioY });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  // ---------------- Wire Events ----------------
  root.querySelectorAll('[data-left-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setLeftTab(btn.getAttribute('data-left-tab')));
  });

  root.querySelectorAll('[data-console-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setConsoleTab(btn.getAttribute('data-console-tab')));
  });

  runAllBtn.addEventListener('click', () => triggerRun(testCases));
  submitBtn.addEventListener('click', () => triggerSubmit());
  runnerPill.addEventListener('click', () => openSettingsModal());

  themeBtn.addEventListener('click', async () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    settings = await onSaveSettings({ theme: nextTheme });
    root.setAttribute('data-theme', nextTheme);
    themeBtn.textContent = nextTheme === 'light' ? 'Dark' : 'Light';
  });

  classicBtn.addEventListener('click', () => onSwitchToClassic());

  initResizers();
  renderDescription();
  renderConsole();

  function updateContestTimer({ contestPhase = '', countdown = '' } = {}) {
    if (!contestTimerEl) return;
    if (countdown) {
      contestTimerEl.style.display = 'inline-flex';
      contestTimerEl.classList.remove('phase-only');
      contestTimerEl.textContent = `⏱ ${countdown}`;
      contestTimerEl.title = contestPhase ? `${contestPhase} — Remaining time` : 'Contest remaining time';
    } else if (contestPhase) {
      contestTimerEl.style.display = 'inline-flex';
      contestTimerEl.classList.add('phase-only');
      contestTimerEl.textContent = contestPhase;
      contestTimerEl.title = contestPhase;
    } else {
      contestTimerEl.style.display = 'none';
    }
  }

  updateContestTimer({ contestPhase: problem.contestPhase, countdown: problem.countdown });

  // Check local runner silently on startup
  onCheckLocalRunner(settings.localRunnerUrl).then((health) => {
    localRunnerHealth = health;
    updateRunnerPillLabel();
  });

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (activeLeftTab === 'description') repairMathLayout(leftContentEl);
    });
  }

  return {
    refreshStatement(updatedProblem) {
      problem = updatedProblem;
      updateContestTimer({ contestPhase: updatedProblem.contestPhase, countdown: updatedProblem.countdown });
      if (activeLeftTab === 'description') {
        const scrollTop = leftContentEl.scrollTop;
        renderDescription();
        leftContentEl.scrollTop = scrollTop;
      }
    },
    updateContestTimer
  };
}
