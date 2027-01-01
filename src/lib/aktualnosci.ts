import { getCollection, type CollectionEntry } from 'astro:content';

export type Wpis = CollectionEntry<'aktualnosci'>;

/** Wszystkie wpisy, od najnowszego. */
export async function pobierzWpisy(): Promise<Wpis[]> {
  const wpisy = await getCollection('aktualnosci');
  return wpisy.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export const adresWpisu = (wpis: Wpis) => `/aktualnosci/wpis/${wpis.slug}/`;

export const rokWpisu = (wpis: Wpis) => wpis.data.pubDate.getUTCFullYear();

export const dataWpisu = (wpis: Wpis) =>
  wpis.data.pubDate.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Zdjęcie pokazywane na listach: wskazane w polu image albo pierwsze z galerii. */
export const okladka = (wpis: Wpis): string | undefined => wpis.data.image || wpis.data.gallery?.[0];

/** Liczebnik z rzeczownikiem, np. odmiana(22, 'wpis', 'wpisy', 'wpisów') = "22 wpisy". */
export function odmiana(n: number, jeden: string, kilka: string, wiele: string): string {
  const ost = n % 10;
  const dwie = n % 100;
  const forma = n === 1 ? jeden : ost >= 2 && ost <= 4 && !(dwie >= 12 && dwie <= 14) ? kilka : wiele;
  return `${n} ${forma}`;
}

/** Treść wpisu bez znaczników Markdown, śródtytułów i nadmiarowych odstępów. */
function czystyTekst(markdown = ''): string {
  return markdown
    .replace(/^#{1,6} .*$/gm, ' ')
    .replace(/^-{3,}$/gm, ' ')
    .replace(/^\s*(?:[-*+]|\d+\.) +/gm, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/\*+|^> ?/gm, '')
    .replace(/\\(?=[^\w\s]|\n)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Krótki tekst na listy: opis wpisu, a gdy go nie ma - początek treści. */
export function zajawka(wpis: Wpis, dlugosc = 200): string {
  if (wpis.data.description) return wpis.data.description;
  const tekst = czystyTekst(wpis.body);
  if (tekst.length <= dlugosc) return tekst;
  return tekst.slice(0, tekst.lastIndexOf(' ', dlugosc)).replace(/[\s,.;:–-]+$/, '') + '…';
}

/** Opis do pokazania nad treścią; pusty, gdy tylko powtarza to, co i tak jest w treści. */
export function opisNadTrescia(wpis: Wpis): string | undefined {
  const opis = wpis.data.description;
  if (!opis) return undefined;
  const same = (t: string) => t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  return same(czystyTekst(wpis.body)).includes(same(opis).slice(0, 50)) ? undefined : opis;
}
