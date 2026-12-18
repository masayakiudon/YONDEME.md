import assert from 'node:assert/strict';
import test from 'node:test';
import { countSource, declaredProperties, formatPropertyDate } from '../src/file-properties.ts';
import { createDraft } from '../src/draft.ts';
import { snapshotTab, restoreTab } from '../src/session.ts';

test('counts physical source lines, blank lines, spaces and Unicode code points', () => {
  assert.deepEqual(countSource(''), { lines: 0, characters: 0 });
  assert.deepEqual(countSource('\r\n'), { lines: 1, characters: 0 });
  assert.deepEqual(countSource('あ 😀\r\n\rタブ\t\r行'), { lines: 4, characters: 7 });
  assert.deepEqual(countSource(createDraft('\uFEFFname,place\r\n"two\r\nlines",東京\r\n').text), { lines: 3, characters: 23 });
});

test('only explicit flat metadata in the first bounded Markdown front matter is shown', () => {
  assert.deepEqual(declaredProperties('---\nauthor: 山田 # comment\ncreated_with: "Editorial Tool #1"\n---\n# Title'),
    { author: '山田', application: 'Editorial Tool #1' });
  assert.deepEqual(declaredProperties('first line\n---\ncreator: Nope\n---\n'), {});
  assert.deepEqual(declaredProperties('---\nauthor: [a,b]\ncreator: !custom xyz\napp: >\n  nope\n---\n'), {});
  assert.equal(formatPropertyDate(), '取得できません');
  assert.equal(formatPropertyDate(Infinity), '取得できません');
});

test('browser file snapshot metadata survives without requiring a file handle', () => {
  const fileSnapshot = { size: 4, modified: 1700000000000 };
  const restored = restoreTab(snapshotTab({ id: 'x', name: 'x.md', draft: createDraft('text'), fileSnapshot }));
  assert.deepEqual(restored.fileSnapshot, fileSnapshot);
  assert.equal(restored.target, undefined);
});
