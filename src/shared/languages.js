/**
 * Supported programming languages, templates, and compiler/runner mappings.
 */

export const LANGUAGES = [
  {
    id: 'cpp20',
    label: 'C++20',
    syntax: 'cpp',
    cfMatch: [/G\+\+\s*20/i, /C\+\+\s*20/i, /G\+\+\s*17/i],
    cfFallbackId: '89',
    judge0Match: [/C\+\+\s*\(GCC/i, /C\+\+\s*\(Clang/i],
    judge0FallbackId: 54,
    wandboxMatch: [/^gcc-1[34]\./i, /^gcc-12\./i, /^gcc-head$/i, /^clang-/i],
    wandboxOptions: 'warning,gnu++20',
    wandboxFallback: 'gcc-13.2.0',
    godboltId: 'g142',
    godboltLang: 'cpp',
    godboltOptions: '-O2 -std=c++20',
    localLang: 'cpp20',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'cpp23',
    label: 'C++23',
    syntax: 'cpp',
    cfMatch: [/G\+\+\s*23/i, /C\+\+\s*23/i, /G\+\+\s*20/i],
    cfFallbackId: '91',
    judge0Match: [/C\+\+\s*\(GCC/i, /C\+\+\s*\(Clang/i],
    judge0FallbackId: 105,
    wandboxMatch: [/^gcc-14\./i, /^gcc-head$/i, /^gcc-13\./i],
    wandboxOptions: 'warning,gnu++23',
    wandboxFallback: 'gcc-13.2.0',
    godboltId: 'g142',
    godboltLang: 'cpp',
    godboltOptions: '-O2 -std=c++23',
    localLang: 'cpp23',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'cpp17',
    label: 'C++17',
    syntax: 'cpp',
    cfMatch: [/G\+\+\s*17/i, /C\+\+\s*17/i],
    cfFallbackId: '54',
    judge0Match: [/C\+\+\s*\(GCC/i],
    judge0FallbackId: 54,
    wandboxMatch: [/^gcc-1[234]\./i, /^gcc-/i],
    wandboxOptions: 'warning,gnu++17',
    wandboxFallback: 'gcc-13.2.0',
    godboltId: 'g132',
    godboltLang: 'cpp',
    godboltOptions: '-O2 -std=c++17',
    localLang: 'cpp17',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'python3',
    label: 'Python 3',
    syntax: 'python',
    cfMatch: [/^Python\s*3/i, /Python\s*3/i],
    cfFallbackId: '31',
    judge0Match: [/^Python\s*\(3\./i],
    judge0FallbackId: 71,
    wandboxMatch: [/^cpython-3\./i],
    wandboxOptions: '',
    wandboxFallback: 'cpython-3.12.7',
    godboltId: 'python312',
    godboltLang: 'python',
    godboltOptions: '',
    localLang: 'python3',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'pypy3',
    label: 'PyPy 3',
    syntax: 'python',
    cfMatch: [/PyPy\s*3.*64/i, /PyPy\s*3/i],
    cfFallbackId: '70',
    judge0Match: [/^Python\s*\(3\./i],
    judge0FallbackId: 71,
    wandboxMatch: [/^pypy-/i, /^cpython-3\./i],
    wandboxOptions: '',
    wandboxFallback: 'cpython-3.12.7',
    godboltId: 'python312',
    godboltLang: 'python',
    godboltOptions: '',
    localLang: 'pypy3',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'java',
    label: 'Java 21',
    syntax: 'java',
    cfMatch: [/Java\s*21/i, /Java\s*17/i, /Java\s*11/i, /Java\s*8/i, /^Java/i],
    cfFallbackId: '87',
    judge0Match: [/^Java\s*\(/i],
    judge0FallbackId: 62,
    wandboxMatch: [/^openjdk-jdk-/i],
    wandboxOptions: '',
    wandboxFallback: 'openjdk-jdk-22+36',
    godboltId: 'java2100',
    godboltLang: 'java',
    godboltOptions: '',
    localLang: 'java',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    syntax: 'javascript',
    cfMatch: [/Node\.js/i, /JavaScript/i],
    cfFallbackId: '55',
    judge0Match: [/^JavaScript\s*\(Node\.js/i],
    judge0FallbackId: 63,
    wandboxMatch: [/^nodejs-/i],
    wandboxOptions: '',
    wandboxFallback: 'nodejs-20.17.0',
    godboltId: 'node20',
    godboltLang: 'javascript',
    godboltOptions: '',
    localLang: 'javascript',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'rust',
    label: 'Rust',
    syntax: 'rust',
    cfMatch: [/^Rust/i],
    cfFallbackId: '75',
    judge0Match: [/^Rust\s*\(/i],
    judge0FallbackId: 73,
    wandboxMatch: [/^rust-/i],
    wandboxOptions: '',
    wandboxFallback: 'rust-1.82.0',
    godboltId: 'r1820',
    godboltLang: 'rust',
    godboltOptions: '-O',
    localLang: 'rust',
    templateMulti: '',
    templateSingle: ''
  },
  {
    id: 'go',
    label: 'Go',
    syntax: 'go',
    cfMatch: [/^Go\b/i],
    cfFallbackId: '32',
    judge0Match: [/^Go\s*\(/i],
    judge0FallbackId: 60,
    wandboxMatch: [/^go-/i],
    wandboxOptions: '',
    wandboxFallback: 'go-1.23.2',
    godboltId: 'gl123',
    godboltLang: 'go',
    godboltOptions: '',
    localLang: 'go',
    templateMulti: '',
    templateSingle: ''
  }
];

const LEGACY_TEMPLATES = new Set([
  `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    it = iter(data)\n    t = int(next(it))\n    out = []\n    for _ in range(t):\n        pass\n    print("\\n".join(map(str, out)))\n\nif __name__ == "__main__":\n    solve()\n`,
  `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Write your solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  `import sys\n\ndef solve():\n    input = sys.stdin.readline\n    t = int(input())\n    out = []\n    for _ in range(t):\n        pass\n    sys.stdout.write("\\n".join(map(str, out)) + "\\n")\n\nif __name__ == "__main__":\n    solve()\n`,
  `import sys\n\ndef solve():\n    input = sys.stdin.readline\n    # Write your solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  `#include <bits/stdc++.h>\nusing namespace std;\n\nvoid solve() {\n    \n}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int t = 1;\n    cin >> t;\n    while (t--) {\n        solve();\n    }\n    return 0;\n}\n`,
  `#include <bits/stdc++.h>\nusing namespace std;\n\nvoid solve() {\n    \n}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    solve();\n    return 0;\n}\n`
]);

export function isLegacyDefaultTemplate(code) {
  return typeof code === 'string' && LEGACY_TEMPLATES.has(code);
}

export function getLanguageById(id) {
  return LANGUAGES.find((l) => l.id === id) || LANGUAGES[0];
}

export function getDefaultTemplate(langId, hasTestCountHeader = true) {
  const lang = getLanguageById(langId);
  return hasTestCountHeader ? lang.templateMulti : lang.templateSingle;
}

/**
 * Matches a Codeforces compiler option list (parsed from CF submit/customtest page)
 * to the closest programTypeId for the selected language.
 */
export function resolveCodeforcesProgramTypeId(langId, availableOptions = []) {
  const lang = getLanguageById(langId);
  if (Array.isArray(availableOptions) && availableOptions.length > 0) {
    for (const pattern of lang.cfMatch) {
      const match = availableOptions.find((opt) => pattern.test(opt.label));
      if (match) return String(match.value);
    }
  }
  return lang.cfFallbackId;
}
