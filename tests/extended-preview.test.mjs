import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../src/preview.ts';

test('only recognized figure fences replace highlighting and their source remains escaped', () => {
  const input = [
    '# Examples', '', '```WaveDrom', "signal: '<unsafe>'", '```', '',
    '```vega-lite', '{"mark":"bar"}', '```', '', '```mermaid extra', 'graph LR', '```', '',
    '```python', 'for x in items:', '    print(x)', '```',
  ].join('\n');
  const html = renderMarkdown(input);
  assert.match(html, /<figure [^>]*data-yomu-diagram="wavedrom" data-source-line="2" data-source-end="5">/);
  assert.match(html, /<figure [^>]*data-yomu-diagram="vega-lite" data-source-line="6" data-source-end="9">/);
  assert.match(html, /&lt;unsafe&gt;/);
  assert.doesNotMatch(html, /<unsafe>|data-yomu-diagram="mermaid"/);
  assert.match(html, /<span class="hljs-control">for<\/span>/);
});

test('all preview extensions coexist without losing original body anchors or ordinary links', () => {
  const input = [
    'First[^same] and $x^2$.', '', '[^same]: A note.', '', '> [!NOTE]', '> Alert body.', '',
    '[Ordinary link](./docs/guide.md)', '', '$$', 'a + b', '$$'
  ].join('\n');
  const html = renderMarkdown(input);
  assert.match(html, /class="footnote-ref"/);
  assert.match(html, /class="yomu-alert yomu-alert-note" data-source-line="4"/);
  assert.match(html, /href="\.\/docs\/guide\.md"/);
  assert.match(html, /class="yomu-math-block" data-yomu-math data-source-line="9"/);
  assert.doesNotMatch(html.slice(html.indexOf('class="footnotes-sep"')), /data-source-line/);
});
