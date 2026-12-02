#!/usr/bin/env bash
# Test regresji skanera: strona testowa z pułapkami → porównanie z expected.json → kontrola raportu HTML.
#   tests/run_tests.sh            uruchom
#   KEEP=1 tests/run_tests.sh     zostaw wygenerowany raport (ścieżka na końcu)
#   UPDATE=1 tests/run_tests.sh   nadpisz expected.json bieżącymi wynikami (po ręcznej weryfikacji!)
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Oczekiwane wyniki (expected.json) zakładają działającą wtyczkę WAVE — bez niej znikną wyniki „wave:*”
if [ ! -f "${WCAG_WAVE_EXT:-$DIR/../engine/vendor/wave}/manifest.json" ]; then
    echo "✗ Brak wtyczki WAVE (engine/vendor/wave lub WCAG_WAVE_EXT) — testy porównują też wyniki WAVE. Zob. README."
    exit 2
fi
# Oczekiwane wyniki zakładają też OCR (obrazy tekstu, 1.4.5) — potrzebny tesseract z językiem polskim
if ! command -v tesseract >/dev/null || ! tesseract --list-langs 2>/dev/null | grep -qx pol; then
    echo "✗ Brak programu tesseract z językiem polskim — testy porównują też OCR (sudo dnf install tesseract tesseract-langpack-pol)."
    exit 2
fi
OUT="$(mktemp -d)"
PORT="${PORT:-8765}"

python3 -m http.server "$PORT" --directory "$DIR" >"$OUT/server.log" 2>&1 &
SRV=$!
cleanup() { kill "$SRV" 2>/dev/null; if [ -z "${KEEP:-}" ]; then rm -rf "$OUT"; else echo "Wyniki: $OUT"; fi; }
trap cleanup EXIT
sleep 1

echo "-> Skanowanie strony testowej..."
if ! node "$DIR/../engine/wcag_auditor.mjs" "http://localhost:$PORT/fixture.html" --consistency --out-dir "$OUT/raport" --json "$OUT/test.json" >"$OUT/log.txt" 2>&1; then
    cat "$OUT/log.txt"
    echo "✗ Skaner zakończył się błędem"
    exit 1
fi

FAIL=0
if [ -n "${UPDATE:-}" ]; then
    node "$DIR/compare.mjs" --update "$DIR/expected.json" "$OUT/test.json" || FAIL=1
else
    node "$DIR/compare.mjs" "$DIR/expected.json" "$OUT/test.json" || FAIL=1
fi
# Test formularzy blokuje sieć — do serwera nie może dotrzeć żadne żądanie inne niż GET/HEAD
if grep -E '"(POST|PUT|PATCH|DELETE) ' "$OUT/server.log" >/dev/null; then
    echo "✗ Do serwera dotarło żądanie wysyłające dane (test formularzy nie zablokował sieci):"
    grep -E '"(POST|PUT|PATCH|DELETE) ' "$OUT/server.log"
    FAIL=1
else
    echo "✓ Żadne żądanie POST/PUT/PATCH/DELETE nie dotarło do serwera"
fi
echo "-> Kontrola raportu HTML..."
node "$DIR/check_report.mjs" "$OUT/raport/raport.html" || FAIL=1
for f in raport.md raport.html czytnik.txt zrzuty assets/mermaid.min.js; do
    [ -e "$OUT/raport/$f" ] || { echo "✗ Brak w katalogu raportu: $f"; FAIL=1; }
done

if [ "$FAIL" = 0 ]; then echo "✓ Wszystkie testy przeszły"; else echo "✗ Testy nie przeszły"; fi
exit "$FAIL"
