type Separator = ',' | '\t';
type Cell = { value: string; start: number; end: number; quoted: boolean };

function scanDelimited(text: string, delimiter: Separator): Cell[][] {
  let start = text.startsWith('\uFEFF') ? 1 : 0;
  if (start === text.length) return [];

  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let field = '';
  let state: 'unquoted' | 'quoted' | 'closed' = 'unquoted';

  function endField(end: number) {
    row.push({ value: field, start, end, quoted: state === 'closed' });
    field = '';
    state = 'unquoted';
  }

  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (state === 'quoted') {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        state = 'closed';
      }
    } else if (char === delimiter) {
      endField(i);
      start = i + 1;
    } else if (char === '\r' || char === '\n') {
      endField(i);
      rows.push(row);
      row = [];
      if (char === '\r' && text[i + 1] === '\n') i++;
      start = i + 1;
    } else if (char === '"' && state === 'unquoted' && field === '') {
      state = 'quoted';
    } else if (char === '"' || state === 'closed') {
      throw new Error('Unexpected character outside a quoted field');
    } else {
      field += char;
    }
  }

  if (state === 'quoted') throw new Error('Unclosed quoted field');
  if (row.length || field || state === 'closed') {
    endField(text.length);
    rows.push(row);
  }
  return rows;
}

export function parseDelimitedWithLines(source: string, delimiter: Separator) {
  const rows = scanDelimited(source, delimiter);
  const newlines = source.matchAll(/\r\n?|\n/g);
  let next = newlines.next();
  let line = 0;
  return {
    rows: rows.map((row) => row.map((cell) => cell.value)),
    lines: rows.map((row) => {
      while (!next.done && next.value.index < row[0].start) {
        line++;
        next = newlines.next();
      }
      return line;
    }),
  };
}

export function parseDelimited(source: string, delimiter: Separator): string[][] {
  return scanDelimited(source, delimiter).map((row) => row.map((cell) => cell.value));
}

export function replaceDelimitedCell(
  source: string, delimiter: Separator, row: number, column: number, value: string
): string {
  const cell = scanDelimited(source, delimiter)[row]?.[column];
  if (!cell) throw new Error('Cell does not exist');
  if (value === cell.value) return source;
  if (delimiter === '\t' && /[\t\r\n]/.test(value)) throw new Error('TSV cells must stay on one line');
  const encoded = cell.quoted || value.includes(delimiter) || /["\r\n]/.test(value)
    ? '"' + value.replaceAll('"', '""') + '"'
    : value;
  return source.slice(0, cell.start) + encoded + source.slice(cell.end);
}
