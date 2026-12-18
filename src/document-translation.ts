import MarkdownIt from 'markdown-it';
import footnotes from 'markdown-it-footnote';
import { installPreviewMath } from './preview-math.ts';

export type TranslationFormat = 'markdown' | 'text';

type Span = { start: number; end: number };
type SourceLine = { text: string; offset: number };

export interface TranslationPlan {
  source: string;
  format: TranslationFormat;
  texts: string[];
  spans: readonly Span[];
}

// Match the preview's block rules, but retain source maps for the footnote appendix.
// Treat raw HTML as opaque instead of offering to translate its tag contents.
const parser = new MarkdownIt({ html: true, linkify: true, breaks: false }).use(footnotes);
installPreviewMath(parser);

function sourceLines(source: string): SourceLine[] {
  let offset = 0;
  const lines: SourceLine[] = [];
  for (const newline of source.matchAll(/\r\n?|\n/g)) {
    lines.push({ text: source.slice(offset, newline.index), offset });
    offset = newline.index + newline[0].length;
  }
  lines.push({ text: source.slice(offset), offset });
  return lines;
}

function isEscaped(source: string, i: number): boolean {
  let count = 0;
  while (i > 0 && source[--i] === '\\') count++;
  return count % 2 !== 0;
}

function bracketEnd(source: string, start: number, left: string, right: string): number {
  let depth = 1;
  let quote = '';
  for (let i = start + 1; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') { i++; continue; }
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    // A Markdown link destination can be angle-wrapped and a spaced title quoted.
    if (left === '(' && (c === '<' || ((c === '"' || c === "'") && /\s/.test(source[i - 1])))) {
      quote = c === '<' ? '>' : c;
    } else if (c === left) depth++;
    else if (c === right && --depth === 0) return i;
  }
  return -1;
}

function closingRun(source: string, start: number, extent: number, mark: string): number {
  for (let i = start + extent; i < source.length; i++) {
    if (source[i] !== mark || (mark === '$' && isEscaped(source, i))) continue;
    const first = i;
    while (source[i + 1] === mark) i++;
    if (i - first + 1 === extent) return i + 1;
  }
  return source.length;
}

function addressSpans(source: string): Span[] {
  // Match browser-linkified URLs as well as explicitly written local paths.
  const blocked: Span[] = (parser.linkify.match(source) ?? []).map((m: { index: number; lastIndex: number }) =>
    ({ start: m.index, end: m.lastIndex }));
  const paths = /(?<![\w+.-])(?:[\w+.-]+:\/\/|mailto:|tel:|file:)[^\s<>\[\]"']+|(?:^|[\s("'])(?:\.{1,2}\/|~\/|\/(?=[\w.-])|[a-z]:\\|\\\\)[^\s<>\[\]"']+|(?<![\w.%+@-])[\w.%+@-]+(?:[\\/][\w.%+@-]+)+/gi;
  for (const match of source.matchAll(paths)) {
    blocked.push({ start: match.index + (/^[\s("']/.test(match[0]) ? 1 : 0), end: match.index + match[0].length });
  }
  return blocked;
}

function inlineSpans(source: string, depth = 0): Span[] {
  if (depth > 20) return [];
  const blocked = addressSpans(source);
  // Do not translate inline HTML fragments, even if a tag has multiple lines.
  // Autolinks such as <https://example.com> aren't HTML tags.
  if (/<(?:!--|\?|![A-Z]|\/?[a-z][\w-]*(?:\s|\/?>))/i.test(source)) return [];

  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === '\\') {
      if (source[i + 1] === '(' || source[i + 1] === '[') {
        const close = source.indexOf(source[i + 1] === '(' ? '\\)' : '\\]', i + 2);
        const end = close === -1 ? source.length : close + 2;
        blocked.push({ start: i, end });
        i = end;
      } else {
        blocked.push({ start: i, end: Math.min(i + 2, source.length) });
        i += 2;
      }
      continue;
    }
    if (c === '$' || c === '\x60') {
      let run = 1;
      while (source[i + run] === c) run++;
      const end = closingRun(source, i, run, c);
      blocked.push({ start: i, end });
      i = end;
      continue;
    }
    if (c === '<') {
      const close = source.indexOf('>', i + 1);
      if (close >= 0) {
        // For inline HTML and autolinks, keep their complete line, including
        // attributes and any element text, independent of the renderer's HTML policy.
        const lineBefore = source.lastIndexOf('\n', i);
        const lineAfter = source.indexOf('\n', close);
        const end = lineAfter < 0 ? source.length : lineAfter;
        blocked.push({ start: lineBefore + 1, end });
        i = end;
        continue;
      }
    }
    if (c === '[' || (c === '!' && source[i + 1] === '[')) {
      const image = c === '!';
      const start = image ? i + 1 : i;
      const close = bracketEnd(source, start, '[', ']');
      if (close < 0) {
        blocked.push({ start: i, end: source.length });
        break;
      }
      const rest = source.slice(close + 1);
      const next = rest[0] === '(' ? close + 1 : close + 1 + (rest.match(/^[ \t]*\n?[ \t]*/)?.[0].length ?? 0);
      const kind = source[next];
      const targetEnd = kind === '(' ? bracketEnd(source, next, '(', ')')
        : kind === '[' ? bracketEnd(source, next, '[', ']') : close;
      if (targetEnd < 0) {
        blocked.push({ start: i, end: source.length });
        break;
      }
      const explicit = kind === '(' || (kind === '[' && targetEnd > next + 1);
      if (!image && explicit && source[start + 1] !== '^' && source[start + 1] !== '!') {
        // Only an explicit link label can change safely; its destination/ref ID
        // is stored independently. In a shortcut/collapsed ref, label IS the ID.
        const labels = inlineSpans(source.slice(start + 1, close), depth + 1);
        // Preserve the source before/between/after eligible caption spans. Do
        // not scan the destination again (it may contain $, brackets, etc.).
        let labelCursor = i;
        for (const label of labels) {
          blocked.push({ start: labelCursor, end: start + 1 + label.start });
          labelCursor = start + 1 + label.end;
        }
        blocked.push({ start: labelCursor, end: targetEnd + 1 });
        i = targetEnd + 1;
      } else {
        blocked.push({ start: i, end: targetEnd + 1 });
        i = targetEnd + 1;
      }
      continue;
    }
    const entity = c === '&' && /^&(?:#x[a-f\d]+|#\d+|[a-z][a-z\d]+);/i.exec(source.slice(i));
    if (entity) {
      blocked.push({ start: i, end: i + entity[0].length });
      i += entity[0].length;
      continue;
    }
    if (c === '*' || c === '_' || c === '~' || c === '|') {
      const start = i++;
      while (source[i] === c) i++;
      blocked.push({ start, end: i });
      continue;
    }
    i++;
  }

  return complement(source, blocked);
}

function complement(source: string, blocked: Span[]): Span[] {
  blocked.sort((a, b) => a.start - b.start || a.end - b.end);
  const open: Span[] = [];
  let cursor = 0;
  for (const { start, end } of blocked) {
    if (start > cursor) open.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < source.length) open.push({ start: cursor, end: source.length });
  return open;
}

// Check a stripped Markdown prefix without a nested expression over whitespace.
function knownPrefix(prefix: string): boolean {
  const marker = /[ \t]+|>[ \t]?|(?:#{1,6}|[-+*]|\d{1,9}[.)]|\[\^[^\]\n]+?\]:)(?=[ \t])/y;
  while (marker.lastIndex < prefix.length) if (!marker.test(prefix)) return false;
  return true;
}

export function createTranslationPlan(source: string, format: TranslationFormat = 'markdown'): TranslationPlan {
  const lines = sourceLines(source);
  const spans: Span[] = [];
  function collect(value: string, offset: number, start: number, end: number): void {
    const raw = value.slice(start, end);
    const trimmed = raw.trim();
    // First release is explicitly English → Japanese. Don't pass Japanese
    // prose to an English engine merely because it includes an English name.
    if (!/[a-z]{2}/i.test(trimmed) || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(trimmed)) return;
    const from = offset + start + raw.length - raw.trimStart().length;
    spans.push({ start: from, end: from + trimmed.length });
  }

  if (format === 'text') {
    for (const line of lines) {
      for (const span of complement(line.text, addressSpans(line.text))) {
        collect(line.text, line.offset, span.start, span.end);
      }
    }
  } else {
    const rowCursors = new Map<number, number>();
    // YAML-style metadata is not an application preview format.
    const metadata = lines[0].text.trim() === '---'
      ? lines.findIndex((line, i) => i > 1 && /^(?:---|\.\.\.)[ \t]*$/.test(line.text))
      : -1;
    const metadataEnd = metadata > 0 && lines.slice(1, metadata).some((line) => /^\w[\w-]*[ \t]*:/.test(line.text))
      ? metadata : -1;
    let tableRow: number | undefined;
    for (const token of parser.parse(source, {})) {
      if (token.type === 'tr_open') {
        tableRow = token.map?.[0];
        if (tableRow !== undefined && lines[tableRow].text.includes('\\|')) tableRow = undefined;
      } else if (token.type === 'tr_close') {
        tableRow = undefined;
      }
      if (token.type !== 'inline' || !token.content) continue;
      const firstRow = token.map?.[0] ?? tableRow;
      if (firstRow === undefined || firstRow <= metadataEnd) continue;

      // The parser strips markup prefixes, indentation and cell separators
      // before inline parsing. Only operate on text with an exact source slice.
      const locations: { line: SourceLine; column: number; start: number; end: number }[] = [];
      let inlineOffset = 0;
      let valid = true;
      for (const [index, part] of token.content.split('\n').entries()) {
        const row = firstRow + index;
        const line = lines[row];
        const minimum = !token.map ? rowCursors.get(row) ?? 0 : 0;
        const column = line?.text.indexOf(part, minimum) ?? -1;
        if (column < 0) { valid = false; break; }
        if (!token.map) rowCursors.set(row, column + part.length);
        const prefix = line.text.slice(0, column);
        if (token.map && !knownPrefix(prefix)) {
          valid = false; break;
        }
        locations.push({ line, column, start: inlineOffset, end: inlineOffset + part.length });
        inlineOffset += part.length + 1;
      }
      if (!valid) continue;
      const ranges = inlineSpans(token.content);
      let rangeIndex = 0;
      for (const loc of locations) {
        while (rangeIndex < ranges.length && ranges[rangeIndex].end <= loc.start) rangeIndex++;
        for (let r = rangeIndex; r < ranges.length && ranges[r].start < loc.end; r++) {
          collect(token.content, loc.line.offset + loc.column - loc.start,
            Math.max(loc.start, ranges[r].start), Math.min(loc.end, ranges[r].end));
        }
      }
    }
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  // A plugin or unusual source map must never cause overlapping replacements.
  const disjoint = spans.filter((span, i) => i === 0 || spans[i - 1].end <= span.start);
  return { source, format, spans: disjoint, texts: disjoint.map(({ start, end }) => source.slice(start, end)) };
}

const wordLike = (char: string | undefined) => !!char && !/[\s\p{P}\p{S}]/u.test(char);

function preservesEmphasis(source: string, start: number, end: number, replacement: string): boolean {
  // Punctuation in place of a word can stop an unspaced delimiter from
  // opening or closing (e.g. abc*word*def). Keep that run in the original.
  let left = start - 1;
  let right = end;
  while (left >= 0 && /[*_~]/.test(source[left])) left--;
  while (right < source.length && /[*_~]/.test(source[right])) right++;
  const riskyLeft = left < start - 1 && wordLike(source[left]) && wordLike(source[start]) && !wordLike(replacement[0]);
  const riskyRight = right > end && wordLike(source[right]) && wordLike(source[end - 1]) &&
    !wordLike(replacement[replacement.length - 1]);
  return !riskyLeft && !riskyRight;
}

export function applyTranslationPlan(plan: TranslationPlan, translations: readonly string[]): string {
  if (translations.length !== plan.spans.length || translations.some((text) => typeof text !== 'string')) {
    throw new TypeError('Translation results do not match the source plan');
  }
  let output = '';
  let previous = 0;
  for (const [index, { start, end }] of plan.spans.entries()) {
    const original = plan.source.slice(start, end);
    const reply = translations[index].replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
    const safe = !reply || reply === original ? original : plan.format === 'markdown'
      // Escape syntax without embedding rendered HTML. Numeric entities keep
      // engine-provided ASCII punctuation within the same Markdown element.
      ? reply.replace(/[!-/:-@[-\x60{-~]/g, (c) => '&#' + c.charCodeAt(0) + ';') : reply;
    const replacement = plan.format === 'markdown' && !preservesEmphasis(plan.source, start, end, safe) ? original : safe;
    output += plan.source.slice(previous, start) + replacement;
    previous = end;
  }
  return output + plan.source.slice(previous);
}
