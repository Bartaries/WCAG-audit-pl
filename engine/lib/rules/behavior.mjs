import { normTxt, plural } from "../wcag.mjs";

// ---------------------------------------------------------------------------
// Grupa B — testy zachowania i treści (WCAG: 1.3.1, 1.3.3, 2.1.1, 2.1.4, 2.2.2, 2.4.1, 2.4.2, 2.4.11, 3.3.2, 3.3.8)
// ---------------------------------------------------------------------------
export const GENERIC_TITLES_N = new Set(["strona główna", "home", "home page", "homepage", "untitled", "bez tytułu", "document", "index", "react app",
  "vite app", "vite + react", "welcome", "witamy", "nowa strona", "new page", "page", "strona", "title", "tytuł", "my app", "app"]);

// Testy statyczne — trafiają do sekcji 1 (błędy) i 4 („to zależy”)
export function behaviorStaticFindings(b, meta, url) {
  const F = [];
  if (!b) return F;
  // 2.4.2 — tytuł strony (F25)
  const title = normTxt(meta.title || "");
  if (title) {
    let host = "", path = "/";
    try { const u = new URL(url); host = u.hostname.replace(/^www\./, ""); path = u.pathname.replace(/\/$/, "") || "/"; } catch { /* brak */ }
    const low = title.toLowerCase();
    const stems = (s) => new Set((String(s).toLowerCase().match(/\p{L}{4,}/gu) || []).map((w) => w.slice(0, 5)));
    const brand = stems(host.split(".").slice(0, -1).join(" ").replace(/-/g, " "));
    const tWords = stems(title);
    let problem = null, kind = "warning";
    if (GENERIC_TITLES_N.has(low)) { problem = `Tytuł „${title}” jest ogólnikowy — nie mówi, co jest na stronie (błąd F25).`; kind = "error"; }
    else if (low === host || low === `www.${host}`) { problem = `Tytuł to sam adres domeny („${title}”).`; kind = "error"; }
    else if (path !== "/" && tWords.size && [...tWords].every((w) => brand.has(w))) problem = `Tytuł zawiera tylko nazwę serwisu („${title}”), a to podstrona (${path}) — nie odróżnia jej od innych stron.`;
    if (problem) F.push({
      id: "page-title-descriptive", source: "own", kind, severity: kind === "error" ? "serious" : "minor", wave: "Alert", waveName: "—",
      title: kind === "error" ? "Tytuł strony nie identyfikuje jej treści" : "Tytuł strony może nie opisywać tej podstrony", sc: ["2.4.2"],
      what: problem,
      why: (kind === "error" ? "" : "TO ZALEŻY: ") + "Tytuł to pierwsze, co czytnik ogłasza po wejściu na stronę, i jedyne, co widać na karcie przeglądarki i w historii. Użytkownik z kilkoma otwartymi kartami rozpoznaje je po tytułach.",
      fix: "Tytuł zaczynaj od tego, co jest na stronie, potem nazwa serwisu, np. „Internet domowy – oferta | Nazwa serwisu”.",
      occurrences: [],
    });
  }
  // 1.3.3 — instrukcje oparte na cechach zmysłowych (F14, F26)
  if (b.sensory.length) F.push({
    id: "sensory-instructions", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
    title: `Instrukcja może opierać się tylko na kolorze, kształcie lub położeniu — ${b.sensory.length}×`, sc: ["1.3.3"],
    what: "Zdanie wskazuje element przez jego kolor, kształt albo położenie na ekranie (np. „kliknij zielony przycisk po prawej”).",
    why: "TO ZALEŻY: osoba niewidoma nie wie, który przycisk jest „zielony” ani co jest „po prawej”. Zgodnie z Understanding 1.3.3 jest to błąd tylko wtedy, gdy instrukcja nie podaje też nazwy elementu; „poniżej/powyżej” jest w porządku, jeśli zgadza się z kolejnością czytania.",
    fix: "Dodaj nazwę elementu z jego etykiety, np. „kliknij zielony przycisk «Dalej» po prawej”.",
    table: { head: ["Zdanie", "Fragment"], rows: b.sensory.map((o) => [o.sentence, o.match]) },
    occurrences: b.sensory,
  });
  // Pola wymagane oznaczone tylko gwiazdką
  const visualOnly = b.fields.filter((o) => !o.starInName);
  const starName = b.fields.filter((o) => o.starInName);
  if (visualOnly.length) F.push({
    id: "required-visual-only", source: "own", kind: "error", severity: "serious", wave: "Error", waveName: "—",
    title: `Pole „wymagane” oznaczone tylko wizualnie — ${visualOnly.length}×`, sc: ["1.3.1", "3.3.2"],
    what: "Przy polu widać gwiazdkę (z CSS albo ukrytą przed czytnikiem), ale pole nie ma atrybutu required ani aria-required=\"true\". Informacja „wymagane” istnieje tylko w wyglądzie.",
    why: "Użytkownik czytnika nie dowie się, że pole jest obowiązkowe, dopóki formularz nie zwróci błędu.",
    fix: "Dodaj required (lub aria-required=\"true\") do pola. Gwiazdkę możesz zostawić jako oznaczenie wizualne.",
    table: { head: ["Pole"], rows: visualOnly.map((o) => [o.name || "(bez nazwy)"]) },
    occurrences: visualOnly,
  });
  if (starName.length) F.push({
    id: "required-star-in-name", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
    title: `Pole z gwiazdką w etykiecie bez atrybutu required — ${starName.length}×`, sc: ["1.3.1", "3.3.2"],
    what: "Etykieta pola zawiera „*”, ale pole nie jest oznaczone jako wymagane programowo.",
    why: "TO ZALEŻY: czytnik powie „gwiazdka” zamiast „wymagane” — użytkownik musi sam się domyślić, co oznacza. Przeglądarka nie zablokuje też wysłania pustego pola.",
    fix: "Dodaj required (lub aria-required=\"true\"); gwiazdkę owiń w <span aria-hidden=\"true\">*</span>.",
    table: { head: ["Pole (nazwa dostępna)"], rows: starName.map((o) => [o.name]) },
    occurrences: starName,
  });
  if (b.starFields && !b.legendFound) F.push({
    id: "required-legend-missing", source: "own", kind: "warning", severity: "minor", wave: "Alert", waveName: "—",
    title: "Brak wyjaśnienia, co oznacza gwiazdka przy polach", sc: ["3.3.2"],
    what: `${b.starFields} ${plural(b.starFields, "pole jest oznaczone", "pola są oznaczone", "pól jest oznaczonych")} gwiazdką, ale na stronie nie znaleziono objaśnienia („* – pole wymagane”).`,
    why: "TO ZALEŻY: konwencja gwiazdki nie jest oczywista dla wszystkich, zwłaszcza osób z niepełnosprawnościami poznawczymi.",
    fix: "Dodaj przed formularzem tekst „Pola oznaczone * są wymagane”.",
    occurrences: [],
  });
  // 3.3.8 — blokada wklejania (F109), autocomplete=off, CAPTCHA
  const blocked = b.passwords.filter((o) => o.blocked);
  if (blocked.length) F.push({
    id: "paste-blocked", source: "own", kind: "error", severity: "serious", wave: "Error", waveName: "—",
    title: `Wklejanie zablokowane w polu hasła lub kodu — ${blocked.length}×`, sc: ["3.3.8"],
    what: "Pole hasła lub kodu jednorazowego anuluje zdarzenie wklejania (sprawdzone wysłaniem zdarzenia paste). To udokumentowany błąd F109.",
    why: "Osoby z niepełnosprawnościami poznawczymi lub ruchowymi korzystają z menedżerów haseł i wklejania kodu z SMS-a. Zmuszanie do przepisywania z pamięci to test poznawczy, którego 3.3.8 zabrania.",
    fix: "Usuń blokadę onpaste / preventDefault w zdarzeniu paste. Dla pól kodu ustaw autocomplete=\"one-time-code\".",
    table: { head: ["Pole", "type", "autocomplete"], rows: blocked.map((o) => [o.name || "(bez nazwy)", o.type, o.autocomplete || "—"]) },
    occurrences: blocked,
  });
  const acOff = b.passwords.filter((o) => !o.blocked && o.autocomplete === "off");
  if (acOff.length) F.push({
    id: "password-autocomplete-off", source: "own", kind: "warning", severity: "minor", wave: "Alert", waveName: "—",
    title: `Pole hasła z autocomplete="off" — ${acOff.length}×`, sc: ["3.3.8"],
    what: "Pole hasła prosi przeglądarkę, żeby nie podpowiadała zapisanych danych.",
    why: "TO ZALEŻY: większość przeglądarek to ignoruje, ale niektóre menedżery haseł się stosują — wtedy użytkownik musi pamiętać hasło (3.3.8).",
    fix: "Ustaw autocomplete=\"current-password\" (logowanie) lub \"new-password\" (rejestracja).",
    occurrences: acOff,
  });
  if (b.captcha.length) F.push({
    id: "captcha-present", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
    title: `Na stronie jest CAPTCHA — ${b.captcha.length}×`, sc: ["3.3.8"],
    what: `Wykryto: ${[...new Set(b.captcha.map((o) => o.kind))].join(", ")}.`,
    why: "TO ZALEŻY: przepisywanie zniekształconego tekstu to test poznawczy niedozwolony na poziomie AA bez alternatywy. Rozpoznawanie obiektów na obrazkach (np. reCAPTCHA) jest wyjątkiem na AA, ale nie na AAA (3.3.9). Sprawdź, czy jest wersja dźwiękowa i alternatywna droga.",
    fix: "Użyj niewidocznej weryfikacji (np. reCAPTCHA v3, Turnstile w trybie bezinterakcyjnym) albo zapewnij alternatywę, np. logowanie linkiem z e-maila.",
    occurrences: b.captcha,
  });
  return F;
}

export const POINTER_EVENTS = new Set(["click", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "dblclick"]);
export const KEY_EVENTS = new Set(["keydown", "keyup", "keypress"]);
// Sekcja 8 — testy przed przejściem Tabem (obsługa myszą, ruch); mają zrzuty ekranu
export function behaviorPreFindings(b, mo) {
  const F = [];
  const sec = (f) => F.push({ source: "own", section8: true, ...f });
  if (b && b.mouse.length) {
    // CDP widzi też pusty onclick Reacta jako listener „click” — wtedy liczy się tylko onClick z propsów
    const handlers = (m) => [...m.fwPointer.map((h) => `${h === "onclick" ? "atrybut" : m.fw || "atrybut"}: ${h}`),
      ...(m.listeners || []).filter((t) => POINTER_EVENTS.has(t) && !(m.noopOnclick && t === "click")).map((t) => `addEventListener: ${t}`)];
    const relevant = b.mouse.filter((m) => !m.hasFocusableDesc && handlers(m).length);
    const noFocus = relevant.filter((m) => !m.focusable);
    const noKey = relevant.filter((m) => m.focusable && !m.fwKey.length && !(m.listeners || []).some((t) => KEY_EVENTS.has(t)));
    const sure = noFocus.filter((m) => m.pointerCursor);
    const unsure = noFocus.filter((m) => !m.pointerCursor);
    const row = (m) => [m.label || "(bez tekstu)", handlers(m).join(", "), m.fw || "—"];
    if (sure.length) sec({
      id: "mouse-only-handler", kind: "error", severity: "serious",
      title: `Element działa tylko po kliknięciu myszą — ${sure.length}×`, sc: ["2.1.1", "4.1.2"],
      what: "Element wygląda na klikalny (kursor „rączka”) i ma obsługę kliknięcia, ale nie jest kontrolką: nie da się do niego dojść klawiszem Tab ani aktywować Enterem. axe tego nie widzi — obsługa zdarzeń została odczytana z przeglądarki (CDP) i z właściwości React/Vue. Udokumentowane błędy F54 i F59.",
      why: "Osoby korzystające z klawiatury, przełączników i czytników ekranu nie mają dostępu do tej funkcji.",
      fix: "Użyj <button> (akcja) albo <a href> (nawigacja) zamiast <div onClick>. Jeśli to niemożliwe: role, tabindex=\"0\" i obsługa Enter/Spacji.",
      table: { head: ["Tekst elementu", "Obsługa zdarzeń", "Framework"], rows: sure.map(row) },
      occurrences: sure,
    });
    if (unsure.length) sec({
      id: "pointer-handler-unclear", kind: "warning", severity: "moderate",
      title: `Obsługa kliknięcia na elemencie niedostępnym z klawiatury — ${unsure.length}×`, sc: ["2.1.1"],
      what: "Element ma obsługę kliknięcia, ale nie wygląda na klikalny (brak kursora „rączka”) i nie jest osiągalny klawiszem Tab.",
      why: "TO ZALEŻY: często to techniczna obsługa (np. zatrzymanie propagacji, zamknięcie okna po kliknięciu w tło). Jeśli jednak kliknięcie uruchamia funkcję, której nie da się wywołać inaczej — to błąd 2.1.1.",
      fix: "Sprawdź, co robi kliknięcie. Jeśli to funkcja dla użytkownika — zamień element na <button>.",
      table: { head: ["Tekst elementu", "Obsługa zdarzeń", "Framework"], rows: unsure.map(row) },
      occurrences: unsure,
    });
    if (noKey.length) sec({
      id: "focusable-no-key-handler", kind: "warning", severity: "serious",
      title: `Element przyjmuje fokus, ale nie ma obsługi klawiatury — ${noKey.length}×`, sc: ["2.1.1"],
      what: "Element ma tabindex i obsługę kliknięcia, ale nie wykryto obsługi klawiszy (keydown/keyup). Na elementach innych niż <button>/<a> Enter i Spacja nie wywołują kliknięcia.",
      why: "TO ZALEŻY: użytkownik klawiatury dojdzie do elementu, ale nie uruchomi go. Obsługa mogła zostać dodana wyżej w drzewie (delegacja) — sprawdź ręcznie Enterem i Spacją.",
      fix: "Zamień na <button> albo dodaj obsługę Enter i Spacji.",
      table: { head: ["Tekst elementu", "Obsługa zdarzeń", "Framework"], rows: noKey.map(row) },
      occurrences: noKey,
    });
  }
  const moving = (mo || []).filter((m) => !m.pause);
  const motionRow = (m) => [m.kind === "ruch" ? "zmiana slajdów / przesuwanie" : m.kind === "tekst" ? "automatycznie zmieniany tekst" : m.kind === "animacja CSS" ? `animacja CSS w pętli (${m.animation})` : "wideo odtwarzane automatycznie",
    m.text || "—", m.bursts ? `${m.bursts} zmian, co ok. ${(m.interval / 1000).toFixed(1)} s` : "ciągle"];
  const motionErr = moving.filter((m) => m.kind !== "tekst");
  const textAuto = moving.filter((m) => m.kind === "tekst");
  if (motionErr.length) sec({
    id: "auto-motion-no-pause", kind: "error", severity: "serious",
    title: `Treść porusza się sama dłużej niż 5 s i nie ma przycisku pauzy — ${motionErr.length}×`, sc: ["2.2.2"],
    what: "Przez 7 s obserwacji bez żadnej interakcji ta treść zmieniała się lub poruszała (karuzela, pasek przewijany, animacja, wideo), a w jej pobliżu nie znaleziono przycisku pauzy/zatrzymania. Udokumentowane błędy F16 i F112.",
    why: "Ruch rozprasza osoby z ADHD i zaburzeniami uwagi; użytkownik czytnika lub lupy nie zdąży przeczytać slajdu, zanim zniknie.",
    fix: "Dodaj widoczny przycisk „Zatrzymaj”/„Wznów” (pierwszy w kolejności Tab w karuzeli), zatrzymuj ruch po fokusie i najechaniu, respektuj prefers-reduced-motion.",
    table: { head: ["Rodzaj", "Treść", "Obserwacja"], rows: motionErr.map(motionRow) },
    occurrences: motionErr,
  });
  if (textAuto.length) sec({
    id: "auto-update-no-pause", kind: "warning", severity: "moderate",
    title: `Treść aktualizuje się sama (np. odliczanie) bez możliwości zatrzymania — ${textAuto.length}×`, sc: ["2.2.2"],
    what: "Tekst zmieniał się samoczynnie przez ponad 5 s (np. licznik czasu promocji, zegar, ticker), a nie znaleziono mechanizmu pauzy lub ukrycia.",
    why: "TO ZALEŻY: automatycznie aktualizowana informacja wymaga możliwości zatrzymania, ukrycia lub kontroli częstotliwości — chyba że jest niezbędna. Odliczanie ogłaszane przez aria-live zagłusza czytnik.",
    fix: "Dodaj przycisk ukrycia/zatrzymania albo pokaż stały tekst (np. „Promocja do 30.11”). Nie oznaczaj licznika aria-live.",
    table: { head: ["Rodzaj", "Treść", "Obserwacja"], rows: textAuto.map(motionRow) },
    occurrences: textAuto,
  });
  return F;
}
// Sekcja 8 — testy po przejściu Tabem
export function behaviorPostFindings(s, skips, keys, hasStructure) {
  const F = [];
  const sec = (f) => F.push({ source: "own", section8: true, ...f });
  const steps = s && s.steps ? s.steps : [];
  const full = steps.map((st, k) => [st, k + 1]).filter(([st]) => st.obscured && st.obscured.full);
  const part = steps.map((st, k) => [st, k + 1]).filter(([st]) => st.obscured && !st.obscured.full);
  const obsRow = ([st, k]) => [String(k), st.ax ? st.ax.text : st.tag, st.obscured.by ? `${st.obscured.by.desc}${st.obscured.by.fixed ? " (przyklejony)" : ""}${st.obscured.by.text ? ` „${st.obscured.by.text}”` : ""}` : "—", `${st.obscured.covered}/${st.obscured.total}`];
  const obsOcc = ([st, k]) => ({ ...st, note: `Tab nr ${k}: ${st.ax ? st.ax.text : st.tag}` });
  if (full.length) sec({
    id: "focus-obscured", kind: "error", severity: "serious",
    title: `Element z fokusem całkowicie zasłonięty — ${full.length}×`, sc: ["2.4.11"],
    what: "Po naciśnięciu Tab element z fokusem znalazł się w całości pod inną treścią (np. przyklejonym nagłówkiem, paskiem cookies, przyciskiem czatu). Sprawdzono punktami na elemencie (elementFromPoint), w stanie, w jakim przeglądarka sama przewinęła stronę. Udokumentowany błąd F110.",
    why: "Osoba korzystająca z klawiatury nie widzi, gdzie jest — nie wie, co aktywuje Enter.",
    fix: "Dodaj scroll-padding-top/bottom równy wysokości przyklejonych elementów (np. html { scroll-padding-top: 80px; }) albo nie przyklejaj elementów zasłaniających treść.",
    table: { head: ["Nr Tab", "Element", "Zasłania go", "Zasłonięte punkty"], rows: full.map(obsRow) },
    occurrences: full.map(obsOcc),
  });
  if (part.length) sec({
    id: "focus-partly-obscured", kind: "warning", severity: "minor",
    title: `Element z fokusem częściowo zasłonięty — ${part.length}×`, sc: ["2.4.12"],
    what: "Element z fokusem jest częściowo przykryty inną treścią. Na poziomie AA (2.4.11) to dozwolone, na AAA (2.4.12) — nie.",
    why: "Częściowo zasłonięty wskaźnik fokusu łatwo przeoczyć.",
    fix: "Jak wyżej: scroll-padding dla przyklejonych elementów.",
    table: { head: ["Nr Tab", "Element", "Zasłania go", "Zasłonięte punkty"], rows: part.map(obsRow) },
    occurrences: part.map(obsOcc),
  });
  const nav = (skips || []).filter((x) => x.verdict === "navigated");
  if (nav.length) sec({
    id: "skip-link-misleading", kind: "error", severity: "serious",
    title: `Link nazwany „przejdź do treści” prowadzi na inną stronę — ${nav.length}×`, sc: ["2.4.4"],
    what: "Nazwa linku zapowiada przejście do treści głównej, ale po aktywacji przeglądarka przechodzi na inny adres. Nazwa nie opisuje celu linku.",
    why: "Użytkownik czytnika, który chce pominąć menu, zostaje przeniesiony na inną stronę i traci miejsce, w którym był.",
    fix: "Nadaj linkowi nazwę zgodną z celem (np. logo → aria-label=\"Nazwa firmy – strona główna\"), a link pomijający zrób osobno: <a href=\"#tresc\">Przejdź do treści</a>.",
    table: { head: ["Nazwa linku", "href", "Dokąd faktycznie prowadzi"], rows: nav.map((x) => [x.name, x.href || "—", x.to]) },
    occurrences: nav.map((x) => ({ ...x, note: `„${x.name}” → ${x.to}` })),
  });
  const bad = (skips || []).filter((x) => ["no-target", "stays", "unreachable"].includes(x.verdict));
  if (bad.length) {
    const WHY = { "no-target": "cel linku nie istnieje na stronie", stays: "po Enterze i Tabie fokus nie trafia do treści głównej", unreachable: "linku nie da się zfokusować", navigated: "link przenosi na inną stronę" };
    sec({
      id: "skip-link-broken", kind: hasStructure ? "warning" : "error", severity: "serious",
      title: `Link „przejdź do treści” nie działa — ${bad.length}×`, sc: ["2.4.1"],
      what: "Link pomijający został przetestowany: fokus → Enter → Tab. Fokus nie trafił do treści głównej.",
      why: (hasStructure ? "TO ZALEŻY: 2.4.1 może być spełnione przez punkty orientacyjne i nagłówki, które ta strona ma — ale niedziałający link wprowadza w błąd użytkowników klawiatury (bez czytnika nie korzystają z punktów orientacyjnych). " : "") + "Użytkownik klawiatury musi przejść Tabem przez całe menu na każdej podstronie.",
      fix: "Ustaw href=\"#id\" na istniejący element treści głównej i dodaj mu tabindex=\"-1\" (np. <main id=\"tresc\" tabindex=\"-1\">).",
      table: { head: ["Link", "Cel", "Wynik"], rows: bad.map((x) => [x.name, x.href || "(przycisk)", WHY[x.verdict] + (x.to ? `: ${x.to}` : "")]) },
      occurrences: bad.map((x) => ({ ...x, note: `„${x.name}”: ${WHY[x.verdict]}` })),
    });
  }
  if (keys && keys.found && keys.found.length) sec({
    id: "single-key-shortcut", kind: "warning", severity: "serious",
    title: `Skróty jednoklawiszowe działające bez fokusu w polu — ${keys.found.length}×`, sc: ["2.1.4"],
    what: `Przy fokusie na stronie (nie w polu tekstowym) naciśnięto ${keys.tested} pojedynczych klawiszy (litery, cyfry, / ? . ,). Te klawisze coś zmieniły na stronie.`,
    why: "TO ZALEŻY: osoby sterujące głosem (dyktowane słowa = seria liter) i osoby z drżeniem rąk uruchamiają takie skróty przypadkiem. 2.1.4 wymaga możliwości ich wyłączenia, zmiany lub działania tylko przy fokusie na komponencie — sprawdź, czy strona to oferuje. Udokumentowany błąd F99.",
    fix: "Dodaj modyfikator (Ctrl/Alt), opcję wyłączenia skrótów albo uruchamiaj je tylko, gdy fokus jest w danym komponencie.",
    table: { head: ["Klawisz", "Efekt"], rows: keys.found.map((k) => [k.key, k.effects.join("; ")]) },
    occurrences: [],
  });
  return F;
}
