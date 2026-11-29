// WAVE (WebAIM) — prawdziwe wyniki z wtyczki WAVE załadowanej w przeglądarce (engine/vendor/wave).
// Wtyczkę uruchamiamy programowo (serviceworker.func.runWave), silnik WAVE zostawia wyniki w window.wave.results
// w tej samej strukturze co WAVE API. To nieudokumentowane wnętrze wtyczki — po aktualizacji WAVE sprawdź tests/run_tests.sh.

// Przypisanie identyfikatorów WAVE do kryteriów WCAG (wg dokumentacji ikon WAVE, WebAIM)
export const WAVE_SC = {
  // błędy
  alt_missing: ["1.1.1"], alt_link_missing: ["1.1.1", "2.4.4"], alt_spacer_missing: ["1.1.1"], alt_input_missing: ["1.1.1"],
  alt_area_missing: ["1.1.1", "2.4.4"], alt_map_missing: ["1.1.1"], longdesc_invalid: ["1.1.1"],
  label_missing: ["1.3.1", "3.3.2", "4.1.2"], label_empty: ["1.3.1", "3.3.2", "4.1.2"], label_multiple: ["1.3.1", "3.3.2"],
  select_missing_label: ["1.3.1", "3.3.2", "4.1.2"], title_invalid: ["2.4.2"], language_missing: ["3.1.1"],
  meta_refresh: ["2.2.1", "2.2.4", "3.2.5"], heading_empty: ["1.3.1", "2.4.6"], button_empty: ["1.1.1", "2.4.4", "4.1.2"],
  link_empty: ["2.4.4", "4.1.2"], link_skip_broken: ["2.1.1", "2.4.1"], th_empty: ["1.3.1"], blink: ["2.2.2"], marquee: ["2.2.2"],
  aria_reference_broken: ["1.3.1", "4.1.2"], aria_menu_broken: ["2.1.1", "4.1.2"],
  // kontrast
  contrast: ["1.4.3"],
  // alerty
  alt_suspicious: ["1.1.1"], alt_redundant: ["1.1.1"], alt_duplicate: ["1.1.1"], alt_long: ["1.1.1"], longdesc: ["1.1.1"],
  image_title: ["1.1.1"], label_orphaned: ["1.3.1", "3.3.2"], label_title: ["1.3.1", "3.3.2"], fieldset_missing: ["1.3.1", "3.3.2"],
  legend_missing: ["1.3.1", "3.3.2"], heading_missing: ["1.3.1", "2.4.1"], h1_missing: ["1.3.1", "2.4.6"], heading_skipped: ["1.3.1"],
  heading_possible: ["1.3.1"], table_layout: ["1.3.1"], table_caption_possible: ["1.3.1"], list_possible: ["1.3.1"],
  text_small: ["1.4.4"], text_justified: ["1.4.8"], underline: ["1.4.1"], link_internal_broken: ["2.4.1"],
  link_suspicious: ["2.4.4"], link_redundant: ["2.4.4"], audio_video: ["1.2.1", "1.2.2"], html5_video_audio: ["1.2.1", "1.2.2"],
  youtube_video: ["1.2.2"], event_handler: ["2.1.1"], javascript_jumpmenu: ["3.2.2"], tabindex: ["2.4.3"], region_missing: ["1.3.1", "2.4.1"],
  title_redundant: [], link_word: [], link_pdf: [], link_excel: [], link_powerpoint: [], link_document: [], accesskey: [], noscript: [],
};

// Polskie nazwy najczęstszych pozycji WAVE (pozostałe — opis angielski z WAVE)
export const WAVE_PL = {
  alt_missing: "Brak tekstu alternatywnego", alt_link_missing: "Obrazek-link bez tekstu alternatywnego", label_missing: "Pole bez etykiety",
  label_empty: "Pusta etykieta pola", language_missing: "Brak lub błędny język strony", heading_empty: "Pusty nagłówek",
  button_empty: "Pusty przycisk", link_empty: "Pusty link", link_skip_broken: "Niedziałający link pomijający", contrast: "Bardzo niski kontrast",
  alt_suspicious: "Podejrzany tekst alternatywny", alt_redundant: "Powtórzony tekst alternatywny", image_title: "Obraz z atrybutem title",
  heading_skipped: "Pominięty poziom nagłówka", heading_possible: "Możliwy nagłówek", link_internal_broken: "Link wewnętrzny do nieistniejącego celu",
  link_suspicious: "Podejrzany tekst linku", link_redundant: "Powtórzony link (sąsiedni do tego samego celu)", event_handler: "Obsługa zdarzeń zależna od urządzenia",
  title_redundant: "Powtórzony tekst w title", text_small: "Bardzo mały tekst", text_justified: "Tekst wyjustowany", underline: "Podkreślony tekst (nie link)",
  link_pdf: "Link do PDF", link_word: "Link do dokumentu Word", region_missing: "Brak regionów (punktów orientacyjnych)", h1_missing: "Brak nagłówka H1",
  javascript_jumpmenu: "Menu przełączające stronę przy zmianie wyboru", alt_spacer_missing: "Obrazek-odstępnik bez tekstu alternatywnego",
  noscript: "Element noscript", html5_video_audio: "Wideo lub audio HTML5", youtube_video: "Wideo YouTube", audio_video: "Plik audio lub wideo",
  alt_input_missing: "Przycisk-obrazek bez tekstu alternatywnego", alt_area_missing: "Obszar mapy bez tekstu alternatywnego", select_missing_label: "Lista wyboru bez etykiety",
  meta_refresh: "Automatyczne odświeżanie lub przekierowanie", title_invalid: "Brak lub pusty tytuł strony", link_document: "Link do dokumentu",
  link_excel: "Link do arkusza Excel", link_powerpoint: "Link do prezentacji PowerPoint", alt_long: "Długi tekst alternatywny", alt_duplicate: "Powtórzony tekst alternatywny obok",
  table_layout: "Tabela użyta do układu", list_possible: "Możliwa lista", tabindex: "Dodatni tabindex", label_orphaned: "Osierocona etykieta",
  label_title: "Pole opisane tylko atrybutem title", fieldset_missing: "Brak fieldset dla grupy pól", aria_reference_broken: "Zepsute odwołanie ARIA",
};

export const WAVE_CATEGORIES = [
  ["error", "🔴 Errors", "błędy"], ["contrast", "🟨 Contrast", "kontrast"], ["alert", "🟡 Alerts", "alerty"],
  ["feature", "🟢 Features", "elementy poprawne"], ["structure", "🔵 Structure", "struktura"], ["aria", "🟣 ARIA", "ARIA"],
];

// Uruchomienie WAVE na bieżącej karcie, odczyt wyników, przypisanie elementów, reset (usunięcie ikon WAVE ze strony)
export async function runWave({ page, context }) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith("chrome-extension://"));
  if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 8000 }).catch(() => null);
  if (!sw) return { error: "nie znaleziono wtyczki WAVE w przeglądarce" };
  const toggle = () => sw.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({}); // eslint-disable-line no-undef
    const t = tabs.find((x) => x.url === u) || tabs.find((x) => x.active) || tabs[0];
    await serviceworker.func.runWave(t.id, t.url); // eslint-disable-line no-undef
  }, page.url());
  try {
    await toggle();
    await page.waitForFunction(() => window.wave && window.wave.results && window.wave.results.success === true, null, { timeout: 45000 });
    const data = await page.evaluate(() => {
      const r = window.wave.results;
      const out = { stats: r.statistics, categories: {} };
      for (const [cat, v] of Object.entries(r.categories || {})) {
        out.categories[cat] = { count: v.count, items: [] };
        for (const [id, it] of Object.entries(v.items || {})) {
          const occ = (it.xpaths || []).map((xp, i) => {
            let el = null;
            try { el = document.evaluate(xp, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; } catch { /* zła ścieżka */ }
            // tylko numer elementu — opis (fragment kodu) dopiero po resecie WAVE, bez wstrzykniętych ikon
            return { xpath: xp, text: (it.text || [])[i] || "", hidden: !!(it.hidden || [])[i], ref: el && el.nodeType === 1 ? window.__wa.reg(el) : null };
          });
          out.categories[cat].items.push({ id, description: it.description, count: it.count, occ });
        }
      }
      return out;
    });
    // reset: drugie uruchomienie wyłącza WAVE i usuwa ikony, panel i skrypt ze strony
    await toggle();
    await page.waitForFunction(() => !document.getElementById("wavescript") && !document.querySelector(".wave5icon"), null, { timeout: 5000 }).catch(() => {});
    const refs = Object.values(data.categories).flatMap((c) => c.items.flatMap((it) => it.occ.map((o) => o.ref))).filter(Boolean);
    const desc = await page.evaluate((list) => Object.fromEntries(list.map((r) => {
      const el = window.__wa.refEl(r);
      return [r, el ? window.__wa.describeEl(el) : null];
    })), [...new Set(refs)]);
    for (const c of Object.values(data.categories)) for (const it of c.items) for (const o of it.occ) if (o.ref && desc[o.ref]) Object.assign(o, desc[o.ref]);
    return data;
  } catch (e) {
    await toggle().catch(() => {});
    return { error: e.message.split("\n")[0] };
  }
}
