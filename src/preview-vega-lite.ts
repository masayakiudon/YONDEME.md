import type { TopLevelSpec } from 'vega-lite';

const MAX_SOURCE = 64 * 1024;
const MAX_ROWS = 300;
const MAX_LABEL = 120;
const MAX_DIMENSION = 1024;
const MARKS = ['bar', 'line', 'point', 'area'] as const;
const TYPES = ['quantitative', 'nominal', 'ordinal', 'temporal'] as const;
type Mark = (typeof MARKS)[number];
type DataType = (typeof TYPES)[number];
type Obj = Record<string, unknown>;
type Cell = number | string | null;
type Channel = 'x' | 'y' | 'color';

function fail(message: string): never {
  throw new Error(message);
}

function object(value: unknown, context: string): Obj {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${context} must be a JSON object.`);
  }
  return value as Obj;
}

function only(object: Obj, allowed: readonly string[], context: string) {
  if (Object.keys(object).some((key) => !allowed.includes(key))) {
    fail(`Unsupported property in ${context}. Supported: ${allowed.join(', ')}.`);
  }
}

function label(value: unknown, context: string): string {
  if (typeof value !== 'string' || value.length > MAX_LABEL ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    fail(`${context} must be text of up to ${MAX_LABEL} characters.`);
  }
  return value;
}

function dimension(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) ||
      value < 80 || value > MAX_DIMENSION) {
    fail(`Chart width and height must be integers from 80 to ${MAX_DIMENSION}.`);
  }
  return value;
}

function cell(value: unknown, type: DataType): Cell {
  if (value === undefined || value === null) return null;
  if (type === 'quantitative') {
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e15) {
      fail('Quantitative chart values must be numbers within ±10^15.');
    }
    return value;
  }
  if (type === 'temporal') {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      fail('Temporal chart values must be dates in YYYY-MM-DD format.');
    }
    const time = Date.parse(value + 'T00:00:00Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
      fail('Invalid calendar date in chart data.');
    }
    // Use bounded UTC timestamps instead of forwarding date parsing options.
    return time;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return label(value, 'Category');
}

export function parseVegaLite(source: string): TopLevelSpec {
  if (source.length > MAX_SOURCE) fail('Vega-Lite JSON exceeds 64 KiB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    fail('Invalid Vega-Lite JSON.');
  }
  const spec = object(parsed, 'Vega-Lite specification');
  only(spec, ['$schema', 'description', 'title', 'width', 'height', 'data', 'mark', 'encoding'],
    'Vega-Lite specification');
  if (spec.$schema !== undefined && (typeof spec.$schema !== 'string' ||
      !/^https:\/\/vega\.github\.io\/schema\/vega-lite\/v[56](?:\.\d+){0,2}\.json$/.test(spec.$schema))) {
    fail('Unsupported Vega-Lite schema. The schema address is never fetched.');
  }

  const mark = spec.mark;
  if (typeof mark !== 'string' || !MARKS.includes(mark as Mark)) {
    fail('Supported Vega-Lite marks: bar, line, point, area.');
  }

  const data = object(spec.data, 'data');
  only(data, ['values'], 'data');
  if (!Array.isArray(data.values) || data.values.length === 0 || data.values.length > MAX_ROWS) {
    fail(`data.values must have 1 to ${MAX_ROWS} inline rows.`);
  }

  const encoding = object(spec.encoding, 'encoding');
  only(encoding, ['x', 'y', 'color'], 'encoding');
  const columns = (['x', 'y', 'color'] as const).flatMap((key) => {
    if (key === 'color' && encoding.color === undefined) return [];
    const def = object(encoding[key], 'encoding.' + key);
    only(def, ['field', 'type', 'title'], 'encoding.' + key);
    const field = label(def.field, 'Field name');
    if (!field) fail('Field name must not be empty.');
    const type = def.type;
    if (typeof type !== 'string' || !TYPES.includes(type as DataType)) {
      fail('Supported field types: quantitative, nominal, ordinal, temporal.');
    }
    if (key === 'color' && type !== 'nominal' && type !== 'ordinal') {
      fail('Color groups must be nominal or ordinal.');
    }
    const title = def.title === undefined ? field : label(def.title, 'Field title');
    return [{ key, field, type: type as DataType, title }];
  });

  // Never forward user properties or field expressions to the compiler. Fixed internal
  // field names also keep literal dots and brackets in the input column names harmless.
  const values = data.values.map((value) => {
    const row = object(value, 'Data row');
    const converted: Record<string, Cell> = {};
    for (const { key, field, type } of columns) {
      converted['yomu_' + key] = cell(Object.hasOwn(row, field) ? row[field] : undefined, type);
    }
    return converted;
  });

  const fields: Partial<Record<Channel, { field: string; type: DataType; title: string;
    scale?: { type: 'utc' } }>> = {};
  for (const { key, type, title } of columns) {
    if (!values.some((row) => row['yomu_' + key] !== null)) {
      fail('Each encoded field must have at least one non-null value.');
    }
    fields[key] = {
      field: 'yomu_' + key,
      type,
      title,
      ...(type === 'temporal' ? { scale: { type: 'utc' } } : {})
    };
  }
  return {
    data: { values },
    width: dimension(spec.width, 420),
    height: dimension(spec.height, 230),
    mark: mark as Mark,
    encoding: fields,
    background: '#ffffff',
    ...(spec.title !== undefined ? { title: label(spec.title, 'Title') } : {}),
    ...(spec.description !== undefined ? { description: label(spec.description, 'Description') } : {})
  };
}

export async function renderVegaLite(source: string): Promise<string> {
  const spec = parseVegaLite(source);
  const [{ compile }, vega, { expressionInterpreter }] = await Promise.all([
    import('vega-lite'),
    import('vega'),
    import('vega-interpreter')
  ]);
  const blocked = async () => fail('Charts cannot access external resources.');
  const loader = Object.assign(vega.loader(), { load: blocked, sanitize: blocked });
  const runtime = vega.parse(compile(spec).spec, undefined, { ast: true });
  const view = new vega.View(runtime, { expr: expressionInterpreter, renderer: 'none', loader });
  try {
    return await view.toSVG();
  } finally {
    view.finalize();
  }
}
