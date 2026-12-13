import { jumpToFootnote } from './markdown-markup.ts';

const selector = '.footnote-ref > a[href^="#fn"]';
let previewSequence = 0;

function anchorAt(target: EventTarget | null): HTMLAnchorElement | null {
  return target instanceof Element ? target.closest<HTMLAnchorElement>(selector) : null;
}

function footnoteFor(root: HTMLElement, link: HTMLAnchorElement) {
  const match = /^#fn(\d+)$/.exec(link.getAttribute('href') ?? '');
  return match ? root.querySelector<HTMLElement>('#fn' + match[1] + '.footnote-item') : null;
}

const previewTags = new Set(['p', 'br', 'em', 'strong', 's', 'code', 'pre', 'ul', 'ol', 'li', 'blockquote']);

function fillNote(destination: HTMLElement, note: HTMLElement) {
  const doc = destination.ownerDocument;
  let remaining = 1600;
  function append(source: Node, target: Node, depth: number) {
    if (remaining <= 0 || depth > 16) return;
    if (source.nodeType === Node.TEXT_NODE) {
      const value = source.textContent ?? '';
      target.appendChild(doc.createTextNode(value.length > remaining ? value.slice(0, remaining) + '…' : value));
      remaining -= value.length;
      return;
    }
    if (!(source instanceof Element) || source.matches('.footnote-backref, [hidden], [aria-hidden="true"]')) return;
    if (source.matches('.katex')) {
      append(doc.createTextNode(source.querySelector('annotation')?.textContent ?? ''), target, depth + 1);
      return;
    }
    if (source.localName === 'img') {
      append(doc.createTextNode(source.getAttribute('alt') ?? ''), target, depth + 1);
      return;
    }
    // Only copy text and a few inert formatting tags. Never duplicate links,
    // media, renderer output, attributes, or IDs into the floating preview.
    const child = previewTags.has(source.localName) ? doc.createElement(source.localName) : target;
    if (child !== target) target.appendChild(child);
    for (const sub of source.childNodes) append(sub, child, depth + 1);
  }
  for (const child of note.childNodes) append(child, destination, 0);
}

export function attachFootnotePreviews(root: HTMLElement) {
  const doc = root.ownerDocument;
  let active: { link: HTMLAnchorElement; chip: HTMLElement; touch: boolean; describedBy: string | null } | undefined;
  let touchLink: HTMLAnchorElement | null = null;
  let closeTimer: number | undefined;

  function cancelClose() { window.clearTimeout(closeTimer); }
  function close() {
    cancelClose();
    if (!active) return;
    const { link, chip, describedBy } = active;
    if (describedBy === null) link.removeAttribute('aria-describedby');
    else link.setAttribute('aria-describedby', describedBy);
    chip.remove();
    active = undefined;
  }

  function position() {
    if (!active) return;
    const { link, chip } = active;
    const rect = link.getBoundingClientRect();
    const area = root.getBoundingClientRect();
    if (!root.contains(link) || rect.bottom < area.top || rect.top > area.bottom) { close(); return; }
    const gap = 8;
    const viewportWidth = doc.documentElement.clientWidth;
    const viewportHeight = doc.documentElement.clientHeight;
    const box = chip.getBoundingClientRect();
    const below = rect.bottom + gap + box.height <= viewportHeight - gap;
    const top = below ? rect.bottom + gap : rect.top - gap - box.height;
    chip.style.left = Math.max(gap, Math.min(rect.left, viewportWidth - gap - box.width)) + 'px';
    chip.style.top = Math.max(gap, Math.min(top, viewportHeight - gap - box.height)) + 'px';
  }

  function scheduleClose() {
    if (active && !active.touch) {
      cancelClose();
      closeTimer = window.setTimeout(close, 160);
    }
  }

  function show(link: HTMLAnchorElement, touch: boolean) {
    cancelClose();
    if (active?.link === link && active.touch === touch) return;
    if (active?.touch && !touch) return;
    const note = footnoteFor(root, link);
    if (!note) return;
    close();
    const chip = doc.createElement('div');
    chip.id = 'yomu-footnote-preview-' + ++previewSequence;
    chip.className = 'footnote-preview-chip';
    chip.setAttribute('role', touch ? 'region' : 'tooltip');
    if (touch) chip.setAttribute('aria-label', '脚注');
    const body = doc.createElement('div');
    body.className = 'footnote-preview-body';
    fillNote(body, note);
    chip.append(body);
    if (touch) {
      const go = doc.createElement('button');
      go.type = 'button';
      go.className = 'footnote-preview-jump';
      go.textContent = '脚注へ移動';
      go.onclick = () => { close(); jumpToFootnote(root, link); };
      chip.append(go);
    }
    chip.addEventListener('pointerenter', cancelClose);
    chip.addEventListener('pointerleave', scheduleClose);
    const describedBy = link.getAttribute('aria-describedby');
    link.setAttribute('aria-describedby', [describedBy, chip.id].filter(Boolean).join(' '));
    active = { link, chip, touch, describedBy };
    doc.body.append(chip);
    position();
  }

  function handleClick(event: MouseEvent, link: HTMLAnchorElement) {
    if (!link.matches(selector) || !footnoteFor(root, link)) { touchLink = null; return false; }
    const pointerType = 'pointerType' in event ? (event as PointerEvent).pointerType : '';
    const touch = pointerType === 'touch' || pointerType === 'pen' || touchLink === link;
    touchLink = null;
    if (!touch) { close(); return false; }
    if (active?.link === link && active.touch) close();
    else show(link, true);
    return true;
  }

  function over(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    const link = anchorAt(event.target);
    if (link) show(link, false);
  }
  function out(event: PointerEvent) {
    if (event.pointerType === 'mouse' && active?.link === anchorAt(event.target) &&
        active.link !== anchorAt(event.relatedTarget)) scheduleClose();
  }
  function down(event: PointerEvent) {
    const link = anchorAt(event.target);
    touchLink = event.pointerType === 'touch' || event.pointerType === 'pen' ? link : null;
    if (!active || !(event.target instanceof Node)) return;
    if (active.chip.contains(event.target) || active.link.contains(event.target)) return;
    close();
    if (link && !root.contains(link)) touchLink = null;
  }
  function focus(event: FocusEvent) {
    const link = anchorAt(event.target);
    if (link?.matches(':focus-visible')) show(link, false);
  }
  function blur(event: FocusEvent) {
    if (active?.link === anchorAt(event.target)) scheduleClose();
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !active) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  root.addEventListener('pointerover', over);
  root.addEventListener('pointerout', out);
  root.addEventListener('focusin', focus);
  root.addEventListener('focusout', blur);
  root.addEventListener('scroll', position, true);
  doc.addEventListener('pointerdown', down, true);
  doc.addEventListener('keydown', escape, true);
  window.addEventListener('resize', position);
  return { close, handleClick, destroy() {
    close();
    root.removeEventListener('pointerover', over);
    root.removeEventListener('pointerout', out);
    root.removeEventListener('focusin', focus);
    root.removeEventListener('focusout', blur);
    root.removeEventListener('scroll', position, true);
    doc.removeEventListener('pointerdown', down, true);
    doc.removeEventListener('keydown', escape, true);
    window.removeEventListener('resize', position);
  }};
}
