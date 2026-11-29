import { plural, detectLanguage, LANG_NAMES } from "../wcag.mjs";

export function ownFindings(raw) {
  const F = [];
  if (!raw) return F;

  // 1. Niejednoznaczne nazwy linków/przycisków — grupowane po nazwie
  const groups = new Map();
  for (const a of raw.ambiguous) {
    const k = `${a.role}|${a.key}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a);
  }
  for (const list of groups.values()) {
    const { role, name } = list[0];
    const isLink = role === "link";
    const hasCtx = (o) => o.progContext || o.describedBy || (o.context && o.context.source === "nagłówek");
    const noCtx = list.filter((o) => !hasCtx(o)).length;
    const hrefs = new Set(list.map((o) => o.href).filter(Boolean));
    const error = isLink && noCtx > 0;
    F.push({
      id: "ambiguous-name", source: "own", kind: error ? "error" : "warning", severity: error ? "serious" : "moderate",
      wave: "Alert", waveName: "Suspicious link text",
      title: `${isLink ? "Link" : "Przycisk"} o ogólnikowej nazwie „${name}” — ${list.length}×${hrefs.size > 1 ? `, ${hrefs.size} ${plural(hrefs.size, "adres docelowy", "różne adresy docelowe", "różnych adresów docelowych")}` : ""}`,
      sc: isLink ? ["2.4.4", "2.4.9"] : ["2.4.6"],
      what: `Dostępna nazwa ${isLink ? "linku" : "przycisku"} to wyłącznie „${name}”. ` +
        (isLink
          ? (noCtx > 0
            ? `${noCtx} z ${list.length} ${plural(list.length, "wystąpienia", "wystąpień", "wystąpień")} nie ma programowo powiązanego kontekstu (nagłówka sekcji, akapitu, elementu listy, komórki tabeli ani aria-describedby), więc cel linku nie wynika ani z nazwy, ani z otoczenia — to naruszenie 2.4.4.`
            : "Każde wystąpienie ma programowo powiązany kontekst (poprzedzający nagłówek — technika H80, akapit, element listy lub aria-describedby), więc 2.4.4 (A) może być spełnione. Nazwa nadal nie mówi nic bez kontekstu (2.4.9, AAA) i jest niezrozumiała na liście linków czytnika.")
          : "Przyciski nie podlegają 2.4.4, ale ogólnikowa etykieta utrudnia zrozumienie, czego dotyczy akcja (2.4.6 — dobre praktyki)."),
      why: "Osoby niewidome często przeglądają listę samych linków lub przycisków (NVDA: Insert+F7, VoiceOver: rotor). Usłyszą wtedy kilka razy „" + name + "” bez informacji, czego dotyczy każde z nich." +
        (hrefs.size > 1 ? ` Tutaj ta sama nazwa prowadzi do ${hrefs.size} różnych miejsc.` : ""),
      fix: `Uzupełnij nazwę o cel, zaczynając od widocznego tekstu (WCAG 2.5.3 Label in Name), np. aria-label="${name} – [czego dotyczy]" albo dopisz ukryty tekst: ${name}<span class="sr-only"> [czego dotyczy]</span>. Alternatywnie powiąż link z nagłówkiem karty przez aria-describedby.`,
      table: {
        head: ["Cel (href)", "Kontekst w otoczeniu", "Kontekst programowy", "Propozycja nazwy"],
        rows: list.map((o) => [
          o.href ? o.href.replace(/^https?:\/\/[^/]+/, "") || o.href : "—",
          o.context ? `${o.context.text} _(${o.context.source})_` : "— nie znaleziono —",
          o.progContext ? "tak (akapit/lista/komórka)" : (o.describedBy ? "tak (aria-describedby)" : (o.context && o.context.source === "nagłówek" ? "tak (nagłówek sekcji, H80)" : "**brak**")),
          o.context ? `aria-label="${name} – ${o.context.text}"` : `aria-label="${name} – [czego dotyczy]"`,
        ]),
      },
      occurrences: list,
    });
  }

  // 2. Formularze
  // „pole opisane tylko placeholderem” — WAVE label_missing + IBM input_label_* (reguła własna usunięta po teście zgodności)
  if (raw.autocomplete.length) F.push({
    id: "autocomplete-missing", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
    title: `Pole danych osobowych bez atrybutu autocomplete — ${raw.autocomplete.length}×`, sc: ["1.3.5"],
    what: "Pole wygląda na zbierające dane o użytkowniku (e-mail, telefon, adres…), ale nie ma poprawnego tokenu autocomplete.",
    why: "TO ZALEŻY: 1.3.5 dotyczy tylko pól z danymi o samym użytkowniku. Jeśli tak jest, autocomplete pozwala przeglądarce i technologiom wspomagającym uzupełnić i oznaczyć pole — ważne dla osób z niepełnosprawnościami ruchowymi i poznawczymi.",
    fix: "Dodaj właściwy token, np. autocomplete=\"email\", \"tel\", \"postal-code\", \"address-level2\".",
    occurrences: raw.autocomplete.map((o) => ({ ...o, note: `sugerowany token: autocomplete="${o.suggestion}"${o.current ? ` (obecnie: "${o.current}")` : ""}` })),
  });

  // 3. Interakcje
  const fakeBad = raw.fakeButtons.filter((f) => !f.focusable && !f.focusableChild && !f.disabled);
  const fakeWrap = raw.fakeButtons.filter((f) => !f.focusable && f.focusableChild && !f.disabled);
  const fakeOk = raw.fakeButtons.filter((f) => f.focusable);
  if (fakeBad.length) F.push({
    id: "aria-widget-not-focusable", source: "own", kind: "error", severity: "serious", wave: "Error", waveName: "—",
    title: `Element z role="button"/"link" nieosiągalny klawiaturą — ${fakeBad.length}×`, sc: ["2.1.1", "4.1.2"],
    what: "Element udaje przycisk lub link (atrybut role), ale nie ma tabindex=\"0\", więc nie da się do niego dojść klawiszem Tab.",
    why: "Użytkownicy klawiatury, czytników ekranu i przełączników nie mogą aktywować tej funkcji.",
    fix: "Użyj natywnego <button type=\"button\"> (lub <a href> dla nawigacji). Jeśli to niemożliwe: tabindex=\"0\" + obsługa Enter i Spacji.",
    occurrences: fakeBad.map((o) => ({ ...o, note: `<${o.tag} role="${o.roleAttr}">, nazwa: „${o.name || "(brak)"}”` })),
  });
  if (fakeWrap.length) F.push({
    id: "aria-widget-wrapper", source: "own", kind: "warning", severity: "moderate", wave: "ARIA", waveName: "ARIA button",
    title: `Nieosiągalny „przycisk” ARIA opakowujący inny element interaktywny — ${fakeWrap.length}×`, sc: ["4.1.2"],
    what: "Zewnętrzny element ma role=\"button\" (bez możliwości fokusu), a w środku jest kolejny element interaktywny.",
    why: "TO ZALEŻY: czytnik ogłasza dwa zagnieżdżone przyciski; zwykle zewnętrzna rola jest zbędna i myląca (zob. też axe: nested-interactive).",
    fix: "Usuń role=\"button\" z elementu opakowującego albo połącz oba w jeden natywny <button>.",
    occurrences: fakeWrap.map((o) => ({ ...o, note: `<${o.tag} role="${o.roleAttr}"> zawiera focusowalny element` })),
  });
  if (fakeOk.length) F.push({
    id: "aria-widget-custom", source: "own", kind: "warning", severity: "minor", wave: "ARIA", waveName: "ARIA button",
    title: `Własny przycisk/link ARIA zamiast natywnego elementu — ${fakeOk.length}×`, sc: ["4.1.2", "2.1.1"],
    what: "Element otrzymał role=\"button\"/\"link\" i tabindex, zamiast być natywnym <button>/<a href>.",
    why: "TO ZALEŻY: to poprawne, jeśli programista obsłużył Enter i Spację (dla przycisku) oraz stany. Pierwsza zasada ARIA: nie używaj ARIA, jeśli wystarczy natywny HTML. Sprawdź ręcznie klawiaturą.",
    fix: "Zamień na <button type=\"button\"> albo potwierdź, że Enter/Spacja aktywują element.",
    occurrences: fakeOk.map((o) => ({ ...o, note: `<${o.tag} role="${o.roleAttr}">, nazwa: „${o.name || "(brak)"}”` })),
  });
  if (raw.blankTarget.length) F.push({
    id: "target-blank-no-warning", source: "own", kind: "warning", severity: "minor", wave: "Alert", waveName: "Link to new window",
    title: `Link otwierający nową kartę bez uprzedzenia — ${raw.blankTarget.length}×`, sc: ["3.2.5"],
    what: "Link ma target=\"_blank\", ale ani nazwa, ani opis nie informują, że otworzy się nowa karta.",
    why: "TO ZALEŻY: kryterium 3.2.5 jest na poziomie AAA (technika G201). Nagła zmiana kontekstu dezorientuje osoby niewidome i z niepełnosprawnościami poznawczymi — przycisk „Wstecz” przestaje działać.",
    fix: "Dodaj informację, np. „Regulamin (otwiera się w nowej karcie)” lub ikonę z tekstem dla czytników.",
    occurrences: raw.blankTarget.map((o) => ({ ...o, note: `„${o.name}” → ${o.href}` })),
  });

  // 4. Grafiki
  if (raw.suspiciousAlt.length) F.push({
    id: "suspicious-alt", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "Suspicious alternative text",
    title: `Podejrzany tekst alternatywny — ${raw.suspiciousAlt.length}×`, sc: ["1.1.1"],
    what: "alt zawiera ogólnik („obrazek”, „ikona”, „logo”) albo nazwę pliku.",
    why: "Taki opis nie przekazuje treści ani funkcji grafiki.",
    fix: "Opisz, co grafika przekazuje w tym kontekście; jeśli jest dekoracyjna — alt=\"\".",
    occurrences: raw.suspiciousAlt.map((o) => ({ ...o, note: `alt="${o.alt}"` })),
  });
  // redundant-alt przeniesione do sekcji „Nadmiarowość” (alt-redundant)

  // 5. Struktura
  if (raw.pseudoHeadings.length) F.push({
    id: "possible-heading", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "Possible heading",
    title: `Tekst wygląda jak nagłówek, ale nim nie jest — ${raw.pseudoHeadings.length}×`, sc: ["1.3.1"],
    what: "Krótki, duży lub pogrubiony tekst w <p>/<div>/<span> — wizualnie pełni rolę nagłówka, semantycznie nie.",
    why: "TO ZALEŻY: jeśli ten tekst rozpoczyna sekcję, użytkownik czytnika nie znajdzie go nawigacją po nagłówkach (klawisz H). Jeśli to np. hasło reklamowe w banerze — może zostać akapitem.",
    fix: "Jeśli rozpoczyna sekcję: użyj <h2>/<h3> (lub role=\"heading\" aria-level=\"2\") z poziomem pasującym do hierarchii.",
    occurrences: raw.pseudoHeadings.map((o) => ({ ...o, note: `„${o.text}” — ${o.size}, waga ${o.weight}` })),
  });
  if (raw.singleLists.length) F.push({
    id: "single-item-list", source: "own", kind: "warning", severity: "minor", wave: "Structure", waveName: "List",
    title: `Lista z jednym elementem — ${raw.singleLists.length}×`, sc: ["1.3.1"],
    what: "Lista <ul>/<ol> ma tylko jeden widoczny element <li>.",
    why: "TO ZALEŻY: czytnik ogłasza „lista, 1 element”. Gdy to wynik filtrowania lub lista, która bywa dłuższa — w porządku. Gdy to stały pojedynczy element szablonu — zbędny szum.",
    fix: "Jeśli treść nigdy nie tworzy zbioru — zamień na <p>/<div>.",
    occurrences: raw.singleLists.map((o) => ({ ...o, note: `<${o.tag}><li>${o.item}</li></${o.tag}>` })),
  });
  if (raw.unnamedDialogs.length) F.push({
    id: "dialog-no-name", source: "own", kind: "warning", severity: "moderate", wave: "ARIA", waveName: "—",
    title: `Okno dialogowe bez dostępnej nazwy — ${raw.unnamedDialogs.length}×`, sc: ["4.1.2"],
    what: "Element role=\"dialog\"/\"alertdialog\" nie ma aria-label ani aria-labelledby.",
    why: "Po otwarciu czytnik ogłosi tylko „okno dialogowe”, bez informacji, czego dotyczy.",
    fix: "Dodaj aria-labelledby wskazujące na tytuł okna.",
    occurrences: raw.unnamedDialogs,
  });
  return F;
}

export function headingAnalysis(raw) {
  const all = raw ? raw.headings : [];
  const swallowed = all.filter((h) => h.sr && h.swallowedBy);
  const page = all.filter((h) => h.sr && !h.dialog && !h.swallowedBy);
  const overlay = all.filter((h) => h.sr && h.dialog && !h.swallowedBy);
  const hidden = all.filter((h) => !h.sr);
  const F = [];
  const flags = new Map();
  const flag = (h, t) => { if (!flags.has(h)) flags.set(h, []); flags.get(h).push(t); };

  const h1 = page.filter((h) => h.level === 1);
  if (!page.length) {
    F.push({ id: "no-headings", kind: "warning", severity: "serious", wave: "Alert", waveName: "No heading structure",
      title: "Strona nie ma żadnych nagłówków dostępnych dla czytników", sc: ["1.3.1", "2.4.6"],
      what: "W drzewie dostępności treści strony nie ma ani jednego nagłówka.",
      why: "Nawigacja po nagłówkach to najczęstszy sposób przeglądania strony przez osoby niewidome.",
      fix: "Oznacz tytuł strony jako <h1>, a sekcje jako <h2>–<h6>.", occurrences: [] });
  } else if (!h1.length) {
    F.push({ id: "missing-h1", kind: "warning", severity: "moderate", wave: "Alert", waveName: "Missing first level heading",
      title: "Brak nagłówka <h1> w treści strony", sc: ["1.3.1", "2.4.6"],
      what: "Żaden widoczny dla czytników nagłówek treści strony nie ma poziomu 1 (nagłówki w banerze cookies i oknach dialogowych nie są liczone).",
      why: "TO ZALEŻY: WCAG nie wymaga <h1>, ale użytkownicy czytników zwykle szukają go jako tytułu widoku (skrót „1” w NVDA).",
      fix: "Oznacz główny tytuł treści jako <h1>.", occurrences: [] });
  }
  if (h1.length > 1) {
    F.push({ id: "multiple-h1", kind: "warning", severity: "minor", wave: "Alert", waveName: "—",
      title: `Kilka nagłówków <h1> w treści strony (${h1.length})`, sc: ["1.3.1"],
      what: `Nagłówki poziomu 1: ${h1.map((h) => `„${h.name}”`).join(", ")}.`,
      why: "TO ZALEŻY: HTML dopuszcza wiele <h1>, ale większość użytkowników czytników oczekuje jednego tytułu widoku.",
      fix: "Zostaw jeden <h1> opisujący stronę; pozostałe zamień na <h2>.", occurrences: h1 });
    h1.forEach((h) => flag(h, "kolejny H1"));
  }
  const firstH1 = page.findIndex((h) => h.level === 1);
  if (firstH1 > 0) {
    const before = page.slice(0, firstH1);
    F.push({ id: "headings-before-h1", kind: "warning", severity: "minor", wave: "Alert", waveName: "—",
      title: `${before.length} ${plural(before.length, "nagłówek", "nagłówki", "nagłówków")} przed głównym <h1>`, sc: ["1.3.1"],
      what: `Przed „${page[firstH1].name}” (H1) w treści strony występują: ${before.map((h) => `H${h.level} „${h.name}”`).join(", ")}.`,
      why: "TO ZALEŻY: nagłówki nawigacji/nagłówka strony przed <h1> są częste i dopuszczalne; problemem jest, gdy treść główna zaczyna się od podsekcji.",
      fix: "Upewnij się, że to elementy nawigacyjne; w przeciwnym razie przenieś <h1> na początek treści głównej.", occurrences: before });
    before.forEach((h) => flag(h, "przed H1"));
  }
  const skips = [];
  let prev = 0;
  for (const h of page) {
    if (prev && h.level > prev + 1) { skips.push({ ...h, from: prev }); flag(h, `przeskok z H${prev}`); }
    prev = h.level;
  }
  if (skips.length) F.push({ id: "heading-level-skip", kind: "warning", severity: "moderate", wave: "Alert", waveName: "Skipped heading level",
    title: `Pominięty poziom nagłówka — ${skips.length}×`, sc: ["1.3.1"],
    what: "Nagłówek jest o więcej niż jeden poziom głębiej niż poprzedni (np. H2 → H4).",
    why: "TO ZALEŻY: WCAG formalnie tego nie zabrania, ale użytkownik nawigujący po nagłówkach może uznać, że coś pominął, a struktura nie odpowiada logice treści.",
    fix: "Dobierz poziomy wg hierarchii treści (H2 → H3), a wygląd ustaw w CSS.",
    occurrences: skips.map((h) => ({ ...h, note: `H${h.from} → H${h.level} „${h.name}”` })) });
  const empty = page.filter((h) => !h.name);
  // pusty nagłówek: zgłoszenie dają WAVE (heading_empty) i IBM; w drzewie nagłówków zostaje oznaczenie „pusty”
  empty.forEach((h) => flag(h, "pusty"));
  if (swallowed.length) {
    F.push({ id: "heading-in-presentational", kind: "error", severity: "moderate", wave: "Structure", waveName: "—",
      title: `Nagłówek wewnątrz przycisku lub innej kontrolki — czytnik go nie widzi jako nagłówka — ${swallowed.length}×`, sc: ["1.3.1"],
      what: "Element <h1>–<h6> jest wewnątrz kontrolki, której zawartość jest z definicji „prezentacyjna” (np. <button>, role=\"tab\", role=\"checkbox\"). Przeglądarka usuwa wtedy rolę nagłówka z drzewa dostępności: wizualnie to nagłówek, ale czytnik zapowie tylko przycisk.",
      why: "Nagłówka nie ma na liście nagłówków czytnika (NVDA: Insert+F7, klawisz H), więc osoby niewidome nie znajdą tej sekcji tak jak osoby widzące. Typowy przypadek: nagłówki akordeonów.",
      fix: "Odwróć zagnieżdżenie: nagłówek na zewnątrz, przycisk w środku — <h3><button aria-expanded=\"false\" aria-controls=\"…\">Tytuł</button></h3> (wzorzec Accordion z ARIA APG).",
      occurrences: swallowed.map((h) => ({ ...h, altRefs: [h.swallowRef], note: `H${h.level} „${h.name}” w: ${h.swallowedBy}` })) });
  }
  return { page, overlay, hidden, swallowed, findings: F.map((f) => ({ source: "own", ...f })), flags };
}

export function langFinding(meta, axeRes) {
  const declared = (meta.lang || "").trim();
  if (!declared) return null; // brak lang zgłasza axe (html-has-lang)
  let valid = true;
  try { valid = Intl.getCanonicalLocales(declared).length > 0; } catch { valid = false; }
  const primary = declared.split(/[-_]/)[0].toLowerCase();
  const detected = detectLanguage(meta.textSample || "");
  const mismatch = detected && primary !== detected;
  if (valid && !mismatch) return null;
  const axeIds = (axeRes.violations || []).map((v) => v.id).filter((id) => id === "html-lang-valid");
  const problems = [];
  if (!valid) problems.push(`„${declared}” nie jest poprawnym znacznikiem języka BCP 47${declared.includes("_") ? " (podkreślenie zamiast myślnika)" : ""}`);
  if (mismatch) problems.push(`deklarowany język podstawowy to „${primary}” (${LANG_NAMES[primary] || primary}), a treść strony jest w języku: ${LANG_NAMES[detected]} („${detected}”)`);
  const target = detected || (valid ? primary : primary || "pl");
  return {
    id: "html-lang", source: "own", kind: "error", severity: "serious", wave: "Error", waveName: "Language missing or invalid",
    title: `Błędny język strony: <html lang="${declared}">`, sc: ["3.1.1"],
    what: problems.map((p) => p[0].toUpperCase() + p.slice(1)).join(". ") + "." + (axeIds.length ? " Potwierdza to również axe-core (html-lang-valid)." : ""),
    why: "Syntezator mowy wybiera wymowę na podstawie lang. Przy błędnym lub nierozpoznanym kodzie polski tekst może być czytany z angielską wymową i stać się niezrozumiały.",
    fix: `Ustaw <html lang="${target}">.`,
    occurrences: [], mergedAxe: axeIds,
  };
}
