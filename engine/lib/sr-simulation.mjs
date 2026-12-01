import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { focusComparable, focusClip, pngDiff, focusVerdict, sideBySide } from "./visual.mjs";
import { tri, normTxt, plural } from "./wcag.mjs";
import { escapeProbe } from "./keyboard.mjs";

// ---------------------------------------------------------------------------
// Symulacja czytnika ekranu: drzewo dostępności Chrome (to samo, z którego korzysta NVDA/JAWS
// w Chrome) + prawdziwe przejście klawiszem Tab. To NIE jest test z NVDA — patrz raport.
// ---------------------------------------------------------------------------
export const AX_ROLE_PL = {
  link: "link", button: "przycisk", textbox: "pole edycji", searchbox: "pole edycji (wyszukiwanie)",
  combobox: "pole kombi", listbox: "lista wyboru", option: "opcja", checkbox: "pole wyboru",
  radio: "przycisk opcji", switch: "przełącznik", slider: "suwak", spinbutton: "pole liczbowe",
  tab: "karta", menuitem: "element menu", menuitemcheckbox: "element menu (pole wyboru)",
  menuitemradio: "element menu (opcja)", image: "grafika", img: "grafika", Iframe: "ramka", iframe: "ramka",
  treeitem: "element drzewa", PopUpButton: "przycisk rozwijany", DisclosureTriangle: "przycisk rozwijania",
  ToggleButton: "przycisk przełączający", gridcell: "komórka", cell: "komórka", Video: "wideo", Audio: "audio",
};
export const AX_LEAF = new Set(Object.keys(AX_ROLE_PL));
export const AX_NEEDS_NAME = new Set(Object.keys(AX_ROLE_PL).filter((r) => !["option", "gridcell", "cell"].includes(r)));
export const AX_LANDMARK = {
  banner: "baner", navigation: "nawigacja", main: "główny", contentinfo: "informacje o zawartości",
  complementary: "dodatkowy", region: "region", search: "wyszukiwanie", form: "formularz",
};
export const AX_CONTAINER = {
  list: "lista", dialog: "okno dialogowe", alertdialog: "okno alertu", table: "tabela", grid: "siatka",
  article: "artykuł", figure: "rycina", blockquote: "cytat", menu: "menu", menubar: "pasek menu",
  tablist: "lista kart", tabpanel: "panel karty", tree: "drzewo", group: "grupa", radiogroup: "grupa opcji",
  toolbar: "pasek narzędzi", alert: "alert",
};
export const FIELD_ROLES = new Set(["textbox", "searchbox", "combobox", "listbox", "checkbox", "radio", "switch", "slider", "spinbutton"]);

export function axProps(n) {
  const p = {};
  for (const x of n.properties || []) p[x.name] = x.value ? x.value.value : undefined;
  return p;
}
export function axStates(p) {
  const s = [];
  if (p.hasPopup && p.hasPopup !== "false") s.push(p.hasPopup === "menu" || p.hasPopup === "true" || p.hasPopup === true ? "menu podrzędne" : `otwiera: ${p.hasPopup}`);
  if (p.expanded !== undefined) s.push(tri(p.expanded) ? "rozwinięty" : "zwinięty");
  if (p.pressed !== undefined) s.push(tri(p.pressed) ? "wciśnięty" : (p.pressed === "mixed" ? "częściowo wciśnięty" : "niewciśnięty"));
  if (p.checked !== undefined) s.push(tri(p.checked) ? "zaznaczone" : (p.checked === "mixed" ? "częściowo zaznaczone" : "niezaznaczone"));
  if (tri(p.selected)) s.push("wybrany");
  if (tri(p.required)) s.push("wymagane");
  if (p.invalid && p.invalid !== "false") s.push("nieprawidłowe");
  if (tri(p.readonly)) s.push("tylko do odczytu");
  if (tri(p.disabled)) s.push("niedostępny");
  return s;
}
// Jak czytnik zapowie element: „rola, nazwa, stany”
export function axSpeak(n) {
  const role = n.role ? n.role.value : "";
  const name = normTxt(n.name && n.name.value);
  const p = axProps(n);
  const states = axStates(p);
  let label;
  if (role === "heading") label = `nagłówek poziom ${p.level || "?"}`;
  else label = AX_ROLE_PL[role] || AX_LANDMARK[role] || AX_CONTAINER[role] || role;
  const unnamed = !name && AX_NEEDS_NAME.has(role);
  let text = `${label}${name ? `, ${name}` : unnamed ? " — BEZ NAZWY" : ""}`;
  if (states.length) text += ` (${states.join(", ")})`;
  const desc = normTxt(n.description && n.description.value);
  if (desc && desc !== name) text += ` — opis: ${desc.length > 120 ? desc.slice(0, 117) + "…" : desc}`;
  return { role, name, label, text, unnamed, p };
}

export async function srSimulation(env) {
  const { page, context, ensureInjected, shotsDir, shotsDirName, visual = true } = env;
  // 2.4.7: zrzut elementu z fokusem (A) i — po następnym Tab — bez fokusu (B); 3.2.1: zmiana kontekstu przy fokusie
  const focusChecks = [], onFocus = [];
  let pending = null, focusShots = 0;
  const popups = [];
  const onPopup = (p) => popups.push(p.url());
  context.on("page", onPopup);
  const settleFocus = async (curRef = null) => {
    if (!pending) return;
    const b = await focusClip(page, pending.ref);
    const mask = curRef ? await page.evaluate((x) => window.__wa.rectOfRef(x), curRef).catch(() => null) : null;
    const diff = pngDiff(pending.a, b, mask);
    const verdict = focusVerdict(diff);
    if (verdict) {
      const rec = { k: pending.k, text: pending.text, step: pending.step, diff, verdict };
      if (verdict !== "visible" && shotsDir && focusShots < 4) {
        const file = `fokus-${verdict === "none" ? "brak" : "slaby"}-tab-${pending.k}.png`;
        try { writeFileSync(join(shotsDir, file), sideBySide(pending.a, b)); rec.shot = `${shotsDirName}/${file}`; focusShots++; } catch { /* trudno */ }
      }
      focusChecks.push(rec);
    }
    pending = null;
  };
  const cdp = await context.newCDPSession(page);
  await cdp.send("DOM.enable").catch(() => {});
  await cdp.send("Accessibility.enable").catch(() => {});

  // Mapa backendNodeId → atrybuty (href itp.), z Shadow DOM
  const dom = new Map();
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    const visit = (n) => {
      if (!n) return;
      if (n.nodeType === 1) {
        const a = {};
        for (let i = 0; i + 1 < (n.attributes || []).length; i += 2) a[n.attributes[i]] = n.attributes[i + 1];
        dom.set(n.backendNodeId, { tag: (n.localName || n.nodeName || "").toLowerCase(), attrs: a });
      }
      (n.children || []).forEach(visit);
      (n.shadowRoots || []).forEach(visit);
    };
    visit(root);
  } catch { /* bez adresów linków */ }

  // 1. Odczyt w trybie przeglądania (kolejność drzewa dostępności)
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const root = nodes.find((n) => n.role && n.role.value === "RootWebArea") || nodes[0];
  const lines = [];
  const lists = { headings: [], links: [], landmarks: [], fields: [], unnamed: [], images: 0, frames: 0 };
  const lmStack = [];
  const hasRole = (n, roles, depth = 0) => {
    if (depth > 30) return false;
    for (const c of n.childIds || []) {
      const k = byId.get(c);
      if (!k) continue;
      if (!k.ignored && k.role && roles.has(k.role.value)) return true;
      if (hasRole(k, roles, depth + 1)) return true;
    }
    return false;
  };
  const INTERACTIVE_IN = new Set(["link", "button"]);
  const walk = (id, depth, textParent) => {
    const n = byId.get(id);
    if (!n) return;
    const kids = n.childIds || [];
    if (n.ignored) { kids.forEach((c) => walk(c, depth, textParent)); return; }
    const role = n.role ? n.role.value : "";
    if (role === "StaticText") {
      const t = normTxt(n.name && n.name.value);
      if (!t) return;
      const last = lines[lines.length - 1];
      if (last && last.kind === "text" && last.parent === textParent && last.text.length < 400) last.text += " " + t;
      else lines.push({ depth, text: t, kind: "text", parent: textParent });
      return;
    }
    if (role === "InlineTextBox" || role === "ListMarker" || role === "LineBreak") return;
    if (role === "RootWebArea") {
      lines.push({ depth, text: `[tytuł strony] ${normTxt(n.name && n.name.value) || "— BRAK"}`, kind: "page" });
      kids.forEach((c) => walk(c, depth, n.nodeId));
      return;
    }
    const s = axSpeak(n);
    if (s.unnamed) lists.unnamed.push(s.text);
    if (role === "heading") {
      const extra = hasRole(n, INTERACTIVE_IN) ? " [zawiera link/przycisk]" : "";
      lines.push({ depth, text: `${s.text || ""}${s.name ? "" : " — PUSTY"}${extra}`, kind: "heading", level: Number(s.p.level) || 0, name: s.name });
      lists.headings.push({ level: Number(s.p.level) || 0, name: s.name });
      return;
    }
    if (AX_LEAF.has(role)) {
      lines.push({ depth, text: s.text, kind: role });
      if (role === "link") {
        const d = dom.get(n.backendDOMNodeId);
        lists.links.push({ name: s.name, href: d && d.attrs.href ? d.attrs.href : "" });
      }
      if (FIELD_ROLES.has(role)) lists.fields.push(s.text);
      if (role === "image" || role === "img") lists.images++;
      if (role === "Iframe" || role === "iframe") { lists.frames++; lines[lines.length - 1].text += " [zawartość ramki nie jest symulowana]"; }
      return;
    }
    if (AX_LANDMARK[role]) {
      lines.push({ depth, text: `[punkt orientacyjny: ${AX_LANDMARK[role]}${s.name ? `, ${s.name}` : ""}]`, kind: "landmark", label: AX_LANDMARK[role], name: s.name });
      lists.landmarks.push({ role, label: AX_LANDMARK[role], name: s.name, parents: [...lmStack] });
      lmStack.push(role);
      kids.forEach((c) => walk(c, depth + 1, n.nodeId));
      lmStack.pop();
      return;
    }
    if (AX_CONTAINER[role]) {
      let head = AX_CONTAINER[role];
      if (role === "list") {
        const count = kids.map((c) => byId.get(c)).filter((k) => k && !k.ignored && k.role && k.role.value === "listitem").length;
        head += `, ${count} ${plural(count, "element", "elementy", "elementów")}`;
      }
      if (s.name) head += `, ${s.name}`;
      if (s.p.modal) head += " (modalne)";
      lines.push({ depth, text: head, kind: "container" });
      kids.forEach((c) => walk(c, depth + 1, n.nodeId));
      if (role === "list" || role === "dialog" || role === "alertdialog" || role === "table") lines.push({ depth, text: `koniec: ${AX_CONTAINER[role]}`, kind: "end" });
      return;
    }
    kids.forEach((c) => walk(c, depth, n.nodeId));
  };
  if (root) walk(root.nodeId, 0, null);

  // 2. Kolejność fokusu: prawdziwe naciśnięcia klawisza Tab
  const MAX_TABS = 400;
  let obscShots = 0;
  const steps = [];
  let stopReason = `przerwano po ${MAX_TABS} naciśnięciach Tab`;
  let trap = null;
  await ensureInjected();
  await page.evaluate(() => window.__wa.focusStart()).catch(() => {});
  let empty = 0;
  for (let i = 0; i < MAX_TABS; i++) {
    const urlBefore = page.url();
    const popBefore = popups.length;
    await page.keyboard.press("Tab");
    if (i === 0) await page.evaluate(() => window.__wa.focusStartRemove()).catch(() => {});
    if (page.url().split("#")[0] !== urlBefore.split("#")[0] || popups.length > popBefore) {
      onFocus.push({ k: steps.length + 1, what: popups.length > popBefore ? `otwarto nowe okno: ${popups[popups.length - 1]}` : `przejście na: ${page.url()}` });
      if (page.url().split("#")[0] !== urlBefore.split("#")[0]) {
        stopReason = "fokus spowodował przejście na inną stronę (3.2.1) — przerwano";
        await page.goto(urlBefore, { waitUntil: "domcontentloaded" }).catch(() => {});
        await ensureInjected().catch(() => {});
        pending = null;
        break;
      }
    }
    const info = await page.evaluate((k) => window.__wa && window.__wa.focusInfo(k), i).catch(() => null);
    if (info && info.obscured) { // potwierdź po chwili — element tracący fokus (np. link pomijający) może jeszcze znikać
      await page.waitForTimeout(350);
      info.obscured = await page.evaluate(() => window.__wa.obscureActive()).catch(() => null);
    }
    if (!info) { stopReason = "strona została przeładowana lub zmieniona w trakcie przechodzenia Tabem"; break; }
    if (info.none) {
      if (steps.length) { stopReason = "fokus opuścił stronę po ostatnim elemencie (pełny przebieg)"; break; }
      if (++empty > 3) { stopReason = "klawisz Tab nie przenosi fokusu na żaden element strony"; break; }
      continue;
    }
    const last = steps[steps.length - 1];
    if (info.isFrame && last && last.isFrame && last.selector === info.selector) {
      last.frameSteps++;
      if (last.frameSteps === 80) { // 2.1.2: czy z ramki da się wyjść?
        const p = await escapeProbe(page, [], { frame: true }).catch(() => ({ escaped: true }));
        if (!p.escaped) { trap = { at: steps.length, back: steps.length, info: last, frame: true, escape: p }; stopReason = "fokus utknął w ramce (iframe) — nie da się z niej wyjść klawiaturą"; break; }
        last.frameEscape = p.how;
      }
      continue;
    }
    if (info.repeatOf !== null) {
      const first = steps[0];
      if (first && info.repeatOf === first.i) { stopReason = "fokus wrócił do pierwszego elementu (pełny przebieg)"; break; }
      const prev = steps.find((s) => s.i === info.repeatOf);
      trap = { at: steps.length + 1, back: prev ? steps.indexOf(prev) + 1 : null, info };
      // 2.1.2: spróbuj wyjść z cyklu (Tab dalej, Esc + Tab, Shift+Tab)
      const cycle = prev ? steps.slice(steps.indexOf(prev)).map((s) => s.ref).filter(Boolean) : [info.ref];
      trap.escape = await escapeProbe(page, cycle).catch(() => ({ escaped: true, how: "nie sprawdzono" }));
      trap.cycle = cycle.length;
      stopReason = `fokus wrócił do elementu nr ${trap.back ?? "?"} zamiast przejść dalej`;
      break;
    }
    let ax = null;
    try {
      const { result } = await cdp.send("Runtime.evaluate", { expression: "window.__waActive" });
      if (result && result.objectId) {
        const r = await cdp.send("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
        ax = (r.nodes || [])[0] || null;
        await cdp.send("Runtime.releaseObject", { objectId: result.objectId }).catch(() => {});
      }
    } catch { /* brak danych AX */ }
    const sp = ax && !ax.ignored ? axSpeak(ax) : null;
    steps.push({ ...info, i, frameSteps: 0, ax: sp, axIgnored: !!(ax && ax.ignored), axReasons: ax && ax.ignored ? (ax.ignoredReasons || []).map((r) => r.name) : [] });
    // 2.4.11: zrzut w chwili, gdy fokus jest zasłonięty (bez przewijania — to stan, który widzi użytkownik)
    if (info.obscured && shotsDir && obscShots < 4) {
      const n = steps.length;
      const prep = await page.evaluate(({ ref, tag }) => window.__wa.shotPrep(ref, tag, 50, null, true), { ref: info.ref, tag: `Tab nr ${n}` }).catch(() => null);
      if (prep && prep.clip) {
        const file = `fokus-tab-${n}.jpg`;
        try {
          await page.screenshot({ path: join(shotsDir, file), clip: prep.clip, type: "jpeg", quality: 72, timeout: 8000 });
          steps[steps.length - 1].shot = `${shotsDirName}/${file}`;
          steps[steps.length - 1].shotLabel = `Tab nr ${n}`;
          obscShots++;
        } catch { /* trudno */ }
      }
      await page.evaluate(() => window.__wa.shotClear()).catch(() => {});
    }
    if (visual) {
      const cur = steps[steps.length - 1];
      await settleFocus(cur.ref); // poprzedni element właśnie stracił fokus; pomiń piksele nowego elementu z fokusem
      if (focusComparable(cur)) {
        const a = await focusClip(page, cur.ref);
        if (a) pending = { ref: cur.ref, a, k: steps.length, text: cur.ax ? cur.ax.text : cur.tag, step: cur };
      }
    }
  }
  if (pending) { await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }).catch(() => {}); await settleFocus(); }
  context.off("page", onPopup);
  await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); }).catch(() => {});
  await cdp.detach().catch(() => {});
  return { lines, lists, steps, stopReason, trap, maxTabs: MAX_TABS, focusChecks, onFocus };
}
