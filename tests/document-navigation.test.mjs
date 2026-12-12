import assert from 'node:assert/strict';
import test from 'node:test';
import { lineAt, lineStarts } from '../src/document-position.ts';
import { findText } from '../src/document-search.ts';
import { parseDelimitedWithLines } from '../src/delimited.ts';
import { renderDelimitedTable, renderMarkdown } from '../src/preview.ts';

test('document search matches literal punctuation and tolerates mixed case and surrogate pairs', () => {
  assert.deepEqual(findText('東京. 😀 a+b A+B aab', 'a+b'), [{ start: 7, end: 10 }, { start: 11, end: 14 }]);
  assert.deepEqual(findText('😀東京', '😀'), [{ start: 0, end: 2 }]);
  assert.deepEqual(findText('a.b aXb', '.'), [{ start: 1, end: 2 }]);
  assert.deepEqual(findText('東京', ''), []);
});

test('source offsets map across CRLF, LF and CR', () => {
  const lines = lineStarts('a\r\nb\nc\rd');
  assert.deepEqual(lines, [0, 3, 5, 7]);
  assert.equal(lineAt(lines, 4), 1);
  assert.equal(lineAt(lines, 7), 3);
});

test('delimited row anchors account for physical newlines inside quoted cells', () => {
  const { rows, lines } = parseDelimitedWithLines('\uFEFF"a\r\nb",c\r\nend,row\n\n', ',');
  assert.deepEqual(rows, [['a\r\nb', 'c'], ['end', 'row'], ['']]);
  assert.deepEqual(lines, [0, 2, 3]);
  assert.match(renderDelimitedTable(rows, false, lines), /<tr data-source-line="2">/);
});

test('Markdown emits source anchors for headings, paragraphs, and individual table rows', () => {
  const html = renderMarkdown('# Start\n\nparagraph\n\n| a | b |\n|---|---|\n| c | d |\n| e | f |');
  assert.match(html, /<h1 data-source-line="0">/);
  assert.match(html, /<p data-source-line="2">/);
  assert.match(html, /<tr data-source-line="6">/);
  assert.match(html, /<tr data-source-line="7">/);
});
