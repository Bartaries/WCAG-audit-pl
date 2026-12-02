// Inspektor: pomiary na żądanie dla wybranego elementu i propozycje poprawionego kodu („stan docelowy”).
import { PNG } from "pngjs";
import { focusClip, sideBySide } from "./visual.mjs";

const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const x = Math.max(a, b), y = Math.min(a, b); return (x + 0.05) / (y + 0.05); };

// 2.4.7 / 2.4.13 — wskaźnik fokusu: zrzut bez fokusu (B) i z wymuszonym :focus / :focus-visible (A).
// Kontrast liczony piksel po pikselu między stanem z fokusem a bez (definicja 2.4.13: zmiana o kontraście ≥ 3:1),
// powierzchnia porównywana z obwodem 2 px elementu bez fokusu.
export async function measureFocus({ page, cdp }) {
  // pomiar sam przenosi i zdejmuje fokus — na ten czas wycisz dziennik i śledzenie fokusu
  await page.evaluate(() => window.__waInsp && window.__waInsp.mute(true));
  try { return await measureFocusInner({ page, cdp }); } finally { await page.waitForTimeout(120); await page.evaluate(() => window.__waInsp && window.__waInsp.mute(false)).catch(() => {}); }
}
async function measureFocusInner({ page, cdp }) {
  const rect = await page.evaluate(() => { const el = window.__waSel; if (!el) return null; el.scrollIntoView({ block: "center", behavior: "instant" }); const a = document.activeElement; if (a && a.blur) a.blur(); const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; });
  if (!rect) return { error: "Najpierw wybierz element." };
  const ref = await page.evaluate(() => window.__wa.reg(window.__waSel));
  await page.waitForTimeout(150);
  const before = await focusClip(page, ref, 10);
  const { result } = await cdp.send("Runtime.evaluate", { expression: "window.__waSel" });
  await cdp.send("DOM.enable").catch(() => {});
  await cdp.send("CSS.enable").catch(() => {});
  await cdp.send("DOM.getDocument", { depth: 0 }).catch(() => {});
  let nodeId = null;
  try { ({ nodeId } = await cdp.send("DOM.requestNode", { objectId: result.objectId })); } catch { /* brak */ }
  if (nodeId) await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["focus", "focus-visible", "focus-within"] }).catch(() => {});
  // także prawdziwy fokus (część stron dodaje klasę w JS przy focus); focusVisible — jak po klawiaturze
  await page.evaluate(() => { try { window.__waSel.focus({ preventScroll: true, focusVisible: true }); } catch { /* brak */ } });
  await page.waitForTimeout(250);
  const after = await focusClip(page, ref, 10);
  if (nodeId) await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] }).catch(() => {});
  await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
  await cdp.send("Runtime.releaseObject", { objectId: result.objectId }).catch(() => {});
  if (!before || !after) return { error: "Element poza ekranem lub bez rozmiaru — nie da się zmierzyć." };
  const A = PNG.sync.read(after.buf), B = PNG.sync.read(before.buf);
  if (A.width !== B.width || A.height !== B.height) return { error: "Element zmienił rozmiar przy fokusie — porównaj zrzut ręcznie.", image: sideBySide(after, before).toString("base64") };
  let changed = 0, strong3 = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d <= 8) continue;
    changed++;
    if (ratio(lum(A.data[i], A.data[i + 1], A.data[i + 2]), lum(B.data[i], B.data[i + 1], B.data[i + 2])) >= 3) strong3++;
  }
  const required = Math.round(4 * (rect.w + rect.h)); // obwód 2 px: 2·(2w + 2h)
  return {
    image: sideBySide(after, before).toString("base64"),
    changed, strong3, required,
    visible: changed >= 12,                      // 2.4.7 (AA): jakakolwiek widoczna zmiana
    aaa: strong3 >= required,                    // 2.4.13 (AAA): powierzchnia ≥ obwód 2 px i kontrast zmiany ≥ 3:1
  };
}

// „Stan docelowy” — propozycje poprawek dla typowych problemów (na podstawie danych z inspectEl i drzewa dostępności)
const esc = (s) => String(s).replace(/"/g, "&quot;");
export function fixSuggestions(d) {
  const x = d.data, out = [];
  if (!x) return out;
  const attrs = Object.fromEntries(x.attrs);
  const hd = x.handlers || {};
  const clickable = (hd.pointer || []).length || (d.listeners || []).some((l) => /^(click|mousedown|pointerdown)/.test(l));
  const interactive = ["button", "link", "checkbox", "radio", "tab", "menuitem", "switch", "combobox", "textbox", "option"].includes(x.role);
  const visibleText = (x.text || "").trim();
  const openTag = (x.outerHTML.match(/^<[^>]+>/) || [""])[0];
  const inner = x.outerHTML.slice(openTag.length, x.outerHTML.length - (`</${x.tag}>`).length);

  if (["div", "span", "li", "td", "p", "i", "img", "svg"].includes(x.tag) && !attrs.role && clickable) {
    const keep = x.attrs.filter(([k]) => /^(class|id|data-|aria-)/.test(k) && k !== "tabindex").map(([k, v]) => ` ${k}="${esc(v)}"`).join("");
    out.push({ title: "Element działa po kliknięciu, ale nie jest kontrolką — użyj przycisku", sc: ["2.1.1", "4.1.2"],
      code: `<button type="button"${keep}>${inner.length < 400 ? inner : (visibleText || "…")}</button>`,
      note: "Jeśli kliknięcie przenosi na inną stronę, użyj <a href=\"…\"> zamiast <button>. Usuń obsługę klawiszy dodaną ręcznie — przycisk ma ją wbudowaną." });
  }
  if (x.role && ["div", "span"].includes(x.tag) && ["button", "link"].includes(x.role)) {
    out.push({ title: `Natywny element zamiast role="${x.role}"`, sc: ["4.1.2"],
      code: x.role === "button" ? `<button type="button">${visibleText || "…"}</button>` : `<a href="…">${visibleText || "…"}</a>`,
      note: "Natywne elementy mają obsługę Enter/Spacji, fokus i stany bez dodatkowego kodu." });
  }
  if (interactive && !x.name) {
    const isImg = /<(img|svg)\b/i.test(inner);
    out.push({ title: "Brak nazwy dostępnej", sc: ["4.1.2", "2.4.4"],
      code: openTag.replace(/>$/, ` aria-label="[co robi / dokąd prowadzi]">`) + (isImg ? "\n<!-- albo: tekst alternatywny obrazka wewnątrz: alt=\"[co robi]\" -->" : ""),
      note: "Nazwa ma opisywać cel lub funkcję, nie wygląd (np. „Zamknij okno”, nie „X”)." });
  }
  if (attrs["aria-label"] && visibleText && visibleText.length >= 2 && !x.name.toLowerCase().includes(visibleText.toLowerCase())) {
    out.push({ title: "Nazwa nie zawiera widocznego tekstu (2.5.3)", sc: ["2.5.3"],
      code: openTag.replace(/aria-label="[^"]*"/, `aria-label="${esc(visibleText)} – ${esc(attrs["aria-label"])}"`),
      note: "Widoczny tekst powinien być na początku nazwy — sterowanie głosem dopasowuje to, co widać." });
  }
  if (attrs["aria-label"] && visibleText && x.name && visibleText.toLowerCase() === x.name.toLowerCase()) {
    out.push({ title: "aria-label powtarza widoczny tekst — zbędny", sc: [], code: openTag.replace(/\s*aria-label="[^"]*"/, ""), note: "Nazwa wyliczy się z treści; zbędny aria-label łatwo się rozjeżdża przy zmianie tekstu." });
  }
  if (x.tag === "img" && !("alt" in attrs)) {
    out.push({ title: "Obraz bez atrybutu alt", sc: ["1.1.1"], code: openTag.replace(/^<img/, '<img alt="[co przedstawia / jaką ma funkcję]"') + "\n<!-- obraz dekoracyjny: alt=\"\" -->", note: "" });
  }
  if (parseInt(attrs.tabindex, 10) > 0) {
    out.push({ title: "Dodatni tabindex zmienia kolejność fokusu", sc: ["2.4.3"], code: openTag.replace(/tabindex="\d+"/, 'tabindex="0"'), note: "Ustal kolejność przez kolejność elementów w kodzie, nie tabindex." });
  }
  if (attrs.role && attrs.role === (x.tag === "button" ? "button" : x.tag === "nav" ? "navigation" : x.tag === "main" ? "main" : x.tag === "a" ? "link" : "")) {
    out.push({ title: "Zbędna rola", sc: [], code: openTag.replace(/\s*role="[^"]*"/, ""), note: "Element ma tę rolę domyślnie." });
  }
  if (x.contrast && !x.contrast.pass) {
    out.push({ title: `Kontrast tekstu ${x.contrast.ratio}:1 — za niski`, sc: ["1.4.3"],
      code: `/* przykład: przyciemnij tekst albo rozjaśnij tło, aż kontrast osiągnie ${x.contrast.need}:1 */\n${x.selector} { color: /* ciemniejszy niż ${x.contrast.fg} */; }`, note: "Sprawdź proponowany kolor w kalkulatorze kontrastu (np. WebAIM Contrast Checker)." });
  }
  if (d.focus && d.focus.visible === false) {
    out.push({ title: "Brak widocznego fokusu", sc: ["2.4.7"], code: `${x.selector}:focus-visible {\n  outline: 2px solid currentColor;\n  outline-offset: 2px;\n}`, note: "Nie usuwaj obrysu (outline: none) bez zastępstwa." });
  }
  if (d.focus && d.focus.visible && d.focus.aaa === false) {
    out.push({ title: "Wskaźnik fokusu za słaby na AAA (2.4.13)", sc: ["2.4.13"], code: `${x.selector}:focus-visible {\n  outline: 2px solid #1a56c4; /* kontrast ≥ 3:1 względem tła i stanu bez fokusu */\n  outline-offset: 2px;\n}`, note: "Na poziomie AA (2.4.7) wystarczy, że fokus jest widoczny; AAA wymaga zmiany o kontraście 3:1 na powierzchni co najmniej obwodu 2 px." });
  }
  if (d.activation && d.activation.verdict === "mouse-only") {
    out.push({ title: "Działa myszą, nie działa z klawiatury", sc: ["2.1.1"],
      code: x.tag === "button" || x.tag === "a"
        ? `// Handler podpięty pod mousedown/pointerdown — przenieś go na "click" (Enter i Spacja wywołują click)\nel.addEventListener("click", akcja);`
        : `<button type="button"${attrs.class ? ` class="${esc(attrs.class)}"` : ""}>${visibleText || "…"}</button>\n\n// albo, jeśli musi zostać ${x.tag}:\nel.addEventListener("keydown", (e) => {\n  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); akcja(); }\n});`,
      note: "Najprościej: natywny <button> — Enter, Spacja, fokus i rola są wbudowane." });
  }
  if (d.activation && d.activation.verdict === "hover-only") {
    out.push({ title: "Treść tylko po najechaniu myszą", sc: ["2.1.1", "1.4.13"],
      code: `${x.selector}:hover + .dymek,\n${x.selector}:focus-visible + .dymek { display: block; }\n\n/* i zamykanie klawiszem Esc bez przenoszenia fokusu (1.4.13) */`,
      note: "Powiąż dymek z wyzwalaczem przez aria-describedby, żeby czytnik też go odczytał." });
  }
  if (d.activation && d.activation.sr && !d.activation.sr.announced) {
    out.push({ title: "Zmiana nie jest ogłaszana czytnikowi", sc: ["4.1.3"],
      code: `<!-- treść rozwijana: stan na przycisku -->\n<button type="button" aria-expanded="false" aria-controls="wiecej">${visibleText || "Pokaż więcej"}</button>\n<div id="wiecej" hidden>…</div>\n\n<!-- albo komunikat o wyniku działania -->\n<div role="status">Dodano 3 opinie</div>`,
      note: "Przy rozwijaniu przełączaj aria-expanded; przy komunikatach wpisuj tekst do istniejącego regionu role=\"status\" (region musi być w DOM przed zmianą)." });
  }
  if (d.activation && d.activation.sr && d.activation.sr.mismatch) {
    out.push({ title: "aria-expanded nie zgadza się z widokiem", sc: ["4.1.2"],
      code: `btn.addEventListener("click", () => {\n  const panel = document.getElementById(btn.getAttribute("aria-controls"));\n  const open = btn.getAttribute("aria-expanded") === "true";\n  btn.setAttribute("aria-expanded", String(!open));\n  panel.hidden = open;\n});`,
      note: d.activation.sr.mismatch });
  }
  if (d.dialog && d.dialog.opened && d.dialog.problems && d.dialog.problems.length) {
    out.push({ title: `Okno dialogowe: ${d.dialog.problems.join(", ")}`, sc: ["2.4.3", "2.1.2", "4.1.2"],
      code: `<dialog id="okno" aria-labelledby="okno-t">\n  <h2 id="okno-t">Tytuł okna</h2>\n  …\n  <button type="button" onclick="this.closest('dialog').close()">Zamknij</button>\n</dialog>\n\n<script>\n  wyzwalacz.addEventListener("click", () => okno.showModal()); // fokus, Esc, tło — obsłużone\n  okno.addEventListener("close", () => wyzwalacz.focus());\n</script>`,
      note: "Natywne <dialog> + showModal(): fokus wchodzi do okna, Esc zamyka, tło jest wyłączone; powrót fokusu dopisz w zdarzeniu close." });
  }
  if (d.widget && !d.widget.error && (!d.widget.arrows || d.widget.multiStops)) {
    out.push({ title: d.widget.arrows ? "Zakładki: jeden przystanek Tab (roving tabindex)" : `Obsługa strzałek w widżecie ${d.widget.role}`, sc: ["2.1.1", "2.4.3"],
      code: `const items = [...lista.querySelectorAll('[role="tab"]')];\nitems.forEach((t, i) => t.addEventListener("keydown", (e) => {\n  const k = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: items.length - 1 - i }[e.key];\n  if (k === undefined) return;\n  e.preventDefault();\n  const n = items[(i + k + items.length) % items.length];\n  items.forEach((x) => { x.tabIndex = x === n ? 0 : -1; x.setAttribute("aria-selected", String(x === n)); });\n  n.focus();\n}));`,
      note: "Wzorzec ARIA APG: aktywny element tabindex=0, pozostałe -1; strzałki zmieniają aktywny element. Dla menu/listbox: ArrowDown/ArrowUp." });
  }
  if (d.form && d.form.verdict && !["ok", "native"].includes(d.form.verdict) && !d.form.error) {
    out.push({ title: "Komunikat błędu przy polu", sc: ["3.3.1", "4.1.3"],
      code: `<label for="tel">Telefon</label>\n<input id="tel" type="tel" aria-invalid="true" aria-describedby="tel-err">\n<p id="tel-err">Podaj 9 cyfr, np. 600100200</p>\n\n<!-- po nieudanym wysłaniu: fokus na pierwsze błędne pole albo podsumowanie -->\n<div role="alert">Formularz zawiera 1 błąd: Telefon.</div>`,
      note: "Tekst błędu (nie tylko kolor), aria-invalid, aria-describedby i ogłoszenie (fokus lub role=\"alert\")." });
  }
  if (d.pointer && ["down", "up-outside"].includes(d.pointer.verdict)) {
    out.push({ title: "Akcja przy naciśnięciu — nie da się jej anulować", sc: ["2.5.2"],
      code: `// zamiast:\nel.addEventListener("mousedown", akcja);   // albo pointerdown / touchstart\n\n// użyj:\nel.addEventListener("click", akcja);       // działa też z klawiatury (Enter, Spacja)`,
      note: "Click wykonuje się dopiero po puszczeniu przycisku na tym samym elemencie — odsunięcie kursora anuluje akcję." });
  }
  if (d.ocr && d.ocr.hasText) {
    out.push({ title: "Tekst w obrazie — przenieś go do HTML", sc: ["1.4.5", "1.1.1"],
      code: `<div class="baner">\n  <img src="tlo-bez-tekstu.jpg" alt="">\n  <p class="baner__tekst">${(d.ocr.text || "Tekst z obrazu").slice(0, 80)}</p>\n</div>\n\n<!-- jeśli obraz musi zostać: alt z pełnym tekstem -->\n<img src="baner.png" alt="${(d.ocr.text || "").slice(0, 80).replace(/"/g, "&quot;")}">`,
      note: "Tekst w HTML powiększa się, zmienia kolor w trybie wysokiego kontrastu i jest czytany przez czytnik oraz tłumacza." });
  }
  if (d.target && !d.target.aa) {
    out.push({ title: `Cel ${d.target.w}×${d.target.h} px — za mały i za blisko innych`, sc: ["2.5.8"], code: `${x.selector} {\n  min-width: 24px;\n  min-height: 24px;\n}`, note: "Albo zwiększ odstęp tak, by koło o średnicy 24 px wokół celu nie nachodziło na sąsiednie cele." });
  }
  return out;
}
