import { lineAt, lineStarts, measureWrappedSource, sourceLineHeight } from './document-position.ts';

export type TextMatch = { start: number; end: number };
export type PreviewMatch = { first: Text; last: Text; start: number; end: number };

export function findText(text: string, query: string): TextMatch[] {
  if (!query) return [];
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Array.from(text.matchAll(new RegExp(literal, 'giu')), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

const block = 'p, h1, h2, h3, h4, h5, h6, pre, li, td, th, dt, dd, blockquote';

export function findPreview(root: HTMLElement, query: string): PreviewMatch[] {
  if (!query) return [];
  const hits: PreviewMatch[] = [];
  const nodes: { node: Text; start: number; end: number }[] = [];
  let group: Element | null = null;
  let text = '';
  function flush() {
    let first = 0;
    let last = 0;
    for (const hit of findText(text, query)) {
      while (nodes[first].end <= hit.start) first++;
      last = Math.max(first, last);
      while (nodes[last].end < hit.end) last++;
      hits.push({ first: nodes[first].node, last: nodes[last].node, start: hit.start - nodes[first].start, end: hit.end - nodes[last].start });
    }
    nodes.length = 0;
    text = '';
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node instanceof Element && node.matches('button, [role="status"], [hidden], .katex-mathml')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Element) {
      if (node.tagName === 'BR') flush();
      continue;
    }
    const value = node.textContent ?? '';
    const next = node.parentElement?.closest(block) ?? root;
    if (next !== group) { flush(); group = next; }
    if (value) {
      nodes.push({ node: node as Text, start: text.length, end: text.length + value.length });
      text += value;
    }
  }
  flush();
  return hits;
}

function toRange(match: PreviewMatch) {
  const range = document.createRange();
  range.setStart(match.first, match.start);
  range.setEnd(match.last, match.end);
  return range;
}

export function clearSearchHighlights() {
  globalThis.CSS?.highlights?.delete('yomu-found');
  globalThis.CSS?.highlights?.delete('yomu-current');
}

export function highlightMatches(hits: PreviewMatch[], current: number, repaintAll: boolean) {
  const registry = globalThis.CSS?.highlights;
  if (!registry || typeof Highlight !== 'function') return;
  if (repaintAll) registry.set('yomu-found', new Highlight(...hits.slice(0, 1500).map(toRange)));
  if (current >= 0 && hits[current]) {
    const highlight = new Highlight(toRange(hits[current]));
    highlight.priority = 1;
    registry.set('yomu-current', highlight);
  } else {
    registry.delete('yomu-current');
  }
}

export function showPreviewMatch(root: HTMLElement, hit: PreviewMatch) {
  const rect = toRange(hit).getBoundingClientRect();
  const viewport = root.getBoundingClientRect();
  const topInset = root.classList.contains('heading-trail-enabled') ? 38 : 24;
  if (rect.top < viewport.top + topInset || rect.bottom > viewport.bottom - 24) {
    root.scrollTop += rect.top - viewport.top - (viewport.height - rect.height) / 2;
  }
  const table = hit.first.parentElement?.closest<HTMLElement>('.table-scroll');
  if (!table) return;
  const frame = table.getBoundingClientRect();
  if (rect.left < frame.left + 8 || rect.right > frame.right - 8) {
    table.scrollLeft += rect.left - frame.left - (frame.width - rect.width) / 2;
  }
}

export function showSourceMatch(source: HTMLTextAreaElement, hit: TextMatch) {
  const text = source.value;
  const starts = lineStarts(text);
  const line = lineAt(starts, hit.start);
  const height = sourceLineHeight(source);
  const row = source.wrap === 'soft' ? measureWrappedSource(source, (y) => y(hit.start)) : line * height;
  source.setSelectionRange(hit.start, hit.end);
  if (row < source.scrollTop || row + height > source.scrollTop + source.clientHeight - 56) {
    source.scrollTop = row - source.clientHeight / 2;
  }
  if (source.wrap === 'soft') return;
  const style = getComputedStyle(source);
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return;
  context.font = style.font;
  const columnText = text.slice(starts[line], hit.start);
  const tabSize = Number(style.tabSize) || 2;
  let column = 0;
  const expanded = columnText.replace(/[^\t]+|\t/g, (part) => {
    if (part === '\t') {
      const spaces = tabSize - column % tabSize;
      column += spaces;
      return ' '.repeat(spaces);
    }
    column += part.length;
    return part;
  });
  const left = context.measureText(expanded).width;
  if (left < source.scrollLeft || left > source.scrollLeft + source.clientWidth - 100) {
    source.scrollLeft = left - source.clientWidth / 3;
  }
}
