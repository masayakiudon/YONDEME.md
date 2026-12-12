/** Animate only the active file name, and only when it does not fit. */
export function scrollFileName(window: HTMLElement, selectedName: string | null) {
  const label = window.firstElementChild as HTMLElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let animation: Animation | undefined;
  let observer: ResizeObserver | undefined;
  let distance = 0;

  function stop() {
    animation?.cancel();
    animation = undefined;
    distance = 0;
  }

  function measure() {
    const width = window.getBoundingClientRect().width;
    const overflow = label.getBoundingClientRect().width - width;
    if (!selectedName || motion.matches || width <= 0 || overflow < 1) {
      stop();
    } else if (overflow !== distance) {
      stop();
      distance = overflow;
      const startPause = 900;
      const endPause = 1400;
      const duration = startPause + distance / 28 * 1000 + endPause;
      const end = `translateX(-${distance}px)`;
      // Hold both ends; reset instantly at the loop boundary, not by reversing.
      animation = label.animate([
        { transform: 'translateX(0)', offset: 0 },
        { transform: 'translateX(0)', offset: startPause / duration },
        { transform: end, offset: 1 - endPause / duration },
        { transform: end, offset: 1 },
      ], { duration, iterations: Infinity });
    }
  }

  function disconnect() {
    observer?.disconnect();
    observer = undefined;
    motion.removeEventListener('change', measure);
    stop();
  }

  function update(name: string | null) {
    disconnect();
    selectedName = name;
    if (!name) return;
    observer = new ResizeObserver(measure);
    observer.observe(window);
    observer.observe(label);
    motion.addEventListener('change', measure);
    // ResizeObserver runs after Svelte has applied the current DOM changes.
  }

  update(selectedName);
  return { update, destroy: disconnect };
}
