import { DEFAULT_OG_IMAGE } from '../../shared/seo';

export interface SeoHeadPayload {
  title: string;
  description: string;
  keywords?: string;
  robots?: string;
  canonicalUrl?: string;
  siteName?: string;
  ogType?: 'website' | 'product';
  ogImage?: string;
  twitterHandle?: string;
  googleVerification?: string;
  jsonLd?: Record<string, unknown>[];
}

function resolveClientOrigin(configuredSiteUrl?: string): string {
  const trimmed = (configuredSiteUrl || '').trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fallback to window.location.origin
    }
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function resolveAbsoluteClientUrl(urlOrPath: string, configuredSiteUrl?: string): string {
  const origin = resolveClientOrigin(configuredSiteUrl);
  const trimmed = (urlOrPath || '').trim();
  if (!trimmed) return `${origin}${DEFAULT_OG_IMAGE}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // relative path
  }
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  return `${origin}/${trimmed}`;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applySeoHead(payload: SeoHeadPayload): void {
  if (typeof document === 'undefined') return;

  document.title = payload.title;
  upsertMeta('name', 'description', payload.description);
  upsertMeta('name', 'keywords', payload.keywords || '');
  upsertMeta('name', 'robots', payload.robots || 'index, follow');
  upsertMeta('name', 'google-site-verification', payload.googleVerification || '');

  const canonical =
    payload.canonicalUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '');
  upsertCanonical(canonical);

  const imageAbs = resolveAbsoluteClientUrl(payload.ogImage || DEFAULT_OG_IMAGE);
  upsertMeta('property', 'og:type', payload.ogType || 'website');
  upsertMeta('property', 'og:locale', 'ar_AR');
  upsertMeta('property', 'og:site_name', payload.siteName || 'مودانا للأزياء');
  upsertMeta('property', 'og:title', payload.title);
  upsertMeta('property', 'og:description', payload.description);
  upsertMeta('property', 'og:url', canonical);
  upsertMeta('property', 'og:image', imageAbs);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:site', payload.twitterHandle || '');
  upsertMeta('name', 'twitter:title', payload.title);
  upsertMeta('name', 'twitter:description', payload.description);
  upsertMeta('name', 'twitter:image', imageAbs);

  // Sync structured data scripts cleanly without innerHTML
  document.head
    .querySelectorAll('script[type="application/ld+json"][id^="modana-"]')
    .forEach((node) => node.remove());

  if (payload.jsonLd && payload.jsonLd.length > 0) {
    payload.jsonLd.forEach((obj, idx) => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = `modana-client-jsonld-${idx}`;
      script.textContent = JSON.stringify(obj);
      document.head.appendChild(script);
    });
  }
}
