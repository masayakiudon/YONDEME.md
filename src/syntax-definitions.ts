export type SyntaxDefinition = {
  schemaVersion: 1 | 2;
  language: string;
  aliases: string[];
  keywords: string[];
  controlKeywords?: string[];
  types?: string[];
  builtIns?: string[];
  numberStyle?: 'verilog';
  identifierPrefixes?: string[];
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
  ['json', 'json'],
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
  const version = data.schemaVersion;
  if (version !== 1 && version !== 2) throw Error('対応する書式は schemaVersion: 1 または 2 です。');
  const keys = ['schemaVersion', 'language', 'aliases', 'keywords', 'lineComments', 'blockComments', 'strings'];
  allowedKeys(data, version === 1 ? keys : [...keys, 'controlKeywords', 'types', 'builtIns', 'numberStyle', 'identifierPrefixes']);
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
  const definition: SyntaxDefinition = { schemaVersion: version, language, aliases, keywords: textList('keywords', 600, 64, keyword), lineComments, blockComments, strings };
  if (version === 1) return definition;

  const controlKeywords = textList('controlKeywords', 600, 64, keyword);
  const types = textList('types', 600, 64, keyword);
  const builtIns = textList('builtIns', 600, 64, keyword);
  const scopedWords = [...definition.keywords, ...controlKeywords, ...types, ...builtIns];
  if (new Set(scopedWords).size !== scopedWords.length) throw Error('同じ単語が複数の分類にあります。');
  const identifierPrefixes = textList('identifierPrefixes', 12, 12, /^[^\p{L}\p{N}_\s\u0000-\u001f\u007f]+$/u);
  if (identifierPrefixes.some((prefix) => markers.includes(prefix))) throw Error('記号がコメントまたは文字列の開始と重複しています。');
  if (data.numberStyle !== undefined && data.numberStyle !== 'verilog') throw Error('numberStyle の値が正しくありません。');
  return { ...definition, controlKeywords, types, builtIns, identifierPrefixes, ...(data.numberStyle === 'verilog' ? { numberStyle: 'verilog' } : {}) };
}

function mergeSyntax(definitions: SyntaxDefinition[], next: SyntaxDefinition, restoring = false): SyntaxDefinition[] {
  const other = definitions.filter((entry) => entry.language !== next.language);
  // A previously imported JSON alias must not make unrelated saved rules fail
  // to load. The new built-in wins for that name; the other aliases still work.
  const builtIns = [...builtInSyntax.keys()].filter((name) => !restoring || name !== 'json');
  const reserved = new Set([...builtIns, ...other.flatMap((entry) => [entry.language, ...entry.aliases])]);
  const conflict = [next.language, ...next.aliases].find((name) => reserved.has(name));
  if (conflict) throw Error('言語名または別名が既存の定義と重複しています: ' + conflict);
  if (other.length >= maxDefinitions) throw Error('追加できる言語は ' + maxDefinitions + ' 件までです。');
  return [...other, next];
}

export function putSyntax(definitions: SyntaxDefinition[], next: SyntaxDefinition): SyntaxDefinition[] {
  return mergeSyntax(definitions, next);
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
  return asList(raw, '定義', maxDefinitions).reduce<SyntaxDefinition[]>((all, value) => mergeSyntax(all, validateSyntax(value), true), []);
}

const escapeHtml = (value: string) => value.replace(/[&<>]/g, (char) => char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;');

export function literalSyntax(definition: SyntaxDefinition) {
  const scopes = new Map<string, string>([
    ...definition.keywords.map((word) => [word, 'keyword'] as const),
    ...(definition.controlKeywords ?? []).map((word) => [word, 'control'] as const),
    ...(definition.types ?? []).map((word) => [word, 'type'] as const),
    ...(definition.builtIns ?? []).map((word) => [word, 'built_in'] as const),
  ]);
  const prefixes = [...(definition.identifierPrefixes ?? [])].sort((a, b) => b.length - a.length);
  const rules = [
    ...definition.lineComments.map((start) => ({ start, end: '', escape: '', scope: 'comment' })),
    ...definition.blockComments.map(({ start, end }) => ({ start, end, escape: '', scope: 'comment' })),
    ...definition.strings.map(({ quote, escape }) => ({ start: quote, end: quote, escape: escape ?? '', scope: 'string' })),
  ].sort((a, b) => b.start.length - a.start.length);

  return (code: string) => {
    const output: string[] = [];
    const words = /[\p{L}\p{N}_$]+/uy;
    // Fixed, bounded by the code block limit; imports never supply patterns.
    const number = /(?:(?:[0-9][0-9_]*[ \t]*)?'[sS]?(?:[bB][ \t]*[01xXzZ?][01_xXzZ?]*|[oO][ \t]*[0-7xXzZ?][0-7_xXzZ?]*|[dD][ \t]*(?:[0-9][0-9_]*|[xXzZ?]_*)|[hH][ \t]*[0-9a-fA-FxXzZ?][0-9a-fA-F_xXzZ?]*)|'[01xXzZ]|[0-9][0-9_]*(?:\.[0-9][0-9_]*)?(?:(?:[eE][+-]?[0-9][0-9_]*)|(?:fs|ps|ns|us|ms|s))?)(?![\p{L}\p{N}_$])/uy;
    const identifier = /[\p{L}_][\p{L}\p{N}_$]*/uy;
    const wordChar = /[\p{L}\p{N}_$]/u;
    const escapedIdentifier = /\\[!-~]+/y;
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
      const char = code[i];
      if (definition.numberStyle === 'verilog') {
        // Escaped HDL identifiers may contain characters that otherwise start tokens.
        if (char === '\\' && (i === 0 || /\s/u.test(code[i - 1]))) {
          escapedIdentifier.lastIndex = i;
          if (escapedIdentifier.exec(code)) { i = escapedIdentifier.lastIndex; continue; }
        }
        if ((char === "'" || (char >= '0' && char <= '9')) && (i === 0 || !wordChar.test(code[i - 1]))) {
          number.lastIndex = i;
          if (number.exec(code)) { token(number.lastIndex, 'number'); continue; }
        }
      }
      let prefixEnd = 0;
      for (const prefix of prefixes) {
        if (!code.startsWith(prefix, i)) continue;
        identifier.lastIndex = i + prefix.length;
        if (identifier.exec(code)) { prefixEnd = identifier.lastIndex; break; }
      }
      if (prefixEnd) { token(prefixEnd, 'preprocessor'); continue; }
      words.lastIndex = i;
      const word = words.exec(code)?.[0];
      const scope = word && scopes.get(word);
      if (word && scope) token(i + word.length, scope);
      else i += word?.length ?? 1;
    }
    return output.join('') + escapeHtml(code.slice(plain));
  };
}
