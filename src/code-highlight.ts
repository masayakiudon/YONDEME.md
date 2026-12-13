import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import { builtInSyntax, literalSyntax, type SyntaxDefinition } from './syntax-definitions.ts';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('python', python);
hljs.registerLanguage('json', json);

// Retag only complete keyword tokens emitted by the Python grammar. Keep its
// existing handling of f-strings, comments, names, and context-sensitive syntax.
const pythonControlToken = /<span class="hljs-keyword">(await|break|case|continue|elif|else|except|finally|for|if|match|pass|raise|return|try|while|with|yield)<\/span>/g;

const maxBlockLength = 32_000;
const maxDocumentLength = 128_000;

export function highlightJsonDocument(text: string): string | undefined {
  // Standalone files may be larger than an ordinary Markdown code fence.
  if (text.length > maxDocumentLength) return;
  try { return hljs.highlight(text, { language: 'json', ignoreIllegals: true }).value; }
  catch { /* Keep text visible while editing incomplete JSON. */ }
}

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
      if (!native) return custom!(code);
      const html = hljs.highlight(code, { language: native, ignoreIllegals: true }).value;
      return native === 'python'
        ? html.replace(pythonControlToken, '<span class="hljs-control">$1</span>')
        : html;
    } catch {
      return ''; // Let Markdown-it render escaped, uncoloured text.
    }
  };
}
