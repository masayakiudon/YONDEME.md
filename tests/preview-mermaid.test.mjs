import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMermaidSource } from '../src/preview-mermaid.ts';

test('validates local flowcharts and sequence diagrams without changing their content', () => {
  for (const source of [
    'flowchart TD\n  A[開始] --> B[終了]',
    'graph LR; A --> B',
    '%% trusted diagram notes\nsequenceDiagram\n  A->>B: Hello',
  ]) assert.equal(validateMermaidSource(source), source);
});

test('rejects configuration, active blocks and diagrams outside the preview scope', () => {
  for (const source of [
    '\uFEFF---\nconfig:\n  theme: dark\n---\ngraph LR; A-->B',
    '%%{init: {"theme":"dark"}}%%\ngraph LR; A-->B',
    'graph LR; A-->B\nclick A "https://example.invalid"',
    'graph LR; A@{ img: "https://example.invalid/a.png" }',
    'graph LR; A[<img src="https://example.invalid/a.png">]',
    'graph LR; A-->B\nclassDef myClass fill:#abc',
    'sequenceDiagram\nA->>B: Hello\nlink A: Link @ https://example.invalid',
    'gantt\n  title not enabled',
    'graph LR\n' + 'x'.repeat(16_000),
  ]) assert.throws(() => validateMermaidSource(source));
});
