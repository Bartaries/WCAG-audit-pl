// Inspektor interaktywny — część działająca w badanej stronie (wstrzykiwana po pageLib przez addInitScript).
// Wybór elementu myszą (Alt+Shift+X albo przycisk w oknie inspektora), śledzenie fokusu (Tab), ramki podświetlenia,
// powiadamianie Node o zmianach wybranego elementu. Ramki mają data-wa-shot, więc analizy je pomijają.
export function inspectorPage() {
  if (window.__waInsp) return true;
  const st = { pick: false, follow: true, sel: null, hover: null, mo: null, timer: null, mute: false };
  const Z = "2147483647";

  function box(kind, color) {
    let b = document.querySelector(`[data-wa-shot="insp-${kind}"]`);
    if (!b && document.documentElement) {
      b = document.createElement("div");
      b.setAttribute("data-wa-shot", `insp-${kind}`);
      b.setAttribute("aria-hidden", "true");
      b.style.cssText = `position:fixed;pointer-events:none;z-index:${Z};outline:3px solid ${color};outline-offset:1px;` +
        `background:${color}22;display:none;margin:0;padding:0;border:0;border-radius:2px`;
      const tag = document.createElement("div");
      tag.style.cssText = `position:absolute;left:-3px;top:-22px;background:${color};color:#fff;font:600 12px/1.4 system-ui,sans-serif;` +
        "padding:1px 6px;border-radius:3px;white-space:nowrap";
      b.appendChild(tag);
      document.documentElement.appendChild(b);
    }
    return b;
  }
  function place(kind, el, color) {
    const b = box(kind, color);
    if (!b) return;
    if (!el || !el.isConnected) { b.style.display = "none"; return; }
    const r = el.getBoundingClientRect();
    b.style.display = "block";
    b.style.left = `${r.left}px`; b.style.top = `${r.top}px`;
    b.style.width = `${Math.max(r.width, 2)}px`; b.style.height = `${Math.max(r.height, 2)}px`;
    const id = el.id ? `#${el.id}` : "";
    b.firstChild.textContent = `${el.tagName.toLowerCase()}${id}  ${Math.round(r.width)}×${Math.round(r.height)}`;
  }
  const isOurs = (el) => !!(el && el.closest && el.closest("[data-wa-shot]"));
  const deepTarget = (e) => { const p = e.composedPath ? e.composedPath() : []; return (p.find((n) => n.nodeType === 1) || e.target); };

  function notify(kind) {
    if (!st.sel || !window.__waPick) return;
    const ref = window.__wa.reg(st.sel);
    window.__waPick(ref, kind);
  }
  function select(el, kind) {
    if (!el || el.nodeType !== 1 || isOurs(el)) return;
    st.sel = el;
    place("sel", el, "#d00000");
    if (st.mo) st.mo.disconnect();
    // zmiany wybranego elementu (atrybuty, treść, np. aria-expanded po kliknięciu) → odśwież panel
    st.mo = new MutationObserver((muts) => {
      if (muts.every((m) => isOurs(m.target))) return;
      clearTimeout(st.timer);
      st.timer = setTimeout(() => notify("zmiana"), 350);
    });
    st.mo.observe(el, { attributes: true, childList: true, subtree: true, characterData: true });
    notify(kind);
  }
  function setPick(v) {
    st.pick = !!v;
    if (!st.pick) place("hover", null, "#1a56c4");
    document.documentElement.style.cursor = st.pick ? "crosshair" : "";
    if (window.__waPickMode) window.__waPickMode(st.pick);
  }

  const stop = (e) => { if (!st.pick) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
  addEventListener("mousemove", (e) => {
    if (!st.pick) return;
    const t = deepTarget(e);
    if (!isOurs(t)) { st.hover = t; place("hover", t, "#1a56c4"); }
  }, true);
  for (const ev of ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "auxclick"]) addEventListener(ev, stop, true);
  addEventListener("click", (e) => {
    if (!st.pick) return;
    stop(e);
    const t = deepTarget(e);
    setPick(false);
    select(t, "klik");
  }, true);
  addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && (e.key === "X" || e.key === "x" || e.code === "KeyX")) { e.preventDefault(); setPick(!st.pick); }
    else if (e.key === "Escape" && st.pick) { e.preventDefault(); e.stopPropagation(); setPick(false); }
  }, true);
  addEventListener("focusin", () => {
    if (!st.follow || st.pick || st.mute) return;
    const a = window.__wa && window.__wa.deepActive ? window.__wa.deepActive() : document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) select(a, "fokus");
  }, true);
  // ramki podążają za elementem przy przewijaniu i zmianie układu
  const tick = () => {
    if (st.mute) { place("sel", null, "#d00000"); place("hover", null, "#1a56c4"); requestAnimationFrame(tick); return; } // pomiar: bez ramek na zrzucie
    if (st.sel) place("sel", st.sel, "#d00000");
    if (st.pick && st.hover) place("hover", st.hover, "#1a56c4");
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // ---------------- Dziennik „co usłyszy użytkownik” (regiony aria-live, alerty, okna, stany, fokus) ----------------
  const shortLabel = (el) => {
    if (!el || el.nodeType !== 1) return "";
    const name = (el.getAttribute("aria-label") || el.innerText || el.value || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
    const id = el.id ? `#${el.id}` : "";
    return `<${el.tagName.toLowerCase()}${id}>${name ? ` „${name.slice(0, 60)}${name.length > 60 ? "…" : ""}”` : ""}`;
  };
  const LIVE_ROLES = { status: "polite", log: "polite", alert: "assertive", alertdialog: "assertive", output: "polite" };
  function liveOf(el) {
    for (let n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) {
      if (n.nodeType !== 1) continue;
      const al = n.getAttribute("aria-live");
      if (al) return al === "off" ? null : { region: n, politeness: al };
      const r = (n.getAttribute("role") || "").trim();
      if (LIVE_ROLES[r]) return { region: n, politeness: LIVE_ROLES[r] };
      if (n.tagName === "OUTPUT") return { region: n, politeness: "polite" };
    }
    return null;
  }
  const visible = (el) => !!(el && el.isConnected && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true })));
  const log = (evt) => { if (window.__waLog && !st.mute) { evt.t = Date.now(); if (evt.el) { evt.ref = window.__wa.reg(evt.el); delete evt.el; } window.__waLog(evt); } };
  const pendingLive = new Map(), lastLive = new Map();
  let liveTimer = null;
  const flushLive = () => {
    for (const [region, info] of pendingLive) {
      const text = (region.innerText || region.textContent || "").replace(/\s+/g, " ").trim();
      const key = `${info.politeness}|${text}`;
      if (!text || lastLive.get(region) === key) continue;
      lastLive.set(region, key);
      log({ type: "live", politeness: info.politeness, text: text.slice(0, 300), hidden: !visible(region), label: shortLabel(region), el: region });
    }
    pendingLive.clear();
  };
  const STATE_ATTRS = ["aria-expanded", "aria-selected", "aria-checked", "aria-pressed", "aria-current", "aria-disabled", "aria-invalid", "aria-hidden", "open"];
  const startedAt = Date.now();
  const mo = new MutationObserver((muts) => {
    const quiet = Date.now() - startedAt < 1500; // pomiń zmiany z samego ładowania strony
    for (const m of muts) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el || isOurs(el) || (el.closest && el.closest(".wave5icon,#wave5_sidebar_container"))) continue;
      if (m.type === "attributes") {
        if (quiet || !STATE_ATTRS.includes(m.attributeName)) continue;
        const nv = el.getAttribute(m.attributeName);
        if (nv === m.oldValue) continue;
        if (el.tagName === "DIALOG" && m.attributeName === "open") { log({ type: "dialog", text: nv !== null ? "okno dialogowe otwarte" : "okno dialogowe zamknięte", label: shortLabel(el), el }); continue; }
        log({ type: "state", attr: m.attributeName, from: m.oldValue, to: nv, label: shortLabel(el), el });
        continue;
      }
      const live = liveOf(el);
      if (live) { pendingLive.set(live.region, live); continue; }
      if (quiet) continue;
      for (const n of m.addedNodes || []) {
        if (n.nodeType !== 1 || isOurs(n)) continue;
        const role = n.getAttribute("role");
        if (role === "alert" || role === "alertdialog") log({ type: "live", politeness: "assertive", text: (n.innerText || "").replace(/\s+/g, " ").trim().slice(0, 300), hidden: !visible(n), label: shortLabel(n), el: n });
        const dlg = n.matches && (n.matches('[role="dialog"],[aria-modal="true"],dialog[open]') ? n : n.querySelector && n.querySelector('[role="dialog"],[aria-modal="true"],dialog[open]'));
        if (dlg) log({ type: "dialog", text: "pojawiło się okno dialogowe", label: shortLabel(dlg), el: dlg });
      }
    }
    if (pendingLive.size) { clearTimeout(liveTimer); liveTimer = setTimeout(flushLive, 250); }
  });
  const startMo = () => { if (document.documentElement) mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: STATE_ATTRS }); else setTimeout(startMo, 50); };
  startMo();
  let lastFocus = null;
  addEventListener("focusin", () => {
    const a = window.__wa && window.__wa.deepActive ? window.__wa.deepActive() : document.activeElement;
    if (!a || a === document.body) return;
    lastFocus = a;
    window.__waLastFocus = a;
    log({ type: "focus", label: shortLabel(a), el: a });
  }, true);
  addEventListener("focusout", () => {
    const prev = lastFocus;
    setTimeout(() => {
      const a = document.activeElement;
      if (prev && (a === document.body || a === null) && document.hasFocus()) {
        log({ type: "focus-lost", text: !prev.isConnected ? "element z fokusem został usunięty" : !visible(prev) ? "element z fokusem został ukryty" : "fokus wrócił na <body>", label: shortLabel(prev) });
      }
    }, 60);
  }, true);

  // ---------------- Nakładki: nagłówki, regiony, kolejność Tab ----------------
  const docLayer = (kind) => {
    let l = document.querySelector(`[data-wa-shot="ov-${kind}"]`);
    if (l) l.remove();
    l = document.createElement("div");
    l.setAttribute("data-wa-shot", `ov-${kind}`);
    l.setAttribute("aria-hidden", "true");
    l.style.cssText = `position:absolute;left:0;top:0;width:0;height:0;z-index:${Z};pointer-events:none;margin:0;padding:0;border:0`;
    document.documentElement.appendChild(l);
    return l;
  };
  const badge = (layer, r, text, color, opts = {}) => {
    const b = document.createElement("div");
    b.textContent = text;
    b.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${Math.max(0, r.top + scrollY - (opts.inside ? 0 : 18))}px;background:${color};color:#fff;` +
      `font:700 11px/1.5 system-ui,sans-serif;padding:0 5px;border-radius:${opts.round ? "10px" : "3px"};white-space:nowrap;min-width:${opts.round ? "18px" : "0"};text-align:center;box-shadow:0 1px 3px #0006`;
    layer.appendChild(b);
  };
  const frame = (layer, r, color, dashed) => {
    const f = document.createElement("div");
    f.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;height:${r.height}px;outline:2px ${dashed ? "dashed" : "solid"} ${color};outline-offset:-1px`;
    layer.appendChild(f);
  };
  const shown = (el) => {
    if (!visible(el)) return false;
    for (let n = el; n; n = n.parentElement) if (n.getAttribute && (n.getAttribute("aria-hidden") === "true" || n.hasAttribute("inert"))) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const nameOf = (el) => {
    const lb = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => (document.getElementById(id) || {}).textContent || "").join(" ").trim();
    return (el.getAttribute("aria-label") || lb || "").replace(/\s+/g, " ").trim();
  };
  const LM = { HEADER: "baner", NAV: "nawigacja", MAIN: "główny", FOOTER: "stopka", ASIDE: "dodatkowy", SEARCH: "wyszukiwanie" };
  const LM_ROLE = { banner: "baner", navigation: "nawigacja", main: "główny", contentinfo: "stopka", complementary: "dodatkowy", region: "region", search: "wyszukiwanie", form: "formularz" };
  const FOCUSABLE = 'a[href],area[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,iframe,[tabindex],[contenteditable=""],[contenteditable="true"]';
  function overlay(kind, on) {
    const old = document.querySelector(`[data-wa-shot="ov-${kind}"]`);
    if (old) old.remove();
    if (!on) return 0;
    const layer = docLayer(kind);
    let n = 0;
    if (kind === "headings") {
      const colors = ["#6b3fb8", "#1a56c4", "#1d7a3a", "#8a5a00", "#b5470c", "#555"];
      for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')) {
        if (!shown(el)) continue;
        const lvl = parseInt(el.getAttribute("aria-level"), 10) || parseInt(el.tagName.slice(1), 10) || 2;
        const r = el.getBoundingClientRect();
        frame(layer, r, colors[Math.min(lvl, 6) - 1]);
        badge(layer, r, `H${lvl}`, colors[Math.min(lvl, 6) - 1]);
        n++;
      }
    } else if (kind === "landmarks") {
      for (const el of document.querySelectorAll('header,nav,main,footer,aside,search,form,section,[role]')) {
        const role = el.getAttribute("role");
        let label = role ? LM_ROLE[role] : LM[el.tagName];
        if (!role && (el.tagName === "FORM" || el.tagName === "SECTION")) label = nameOf(el) ? (el.tagName === "FORM" ? "formularz" : "region") : null;
        if (!label || !shown(el)) continue;
        if (!role && (el.tagName === "HEADER" || el.tagName === "FOOTER") && el.closest("article,aside,main,nav,section")) continue; // nie są regionami w środku sekcji
        const r = el.getBoundingClientRect();
        frame(layer, r, "#0b7a75", true);
        const nm = nameOf(el);
        badge(layer, r, `${label}${nm ? `: ${nm.slice(0, 40)}` : ""}`, "#0b7a75", { inside: true });
        n++;
      }
    } else if (kind === "taborder") {
      const els = [...document.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && shown(el));
      const pos = els.filter((e) => e.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
      const order = [...pos, ...els.filter((e) => e.tabIndex === 0)];
      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      const W = Math.max(document.documentElement.scrollWidth, innerWidth), H = Math.max(document.documentElement.scrollHeight, innerHeight);
      svg.setAttribute("width", W); svg.setAttribute("height", H);
      svg.style.cssText = "position:absolute;left:0;top:0;overflow:visible";
      const pts = [];
      order.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        pts.push(`${r.left + scrollX + 9},${r.top + scrollY + 9}`);
        frame(layer, r, el.tabIndex > 0 ? "#b00020" : "#c2410c");
        badge(layer, r, String(i + 1), el.tabIndex > 0 ? "#b00020" : "#c2410c", { inside: true, round: true });
      });
      const pl = document.createElementNS(svgNS, "polyline");
      pl.setAttribute("points", pts.join(" "));
      pl.setAttribute("fill", "none"); pl.setAttribute("stroke", "#c2410c"); pl.setAttribute("stroke-width", "2"); pl.setAttribute("stroke-dasharray", "6 4"); pl.setAttribute("opacity", "0.7");
      svg.appendChild(pl);
      layer.prepend(svg);
      n = order.length;
    }
    return n;
  }

  // ---------------- Rozmiar celu (2.5.8 AA: 24 px lub odstęp; 2.5.5 AAA: 44 px) ----------------
  function targetInfo(ref) {
    const el = window.__wa.refEl(ref);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const small = r.width < 24 || r.height < 24;
    let nearest = null, spacingOk = true;
    if (small) {
      for (const o of document.querySelectorAll(FOCUSABLE + ',[role="button"],[role="link"],[onclick]')) {
        if (o === el || el.contains(o) || o.contains(el) || !shown(o)) continue;
        const q = o.getBoundingClientRect();
        // odległość od środka badanego celu do prostokąta innego celu
        const dx = Math.max(q.left - cx, 0, cx - q.right), dy = Math.max(q.top - cy, 0, cy - q.bottom);
        const dRect = Math.hypot(dx, dy);
        const oSmall = q.width < 24 || q.height < 24;
        const dCenters = Math.hypot(q.left + q.width / 2 - cx, q.top + q.height / 2 - cy);
        const conflict = dRect < 12 || (oSmall && dCenters < 24);
        if (!nearest || dRect < nearest.dist) nearest = { dist: Math.round(dRect), label: shortLabel(o) };
        if (conflict) spacingOk = false;
      }
    }
    // wyjątek „w tekście”: cel wewnątrz zdania — tuż przed nim albo po nim stoi tekst w tym samym bloku
    const textNext = (n) => n && n.nodeType === 3 && /\p{L}{2,}/u.test(n.textContent);
    const inline = getComputedStyle(el).display.startsWith("inline") && (textNext(el.previousSibling) || textNext(el.nextSibling));
    return { w: Math.round(r.width), h: Math.round(r.height), small, spacingOk, nearest, inline, aa: !small || spacingOk || inline, aaa: r.width >= 44 && r.height >= 44 };
  }

  window.__waInsp = {
    overlay, targetInfo, mute: (v) => { st.mute = !!v; },
    setPick, setFollow: (v) => { st.follow = !!v; },
    selectRef: (ref, scroll) => {
      const el = window.__wa.refEl(ref);
      if (!el) return false;
      if (scroll) el.scrollIntoView({ block: "center", behavior: "instant" });
      select(el, "lista");
      return true;
    },
    flash: (ref) => {
      const el = window.__wa.refEl(ref);
      if (!el) return false;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      place("hover", el, "#1a56c4");
      setTimeout(() => { if (!st.pick) place("hover", null, "#1a56c4"); }, 1500);
      return true;
    },
    state: () => ({ pick: st.pick, follow: st.follow }),
  };
  return true;
}
