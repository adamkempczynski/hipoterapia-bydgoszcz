// Zamiana pliku aktualności (nagłówek YAML + Markdown) na pola formularza i z powrotem.

import { CORE_SCHEMA, load } from 'js-yaml';

export interface Wpis {
  title: string;
  /** RRRR-MM-DD */
  pubDate: string;
  category: string;
  description: string;
  gallery: string[];
  body: string;
  /** Pola, których panel nie pokazuje, ale musi zachować. */
  inne: Record<string, unknown>;
}

export function czytajWpis(plik: string): Wpis {
  const czesci = plik.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  // CORE_SCHEMA nie zamienia dat na obiekty Date
  const dane = (czesci ? load(czesci[1], { schema: CORE_SCHEMA }) : {}) as Record<string, unknown>;
  const { title, pubDate, category, description, gallery, ...inne } = dane;
  return {
    title: String(title ?? ''),
    pubDate: String(pubDate ?? '').slice(0, 10),
    category: String(category ?? ''),
    description: String(description ?? ''),
    gallery: Array.isArray(gallery) ? gallery.map(String) : [],
    body: (czesci ? czesci[2] : plik).trim(),
    inne,
  };
}

export function zapiszWpis(w: Wpis): string {
  // JSON jest poprawnym YAML-em, więc cudzysłowy i dwukropki w tytule niczego nie zepsują
  const pole = (nazwa: string, wartosc: unknown) => `${nazwa}: ${JSON.stringify(wartosc)}`;
  return [
    '---',
    pole('title', w.title),
    `pubDate: ${w.pubDate}`,
    ...(w.description ? [pole('description', w.description)] : []),
    ...(w.category ? [pole('category', w.category)] : []),
    ...Object.entries(w.inne).map(([nazwa, wartosc]) => pole(nazwa, wartosc)),
    ...(w.gallery.length ? ['gallery:', ...w.gallery.map((z) => `  - ${JSON.stringify(z)}`)] : []),
    '---',
    '',
    w.body,
    '',
  ].join('\n');
}

/** Małe litery bez polskich znaków - do adresów i wyszukiwania. */
export const uprosc = (tekst: string) =>
  tekst.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Nazwa pliku z tytułu, inna niż już zajęte: biwak, biwak-2027, biwak-2027-2... */
export function nowaNazwa(tytul: string, rok: string, zajete: Set<string>): string {
  const pelna = uprosc(tytul).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const baza = (pelna.length > 60 ? pelna.slice(0, 60).replace(/-[^-]*$/, '') : pelna) || 'wpis';
  if (!zajete.has(baza)) return baza;
  const zRokiem = baza.endsWith(rok) ? baza : `${baza}-${rok}`;
  if (!zajete.has(zRokiem)) return zRokiem;
  for (let n = 2; ; n++) if (!zajete.has(`${zRokiem}-${n}`)) return `${zRokiem}-${n}`;
}
