import assert from 'node:assert/strict';
import test from 'node:test';
import { pullRefresh, PULL_REFRESH_THRESHOLD } from '../src/pull-refresh.ts';

const point = (x, y, identifier = 1) => ({ identifier, clientX: x, clientY: y });

function setup(onRefresh) {
  const document = new EventTarget();
  const viewport = new EventTarget();
  viewport.ownerDocument = document;
  viewport.scrollTop = 0;
  viewport.contains = (node) => node === viewport;
  document.getSelection = () => null;
  const pulls = [];
  let refreshes = 0;
  const options = {
    enabled: true,
    onPull: (distance) => pulls.push(distance),
    onRefresh: () => { refreshes++; return onRefresh?.(); },
  };
  const action = pullRefresh(viewport, options);
  function touch(type, touches, { changedTouches = [], control = false, cancelable = true, target = viewport } = {}) {
    const event = new Event(type, { cancelable });
    const origin = { closest: (selector) => control && selector.includes('button') ? origin : null };
    Object.defineProperties(event, {
      touches: { value: touches }, changedTouches: { value: changedTouches }, target: { value: origin },
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function end(x, y) {
    touch('touchend', [], { changedTouches: [point(x, y)] });
  }
  return { document, viewport, pulls, touch, end, action, options, refreshes: () => refreshes };
}

test('accepts a pull at the top only after vertical intent and refreshes on release', () => {
  const { touch, end, pulls, refreshes } = setup();
  const distance = PULL_REFRESH_THRESHOLD + 12;
  assert.equal(touch('touchstart', [point(0, 0)]), false);
  assert.equal(touch('touchmove', [point(0, 3)]), false);
  assert.equal(touch('touchmove', [point(2, distance)]), true);
  assert.deepEqual(pulls, [distance]);
  assert.equal(refreshes(), 0);
  end(2, distance);
  assert.deepEqual(pulls, [distance, 0]);
  assert.equal(refreshes(), 1);
});

test('does not take over a sideways swipe, upward scroll or a pull that began away from top', () => {
  for (const [scrollTop, x, y] of [[0, 40, 5], [0, 0, -10], [20, 0, 30]]) {
    const { viewport, touch, end, pulls, refreshes } = setup();
    viewport.scrollTop = scrollTop;
    touch('touchstart', [point(0, 0)]);
    viewport.scrollTop = 0;
    assert.equal(touch('touchmove', [point(x, y)]), false);
    assert.equal(touch('touchmove', [point(0, 100)]), false);
    end(0, 100);
    assert.deepEqual(pulls, []);
    assert.equal(refreshes(), 0);
  }
});

test('retreating under threshold, touchcancel, native scrolling or multitouch cancel the pull', () => {
  const distance = PULL_REFRESH_THRESHOLD + 5;
  for (const mode of ['retreat', 'cancel', 'noncancelable', 'second-finger']) {
    const { document, touch, end, pulls, refreshes } = setup();
    touch('touchstart', [point(0, 0)]);
    touch('touchmove', [point(0, distance)]);
    let release = distance;
    if (mode === 'retreat') {
      release = 20;
      touch('touchmove', [point(0, release)]);
    }
    if (mode === 'cancel') touch('touchcancel', []);
    if (mode === 'noncancelable') touch('touchmove', [point(0, distance)], { cancelable: false });
    if (mode === 'second-finger') touch('touchstart', [point(0, distance), point(90, 0, 2)], { target: document });
    end(0, release);
    assert.equal(pulls.at(-1), 0);
    assert.equal(refreshes(), 0);
  }
});

test('skips interactive elements, existing selections and disabled gestures', () => {
  for (const mode of ['control', 'selection', 'disabled']) {
    const { document, viewport, touch, end, pulls, refreshes, action, options } = setup();
    if (mode === 'selection') document.getSelection = () => ({ isCollapsed: false, anchorNode: viewport });
    if (mode === 'disabled') action.update({ ...options, enabled: false });
    touch('touchstart', [point(0, 0)], { control: mode === 'control' });
    assert.equal(touch('touchmove', [point(0, 100)]), false);
    end(0, 100);
    assert.deepEqual(pulls, []);
    assert.equal(refreshes(), 0);
  }
});

test('blocks concurrent pulls and stops listening once destroyed', async () => {
  let resolve;
  const task = new Promise((done) => { resolve = done; });
  const { touch, end, refreshes, action } = setup(() => task);
  function pull() {
    touch('touchstart', [point(0, 0)]);
    touch('touchmove', [point(0, 100)]);
    end(0, 100);
  }
  pull();
  pull();
  assert.equal(refreshes(), 1);
  resolve();
  await task;
  pull();
  assert.equal(refreshes(), 2);
  action.destroy();
  pull();
  assert.equal(refreshes(), 2);
});
