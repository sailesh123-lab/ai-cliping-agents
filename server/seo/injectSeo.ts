import {
  PRODUCTION_SITE_URL,
  PUBLIC_SEO_PAGES,
  getSeoPageByPath,
  isPrivateNoindexPath,
  type SeoPageConfig,
} from '../../src/seo/pages.ts';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildJsonLd(page: SeoPageConfig, canonicalUrl: string): string {
  const blocks: unknown[] = [];

  if (page.schemaType === 'WebApplication') {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'AI Clip Studio',
      url: canonicalUrl,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'All',
      description: page.description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    });
  } else if (page.schemaType === 'Article') {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: page.h1,
      description: page.description,
      url: canonicalUrl,
      author: { '@type': 'Organization', name: 'AI Clip Studio' },
      publisher: { '@type': 'Organization', name: 'AI Clip Studio' },
    });
  } else {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': page.schemaType,
      name: page.title,
      description: page.description,
      url: canonicalUrl,
    });
  }

  if (page.faqs && page.faqs.length > 0) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: page.faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })),
    });
  }

  return blocks
    .map(
      (b) =>
        `<script type="application/ld+json">${JSON.stringify(b).replace(/</g, '\\u003c')}</script>`
    )
    .join('\n    ');
}

function buildCrawlableFallback(page: SeoPageConfig): string {
  const sectionsHtml = page.sections
    .map((s) => {
      const bullets = s.bullets?.length
        ? `<ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        : '';
      return `<section><h2>${escapeHtml(s.heading)}</h2><p>${escapeHtml(s.body)}</p>${bullets}</section>`;
    })
    .join('\n');

  const faqHtml = page.faqs?.length
    ? `<section><h2>Frequently Asked Questions</h2>${page.faqs
        .map((f) => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`)
        .join('')}</section>`
    : '';

  const navLinks = PUBLIC_SEO_PAGES.filter((p) => p.showInFooter)
    .map((p) => `<a href="${escapeHtml(p.path)}">${escapeHtml(p.navLabel || p.title)}</a>`)
    .join(' · ');

  return `<main style="max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif;line-height:1.6;">
    <header><a href="/">AI Clip Studio</a></header>
    <p>${escapeHtml(page.eyebrow)}</p>
    <h1>${escapeHtml(page.h1)}</h1>
    <p>${escapeHtml(page.subtitle)}</p>
    ${sectionsHtml}
    ${faqHtml}
    <footer><nav>${navLinks}</nav></footer>
  </main>`;
}

export function injectSeoIntoHtml(
  rawHtml: string,
  pathname: string
): { html: string; status: number } {
  const cleanPath = pathname === '/' ? '/' : pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const page = getSeoPageByPath(cleanPath);
  const privatePage = isPrivateNoindexPath(cleanPath);
  const canonicalUrl = `${PRODUCTION_SITE_URL}${cleanPath}`;

  if (!page && !privatePage) {
    return {
      status: 404,
      html: rawHtml
        .replace(
          /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="robots" content="noindex, nofollow" />`
        )
        .replace(/<title>[\s\S]*?<\/title>/i, '<title>Page Not Found — AI Clip Studio</title>'),
    };
  }

  if (privatePage) {
    const html = rawHtml
      .replace(
        /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="robots" content="noindex, nofollow" />\n    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
      )
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, '');
    return { html, status: 200 };
  }

  // Public SEO page injection
  const seo = page!;
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeCanonical = escapeHtml(canonicalUrl);
  const jsonLd = buildJsonLd(seo, canonicalUrl);
  const crawlableHtml = buildCrawlableFallback(seo);

  let html = rawHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="index, follow" />\n    <link rel="canonical" href="${safeCanonical}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />\n    <meta property="og:url" content="${safeCanonical}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, jsonLd)
    .replace('<div id="root"></div>', `<div id="root">${crawlableHtml}</div>`);

  return { html, status: 200 };
}

export function buildSitemapXml(): string {
  const urls = PUBLIC_SEO_PAGES.filter((p) => p.showInSitemap)
    .map(
      (p) =>
        `  <url>\n    <loc>${PRODUCTION_SITE_URL}${p.path}</loc>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobotsTxt(): string {
  const disallows = [
    '/api/',
    '/dashboard',
    '/agent',
    '/library',
    '/candidates',
    '/editor',
    '/exports',
    '/connections',
    '/colab',
    '/models',
    '/pipeline',
    '/subscription',
    '/admin',
    '/settings',
    '/login',
    '/signup',
  ]
    .map((p) => `Disallow: ${p}`)
    .join('\n');

  return `User-agent: *\nAllow: /\n${disallows}\n\nSitemap: ${PRODUCTION_SITE_URL}/sitemap.xml\n`;
}
