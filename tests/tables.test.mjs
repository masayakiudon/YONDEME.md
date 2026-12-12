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

test('an edited CSV cell preserves the other fields, original delimiters, and record endings', async () => {
  const { replaceDelimitedCell } = await import('../src/delimited.ts');
  const raw = '\uFEFF"one",x," keep "\r\n1,2,\r\n';
  const result = replaceDelimitedCell(raw, ',', 0, 1, 'x,"two"\n続き');
  assert.equal(result, '\uFEFF"one","x,""two""\n続き"," keep "\r\n1,2,\r\n');
  assert.deepEqual(parseCsv(result), [['one', 'x,"two"\n続き', ' keep '], ['1','2','']]);
  assert.equal(replaceDelimitedCell(raw, ',', 1, 2, 'last'), '\uFEFF"one",x," keep "\r\n1,2,last\r\n');
  assert.throws(() => replaceDelimitedCell(raw, ',', 0, 3, 'not present'), /does not exist/);
  assert.equal(replaceDelimitedCell(raw, ',', 0, 0, 'one'), raw);
});

test('TSV does not newly emit embedded newlines or tabs and preserves an untouched legacy multiline cell', async () => {
  const { replaceDelimitedCell } = await import('../src/delimited.ts');
  const source = 'old\t"one\ntwo"\n';
  assert.equal(replaceDelimitedCell(source, '\t', 0, 0, 'new'), 'new\t"one\ntwo"\n');
  assert.throws(() => replaceDelimitedCell(source, '\t', 0, 0, 'new\nrow'), /one line/);
  assert.throws(() => replaceDelimitedCell(source, '\t', 0, 0, 'new\tcolumn'), /one line/);
});

test('only existing editable cells get edit affordances', () => {
  const html = renderDelimitedTable([['A'], ['B','C']], true);
  assert.match(html, /data-yomu-cell="0:0"/);
  assert.doesNotMatch(html, /data-yomu-cell="0:1"/);
  assert.match(html, /data-yomu-cell="1:1"/);
  assert.doesNotMatch(renderDelimitedTable([['A']]), /data-yomu-cell/);
});
