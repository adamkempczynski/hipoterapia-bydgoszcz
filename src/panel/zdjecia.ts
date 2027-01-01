// Przygotowanie zdjęć w przeglądarce, zanim trafią na stronę: zmniejszenie i zapis od nowa.
// Zapis od nowa usuwa też dane ukryte w pliku, np. miejsce zrobienia zdjęcia.

import { BladPanelu } from './konto';

const NAJDLUZSZY_BOK = 1600;
const JAKOSC = 0.82;

async function wczytajObraz(plik: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(plik, { imageOrientation: 'from-image' });
  } catch {
    const obraz = new Image();
    obraz.src = URL.createObjectURL(plik);
    try {
      await obraz.decode();
      return obraz;
    } finally {
      URL.revokeObjectURL(obraz.src);
    }
  }
}

export async function przygotujZdjecie(plik: File): Promise<Blob> {
  let obraz;
  try {
    obraz = await wczytajObraz(plik);
  } catch {
    throw new BladPanelu(
      /\.hei[cf]$/i.test(plik.name)
        ? `Zdjęcia „${plik.name}” nie da się tu otworzyć (format HEIC z iPhone'a). Wyślij je sobie e-mailem z telefonu albo zapisz jako JPG i dodaj jeszcze raz.`
        : `Pliku „${plik.name}” nie da się otworzyć jako zdjęcia. Wybierz plik JPG lub PNG.`,
    );
  }
  const szer = 'naturalWidth' in obraz ? obraz.naturalWidth : obraz.width;
  const wys = 'naturalHeight' in obraz ? obraz.naturalHeight : obraz.height;
  const skala = Math.min(1, NAJDLUZSZY_BOK / Math.max(szer, wys));
  const plotno = document.createElement('canvas');
  plotno.width = Math.round(szer * skala);
  plotno.height = Math.round(wys * skala);
  const rysuj = plotno.getContext('2d')!;
  rysuj.imageSmoothingQuality = 'high';
  rysuj.fillStyle = '#fff'; // tło dla przezroczystych grafik
  rysuj.fillRect(0, 0, plotno.width, plotno.height);
  rysuj.drawImage(obraz, 0, 0, plotno.width, plotno.height);
  if ('close' in obraz) obraz.close();

  const zapisz = (typ: string) => new Promise<Blob | null>((ok) => plotno.toBlob(ok, typ, JAKOSC));
  // Safari nie zapisuje WebP i zwraca wtedy PNG - w takim razie bierzemy JPG
  let wynik = await zapisz('image/webp');
  if (wynik?.type !== 'image/webp') wynik = await zapisz('image/jpeg');
  if (!wynik) throw new BladPanelu(`Nie udało się przygotować zdjęcia „${plik.name}”.`);
  return wynik;
}

/** Nazwa zależna od zawartości: to samo zdjęcie nie powtórzy się, a inne nigdy go nie nadpisze. */
export async function nazwaZdjecia(blob: Blob): Promise<string> {
  const skrot = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const szesnastkowo = [...new Uint8Array(skrot)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${szesnastkowo.slice(0, 12)}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
}
