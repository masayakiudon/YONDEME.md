const extension = /\.(?:md|markdown|txt|json|csv|tsv)$/i;

export type PreviewLink =
  | { kind: 'external'; url: string }
  | { kind: 'anchor'; fragment: string }
  | { kind: 'document'; parts: string[]; fragment?: string }
  | { kind: 'blocked' };

export function classifyPreviewLink(href: string): PreviewLink {
  if (/^(https?:|mailto:)/i.test(href)) {
    try {
      const url = new URL(href);
      return (url.protocol === 'mailto:' || (url.hostname && !url.username && !url.password))
        ? { kind: 'external', url: url.href } : { kind: 'blocked' };
    } catch { return { kind: 'blocked' }; }
  }
  if (href.startsWith('//') || href.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(href)) return { kind: 'blocked' };
  const hash = href.indexOf('#');
  let path = hash < 0 ? href : href.slice(0, hash);
  let fragment: string | undefined;
  try {
    if (hash >= 0) fragment = decodeURIComponent(href.slice(hash + 1));
    if (!path && fragment !== undefined) return { kind: 'anchor', fragment };
    path = path.split('?', 1)[0];
    const parts = path.split('/').map(decodeURIComponent).filter(part => part !== '.');
    if (!parts.length || parts.length > 128 || parts.some(part => !part || /[\\/:\u0000-\u001f\u007f]/u.test(part)) ||
      !extension.test(parts.at(-1) ?? '')) return { kind: 'blocked' };
    return { kind: 'document', parts, fragment };
  } catch {
    return { kind: 'blocked' };
  }
}

export function nativeLinkPath(base: string, parts: string[]) {
  if (base.startsWith('file://')) {
    const url = new URL(base);
    url.hash = '';
    url.search = '';
    return new URL(parts.map(encodeURIComponent).join('/'), url).href;
  }
  const separator = base.includes('\\') ? '\\' : '/';
  const baseParts = base.split(separator);
  baseParts.pop();
  for (const part of parts) {
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join(separator);
}

export function headingForFragment(root: HTMLElement, fragment: string) {
  const used = new Set<string>();
  for (const heading of root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')) {
    const base = (heading.textContent ?? '').trim().toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, '').replace(/\s/g, '-');
    let slug = base;
    for (let suffix = 1; used.has(slug); suffix++) slug = base + '-' + suffix;
    used.add(slug);
    if (fragment === slug || (heading.id && heading.id === fragment)) return heading;
  }
}
