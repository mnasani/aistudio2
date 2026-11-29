import type { Request } from 'express';
import { db, getAppSettings, getSeoGlobalConfig, getSeoPages, mapProductRow } from './db.ts';
import {
  DEFAULT_OG_IMAGE,
  findSectionByPath,
  formatSeoTitle,
  getPathForSelection,
  type StorefrontMainSection,
} from '../shared/seo.ts';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonLd(data: unknown): string {
  // Prevent breaking out of <script type="application/ld+json">
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function resolveSiteOrigin(req: Request): string {
  const globalSeo = getSeoGlobalConfig();
  const candidates = [globalSeo.siteUrl, process.env.APP_URL || ''];
  for (const raw of candidates) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL
    }
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function toAbsoluteUrl(origin: string, urlOrPath: string): string {
  const trimmed = urlOrPath.trim();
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

function mapCategoryToSection(category: string): { main: StorefrontMainSection; sub: string } {
  if (category === 'نسائي' || category === 'رجالي' || category === 'أطفال') {
    return { main: 'ملابس', sub: category };
  }
  if (category === 'أحذية') return { main: 'أحذية', sub: 'الكل' };
  if (category === 'إكسسوارات') return { main: 'إكسسوارات', sub: 'الكل' };
  return { main: 'الكل', sub: 'الكل' };
}

export function injectSeoIntoHtml(html: string, req: Request): string {
  const pathname = (req.path || '/').replace(/\/+$/, '') || '/';
  const origin = resolveSiteOrigin(req);
  const globalSeo = getSeoGlobalConfig();
  const appSettings = getAppSettings();
  const pages = getSeoPages();

  let title = formatSeoTitle(globalSeo.siteName, globalSeo.titleTemplate, globalSeo.siteName);
  let description = globalSeo.defaultDescription;
  let keywords = globalSeo.defaultKeywords;
  let ogImage = toAbsoluteUrl(origin, globalSeo.defaultOgImage);
  let ogType: 'website' | 'product' = 'website';
  let robots = globalSeo.allowIndexing ? 'index, follow' : 'noindex, nofollow';
  let canonicalUrl = `${origin}${pathname === '/' ? '/' : pathname}`;
  const jsonLdObjects: Record<string, unknown>[] = [];

  if (pathname.startsWith('/admin')) {
    title = `لوحة التحكم | ${globalSeo.siteName}`;
    description = `لوحة إدارة المبيعات والمخزون لمتجر ${globalSeo.siteName}`;
    robots = 'noindex, nofollow';
  } else if (pathname.startsWith('/account')) {
    title = `حساب العميل | ${globalSeo.siteName}`;
    description = `بوابة العميل لمتابعة المشتريات والمفضلة ونقاط الولاء وبيانات الشحن في ${globalSeo.siteName}.`;
    robots = 'noindex, nofollow';
  } else if (pathname === '/track-order') {
    title = formatSeoTitle('تتبع طلبك', globalSeo.titleTemplate, globalSeo.siteName);
    description = `تابع حالة طلبك والتوصيل مباشرةً من متجر ${globalSeo.siteName} باستخدام رقم الطلب ورقم الهاتف.`;
    robots = globalSeo.allowIndexing ? 'index, follow' : 'noindex, nofollow';
  } else if (pathname.startsWith('/product/')) {
    const rawCode = decodeURIComponent(pathname.slice('/product/'.length)).trim();
    const row = db
      .prepare('SELECT * FROM products WHERE UPPER(code) = UPPER(?) LIMIT 1')
      .get(rawCode) as Record<string, unknown> | undefined;

    if (row) {
      const prod = mapProductRow(row);
      const effectivePrice =
        prod.badge === 'عرض' && prod.discountPercent > 0
          ? Number((prod.price * (1 - prod.discountPercent / 100)).toFixed(2))
          : prod.price;

      title = formatSeoTitle(`${prod.name} (${prod.category})`, globalSeo.titleTemplate, globalSeo.siteName);
      description = `اطلب ${prod.name} بلون ${prod.color} ومقاس ${prod.size} من قسم ${prod.category} في ${globalSeo.siteName} بسعر ${effectivePrice.toFixed(2)} ${appSettings.currency}.`;
      keywords = `${prod.name}, ${prod.category}, ${prod.subType}, ${prod.color}, ${globalSeo.siteName}`;
      ogType = 'product';
      ogImage = toAbsoluteUrl(origin, prod.image || globalSeo.defaultOgImage);
      canonicalUrl = `${origin}/product/${encodeURIComponent(prod.code)}`;

      const secInfo = mapCategoryToSection(prod.category);
      const secPath = getPathForSelection(secInfo.main, secInfo.sub);

      jsonLdObjects.push({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: prod.name,
        sku: prod.code,
        category: prod.category,
        color: prod.color,
        image: [ogImage],
        description,
        brand: {
          '@type': 'Brand',
          name: globalSeo.siteName,
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: appSettings.currency === '$' ? 'USD' : appSettings.currency,
          price: effectivePrice.toFixed(2),
          availability: prod.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        },
      });

      jsonLdObjects.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: globalSeo.siteName, item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: prod.category, item: `${origin}${secPath}` },
          { '@type': 'ListItem', position: 3, name: prod.name, item: canonicalUrl },
        ],
      });
    } else {
      robots = 'noindex, follow';
    }
  } else {
    const matchedDef = findSectionByPath(pathname) || findSectionByPath('/');
    const pageConfig = pages.find((p) => p.slug === matchedDef?.slug) || pages[0];
    if (pageConfig) {
      title = formatSeoTitle(pageConfig.title, globalSeo.titleTemplate, globalSeo.siteName);
      description = pageConfig.description || globalSeo.defaultDescription;
      keywords = pageConfig.keywords || globalSeo.defaultKeywords;
      ogImage = toAbsoluteUrl(origin, pageConfig.ogImage || globalSeo.defaultOgImage);
      robots = globalSeo.allowIndexing ? pageConfig.robots : 'noindex, nofollow';
      if (pageConfig.canonicalUrl.trim()) {
        canonicalUrl = toAbsoluteUrl(origin, pageConfig.canonicalUrl.trim());
      } else {
        canonicalUrl = `${origin}${pageConfig.path}`;
      }

      if (pageConfig.slug === 'home') {
        jsonLdObjects.push({
          '@context': 'https://schema.org',
          '@type': 'ClothingStore',
          name: globalSeo.siteName,
          url: `${origin}/`,
          image: ogImage,
          description,
          ...(globalSeo.organizationPhone ? { telephone: globalSeo.organizationPhone } : {}),
        });
      } else {
        jsonLdObjects.push({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: canonicalUrl,
          isPartOf: {
            '@type': 'WebSite',
            name: globalSeo.siteName,
            url: `${origin}/`,
          },
        });
        jsonLdObjects.push({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: globalSeo.siteName, item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: pageConfig.label, item: canonicalUrl },
          ],
        });
      }
    }
  }

  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    keywords ? `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />` : '',
    `<meta name="robots" content="${escapeHtmlAttr(robots)}" />`,
    globalSeo.googleVerification
      ? `<meta name="google-site-verification" content="${escapeHtmlAttr(globalSeo.googleVerification)}" />`
      : '',
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:locale" content="ar_AR" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(globalSeo.siteName)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    globalSeo.twitterHandle
      ? `<meta name="twitter:site" content="${escapeHtmlAttr(globalSeo.twitterHandle)}" />`
      : '',
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
    ...jsonLdObjects.map(
      (obj, idx) =>
        `<script type="application/ld+json" id="modana-ssr-jsonld-${idx}">${safeJsonLd(obj)}</script>`
    ),
  ]
    .filter(Boolean)
    .join('\n    ');

  // Replace existing static SEO tags inside <!-- SEO_HEAD_START --> ... <!-- SEO_HEAD_END --> if present
  const markerRegex = /<!-- SEO_HEAD_START -->[\s\S]*?<!-- SEO_HEAD_END -->/;
  if (markerRegex.test(html)) {
    return html.replace(markerRegex, `<!-- SEO_HEAD_START -->\n    ${headTags}\n    <!-- SEO_HEAD_END -->`);
  }

  // Fallback: replace <title>...</title> or inject before </head>
  const stripped = html.replace(/<title>[\s\S]*?<\/title>/i, '');
  return stripped.replace(/<\/head>/i, `    ${headTags}\n  </head>`);
}

export function generateRobotsTxt(req: Request): string {
  const origin = resolveSiteOrigin(req);
  const globalSeo = getSeoGlobalConfig();

  if (!globalSeo.allowIndexing) {
    return ['User-agent: *', 'Disallow: /', ''].join('\n');
  }

  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /account',
    'Disallow: /account/',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function generateSitemapXml(req: Request): string {
  const origin = resolveSiteOrigin(req);
  const globalSeo = getSeoGlobalConfig();
  const today = new Date().toISOString().split('T')[0];

  const urls: { loc: string; lastmod: string; changefreq: string; priority: string }[] = [];

  if (globalSeo.allowIndexing) {
    const pages = getSeoPages();
    for (const p of pages) {
      if (p.robots.includes('noindex')) continue;
      const loc = p.canonicalUrl.trim() ? toAbsoluteUrl(origin, p.canonicalUrl.trim()) : `${origin}${p.path}`;
      const lastmod = p.updatedAt ? p.updatedAt.slice(0, 10) : today;
      urls.push({
        loc,
        lastmod,
        changefreq: p.slug === 'home' || p.slug === 'offers' ? 'daily' : 'weekly',
        priority: p.slug === 'home' ? '1.0' : '0.8',
      });
    }

    const products = db
      .prepare('SELECT code, created_at FROM products WHERE stock > 0 ORDER BY id DESC')
      .all() as { code: string; created_at?: string }[];

    for (const prod of products) {
      urls.push({
        loc: `${origin}/product/${encodeURIComponent(prod.code)}`,
        lastmod: prod.created_at ? String(prod.created_at).slice(0, 10) : today,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }
  }

  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
