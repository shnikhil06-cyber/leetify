/**
 * Route classification and quick problem jump parser for Codeforces URLs.
 */

import { parseProblemUrl } from '../content/parser.js';

export const SITE_NAV_ITEMS = [
  { id: 'explore', label: 'Explore', path: '/' },
  { id: 'problems', label: 'Problems', path: '/problemset' },
  { id: 'contests', label: 'Contests', path: '/contests' },
  { id: 'submissions', label: 'Submissions', path: '/problemset/status' },
  { id: 'discuss', label: 'Discuss', path: '/top' },
  { id: 'rating', label: 'Rating', path: '/ratings' },
  { id: 'gym', label: 'Gym', path: '/gyms' },
  { id: 'edu', label: 'Edu', path: '/edu/courses' }
];

export function classifyCodeforcesPage(urlString, doc = null) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return { type: 'unknown', navId: null };
  }

  const path = url.pathname;

  // Never alter auth, captcha, raw API, or non-standard endpoints
  if (
    /^\/(api|data|cdn-cgi)\b/i.test(path) ||
    /^\/(enter|register|passwordRecovery)\b/i.test(path)
  ) {
    return { type: 'skip', navId: null };
  }

  if (doc) {
    // Only skip if this is a full-page Cloudflare challenge (no #pageContent rendered)
    const hasPageContent = Boolean(doc.querySelector('#pageContent'));
    const isFullChallenge = Boolean(doc.querySelector('#challenge-form'));
    if (isFullChallenge || (!hasPageContent && !doc.querySelector('#body'))) {
      return { type: 'skip', navId: null };
    }
  }

  const problemInfo = parseProblemUrl(urlString);
  if (problemInfo && (!doc || doc.querySelector('.problem-statement'))) {
    return { type: 'problem', navId: problemInfo.scope === 'gym' ? 'gym' : 'problems', problemInfo };
  }

  if (/^\/problemset\/status/i.test(path) || /^\/contest\/\d+\/(status|my)/i.test(path) || /^\/submissions\//i.test(path)) {
    return { type: 'status', navId: 'submissions' };
  }

  if (/^\/problemset/i.test(path)) {
    return { type: 'problemset', navId: 'problems' };
  }

  if (/^\/contests\b/i.test(path)) {
    return { type: 'contests', navId: 'contests' };
  }

  if (/^\/contest\/\d+\/standings/i.test(path) || /^\/gym\/\d+\/standings/i.test(path)) {
    return { type: 'standings', navId: 'contests' };
  }

  if (/^\/contest\/\d+\/?$/i.test(path) || /^\/gym\/\d+\/?$/i.test(path)) {
    return { type: 'contest_dashboard', navId: /^\/gym/i.test(path) ? 'gym' : 'contests' };
  }

  if (/^\/profile\//i.test(path)) {
    return { type: 'profile', navId: null };
  }

  if (/^\/(blog|topic|top|recent-actions|catalog)/i.test(path) || path === '/') {
    return { type: 'discuss', navId: path === '/' ? 'explore' : 'discuss' };
  }

  if (/^\/ratings/i.test(path)) {
    return { type: 'ratings', navId: 'rating' };
  }

  if (/^\/gyms?\b/i.test(path)) {
    return { type: 'gym', navId: 'gym' };
  }

  if (/^\/edu\b/i.test(path)) {
    return { type: 'edu', navId: 'edu' };
  }

  return { type: 'generic', navId: null };
}

/**
 * Resolves quick-jump queries like "2044B", "2044/B", "1999 C", or general search text.
 */
export function resolveQuickSearchDestination(query, origin = 'https://codeforces.com') {
  const q = String(query || '').trim();
  if (!q) return null;

  // Match Codeforces problem codes like 2044B, 2044/B, 2044 B, 1999C1
  const codeMatch = q.match(/^(\d{1,5})\s*[/\s-]?\s*([A-Za-z]\d?)$/);
  if (codeMatch) {
    return `${origin}/problemset/problem/${codeMatch[1]}/${codeMatch[2].toUpperCase()}`;
  }

  // Match pure contest ID like 2044
  if (/^\d{1,5}$/.test(q)) {
    return `${origin}/contest/${q}`;
  }

  // Handle lookup starting with @handle
  if (q.startsWith('@') && q.length > 1) {
    return `${origin}/profile/${encodeURIComponent(q.slice(1))}`;
  }

  return `${origin}/problemset?order=BY_SOLVED_DESC&search=${encodeURIComponent(q)}`;
}
