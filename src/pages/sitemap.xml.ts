import type { APIRoute } from 'astro';
import { SUPPORTED_LANGUAGES, getLocalizedPath } from '../data/languages.mjs';

// Add new localized pages here.
const PAGES = ['', '/impressum', '/legal'];

export const GET: APIRoute = ({ site }) => {
  const urls = PAGES.flatMap((page) => {
    const versions = SUPPORTED_LANGUAGES.map((language) => ({
      language,
      href: new URL(getLocalizedPath(language, page), site).href,
    }));
    const alternates = versions
      .map(({ language, href }) => `<xhtml:link rel="alternate" hreflang="${language}" href="${href}"/>`)
      .join('');

    return versions.map(({ href }) => `  <url><loc>${href}</loc>${alternates}</url>`);
  });

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`,
    { headers: { 'Content-Type': 'application/xml' } }
  );
};
