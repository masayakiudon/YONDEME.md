import type MarkdownIt from 'markdown-it';
import footnotes from 'markdown-it-footnote';

const alerts = {
  NOTE: { title: 'Note', icon: '✎' },
  TIP: { title: 'Tip', icon: '✦' },
  IMPORTANT: { title: 'Important', icon: '◆' },
  WARNING: { title: 'Warning', icon: '▲' },
  CAUTION: { title: 'Caution', icon: '!' },
} as const;
type AlertKind = keyof typeof alerts;

export function installMarkdownMarkup(parser: MarkdownIt) {
  parser.use(footnotes);

  // Footnote definitions can be anywhere in Source, but are moved to the end
  // of Preview. Do not feed that out-of-order appendix into position matching.
  parser.core.ruler.after('footnote_tail', 'yomu_footnote_positions', ({ tokens }) => {
    const appendix = tokens.findIndex((token) => token.type === 'footnote_block_open');
    if (appendix >= 0) {
      for (let i = appendix + 1; i < tokens.length; i++) tokens[i].map = null;
    }
  });

  // Keep the blockquote and its source map; change only its first paragraph.
  parser.core.ruler.before('inline', 'yomu_alerts', ({ tokens }) => {
    for (let i = 0; i < tokens.length - 3; i++) {
      const [quote, paragraph, inline, close] = [tokens[i], tokens[i + 1], tokens[i + 2], tokens[i + 3]];
      if (quote.type !== 'blockquote_open' || quote.level !== 0 || paragraph.type !== 'paragraph_open' ||
          inline.type !== 'inline' || close.type !== 'paragraph_close') continue;
      const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i.exec(inline.content);
      if (!match) continue;
      const kind = match[1].toUpperCase() as AlertKind;
      quote.type = 'yomu_alert_open';
      quote.attrJoin('class', 'yomu-alert yomu-alert-' + kind.toLowerCase());
      quote.meta = kind;
      inline.content = inline.content.slice(match[0].length);
      if (!inline.content) paragraph.hidden = close.hidden = true;
      else {
        if (paragraph.map) paragraph.map = [paragraph.map[0] + 1, paragraph.map[1]];
        if (inline.map) inline.map = [inline.map[0] + 1, inline.map[1]];
      }
    }
  });

  parser.renderer.rules.yomu_alert_open = (tokens, index, options, _environment, renderer) => {
    const { title, icon } = alerts[tokens[index].meta as AlertKind];
    return renderer.renderToken(tokens, index, options) +
      '<div class="yomu-alert-title"><span aria-hidden="true">' + icon + '</span>' + title + '</div>\n';
  };

  // Use one return arrow even when a definition is cited several times.
  parser.renderer.rules.footnote_caption = (tokens, index) =>
    '[' + (Number(tokens[index].meta.id) + 1) + ']';
  const backref = parser.renderer.rules.footnote_anchor!;
  parser.renderer.rules.footnote_anchor = (tokens, index, options, environment, renderer) =>
    tokens[index].meta.subId > 0 ? '' :
      backref(tokens, index, options, environment, renderer).replace(
        'class="footnote-backref"', 'class="footnote-backref" aria-label="本文の脚注参照に戻る"'
      );
}

const lastReference = new WeakMap<HTMLElement, HTMLAnchorElement>();

export function jumpToFootnote(root: HTMLElement, link: HTMLAnchorElement): boolean {
  const href = link.getAttribute('href');
  if (!href) return false;
  const note = /^#fn(\d+)$/.exec(href);
  const ref = /^#fnref(\d+)$/.exec(href);
  let destination: HTMLElement | null;
  if (note && link.parentElement?.classList.contains('footnote-ref')) {
    destination = root.querySelector<HTMLElement>('#fn' + note[1] + '.footnote-item');
    if (destination) {
      lastReference.set(destination, link);
      destination.tabIndex = -1;
    }
  } else if (ref && link.classList.contains('footnote-backref')) {
    const item = link.closest<HTMLElement>('.footnote-item');
    const recent = item && lastReference.get(item);
    destination = recent && root.contains(recent) ? recent :
      root.querySelector<HTMLElement>('.footnote-ref > #fnref' + ref[1]);
  } else return false;
  if (destination) {
    destination.focus({ preventScroll: true });
    destination.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  return true;
}
