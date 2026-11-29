// Łączenie wyników silników: axe-core, WAVE, IBM Equal Access i reguły własne.
// Zasada: ten sam element + reguła równoważna (tabela EQUIV) = potwierdzenie (jeden wpis w raporcie, pole „wykryte przez”).
// Reguły axe potwierdza też IBM przy zgodnym kryterium WCAG na tym samym elemencie.
// Wyniki, których nie dał nikt inny, stają się osobnymi zgłoszeniami (pewne błędy silnika → błędy; ostrzeżenia → „to zależy”).
import { WAVE_SC, WAVE_PL } from "./engines/wave.mjs";
import { IBM_POTENTIAL_KEEP, IBM_RECOMMEND_KEEP } from "./engines/ibm.mjs";

export const ENGINE_NAMES = { own: "reguły własne", axe: "axe-core", wave: "WAVE", ibm: "IBM Equal Access" };

// id reguły (własnej lub axe) → równoważne identyfikatory WAVE / IBM
export const EQUIV = {
  // własne
  "html-lang": { wave: ["language_missing"], ibm: ["html_lang_valid", "html_lang_exists"] },
  "ambiguous-name": { wave: ["link_suspicious"], ibm: ["a_text_purpose"] },
  "placeholder-only": { wave: ["label_missing"], ibm: ["input_label_visible", "input_label_exists"] },
  "aria-widget-not-focusable": { ibm: ["element_tabbable_role_valid", "widget_tabbable_exists"] },
  "suspicious-alt": { wave: ["alt_suspicious"], ibm: ["img_alt_misuse"] },
  "possible-heading": { wave: ["heading_possible"], ibm: ["text_block_heading"] },
  "target-blank-no-warning": { ibm: ["a_target_warning"] },
  "heading-level-skip": { wave: ["heading_skipped"] },
  "empty-heading": { wave: ["heading_empty"], ibm: ["heading_content_exists"] },
  "spaced-letters": { ibm: ["text_whitespace_valid"] },
  "sensory-instructions": { ibm: ["text_sensory_misuse"] },
  "redundant-title": { wave: ["title_redundant", "image_title"], ibm: ["img_alt_null"] },
  "alt-redundant": { wave: ["alt_redundant"], ibm: ["img_alt_redundant"] },
  "redundant-role": { ibm: ["aria_role_redundant"] },
  "tabindex-noninteractive": { ibm: ["element_tabbable_role_valid"] },
  "heading-in-presentational": { ibm: ["aria_descendant_valid"] },
  "sr-focus-invisible": { ibm: ["element_tabbable_visible"] },
  "adjacent-duplicate-links": { wave: ["link_redundant"] },
  "mouse-only-handler": { wave: ["event_handler"], ibm: ["aria_eventhandler_role_valid", "element_mouseevent_keyboard", "script_onclick_avoid"] },
  "pointer-handler-unclear": { wave: ["event_handler"], ibm: ["aria_eventhandler_role_valid", "element_mouseevent_keyboard", "script_onclick_avoid"] },
  "focusable-no-key-handler": { wave: ["event_handler"], ibm: ["aria_eventhandler_role_valid", "element_mouseevent_keyboard", "script_onclick_avoid", "element_tabbable_role_valid"] },
  "name-on-generic": { ibm: ["aria_attribute_allowed", "aria_attribute_valid"] },
  "skip-link-broken": { wave: ["link_skip_broken", "link_internal_broken"] },
  "sr-label-in-name": { ibm: ["label_name_visible"] },
  "sr-focus-hidden-from-at": { ibm: ["aria_hidden_nontabbable"] },
  "landmark-redundancy": { ibm: ["aria_landmark_name_unique"] },
  "required-visual-only": { ibm: ["input_label_visible"] },
  // axe
  "color-contrast": { wave: ["contrast"], ibm: ["text_contrast_sufficient"] },
  "image-alt": { wave: ["alt_missing"], ibm: ["img_alt_valid"] },
  "link-name": { wave: ["link_empty", "alt_link_missing"], ibm: ["a_text_purpose"] },
  "button-name": { wave: ["button_empty"], ibm: ["aria_accessiblename_exists"] },
  "label": { wave: ["label_missing", "label_empty"], ibm: ["input_label_exists"] },
  "select-name": { wave: ["select_missing_label", "label_missing"], ibm: ["input_label_exists"] },
  "html-lang-valid": { wave: ["language_missing"], ibm: ["html_lang_valid"] },
  "html-has-lang": { wave: ["language_missing"], ibm: ["html_lang_exists"] },
  "document-title": { wave: ["title_invalid"], ibm: ["page_title_exists"] },
  "aria-hidden-focus": { ibm: ["aria_hidden_nontabbable"] },
  "label-content-name-mismatch": { ibm: ["label_name_visible"] },
  "target-size": { ibm: ["target_spacing_sufficient"] },
  "image-redundant-alt": { wave: ["alt_redundant"], ibm: ["img_alt_redundant"] },
  "aria-allowed-role": { ibm: ["aria_role_valid", "element_tabbable_role_valid", "img_alt_decorative"] },
  "landmark-unique": { ibm: ["aria_landmark_name_unique"] },
  "label-title-only": { wave: ["label_title"], ibm: ["input_label_visible"] },
  "meta-refresh": { wave: ["meta_refresh"], ibm: ["meta_redirect_optional"] },
  "frame-title": { ibm: ["frame_title_exists"] },
};

const IBM_PL = {
  html_lang_valid: "Błędny kod języka strony", text_contrast_sufficient: "Niewystarczający kontrast tekstu", label_name_visible: "Nazwa dostępna nie zawiera widocznej etykiety",
  aria_hidden_nontabbable: "Element w aria-hidden przyjmuje fokus", img_alt_null: "Obraz dekoracyjny z atrybutem title", img_alt_decorative: "Obraz oznaczony jako dekoracyjny ma tekst alternatywny",
  element_tabbable_role_valid: "Element w kolejności Tab ma nieodpowiednią rolę", aria_role_valid: "Niedozwolona rola ARIA dla elementu", aria_attribute_valid: "Niedozwolony atrybut ARIA",
  aria_eventhandler_role_valid: "Element z obsługą zdarzeń nie ma roli kontrolki", aria_descendant_valid: "Niedozwolone elementy potomne roli ARIA", aria_content_in_landmark: "Treść poza punktami orientacyjnymi",
  text_sensory_misuse: "Instrukcja oparta na cechach zmysłowych", style_hover_persistent: "Treść po najechaniu może znikać lub zasłaniać", draggable_alternative_exists: "Przeciąganie bez alternatywy",
  style_color_misuse: "Informacja przekazana tylko kolorem", text_whitespace_valid: "Spacje użyte do formatowania tekstu", element_tabbable_visible: "Element w kolejności Tab niewidoczny",
  a_text_purpose: "Link bez tekstu opisującego cel", input_label_visible: "Pole bez widocznej etykiety", aria_role_redundant: "Zbędna rola ARIA", img_alt_redundant: "Powtórzony tekst alternatywny",
  a_target_warning: "Link otwiera nowe okno bez uprzedzenia", script_onclick_avoid: "Obsługa onclick na elemencie niebędącym kontrolką", aria_landmark_name_unique: "Punkty orientacyjne bez unikalnych nazw",
  frame_title_exists: "Ramka bez tytułu", input_label_exists: "Pole bez etykiety", aria_accessiblename_exists: "Element bez nazwy dostępnej", widget_tabbable_exists: "Kontrolka nieosiągalna klawiszem Tab",
  widget_tabbable_single: "Kontrolka złożona z wieloma przystankami Tab", img_alt_valid: "Obraz bez tekstu alternatywnego",
};

// Alerty WAVE i reguły IBM, które opisują nadmiarowość lub dobre praktyki (nie wymogi WCAG) → sekcja 5, poza oceną
const WAVE_AS_QUALITY = new Set(["alt_redundant", "link_redundant", "title_redundant", "image_title", "alt_duplicate"]);
// (nazewnictwo regionów; aria-label na elemencie bez roli — niezgodne ze specyfikacją ARIA, ale bez wpływu na użytkownika,
// axe traktuje to jako „do weryfikacji”; niepuste przypadki łapie i tak reguła własna name-on-generic)
const IBM_AS_QUALITY = new Set(["aria_content_in_landmark", "aria_landmark_name_unique", "aria_attribute_valid"]);
const IBM_QUALITY_RE = /^aria_(navigation|complementary|banner|contentinfo|main|search|form|region|application|document|article|toolbar)_(label|labelled|single|unique|label_unique)/;
// Naruszenia IBM, które celowo pomijamy w regułach własnych (np. karta z onclick, ale z linkiem w środku) → do weryfikacji
// aria_id_unique: aria-controls do treści tworzonej dopiero po rozwinięciu (typowy, dopuszczalny wzorzec — axe ma na to wyjątek);
// svg_graphics_labelled: SVG wewnątrz elementu, który ma już nazwę
const IBM_FAIL_AS_REVIEW = new Set(["aria_eventhandler_role_valid", "element_tabbable_role_valid", "aria_id_unique", "svg_graphics_labelled"]);
const WAVE_ERROR_MODERATE = new Set(["aria_reference_broken", "label_multiple", "th_empty"]);
// Pary reguł WAVE ↔ IBM opisujących ten sam problem (potwierdzenie krzyżowe, gdy kryteria się nie pokrywają)
const CROSS = [["event_handler", "aria_eventhandler_role_valid"], ["event_handler", "element_mouseevent_keyboard"], ["alt_redundant", "img_alt_redundant"],
  ["image_title", "img_alt_null"], ["heading_possible", "text_block_heading"], ["label_missing", "input_label_exists"], ["contrast", "text_contrast_sufficient"],
  ["language_missing", "html_lang_valid"], ["alt_missing", "img_alt_valid"], ["link_empty", "a_text_purpose"]];
const crossPair = (w, i) => CROSS.some(([a, b]) => a === w && b === i);

const flatEngineItems = (wave, ibm) => {
  const items = [];
  if (wave && wave.categories) {
    for (const [cat, v] of Object.entries(wave.categories)) {
      if (!["error", "contrast", "alert"].includes(cat)) continue;
      for (const it of v.items) for (const o of it.occ) {
        items.push({ engine: "wave", id: it.id, cat, sc: WAVE_SC[it.id] || [], description: it.description, ref: o.ref || null, o, skip: o.sr === false || o.inConsent });
      }
    }
  }
  if (ibm && ibm.items) {
    for (const x of ibm.items) {
      // <img src="….svg" role="img"> to znane obejście dla Safari/VoiceOver — nie jest zbędną rolą
      if (x.rule === "aria_role_redundant" && /^<img\b/i.test(x.snippet || "") && /\brole="img"/i.test(x.snippet) && /\.svg\b/i.test(x.snippet)) continue;
      const keep = (x.policy === "VIOLATION" && x.confidence === "FAIL") || (x.confidence === "POTENTIAL" && IBM_POTENTIAL_KEEP.has(x.rule)) ||
        (x.policy === "RECOMMENDATION" && IBM_RECOMMEND_KEEP.has(x.rule));
      if (!keep) continue;
      items.push({ engine: "ibm", id: x.rule, cat: x.policy === "RECOMMENDATION" ? "recommendation" : x.confidence === "FAIL" ? "fail" : "potential",
        sc: x.sc || [], description: x.message, ref: x.ref || null, o: x, skip: x.sr === false || x.inConsent });
    }
  }
  return items;
};

const overlap = (a, b) => (a || []).some((x) => (b || []).includes(x));

// Zgłoszenia powstające dopiero po przejściu Tabem — ich odpowiedniki w WAVE/IBM czekają na drugi przebieg
export const POST_TAB_IDS = ["sr-focus-invisible", "sr-focus-hidden-from-at", "sr-label-in-name", "skip-link-broken", "skip-link-misleading", "landmark-redundancy", "focus-obscured", "focus-partly-obscured"];

export function createMerger(wave, ibm) {
  const items = flatEngineItems(wave, ibm);
  const byRef = new Map();
  for (const it of items) { if (!it.ref) continue; if (!byRef.has(it.ref)) byRef.set(it.ref, []); byRef.get(it.ref).push(it); }
  const reserved = new Set(POST_TAB_IDS.flatMap((id) => Object.values(EQUIV[id] || {}).flat()));

  // Oznacz potwierdzenia: f.by = { silnik: liczba wystąpień }, o.by = [silniki] dla każdego wystąpienia
  function confirm(findings) {
    for (const f of findings) {
      const primary = ["axe", "wave", "ibm"].includes(f.source) ? f.source : "own";
      const eq = EQUIV[f.id] || {};
      const matches = (it) => (eq[it.engine] || []).includes(it.id) || (primary === "axe" && it.engine === "ibm" && overlap(f.sc, it.sc));
      f.by = f.by || { [primary]: Math.max(1, (f.occurrences || []).length) };
      const occ = (f.occurrences || []).filter((o) => o.ref);
      if (occ.length) {
        for (const o of occ) {
          const by = new Set(o.by || [primary]);
          for (const r of [o.ref, ...(o.altRefs || [])]) for (const it of byRef.get(r) || []) if (matches(it)) { it.used = true; by.add(it.engine); }
          o.by = [...by];
        }
        for (const e of ["wave", "ibm"]) if (e !== primary) { const n = occ.filter((o) => o.by.includes(e)).length; if (n) f.by[e] = n; }
      } else if (Object.keys(eq).length) {
        // zgłoszenie bez wskazania elementów (np. język strony) — potwierdza je równoważna reguła na dowolnym elemencie
        for (const it of items) if (matches(it)) { it.used = true; f.by[it.engine] = (f.by[it.engine] || 0) + 1; }
      }
    }
  }

  // Wyniki tylko z WAVE / IBM → nowe zgłoszenia, pogrupowane po regule. phase: "pre" (bez zarezerwowanych) | "post" (reszta)
  function leftovers(phase) {
    const left = items.filter((it) => !it.used && !it.skip && !it.emitted && (phase === "post" || !reserved.has(it.id)));
    left.forEach((it) => { it.emitted = true; });
    const waveLeft = left.filter((it) => it.engine === "wave");
    for (const it of left) {
      if (it.engine !== "ibm" || !it.ref) continue;
      const w = waveLeft.find((x) => x.ref === it.ref && (overlap(x.sc, it.sc) || crossPair(x.id, it.id)));
      if (w) { (w.confirm = w.confirm || new Set()).add("ibm"); it.dupOf = w; }
    }
    const groups = new Map();
    for (const it of left) {
      if (it.dupOf) continue;
      const k = `${it.engine}:${it.id}:${it.cat}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const created = { errors: [], warnings: [], review: [], quality: [] };
    for (const [k, g] of groups) {
      const [engine, id, cat] = k.split(":");
      const first = g[0];
      const sc = first.sc;
      let kind, severity, target;
      if (engine === "wave") {
        if (cat === "error" || cat === "contrast") { kind = "error"; severity = WAVE_ERROR_MODERATE.has(id) ? "moderate" : "serious"; target = "errors"; }
        else if (!sc.length || WAVE_AS_QUALITY.has(id)) { kind = "quality"; target = "quality"; }
        else { kind = "warning"; severity = "moderate"; target = "warnings"; }
      } else if (IBM_AS_QUALITY.has(id) || IBM_QUALITY_RE.test(id)) { kind = "quality"; target = "quality"; }
      else if (cat === "fail" && IBM_FAIL_AS_REVIEW.has(id)) { kind = "review"; severity = "moderate"; target = "review"; }
      else if (cat === "fail") { kind = "error"; severity = "serious"; target = "errors"; }
      else if (cat === "potential") { kind = "review"; severity = "moderate"; target = "review"; }
      else { kind = "quality"; target = "quality"; }
      const name = engine === "wave" ? (WAVE_PL[id] || first.description) : (IBM_PL[id] || first.description);
      const occ = g.map((it) => ({ ...it.o, ref: it.ref, by: [engine, ...(it.confirm ? [...it.confirm] : [])],
        note: engine === "wave" ? (it.o.text ? `„${it.o.text}”` : "") : it.o.message }));
      const by = { [engine]: occ.length };
      const conf = occ.filter((o) => o.by.length > 1).length;
      if (conf) by[engine === "wave" ? "ibm" : "wave"] = conf;
      created[target].push({
        id: `${engine}:${id}`, source: engine, kind, severity, level: kind === "quality" ? "noise" : undefined,
        title: `${name} — ${occ.length}×`, sc, by,
        basis: kind === "quality" ? `${ENGINE_NAMES[engine]} (${engine === "wave" ? "alert bez przypisanego kryterium WCAG" : "rekomendacja"})` : undefined,
        what: engine === "wave"
          ? `${first.description} — wynik silnika WAVE (WebAIM), kategoria ${cat === "error" ? "Errors" : cat === "contrast" ? "Contrast" : "Alerts"}.`
          : `${first.description} — wynik IBM Equal Access (reguła ${id}, ${cat === "fail" ? "naruszenie" : cat === "potential" ? "potencjalne naruszenie — wymaga oceny" : "rekomendacja"}).`,
        why: kind === "warning" ? "TO ZALEŻY: alert WAVE wskazuje miejsce do ręcznej oceny." : kind === "review" ? "IBM nie rozstrzyga tego automatycznie — sprawdź ręcznie." : undefined,
        fix: engine === "wave" ? "Szczegóły i sposób naprawy: panel WAVE → ikona → „Reference”." : `Opis reguły ${id}: https://www.ibm.com/able/requirements/checker-rule-sets`,
        occurrences: occ,
      });
    }
    return created;
  }
  return { confirm, leftovers, items };
}

// „Wykryte przez: axe-core ✓ · WAVE ✓ (2/3) · IBM —”. Silnik bez odpowiedniej reguły nie jest pokazywany
// („—” znaczy: silnik ma taką regułę i tego miejsca nie zgłosił).
export function byLine(f, enginesRan) {
  if (!f.by) return "";
  const primary = ["axe", "wave", "ibm"].includes(f.source) ? f.source : "own";
  const eq = EQUIV[f.id] || {};
  const total = Math.max(1, (f.occurrences || []).filter((o) => o.ref).length || 1);
  const parts = [`${ENGINE_NAMES[primary]} ✓`];
  for (const e of ["wave", "ibm"]) {
    if (e === primary || !enginesRan[e]) continue;
    const comparable = eq[e] || (primary === "axe" && e === "ibm") || f.by[e];
    if (!comparable) continue;
    const n = f.by[e] || 0;
    parts.push(`${ENGINE_NAMES[e]} ${n ? "✓" : "—"}${n && total > 1 && n < total ? ` (${n}/${total})` : ""}`);
  }
  return parts.join(" · ");
}
