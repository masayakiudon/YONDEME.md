export const PULL_REFRESH_THRESHOLD = 64;

const DIRECTION_SLOP = 8;
const CONTROL_SELECTOR = [
  'a[href]', 'button', 'input', 'textarea', 'select', 'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]', '[role="link"]', '[role="textbox"]', '[role="slider"]',
  '[data-yomu-cell]', '[data-yomu-plain]', '[data-no-pull-refresh]',
].join(', ');

export type PullRefreshOptions = {
  enabled: boolean;
  onPull?: (distance: number) => void;
  onRefresh: () => void | Promise<void>;
};

type Gesture = { id: number; x: number; y: number; accepted: boolean; distance: number };

function selectionIn(node: HTMLElement) {
  const selection = node.ownerDocument.getSelection();
  return !!selection && !selection.isCollapsed &&
    [selection.anchorNode, selection.focusNode].some((point) => point && node.contains(point));
}

/** Pull an already-open document from the top of its own scroll viewport. */
export function pullRefresh(node: HTMLElement, initialOptions: PullRefreshOptions) {
  let options = initialOptions;
  let gesture: Gesture | undefined;
  let refreshing = false;

  function reset() {
    const hadPull = gesture?.accepted;
    gesture = undefined;
    if (hadPull) options.onPull?.(0);
  }

  function multiTouch(event: TouchEvent) {
    if (event.touches.length !== 1) reset();
  }

  function onStart(event: TouchEvent) {
    reset();
    if (!options.enabled || refreshing || event.touches.length !== 1 ||
        node.scrollTop > 1 || selectionIn(node)) return;
    const target = event.target as Element | null;
    if (target?.closest?.(CONTROL_SELECTOR)) return;
    const touch = event.touches[0];
    gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, accepted: false, distance: 0 };
  }

  function onMove(event: TouchEvent) {
    if (!gesture) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== gesture.id ||
        node.scrollTop > 1 || selectionIn(node)) {
      reset();
      return;
    }
    const dx = Math.abs(touch.clientX - gesture.x);
    const dy = touch.clientY - gesture.y;
    if (!gesture.accepted && Math.max(dx, Math.abs(dy)) < DIRECTION_SLOP) return;
    if ((!gesture.accepted && (dy <= 0 || dy < dx * 1.35)) ||
        (gesture.accepted && dx >= DIRECTION_SLOP && dx > Math.abs(dy) * 1.35) ||
        !event.cancelable) {
      reset();
      return;
    }
    event.preventDefault();
    gesture.accepted = true;
    gesture.distance = Math.max(0, dy);
    options.onPull?.(gesture.distance);
  }

  async function refresh() {
    refreshing = true;
    try {
      await options.onRefresh();
    } finally {
      refreshing = false;
    }
  }

  function onEnd(event: TouchEvent) {
    if (!gesture) return;
    const release = Array.from(event.changedTouches).find((touch) => touch.identifier === gesture?.id);
    const dy = release ? release.clientY - gesture.y : 0;
    const dx = release ? Math.abs(release.clientX - gesture.x) : 0;
    const shouldRefresh = options.enabled && gesture.accepted && event.touches.length === 0 &&
      node.scrollTop <= 1 && gesture.distance >= PULL_REFRESH_THRESHOLD &&
      dy >= PULL_REFRESH_THRESHOLD && dy >= dx && !selectionIn(node);
    reset();
    if (shouldRefresh) void refresh();
  }

  node.ownerDocument.addEventListener('touchstart', multiTouch, { capture: true, passive: true });
  node.addEventListener('touchstart', onStart, { passive: true });
  node.addEventListener('touchmove', onMove, { passive: false });
  node.addEventListener('touchend', onEnd, { passive: true });
  node.addEventListener('touchcancel', reset, { passive: true });

  return {
    update(nextOptions: PullRefreshOptions) {
      if (!nextOptions.enabled) reset();
      options = nextOptions;
    },
    destroy() {
      reset();
      node.ownerDocument.removeEventListener('touchstart', multiTouch, true);
      node.removeEventListener('touchstart', onStart);
      node.removeEventListener('touchmove', onMove);
      node.removeEventListener('touchend', onEnd);
      node.removeEventListener('touchcancel', reset);
    },
  };
}
