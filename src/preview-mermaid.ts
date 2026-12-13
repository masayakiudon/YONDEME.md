import DOMPurify from 'dompurify';

const maxText = 16_000;
const maxSvg = 1_000_000;
const svgNamespace = 'http://www.w3.org/2000/svg';

// Only these bounded, self-contained diagram families are enabled initially.
export function validateMermaidSource(input: string): string {
  if (input.length > maxText) throw new Error('Mermaid diagram exceeds the preview limits');
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!source || source.split('\n').length > 300) {
    throw new Error('Mermaid diagram exceeds the preview limits');
  }
  if (/%%\s*\{/u.test(source) || /^---(?:\s|$)/u.test(source)) {
    throw new Error('Mermaid diagram configuration is not supported');
  }
  const content = source.replace(/^[\t ]*%%[^\r\n]*(?:\r?\n|$)/gm, '').trimStart();
  if (!/^(?:flowchart|graph|sequenceDiagram)(?:\s|;|$)/u.test(content)) {
    throw new Error('Supported Mermaid diagrams: flowchart and sequenceDiagram');
  }
  // Do not let Mermaid construct custom SVG/HTML, networked nodes, CSS or links
  // even within its temporary render frame. The public SVG is filtered again.
  const withoutLineBreaks = content.replace(/<br[ \t]*\/?>/gi, '');
  if (/@\s*\{|<\/?[a-z!]|(?:^|[;\n])[ \t]*(?:click|links?|properties|details|style|classDef|linkStyle)\b\s/i.test(withoutLineBreaks)) {
    throw new Error('Mermaid preview does not support external content or custom styles');
  }
  return source;
}

function isLocalCss(css: string): boolean {
  if (/@(?!keyframes\s)|\\|\/\*/.test(css)) return false;
  return [...css.matchAll(/url\(([^)]*)\)/gi)].every((match) =>
    /^\s*(['"]?)#[\w.:-]+\1\s*$/.test(match[1]));
}

function sanitizeSvg(markup: string): string {
  if (markup.length > maxSvg) throw new Error('Mermaid SVG exceeds the preview limits');
  const fragment = DOMPurify.sanitize(markup, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['a', 'image', 'feImage', 'foreignObject', 'animate', 'animateMotion', 'animateTransform', 'set'],
    RETURN_DOM_FRAGMENT: true,
    ALLOW_DATA_ATTR: false
  });
  const svg = fragment?.firstElementChild;
  if (!svg || svg.namespaceURI !== svgNamespace || svg.localName !== 'svg') {
    throw new Error('Mermaid did not produce an SVG');
  }
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    if (element.localName === 'style') {
      if (!isLocalCss(element.textContent ?? '')) element.remove();
      continue;
    }
    for (const { name, localName, value } of Array.from(element.attributes)) {
      if (/^(?:href|src)$/i.test(localName) && !/^#[\w.:-]+$/.test(value)) {
        element.removeAttribute(name);
      } else if ((localName === 'style' || /url\s*\(/i.test(value)) && !isLocalCss(value)) {
        element.removeAttribute(name);
      }
    }
  }

  // Mermaid defaults to percentage width. Give the SVG an intrinsic size so
  // Preview can scroll wide diagrams rather than squeezing their labels.
  const viewBox = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (viewBox?.length === 4 && viewBox.every(Number.isFinite)) {
    const [, , width, height] = viewBox;
    if (width > 0 && height > 0 && width <= 20_000 && height <= 20_000) {
      svg.setAttribute('width', String(Math.ceil(width)));
      svg.setAttribute('height', String(Math.ceil(height)));
    } else {
      throw new Error('Mermaid dimensions exceed the preview limits');
    }
  }
  return new XMLSerializer().serializeToString(svg);
}

let mermaidEngine: Promise<typeof import('mermaid').default> | undefined;
let nextRender = 0;
let queue: Promise<unknown> = Promise.resolve();

export async function renderMermaid(input: string): Promise<string> {
  const source = validateMermaidSource(input);
  const result = queue.then(async () => {
    const mermaid = await (mermaidEngine ??= import('mermaid').then(({ default: engine }) => {
      engine.initialize({
        startOnLoad: false,
        securityLevel: 'sandbox',
        htmlLabels: false,
        theme: 'neutral',
        logLevel: 'fatal',
        maxTextSize: maxText,
        maxEdges: 120,
        suppressErrorRendering: true
      });
      return engine;
    }));
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;pointer-events:none';
    document.body.append(host);
    try {
      const { svg: wrapper } = await mermaid.render('yomu-mermaid-' + ++nextRender, source, host);
      // Mermaid's sandbox mode builds in a temporary script-disabled iframe and
      // returns an iframe wrapper. Never insert that wrapper into the live DOM.
      const base64 = /\ssrc="data:text\/html;charset=UTF-8;base64,([\w+/=]+)"/.exec(wrapper)?.[1];
      if (!base64 || base64.length > maxSvg * 2) throw new Error('Unexpected Mermaid sandbox result');
      const markup = new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
      return sanitizeSvg(markup);
    } finally {
      host.remove();
    }
  });
  // One failed diagram must not prevent subsequent diagrams from rendering.
  queue = result.catch(() => {});
  return result;
}
