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
OUT="$(mktemp -d)"
PORT="${PORT:-8765}"

python3 -m http.server "$PORT" --directory "$DIR" >/dev/null 2>&1 &
SRV=$!
cleanup() { kill "$SRV" 2>/dev/null; if [ -z "${KEEP:-}" ]; then rm -rf "$OUT"; else echo "Wyniki: $OUT"; fi; }
trap cleanup EXIT
sleep 1

echo "-> Skanowanie strony testowej..."
if ! node "$DIR/../engine/wcag_auditor.mjs" "http://localhost:$PORT/fixture.html" --out-dir "$OUT/raport" --json "$OUT/test.json" >"$OUT/log.txt" 2>&1; then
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
echo "-> Kontrola raportu HTML..."
node "$DIR/check_report.mjs" "$OUT/raport/raport.html" || FAIL=1
for f in raport.md raport.html czytnik.txt zrzuty assets/mermaid.min.js; do
    [ -e "$OUT/raport/$f" ] || { echo "✗ Brak w katalogu raportu: $f"; FAIL=1; }
done

if [ "$FAIL" = 0 ]; then echo "✓ Wszystkie testy przeszły"; else echo "✗ Testy nie przeszły"; fi
exit "$FAIL"
