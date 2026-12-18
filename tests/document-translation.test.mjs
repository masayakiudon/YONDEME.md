import assert from 'node:assert/strict';
import test from 'node:test';
import { createTranslationPlan, applyTranslationPlan } from '../src/document-translation.ts';
import { renderMarkdown } from '../src/preview.ts';

test('Markdown prose, tables, explicit links and footnotes preserve structure and line counts', () => {
  const doc = [
    '# First title', '', '> [!NOTE]',
    '> Read **this file** and [the guide](docs/guide.md "Keep title")',
    '', '1. [x] Done now.', '',
    '| Animal | Color |', '| --- | --- |', '| Black cat | Orange |', '',
    'Reference [friendly name][ref] with [^1] and ![Alt text](assets/logo.png).', '',
    '[^1]: First footnote line', '    Then another.', '', '[ref]: /absolute/path',
  ].join('\r\n');
  const plan = createTranslationPlan(doc);
  assert.deepEqual(plan.texts, [
    'First title', 'Read', 'this file', 'and', 'the guide', 'Done now.',
    'Animal', 'Color', 'Black cat', 'Orange', 'Reference', 'friendly name', 'with', 'and',
    'First footnote line', 'Then another.',
  ]);
  const output = applyTranslationPlan(plan, plan.texts.map(() => '翻訳'));
  assert.equal(doc.split('\r\n').length, output.split('\r\n').length);
  assert.match(output, /# 翻訳\r\n/);
  assert.match(output, /> \[!NOTE\]\r\n> 翻訳 \*\*翻訳\*\* 翻訳 \[翻訳\]\(docs\/guide.md "Keep title"\)/);
  assert.match(output, /\|\s翻訳\s\|\s翻訳\s\|\r\n\| --- \| --- \|/);
  assert.match(output, /\[翻訳\]\[ref\]/);
  assert.match(output, /!\[Alt text\]\(assets\/logo.png\)/);
  assert.match(output, /\[\^1\]: 翻訳\r\n    翻訳/);
  assert.ok(renderMarkdown(output).includes('href="docs/guide.md"'));
});

test('protected code, math, raw HTML and paths never reach the engine', () => {
  const tick = '\x60';
  const doc = [
    'Run ' + tick.repeat(2) + 'cargo ' + tick + 'test' + tick + ' now' + tick.repeat(2) + ' to check. Formula $HELLO$ stays.',
    '', 'Before code with ' + tick + 'url',
    'https://not-a-model.example/inside-code' + tick + ' after code',
    '', '~~~mermaid', 'secret diagram model', '~~~',
    '', '    secret indented code',
    '', '$$', 'secret expand math', '$$',
    '', '<div>', 'raw HTML body', '</div>',
    '', 'Path src/arch/readme.md and /opt/example/test.',
    '', 'Keep https://example.com/file and [shortcut][] unchanged.',
    '', '[shortcut]: documentation.md',
  ].join('\n');
  const { texts } = createTranslationPlan(doc);
  assert.deepEqual(texts, [
    'Run', 'to check. Formula', 'stays.', 'Before code with', 'after code',
    'Path', 'and', 'Keep', 'and', 'unchanged.',
  ]);
});

test('reply text cannot introduce Markdown structure or extra lines', () => {
  const source = '# Normal heading\n\nOne body line\n\n| Cell |\n| ---- |\n';
  const plan = createTranslationPlan(source);
  const output = applyTranslationPlan(plan, ['# 訳', '![x](https://bad.example)\n# second', 'Cell | two']);
  assert.equal(output.split('\n').length, source.split('\n').length);
  const html = renderMarkdown(output);
  assert.match(html, /<h1[^>]*># 訳<\/h1>/);
  assert.doesNotMatch(html, /<img/);
  assert.equal((html.match(/<th>/g) ?? []).length, 1);
  assert.throws(() => applyTranslationPlan(plan, []), /do not match/);
});

test('no-op replies preserve original bytes', () => {
  const source = '## Title ##\r\n\r\nWord with &amp; beyond.\r\n\r\n    fixed';
  const plan = createTranslationPlan(source);
  assert.equal(applyTranslationPlan(plan, plan.texts), source);
  assert.equal(applyTranslationPlan(plan, plan.texts.map(() => '  ')), source);
});

test('link destinations containing dollar signs cannot swallow adjacent prose', () => {
  const plan = createTranslationPlan('[the guide](docs/$file.md) and then continue');
  assert.deepEqual(plan.texts, ['the guide', 'and then continue']);
  assert.equal(applyTranslationPlan(plan, ['ガイド', '続ける']), '[ガイド](docs/$file.md) 続ける');
});

test('front matter and multilined HTML fragments stay opaque', () => {
  const source = [
    '---', 'title: Hidden title', '---', '', '# Real title',
    '', 'some <span>', 'literal multiline HTML', '</span>', '', 'Real prose',
  ].join('\n');
  const plan = createTranslationPlan(source);
  assert.deepEqual(plan.texts, ['Real title', 'Real prose']);
});

test('plaintext preserves addresses and line breaks without escaping Markdown metacharacters', () => {
  const plan = createTranslationPlan('Read https://example.org/guide and notes.\r\n# Heading here', 'text');
  assert.deepEqual(plan.texts, ['Read', 'and notes.', '# Heading here']);
  assert.equal(applyTranslationPlan(plan, ['見る', 'ノートも', '# 見出し']), '見る https://example.org/guide ノートも\r\n# 見出し');
});

test('Japanese prose is left alone even when it contains a Latin brand name', () => {
  const source = 'Previewで英語の技術文書を読む。\n\nEnglish documentation';
  const plan = createTranslationPlan(source);
  assert.deepEqual(plan.texts, ['English documentation']);
  assert.equal(applyTranslationPlan(plan, ['英語の文書']), 'Previewで英語の技術文書を読む。\n\n英語の文書');
});

test('Japanese output keeps nested emphasis and guards unspaced delimiters against ASCII punctuation', () => {
  const source = '**Bold with *emphasis* inside.**\n\nabc*foo*bar';
  const plan = createTranslationPlan(source);
  const output = applyTranslationPlan(plan, ['太字に', '強調', 'を含める。', 'abc', '!危険', 'bar']);
  const html = renderMarkdown(output);
  assert.match(html, /<strong>太字に <em>強調<\/em> を含める。<\/strong>/);
  assert.match(html, /abc<em>foo<\/em>bar/);
});
