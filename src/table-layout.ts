// Intrinsic table minimum widths can override max-width in automatic layout.
export function keepTableWidths(node: HTMLElement, _initial: unknown) {
  let frame = 0;
  let observedWidth = -1;

  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const tables = Array.from(node.querySelectorAll<HTMLTableElement>('.table-scroll > table'));
      for (const table of tables) table.removeAttribute('data-width-capped');
      if (node.classList.contains('tables-fit')) return;

      const limit = window.innerWidth * 3;
      const overflowing = tables.filter((table) => table.getBoundingClientRect().width > limit + 0.5);
      for (const table of overflowing) table.setAttribute('data-width-capped', '');
    });
  }

  const observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width === observedWidth) return;
    observedWidth = entry.contentRect.width;
    refresh();
  });
  observer.observe(node);
  window.addEventListener('resize', refresh);
  refresh();
  return {
    update: refresh,
    destroy() {
      observer.disconnect();
      window.removeEventListener('resize', refresh);
      cancelAnimationFrame(frame);
    }
  };
}
