import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWaveDrom } from '../src/preview-wavedrom.ts';

test('WaveDrom renders standard WaveJSON with lanes, groups, captions and edges', async () => {
  const svg = await renderWaveDrom(`{
    signal: [
      {name: 'クロック', wave: 'P......'},
      ['Bus', {name:'data & value', wave:'x.=3.4x', data:['A', 'B', 'C'], node:'..a.b..'}],
    ],
    head: {text:'Wave <b>test</b>', tick:0},
    edge: ['a~>b delay'],
    config: {hscale: 1},
  }`);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<style>text\{/);
  assert.match(svg, /viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /<use[^>]+xlink:href="#Pclk"/);
  assert.match(svg, /クロック/);
  assert.match(svg, /data &amp; value/);
  assert.match(svg, /font-weight="bold">test/);
  assert.match(svg, />delay</);
});

test('each WaveDrom SVG includes its own wave definitions and style', async () => {
  const source = "{signal: [{name:'clk', wave:'p....'}]}";
  const first = await renderWaveDrom(source);
  const second = await renderWaveDrom(source);
  assert.equal(first, second);
  assert.match(second, /<defs>/);
  assert.match(second, /id="pclk"/);
});

test('WaveDrom treats document labels as text, never includes active elements or external references', async () => {
  const svg = await renderWaveDrom(JSON.stringify({
    signal: [{ name: '<image href="https://example.com/foo">&lt;', wave: '2.2.', data: ['</tspan><script>'] }],
    head: {text: '<foreignObject><a href="https://example.com/">click</a>'},
    config: { skin: 'https://example.com/', marks: false },
  }));
  assert.match(svg, /&lt;image href=&quot;https:\/\/example.com\/foo&quot;&gt;&amp;lt;/);
  assert.doesNotMatch(svg, /<(?:image|script|foreignObject|a)(?: |>)|(?:href|src)="(?:https?:|javascript:)/i);
  await assert.rejects(renderWaveDrom("{signal:[{wave:'2.', data:[['a',{href:'https://example.com/'}]]}]}"), /invalid data/);
});

test('WaveDrom rejects non-data input and excessive diagrams', async () => {
  for (const source of [
    '{assign: []}', '{signal:[]}', '{signal:(function(){return []})()}',
    "{signal:[{wave:'p....', period:Infinity}]}",
    "{signal:[{wave:'p....', phase:100000000}]}",
    "{signal:[{wave:['pw',{d:'m 0 0'}]}]}",
    JSON.stringify({ signal: [{ wave: 'p' + '.'.repeat(200) }], config: { hscale: 10 } }),
    JSON.stringify({ signal: new Array(65).fill({ wave: 'p....' }) }),
    ' '.repeat(32769),
  ]) await assert.rejects(renderWaveDrom(source));
});
