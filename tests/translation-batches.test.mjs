import assert from 'node:assert/strict';
import test from 'node:test';
import { translateInBatches, translateWithinQuota } from '../src/translation-batches.ts';
import { translateOffline } from '../src/offline-translation.ts';

test('long documents and single long spans are processed sequentially without file splitting', async () => {
  const limits = { parts: 12, characters: 4500, partCharacters: 800 };
  const input = Array.from({ length: 2100 }, (_, i) => `Paragraph ${i}. ${'More source material. '.repeat(6)} End.`);
  input.splice(4, 0, 'NoWhitespace😀'.repeat(2100), '       ');
  assert.ok(input.reduce((n, s) => n + s.length, 0) > 140000);
  assert.ok(input.some((s) => s.length > 12000));
  let calls = 0;
  const updates = [];
  const result = await translateInBatches(input, limits, async (parts) => {
    calls++;
    assert.ok(parts.length <= limits.parts);
    assert.ok(parts.reduce((n, s) => n + s.length, 0) <= limits.characters);
    assert.ok(parts.every((s) => s.length <= limits.partCharacters && s.isWellFormed()));
    return parts.map((s) => s.toUpperCase());
  }, async (offset, batch) => {
    assert.equal(offset, updates.length);
    updates.push(...batch);
  });
  assert.ok(calls > 100);
  assert.deepEqual(result, input.map((s) => s.toUpperCase()));
  assert.deepEqual(updates, result);
});

test('measured and runtime quota limits subdivide long text with no loss', async () => {
  const text = 'Start here! 😀'.repeat(10) + 'a'.repeat(120) + ' Finish here.';
  let quotaFailures = 0;
  const result = await translateWithinQuota(text, async (part) => {
    assert.ok(part.isWellFormed());
    if (part.length > 13) {
      quotaFailures++;
      throw new DOMException('Quota', 'QuotaExceededError');
    }
    return part.toUpperCase();
  }, (part) => part.length <= 36, (error) => error.name === 'QuotaExceededError');
  assert.ok(quotaFailures > 0);
  assert.equal(result, text.toUpperCase());
});

test('late errors retain published batches and cancellation stops later engine calls', async () => {
  const limits = { parts: 2, characters: 100, partCharacters: 80 };
  const input = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
  let calls = 0;
  const delivered = [];
  await assert.rejects(translateInBatches(input, limits, async (parts) => {
    if (++calls === 2) throw new Error('test backend failure');
    return parts;
  }, (start, texts) => delivered.push([start, texts])), /test backend failure/);
  assert.deepEqual(delivered, [[0, ['alpha', 'beta']]]);
  const controller = new AbortController();
  calls = 0;
  await assert.rejects(translateInBatches(input, limits, async (parts) => {
    calls++;
    return parts;
  }, () => controller.abort(), controller.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('browser opens one local session and measures a long paragraph before translation', async () => {
  const original = globalThis.Translator;
  let sessions = 0, closes = 0;
  globalThis.Translator = {
    availability: async () => 'available',
    create: async () => {
      sessions++;
      return {
        inputQuota: 18,
        measureInputUsage: async (text) => text.length,
        translate: async (text) => {
          assert.ok(text.length <= 18 && text.isWellFormed());
          return text.toUpperCase();
        },
        destroy() { closes++; },
      };
    },
  };
  try {
    const docs = ['Read technical information. '.repeat(500), 'The last paragraph.'];
    assert.deepEqual(await translateOffline(docs, () => {}), docs.map((s) => s.toUpperCase()));
    assert.equal(sessions, 1);
    assert.equal(closes, 1);
  } finally {
    if (original === undefined) delete globalThis.Translator;
    else globalThis.Translator = original;
  }
});

test('Android and Apple invoke different bounded batches and keep source span order', async () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const window = globalThis.window;
  const tauri = globalThis.isTauri;
  globalThis.isTauri = true;
  try {
    for (const [userAgent, partsLimit, charLimit] of [['Android', 12, 5500], ['Macintosh', 24, 10000]]) {
      Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
      let statusCalls = 0, calls = 0;
      globalThis.window = { __TAURI_INTERNALS__: { invoke: async (name, { texts } = {}) => {
        if (name === 'translate_document_status') {
          statusCalls++;
          return { status: 'available' };
        }
        assert.equal(name, 'translate_document_blocks');
        assert.ok(texts.length <= partsLimit);
        assert.ok(texts.reduce((n, s) => n + s.length, 0) <= charLimit);
        calls++;
        return { texts: texts.map((s) => s.toUpperCase()) };
      } } };
      const docs = Array.from({ length: 1950 }, (_, i) => `Paragraph ${i} ${'a'.repeat(75)}.`);
      docs.splice(0, 0, 'Start '.repeat(4000));
      const offsets = [];
      const result = await translateOffline(docs, () => {}, (start, batch) => offsets.push([start, batch.length]));
      assert.equal(statusCalls, 1);
      assert.ok(calls > 40);
      assert.deepEqual(result, docs.map((s) => s.toUpperCase()));
      assert.equal(offsets[0][0], 0);
      assert.equal(offsets.at(-1)[0] + offsets.at(-1)[1], docs.length);
    }
  } finally {
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
    else delete globalThis.navigator;
    if (window === undefined) delete globalThis.window;
    else globalThis.window = window;
    if (tauri === undefined) delete globalThis.isTauri;
    else globalThis.isTauri = tauri;
  }
});

test('Android errors distinguish the failed stage without leaking native details', async () => {
  const { androidTranslationError } = await import('../src/offline-translation.ts');
  assert.match(androidTranslationError('ANDROID_TRANSLATION_PREPARE:13').message, /モデル.*\[A-PREPARE\/13\]/);
  assert.match(androidTranslationError({message:'ANDROID_TRANSLATION_INFER:5 private text'}).message, /\[A-INFER\/5\]$/);
  assert.doesNotMatch(androidTranslationError({message:'ANDROID_TRANSLATION_INFER:5 private text'}).message, /private/);
  assert.match(androidTranslationError('ANDROID_TRANSLATION_INIT_STATE').message, /\[A-INIT-STATE\]$/);
  assert.match(androidTranslationError(new Error('translation_result_mismatch')).message, /\[A-RESPONSE\]/);
  assert.match(androidTranslationError('Unexpected error: private text').message, /\[A-BRIDGE\]$/);
});

test('offline batches can cancel on WebViews without AbortSignal.throwIfAborted', async () => {
  let calls = 0;
  const signal = { aborted: false };
  await assert.rejects(translateInBatches(['one','two','three'], {parts:1, characters:50, partCharacters:40},
    async (parts) => { calls++; return parts; },
    () => { signal.aborted = true; }, signal), {name:'AbortError'});
  assert.equal(calls,1);
});

test('a browser that never reports model status times out or stops without blocking the next attempt', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = globalThis.Translator;
  let attempts = 0;
  globalThis.Translator = {
    availability: () => { attempts++; return new Promise(() => {}); },
    create: () => { assert.fail('Do not start a model before checking availability'); },
  };
  try {
    const controller = new AbortController();
    const stopped = assert.rejects(translateOffline(['Hello'], () => {}, undefined, controller.signal), {name: 'AbortError'});
    controller.abort();
    await stopped;
    const pending = assert.rejects(translateOffline(['Hello again'], () => {}), /\[W-STATUS\]/);
    t.mock.timers.tick(10_000);
    await pending;
    assert.equal(attempts, 2);
  } finally {
    if (previous === undefined) delete globalThis.Translator;
    else globalThis.Translator = previous;
  }
});

test('real download progress extends the preparation deadline and a late translator closes after timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = globalThis.Translator;
  const events = new EventTarget();
  let finish, innerSignal, destroyed = 0;
  globalThis.Translator = {
    availability: async () => 'downloadable',
    create: ({ monitor, signal }) => {
      innerSignal = signal;
      monitor(events);
      return new Promise(resolve => { finish = resolve; });
    },
  };
  try {
    const pending = assert.rejects(translateOffline(['Hello'], () => {}), /\[W-MODEL\]/);
    for (let i = 0; i < 8 && !finish; i++) await Promise.resolve();
    assert.ok(finish);
    t.mock.timers.tick(80_000);
    events.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: .5, total: 1 }));
    t.mock.timers.tick(80_000);
    assert.equal(innerSignal.aborted, false);
    t.mock.timers.tick(10_000);
    await pending;
    assert.equal(innerSignal.aborted, true);
    finish({destroy() { destroyed++; }});
    await Promise.resolve();
    assert.equal(destroyed, 1);
  } finally {
    if (previous === undefined) delete globalThis.Translator;
    else globalThis.Translator = previous;
  }
});
