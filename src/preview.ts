import MarkdownIt from 'markdown-it';
import Token from 'markdown-it/lib/token.mjs';
import taskLists from 'markdown-it-task-lists';
import { installMarkdownMarkup } from './markdown-markup.ts';
import { installPreviewMath } from './preview-math.ts';
import { installPreviewDiagrams } from './preview-diagrams.ts';
import { codeHighlighter, highlightJsonDocument } from './code-highlight.ts';
import type { SyntaxDefinition } from './syntax-definitions.ts';
import { isRelativeImageReference } from './local-images.ts';

const parser = new MarkdownIt({ html: false, linkify: true, breaks: false }).use(taskLists, { enabled: false });
installMarkdownMarkup(parser);
installPreviewMath(parser);
installPreviewDiagrams(parser);


parser.renderer.rules.table_open = (tokens, index, options, _env, renderer) => {
  let columns = 1;
  let cells = 0;
  for (let i = index + 1; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
    const type = tokens[i].type;
    if (type === 'tr_open') cells = 0;
    if (type === 'th_open' || type === 'td_open') columns = Math.max(columns, ++cells);
  }
  return '<div class="table-scroll" style="--table-columns:' + columns + '">' +
    renderer.renderToken(tokens, index, options);
};
parser.renderer.rules.table_close = (tokens, index, options, _env, renderer) =>
  renderer.renderToken(tokens, index, options) + '</div>';

const defaultImage = parser.renderer.rules.image!;
parser.renderer.rules.image = (tokens, index, options, environment, renderer) => {
  const token = tokens[index];
  const source = token.attrGet('src');
  if (source && isRelativeImageReference(source)) {
    token.attrs?.splice(token.attrIndex('src'), 1);
    token.attrSet('data-yomu-image', source);
  }
  return defaultImage(tokens, index, options, environment, renderer);
};

export function renderMarkdown(text: string, definitions: SyntaxDefinition[] = []): string {
  const environment = {};
  const tokens = parser.parse(text, environment);
  for (const token of tokens) {
    if (token.type === 'footnote_block_open') break;
    if (token.map && !token.hidden && token.tag && token.nesting !== -1 && !['inline', 'table_open', 'thead_open', 'tbody_open'].includes(token.type)) {
      token.attrSet('data-source-line', String(token.map[0]));
      token.attrSet('data-source-end', String(token.map[1]));
    }
  }
  return parser.renderer.render(tokens, { ...parser.options, highlight: codeHighlighter(definitions) }, environment);
}

export function renderJsonPreview(text: string): string {
  const end = 1 + (text.match(/\r\n?|\n/g)?.length ?? 0);
  const html = highlightJsonDocument(text) ?? parser.utils.escapeHtml(text);
  return '<pre class="json-preview"><code class="language-json" data-source-line="0" data-source-end="' +
    end + '">' + html + '</code></pre>';
}

const cellLineSpan = (row: string[]) => 1 + row.reduce((sum, cell) => sum + (cell.match(/\r\n?|\n/g)?.length ?? 0), 0);

export function renderDelimitedTable(rows: string[][], editable = false, lines?: number[]): string {
  const tokens: Token[] = [];
  function element(tag: string, nesting: 1 | -1) {
    const token = new Token(tag + (nesting === 1 ? '_open' : '_close'), tag, nesting);
    token.block = true;
    tokens.push(token);
    return token;
  }

  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  element('table', 1);
  element('tbody', 1);
  for (const [index, row] of rows.entries()) {
    const rowToken = element('tr', 1);
    if (lines) {
      rowToken.attrSet('data-source-line', String(lines[index]));
      rowToken.attrSet('data-source-end', String(lines[index + 1] ?? (lines[index] + cellLineSpan(row))));
    }
    // Fixed layout takes its columns from the first row. Pad only that row.
    const rowColumns = index === 0 ? columns : row.length;
    for (let column = 0; column < rowColumns; column++) {
      const cell = row[column] ?? '';
      const opening = element('td', 1);
      if (editable && column < row.length) {
        opening.attrSet('data-yomu-cell', index + ':' + column);
        opening.attrSet('tabindex', '0');
      }
      const inline = new Token('inline', '', 0);
      inline.children = [];
      // Give the Markdown renderer literal text tokens, not Markdown source.
      for (const [index, line] of cell.split(/\r\n?|\n/).entries()) {
        if (index > 0) inline.children.push(new Token('hardbreak', 'br', 0));
        const text = new Token('text', '', 0);
        text.content = line;
        inline.children.push(text);
      }
      tokens.push(inline);
      element('td', -1);
    }
    element('tr', -1);
  }
  element('tbody', -1);
  element('table', -1);
  return parser.renderer.render(tokens, parser.options, {});
}
