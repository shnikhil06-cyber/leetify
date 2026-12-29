import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightCode } from '../src/ui/syntax.js';

test('highlightCode escapes HTML and highlights C++ constructs', () => {
  const code = '#include <iostream>\nint main() { std::cout << "hi" << 42; // ok\n}';
  const html = highlightCode(code, 'cpp');
  assert.ok(html.includes('&lt;iostream&gt;'));
  assert.ok(html.includes('<span class="tok-preproc">#include &lt;iostream&gt;</span>'));
  assert.ok(html.includes('<span class="tok-keyword">return</span>') === false);
  assert.ok(html.includes('<span class="tok-type">int</span>'));
  assert.ok(html.includes('<span class="tok-string">"hi"</span>'));
  assert.ok(html.includes('<span class="tok-number">42</span>'));
  assert.ok(html.includes('<span class="tok-comment">// ok</span>'));
});

test('highlightCode supports Python comments and triple-quoted strings', () => {
  const code = 'def solve():\n    """doc"""\n    # comment\n    return True';
  const html = highlightCode(code, 'python');
  assert.ok(html.includes('<span class="tok-keyword">def</span>'));
  assert.ok(html.includes('<span class="tok-string">"""doc"""</span>'));
  assert.ok(html.includes('<span class="tok-comment"># comment</span>'));
  assert.ok(html.includes('<span class="tok-keyword">True</span>'));
});
