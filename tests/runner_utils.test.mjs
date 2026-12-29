import test from 'node:test';
import assert from 'node:assert/strict';
import { compareOutputs, normalizeOutput } from '../src/shared/comparator.js';
import {
  buildBatchedStdin,
  canBatchSliceCases,
  evaluateRunResults,
  prepareStdinForCase,
  sliceBatchedStdout
} from '../src/shared/runner_utils.js';

test('normalizeOutput strips trailing spaces and trailing blank lines', () => {
  assert.equal(normalizeOutput('YES  \r\nNO\t\r\n\n'), 'YES\nNO');
});

test('compareOutputs handles exact, whitespace-normalized, and mismatched outputs', () => {
  assert.equal(compareOutputs('1 2 3 \n', '1 2 3').matched, true);
  assert.equal(compareOutputs('1   2\n3', '1 2 3').matched, true);
  const diff = compareOutputs('1\n99', '1\n2');
  assert.equal(diff.matched, false);
  assert.equal(diff.lineDiffs.length, 1);
  assert.equal(diff.lineDiffs[0].line, 2);
});

test('prepareStdinForCase wraps t=1 only when hasTestCountHeader and prependTestCount are true', () => {
  assert.equal(prepareStdinForCase('3\n1 2 3', { hasTestCountHeader: true, prependTestCount: true }), '1\n3\n1 2 3\n');
  assert.equal(prepareStdinForCase('3\n1 2 3', { hasTestCountHeader: true, prependTestCount: false }), '3\n1 2 3\n');
  assert.equal(prepareStdinForCase('3\n1 2 3', { hasTestCountHeader: false, prependTestCount: true }), '3\n1 2 3\n');
});

test('buildBatchedStdin and sliceBatchedStdout roundtrip cleanly', () => {
  const cases = [
    { id: 'c1', label: 'Case 1', input: '3\n1 2 3', expectedOutput: '6', hasTestCountHeader: true, outputSplitResolved: true },
    { id: 'c2', label: 'Case 2', input: '2\n4 5', expectedOutput: 'YES\n4 5', hasTestCountHeader: true, outputSplitResolved: true }
  ];
  assert.equal(canBatchSliceCases(cases), true);
  assert.equal(buildBatchedStdin(cases), '2\n3\n1 2 3\n2\n4 5\n');

  const sliced = sliceBatchedStdout('6\nYES\n4 5\n', cases);
  assert.equal(sliced.sliced, true);
  assert.deepEqual(sliced.perCaseOutputs, ['6', 'YES\n4 5']);

  const mismatch = sliceBatchedStdout('6\nYES\n', cases);
  assert.equal(mismatch.sliced, false);
});

test('evaluateRunResults computes Accepted, Wrong Answer, CE, TLE, and RTE verdicts', () => {
  const cases = [
    { id: '1', label: 'Case 1', input: '2', expectedOutput: '4', outputSplitResolved: true },
    { id: '2', label: 'Case 2', input: '3', expectedOutput: '9', outputSplitResolved: true }
  ];

  const ac = evaluateRunResults(cases, [
    { status: 'OK', stdout: '4\n', timeMs: 12 },
    { status: 'OK', stdout: '9\n', timeMs: 14 }
  ], 'Local');
  assert.equal(ac.overallVerdict, 'Accepted');
  assert.equal(ac.overallOk, true);
  assert.equal(ac.passedCount, 2);

  const wa = evaluateRunResults(cases, [
    { status: 'OK', stdout: '4\n' },
    { status: 'OK', stdout: '8\n' }
  ]);
  assert.equal(wa.overallVerdict, 'Wrong Answer');
  assert.equal(wa.passedCount, 1);

  const ce = evaluateRunResults(cases, [{ status: 'CE', compileError: 'syntax error' }]);
  assert.equal(ce.overallVerdict, 'Compile Error');

  const tle = evaluateRunResults(cases, [{ status: 'OK', stdout: '4' }, { status: 'TLE', stderr: 'timeout' }]);
  assert.equal(tle.overallVerdict, 'Time Limit Exceeded');

  const rte = evaluateRunResults(cases, [{ status: 'RTE', exitCode: 139, stderr: 'segfault' }, { status: 'OK', stdout: '9' }]);
  assert.equal(rte.overallVerdict, 'Runtime Error');
});
