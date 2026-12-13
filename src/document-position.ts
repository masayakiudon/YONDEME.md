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

// A textarea does not expose soft-wrap geometry. Measure its text in a
// temporary, identically sized layout without modifying the textarea.
export function measureWrappedSource<T>(node: HTMLTextAreaElement, measure: (y: (offset: number) => number) => T): T {
  const style = getComputedStyle(node);
  const mirror = document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  Object.assign(mirror.style, {
    position: 'fixed', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none',
    boxSizing: 'border-box', width: node.clientWidth + 'px',
    padding: style.padding, font: style.font, lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing, wordSpacing: style.wordSpacing,
    tabSize: style.tabSize, whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap,
    wordBreak: style.wordBreak, direction: style.direction, textAlign: style.textAlign,
  });
  const text = document.createTextNode(node.value + '\u200b');
  mirror.append(text);
  document.body.append(mirror);
  try {
    const range = document.createRange();
    range.setStart(text, 0);
    range.collapse(true);
    const origin = range.getBoundingClientRect().top;
    return measure((offset) => {
      range.setStart(text, offset);
      range.collapse(true);
      return range.getBoundingClientRect().top - origin;
    });
  } finally { mirror.remove(); }
}

function maxScroll(node: HTMLElement) {
  return Math.max(0, node.scrollHeight - node.clientHeight);
}

type Layout = { count: number; line: (i: number) => number; y: (i: number) => number; endY: () => number; endLine: number };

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
      endLine: starts.length,
      endY: () => node.scrollHeight,
      y(i) {
        range.setStart(plain, starts[i]);
        range.collapse(true);
        return range.getBoundingClientRect().top - top;
      },
    };
  }

  // Top-level blocks and table rows provide anchors even when Source and Preview
  // differ greatly in height. At a shared line the last matching anchor wins.
  const elements = Array.from(node.querySelectorAll<HTMLElement>('[data-source-line]'));
  // A Markdown table's token is nested in an unannotated scrolling wrapper.
  const ordered = elements.filter((element) => !element.matches('thead, tbody'));
  const last = ordered.at(-1);
  const lastLine = Number(last?.dataset.sourceLine ?? 0);
  return {
    count: ordered.length,
    line: (i) => Number(ordered[i].dataset.sourceLine),
    endLine: Number(last?.dataset.sourceEnd ?? lastLine + 1),
    endY: () => last ? last.getBoundingClientRect().bottom - top : node.scrollHeight,
    y: (i) => ordered[i].getBoundingClientRect().top - top,
  };
}

export function readDocumentPosition(node: HTMLElement): Anchor {
  const maximum = maxScroll(node);
  const ratio = maximum ? node.scrollTop / maximum : 0;
  if (node.scrollTop <= 1) return { line: 0, fraction: 0, ratio: 0 };
  if (node instanceof HTMLTextAreaElement) {
    if (node.wrap === 'soft') {
      const starts = lineStarts(node.value);
      return measureWrappedSource(node, (y) => {
        const line = Math.max(0, previousIndex(starts.length, (i) => y(starts[i]) <= node.scrollTop + 1));
        const top = y(starts[line]);
        const next = line + 1 < starts.length ? y(starts[line + 1]) : y(node.value.length) + sourceLineHeight(node);
        const fraction = Math.max(0, Math.min(0.99, (node.scrollTop - top) / Math.max(1, next - top)));
        return { line, fraction, ratio };
      });
    }
    const index = node.scrollTop / sourceLineHeight(node);
    return { line: Math.floor(index), fraction: index % 1, ratio };
  }
  const layout = previewLayout(node);
  const index = previousIndex(layout.count, (i) => layout.y(i) <= node.scrollTop + 1);
  if (index < 0) return { line: layout.count ? layout.line(0) : -1, fraction: 0, ratio };
  const start = layout.y(index);
  const end = index + 1 < layout.count ? layout.y(index + 1) : layout.endY();
  const progress = end > start ? Math.max(0, Math.min(0.99, (node.scrollTop - start) / (end - start))) : 0;
  const span = Math.max(1, (index + 1 < layout.count ? layout.line(index + 1) : layout.endLine) - layout.line(index));
  const line = layout.line(index) + progress * span;
  return { line: Math.floor(line), fraction: line % 1, ratio };
}

export function restoreDocumentPosition(node: HTMLElement, anchor: Anchor) {
  if (!anchor.ratio) { node.scrollTop = 0; return; }
  if (anchor.ratio >= 0.999) { node.scrollTop = maxScroll(node); return; }
  if (node instanceof HTMLTextAreaElement) {
    if (node.wrap === 'soft' && anchor.line >= 0) {
      const starts = lineStarts(node.value);
      const line = Math.min(anchor.line, starts.length - 1);
      node.scrollTop = measureWrappedSource(node, (y) => {
        const top = y(starts[line]);
        const next = line + 1 < starts.length ? y(starts[line + 1]) : y(node.value.length) + sourceLineHeight(node);
        return top + Math.floor((next - top) * anchor.fraction / sourceLineHeight(node)) * sourceLineHeight(node);
      });
      return;
    }
    node.scrollTop = anchor.line >= 0
      ? (anchor.line + anchor.fraction) * sourceLineHeight(node) : maxScroll(node) * anchor.ratio;
    return;
  }
  const layout = previewLayout(node);
  if (!layout.count) { node.scrollTop = maxScroll(node) * anchor.ratio; return; }
  const index = Math.max(0, previousIndex(layout.count, (i) => layout.line(i) <= anchor.line));
  const start = layout.y(index);
  const end = index + 1 < layout.count ? layout.y(index + 1) : layout.endY();
  const span = Math.max(1, (index + 1 < layout.count ? layout.line(index + 1) : layout.endLine) - layout.line(index));
  const progress = Math.max(0, Math.min(0.99, (anchor.line + anchor.fraction - layout.line(index)) / span));
  node.scrollTop = start + Math.max(0, end - start) * progress;
}
