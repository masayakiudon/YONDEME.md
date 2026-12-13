import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import python from 'highlight.js/lib/languages/python';
import { builtInSyntax, literalSyntax, type SyntaxDefinition } from './syntax-definitions.ts';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('python', python);

const maxBlockLength = 32_000;
const maxDocumentLength = 128_000;

export function codeHighlighter(definitions: SyntaxDefinition[] = []) {
  const imported = new Map<string, ReturnType<typeof literalSyntax>>();
  for (const definition of definitions) {
    const highlight = literalSyntax(definition);
    for (const name of [definition.language, ...definition.aliases]) imported.set(name, highlight);
  }
  let remaining = maxDocumentLength;
  return (code: string, label: string): string => {
    const key = label.toLowerCase();
    const native = builtInSyntax.get(key);
    const custom = imported.get(key);
    if ((!native && !custom) || code.length > maxBlockLength || code.length > remaining) return '';
    remaining -= code.length;
    try {
      return native ? hljs.highlight(code, { language: native, ignoreIllegals: true }).value : custom!(code);
    } catch {
      return ''; // Let Markdown-it render escaped, uncoloured text.
    }
  };
}
