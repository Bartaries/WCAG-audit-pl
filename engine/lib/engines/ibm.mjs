// IBM Equal Access Accessibility Checker (accessibility-checker-engine, Apache-2.0) — drugi otwarty silnik reguł.
// Uruchamiany w stronie jak axe; każdy wynik ma węzeł DOM, a zestaw „IBM_Accessibility” przypisuje reguły do kryteriów WCAG.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let aceSource = null;

// Wyniki „potencjalne” są u IBM bardzo liczne (np. widoczność fokusu dla każdego elementu) — bierzemy tylko te,
// które wnoszą coś, czego nie mierzymy sami. Widoczność i zasłonięcie fokusu sprawdzamy na żywo (sekcja 8).
export const IBM_POTENTIAL_KEEP = new Set([
  "text_sensory_misuse", "style_hover_persistent", "draggable_alternative_exists", "style_color_misuse",
  "text_whitespace_valid", "element_tabbable_visible", "a_text_purpose", "label_name_visible",
  "input_label_visible", "style_before_after_review",
]);
export const IBM_RECOMMEND_KEEP = new Set(["aria_role_redundant", "img_alt_redundant", "a_target_warning", "script_onclick_avoid", "aria_landmark_name_unique"]);

export async function runIbm({ page }) {
  if (!aceSource) aceSource = readFileSync(require.resolve("accessibility-checker-engine/ace.js"), "utf-8");
  try {
    if (!(await page.evaluate(() => !!window.ace).catch(() => false))) await page.addScriptTag({ content: aceSource });
    return await page.evaluate(async () => {
      const checker = new window.ace.Checker();
      const report = await checker.check(document, ["IBM_Accessibility"]);
      const g = checker.getGuidelines().find((x) => x.id === "IBM_Accessibility");
      const sc = {};
      for (const cp of g.checkpoints) for (const r of cp.rules || []) {
        if (/^\d\.\d+\.\d+$/.test(cp.num)) (sc[r.id] = sc[r.id] || []).push(cp.num);
      }
      const items = [];
      for (const x of report.results) {
        if (x.value[1] === "PASS") continue;
        const el = x.node && x.node.nodeType === 1 ? x.node : x.node && x.node.parentElement;
        const d = el ? window.__wa.describeEl(el) : null;
        items.push({ rule: x.ruleId, policy: x.value[0], confidence: x.value[1], reason: x.reasonId, message: x.message, sc: sc[x.ruleId] || [], ...(d || {}) });
      }
      return { items, version: window.ace.Config ? window.ace.Config.engineVersion || null : null };
    });
  } catch (e) {
    return { error: e.message.split("\n")[0], items: [] };
  }
}
