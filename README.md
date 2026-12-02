# wcag-skill

Skaner dostępności stron www według **WCAG 2.2** (poziom A, AA lub AAA), który bada gotową stronę tak jak audytor:
w prawdziwej przeglądarce, po zamknięciu banera cookies, z klawiatury i przy różnych szerokościach ekranu.
Łączy trzy silniki reguł z testami, których te silniki nie robią, i tworzy raport po polsku (Markdown + HTML ze zrzutami ekranu).

## Co sprawdza

| Warstwa | Co robi |
| :--- | :--- |
| **axe-core** | reguły WCAG 2.2 i „dobre praktyki”, komunikaty po polsku |
| **WAVE** (WebAIM) | prawdziwe wyniki wtyczki WAVE w tej samej przeglądarce — błędy, kontrast, alerty, struktura, ARIA, wskaźnik AIM |
| **IBM Equal Access** | drugi otwarty silnik reguł (m.in. zbędne role, etykieta w nazwie, przeciąganie, treść po najechaniu) |
| **Baner cookies** | wykrywa CMP (np. Didomi, OneTrust, Cookiebot), bada go osobno i zamyka przed audytem strony |
| **Symulacja czytnika ekranu** | drzewo dostępności Chrome + prawdziwe przejście klawiszem Tab: co i w jakiej kolejności usłyszy użytkownik czytnika (to symulacja, nie NVDA) |
| **Nadmiarowość i nadużycia ARIA** | `aria-label` powtarzający tekst, słowo roli w nazwie, stan wpisany w nazwę, zbędny `title`, linki „do tej samej strony”, teksty w innym języku (3.1.2) |
| **Testy zachowania** | **okna, które pojawiają się same** (ankiety, czaty) — skaner je zamyka przed testami i odnotowuje (2.2.4); **rezygnacja ze wskazania** — naciśnięcie myszy, odsunięcie kursora, puszczenie (2.5.2); **kolejność** — skoki Tab wbrew układowi strony i kolejność zmieniona przez CSS (2.4.3, 1.3.2); zasłonięty fokus (2.4.11), elementy obsługiwane tylko myszą (także React/Vue), ruch bez pauzy (2.2.2), działanie linku „przejdź do treści”, skróty jednoklawiszowe (2.1.4), blokada wklejania hasła (3.3.8), **aktywacja klawiaturą** — czy Enter/Spacja na wyzwalaczach („Kliknij, aby dowiedzieć się więcej”, rozwiń, menu) faktycznie coś pokazują, w porównaniu z kliknięciem i najechaniem myszą (2.1.1, 1.4.13); czy czytnik **dowie się o zmianie** (komunikat `aria-live`, stan ARIA, fokus — 4.1.3) i czy `aria-expanded` zgadza się z widokiem (4.1.2); **okna dialogowe** — fokus wchodzi do okna, Tab nie ucieka, Esc zamyka, fokus wraca (2.4.3, 2.1.2); **pułapka klawiatury** z próbą wyjścia Tab / Esc / Shift+Tab (2.1.2); **strzałki w widżetach** — zakładki, menu, listy (2.1.1); **błędy formularzy** — wysyłka z pustymi/błędnymi polami przy zablokowanej sieci (3.3.1, 4.1.3); **dźwięk odtwarzany automatycznie** (1.4.2); opcjonalnie **spójność z podstronami** — kolejność menu, nazwy linków, położenie pomocy (3.2.3, 3.2.4, 3.2.6); **dane kontaktowe przy Tabie** — numery telefonów, adresy e-mail i kody, które czytnik ogłosi jako sam „link, 601 110 000”: bez kontekstu albo nierozróżnialne między sobą (ten sam nagłówek i region, podział tylko wizualny — tekst wyglądający jak nagłówek) (2.4.4, 1.3.1) |
| **Testy wizualne** | widoczność fokusu (porównanie pikseli, 2.4.7), szerokość 320/640 px (1.4.10, 1.4.4), odstępy tekstu (1.4.12), kontrast pól formularzy (1.4.11), dymki (1.4.13), zmiana kontekstu przy fokusie (3.2.1), **orientacja** — telefon pionowo i poziomo (1.3.4), **tekst w obrazach** — OCR obrazów i teł CSS z porównaniem z tekstem alternatywnym, bez logotypów (1.4.5, 1.1.1) |

Na początku raportu jest sekcja **„Zgodność z WCAG 2.2 — kryterium po kryterium”**: każde kryterium wybranego poziomu
(AAA zwinięte, informacyjnie) z wynikiem i podstawą (linki do zgłoszeń):

| Wynik | Kiedy |
| :--- | :--- |
| ❌ NOK | wykryto co najmniej jeden błąd przypisany do kryterium |
| ✅ OK | kryterium jest w całości sprawdzane automatycznie, test się wykonał i nic nie znalazł |
| ⚠️ Do weryfikacji | skaner sprawdził część albo zgłosił element do oceny — resztę ocenia człowiek |
| ➖ N/D | nie dotyczy — na stronie nie ma tego rodzaju treści (wideo, pól formularzy, logowania…) |
| ⬜ Nie badane | skaner nie ma testu dla tego kryterium (albo test wyłączono) |

Mapa pokrycia (które testy dotyczą którego kryterium i czy w całości) jest w `engine/lib/conformance.mjs`.
W raporcie HTML filtr „⚠️ + ⬜” daje listę kryteriów do ręcznej weryfikacji. To wynik automatyczny — deklarację
zgodności wystawia audytor.

Wyniki silników są łączone: ten sam problem na tym samym elemencie pojawia się w raporcie raz, z polem
**„wykryte przez: axe-core ✓ · WAVE ✓ · IBM ✓”**. Problemy, które nie łamią WCAG (nadmiarowość), są w osobnej sekcji poza oceną.

## Wymagania

Pełna lista z poleceniami instalacji (Fedora, Debian/Ubuntu, macOS): [`REQUIREMENTS.md`](REQUIREMENTS.md).
Sprawdzenie jednym poleceniem: `./check_requirements.sh`.

- Linux lub macOS, `bash`, `jq`
- Node.js 22+
- Chromium dla Playwright (instalowany niżej)
- opcjonalnie: rozpakowana wtyczka WAVE — zob. [`engine/vendor/README.md`](engine/vendor/README.md)
  (nie jest częścią repozytorium; bez niej raport nie ma wyników WAVE)
- opcjonalnie: **Tesseract** z językiem polskim (OCR dla 1.4.5): `sudo dnf install tesseract tesseract-langpack-pol`
  (Debian/Ubuntu: `sudo apt install tesseract-ocr tesseract-ocr-pol`); bez niego 1.4.5 jest „nie badane”

## Instalacja

```bash
cd engine
npm install
npx playwright-core install chromium
cd ..
cp websites.example.json websites.json   # własna biblioteka stron (plik lokalny, poza repozytorium)
```

## Użycie

Tryb interaktywny (pyta o adres lub stronę z biblioteki i poziom WCAG, otwiera okno przeglądarki z WAVE):

```bash
./wcag_scan.sh
```

Każdy audyt trafia do własnego katalogu, np. `Raports/www.example.com_AA_2026-11-27_15-35-01/`:

```text
raport.html    raport do czytania i wysłania (zrzuty w środku, diagramy, spis treści)
raport.md      ten sam raport w Markdown
czytnik.txt    pełny zapis symulacji czytnika ekranu (przy krokach Tab: zmiana regionu i nagłówka — co czytnik ogłosi, a co przemilczy)
zrzuty/        zrzuty ekranu z zaznaczonymi problemami (dla wersji Markdown)
assets/        kopia Mermaid — diagramy działają bez internetu
```

Bezpośrednio, bez pytań:

```bash
node engine/wcag_auditor.mjs https://example.com --level AA --out-dir Raports/example
```

| Opcja | Znaczenie |
| :--- | :--- |
| `--level A\|AA\|AAA` | poziom WCAG (domyślnie AA) |
| `--out-dir katalog` (`-d`) | wszystkie wyniki w jednym katalogu (układ jak wyżej) |
| `-o plik.md` | zapis raportu jako pliki obok siebie: `plik.html`, `plik_zrzuty/`, `plik_czytnik.txt` |
| `--headed` | okno przeglądarki (z wtyczką WAVE do ręcznego sprawdzenia po audycie) |
| `--json plik.json` | wyniki w formacie do porównań i testów |
| `--keep-consent` | nie zamykaj banera cookies |
| `--consistency` | porównanie z 3 podstronami z menu tej samej domeny (3.2.3, 3.2.4, 3.2.6); `wcag_scan.sh` pyta o to przed audytem |
| `--no-forms` | bez testu wysyłki formularzy |
| `--no-sr`, `--no-visual`, `--no-shots`, `--no-html`, `--no-wait` | wyłączenie części testów lub wyników |
| `--timeout ms` | limit czasu ładowania strony |

Zmienne środowiskowe dla `wcag_scan.sh`: `WCAG_REPORTS_DIR` (katalog raportów, domyślnie `Raports/`),
`WCAG_WEBSITES` (biblioteka stron), `WCAG_WAVE_EXT` (katalog wtyczki WAVE), `WCAG_EMAILS` (adresaci, domyślnie `emails.json`),
`WCAG_SMTP_PASSWORD` (hasło poczty).

Pełny audyt jednej strony trwa ok. 2–2,5 minuty (z porównaniem podstron o 30–60 s dłużej).

**Bezpieczeństwo testu formularzy:** na czas wysyłki skaner przerywa każde żądanie inne niż GET, każde `fetch`/XHR
i każde przejście na inną stronę, wyłącza `sendBeacon`, a po teście przywraca wartości pól. Formularze płatności
i wyszukiwarki są pomijane, tak samo strony z aktywnym service workerem. `tests/run_tests.sh` sprawdza w logu serwera,
że żadne żądanie POST/PUT/PATCH/DELETE do niego nie dotarło.

## Wysyłka raportu e-mailem

Na końcu `wcag_scan.sh` pyta: **„Czy wysłać raport e-mailem? [t/N]”**. Po „t” wybierasz pliki
(`raport.html`, `raport.md`, `czytnik.txt` albo cały katalog jako ZIP) i adresatów z `emails.json`
(numery po przecinku, Enter = wszyscy). Wysyłka używa tylko Pythona (bez dodatkowych programów); limit załączników ok. 24 MB.

**Konfiguracja — `emails.json`:**

```json
{
  "recipients": [ { "name": "Jan Kowalski", "email": "jan.kowalski@firma.pl" } ],
  "smtp": { "host": "smtp.gmail.com", "port": 587, "security": "starttls",
            "user": "twoj.adres@gmail.com", "from": "twoj.adres@gmail.com", "from_name": "Skaner WCAG" }
}
```

- `security`: `starttls` (port 587) albo `ssl` (port 465).
- **Hasła nie wpisuj do pliku.** Skrypt pyta o nie przy wysyłce (niewidoczne) albo bierze je ze zmiennej `WCAG_SMTP_PASSWORD`.
- **Gmail:** zwykłe hasło konta nie zadziała — utwórz *hasło aplikacji*
  (Konto Google → Bezpieczeństwo → Weryfikacja dwuetapowa → Hasła aplikacji).
- Dopóki w pliku są adresy `@example.com`, skrypt niczego nie wyśle.

**Prawdziwe adresy tylko lokalnie.** `emails.json` jest w repozytorium jako przykład. Po wpisaniu własnych danych uruchom raz:

```bash
git update-index --skip-worktree emails.json
```

Od tej chwili git nie widzi Twoich zmian w tym pliku (nie ma ich w `git status`, nie trafią do commita).
Ustawienie działa w tej jednej kopii repozytorium — na innym komputerze uruchom je ponownie.
Gdy chcesz zmienić *przykład* w repozytorium (lub gdy `git pull` zgłosi konflikt z tym plikiem):
`git update-index --no-skip-worktree emails.json`, zmiana, commit, potem znów `--skip-worktree`.

## Moduł dynamicznej oceny zgodności WCAG (inspektor na żywo)

Osobny tryb do badania pojedynczych elementów — nic nie zapisuje do pliku. W `wcag_scan.sh` wybierz tryb **2**
albo uruchom bezpośrednio:

```bash
node engine/inspect.mjs https://example.com --level AA          # --dismiss-consent: zamknij baner cookies
```

Otwierają się dwa okna: badana strona i inspektor. Element wybierasz przyciskiem **„Wybierz element”**
(albo **Alt+Shift+X** w oknie strony; Esc anuluje) i kliknięciem — albo przechodzisz po stronie **Tabem**
(„Śledź fokus”). Strona działa normalnie: możesz rozwijać menu, wypełniać formularze, przechodzić na podstrony,
a panel odświeża się sam, gdy wybrany element się zmieni.

Dla wybranego elementu inspektor pokazuje:

- **co powie czytnik ekranu** (rola, nazwa, opis, stany — z drzewa dostępności Chrome) i **kontekst**: region, nagłówek
  sekcji (przy Tabie nieczytany), opis przy elemencie, a dla numerów i adresów — czy słychać tylko cyfry,
- **problemy**: axe-core na żywo dla elementu i jego wnętrza, a po **„Skanuj stronę”** także WAVE i IBM Equal Access
  (plus lista wszystkich problemów strony z przyciskiem „Pokaż” przy każdym elemencie),
- **pełny kod** (sformatowany, z opcją zwinięcia SVG i długich atrybutów, przycisk „Kopiuj”), selektor CSS i XPath,
- **klawiaturę i widoczność**: kolejność Tab, tabindex, fokus, czy element jest zasłonięty,
- **kolory i kontrast** z wymaganym progiem, **atrybuty** z rozwiązanymi odwołaniami (`aria-labelledby`, `aria-describedby`, `for`…),
- **obsługę zdarzeń** (listenery JavaScript oraz React/Vue), **style** i **drzewo** (przodkowie i dzieci — klikalne),
- **test aktywacji klawiaturą**: fokus na elemencie, Enter (i Spacja), sprawdzenie, czy coś się pojawiło (treść, `aria-expanded`,
  okno, fokus); jeśli nie — porównanie z kliknięciem i najechaniem myszą. Zasłoniętego elementu (np. przez baner cookies) nie klika,
- **pomiary na żądanie**: wskaźnik fokusu (zrzut z wymuszonym `:focus-visible` i bez — widoczność 2.4.7 i kontrast/powierzchnia
  zmiany wg 2.4.13) oraz rozmiar celu (24 px albo odstęp — 2.5.8; 44 px — 2.5.5),
- **testy dla elementu** (w karcie „Testy i pomiary”, pokazywane, gdy mają sens): okno dialogowe otwierane tym przyciskiem
  (fokus, Tab, Esc, powrót fokusu, tło), strzałki w widżecie (zakładki, menu, lista), błędy formularza (wysyłka przy
  zablokowanej sieci); przy teście aktywacji także „czy czytnik się dowie” i zgodność `aria-expanded`,
- **proponowaną poprawkę** („stan docelowy”) dla typowych błędów: `<div onclick>` → `<button>`, brak nazwy, nazwa bez widocznego
  tekstu, zbędny `aria-label` lub rola, dodatni `tabindex`, brak lub słaby fokus, za mały cel, niski kontrast.

Pozostałe zakładki:

- **Dziennik** — „co usłyszy użytkownik” na żywo, gdy klikasz i wypełniasz stronę: komunikaty regionów `aria-live`
  i alertów (z ostrzeżeniem, gdy region jest ukryty), otwarcia okien dialogowych, zmiany stanów (`aria-expanded`,
  `aria-selected`…), każdy ruch fokusu z tym, co powie czytnik, i **zgubiony fokus** (np. po zamknięciu okna lub usunięciu elementu).
- **Symulacje** — zaburzenia widzenia barw i nieostrość (emulacja Chrome), wysoki kontrast (Windows), ograniczenie ruchu,
  tryb ciemny, szerokość 640/320 px (≈ 200/400%), odstępy tekstu z WCAG 1.4.12 oraz nakładki na stronie:
  nagłówki, regiony i kolejność Tab (numery i ścieżka).
- **Skan strony** — axe + WAVE + IBM dla całej strony, z przejściem do każdego elementu, oraz **testy całej strony**:
  pułapki klawiatury, dźwięk odtwarzany automatycznie (także wpis w Dzienniku po załadowaniu strony), porównanie z podstronami,
  orientacja (telefon pionowo i poziomo), kolejność zmieniona przez CSS i tekst w obrazach (OCR). Dla wybranego elementu:
  także „rezygnacja ze wskazania” (2.5.2) i OCR obrazu; w Symulacjach — widok telefonu pionowo i poziomo.

Okna układają się obok siebie (strona po lewej, inspektor po prawej). Sprawdzenie działania bez okien: `node engine/inspect.mjs <url> --selftest "<selektor CSS>"`.

## Testy

```bash
tests/run_tests.sh             # skan strony testowej z pułapkami i porównanie z tests/expected.json
cd engine && npm run lint      # ESLint (m.in. niezdefiniowane zmienne)
```

`tests/fixture.html` zawiera po jednej pułapce na każdą regułę oraz przypadki kontrolne, które **nie** mogą zostać zgłoszone.
Każde zgłoszenie spoza `expected.json` oblewa test — tak wychodzą fałszywe alarmy. Test pilnuje też wyniku każdego kryterium w sekcji zgodności
(OK / NOK / do weryfikacji / N/D / nie badane) — żadne nie może zmienić stanu po cichu.
`UPDATE=1 tests/run_tests.sh` zapisuje bieżące wyniki jako oczekiwane (tylko po ręcznym sprawdzeniu różnic).
Testy wymagają wtyczki WAVE i programu tesseract z językiem polskim.

## Struktura

```text
wcag_scan.sh              interaktywne uruchomienie
check_requirements.sh     sprawdzenie wymagań (zob. REQUIREMENTS.md)
websites.example.json     przykładowa biblioteka stron
engine/
  wcag_auditor.mjs        przebieg audytu (CLI)
  inspect.mjs             inspektor na żywo (lib/inspector-page.js, lib/inspector-ui.html, lib/inspector-measure.mjs)
  lib/page-lib.js         kod wykonywany w badanej stronie
  lib/engines/            axe, wave, ibm — adaptery silników
  lib/merge.mjs           łączenie wyników („wykryte przez”)
  lib/rules/              reguły własne
  lib/sr-simulation.mjs   symulacja czytnika ekranu i przejście Tabem
  lib/interactive.mjs     link pomijający, skróty klawiszowe
  lib/activation.mjs      Enter/Spacja a mysz, ogłaszanie zmian, aria-expanded
  lib/dialogs.mjs         okna dialogowe;  lib/keyboard.mjs — pułapka klawiatury;  lib/widgets.mjs — strzałki w widżetach
  lib/forms.mjs           błędy formularzy (sieć zablokowana);  lib/consistency.mjs — spójność z podstronami
  lib/conformance.mjs     zgodność kryterium po kryterium (mapa pokrycia 86 kryteriów WCAG 2.2)
  lib/visual.mjs          testy wizualne
  lib/report/             raport Markdown i HTML
  vendor/                 Mermaid (MIT); miejsce na wtyczkę WAVE
tests/                    strona testowa (+ podstrony, dzwiek.wav), oczekiwane wyniki, kontrola raportu HTML
```

## Ograniczenia

- Testy automatyczne wykrywają tylko część barier — raport nie jest deklaracją zgodności.
- Badana jest jedna strona w jednym stanie (menu, okna i formularze w innych stanach trzeba sprawdzić osobno).
- Symulacja czytnika nie zastępuje testu z NVDA/VoiceOver.
- Do sprawdzenia ręcznie m.in.: multimedia (1.2.x), błyski (2.3.1), formularze w stanie błędu (3.3.1, 3.3.3).

## Licencje zależności

axe-core (MPL-2.0), accessibility-checker-engine / IBM Equal Access (Apache-2.0), Playwright (Apache-2.0),
marked (MIT), pngjs (MIT), Mermaid (MIT, kopia w `engine/vendor`). Wtyczka WAVE jest własnością WebAIM i nie jest dystrybuowana z tym repozytorium.
