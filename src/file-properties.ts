export type FileMetadata = { size?: number; created?: number; modified?: number };

export function countSource(text: string) {
  let lines = 0;
  let characters = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 13 || unit === 10) {
      lines++;
      if (unit === 13 && text.charCodeAt(i + 1) === 10) i++;
    } else {
      characters++;
      if (unit >= 0xd800 && unit <= 0xdbff) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) i++;
      }
    }
  }
  if (text && !/[\r\n]$/.test(text)) lines++;
  return { lines, characters };
}

// Only display explicit, simple scalar fields declared in Markdown front matter.
export function declaredProperties(text: string): { author?: string; application?: string } {
  const header = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(text.slice(0, 16 * 1024));
  if (!header || header.index !== 0) return {};
  const result: { author?: string; application?: string } = {};
  for (const line of header[1].split(/\r?\n/)) {
    const pair = /^(author|creator|generator|application|app|created_with):[ \t]*(.+?)\s*$/i.exec(line);
    if (!pair) continue;
    const raw = pair[2];
    const quoted = /^(["'])(.+)\1(?:\s+#.*)?$/.exec(raw);
    const value = (quoted?.[2] ?? raw.replace(/\s+#.*$/, '')).trim();
    if (!value || /^(?:[|>{[!&*#'"]|[-?]\s|null$|~$)/i.test(raw) && !quoted) continue;
    const key = /^(author|creator)$/i.test(pair[1]) ? 'author' : 'application';
    result[key] ??= value.slice(0, 256);
  }
  return result;
}

export function formatPropertyDate(date?: number) {
  if (date == null || !Number.isFinite(date) || !Number.isFinite(new Date(date).getTime())) return '取得できません';
  return new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'medium' }).format(date);
}
