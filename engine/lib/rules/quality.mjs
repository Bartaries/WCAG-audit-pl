import { detectLanguage, plural, LANG_NAMES } from "../wcag.mjs";
import { axeFindings } from "../engines/axe.mjs";
import { AX_LANDMARK } from "../sr-simulation.mjs";

// ---------------------------------------------------------------------------
// Nadmiarowość i nadużycia ARIA — wnioski (osobna sekcja, poza oceną WCAG)
// ---------------------------------------------------------------------------
export const pageLangEffective = (meta) => detectLanguage(meta.textSample || "") || ((meta.lang || "").split(/[-_]/)[0].toLowerCase() || null);

// Trzy reguły, które są realnymi kryteriami WCAG — trafiają do sekcji 1 i 4
export function qualityWcagFindings(q, meta) {
  const F = [];
  if (!q) return F;
  const pl = pageLangEffective(meta);
  const foreign = pl ? q.foreign.filter((o) => o.guess !== pl) : [];
  if (foreign.length) {
    const groups = new Map();
    foreign.forEach((o) => { const k = o.text.toLowerCase(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); });
    F.push({
      id: "foreign-language-fragment", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
      title: `Fragmenty w innym języku bez oznaczenia lang — ${groups.size} ${plural(groups.size, "tekst", "teksty", "tekstów")}`, sc: ["3.1.2"],
      what: `Strona jest w języku „${pl}” (${LANG_NAMES[pl] || pl}), a te nazwy i teksty wyglądają na napisane w innym języku i nie mają własnego atrybutu lang. Czytnik przeczyta je z wymową języka strony.`,
      why: "TO ZALEŻY: 3.1.2 wyłącza nazwy własne, terminy techniczne i słowa przyswojone — sprawdź każdy wiersz. Uwaga z Understanding 3.1.2: nazwy dostępne (aria-label, nazwa linku na liście linków) są „płaskie” — lang ustawiony na elemencie podrzędnym nie zmieni wymowy nazwy.",
      fix: "Najlepiej przetłumacz tekst (np. „Skip to main content” → „Przejdź do treści”, „basket” → „Koszyk”). Jeśli obcy język jest celowy, ustaw lang na samym elemencie, który niesie nazwę (np. <a lang=\"en\" …>).",
      table: {
        head: ["Tekst", "Rozpoznany język", "Gdzie", "Ile razy"],
        rows: [...groups.values()].map((list) => [list[0].text, LANG_NAMES[list[0].guess] || list[0].guess, [...new Set(list.map((o) => o.where))].join(", "), String(list.length)]),
      },
      occurrences: [...groups.values()].map((list) => ({ ...list[0], note: `„${list[0].text}”` })),
    });
  }
  if (q.spaced.length) F.push({
    id: "spaced-letters", source: "own", kind: "warning", severity: "moderate", wave: "Alert", waveName: "—",
    title: `Słowo rozstrzelone spacjami — ${q.spaced.length}×`, sc: ["1.3.2"],
    what: "Litery jednego słowa są rozdzielone spacjami (np. „O F E R T A”). To udokumentowany błąd F32.",
    why: "Czytnik przeliteruje słowo znak po znaku zamiast je przeczytać. TO ZALEŻY: sprawdź, czy to nie skrót lub ciąg liter, który ma być czytany osobno.",
    fix: "Zapisz słowo normalnie, a odstępy uzyskaj w CSS (letter-spacing).",
    occurrences: q.spaced.map((o) => ({ ...o, note: `„${o.text}”` })),
  });
  if (q.lookalike.length) F.push({
    id: "lookalike-letters", source: "own", kind: "error", severity: "serious", wave: "Error", waveName: "—",
    title: `Tekst zapisany znakami udającymi litery — ${q.lookalike.length}×`, sc: ["1.1.1"],
    what: "Tekst używa znaków z bloku Unicode „Mathematical Alphanumeric Symbols” (np. 𝐏𝐫𝐨𝐦𝐨𝐜𝐣𝐚) zamiast zwykłych liter z pogrubieniem w CSS. To udokumentowany błąd F71.",
    why: "Czytnik ekranu nie rozpozna słowa — przeczyta nazwy symboli („matematyczna pogrubiona wielka litera P…”) albo nic.",
    fix: "Użyj zwykłych liter i nadaj styl w CSS (font-weight, font-style). Jeśli znaki muszą zostać — dodaj tekst alternatywny (aria-label na elemencie z właściwą rolą).",
    occurrences: q.lookalike.map((o) => ({ ...o, note: `„${o.text}”` })),
  });
  return F;
}

export function qualityFindings(q, axeBP, ownRaw) {
  const F = [];
  if (!q) return F;
  const add = (f) => F.push({ source: "own", kind: "quality", ...f });
  const n = (list) => list.length;
  if (n(q.ariaDup)) add({
    id: "aria-label-duplicates-text", level: "noise",
    title: `aria-label powtarza widoczny tekst — ${n(q.ariaDup)}×`,
    basis: "Understanding 2.5.3: aria-label i aria-labelledby nadpisują widoczny tekst; gdy widoczna etykieta istnieje, aria-label należy unikać.",
    what: "Element ma nazwę z aria-label/aria-labelledby identyczną z jego widocznym tekstem. Atrybut nic nie wnosi.",
    why: "Przy zmianie tekstu na stronie aria-label często zostaje stary — wtedy czytnik i sterowanie głosem mówią co innego, niż widać (2.5.3).",
    fix: "Usuń aria-label — nazwa wyliczy się z widocznego tekstu.",
    occurrences: q.ariaDup.map((o) => ({ ...o, note: `${o.attr}: „${o.name}”` })),
  });
  if (n(q.ariaNotFirst)) add({
    id: "aria-label-not-first", level: "noise",
    title: `Widoczny tekst nie jest na początku nazwy — ${n(q.ariaNotFirst)}×`,
    basis: "Understanding 2.5.3, uwaga: dobrą praktyką jest umieszczenie tekstu etykiety na początku nazwy.",
    what: "Nazwa dostępna zawiera widoczny tekst, ale dopiero w środku lub na końcu.",
    why: "Sterowanie głosem dopasowuje się do początku nazwy, a czytnik zaczyna od dopisku zamiast od tego, co widać.",
    fix: "Przestaw kolejność: najpierw widoczny tekst, potem doprecyzowanie, np. „Sprawdź – oferta telewizji”.",
    table: { head: ["Widoczny tekst", "Nazwa dostępna"], rows: q.ariaNotFirst.map((o) => [o.visible, o.name]) },
    occurrences: q.ariaNotFirst,
  });
  if (n(q.roleWord)) add({
    id: "role-word-in-name", level: "noise",
    title: `Słowo roli powtórzone w nazwie — ${n(q.roleWord)}×`,
    basis: "Rola jest ogłaszana automatycznie (4.1.2) — powtarzanie jej w nazwie to szum.",
    what: "Nazwa zawiera słowo, które czytnik i tak wypowie jako rolę (np. „Link …”, „Przycisk …”).",
    why: "Użytkownik słyszy „link, Link www.speedtest.pl” albo „przycisk, Przycisk zamknij” — dłużej i bez nowej informacji.",
    fix: "Usuń słowo roli z nazwy (aria-label lub tekstu), np. „www.speedtest.pl” zamiast „Link www.speedtest.pl”.",
    table: { head: ["Rola", "Nazwa (co usłyszy czytnik)"], rows: q.roleWord.map((o) => [o.role, o.name]) },
    occurrences: q.roleWord,
  });
  if (n(q.stateInName)) add({
    id: "state-in-name", level: "risk",
    title: `Stan wpisany tekstem w nazwę — ${n(q.stateInName)}×`,
    basis: "4.1.2 Name, Role, Value: stany (wyłączony, wybrany, rozwinięty…) muszą być dostępne programowo, nie tylko jako tekst. Do weryfikacji — poza oceną.",
    what: "Nazwa kontrolki zawiera słowo opisujące stan (np. „disabled”, „wybrany”). Stan powinien być atrybutem (disabled, aria-disabled, aria-selected, aria-expanded…), a nie częścią nazwy.",
    why: "Czytnik przeczyta „disabled” jako część nazwy (często w obcym języku), ale nie ogłosi stanu — a gdy stan się zmieni, tekst zostanie nieaktualny.",
    fix: "Usuń słowo stanu z nazwy i ustaw właściwy atrybut stanu.",
    table: { head: ["Nazwa", "Słowo stanu", "Stan ustawiony programowo?"], rows: q.stateInName.map((o) => [o.name, o.word, o.hasState ? "tak (słowo jest zbędne)" : "**nie** — stan tylko w tekście"]) },
    occurrences: q.stateInName,
  });
  if (n(q.redundantTitle)) {
    const deco = q.redundantTitle.filter((o) => o.kind === "decorative");
    const KIND = { url: "title = adres linku", same: "title = nazwa / tekst", decorative: "title na obrazie dekoracyjnym (alt=\"\")" };
    add({
      id: "redundant-title", level: deco.length ? "risk" : "noise",
      title: `Atrybut title powtarza treść — ${n(q.redundantTitle)}×`,
      basis: "H33: title tylko uzupełnia nazwę; H67: obraz dekoracyjny ma pusty alt i brak title.",
      what: "Atrybut title powtarza nazwę elementu albo adres linku, lub stoi na obrazie oznaczonym jako dekoracyjny.",
      why: "Część czytników odczytuje title jako opis — użytkownik słyszy to samo dwa razy albo cały adres URL. Title na obrazie z alt=\"\" może sprawić, że „dekoracja” zostanie jednak ogłoszona.",
      fix: "Usuń zbędny title. Jeśli ma coś dodawać — niech dodaje nową informację (np. „otwiera się w nowej karcie”).",
      table: { head: ["Rodzaj", "title"], rows: q.redundantTitle.map((o) => [KIND[o.kind], o.title]) },
      occurrences: q.redundantTitle,
    });
  }
  // zbędna rola (taka sama jak domyślna) — IBM aria_role_redundant (reguła własna usunięta po teście zgodności)
  if (n(q.roleConflict)) add({
    id: "role-conflicts-native", level: "risk",
    title: `Rola ARIA zmienia natywny element — ${n(q.roleConflict)}×`,
    basis: "4.1.2 / 1.3.1 — rola musi zgadzać się z zachowaniem. Do weryfikacji, poza oceną.",
    what: "Natywny element interaktywny lub nagłówek ma inną rolę niż domyślna (np. <a href role=\"button\">, <h2 role=\"button\">).",
    why: "Rola obiecuje zachowanie, którego element nie ma: link-„przycisk” nie reaguje na Spację, nagłówek z inną rolą znika z listy nagłówków.",
    fix: "Użyj właściwego elementu (<button> zamiast <a role=\"button\">) albo dopisz obsługę klawiszy oczekiwaną dla tej roli.",
    table: { head: ["Element", "Rola domyślna", "Rola ustawiona"], rows: q.roleConflict.map((o) => [`<${o.tag}>`, o.implicit, o.role]) },
    occurrences: q.roleConflict,
  });
  if (n(q.nameOnGeneric)) add({
    id: "name-on-generic", level: "risk",
    title: `aria-label na elemencie bez roli (zostanie zignorowany) — ${n(q.nameOnGeneric)}×`,
    basis: "ARIA 1.2: nadawanie nazwy elementom o roli generic/paragraph itp. jest zabronione. axe zgłasza to tylko jako „do weryfikacji” (aria-prohibited-attr).",
    what: "aria-label/aria-labelledby stoi na <div>, <span>, <p> itp. bez roli. Większość czytników tę nazwę pomija.",
    why: "Autor sądzi, że coś opisał, a użytkownik czytnika tego nie usłyszy.",
    fix: "Daj elementowi właściwą rolę (np. role=\"region\" z nazwą, role=\"img\") albo przenieś tekst do widocznej treści lub ukrytego tekstu (.sr-only).",
    table: { head: ["Etykieta, która przepadnie"], rows: q.nameOnGeneric.map((o) => [o.label]) },
    occurrences: q.nameOnGeneric,
  });
  if (n(q.adjacentLinks)) add({
    id: "adjacent-duplicate-links", level: "noise",
    title: `Sąsiednie linki do tego samego adresu — ${n(q.adjacentLinks)}×`,
    basis: "Technika H2: łączenie sąsiadujących linków-obrazków i linków tekstowych do tego samego zasobu (2.4.4, 2.4.9).",
    what: "Dwa linki obok siebie (np. obrazek i tytuł karty) prowadzą w to samo miejsce.",
    why: "Dwa przystanki klawiszem Tab i dwa odczyty tego samego celu; na liście linków czytnika cel pojawia się podwójnie.",
    fix: "Połącz w jeden link (obrazek z alt=\"\" + tekst w jednym <a>) albo wyłącz jeden z nich z kolejności Tab i ukryj przed czytnikiem (tabindex=\"-1\" aria-hidden=\"true\").",
    table: { head: ["Pierwszy link", "Drugi link", "Adres"], rows: q.adjacentLinks.map((o) => [o.first || "(bez nazwy)", o.second || "(bez nazwy)", o.href.replace(/^https?:\/\/[^/]+/, "") || o.href]) },
    occurrences: q.adjacentLinks,
  });
  if (q.skipLinks.length > 1) add({
    id: "duplicate-skip-links", level: "noise",
    title: `Kilka linków „przejdź do treści” — ${q.skipLinks.length}`,
    basis: "2.4.1 Bypass Blocks wymaga jednego działającego mechanizmu; 3.2.4 — ta sama funkcja powinna mieć jedną, spójną nazwę.",
    what: "Na stronie jest kilka linków pomijających o podobnym celu.",
    why: "Użytkownik klawiatury musi przejść przez każdy z nich; różne nazwy (np. w dwóch językach) sugerują różne funkcje.",
    fix: "Zostaw jeden link „Przejdź do treści” jako pierwszy element strony, w języku strony.",
    table: { head: ["Rola", "Nazwa", "Cel"], rows: q.skipLinks.map((o) => [o.role, o.name, o.href ? o.href.replace(/^https?:\/\/[^/]+/, "") : "—"]) },
    occurrences: q.skipLinks,
  });
  if (n(q.selfLinks)) add({
    id: "self-link-menu", level: "risk",
    title: `Link prowadzi do bieżącej strony (href="#" lub ten sam adres) — ${n(q.selfLinks)}×`,
    basis: "4.1.2 Name, Role, Value — element otwierający menu to przycisk (aria-expanded), nie link. Do weryfikacji, poza oceną.",
    what: "Link wskazuje na stronę, na której użytkownik już jest. Najczęściej to wyzwalacz menu lub akordeonu zrobiony z <a>.",
    why: "Czytnik zapowie „link”, więc użytkownik spodziewa się przejścia na inną stronę — a dostaje rozwinięte menu (albo nic). Brak aria-expanded ukrywa, czy menu jest otwarte.",
    fix: "Jeśli element otwiera menu — użyj <button aria-expanded=\"false\" aria-controls=\"…\">. Jeśli to prawdziwy link do bieżącej strony — oznacz go aria-current=\"page\".",
    table: { head: ["Nazwa", "href", "aria-expanded / aria-haspopup"], rows: q.selfLinks.map((o) => [o.name || "(bez nazwy)", o.href || "—", o.expanded || o.popup ? "tak" : "**brak**"]) },
    occurrences: q.selfLinks,
  });
  if (n(q.tabindexNon)) add({
    id: "tabindex-noninteractive", level: "risk",
    title: `tabindex na elemencie nieinteraktywnym — ${n(q.tabindexNon)}×`,
    basis: "F44 / 2.4.3 Focus Order — dodatkowe przystanki fokusu bez funkcji. Do weryfikacji, poza oceną.",
    what: "Nagłówek, akapit lub kontener bez roli interaktywnej ma tabindex ≥ 0, więc trafia do kolejności klawisza Tab.",
    why: "Puste przystanki spowalniają nawigację klawiaturą, a czytnik w trybie formularza ogłasza je bez sensownej roli.",
    fix: "Usuń tabindex. Jeśli element ma przyjmować fokus programowo (np. cel linku pomijającego) — użyj tabindex=\"-1\".",
    table: { head: ["Rola", "tabindex"], rows: q.tabindexNon.map((o) => [o.role, o.tabindex]) },
    occurrences: q.tabindexNon,
  });
  const altRed = [...q.altPrefix.map((o) => ({ ...o, why: "przedrostek „zdjęcie/obraz/ikona…”" })), ...q.altCaption.map((o) => ({ ...o, why: "alt = podpis <figcaption>" })),
    ...(ownRaw ? ownRaw.redundantAlt.map((o) => ({ ...o, why: "alt = tekst linku/przycisku" })) : [])];
  if (altRed.length) add({
    id: "alt-redundant", level: "noise",
    title: `Tekst alternatywny powtarza informację — ${altRed.length}×`,
    basis: "1.1.1 / F39 — alt ma przekazać treść obrazu; rolę „grafika” czytnik ogłasza sam.",
    what: "alt zaczyna się od słowa typu „Zdjęcie:”, „Ikona” albo powtarza tekst obok (podpis, tekst linku).",
    why: "Użytkownik słyszy „grafika, Zdjęcie: …” albo tę samą treść dwa razy („Promocja Promocja”).",
    fix: "Usuń przedrostek z alt. Jeśli tekst obok mówi to samo — ustaw alt=\"\".",
    table: { head: ["alt", "Powód"], rows: altRed.map((o) => [o.alt, o.why]) },
    occurrences: altRed,
  });
  if (n(q.symbols)) add({
    id: "symbols-in-name", level: "noise",
    title: `Symbole lub emoji w nazwach — ${n(q.symbols)}×`,
    basis: "Technika H86: emoji i symbole wymagają tekstu alternatywnego, bo są czytane na głos.",
    what: "Nazwa linku, przycisku lub nagłówka zawiera strzałkę, gwiazdkę lub emoji.",
    why: "Czytnik przeczyta np. „Więcej ofert strzałka w prawo” albo „ogień Hit tygodnia”.",
    fix: "Ozdobne symbole wstaw przez CSS albo owiń w <span aria-hidden=\"true\">.",
    table: { head: ["Rola", "Nazwa"], rows: q.symbols.map((o) => [o.role, o.name]) },
    occurrences: q.symbols,
  });
  if (n(q.describedDup)) add({
    id: "describedby-duplicates-name", level: "noise",
    title: `Opis (aria-describedby) powtarza nazwę — ${n(q.describedDup)}×`,
    basis: "Opis ma uzupełniać nazwę, nie ją powtarzać.",
    what: "Tekst wskazany przez aria-describedby jest taki sam jak nazwa elementu albo się w niej zawiera.",
    why: "Czytnik przeczyta tę samą treść dwa razy (najpierw nazwę, po chwili opis).",
    fix: "Usuń aria-describedby albo wskaż tekst, który dodaje nową informację (np. wymagania, format).",
    table: { head: ["Nazwa", "Opis"], rows: q.describedDup.map((o) => [o.name, o.description]) },
    occurrences: q.describedDup,
  });
  // axe best-practice — bez dubli z regułami własnymi (po numerze elementu)
  const ownRefs = new Set(F.flatMap((f) => (f.occurrences || []).map((o) => o.ref).filter(Boolean)));
  const RISK = new Set(["aria-allowed-role", "presentation-role-conflict", "label-title-only", "skip-link", "tabindex", "aria-dialog-name", "aria-text"]);
  for (const f of axeFindings(axeBP, "error")) {
    const occs = (f.occurrences || []).filter((o) => !o.ref || !ownRefs.has(o.ref));
    if (!occs.length) continue;
    F.push({ ...f, kind: "quality", level: RISK.has(f.id) ? "risk" : "noise", sc: [], basis: "axe-core, reguła z kategorii best-practice (poza WCAG)", title: `${f.title.replace(/ — \d+×$/, "")} — ${occs.length}×`, occurrences: occs });
  }
  return F;
}
// Regiony (punkty orientacyjne) — z drzewa dostępności z symulacji czytnika
// Numer telefonu zapisany ciągiem cyfr — czytnik zwykle przeczyta go jako jedną liczbę („dwieście dwadzieścia jeden milionów…”)
export function phoneDigitsQuality(s) {
  if (!s || !s.steps) return [];
  const hit = s.steps.map((st, k) => [st, k + 1]).filter(([st]) => st.ctx && st.ctx.digitsRun && st.ax && !st.axIgnored);
  if (!hit.length) return [];
  return [{
    id: "phone-digits-run", source: "own", kind: "quality", level: "noise",
    title: `Numer telefonu bez odstępów — ${hit.length}×`,
    basis: "Poza oceną WCAG — wymowa. Czytniki czytają długi ciąg cyfr jako jedną liczbę.",
    what: "Nazwa elementu to numer zapisany jednym ciągiem cyfr (np. 221234567).",
    why: "Czytnik zwykle przeczyta „dwieście dwadzieścia jeden milionów sto dwadzieścia trzy tysiące…” zamiast numeru — trudno go zapamiętać i wybrać.",
    fix: "Zapisz numer w grupach („22 123 45 67”, „601 110 000”); w href zostaw ciąg cyfr: <a href=\"tel:+48221234567\">22 123 45 67</a>.",
    table: { head: ["Nr Tab", "Co słychać"], rows: hit.map(([st, k]) => [String(k), st.ax.text]) },
    occurrences: hit.map(([st, k]) => ({ ...st, note: `Tab nr ${k}` })),
  }];
}

export function landmarkQuality(s) {
  if (!s || !s.lists || !s.lists.landmarks) return [];
  const L = s.lists.landmarks;
  const nested = L.filter((l) => (l.parents || []).includes(l.role) && ["navigation", "main", "banner", "contentinfo", "search"].includes(l.role));
  const typed = L.filter((l) => l.name && ({ navigation: /nawigacj|navigation|(^|\s)nav(\s|$)/i, search: /wyszukiw|search/i, form: /formularz|(^|\s)form(\s|$)/i, region: /(^|\s)(region|sekcja)(\s|$)/i, main: /(^|\s)main(\s|$)/i })[l.role]?.test(l.name));
  if (!nested.length && !typed.length) return [];
  const rows = [
    ...nested.map((l) => [`${l.label}${l.name ? ` „${l.name}”` : ""}`, `zagnieżdżony w: ${l.parents.map((r) => AX_LANDMARK[r] || r).join(" › ")}`]),
    ...typed.map((l) => [`${l.label} „${l.name}”`, "nazwa powtarza typ regionu"]),
  ];
  return [{
    id: "landmark-redundancy", source: "own", kind: "quality", level: "noise",
    title: `Nadmiarowe punkty orientacyjne — ${rows.length}×`,
    basis: "ARIA11 — regiony mają ułatwiać nawigację; zagnieżdżone lub powtórzone regiony tego samego typu ją utrudniają.",
    what: "Region tego samego typu jest zagnieżdżony w innym (np. nawigacja w nawigacji) albo jego nazwa powtarza typ („Nawigacja główna”).",
    why: "Na liście regionów czytnika (NVDA: D) pojawia się kilka „nawigacji” bez jasnego rozróżnienia, a nazwa z typem brzmi „nawigacja, Nawigacja główna”.",
    fix: "Zostaw jeden region na dany blok; wewnętrzne <nav> zamień na listy. Nazwy regionów: krótko, bez słowa typu (np. aria-label=\"Główna\", \"Stopka\").",
    table: { head: ["Region", "Problem"], rows },
    occurrences: [],
  }];
}
