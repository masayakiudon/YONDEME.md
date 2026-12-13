/// <reference types="vite/client" />

import type MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';

const inlineLimit = 1_024;
const displayLimit = 4_096;
const formulaLimit = 100;
const documentLimit = 24_000;

function escapedAt(source: string, index: number): boolean {
  let start = index;
  while (start > 0 && source[start - 1] === '\\') start--;
  return (index - start) % 2 !== 0;
}

export function installPreviewMath(parser: MarkdownIt): void {
  parser.inline.ruler.after('escape', 'yomu_math_inline', (state, silent) => {
    const { src, pos, posMax } = state;
    if (src[pos] !== '$' || src[pos - 1] === '$' || !src[pos + 1] ||
      /[\s$]/.test(src[pos + 1])) return false;

    for (let end = pos + 1, limit = Math.min(posMax, pos + inlineLimit + 2); end < limit; end++) {
      if (src[end] === '\n') return false;
      if (src[end] !== '$' || escapedAt(src, end)) continue;
      // Whitespace next to an inner delimiter or a digit just after the closing
      // delimiter both indicate literal text, e.g. "from $5 to $10".
      if (src[end + 1] === '$' || /\s/.test(src[end - 1]) || /\d/.test(src[end + 1] ?? '') || end === pos + 1) return false;
      if (!silent) {
        const token = state.push('yomu_math_inline', 'span', 0);
        token.content = src.slice(pos + 1, end);
      }
      state.pos = end + 1;
      return true;
    }
    return false;
  });

  parser.block.ruler.after('fence', 'yomu_math_block', (state, start, end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const source = state.src;
    const trimLine = (line: number) => source.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]).trimEnd();
    const first = trimLine(start);
    if (!first.startsWith('$$') || first[2] === '$' || first.length > displayLimit + 4) return false;

    let last = start;
    let content: string;
    if (first.length > 2) {
      const close = first.length - 2;
      if (close <= 2 || !first.endsWith('$$') || first[close - 1] === '$' || escapedAt(first, close)) return false;
      content = first.slice(2, close).trim();
    } else {
      for (last = start + 1; last < end; last++) {
        const from = state.bMarks[last] + state.tShift[last];
        if (state.eMarks[last] - state.eMarks[start] > displayLimit + 2 ||
          (from < state.eMarks[last] && state.sCount[last] < state.blkIndent)) return false;
        if (trimLine(last) === '$$') break;
      }
      if (last === end) return false;
      content = state.getLines(start + 1, last, state.blkIndent, false).trim();
    }
    if (!content || content.length > displayLimit) return false;
    if (!silent) {
      const token = state.push('yomu_math_block', 'div', 0);
      token.map = [start, last + 1];
      token.content = content;
      state.line = last + 1;
    }
    return true;
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

  parser.renderer.rules.yomu_math_inline = (tokens, i) =>
    '<span class="yomu-math-inline" data-yomu-math>' + parser.utils.escapeHtml(tokens[i].content) + '</span>';
  parser.renderer.rules.yomu_math_block = (tokens, i, options, _env, renderer) =>
    '<div class="yomu-math-block" data-yomu-math' + renderer.renderAttrs(tokens[i]) + '>' +
    parser.utils.escapeHtml(tokens[i].content) + '</div>\n';
}

type Katex = typeof import('katex')['default'];
let cachedKatex: Promise<Katex> | undefined;
function loadKatex(): Promise<Katex> {
  return cachedKatex ??= Promise.all([
    import('katex'),
    import('katex/dist/katex.min.css'),
    import('./preview-math.css'),
  ]).then(([module]) => module.default).catch((error: unknown) => {
    cachedKatex = undefined;
    throw error;
  });
}

function markError(element: HTMLElement): void {
  element.setAttribute('data-yomu-math-state', 'error');
  element.setAttribute('title', '数式を表示できませんでした。Sourceで原文を確認できます。');
}

export async function hydratePreviewMath(preview: HTMLElement): Promise<void> {
  const equations: [HTMLElement, string, boolean][] = [];
  let remaining = documentLimit;
  for (const element of preview.querySelectorAll<HTMLElement>('[data-yomu-math]:not([data-yomu-math-state])')) {
    const source = element.textContent ?? '';
    const block = element.classList.contains('yomu-math-block');
    if (!source || source.length > (block ? displayLimit : inlineLimit) ||
        source.length > remaining || equations.length >= formulaLimit) {
      markError(element);
      continue;
    }
    remaining -= source.length;
    element.setAttribute('data-yomu-math-state', 'loading');
    equations.push([element, source, block]);
  }
  if (!equations.length) return;

  let katex: Katex;
  try {
    katex = await loadKatex();
  } catch {
    equations.forEach(([element]) => markError(element));
    return;
  }

  for (const [element, source, displayMode] of equations) {
    if (!preview.contains(element)) continue;
    try {
      const math = katex.renderToString(source, {
        displayMode,
        trust: false,
        strict: 'error',
        throwOnError: true,
        maxExpand: 200,
        maxSize: 20,
      });
      const fragment = DOMPurify.sanitize(math, {
        USE_PROFILES: { html: true, mathMl: true, svg: true },
        FORBID_TAGS: ['a', 'img', 'image', 'foreignObject', 'use'],
        RETURN_DOM_FRAGMENT: true,
      });
      if (!fragment?.firstElementChild) { markError(element); continue; }
      element.replaceChildren(fragment);
      element.setAttribute('data-yomu-math-state', 'rendered');
    } catch {
      markError(element);
    }
  }
}
