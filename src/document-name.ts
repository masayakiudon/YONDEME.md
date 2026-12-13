/** New tabs start with a unique, predictable filename. */
export function nextDraftName(existingNames: readonly string[]): string {
  const taken = new Set(existingNames.map((name) => name.toLowerCase()));
  if (!taken.has('untitled.md')) return 'Untitled.md';
  let index = 2;
  while (taken.has('untitled-' + index + '.md')) index++;
  return 'Untitled-' + index + '.md';
}

/** Filename only, never a path. Keep the current extension if none is provided. */
export function confirmDraftName(value: string, current: string): string | undefined {
  const name = value.trim();
  if (!name || /[\\/:*?"<>|\u0000-\u001f\u007f]/.test(name) || name.endsWith('.') || /^\.+$/.test(name)) return undefined;
  if (/[^.]\.[^.]+$/.test(name)) return name;
  const extension = current.match(/\.[^.]+$/)?.[0] ?? '.md';
  return name + extension;
}
