// Logowanie do panelu przez Netlify Identity (te same konta, których używa /admin/).

const ADRES = '/.netlify/identity';
const KLUCZ = 'panel-sesja';

/** Błąd z komunikatem, który można pokazać osobie korzystającej z panelu. */
export class BladPanelu extends Error {}
/** Sesja wygasła albo jej nie ma - trzeba się zalogować. */
export class BrakSesji extends BladPanelu {}

interface Sesja {
  access_token: string;
  refresh_token: string;
  wygasa: number;
}

let odswiezanie: Promise<string> | undefined;

function sesja(): Sesja | undefined {
  try {
    return JSON.parse(localStorage.getItem(KLUCZ) ?? '') as Sesja;
  } catch {
    return undefined;
  }
}

function zapiszSesje(t: { access_token: string; refresh_token: string; expires_in: number }) {
  const nowa: Sesja = {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    wygasa: Date.now() + t.expires_in * 1000,
  };
  localStorage.setItem(KLUCZ, JSON.stringify(nowa));
}

/** fetch, który brak internetu zgłasza po polsku. */
export async function pobierz(adres: string, opcje?: RequestInit): Promise<Response> {
  try {
    return await fetch(adres, opcje);
  } catch {
    throw new BladPanelu('Brak połączenia z internetem. Sprawdź połączenie i spróbuj jeszcze raz.');
  }
}

const wyslij = (sciezka: string, dane: object, token?: string, metoda = 'POST') =>
  pobierz(ADRES + sciezka, {
    method: metoda,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(dane),
  });

const pobierzToken = (dane: Record<string, string>) =>
  pobierz(`${ADRES}/token`, { method: 'POST', body: new URLSearchParams(dane) });

export const zalogowany = () => Boolean(sesja());

export function wyloguj() {
  const s = sesja();
  localStorage.removeItem(KLUCZ);
  if (s) void wyslij('/logout', {}, s.access_token).catch(() => {});
}

export async function zaloguj(email: string, haslo: string) {
  const odp = await pobierzToken({ grant_type: 'password', username: email.trim(), password: haslo });
  if (odp.status >= 500) throw new BladPanelu('Logowanie chwilowo nie działa. Spróbuj ponownie za kilka minut.');
  if (!odp.ok) {
    const opis = JSON.stringify(await odp.json().catch(() => ''));
    throw new BladPanelu(
      /not confirmed/i.test(opis)
        ? 'To konto nie jest jeszcze potwierdzone. Otwórz e-mail z zaproszeniem i kliknij link.'
        : 'Nieprawidłowy adres e-mail albo hasło. Sprawdź, czy nie jest włączony Caps Lock.',
    );
  }
  zapiszSesje(await odp.json());
}

/** Ważny token dostępu; w razie potrzeby odnawia sesję. */
export async function token(): Promise<string> {
  const s = sesja();
  if (!s) throw new BrakSesji('Zaloguj się, żeby kontynuować.');
  if (s.wygasa - Date.now() > 60_000) return s.access_token;
  odswiezanie ??= (async () => {
    const odp = await pobierzToken({ grant_type: 'refresh_token', refresh_token: s.refresh_token });
    if (odp.status >= 500) throw new BladPanelu('Strona chwilowo nie odpowiada. Spróbuj ponownie za kilka minut.');
    if (!odp.ok) {
      localStorage.removeItem(KLUCZ);
      throw new BrakSesji('Minęło dużo czasu od logowania. Zaloguj się jeszcze raz.');
    }
    const t = await odp.json();
    zapiszSesje(t);
    return t.access_token as string;
  })().finally(() => (odswiezanie = undefined));
  return odswiezanie;
}

/** Serwer odrzucił token (np. konto usunięto) - wymuszamy ponowne logowanie. */
export function uniewaznij(): never {
  localStorage.removeItem(KLUCZ);
  throw new BrakSesji('Zaloguj się jeszcze raz, żeby kontynuować.');
}

export async function wyslijLinkDoHasla(email: string) {
  const odp = await wyslij('/recover', { email: email.trim() });
  if (odp.status === 404) throw new BladPanelu('Nie ma konta z takim adresem e-mail. Sprawdź, czy nie ma w nim literówki.');
  if (!odp.ok) throw new BladPanelu('Nie udało się wysłać wiadomości. Link można wysłać raz na 15 minut - spróbuj później.');
}

export type Link = { rodzaj: 'zaproszenie' | 'haslo'; token: string };

/** Token z linku w e-mailu: #invite_token=... albo #recovery_token=... */
export function linkZAdresu(): Link | undefined {
  const dane = new URLSearchParams(location.hash.slice(1));
  const zaproszenie = dane.get('invite_token');
  const haslo = dane.get('recovery_token');
  if (zaproszenie) return { rodzaj: 'zaproszenie', token: zaproszenie };
  if (haslo) return { rodzaj: 'haslo', token: haslo };
}

export async function ustawHaslo(link: Link, haslo: string) {
  if (link.rodzaj === 'zaproszenie') {
    const odp = await wyslij('/verify', { type: 'signup', token: link.token, password: haslo });
    if (!odp.ok) throw new BladPanelu('To zaproszenie jest już nieważne albo zostało użyte. Poproś o nowe.');
    return zapiszSesje(await odp.json());
  }
  // Link do zmiany hasła działa raz, dlatego zalogowaną nim sesję zapamiętujemy od razu:
  // gdy serwer odrzuci hasło, można wpisać inne bez proszenia o nowy link.
  if (link.token) {
    const odp = await wyslij('/verify', { type: 'recovery', token: link.token });
    if (!odp.ok) throw new BladPanelu('Ten link jest już nieważny albo został użyty. Poproś o nowy, klikając „Nie pamiętam hasła”.');
    zapiszSesje(await odp.json());
    link.token = '';
  }
  const odp = await wyslij('/user', { password: haslo }, await token(), 'PUT');
  if (!odp.ok) throw new BladPanelu('Nie udało się zapisać hasła. Spróbuj wpisać inne, dłuższe.');
}
