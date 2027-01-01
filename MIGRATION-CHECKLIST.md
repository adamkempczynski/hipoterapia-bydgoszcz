# Przełączenie domeny na hipoterapia.bydgoszcz.pl

Stan na 1.01.2027: wszystko przygotowane, **domena nieprzełączona**. Kod zmienia się w jednym miejscu, a zmiany w ustawieniach domeny to dwa wpisy.

## Jak jest teraz

Domenę i pocztę obsługuje cyber_Folks (ns1-3.cyberfolks.pl), nową stronę - Netlify.

| Wpis | Teraz | Po przełączeniu |
|---|---|---|
| `hipoterapia.bydgoszcz.pl` A | `195.78.66.141` | `75.2.60.5` |
| `www` | A `195.78.66.141` | CNAME `hipoterapiabydgoszcz.netlify.app` |
| `nowa` CNAME | `hipoterapiabydgoszcz.netlify.app` | bez zmian |
| MX, `mail`, `smtp`, `pop`, `ftp`, TXT (SPF, DKIM, DMARC) | cyber_Folks | **bez zmian - to poczta** |

Nie dodawać wpisu AAAA ani drugiego wpisu A dla głównego adresu - Netlify nie wystawi wtedy certyfikatu.

Hostingu w cyber_Folks nie wolno wyłączyć: zostaje na nim poczta, stara strona i jedyna kopia dokumentów z lat 2005-2011.

## Do decyzji przed przełączeniem

1. **Polityka prywatności.** W punkcie 4 jest zdanie „Dane nie są przekazywane do państw trzecich”. Wiadomości z formularza kontaktowego przechodzą przez firmę Netlify z USA, więc jest nieprawdziwe. Propozycja w zamian (do akceptacji Towarzystwa):

   > Strona internetowa i formularz kontaktowy działają na serwerach firmy Netlify, Inc. z siedzibą w USA. Dane wpisane w formularzu mogą być przekazywane do USA. Netlify uczestniczy w programie Ramy ochrony danych UE-USA (EU-U.S. Data Privacy Framework). Poza tym dane nie są przekazywane do państw trzecich ani organizacji międzynarodowych.

2. **Dokumenty z lat 2005-2011** (ok. 40 uchwał, protokołów i sprawozdań). Na nowej stronie ich nie ma, stare linki prowadzą do sprawozdań OPP. Jeśli mają być dostępne, trzeba je przenieść przed przełączeniem.

## Dzień wcześniej

- [ ] W cyber_Folks, w ustawieniach DNS, zmniejsz TTL wpisów `hipoterapia.bydgoszcz.pl` A i `www` A z 14400 do 300, jeśli panel na to pozwala. Dzięki temu zmiana i ewentualny powrót potrwają minuty, a nie godziny.
- [ ] `npm run sprawdz-domene -- nowa` - wszystko ma być OK.

## Przełączenie

Najlepiej wieczorem. Między krokiem 2 a 3 przeglądarki mogą przez jakiś czas ostrzegać o certyfikacie.

1. [ ] **Netlify** → projekt `hipoterapiabydgoszcz` → Domain management → „Add domain alias”: dodaj `hipoterapia.bydgoszcz.pl` (i `www.hipoterapia.bydgoszcz.pl`, jeśli nie doda się samo). Nie rób tego wcześniej niż w dniu przełączenia: bez zmiany DNS Netlify nie wystawi certyfikatu dla tych adresów.
2. [ ] **cyber_Folks** → DNS: zmień dwa wpisy z tabeli wyżej. Innych nie ruszaj.
3. [ ] **Netlify** → Domain management → HTTPS: poczekaj, aż na certyfikacie będą adresy `hipoterapia.bydgoszcz.pl`, `www` i `nowa`. Netlify próbuje sam co 10 minut, można kliknąć „Renew certificate”.
4. [ ] **Netlify** → przy `hipoterapia.bydgoszcz.pl` wybierz „Set as primary domain”. Adres `nowa` zostaw na liście.
5. [ ] **Kod:** w `astro.config.mjs` zmień `const ADRES = ADRES_TESTOWY;` na `const ADRES = ADRES_DOCELOWY;`, potem build, commit i push. Dopiero po kroku 3 - od tej chwili `nowa.` przekierowuje na główny adres.
6. [ ] `npm run sprawdz-domene` - wszystko ma być OK.
7. [ ] Wyślij próbną wiadomość z formularza i próbny e-mail na skrzynkę w domenie (jeśli jest używana).

## Po przełączeniu

- [ ] Osoba dodająca wpisy musi raz zalogować się ponownie, pod nowym adresem: https://hipoterapia.bydgoszcz.pl/panel/. Stary skrót zadziała, bo przekierowuje.
- [ ] [Google Search Console](https://search.google.com/search-console): dodaj domenę i zgłoś mapę `https://hipoterapia.bydgoszcz.pl/sitemap-index.xml`. Zmiany adresu nie zgłaszaj - domena jest ta sama.
- [ ] Po kilku dniach przywróć TTL 14400.
- [ ] Popraw adres strony w `CLAUDE.md` i `README.md`.

## Powrót do starej strony

W cyber_Folks przywróć wpisy A `195.78.66.141` dla głównego adresu i `www`. Jeśli krok 5 był już zrobiony, cofnij tę jedną linijkę i wypchnij, inaczej `nowa.` będzie prowadzić na starą stronę.

## Co jest przygotowane w kodzie

- `astro.config.mjs` - jedno miejsce z adresem. Od niego zależą adresy kanoniczne, podglądy na Facebooku, dane dla Google, mapa strony, `robots.txt` i przekierowanie z `nowa.`
- `public/_redirects` - 667 adresów starej strony prowadzi na odpowiedniki; sprawdzone silnikiem przekierowań Netlify
- `scripts/sprawdz-domene.mjs` - automatyczne sprawdzenie po przełączeniu
