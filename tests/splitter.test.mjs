import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSamplePair, splitAllSamples } from '../src/shared/splitter.js';

test('splits 7 test cases accurately using Codeforces .test-example-line DOM groups', () => {
  const inputLineGroups = {
    0: ['7'],
    1: ['3', '1 2 3'],
    2: ['1', '9'],
    3: ['4', '5 5 5 5'],
    4: ['2', '10 20'],
    5: ['5', '1 3 5 7 9'],
    6: ['3', '0 0 1'],
    7: ['2', '4 8']
  };
  const rawInput = Object.values(inputLineGroups).flat().join('\n');
  const rawOutput = ['6', '9', '20', '30', '25', '1', '12'].join('\n');

  const res = splitSamplePair({ rawInput, rawOutput, inputLineGroups });
  assert.equal(res.hasTestCountHeader, true);
  assert.equal(res.testCount, 7);
  assert.equal(res.inputConfidence, 'exact');
  assert.equal(res.outputConfidence, 'exact');
  assert.equal(res.cases.length, 7);
  assert.equal(res.cases[0].input, '3\n1 2 3');
  assert.equal(res.cases[0].expectedOutput, '6');
  assert.equal(res.cases[4].input, '5\n1 3 5 7 9');
  assert.equal(res.cases[4].expectedOutput, '25');
  assert.equal(res.cases[6].input, '2\n4 8');
  assert.equal(res.cases[6].expectedOutput, '12');
});

test('splits 7 fixed-2-line array test cases heuristically without DOM groups', () => {
  const rawInput = [
    '7',
    '3', '1 2 3',
    '2', '4 5',
    '1', '10',
    '4', '1 1 2 2',
    '5', '9 8 7 6 5',
    '2', '0 0',
    '3', '7 8 9'
  ].join('\n');
  const rawOutput = ['YES', 'NO', 'YES', 'YES', 'NO', 'YES', 'NO'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'The first line contains a single integer t — the number of test cases.'
  });

  assert.equal(res.hasTestCountHeader, true);
  assert.equal(res.testCount, 7);
  assert.equal(res.cases.length, 7);
  assert.equal(res.cases[2].input, '1\n10');
  assert.equal(res.cases[2].expectedOutput, 'YES');
  assert.equal(res.cases[6].input, '3\n7 8 9');
  assert.equal(res.cases[6].expectedOutput, 'NO');
});

test('splits variable-length graph test cases (n m followed by m edge lines)', () => {
  const rawInput = [
    '3',
    '3 2',
    '1 2',
    '2 3',
    '4 1',
    '1 4',
    '2 0'
  ].join('\n');
  const rawOutput = ['2', '1', '0'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Each test case contains n and m, followed by m lines describing edges.'
  });

  assert.equal(res.testCount, 3);
  assert.equal(res.cases[0].input, '3 2\n1 2\n2 3');
  assert.equal(res.cases[1].input, '4 1\n1 4');
  assert.equal(res.cases[2].input, '2 0');
  assert.deepEqual(res.cases.map((c) => c.expectedOutput), ['2', '1', '0']);
});

test('splits variable-length tree test cases (n followed by n - 1 edges)', () => {
  const rawInput = [
    '3',
    '4',
    '1 2',
    '2 3',
    '3 4',
    '2',
    '1 2',
    '3',
    '1 2',
    '1 3'
  ].join('\n');
  const rawOutput = ['4', '2', '3'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Each test case has integer n followed by n - 1 lines.'
  });

  assert.equal(res.testCount, 3);
  assert.equal(res.cases[0].input, '4\n1 2\n2 3\n3 4');
  assert.equal(res.cases[1].input, '2\n1 2');
  assert.equal(res.cases[2].input, '3\n1 2\n1 3');
});

test('splits variable-length grid + queries test cases (header n + array + q + q lines)', () => {
  const rawInput = [
    '2',
    '3',
    '1 2 3',
    '2',
    '1 2',
    '2 3',
    '4',
    '10 20 30 40',
    '1',
    '1 4'
  ].join('\n');
  const rawOutput = ['3\n5', '100'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Each test case starts with n, array a, then q queries.'
  });

  assert.equal(res.testCount, 2);
  assert.equal(res.cases[0].input, '3\n1 2 3\n2\n1 2\n2 3');
  assert.equal(res.cases[1].input, '4\n10 20 30 40\n1\n1 4');
});

test('does NOT misclassify a single-test-case problem as multi-test when output is 1 line', () => {
  const rawInput = [
    '3',
    '1 2',
    '3 4',
    '5 6'
  ].join('\n');
  const rawOutput = '21';

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'The first line contains n, followed by n pairs of integers.'
  });

  assert.equal(res.hasTestCountHeader, false);
  assert.equal(res.testCount, 1);
  assert.equal(res.cases.length, 1);
  assert.equal(res.cases[0].input, rawInput);
  assert.equal(res.cases[0].expectedOutput, '21');
});

test('splits variable-length YES/NO + construction outputs cleanly', () => {
  const rawInput = [
    '4',
    '3',
    '2',
    '4',
    '1'
  ].join('\n');
  const rawOutput = [
    'YES',
    '1 2 3',
    'NO',
    'YES',
    '4 3 2 1',
    'NO'
  ].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Each test case consists of one integer n.'
  });

  assert.equal(res.cases.length, 4);
  assert.equal(res.cases[0].expectedOutput, 'YES\n1 2 3');
  assert.equal(res.cases[1].expectedOutput, 'NO');
  assert.equal(res.cases[2].expectedOutput, 'YES\n4 3 2 1');
  assert.equal(res.cases[3].expectedOutput, 'NO');
});

test('splits k-prefixed variable-length outputs cleanly', () => {
  const rawInput = ['3', '5', '1', '4'].join('\n');
  const rawOutput = ['2', '1 5', '0', '3', '1 2 4'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Number of test cases t.'
  });

  assert.equal(res.cases.length, 3);
  assert.equal(res.cases[0].expectedOutput, '2\n1 5');
  assert.equal(res.cases[1].expectedOutput, '0');
  assert.equal(res.cases[2].expectedOutput, '3\n1 2 4');
});

test('splits input-driven n_i-line outputs cleanly', () => {
  const rawInput = [
    '2',
    '2',
    'a',
    'b',
    '3',
    'c',
    'd',
    'e'
  ].join('\n');
  const rawOutput = ['1', '2', '3', '4', '5'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'Each test case contains integer n and n lines.'
  });

  assert.equal(res.cases.length, 2);
  assert.equal(res.cases[0].expectedOutput, '1\n2');
  assert.equal(res.cases[1].expectedOutput, '3\n4\n5');
});

test('falls back cleanly to unsplit output without misaligning irregular outputs', () => {
  const rawInput = ['3', '1', '2', '3'].join('\n');
  const rawOutput = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].join('\n');

  const res = splitSamplePair({
    rawInput,
    rawOutput,
    inputSpecText: 'First line contains t, the number of test cases.'
  });

  assert.equal(res.cases.length, 3);
  assert.equal(res.outputConfidence, 'unsplit');
  assert.equal(res.cases[0].outputSplitResolved, false);
});

test('labels multi-sample problems with Case 1.x and Case 2.x', () => {
  const samples = [
    {
      rawInput: '2\n1 2\n3 4',
      rawOutput: '3\n7'
    },
    {
      rawInput: '3\n10\n20\n30',
      rawOutput: '10\n20\n30'
    }
  ];
  const { flatCases, hasAnyTestCountHeader } = splitAllSamples(
    samples,
    'First line contains number of test cases t.'
  );
  assert.equal(hasAnyTestCountHeader, true);
  assert.equal(flatCases.length, 5);
  assert.deepEqual(
    flatCases.map((c) => c.label),
    ['Case 1.1', 'Case 1.2', 'Case 2.1', 'Case 2.2', 'Case 2.3']
  );
});
