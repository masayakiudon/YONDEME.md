import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraft, isDirty } from '../src/draft.ts';
import { restoreTab, snapshotTab } from '../src/session.ts';

test('checkpoint restores edits without treating them as a save or trusting cached native access', () => {
  const draft = { ...createDraft('\uFEFFbefore\r\n'), text: 'after\n' };
  const snapshot = snapshotTab({ id: 'document-2', name: 'demo.csv', draft,
    target: { kind: 'native', path: '/sample/demo.csv', writable: true } });
  const restored = restoreTab(snapshot);
  assert.equal(restored.draft.text, 'after\n');
  assert.equal(restored.draft.savedText, 'before\n');
  assert.equal(restored.draft.rawOnDisk, '\uFEFFbefore\r\n');
  assert.equal(restored.target.writable, false);
  assert.equal(isDirty(restored.draft), true);
});

test('a new empty draft and its confirmed name survive a session round trip without a file target', () => {
  const restored = restoreTab(snapshotTab({ id: 'document-3', name: 'draft.tsv',
    draft: createDraft(''), newFile: true }));
  assert.equal(restored.name, 'draft.tsv');
  assert.equal(restored.draft.text, '');
  assert.equal(restored.newFile, true);
  assert.equal(restored.target, undefined);
});
