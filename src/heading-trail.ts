export type HeadingTrail = { parents: string; current: string };
type Heading = { level: number; title: string };

export function headingTrails(headings: Heading[], maxLevel: number): HeadingTrail[] {
  const stack: Heading[] = [];
  const trails: HeadingTrail[] = [];
  for (const item of headings) {
    if (item.level > maxLevel || !item.title) continue;
    while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
    trails.push({ parents: stack.map((heading) => heading.title).join(' › '), current: item.title });
    stack.push(item);
  }
  return trails;
}

type Options = {
  enabled: boolean;
  depth: number;
  owner: string;
  rendered: string;
  report: (owner: string, trail?: HeadingTrail) => void;
};

export function trackHeadingTrail(node: HTMLElement, initial: Options) {
  let options = initial;
  let headings: HTMLElement[] = [];
  let trails: HeadingTrail[] = [];
  let current = -1;
  let frame = 0;
  let rebuild = false;
  let observer: ResizeObserver | undefined;

  function paint() {
    frame = 0;
    if (rebuild) {
      rebuild = false;
      const selector = Array.from({ length: options.depth }, (_, i) => 'h' + (i + 1)).join(',');
      const entries = Array.from(node.querySelectorAll<HTMLElement>(selector), (element) => ({
        element,
        level: Number(element.tagName.slice(1)),
        title: (element.textContent ?? '').replace(/\s+/g, ' ').trim(),
      })).filter((entry) => entry.title);
      headings = entries.map((entry) => entry.element);
      trails = headingTrails(entries, options.depth);
      current = -2;
    }
    // Headings are in document order. Read only the bounds needed for this search.
    const top = node.getBoundingClientRect().top;
    let start = 0;
    let end = headings.length;
    while (start < end) {
      const middle = (start + end) >>> 1;
      if (headings[middle].getBoundingClientRect().bottom <= top + 1) start = middle + 1;
      else end = middle;
    }
    const next = start - 1;
    if (current !== next) {
      current = next;
      options.report(options.owner, trails[current]);
    }
  }

  function schedule() {
    if (options.enabled && !frame) frame = requestAnimationFrame(paint);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    node.removeEventListener('scroll', schedule);
    node.removeEventListener('load', schedule, true);
    observer?.disconnect();
    observer = undefined;
  }

  function update(next: Options) {
    const wasEnabled = options.enabled;
    options = next;
    if (!next.enabled) {
      if (wasEnabled) {
        stop();
        headings = [];
        trails = [];
        options.report(options.owner);
      }
      return;
    }
    if (!observer) {
      observer = new ResizeObserver(schedule);
      observer.observe(node);
      node.addEventListener('scroll', schedule, { passive: true });
      node.addEventListener('load', schedule, true);
    }
    rebuild = true;
    schedule();
  }

  update(initial);
  return {
    update,
    destroy() {
      stop();
      if (options.enabled) options.report(options.owner);
    },
  };
}
