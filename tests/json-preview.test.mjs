import assert from 'node:assert/strict';
import test from 'node:test';
import { renderJsonPreview, renderMarkdown } from '../src/preview.ts';
import { restoreSyntax, putSyntax, validateSyntax } from '../src/syntax-definitions.ts';

const document = '{\n  "title": "<script>&",\n  "total": -12.5e2,\n  "enabled": true,\n  "empty": null\n}';
const fence = '```json\n' + document + '\n```';

test('JSON code fences and standalone Preview share the built-in token colors', () => {
  for (const html of [renderMarkdown(fence), renderJsonPreview(document)]) {
    assert.match(html, /class="language-json"/);
    for (const kind of ['attr', 'string', 'number', 'literal', 'punctuation']) {
      assert.match(html, new RegExp('class="hljs-' + kind + '"'));
    }
    assert.match(html, /&lt;script&gt;&amp;/);
    assert.doesNotMatch(html, /<script>/);
  }
  const html = renderJsonPreview(document);
  assert.match(html, /data-source-line="0" data-source-end="6"/);
  assert.match(html, /\n  <span class="hljs-attr">/);
});

test('incomplete JSON remains visible and large input has a bounded plain preview', () => {
  assert.match(renderJsonPreview('{\n  "key":'), /hljs-attr/);
  const large = renderJsonPreview(JSON.stringify({ large: '<img>'.repeat(30000) }));
  assert.doesNotMatch(large, /<img|hljs-/);
  assert.match(large, /&lt;img&gt;/);
});

test('reserving json does not prevent previously stored custom languages from loading', () => {
  const old = validateSyntax({ schemaVersion: 1, language: 'custom-json', aliases: ['json', 'local-data'], keywords: ['example'] });
  const other = validateSyntax({ schemaVersion: 1, language: 'custom-shell', keywords: ['command'] });
  const restored = restoreSyntax(JSON.stringify([old, other]));
  assert.deepEqual(restored, [old, other]);
  assert.throws(() => putSyntax([], old), /重複/);
  assert.match(renderMarkdown(fence, restored), /hljs-attr/);
  assert.match(renderMarkdown('```local-data\nexample\n```', restored), /hljs-keyword/);
});
