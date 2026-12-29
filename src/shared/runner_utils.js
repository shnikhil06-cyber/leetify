/**
 * Pure execution helpers: stdin wrapping, batched multi-test execution slicing,
 * and verdict aggregation.
 */

import { compareOutputs, normalizeOutput } from './comparator.js';

export function prepareStdinForCase(caseInput, { hasTestCountHeader = false, prependTestCount = true } = {}) {
  const clean = (caseInput ?? '').replace(/\r\n/g, '\n').trimEnd();
  if (hasTestCountHeader && prependTestCount) {
    return `1\n${clean}\n`;
  }
  return clean ? `${clean}\n` : '';
}

export function buildBatchedStdin(cases) {
  const body = cases.map((c) => (c.input ?? '').replace(/\r\n/g, '\n').trimEnd()).join('\n');
  return `${cases.length}\n${body}\n`;
}

/**
 * Checks whether all cases in a batch have known line counts for expectedOutput,
 * enabling clean slicing of a single batched stdout back into per-case outputs.
 */
export function canBatchSliceCases(cases) {
  if (!Array.isArray(cases) || cases.length <= 1) return false;
  return cases.every(
    (c) =>
      c.hasTestCountHeader &&
      c.outputSplitResolved !== false &&
      typeof c.expectedOutput === 'string' &&
      normalizeOutput(c.expectedOutput) !== ''
  );
}

/**
 * Slices a batched stdout string across `cases` using each case's expected line count.
 */
export function sliceBatchedStdout(fullStdout, cases) {
  const norm = normalizeOutput(fullStdout);
  const actualLines = norm === '' ? [] : norm.split('\n');
  const expectedCounts = cases.map((c) => {
    const expNorm = normalizeOutput(c.expectedOutput);
    return expNorm === '' ? 0 : expNorm.split('\n').length;
  });

  const totalExpected = expectedCounts.reduce((a, b) => a + b, 0);
  if (actualLines.length !== totalExpected) {
    return {
      sliced: false,
      totalActualLines: actualLines.length,
      totalExpectedLines: totalExpected,
      perCaseOutputs: null
    };
  }

  let offset = 0;
  const perCaseOutputs = expectedCounts.map((count) => {
    const chunk = actualLines.slice(offset, offset + count).join('\n');
    offset += count;
    return chunk;
  });

  return {
    sliced: true,
    totalActualLines: actualLines.length,
    totalExpectedLines: totalExpected,
    perCaseOutputs
  };
}

/**
 * Evaluates raw per-case execution results against expected outputs and returns
 * a structured summary compatible with the Test Result UI.
 */
export function evaluateRunResults(cases, execResults, runnerName = '') {
  const compileError = execResults.find((r) => r.status === 'CE')?.compileError || '';
  if (compileError) {
    return {
      overallVerdict: 'Compile Error',
      overallOk: false,
      passedCount: 0,
      totalCount: cases.length,
      compileError,
      runnerName,
      caseResults: cases.map((c, idx) => ({
        caseId: c.id,
        label: c.label,
        input: c.input,
        expectedOutput: c.expectedOutput,
        actualOutput: '',
        stderr: execResults[idx]?.stderr || '',
        timeMs: execResults[idx]?.timeMs ?? null,
        memoryKb: execResults[idx]?.memoryKb ?? null,
        status: 'CE',
        passed: false,
        lineDiffs: []
      }))
    };
  }

  let passedCount = 0;
  let hasTle = false;
  let hasRte = false;

  const caseResults = cases.map((c, idx) => {
    const res = execResults[idx] || { status: 'RTE', stdout: '', stderr: 'Missing result' };
    if (res.status === 'TLE') {
      hasTle = true;
      return {
        caseId: c.id,
        label: c.label,
        input: c.input,
        expectedOutput: c.expectedOutput,
        actualOutput: res.stdout || '',
        stderr: res.stderr || 'Time Limit Exceeded',
        timeMs: res.timeMs ?? null,
        memoryKb: res.memoryKb ?? null,
        status: 'TLE',
        passed: false,
        lineDiffs: []
      };
    }

    if (res.status === 'RTE' || (res.exitCode !== undefined && res.exitCode !== 0 && res.status !== 'OK')) {
      hasRte = true;
      return {
        caseId: c.id,
        label: c.label,
        input: c.input,
        expectedOutput: c.expectedOutput,
        actualOutput: res.stdout || '',
        stderr: res.stderr || `Exited with code ${res.exitCode ?? 'non-zero'}`,
        timeMs: res.timeMs ?? null,
        memoryKb: res.memoryKb ?? null,
        status: 'RTE',
        passed: false,
        lineDiffs: []
      };
    }

    const hasExpected = c.outputSplitResolved !== false && (c.expectedOutput ?? '').trim() !== '';
    if (!hasExpected) {
      passedCount++;
      return {
        caseId: c.id,
        label: c.label,
        input: c.input,
        expectedOutput: c.expectedOutput,
        actualOutput: res.stdout || '',
        stderr: res.stderr || '',
        timeMs: res.timeMs ?? null,
        memoryKb: res.memoryKb ?? null,
        status: 'RAN',
        passed: true,
        lineDiffs: []
      };
    }

    const cmp = compareOutputs(res.stdout || '', c.expectedOutput || '');
    if (cmp.matched) passedCount++;

    return {
      caseId: c.id,
      label: c.label,
      input: c.input,
      expectedOutput: c.expectedOutput,
      actualOutput: res.stdout || '',
      stderr: res.stderr || '',
      timeMs: res.timeMs ?? null,
      memoryKb: res.memoryKb ?? null,
      status: cmp.matched ? 'AC' : 'WA',
      passed: cmp.matched,
      lineDiffs: cmp.lineDiffs
    };
  });

  let overallVerdict = 'Accepted';
  if (hasTle) overallVerdict = 'Time Limit Exceeded';
  else if (hasRte) overallVerdict = 'Runtime Error';
  else if (passedCount < cases.length) overallVerdict = 'Wrong Answer';
  else if (caseResults.every((r) => r.status === 'RAN')) overallVerdict = 'Executed';

  return {
    overallVerdict,
    overallOk: !hasTle && !hasRte && passedCount === cases.length,
    passedCount,
    totalCount: cases.length,
    compileError: '',
    runnerName,
    caseResults
  };
}
