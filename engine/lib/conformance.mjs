// Zgodność z WCAG 2.2 kryterium po kryterium: ❌ NOK · ✅ OK · ⚠️ do weryfikacji · ➖ nie dotyczy · ⬜ nie badane.
//
// Zasady:
//  1. NOK — jest błąd przypisany do kryterium (dla kryteriów powyżej wybranego poziomu: także błąd przeniesiony
//     do ostrzeżeń z adnotacją „poza wybranym poziomem”).
//  2. N/D — na stronie nie ma treści, której kryterium dotyczy (np. wideo, pola formularzy, logowanie).
//  3. ⚠️ — jest ostrzeżenie / element do weryfikacji z tym kryterium albo pokrycie testami jest częściowe.
//  4. OK — tylko gdy testy pokrywają CAŁE kryterium, wykonały się i nic nie znalazły.
//  5. ⬜ — skaner nie ma testu (albo test nie został uruchomiony, np. --no-sr).
import { SC, LEVEL_RANK } from "./wcag.mjs";

// cov: full | partial | none;  req: testy wymagane (sr, visual, consistency, forms);  app: od czego zależy „nie dotyczy”
// chk: co sprawdza skaner;  man: co zostaje dla człowieka
const C = {
  "1.1.1": ["Treść nietekstowa", "partial", { app: "images", chk: "obecność i jakość tekstu alternatywnego (axe, WAVE, IBM, reguły własne)", man: "czy alt opisuje obraz lub jego funkcję" }],
  "1.2.1": ["Tylko audio lub tylko wideo (nagranie)", "none", { app: "media", man: "transkrypcja / alternatywa dla nagrań" }],
  "1.2.2": ["Napisy rozszerzone (nagranie)", "none", { app: "media", man: "napisy w nagraniach wideo" }],
  "1.2.3": ["Audiodeskrypcja lub alternatywa dla mediów (nagranie)", "none", { app: "media", man: "audiodeskrypcja albo pełna alternatywa tekstowa" }],
  "1.2.4": ["Napisy rozszerzone (na żywo)", "none", { app: "media", man: "napisy w transmisjach na żywo" }],
  "1.2.5": ["Audiodeskrypcja (nagranie)", "none", { app: "media", man: "audiodeskrypcja w nagraniach wideo" }],
  "1.2.6": ["Język migowy (nagranie)", "none", { app: "media", man: "tłumaczenie na język migowy" }],
  "1.2.7": ["Rozszerzona audiodeskrypcja (nagranie)", "none", { app: "media", man: "rozszerzona audiodeskrypcja" }],
  "1.2.8": ["Alternatywa tekstowa dla mediów (nagranie)", "none", { app: "media", man: "pełna alternatywa tekstowa nagrań" }],
  "1.2.9": ["Tylko audio (na żywo)", "none", { app: "media", man: "alternatywa dla audycji na żywo" }],
  "1.3.1": ["Informacje i relacje", "partial", { chk: "etykiety pól, listy, tabele, nagłówki, regiony, ARIA", man: "czy struktura w kodzie odpowiada temu, co widać" }],
  "1.3.2": ["Zrozumiała kolejność", "partial", { req: ["sr"], chk: "kolejność odczytu (czytnik.txt), kolejność zmieniona przez CSS, skoki Tab wbrew układowi", man: "czy ta kolejność ma sens" }],
  "1.3.3": ["Właściwości zmysłowe", "partial", { chk: "instrukcje odwołujące się do koloru, kształtu lub położenia (heurystyka)", man: "instrukcje w obrazkach i dłuższych tekstach" }],
  "1.3.4": ["Orientacja", "full", { req: ["orientation"], chk: "telefon pionowo (390 × 844) i poziomo (844 × 390): komunikat „obróć urządzenie”, obrót strony, znikająca treść i kontrolki" }],
  "1.3.5": ["Określenie pożądanej wartości", "partial", { app: "controls", chk: "atrybuty autocomplete pól z danymi użytkownika", man: "czy każde pole o dane osobowe ma właściwy token" }],
  "1.3.6": ["Określenie przeznaczenia", "none", { man: "przeznaczenie elementów interfejsu" }],
  "1.4.1": ["Użycie koloru", "partial", { chk: "linki i błędy formularzy rozróżniane tylko kolorem", man: "wykresy, legendy, stany zaznaczenia" }],
  "1.4.2": ["Kontrola odtwarzania dźwięku", "full", { app: "autoplay", chk: "dźwięk po załadowaniu strony (audio, wideo, Web Audio)" }],
  "1.4.3": ["Kontrast (minimum)", "full", { chk: "kontrast każdego tekstu (axe, WAVE); tła z obrazów trafiają do weryfikacji" }],
  "1.4.4": ["Zmiana rozmiaru tekstu", "partial", { req: ["visual"], chk: "widok przy szerokości 640 px (≈ 200%)", man: "powiększenie samego tekstu w przeglądarce" }],
  "1.4.5": ["Obrazy tekstu", "partial", { req: ["ocr"], app: "images", chk: "OCR obrazów i teł CSS (Tesseract, bez logotypów)", man: "czy tekst w obrazie jest niezbędny (wyjątki: logotypy, wykresy, zrzuty ekranu)" }],
  "1.4.6": ["Kontrast (wzmocniony)", "partial", { chk: "kontrast 7:1 (axe — przy audycie AAA)", man: "teksty na zdjęciach" }],
  "1.4.7": ["Niski poziom lub brak dźwięków w tle", "none", { app: "media", man: "dźwięki w tle nagrań z mową" }],
  "1.4.8": ["Prezentacja wizualna", "none", { man: "szerokość wierszy, wyrównanie, kolory tła" }],
  "1.4.9": ["Obrazy tekstu (bez wyjątków)", "partial", { req: ["ocr"], app: "images", chk: "OCR obrazów i teł CSS", man: "tekst wyłącznie jako tekst" }],
  "1.4.10": ["Dopasowanie do ekranu", "partial", { req: ["visual"], chk: "przewijanie w poziomie przy 320 px", man: "czy nie znika treść ani funkcje" }],
  "1.4.11": ["Kontrast elementów nietekstowych", "partial", { req: ["visual"], chk: "kontrast obramowań pól formularzy", man: "ikony, wykresy, stany kontrolek" }],
  "1.4.12": ["Odstępy w tekście", "partial", { req: ["visual"], chk: "ucięty lub nachodzący tekst po zwiększeniu odstępów", man: "elementy poza zrzutem i treści dynamiczne" }],
  "1.4.13": ["Treści spod kursora lub fokusu", "partial", { req: ["visual"], chk: "dymki: zamykanie Esc, najechanie na dymek, pokazywanie przy fokusie", man: "menu i podpowiedzi z JavaScript" }],
  "2.1.1": ["Klawiatura", "partial", { req: ["sr"], chk: "obsługa tylko myszą, Enter/Spacja a mysz, strzałki w widżetach, okna, przejście Tabem", man: "złożone interakcje (przeciąganie, mapy, odtwarzacze)" }],
  "2.1.2": ["Bez pułapki na klawiaturę", "full", { req: ["sr"], chk: "pełne przejście Tabem i próba wyjścia z pętli (Tab, Esc, Shift+Tab)" }],
  "2.1.3": ["Klawiatura (bez wyjątków)", "partial", { req: ["sr"], chk: "jak 2.1.1", man: "wszystkie funkcje bez wyjątków" }],
  "2.1.4": ["Jednoznakowe skróty klawiaturowe", "full", { chk: "naciśnięcia jednoznakowych klawiszy na stronie" }],
  "2.2.1": ["Dostosowanie czasu", "partial", { chk: "automatyczne odświeżanie (meta refresh)", man: "limity czasu sesji i formularzy" }],
  "2.2.2": ["Pauza, zatrzymanie, ukrycie", "partial", { app: "motion", chk: "7 s obserwacji: karuzele, animacje, aktualizowany tekst, przycisk pauzy", man: "ruch, który zaczyna się później" }],
  "2.2.3": ["Bez limitu czasowego", "none", { man: "brak limitów czasu" }],
  "2.2.4": ["Przerwy", "none", { man: "możliwość wstrzymania powiadomień" }],
  "2.2.5": ["Ponowne uwierzytelnienie", "none", { man: "zachowanie danych po wygaśnięciu sesji" }],
  "2.2.6": ["Limity czasowe", "none", { man: "ostrzeżenie o utracie danych przez bezczynność" }],
  "2.3.1": ["Trzy błyski lub wartości poniżej progu", "none", { man: "błyski i migotanie (np. analiza nagrania)" }],
  "2.3.2": ["Trzy błyski", "none", { man: "brak błysków" }],
  "2.3.3": ["Animacje wywołane interakcją", "none", { man: "wyłączanie animacji (prefers-reduced-motion)" }],
  "2.4.1": ["Możliwość pominięcia bloków", "partial", { req: ["sr"], chk: "link „przejdź do treści”, regiony, nagłówki", man: "czy mechanizm faktycznie omija powtarzalne bloki" }],
  "2.4.2": ["Tytuł strony", "partial", { chk: "tytuł istnieje i nie jest ogólnikowy", man: "czy opisuje temat i cel strony" }],
  "2.4.3": ["Kolejność fokusu", "partial", { req: ["sr"], chk: "dodatni tabindex, fokus w oknach dialogowych, skoki Tab wbrew układowi strony, kolejność zmieniona przez CSS", man: "czy kolejność jest logiczna" }],
  "2.4.4": ["Cel linku (w kontekście)", "partial", { chk: "ogólnikowe linki bez kontekstu", man: "czy cel każdego linku jest jasny" }],
  "2.4.5": ["Wiele dróg", "partial", { chk: "wyszukiwarka na stronie", man: "menu, mapa strony, wyszukiwarka w całym serwisie" }],
  "2.4.6": ["Nagłówki i etykiety", "partial", { chk: "puste nagłówki i etykiety", man: "czy opisują temat lub cel" }],
  "2.4.7": ["Widoczny fokus", "full", { req: ["sr", "visual"], chk: "porównanie pikseli przy każdym kroku Tab" }],
  "2.4.8": ["Położenie", "none", { man: "informacja, gdzie jest użytkownik (okruszki, aktywne menu)" }],
  "2.4.9": ["Cel linku (tylko link)", "partial", { chk: "ogólnikowe nazwy linków", man: "czy sama nazwa linku wyjaśnia cel" }],
  "2.4.10": ["Nagłówki sekcji", "partial", { chk: "struktura nagłówków", man: "czy każda sekcja ma nagłówek" }],
  "2.4.11": ["Fokus niezasłonięty (minimum)", "full", { req: ["sr"], chk: "przy każdym kroku Tab — czy fokus nie jest całkowicie zasłonięty" }],
  "2.4.12": ["Fokus niezasłonięty (rozszerzony)", "full", { req: ["sr"], chk: "przy każdym kroku Tab — zasłonięcie częściowe" }],
  "2.4.13": ["Wygląd fokusu", "none", { man: "pomiar w module dynamicznym („Zmierz wskaźnik fokusu”)" }],
  "2.5.1": ["Gesty dotykowe", "none", { man: "gesty wielopunktowe i ścieżkowe mają alternatywę" }],
  "2.5.2": ["Rezygnacja ze wskazania", "partial", { req: ["pointer"], chk: "naciśnięcie, odsunięcie kursora i puszczenie na elementach, które coś robią", man: "przeciąganie, gesty i elementy niewykryte jako wyzwalacze" }],
  "2.5.3": ["Etykieta w nazwie", "partial", { chk: "nazwa zawiera widoczny tekst (axe, IBM, symulacja czytnika)", man: "przyciski z ikoną i tekstem w grafice" }],
  "2.5.4": ["Aktywowanie ruchem", "none", { man: "funkcje uruchamiane potrząśnięciem lub przechyleniem" }],
  "2.5.5": ["Rozmiar celu (rozszerzony)", "none", { man: "cele co najmniej 44 × 44 px (pomiar w module)" }],
  "2.5.6": ["Równoczesne mechanizmy wprowadzania", "none", { man: "praca myszą, dotykiem i klawiaturą naraz" }],
  "2.5.7": ["Przeciąganie", "partial", { chk: "elementy przeciągane (IBM)", man: "suwaki, listy do przestawiania, mapy" }],
  "2.5.8": ["Rozmiar celu (minimum)", "full", { chk: "rozmiar i odstęp celów (axe)" }],
  "3.1.1": ["Język strony", "full", { chk: "atrybut lang strony i zgodność z językiem treści" }],
  "3.1.2": ["Język części", "partial", { chk: "fragmenty w innym języku bez atrybutu lang", man: "krótkie wtrącenia i cytaty" }],
  "3.1.3": ["Nietypowe słowa", "none", { man: "objaśnienia żargonu i idiomów" }],
  "3.1.4": ["Skróty", "none", { man: "rozwinięcia skrótów" }],
  "3.1.5": ["Poziom umiejętności czytania", "none", { man: "prostota języka" }],
  "3.1.6": ["Wymowa", "none", { man: "wymowa słów wieloznacznych" }],
  "3.2.1": ["Po otrzymaniu fokusu", "full", { req: ["sr"], chk: "zmiana kontekstu (nawigacja, nowe okno) przy każdym kroku Tab" }],
  "3.2.2": ["Podczas wprowadzania danych", "none", { app: "controls", man: "czy zmiana wartości pola nie przenosi na inną stronę" }],
  "3.2.3": ["Spójna nawigacja", "partial", { req: ["consistency"], chk: "kolejność bloków nawigacji na 3 podstronach", man: "pozostałe strony serwisu" }],
  "3.2.4": ["Spójna identyfikacja", "partial", { req: ["consistency"], chk: "nazwy linków do tych samych adresów na 3 podstronach", man: "ikony i przyciski o tej samej funkcji" }],
  "3.2.5": ["Zmiana na żądanie", "none", { man: "zmiany kontekstu tylko na żądanie użytkownika" }],
  "3.2.6": ["Spójna pomoc", "partial", { req: ["consistency"], app: "help", chk: "położenie linku do pomocy/kontaktu na 3 podstronach", man: "czat, telefon i inne formy pomocy" }],
  "3.3.1": ["Identyfikacja błędu", "partial", { req: ["forms"], app: "controls", chk: "wysyłka formularzy z błędami (sieć zablokowana)", man: "błędy zgłaszane przez serwer i w procesach wieloetapowych" }],
  "3.3.2": ["Etykiety lub instrukcje", "partial", { app: "controls", chk: "etykiety pól, oznaczenie pól wymaganych", man: "instrukcje formatu danych" }],
  "3.3.3": ["Sugestie korekty błędów", "partial", { req: ["forms"], app: "controls", chk: "treść komunikatów błędów po wysyłce", man: "czy komunikat podpowiada poprawkę" }],
  "3.3.4": ["Zapobieganie błędom (prawnym, finansowym, w danych)", "none", { app: "controls", man: "potwierdzenie / cofnięcie przy zamówieniach i umowach" }],
  "3.3.5": ["Pomoc", "none", { man: "pomoc kontekstowa przy polach" }],
  "3.3.6": ["Zapobieganie błędom (wszystkim)", "none", { app: "controls", man: "potwierdzenie przy każdym wysłaniu danych" }],
  "3.3.7": ["Zbędne ponowne wprowadzanie", "none", { app: "controls", man: "czy dane nie są wpisywane drugi raz w tym samym procesie" }],
  "3.3.8": ["Dostępne uwierzytelnianie (minimum)", "partial", { app: "auth", chk: "wklejanie w polach hasła, autocomplete, CAPTCHA", man: "logowanie bez zadań poznawczych" }],
  "3.3.9": ["Dostępne uwierzytelnianie (rozszerzone)", "partial", { app: "auth", chk: "jak 3.3.8", man: "brak rozpoznawania obiektów i treści użytkownika" }],
  "4.1.2": ["Nazwa, rola, wartość", "partial", { chk: "nazwy, role i stany (axe, WAVE, IBM), aria-expanded po aktywacji", man: "własne kontrolki i ich stany" }],
  "4.1.3": ["Komunikaty o stanie", "partial", { chk: "ogłaszanie zmian po aktywacji, błędy formularzy", man: "wyniki wyszukiwania, koszyk, powiadomienia" }],
};

export const STATUS = {
  nok: "❌ NOK", ok: "✅ OK", review: "⚠️ Do weryfikacji", na: "➖ N/D", none: "⬜ Nie badane",
};
const PRINCIPLES = { 1: "1. Postrzegalność", 2: "2. Funkcjonalność", 3: "3. Zrozumiałość", 4: "4. Solidność" };
const REQ_FLAG = { sr: "--no-sr", visual: "--no-visual", consistency: "opcja --consistency", forms: "--no-forms", orientation: "--no-visual", ocr: "brak programu tesseract", pointer: "żadnego elementu nie dało się sprawdzić" };

// labeled: [[finding, "Z#18"], …] (bez sekcji 5 — nadmiarowość nie wchodzi do oceny)
export function buildConformance({ level, labeled, ctx }) {
  const { facts = {}, ran = {}, sr, visual, shortcuts, audio, motion, consistency } = ctx;
  const steps = sr && sr.steps ? sr.steps.length : 0;
  const fullPass = !!(sr && sr.stopReason && /pełny przebieg/.test(sr.stopReason));
  const hasCaptcha = labeled.some(([f]) => f.id === "captcha-present");
  const applicable = {
    images: () => (facts.images > 0 ? null : "na stronie nie ma obrazów ani innych treści nietekstowych"),
    media: () => (facts.media > 0 ? null : "na stronie nie ma wideo, audio ani osadzonych odtwarzaczy"),
    autoplay: () => ((audio || []).length ? null : "po załadowaniu nic nie odtwarza dźwięku automatycznie"),
    controls: () => (facts.controls > 0 ? null : "na stronie nie ma pól formularzy"),
    auth: () => (facts.passwords > 0 || hasCaptcha ? null : "na stronie nie ma logowania (pola hasła) ani CAPTCHA"),
    motion: () => ((motion || []).length ? null : "w 7 s obserwacji nic nie poruszało się ani nie zmieniało samo"),
    help: () => (consistency && !consistency.none && consistency.hasHelp === false ? "nie znaleziono linku do pomocy ani kontaktu" : null),
  };
  const dyn = {
    "2.1.2": () => (fullPass ? `pełne przejście Tabem (${steps} kroków), bez pętli` : sr && sr.stopReason ? { review: `przejście Tabem nie było pełne: ${sr.stopReason}` } : null),
    "2.4.7": () => ((visual && visual.focus && visual.focus.length) ? `porównanie pikseli: ${visual.focus.length} kontrolek z fokusem` : { review: "nie było kontrolek do porównania pikseli" }),
    "2.4.11": () => (steps ? `${steps} kroków Tab — żaden fokus nie był całkowicie zasłonięty` : null),
    "2.4.12": () => (steps ? `${steps} kroków Tab — bez częściowego zasłonięcia` : null),
    "3.2.1": () => (steps ? `${steps} kroków Tab — bez przejścia na inną stronę ani nowego okna` : null),
    "2.1.4": () => (shortcuts && shortcuts.tested ? `sprawdzono ${shortcuts.tested} klawiszy — żaden nie uruchamia funkcji` : null),
    "3.1.1": () => (facts.lang ? `lang="${facts.lang}", zgodny z językiem treści` : null),
    "1.3.4": () => {
      const o = visual && visual.orientation;
      return o && o.verdict === "ok" ? `w obu orientacjach treść i kontrolki są dostępne (pionowo ${o.pionowo.interactive}, poziomo ${o.poziomo.interactive} kontrolek)` : null;
    },
    "2.4.5": () => (facts.search ? null : { none: "brak testu (strona nie ma wyszukiwarki; menu i mapa strony — ocena ręczna)" }),
  };
  const rows = [];
  for (const [sc, [pl, cov0, o]] of Object.entries(C)) {
    const lvl = (SC[sc] || [])[1];
    const above = LEVEL_RANK[lvl] > LEVEL_RANK[level];
    const has = (f) => (f.sc || []).includes(sc);
    const errs = labeled.filter(([f]) => has(f) && (f.kind === "error" || (above && f.levelNote)));
    const revs = labeled.filter(([f]) => has(f) && !errs.some(([e]) => e === f));
    const row = { sc, name: pl, level: lvl, above, refs: [] };
    const missing = (o.req || []).filter((r) => !ran[r]);
    if (errs.length) Object.assign(row, { status: "nok", basis: errs.map(([f]) => f.title.replace(/ — \d+×$/, "")).slice(0, 3).join("; "), refs: errs.map(([, l]) => l) });
    else if (o.app && applicable[o.app] && applicable[o.app]()) Object.assign(row, { status: "na", basis: applicable[o.app]() });
    else if (revs.length) Object.assign(row, { status: "review", basis: (o.man ? `do oceny: ${o.man}; ` : "") + "zgłoszenia do sprawdzenia", refs: revs.map(([, l]) => l) });
    else if (cov0 === "none") Object.assign(row, { status: "none", basis: `brak testu — ${o.man}` });
    else if (missing.length) Object.assign(row, { status: "none", basis: `test nie został uruchomiony (${missing.map((m) => (m === "ocr" && ctx.ocrReason) || REQ_FLAG[m]).join(", ")})` });
    else {
      const d = dyn[sc] ? dyn[sc]() : null;
      if (d && d.none) Object.assign(row, { status: "none", basis: d.none });
      else if (d && d.review) Object.assign(row, { status: "review", basis: d.review });
      else if (cov0 === "full") Object.assign(row, { status: "ok", basis: typeof d === "string" ? d : `sprawdzono: ${o.chk}` });
      else Object.assign(row, { status: "review", basis: `sprawdzono: ${o.chk} — bez błędów; do oceny: ${o.man}` });
    }
    rows.push(row);
  }
  // Wersje „rozszerzone” są ostrzejsze od podstawowych: błąd w podstawowej = błąd w rozszerzonej
  const ENH = { "1.4.6": "1.4.3", "1.4.9": "1.4.5", "2.1.3": "2.1.1", "2.4.9": "2.4.4", "2.4.12": "2.4.11", "2.5.5": "2.5.8", "3.3.9": "3.3.8" };
  for (const [enh, base] of Object.entries(ENH)) {
    const e = rows.find((r) => r.sc === enh), b = rows.find((r) => r.sc === base);
    if (e && b && b.status === "nok" && e.status !== "nok") Object.assign(e, { status: "nok", basis: `nie spełnia nawet kryterium ${base} (${b.name})`, refs: b.refs });
  }
  return rows;
}

// Te same numery co w sekcjach raportu (bez sekcji 5 — nadmiarowość ARIA jest poza oceną WCAG)
export function labelFindings(R) {
  const L = [];
  const add = (list, p) => (list || []).forEach((f, i) => L.push([f, `${p}${i + 1}`]));
  add(R.ownErrors, "#"); add(R.axeErrors, "T#"); add(R.headingFindings, "H#"); add(R.ownWarnings, "C#"); add(R.axeReview, "R#");
  add(R.consentFindings, "B#"); add(R.srAll, "S#"); add(R.behaviorAll, "Z#"); add(R.visualAll, "V#");
  return L;
}

export function conformanceSummary(rows) {
  const s = { nok: 0, ok: 0, review: 0, na: 0, none: 0 };
  for (const r of rows) s[r.status]++;
  return s;
}

// Markdown: podsumowanie, legenda, tabele według zasad; AAA (poza poziomem) zwinięte
export function renderConformance(rows, level, esc) {
  const main = rows.filter((r) => !r.above), extra = rows.filter((r) => r.above);
  const s = conformanceSummary(main);
  const anchor = (l) => `[${l}](#f-${l.replace("#", "").toLowerCase()})`;
  const table = (list) => `| Kryterium | Poziom | Wynik | Podstawa |\n| :--- | :---: | :--- | :--- |\n` +
    list.map((r) => `| ${r.sc} ${esc(r.name)} | ${r.level} | ${STATUS[r.status]} | ${esc(r.basis)}${r.refs.length ? " — " + [...new Set(r.refs)].slice(0, 6).map(anchor).join(", ") : ""} |`).join("\n") + "\n\n";
  let md = `## ✅ Zgodność z WCAG 2.2 ${level} — kryterium po kryterium\n\n`;
  md += `**${main.length} kryteriów (poziom ${level === "A" ? "A" : level === "AA" ? "A i AA" : "A, AA i AAA"}):** ${STATUS.nok} ${s.nok} · ${STATUS.ok} ${s.ok} · ${STATUS.review} ${s.review} · ${STATUS.na} ${s.na} · ${STATUS.none} ${s.none}\n\n`;
  md += `> [!IMPORTANT]\n> To wynik automatyczny. **OK** oznacza brak błędów w testach, które pokrywają całe kryterium. Pozycje **do weryfikacji** i **nie badane** wymagają oceny audytora — dopiero po niej można wystawić deklarację zgodności. Kryterium 4.1.1 (Parsowanie) zostało usunięte w WCAG 2.2.\n\n`;
  md += `<details>\n<summary><b>Co oznaczają wyniki</b></summary>\n\n| Wynik | Kiedy |\n| :--- | :--- |\n` +
    `| ${STATUS.nok} | wykryto co najmniej jeden błąd przypisany do kryterium |\n` +
    `| ${STATUS.ok} | kryterium jest w całości sprawdzane automatycznie, test się wykonał i nic nie znalazł |\n` +
    `| ${STATUS.review} | skaner sprawdził część albo zgłosił element do oceny — resztę ocenia człowiek |\n` +
    `| ${STATUS.na} | nie dotyczy — na stronie nie ma tego rodzaju treści |\n` +
    `| ${STATUS.none} | skaner nie ma testu dla tego kryterium (albo test wyłączono) |\n\n</details>\n\n`;
  for (const p of [1, 2, 3, 4]) {
    const list = main.filter((r) => r.sc.startsWith(`${p}.`));
    if (list.length) md += `### ${PRINCIPLES[p]}\n\n` + table(list);
  }
  if (extra.length) {
    const se = conformanceSummary(extra);
    md += `<details>\n<summary><b>Kryteria AAA — informacyjnie, poza wybranym poziomem</b> (${STATUS.nok} ${se.nok} · ${STATUS.ok} ${se.ok} · ${STATUS.review} ${se.review} · ${STATUS.na} ${se.na} · ${STATUS.none} ${se.none})</summary>\n\n` + table(extra) + `</details>\n\n`;
  }
  return md;
}
