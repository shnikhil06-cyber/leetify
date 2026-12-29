import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProblemUrl } from '../src/content/parser.js';
import {
  getDefaultTemplate,
  isLegacyDefaultTemplate,
  LANGUAGES,
  resolveCodeforcesProgramTypeId
} from '../src/shared/languages.js';

test('parseProblemUrl parses problemset, contest, gym, and edu URLs', () => {
  const p1 = parseProblemUrl('https://codeforces.com/problemset/problem/2044/B');
  assert.equal(p1.scope, 'problemset');
  assert.equal(p1.contestId, '2044');
  assert.equal(p1.problemIndex, 'B');
  assert.equal(p1.problemKey, '2044B');

  const p2 = parseProblemUrl('https://codeforces.com/contest/1999/problem/c');
  assert.equal(p2.scope, 'contest');
  assert.equal(p2.problemIndex, 'C');
  assert.equal(p2.submitUrl, 'https://codeforces.com/contest/1999/submit');

  const p3 = parseProblemUrl('https://codeforces.com/gym/104000/problem/A');
  assert.equal(p3.scope, 'gym');
  assert.equal(p3.contestId, '104000');

  const p4 = parseProblemUrl('https://codeforces.com/edu/course/2/lesson/4/practice/contest/273169/problem/A');
  assert.equal(p4.scope, 'edu');
  assert.equal(p4.contestId, '273169');

  assert.equal(parseProblemUrl('https://codeforces.com/contest/1999/standings'), null);
});

test('resolveCodeforcesProgramTypeId matches live compiler option labels', () => {
  const opts = [
    { value: '54', label: 'GNU G++17 7.3.0' },
    { value: '89', label: 'GNU G++20 13.2 (64 bit, winlibs)' },
    { value: '91', label: 'GNU G++23 14.2 (64 bit, msys2)' },
    { value: '31', label: 'Python 3.8.10' },
    { value: '70', label: 'PyPy 3.10 (7.3.15, 64bit)' }
  ];
  assert.equal(resolveCodeforcesProgramTypeId('cpp20', opts), '89');
  assert.equal(resolveCodeforcesProgramTypeId('cpp23', opts), '91');
  assert.equal(resolveCodeforcesProgramTypeId('python3', opts), '31');
  assert.equal(resolveCodeforcesProgramTypeId('pypy3', opts), '70');
});

test('default templates are blank with no unwanted boilerplate and legacy templates are detected', () => {
  for (const lang of LANGUAGES) {
    assert.equal(getDefaultTemplate(lang.id, true), '');
    assert.equal(getDefaultTemplate(lang.id, false), '');
  }
  const legacyPy = `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    it = iter(data)\n    t = int(next(it))\n    out = []\n    for _ in range(t):\n        pass\n    print("\\n".join(map(str, out)))\n\nif __name__ == "__main__":\n    solve()\n`;
  assert.equal(isLegacyDefaultTemplate(legacyPy), true);
  assert.equal(isLegacyDefaultTemplate('t = int(input())\nprint(t)\n'), false);
});
