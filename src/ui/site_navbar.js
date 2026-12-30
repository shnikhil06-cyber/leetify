/**
 * Persistent LeetCode-style top navigation bar for all non-problem Codeforces pages.
 */

import { escapeHtml } from './syntax.js';
import { resolveQuickSearchDestination, SITE_NAV_ITEMS } from '../shared/routes.js';

export function mountSiteNavbar({
  origin,
  activeNavId,
  handle,
  theme = 'dark',
  contestTimer = { contestPhase: '', countdown: '' },
  onToggleTheme,
  onSwitchToClassic
}) {
  const existing = document.getElementById('leetify-site-navbar');
  if (existing) existing.remove();

  const iconUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('icons/icon48.png')
      : '';

  const nav = document.createElement('header');
  nav.id = 'leetify-site-navbar';
  nav.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');

  const linksHtml = SITE_NAV_ITEMS.map((item) => {
    const activeCls = item.id === activeNavId ? 'active' : '';
    return `<a class="lf-site-nav-link ${activeCls}" href="${escapeHtml(origin + item.path)}">${escapeHtml(item.label)}</a>`;
  }).join('');

  nav.innerHTML = `
    <div class="lf-site-nav-inner">
      <div class="lf-site-nav-left">
        <a class="lf-site-brand" href="${escapeHtml(origin)}">
          ${iconUrl ? `<img src="${escapeHtml(iconUrl)}" alt="" />` : ''}
          <span>Leetify</span>
        </a>
        <nav class="lf-site-nav-links" aria-label="Codeforces Navigation">
          ${linksHtml}
        </nav>
      </div>

      <div class="lf-site-nav-right">
        <form class="lf-site-search" id="lf-site-search-form" role="search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="text" id="lf-site-search-input" placeholder="Jump: 2044B, @user..." aria-label="Quick Jump or Search" />
        </form>
        <span class="lf-contest-timer-pill" id="lf-site-contest-timer" style="display:none;"></span>
        ${
          handle
            ? `<a class="lf-site-user-btn" href="${escapeHtml(`${origin}/profile/${encodeURIComponent(handle)}`)}">@${escapeHtml(handle)}</a>`
            : `<a class="lf-site-user-btn" href="${escapeHtml(`${origin}/enter`)}">Sign In</a>`
        }
        <button type="button" class="lf-site-btn" id="lf-site-theme-btn">${theme === 'light' ? 'Dark' : 'Light'}</button>
        <button type="button" class="lf-site-btn" id="lf-site-classic-btn">Classic CF</button>
      </div>
    </div>
  `;

  document.body.prepend(nav);

  const timerEl = nav.querySelector('#lf-site-contest-timer');
  const themeBtn = nav.querySelector('#lf-site-theme-btn');
  const classicBtn = nav.querySelector('#lf-site-classic-btn');
  const searchForm = nav.querySelector('#lf-site-search-form');
  const searchInput = nav.querySelector('#lf-site-search-input');

  function updateContestTimer({ contestPhase = '', countdown = '' } = {}) {
    if (!timerEl) return;
    if (countdown) {
      timerEl.style.display = 'inline-flex';
      timerEl.classList.remove('phase-only');
      timerEl.textContent = `⏱ ${countdown}`;
      timerEl.title = contestPhase ? `${contestPhase} — Remaining time` : 'Remaining contest time';
    } else if (contestPhase) {
      timerEl.style.display = 'inline-flex';
      timerEl.classList.add('phase-only');
      timerEl.textContent = contestPhase;
      timerEl.title = contestPhase;
    } else {
      timerEl.style.display = 'none';
    }
  }

  updateContestTimer(contestTimer);

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const dest = resolveQuickSearchDestination(searchInput.value, origin);
    if (dest) window.location.href = dest;
  });

  themeBtn.addEventListener('click', () => onToggleTheme());
  classicBtn.addEventListener('click', () => onSwitchToClassic());

  return {
    element: nav,
    updateContestTimer,
    setTheme(nextTheme) {
      nav.setAttribute('data-theme', nextTheme === 'light' ? 'light' : 'dark');
      themeBtn.textContent = nextTheme === 'light' ? 'Dark' : 'Light';
    }
  };
}
