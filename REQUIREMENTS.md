# Wymagania

Co musi być zainstalowane, żeby skaner działał w pełni. Sprawdzenie jednym poleceniem:

```bash
./check_requirements.sh          # lista z ✓ / ✗ / ⚠ i poleceniami instalacji
./check_requirements.sh --quiet  # tylko braki (kod wyjścia 1, gdy brakuje czegoś wymaganego)
```

## Wymagane

| Składnik | Do czego | Fedora | Debian / Ubuntu | macOS (Homebrew) |
| :--- | :--- | :--- | :--- | :--- |
| **bash 4.4+** | `wcag_scan.sh`, testy | jest w systemie | jest w systemie | `brew install bash` (systemowy bash 3.2 jest za stary) |
| **Node.js 22+** (z npm) | silnik skanera, moduł dynamiczny | `sudo dnf install nodejs` | [nodejs.org](https://nodejs.org) lub `nvm install 22` | `brew install node` |
| **Biblioteki silnika** | axe-core, IBM Equal Access, Playwright, marked, pngjs (`engine/package.json`) | `cd engine && npm install` | jw. | jw. |
| **Chromium dla Playwright** | przeglądarka, w której działa audyt | `cd engine && npx playwright-core install chromium` | jw. (ew. `--with-deps`) | jw. |
| **jq** | biblioteka stron w `wcag_scan.sh` (`websites.json`) | `sudo dnf install jq` | `sudo apt install jq` | `brew install jq` |
| **Python 3.8+** | wysyłka raportu e-mailem (`engine/send_mail.py`, tylko biblioteka standardowa), serwer strony testowej | `sudo dnf install python3` | `sudo apt install python3` | jest w systemie / `brew install python` |

## Opcjonalne — bez nich część wyników będzie niepełna

| Składnik | Co daje | Bez niego | Instalacja |
| :--- | :--- | :--- | :--- |
| **Wtyczka WAVE** (WebAIM) | wyniki WAVE w raporcie, „wykryte przez: WAVE ✓” | raport bez wyników WAVE | kopia lokalna w `engine/vendor/wave/` — zob. [`engine/vendor/README.md`](engine/vendor/README.md); oprogramowanie zamknięte, nie wolno go dodawać do repozytorium |
| **Tesseract + język polski** | OCR: tekst w obrazach i tłach CSS (1.4.5, 1.1.1) | 1.4.5 jest „⬜ nie badane” | Fedora: `sudo dnf install tesseract tesseract-langpack-pol`; Debian/Ubuntu: `sudo apt install tesseract-ocr tesseract-ocr-pol`; macOS: `brew install tesseract tesseract-lang` |
| **zip** | wysyłka całego katalogu raportu jako ZIP | opcja „4) ZIP” w e-mailu nie zadziała | `sudo dnf install zip` / `sudo apt install zip` |
| **xdg-open** (Linux) | otwarcie raportu HTML po audycie | raport trzeba otworzyć ręcznie | `sudo dnf install xdg-utils` / `sudo apt install xdg-utils` |
| **Sesja graficzna** | `wcag_scan.sh` uruchamia audyt z oknem przeglądarki (`--headed`), moduł dynamiczny otwiera dwa okna | bez ekranu: `node engine/wcag_auditor.mjs <url>` (tryb bez okna) | — |
| **Konto pocztowe SMTP** | wysyłka raportu e-mailem | brak wysyłki | dane w `emails.json` (zostaje lokalnie), hasło przy wysyłce lub w `WCAG_SMTP_PASSWORD`; Gmail: hasło do aplikacji |

## Do testów (`tests/run_tests.sh`)

Oczekiwane wyniki (`tests/expected.json`) obejmują wszystkie silniki, więc testy wymagają **wtyczki WAVE** i **Tesseracta
z językiem polskim**. Do lintu: `cd engine && npm install` (instaluje też ESLint) i `npm run lint`.

## Sieć

Skaner otwiera badaną stronę (i przy `--consistency` do 3 podstron tej samej domeny). Silniki (axe-core, IBM Equal Access,
wtyczka WAVE, OCR) analizują stronę lokalnie, w przeglądarce i na Twoim komputerze. Raport HTML ładuje Mermaid z `Raports/assets/` (kopia lokalna), a gdy jej brak — z CDN.
