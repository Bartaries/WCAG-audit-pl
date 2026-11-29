# engine/vendor

| Plik / katalog | Co to | Licencja | W repozytorium |
| :--- | :--- | :--- | :--- |
| `mermaid.min.js` | Mermaid 11.4.1 — rysowanie diagramów w raporcie HTML (kopiowany do `Raports/assets/`) | MIT (`mermaid.LICENSE`) | tak |
| `wave/` | Rozpakowana wtyczka WAVE Evaluation Tool (WebAIM) dla Chromium | zamknięta (WebAIM) | **nie** — dodaj lokalnie |

## Jak dodać wtyczkę WAVE

Skaner uruchamia wtyczkę WAVE w przeglądarce i odczytuje jej wyniki. Wtyczka nie jest częścią repozytorium,
bo jest własnością WebAIM. Bez niej skaner działa, ale raport nie zawiera wyników WAVE.

1. Zainstaluj „WAVE Evaluation Tool” z Chrome Web Store w Chrome/Chromium.
2. Na stronie `chrome://extensions` włącz „Tryb dewelopera” i odczytaj identyfikator wtyczki WAVE. Skopiuj katalog
   `<profil przeglądarki>/Extensions/<identyfikator>/<wersja>/` (np. w `~/.config/google-chrome/Default/` lub `~/.config/chromium/Default/`)
   do `engine/vendor/wave/` — tak, żeby istniał plik `engine/vendor/wave/manifest.json`.
   Zamiast kopiowania możesz wskazać katalog zmienną `WCAG_WAVE_EXT`.
3. Sprawdź: `tests/run_tests.sh`.

Skaner był testowany z WAVE 3.3.1.0. Korzysta z wnętrza wtyczki (`serviceworker.func.runWave`, `window.wave.results`),
które nie jest publicznym API — po aktualizacji WAVE uruchom testy.
Do zastosowań komercyjnych / automatyzacji na dużą skalę WebAIM oferuje płatne WAVE API i silnik WAVE Standalone.
