// Spis wpisów widocznych na opublikowanej stronie. Panel czyta z niego listę
// i po sha pliku poznaje, czy świeżo zapisany wpis jest już na stronie.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { APIRoute } from 'astro';
import { okladka, pobierzWpisy } from '../../lib/aktualnosci';

const FOLDER = 'src/content/aktualnosci';

/** Ten sam skrót, którym git oznacza zawartość pliku. */
function sha(sciezka: string) {
  const dane = readFileSync(sciezka);
  return createHash('sha1').update(`blob ${dane.length}\0`).update(dane).digest('hex');
}

export const GET: APIRoute = async () => {
  const wpisy = (await pobierzWpisy()).map((wpis) => ({
    plik: wpis.id,
    sha: sha(`${FOLDER}/${wpis.id}`),
    tytul: wpis.data.title,
    data: wpis.data.pubDate.toISOString().slice(0, 10),
    zdjec: wpis.data.gallery?.length ?? 0,
    okladka: okladka(wpis),
  }));
  return new Response(JSON.stringify(wpisy), { headers: { 'Content-Type': 'application/json' } });
};
