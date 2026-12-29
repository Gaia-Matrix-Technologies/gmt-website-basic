import type { APIRoute } from 'astro';
import { SUPPORTED_LANGUAGES, getLocalizedPath } from '../data/languages.mjs';

// Add new localized pages here.
const PAGES = ['', '/impressum', '/legal'];

export const GET: APIRoute = ({ site }) => {
  const urls = PAGES.flatMap((page) =>
    SUPPORTED_LANGUAGES.map((language) => `  <url><loc>${new URL(getLocalizedPath(language, page), site).href}</loc></url>`)
  );

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } }
  );
};
