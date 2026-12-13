// WaveDrom receives a bounded, signal-only subset of WaveJSON. Never use its
// source evaluator or DOM insertion helpers on document content.
const MAX_SOURCE_LENGTH = 32_768;
const MAX_LANES = 64;
const MAX_EXPANDED_WIDTH = 360;
const MAX_EXPANDED_CELLS = 6000;

type RecordData = Record<string, unknown>;

function record(value: unknown, field: string): RecordData {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`WaveDrom: ${field} must be an object`);
  }
  return value as RecordData;
}

function string(value: unknown, field: string, max = 320): string {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/u.test(value)) {
    throw new Error(`WaveDrom: invalid ${field}`);
  }
  return value;
}

function number(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`WaveDrom: invalid ${field}`);
  }
  return value;
}

function label(value: unknown, field: string): string {
  if (typeof value === 'number') return String(number(value, field, -1e12, 1e12));
  return string(value, field);
}

function labels(value: unknown[], field: string): string[] {
  if (value.length > 360) throw new Error(`WaveDrom: too many ${field} labels`);
  return value.map((item) => label(item, field));
}

function configOf(value: unknown): RecordData {
  if (value === undefined) return {};
  const input = record(value, 'config');
  const config: RecordData = {};
  if (input.hscale !== undefined) config.hscale = Math.round(number(input.hscale, 'config.hscale', 1, 16));
  if (input.hbounds !== undefined) {
    if (!Array.isArray(input.hbounds) || input.hbounds.length !== 2) {
      throw new Error('WaveDrom: config.hbounds requires two numbers');
    }
    const [left, right] = input.hbounds.map((bound) => number(bound, 'config.hbounds', 0, 360));
    if (left >= right) throw new Error('WaveDrom: config.hbounds must be increasing');
    config.hbounds = [left, right];
  }
  if (input.arcFontSize !== undefined) config.arcFontSize = number(input.arcFontSize, 'config.arcFontSize', 6, 36);
  if (input.marks === false) config.marks = false;
  // The built-in skin is fixed; do not import or accept skin definitions from the document.
  return config;
}

function captionOf(value: unknown, field: string): RecordData {
  const input = record(value, field);
  const caption: RecordData = {};
  if (input.text !== undefined) caption.text = label(input.text, `${field}.text`);
  for (const mark of ['tick', 'tock'] as const) {
    const data = input[mark];
    if (data === undefined) continue;
    caption[mark] = typeof data === 'number'
      ? number(data, `${field}.${mark}`, -1e9, 1e9)
      : Array.isArray(data)
        ? labels(data, `${field}.${mark}`)
        : string(data, `${field}.${mark}`);
  }
  if (input.every !== undefined) caption.every = number(input.every, `${field}.every`, 1, 360);
  return caption;
}

function validate(value: unknown): RecordData {
  const input = record(value, 'document');
  if (!Array.isArray(input.signal) || input.assign !== undefined || input.reg !== undefined) {
    throw new Error('WaveDrom: expected a signal timing diagram');
  }
  const config = configOf(input.config);
  const scale = typeof config.hscale === 'number' ? config.hscale : 1;
  let lanes = 0;
  let totalItems = 0;
  let cells = 0;

  function group(items: unknown[], depth: number): unknown[] {
    if (depth > 6) throw new Error('WaveDrom: groups are nested too deeply');
    return items.map((item, index) => {
      if (++totalItems > 160) throw new Error('WaveDrom: too many signal items');
      if (Array.isArray(item)) return group(item, depth + 1);
      if (index === 0 && depth > 0 && (typeof item === 'string' || typeof item === 'number')) {
        return label(item, 'group label');
      }
      if (++lanes > MAX_LANES) throw new Error('WaveDrom: too many signal lanes');
      const inputLane = record(item, 'signal lane');
      const lane: RecordData = {};
      if (inputLane.name !== undefined) lane.name = label(inputLane.name, 'signal name');
      const period = inputLane.period === undefined ? 1 : number(inputLane.period, 'signal period', 0.5, 16);
      if (inputLane.period !== undefined) lane.period = period;
      if (inputLane.phase !== undefined) lane.phase = number(inputLane.phase, 'signal phase', -180, 180);
      if (inputLane.wave !== undefined) {
        const wave = string(inputLane.wave, 'wave', 360);
        if (!/^[01=2-9pPnNhHlLxXzud.<>|]+$/.test(wave)) throw new Error('WaveDrom: invalid wave symbols');
        lane.wave = wave;
      }
      for (const key of ['node', 'over', 'under'] as const) {
        if (inputLane[key] === undefined) continue;
        const value = string(inputLane[key], key, 360);
        if (!(key === 'node' ? /^[a-zA-Z0-9.]*$/ : /^[0-8.]*$/).test(value)) {
          throw new Error(`WaveDrom: invalid ${key} symbols`);
        }
        lane[key] = value;
      }
      const steps = Math.max(...['wave', 'node', 'over', 'under'].map((key) => {
        const value = lane[key];
        return typeof value === 'string' ? value.length : 0;
      }));
      const width = Math.ceil(steps * period * scale) + (typeof lane.phase === 'number' ? Math.ceil(Math.abs(lane.phase)) : 0);
      cells += width;
      if (width > MAX_EXPANDED_WIDTH || cells > MAX_EXPANDED_CELLS) {
        throw new Error('WaveDrom: timing diagram exceeds the size limit');
      }
      if (inputLane.data !== undefined) {
        lane.data = Array.isArray(inputLane.data)
          ? labels(inputLane.data, 'data')
          : string(inputLane.data, 'data', 2048);
      }
      return lane;
    });
  }

  const signal = group(input.signal, 0);
  if (!lanes) throw new Error('WaveDrom: no signal lanes');
  const result: RecordData = { signal, config };
  if (input.edge !== undefined) {
    if (!Array.isArray(input.edge) || input.edge.length > 64) throw new Error('WaveDrom: invalid edge list');
    result.edge = input.edge.map((item) => string(item, 'edge'));
  }
  for (const field of ['head', 'foot'] as const) {
    if (input[field] !== undefined) result[field] = captionOf(input[field], field);
  }
  return result;
}

// The renderer produces an ONML tree. Serialize only passive SVG drawing
// primitives and local fragment references. Escaping happens here rather than
// depending on the upstream serializer, which has different escaping rules.
const SVG_TAGS = new Set(['svg', 'defs', 'g', 'rect', 'path', 'line', 'text', 'tspan', 'use', 'marker', 'clipPath']);
const ATTRS = new Set(('id class x y x1 y1 x2 y2 width height viewBox transform d fill stroke opacity ' +
  'stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray fill-opacity fill-rule ' +
  'text-anchor xml:space markerHeight markerWidth markerUnits marker-start marker-mid marker-end orient refX refY ' +
  'font-family font-weight font-style font-size text-decoration baseline-shift overflow clip-path style xlink:href href').split(' '));

function escapeXml(value: string): string {
  return value.replace(/[\uD800-\uDFFF]/gu, "\ufffd").replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[char]!);
}

function passiveValue(value: string): boolean {
  // Reject non-local url() and CSS constructs capable of interpreting escaped URL syntax.
  const normalized = value.replace(/url\(#[\w.-]+\)/gi, '');
  return !/url\s*\(|[@\\<&]/i.test(normalized);
}

function svgNode(value: unknown, trustedCss: string, isRoot = false): string {
  if (!Array.isArray(value) || typeof value[0] !== 'string') return '';
  const [tag, maybeAttributes] = value;
  if (tag === 'style') return value[2] === trustedCss ? `<style>${escapeXml(trustedCss)}</style>` : '';
  if (!SVG_TAGS.has(tag)) return '';
  let attrs = isRoot ? ' xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' : '';
  const hasAttrs = typeof maybeAttributes === 'object' && maybeAttributes !== null && !Array.isArray(maybeAttributes);
  if (hasAttrs) {
    for (const [key, attr] of Object.entries(maybeAttributes)) {
      if (!ATTRS.has(key) || !['number', 'string'].includes(typeof attr)) continue;
      if (typeof attr === 'number' && !Number.isFinite(attr)) continue;
      const stringAttr = String(attr);
      if (key === 'href' || key === 'xlink:href') {
        if (!/^#[\w.-]+$/.test(stringAttr)) continue;
      } else if (!passiveValue(stringAttr)) {
        continue;
      }
      attrs += ` ${key}="${escapeXml(stringAttr)}"`;
    }
  }

  const children = value.slice(hasAttrs ? 2 : 1).map((child) => {
    if (Array.isArray(child)) return svgNode(child, trustedCss);
    if (typeof child === 'number') return escapeXml(String(child));
    if (typeof child !== 'string') return '';
    // tspan emits these four predefined entities before handing over text.
    // Decode exactly one layer and re-escape it as XML, preserving literal entities.
    const text = tag === 'tspan'
      ? child.replace(/&(amp|quot|lt|gt);/g, (_, entity: string) => ({
          amp: '&', quot: '"', lt: '<', gt: '>',
        })[entity]!)
      : child;
    return escapeXml(text);
  }).join('');
  return `<${tag}${attrs}>${children}</${tag}>`;
}

export async function renderWaveDrom(source: string): Promise<string> {
  if (source.length > MAX_SOURCE_LENGTH) throw new Error('WaveDrom: source exceeds the size limit');
  const { default: JSON5 } = await import('json5');
  const document = validate(JSON5.parse(source));
  const { default: waveDrom } = await import('wavedrom');
  const result = waveDrom.renderAny(0, document, waveDrom.waveSkin, false, false);
  const trustedCss = waveDrom.waveSkin.default[2][2];
  if (result[0] !== 'svg' || typeof trustedCss !== 'string' || !passiveValue(trustedCss)) {
    throw new Error('WaveDrom: could not generate an SVG');
  }
  return svgNode(result, trustedCss, true);
}
