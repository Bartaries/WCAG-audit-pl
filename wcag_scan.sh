#!/usr/bin/env bash
# wcag-skill — interaktywny audyt dostępności WCAG 2.2 strony www (zob. README.md)
#
# Zmienne środowiskowe (opcjonalne):
#   WCAG_REPORTS_DIR   katalog raportów (domyślnie ./Raports obok skryptu)
#   WCAG_WEBSITES      plik z biblioteką stron (domyślnie ./websites.json, a gdy go brak — websites.example.json)
#   WCAG_WAVE_EXT      katalog rozpakowanej wtyczki WAVE (domyślnie engine/vendor/wave)

# Upewniamy się, że ~/.local/bin jest w PATH
export PATH="$HOME/.local/bin:$PATH"

# Prawdziwy katalog skryptu — także gdy uruchamiany przez dowiązanie symboliczne
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
REPORTS_DIR="${WCAG_REPORTS_DIR:-${SCRIPT_DIR}/Raports}"
WEBSITES_FILE="${WCAG_WEBSITES:-${SCRIPT_DIR}/websites.json}"
if [ ! -f "${WEBSITES_FILE}" ] && [ -f "${SCRIPT_DIR}/websites.example.json" ]; then
    WEBSITES_FILE="${SCRIPT_DIR}/websites.example.json"
fi
mkdir -p "${REPORTS_DIR}"

# Zależności silnika (jednorazowo: cd engine && npm install && npx playwright-core install chromium)
if [ ! -d "${SCRIPT_DIR}/engine/node_modules" ]; then
    echo "Brak zależności silnika. Uruchom jednorazowo:"
    echo "  cd \"${SCRIPT_DIR}/engine\" && npm install && npx playwright-core install chromium"
    exit 1
fi

# Usuwa białe znaki z początku i końca (xargs wywraca się na apostrofach i cudzysłowach)
trim() {
    local s="$1"
    s="${s#"${s%%[![:space:]]*}"}"
    s="${s%"${s##*[![:space:]]}"}"
    printf '%s' "$s"
}

echo "=================================================="
echo "    Profesjonalny Audyt Dostępności WCAG 2.2      "
echo "   (axe-core + WAVE + IBM Equal Access + testy)   "
echo "=================================================="
echo ""

# 1. Pytanie o adres strony lub wybór z biblioteki
echo "Podaj adres strony www (lub naciśnij [Enter], aby wybrać z biblioteki stron):"
read -rp "URL: " TARGET_URL
TARGET_URL="$(trim "${TARGET_URL}")"

if [ -z "${TARGET_URL}" ]; then
    if [ -f "${WEBSITES_FILE}" ]; then
        echo ""
        echo "=================================================="
        echo "      BIBLIOTEKA STRON ($(basename "${WEBSITES_FILE}"))"
        echo "=================================================="
        jq -r '.[] | "  \(.id)) \(.name)\n     \(.url)"' "${WEBSITES_FILE}"
        echo "=================================================="
        
        TOTAL_SITES=$(jq '. | length' "${WEBSITES_FILE}")
        read -rp "Wybierz numer strony [1-${TOTAL_SITES}, domyślnie 1]: " SITE_CHOICE
        SITE_CHOICE="$(trim "${SITE_CHOICE}")"
        if [ -z "${SITE_CHOICE}" ]; then
            SITE_CHOICE="1"
        fi
        
        # Pobieramy URL dla wybranego ID
        SELECTED_URL=""
        if [[ "${SITE_CHOICE}" =~ ^[0-9]+$ ]]; then
            SELECTED_URL=$(jq -r --argjson id "${SITE_CHOICE}" '.[] | select(.id == $id) | .url' "${WEBSITES_FILE}" 2>/dev/null)
        fi
        if [ -n "${SELECTED_URL}" ] && [ "${SELECTED_URL}" != "null" ]; then
            TARGET_URL="${SELECTED_URL}"
            SITE_NAME=$(jq -r --argjson id "${SITE_CHOICE}" '.[] | select(.id == $id) | .name' "${WEBSITES_FILE}" 2>/dev/null)
            echo "Wybrano z biblioteki: ${SITE_NAME}"
        else
            echo "Nieprawidłowy wybór. Używam domyślnej pozycji nr 1."
            TARGET_URL=$(jq -r '.[0].url' "${WEBSITES_FILE}")
        fi
    else
        echo "Błąd: Nie podano adresu URL, a plik biblioteki stron nie istnieje."
        exit 1
    fi
else
    # Jeśli użytkownik wpisał adres bez protokołu http:// lub https://, dodaj https://
    if [[ ! "${TARGET_URL}" =~ ^https?:// ]]; then
        TARGET_URL="https://${TARGET_URL}"
    fi
fi

echo ""
# 2. Pytanie o poziom WCAG
echo "Wybierz poziom WCAG:"
echo "  1) A"
echo "  2) AA   (domyślny / standardowy)"
echo "  3) AAA"
read -rp "Twój wybór [1-3 lub A/AA/AAA, domyślnie: AA]: " LEVEL_CHOICE
LEVEL_CHOICE="$(trim "${LEVEL_CHOICE}" | tr '[:lower:]' '[:upper:]')"

case "${LEVEL_CHOICE}" in
    1|"A")
        LEVEL="A"
        ;;
    3|"AAA")
        LEVEL="AAA"
        ;;
    2|"AA"|"")
        LEVEL="AA"
        ;;
    *)
        echo "Nie rozpoznano opcji '${LEVEL_CHOICE}'. Wybrano domyślny poziom AA."
        LEVEL="AA"
        ;;
esac

echo ""
echo "--------------------------------------------------"
echo "Rozpoczynam audyt:"
echo "  Strona:       ${TARGET_URL}"
echo "  Poziom:       WCAG 2.2 ${LEVEL}"
echo "  Podgląd:      włączony (okno przeglądarki z wtyczką WAVE)"
echo "  Baner cookies: zostanie zbadany osobno i zamknięty przed audytem strony"
echo "  Czas:         ok. 1,5–2 min (symulacja czytnika, testy zachowania i wizualne)"
echo "--------------------------------------------------"
echo ""

# Katalog tego audytu: Raports/<domena>_<poziom>_<data>/ (raport.md, raport.html, czytnik.txt, zrzuty/, assets/)
TIMESTAMP="$(date +'%Y-%m-%d_%H-%M-%S')"
DOMAIN="$(echo "${TARGET_URL}" | awk -F[/:] '{print $4}' | sed 's/[^a-zA-Z0-9.-]/_/g')"
if [ -z "${DOMAIN}" ]; then
    DOMAIN="scan"
fi
REPORT_DIR="${REPORTS_DIR}/${DOMAIN}_${LEVEL}_${TIMESTAMP}"
REPORT_FILE="${REPORT_DIR}/raport.md"
HTML_FILE="${REPORT_DIR}/raport.html"

# Uruchomienie silnika audytu
node "${SCRIPT_DIR}/engine/wcag_auditor.mjs" "${TARGET_URL}" --level "${LEVEL}" --headed --out-dir "${REPORT_DIR}"
EXIT_CODE=$?

# Oczyszczenie ewentualnych kodów ANSI z pliku
if [ -f "${REPORT_FILE}" ]; then
    sed -i 's/\x1b\[[0-9;]*[a-zA-Z]//g' "${REPORT_FILE}"
fi

echo ""
echo "=================================================="
if [ -f "${REPORT_FILE}" ]; then
    echo "✓ Gotowe! Raport zapisany w katalogu:"
    echo "  ${REPORT_DIR}/"
    echo "    raport.html   (ze zrzutami ekranu i diagramami)"
    echo "    raport.md     czytnik.txt     zrzuty/"
    echo ""
    echo "Wizualny raport online w narzędziu WAVE:"
    echo "  https://wave.webaim.org/report#/${TARGET_URL}"
    echo "=================================================="
    echo ""
    if [ -f "${HTML_FILE}" ]; then
        read -rp "Czy otworzyć raport HTML w przeglądarce? [T/n]: " OPEN_HTML
        if [[ ! "${OPEN_HTML}" =~ ^[nN] ]]; then
            xdg-open "${HTML_FILE}" >/dev/null 2>&1 &
            echo "Otwarto raport HTML."
        fi
    fi
    read -rp "Czy otworzyć interaktywny raport WAVE w przeglądarce? [t/N]: " OPEN_WAVE
    if [[ "${OPEN_WAVE}" =~ ^[tTyY] ]]; then
        xdg-open "https://wave.webaim.org/report#/${TARGET_URL}" >/dev/null 2>&1 &
        echo "Otwarto raport WAVE w przeglądarce."
    fi
else
    echo "Skanowanie zakończone (kod wyjścia: ${EXIT_CODE})."
fi
