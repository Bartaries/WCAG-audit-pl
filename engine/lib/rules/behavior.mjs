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

// Aktywacja klawiaturą — wyniki testActivation (lib/activation.mjs)
export function activationFindings(list) {
  const F = [];
  const sec = (f) => F.push({ source: "own", section8: true, ...f });
  const row = (a) => [a.name || "(bez nazwy)", a.why, a.enter && a.enter.what.length ? a.enter.what.join("; ") : "nic", a.space ? (a.space.what.length ? a.space.what.join("; ") : "nic") : "—", a.click ? (a.click.what.length ? a.click.what.join("; ") : "nic") : "—"];
  const head = ["Element", "Dlaczego sprawdzony", "Enter", "Spacja", "Kliknięcie myszą"];
  const mo = (list || []).filter((a) => a.verdict === "mouse-only");
  const none = (list || []).filter((a) => a.verdict === "nothing");
  if (mo.length) sec({
    id: "keyboard-activation-fails", kind: "error", severity: "serious",
    title: `Kliknięcie myszą działa, Enter/Spacja nie — ${mo.length}×`, sc: ["2.1.1"],
    what: "Skaner ustawił fokus na elemencie i nacisnął Enter (dla przycisków także Spację) — nic się nie stało. Kliknięcie myszą w ten sam element zmieniło stronę (np. rozwinęło treść lub otworzyło okno).",
    why: "Osoba korzystająca z klawiatury lub czytnika dojdzie do elementu, ale nie uruchomi jego funkcji — treść „więcej informacji” albo menu są dla niej niedostępne.",
    fix: "Użyj <button> (Enter i Spacja działają same). Przy role=\"button\" na innym elemencie dodaj obsługę keydown dla Enter i Spacji.",
    table: { head, rows: mo.map(row) },
    occurrences: mo.map((a) => ({ ...a, note: a.name })),
  });
  const hov = (list || []).filter((a) => a.verdict === "hover-only");
  if (hov.length) sec({
    id: "hover-only-content", kind: "error", severity: "serious",
    title: `Treść pojawia się tylko po najechaniu myszą — ${hov.length}×`, sc: ["2.1.1", "1.4.13"],
    what: "Najechanie kursorem pokazało dodatkową treść (np. dymek), ale ani fokus z klawiatury, ani Enter/Spacja jej nie pokazały.",
    why: "Użytkownik klawiatury i czytnika nie zobaczy tej informacji. Treść pokazywana po najechaniu musi pojawiać się też po fokusie (i dać się zamknąć Esc).",
    fix: "Pokazuj dymek także przy :focus-visible / focus (np. .wyzwalacz:hover + .dymek, .wyzwalacz:focus-visible + .dymek) i powiąż go przez aria-describedby.",
    table: { head: ["Element", "Dlaczego sprawdzony", "Enter", "Spacja", "Najechanie myszą"], rows: hov.map((a) => [a.name || "(bez nazwy)", a.why, "nic", a.space ? "nic" : "—", a.hover.join("; ")]) },
    occurrences: hov.map((a) => ({ ...a, note: a.name })),
  });
  if (none.length) sec({
    id: "activation-no-effect", kind: "warning", severity: "moderate",
    title: `Ani klawiatura, ani mysz nie dały widocznego efektu — ${none.length}×`, sc: ["2.1.1", "4.1.2"],
    what: "Po Enterze, Spacji i kliknięciu nie zmieniła się treść strony, aria-expanded, okna ani fokus.",
    why: "TO ZALEŻY: element może nie robić nic (martwy przycisk, link „#”) albo działać w sposób, którego skaner nie widzi (np. tylko wysyła dane analityczne, efekt pojawia się później). Sprawdź ręcznie — w inspektorze na żywo przycisk „Testuj Enter / Spację”.",
    fix: "Jeśli element nie ma funkcji — usuń go albo zamień na zwykły tekst. Jeśli ma — upewnij się, że efekt jest widoczny i ogłaszany (np. aria-expanded, aria-live).",
    table: { head, rows: none.map(row) },
    occurrences: none.map((a) => ({ ...a, note: a.name })),
  });
  return F;
}

// ---------------------------------------------------------------------------------------------------------------
// A1 / A2 — po aktywacji z klawiatury: czy czytnik dowie się o zmianie (4.1.3) i czy aria-expanded mówi prawdę (4.1.2)
export function activationSrFindings(list) {
  const F = [];
  const ok = (list || []).filter((a) => a.verdict === "ok" && a.sr);
  const silent = ok.filter((a) => !a.sr.announced);
  const mism = ok.filter((a) => a.sr.mismatch);
  if (silent.length) F.push({
    source: "own", section8: true, id: "change-not-announced", kind: "warning", severity: "moderate",
    title: `Zmiana po naciśnięciu nie jest ogłaszana czytnikowi — ${silent.length}×`, sc: ["4.1.3", "4.1.2"],
    what: "Po Enterze/Spacji na stronie pojawiła się albo zniknęła treść, ale nie zmienił się żaden stan ARIA (np. aria-expanded), nie było komunikatu w regionie aria-live, fokus się nie przesunął i nie otworzyło się okno.",
    why: "Osoba niewidoma naciska przycisk i nic nie słyszy — nie wie, czy coś się stało i gdzie szukać nowej treści.",
    fix: "Dla rozwijanej treści: aria-expanded na przycisku (i aria-controls). Dla komunikatów (dodano do koszyka, wyniki filtrowania): region role=\"status\" / aria-live=\"polite\" z krótkim tekstem. Albo przenieś fokus do nowej treści.",
    table: { head: ["Element", "Co się stało", "Co usłyszy czytnik"], rows: silent.map((a) => [a.name || "(bez nazwy)", (a.enter.what.length ? a.enter.what : a.space.what).join("; "), "nic"]) },
    occurrences: silent.map((a) => ({ ...a, note: a.name })),
  });
  if (mism.length) F.push({
    source: "own", section8: true, id: "expanded-state-mismatch", kind: "error", severity: "serious",
    title: `aria-expanded nie zgadza się z tym, co widać — ${mism.length}×`, sc: ["4.1.2"],
    what: "Stan „rozwinięty/zwinięty” ogłaszany przez czytnik jest inny niż to, co faktycznie stało się na stronie.",
    why: "Czytnik mówi „rozwinięty”, a treści nie ma (albo odwrotnie) — użytkownik dostaje fałszywą informację.",
    fix: "Ustawiaj aria-expanded w tym samym kodzie, który pokazuje/ukrywa treść; aria-controls musi wskazywać id tej treści.",
    table: { head: ["Element", "Niespójność"], rows: mism.map((a) => [a.name || "(bez nazwy)", a.sr.mismatch]) },
    occurrences: mism.map((a) => ({ ...a, note: a.sr.mismatch })),
  });
  return F;
}

// A3 — okna dialogowe
export function dialogFindings(list) {
  const F = [];
  const bad = (list || []).filter((d) => d.opened && d.problems && d.problems.length);
  const hard = bad.filter((d) => !d.focusInside || d.escapes || !d.escCloses || d.focusReturned === false);
  const soft = bad.filter((d) => !hard.includes(d));
  const rows = (arr) => arr.map((d) => [d.trigger || "(bez nazwy)", d.name || "(bez nazwy)", d.focusInside ? "tak" : `nie (fokus na: ${d.focusAt || "?"})`,
    d.escapes ? `nie — ${d.escapes.key} po ${d.escapes.after}× wychodzi na: ${d.escapes.at}` : d.modal || d.bgInert ? "tak" : "— (okno niemodalne)",
    d.escCloses ? "tak" : d.closedBy ? `nie (zamknięto: ${d.closedBy})` : "nie", d.focusReturned === undefined ? "—" : d.focusReturned ? "tak" : `nie (${d.focusAfter || "?"})`, d.modal || d.bgInert ? "tak" : "nie"]);
  const head = ["Wyzwalacz", "Okno (nazwa)", "Fokus wszedł do okna", "Tab zostaje w oknie", "Esc zamyka", "Fokus wraca", "Tło wyłączone"];
  if (hard.length) F.push({
    source: "own", section8: true, id: "dialog-keyboard", kind: "error", severity: "serious",
    title: `Okno dialogowe źle obsługuje klawiaturę — ${hard.length}×`, sc: ["2.4.3", "2.1.2", "2.1.1"],
    what: "Skaner otworzył okno klawiszem Enter/Spacja i sprawdził: czy fokus wchodzi do okna, czy Tab nie wychodzi na stronę pod spodem, czy Esc zamyka okno i czy fokus wraca do przycisku, który je otworzył. " + hard.map((d) => `„${d.trigger}”: ${d.problems.join(", ")}`).join("; ") + ".",
    why: "Użytkownik klawiatury i czytnika gubi się: słyszy treść strony zamiast okna, nie może okna zamknąć albo po zamknięciu ląduje na początku strony.",
    fix: "Najprościej: <dialog> otwierany przez showModal() — fokus, Esc i tło są obsługiwane przez przeglądarkę. W oknie własnym: fokus na pierwszym elemencie (lub nagłówku) okna, pętla Tab w oknie, Esc zamyka, po zamknięciu focus() na wyzwalaczu.",
    table: { head, rows: rows(hard) }, occurrences: hard.map((d) => ({ ...d, note: d.problems.join(", ") })),
  });
  if (soft.length) F.push({
    source: "own", section8: true, id: "dialog-semantics", kind: "warning", severity: "moderate",
    title: `Okno dialogowe: tło nie jest wyłączone albo okno nie ma nazwy — ${soft.length}×`, sc: ["4.1.2", "1.3.1"],
    what: soft.map((d) => `„${d.trigger}”: ${d.problems.join(", ")}`).join("; ") + ".",
    why: "Bez aria-modal / inert czytnik w trybie przeglądania czyta stronę pod oknem; okno bez nazwy jest ogłaszane jako „okno dialogowe” bez treści.",
    fix: "Dodaj aria-modal=\"true\" (albo inert na reszcie strony) i aria-labelledby wskazujące nagłówek okna.",
    table: { head, rows: rows(soft) }, occurrences: soft.map((d) => ({ ...d, note: d.problems.join(", ") })),
  });
  return F;
}

// C10 — widżety złożone
export function widgetFindings(list) {
  const F = [];
  const noArrows = (list || []).filter((w) => !w.error && !w.arrows);
  const stops = (list || []).filter((w) => w.multiStops && w.arrows);
  const ROLE = { tablist: "zakładki (tablist)", menu: "menu", menubar: "pasek menu", listbox: "lista wyboru (listbox)", radiogroup: "grupa opcji (radiogroup)", tree: "drzewo (tree)", combobox: "pole z listą (combobox)" };
  if (noArrows.length) F.push({
    source: "own", section8: true, id: "widget-arrow-keys", kind: "error", severity: "serious",
    title: `Strzałki nie działają w widżecie — ${noArrows.length}×`, sc: ["2.1.1", "4.1.2"],
    what: "Element ogłasza się czytnikowi jako zakładki / menu / lista / grupa opcji, ale strzałki nie przenoszą fokusu ani zaznaczenia.",
    why: "Rola ARIA obiecuje obsługę strzałkami (czytnik nawet o tym informuje) — użytkownik naciska strzałki i nic się nie dzieje; często jedyną drogą zostaje mysz.",
    fix: "Zaimplementuj klawiaturę wg wzorca ARIA APG: strzałki zmieniają aktywny element (roving tabindex: aktywny tabindex=0, pozostałe -1, albo aria-activedescendant), Home/End — pierwszy/ostatni. Jeśli tego nie potrzebujesz — usuń rolę i użyj zwykłych przycisków/linków.",
    table: { head: ["Widżet", "Nazwa", "Elementów", "Sprawdzone klawisze"], rows: noArrows.map((w) => [ROLE[w.role] || w.role, w.name || "(bez nazwy)", String(w.items || "—"), (w.tried || []).map((t) => t.key).join(", ")]) },
    occurrences: noArrows.map((w) => ({ ...w, note: `${ROLE[w.role] || w.role}: strzałki nie działają` })),
  });
  if (stops.length) F.push({
    source: "own", section8: true, id: "widget-tab-stops", kind: "warning", severity: "minor",
    title: `Zakładki: każda karta jest osobnym przystankiem Tab — ${stops.length}×`, sc: ["2.4.3"],
    what: "W grupie zakładek do każdej karty dochodzi się klawiszem Tab, choć strzałki też działają.",
    why: "Wzorzec zakładek zakłada jeden przystanek Tab na całą grupę — kolejne karty wybiera się strzałkami. Wiele przystanków wydłuża nawigację i jest niezgodne z tym, co zapowiada czytnik.",
    fix: "Roving tabindex: aktywna karta tabindex=\"0\", pozostałe tabindex=\"-1\".",
    table: { head: ["Nazwa", "Kart", "Przystanków Tab"], rows: stops.map((w) => [w.name || "(bez nazwy)", String(w.items), String(w.tabStops)]) },
    occurrences: stops.map((w) => ({ ...w, note: `${w.tabStops} przystanków Tab` })),
  });
  return F;
}

// D11 — dźwięk odtwarzany automatycznie
export function audioFindings(list) {
  const F = [];
  const all = list || [];
  if (!all.length) return F;
  const noCtrl = all.filter((a) => !a.control);
  const rows = all.map((a) => [a.kind, a.src || "—", a.loop ? "w pętli" : a.duration ? `${a.duration} s` : "?", a.played !== null ? `${a.played} s` : "—", a.control || "brak"]);
  F.push({
    source: "own", section8: true, id: "audio-autoplay", kind: noCtrl.length ? "error" : "warning", severity: noCtrl.length ? "serious" : "minor",
    title: noCtrl.length ? `Dźwięk gra automatycznie i nie da się go zatrzymać — ${noCtrl.length}×` : `Dźwięk gra automatycznie (jest sposób zatrzymania) — ${all.length}×`,
    sc: ["1.4.2"],
    what: "Po wejściu na stronę, bez żadnej akcji użytkownika, odtwarzany jest dźwięk dłuższy niż 3 sekundy. (Skaner zezwala na automatyczne odtwarzanie — tak jak przeglądarka u kogoś, kto już odwiedzał stronę.)",
    why: "Dźwięk strony zagłusza czytnik ekranu — użytkownik niewidomy nie słyszy, co czytnik mówi, więc nie może znaleźć przycisku wyłączenia.",
    fix: "Nie odtwarzaj dźwięku automatycznie. Jeśli musisz — maksymalnie 3 s albo widoczny na początku strony przycisk pauzy/wyciszenia (osiągalny jako jeden z pierwszych elementów klawiszem Tab).",
    table: { head: ["Źródło", "Plik", "Długość", "Grało już", "Sposób zatrzymania"], rows },
    occurrences: all.filter((a) => a.ref).map((a) => ({ ...a, note: a.control || "brak sposobu zatrzymania" })),
  });
  return F;
}

// B5 — błędy w formularzach
export function formFindings(list) {
  const F = [];
  const all = (list || []).filter((f) => !f.skipped && !f.error);
  const by = (v) => all.filter((f) => f.verdict === v);
  const row = (f) => [f.name || f.button || "(formularz)", f.errLines && f.errLines.length ? f.errLines.slice(0, 2).join(" · ") : "—", `${f.ariaInvalid || 0}`, `${f.linked || 0}`, f.live && f.live.length ? `„${f.live[0]}”` : f.focusField ? "fokus na błędzie" : "nie", (f.blocked || []).slice(0, 2).join(", ") || "—"];
  const head = ["Formularz", "Komunikaty, które się pojawiły", "Pola z aria-invalid", "Komunikaty powiązane z polem", "Ogłoszone", "Zablokowane wysłanie"];
  const note = "Test wysłał formularz z pustymi/błędnymi polami przy zablokowanej sieci — żadne dane nie opuściły przeglądarki.";
  if (by("color-only").length) F.push({
    source: "own", section8: true, id: "form-error-not-identified", kind: "error", severity: "serious",
    title: `Błędy formularza oznaczone tylko kolorem — ${by("color-only").length}×`, sc: ["3.3.1", "1.4.1"],
    what: `${note} Pola zmieniły wygląd (np. czerwona ramka), ale nie pojawił się żaden tekst błędu ani aria-invalid.`,
    why: "Osoba niewidoma i osoba nierozróżniająca kolorów nie dowie się, które pole jest błędne i dlaczego.",
    fix: "Przy błędnym polu: tekst błędu (np. „Podaj adres e-mail w formacie nazwa@domena.pl”), aria-invalid=\"true\" i aria-describedby wskazujące ten tekst.",
    table: { head, rows: by("color-only").map(row) }, occurrences: by("color-only").map((f) => ({ ...f, note: "tylko kolor" })),
  });
  if (by("not-associated").length) F.push({
    source: "own", section8: true, id: "form-error-not-associated", kind: "warning", severity: "moderate",
    title: `Komunikat błędu nie jest powiązany z polem — ${by("not-associated").length}×`, sc: ["3.3.1", "1.3.1"],
    what: `${note} Tekst błędu się pojawił, ale pole nie ma aria-invalid ani aria-describedby/aria-errormessage wskazującego komunikat.`,
    why: "Czytnik po przejściu do pola nie odczyta, że jest błędne ani co poprawić — użytkownik musi szukać komunikatu na stronie.",
    fix: "aria-invalid=\"true\" na polu i aria-describedby=\"id-komunikatu\".",
    table: { head, rows: by("not-associated").map(row) }, occurrences: by("not-associated").map((f) => ({ ...f, note: "komunikat bez powiązania" })),
  });
  if (by("not-announced").length) F.push({
    source: "own", section8: true, id: "form-error-not-announced", kind: "warning", severity: "moderate",
    title: `Błędy formularza nie są ogłaszane — ${by("not-announced").length}×`, sc: ["4.1.3", "3.3.1"],
    what: `${note} Komunikaty się pojawiły i są powiązane z polami, ale nie trafiły do regionu aria-live/role=alert, a fokus nie przeszedł do pierwszego błędu.`,
    why: "Po kliknięciu „Wyślij” użytkownik czytnika nie słyszy nic — nie wie, że wysłanie się nie udało.",
    fix: "Po nieudanym wysłaniu przenieś fokus do pierwszego błędnego pola albo do podsumowania błędów (z role=\"alert\").",
    table: { head, rows: by("not-announced").map(row) }, occurrences: by("not-announced").map((f) => ({ ...f, note: "bez ogłoszenia" })),
  });
  const rev = [...by("server-only"), ...by("no-reaction")];
  if (rev.length) F.push({
    source: "own", section8: true, id: "form-server-only", kind: "warning", severity: "minor",
    title: `Formularz bez sprawdzania po stronie przeglądarki — do weryfikacji ręcznej — ${rev.length}×`, sc: ["3.3.1", "3.3.3"],
    what: `${note} Po wysłaniu pustego formularza nie pojawił się żaden komunikat — ${rev.some((f) => f.verdict === "server-only") ? "formularz próbował wysłać dane (zablokowano), więc błędy sprawdza zapewne serwer" : "formularz nie zareagował"}.`,
    why: "TO ZALEŻY: komunikaty z serwera też mogą być dostępne — sprawdź ręcznie, czy po prawdziwym wysłaniu błędy są opisane tekstem, powiązane z polami i ogłaszane.",
    fix: "Dodaj walidację w przeglądarce (np. required, type=\"email\") albo upewnij się, że strona z błędami z serwera spełnia 3.3.1.",
    table: { head, rows: rev.map(row) }, occurrences: rev.map((f) => ({ ...f, note: f.verdict === "server-only" ? "walidacja tylko na serwerze" : "brak reakcji" })),
  });
  return F;
}

// E17 — spójność między podstronami
export function consistencyFindings(c) {
  const F = [];
  if (!c || !c.pages || c.pages.length < 2) return F;
  if (c.order.length) F.push({
    source: "own", section8: true, id: "consistent-navigation", kind: "error", severity: "moderate",
    title: `Nawigacja w innej kolejności na podstronach — ${c.order.length}×`, sc: ["3.2.3"],
    what: `Porównano: ${c.pages.join(", ")}. Te same linki w powtarzającym się bloku nawigacji występują w innej kolejności.`,
    why: "Użytkownicy czytnika i powiększenia uczą się położenia elementów — zmiana kolejności między stronami sprawia, że za każdym razem muszą szukać od nowa.",
    fix: "Ten sam blok nawigacji generuj z jednego szablonu, w tej samej kolejności na każdej stronie (można dodawać elementy, nie przestawiać).",
    table: { head: ["Blok", "Podstrona", "Kolejność na stronie głównej", "Kolejność na podstronie"], rows: c.order.map((o) => [o.region, o.page, o.main.join(" → "), o.other.join(" → ")]) },
    occurrences: [],
  });
  if (c.names.length) F.push({
    source: "own", section8: true, id: "consistent-identification", kind: "warning", severity: "minor",
    title: `Ten sam link ma różne nazwy na podstronach — ${c.names.length}×`, sc: ["3.2.4"],
    what: `Porównano: ${c.pages.join(", ")}. Link do tego samego adresu w blokach nawigacji ma inną nazwę.`,
    why: "TO ZALEŻY: 3.2.4 wymaga, by te same funkcje były nazywane spójnie. Drobne różnice (np. „Kontakt” i „Kontakt z nami”) są dopuszczalne, ale inne słowa dla tej samej funkcji mylą.",
    fix: "Używaj tej samej nazwy dla tego samego celu na wszystkich stronach.",
    table: { head: ["Adres", "Nazwa na stronie głównej", "Podstrona", "Nazwa na podstronie"], rows: c.names.map((n) => [n.path, n.main, n.page, n.other]) },
    occurrences: [],
  });
  const moved = (c.help || []).filter((h) => h.other);
  if (moved.length) F.push({
    source: "own", section8: true, id: "consistent-help", kind: "error", severity: "moderate",
    title: `Pomoc / kontakt w innym miejscu na podstronach — ${moved.length}×`, sc: ["3.2.6"],
    what: `Link „${moved[0].main.name}” jest na stronie głównej w bloku „${moved[0].main.region}”, a na części podstron w innym bloku albo w innej kolejności względem pozostałych linków.` + (c.helpNote ? " " + c.helpNote : ""),
    why: "Osoby, które potrzebują pomocy (np. z niepełnosprawnością poznawczą), szukają jej zawsze w tym samym miejscu.",
    fix: "Umieść pomoc/kontakt w tym samym bloku i w tej samej kolejności na każdej stronie.",
    table: { head: ["Podstrona", "Na stronie głównej", "Na podstronie"], rows: moved.map((h) => [h.page, `${h.main.name} — ${h.main.region}`, `${h.other.name} — ${h.other.region}`]) },
    occurrences: [],
  });
  return F;
}

// 2.5.2 — rezygnacja ze wskazania
export function pointerFindings(list) {
  const F = [];
  const bad = (list || []).filter((p) => p.verdict === "down" || p.verdict === "up-outside");
  if (!bad.length) return F;
  F.push({
    source: "own", section8: true, id: "pointer-cancellation", kind: "error", severity: "serious",
    title: `Akcji nie da się anulować — wykonuje się przy naciśnięciu przycisku myszy — ${bad.length}×`, sc: ["2.5.2"],
    what: "Skaner nacisnął przycisk myszy na elemencie, odsunął kursor daleko i dopiero tam go puścił. Poprawnie nic nie powinno się stać (tak można się wycofać z przypadkowego kliknięcia), a akcja się wykonała.",
    why: "Osoby z drżeniem rąk, słabą precyzją ruchu albo używające ekranu dotykowego często trafiają w niewłaściwy element — muszą móc się wycofać, odsuwając palec lub kursor przed puszczeniem.",
    fix: "Podłącz akcję do zdarzenia click (albo pointerup na tym samym elemencie), nie do mousedown / pointerdown / touchstart. Wyjątek: gdy działanie na naciśnięcie jest niezbędne (np. klawisze pianina) albo da się je cofnąć.",
    table: { head: ["Element", "Kiedy zadziałało", "Co się stało"], rows: bad.map((p) => [p.name || "(bez nazwy)", p.verdict === "down" ? "już przy naciśnięciu" : "przy puszczeniu poza elementem", (p.verdict === "down" ? p.atDown : p.after).join("; ")]) },
    occurrences: bad.map((p) => ({ ...p, note: p.verdict === "down" ? "akcja przy naciśnięciu" : "akcja przy puszczeniu poza elementem" })),
  });
  return F;
}

// 2.2.4 — okna, które pojawiły się same w trakcie badania (ankiety, czaty, zapisy na newsletter)
export function interruptionFindings(list) {
  if (!list || !list.length) return [];
  return [{
    source: "own", section8: true, id: "interruption-popup", kind: "warning", severity: "moderate",
    title: `Okno pojawiło się samo w trakcie korzystania ze strony — ${list.length}×`, sc: ["2.2.4"],
    what: "W czasie badania, bez działania użytkownika, otworzyło się okno (np. ankieta) i zasłoniło stronę. Skaner je zamknął, żeby dokończyć testy.",
    why: "Nagłe okno przerywa pracę: użytkownik czytnika traci miejsce na stronie, osoba z niepełnosprawnością poznawczą — wątek. Na poziomie AAA (2.2.4) przerwy muszą dać się odłożyć lub wyłączyć; na każdym poziomie okno musi dać się zamknąć klawiaturą (2.1.2) i nie może zasłaniać fokusu (2.4.11).",
    fix: "Nie otwieraj ankiet i podobnych okien samoczynnie — pokaż je po zakończonej czynności albo jako link „Oceń stronę”. Jeśli muszą się pojawić: fokus do okna, Esc zamyka, fokus wraca na miejsce.",
    table: { head: ["Okno", "Kiedy wykryto", "Okno modalne", "Zamknięte przez skaner"], rows: list.map((x) => [x.name, x.stage, x.modal ? "tak" : "nie", x.closed ? "tak (Esc lub „Zamknij”)" : "nie — zasłaniało dalsze testy"]) },
    occurrences: list.map((x) => ({ ...x, note: x.name })),
  }];
}
