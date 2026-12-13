import assert from 'node:assert/strict';
import test from 'node:test';
import MarkdownIt from 'markdown-it';
import { installMarkdownMarkup, jumpToFootnote } from '../src/markdown-markup.ts';

const markdown = new MarkdownIt({ html: false, linkify: true, breaks: false });
installMarkdownMarkup(markdown);

test('only standalone top-level alert markers become labeled blocks', () => {
  for (const kind of ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']) {
    const html = markdown.render('> [!' + kind + ']\n> 日本語 **太字**\n>\n> 追記\n');
    assert.match(html, new RegExp('yomu-alert-' + kind.toLowerCase()));
    assert.match(html, /<p>日本語 <strong>太字<\/strong><\/p>/u);
    assert.match(html, /<p>追記<\/p>/u);
    assert.doesNotMatch(html, /\[!/);
  }
  for (const ordinary of ['> [!NOTE] text', '> [!UNKNOWN]\n> body', '> \\[!NOTE]\n> body', '> > [!NOTE]\n> > body', '\`\`\`md\n> [!NOTE]\n\`\`\`']) {
    assert.doesNotMatch(markdown.render(ordinary), /yomu-alert/, ordinary);
  }
  assert.doesNotMatch(markdown.render('> [!NOTE]\n>\n> body'), /<p><\/p>/);
});

test('footnotes keep emphasis, repeated references and exactly one return link', () => {
  const html = markdown.render('First[^note]. Later[^note].\n\n[^note]: **根拠**\n\n    続き。\n');
  assert.match(html, /id="fnref1"/);
  assert.match(html, /id="fnref1:1">\[1\]/);
  assert.match(html, /<li id="fn1" class="footnote-item">/);
  assert.match(html, /<strong>根拠<\/strong>/u);
  assert.match(html, /続き。/u);
  assert.equal([...html.matchAll(/class="footnote-backref"/g)].length, 1);
  assert.match(html, /href="#fnref1" class="footnote-backref"/);
  assert.match(markdown.render('unknown[^missing]'), /\[\^missing\]/);
});

test('jump back targets the actual reference even for repeated labels', () => {
  const visits = [];
  const element = (name) => ({
    focus: () => visits.push('focus ' + name),
    scrollIntoView: () => visits.push('scroll ' + name),
  });
  const note = element('note');
  const firstRef = element('first');
  const repeatedRef = {
    ...element('repeated'), getAttribute: () => '#fn1',
    parentElement: { classList: { contains: (name) => name === 'footnote-ref' } },
  };
  const back = {
    getAttribute: () => '#fnref1',
    classList: { contains: (name) => name === 'footnote-backref' },
    closest: () => note,
  };
  const root = {
    querySelector: (selector) => selector === '#fn1.footnote-item' ? note : firstRef,
    contains: (node) => node === repeatedRef,
  };
  assert.equal(jumpToFootnote(root, repeatedRef), true);
  assert.equal(jumpToFootnote(root, back), true);
  assert.equal(jumpToFootnote(root, { getAttribute: () => '#section' }), false);
  assert.deepEqual(visits, ['focus note', 'scroll note', 'focus repeated', 'scroll repeated']);
});

test('the moved footnote appendix does not break monotonic Source position anchors', () => {
  const tokens = markdown.parse('First[^x].\n\n[^x]: This moves.\n\nLater.\n', {});
  const appendix = tokens.findIndex((token) => token.type === 'footnote_block_open');
  assert.ok(appendix > 0);
  assert.ok(tokens.slice(0, appendix).some((token) => token.map?.[0] === 4));
  assert.ok(tokens.slice(appendix).every((token) => token.map === null));
});
