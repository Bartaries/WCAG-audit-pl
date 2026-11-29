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
| **Testy zachowania** | zasłonięty fokus (2.4.11), elementy obsługiwane tylko myszą (także React/Vue), ruch bez pauzy (2.2.2), działanie linku „przejdź do treści”, skróty jednoklawiszowe (2.1.4), blokada wklejania hasła (3.3.8) |
| **Testy wizualne** | widoczność fokusu (porównanie pikseli, 2.4.7), szerokość 320/640 px (1.4.10, 1.4.4), odstępy tekstu (1.4.12), kontrast pól formularzy (1.4.11), dymki (1.4.13), zmiana kontekstu przy fokusie (3.2.1) |

Wyniki silników są łączone: ten sam problem na tym samym elemencie pojawia się w raporcie raz, z polem
**„wykryte przez: axe-core ✓ · WAVE ✓ · IBM ✓”**. Problemy, które nie łamią WCAG (nadmiarowość), są w osobnej sekcji poza oceną.

## Wymagania

- Linux lub macOS, `bash`, `jq`
- Node.js 22+
- Chromium dla Playwright (instalowany niżej)
- opcjonalnie: rozpakowana wtyczka WAVE — zob. [`engine/vendor/README.md`](engine/vendor/README.md)
  (nie jest częścią repozytorium; bez niej raport nie ma wyników WAVE)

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
czytnik.txt    pełny zapis symulacji czytnika ekranu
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
| `--no-sr`, `--no-visual`, `--no-shots`, `--no-html`, `--no-wait` | wyłączenie części testów lub wyników |
| `--timeout ms` | limit czasu ładowania strony |

Zmienne środowiskowe dla `wcag_scan.sh`: `WCAG_REPORTS_DIR` (katalog raportów, domyślnie `Raports/`),
`WCAG_WEBSITES` (biblioteka stron), `WCAG_WAVE_EXT` (katalog wtyczki WAVE).

Pełny audyt jednej strony trwa ok. 1,5–2 minut.

## Testy

```bash
tests/run_tests.sh             # skan strony testowej z pułapkami i porównanie z tests/expected.json
cd engine && npm run lint      # ESLint (m.in. niezdefiniowane zmienne)
```

`tests/fixture.html` zawiera po jednej pułapce na każdą regułę oraz przypadki kontrolne, które **nie** mogą zostać zgłoszone.
Każde zgłoszenie spoza `expected.json` oblewa test — tak wychodzą fałszywe alarmy.
`UPDATE=1 tests/run_tests.sh` zapisuje bieżące wyniki jako oczekiwane (tylko po ręcznym sprawdzeniu różnic).
Testy wymagają wtyczki WAVE.

## Struktura

```text
wcag_scan.sh              interaktywne uruchomienie
websites.example.json     przykładowa biblioteka stron
engine/
  wcag_auditor.mjs        przebieg audytu (CLI)
  lib/page-lib.js         kod wykonywany w badanej stronie
  lib/engines/            axe, wave, ibm — adaptery silników
  lib/merge.mjs           łączenie wyników („wykryte przez”)
  lib/rules/              reguły własne
  lib/sr-simulation.mjs   symulacja czytnika ekranu i przejście Tabem
  lib/interactive.mjs     link pomijający, skróty klawiszowe
  lib/visual.mjs          testy wizualne
  lib/report/             raport Markdown i HTML
  vendor/                 Mermaid (MIT); miejsce na wtyczkę WAVE
tests/                    strona testowa, oczekiwane wyniki, kontrola raportu HTML
```

## Ograniczenia

- Testy automatyczne wykrywają tylko część barier — raport nie jest deklaracją zgodności.
- Badana jest jedna strona w jednym stanie (menu, okna i formularze w innych stanach trzeba sprawdzić osobno).
- Symulacja czytnika nie zastępuje testu z NVDA/VoiceOver.
- Do sprawdzenia ręcznie m.in.: multimedia (1.2.x), błyski (2.3.1), formularze w stanie błędu (3.3.1, 3.3.3).

## Licencje zależności

axe-core (MPL-2.0), accessibility-checker-engine / IBM Equal Access (Apache-2.0), Playwright (Apache-2.0),
marked (MIT), pngjs (MIT), Mermaid (MIT, kopia w `engine/vendor`). Wtyczka WAVE jest własnością WebAIM i nie jest dystrybuowana z tym repozytorium.
