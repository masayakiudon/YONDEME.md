export type PreviewPosition = { top: number; left: number };

export function readPreviewPosition(view: HTMLElement): PreviewPosition {
  return { top: view.scrollTop, left: view.querySelector<HTMLElement>('.table-scroll')?.scrollLeft ?? 0 };
}

export function holdPreviewPosition(view: HTMLElement, position: PreviewPosition, isCurrent: () => boolean) {
  const viewport = window.visualViewport;
  let frame = 0;
  let timeout = 0;
  let stopped = false;

  function apply() {
    if (stopped) return;
    if (!isCurrent()) { stop(); return; }
    view.scrollTop = position.top;
    const table = view.querySelector<HTMLElement>('.table-scroll');
    if (table) table.scrollLeft = position.left;
  }

  function schedule() {
    if (stopped) return;
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(apply);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    viewport?.removeEventListener('resize', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('pointerdown', stop, true);
    window.removeEventListener('wheel', stop, true);
    window.removeEventListener('keydown', stop, true);
    view.classList.remove('holding-preview-scroll');
  }

  // The HTML update replaces the table scroller. Apply after the replacement
  // and the width pass, and keep it steady while the mobile keyboard closes.
  view.classList.add('holding-preview-scroll');
  viewport?.addEventListener('resize', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pointerdown', stop, true);
  window.addEventListener('wheel', stop, true);
  window.addEventListener('keydown', stop, true);
  timeout = window.setTimeout(stop, 500);
  return { restore() { apply(); schedule(); }, stop };
}
