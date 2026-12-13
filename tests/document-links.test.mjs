import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeNativeUtf8, decodeUtf8 } from '../src/web-files.ts';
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

test('native linked documents accept WebKit postMessage bytes and preserve UTF-8 BOM and CRLF', () => {
  for (const fixture of ['\uFEFF# 日本語\r\n本文\r\n', '{"説明":"日本語"}\r\n']) {
    const bytes = new TextEncoder().encode(fixture);
    const byteArray = Array.from(bytes);
    assert.throws(() => decodeUtf8(byteArray), TypeError);
    assert.equal(decodeNativeUtf8(byteArray), fixture);
    assert.equal(decodeNativeUtf8(bytes.buffer), fixture);
    assert.equal(decodeNativeUtf8(bytes), fixture);
  }
  assert.throws(() => decodeNativeUtf8([0xff]), TypeError);
});
