/**
 * Competitive programming output comparison (line & token normalized).
 */

export function normalizeOutput(text) {
  if (text == null) return '';
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

/**
 * Compares actual stdout vs expected output like Codeforces standard token checker.
 * Returns { matched, mode, normalizedActual, normalizedExpected, lineDiffs }
 */
export function compareOutputs(actual, expected) {
  const normActual = normalizeOutput(actual);
  const normExpected = normalizeOutput(expected);

  if (normActual === normExpected) {
    return {
      matched: true,
      mode: 'exact-lines',
      normalizedActual: normActual,
      normalizedExpected: normExpected,
      lineDiffs: []
    };
  }

  // Fallback token-by-token comparison (ignoring extra blank lines / spacing)
  const actualTokens = normActual ? normActual.trim().split(/\s+/) : [];
  const expectedTokens = normExpected ? normExpected.trim().split(/\s+/) : [];

  if (
    actualTokens.length === expectedTokens.length &&
    actualTokens.every((tok, idx) => tok === expectedTokens[idx])
  ) {
    return {
      matched: true,
      mode: 'whitespace-normalized',
      normalizedActual: normActual,
      normalizedExpected: normExpected,
      lineDiffs: []
    };
  }

  const aLines = normActual === '' ? [] : normActual.split('\n');
  const eLines = normExpected === '' ? [] : normExpected.split('\n');
  const maxLen = Math.max(aLines.length, eLines.length);
  const lineDiffs = [];

  for (let i = 0; i < maxLen; i++) {
    const a = aLines[i] ?? null;
    const e = eLines[i] ?? null;
    if (a !== e) {
      lineDiffs.push({ line: i + 1, actual: a, expected: e });
    }
  }

  return {
    matched: false,
    mode: 'mismatch',
    normalizedActual: normActual,
    normalizedExpected: normExpected,
    lineDiffs
  };
}
