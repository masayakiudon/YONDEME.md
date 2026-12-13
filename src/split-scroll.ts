import { readDocumentPosition, restoreDocumentPosition } from './document-position.ts';

type SplitScroll = {
  enabled: boolean;
  owner?: string;
  source?: HTMLTextAreaElement;
  preview?: HTMLElement;
  leading: 'source' | 'preview';
};

export function syncSplitScroll(_node: HTMLElement, initial: SplitScroll) {
  let state: SplitScroll | undefined;
  let disconnect: (() => void) | undefined;

  function update(next: SplitScroll) {
    if (state?.enabled === next.enabled && state.owner === next.owner &&
        state.source === next.source && state.preview === next.preview && state.leading === next.leading) return;
    disconnect?.();
    state = next;
    const { source, preview } = next;
    if (!next.enabled || !source || !preview) return;

    let frame = 0;
    let driver: HTMLElement | undefined;
    const top = new Map<HTMLElement, number>([[source, source.scrollTop], [preview, preview.scrollTop]]);
    function follow(from: HTMLElement) {
      driver = from;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!driver) return;
        const target = driver === source ? preview! : source!;
        restoreDocumentPosition(target, readDocumentPosition(driver));
        // The scroll event is delivered asynchronously, including at clamped
        // boundaries. Record the actual offset so it cannot drive an echo.
        top.set(target, target.scrollTop);
      });
    }
    function scrolled(pane: HTMLElement) {
      const y = pane.scrollTop;
      if (y === top.get(pane)) return;
      top.set(pane, y);
      follow(pane);
    }
    const sourceScroll = () => scrolled(source);
    const previewScroll = () => scrolled(preview);
    source.addEventListener('scroll', sourceScroll, { passive: true });
    preview.addEventListener('scroll', previewScroll, { passive: true });
    // The pane that was visible in single view leads when comparison opens.
    follow(next.leading === 'source' ? source : preview);
    disconnect = () => {
      cancelAnimationFrame(frame);
      source.removeEventListener('scroll', sourceScroll);
      preview.removeEventListener('scroll', previewScroll);
    };
  }

  update(initial);
  return { update, destroy: () => disconnect?.() };
}
