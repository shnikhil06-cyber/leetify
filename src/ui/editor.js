/**
 * Zero-dependency IDE-grade code editor using a synchronized textarea + syntax overlay.
 */

import { getLanguageById, LANGUAGES } from '../shared/languages.js';
import { highlightCode } from './syntax.js';

const PAIRS = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`'
};

const CLOSERS = new Set(Object.values(PAIRS));

function insertTextPreservingUndo(textarea, text) {
  textarea.focus();
  if (typeof document.execCommand === 'function') {
    const ok = document.execCommand('insertText', false, text);
    if (ok) return;
  }
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  textarea.setRangeText(text, start, end, 'end');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function replaceRangePreservingUndo(textarea, start, end, text, newSelStart, newSelEnd) {
  textarea.focus();
  textarea.setSelectionRange(start, end);
  if (typeof document.execCommand === 'function') {
    const ok = document.execCommand('insertText', false, text);
    if (ok) {
      textarea.setSelectionRange(newSelStart, newSelEnd);
      return;
    }
  }
  textarea.setRangeText(text, start, end, 'end');
  textarea.setSelectionRange(newSelStart, newSelEnd);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

export function createCodeEditor(container, {
  initialLanguage = 'cpp20',
  initialCode = '',
  fontSize = 13,
  tabSize = 4,
  onChange = () => {},
  onLanguageChange = () => {},
  onReset = () => {},
  onRun = () => {},
  onSubmit = () => {},
  onOpenSettings = () => {}
} = {}) {
  let currentLang = initialLanguage;
  let currentFontSize = fontSize;
  let currentTabSize = tabSize;
  let currentCode = initialCode;

  container.innerHTML = `
    <div class="lf-editor-shell">
      <div class="lf-editor-toolbar">
        <div class="lf-editor-toolbar-left">
          <div class="lf-lang-wrap">
            <select class="lf-lang-select" aria-label="Programming Language"></select>
          </div>
          <span class="lf-editor-badge" title="Code auto-saved per problem">Auto-saved</span>
        </div>
        <div class="lf-editor-toolbar-right">
          <button type="button" class="lf-icon-btn" data-action="copy" title="Copy code">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            <span>Copy</span>
          </button>
          <button type="button" class="lf-icon-btn" data-action="reset" title="Reset to starter template">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            <span>Reset</span>
          </button>
          <button type="button" class="lf-icon-btn" data-action="settings" title="Editor & Runner Settings">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </button>
        </div>
      </div>
      <div class="lf-editor-stage">
        <div class="lf-gutter" aria-hidden="true"></div>
        <div class="lf-editor-surface">
          <div class="lf-active-line" aria-hidden="true"></div>
          <pre class="lf-highlight-pre" aria-hidden="true"><code class="lf-highlight-code"></code></pre>
          <textarea
            class="lf-code-input"
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            autocorrect="off"
            wrap="off"
            aria-label="Solution Code Editor"
          ></textarea>
        </div>
      </div>
      <div class="lf-editor-statusbar">
        <span class="lf-cursor-pos">Ln 1, Col 1</span>
        <span class="lf-shortcuts-hint">Tab indent · Cmd/Ctrl+/ comment · Cmd/Ctrl+Enter Run</span>
      </div>
    </div>
  `;

  const shell = container.querySelector('.lf-editor-shell');
  const langSelect = container.querySelector('.lf-lang-select');
  const gutter = container.querySelector('.lf-gutter');
  const activeLine = container.querySelector('.lf-active-line');
  const preEl = container.querySelector('.lf-highlight-pre');
  const codeEl = container.querySelector('.lf-highlight-code');
  const textarea = container.querySelector('.lf-code-input');
  const cursorPosEl = container.querySelector('.lf-cursor-pos');
  const copyBtn = container.querySelector('[data-action="copy"]');
  const resetBtn = container.querySelector('[data-action="reset"]');
  const settingsBtn = container.querySelector('[data-action="settings"]');

  for (const l of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = l.id;
    opt.textContent = l.label;
    langSelect.appendChild(opt);
  }
  langSelect.value = currentLang;

  function applyTypography() {
    const lineHeight = Math.round(currentFontSize * 1.55);
    shell.style.setProperty('--lf-editor-font-size', `${currentFontSize}px`);
    shell.style.setProperty('--lf-editor-line-height', `${lineHeight}px`);
    shell.style.setProperty('--lf-tab-size', String(currentTabSize));
  }

  let lastLineCount = 0;

  function renderHighlightAndGutter() {
    const val = textarea.value;
    currentCode = val;
    const syntax = getLanguageById(currentLang).syntax;
    const highlighted = highlightCode(val, syntax);
    codeEl.innerHTML = highlighted + (val.endsWith('\n') || val === '' ? ' ' : '');

    const lineCount = val.split('\n').length;
    if (lineCount !== lastLineCount) {
      lastLineCount = lineCount;
      const nums = [];
      for (let i = 1; i <= lineCount; i++) {
        nums.push(`<div class="lf-ln">${i}</div>`);
      }
      gutter.innerHTML = nums.join('');
    }
    syncScroll();
    updateCursorIndicator();
  }

  function updateCursorIndicator() {
    const pos = textarea.selectionStart || 0;
    const before = textarea.value.slice(0, pos);
    const lines = before.split('\n');
    const lineIdx = lines.length - 1;
    const col = lines[lineIdx].length + 1;

    cursorPosEl.textContent = `Ln ${lineIdx + 1}, Col ${col}`;

    const lineHeight = parseFloat(getComputedStyle(shell).getPropertyValue('--lf-editor-line-height')) || 20;
    const paddingTop = 12;
    activeLine.style.top = `${paddingTop + lineIdx * lineHeight - textarea.scrollTop}px`;
    activeLine.style.height = `${lineHeight}px`;

    // Highlight active line number
    const prev = gutter.querySelector('.lf-ln-active');
    if (prev) prev.classList.remove('lf-ln-active');
    const curLn = gutter.children[lineIdx];
    if (curLn) curLn.classList.add('lf-ln-active');
  }

  function syncScroll() {
    preEl.scrollTop = textarea.scrollTop;
    preEl.scrollLeft = textarea.scrollLeft;
    gutter.scrollTop = textarea.scrollTop;
    updateCursorIndicator();
  }

  textarea.value = currentCode;
  applyTypography();
  renderHighlightAndGutter();

  textarea.addEventListener('input', () => {
    renderHighlightAndGutter();
    onChange(textarea.value);
  });

  textarea.addEventListener('scroll', syncScroll);
  textarea.addEventListener('click', updateCursorIndicator);
  textarea.addEventListener('keyup', updateCursorIndicator);
  textarea.addEventListener('focus', () => shell.classList.add('lf-focused'));
  textarea.addEventListener('blur', () => shell.classList.remove('lf-focused'));

  textarea.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) onSubmit();
      else onRun();
      return;
    }

    // Toggle line comment: Cmd/Ctrl + /
    if (mod && e.key === '/') {
      e.preventDefault();
      const val = textarea.value;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const commentToken = getLanguageById(currentLang).syntax === 'python' ? '#' : '//';
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const lineEndIdx = val.indexOf('\n', end);
      const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const block = val.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      const allCommented = lines.every((l) => l.trim() === '' || l.trimStart().startsWith(commentToken));

      const updated = lines
        .map((l) => {
          if (l.trim() === '') return l;
          if (allCommented) {
            return l.replace(new RegExp(`^(\\s*)${commentToken === '//' ? '\\/\\/' : '#'}\\s?`), '$1');
          }
          return l.replace(/^(\s*)/, `$1${commentToken} `);
        })
        .join('\n');

      replaceRangePreservingUndo(textarea, lineStart, lineEnd, updated, lineStart, lineStart + updated.length);
      renderHighlightAndGutter();
      onChange(textarea.value);
      return;
    }

    // Tab / Shift+Tab
    if (e.key === 'Tab') {
      e.preventDefault();
      const indent = ' '.repeat(currentTabSize);
      const val = textarea.value;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      if (start === end && !e.shiftKey) {
        insertTextPreservingUndo(textarea, indent);
        renderHighlightAndGutter();
        onChange(textarea.value);
        return;
      }

      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const lineEndIdx = val.indexOf('\n', end);
      const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const block = val.slice(lineStart, lineEnd);
      const lines = block.split('\n');

      const updated = e.shiftKey
        ? lines.map((l) => l.replace(new RegExp(`^( {1,${currentTabSize}}|\t)`), '')).join('\n')
        : lines.map((l) => indent + l).join('\n');

      replaceRangePreservingUndo(textarea, lineStart, lineEnd, updated, lineStart, lineStart + updated.length);
      renderHighlightAndGutter();
      onChange(textarea.value);
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter' && !mod && !e.altKey) {
      const val = textarea.value;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const currentLineUpToCursor = val.slice(lineStart, start);
        const baseIndent = (currentLineUpToCursor.match(/^\s*/) || [''])[0];
        const trimmed = currentLineUpToCursor.trimEnd();
        const prevChar = trimmed.slice(-1);
        const nextChar = val[start];
        const extra = ' '.repeat(currentTabSize);

        if (prevChar === '{' && nextChar === '}') {
          e.preventDefault();
          const insertion = `\n${baseIndent}${extra}\n${baseIndent}`;
          const targetCursor = start + 1 + baseIndent.length + extra.length;
          replaceRangePreservingUndo(textarea, start, end, insertion, targetCursor, targetCursor);
          renderHighlightAndGutter();
          onChange(textarea.value);
          return;
        }

        if (prevChar === '{' || (getLanguageById(currentLang).syntax === 'python' && prevChar === ':')) {
          e.preventDefault();
          insertTextPreservingUndo(textarea, `\n${baseIndent}${extra}`);
          renderHighlightAndGutter();
          onChange(textarea.value);
          return;
        }

        if (baseIndent.length > 0) {
          e.preventDefault();
          insertTextPreservingUndo(textarea, `\n${baseIndent}`);
          renderHighlightAndGutter();
          onChange(textarea.value);
          return;
        }
      }
    }

    // Auto-close pairs
    if (!mod && !e.altKey && PAIRS[e.key]) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      const open = e.key;
      const close = PAIRS[open];

      // If typing closing quote that already sits at cursor, jump over it
      if (open === close && start === end && val[start] === close) {
        e.preventDefault();
        textarea.setSelectionRange(start + 1, start + 1);
        updateCursorIndicator();
        return;
      }

      if (start !== end) {
        e.preventDefault();
        const selected = val.slice(start, end);
        replaceRangePreservingUndo(textarea, start, end, `${open}${selected}${close}`, start + 1, end + 1);
        renderHighlightAndGutter();
        onChange(textarea.value);
        return;
      }

      // Auto-pair quotes only when next char is whitespace or delimiter
      const nextChar = val[start] || '';
      const isQuote = open === '"' || open === "'" || open === '`';
      if (!isQuote || nextChar === '' || /[\s)\]}\,;:]/.test(nextChar)) {
        e.preventDefault();
        replaceRangePreservingUndo(textarea, start, end, `${open}${close}`, start + 1, start + 1);
        renderHighlightAndGutter();
        onChange(textarea.value);
        return;
      }
    }

    // Skip over matching closer
    if (!mod && !e.altKey && CLOSERS.has(e.key)) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end && textarea.value[start] === e.key) {
        e.preventDefault();
        textarea.setSelectionRange(start + 1, start + 1);
        updateCursorIndicator();
        return;
      }
    }

    // Backspace deletes empty auto-pair
    if (e.key === 'Backspace' && !mod && !e.altKey) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      if (start === end && start > 0 && PAIRS[val[start - 1]] === val[start]) {
        e.preventDefault();
        replaceRangePreservingUndo(textarea, start - 1, start + 1, '', start - 1, start - 1);
        renderHighlightAndGutter();
        onChange(textarea.value);
      }
    }
  });

  langSelect.addEventListener('change', () => {
    currentLang = langSelect.value;
    renderHighlightAndGutter();
    onLanguageChange(currentLang);
  });

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(textarea.value);
      const label = copyBtn.querySelector('span');
      const prev = label.textContent;
      label.textContent = 'Copied!';
      setTimeout(() => {
        label.textContent = prev;
      }, 1400);
    } catch {
      // ignore
    }
  });

  resetBtn.addEventListener('click', () => onReset(currentLang));
  settingsBtn.addEventListener('click', () => onOpenSettings());

  return {
    getValue: () => textarea.value,
    setValue: (code) => {
      textarea.value = code;
      renderHighlightAndGutter();
    },
    getLanguage: () => currentLang,
    setLanguage: (langId) => {
      currentLang = langId;
      langSelect.value = langId;
      renderHighlightAndGutter();
    },
    updateSettings: ({ fontSize: fs, tabSize: ts }) => {
      if (fs) currentFontSize = fs;
      if (ts) currentTabSize = ts;
      applyTypography();
      updateCursorIndicator();
    },
    focus: () => textarea.focus()
  };
}
