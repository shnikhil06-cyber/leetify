/**
 * Page-specific LeetCode UI enhancers for non-problem Codeforces pages
 * (Problemset, Contests, Contest Dashboard, Status/Submissions, Blogs/Discuss).
 */

import { escapeHtml } from './syntax.js';
import { repairMathLayout } from './workspace.js';
import { mountLeetCodeProblemsetView } from './problemset_view.js';

function getDifficultyBucket(rating) {
  if (!rating) return { bucket: 'unrated', label: 'Unrated', cls: '' };
  if (rating <= 1200) return { bucket: 'easy', label: `*${rating} · Easy`, cls: 'easy' };
  if (rating <= 1800) return { bucket: 'medium', label: `*${rating} · Medium`, cls: 'medium' };
  return { bucket: 'hard', label: `*${rating} · Hard`, cls: 'hard' };
}

export function enhanceProblemsetPage(doc = document, settings = {}) {
  const table = doc.querySelector('table.problems');
  if (!table || table.dataset.lfEnhanced === '1') return;
  table.dataset.lfEnhanced = '1';

  const datatable = table.closest('.datatable');
  const rows = [...table.querySelectorAll('tr')].filter((tr) => tr.querySelector('td'));

  for (const row of rows) {
    const isSolved = row.classList.contains('accepted-problem');
    const isAttempted = row.classList.contains('rejected-problem');
    row.dataset.lfStatus = isSolved ? 'solved' : isAttempted ? 'attempted' : 'todo';

    const ratingSpan = row.querySelector('.ProblemRating');
    const ratingVal = ratingSpan ? parseInt(ratingSpan.textContent.trim(), 10) : 0;
    const diff = getDifficultyBucket(Number.isFinite(ratingVal) ? ratingVal : 0);
    row.dataset.lfDiff = diff.bucket;

    if (ratingSpan && !ratingSpan.dataset.lfBadge) {
      ratingSpan.dataset.lfBadge = '1';
      ratingSpan.innerHTML = `<span class="lf-diff-badge ${diff.cls}">${escapeHtml(diff.label)}</span>`;
    }

    const cells = row.querySelectorAll('td');
    if (cells.length >= 2 && !cells[1].querySelector('.lf-status-badge')) {
      const link = cells[1].querySelector('a');
      if (link && (isSolved || isAttempted)) {
        const badge = doc.createElement('span');
        badge.className = `lf-status-badge ${isSolved ? 'solved' : 'attempted'}`;
        badge.textContent = isSolved ? '✓' : '◔';
        badge.title = isSolved ? 'Solved' : 'Attempted';
        link.parentElement.insertBefore(badge, link);
      }
    }

    // Tag container hiding so commas between tags are also hidden cleanly
    const tagLinks = [...row.querySelectorAll('a[href*="tags="]')];
    if (tagLinks.length > 0) {
      const containers = new Set(tagLinks.map((a) => a.parentElement).filter(Boolean));
      for (const container of containers) {
        const allTagLinks = [...container.querySelectorAll('a')].every((a) =>
          (a.getAttribute('href') || '').includes('tags=')
        );
        if (allTagLinks) {
          container.classList.add('lf-tag-hidden');
        } else {
          tagLinks.forEach((a) => a.classList.add('lf-tag-hidden'));
        }
      }
    }
  }

  if (!settings.showTagsByDefault) {
    doc.body.classList.add('leetify-hide-tags');
  }

  if (datatable && !doc.getElementById('lf-problemset-toolbar')) {
    const toolbar = doc.createElement('div');
    toolbar.id = 'lf-problemset-toolbar';
    toolbar.className = 'lf-site-toolbar';
    toolbar.innerHTML = `
      <div class="lf-filter-group">
        <button type="button" class="lf-filter-pill active" data-diff-filter="all">All</button>
        <button type="button" class="lf-filter-pill" data-diff-filter="easy">Easy (≤1200)</button>
        <button type="button" class="lf-filter-pill" data-diff-filter="medium">Medium (1300–1800)</button>
        <button type="button" class="lf-filter-pill" data-diff-filter="hard">Hard (1900+)</button>
      </div>
      <div class="lf-filter-group">
        <button type="button" class="lf-filter-pill active" data-status-filter="all">Any Status</button>
        <button type="button" class="lf-filter-pill" data-status-filter="solved">Solved</button>
        <button type="button" class="lf-filter-pill" data-status-filter="todo">Todo</button>
        <input type="search" id="lf-ps-filter-input" placeholder="Filter this page..." style="width:165px;" />
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--lfs-text-secondary);cursor:pointer;">
          <input type="checkbox" id="lf-ps-tags-chk" ${settings.showTagsByDefault ? 'checked' : ''} />
          <span>Show Tags</span>
        </label>
      </div>
    `;

    datatable.parentNode.insertBefore(toolbar, datatable);

    let activeDiff = 'all';
    let activeStatus = 'all';
    let queryText = '';

    const applyFilters = () => {
      const q = queryText.trim().toLowerCase();
      for (const row of rows) {
        const diffOk = activeDiff === 'all' || row.dataset.lfDiff === activeDiff;
        const statusOk =
          activeStatus === 'all' ||
          (activeStatus === 'solved' && row.dataset.lfStatus === 'solved') ||
          (activeStatus === 'todo' && row.dataset.lfStatus !== 'solved');
        const textOk = !q || row.textContent.toLowerCase().includes(q);
        row.style.display = diffOk && statusOk && textOk ? '' : 'none';
      }
    };

    toolbar.querySelectorAll('[data-diff-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDiff = btn.getAttribute('data-diff-filter');
        toolbar.querySelectorAll('[data-diff-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        applyFilters();
      });
    });

    toolbar.querySelectorAll('[data-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeStatus = btn.getAttribute('data-status-filter');
        toolbar.querySelectorAll('[data-status-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        applyFilters();
      });
    });

    toolbar.querySelector('#lf-ps-filter-input')?.addEventListener('input', (e) => {
      queryText = e.target.value;
      applyFilters();
    });

    toolbar.querySelector('#lf-ps-tags-chk')?.addEventListener('change', (e) => {
      doc.body.classList.toggle('leetify-hide-tags', !e.target.checked);
    });
  }
}

export function enhanceContestsPage(doc = document) {
  const contestList = doc.querySelector('.contestList');
  if (!contestList || contestList.dataset.lfEnhanced === '1') return;
  contestList.dataset.lfEnhanced = '1';

  const tables = [...contestList.querySelectorAll('.datatable')];
  if (tables.length === 0) return;

  // First datatable holds Current or Upcoming Contests
  const upcomingDt = tables[0];
  const caption = upcomingDt.querySelector('div:first-child')?.textContent || '';
  if (!/current|upcoming/i.test(caption)) return;

  const rows = [...upcomingDt.querySelectorAll('tr[data-contestId]')];
  if (rows.length === 0) return;

  const grid = doc.createElement('div');
  grid.id = 'lf-upcoming-contests-grid';
  grid.className = 'lf-contest-cards-grid';

  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 4) continue;

    const titleCell = cells[0];
    const titleClone = titleCell.cloneNode(true);
    titleClone.querySelectorAll('br').forEach((b) => b.replaceWith(' '));
    const titleText = titleClone.querySelector('a')?.textContent?.trim() || titleClone.textContent.replace(/\s+/g, ' ').trim();

    const startText = cells[2]?.textContent?.replace(/\s+/g, ' ').trim() || '';
    const lengthText = cells[3]?.textContent?.replace(/\s+/g, ' ').trim() || '';
    const stateText = cells[4]?.textContent?.replace(/\s+/g, ' ').trim() || '';

    const actions = [];
    row.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href');
      const label = a.textContent.replace(/\s+/g, ' ').trim();
      if (href && label && label !== titleText && !/announcements?/i.test(label)) {
        actions.push({ href, label });
      }
    });
    const mainHref = titleCell.querySelector('a')?.getAttribute('href');
    if (mainHref && actions.length === 0) {
      actions.push({ href: mainHref, label: 'Open Contest' });
    }

    const card = doc.createElement('div');
    card.className = 'lf-contest-card';
    card.innerHTML = `
      <div>
        <div class="lf-contest-card-title">${escapeHtml(titleText)}</div>
        <div class="lf-contest-card-meta" style="margin-top:6px;">
          ${startText ? `<span>Starts: ${escapeHtml(startText)}</span>` : ''}
          ${lengthText ? `<span>Duration: ${escapeHtml(lengthText)}</span>` : ''}
          ${stateText ? `<span style="color:var(--lfs-accent);font-weight:600;">${escapeHtml(stateText)}</span>` : ''}
        </div>
      </div>
      <div class="lf-contest-card-actions">
        ${actions
          .slice(0, 3)
          .map(
            (act, idx) =>
              `<a class="lf-contest-action-btn ${idx > 0 ? 'secondary' : ''}" href="${escapeHtml(act.href)}">${escapeHtml(act.label)}</a>`
          )
          .join('')}
      </div>
    `;
    grid.appendChild(card);
  }

  if (grid.children.length > 0) {
    upcomingDt.parentNode.insertBefore(grid, upcomingDt);
    upcomingDt.classList.add('lf-upcoming-raw-hidden');
  }
}

export function enhanceContestDashboard(doc = document) {
  const pageContent = doc.getElementById('pageContent');
  if (!pageContent || pageContent.dataset.lfContestBanner === '1') return;
  pageContent.dataset.lfContestBanner = '1';

  const contestTitle =
    doc.querySelector('#sidebar .rtable a[href*="/contest/"], #sidebar .rtable a[href*="/gym/"]')?.textContent?.trim() ||
    '';
  const phase = doc.querySelector('#sidebar .contest-state-phase')?.textContent?.trim() || '';
  const countdown = doc.querySelector('#sidebar .countdown')?.textContent?.trim() || '';

  if (contestTitle) {
    const banner = doc.createElement('div');
    banner.id = 'lf-contest-dashboard-banner';
    banner.className = 'lf-contest-banner';
    banner.innerHTML = `
      <div>
        <h2>${escapeHtml(contestTitle)}</h2>
        <p>${escapeHtml([phase, countdown ? `Remaining: ${countdown}` : ''].filter(Boolean).join(' · ') || 'Contest Problems')}</p>
      </div>
    `;
    const subMenu = pageContent.querySelector('.second-level-menu');
    if (subMenu && subMenu.nextSibling) {
      pageContent.insertBefore(banner, subMenu.nextSibling);
    } else {
      pageContent.prepend(banner);
    }
  }

  enhanceProblemsetPage(doc, { showTagsByDefault: true });
}

export function enhanceStatusPage(doc = document) {
  const table = doc.querySelector('.status-frame-datatable');
  if (!table) return;

  table.querySelectorAll('.verdict-accepted, .verdict-rejected, .verdict-waiting').forEach((el) => {
    if (el.dataset.lfPill === '1') return;
    el.dataset.lfPill = '1';
    const cls = el.classList.contains('verdict-accepted')
      ? 'ok'
      : el.classList.contains('verdict-rejected')
        ? 'bad'
        : 'wait';
    el.classList.add('lf-verdict-pill', cls);
  });
}

export function enhanceSiteMath(doc = document) {
  const pageContent = doc.getElementById('pageContent');
  if (!pageContent) return;
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => repairMathLayout(pageContent));
  } else {
    repairMathLayout(pageContent);
  }
}

export function runPageEnhancers(pageInfo, settings, doc = document, helpers = {}) {
  enhanceSiteMath(doc);
  if (pageInfo.type === 'problemset' && doc.querySelector('table.problems')) {
    mountLeetCodeProblemsetView({
      doc,
      origin: helpers.origin || doc.location?.origin || 'https://codeforces.com',
      handle: helpers.handle || null,
      settings,
      onFetchProblemsetData: helpers.onFetchProblemsetData || null
    });
  } else if (pageInfo.type === 'contests') {
    enhanceContestsPage(doc);
  } else if (pageInfo.type === 'contest_dashboard') {
    enhanceContestDashboard(doc);
  } else if (pageInfo.type === 'status') {
    enhanceStatusPage(doc);
  }
}
