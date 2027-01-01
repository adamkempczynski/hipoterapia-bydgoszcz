// Obsługa ekranów panelu: logowanie, lista wpisów, formularz, zapis.

import * as konto from './konto';
import { BladPanelu, BrakSesji } from './konto';
import { type Edytor, utworzEdytor } from './edytor';
import { czytajTekst, listaPlikow, wyslijPlik, zapiszZmiany, type Zmiana } from './repo';
import { czytajWpis, nowaNazwa, uprosc, type Wpis, zapiszWpis } from './wpis';
import { nazwaZdjecia, przygotujZdjecie } from './zdjecia';

const FOLDER_WPISOW = 'src/content/aktualnosci';
const FOLDER_ZDJEC = '/uploads/aktualnosci';
const KLUCZ_SZKICU = 'panel-szkic';
const NA_RAZ = 20;

interface Pozycja { plik: string; sha: string; tytul: string; data: string; zdjec: number; okladka?: string; czeka?: boolean }
/** Zdjęcie na stronie ma adres; dodane przed chwilą ma plik do wysłania. */
interface Zdjecie { podglad: string; adres?: string; plik?: Blob; nazwa?: string; sha?: string }
interface Otwarty { plik?: string; sha?: string; wpis: Wpis }

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const pole = (id: string) => el<HTMLInputElement>(id);
const dzis = () => new Date().toLocaleDateString('sv-SE'); // RRRR-MM-DD według zegara komputera
const pelnaData = (data: string) =>
  new Date(`${data}T12:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
const adresWpisu = (plik: string) => `/aktualnosci/wpis/${plik.replace(/\.mdx?$/, '')}/`;

// --- Ekrany, pytania, błędy ---

function pokaz(ekran: string) {
  for (const s of document.querySelectorAll<HTMLElement>('main > section')) s.hidden = s.id !== `ekran-${ekran}`;
  el('ladowanie').hidden = true;
  el('wyloguj').hidden = !konto.zalogowany();
  scrollTo(0, 0);
}

function komunikat(id: string | HTMLElement, tekst = '') {
  const p = typeof id === 'string' ? el(id) : id;
  p.textContent = tekst;
  p.hidden = !tekst;
}

function zapytaj(naglowek: string, tekst: string, tak: string): Promise<boolean> {
  const okno = el<HTMLDialogElement>('pytanie');
  okno.querySelector('h2')!.textContent = naglowek;
  okno.querySelector('p')!.textContent = tekst;
  const [przyciskTak, przyciskNie] = okno.querySelectorAll<HTMLButtonElement>('[data-odp]');
  przyciskTak.textContent = tak;
  return new Promise((odp) => {
    const koniec = (wynik: boolean) => () => {
      okno.onclose = null;
      okno.close();
      odp(wynik);
    };
    przyciskTak.onclick = koniec(true);
    przyciskNie.onclick = koniec(false);
    okno.onclose = () => odp(false); // klawisz Esc
    okno.showModal();
  });
}

const trescBledu = (blad: unknown) => {
  if (blad instanceof BladPanelu) return blad.message;
  console.error(blad);
  return 'Coś poszło nie tak. Spróbuj jeszcze raz, a jeśli to się powtórzy, przekaż to administratorowi strony.';
};

/** Wysłanie formularza logowania itp.: blokada przycisku i błąd pod polami. */
function poWyslaniu(id: string, akcja: () => Promise<unknown>) {
  const form = el<HTMLFormElement>(id);
  const blad = form.querySelector<HTMLElement>('.blad')!;
  const przycisk = form.querySelector<HTMLButtonElement>('button.glowny')!;
  form.onsubmit = async (z) => {
    z.preventDefault();
    komunikat(blad);
    przycisk.disabled = true;
    try {
      await akcja();
    } catch (e) {
      komunikat(blad, trescBledu(e));
    } finally {
      przycisk.disabled = false;
    }
  };
}

// --- Logowanie ---

let poZalogowaniu: () => void = () => void otworzListe();

function otworzLogowanie(info = '', potem: () => void = () => void otworzListe()) {
  poZalogowaniu = potem;
  komunikat(el('ekran-logowanie').querySelector<HTMLElement>('[data-info]')!, info);
  pole('haslo').value = '';
  pokaz('logowanie');
  (pole('email').value ? pole('haslo') : pole('email')).focus();
}

poWyslaniu('form-logowanie', async () => {
  await konto.zaloguj(pole('email').value, pole('haslo').value);
  pole('haslo').value = '';
  poZalogowaniu();
});

poWyslaniu('form-zapomniane', async () => {
  await konto.wyslijLinkDoHasla(pole('email-zapomniane').value);
  el('link-wyslany').hidden = false;
});

el('zapomniane').onclick = () => {
  pole('email-zapomniane').value = pole('email').value;
  el('link-wyslany').hidden = true;
  pokaz('zapomniane');
};
document.querySelector<HTMLElement>('[data-do-logowania]')!.onclick = () => otworzLogowanie('', poZalogowaniu);
document.querySelector<HTMLInputElement>('[data-pokaz-haslo]')!.onchange = (z) => {
  pole('haslo').type = (z.target as HTMLInputElement).checked ? 'text' : 'password';
};
el('wyloguj').onclick = async () => {
  if (zmienione && !(await porzucic())) return;
  konto.wyloguj();
  otworzLogowanie();
};

// --- Lista wpisów ---

let pozycje: Pozycja[] = [];
let ilePokazac = NA_RAZ;

const pobierzStan = async (): Promise<Pozycja[]> => {
  const odp = await konto.pobierz('/panel/stan.json', { cache: 'no-store' });
  return odp.ok ? odp.json() : [];
};

/** Łączy spis z opublikowanej strony ze stanem repozytorium (nowsze zapisy czekają na odświeżenie strony). */
async function wczytajPozycje(): Promise<Pozycja[]> {
  const [stan, pliki] = await Promise.all([pobierzStan(), listaPlikow(FOLDER_WPISOW)]);
  const naStronie = new Map(stan.map((p) => [p.plik, p]));
  const wynik = await Promise.all(
    pliki.filter(({ nazwa }) => /\.mdx?$/.test(nazwa)).map(async ({ nazwa, sha }) => {
      const znany = naStronie.get(nazwa);
      if (znany?.sha === sha) return znany;
      const wpis = czytajWpis(await czytajTekst(sha));
      return { plik: nazwa, sha, tytul: wpis.title, data: wpis.pubDate, zdjec: wpis.gallery.length, czeka: true };
    }),
  );
  return wynik.sort((a, b) => b.data.localeCompare(a.data));
}

async function otworzListe() {
  pokaz('');
  komunikat('ladowanie', 'Wczytuję wpisy...');
  try {
    pozycje = await wczytajPozycje();
  } catch (blad) {
    if (blad instanceof BrakSesji) return otworzLogowanie(blad.message);
    return komunikat('ladowanie', trescBledu(blad));
  }
  pole('szukaj').value = '';
  ilePokazac = NA_RAZ;
  rysujListe();
  pokaz('lista');
}

function rysujListe() {
  const slowa = uprosc(pole('szukaj').value).split(/\s+/).filter(Boolean);
  const pasujace = pozycje.filter((p) => slowa.every((s) => uprosc(`${p.tytul} ${p.data}`).includes(s)));
  el('lista').replaceChildren(
    ...pasujace.slice(0, ilePokazac).map((p) => {
      const li = document.createElement('li');
      const przycisk = document.createElement('button');
      przycisk.type = 'button';
      const obraz = document.createElement(p.okladka ? 'img' : 'span');
      if (obraz instanceof HTMLImageElement) Object.assign(obraz, { loading: 'lazy', alt: '', src: p.okladka });
      else obraz.className = 'bez';
      const opis = document.createElement('span');
      const tytul = document.createElement('b');
      tytul.textContent = p.tytul;
      const szczegoly = document.createElement('small');
      szczegoly.textContent = pelnaData(p.data) + (p.zdjec ? ` · zdjęcia: ${p.zdjec}` : '');
      if (p.czeka) {
        const czeka = document.createElement('em');
        czeka.textContent = ' · pojawi się na stronie za chwilę';
        szczegoly.append(czeka);
      }
      opis.append(tytul, szczegoly);
      przycisk.append(obraz, opis);
      przycisk.onclick = () => void otworzIstniejacy(p);
      li.append(przycisk);
      return li;
    }),
  );
  el('lista-pusta').hidden = pasujace.length > 0;
  el('wiecej').hidden = pasujace.length <= ilePokazac;
}

pole('szukaj').oninput = () => {
  ilePokazac = NA_RAZ;
  rysujListe();
};
el('wiecej').onclick = () => {
  ilePokazac += NA_RAZ * 2;
  rysujListe();
};
el('nowy').onclick = () => otworzNowy();

// --- Formularz ---

let otwarty: Otwarty;
let edytor: Edytor | undefined;
let zdjecia: Zdjecie[] = [];
let zmienione = false;
let zapisSzkicu: number | undefined;

const pustyWpis = (): Wpis => ({
  title: '', pubDate: dzis(), category: '', description: '', gallery: [], body: '', inne: {},
});

function wypelnij(o: Otwarty) {
  otwarty = o;
  const nowy = !o.plik;
  el('formularz-naglowek').textContent = nowy ? 'Nowy wpis' : 'Popraw wpis';
  el('zapisz').textContent = nowy ? 'Opublikuj na stronie' : 'Zapisz zmiany';
  el('usun').hidden = nowy;
  el('szkic').hidden = true;
  pole('tytul').value = o.wpis.title;
  pole('data').value = o.wpis.pubDate;
  pole('data').max = [dzis(), o.wpis.pubDate].sort()[1];
  for (const r of document.querySelectorAll<HTMLInputElement>('[name=kategoria]')) r.checked = r.value === o.wpis.category;
  el('pole-opis').hidden = !o.wpis.description;
  pole('opis').value = o.wpis.description;
  zdjecia = o.wpis.gallery.map((adres) => ({ podglad: adres, adres }));
  rysujZdjecia();
  edytor?.zamknij();
  edytor = utworzEdytor({
    pole: el('tresc'), pasek: el('pasek'), tresc: o.wpis.body, etykieta: 'Treść wpisu',
    poZmianie: oznaczZmiane, naZdjecia: (pliki) => void dodajZdjecia(pliki),
  });
  for (const b of el('form-wpis').querySelectorAll<HTMLElement>('.blad')) komunikat(b);
  for (const b of el('form-wpis').querySelectorAll('[aria-invalid]')) b.removeAttribute('aria-invalid');
  zmienione = false;
  pokaz('formularz');
}

function otworzNowy() {
  wypelnij({ wpis: pustyWpis() });
  el('szkic').hidden = !localStorage.getItem(KLUCZ_SZKICU);
  pole('tytul').focus({ preventScroll: true });
}

async function otworzIstniejacy(p: Pozycja) {
  pokaz('');
  komunikat('ladowanie', 'Otwieram wpis...');
  try {
    wypelnij({ plik: p.plik, sha: p.sha, wpis: czytajWpis(await czytajTekst(p.sha)) });
  } catch (blad) {
    if (blad instanceof BrakSesji) return otworzLogowanie(blad.message);
    komunikat('ladowanie', trescBledu(blad));
  }
}

const zFormularza = (): Wpis => ({
  ...otwarty.wpis,
  title: pole('tytul').value.trim(),
  pubDate: pole('data').value,
  category: document.querySelector<HTMLInputElement>('[name=kategoria]:checked')?.value ?? '',
  description: pole('opis').value.trim().replace(/\s+/g, ' '),
  body: edytor!.markdown(),
});

/** Poprawione pole przestaje być oznaczone jako błędne. */
function wyczyscBlad(element: HTMLElement) {
  const karta = element.closest<HTMLElement>('.karta')!;
  for (const e of [karta, ...karta.querySelectorAll('[aria-invalid]')]) e.removeAttribute('aria-invalid');
  for (const b of karta.querySelectorAll<HTMLElement>('.blad')) komunikat(b);
}

/** Zapamiętuje tekst nowego wpisu na tym komputerze, na wypadek zamknięcia okna. */
function oznaczZmiane() {
  zmienione = true;
  if (!edytor?.pusty() || zdjecia.length) wyczyscBlad(el('tresc'));
  if (otwarty.plik) return;
  clearTimeout(zapisSzkicu);
  zapisSzkicu = window.setTimeout(() => localStorage.setItem(KLUCZ_SZKICU, JSON.stringify(zFormularza())), 800);
}

function usunSzkic() {
  clearTimeout(zapisSzkicu);
  localStorage.removeItem(KLUCZ_SZKICU);
}

const porzucic = async () => {
  const tak = await zapytaj('Wyjść bez zapisywania?', 'To, co zostało tu wpisane, przepadnie.', 'Tak, wyjdź');
  if (tak) {
    zmienione = false;
    if (!otwarty.plik) usunSzkic();
  }
  return tak;
};

el('form-wpis').addEventListener('input', (z) => {
  const element = z.target as HTMLElement;
  if (element.closest('.tresc') || element.id === 'pliki') return; // te pola zgłaszają zmiany same
  wyczyscBlad(element);
  oznaczZmiane();
});
el('szkic-tak').onclick = () => {
  wypelnij({ wpis: { ...pustyWpis(), ...JSON.parse(localStorage.getItem(KLUCZ_SZKICU)!), gallery: [] } });
  zmienione = true;
};
el('szkic-nie').onclick = () => {
  usunSzkic();
  el('szkic').hidden = true;
};
el('wroc').onclick = async () => {
  if (!zmienione || (await porzucic())) void otworzListe();
};
addEventListener('beforeunload', (z) => {
  if (zmienione) z.preventDefault();
});

// --- Zdjęcia ---

function rysujZdjecia() {
  el('zdjecia').replaceChildren(
    ...zdjecia.map((zdjecie, i) => {
      const li = document.createElement('li');
      const obraz = document.createElement('img');
      obraz.src = zdjecie.podglad;
      obraz.alt = `Zdjęcie ${i + 1}`;
      const przyciski = document.createElement('div');
      const przycisk = (napis: string, opis: string, akcja: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = napis;
        b.setAttribute('aria-label', `${opis} (zdjęcie ${i + 1})`);
        b.title = opis;
        b.onclick = () => {
          akcja();
          oznaczZmiane();
          rysujZdjecia();
        };
        przyciski.append(b);
        return b;
      };
      const przesun = (o: number) => () => zdjecia.splice(i + o, 0, ...zdjecia.splice(i, 1));
      przycisk('←', 'Przesuń wcześniej', przesun(-1)).disabled = i === 0;
      przycisk('Usuń', 'Usuń zdjęcie', () => zdjecia.splice(i, 1)).className = 'usun-zdjecie';
      przycisk('→', 'Przesuń dalej', przesun(1)).disabled = i === zdjecia.length - 1;
      li.append(obraz, przyciski);
      if (i === 0) {
        const pierwsze = document.createElement('span');
        pierwsze.className = 'pierwsze';
        pierwsze.textContent = 'Zdjęcie główne';
        li.append(pierwsze);
      }
      return li;
    }),
  );
}

let przygotowywane: Promise<void> = Promise.resolve();

function dodajZdjecia(pliki: File[]) {
  const dlaWpisu = otwarty;
  // Kolejne porcje czekają na poprzednie, żeby nie zapełnić pamięci komputera
  przygotowywane = przygotowywane.then(async () => {
    const bledy: string[] = [];
    komunikat('zdjecia-blad');
    for (const [i, plik] of pliki.entries()) {
      komunikat('zdjecia-stan', `Przygotowuję zdjęcie ${i + 1} z ${pliki.length}...`);
      try {
        const gotowe = await przygotujZdjecie(plik);
        const nazwa = await nazwaZdjecia(gotowe);
        if (otwarty !== dlaWpisu) return;
        if (zdjecia.some((z) => z.nazwa === nazwa || z.adres?.endsWith(`/${nazwa}`))) continue; // już dodane
        zdjecia.push({ podglad: URL.createObjectURL(gotowe), plik: gotowe, nazwa });
        oznaczZmiane();
        rysujZdjecia();
      } catch (blad) {
        bledy.push(trescBledu(blad));
      }
    }
    komunikat('zdjecia-stan');
    komunikat('zdjecia-blad', bledy.join(' '));
  });
  return przygotowywane;
}

pole('pliki').onchange = () => {
  void dodajZdjecia([...pole('pliki').files!]);
  pole('pliki').value = '';
};
const wrzutnia = el('pole-zdjecia');
// Zdjęcie upuszczone obok pola nie może otworzyć się zamiast panelu
addEventListener('dragover', (z) => z.preventDefault());
addEventListener('drop', (z) => z.preventDefault());
wrzutnia.ondragover = () => wrzutnia.classList.add('przeciaganie');
wrzutnia.ondragleave = () => wrzutnia.classList.remove('przeciaganie');
wrzutnia.ondrop = (z) => {
  wrzutnia.classList.remove('przeciaganie');
  const pliki = [...(z.dataTransfer?.files ?? [])];
  if (pliki.length) void dodajZdjecia(pliki);
};

// --- Zapis ---

function sprawdz(w: Wpis): boolean {
  const bledy: Record<string, string> = {
    tytul: w.title ? '' : 'Wpisz tytuł.',
    data: !w.pubDate ? 'Wybierz datę.' : w.pubDate > pole('data').max ? 'Ta data jest z przyszłości. Wpisz dzisiejszą albo wcześniejszą.' : '',
    kategoria: w.category ? '' : 'Zaznacz jedną z możliwości.',
    tresc: edytor!.pusty() && !zdjecia.length ? 'Wpisz treść albo dodaj zdjęcie.' : '',
  };
  for (const [id, tekst] of Object.entries(bledy)) {
    komunikat(`${id}-blad`, tekst);
    if (tekst) el(id).setAttribute('aria-invalid', 'true');
    else el(id).removeAttribute('aria-invalid');
  }
  const pierwszy = Object.keys(bledy).find((id) => bledy[id]);
  if (!pierwszy) return true;
  el(pierwszy).closest('.karta')!.scrollIntoView({ block: 'center' });
  (el(pierwszy).matches('input') ? el(pierwszy) : el(pierwszy).querySelector<HTMLElement>('input, .ProseMirror'))?.focus({ preventScroll: true });
  return false;
}

function postep(tekst: string, czesc: number) {
  const okno = el<HTMLDialogElement>('zapisywanie');
  okno.querySelector('p')!.textContent = tekst;
  okno.querySelector<HTMLElement>('.postep span')!.style.width = `${Math.round(czesc * 100)}%`;
  if (!okno.open) okno.showModal();
}

const wlasneZdjecie = (adres: string, nazwa: string) => adres.startsWith(`${FOLDER_ZDJEC}/${nazwa}/`);

/** Wykonuje zapis z oknem postępu; wspólna obsługa błędów dla zapisu i usuwania. */
async function zapisuj(akcja: () => Promise<void>) {
  komunikat('zapis-blad');
  try {
    await akcja();
    zmienione = false;
  } catch (blad) {
    const wroc = () => pokaz('formularz');
    if (blad instanceof BrakSesji) otworzLogowanie('Zaloguj się ponownie, a potem zapisz wpis jeszcze raz. Nic nie przepadło.', wroc);
    else komunikat('zapis-blad', trescBledu(blad));
  } finally {
    el<HTMLDialogElement>('zapisywanie').close();
  }
}

/** Sprawdza, czy nikt inny nie zmienił wpisu, odkąd został otwarty. */
function sprawdzWersje(pliki: { nazwa: string; sha: string }[]) {
  const teraz = pliki.find((p) => p.nazwa === otwarty.plik);
  if (teraz?.sha !== otwarty.sha) {
    throw new BladPanelu('Ktoś inny zmienił lub usunął ten wpis w międzyczasie. Skopiuj swój tekst, wróć do listy i otwórz wpis jeszcze raz.');
  }
}

el('form-wpis').onsubmit = async (z) => {
  z.preventDefault();
  await przygotowywane;
  const wpis = zFormularza();
  if (!sprawdz(wpis)) return;
  const nowy = !otwarty.plik;
  const ile = zdjecia.length;
  const zgoda = await zapytaj(
    nowy ? 'Opublikować wpis?' : 'Zapisać zmiany?',
    `„${wpis.title}”, ${pelnaData(wpis.pubDate)}, ${ile ? `zdjęcia: ${ile}` : 'bez zdjęć'}. Wpis zobaczą wszyscy odwiedzający stronę.`,
    nowy ? 'Tak, opublikuj' : 'Tak, zapisz',
  );
  if (!zgoda) return;

  await zapisuj(async () => {
    const nowe = zdjecia.filter((zd) => zd.plik);
    const krokow = nowe.length + 2;
    postep('Łączę się ze stroną...', 0.5 / krokow);
    const pliki = await listaPlikow(FOLDER_WPISOW);
    if (!nowy) sprawdzWersje(pliki);
    const zajete = new Set(pliki.map((p) => p.nazwa.replace(/\.mdx?$/, '')));
    const plik = otwarty.plik ?? `${nowaNazwa(wpis.title, wpis.pubDate.slice(0, 4), zajete)}.md`;
    const nazwa = plik.replace(/\.mdx?$/, '');

    const zmiany: Zmiana[] = [];
    for (const [i, zd] of nowe.entries()) {
      postep(`Wysyłam zdjęcie ${i + 1} z ${nowe.length}...`, (i + 1) / krokow);
      zd.sha ??= await wyslijPlik(zd.plik!); // przy ponownej próbie nie wysyłamy drugi raz
      zmiany.push({ path: `public${FOLDER_ZDJEC}/${nazwa}/${zd.nazwa}`, sha: zd.sha });
    }
    wpis.gallery = zdjecia.map((zd) => zd.adres ?? `${FOLDER_ZDJEC}/${nazwa}/${zd.nazwa}`);

    // Zdjęcia usunięte z wpisu znikają też z serwera (tylko z folderu tego wpisu)
    if (otwarty.wpis.gallery.some((a) => wlasneZdjecie(a, nazwa) && !wpis.gallery.includes(a))) {
      for (const p of await listaPlikow(`public${FOLDER_ZDJEC}/${nazwa}`)) {
        if (!wpis.gallery.includes(`${FOLDER_ZDJEC}/${nazwa}/${p.nazwa}`)) {
          zmiany.push({ path: `public${FOLDER_ZDJEC}/${nazwa}/${p.nazwa}`, sha: null });
        }
      }
    }

    postep('Zapisuję wpis...', (krokow - 0.5) / krokow);
    const sha = await wyslijPlik(zapiszWpis(wpis));
    zmiany.push({ path: `${FOLDER_WPISOW}/${plik}`, sha });
    await zapiszZmiany(`Panel: ${nowy ? 'nowy wpis' : 'zmiana wpisu'} „${wpis.title}”`, zmiany);
    if (nowy) usunSzkic();
    pokazWynik(nowy ? 'Wpis zapisany' : 'Zmiany zapisane', plik, sha);
  });
};

el('usun').onclick = async () => {
  const { plik, wpis } = otwarty;
  const nazwa = plik!.replace(/\.mdx?$/, '');
  if (!(await zapytaj('Usunąć ten wpis?', `„${wpis.title}” zniknie ze strony razem ze zdjęciami dodanymi w tym panelu.`, 'Tak, usuń wpis'))) return;
  await zapisuj(async () => {
    postep('Usuwam wpis...', 0.4);
    sprawdzWersje(await listaPlikow(FOLDER_WPISOW));
    const obrazy = await listaPlikow(`public${FOLDER_ZDJEC}/${nazwa}`);
    await zapiszZmiany(`Panel: usunięcie wpisu „${wpis.title}”`, [
      { path: `${FOLDER_WPISOW}/${plik}`, sha: null },
      ...obrazy.map((p) => ({ path: `public${FOLDER_ZDJEC}/${nazwa}/${p.nazwa}`, sha: null })),
    ]);
    pokazWynik('Wpis usunięty', plik!, null);
  });
};

// --- Czekanie, aż strona się odświeży ---

let czekanie = 0;

/** sha: null oznacza, że wpis ma zniknąć ze strony. */
async function pokazWynik(naglowek: string, plik: string, sha: string | null) {
  const numer = ++czekanie;
  const pasek = el('wynik-postep').querySelector<HTMLElement>('span')!;
  const link = el<HTMLAnchorElement>('wynik-link');
  el('wynik-naglowek').textContent = naglowek;
  el('wynik-tekst').textContent =
    'Strona właśnie się odświeża. Zwykle trwa to 1-2 minuty. Możesz poczekać albo zamknąć to okno - nic nie przepadnie.';
  el('wynik-postep').hidden = false;
  link.hidden = true;
  link.href = adresWpisu(plik);
  el<HTMLDialogElement>('zapisywanie').close();
  pokaz('wynik');
  el('wynik-naglowek').focus({ preventScroll: true });

  const start = Date.now();
  while (Date.now() - start < 10 * 60_000) {
    pasek.style.width = `${Math.min(95, ((Date.now() - start) / 120_000) * 90)}%`;
    await new Promise((dalej) => setTimeout(dalej, 5000));
    if (numer !== czekanie) return;
    const stan = await pobierzStan().catch(() => undefined);
    if (!stan?.length) continue;
    if ((stan.find((p) => p.plik === plik)?.sha ?? null) === sha) {
      if (numer !== czekanie) return;
      el('wynik-postep').hidden = true;
      el('wynik-tekst').textContent = sha ? 'Gotowe! Wpis jest już widoczny na stronie.' : 'Gotowe! Wpisu nie ma już na stronie.';
      link.hidden = !sha;
      return;
    }
  }
  el('wynik-postep').hidden = true;
  el('wynik-tekst').textContent =
    'Zmiany są zapisane, ale strona odświeża się dłużej niż zwykle. Zajrzyj na nią za godzinę. Jeśli nadal nic się nie zmieni, daj znać administratorowi strony.';
}
el('wynik-lista').onclick = () => {
  czekanie++;
  void otworzListe();
};

// --- Start ---

const link = konto.linkZAdresu();
if (link) {
  history.replaceState(null, '', location.pathname); // token z linku nie zostaje w pasku adresu
  pokaz('nowe-haslo');
  poWyslaniu('form-nowe-haslo', async () => {
    await konto.ustawHaslo(link, pole('nowe-haslo').value);
    pole('nowe-haslo').value = '';
    await otworzListe();
  });
} else if (konto.zalogowany()) {
  void otworzListe();
} else {
  otworzLogowanie();
}
