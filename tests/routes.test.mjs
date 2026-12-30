import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCodeforcesPage, resolveQuickSearchDestination } from '../src/shared/routes.js';

test('classifyCodeforcesPage routes every Codeforces section accurately', () => {
  assert.equal(classifyCodeforcesPage('https://codeforces.com/problemset/problem/2044/B').type, 'problem');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/contest/2301/problem/D').type, 'problem');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/problemset').type, 'problemset');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/problemset/page/2?tags=dp').type, 'problemset');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/contests').type, 'contests');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/contest/2301').type, 'contest_dashboard');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/contest/2301/standings').type, 'standings');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/problemset/status').type, 'status');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/contest/2301/my').type, 'status');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/profile/tourist').type, 'profile');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/').type, 'discuss');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/blog/entry/12345').type, 'discuss');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/ratings').type, 'ratings');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/gyms').type, 'gym');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/edu/courses').type, 'edu');
});

test('classifyCodeforcesPage skips auth, API, and Cloudflare challenge routes', () => {
  assert.equal(classifyCodeforcesPage('https://codeforces.com/enter').type, 'skip');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/register').type, 'skip');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/api/user.info?handles=tourist').type, 'skip');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/data/customtest').type, 'skip');
  assert.equal(classifyCodeforcesPage('https://codeforces.com/cdn-cgi/l/chk_captcha').type, 'skip');
});

test('classifyCodeforcesPage does not skip /problemset when #pageContent is present even with turnstile', () => {
  const mockDoc = {
    querySelector(sel) {
      if (sel === '#pageContent') return {};
      if (sel === '#challenge-form') return null;
      return null;
    }
  };
  assert.equal(classifyCodeforcesPage('https://codeforces.com/problemset', mockDoc).type, 'problemset');
});

test('resolveQuickSearchDestination jumps to problem, contest, handle, or search', () => {
  assert.equal(
    resolveQuickSearchDestination('2044B'),
    'https://codeforces.com/problemset/problem/2044/B'
  );
  assert.equal(
    resolveQuickSearchDestination('1999/c1'),
    'https://codeforces.com/problemset/problem/1999/C1'
  );
  assert.equal(
    resolveQuickSearchDestination('2301'),
    'https://codeforces.com/contest/2301'
  );
  assert.equal(
    resolveQuickSearchDestination('@tourist'),
    'https://codeforces.com/profile/tourist'
  );
  assert.equal(
    resolveQuickSearchDestination('binary search'),
    'https://codeforces.com/problemset?order=BY_SOLVED_DESC&search=binary%20search'
  );
});
