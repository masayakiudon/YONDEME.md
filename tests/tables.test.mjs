import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDelimited } from '../src/delimited.ts';
import { renderDelimitedTable, renderMarkdown } from '../src/preview.ts';

const parseCsv = (source) => parseDelimited(source, ',');

test('UTF-8 BOM, CRLF, Japanese, and trailing empty cells', () => {
  assert.deepEqual(parseCsv('\uFEFF名前,備考,予備\r\n東京,晴れ,\r\n'), [
    ['名前', '備考', '予備'], ['東京', '晴れ', '']
  ]);
});

test('quoted commas, literal quotes, and multiline cells', () => {
  assert.deepEqual(parseCsv('"a,b","said ""hi""","1\r\n2"'), [['a,b', 'said "hi"', '1\r\n2']]);
});

test('empty files, real blank records, ragged rows, and no trailing phantom row', () => {
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv('\uFEFF'), []);
  assert.deepEqual(parseCsv('a\r\r"","b"\n'), [['a'], [''], ['', 'b']]);
  assert.deepEqual(parseCsv(','), [['', '']]);
});

test('malformed quoted data is not silently reinterpreted', () => {
  for (const text of ['"unclosed', '"closed"extra', 'bad"quote']) {
    assert.throws(() => parseCsv(text));
  }
});

test('TSV splits on tabs, not commas, using the same quoted-field rules', () => {
  assert.deepEqual(parseDelimited('名前\t"a,b"\r\n"駅\t南口"\t済み', '\t'), [
    ['名前', 'a,b'], ['駅\t南口', '済み']
  ]);
});

test('Markdown and delimited tables share the same wrapper and cell rendering', () => {
  const csv = renderDelimitedTable([['<b>literal</b>', '1\n2'], ['a|b', '**plain**']]);
  const md = renderMarkdown('| A | B |\n|---|---|\n| a\\|b | **bold** |');
  const sharedOpening = '<div class="table-scroll" style="--table-columns:2"><table>';
  assert.ok(csv.includes(sharedOpening));
  assert.ok(md.includes(sharedOpening));
  assert.match(csv, /<td>&lt;b&gt;literal&lt;\/b&gt;<\/td>/);
  assert.match(csv, /<td>1<br>\n2<\/td>/);
  assert.match(csv, /<td>a\|b<\/td>/);
  assert.match(csv, /<td>\*\*plain\*\*<\/td>/);
  assert.match(md, /<td><strong>bold<\/strong><\/td>/);
});

test('missing first-row columns are padded for fixed table layout', () => {
  const table = renderDelimitedTable([['A'], ['B', 'C', 'D']]);
  assert.match(table, /--table-columns:3/);
  assert.match(table, /<tr>\n<td>A<\/td>\n<td><\/td>\n<td><\/td>\n<\/tr>/);
});
