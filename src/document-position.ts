type Anchor = { line: number; fraction: number; ratio: number };

export function lineStarts(text: string): number[] {
  const starts = [0];
  for (const newline of text.matchAll(/\r\n?|\n/g)) starts.push(newline.index + newline[0].length);
  return starts;
}

export function lineAt(starts: number[], offset: number): number {
  return previousIndex(starts.length, (index) => starts[index] <= offset);
}

function previousIndex(length: number, test: (index: number) => boolean): number {
  let start = 0;
  let end = length;
  while (start < end) {
    const mid = (start + end) >>> 1;
    if (test(mid)) start = mid + 1;
    else end = mid;
  }
  return start - 1;
}

export function sourceLineHeight(node: HTMLTextAreaElement) {
  return Number.parseFloat(getComputedStyle(node).lineHeight) || 24;
}

function maxScroll(node: HTMLElement) {
  return Math.max(0, node.scrollHeight - node.clientHeight);
}

type Layout = { count: number; line: (i: number) => number; y: (i: number) => number };

function previewLayout(node: HTMLElement): Layout {
  const inset = Number.parseFloat(getComputedStyle(node).paddingTop) || 0;
  const top = node.getBoundingClientRect().top + inset - node.scrollTop;
  const plain = node.querySelector('.plain-preview')?.firstChild;
  if (plain?.nodeType === Node.TEXT_NODE) {
    const starts = lineStarts(plain.textContent ?? '');
    const range = document.createRange();
    return {
      count: starts.length,
      line: (i) => i,
      y(i) {
        range.setStart(plain, starts[i]);
        range.collapse(true);
        return range.getBoundingClientRect().top - top;
      },
    };
  }

  // Top-level blocks and table rows provide anchors even when Source and Preview
  // differ greatly in height. Keep only the innermost anchor at a shared line.
  const elements = Array.from(node.querySelectorAll<HTMLElement>('[data-source-line]'));
  // A Markdown table's token is nested in an unannotated scrolling wrapper.
  const ordered = elements.filter((element) => !element.matches('thead, tbody'));
  return {
    count: ordered.length,
    line: (i) => Number(ordered[i].dataset.sourceLine),
    y: (i) => ordered[i].getBoundingClientRect().top - top,
  };
}

export function readDocumentPosition(node: HTMLElement): Anchor {
  const maximum = maxScroll(node);
  const ratio = maximum ? node.scrollTop / maximum : 0;
  if (node.scrollTop <= 1) return { line: 0, fraction: 0, ratio: 0 };
  if (node instanceof HTMLTextAreaElement) {
    const index = node.scrollTop / sourceLineHeight(node);
    return { line: Math.floor(index), fraction: index % 1, ratio };
  }
  const layout = previewLayout(node);
  const index = previousIndex(layout.count, (i) => layout.y(i) <= node.scrollTop + 1);
  if (index < 0) return { line: layout.count ? layout.line(0) : -1, fraction: 0, ratio };
  const start = layout.y(index);
  const end = index + 1 < layout.count ? layout.y(index + 1) : node.scrollHeight;
  const progress = end > start ? Math.max(0, Math.min(0.99, (node.scrollTop - start) / (end - start))) : 0;
  const span = index + 1 < layout.count ? Math.max(1, layout.line(index + 1) - layout.line(index)) : 1;
  const line = layout.line(index) + progress * span;
  return { line: Math.floor(line), fraction: line % 1, ratio };
}

export function restoreDocumentPosition(node: HTMLElement, anchor: Anchor) {
  if (!anchor.ratio) { node.scrollTop = 0; return; }
  if (anchor.ratio >= 0.999) { node.scrollTop = maxScroll(node); return; }
  if (node instanceof HTMLTextAreaElement) {
    node.scrollTop = anchor.line >= 0
      ? (anchor.line + anchor.fraction) * sourceLineHeight(node) : maxScroll(node) * anchor.ratio;
    return;
  }
  const layout = previewLayout(node);
  if (!layout.count) { node.scrollTop = maxScroll(node) * anchor.ratio; return; }
  const index = Math.max(0, previousIndex(layout.count, (i) => layout.line(i) <= anchor.line));
  const start = layout.y(index);
  const end = index + 1 < layout.count ? layout.y(index + 1) : node.scrollHeight;
  const span = index + 1 < layout.count ? Math.max(1, layout.line(index + 1) - layout.line(index)) : 1;
  const progress = Math.max(0, Math.min(0.99, (anchor.line + anchor.fraction - layout.line(index)) / span));
  node.scrollTop = start + Math.max(0, end - start) * progress;
}
