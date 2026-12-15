import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createDraft, isDirty } from '../src/draft.ts';
import { refreshWelcomeTab, restoreTab, snapshotTab } from '../src/session.ts';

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

test('upgrade updates only the untouched original Welcome tab', () => {
  const old = readFileSync(new URL('./fixtures/welcome-v1.0.0.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const current = readFileSync(new URL('../src/welcome.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const original = { id: 'document-1', name: 'Welcome.md', raw: old };
  const renewed = refreshWelcomeTab(original, current);
  assert.notStrictEqual(renewed, original);
  const windowsOriginal = { ...original, raw: old.replace(/\n/g, '\r\n') };
  assert.equal(restoreTab(refreshWelcomeTab(windowsOriginal, current)).draft.text, current);
  const restored = restoreTab(renewed);
  assert.equal(restored.draft.text, current);
  assert.equal(isDirty(restored.draft), false);

  for (const change of [
    { unsaved: '# My changes' },
    { raw: '# Saved notes' },
    { name: 'Renamed.md' },
    { id: 'document-2' },
    { newFile: true },
    { target: { kind: 'native', path: '/sample/Welcome.md', writable: true } },
  ]) {
    const other = { ...original, ...change };
    assert.strictEqual(refreshWelcomeTab(other, current), other);
  }
  assert.strictEqual(refreshWelcomeTab(renewed, current), renewed);
});

test('the Android guidance replaces the untouched 1.0.1 Welcome, not renamed or edited drafts', () => {
  const before = readFileSync(new URL('./fixtures/welcome-v1.0.1.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const current = readFileSync(new URL('../src/welcome.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const tab = { id: 'document-1', name: 'Welcome.md', raw: before.replace(/\n/g, '\r\n') };
  assert.match(current, /画像の読み取りを許可/);
  assert.equal(restoreTab(refreshWelcomeTab(tab, current)).draft.text, current);
  const modified = { ...tab, unsaved: '# My draft' };
  assert.strictEqual(refreshWelcomeTab(modified, current), modified);
  const savedAs = { ...tab, target: { kind: 'native', path: '/sample/Welcome.md' } };
  assert.strictEqual(refreshWelcomeTab(savedAs, current), savedAs);
});

test('the name change updates the exact 1.2.0 Welcome sample but never saved or pending edits', () => {
  const old = readFileSync(new URL('./fixtures/welcome-v1.2.0.md', import.meta.url), 'utf8');
  const current = readFileSync(new URL('../src/welcome.md', import.meta.url), 'utf8');
  const tab = { id: 'document-1', name: 'Welcome.md', raw: old };
  assert.match(current, /^# YONDEME\.mdへようこそ/m);
  assert.deepEqual(refreshWelcomeTab(tab, current), { ...tab, raw: current });
  for (const other of [
    { ...tab, raw: old + '\nPersonal note\n' }, { ...tab, unsaved: '' },
    { ...tab, target: { kind: 'native', path: '/sample/Welcome.md' } }
  ]) assert.strictEqual(refreshWelcomeTab(other, current), other);
});
