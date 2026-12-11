import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraft, encodeDraft, isDirty, markSaved } from '../src/draft.ts';
import { decodeUtf8, readUtf8 } from '../src/web-files.ts';

test('opening and undoing text are clean, with a byte-equivalent unedited copy', () => {
  const raw = '\uFEFF名前\r\n東京\n大阪\r';
  const open = createDraft(raw);
  assert.equal(open.text, '名前\n東京\n大阪\n');
  assert.equal(isDirty(open), false);
  assert.equal(encodeDraft(open), raw);
  assert.equal(isDirty({ ...open, text: '別' }), true);
  assert.equal(isDirty({ ...open, text: open.savedText }), false);
});

test('edited text preserves a UTF-8 BOM and the original newline convention', () => {
  const open = createDraft('\uFEFFalpha\r\nbeta\r\n');
  assert.equal(encodeDraft({ ...open, text: 'alpha\n東京\n' }), '\uFEFFalpha\r\n東京\r\n');
  assert.equal(encodeDraft({ ...createDraft('a\rb'), text: 'a\nc' }), 'a\rc');
});

test('a successful explicit save clears only the exact submitted text', () => {
  const snapshot = { ...createDraft('old'), text: 'new' };
  assert.equal(isDirty(markSaved(snapshot, snapshot, 'new')), false);
  const stillEditing = markSaved({ ...snapshot, text: 'newer' }, snapshot, 'new');
  assert.equal(stillEditing.text, 'newer');
  assert.equal(stillEditing.rawOnDisk, 'new');
  assert.equal(isDirty(stillEditing), true);
});

test('opening a browser file keeps its BOM and rejects damaged UTF-8', async () => {
  assert.equal(await readUtf8(new File(['\uFEFF東京'], 'test.txt')), '\uFEFF東京');
  await assert.rejects(readUtf8(new File([Uint8Array.of(0xff, 0xfe)], 'test.txt')), TypeError);
});

test('native selected-file bytes preserve UTF-8 BOM before an explicit write', () => {
  const bytes = Uint8Array.of(0xef, 0xbb, 0xbf, 0x78, 0x0d, 0x0a);
  const open = createDraft(decodeUtf8(bytes));
  assert.equal(encodeDraft({ ...open, text: 'y\n' }), '\uFEFFy\r\n');
});
