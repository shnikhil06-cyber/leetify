/**
 * Lightweight zero-dependency syntax tokenizer for C++, Python, Java, JS, Rust, and Go.
 * Produces safe HTML with `.tok-*` span classes for the code editor overlay.
 */

const KEYWORDS = {
  cpp: new Set([
    'alignas', 'alignof', 'and', 'and_eq', 'asm', 'auto', 'bitand', 'bitor', 'break',
    'case', 'catch', 'class', 'compl', 'concept', 'const', 'consteval', 'constexpr',
    'constinit', 'const_cast', 'continue', 'co_await', 'co_return', 'co_yield',
    'decltype', 'default', 'delete', 'do', 'dynamic_cast', 'else', 'enum', 'explicit',
    'export', 'extern', 'false', 'for', 'friend', 'goto', 'if', 'inline', 'mutable',
    'namespace', 'new', 'noexcept', 'not', 'not_eq', 'nullptr', 'operator', 'or',
    'or_eq', 'private', 'protected', 'public', 'register', 'reinterpret_cast',
    'requires', 'return', 'sizeof', 'static', 'static_assert', 'static_cast',
    'struct', 'switch', 'template', 'this', 'thread_local', 'throw', 'true', 'try',
    'typedef', 'typeid', 'typename', 'union', 'using', 'virtual', 'volatile', 'while',
    'xor', 'xor_eq'
  ]),
  python: new Set([
    'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
    'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for',
    'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or',
    'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'match', 'case'
  ]),
  java: new Set([
    'abstract', 'assert', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'default', 'do', 'else', 'enum', 'extends', 'final', 'finally', 'for', 'goto',
    'if', 'implements', 'import', 'instanceof', 'interface', 'native', 'new', 'null',
    'package', 'private', 'protected', 'public', 'return', 'static', 'strictfp',
    'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'true',
    'false', 'try', 'void', 'volatile', 'while', 'var', 'record', 'sealed', 'permits'
  ]),
  javascript: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'false',
    'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new',
    'null', 'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true',
    'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield'
  ]),
  rust: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
    'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop',
    'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static',
    'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while'
  ]),
  go: new Set([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
    'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map',
    'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
    'true', 'false', 'nil', 'iota'
  ])
};

const TYPES = {
  cpp: new Set([
    'bool', 'char', 'char8_t', 'char16_t', 'char32_t', 'double', 'float', 'int',
    'long', 'short', 'signed', 'unsigned', 'void', 'wchar_t', 'size_t', 'ssize_t',
    'int8_t', 'int16_t', 'int32_t', 'int64_t', 'uint8_t', 'uint16_t', 'uint32_t',
    'uint64_t', 'll', 'ull', 'ld', 'string', 'vector', 'pair', 'tuple', 'array',
    'deque', 'list', 'set', 'multiset', 'map', 'multimap', 'unordered_set',
    'unordered_map', 'stack', 'queue', 'priority_queue', 'bitset', 'cin', 'cout',
    'endl', 'std', 'ios'
  ]),
  python: new Set([
    'int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'range', 'len',
    'print', 'input', 'map', 'filter', 'zip', 'enumerate', 'sorted', 'reversed',
    'min', 'max', 'sum', 'abs', 'any', 'all', 'sys', 'math', 'collections', 'heapq',
    'bisect', 'itertools', 'functools', 'self'
  ]),
  java: new Set([
    'boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'String',
    'Integer', 'Long', 'Double', 'Character', 'Boolean', 'Object', 'List', 'ArrayList',
    'LinkedList', 'Map', 'HashMap', 'TreeMap', 'Set', 'HashSet', 'TreeSet', 'Queue',
    'Deque', 'ArrayDeque', 'PriorityQueue', 'Stack', 'Arrays', 'Collections',
    'StringBuilder', 'BufferedReader', 'InputStreamReader', 'StringTokenizer',
    'PrintWriter', 'Scanner', 'System', 'Math'
  ]),
  javascript: new Set([
    'Array', 'BigInt', 'Boolean', 'Date', 'Error', 'Function', 'JSON', 'Map', 'Math',
    'Number', 'Object', 'Promise', 'RegExp', 'Set', 'String', 'Symbol', 'console',
    'process', 'require', 'module', 'exports', 'Buffer', 'Int32Array', 'Float64Array'
  ]),
  rust: new Set([
    'bool', 'char', 'str', 'String', 'Vec', 'Option', 'Result', 'Some', 'None', 'Ok',
    'Err', 'Box', 'HashMap', 'HashSet', 'BTreeMap', 'BTreeSet', 'VecDeque',
    'BinaryHeap', 'usize', 'isize', 'u8', 'u16', 'u32', 'u64', 'u128', 'i8', 'i16',
    'i32', 'i64', 'i128', 'f32', 'f64', 'io', 'println', 'print', 'eprintln'
  ]),
  go: new Set([
    'bool', 'byte', 'complex64', 'complex128', 'error', 'float32', 'float64', 'int',
    'int8', 'int16', 'int32', 'int64', 'rune', 'string', 'uint', 'uint8', 'uint16',
    'uint32', 'uint64', 'uintptr', 'append', 'cap', 'close', 'copy', 'delete',
    'len', 'make', 'new', 'panic', 'recover', 'fmt', 'bufio', 'os', 'strings', 'sort'
  ])
};

export function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function wrap(cls, text) {
  return `<span class="tok-${cls}">${escapeHtml(text)}</span>`;
}

/**
 * Highlights source code into safe HTML.
 */
export function highlightCode(code, lang = 'cpp') {
  const kw = KEYWORDS[lang] || KEYWORDS.cpp;
  const ty = TYPES[lang] || TYPES.cpp;
  const isPython = lang === 'python';
  const isCpp = lang === 'cpp';
  const isJs = lang === 'javascript';

  const n = code.length;
  let i = 0;
  let out = '';

  while (i < n) {
    const ch = code[i];
    const next = i + 1 < n ? code[i + 1] : '';

    // Preprocessor directive in C++ (at start of line)
    if (isCpp && ch === '#' && (i === 0 || code[i - 1] === '\n' || /^\s+$/.test(code.slice(code.lastIndexOf('\n', i - 1) + 1, i)))) {
      let j = i;
      while (j < n && code[j] !== '\n') {
        if (code[j] === '\\' && code[j + 1] === '\n') j += 2;
        else j++;
      }
      out += wrap('preproc', code.slice(i, j));
      i = j;
      continue;
    }

    // Comments
    if (isPython && ch === '#') {
      let j = i;
      while (j < n && code[j] !== '\n') j++;
      out += wrap('comment', code.slice(i, j));
      i = j;
      continue;
    }

    if (!isPython && ch === '/' && next === '/') {
      let j = i;
      while (j < n && code[j] !== '\n') j++;
      out += wrap('comment', code.slice(i, j));
      i = j;
      continue;
    }

    if (!isPython && ch === '/' && next === '*') {
      let j = i + 2;
      while (j < n && !(code[j] === '*' && code[j + 1] === '/')) j++;
      j = Math.min(n, j + 2);
      out += wrap('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // Python triple-quoted strings
    if (isPython && (ch === '"' || ch === "'") && code.slice(i, i + 3) === ch.repeat(3)) {
      const delim = ch.repeat(3);
      let j = i + 3;
      while (j < n && code.slice(j, j + 3) !== delim) {
        if (code[j] === '\\') j += 2;
        else j++;
      }
      j = Math.min(n, j + 3);
      out += wrap('string', code.slice(i, j));
      i = j;
      continue;
    }

    // Standard strings & char literals & JS template literals
    if (ch === '"' || ch === "'" || (isJs && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < n && code[j] !== quote) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === '\n' && quote !== '`') break;
        j++;
      }
      if (j < n && code[j] === quote) j++;
      out += wrap('string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && next >= '0' && next <= '9')
    ) {
      let j = i;
      while (j < n && /[0-9a-fA-FxXbBoO._uUlLfF]/.test(code[j])) j++;
      out += wrap('number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers / keywords / types / function calls
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);
      if (kw.has(word)) {
        out += wrap('keyword', word);
      } else if (ty.has(word)) {
        out += wrap('type', word);
      } else {
        // Look ahead for '(' to color function calls
        let k = j;
        while (k < n && (code[k] === ' ' || code[k] === '\t')) k++;
        if (code[k] === '(') {
          out += wrap('func', word);
        } else {
          out += escapeHtml(word);
        }
      }
      i = j;
      continue;
    }

    // Punctuation / operators
    if ('{}()[]+-*/%=!<>&|^~?:;,.'.includes(ch)) {
      out += wrap('punct', ch);
      i++;
      continue;
    }

    // Whitespace & newlines (preserve literally)
    out += escapeHtml(ch);
    i++;
  }

  return out;
}
