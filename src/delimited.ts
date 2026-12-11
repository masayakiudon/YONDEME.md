export function parseDelimited(source: string, delimiter: ',' | '\t'): string[][] {
  const text = source.replace(/^\uFEFF/, '');
  if (!text) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let state: 'unquoted' | 'quoted' | 'closed' = 'unquoted';

  function endField() {
    row.push(field);
    field = '';
    state = 'unquoted';
  }

  for (let i = 0; i < text.length; i++) {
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
      endField();
    } else if (char === '\r' || char === '\n') {
      endField();
      rows.push(row);
      row = [];
      if (char === '\r' && text[i + 1] === '\n') i++;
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
    endField();
    rows.push(row);
  }
  return rows;
}
