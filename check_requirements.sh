#!/usr/bin/env bash
# check_requirements.sh — sprawdza, czy jest wszystko, czego skaner WCAG potrzebuje (zob. REQUIREMENTS.md)
#
# Użycie:
#   ./check_requirements.sh            pełna lista: ✓ jest, ✗ brak (wymagane), ⚠ brak (opcjonalne) + polecenie instalacji
#   ./check_requirements.sh --quiet    tylko braki
#   ./check_requirements.sh --help     ta pomoc
#
# Kod wyjścia: 0 — jest wszystko, co wymagane; 1 — brakuje czegoś wymaganego; 2 — błędne użycie.
#
# Zmienne środowiskowe (opcjonalne):
#   WCAG_WAVE_EXT   katalog rozpakowanej wtyczki WAVE (domyślnie engine/vendor/wave)

export PATH="$HOME/.local/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
WAVE_DIR="${WCAG_WAVE_EXT:-${SCRIPT_DIR}/engine/vendor/wave}"

QUIET=0
case "${1:-}" in
    "") ;;
    -q|--quiet) QUIET=1 ;;
    -h|--help) sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Nieznana opcja: $1 (zob. --help)"; exit 2 ;;
esac

# Polecenie instalacji zależne od systemu
if command -v dnf >/dev/null; then PM="fedora"; elif command -v apt-get >/dev/null; then PM="debian"; elif command -v brew >/dev/null; then PM="mac"; else PM="?"; fi
hint() { # hint <fedora> <debian> <mac>
    case "$PM" in fedora) echo "$1" ;; debian) echo "$2" ;; mac) echo "$3" ;; *) echo "$1  (Debian/Ubuntu: $2)" ;; esac
}

MISSING_REQ=0 MISSING_OPT=0
ok()   { [ "$QUIET" = 1 ] || printf '  \033[32m✓\033[0m %-34s %s\n' "$1" "$2"; }
bad()  { MISSING_REQ=$((MISSING_REQ + 1)); printf '  \033[31m✗\033[0m %-34s %s\n      → %s\n' "$1" "$2" "$3"; }
warn() { MISSING_OPT=$((MISSING_OPT + 1)); printf '  \033[33m⚠\033[0m %-34s %s\n      → %s\n' "$1" "$2" "$3"; }
ver_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -1)" = "$2" ]; } # ver_ge <wersja> <minimum>

[ "$QUIET" = 1 ] || echo "Wymagane:"

# bash 4.4+
if ver_ge "${BASH_VERSINFO[0]}.${BASH_VERSINFO[1]}" "4.4"; then ok "bash ${BASH_VERSION%%(*}" ""
else bad "bash ${BASH_VERSION%%(*}" "potrzebny 4.4 lub nowszy" "$(hint 'sudo dnf install bash' 'sudo apt install bash' 'brew install bash')"; fi

# Node.js 22+ i npm
if command -v node >/dev/null; then
    NV="$(node --version | tr -d v)"
    if ver_ge "$NV" "22"; then ok "Node.js $NV" ""; else bad "Node.js $NV" "potrzebny 22 lub nowszy" "$(hint 'sudo dnf install nodejs' 'nvm install 22 (lub pakiet z nodejs.org)' 'brew install node')"; fi
else bad "Node.js" "nie znaleziono" "$(hint 'sudo dnf install nodejs' 'nvm install 22 (lub pakiet z nodejs.org)' 'brew install node')"; fi
if command -v npm >/dev/null; then ok "npm $(npm --version 2>/dev/null)" ""; else bad "npm" "nie znaleziono" "$(hint 'sudo dnf install npm' 'sudo apt install npm' 'brew install node')"; fi

# Biblioteki silnika
MODS_MISSING=""
for m in axe-core accessibility-checker-engine playwright-core marked pngjs; do
    [ -f "${SCRIPT_DIR}/engine/node_modules/${m}/package.json" ] || MODS_MISSING="${MODS_MISSING} ${m}"
done
if [ -z "$MODS_MISSING" ]; then ok "biblioteki silnika" "engine/node_modules"
else bad "biblioteki silnika" "brak:${MODS_MISSING}" "cd \"${SCRIPT_DIR}/engine\" && npm install"; fi

# Chromium dla Playwright (sprawdzane przez sam Playwright — tak samo, jak uruchamia go skaner)
if [ -z "$MODS_MISSING" ]; then
    CHR="$(cd "${SCRIPT_DIR}/engine" && node -e '
      const { chromium } = require("playwright-core"); const fs = require("fs");
      try { const p = chromium.executablePath(); console.log(fs.existsSync(p) ? "OK " + p : "BRAK " + p); } catch (e) { console.log("BRAK " + e.message.split("\n")[0]); }' 2>/dev/null)"
    case "$CHR" in
        OK*) ok "Chromium (Playwright)" "" ;;
        *) bad "Chromium (Playwright)" "nie zainstalowany" "cd \"${SCRIPT_DIR}/engine\" && npx playwright-core install chromium" ;;
    esac
else bad "Chromium (Playwright)" "najpierw biblioteki silnika" "cd \"${SCRIPT_DIR}/engine\" && npm install && npx playwright-core install chromium"; fi

# jq, Python 3
if command -v jq >/dev/null; then ok "jq $(jq --version 2>/dev/null | tr -d jq-)" ""; else bad "jq" "nie znaleziono (biblioteka stron w wcag_scan.sh)" "$(hint 'sudo dnf install jq' 'sudo apt install jq' 'brew install jq')"; fi
if command -v python3 >/dev/null && python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)'; then ok "Python $(python3 -c 'import platform; print(platform.python_version())')" ""
else bad "Python 3.8+" "nie znaleziono (wysyłka e-mail, testy)" "$(hint 'sudo dnf install python3' 'sudo apt install python3' 'brew install python')"; fi

[ "$QUIET" = 1 ] || { echo ""; echo "Opcjonalne:"; }

# Wtyczka WAVE
if [ -f "${WAVE_DIR}/manifest.json" ]; then
    WV="$(jq -r '.version // "?"' "${WAVE_DIR}/manifest.json" 2>/dev/null)"
    ok "wtyczka WAVE ${WV}" "${WAVE_DIR}"
else warn "wtyczka WAVE" "brak — raport bez wyników WAVE; wymagana do testów" "skopiuj lokalnie do engine/vendor/wave/ (zob. engine/vendor/README.md)"; fi

# Tesseract z językiem polskim
if command -v tesseract >/dev/null; then
    LANGS="$(tesseract --list-langs 2>/dev/null | tail -n +2 | tr '\n' ' ')"
    if echo " $LANGS " | grep -q " pol "; then ok "tesseract (OCR)" "języki: ${LANGS}"
    else warn "tesseract (OCR)" "brak języka polskiego — 1.4.5 nie badane; wymagany do testów" "$(hint 'sudo dnf install tesseract-langpack-pol' 'sudo apt install tesseract-ocr-pol' 'brew install tesseract-lang')"; fi
else warn "tesseract (OCR)" "brak — 1.4.5 (obrazy tekstu) nie badane; wymagany do testów" "$(hint 'sudo dnf install tesseract tesseract-langpack-pol' 'sudo apt install tesseract-ocr tesseract-ocr-pol' 'brew install tesseract tesseract-lang')"; fi

# zip, xdg-open
if command -v zip >/dev/null; then ok "zip" ""; else warn "zip" "brak — wysyłka katalogu raportu jako ZIP nie zadziała" "$(hint 'sudo dnf install zip' 'sudo apt install zip' 'brew install zip')"; fi
if [ "$(uname)" = "Darwin" ]; then ok "open (macOS)" ""
elif command -v xdg-open >/dev/null; then ok "xdg-open" ""
else warn "xdg-open" "brak — raport HTML trzeba otwierać ręcznie" "$(hint 'sudo dnf install xdg-utils' 'sudo apt install xdg-utils' '-')"; fi

# Sesja graficzna (okno przeglądarki w wcag_scan.sh i moduł dynamiczny)
if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] || [ "$(uname)" = "Darwin" ]; then ok "sesja graficzna" ""
else warn "sesja graficzna" "brak ekranu — wcag_scan.sh i moduł dynamiczny otwierają okna" "bez okna: node engine/wcag_auditor.mjs <url> --out-dir <katalog>"; fi

# Plik adresatów e-mail
if [ -f "${SCRIPT_DIR}/emails.json" ] && command -v jq >/dev/null; then
    if jq -e '[.recipients[]?.email] | any(test("@example\\.com$") | not)' "${SCRIPT_DIR}/emails.json" >/dev/null 2>&1; then ok "emails.json" "uzupełniony"
    else warn "emails.json" "zawiera tylko przykładowe adresy — wysyłka e-mail nieaktywna" "uzupełnij emails.json (zob. README, „Wysyłka raportu e-mailem”)"; fi
fi

echo ""
if [ "$MISSING_REQ" -gt 0 ]; then
    echo "✗ Brakujące wymagane składniki: ${MISSING_REQ} — skaner nie zadziała."
    exit 1
elif [ "$MISSING_OPT" -gt 0 ]; then
    echo "✓ Skaner zadziała. Uwagi do składników opcjonalnych: ${MISSING_OPT} (szczegóły: REQUIREMENTS.md)."
else
    echo "✓ Jest wszystko — skaner działa w pełni."
fi
exit 0
