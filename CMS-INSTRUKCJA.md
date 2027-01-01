# Panel aktualności - dla administratora

Instrukcja dla osoby, która tylko dodaje wpisy, jest na stronie: `/panel/instrukcja/` (można ją wydrukować).

## Dwa panele

| Adres | Dla kogo | Uwagi |
|---|---|---|
| `/panel/` | na co dzień, także dla osób bez doświadczenia | własny, prosty panel (`src/panel/`) |
| `/admin/` | zapasowy, dla administratora | Decap CMS, więcej opcji i więcej okazji do pomyłki |

Oba korzystają z tych samych kont (Netlify Identity) i zapisują w tym samym miejscu (`src/content/aktualnosci/`).

## Konta

Wszystko jest w [app.netlify.com](https://app.netlify.com/) → projekt `hipoterapiabydgoszcz` → **Identity** → **Users**.

- **Nowa osoba:** zaproś ją, podając adres e-mail. Dostanie wiadomość po angielsku z linkiem, a po kliknięciu sama ustawi hasło w panelu.
- **Zmiana hasła:** na ekranie logowania w `/panel/` kliknij „Nie pamiętam hasła” albo w Netlify otwórz konto i wybierz „Send reset password email”. Haseł nie widać i nie da się ich odczytać.
- **Odebranie dostępu:** usuń konto na tej liście.

Rejestracja jest zamknięta - konto można założyć tylko z zaproszenia.

## Co robi panel

- Jedno zapisanie to jeden commit na `main` z autorem „Panel strony”. Netlify sam odświeża stronę po 1-2 minutach.
- Zdjęcia są zmniejszane w przeglądarce do 1600 px, a dane ukryte (np. miejsce zrobienia) usuwane. Trafiają do `public/uploads/aktualnosci/<nazwa-wpisu>/`.
- Wpis z co najmniej 2 zdjęciami sam pojawia się w Galerii.
- Usunięty wpis lub zdjęcie znika ze strony, ale zostaje w historii repozytorium, które jest publiczne. Gdy ktoś wycofa zgodę na zdjęcie, trzeba je usunąć także z historii.
- Przed pracą na komputerze zrób `git pull`, bo na `main` mogą być nowe wpisy z panelu.

## Gdy coś nie działa

- **Wpis nie pojawia się po kwadransie:** sprawdź w Netlify → Deploys, czy ostatnia publikacja nie zakończyła się błędem.
- **Logowanie działa, zapis nie:** sprawdź w Netlify → Identity → Services → Git Gateway, czy usługa jest włączona i ma ważny dostęp do GitHuba.

Git Gateway, przez który oba panele zapisują wpisy, jest przez Netlify oznaczony jako wycofywany: działa na stronach, które już go mają, ale nie jest rozwijany (stan na styczeń 2027, bez daty wyłączenia). Gdyby przestał działać, wystarczy podmienić adres i sposób autoryzacji w `src/panel/repo.ts`, np. na własną funkcję Netlify.
