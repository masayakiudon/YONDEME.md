// Older Android WebViews have AbortController without throwIfAborted.
export function requireTranslationNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Cancelled', 'AbortError');
}

export type TranslationBatch = (start: number, translated: readonly string[]) => void | Promise<void>;

type BatchLimits = { parts: number; characters: number; partCharacters: number };

/** Choose a sentence or word boundary when possible, without cutting a surrogate pair. */
export function translationBoundary(text: string, preferred: number): number {
  let cut = Math.min(Math.max(1, preferred), text.length);
  if (cut < text.length && /[\uDC00-\uDFFF]/.test(text[cut]) && /[\uD800-\uDBFF]/.test(text[cut - 1])) {
    cut = cut > 1 ? cut - 1 : cut + 1;
  }
  const floor = Math.max(1, cut - Math.floor(cut / 3));
  let wordBoundary = 0;
  for (let i = cut; i >= floor; i--) {
    if (!/\s/.test(text[i - 1] ?? '')) continue;
    wordBoundary ||= i;
    if (/[.!?。！？]/.test(text[i - 2] ?? '')) return i;
  }
  return wordBoundary || cut;
}

function* splitTranslationInput(text: string, max: number): Iterable<string> {
  let start = 0;
  while (text.length - start > max) {
    const cut = translationBoundary(text.slice(start, start + max + 1), max);
    yield text.slice(start, start + cut);
    start += cut;
  }
  if (start < text.length || !text.length) yield text.slice(start);
}

export function trimTranslationPart(text: string) {
  // Retain whitespace where it marked a split; models frequently trim their output.
  const body = text.trim();
  if (!body) return { body, restore: () => text };
  const start = text.indexOf(body);
  return {
    body,
    restore: (translated: string) => translated.trim()
      ? text.slice(0, start) + translated.trim() + text.slice(start + body.length)
      : text,
  };
}

/** Retry below a model's measured quota, also handling a quota discovered only at invocation. */
export async function translateWithinQuota(
  input: string,
  translate: (text: string) => Promise<string>,
  fits: (text: string) => boolean | Promise<boolean>,
  isQuotaError: (error: unknown) => boolean,
  signal?: AbortSignal,
): Promise<string> {
  requireTranslationNotAborted(signal);
  const part = trimTranslationPart(input);
  if (!part.body) return input;
  if (await fits(part.body)) {
    requireTranslationNotAborted(signal);
    try { return part.restore(await translate(part.body)); }
    catch (error) { if (!isQuotaError(error)) throw error; }
  }
  // An individual code point is the smallest safe retry unit.
  if (part.body.length <= (part.body.codePointAt(0)! > 0xffff ? 2 : 1)) {
    throw new Error('translation_input_unit_unsupported');
  }
  const split = translationBoundary(part.body, Math.floor(part.body.length / 2));
  const left = await translateWithinQuota(part.body.slice(0, split), translate, fits, isQuotaError, signal);
  const right = await translateWithinQuota(part.body.slice(split), translate, fits, isQuotaError, signal);
  return part.restore(left + right);
}

/** Never buffers more than one engine request. Reports only fully assembled original spans. */
export async function translateInBatches(
  texts: readonly string[],
  limits: BatchLimits,
  translate: (parts: string[]) => Promise<readonly string[]>,
  onBatch?: TranslationBatch,
  signal?: AbortSignal,
): Promise<string[]> {
  type Piece = ReturnType<typeof trimTranslationPart> & { last: boolean };
  const result: string[] = [];
  let pieces: Piece[] = [];
  let characters = 0;
  let assembled = '';

  async function flush() {
    if (!pieces.length) return;
    requireTranslationNotAborted(signal);
    const request = pieces.filter((part) => part.body).map((part) => part.body);
    const response = request.length ? await translate(request) : [];
    requireTranslationNotAborted(signal);
    if (response.length !== request.length || response.some((text) => typeof text !== 'string')) {
      throw new Error('translation_result_mismatch');
    }
    const start = result.length;
    let index = 0;
    for (const part of pieces) {
      assembled += part.restore(part.body ? response[index++] : '');
      if (part.last) {
        result.push(assembled);
        assembled = '';
      }
    }
    pieces = [];
    characters = 0;
    if (result.length > start) await onBatch?.(start, result.slice(start));
  }

  for (const text of texts) {
    let remaining = text.length;
    for (const piece of splitTranslationInput(text, limits.partCharacters)) {
      const part = trimTranslationPart(piece);
      if (pieces.length >= limits.parts || characters + part.body.length > limits.characters) await flush();
      requireTranslationNotAborted(signal);
      remaining -= piece.length;
      pieces.push({ ...part, last: remaining === 0 });
      characters += part.body.length;
    }
  }
  await flush();
  requireTranslationNotAborted(signal);
  return result;
}
