import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmDraftName, nextDraftName } from '../src/document-name.ts';

test('new draft names are distinct even on filesystems that ignore case', () => {
  assert.equal(nextDraftName([]), 'Untitled.md');
  assert.equal(nextDraftName(['untitled.MD', 'Untitled-2.md']), 'Untitled-3.md');
});

test('name confirmation uses the explicit extension and rejects invalid path characters', () => {
  assert.equal(confirmDraftName(' 報告.CSV ', 'Untitled.md'), '報告.CSV');
  assert.equal(confirmDraftName('報告', 'old.tsv'), '報告.tsv');
  assert.equal(confirmDraftName('foo.bar.md', 'Untitled.md'), 'foo.bar.md');
  for (const name of ['', '..', '../report.txt', 'file\\report.txt', 'foo.', 'a\u0000.md']) {
    assert.equal(confirmDraftName(name, 'Untitled.md'), undefined);
  }
});
