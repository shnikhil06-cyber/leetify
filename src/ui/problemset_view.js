/**
 * Modern LeetCode-inspired Problemset Interface for Codeforces.
 * Renders Progress Stats, Daily Challenge, Topics/Filters Sidebar,
 * Sortable/Filterable Problem Table, and Pagination using real Codeforces data.
 */

import {
  buildProblemsFromApi,
  buildTopicCatalog,
  computeProgressStats,
  extractProblemsFromDom,
  filterAndSortProblems,
  formatTagLabel,
  selectDailyChallenge
} from '../shared/problemset_data.js';
import { escapeHtml } from './syntax.js';

function getDifficultyPillHtml(difficulty, label) {
  const cls =
    difficulty === 'easy'
      ? 'easy'
      : difficulty === 'medium'
        ? 'medium'
        : difficulty === 'hard'
          ? 'hard'
          : 'unrated';
  return `<span class="lf-ps-diff-pill ${cls}">${escapeHtml(label)}</span>`;
}

function getStatusIconHtml(status) {
  if (status === 'solved') {
    return `<span class="lf-ps-status solved" title="Solved" aria-label="Solved">✓</span>`;
  }
  if (status === 'attempted') {
    return `<span class="lf-ps-status attempted" title="Attempted" aria-label="Attempted">◔</span>`;
  }
  return `<span class="lf-ps-status unsolved" title="Unsolved" aria-label="Unsolved">○</span>`;
}

function extractSidebarExtras(doc) {
  const extras = [];
  doc.querySelectorAll('#sidebar .sidebox').forEach((box) => {
    const caption = box.querySelector('.caption')?.textContent?.trim() || '';
    if (/pay attention|contest/i.test(caption)) {
      const clone = box.cloneNode(true);
      clone.querySelectorAll('.lt, .rt, .lb, .rb').forEach((n) => n.remove());
      extras.push({ title: caption.replace(/^→\s*/, ''), html: clone.innerHTML });
    }
  });
  return extras;
}

export function mountLeetCodeProblemsetView({
  doc = document,
  origin = window.location.origin,
  handle = null,
  settings = {},
  onFetchProblemsetData = null
}) {
  const bodyEl = doc.getElementById('body');
  if (!bodyEl || doc.getElementById('lf-problemset-app')) return null;

  // Hide original Codeforces layout containers cleanly (restored automatically on Classic CF toggle)
  const cfInner = bodyEl.querySelector(':scope > div[style*="position: relative"]');
  const cfSidebar = doc.getElementById('sidebar');
  const cfPageContent = doc.getElementById('pageContent');
  const subMenu = doc.querySelector('#pageContent .second-level-menu');
  const subMenuHtml = subMenu ? subMenu.outerHTML : '';
  const sidebarExtras = extractSidebarExtras(doc);

  const domProblems = extractProblemsFromDom(doc, origin);
  let allProblems = domProblems;
  let dataSource = 'page'; // 'page' | 'api'
  let isLoadingArchive = false;
  let archiveError = '';

  // Read URL params (`?search=...` or `?tags=...`) so links/search integrate naturally
  const urlParams = new URLSearchParams(doc.location?.search || '');
  const initialSearch = urlParams.get('search') || '';
  const initialTag = (urlParams.get('tags') || '').split(',')[0]?.trim().toLowerCase() || '';

  let topicCatalog = buildTopicCatalog(allProblems);
  const initialTopicIds = [];
  if (initialTag) {
    const match = topicCatalog.all.find((t) => t.cfTags.includes(initialTag));
    if (match) initialTopicIds.push(match.id);
  }

  const state = {
    difficulties: [],
    topicIds: initialTopicIds,
    topicMatchMode: 'all',
    statuses: [],
    minRating: '',
    maxRating: '',
    search: initialSearch,
    sortBy: 'id_desc',
    page: 1,
    pageSize: 50,
    showTags: Boolean(settings.showTagsByDefault),
    showMoreTopics: false,
    topicSearch: '',
    mobileFiltersOpen: false
  };

  const wrapper = doc.createElement('div');
  wrapper.id = 'lf-problemset-app';
  wrapper.className = 'lf-ps-app';

  if (cfInner) cfInner.classList.add('lf-ps-original-hidden');
  if (cfSidebar) cfSidebar.classList.add('lf-ps-original-hidden');
  if (cfPageContent) cfPageContent.classList.add('lf-ps-original-hidden');
  bodyEl.prepend(wrapper);

  function renderSubMenu() {
    if (!subMenuHtml) return '';
    return `<div class="lf-ps-submenu-wrap">${subMenuHtml}</div>`;
  }

  function renderDailyAndStats(stats, daily) {
    const pctSolved = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0;
    const easyPct = stats.byDifficulty.easy.total
      ? Math.round((stats.byDifficulty.easy.solved / stats.byDifficulty.easy.total) * 100)
      : 0;
    const medPct = stats.byDifficulty.medium.total
      ? Math.round((stats.byDifficulty.medium.solved / stats.byDifficulty.medium.total) * 100)
      : 0;
    const hardPct = stats.byDifficulty.hard.total
      ? Math.round((stats.byDifficulty.hard.solved / stats.byDifficulty.hard.total) * 100)
      : 0;

    const dailyHtml = daily
      ? `
        <div class="lf-ps-card lf-ps-daily-card">
          <div class="lf-ps-card-head">
            <div class="lf-ps-daily-badge">
              <span>📅 Daily Challenge</span>
              <span class="lf-ps-date-chip">${escapeHtml(daily.date)}</span>
            </div>
            ${getStatusIconHtml(daily.problem.status)}
          </div>
          <a class="lf-ps-daily-title" href="${escapeHtml(daily.problem.url)}">
            ${escapeHtml(daily.problem.problemId)}. ${escapeHtml(daily.problem.name)}
          </a>
          <div class="lf-ps-daily-meta">
            ${getDifficultyPillHtml(daily.problem.difficulty, daily.problem.difficultyLabel)}
            <span class="lf-ps-rating-chip">Rating: ${daily.problem.rating ?? 'Unrated'}</span>
            ${
              state.showTags && daily.problem.tags.length > 0
                ? daily.problem.tags
                    .slice(0, 3)
                    .map((t) => `<span class="lf-ps-tag-pill">${escapeHtml(formatTagLabel(t))}</span>`)
                    .join('')
                : ''
            }
          </div>
          <div class="lf-ps-daily-footer">
            <a class="lf-ps-solve-btn" href="${escapeHtml(daily.problem.url)}">Solve Challenge →</a>
            ${
              daily.problem.solvedCount !== null
                ? `<span class="lf-ps-muted">${daily.problem.solvedCount.toLocaleString()} solved</span>`
                : ''
            }
          </div>
        </div>
      `
      : '';

    const progressHtml = `
      <div class="lf-ps-card lf-ps-progress-card">
        <div class="lf-ps-card-head">
          <div>
            <div class="lf-ps-card-title">Progress Tracker</div>
            <div class="lf-ps-muted" style="font-size:11.5px;">
              ${
                handle
                  ? `Synced for @${escapeHtml(handle)} · ${dataSource === 'api' ? 'Full Codeforces Archive' : 'Current Page'}`
                  : 'Sign in on Codeforces to track Solved & Attempted progress'
              }
            </div>
          </div>
          <span class="lf-ps-pct-chip">${pctSolved}%</span>
        </div>

        <div class="lf-ps-stat-numbers">
          <div class="lf-ps-stat-box">
            <span class="lf-ps-stat-val">${stats.total.toLocaleString()}</span>
            <span class="lf-ps-stat-lbl">Total</span>
          </div>
          <div class="lf-ps-stat-box solved">
            <span class="lf-ps-stat-val">${stats.solved.toLocaleString()}</span>
            <span class="lf-ps-stat-lbl">Solved</span>
          </div>
          <div class="lf-ps-stat-box attempted">
            <span class="lf-ps-stat-val">${stats.attempted.toLocaleString()}</span>
            <span class="lf-ps-stat-lbl">Attempted</span>
          </div>
          <div class="lf-ps-stat-box">
            <span class="lf-ps-stat-val">${stats.unsolved.toLocaleString()}</span>
            <span class="lf-ps-stat-lbl">Unsolved</span>
          </div>
        </div>

        <div class="lf-ps-diff-bars">
          <div class="lf-ps-diff-bar-row">
            <span class="lf-ps-diff-lbl easy">Easy</span>
            <div class="lf-ps-bar-track"><div class="lf-ps-bar-fill easy" style="width:${easyPct}%"></div></div>
            <span class="lf-ps-diff-cnt">${stats.byDifficulty.easy.solved}/${stats.byDifficulty.easy.total}</span>
          </div>
          <div class="lf-ps-diff-bar-row">
            <span class="lf-ps-diff-lbl medium">Medium</span>
            <div class="lf-ps-bar-track"><div class="lf-ps-bar-fill medium" style="width:${medPct}%"></div></div>
            <span class="lf-ps-diff-cnt">${stats.byDifficulty.medium.solved}/${stats.byDifficulty.medium.total}</span>
          </div>
          <div class="lf-ps-diff-bar-row">
            <span class="lf-ps-diff-lbl hard">Hard</span>
            <div class="lf-ps-bar-track"><div class="lf-ps-bar-fill hard" style="width:${hardPct}%"></div></div>
            <span class="lf-ps-diff-cnt">${stats.byDifficulty.hard.solved}/${stats.byDifficulty.hard.total}</span>
          </div>
        </div>
      </div>
    `;

    return `<div class="lf-ps-top-grid">${dailyHtml}${progressHtml}</div>`;
  }

  function renderSidebar() {
    const qTopic = state.topicSearch.trim().toLowerCase();
    const visiblePrimary = topicCatalog.primary.filter((t) => !qTopic || t.label.toLowerCase().includes(qTopic));
    const visibleExtra = topicCatalog.extra.filter((t) => !qTopic || t.label.toLowerCase().includes(qTopic));

    const renderTopicItem = (t) => {
      const checked = state.topicIds.includes(t.id);
      return `
        <button type="button" class="lf-ps-topic-btn ${checked ? 'active' : ''}" data-topic-id="${escapeHtml(t.id)}">
          <span class="lf-ps-topic-name">${escapeHtml(t.label)}</span>
          <span class="lf-ps-topic-count">${t.count.toLocaleString()}</span>
        </button>
      `;
    };

    const extrasHtml = sidebarExtras
      .map(
        (ex) => `
        <div class="lf-ps-sidebar-section lf-ps-cf-extra">
          <div class="lf-ps-sidebar-heading">${escapeHtml(ex.title)}</div>
          <div class="lf-ps-cf-extra-body">${ex.html}</div>
        </div>
      `
      )
      .join('');

    return `
      <aside class="lf-ps-sidebar ${state.mobileFiltersOpen ? 'open' : ''}" id="lf-ps-sidebar">
        <div class="lf-ps-sidebar-mobile-head">
          <strong>Filters &amp; Topics</strong>
          <button type="button" class="lf-site-btn" id="lf-ps-close-drawer">Done</button>
        </div>

        <div class="lf-ps-sidebar-section">
          <div class="lf-ps-sidebar-head-row">
            <span class="lf-ps-sidebar-heading">Difficulty</span>
          </div>
          <div class="lf-ps-check-list">
            ${[
              { id: 'easy', label: 'Easy (800–1200)', cls: 'easy' },
              { id: 'medium', label: 'Medium (1300–1800)', cls: 'medium' },
              { id: 'hard', label: 'Hard (1900+)', cls: 'hard' },
              { id: 'unrated', label: 'Unrated', cls: 'unrated' }
            ]
              .map(
                (d) => `
              <label class="lf-ps-check-item">
                <input type="checkbox" data-side-diff="${d.id}" ${state.difficulties.includes(d.id) ? 'checked' : ''} />
                <span class="lf-ps-diff-pill ${d.cls}">${d.label}</span>
              </label>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="lf-ps-sidebar-section">
          <div class="lf-ps-sidebar-heading">Rating Range</div>
          <div class="lf-ps-rating-inputs">
            <input type="number" id="lf-ps-min-rating" placeholder="Min (800)" step="100" min="0" max="4000" value="${escapeHtml(String(state.minRating))}" />
            <span>–</span>
            <input type="number" id="lf-ps-max-rating" placeholder="Max (3500)" step="100" min="0" max="4000" value="${escapeHtml(String(state.maxRating))}" />
          </div>
          <div class="lf-ps-presets">
            <button type="button" class="lf-ps-preset-btn" data-preset="800:1200">800–1200</button>
            <button type="button" class="lf-ps-preset-btn" data-preset="1300:1800">1300–1800</button>
            <button type="button" class="lf-ps-preset-btn" data-preset="1900:3500">1900+</button>
          </div>
        </div>

        <div class="lf-ps-sidebar-section">
          <div class="lf-ps-sidebar-head-row">
            <span class="lf-ps-sidebar-heading">Topics (${state.topicIds.length ? `${state.topicIds.length} active` : 'All'})</span>
            <button type="button" class="lf-ps-link-btn" id="lf-ps-topic-mode" title="Toggle whether problems must match ALL or ANY selected topic">
              ${state.topicMatchMode === 'all' ? 'Match: ALL' : 'Match: ANY'}
            </button>
          </div>
          <input type="search" id="lf-ps-topic-search" class="lf-ps-topic-search" placeholder="Search topics..." value="${escapeHtml(state.topicSearch)}" />
          <div class="lf-ps-topics-wrap">
            ${visiblePrimary.map(renderTopicItem).join('')}
          </div>
          ${
            visibleExtra.length > 0
              ? `
            <button type="button" class="lf-ps-link-btn" id="lf-ps-more-topics-btn" style="margin-top:8px;">
              ${state.showMoreTopics || qTopic ? `Hide extra topics (${visibleExtra.length})` : `Show ${visibleExtra.length} more topics`}
            </button>
            ${
              state.showMoreTopics || qTopic
                ? `<div class="lf-ps-topics-wrap" style="margin-top:8px;">${visibleExtra.map(renderTopicItem).join('')}</div>`
                : ''
            }
          `
              : ''
          }
        </div>

        ${extrasHtml}
      </aside>
    `;
  }

  function render() {
    const filtered = filterAndSortProblems(allProblems, state, topicCatalog.all);
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    const startIdx = (state.page - 1) * state.pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + state.pageSize);

    const stats = computeProgressStats(allProblems);
    const daily = selectDailyChallenge(allProblems);

    const topicLabelMap = new Map(topicCatalog.all.map((t) => [t.id, t.label]));
    const activeChipsHtml = [
      ...state.difficulties.map((d) => `<button type="button" class="lf-ps-active-chip" data-clear-diff="${d}">Difficulty: ${d} ×</button>`),
      ...state.statuses.map((s) => `<button type="button" class="lf-ps-active-chip" data-clear-status="${s}">Status: ${s} ×</button>`),
      ...(state.minRating !== '' || state.maxRating !== ''
        ? [`<button type="button" class="lf-ps-active-chip" id="lf-ps-clear-rating">Rating: ${state.minRating || '0'}–${state.maxRating || '∞'} ×</button>`]
        : []),
      ...state.topicIds.map(
        (tid) => `<button type="button" class="lf-ps-active-chip" data-clear-topic="${escapeHtml(tid)}">${escapeHtml(topicLabelMap.get(tid) || tid)} ×</button>`
      )
    ].join('');

    const rowsHtml =
      pageRows.length > 0
        ? pageRows
            .map((p) => {
              const tagsHtml = state.showTags
                ? p.tags.length > 0
                  ? p.tags
                      .slice(0, 3)
                      .map((t) => `<span class="lf-ps-tag-pill">${escapeHtml(formatTagLabel(t))}</span>`)
                      .join('') +
                    (p.tags.length > 3
                      ? `<span class="lf-ps-tag-pill more" title="${escapeHtml(p.tags.map(formatTagLabel).join(', '))}">+${p.tags.length - 3}</span>`
                      : '')
                  : `<span class="lf-ps-muted">—</span>`
                : `<span class="lf-ps-muted" style="font-size:11.5px;">Hidden</span>`;

              return `
                <tr class="lf-ps-row ${p.status}">
                  <td class="col-status">${getStatusIconHtml(p.status)}</td>
                  <td class="col-id"><a class="lf-ps-id-link" href="${escapeHtml(p.url)}">${escapeHtml(p.problemId)}</a></td>
                  <td class="col-name">
                    <a class="lf-ps-title-link" href="${escapeHtml(p.url)}">${escapeHtml(p.name)}</a>
                  </td>
                  <td class="col-topics"><div class="lf-ps-row-tags">${tagsHtml}</div></td>
                  <td class="col-diff">${getDifficultyPillHtml(p.difficulty, p.difficultyLabel)}</td>
                  <td class="col-rating"><span class="lf-ps-rating-num">${p.rating !== null ? p.rating : '—'}</span></td>
                </tr>
              `;
            })
            .join('')
        : `
          <tr>
            <td colspan="6" class="lf-ps-empty-cell">
              No problems match your active filters.
              <button type="button" class="lf-ps-link-btn" id="lf-ps-empty-reset">Reset all filters</button>
            </td>
          </tr>
        `;

    // Pagination buttons window
    const pageBtns = [];
    const maxButtons = 7;
    let pStart = Math.max(1, state.page - 3);
    let pEnd = Math.min(totalPages, pStart + maxButtons - 1);
    pStart = Math.max(1, pEnd - maxButtons + 1);
    for (let i = pStart; i <= pEnd; i++) {
      pageBtns.push(
        `<button type="button" class="lf-ps-page-btn ${i === state.page ? 'active' : ''}" data-goto-page="${i}">${i}</button>`
      );
    }

    const focusId = doc.activeElement?.id || '';
    const selStart = doc.activeElement?.selectionStart ?? null;
    const selEnd = doc.activeElement?.selectionEnd ?? null;

    wrapper.innerHTML = `
      ${renderSubMenu()}
      <div class="lf-ps-layout">
        ${renderSidebar()}
        <main class="lf-ps-main">
          ${renderDailyAndStats(stats, daily)}

          <div class="lf-ps-toolbar">
            <div class="lf-ps-toolbar-row">
              <div class="lf-ps-search-box">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                <input type="search" id="lf-ps-search-input" placeholder="Search by problem name or ID (e.g. 2305H, Tree)..." value="${escapeHtml(state.search)}" />
              </div>

              <select id="lf-ps-status-select" class="lf-ps-select" aria-label="Status Filter">
                <option value="all" ${state.statuses.length === 0 ? 'selected' : ''}>Status: All</option>
                <option value="solved" ${state.statuses[0] === 'solved' ? 'selected' : ''}>Status: Solved</option>
                <option value="attempted" ${state.statuses[0] === 'attempted' ? 'selected' : ''}>Status: Attempted</option>
                <option value="unsolved" ${state.statuses[0] === 'unsolved' ? 'selected' : ''}>Status: Unsolved</option>
              </select>

              <select id="lf-ps-sort-select" class="lf-ps-select" aria-label="Sort Problems">
                <option value="id_desc" ${state.sortBy === 'id_desc' ? 'selected' : ''}>Sort: Problem ID (Newest)</option>
                <option value="id_asc" ${state.sortBy === 'id_asc' ? 'selected' : ''}>Sort: Problem ID (Oldest)</option>
                <option value="diff_asc" ${state.sortBy === 'diff_asc' ? 'selected' : ''}>Sort: Difficulty (Easy → Hard)</option>
                <option value="diff_desc" ${state.sortBy === 'diff_desc' ? 'selected' : ''}>Sort: Difficulty (Hard → Easy)</option>
                <option value="rating_asc" ${state.sortBy === 'rating_asc' ? 'selected' : ''}>Sort: CF Rating (Low → High)</option>
                <option value="rating_desc" ${state.sortBy === 'rating_desc' ? 'selected' : ''}>Sort: CF Rating (High → Low)</option>
                <option value="name_asc" ${state.sortBy === 'name_asc' ? 'selected' : ''}>Sort: Name (A → Z)</option>
                <option value="name_desc" ${state.sortBy === 'name_desc' ? 'selected' : ''}>Sort: Name (Z → A)</option>
                <option value="solved_desc" ${state.sortBy === 'solved_desc' ? 'selected' : ''}>Sort: Most Solved</option>
              </select>

              <button type="button" class="lf-site-btn lf-ps-mobile-filter-btn" id="lf-ps-open-drawer">
                Topics &amp; Filters${state.topicIds.length ? ` (${state.topicIds.length})` : ''}
              </button>
            </div>

            <div class="lf-ps-toolbar-row secondary">
              <div class="lf-filter-group">
                <button type="button" class="lf-filter-pill ${state.difficulties.length === 0 ? 'active' : ''}" data-quick-diff="all">All</button>
                <button type="button" class="lf-filter-pill ${state.difficulties.length === 1 && state.difficulties[0] === 'easy' ? 'active' : ''}" data-quick-diff="easy">Easy</button>
                <button type="button" class="lf-filter-pill ${state.difficulties.length === 1 && state.difficulties[0] === 'medium' ? 'active' : ''}" data-quick-diff="medium">Medium</button>
                <button type="button" class="lf-filter-pill ${state.difficulties.length === 1 && state.difficulties[0] === 'hard' ? 'active' : ''}" data-quick-diff="hard">Hard</button>
              </div>

              <div class="lf-ps-toolbar-right">
                <label class="lf-ps-toggle-lbl">
                  <input type="checkbox" id="lf-ps-show-tags" ${state.showTags ? 'checked' : ''} />
                  <span>Show Topics</span>
                </label>
                ${activeChipsHtml || state.search ? `<button type="button" class="lf-ps-link-btn" id="lf-ps-reset-all">Reset filters</button>` : ''}
                <button type="button" class="lf-ps-link-btn" id="lf-ps-refresh-api" ${isLoadingArchive ? 'disabled' : ''}>
                  ${isLoadingArchive ? 'Syncing CF archive...' : dataSource === 'api' ? '↻ Refresh' : '↻ Load Full Archive'}
                </button>
              </div>
            </div>

            ${activeChipsHtml ? `<div class="lf-ps-active-chips">${activeChipsHtml}</div>` : ''}
            ${archiveError ? `<div class="lf-ps-archive-note">${escapeHtml(archiveError)}</div>` : ''}
          </div>

          <div class="lf-ps-table-card">
            <div class="lf-ps-table-meta">
              <span>Showing <strong>${totalFiltered === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + state.pageSize, totalFiltered)}</strong> of <strong>${totalFiltered.toLocaleString()}</strong> problems</span>
              <span class="lf-ps-muted">${dataSource === 'api' ? 'Full Codeforces Problemset' : 'Current Codeforces Page'}</span>
            </div>
            <div class="lf-ps-table-scroll">
              <table class="lf-ps-table">
                <thead>
                  <tr>
                    <th class="col-status">Status</th>
                    <th class="col-id">Problem ID</th>
                    <th class="col-name">Problem Name</th>
                    <th class="col-topics">Topics / Tags</th>
                    <th class="col-diff">Difficulty</th>
                    <th class="col-rating">CF Rating</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            <div class="lf-ps-pagination">
              <div class="lf-ps-page-size">
                <span>Rows:</span>
                <select id="lf-ps-pagesize">
                  <option value="25" ${state.pageSize === 25 ? 'selected' : ''}>25</option>
                  <option value="50" ${state.pageSize === 50 ? 'selected' : ''}>50</option>
                  <option value="100" ${state.pageSize === 100 ? 'selected' : ''}>100</option>
                </select>
              </div>
              <div class="lf-ps-page-controls">
                <button type="button" class="lf-ps-page-btn" data-goto-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
                ${pageBtns.join('')}
                <button type="button" class="lf-ps-page-btn" data-goto-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>
              </div>
            </div>
          </div>
        </main>
      </div>
    `;

    wireEvents();

    // Preserve typing focus across re-renders
    if (focusId) {
      const target = doc.getElementById(focusId);
      if (target) {
        target.focus();
        if (selStart !== null && typeof target.setSelectionRange === 'function') {
          try {
            target.setSelectionRange(selStart, selEnd);
          } catch {
            // ignore non-text inputs
          }
        }
      }
    }
  }

  function resetAllFilters() {
    state.difficulties = [];
    state.topicIds = [];
    state.statuses = [];
    state.minRating = '';
    state.maxRating = '';
    state.search = '';
    state.page = 1;
    render();
  }

  function wireEvents() {
    wrapper.querySelector('#lf-ps-search-input')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-topic-search')?.addEventListener('input', (e) => {
      state.topicSearch = e.target.value;
      render();
    });

    wrapper.querySelector('#lf-ps-status-select')?.addEventListener('change', (e) => {
      const val = e.target.value;
      state.statuses = val === 'all' ? [] : [val];
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-sort-select')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-pagesize')?.addEventListener('change', (e) => {
      state.pageSize = Number(e.target.value) || 50;
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-show-tags')?.addEventListener('change', (e) => {
      state.showTags = e.target.checked;
      render();
    });

    wrapper.querySelectorAll('[data-quick-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-quick-diff');
        state.difficulties = val === 'all' ? [] : [val];
        state.page = 1;
        render();
      });
    });

    wrapper.querySelectorAll('[data-side-diff]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const val = chk.getAttribute('data-side-diff');
        if (chk.checked) {
          if (!state.difficulties.includes(val)) state.difficulties.push(val);
        } else {
          state.difficulties = state.difficulties.filter((d) => d !== val);
        }
        state.page = 1;
        render();
      });
    });

    wrapper.querySelector('#lf-ps-min-rating')?.addEventListener('input', (e) => {
      state.minRating = e.target.value;
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-max-rating')?.addEventListener('input', (e) => {
      state.maxRating = e.target.value;
      state.page = 1;
      render();
    });

    wrapper.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [mn, mx] = btn.getAttribute('data-preset').split(':');
        state.minRating = mn;
        state.maxRating = mx;
        state.page = 1;
        render();
      });
    });

    wrapper.querySelectorAll('[data-topic-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-topic-id');
        if (state.topicIds.includes(tid)) {
          state.topicIds = state.topicIds.filter((id) => id !== tid);
        } else {
          state.topicIds.push(tid);
        }
        state.page = 1;
        render();
      });
    });

    wrapper.querySelector('#lf-ps-topic-mode')?.addEventListener('click', () => {
      state.topicMatchMode = state.topicMatchMode === 'all' ? 'any' : 'all';
      state.page = 1;
      render();
    });

    wrapper.querySelector('#lf-ps-more-topics-btn')?.addEventListener('click', () => {
      state.showMoreTopics = !state.showMoreTopics;
      render();
    });

    wrapper.querySelectorAll('[data-clear-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.getAttribute('data-clear-diff');
        state.difficulties = state.difficulties.filter((x) => x !== d);
        state.page = 1;
        render();
      });
    });

    wrapper.querySelectorAll('[data-clear-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = btn.getAttribute('data-clear-status');
        state.statuses = state.statuses.filter((x) => x !== s);
        state.page = 1;
        render();
      });
    });

    wrapper.querySelector('#lf-ps-clear-rating')?.addEventListener('click', () => {
      state.minRating = '';
      state.maxRating = '';
      state.page = 1;
      render();
    });

    wrapper.querySelectorAll('[data-clear-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-clear-topic');
        state.topicIds = state.topicIds.filter((x) => x !== tid);
        state.page = 1;
        render();
      });
    });

    wrapper.querySelector('#lf-ps-reset-all')?.addEventListener('click', resetAllFilters);
    wrapper.querySelector('#lf-ps-empty-reset')?.addEventListener('click', resetAllFilters);

    wrapper.querySelectorAll('[data-goto-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = Number(btn.getAttribute('data-goto-page'));
        if (Number.isFinite(p) && p >= 1) {
          state.page = p;
          render();
          wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    wrapper.querySelector('#lf-ps-open-drawer')?.addEventListener('click', () => {
      state.mobileFiltersOpen = true;
      render();
    });

    wrapper.querySelector('#lf-ps-close-drawer')?.addEventListener('click', () => {
      state.mobileFiltersOpen = false;
      render();
    });

    wrapper.querySelector('#lf-ps-refresh-api')?.addEventListener('click', () => loadFullArchive(true));
  }

  async function loadFullArchive(forceRefresh = false) {
    if (!onFetchProblemsetData || isLoadingArchive) return;
    isLoadingArchive = true;
    archiveError = '';
    render();

    try {
      const { apiResult, statusByKey } = await onFetchProblemsetData({ handle, forceRefresh });
      if (apiResult && Array.isArray(apiResult.problems) && apiResult.problems.length > 0) {
        allProblems = buildProblemsFromApi(apiResult, statusByKey, domProblems, origin);
        topicCatalog = buildTopicCatalog(allProblems);
        dataSource = 'api';
        // Re-resolve initialTag if DOM page didn't have it but API does
        if (initialTag && state.topicIds.length === 0) {
          const match = topicCatalog.all.find((t) => t.cfTags.includes(initialTag));
          if (match) state.topicIds.push(match.id);
        }
      }
    } catch (err) {
      archiveError = `Could not sync full Codeforces archive (${err.message}). Showing problems from current page.`;
    } finally {
      isLoadingArchive = false;
      render();
    }
  }

  render();
  if (onFetchProblemsetData) {
    loadFullArchive(false);
  }

  return {
    refresh: render,
    reloadArchive: () => loadFullArchive(true)
  };
}
