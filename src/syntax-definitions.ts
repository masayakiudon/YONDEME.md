export type SyntaxDefinition = {
  schemaVersion: 1;
  language: string;
  aliases: string[];
  keywords: string[];
  lineComments: string[];
  blockComments: { start: string; end: string }[];
  strings: { quote: string; escape?: string }[];
};

export const syntaxStorageKey = 'yomu-syntax-definitions-v1';
export const maxSyntaxBytes = 64 * 1024;
const maxDefinitions = 16;
const label = /^[a-z0-9][a-z0-9_+.-]{0,31}$/i;
const keyword = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
export const builtInSyntax = new Map([
  ['shell', 'bash'], ['bash', 'bash'], ['sh', 'bash'], ['zsh', 'bash'],
  ['python', 'python'], ['py', 'python'], ['python3', 'python'],
]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('JSONオブジェクトが必要です。');
  return value as Record<string, unknown>;
}

function allowedKeys(value: Record<string, unknown>, keys: string[]) {
  const unexpected = Object.keys(value).find((key) => !keys.includes(key));
  if (unexpected) throw Error('未対応の項目があります: ' + unexpected.slice(0, 32));
}

function asList(value: unknown, name: string, limit: number): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > limit) throw Error(name + ' は ' + limit + ' 件以下の配列にしてください。');
  return value;
}

function asText(value: unknown, name: string, limit: number, filter: RegExp): string {
  if (typeof value !== 'string' || !value.length || value.length > limit || !filter.test(value)) {
    throw Error(name + ' の値が正しくありません。');
  }
  return value;
}

const marker = /^[^\s\u0000-\u001f\u007f]+$/u;

export function validateSyntax(value: unknown): SyntaxDefinition {
  const data = record(value);
  if (data.schemaVersion !== 1) throw Error('対応する書式は schemaVersion: 1 です。');
  allowedKeys(data, ['schemaVersion', 'language', 'aliases', 'keywords', 'lineComments', 'blockComments', 'strings']);
  const textList = (key: string, count: number, length: number, filter: RegExp) =>
    [...new Set(asList(data[key], key, count).map((item) => asText(item, key, length, filter)))];
  const language = asText(data.language, 'language', 32, label).toLowerCase();
  const aliases = [...new Set(textList('aliases', 12, 32, label).map((alias) => alias.toLowerCase()))].filter((alias) => alias !== language);
  const lineComments = textList('lineComments', 12, 12, marker);
  const blockComments = asList(data.blockComments, 'blockComments', 12).map((item) => {
    const value = record(item);
    allowedKeys(value, ['start', 'end']);
    return { start: asText(value.start, 'blockComments.start', 12, marker), end: asText(value.end, 'blockComments.end', 12, marker) };
  });
  const strings = asList(data.strings, 'strings', 12).map((item) => {
    const value = record(item);
    allowedKeys(value, ['quote', 'escape']);
    const quote = asText(value.quote, 'strings.quote', 12, marker);
    return value.escape === undefined ? { quote } : { quote, escape: asText(value.escape, 'strings.escape', 1, marker) };
  });
  const markers = [...lineComments, ...blockComments.map((entry) => entry.start), ...strings.map((entry) => entry.quote)];
  if (new Set(markers).size !== markers.length) throw Error('同じ開始記号が複数の規則で使われています。');
  return { schemaVersion: 1, language, aliases, keywords: textList('keywords', 600, 64, keyword), lineComments, blockComments, strings };
}

export function putSyntax(definitions: SyntaxDefinition[], next: SyntaxDefinition): SyntaxDefinition[] {
  const other = definitions.filter((entry) => entry.language !== next.language);
  const reserved = new Set([...builtInSyntax.keys(), ...other.flatMap((entry) => [entry.language, ...entry.aliases])]);
  const conflict = [next.language, ...next.aliases].find((name) => reserved.has(name));
  if (conflict) throw Error('言語名または別名が既存の定義と重複しています: ' + conflict);
  if (other.length >= maxDefinitions) throw Error('追加できる言語は ' + maxDefinitions + ' 件までです。');
  return [...other, next];
}

export function parseSyntax(text: string): SyntaxDefinition {
  if (new TextEncoder().encode(text).length > maxSyntaxBytes) throw Error('定義ファイルは64 KB以下にしてください。');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw Error('JSONの形式が正しくありません。'); }
  return validateSyntax(value);
}

export function restoreSyntax(text: string | null): SyntaxDefinition[] {
  const raw: unknown = text ? JSON.parse(text) : [];
  return asList(raw, '定義', maxDefinitions).reduce<SyntaxDefinition[]>((all, value) => putSyntax(all, validateSyntax(value)), []);
}

const escapeHtml = (value: string) => value.replace(/[&<>]/g, (char) => char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;');

export function literalSyntax(definition: SyntaxDefinition) {
  const keywords = new Set(definition.keywords);
  const rules = [
    ...definition.lineComments.map((start) => ({ start, end: '', escape: '', scope: 'comment' })),
    ...definition.blockComments.map(({ start, end }) => ({ start, end, escape: '', scope: 'comment' })),
    ...definition.strings.map(({ quote, escape }) => ({ start: quote, end: quote, escape: escape ?? '', scope: 'string' })),
  ].sort((a, b) => b.start.length - a.start.length);

  return (code: string) => {
    const output: string[] = [];
    const words = /[\p{L}\p{N}_$]+/uy;
    let i = 0;
    let plain = 0;
    function token(end: number, scope: string) {
      output.push(escapeHtml(code.slice(plain, i)), '<span class="hljs-', scope, '">', escapeHtml(code.slice(i, end)), '</span>');
      i = end;
      plain = i;
    }
    while (i < code.length) {
      const rule = rules.find(({ start }) => code.startsWith(start, i));
      if (rule) {
        let end = i + rule.start.length;
        if (rule.scope === 'comment') {
          const stop = code.indexOf(rule.end || '\n', end);
          end = stop < 0 ? code.length : stop + rule.end.length;
        } else {
          while (end < code.length && code[end] !== '\n') {
            if (rule.escape && code.startsWith(rule.escape, end)) {
              end += code[end + 1] === '\n' ? 1 : 2;
              continue;
            }
            if (code.startsWith(rule.end, end)) { end += rule.end.length; break; }
            end++;
          }
        }
        token(Math.min(end, code.length), rule.scope);
        continue;
      }
      words.lastIndex = i;
      const word = words.exec(code)?.[0];
      if (word && keywords.has(word)) token(i + word.length, 'keyword');
      else i += word?.length ?? 1;
    }
    return output.join('') + escapeHtml(code.slice(plain));
  };
}
