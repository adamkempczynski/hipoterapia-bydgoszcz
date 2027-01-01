// Sprawdza stronę po przełączeniu domeny:   npm run sprawdz-domene
// Stronę testową, przed przełączeniem:      npm run sprawdz-domene -- nowa
import { Resolver } from 'node:dns/promises';
import { readFileSync } from 'node:fs';

const DOMENA = 'hipoterapia.bydgoszcz.pl';
const STARY_SERWER = '195.78.66.141'; // cyber_Folks: poczta i stara strona
const NETLIFY = '75.2.60.5';
const testowa = process.argv[2] === 'nowa';
const adres = `https://${testowa ? 'nowa.' : ''}${DOMENA}`;

let bledow = 0;
function wynik(nazwa, dobrze, szczegoly = '') {
  if (!dobrze) bledow++;
  console.log(`${dobrze ? 'OK   ' : 'BŁĄD '} ${nazwa}${!dobrze && szczegoly ? ` - jest: ${szczegoly}` : ''}`);
}

const dns = new Resolver();
dns.setServers(['1.1.1.1', '8.8.8.8']);
const rekord = (nazwa, typ) => dns.resolve(nazwa, typ).catch(() => []);
const pobierz = (url, opcje) =>
  fetch(url, { signal: AbortSignal.timeout(20_000), ...opcje }).catch((e) => ({ status: e.cause?.code ?? e.name, headers: new Headers(), text: async () => '' }));

const json = async (odp) => JSON.parse(await odp.text().then((t) => (/^\s*[[{]/.test(t) ? t : 'null')));

console.log(`Sprawdzam ${adres}\n`);

console.log('Poczta (nie może się zmienić)');
const [mx, poczta, spf] = await Promise.all([rekord(DOMENA, 'MX'), rekord(`mail.${DOMENA}`, 'A'), rekord(DOMENA, 'TXT')]);
wynik('MX wskazuje na mail.', mx.length === 1 && mx[0].exchange === `mail.${DOMENA}`, JSON.stringify(mx));
wynik('mail. jest na cyber_Folks', poczta.join() === STARY_SERWER, poczta.join());
wynik('SPF bez zmian', spf.flat().some((t) => t.startsWith('v=spf1') && t.includes('mx') && t.includes('_spf.cyberfolks.pl')), spf.flat().join(' | '));

if (!testowa) {
  console.log('\nDomena');
  const [a, aaaa, www] = await Promise.all([rekord(DOMENA, 'A'), rekord(DOMENA, 'AAAA'), rekord(`www.${DOMENA}`, 'CNAME')]);
  wynik('główny adres wskazuje na Netlify', a.join() === NETLIFY, a.join());
  wynik('brak wpisu AAAA', aaaa.length === 0, aaaa.join());
  wynik('www wskazuje na Netlify', www.join() === 'hipoterapiabydgoszcz.netlify.app', www.join() || 'brak CNAME');

  const przekierowuje = async (z) => {
    const odp = await pobierz(`${z}/kontakt/`);
    wynik(`${z} prowadzi na ${adres}`, odp.url === `${adres}/kontakt/`, odp.url ?? odp.status);
  };
  await Promise.all([`http://${DOMENA}`, `https://www.${DOMENA}`, `https://nowa.${DOMENA}`].map(przekierowuje));
}

console.log('\nStrona');
const glowna = await pobierz(`${adres}/`);
const html = await glowna.text();
wynik('otwiera się z poprawnym certyfikatem', glowna.status === 200, glowna.status);
wynik('odpowiada Netlify', glowna.headers.get('server') === 'Netlify', glowna.headers.get('server'));
wynik('adres kanoniczny', html.includes(`<link rel="canonical" href="${adres}/">`), html.match(/rel="canonical" href="([^"]*)/)?.[1]);
const robots = await (await pobierz(`${adres}/robots.txt`)).text();
wynik(testowa ? 'robots.txt ukrywa stronę testową' : 'robots.txt wpuszcza Google', testowa ? /^Disallow: \/$/m.test(robots) : /^Allow: \/$/m.test(robots), robots.slice(0, 60));
const mapa = await (await pobierz(`${adres}/sitemap-0.xml`)).text();
wynik('mapa strony ma właściwe adresy', mapa.includes(`<loc>${adres}/</loc>`), mapa.match(/<loc>([^<]*)/)?.[1]);

console.log('\nPanel i formularz');
const [stan, ustawienia, kontakt] = await Promise.all([
  pobierz(`${adres}/panel/stan.json`), pobierz(`${adres}/.netlify/identity/settings`), pobierz(`${adres}/kontakt/`),
]);
wynik('panel widzi wpisy', (await json(stan))?.length > 0, stan.status);
wynik('logowanie działa, rejestracja zamknięta', (await json(ustawienia))?.disable_signup === true, ustawienia.status);
wynik('formularz kontaktowy jest na stronie', (await kontakt.text()).includes('value="kontakt"'), kontakt.status);

console.log('\nStare adresy');
const reguly = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .filter((w) => w.startsWith('/'))
  .map((w) => w.split(/\s+/));
const probne = reguly.map(([z, na]) => (na.includes(':splat') ? null : [z.replace('*', '_1.html'), na])).filter(Boolean);
probne.push(['/druki/sprawozdania_OPP/2022/Bilans_2022.pdf', '/uploads/druki/sprawozdania_OPP/2022/Bilans_2022.pdf']);
const zle = [];
for (let i = 0; i < probne.length; i += 8) {
  await Promise.all(probne.slice(i, i + 8).map(async ([z, na]) => {
    const odp = await pobierz(adres + z, { method: 'HEAD' });
    if (odp.status !== 200 || new URL(odp.url).pathname !== na) zle.push(`${z} -> ${odp.url ?? ''} (${odp.status})`);
  }));
}
wynik(`${probne.length} starych adresów prowadzi na właściwe strony`, zle.length === 0, `${zle.length} złych, np.\n  ${zle.slice(0, 5).join('\n  ')}`);

console.log(bledow ? `\nDo poprawy: ${bledow}` : '\nWszystko w porządku.');
process.exitCode = bledow ? 1 : 0;
