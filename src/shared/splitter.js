/**
 * Smart Codeforces Multi-Test-Case Splitter.
 *
 * Splits a Codeforces sample pair (which often bundles `t` independent test cases
 * into one Input <pre> and one Output <pre>) into individual (input, expectedOutput)
 * cases so each case can be inspected and run like LeetCode examples.
 */

const INT_RE = /^-?\d+$/;
const YES_NO_RE = /^(yes|no)$/i;
const NEG_ONE_RE = /^-1$/;

function normalizeLines(text) {
  if (!text) return [];
  const raw = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  while (raw.length > 0 && raw[0].trim() === '') raw.shift();
  while (raw.length > 0 && raw[raw.length - 1].trim() === '') raw.pop();
  return raw;
}

function tokenizeLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

function parseIntTokens(tokens) {
  if (tokens.length === 0) return null;
  const nums = [];
  for (const tok of tokens) {
    if (!INT_RE.test(tok)) return null;
    const n = Number(tok);
    if (!Number.isSafeInteger(n)) return null;
    nums.push(n);
  }
  return nums;
}

function analyzeLines(lines) {
  return lines.map((raw) => {
    const tokens = tokenizeLine(raw);
    const ints = parseIntTokens(tokens);
    return {
      raw,
      trimmed: raw.trim(),
      tokens,
      ints,
      tokenCount: tokens.length
    };
  });
}

function hasMultiTestSpecCue(inputSpecText = '') {
  if (!inputSpecText) return false;
  return (
    /number of test\s*cases/i.test(inputSpecText) ||
    /each test\s*case/i.test(inputSpecText) ||
    /test\s*cases?\s*\(/i.test(inputSpecText) ||
    /\bt\b[^.\n]{0,40}test\s*cases?/i.test(inputSpecText) ||
    /contains\s+(?:a\s+)?(?:single\s+)?integer\s+t\b/i.test(inputSpecText) ||
    /first\s+line[^.\n]{0,60}\bt\b/i.test(inputSpecText)
  );
}

/**
 * Attempts to split input using Codeforces `.test-example-line-N` DOM groups.
 * Returns { hasTestCountHeader, testCount, chunks, confidence } or null.
 */
function trySplitByDomGroups(lineGroups) {
  if (!lineGroups || typeof lineGroups !== 'object') return null;
  const keys = Object.keys(lineGroups)
    .map((k) => Number(k))
    .filter((k) => Number.isInteger(k) && k >= 0)
    .sort((a, b) => a - b);

  if (keys.length === 0) return null;
  const positiveKeys = keys.filter((k) => k >= 1);
  if (positiveKeys.length === 0) return null;

  const group0 = (lineGroups[0] || []).map((s) => s.replace(/\r/g, '')).filter((s) => s.trim() !== '');
  if (group0.length !== 1) return null;

  const tMatch = group0[0].trim();
  if (!INT_RE.test(tMatch)) return null;
  const t = Number(tMatch);
  if (t < 1 || t > 1000) return null;

  // Verify contiguous 1..t groups exist
  if (positiveKeys.length !== t) return null;
  for (let i = 1; i <= t; i++) {
    if (!Array.isArray(lineGroups[i]) || lineGroups[i].length === 0) return null;
  }

  const chunks = [];
  for (let i = 1; i <= t; i++) {
    const lines = lineGroups[i].map((l) => l.replace(/\r/g, ''));
    // Trim trailing completely empty lines inside a group only if trailing
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
    chunks.push(lines);
  }

  return {
    hasTestCountHeader: true,
    testCount: t,
    chunks,
    confidence: 'exact',
    ruleName: 'dom-groups'
  };
}

function tryFixedLinesRule(meta, t) {
  const L = meta.length;
  if (L === 0 || L % t !== 0) return null;
  const K = L / t;
  if (K < 1 || K > 20) return null;

  const chunks = [];
  for (let i = 0; i < t; i++) {
    chunks.push(meta.slice(i * K, (i + 1) * K));
  }

  // Evaluate structural consistency across all chunks at each relative row r
  let consistencyScore = 0;
  for (let r = 0; r < K; r++) {
    const allInts = chunks.every((c) => c[r].ints !== null);
    const allNonInt = chunks.every((c) => c[r].ints === null);
    const counts = chunks.map((c) => c[r].tokenCount);
    const sameCount = counts.every((c) => c === counts[0]);

    if (allInts && sameCount) {
      consistencyScore += 3;
    } else if (allInts) {
      // Check if previous line integer matches this line's token count (e.g. n then n numbers)
      const prevMatches =
        r > 0 &&
        chunks.every((c) => c[r - 1].ints && c[r - 1].ints.length >= 1 && c[r - 1].ints[0] === c[r].tokenCount);
      consistencyScore += prevMatches ? 6 : 1;
    } else if (allNonInt && sameCount) {
      // Check if previous line integer matches string length (e.g. n then string of length n)
      const prevStrLenMatches =
        r > 0 &&
        chunks.every(
          (c) =>
            c[r - 1].ints &&
            c[r - 1].ints.length >= 1 &&
            c[r].tokenCount === 1 &&
            c[r].tokens[0].length === c[r - 1].ints[0]
        );
      consistencyScore += prevStrLenMatches ? 6 : 2;
    } else if (!sameCount && !allInts) {
      consistencyScore -= 2;
    }
  }

  if (consistencyScore < 0) return null;
  return {
    chunks: chunks.map((c) => c.map((m) => m.raw)),
    score: 10 + consistencyScore,
    ruleName: `fixed-${K}`
  };
}

/**
 * Evaluates a dynamic line-consuming rule across exactly `t` chunks.
 * `consumeExtra(meta, idx, headerInts)` returns next index after consuming body lines, or -1.
 */
function tryHeaderRule(meta, t, ruleName, consumeExtra, specBoost = 0) {
  const L = meta.length;
  let idx = 0;
  const parsedChunks = [];

  for (let tc = 0; tc < t; tc++) {
    if (idx >= L) return null;
    const header = meta[idx];
    if (!header.ints || header.ints.length === 0) return null;
    const nextIdx = consumeExtra(meta, idx, header.ints);
    if (nextIdx <= idx || nextIdx > L) return null;
    parsedChunks.push(meta.slice(idx, nextIdx));
    idx = nextIdx;
  }

  if (idx !== L) return null;

  // Score structural consistency of headers & line shapes
  const headerLens = parsedChunks.map((c) => c[0].tokenCount);
  const sameHeaderLen = headerLens.every((n) => n === headerLens[0]);
  if (!sameHeaderLen) return null;

  // Bonus when lengths vary (proving dynamic rule isn't trivially uniform) or match token structure
  const lengths = parsedChunks.map((c) => c.length);
  const hasVariance = lengths.some((len) => len !== lengths[0]);
  let score = 20 + specBoost + (hasVariance ? 8 : 0);

  // Check if body lines inside chunks have consistent token widths (excluding variable-width rows)
  const bodyTokenCounts = new Set();
  for (const chunk of parsedChunks) {
    for (let r = 1; r < chunk.length; r++) {
      bodyTokenCounts.add(chunk[r].tokenCount);
    }
  }
  if (bodyTokenCounts.size === 1) score += 6;

  return {
    chunks: parsedChunks.map((c) => c.map((m) => m.raw)),
    score,
    ruleName
  };
}

function tryHeuristicInputSplit(lines, outputLines, inputSpecText = '') {
  if (lines.length < 2) return null;
  const meta = analyzeLines(lines);
  const first = meta[0];
  if (!first.ints || first.ints.length !== 1) return null;

  const t = first.ints[0];
  if (t < 1 || t > 500) return null;

  const specMentionsT = hasMultiTestSpecCue(inputSpecText);
  if (t === 1 && !specMentionsT) {
    return null;
  }

  // Guard against mistaking `n` (single test case size) for `t` when output is only 1 line
  // and input specification does NOT mention multiple test cases.
  if (!specMentionsT && outputLines.length > 0 && outputLines.length < t) {
    const firstOutTokens = tokenizeLine(outputLines[0]);
    if (!(outputLines.length === 1 && firstOutTokens.length === t)) {
      return null;
    }
  }

  const rest = meta.slice(1);
  if (rest.length < t) return null;

  if (t === 1) {
    return {
      hasTestCountHeader: true,
      testCount: 1,
      chunks: [rest.map((m) => m.raw)],
      confidence: specMentionsT ? 'exact' : 'inferred',
      ruleName: 'single-t'
    };
  }

  const candidates = [];

  // 1. Fixed K lines per case
  const fixed = tryFixedLinesRule(rest, t);
  if (fixed) candidates.push(fixed);

  // Spec clues for variable-length headers
  const hasM = /\bm\b[^.\n]{0,30}(?:lines|edges|queries|operations|strings)/i.test(inputSpecText);
  const hasTree = /\bn\s*-\s*1\b[^.\n]{0,30}lines/i.test(inputSpecText);
  const hasQ = /\bq\b[^.\n]{0,30}queries/i.test(inputSpecText);

  // 2. 1 + v0 lines (n followed by n lines: grid, edges, strings, points)
  const r1 = tryHeaderRule(rest, t, 'header+v0', (m, i, ints) => {
    const n = ints[0];
    return n >= 0 ? i + 1 + n : -1;
  });
  if (r1) candidates.push(r1);

  // 3. 1 + v1 lines (n m followed by m lines: graph with m edges, or m queries)
  const r2 = tryHeaderRule(
    rest,
    t,
    'header+v1',
    (m, i, ints) => {
      if (ints.length < 2) return -1;
      const count = ints[1];
      return count >= 0 ? i + 1 + count : -1;
    },
    hasM ? 5 : 0
  );
  if (r2) candidates.push(r2);

  // 4. Tree: 1 + (v0 - 1) lines
  const r3 = tryHeaderRule(
    rest,
    t,
    'tree-v0-1',
    (m, i, ints) => {
      const n = ints[0];
      return n >= 1 ? i + 1 + (n - 1) : -1;
    },
    hasTree ? 6 : -2
  );
  if (r3) candidates.push(r3);

  // 5. 1 + v0 + v1 lines (e.g. n-row grid + m queries)
  const r4 = tryHeaderRule(rest, t, 'header+v0+v1', (m, i, ints) => {
    if (ints.length < 2) return -1;
    const n = ints[0];
    const k = ints[1];
    return n >= 0 && k >= 0 ? i + 1 + n + k : -1;
  });
  if (r4) candidates.push(r4);

  // 6. 1 + 1 + v0 (header, 1 array/string line, then v0 lines)
  const r5 = tryHeaderRule(rest, t, 'header+1+v0', (m, i, ints) => {
    const n = ints[0];
    return n >= 0 ? i + 2 + n : -1;
  });
  if (r5) candidates.push(r5);

  // 7. 1 + 1 + v1 (header [n, q], 1 array line, then q query lines)
  const r6 = tryHeaderRule(
    rest,
    t,
    'header+1+v1',
    (m, i, ints) => {
      if (ints.length < 2) return -1;
      const q = ints[1];
      return q >= 0 ? i + 2 + q : -1;
    },
    hasQ || hasM ? 5 : 0
  );
  if (r6) candidates.push(r6);

  // 8. 1 + v0 + 1 (header n, n lines, 1 trailing line)
  const r7 = tryHeaderRule(rest, t, 'header+v0+1', (m, i, ints) => {
    const n = ints[0];
    return n >= 0 ? i + 1 + n + 1 : -1;
  });
  if (r7) candidates.push(r7);

  // 9. header n, then q on next line, then q lines
  const r8 = tryHeaderRule(
    rest,
    t,
    'header+q-lines',
    (m, i) => {
      const qIdx = i + 1;
      if (qIdx >= m.length || !m[qIdx].ints || m[qIdx].ints.length !== 1) return -1;
      const q = m[qIdx].ints[0];
      return q >= 0 ? qIdx + 1 + q : -1;
    },
    hasQ ? 4 : -1
  );
  if (r8) candidates.push(r8);

  // 10. header n, array line, q line, q lines
  const r9 = tryHeaderRule(
    rest,
    t,
    'header+arr+q-lines',
    (m, i) => {
      const qIdx = i + 2;
      if (qIdx >= m.length || !m[qIdx].ints || m[qIdx].ints.length !== 1) return -1;
      const q = m[qIdx].ints[0];
      return q >= 0 ? qIdx + 1 + q : -1;
    },
    hasQ ? 4 : -1
  );
  if (r9) candidates.push(r9);

  // 11. 1 + 2*v0 (header n followed by n pairs of lines, e.g. n arrays with sizes)
  const r10 = tryHeaderRule(rest, t, 'header+2*v0', (m, i, ints) => {
    const n = ints[0];
    return n >= 0 ? i + 1 + 2 * n : -1;
  });
  if (r10) candidates.push(r10);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  return {
    hasTestCountHeader: true,
    testCount: t,
    chunks: best.chunks,
    confidence: specMentionsT ? 'inferred' : 'heuristic',
    ruleName: best.ruleName
  };
}

/**
 * Splits output lines across `t` test cases using DOM groups or structural inference.
 */
export function splitOutputLines(outLines, inputChunks, outputLineGroups = null) {
  const t = inputChunks.length;
  if (t === 0) {
    return { outputs: [outLines.join('\n')], confidence: 'exact' };
  }

  // 1. Check DOM groups if present on .output
  if (outputLineGroups && typeof outputLineGroups === 'object') {
    const valid = Array.from({ length: t }, (_, i) => outputLineGroups[i + 1]).every(
      (arr) => Array.isArray(arr) && arr.length > 0
    );
    const maxKey = Math.max(
      0,
      ...Object.keys(outputLineGroups)
        .map(Number)
        .filter((n) => Number.isInteger(n))
    );
    if (valid && maxKey === t) {
      return {
        outputs: Array.from({ length: t }, (_, i) => outputLineGroups[i + 1].join('\n').trimEnd()),
        confidence: 'exact'
      };
    }
  }

  // 2. Single test case
  if (t === 1) {
    return { outputs: [outLines.join('\n')], confidence: 'exact' };
  }

  const O = outLines.length;
  if (O === 0) {
    return { outputs: Array(t).fill(''), confidence: 'exact' };
  }

  // 3. Exact 1-to-1 line mapping (most common CF format)
  if (O === t) {
    return { outputs: outLines.slice(), confidence: 'exact' };
  }

  const outMeta = analyzeLines(outLines);
  const inputLeadInts = inputChunks.map((chunk) => {
    const first = tokenizeLine(chunk[0] || '');
    return parseIntTokens(first) || [];
  });

  // 4. YES / NO (or -1) + conditional payload
  const tryYesNoPayload = (yesExtraFn) => {
    let idx = 0;
    const chunks = [];
    let sawDecision = false;
    for (let i = 0; i < t; i++) {
      if (idx >= O) return null;
      const line = outMeta[idx].trimmed;
      if (YES_NO_RE.test(line)) {
        sawDecision = true;
        if (/^no$/i.test(line)) {
          chunks.push([outLines[idx]]);
          idx += 1;
        } else {
          const extra = yesExtraFn(i, idx);
          if (extra < 0 || idx + 1 + extra > O) return null;
          chunks.push(outLines.slice(idx, idx + 1 + extra));
          idx += 1 + extra;
        }
      } else if (NEG_ONE_RE.test(line)) {
        sawDecision = true;
        chunks.push([outLines[idx]]);
        idx += 1;
      } else {
        return null;
      }
    }
    if (!sawDecision || idx !== O) return null;
    return chunks.map((c) => c.join('\n'));
  };

  // YES + 1 line (or YES + n_i lines, or YES + k lines where next line is k)
  const yesPlus1 = tryYesNoPayload(() => 1);
  if (yesPlus1) return { outputs: yesPlus1, confidence: 'inferred' };

  const yesPlusN = tryYesNoPayload((i) => (inputLeadInts[i][0] > 0 ? inputLeadInts[i][0] : -1));
  if (yesPlusN) return { outputs: yesPlusN, confidence: 'inferred' };

  const yesPlusK = tryYesNoPayload((_, idx) => {
    if (idx + 1 >= O || !outMeta[idx + 1].ints || outMeta[idx + 1].ints.length !== 1) return -1;
    const k = outMeta[idx + 1].ints[0];
    return k >= 0 ? 1 + k : -1;
  });
  if (yesPlusK) return { outputs: yesPlusK, confidence: 'inferred' };

  // 5. Output starts with `k` (or `-1`) followed by 1 line of `k` elements (if k > 0)
  {
    let idx = 0;
    const chunks = [];
    let ok = true;
    for (let i = 0; i < t; i++) {
      if (idx >= O || !outMeta[idx].ints || outMeta[idx].ints.length !== 1) {
        ok = false;
        break;
      }
      const k = outMeta[idx].ints[0];
      if (k === -1 || k === 0) {
        chunks.push(outLines[idx]);
        idx += 1;
      } else if (k > 0 && idx + 1 < O && outMeta[idx + 1].tokenCount === k) {
        chunks.push(`${outLines[idx]}\n${outLines[idx + 1]}`);
        idx += 2;
      } else {
        ok = false;
        break;
      }
    }
    if (ok && idx === O) {
      return { outputs: chunks, confidence: 'inferred' };
    }
  }

  // 6. Output starts with `k` followed by `k` lines (or -1 -> 1 line)
  {
    let idx = 0;
    const chunks = [];
    let ok = true;
    for (let i = 0; i < t; i++) {
      if (idx >= O || !outMeta[idx].ints || outMeta[idx].ints.length !== 1) {
        ok = false;
        break;
      }
      const k = outMeta[idx].ints[0];
      if (k === -1) {
        chunks.push(outLines[idx]);
        idx += 1;
      } else if (k >= 0 && idx + 1 + k <= O) {
        chunks.push(outLines.slice(idx, idx + 1 + k).join('\n'));
        idx += 1 + k;
      } else {
        ok = false;
        break;
      }
    }
    if (ok && idx === O) {
      return { outputs: chunks, confidence: 'inferred' };
    }
  }

  // 7. Input-driven line count (`n_i` lines or `m_i` lines per case)
  for (const offset of [0, 1]) {
    for (const tokenIdx of [0, 1]) {
      const counts = inputLeadInts.map((arr) =>
        arr.length > tokenIdx && arr[tokenIdx] >= 0 ? arr[tokenIdx] + offset : -1
      );
      if (counts.every((c) => c > 0) && counts.reduce((a, b) => a + b, 0) === O) {
        let idx = 0;
        const chunks = counts.map((c) => {
          const slice = outLines.slice(idx, idx + c).join('\n');
          idx += c;
          return slice;
        });
        return { outputs: chunks, confidence: 'inferred' };
      }
    }
  }

  // 8. Uniform K lines per output
  if (O % t === 0) {
    const K = O / t;
    const chunks = [];
    for (let i = 0; i < t; i++) {
      chunks.push(outLines.slice(i * K, (i + 1) * K).join('\n'));
    }
    return { outputs: chunks, confidence: 'inferred' };
  }

  // 9. Single output line with t space-separated answers
  if (O === 1 && outMeta[0].tokenCount === t) {
    return { outputs: outMeta[0].tokens.slice(), confidence: 'inferred' };
  }

  // 10. Cannot split output unambiguously
  return { outputs: null, confidence: 'unsplit' };
}

/**
 * Splits a single Codeforces .sample-test block into individual test cases.
 */
export function splitSamplePair({
  rawInput = '',
  rawOutput = '',
  inputLineGroups = null,
  outputLineGroups = null,
  inputSpecText = '',
  sampleIndex = 1
}) {
  const inputLines = normalizeLines(rawInput);
  const outputLines = normalizeLines(rawOutput);

  let splitResult = trySplitByDomGroups(inputLineGroups);
  if (!splitResult) {
    splitResult = tryHeuristicInputSplit(inputLines, outputLines, inputSpecText);
  }

  if (!splitResult) {
    return {
      sampleIndex,
      rawInput: inputLines.join('\n'),
      rawOutput: outputLines.join('\n'),
      hasTestCountHeader: false,
      testCount: 1,
      inputConfidence: 'single',
      outputConfidence: 'exact',
      ruleName: 'unsplit-single',
      cases: [
        {
          sampleIndex,
          subIndex: 1,
          input: inputLines.join('\n'),
          expectedOutput: outputLines.join('\n'),
          hasTestCountHeader: false,
          outputSplitResolved: true
        }
      ]
    };
  }

  const outSplit = splitOutputLines(outputLines, splitResult.chunks, outputLineGroups);
  const cases = splitResult.chunks.map((chunkLines, idx) => ({
    sampleIndex,
    subIndex: idx + 1,
    input: chunkLines.join('\n'),
    expectedOutput: outSplit.outputs ? outSplit.outputs[idx] : '',
    hasTestCountHeader: splitResult.hasTestCountHeader,
    outputSplitResolved: Boolean(outSplit.outputs)
  }));

  return {
    sampleIndex,
    rawInput: inputLines.join('\n'),
    rawOutput: outputLines.join('\n'),
    hasTestCountHeader: splitResult.hasTestCountHeader,
    testCount: splitResult.testCount,
    inputConfidence: splitResult.confidence,
    outputConfidence: outSplit.confidence,
    ruleName: splitResult.ruleName,
    cases
  };
}

/**
 * Splits all sample pairs on a problem page and builds a flat test case list.
 */
export function splitAllSamples(samples, inputSpecText = '') {
  const groups = samples.map((sample, idx) =>
    splitSamplePair({
      ...sample,
      inputSpecText,
      sampleIndex: idx + 1
    })
  );

  const multipleSamples = groups.length > 1;
  const flatCases = [];
  for (const group of groups) {
    for (const tc of group.cases) {
      const label = multipleSamples
        ? group.testCount > 1
          ? `Case ${group.sampleIndex}.${tc.subIndex}`
          : `Case ${group.sampleIndex}`
        : `Case ${tc.subIndex}`;
      flatCases.push({
        id: `sample-${group.sampleIndex}-${tc.subIndex}`,
        label,
        sampleIndex: group.sampleIndex,
        subIndex: tc.subIndex,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        hasTestCountHeader: tc.hasTestCountHeader,
        outputSplitResolved: tc.outputSplitResolved,
        isCustom: false
      });
    }
  }

  const hasAnyTestCountHeader = groups.some((g) => g.hasTestCountHeader);
  return { groups, flatCases, hasAnyTestCountHeader };
}
