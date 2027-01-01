// Zapis wpisów w repozytorium przez Netlify Git Gateway (pośrednik do API GitHuba).
// Każde zapisanie to jeden commit na main, po którym Netlify sam odświeża stronę.

import { BladPanelu, pobierz, token, uniewaznij } from './konto';

const ADRES = '/.netlify/git/github';
const GALAZ = 'main';
// Repozytorium jest publiczne, więc w historii nie zapisujemy danych osoby z panelu.
const AUTOR = { name: 'Panel strony', email: 'panel@hipoterapia.bydgoszcz.pl' };

export interface Plik { nazwa: string; sha: string }
/** sha: null usuwa plik. */
export interface Zmiana { path: string; sha: string | null }

class BladApi extends BladPanelu {
  constructor(readonly status: number) {
    super(
      status >= 500 || status === 429
        ? 'Strona chwilowo nie przyjmuje zmian. Nic nie przepadło - spróbuj ponownie za kilka minut.'
        : `Nie udało się zapisać zmian (błąd ${status}). Jeśli to się powtórzy, przekaż tę informację administratorowi strony.`,
    );
  }
}

async function api(sciezka: string, metoda = 'GET', dane?: object) {
  const odp = await pobierz(`${ADRES}/${sciezka}${metoda === 'GET' ? `?ts=${Date.now()}` : ''}`, {
    method: metoda,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: dane && JSON.stringify(dane),
  });
  if (odp.status === 401) uniewaznij();
  if (!odp.ok) throw new BladApi(odp.status);
  return odp.json();
}

/** Pliki w folderze repozytorium; pusta lista, gdy folderu nie ma. */
export async function listaPlikow(folder: string): Promise<Plik[]> {
  try {
    const { tree } = await api(`git/trees/${GALAZ}:${encodeURIComponent(folder)}`);
    return tree
      .filter((p: { type: string }) => p.type === 'blob')
      .map((p: { path: string; sha: string }) => ({ nazwa: p.path, sha: p.sha }));
  } catch (blad) {
    if (blad instanceof BladApi && blad.status === 404) return [];
    throw blad;
  }
}

export async function czytajTekst(sha: string): Promise<string> {
  const { content } = await api(`git/blobs/${sha}`);
  const bajty = Uint8Array.from(atob(content.replace(/\s/g, '')), (z) => z.charCodeAt(0));
  return new TextDecoder().decode(bajty);
}

/** Wysyła zawartość pliku i zwraca jej sha. Na stronie nic się jeszcze nie zmienia. */
export async function wyslijPlik(zawartosc: string | Blob): Promise<string> {
  if (typeof zawartosc === 'string') {
    return (await api('git/blobs', 'POST', { content: zawartosc, encoding: 'utf-8' })).sha;
  }
  const base64 = await new Promise<string>((ok, blad) => {
    const czytnik = new FileReader();
    czytnik.onload = () => ok((czytnik.result as string).split(',')[1]);
    czytnik.onerror = () => blad(new BladPanelu('Nie udało się odczytać zdjęcia.'));
    czytnik.readAsDataURL(zawartosc);
  });
  return (await api('git/blobs', 'POST', { content: base64, encoding: 'base64' })).sha;
}

/**
 * Zapisuje zmiany jednym commitem. Gdy w tym samym czasie ktoś inny zapisał coś na main,
 * nakłada zmiany na najnowszą wersję i próbuje ponownie (nigdy nie nadpisuje cudzych zmian).
 */
export async function zapiszZmiany(opis: string, zmiany: Zmiana[]) {
  for (let proba = 1; ; proba++) {
    const { commit } = await api(`branches/${GALAZ}`);
    const drzewo = await api('git/trees', 'POST', {
      base_tree: commit.commit.tree.sha,
      tree: zmiany.map(({ path, sha }) => ({ path, sha, mode: '100644', type: 'blob' })),
    });
    const nowy = await api('git/commits', 'POST', {
      message: opis,
      tree: drzewo.sha,
      parents: [commit.sha],
      author: { ...AUTOR, date: new Date().toISOString() },
    });
    try {
      await api(`git/refs/heads/${GALAZ}`, 'PATCH', { sha: nowy.sha, force: false });
      return;
    } catch (blad) {
      if (!(blad instanceof BladApi) || blad.status !== 422 || proba === 3) throw blad;
    }
  }
}
