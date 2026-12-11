import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCsv } from '../src/csv.ts';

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
