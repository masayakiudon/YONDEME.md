import assert from 'node:assert/strict';
import test from 'node:test';
import { renderMarkdown } from '../src/preview.ts';

test('Markdown preview recognizes inline, single-line display and fenced display math', () => {
  const text = [
    'Euler: $e^{i\\pi}+1=0$',
    '',
    '$$x+y=z$$',
    '',
    '$$',
    '\\begin{aligned}',
    'a &= b',
    '\\end{aligned}',
    '$$',
  ].join('\n');
  const html = renderMarkdown(text);
  assert.match(html, /<span class="yomu-math-inline" data-yomu-math>e\^\{i\\pi\}\+1=0<\/span>/);
  assert.match(html, /<div class="yomu-math-block" data-yomu-math data-source-line="2" data-source-end="3">x\+y=z<\/div>/);
  assert.match(html, /<div class="yomu-math-block" data-yomu-math data-source-line="4" data-source-end="9">\\begin\{aligned\}\na &amp;= b\n\\end\{aligned\}<\/div>/);
});

test('currency, escaped dollar signs, code, and unclosed delimiters remain literal', () => {
  const text = [
    'Change from $5 to $10. Cost is $20.',
    'Literal: \\$x\\$.',
    'Code: `$x$`.',
    '',
    '```sh',
    'echo "$x$"',
    '```',
    '',
    '$$',
    'unclosed',
  ].join('\n');
  const html = renderMarkdown(text);
  assert.doesNotMatch(html, /data-yomu-math/);
  assert.match(html, /from \$5 to \$10/);
  assert.match(html, /<code>\$x\$<\/code>/);
  assert.match(html, /\$\$\nunclosed/);
});

test('math source is escaped and nested block keeps original line', () => {
  const html = renderMarkdown('> $$\n> a<b & "literal"\n> $$');
  assert.match(html, /<blockquote[^>]*>\s*<div class="yomu-math-block" data-yomu-math data-source-line="0" data-source-end="3">a&lt;b &amp; &quot;literal&quot;<\/div>/);
  assert.doesNotMatch(renderMarkdown('$' + 'x'.repeat(1025) + '$'), /data-yomu-math/);
  assert.doesNotMatch(renderMarkdown('$$' + 'x'.repeat(4097) + '$$'), /data-yomu-math/);
});
