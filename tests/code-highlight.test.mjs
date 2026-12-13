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
  assert.throws(() => parseSyntax('{"schemaVersion":3,"language":"v"}'), /schemaVersion/);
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

test('SystemVerilog schema 2 renders types, numbers, directives and system tasks using existing scopes', async () => {
  const { parseSyntax, putSyntax, restoreSyntax } = await import('../src/syntax-definitions.ts');
  const { readFile } = await import('node:fs/promises');
  const fromDocs = async (name) => parseSyntax(await readFile(new URL('../docs/syntax/'+name, import.meta.url),'utf8'));
  const [legacy, enhanced] = await Promise.all([fromDocs('verilog.yomu-syntax.json'), fromDocs('verilog-systemverilog.yomu-syntax.json')]);
  const definitions = restoreSyntax(JSON.stringify(putSyntax([legacy], enhanced)));
  assert.equal(definitions.length, 1);
  assert.deepEqual(definitions[0], enhanced);
  const tick = String.fromCharCode(96);
  const fence = tick.repeat(3);
  const source = [
    'module demo; parameter int THRESHOLD = 10;',
    'always_ff if (enabled) begin end else begin end',
    'task run; for(;;) iffy = 0; endtask',
    'output logic [DATA_WIDTH-1:0] count_out;',
    "assign x = 1'b1 + 8'hFF + 4'sb10xz + '0 + 12 'd 15 + 2.5e-3 + 10ns;",
    tick+'ifdef DEBUG',
    tick+'include "file.svh"',
    'assign value = '+tick+'WIDTH;',
    '$display("'+tick+'NOT_A_MACRO <b>"); // '+tick+"include 12'hAA",
    '/* '+tick+'include 3ns */',
    'logic \\int.form ; logic ordinary123;'
  ].join('\n');
  for (const label of ['verilog','v','systemverilog','SV','vh','svh']) {
    const html = renderMarkdown(fence+label+'\n'+source+'\n'+fence, definitions);
    for (const [scope, values] of [
      ['keyword', ['module', 'parameter', 'output', 'assign', 'begin', 'end']],
      ['control', ['always_ff','if','else','task','for','endtask']],
      ['type', ['int', 'logic']],
      ['number', ['10','1','0',"1'b1","8'hFF","4'sb10xz","'0","12 'd 15",'2.5e-3','10ns']],
      ['preprocessor', [tick+'ifdef',tick+'include',tick+'WIDTH']],
      ['string', ['"file.svh"', '"'+tick+'NOT_A_MACRO &lt;b&gt;"']],
      ['built_in', ['$display']]
    ]) {
      for (const value of values) assert.ok(html.includes('hljs-'+scope+'">'+value+'</span>'), scope+': '+value);
    }
    assert.ok(html.includes('DATA_WIDTH-<span class="hljs-number">1</span>:<span class="hljs-number">0</span>'));
    assert.ok(html.includes('hljs-comment">// '+tick+"include 12'hAA</span>"));
    assert.ok(html.includes('hljs-comment">/* '+tick+'include 3ns */</span>'));
    assert.ok(html.includes('\\int.form ;'));
    assert.ok(html.includes(' ordinary123;'));
    const code = html.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1] ?? '';
    assert.equal(code.replace(/<\/?span(?: class="[^"]+")?>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'), source+'\n');
  }
  const literalOnly = renderMarkdown(fence+'verilog\n'+source+'\n'+fence, [legacy]);
  assert.doesNotMatch(literalOnly, /hljs-(?:control|type|number|preprocessor)/);
});

test('optional syntax rules are validated and never accept user regex', async () => {
  const { validateSyntax } = await import('../src/syntax-definitions.ts');
  const data = {schemaVersion:2, language:'demo'};
  assert.throws(() => validateSyntax({...data, numberStyle:'a.*'}), /numberStyle/);
  assert.throws(() => validateSyntax({...data, regex:['a.*']}), /未対応/);
  assert.throws(() => validateSyntax({...data, keywords:['int'], types:['int']}), /複数の分類/);
  assert.throws(() => validateSyntax({...data, keywords:['if'], controlKeywords:['if']}), /複数の分類/);
  assert.throws(() => validateSyntax({...data, identifierPrefixes:['//'],lineComments:['//']}), /重複/);
  assert.throws(() => validateSyntax({...data, schemaVersion:1, types:['int']}), /未対応/);
});

test('Python uses the shared control scope without reclassifying declarations, strings, or identifiers', () => {
  const code = [
    'class Demo:',
    '    def run(self, values):',
    '        # if return while',
    '        while values:',
    '            return [f"{value}" for value in values if value else "return"]',
    '        yield from values',
    '        return_value = "for"',
  ].join('\n');
  for (const label of ['python', 'py', 'python3']) {
    const result = renderMarkdown('~~~'+label+'\n'+code+'\n~~~');
    for (const word of ['while','return','for','if','else','yield']) assert.ok(result.includes('hljs-control">'+word+'</span>'),word);
    for (const word of ['class','def','in','from']) assert.ok(result.includes('hljs-keyword">'+word+'</span>'),word);
    assert.match(result, /hljs-comment"># if return while<\/span>/);
    assert.match(result, /hljs-string">&quot;return&quot;<\/span>/);
    assert.match(result, /hljs-subst">\{value\}<\/span>/);
    assert.match(result, /return_value = /);
  }
  assert.match(renderMarkdown('~~~bash\nif true; then echo done; fi\n~~~'),/hljs-keyword">if<\/span>/);
});
