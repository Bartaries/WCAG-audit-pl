import { loc, normTxt } from "../wcag.mjs";

// Wnioski z symulacji czytnika — tylko to, czego axe nie sprawdza (bez dublowania jego reguł)
export function srFindings(s, axeMain) {
  const F = [];
  if (!s || s.error) return F;
  const axeIds = new Set(axeMain.violations.map((v) => v.id));
  const stepNote = (st, k) => ({ ...st, note: `Tab nr ${k}: ${st.ax ? st.ax.text : (st.axIgnored ? "ukryty przed czytnikiem" : st.tag)}` });

  const hiddenAt = s.steps.map((st, k) => [st, k + 1]).filter(([st]) => st.axIgnored);
  if (hiddenAt.length && !axeIds.has("aria-hidden-focus")) {
    F.push({
      id: "sr-focus-hidden-from-at", source: "own", kind: "error", severity: "serious", wave: "ARIA", waveName: "ARIA hidden",
      title: `Fokus trafia na element ukryty przed czytnikiem — ${hiddenAt.length}×`,
      sc: ["4.1.2", "1.3.1"],
      what: "Klawisz Tab przenosi fokus na element, który w drzewie dostępności jest ignorowany (np. jest wewnątrz aria-hidden=\"true\"). Czytnik nie powie wtedy nic albo powie coś niezwiązanego.",
      why: "Użytkownik czytnika ekranu „ląduje w ciszy” — nie wie, na czym jest fokus ani co się stanie po naciśnięciu Enter.",
      fix: "Usuń aria-hidden z elementów, które mają być dostępne, albo wyłącz ich fokusowanie (tabindex=\"-1\", disabled, inert) razem z ukryciem.",
      table: { head: ["Nr Tab", "Element", "Powód ignorowania"], rows: hiddenAt.map(([st, k]) => [String(k), `\`${loc(st)}\``, st.axReasons.join(", ") || "—"]) },
      occurrences: hiddenAt.map(([st, k]) => stepNote(st, k)),
    });
  }

  const invisible = s.steps.map((st, k) => [st, k + 1]).filter(([st]) => !st.axIgnored && (st.invisible || st.offscreen));
  if (invisible.length) {
    F.push({
      id: "sr-focus-invisible", source: "own", kind: "warning", severity: "serious", wave: "Alert", waveName: "—",
      title: `Fokus trafia na element niewidoczny na ekranie — ${invisible.length}×`,
      sc: ["2.4.7", "2.4.3"],
      what: "Po naciśnięciu Tab fokus jest na elemencie, który w tym momencie nie jest widoczny: ma rozmiar ok. 0–1 px, jest przezroczysty, przycięty (np. klasa sr-only) albo leży poza oknem przeglądarki. Czytnik go odczyta, ale osoba widząca, korzystająca z klawiatury, nie zobaczy, gdzie jest fokus.",
      why: "Osoby korzystające z klawiatury bez czytnika (np. z niepełnosprawnością ruchową) tracą orientację: kolejne naciśnięcia Tab „znikają”. Częsta przyczyna: ukryte slajdy karuzeli, zamknięte menu, linki „przejdź do treści”, które nie pokazują się po fokusie.",
      fix: "Elementy ukryte wizualnie wyłącz z kolejności Tab (inert, display:none, tabindex=\"-1\" dla ukrytych slajdów i zamkniętych menu), a linki pomijania pokazuj po otrzymaniu fokusu (:focus { position: static; … }). Sprawdź ręcznie każdy wiersz tabeli.",
      table: { head: ["Nr Tab", "Co powie czytnik", "Stan na ekranie", "Element"], rows: invisible.map(([st, k]) => [String(k), st.ax ? st.ax.text : "—", st.offscreen ? "poza oknem przeglądarki" : "niewidoczny (0–1 px / przezroczysty / przycięty)", `\`${loc(st)}\``]) },
      occurrences: invisible.map(([st, k]) => stepNote(st, k)),
    });
  }

  // 2.5.3 Etykieta w nazwie — axe ma tę regułę tylko jako eksperymentalną (wyłączoną)
  const simpl = (t) => normTxt(String(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " "));
  const mismatch = s.steps.map((st, k) => [st, k + 1]).filter(([st]) => {
    if (!st.ax || !st.ax.name || !st.visibleText) return false;
    if (!["link", "button", "menuitem", "tab", "checkbox", "radio", "switch", "PopUpButton", "ToggleButton"].includes(st.ax.role)) return false;
    const vis = simpl(st.visibleText);
    if ((vis.match(/\p{L}/gu) || []).length < 2 || vis.length > 80) return false;
    return !simpl(st.ax.name).includes(vis);
  });
  if (mismatch.length) {
    F.push({
      id: "sr-label-in-name", source: "own", kind: "error", severity: "moderate", wave: "Alert", waveName: "—",
      title: `Nazwa dostępna nie zawiera widocznego tekstu — ${mismatch.length}×`,
      sc: ["2.5.3"],
      what: "Element ma widoczny napis, ale jego nazwa dla technologii wspomagających (zwykle z aria-label) go nie zawiera. Czytnik powie co innego, niż widać na ekranie.",
      why: "Osoby sterujące głosem (np. Voice Access, Dragon) mówią „kliknij Sprawdź” — to nie zadziała, jeśli nazwa to „Zobacz ofertę”. Osoby słabowidzące korzystające z czytnika słyszą tekst niezgodny z ekranem.",
      fix: "Nazwa dostępna powinna zawierać widoczny tekst, najlepiej na początku, np. widoczne „Sprawdź” → aria-label=\"Sprawdź ofertę światłowodu\".",
      table: { head: ["Nr Tab", "Widoczny tekst", "Nazwa dostępna (co powie czytnik)"], rows: mismatch.map(([st, k]) => [String(k), st.visibleText, st.ax.name]) },
      occurrences: mismatch.map(([st, k]) => stepNote(st, k)),
    });
  }

  if (s.trap && s.trap.escape && !s.trap.escape.escaped) {
    F.push({
      id: "keyboard-trap", source: "own", kind: "error", severity: "critical",
      title: s.trap.frame ? "Pułapka klawiatury — fokus utknął w ramce (iframe)" : "Pułapka klawiatury — z fragmentu strony nie da się wyjść",
      sc: ["2.1.2"],
      what: s.trap.frame
        ? "Fokus wszedł do osadzonej ramki i po kolejnych naciśnięciach Tab, Esc + Tab oraz Shift+Tab nie wrócił na stronę."
        : `Tab krąży w kółko między ${s.trap.cycle || "kilkoma"} elementami. Skaner spróbował wyjść: kolejne naciśnięcia Tab, Esc + Tab, Shift+Tab — żaden sposób nie przeniósł fokusu poza ten fragment.`,
      why: "Osoba korzystająca tylko z klawiatury (albo czytnika ekranu) zostaje uwięziona — nie dotrze do reszty strony i nie może z niej normalnie korzystać.",
      fix: "Nie przechwytuj klawisza Tab bez wyjścia. Okno modalne może zatrzymywać fokus, ale musi się zamykać klawiszem Esc (i przyciskiem „Zamknij”), a po zamknięciu fokus ma wrócić na stronę.",
      occurrences: [{ ...s.trap.info, note: "element w pętli fokusu" }],
    });
  } else if (s.trap) {
    F.push({
      id: "sr-focus-loop", source: "own", kind: "warning", severity: "serious", wave: "Alert", waveName: "—",
      title: "Możliwa pułapka fokusu — Tab wraca do wcześniejszego elementu",
      sc: ["2.1.2", "2.4.3"],
      what: `Po ${s.trap.at - 1} naciśnięciach Tab fokus wrócił do elementu nr ${s.trap.back ?? "?"}, zanim przeszedł przez całą stronę. Może to być pułapka fokusu (np. otwarte okno, które zatrzymuje fokus — wtedy w porządku, jeśli Esc je zamyka) albo elementy przestawiane skryptem.`,
      why: "Jeśli z fragmentu strony nie da się wyjść klawiaturą, osoba bez myszy nie może korzystać z reszty strony.",
      fix: "Sprawdź ręcznie: czy da się opuścić ten fragment klawiszem Tab, Shift+Tab lub Esc. Jeśli to modal — upewnij się, że Esc go zamyka i fokus wraca do elementu, który go otworzył.",
      occurrences: [{ ...s.trap.info, note: "element, do którego wrócił fokus" + (s.trap.escape && s.trap.escape.how ? ` — wyjście: ${s.trap.escape.how}` : "") }],
    });
  }

  // Dane kontaktowe (telefon, e-mail, kod) przy Tabie: czytnik mówi tylko „link, 601 110 000” — bez nagłówka i tekstu obok.
  // Zgłaszamy, gdy kilka różnych numerów/adresów brzmi tak samo (ten sam nagłówek i region, brak tekstu przy elemencie)
  // albo gdy numer nie ma żadnego kontekstu.
  {
    const lm = (c) => (c.landmark ? `${c.landmark.label}${c.landmark.name ? " „" + c.landmark.name + "”" : ""}` : "brak regionu");
    const cand = s.steps.map((st, k) => [st, k + 1]).filter(([st]) => st.ctx && st.ctx.kind && !st.ctx.local && !st.ctx.describedBy && st.ax && !st.axIgnored);
    const groups = new Map();
    for (const [st, k] of cand) {
      const key = `${st.ctx.kind}|${st.ctx.heading || ""}|${lm(st.ctx)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([st, k]);
    }
    const indistinct = [], bare = [];
    for (const list of groups.values()) {
      const names = new Set(list.map(([st]) => (st.ax.name || "").replace(/\s+/g, "")));
      if (names.size >= 2) indistinct.push(...list);
      else if (!list[0][0].ctx.heading) bare.push(...list);
    }
    const row = ([st, k]) => [String(k), st.ax.text, st.ctx.kind, `${st.ctx.heading ? "nagłówek „" + st.ctx.heading + "”" : "brak nagłówka"} · ${lm(st.ctx)}`,
      st.ctx.visual ? `„${st.ctx.visual}” — wygląda jak nagłówek, ale nim nie jest` : "—"];
    const head = ["Nr Tab", "Co słychać", "Rodzaj", "Kontekst dostępny dla czytnika", "Podział widoczny tylko na ekranie"];
    const visualOnly = indistinct.filter(([st]) => st.ctx.visual).length;
    if (indistinct.length) F.push({
      id: "contact-indistinct", source: "own", kind: "warning", severity: "moderate",
      title: `Numery / adresy kontaktowe nierozróżnialne dla czytnika — ${indistinct.length}×`,
      sc: ["2.4.4", "1.3.1"],
      what: `Przy przechodzeniu Tabem czytnik ogłasza tylko „link” i cyfry (albo adres). Kilka różnych numerów lub adresów ma ten sam kontekst dostępny dla czytnika — ten sam nagłówek i region, bez tekstu przy samym elemencie — więc brzmią tak samo jak „link, 601 110 000”.${visualOnly ? ` ${visualOnly} z nich ${visualOnly === 1 ? "jest rozróżniony" : "są rozróżnione"} tylko wizualnie: tekst nad numerem wygląda jak nagłówek, ale nim nie jest, więc czytnik go nie łączy z numerem.` : ""}`,
      why: "Użytkownik czytnika słyszy ciąg cyfr: nie wie, że to telefon, do kogo dzwoni (np. klienci indywidualni czy firmy, infolinia czy serwis) ani czym różnią się kolejne numery. Czytniki nie ogłaszają, że link tel: dzwoni.",
      fix: "Oznacz podział nagłówkami (<h3>Klienci indywidualni</h3> zamiast <span> o dużej czcionce) i dodaj opis do samego numeru: widoczny tekst w tym samym elemencie („Z komórki: 601 110 000”) albo aria-label=\"Klienci indywidualni, z komórki: 601 110 000\".",
      table: { head, rows: indistinct.map(row) },
      occurrences: indistinct.map(([st, k]) => ({ ...st, note: `Tab nr ${k}: ${st.ax.text}` })),
    });
    if (bare.length) F.push({
      id: "contact-no-context", source: "own", kind: "warning", severity: "moderate",
      title: `Numer / adres kontaktowy bez kontekstu — ${bare.length}×`,
      sc: ["2.4.4", "1.3.1"],
      what: "Przed tym numerem lub adresem nie ma nagłówka, a przy nim — żadnego tekstu ani opisu. Przy Tabie czytnik powie tylko „link” i cyfry (albo adres).",
      why: "Użytkownik nie wie, że to telefon, czyj to numer ani do czego służy. W trybie przeglądania też nie znajdzie go nagłówkiem.",
      fix: "Dodaj widoczny opis w tym samym elemencie („Infolinia: 22 123 45 67”) albo aria-label (np. „Zadzwoń na infolinię: 22 123 45 67”) i umieść dane kontaktowe w sekcji z nagłówkiem (np. w stopce pod nagłówkiem „Kontakt”).",
      table: { head, rows: bare.map(row) },
      occurrences: bare.map(([st, k]) => ({ ...st, note: `Tab nr ${k}: ${st.ax.text}` })),
    });
  }

  const mains = s.lists.landmarks.filter((l) => l.role === "main").length;
  if (mains !== 1) {
    F.push({
      id: "sr-landmark-main", source: "own", kind: "warning", severity: "minor", wave: "Structure", waveName: "—",
      title: mains === 0 ? "Brak punktu orientacyjnego „główny” (main)" : `Kilka punktów orientacyjnych „główny” (main) — ${mains}`,
      sc: ["1.3.1", "2.4.1"],
      what: mains === 0 ? "Strona nie ma elementu <main> ani role=\"main\". Czytnik nie może przeskoczyć prosto do treści (NVDA: klawisz D, lista punktów orientacyjnych)." : "Strona ma więcej niż jeden widoczny region główny, co utrudnia orientację.",
      why: "Punkty orientacyjne to jeden z głównych sposobów nawigacji czytnikiem — pozwalają ominąć nagłówek i menu.",
      fix: "Otocz główną treść jednym elementem <main> (technika ARIA11 / H69 jako uzupełnienie). Pozostałe części: <header>, <nav>, <footer>.",
    });
  }

  if (!s.steps.length) {
    F.push({
      id: "sr-no-focus", source: "own", kind: "warning", severity: "serious", wave: "Alert", waveName: "—",
      title: "Klawisz Tab nie przenosi fokusu na żaden element strony",
      sc: ["2.1.1"],
      what: s.stopReason,
      why: "Bez fokusowania nie da się obsłużyć strony klawiaturą ani czytnikiem w trybie formularza.",
      fix: "Sprawdź ręcznie obsługę klawiaturą. Elementy interaktywne powinny być natywnymi <a href>, <button>, <input> albo mieć tabindex=\"0\".",
    });
  }
  return F;
}

// 2.4.3 / 1.3.2 — kolejność Tab a kolejność na ekranie:
//  (1) skoki wstecz: kolejny element z fokusem jest w tej samej kolumnie wyżej albo w tym samym wierszu po lewej,
//  (2) kontenery, w których CSS (flex-direction: *-reverse, order, rozmieszczenie w siatce) zmienia kolejność wizualną.
export function orderFindings(s, cssOrder) {
  const F = [];
  const jumps = [];
  const steps = (s && s.steps) || [];
  const ok = (st) => st && !st.fixed && !st.invisible && !st.offscreen && !st.isFrame && st.w > 0 && st.h > 0 && st.h < 300 && typeof st.x === "number";
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1], b = steps[i];
    if (!ok(a) || !ok(b) || a.rtl || b.rtl) continue;
    const xOverlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const yOverlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    let dir = null;
    if (xOverlap >= 0.3 * Math.min(a.w, b.w) && b.y + b.h <= a.y - 10) dir = `w górę o ${Math.round(a.y - b.y)} px`;
    else if (yOverlap >= 0.5 * Math.min(a.h, b.h) && b.x + b.w <= a.x - 5) dir = `w lewo o ${Math.round(a.x - b.x)} px`;
    if (dir) jumps.push({ from: i, to: i + 1, a, b, dir });
  }
  const say = (st) => (st.ax ? st.ax.text : st.tag);
  if (jumps.length) F.push({
    id: "tab-order-jumps", source: "own", kind: "warning", severity: "moderate",
    title: `Kolejność Tab cofa się względem układu strony — ${jumps.length}×`,
    sc: ["2.4.3", "1.3.2"],
    what: "Po naciśnięciu Tab fokus przeskakuje do elementu, który na ekranie jest wyżej w tej samej kolumnie albo na lewo w tym samym wierszu — wbrew kolejności czytania. (Elementy przyklejone, niewidoczne i ramki pominięto.)",
    why: "TO ZALEŻY: jeśli kolejność nadal ma sens (np. najpierw pole wyszukiwania, potem przycisk obok niego), wszystko w porządku. Zwykle jednak osoba widząca, która używa klawiatury, gubi się, gdy fokus „skacze” po ekranie, a kolejność odczytu czytnika rozjeżdża się z układem.",
    fix: "Ułóż elementy w kodzie w kolejności, w jakiej są czytane na ekranie. Nie zmieniaj kolejności tylko CSS-em (order, flex-direction: row-reverse, absolutne pozycjonowanie) i nie używaj dodatniego tabindex.",
    table: { head: ["Tab", "Z elementu", "Do elementu", "Kierunek skoku"], rows: jumps.slice(0, 30).map((j) => [`${j.from} → ${j.to}`, say(j.a), say(j.b), j.dir]) },
    occurrences: jumps.slice(0, 30).map((j) => ({ ...j.b, note: `Tab ${j.from} → ${j.to}: ${j.dir}` })),
  });
  if (cssOrder && cssOrder.length) F.push({
    id: "css-order-mismatch", source: "own", kind: "warning", severity: "moderate",
    title: `Kolejność na ekranie zmieniona przez CSS — ${cssOrder.length}×`,
    sc: ["1.3.2", "2.4.3"],
    what: "W kontenerze flex lub grid elementy są wyświetlane w innej kolejności niż w kodzie. Czytnik i klawisz Tab idą według kodu.",
    why: "TO ZALEŻY: zmiana jest problemem, gdy kolejność ma znaczenie (kroki, ceny w pakietach, kolejne pola). Osoba z czytnikiem usłyszy elementy w innym porządku, niż widać, a fokus będzie skakał.",
    fix: "Zmień kolejność elementów w HTML zamiast przez order / *-reverse / rozmieszczenie w siatce.",
    table: { head: ["Sposób", "Kolejność w kodzie (Tab, czytnik)", "Kolejność na ekranie"], rows: cssOrder.map((c) => [c.how, c.dom.join(" → "), c.visual.join(" → ")]) },
    occurrences: cssOrder.map((c) => ({ ...c, note: c.how })),
  });
  return F;
}
