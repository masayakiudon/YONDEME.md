import type MarkdownIt from 'markdown-it';

const formats = {
  mermaid: { label: 'Mermaid', render: (source: string) => import('./preview-mermaid.ts').then((m) => m.renderMermaid(source)) },
  wavedrom: { label: 'WaveDrom', render: (source: string) => import('./preview-wavedrom.ts').then((m) => m.renderWaveDrom(source)) },
  'vega-lite': { label: 'Vega-Lite', render: (source: string) => import('./preview-vega-lite.ts').then((m) => m.renderVegaLite(source)) },
};

function isFormat(value: string): value is keyof typeof formats {
  return Object.hasOwn(formats, value);
}

export function installPreviewDiagrams(parser: MarkdownIt) {
  const fence = parser.renderer.rules.fence!;
  parser.renderer.rules.fence = (tokens, index, options, environment, renderer) => {
    const token = tokens[index];
    const format = token.info.trim().toLowerCase();
    if (!isFormat(format)) return fence(tokens, index, options, environment, renderer);
    return '<figure class="yomu-diagram" data-yomu-diagram="' + format + '"' + renderer.renderAttrs(token) +
      '><pre class="yomu-diagram-source"><code>' + parser.utils.escapeHtml(token.content) +
      '</code></pre></figure>\n';
  };
}

const maxBlocks = 16;
const maxSource = 48_000;
const maxDocumentSource = 192_000;
const maxSvgSize = 1_500_000;

function addFailure(figure: HTMLElement, label: string, message: string) {
  const detail = figure.ownerDocument.createElement('p');
  detail.className = 'yomu-diagram-error';
  detail.setAttribute('role', 'status');
  detail.textContent = label + '：' + message + ' 原文を表示しています。';
  figure.prepend(detail);
}

function svgWidth(svg: string): number | undefined {
  const opening = /^\s*<svg\b([^>]+)>/u.exec(svg)?.[1] ?? '';
  const view = /\bviewBox=["']([^"']+)["']/u.exec(opening)?.[1].trim().split(/[ ,]+/);
  const width = Number(view?.[2] ?? /\bwidth=["']([\d.]+)(?:px)?["']/u.exec(opening)?.[1]);
  if (Number.isFinite(width) && width > 0) return Math.min(4096, Math.ceil(width));
}

async function svgImage(figure: HTMLElement, label: string, svg: string, signal: AbortSignal): Promise<HTMLImageElement> {
  if (!/^\s*<svg\b/u.test(svg) || svg.length > maxSvgSize) throw Error('Invalid SVG image');
  // SVG is used only as an inert image, never inserted into the live document.
  const image = figure.ownerDocument.createElement('img');
  image.alt = label + ' の図';
  image.draggable = false;
  const width = svgWidth(svg);
  if (width) image.width = width;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const revoke = () => URL.revokeObjectURL(url);
  signal.addEventListener('abort', revoke, { once: true });
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    signal.removeEventListener('abort', revoke);
    revoke();
    throw error;
  }
  return image;
}

let rendering: Promise<void> = Promise.resolve();

export function hydratePreviewDiagrams(root: HTMLElement, signal: AbortSignal, onRendered: () => void = () => {}): Promise<void> {
  const figures = root.querySelectorAll<HTMLElement>('figure[data-yomu-diagram]:not([data-yomu-diagram-state])');
  if (!figures.length) return Promise.resolve();
  // At most one document render queue, even during fast tab changes.
  const run = rendering.then(async () => {
    let remaining = maxDocumentSource;
    let count = 0;
    for (const figure of figures) {
      if (signal.aborted) break;
      const format = figure.dataset.yomuDiagram ?? '';
      const code = figure.querySelector('pre > code');
      if (!root.contains(figure) || !code || !isFormat(format)) continue;
      const { render, label } = formats[format];
      const source = code.textContent ?? '';
      figure.dataset.yomuDiagramState = 'loading';
      if (!source.trim() || count >= maxBlocks || source.length > Math.min(remaining, maxSource)) {
        figure.dataset.yomuDiagramState = 'error';
        addFailure(figure, label, '図が空か、表示上限を超えています。');
        continue;
      }
      count++;
      remaining -= source.length;
      try {
        const svg = await render(source);
        if (signal.aborted || !root.contains(figure)) break;
        const image = await svgImage(figure, label, svg, signal);
        if (signal.aborted || !root.contains(figure)) break;
        const scroll = figure.ownerDocument.createElement('div');
        scroll.className = 'yomu-diagram-scroll';
        scroll.tabIndex = 0;
        scroll.setAttribute('role', 'region');
        scroll.setAttribute('aria-label', image.alt);
        scroll.append(image);
        figure.prepend(scroll);
        if (code.parentElement) code.parentElement.hidden = true;
        figure.dataset.yomuDiagramState = 'rendered';
        onRendered();
      } catch {
        if (signal.aborted || !root.contains(figure)) break;
        figure.dataset.yomuDiagramState = 'error';
        addFailure(figure, label, '図を表示できませんでした。');
      }
    }
  });
  rendering = run.catch(() => {});
  return rendering;
}
