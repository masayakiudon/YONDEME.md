import assert from 'node:assert/strict';
import test from 'node:test';
import { localImageParts, nativeImageBlob } from '../src/local-images.ts';
import { renderMarkdown } from '../src/preview.ts';

test('Markdown defers local image loading without changing HTTPS images or alt text', () => {
  const html = renderMarkdown('![メイン画面](docs/images/screenshot_v0.65.png)\n\n![remote](https://example.com/photo.png)');
  assert.match(html, /<img alt="メイン画面" data-yomu-image="docs\/images\/screenshot_v0\.65\.png">/);
  assert.match(html, /<img src="https:\/\/example.com\/photo\.png" alt="remote">/);
  assert.doesNotMatch(html, /src="docs\/images/);
});

test('only safe path components and raster formats reach the relative resolver', () => {
  assert.deepEqual(localImageParts('docs/images/%E7%94%BB%E5%83%8F.PNG'), ['docs','images','画像.PNG']);
  assert.deepEqual(localImageParts('../assets/demo.webp#fragment'), ['..','assets','demo.webp']);
  for (const src of ['/tmp/a.png','file:///tmp/a.png','https://example.com/a.png','docs/a%2Fb.png','docs/a%00b.png','docs/a.svg']) assert.equal(localImageParts(src), undefined, src);
});

test('native image payload becomes a typed blob without a numeric IPC array', async () => {
  const blob = nativeImageBlob({mime:'image/png', data:'iVBORw0KGgo='});
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [137,80,78,71,13,10,26,10]);
  assert.throws(() => nativeImageBlob({mime:'image/svg+xml', data:''}));
});
