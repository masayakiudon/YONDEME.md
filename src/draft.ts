export type Draft = {
  text: string;
  savedText: string;
  rawOnDisk: string;
  newline: '\n' | '\r\n' | '\r';
  bom: boolean;
};

export function createDraft(raw: string): Draft {
  const bom = raw.startsWith('\uFEFF');
  const source = bom ? raw.slice(1) : raw;
  const newline = (source.match(/\r\n|\n|\r/)?.[0] ?? '\n') as Draft['newline'];
  const text = source.replace(/\r\n|\r/g, '\n');
  return { text, savedText: text, rawOnDisk: raw, newline, bom };
}

export function isDirty(draft: Draft): boolean {
  return draft.text !== draft.savedText;
}

export function encodeDraft(draft: Draft): string {
  // Save As of an untouched file is an exact copy, including mixed newlines.
  if (!isDirty(draft)) return draft.rawOnDisk;
  return (draft.bom ? '\uFEFF' : '') + draft.text.replace(/\n/g, draft.newline);
}

export function markSaved(current: Draft, snapshot: Draft, encoded: string): Draft {
  // An edit made while a picker or write was in progress stays unsaved.
  return { ...current, savedText: snapshot.text, rawOnDisk: encoded };
}
