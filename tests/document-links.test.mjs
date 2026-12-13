import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPreviewLink, nativeLinkPath } from '../src/document-links.ts';

test('linked JSON, Markdown and heading links stay separate from external URLs', () => {
  assert.deepEqual(classifyPreviewLink('docs/syntax/example.yomu-syntax.json'), {kind:'document', parts:['docs','syntax','example.yomu-syntax.json'], fragment:undefined});
  assert.deepEqual(classifyPreviewLink('./docs/platform-compatibility.md#日本語'), {kind:'document', parts:['docs','platform-compatibility.md'], fragment:'日本語'});
  assert.deepEqual(classifyPreviewLink('../Read%20Me.md?query#part'), {kind:'document', parts:['..','Read Me.md'], fragment:'part'});
  assert.deepEqual(classifyPreviewLink('#%E7%9B%AE%E6%AC%A1'), {kind:'anchor', fragment:'目次'});
  assert.deepEqual(classifyPreviewLink('https://example.com/docs'), {kind:'external', url:'https://example.com/docs'});
  for (const href of ['javascript:foo', 'data:text/html,something', 'file:///tmp/note.md', '//example.com/x.md', '/private/a.md', 'docs/x%2fy.md', 'docs/x%5Cy.md', 'docs/x%00y.md', 'docs/x:stream.md', 'https://u:p@example.com/x.md', './script.sh', 'docs/%bad.md']) {
    assert.deepEqual(classifyPreviewLink(href), {kind:'blocked'}, href);
  }
});

test('link display identity follows native and file URL locations', () => {
  assert.equal(nativeLinkPath('/workspace/README.md', ['docs', 'a.json']), '/workspace/docs/a.json');
  assert.equal(nativeLinkPath('C:\\project\\docs\\README.md', ['..', 'File 1.md']), 'C:\\project\\File 1.md');
  assert.equal(nativeLinkPath('file:///workspace/docs/README.md', ['..', 'File #1.md']), 'file:///workspace/File%20%231.md');
});
