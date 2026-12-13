import assert from 'node:assert/strict';
import test from 'node:test';
import { codeHighlighter } from '../src/code-highlight.ts';
import { renderMarkdown } from '../src/preview.ts';

test('Shell and Python fences are highlighted with aliases and mixed-case labels', () => {
  for (const label of ['shell','bash','sh','zsh','SHELL']) {
    assert.match(renderMarkdown('```'+label+'\nif true; then echo "hello"; fi\n```'), /class="hljs-keyword">if/);
  }
  for (const label of ['python','py','python3','Python']) {
    assert.match(renderMarkdown('```'+label+'\ndef greet():\n    return "hello"\n```'), /class="hljs-string">/);
  }
});

test('unrecognized and unlabeled fences stay plain, with raw markup escaped', () => {
  for (const label of ['verilog','c','html','']) {
    const html = renderMarkdown('```'+label+'\n<b>literal</b>\n```');
    assert.match(html, /&lt;b&gt;literal&lt;\/b&gt;/);
    assert.doesNotMatch(html, /hljs-/);
  }
  const html = renderMarkdown('```shell\necho "<b>literal</b> & text"\n```');
  assert.doesNotMatch(html, /<b>literal<\/b>/);
  assert.match(html, /&lt;b&gt;literal&lt;\/b&gt; &amp; text/);
  assert.match(html, /data-source-line="0"/);
});

test('large code and exhausted per-document budget fall back to plain text', () => {
  const highlight = codeHighlighter();
  assert.equal(highlight('x'.repeat(32_001), 'python'), '');
  const fragment = 'x '.repeat(16_000);
  for (let i=0;i<4;i++) assert.notEqual(highlight(fragment, 'python'), '');
  assert.equal(highlight('print(1)','python'), '');
});

test('imported labels and alias are case-insensitive, literal tokens are escaped and copied as text', async () => {
  const { parseSyntax } = await import('../src/syntax-definitions.ts');
  const { readFile } = await import('node:fs/promises');
  const definition = parseSyntax(await readFile(new URL('../docs/syntax/verilog.yomu-syntax.json', import.meta.url),'utf8'));
  const result = renderMarkdown('```V\nmodule notmodule; /* <b>\nend */\n"module \\"quote\\""; // endmodule\nendmodule\n```', [definition]);
  assert.match(result, /hljs-keyword">module<\/span> notmodule/);
  assert.match(result, /hljs-comment">\/\* &lt;b&gt;\nend \*\//);
  assert.match(result, /hljs-string">"module \\"quote\\""<\/span>/);
  assert.match(result, /hljs-comment">\/\/ endmodule/);
  assert.match(result, /hljs-keyword">endmodule/);
});

test('malformed schema, built-in and custom collisions, and oversized input are rejected', async () => {
  const { parseSyntax, putSyntax, restoreSyntax } = await import('../src/syntax-definitions.ts');
  const valid = parseSyntax('{"schemaVersion":1,"language":"verilog","aliases":["v"]}');
  assert.throws(() => parseSyntax('{"schemaVersion":2,"language":"v"}'), /schemaVersion/);
  assert.throws(() => parseSyntax('{"schemaVersion":1,"language":"v","script":"invalid"}'), /未対応/);
  assert.throws(() => parseSyntax(' '.repeat(65_537)), /64 KB/);
  assert.throws(() => putSyntax([], { ...valid, aliases: ['py'] }), /重複/);
  assert.throws(() => putSyntax([valid], { ...valid, language: 'other' }), /重複/);
  assert.deepEqual(restoreSyntax(JSON.stringify([valid])), [valid]);
  assert.equal(putSyntax([valid], { ...valid, aliases: ['vlang'] }).length, 1);
});

test('Bash argument count is not a comment and nested quotes keep the surrounding string intact', () => {
  const code = 'if [[ $# -lt 1 ]]; then\n  echo "outer $(basename "$0") text"\nfi\n';
  const html = codeHighlighter()(code, 'shell');
  assert.match(html, /hljs-variable">\$#<\/span>/);
  assert.doesNotMatch(html, /hljs-comment/);
  assert.match(html, /hljs-subst">\$\(basename/);
  assert.match(html, /text&quot;<\/span>/);
  assert.match(html, /hljs-keyword">fi<\/span>/);
});
