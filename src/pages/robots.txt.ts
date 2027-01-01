import type { APIRoute } from 'astro';

// Strona testowa jest ukryta przed wyszukiwarkami, docelowa - otwarta.
export const GET: APIRoute = ({ site }) => {
  const testowa = site!.hostname.startsWith('nowa.');
  const tresc = testowa
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /panel/\n\nSitemap: ${new URL('/sitemap-index.xml', site)}\n`;
  return new Response(tresc, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
