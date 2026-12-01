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
