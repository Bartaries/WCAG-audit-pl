// Biblioteka wstrzykiwana do badanej strony (page.evaluate(pageLib)) — musi być samowystarczalna
// ---------------------------------------------------------------------------
// Biblioteka wstrzykiwana do strony (musi być samowystarczalna — działa w przeglądarce)
// ---------------------------------------------------------------------------
export function pageLib() {
  if (window.__wa) return true;
  const norm = (s) => String(s == null ? "" : s).replace(/[\s​ ]+/g, " ").trim();
  const ax = () => window.axe;
  let axeReady = false;

  function setup() {
    try { ax().teardown(); } catch { /* nie było setupu */ }
    try { ax().setup(document); axeReady = true; } catch { axeReady = false; }
  }
  function teardown() {
    try { ax().teardown(); } catch { /* ok */ }
    axeReady = false;
  }

  // Rodzic w „spłaszczonym” drzewie (przez granice Shadow DOM i sloty)
  function flatParent(n) {
    if (n.assignedSlot) return n.assignedSlot;
    if (n.parentElement) return n.parentElement;
    const root = n.getRootNode ? n.getRootNode() : null;
    return root && root.host ? root.host : null;
  }
  function flatClosest(el, pred) {
    for (let n = el; n; n = flatParent(n)) if (n.nodeType === 1 && pred(n)) return n;
    return null;
  }
  // Przejście w kolejności renderowania: shadowRoot zamiast light DOM hosta, <slot> → przypisane węzły
  function walkFlat(root, onEl, skip, onText) {
    const visit = (node) => {
      if (node.nodeType === 3) { if (onText) onText(node); return; }
      if (node.nodeType === 1) {
        if (skip && skip(node)) return;
        if (onEl) onEl(node);
        const tag = node.tagName;
        if (tag === "IFRAME" || tag === "FRAME" || tag === "TEMPLATE" || tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
        if (node.shadowRoot) {
          for (let c = node.shadowRoot.firstChild; c; c = c.nextSibling) visit(c);
          return;
        }
        if (tag === "SLOT") {
          const assigned = node.assignedNodes();
          const list = assigned.length ? assigned : Array.from(node.childNodes);
          for (const c of list) visit(c);
          return;
        }
      }
      for (let c = node.firstChild; c; c = c.nextSibling) visit(c);
    };
    visit(root);
  }
  function deepText(root, max = 20000) {
    let t = "";
    walkFlat(root, null, null, (tn) => { if (t.length < max) t += tn.data + " "; });
    return norm(t);
  }

  function fallbackVisible(el, forScreenReader) {
    for (let n = el; n; n = flatParent(n)) {
      if (n.getAttribute && (n.getAttribute("aria-hidden") === "true" || n.hasAttribute("inert"))) return false;
    }
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
    if (!forScreenReader) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
    }
    return true;
  }
  const srVisible = (el) => {
    if (axeReady) { try { return ax().commons.dom.isVisibleToScreenReaders(el); } catch { /* fallback */ } }
    return fallbackVisible(el, true);
  };
  const onScreen = (el) => {
    if (axeReady) { try { return ax().commons.dom.isVisibleOnScreen(el); } catch { /* fallback */ } }
    return fallbackVisible(el, false);
  };
  const accName = (el) => {
    if (axeReady) { try { return norm(ax().commons.text.accessibleText(el)); } catch { /* fallback */ } }
    return norm(el.getAttribute("aria-label") || el.innerText || el.textContent);
  };
  const PRESENTATIONAL_CHILDREN = new Set(["button", "checkbox", "img", "image", "math", "menuitemcheckbox", "menuitemradio", "meter", "option", "progressbar", "radio", "scrollbar", "separator", "slider", "switch", "tab"]);
  const IMPLICIT = { H1: "heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading", BUTTON: "button", UL: "list", OL: "list", LI: "listitem", IMG: "img", DIALOG: "dialog" };
  const getRole = (el) => {
    if (axeReady) { try { return ax().commons.aria.getRole(el); } catch { /* fallback */ } }
    const r = (el.getAttribute("role") || "").trim().split(/\s+/)[0];
    if (r) return r;
    if (el.tagName === "A" && el.hasAttribute("href")) return "link";
    return IMPLICIT[el.tagName] || null;
  };
  const isTabbable = (el) => {
    const ti = el.getAttribute("tabindex");
    if (ti !== null && ti.trim() !== "") return parseInt(ti, 10) >= 0;
    if (axeReady) { try { return ax().commons.dom.isFocusable(el); } catch { /* fallback */ } }
    const t = el.tagName;
    if ((t === "A" || t === "AREA") && el.hasAttribute("href")) return true;
    if (["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(t)) return !el.disabled;
    if (t === "SUMMARY") return true;
    return el.isContentEditable;
  };

  function hostDesc(h) {
    let s = h.tagName.toLowerCase();
    if (h.id) s += "#" + h.id;
    const c = typeof h.className === "string" ? h.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    if (c.length) s += "." + c.join(".");
    return `<${s}>`;
  }
  function shadowPath(el) {
    const hosts = [];
    let root = el.getRootNode();
    while (root && root.host) { hosts.unshift(hostDesc(root.host)); root = root.host.getRootNode(); }
    return hosts;
  }
  function simpleSelector(el) {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && parts.length < 6) {
      let p = n.tagName.toLowerCase();
      if (n.id) { parts.unshift(p + "#" + CSS.escape(n.id)); break; }
      const par = n.parentElement;
      if (par) {
        const same = Array.from(par.children).filter((c) => c.tagName === n.tagName);
        if (same.length > 1) p += `:nth-of-type(${same.indexOf(n) + 1})`;
      }
      parts.unshift(p);
      n = par;
    }
    return parts.join(" > ");
  }
  function selectorOf(el) {
    let s = "";
    if (!(el.getRootNode() instanceof ShadowRoot) && axeReady) { try { s = ax().utils.getSelector(el) || ""; } catch { /* fallback */ } }
    if (!s || s.length > 140) s = simpleSelector(el);
    return s.length > 160 ? "…" + s.slice(-157) : s;
  }
  const VOID = new Set(["IMG", "INPUT", "BR", "HR", "META", "LINK", "AREA", "SOURCE", "TRACK", "WBR", "COL", "EMBED"]);
  function snippet(el) {
    const tag = el.tagName.toLowerCase();
    const attrs = Array.from(el.attributes)
      .filter((a) => a.name !== "style" && !a.name.startsWith("data-wa-"))
      .map((a) => {
        let v = a.value;
        if (v.length > 70) v = v.slice(0, 67) + "…";
        return v === "" ? a.name : `${a.name}="${v.replace(/"/g, "&quot;")}"`;
      });
    let open = `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>`;
    if (open.length > 300) open = open.slice(0, 297) + "…>";
    if (VOID.has(el.tagName)) return open;
    const outer = el.outerHTML.replace(/\s+style="[^"]*"/g, "").replace(/\s+data-wa-[a-z-]+="[^"]*"/g, "").replace(/\s*\n\s*/g, " ");
    if (outer.length <= 400) return outer;
    let text = norm(el.innerText || el.textContent);
    if (text.length > 90) text = text.slice(0, 87) + "…";
    return `${open}<!-- …${text ? ` treść: „${text}” …` : ""} --></${tag}>`;
  }
  // Rejestr elementów — po numerze można później zrobić zrzut ekranu z podświetleniem
  const refs = new Map();
  let refSeq = 0;
  function reg(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.__waRef && refs.get(el.__waRef) === el) return el.__waRef;
    el.__waRef = ++refSeq;
    refs.set(el.__waRef, el);
    return el.__waRef;
  }
  const describe = (el) => ({ snippet: snippet(el), selector: selectorOf(el), shadow: shadowPath(el), ref: reg(el) });
  // Opis elementu wskazanego przez zewnętrzny silnik (WAVE, IBM): numer, lokalizacja, widoczność dla czytnika, baner cookies
  function describeEl(el) {
    let sr = true;
    try { sr = srVisible(el); } catch { /* domyślnie widoczny */ }
    return { ...describe(el), sr, inConsent: !!flatClosest(el, (n) => n.nodeType === 1 && isConsentEl(n)) };
  }

  // Ramka zrzutu: przezroczysty prostokąt z marginesem wokół elementu, z czerwoną obwódką i numerem
  function shotClear() {
    document.querySelectorAll("[data-wa-shot]").forEach((n) => n.remove());
    document.querySelectorAll("[data-wa-hidden-cover]").forEach((n) => { n.style.visibility = n.getAttribute("data-wa-hidden-cover"); n.removeAttribute("data-wa-hidden-cover"); });
  }
  // Przyklejone paski (czat, cookies, nagłówek), które zasłaniają fotografowany element — ukryte na czas zrzutu
  function hideCovering(el) {
    const r = el.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const hit = deepHit(x, y);
      if (!hit || hit === el || flatContains(el, hit) || flatContains(hit, el)) continue;
      const cover = flatClosest(hit, (n) => n.nodeType === 1 && /^(fixed|sticky)$/.test(getComputedStyle(n).position));
      if (cover && !flatContains(cover, el) && !cover.hasAttribute("data-wa-shot") && !cover.hasAttribute("data-wa-hidden-cover")) {
        cover.setAttribute("data-wa-hidden-cover", cover.style.visibility || "");
        cover.style.visibility = "hidden";
      }
    }
  }
  // Element mógł zostać przebudowany przez framework (React/Vue) — szukamy go ponownie
  function refind(hint) {
    if (!hint) return null;
    if (hint.selector && !hint.selector.startsWith("…")) {
      try { const m = document.querySelectorAll(hint.selector); if (m.length === 1) return m[0]; } catch { /* zły selektor */ }
    }
    if (hint.tag && hint.text) {
      const want = norm(hint.text).toLowerCase();
      let found = null;
      walkFlat(document.documentElement, (n) => {
        if (!found && n.tagName.toLowerCase() === hint.tag && norm(n.textContent).toLowerCase() === want) found = n;
      });
      return found;
    }
    return null;
  }
  function shotPrep(ref, label, pad, hint, noScroll) {
    shotClear();
    let el = refs.get(ref);
    if (!el || !el.isConnected) el = refind(hint);
    if (!el || !el.isConnected) return { skip: "element zniknął ze strony (przebudowany przez skrypt)" };
    if (!noScroll) { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); hideCovering(el); }
    const r = el.getBoundingClientRect();
    const hidden = el.checkVisibility ? !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : false;
    if (hidden || r.width < 2 || r.height < 2) return { skip: "element niewidoczny na ekranie" };
    if (r.bottom < 0 || r.right < 0 || r.left > innerWidth + 50) return { skip: "element poza ekranem" };
    // Współrzędne okna + position:fixed: zrzut obszaru (clip) nie przewija strony, więc ramka trafia
    // także w elementy przyklejone (position:fixed/sticky), np. menu w nagłówku.
    const vw = document.documentElement.clientWidth || innerWidth;
    const padX = Math.max(pad, Math.round((480 - r.width) / 2));
    const left = Math.max(0, Math.floor(r.left - padX));
    const top = Math.max(0, Math.floor(r.top - pad));
    const width = Math.max(10, Math.min(vw - left, Math.ceil(r.width + 2 * padX), 1260));
    const height = Math.max(10, Math.min(innerHeight - top, Math.ceil(r.height + 2 * pad), 640));
    const box = document.createElement("div");
    box.setAttribute("data-wa-shot", "frame");
    box.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${width}px;height:${height}px;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;background:transparent`;
    const hl = document.createElement("div");
    hl.style.cssText = `position:absolute;left:${r.left - left - 3}px;top:${r.top - top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px;outline:3px solid #d00000;box-shadow:0 0 0 2px #fff,0 0 0 6px rgba(208,0,0,.35);border-radius:3px`;
    const badge = document.createElement("div");
    badge.textContent = label;
    badge.style.cssText = "position:absolute;left:0;top:0;background:#d00000;color:#fff;font:700 13px/1.2 system-ui,sans-serif;padding:3px 7px;border-radius:0 0 6px 0";
    box.append(hl, badge);
    document.documentElement.append(box);
    return { ok: true, clip: { x: left, y: top, width, height } };
  }
  // Obszar zajmowany przez widoczne elementy banera (sam kontener bywa zerowej wysokości, a treść jest position:fixed)
  function consentRect() {
    const el = consentEls.find((e) => e.isConnected);
    if (!el) return null;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    walkFlat(el, (n) => {
      const r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      x1 = Math.min(x1, r.left); y1 = Math.min(y1, r.top); x2 = Math.max(x2, r.right); y2 = Math.max(y2, r.bottom);
    });
    x1 = Math.max(0, x1); y1 = Math.max(0, y1); x2 = Math.min(innerWidth, x2); y2 = Math.min(innerHeight, y2);
    if (!(x2 - x1 > 10 && y2 - y1 > 10)) return null;
    return { x: Math.floor(x1), y: Math.floor(y1), width: Math.ceil(x2 - x1), height: Math.ceil(y2 - y1) };
  }
  // Mapa problemów: numerowane znaczniki na całej stronie
  function markAll(items) {
    shotClear();
    let n = 0;
    for (const it of items) {
      const el = refs.get(it.ref);
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const m = document.createElement("div");
      m.setAttribute("data-wa-shot", "mark");
      m.style.cssText = `position:absolute;left:${r.left + scrollX - 3}px;top:${r.top + scrollY - 3}px;width:${r.width + 6}px;height:${r.height + 6}px;outline:3px solid ${it.color};pointer-events:none;z-index:2147483647`;
      const b = document.createElement("div");
      b.textContent = it.label;
      b.style.cssText = `position:absolute;left:-3px;top:-22px;background:${it.color};color:#fff;font:700 12px/1.2 system-ui,sans-serif;padding:2px 5px;border-radius:4px;white-space:nowrap`;
      m.append(b);
      document.documentElement.append(m);
      n++;
    }
    window.scrollTo(0, 0);
    return n;
  }

  // ---------------- Baner zgody na cookies (CMP) ----------------
  const CMP = [
    ["Didomi", "#didomi-host"], ["OneTrust", "#onetrust-consent-sdk"], ["Cookiebot", "#CybotCookiebotDialog"],
    ["Usercentrics", "#usercentrics-root, #usercentrics-cmp-ui"], ["consentmanager", "#cmpbox, #cmpwrapper"],
    ["Quantcast", "#qc-cmp2-container"], ["Google Funding Choices", ".fc-consent-root"],
    ["TrustArc", "#truste-consent-track, #consent_blackbar"], ["CookieYes", ".cky-consent-container, #cookie-law-info-bar"],
    ["Complianz", "#cmplz-cookiebanner-container, .cmplz-cookiebanner"], ["iubenda", "#iubenda-cs-banner"],
    ["Axeptio", "#axeptio_overlay"], ["Osano", ".osano-cm-window"], ["Klaro", "#klaro"], ["Borlabs", "#BorlabsCookieBox"],
    ["Cookie-Script", "#cookiescript_injected"], ["Termly", "#termly-code-snippet-support"],
    ["Sourcepoint", "[id^='sp_message_container']"], ["Civic", "#ccc"], ["cookieconsent", ".cc-window, #cc-main"],
    ["Cookie Information", "#coiOverlay"], ["Piwik PRO", "#ppms_cm_consent_popup_overlay"],
  ];
  const CONSENT_RE = /cookie|ciasteczk|ciastecz|ciastk|consent|zgod[aęy] na|przetwarzani[ea] (twoich )?danych|rodo\b|gdpr|datenschutz|confidentialit|privacidad/i;
  const ACCEPT_IDS = [
    "#didomi-notice-agree-button", "#onetrust-accept-btn-handler", "#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
    "#CybotCookiebotDialogBodyButtonAccept", "[data-testid='uc-accept-all-button']", ".cky-btn-accept", ".cmplz-accept",
    ".fc-cta-consent", "#truste-consent-button", ".iubenda-cs-accept-btn", "#axeptio_btn_acceptAll",
    ".osano-cm-accept-all", ".cc-allow", ".cc-accept-all", ".cmpboxbtnyes", "#accept-all", "#acceptAll",
  ];
  const ACCEPT_WORDS = /akceptuj|zaakceptuj|zgadzam|zezwól|zezwalam|wyrażam zgodę|przejdź do serwisu|accept|allow|agree|got it|akzeptier|zustimmen|accepter|aceptar|accetta|přijmout|souhlas/i;
  const ALL_WORDS = /wszystk|\ball\b|alle|tout|todo|tutto|vše/i;
  const REJECT_WORDS = /odrzuć|odrzucam|tylko niezbędne|niezbędne|reject|decline|deny|ablehnen|refuser|rechazar|rifiuta|odmítnout/i;
  const SETTINGS_WORDS = /ustawieni|preferenc|dostosuj|zarządzaj|konfiguruj|settings|customi[sz]|manage|more options|einstellungen|paramètres|configurar/i;

  const consentEls = [];
  const isConsentEl = (n) => n.nodeType === 1 && n.hasAttribute("data-wa-consent");
  function visibleBox(el) {
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }
  function clickables(root) {
    const out = [];
    walkFlat(root, (n) => {
      if (n.matches("button, a[href], a[role], [role=button], input[type=button], input[type=submit]") && visibleBox(n)) out.push(n);
    });
    return out;
  }
  const labelOf = (b) => norm(b.innerText || b.value || b.getAttribute("aria-label") || b.getAttribute("title"));

  function findConsent() {
    for (const el of consentEls) if (el.isConnected && clickables(el).length) return info(el, el.getAttribute("data-wa-consent"), "wcześniej wykryty");
    let found = null;
    for (const [vendor, sel] of CMP) {
      for (const el of document.querySelectorAll(sel)) {
        if (clickables(el).length && CONSENT_RE.test(deepText(el))) { found = { el, vendor, how: "znany dostawca CMP" }; break; }
      }
      if (found) break;
    }
    if (!found) {
      // Heurystyka: widoczna nakładka (fixed/sticky/dialog) z tekstem o cookies i przyciskiem zgody/odmowy
      walkFlat(document, (n) => {
        if (found || n === document.body || n === document.documentElement) return;
        const role = n.getAttribute("role");
        let overlay = role === "dialog" || role === "alertdialog" || n.getAttribute("aria-modal") === "true" || (n.tagName === "DIALOG" && n.open);
        if (!overlay) { const pos = getComputedStyle(n).position; overlay = pos === "fixed" || pos === "sticky"; }
        if (!overlay || !visibleBox(n)) return;
        const txt = deepText(n);
        if (txt.length < 20 || txt.length > 5000 || !CONSENT_RE.test(txt)) return;
        const btns = clickables(n);
        if (!btns.some((b) => ACCEPT_WORDS.test(labelOf(b)) || REJECT_WORDS.test(labelOf(b)))) return;
        found = { el: n, vendor: "nierozpoznany (heurystyka)", how: "heurystyka nakładki" };
      });
      if (found) {
        // wejdź do zewnętrznego wrappera, jeśli nie zawiera innej treści
        const baseLen = deepText(found.el).length;
        for (let p = flatParent(found.el); p && p !== document.body && p !== document.documentElement; p = flatParent(p)) {
          const pos = getComputedStyle(p).position;
          const onlyChild = p.children.length === 1 || (p.shadowRoot && p.shadowRoot.children.length === 1);
          if (!(onlyChild || pos === "fixed" || pos === "absolute")) break;
          if (deepText(p).length > baseLen + 80) break;
          found.el = p;
        }
      }
    }
    if (!found) return null;
    found.el.setAttribute("data-wa-consent", found.vendor);
    if (!consentEls.includes(found.el)) consentEls.push(found.el);
    return info(found.el, found.vendor, found.how);
  }
  function info(el, vendor, how) {
    let modal = false;
    walkFlat(el, (n) => { if (n.getAttribute("aria-modal") === "true" || ["dialog", "alertdialog"].includes(n.getAttribute("role")) || n.tagName === "DIALOG") modal = true; });
    return {
      vendor, how, modal, inShadow: shadowPath(el).length > 0,
      selector: selectorOf(el), text: deepText(el, 400).slice(0, 220),
      buttons: clickables(el).map(labelOf).filter(Boolean).slice(0, 12),
    };
  }
  function consentVisible() {
    return consentEls.some((el) => el.isConnected && clickables(el).length > 0);
  }
  function consentButton() {
    const roots = consentEls.filter((el) => el.isConnected);
    for (const sel of ACCEPT_IDS) {
      for (const r of roots) {
        let hit = null;
        walkFlat(r, (n) => { if (!hit && n.matches(sel) && visibleBox(n)) hit = n; });
        if (hit) { window.__wa.lastButton = { label: labelOf(hit), kind: "akceptacja" }; return hit; }
      }
    }
    let best = null, bestScore = 0;
    for (const r of roots) {
      for (const b of clickables(r)) {
        const l = labelOf(b);
        if (!l || l.length > 60 || SETTINGS_WORDS.test(l)) continue;
        let s = 0;
        if (ACCEPT_WORDS.test(l)) s = ALL_WORDS.test(l) ? 3 : 2;
        else if (REJECT_WORDS.test(l)) s = 1;
        if (s > bestScore) { best = b; bestScore = s; }
      }
    }
    if (best) window.__wa.lastButton = { label: labelOf(best), kind: bestScore >= 2 ? "akceptacja" : "odmowa" };
    return best;
  }

  async function autoScroll(maxMs) {
    const start = Date.now();
    let y = 0;
    while (Date.now() - start < maxMs) {
      const h = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
      if (y >= h) break;
      y += Math.round(window.innerHeight * 0.8);
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 250));
    }
    window.scrollTo(0, 0);
  }

  // ---------------- Analiza semantyczna ----------------
  // Tekst wyglądający jak nagłówek (rozmiar/waga/klasa), który nie jest nagłówkiem — używane w audycie i w kontekście kroków Tab
  function pseudoHeading(el) {
    if (!["P", "DIV", "SPAN", "STRONG", "B", "FONT"].includes(el.tagName)) return null;
    const own = norm(Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => c.data).join(" "));
    if (own.length < 3) return null;
    const text = norm(el.innerText);
    if (text.length < 3 || text.length > 100 || !/\p{L}{3,}/u.test(text)) return null;
    if (el.querySelector("div,p,ul,ol,li,h1,h2,h3,h4,h5,h6,section,article,table,img,svg,button,a,input,select,textarea")) return null;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize) || 0;
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const cls = typeof el.className === "string" ? el.className : "";
    const headingClass = /(^|[\s_-])(h[1-6]|heading|headline|title|tytul|naglowek)([\s_-]|$)/i.test(cls);
    const looksLikeHeading = size >= 24 || (size >= 18.66 && weight >= 700) || (headingClass && size >= 16 && weight >= 600);
    if (!looksLikeHeading) return null;
    if (flatClosest(el, (n) => ["heading", "link", "button", "tab", "menuitem", "option", "columnheader", "rowheader"].includes(getRole(n)) || ["LABEL", "LEGEND", "CAPTION", "SUMMARY", "TH"].includes(n.tagName))) return null;
    if (!srVisible(el) || !onScreen(el)) return null;
    return { text, size: cs.fontSize, weight: cs.fontWeight };
  }

  // Kontekst elementu z fokusem: region, najbliższy wcześniejszy nagłówek, tekst obok, opis, a dla danych kontaktowych
  // (telefon, e-mail, kod) także „nagłówek” tylko wizualny. Przy Tabie czytnik mówi tylko nazwę elementu (i region,
  // gdy się zmienia) — nagłówków i tekstu obok nie czyta.
  const LANDMARK_PL = { banner: "nagłówek strony", navigation: "nawigacja", main: "główny", contentinfo: "stopka", complementary: "uzupełniający", region: "region", form: "formularz", search: "wyszukiwanie" };
  const PHONE_RE = /^\+?[\d\s()\-./]+$/;
  const SHORTCODE_RE = /^[*#][\d*#]{2,}$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  let ctxCache = null;
  function ctxLists(withVisual) {
    const now = performance.now();
    if (!ctxCache || now - ctxCache.t > 3000) ctxCache = { t: now, headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')].filter((h) => srVisible(h) && accName(h)), visual: null };
    if (withVisual && !ctxCache.visual) ctxCache.visual = [...document.querySelectorAll("p,div,span,strong,b,font")].filter((e) => pseudoHeading(e));
    return ctxCache;
  }
  // Rola regionu z tagu lub atrybutu (bez axe — działa też w trakcie przejścia Tabem)
  const SECTIONING = "article,aside,main,nav,section";
  function landmarkRole(n) {
    const r = (n.getAttribute("role") || "").trim().split(/\s+/)[0];
    if (r) return LANDMARK_PL[r] ? r : null;
    switch (n.tagName) {
      case "MAIN": return "main";
      case "NAV": return "navigation";
      case "ASIDE": return "complementary";
      case "HEADER": return n.parentElement && n.parentElement.closest(SECTIONING) ? null : "banner";
      case "FOOTER": return n.parentElement && n.parentElement.closest(SECTIONING) ? null : "contentinfo";
      case "FORM": return "form";
      case "SECTION": return "region";
      case "SEARCH": return "search";
      default: return null;
    }
  }
  const landmarkOf = (el) => flatClosest(flatParent(el), (n) => { const r = landmarkRole(n); return !!r && (!["region", "form"].includes(r) || !!accName(n)); });
  const precedes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b);
  function contactKind(el, name) {
    const href = el.getAttribute ? el.getAttribute("href") || "" : "";
    const digits = (name.match(/\d/g) || []).length;
    if (PHONE_RE.test(name) && digits >= 7) return "telefon";
    if (/^tel:/i.test(href) && !/\p{L}{2,}/u.test(name)) return "telefon";
    if (SHORTCODE_RE.test(name)) return "kod";
    if (EMAIL_RE.test(name)) return "e-mail";
    return null;
  }
  function focusContext(el) {
    if (!el || el.nodeType !== 1) return null;
    const name = accName(el);
    const kind = contactKind(el, name);
    const lmEl = landmarkOf(el);
    const lmRole = lmEl ? landmarkRole(lmEl) : null;
    const landmark = lmEl ? { role: lmRole, label: LANDMARK_PL[lmRole], name: lmRole === "main" ? "" : accName(lmEl).slice(0, 60) } : null;
    // ścieżka regionów od zewnętrznego — do odróżnienia wejścia do regionu (czytnik ogłasza) od wyjścia (cisza)
    const path = [];
    for (let n = lmEl; n; n = landmarkOf(n)) path.unshift(reg(n));
    const L = ctxLists(!!kind);
    // najbliższy wcześniejszy nagłówek — tylko z tego samego regionu (nagłówek z <main> nie opisuje numeru w stopce)
    let heading = null;
    for (const h of L.headings) if (precedes(h, el)) heading = h; else if (heading) break;
    if (heading && landmarkOf(heading) !== lmEl) heading = null;
    const out = { kind, landmark, path, heading: heading ? accName(heading).slice(0, 90) : null };
    if (!kind) return out;
    // tekst obok: najbliższy blok z elementem (akapit, punkt listy, komórka, zwykły blok), bez nazw linków i przycisków
    const block = flatClosest(flatParent(el), (n) => n.nodeType === 1 && (["P", "LI", "TD", "TH", "DD", "DT", "LABEL", "FIGCAPTION"].includes(n.tagName) || /^(block|flex|grid|list-item|table-cell)$/.test(getComputedStyle(n).display)));
    if (block) {
      let t = norm(block.innerText || "");
      for (const c of block.querySelectorAll('a,button,[role="button"],[role="link"]')) t = t.replace(norm(c.innerText || ""), " ");
      t = norm(t);
      // opis = prawdziwe słowo (≥ 4 litery); same godziny i skróty dni („pon.–pt. 8–20”) nie mówią, czyj to numer
      if (/\p{L}{4,}/u.test(t.replace(/\b(godz|godzin[ay]?|poniedzia\p{L}*|wtorek|środa|czwartek|piątek|sobota|niedziela|dni robocze)\b/giu, "")) && t.length < 300) out.local = t.slice(0, 120);
    }
    const desc = norm(`${idrefText(el, "aria-describedby")} ${el.getAttribute("title") || ""}`);
    if (desc && /\p{L}{3,}/u.test(desc)) out.describedBy = desc.slice(0, 120);
    let visual = null;
    for (const v of L.visual) {
      if (heading && !precedes(heading, v)) continue;
      if (precedes(v, el)) visual = v; else break;
    }
    if (visual && landmarkOf(visual) !== lmEl) visual = null; // „nagłówek” z innego regionu nie opisuje tego elementu
    if (visual) out.visual = norm(visual.innerText).slice(0, 90);
    out.digitsRun = kind === "telefon" && /\d{7,}/.test(name.replace(/^\+/, ""));
    return out;
  }

  function headingContext(el) {
    let anc = flatParent(el);
    for (let d = 0; anc && d < 8; d++, anc = flatParent(anc)) {
      if (anc === document.body || anc === document.documentElement || anc.tagName === "MAIN") break;
      let heading = null, visual = null, interactive = 0;
      walkFlat(anc, (n) => {
        if (n === el) return;
        const r = getRole(n);
        if (r === "link" || r === "button") interactive++;
        if (!heading && r === "heading" && srVisible(n) && accName(n)) heading = accName(n);
        if (!visual && !heading && !el.contains(n) && /title|heading|header|nazwa|tytul|name/i.test(typeof n.className === "string" ? n.className : "")) {
          const own = norm(Array.from(n.childNodes).filter((c) => c.nodeType === 3).map((c) => c.data).join(" "));
          if (own.length > 2 && onScreen(n)) visual = own;
        }
      });
      if (interactive > 12) break;
      if (heading) return { text: heading.slice(0, 90), source: "nagłówek" };
      if (visual) return { text: visual.slice(0, 90), source: "tekst wyglądający na tytuł" };
    }
    return null;
  }
  function programmaticContext(el, name) {
    const c = flatClosest(flatParent(el), (n) => ["P", "LI", "TD", "TH", "DD"].includes(n.tagName));
    if (!c) return false;
    return norm(c.innerText).length > name.length + 10;
  }
  function idrefText(el, attr) {
    const ids = (el.getAttribute(attr) || "").trim().split(/\s+/).filter(Boolean);
    const root = el.getRootNode();
    return norm(ids.map((id) => { const t = root.getElementById ? root.getElementById(id) : document.getElementById(id); return t ? t.textContent : ""; }).join(" "));
  }

  const BAD_ALT = new Set(["obraz", "obrazek", "zdjecie", "zdjęcie", "grafika", "fotografia", "foto", "ikona", "ikonka",
    "image", "img", "photo", "picture", "graphic", "icon", "banner", "baner", "logo", "spacer", "placeholder", "alt", "null", "undefined"]);
  const FILE_ALT = /\.(jpe?g|png|gif|webp|svg|avif|bmp)$|^(img|image|dsc|pic|photo|zdj)[-_ ]?\d+/i;
  const NO_LABEL_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "checkbox", "radio", "range", "color", "file"]);
  const PURPOSES = [
    [/e-?mail/i, "email"], [/\b(tel|telefon|phone|mobile|komórk)/i, "tel"],
    [/imi[eę] i nazwisko|full.?name/i, "name"], [/\bimi[eę]\b|first.?name|given.?name|fname/i, "given-name"],
    [/nazwisk|last.?name|family.?name|surname|lname/i, "family-name"],
    [/kod.?poczt|postal|zip|post.?code|postcode/i, "postal-code"],
    [/ulic|street|address|adres/i, "street-address"], [/miasto|miejscowo|\bcity\b|\btown\b/i, "address-level2"],
    [/\bkraj\b|country/i, "country-name"], [/firma|company|organi[sz]ation/i, "organization"],
    [/data urodzenia|birth|bday/i, "bday"],
  ];

  function audit(scope, genericList) {
    setup();
    const generic = new Set(genericList);
    const out = {
      headings: [], ambiguous: [], blankTarget: [], fakeButtons: [], singleLists: [], pseudoHeadings: [],
      autocomplete: [], suspiciousAlt: [], redundantAlt: [], unnamedDialogs: [],
      stats: { elements: 0, shadowRoots: 0 },
    };
    const roots = scope === "consent" ? consentEls.filter((e) => e.isConnected) : [document];
    const skip = scope === "consent" ? null : isConsentEl;
    const els = [];
    for (const r of roots) walkFlat(r, (n) => els.push(n), skip);
    out.stats.elements = els.length;
    const seenPseudo = new Set();

    for (const el of els) {
      if (el.shadowRoot) out.stats.shadowRoots++;
      const role = getRole(el);
      const tag = el.tagName;

      if (role === "heading") {
        const ariaLevel = parseInt(el.getAttribute("aria-level"), 10);
        const tagLevel = /^H[1-6]$/.test(tag) ? parseInt(tag[1], 10) : null;
        const dlg = flatClosest(el, (n) => ["dialog", "alertdialog"].includes(n.getAttribute("role")) || n.tagName === "DIALOG" || n.getAttribute("aria-modal") === "true");
        const sr = srVisible(el);
        // Role z „dziećmi prezentacyjnymi” (ARIA 1.2) — nagłówek w środku traci rolę w drzewie dostępności
        const par = flatParent(el);
        const swallow = par ? flatClosest(par, (n) => PRESENTATIONAL_CHILDREN.has(getRole(n))) : null;
        out.headings.push({
          swallowedBy: swallow ? `${getRole(swallow)} ${hostDesc(swallow)}` : null, swallowRef: swallow ? reg(swallow) : null,
          level: ariaLevel >= 1 ? ariaLevel : (tagLevel || 2), tag: tag.toLowerCase(),
          name: sr ? accName(el) : norm(el.textContent).slice(0, 120),
          sr, screen: onScreen(el), dialog: dlg ? (accName(dlg) || hostDesc(dlg)) : null, ...describe(el),
        });
        continue;
      }

      if (role === "link" || role === "button") {
        if (!srVisible(el)) continue;
        const name = accName(el);
        const key = name.toLowerCase().replace(/[\s›»→>…:.!]+$/g, "").replace(/^[\s‹«←<]+/g, "").trim();
        const describedBy = idrefText(el, "aria-describedby");
        if (generic.has(key)) {
          out.ambiguous.push({
            role, name, key, href: tag === "A" && el.href ? el.href : (el.getAttribute("href") || ""),
            context: headingContext(el), progContext: programmaticContext(el, name), describedBy, ...describe(el),
          });
        }
        if (role === "link" && (el.getAttribute("target") || "").toLowerCase() === "_blank") {
          const all = `${name} ${describedBy} ${el.getAttribute("title") || ""}`;
          if (!/now(ej|ym|a|e|ą) (kart|okn|zakład)|nowym oknie|nowej karcie|new (tab|window)|external|zewnętrzn|opens in/i.test(all)) {
            out.blankTarget.push({ name, href: el.href || el.getAttribute("href") || "", ...describe(el) });
          }
        }
        const roleAttr = (el.getAttribute("role") || "").trim().split(/\s+/)[0];
        if (roleAttr === role) {
          const native = role === "button" ? ["BUTTON", "INPUT", "SUMMARY"].includes(tag) : ((tag === "A" || tag === "AREA") && el.hasAttribute("href"));
          if (!native) {
            let focusableChild = false;
            walkFlat(el, (n) => { if (n !== el && !focusableChild && isTabbable(n)) focusableChild = true; });
            out.fakeButtons.push({
              tag: tag.toLowerCase(), roleAttr, name, focusable: isTabbable(el), focusableChild,
              disabled: el.getAttribute("aria-disabled") === "true", ...describe(el),
            });
          }
        }
        continue;
      }

      if (role === "list" && srVisible(el)) {
        const items = Array.from(el.children).filter((c) => getRole(c) === "listitem" && srVisible(c));
        if (items.length === 1) out.singleLists.push({ tag: tag.toLowerCase(), item: norm(items[0].innerText).slice(0, 80), ...describe(el) });
        continue;
      }

      if (tag === "IMG" && el.hasAttribute("alt") && srVisible(el)) {
        const alt = norm(el.getAttribute("alt"));
        if (!alt) continue;
        const base = (el.getAttribute("src") || "").split(/[?#]/)[0].split("/").pop().replace(/\.[a-z0-9]+$/i, "").toLowerCase();
        if (BAD_ALT.has(alt.toLowerCase()) || FILE_ALT.test(alt) || (base && alt.toLowerCase() === base)) {
          out.suspiciousAlt.push({ alt, ...describe(el) });
        }
        const container = flatClosest(flatParent(el), (n) => ["link", "button"].includes(getRole(n)));
        if (container) {
          const visibleText = norm(container.innerText);
          if (visibleText && visibleText.toLowerCase() === alt.toLowerCase()) {
            out.redundantAlt.push({ alt, container: snippet(container), ...describe(el) });
          }
        }
        continue;
      }

      if ((tag === "INPUT" && !NO_LABEL_TYPES.has((el.getAttribute("type") || "text").toLowerCase())) || tag === "TEXTAREA") {
        if (!srVisible(el)) continue;
        const labelText = el.labels ? norm(Array.from(el.labels).map((l) => l.innerText).join(" ")) : "";
        // pole opisane tylko placeholderem: zgłaszają WAVE (label_missing) i IBM (input_label_*) — bez reguły własnej
        const placeholder = norm(el.getAttribute("placeholder"));
        const type = (el.getAttribute("type") || "text").toLowerCase();
        const ac = (el.getAttribute("autocomplete") || "").trim().toLowerCase();
        const isSearch = type === "search" || getRole(el) === "searchbox" || /search|szukaj|wyszuk|^q$/i.test(`${el.name} ${el.id}`);
        if (tag === "INPUT" && !isSearch && ["text", "email", "tel", ""].includes(type) && (!ac || ac === "on" || ac === "off")) {
          const hints = `${type === "email" ? "email" : ""} ${type === "tel" ? "tel" : ""} ${el.name} ${el.id} ${placeholder} ${labelText} ${el.getAttribute("aria-label") || ""}`;
          const hit = PURPOSES.find(([re]) => re.test(hints));
          if (hit) out.autocomplete.push({ suggestion: hit[1], label: labelText || placeholder || el.name || el.id, current: ac || null, ...describe(el) });
        }
        continue;
      }

      if ((role === "dialog" || role === "alertdialog") && srVisible(el) && !accName(el)) {
        out.unnamedDialogs.push({ ...describe(el) });
        continue;
      }

      // „Possible heading” — tekst wyglądający jak nagłówek bez semantyki nagłówka
      if (["P", "DIV", "SPAN", "STRONG", "B", "FONT"].includes(tag)) {
        const ph = pseudoHeading(el);
        if (!ph) continue;
        const k = ph.text.toLowerCase();
        if (seenPseudo.has(k)) continue;
        seenPseudo.add(k);
        out.pseudoHeadings.push({ ...ph, ...describe(el) });
      }
    }

    out.meta = {
      title: document.title, url: location.href, lang: document.documentElement.getAttribute("lang"),
      textSample: scope === "consent" ? "" : (document.body ? document.body.innerText.slice(0, 30000) : ""),
    };
    teardown();
    return out;
  }

  // ---------------- Nadmiarowość i nadużycia ARIA (warstwa „ludzka”) ----------------
  // Źródła: Understanding WCAG 2.2 — 2.5.3 (aria-label nadpisuje widoczny tekst), H2, H33, H67, H86,
  // F30/F39 (alt), F32 (spacje w słowie), F71 (znaki udające litery), 3.1.2 (język fragmentów).
  const ROLE_WORDS = {
    link: /(^|[\s,.:;(–-])(link|linki|linku|odnośnik|odnosnik|odsyłacz|hiperłącze)(?=[\s,.:;)–-]|$)/i,
    button: /(^|[\s,.:;(–-])(przycisk|przycisku|button|btn)(?=[\s,.:;)–-]|$)/i,
    heading: /(^|[\s,.:;(–-])(nagłówek|naglowek|heading)(?=[\s,.:;)–-]|$)/i,
  };
  const STATE_RE = /(^|[\s,.:;(\[–-])(disabled|enabled|selected|unselected|active|inactive|checked|unchecked|expanded|collapsed|pressed|wybrany|wybrana|aktywny|aktywna|nieaktywny|nieaktywna|zaznaczony|zaznaczona|niezaznaczony|rozwinięty|rozwinięta|zwinięty|zwinięta|niedostępny|niedostępna|wyłączony|wyłączona)(?=[\s,.:;)\]–-]|$)/i;
  const STATE_ATTRS = [
    [/disabled|enabled|nieaktywn|inactive|niedostępn|wyłączon/i, (el) => el.disabled === true || el.hasAttribute("aria-disabled")],
    [/selected|wybran/i, (el) => el.hasAttribute("aria-selected") || el.hasAttribute("aria-current") || el.selected === true],
    [/checked|zaznaczon/i, (el) => el.hasAttribute("aria-checked") || typeof el.checked === "boolean" && (el.type === "checkbox" || el.type === "radio")],
    [/expanded|collapsed|rozwinięt|zwinięt/i, (el) => el.hasAttribute("aria-expanded")],
    [/pressed/i, (el) => el.hasAttribute("aria-pressed")],
    [/active|aktywn/i, (el) => el.hasAttribute("aria-current") || el.hasAttribute("aria-selected") || el.hasAttribute("aria-pressed")],
  ];
  const INTERACTIVE_ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio",
    "option", "textbox", "searchbox", "combobox", "slider", "spinbutton", "treeitem", "gridcell", "scrollbar", "listbox", "tree", "grid",
    "tablist", "menu", "menubar", "radiogroup", "toolbar", "application", "dialog", "alertdialog"]);
  const NAME_PROHIBITED_TAGS = new Set(["DIV", "SPAN", "P", "B", "I", "EM", "STRONG", "CODE", "SMALL", "SUB", "SUP", "DEL", "INS", "S", "U", "PRE", "MARK", "ABBR", "CITE", "Q", "TIME", "DATA"]);
  const NAME_PROHIBITED_ROLES = new Set(["generic", "paragraph", "caption", "code", "deletion", "emphasis", "insertion", "presentation", "none", "strong", "subscript", "superscript"]);
  const SYMBOL_RE = /\p{Extended_Pictographic}|[→←↑↓↗↘➔➜➝➞➡⇒►▶◀◄»«›‹✓✔✗✘★☆♥❤]/u;
  const ALT_PREFIX_RE = /^(zdjęcie|zdjecie|obrazek|obraz|grafika|ilustracja|ikona|ikonka|fotografia|foto|image of|image|picture of|picture|photo of|photo|icon|graphic of|graphic)\s*[:–—,-]?\s+\S/i;
  // bez \b — w JS \b nie działa po polskich znakach („przejdź”)
  const SKIP_RE = /^(skip|jump|go)(\s|$).*(content|main|navigation|menu)|^(przejdź|przejdz|przeskocz|pomiń|pomin)(\s|$).*(treść|treści|tresci|zawartość|zawartości|zawartosci|główn|glown|nawigacj|menu)/i;
  const LOOKALIKE_RE = /[\u{1D400}-\u{1D7FF}]/u;
  const SPACED_RE = /(^|[\s(])((?:\p{L} ){3,}\p{L})(?=[\s).,!?]|$)/u;

  // Język krótkich tekstów (nazwy dostępne, etykiety): rozpoznajemy angielski i polski
  const EN_WORDS = new Set(("skip main content home basket cart item items shop store search login log sign signin logout account my your our the of and for with on by at from " +
    "more read learn view see show hide open close next previous prev back submit send buy now add remove delete edit save cancel yes help contact about us news " +
    "privacy policy terms conditions settings accept reject all customer customers segment segments business utilities footer header navigation channels channel follow share " +
    "download upload details product products offer offers price prices free new sale deal deals page pages top bottom left right up down slide slides carousel pause play " +
    "image icon link button label field required optional error success warning loading select selected choose option options filter filters sort results result found not " +
    "available unavailable out stock checkout payment delivery shipping order orders track tracking wishlist compare language country find support question questions answer " +
    "call phone number address name first last password forgot remember me create register subscribe unsubscribe get started go toggle expand collapse dropdown tab tabs panel " +
    "dialog modal banner hero disabled enabled active inactive item list menu-item user profile sign-in log-in log-out here click this that is are be will can our we you it " +
    "what how why when where which who").split(/\s+/));
  // „to” celowo pominięte — jest i polskie, i angielskie
  const PL_STOP = new Set(("i w z na do się sie nie jest oraz dla po od za o że ze jak czy lub przez pod nad przy oraz albo bez są sa ten ta tym tej tego " +
    "twój twoje twoja nasz nasze nasza wszystkie więcej wiecej koszyk sklep oferta oferty strona strony główna glowna treść tresc pomoc szukaj zaloguj kontakt").split(/\s+/));
  const LOANWORDS = new Set(("link linki linku internet online offline e-mail email mail wi-fi wifi wi fi router smartfon smartphone laptop tablet newsletter cookies cookie menu ok start stop " +
    "promo premium smart tv hd 4k 5g lte sms mms pin puk esim sim app blog chat faq video media social marketing design box plus standard fiber światłowód " +
    "facebook instagram youtube linkedin twitter tiktok google apple android ios windows").split(/\s+/));
  function guessLang(text, brand) {
    const t = String(text || "").toLowerCase();
    if (!t || t.length > 160) return null;
    const tokens = t.match(/\p{L}[\p{L}'’-]*/gu) || [];
    const content = tokens.filter((w) => w.length >= 2 && !LOANWORDS.has(w) && !brand.has(w));
    if (!content.length) return null;
    const diac = /[ąćęłńóśźż]/i.test(t);
    const pl = tokens.filter((w) => PL_STOP.has(w)).length;
    const en = content.filter((w) => EN_WORDS.has(w)).length;
    if (!diac && pl === 0 && en >= 1 && en / content.length >= 0.5) return "en";
    if ((diac || pl >= 1) && en === 0) return "pl";
    return null;
  }
  const normHref = (el) => {
    const raw = el.getAttribute("href");
    if (raw == null || raw === "" || /^javascript:/i.test(raw)) return null;
    try { const u = new URL(el.href, location.href); return u.origin + u.pathname.replace(/\/$/, "") + u.search + (raw.startsWith("#") ? u.hash : ""); } catch { return raw; }
  };
  const closestLang = (el) => {
    const n = flatClosest(el, (x) => x !== document.documentElement && x.hasAttribute && x.hasAttribute("lang"));
    return n ? (n.getAttribute("lang") || "").toLowerCase().split(/[-_]/)[0] : null;
  };
  const isScrollable = (el) => {
    const cs = getComputedStyle(el);
    return (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) || (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2);
  };
  const implicitRole = (el) => { try { return ax().commons.aria.implicitRole(el) || null; } catch { return null; } };
  const nativelyFocusable = (el) => {
    const t = el.tagName;
    return ((t === "A" || t === "AREA") && el.hasAttribute("href")) || ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "IFRAME", "VIDEO", "AUDIO"].includes(t) || el.isContentEditable;
  };
  const cmp = (s) => norm(String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " "));

  function qualityScan(scope, brandList) {
    setup();
    const brand = new Set((brandList || []).map((w) => w.toLowerCase()));
    const q = {
      ariaDup: [], ariaNotFirst: [], roleWord: [], stateInName: [], redundantTitle: [], roleConflict: [],
      nameOnGeneric: [], adjacentLinks: [], skipLinks: [], tabindexNon: [], altPrefix: [], altCaption: [], symbols: [],
      describedDup: [], foreign: [], spaced: [], lookalike: [], selfLinks: [],
    };
    const roots = scope === "consent" ? consentEls.filter((e) => e.isConnected) : [document];
    const skip = scope === "consent" ? null : isConsentEl;
    const els = [];
    for (const r of roots) walkFlat(r, (n) => els.push(n), skip);
    const seq = []; // kontrolki w kolejności renderowania — do wykrywania sąsiednich linków
    const seenForeign = new Set();
    const addForeign = (el, text, where) => {
      const g = guessLang(text, brand);
      if (!g) return;
      const own = closestLang(el);
      if (own && own === g) return;
      const k = `${where}|${text}`;
      if (seenForeign.has(k)) return;
      seenForeign.add(k);
      q.foreign.push({ text: norm(text).slice(0, 120), guess: g, where, ownLang: own, ...describe(el) });
    };

    for (const el of els) {
      if (!srVisible(el)) continue;
      const tag = el.tagName;
      const role = getRole(el);
      const explicit = (el.getAttribute("role") || "").trim().split(/\s+/)[0] || null;
      const interactive = role && INTERACTIVE_ROLES.has(role);
      const isLandmark = ["navigation", "search", "form", "region", "main", "banner", "contentinfo", "complementary"].includes(role);
      let name = "";
      if (interactive || role === "heading" || role === "img" || isLandmark || el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby")) name = accName(el);
      // innerText liczony leniwie — dla każdego elementu byłby kosztem kwadratowym
      let _vis = null;
      const vis = () => {
        if (_vis === null) {
          try { _vis = norm(el.innerText || ""); } catch { _vis = ""; }
          if (_vis.length > 200) _vis = "";
        }
        return _vis;
      };

      if (interactive && (tag === "A" || role === "link" || role === "button")) {
        const imageOnly = tag === "A" && !!el.querySelector("img, svg") && !norm(el.textContent);
        seq.push({ el, role, href: tag === "A" ? normHref(el) : null, name, imageOnly });
        // Link do bieżącej strony (href="#" lub ten sam adres) — zwykle przycisk menu przebrany za link
        if (tag === "A" && role === "link") {
          const raw = (el.getAttribute("href") || "").trim();
          const here = location.origin + location.pathname.replace(/\/$/, "") + location.search;
          const cur = (el.getAttribute("aria-current") || "").toLowerCase();
          // link do strony głównej (logo, „Home”) na stronie głównej jest normalny — pomijamy ścieżkę „/”
          const isRoot = location.pathname.replace(/\/$/, "") === "" && !location.search;
          if ((raw === "#" || (!raw.startsWith("#") && !isRoot && normHref(el) === here)) && !(cur && cur !== "false")) {
            q.selfLinks.push({ name, href: raw, expanded: el.hasAttribute("aria-expanded"), popup: el.hasAttribute("aria-haspopup"), ...describe(el) });
          }
        }
      }
      else if (interactive || nativelyFocusable(el)) seq.push({ el, role, href: null, name });

      // 1. aria-label / aria-labelledby a widoczny tekst
      if ((el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby")) && name && (interactive || role === "heading") && vis()) {
        const visible = vis();
        const v = cmp(visible), n = cmp(name);
        if (v && n === v) q.ariaDup.push({ attr: el.hasAttribute("aria-label") ? "aria-label" : "aria-labelledby", name, ...describe(el) });
        else if (v && (v.match(/\p{L}/gu) || []).length >= 2 && n.includes(v) && n.indexOf(v) > 0) q.ariaNotFirst.push({ name, visible, ...describe(el) });
      }
      // 2. słowo roli w nazwie
      if (name && ROLE_WORDS[role] && ROLE_WORDS[role].test(name)) q.roleWord.push({ role, name, ...describe(el) });
      // 3. stan wpisany w nazwę
      if (name && interactive) {
        const m = STATE_RE.exec(name);
        if (m) {
          const word = m[2];
          const rule = STATE_ATTRS.find(([re]) => re.test(word));
          q.stateInName.push({ role, name, word, hasState: rule ? rule[1](el) : false, ...describe(el) });
        }
      }
      // 4. title powtarza nazwę / tekst / adres; title na obrazie dekoracyjnym
      const title = norm(el.getAttribute("title") || "");
      if (title && !["IFRAME", "ABBR", "ACRONYM", "FRAME"].includes(tag)) {
        const href = tag === "A" ? (el.getAttribute("href") || "") : "";
        const bare = (u) => String(u).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/.]+$/, "");
        const imgAlt = el.querySelector ? norm((el.querySelector("img[alt]") || {}).alt || "") : "";
        const ownText = norm(el.getAttribute("aria-label") || vis() || imgAlt);
        if (tag === "IMG" && el.getAttribute("alt") === "") q.redundantTitle.push({ kind: "decorative", title, ...describe(el) });
        else if (href && (bare(title) === bare(href) || bare(title) === bare(el.href))) q.redundantTitle.push({ kind: "url", title, ...describe(el) });
        else if (ownText && cmp(title) === cmp(ownText)) q.redundantTitle.push({ kind: "same", title, ...describe(el) });
      }
      // 5. rola jawna = domyślna; rola sprzeczna z natywnym elementem
      if (explicit) {
        const impl = implicitRole(el);
        // rola równa domyślnej: zgłasza IBM (aria_role_redundant) — bez reguły własnej
        if (impl && impl !== explicit && explicit !== "none" && explicit !== "presentation" &&
          (nativelyFocusable(el) || /^H[1-6]$/.test(tag)) && !(tag === "A" && !el.hasAttribute("href")) &&
          // <button role="tab|switch|menuitem…"> — wzorce ARIA APG, dozwolone przez ARIA in HTML (zachowanie przycisku pasuje)
          !(tag === "BUTTON" && /^(tab|switch|menuitem|menuitemcheckbox|menuitemradio)$/.test(explicit))) {
          q.roleConflict.push({ role: explicit, implicit: impl, tag: tag.toLowerCase(), ...describe(el) });
        }
      }
      // 6. nazwa na elemencie, któremu nie wolno jej mieć (ARIA 1.2)
      if ((el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby")) &&
        ((!explicit && NAME_PROHIBITED_TAGS.has(tag)) || (explicit && NAME_PROHIBITED_ROLES.has(explicit)))) {
        const label = norm(el.getAttribute("aria-label") || idrefText(el, "aria-labelledby"));
        if (label) q.nameOnGeneric.push({ label, ...describe(el) }); // pusty aria-label niczego nie psuje
      }
      // 7. tabindex na elemencie nieinteraktywnym
      const ti = el.getAttribute("tabindex");
      if (ti !== null && ti.trim() !== "" && parseInt(ti, 10) >= 0 && !nativelyFocusable(el) && !interactive &&
        !el.hasAttribute("onclick") && !isScrollable(el) && tag !== "BODY" && tag !== "HTML" &&
        !(el.shadowRoot && el.shadowRoot.delegatesFocus)) {
        q.tabindexNon.push({ tabindex: ti, role: role || "brak (generic)", ...describe(el) });
      }
      // 8. alt: przedrostek „Zdjęcie: …”, alt = podpis
      if (tag === "IMG" && el.hasAttribute("alt")) {
        const alt = norm(el.getAttribute("alt"));
        if (alt && ALT_PREFIX_RE.test(alt)) q.altPrefix.push({ alt, ...describe(el) });
        const fig = flatClosest(el, (n) => n.tagName === "FIGURE");
        const cap = fig ? fig.querySelector("figcaption") : null;
        if (alt && cap && cmp(cap.textContent) === cmp(alt)) q.altCaption.push({ alt, ...describe(el) });
        if (alt) addForeign(el, alt, "alt");
      }
      // 9. symbole i emoji w nazwach
      if (name && (interactive || role === "heading") && SYMBOL_RE.test(name)) q.symbols.push({ role, name, ...describe(el) });
      // 10. opis powtarza nazwę
      if (el.hasAttribute("aria-describedby") && name) {
        const d = idrefText(el, "aria-describedby");
        if (d && (cmp(d) === cmp(name) || (cmp(d).length > 3 && cmp(name).includes(cmp(d))))) q.describedDup.push({ name, description: d, ...describe(el) });
      }
      // 11. język: nazwy kontrolek, nagłówków i regionów
      if (name && (interactive || role === "heading" || (isLandmark && (el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby"))))) {
        addForeign(el, name, isLandmark ? `nazwa regionu (${role})` : role);
      }
      // 12. krótkie teksty bez dzieci-elementów (etykiety, komórki, akapity)
      const visible = !el.firstElementChild && !interactive && role !== "heading" ? vis() : "";
      if (visible && visible.length <= 80) {
        addForeign(el, visible, "tekst");
        if (LOOKALIKE_RE.test(visible) && !el.hasAttribute("aria-label")) q.lookalike.push({ text: visible, ...describe(el) });
        const sm = SPACED_RE.exec(visible);
        if (sm) {
          const letters = sm[2].replace(/ /g, "");
          const alphabetic = [...letters.toUpperCase()].every((c, i, a) => i === 0 || c.charCodeAt(0) === a[i - 1].charCodeAt(0) + 1);
          if (!alphabetic) q.spaced.push({ text: sm[2], ...describe(el) });
        }
      } else if (name && LOOKALIKE_RE.test(name)) {
        q.lookalike.push({ text: name, ...describe(el) });
      }
    }

    // Sąsiednie linki do tego samego celu (H2) — bez innej kontrolki pomiędzy, w tej samej „karcie”
    const depthTo = (a, anc) => { let d = 0; for (let n = a; n && n !== anc; n = flatParent(n)) d++; return d; };
    for (let i = 1; i < seq.length; i++) {
      const a = seq[i - 1], b = seq[i];
      if (!a.href || !b.href || a.href !== b.href) continue;
      if (SKIP_RE.test(a.name || "") && SKIP_RE.test(b.name || "")) continue; // osobna reguła: duplicate-skip-links
      // H2 dotyczy tej samej treści podanej dwa razy (obrazek + tekst); różne nazwy to inny problem (selfLinks)
      const an = cmp(a.name), bn = cmp(b.name);
      if (!(a.imageOnly || b.imageOnly || !an || !bn || an === bn || an.includes(bn) || bn.includes(an))) continue;
      let common = null;
      for (let n = flatParent(a.el); n; n = flatParent(n)) { if (n.contains && n.contains(b.el)) { common = n; break; } }
      if (!common || depthTo(a.el, common) > 5 || depthTo(b.el, common) > 5) continue;
      q.adjacentLinks.push({ href: b.href, first: a.name, second: b.name, ...describe(a.el), second_selector: selectorOf(b.el) });
    }
    // Linki pomijające
    for (const s of seq) if ((s.role === "link" || s.role === "button") && s.name && SKIP_RE.test(s.name)) q.skipLinks.push({ role: s.role, name: s.name, href: s.href, ...describe(s.el) });

    teardown();
    return q;
  }

  // ---------------- Testy zachowania (grupa B) ----------------
  const refEl = (ref) => { const el = refs.get(ref); return el && el.isConnected ? el : null; };
  const flatContains = (a, b) => { for (let n = b; n; n = flatParent(n)) if (n === a) return true; return false; };
  const FOCUSABLE_SEL = 'a[href],area[href],button,input:not([type="hidden"]),select,textarea,summary,iframe,[tabindex]:not([tabindex="-1"]),[contenteditable=""],[contenteditable="true"]';
  const POINTER_PROPS = ["onClick", "onMouseDown", "onMouseUp", "onPointerDown", "onPointerUp", "onTouchStart", "onTouchEnd", "onDoubleClick"];
  const KEY_PROPS = ["onKeyDown", "onKeyUp", "onKeyPress"];
  // Obsługa zdarzeń zapisana przez frameworki na węzłach DOM (React 17+ deleguje do korzenia — CDP jej nie widzi)
  function frameworkHandlers(el) {
    const out = { pointer: [], key: [], fw: null };
    try {
      for (const k of Object.keys(el)) {
        if (k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$")) {
          const p = el[k] || {};
          out.fw = "React";
          POINTER_PROPS.forEach((n) => typeof p[n] === "function" && out.pointer.push(n));
          KEY_PROPS.forEach((n) => typeof p[n] === "function" && out.key.push(n));
        }
      }
      if (el._vei) { // Vue 3
        out.fw = out.fw || "Vue";
        for (const n of Object.keys(el._vei)) {
          if (/^on(click|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend|dblclick)/i.test(n)) out.pointer.push(n);
          if (/^on(keydown|keyup|keypress)/i.test(n)) out.key.push(n);
        }
      }
    } catch { /* obiekt zablokowany */ }
    // React ustawia pusty el.onclick (obejście dla Safari) — to nie jest osobna obsługa
    if (el.hasAttribute("onclick") || (typeof el.onclick === "function" && out.fw !== "React")) out.pointer.push("onclick");
    out.noopOnclick = out.fw === "React" && typeof el.onclick === "function" && !el.hasAttribute("onclick");
    if (el.hasAttribute("onkeydown") || el.hasAttribute("onkeyup") || typeof el.onkeydown === "function") out.key.push("onkeydown");
    return out;
  }
  const SENSORY_RE = new RegExp([
    "(klikn|naciśn|wybierz|użyj|zaznacz|press|click|select|tap)\\S*\\s+(\\S+\\s+){0,3}(zielon|czerwon|niebiesk|żółt|pomarańczow|szar|green|red|blue|yellow|orange|grey|gray)\\S*",
    "(zielon|czerwon|niebiesk|żółt|pomarańczow|green|red|blue|yellow|orange)\\S*\\s+(\\S+\\s+)?(przycisk|ikon|strzałk|link|pol[ea]|button|icon|arrow|field)",
    "(okrągł|kwadratow|trójkątn|round|square|circular)\\S*\\s+(\\S+\\s+)?(przycisk|ikon|button|icon)",
    "(po|w|na|in the|on the)\\s+(prawej|lewej|right|left)(\\s+(stronie|kolumnie|side|column))?",
    "(prawym|lewym)\\s+(górnym|dolnym)\\s+rogu|(top|bottom|upper|lower)[- ](right|left)\\s+corner",
    "oznaczon\\S*\\s+(na\\s+)?(kolorem\\s+)?(czerwono|zielono|czerwonym|zielonym)|marked\\s+in\\s+(red|green)",
    "(po|after)\\s+(usłyszeniu|sygnale|dźwięku|the\\s+(beep|tone|sound))",
  ].join("|"), "i");

  function behaviorScan(scope) {
    setup();
    const out = { h1: [], sensory: [], fields: [], passwords: [], captcha: [], mouse: [], legendFound: false, starFields: 0 };
    const roots = scope === "consent" ? consentEls.filter((e) => e.isConnected) : [document];
    const skip = scope === "consent" ? null : isConsentEl;
    const els = [];
    for (const r of roots) walkFlat(r, (n) => els.push(n), skip);
    const seenSentence = new Set();
    const cands = [];

    for (const el of els) {
      const tag = el.tagName;
      const role = getRole(el);
      if (!srVisible(el) && !onScreen(el)) continue;

      // 1.3.3 — zdania z instrukcjami opartymi na kolorze, kształcie, położeniu, dźwięku
      if (["P", "LI", "LABEL", "TD", "DD", "LEGEND", "SPAN", "DIV", "SMALL", "STRONG", "EM"].includes(tag) && el.firstChild) {
        const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => c.data).join(" ");
        if (norm(own).length > 15) {
          let text = "";
          try { text = norm(el.innerText || ""); } catch { /* brak */ }
          for (const s of text.split(/(?<=[.!?])\s+/)) {
            if (s.length < 12 || s.length > 300 || seenSentence.has(s)) continue;
            const m = SENSORY_RE.exec(s);
            // instrukcja podająca też nazwę/etykietę („…strzałkę «Dalej»…”) nie opiera się WYŁĄCZNIE na zmysłach (Understanding 1.3.3, przykład 2)
            if (m && !/[„"“”«»'‘’]/.test(s)) { seenSentence.add(s); out.sensory.push({ sentence: s, match: m[0], ...describe(el) }); }
          }
        }
      }
      if (/^H1$/.test(tag) || (role === "heading" && el.getAttribute("aria-level") === "1")) out.h1.push(accName(el));

      // Pola formularzy: gwiazdka „wymagane” a atrybut required
      const isField = (tag === "INPUT" && !["hidden", "submit", "button", "reset", "image"].includes((el.type || "").toLowerCase())) || tag === "SELECT" || tag === "TEXTAREA";
      if (isField) {
        const labels = [...(el.labels || [])];
        const lbId = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => el.getRootNode().getElementById ? el.getRootNode().getElementById(id) : null).filter(Boolean);
        const labelEls = [...labels, ...lbId];
        let visualStar = false, starInText = false;
        for (const l of labelEls) {
          let t = "";
          try { t = l.innerText || ""; } catch { /* brak */ }
          if (/\*/.test(t)) { visualStar = true; starInText = true; }
          for (const pseudo of ["::before", "::after"]) {
            const c = getComputedStyle(l, pseudo).content || "";
            if (/\*/.test(c) && c !== "none") visualStar = true;
          }
          l.querySelectorAll && l.querySelectorAll("*").forEach((k) => {
            for (const pseudo of ["::before", "::after"]) { const c = getComputedStyle(k, pseudo).content || ""; if (/\*/.test(c) && c !== "none") visualStar = true; }
          });
        }
        const name = accName(el);
        const required = el.required === true || el.getAttribute("aria-required") === "true";
        if (visualStar) out.starFields++;
        if (visualStar && !required) out.fields.push({ name, starInName: /\*/.test(name), starInText, ...describe(el) });

        // 3.3.8 — blokada wklejania w polach hasła / kodu
        const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
        const idn = `${el.name || ""} ${el.id || ""}`.toLowerCase();
        if (el.type === "password" || /one-time-code|current-password|new-password/.test(ac) || /(^|[_\-\s])(otp|pin|kod.?sms|sms.?code|one.?time)([_\-\s]|$)/.test(idn)) {
          let blocked = false;
          try {
            const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: new DataTransfer() });
            el.dispatchEvent(ev);
            blocked = ev.defaultPrevented;
          } catch { /* brak ClipboardEvent */ }
          out.passwords.push({ name, type: el.type, autocomplete: ac || null, blocked, ...describe(el) });
        }
      }
      // CAPTCHA
      if (tag === "IFRAME") {
        const src = el.getAttribute("src") || "";
        const r = el.getBoundingClientRect();
        if (/recaptcha|hcaptcha|turnstile|challenges\.cloudflare|arkoselabs|funcaptcha|captcha/i.test(src) && r.width > 40 && r.height > 40 && !/size=invisible/.test(src)) {
          out.captcha.push({ kind: /recaptcha/i.test(src) ? "reCAPTCHA" : /hcaptcha/i.test(src) ? "hCaptcha" : /turnstile|cloudflare/i.test(src) ? "Cloudflare Turnstile" : "CAPTCHA (ramka)", ...describe(el) });
        }
      }
      if (tag === "IMG" && /captcha/i.test(`${el.getAttribute("src") || ""} ${el.alt || ""} ${el.className || ""} ${el.id || ""}`)) out.captcha.push({ kind: "obrazek z kodem do przepisania", ...describe(el) });

      // Kandydaci „obsługa tylko myszą”: klikalne wizualnie albo z obsługą zdarzeń, ale nie natywne kontrolki
      if (role && INTERACTIVE_ROLES.has(role)) continue;
      if (nativelyFocusable(el) || ["LABEL", "OPTION", "HTML", "BODY", "SVG", "PATH", "USE"].includes(tag.toUpperCase())) continue;
      if (flatClosest(flatParent(el) || el, (n) => n !== el && n.nodeType === 1 && (nativelyFocusable(n) || n.tagName === "LABEL" || INTERACTIVE_ROLES.has(getRole(n) || "")))) continue;
      const fw = frameworkHandlers(el);
      const cs = getComputedStyle(el);
      const par = flatParent(el);
      const topPointer = cs.cursor === "pointer" && !(par && par.nodeType === 1 && getComputedStyle(par).cursor === "pointer");
      if (!topPointer && !fw.pointer.length) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      if (cands.length >= 400) continue;
      let label = "";
      try { label = norm(el.innerText || "").slice(0, 80); } catch { /* brak */ }
      cands.push(el);
      out.mouse.push({
        idx: cands.length - 1, pointerCursor: cs.cursor === "pointer", fw: fw.fw, fwPointer: fw.pointer, fwKey: fw.key, noopOnclick: !!fw.noopOnclick,
        focusable: el.tabIndex >= 0, hasFocusableDesc: !!(el.querySelector && el.querySelector(FOCUSABLE_SEL)) || !!(el.shadowRoot && el.shadowRoot.querySelector(FOCUSABLE_SEL)),
        label: label || accName(el) || (el.querySelector && el.querySelector("img[alt]") ? el.querySelector("img[alt]").alt : ""), ...describe(el),
      });
    }
    // legenda „* pole wymagane”
    const bodyText = document.body ? document.body.innerText : "";
    out.legendFound = /\*\s*[-–—:=]?\s*(pol[ea]|oznacza|wymagan|obowiązkow|required|mandatory)|(pol[ea]|wymagane|obowiązkowe|required)[^.\n]{0,30}\*/i.test(bodyText);
    window.__waMouseCands = cands;
    teardown();
    return out;
  }

  // 2.2.2 — obserwacja ruchu i automatycznych zmian przez `ms` milisekund, bez żadnej interakcji
  const CAROUSEL_RE = /carousel|slider|slick|swiper|splide|glide|keen-slider|flickity|owl-|marquee|ticker|countdown|timer|rotator|hero-?slide/i;
  const PAUSE_RE = /pauz|zatrzym|wstrzym|stop|pause|odtwarz|wznów|wznow|resume|animac/i;
  const clsOf = (n) => (n && n.className ? (typeof n.className === "string" ? n.className : n.className.baseVal || "") : "");
  function motionContainer(el) {
    const c = flatClosest(el, (n) => n.nodeType === 1 && n !== document.body && n !== document.documentElement &&
      (CAROUSEL_RE.test(clsOf(n)) || CAROUSEL_RE.test(n.id || "") || /carousel|slide/i.test(n.getAttribute("aria-roledescription") || "") || ["marquee", "timer"].includes(n.getAttribute("role"))));
    return c || flatParent(el) || el;
  }
  function pauseControlNear(container) {
    // sam kontener i jego „opakowanie” (rodzic niewiele większy) — nie cała sekcja, bo złapalibyśmy pauzę innej karuzeli
    const base = container.getBoundingClientRect();
    let scope = container;
    for (let up = 0; up < 3 && scope; up++) {
      if (up > 0) {
        const r = scope.getBoundingClientRect ? scope.getBoundingClientRect() : null;
        if (!r || r.height > base.height + 160 || r.width > base.width + 240) break;
      }
      const found = [...(scope.querySelectorAll ? scope.querySelectorAll('button,[role="button"],a[href],input[type="checkbox"],input[type="button"]') : [])]
        .find((b) => PAUSE_RE.test(`${accName(b)} ${b.getAttribute("title") || ""}`));
      if (found) return accName(found) || found.getAttribute("title") || "przycisk";
      scope = flatParent(scope);
    }
    return null;
  }
  window.__waMotionEls = [];
  async function motionWatch(ms) {
    window.scrollTo(0, 0);
    const t0 = performance.now();
    const groups = new Map();
    const mo = new MutationObserver((muts) => {
      const t = performance.now() - t0;
      for (const m of muts) {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!el || !el.isConnected || flatClosest(el, (n) => n.nodeType === 1 && (n.hasAttribute("data-wa-shot") || isConsentEl(n)))) continue;
        if (m.type === "childList" && ![...m.addedNodes, ...m.removedNodes].some((x) => x.nodeType === 3 || x.nodeType === 1)) continue;
        const k = motionContainer(el);
        let g = groups.get(k);
        if (!g) { g = { times: [], text: 0, attr: 0 }; groups.set(k, g); }
        g.times.push(t);
        if (m.type === "attributes") g.attr++; else g.text++;
      }
    });
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "aria-hidden", "hidden", "aria-current", "aria-selected", "transform"] });
    await new Promise((r) => setTimeout(r, ms));
    mo.disconnect();
    setup();
    const out = [];
    for (const [c, g] of groups) {
      if (!c.isConnected || !onScreen(c) && !srVisible(c)) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 48 || r.height < 24) continue; // ikony, wskaźniki ładowania
      if (flatClosest(c, (n) => n.nodeType === 1 && (n.getAttribute("role") === "progressbar" || n.getAttribute("aria-busy") === "true"))) continue;
      const bursts = [];
      for (const t of g.times) { if (!bursts.length || t - bursts[bursts.length - 1].end > 700) bursts.push({ start: t, end: t }); else bursts[bursts.length - 1].end = t; }
      if (bursts.length < 2) continue;
      const first = bursts[0].start, last = bursts[bursts.length - 1].end;
      if (last < 5000 || last - first < 3500) continue; // nie trwa dłużej niż 5 s
      out.push({ container: c, kind: g.attr >= g.text ? "ruch" : "tekst", bursts: bursts.length, lastMs: Math.round(last), interval: Math.round((last - first) / Math.max(1, bursts.length - 1)) });
    }
    // CSS: nieskończone animacje na dużych elementach (pasek przewijany, tło, „ticker”)
    for (const a of (document.getAnimations ? document.getAnimations() : [])) {
      try {
        const tgt = a.effect && a.effect.target;
        if (!tgt || a.playState !== "running" || a.effect.getTiming().iterations !== Infinity) continue;
        const el = tgt.nodeType === 1 ? tgt : null;
        if (!el || !onScreen(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 100 || r.height < 30) continue;
        if (flatClosest(el, (n) => n.nodeType === 1 && (n.getAttribute("role") === "progressbar" || n.getAttribute("aria-busy") === "true"))) continue;
        out.push({ container: el, kind: "animacja CSS", bursts: 0, lastMs: ms, interval: 0, animation: a.animationName || "animacja" });
      } catch { /* animacja bez celu */ }
    }
    // Wideo odtwarzane automatycznie
    for (const v of document.querySelectorAll("video")) {
      if (v.paused || !onScreen(v)) continue;
      if (!(v.loop || v.duration > 5 || v.currentTime > 0)) continue;
      out.push({ container: v, kind: "wideo", bursts: 0, lastMs: ms, interval: 0, controls: v.controls });
    }
    // Zostaw najbardziej zewnętrzne kontenery
    const uniq = out.filter((o, i) => !out.some((p, j) => j !== i && p.container !== o.container && flatContains(p.container, o.container)));
    window.__waMotionEls = uniq.map((o) => o.container);
    const res = uniq.map((o) => ({
      kind: o.kind, bursts: o.bursts, lastMs: o.lastMs, interval: o.interval, animation: o.animation || null,
      controls: !!o.controls, pause: o.controls ? "natywne kontrolki wideo" : pauseControlNear(o.container),
      text: norm((o.container.innerText || "")).slice(0, 90), ...describe(o.container),
    }));
    teardown();
    return res;
  }

  // 2.4.11 — czy fokus jest zasłonięty przez inną treść (np. przyklejony nagłówek, czat)
  function deepHit(x, y) {
    let h = document.elementFromPoint(x, y);
    while (h && h.shadowRoot) { const inner = h.shadowRoot.elementFromPoint(x, y); if (!inner || inner === h) break; h = inner; }
    return h;
  }
  function obscureInfo(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    // Element łamany na kilka linii (np. link w akapicie): prostokąt obejmujący zawiera cudzy tekst —
    // punkty kontrolne bierzemy z każdego fragmentu linii osobno
    const frags = [...el.getClientRects()].filter((q) => q.width >= 2 && q.height >= 2);
    const boxes = frags.length > 1 ? frags.slice(0, 4) : [r];
    const pattern = boxes.length > 1 ? [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5]] : [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
    const pts = boxes.flatMap((b) => pattern.map(([fx, fy]) => [b.left + b.width * fx, b.top + b.height * fy]))
      .filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    if (pts.length < 3) return null;
    let covered = 0, by = null;
    for (const [x, y] of pts) {
      const h = deepHit(x, y);
      if (!h || h === el || flatContains(el, h) || flatContains(h, el)) continue;
      const fixed = flatClosest(h, (n) => n.nodeType === 1 && /fixed|sticky/.test(getComputedStyle(n).position));
      const cover = fixed || h;
      const st = getComputedStyle(cover);
      if (parseFloat(st.opacity) < 0.1 || st.visibility === "hidden") continue;
      covered++;
      if (!by) by = { desc: hostDesc(cover), fixed: !!fixed, text: norm(cover.innerText || "").slice(0, 60) };
    }
    return covered ? { covered, total: pts.length, full: covered === pts.length, by } : null;
  }

  // 2.1.4 — stan strony do porównania przed i po naciśnięciu pojedynczego klawisza
  let keyMut = 0, keyMo = null;
  function keyProbeStart() {
    if (keyMo) keyMo.disconnect();
    keyMut = 0;
    keyMo = new MutationObserver((muts) => {
      for (const m of muts) {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!el || (window.__waMotionEls || []).some((c) => c.isConnected && flatContains(c, el))) continue;
        if (flatClosest(el, (n) => n.nodeType === 1 && n.hasAttribute("data-wa-shot"))) continue;
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
        if (r.width < 2 || r.height < 2) { if (m.type !== "attributes") continue; }
        keyMut++;
      }
    });
    keyMo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "aria-hidden", "aria-expanded", "open"] });
  }
  function keyState() {
    const a = deepActive();
    return { url: location.href, y: Math.round(scrollY), active: a && a !== document.body ? (accName(a) || a.tagName.toLowerCase()) : null, activeRef: a && a !== document.body ? reg(a) : null, mut: keyMut };
  }
  function keyReset() {
    const a = deepActive();
    if (a && a.blur) a.blur();
    keyMut = 0;
  }
  function obscureActive() { const a = deepActive(); return a && a !== document.body ? obscureInfo(a) : null; }
  function keyProbeStop() { if (keyMo) keyMo.disconnect(); keyMo = null; }

  // 2.4.1 — test linku pomijającego
  function skipTarget(hrefOrNull) {
    let t = null;
    if (hrefOrNull && hrefOrNull.includes("#")) {
      const id = decodeURIComponent(hrefOrNull.split("#").pop());
      if (id) t = document.getElementById(id) || document.getElementsByName(id)[0] || null;
    }
    return t || document.querySelector("main, [role='main']");
  }
  function skipResult(hrefOrNull) {
    const t = skipTarget(hrefOrNull);
    const a = deepActive();
    const declared = hrefOrNull && hrefOrNull.includes("#") ? decodeURIComponent(hrefOrNull.split("#").pop()) : null;
    return {
      targetExists: declared ? !!(document.getElementById(declared) || document.getElementsByName(declared)[0]) : !!t,
      target: t ? hostDesc(t) : null,
      inTarget: !!(t && a && a !== document.body && (a === t || flatContains(t, a))),
      after: !!(t && a && a !== document.body && (t.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)),
      inBanner: !!(a && flatClosest(a, (n) => n.nodeType === 1 && (n.tagName === "HEADER" || n.getAttribute("role") === "banner" || n.tagName === "NAV"))),
      active: a && a !== document.body ? (accName(a) || a.tagName.toLowerCase()) : null,
      targetTop: t ? Math.round(t.getBoundingClientRect().top) : null,
    };
  }

  // ---------------- Testy wizualne (punkt 1) ----------------
  function rectOfRef(ref) {
    const el = refs.get(ref);
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    // fragmenty linii (element łamany na kilka linii) — maska nie może zakryć sąsiedniego tekstu
    const frags = [...el.getClientRects()].filter((q) => q.width >= 1 && q.height >= 1).map((q) => ({ x: q.left, y: q.top, w: q.width, h: q.height }));
    return { x: r.left, y: r.top, w: r.width, h: r.height, frags };
  }
  const TWO_D = new Set(["TABLE", "PRE", "IMG", "VIDEO", "CANVAS", "SVG", "IFRAME", "MAP", "OBJECT", "EMBED", "MATH"]);
  // 1.4.10 / 1.4.4 — po zmianie szerokości okna: przewijanie w poziomie i elementy wystające poza okno
  function reflowScan() {
    setup();
    const vw = document.documentElement.clientWidth;
    const docW = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    const offenders = [], clipped = [];
    const scrollerOf = (el) => flatClosest(flatParent(el) || el, (n) => n.nodeType === 1 && n !== document.body && n !== document.documentElement &&
      /(auto|scroll|hidden|clip)/.test(getComputedStyle(n).overflowX));
    walkFlat(document.body || document.documentElement, (el) => {
      if (el.hasAttribute("data-wa-shot") || isConsentEl(el)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.position === "fixed" && r.right <= vw + 1) return;
      if (r.right > vw + 1 && r.left < vw && !scrollerOf(el)) {
        offenders.push({ el, w: Math.round(r.width), right: Math.round(r.right), twoD: TWO_D.has(el.tagName.toUpperCase()) || !!flatClosest(el, (n) => n.nodeType === 1 && TWO_D.has(n.tagName.toUpperCase())) });
      } else if (cs.overflowX === "visible" && el.scrollWidth > el.clientWidth + 2 && r.left + el.scrollWidth > vw + 1 && !scrollerOf(el) &&
        [...el.childNodes].some((c) => c.nodeType === 3 && norm(c.data))) {
        // tekst (np. długie słowo dużą czcionką) wychodzi poza własne pole i poza okno
        offenders.push({ el, w: Math.round(el.scrollWidth), right: Math.round(r.left + el.scrollWidth), twoD: false, textOverflow: true });
      }
      // tekst ucięty przez overflow (bez przewijania)
      if (/(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && norm(el.textContent).length > 2 && el.firstChild && [...el.childNodes].some((c) => c.nodeType === 3 && norm(c.data))) {
        clipped.push({ el, cut: el.scrollWidth - el.clientWidth, ellipsis: cs.textOverflow === "ellipsis" });
      }
    }, (n) => n.nodeType === 1 && (n.tagName === "SCRIPT" || n.tagName === "STYLE"));
    const outer = offenders.filter((o) => !offenders.some((p) => p !== o && flatContains(p.el, o.el)));
    const res = {
      vw, docW, hScroll: docW > vw + 1,
      offenders: outer.slice(0, 15).map((o) => ({ w: o.w, right: o.right, twoD: o.twoD, textOverflow: !!o.textOverflow, text: norm(o.el.innerText || "").slice(0, 70), ...describe(o.el) })),
      clipped: clipped.slice(0, 15).map((c) => ({ cut: c.cut, ellipsis: c.ellipsis, text: norm(c.el.textContent).slice(0, 80), ...describe(c.el) })),
    };
    teardown();
    return res;
  }
  // 1.4.12 — ucięty tekst: element (lub przodek z overflow:hidden) nie mieści treści
  function spacingState() {
    const out = new Map();
    walkFlat(document.body || document.documentElement, (el) => {
      if (!el.firstChild || ![...el.childNodes].some((c) => c.nodeType === 3 && norm(c.data).length > 1)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      let cut = 0;
      const cs = getComputedStyle(el);
      if (/(hidden|clip)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) cut = Math.max(cut, el.scrollHeight - el.clientHeight);
      if (/(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2) cut = Math.max(cut, el.scrollWidth - el.clientWidth);
      const clipAnc = flatClosest(flatParent(el) || el, (n) => n.nodeType === 1 && n !== document.body && n !== document.documentElement && /(hidden|clip)/.test(getComputedStyle(n).overflowY));
      if (clipAnc) {
        const a = clipAnc.getBoundingClientRect();
        if (r.bottom > a.bottom + 2 && r.top < a.bottom) cut = Math.max(cut, Math.round(r.bottom - a.bottom));
      }
      if (cut > 2) out.set(el, cut);
    }, (n) => n.nodeType === 1 && (n.tagName === "SCRIPT" || n.tagName === "STYLE" || isConsentEl(n)));
    return out;
  }
  let spacingBase = null;
  function spacingApply() {
    spacingBase = spacingState();
    const st = document.createElement("style");
    st.id = "__wa_spacing";
    st.textContent = "*{line-height:1.5!important;letter-spacing:0.12em!important;word-spacing:0.16em!important}p{margin-bottom:2em!important}";
    document.head.appendChild(st);
  }
  function spacingScan() {
    setup();
    const after = spacingState();
    const items = [];
    for (const [el, cut] of after) if (!spacingBase.has(el) && srVisible(el)) items.push({ el, cut });
    const outer = items.filter((o) => !items.some((p) => p !== o && flatContains(p.el, o.el)));
    const res = outer.slice(0, 20).map((o) => ({ cut: o.cut, text: norm(o.el.textContent).slice(0, 80), ...describe(o.el) }));
    teardown();
    return res;
  }
  function spacingRemove() { const st = document.getElementById("__wa_spacing"); if (st) st.remove(); spacingBase = null; }
  // 1.4.11 — kontrast granicy pól formularzy z tłem
  const parseColor = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || ""); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const blend = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
  function bgBehind(el) {
    for (let n = flatParent(el); n; n = flatParent(n)) {
      if (n.nodeType !== 1) continue;
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null; // obraz/gradient — nie da się policzyć
      const c = parseColor(cs.backgroundColor);
      if (c && c[3] > 0.95) return c;
    }
    return [255, 255, 255, 1];
  }
  function controlContrastScan() {
    setup();
    const out = [];
    const sel = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="range"]):not([type="color"]),select,textarea';
    const all = [];
    walkFlat(document.body || document.documentElement, (el) => { if (el.matches && el.matches(sel)) all.push(el); }, (n) => n.nodeType === 1 && isConsentEl(n));
    for (const el of all) {
      if (!onScreen(el)) continue;
      const cs = getComputedStyle(el);
      const t = (el.type || "").toLowerCase();
      // natywne pola wyboru/opcji bez własnego stylu rysuje przeglądarka — wyjątek 1.4.11
      if ((t === "checkbox" || t === "radio") && cs.appearance !== "none") continue;
      const outside = bgBehind(el);
      if (!outside) continue;
      const fill = parseColor(cs.backgroundColor) || [0, 0, 0, 0];
      const fillOnBg = blend(fill, outside);
      let best = ratio(fillOnBg, outside), how = "tło pola";
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        const w = parseFloat(cs[`border${side}Width`]);
        if (!w || cs[`border${side}Style`] === "none") continue;
        const bc = parseColor(cs[`border${side}Color`]);
        if (!bc) continue;
        const rr = ratio(blend(bc, outside), outside);
        if (rr > best) { best = rr; how = `obramowanie (${side === "Bottom" ? "dolne" : side === "Top" ? "górne" : side === "Left" ? "lewe" : "prawe"})`; }
      }
      if (best < 3) out.push({ ratio: Math.round(best * 100) / 100, how, name: accName(el) || el.name || el.type, ...describe(el) });
    }
    teardown();
    return out;
  }
  // 1.4.13 — kandydaci na dymki (treść pokazywana po najechaniu/fokusie)
  function hoverCandidates() {
    const out = [];
    const seen = new Set();
    walkFlat(document.body || document.documentElement, (el) => {
      if (out.length >= 8) return;
      const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      for (const id of ids) {
        const t = (el.getRootNode().getElementById ? el.getRootNode().getElementById(id) : null) || document.getElementById(id);
        if (!t || seen.has(t)) continue;
        const shown = t.getBoundingClientRect().width > 1 && getComputedStyle(t).visibility !== "hidden" && t.checkVisibility && t.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        if (shown) continue; // opis widoczny na stałe — to nie dymek
        if (!onScreen(el)) continue;
        seen.add(t);
        out.push({ trig: reg(el), tip: reg(t), name: accName(el) || el.tagName.toLowerCase(), ...describe(el) });
      }
    }, (n) => n.nodeType === 1 && isConsentEl(n));
    return out;
  }
  function tipVisible(ref) {
    const t = refs.get(ref);
    if (!t || !t.isConnected) return null;
    const r = t.getBoundingClientRect();
    const vis = r.width > 1 && r.height > 1 && (!t.checkVisibility || t.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    return { vis, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // ---------------- Aktywacja klawiaturą (Enter/Spacja) a myszą — wspólne dla raportu i inspektora ----------------
  // Stan strony do porównania przed i po naciśnięciu klawisza: długość widocznego tekstu, aria-expanded, fokus,
  // widoczne okna dialogowe, widoczność elementów wskazanych przez aria-controls.
  function actState(ref) {
    const el = refs.get(ref);
    const vis = (n) => !!(n && n.isConnected && n.getBoundingClientRect().width > 0 && (!n.checkVisibility || n.checkVisibility({ visibilityProperty: true })));
    let text = 0;
    try {
      text = (document.body ? document.body.innerText : "").length;
      // elementy, które zmieniają się same (licznik, karuzela) — nie liczą się jako efekt naciśnięcia
      for (const v of volatile) if (v.isConnected) text -= (v.innerText || "").length;
    } catch { /* brak */ }
    const dialogs = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog[open]')].filter(vis).length;
    const ctl = el ? (el.getAttribute("aria-controls") || "").split(/\s+/).filter(Boolean).map((id) => vis(document.getElementById(id))) : [];
    const a = deepActive();
    return {
      connected: !!(el && el.isConnected), text, dialogs, controls: ctl.join(","),
      expanded: el ? el.getAttribute("aria-expanded") : null, pressed: el ? el.getAttribute("aria-pressed") : null,
      active: a && a !== document.body ? reg(a) : null, url: location.href,
    };
  }
  // Elementy zmieniające się bez udziału użytkownika (obserwacja przez ms) — wyłączane z liczenia treści w actState
  const volatile = new Set();
  function noiseWatch(ms) {
    return new Promise((done) => {
      const mo = new MutationObserver((muts) => {
        for (const m of muts) {
          const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
          if (t && !ourNode(t) && t !== document.body && t !== document.documentElement) volatile.add(t);
        }
      });
      mo.observe(document.body, { subtree: true, childList: true, characterData: true });
      setTimeout(() => { mo.disconnect(); done(volatile.size); }, ms);
    });
  }
  function actFocus(ref) {
    const el = refs.get(ref);
    if (!el || !el.isConnected) return false;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    el.focus({ preventScroll: true });
    return deepActive() === el;
  }
  function actPoint(ref) {
    const el = refs.get(ref);
    if (!el || !el.isConnected) return null;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    // punkt, w który kliknięcie naprawdę trafi w element (nie w zasłaniający go baner)
    let hit = null;
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75], [0.1, 0.5], [0.9, 0.5]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      let t = document.elementFromPoint(x, y);
      while (t && t.shadowRoot) { const d = t.shadowRoot.elementFromPoint(x, y); if (!d || d === t) break; t = d; }
      if (t && (t === el || el.contains(t) || (t.getRootNode() !== document && el.contains(t.getRootNode().host)))) return { x, y };
      if (!hit && t) hit = t;
    }
    if (!hit) return { covered: "?" };
    const box = flatClosest(hit, (n) => n.nodeType === 1 && (isConsentEl(n) || /^(dialog|alertdialog)$/.test(n.getAttribute("role") || ""))) || hit;
    const lbl = accName(box) || (box.textContent || "").trim().slice(0, 40);
    return { covered: `<${box.tagName.toLowerCase()}${box.id ? "#" + box.id : ""}>${lbl ? " „" + lbl.slice(0, 50) + "”" : ""}${isConsentEl(box) ? " (baner cookies)" : ""}` };
  }
  // Kandydaci do automatycznego testu w raporcie: wyzwalacze, które nie wysyłają formularzy i nie prowadzą na inne strony
  const ACT_NAME_RE = /więcej|wiecej|rozwiń|rozwin|pokaż|pokaz|kliknij|szczegół|szczegol|dowiedz|otwórz|otworz|menu|more|show|expand|details|toggle|open/i;
  function activationCandidates(max) {
    setup();
    const out = [];
    try {
      const here = location.origin + location.pathname;
      walkFlat(document.body || document.documentElement, (el) => {
        if (out.length >= max || isConsentEl(el) || el.hasAttribute("data-wa-shot")) return;
        const role = getRole(el);
        if (role !== "button" && role !== "link" && role !== "menuitem") return; // karty (tab) — osobny test strzałek
        if (!isTabbable(el) || !srVisible(el) || !onScreen(el) || el.disabled) return;
        const tag = el.tagName;
        if (tag === "BUTTON" && (el.type || "submit") === "submit" && el.form) return; // wysłałby formularz
        if (tag === "INPUT") return;
        let why = null;
        if (el.hasAttribute("aria-expanded") || el.hasAttribute("aria-controls") || el.hasAttribute("aria-haspopup")) why = "wyzwalacz (aria-expanded/controls/haspopup)";
        else if (tag !== "BUTTON" && tag !== "A" && role === "button") why = 'role="button" na elemencie innym niż przycisk';
        if (tag === "A") {
          const raw = (el.getAttribute("href") || "").trim();
          let sameDoc = raw === "" || raw === "#" || /^javascript:/i.test(raw);
          try { const u = new URL(el.href, location.href); if (raw.startsWith("#") || (u.origin + u.pathname === here && u.hash)) sameDoc = true; } catch { /* zły adres */ }
          if (!sameDoc) return; // prawdziwy link na inną stronę — nie klikamy
          if (raw.startsWith("#") && raw.length > 1 && document.getElementById(decodeURIComponent(raw.slice(1))) && !why) return; // zwykła kotwica
          why = why || "link wywołujący akcję na tej stronie";
        } else if (!why && tag === "BUTTON") why = "przycisk";
        const name = accName(el);
        if (SKIP_RE.test(name)) return; // linki „przejdź do treści” mają osobny test (2.4.1)
        if (!why && ACT_NAME_RE.test(name)) why = "nazwa zapowiada akcję";
        if (!why) return;
        out.push({ ref: reg(el), why, name, role, ...describe(el) });
      }, (n) => n.nodeType === 1 && (n.tagName === "SCRIPT" || n.tagName === "STYLE"));
    } finally { teardown(); }
    return out;
  }

  const visEl = (n) => !!(n && n.isConnected && n.getBoundingClientRect().width > 0 && (!n.checkVisibility || n.checkVisibility({ visibilityProperty: true })));
  const ourNode = (n) => !!flatClosest(n.nodeType === 1 ? n : n.parentElement || document.body, (e) => e.nodeType === 1 && e.hasAttribute("data-wa-shot"));

  // ---------------- Obserwator „co ogłosi czytnik”: regiony aria-live / role=status|alert|log, ruch fokusu ----------------
  let annObs = null, annLog = [], annFocus = null;
  function liveOf(n) {
    for (let e = n.nodeType === 1 ? n : n.parentElement; e; e = flatParent(e)) {
      if (e.nodeType !== 1) continue;
      const l = e.getAttribute("aria-live");
      if (l === "off") return null;
      if (l === "polite" || l === "assertive") return { el: e, pol: l };
      const r = e.getAttribute("role");
      if (r === "alert" || r === "alertdialog") return { el: e, pol: "assertive" };
      if (r === "status" || r === "log" || e.tagName === "OUTPUT") return { el: e, pol: "polite" };
    }
    return null;
  }
  function announceStart() {
    announceStop();
    annLog = [];
    annFocus = () => { const a = deepActive(); annLog.push({ type: "focus", ref: a && a !== document.body ? reg(a) : null }); };
    document.addEventListener("focusin", annFocus, true);
    annObs = new MutationObserver((muts) => {
      for (const m of muts) {
        const nodes = m.type === "childList" ? [...m.addedNodes] : [m.target];
        for (const n of nodes) {
          if (ourNode(n)) continue;
          const lr = liveOf(n);
          if (!lr) continue;
          const txt = norm(n.nodeType === 3 ? n.data : n.textContent);
          if (txt) annLog.push({ type: "live", pol: lr.pol, text: txt.slice(0, 160), hidden: !visEl(lr.el) && !srVisible(lr.el) });
        }
      }
    });
    if (document.body) annObs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "style", "class", "aria-hidden"] });
    return true;
  }
  function announceStop() {
    if (annObs) { annObs.disconnect(); annObs = null; }
    if (annFocus) { document.removeEventListener("focusin", annFocus, true); annFocus = null; }
    const out = annLog; annLog = [];
    return out;
  }
  function activeRef() { const a = deepActive(); return a && a !== document.body ? reg(a) : null; }
  function refEl2(ref) { return refs.get(ref) || null; }

  // ---------------- Okna dialogowe ----------------
  const DIALOG_SEL = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"]';
  function dialogList() { return [...document.querySelectorAll(DIALOG_SEL)].filter((d) => visEl(d) && !isConsentEl(d) && !flatClosest(d, isConsentEl)).map((d) => reg(d)); }
  function dialogInfo(ref, triggerRef) {
    const d = refs.get(ref);
    if (!d) return null;
    const a = deepActive();
    const modal = d.getAttribute("aria-modal") === "true" || (d.tagName === "DIALOG" && d.matches(":modal"));
    // tło niedostępne: aria-modal / :modal albo rodzeństwo przodków z inert / aria-hidden="true"
    let bgInert = modal;
    if (!bgInert) {
      let blocked = 0, total = 0;
      for (let n = d; n && n !== document.body; n = n.parentElement) {
        for (const s of n.parentElement ? n.parentElement.children : []) {
          if (s === n || s.tagName === "SCRIPT" || s.tagName === "STYLE" || s.hasAttribute("data-wa-shot")) continue;
          total++;
          if (s.inert || s.getAttribute("aria-hidden") === "true") blocked++;
        }
      }
      bgInert = total > 0 && blocked === total;
    }
    const focusables = [...d.querySelectorAll(FOCUSABLE_SEL)].filter((e) => !e.disabled && visEl(e)).length;
    return {
      open: visEl(d), modal, bgInert, name: accName(d), focusables, focusInside: !!(a && (a === d || flatContains(d, a))),
      focusOnTrigger: !!(triggerRef && a && (a === refs.get(triggerRef) || flatContains(refs.get(triggerRef), a))),
      activeDesc: a && a !== document.body ? describeEl(a) : null, ...describe(d),
    };
  }
  function focusInside(ref) { const d = refs.get(ref); const a = deepActive(); return !!(d && a && (a === d || flatContains(d, a))); }
  // Zamknij okno przyciskiem „Zamknij/×/Anuluj” (gdy Esc nie działa) — żeby kolejne testy nie trafiały w zasłoniętą stronę
  const CLOSE_RE = /^(zamknij|close|anuluj|cancel|×|x|✕|ok|rozumiem)\b/i;
  function dialogClose(ref) {
    const d = refs.get(ref);
    if (!d || !visEl(d)) return true;
    const btn = [...d.querySelectorAll('button,[role="button"],a')].find((b) => visEl(b) && CLOSE_RE.test(accName(b) || b.textContent || ""));
    if (btn) btn.click();
    else if (d.tagName === "DIALOG" && d.open) d.close();
    return !visEl(d);
  }

  // ---------------- Widżety złożone: strzałki wg wzorców ARIA APG ----------------
  const WIDGETS = { tablist: '[role="tab"]', menu: '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]', menubar: '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]',
    listbox: '[role="option"]', radiogroup: '[role="radio"]', tree: '[role="treeitem"]' };
  function widgetItems(c) {
    const role = c.getAttribute("role");
    const own = [...c.querySelectorAll(WIDGETS[role] || "x")].filter((i) => {
      const host = i.parentElement && i.parentElement.closest('[role="tablist"],[role="menu"],[role="menubar"],[role="listbox"],[role="radiogroup"],[role="tree"]');
      return host === c && visEl(i);
    });
    return own;
  }
  function widgetCandidates(max) {
    setup();
    const out = [];
    try {
      for (const c of document.querySelectorAll(Object.keys(WIDGETS).map((r) => `[role="${r}"]`).join(",") + ',[role="combobox"]')) {
        if (out.length >= max) break;
        if (!visEl(c) || !srVisible(c) || isConsentEl(c) || flatClosest(c, isConsentEl)) continue;
        const role = c.getAttribute("role");
        if (role === "combobox") {
          if (c.tagName === "SELECT") continue;
          out.push({ ref: reg(c), role, items: 0, name: accName(c), ...describe(c) });
          continue;
        }
        const items = widgetItems(c);
        if (items.length < 2) continue;
        if (items.every((i) => i.tagName === "INPUT")) continue; // natywne radio — strzałki działają same
        const tabStops = items.filter((i) => isTabbable(i)).length;
        out.push({ ref: reg(c), role, items: items.length, tabStops, orientation: c.getAttribute("aria-orientation"), name: accName(c), ...describe(c) });
      }
    } finally { teardown(); }
    return out;
  }
  function widgetState(ref) {
    const c = refs.get(ref);
    if (!c) return null;
    const a = deepActive();
    if (c.getAttribute("role") === "combobox") {
      return { active: a === c || flatContains(c, a) ? 0 : -1, desc: c.getAttribute("aria-activedescendant") || "", expanded: c.getAttribute("aria-expanded"), selected: "" };
    }
    const items = widgetItems(c);
    return {
      active: items.findIndex((i) => i === a || flatContains(i, a)),
      desc: (c.getAttribute("aria-activedescendant") || "") + "|" + ((a && a.getAttribute && a.getAttribute("aria-activedescendant")) || ""),
      selected: items.map((i) => (i.getAttribute("aria-selected") === "true" || i.getAttribute("aria-checked") === "true" ? 1 : 0)).join(""),
      expanded: null,
    };
  }
  function widgetFocus(ref) {
    const c = refs.get(ref);
    if (!c) return false;
    c.scrollIntoView({ block: "center", behavior: "instant" });
    if (c.getAttribute("role") === "combobox") { c.focus({ preventScroll: true }); return deepActive() === c; }
    const items = widgetItems(c);
    const pick = items.find((i) => i.getAttribute("aria-selected") === "true" || i.getAttribute("aria-checked") === "true") || items.find((i) => isTabbable(i)) || items[0];
    for (const t of [pick, c]) {
      if (!t) continue;
      t.focus({ preventScroll: true });
      const a = deepActive();
      if (a === t || flatContains(t, a)) return true;
    }
    return false;
  }

  // ---------------- 1.4.2 — dźwięk odtwarzany automatycznie ----------------
  // tylko przyciski wyraźnie dotyczące dźwięku — „Zatrzymaj” karuzeli to nie jest sposób na wyciszenie
  const SOUND_CTRL_RE = /wycisz|wyłącz dźwięk|włącz dźwięk|dźwięk|głośn|muzyk|audio|mute|unmute|sound|volume|music/i;
  function audioScan() {
    const out = [];
    for (const m of document.querySelectorAll("audio, video")) {
      // „grało już” — played (zakresy odtworzone) zamiast samego currentTime, który w pętli bywa akurat 0
      const started = m.currentTime > 0 || (m.played && m.played.length > 0);
      if (m.paused || m.muted || m.volume === 0 || !started) continue;
      const long = m.loop || !isFinite(m.duration) || m.duration > 3;
      if (!long) continue;
      let ctrl = m.controls && visEl(m) ? "natywne kontrolki" : null;
      if (!ctrl && visEl(m)) { // przycisk pauzy przy widocznym odtwarzaczu (np. wideo w tle z własnymi kontrolkami)
        const near = pauseControlNear(m);
        if (near) ctrl = near;
      }
      if (!ctrl) {
        const any = [...document.querySelectorAll('button,[role="button"],a,input[type="range"]')].find((b) => visEl(b) && SOUND_CTRL_RE.test(accName(b) || b.getAttribute("title") || ""));
        if (any) ctrl = `przycisk „${accName(any) || any.getAttribute("title")}” na stronie`;
      }
      out.push({ kind: m.tagName.toLowerCase(), src: (m.currentSrc || m.src || "").split("/").pop().slice(0, 60), loop: m.loop, duration: isFinite(m.duration) ? Math.round(m.duration) : null, played: Math.round(m.currentTime), control: ctrl, ...describe(m) });
    }
    const ctxs = (window.__waAudioCtx || []).filter((c) => c.state === "running");
    if (ctxs.length) out.push({ kind: "Web Audio", src: "", loop: false, duration: null, played: null, control: null, snippet: "AudioContext (dźwięk z JavaScript)", selector: "", ref: null, webaudio: true });
    return out;
  }

  // ---------------- 3.2.3 / 3.2.4 / 3.2.6 — „podpis” strony do porównania z podstronami ----------------
  const HELP_RE = /\b(pomoc|kontakt|contact|help|faq|czat|chat|obsługa klienta|centrum pomocy|infolinia|support)\b/i;
  function siteSignature() {
    setup();
    try {
      const pathOf = (a) => { try { const u = new URL(a.href, location.href); return u.origin === location.origin ? u.pathname.replace(/\/+$/, "") || "/" : u.href; } catch { return ""; } };
      const regions = [];
      const seen = new Set();
      const sel = 'nav,[role="navigation"],header,[role="banner"],footer,[role="contentinfo"]';
      for (const r of document.querySelectorAll(sel)) {
        if (!visEl(r) || isConsentEl(r) || flatClosest(r, isConsentEl)) continue;
        const kind = getRole(r) === "navigation" || r.tagName === "NAV" ? "nawigacja" : r.tagName === "HEADER" || r.getAttribute("role") === "banner" ? "nagłówek" : "stopka";
        if ((kind === "nagłówek" || kind === "stopka") && r.closest("main,article,section,aside") ) continue; // nagłówek artykułu — nie powtarzalny blok
        const links = [];
        for (const a of r.querySelectorAll("a[href]")) {
          if (!visEl(a) || seen.has(a)) continue;
          if (kind !== "nawigacja" && a.closest('nav,[role="navigation"]') && a.closest('nav,[role="navigation"]') !== r) continue; // policzone w nawigacji
          seen.add(a);
          links.push({ name: accName(a).slice(0, 80), path: pathOf(a) });
          if (links.length >= 80) break;
        }
        if (!links.length) continue;
        const label = accName(r) || r.getAttribute("aria-label") || "";
        regions.push({ kind, label, key: `${kind}${label ? " „" + label + "”" : ""}`, links });
      }
      // pomoc: pierwszy link/przycisk o „pomocowej” nazwie (w całym dokumencie), z regionem i pozycją
      let help = null;
      // najpierw w powtarzalnych blokach (nawigacja, nagłówek, stopka), potem w całym dokumencie
      const inRegions = [...document.querySelectorAll('nav a[href],[role="navigation"] a[href],header a[href],footer a[href],[role="banner"] a[href],[role="contentinfo"] a[href],header button,footer button')];
      for (const el of [...inRegions, ...document.querySelectorAll('a[href],button,[role="button"]')]) {
        if (!visEl(el) || isConsentEl(el) || flatClosest(el, isConsentEl)) continue;
        const name = accName(el);
        if (!name || !HELP_RE.test(name)) continue;
        const reg0 = regions.find((r) => r.links.some((l) => el.tagName === "A" && l.path === pathOf(el) && l.name === name.slice(0, 80)));
        const box = el.closest('header,footer,nav,[role="banner"],[role="contentinfo"],[role="navigation"],main,aside');
        help = { name: name.slice(0, 80), path: el.tagName === "A" ? pathOf(el) : "", region: reg0 ? reg0.key : box ? (getRole(box) || box.tagName.toLowerCase()) : "treść strony",
          index: reg0 ? reg0.links.findIndex((l) => l.name === name.slice(0, 80)) : -1 };
        break;
      }
      const search = !!document.querySelector('[role="search"],input[type="search"]');
      return { url: location.href, title: document.title, regions, help, search };
    } finally { teardown(); }
  }

  // ---------------- 1.3.2 / 2.4.3 — kolejność zmieniona przez CSS (flex reverse, order, rozmieszczenie w siatce) ----------------
  function orderScan(max = 15) {
    setup();
    const out = [];
    try {
      const focusables = (c) => [...(c.matches(FOCUSABLE_SEL) ? [c] : []), ...c.querySelectorAll(FOCUSABLE_SEL)].filter((e) => !e.disabled && e.tabIndex >= 0 && visEl(e));
      for (const c of document.querySelectorAll("body *")) {
        if (out.length >= max) break;
        if (c.hasAttribute("data-wa-shot") || isConsentEl(c) || flatClosest(c, isConsentEl)) continue;
        const cs = getComputedStyle(c);
        const flex = /flex/.test(cs.display), grid = /grid/.test(cs.display);
        if (!flex && !grid) continue;
        const kids = [...c.children].filter((k) => visEl(k) && !/^(absolute|fixed)$/.test(getComputedStyle(k).position) && focusables(k).length);
        if (kids.length < 2) continue;
        const reversed = flex && /reverse/.test(cs.flexDirection);
        const ordered = kids.some((k) => getComputedStyle(k).order !== "0");
        const placed = grid && (kids.some((k) => { const ks = getComputedStyle(k); return ks.gridRowStart !== "auto" || ks.gridColumnStart !== "auto"; }) || /dense/.test(cs.gridAutoFlow));
        if (!reversed && !ordered && !placed) continue;
        // kolejność wizualna: wiersze z góry na dół, w wierszu od lewej (od prawej przy dir=rtl)
        const rtl = cs.direction === "rtl";
        const box = new Map(kids.map((k) => [k, k.getBoundingClientRect()]));
        const vis = [...kids].sort((a, b) => {
          const ra = box.get(a), rb = box.get(b);
          if (Math.abs(ra.top - rb.top) > Math.min(ra.height, rb.height) / 2) return ra.top - rb.top;
          return rtl ? rb.left - ra.left : ra.left - rb.left;
        });
        if (vis.every((k, i) => k === kids[i])) continue;
        const lab = (k) => { const f = focusables(k)[0]; return (accName(f) || norm(k.innerText)).slice(0, 50) || "?"; };
        out.push({ how: reversed ? `flex-direction: ${cs.flexDirection}` : ordered ? "właściwość order" : "rozmieszczenie w siatce (grid)", dom: kids.map(lab), visual: vis.map(lab), ...describe(c) });
      }
    } finally { teardown(); }
    return out;
  }

  // ---------------- 1.3.4 — orientacja: co widać w danym ułożeniu ekranu ----------------
  const ROTATE_RE = /obr[óo][cć] (urz[ąa]dzenie|telefon|ekran|tablet)|obr[óo][cć] |rotate (your )?(device|phone|screen)|turn your (device|phone)|tryb(ie)? (pionow|poziom)|orientacj\p{L}* (pionow|poziom)|(landscape|portrait) (mode|orientation)/iu;
  function orientationState() {
    let text = 0;
    try { text = norm(document.body ? document.body.innerText : "").length; } catch { /* brak */ }
    const interactive = [...document.querySelectorAll(FOCUSABLE_SEL)].filter((e) => !e.disabled && e.tabIndex >= 0 && visEl(e) && !isConsentEl(e) && !flatClosest(e, isConsentEl)).length;
    let message = null;
    for (const el of document.querySelectorAll("body *")) {
      if (!visEl(el) || el.closest("script,style,noscript")) continue;
      const own = norm(Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => c.data).join(" "));
      if (own && own.length < 200 && ROTATE_RE.test(own)) { message = own.slice(0, 120); break; }
    }
    // obrót o ±90° całej strony (html, body lub główny kontener) — sposób na „wymuszenie” orientacji
    const quarter = (el) => {
      const m = el ? /matrix\(([^,]+),\s*([^,]+)/.exec(getComputedStyle(el).transform) : null;
      return !!(m && Math.abs(parseFloat(m[1])) < 0.1 && Math.abs(parseFloat(m[2])) > 0.9);
    };
    const rotated = [document.documentElement, document.body, document.querySelector("main"), document.body && document.body.firstElementChild].some(quarter);
    return { text, interactive, message, rotated, w: innerWidth, h: innerHeight };
  }

  // ---------------- 1.4.5 — kandydaci do OCR: obrazy i tła z obrazkami (bez logotypów) ----------------
  const LOGO_RE = /logo|logotyp|brand|znak firmowy|godło|herb/i;
  function ocrCandidates(max = 12) {
    setup();
    const out = [], seen = new Set();
    try {
      const isLogo = (el, src) => LOGO_RE.test(`${el.getAttribute("alt") || ""} ${src} ${el.id} ${typeof el.className === "string" ? el.className : ""}`) ||
        !!flatClosest(el, (n) => n.nodeType === 1 && LOGO_RE.test(`${n.id} ${typeof n.className === "string" ? n.className : ""} ${n.getAttribute("aria-label") || ""}`));
      const push = (el, kind, src) => {
        const r = el.getBoundingClientRect();
        if (r.width < 60 || r.height < 20 || r.width * r.height < 4000 || !src || seen.has(src) || /^data:image\/svg/i.test(src) && src.length < 200) return;
        if (isConsentEl(el) || flatClosest(el, isConsentEl) || isLogo(el, src)) return;
        seen.add(src);
        out.push({ kind, src, alt: el.hasAttribute("alt") ? el.getAttribute("alt") : null, name: accName(el), w: Math.round(r.width), h: Math.round(r.height), area: r.width * r.height, ...describe(el) });
      };
      for (const img of document.querySelectorAll('img, input[type="image"]')) if (visEl(img)) push(img, "obraz", img.currentSrc || img.src);
      for (const el of document.querySelectorAll("body *")) {
        if (["IMG", "SVG", "VIDEO", "CANVAS", "IFRAME", "PICTURE"].includes(el.tagName) || !visEl(el)) continue;
        const bg = getComputedStyle(el).backgroundImage || "";
        const m = /url\(["']?([^"')]+)["']?\)/.exec(bg);
        if (m) push(el, "tło CSS", new URL(m[1], location.href).href);
      }
    } finally { teardown(); }
    return out.sort((a, b) => b.area - a.area).slice(0, max);
  }

  // ---------------- Fakty o stronie do oceny „nie dotyczy” w sekcji zgodności ----------------
  function pageFacts() {
    const q = (s) => [...document.querySelectorAll(s)];
    const outside = (e) => !isConsentEl(e) && !flatClosest(e, isConsentEl);
    const images = q('img, svg[role="img"], [role="img"], input[type="image"], canvas, area, object, embed').filter((e) => (visEl(e) || e.tagName === "AREA") && outside(e)).length;
    const media = q("video, audio").length + q("iframe").filter((f) => /youtube|youtu\.be|vimeo|dailymotion|wistia|twitch|spotify|soundcloud|player/i.test(f.src || "")).length;
    const controls = q('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"], [role="spinbutton"], [role="slider"], [role="checkbox"], [role="radio"], [role="switch"]')
      .filter((e) => visEl(e) && outside(e)).length;
    const passwords = q('input[type="password"]').filter(visEl).length;
    return { images, media, controls, passwords, search: !!document.querySelector('[role="search"], input[type="search"]'), lang: document.documentElement.getAttribute("lang") || "" };
  }

  // ---------------- 3.3.1 / 3.3.3 — formularze: wysyłka z błędami (sieć blokowana po stronie Node) ----------------
  const TEXTY = (f) => (f.tagName === "TEXTAREA") || (f.tagName === "INPUT" && !/^(hidden|submit|button|image|reset|checkbox|radio|file|range|color)$/i.test(f.type || "text"));
  const PAY_RE = /card|karta|cvv|cvc|iban|blik|ccnum|cc-|numer konta|expiry|exp-?date/i;
  const formFields = (form) => [...form.elements].filter((f) => (f.tagName === "INPUT" || f.tagName === "TEXTAREA" || f.tagName === "SELECT") && !f.disabled && f.type !== "hidden");
  function formSubmitBtn(form) {
    return [...form.elements].find((b) => ((b.tagName === "BUTTON" && (b.getAttribute("type") || "submit").toLowerCase() === "submit") || (b.tagName === "INPUT" && /^(submit|image)$/i.test(b.type))) && visEl(b) && !b.disabled) || null;
  }
  function formCandidates(max) {
    setup();
    const out = [];
    try {
      for (const form of document.querySelectorAll("form")) {
        if (out.length >= max) break;
        if (!visEl(form) || isConsentEl(form) || flatClosest(form, isConsentEl)) continue;
        const fields = formFields(form).filter((f) => visEl(f));
        const texty = fields.filter(TEXTY);
        if (!texty.length) continue;
        const btn = formSubmitBtn(form);
        if (!btn) continue;
        const blob = fields.map((f) => `${f.name} ${f.id} ${f.getAttribute("autocomplete") || ""} ${f.getAttribute("placeholder") || ""}`).join(" ");
        if (PAY_RE.test(blob)) continue; // płatności — nie dotykamy
        if (form.getAttribute("role") === "search" || form.closest('[role="search"]') || (texty.length === 1 && (texty[0].type === "search" || /^(q|s|query|search|szukaj)$/i.test(texty[0].name)))) continue;
        out.push({ ref: reg(form), submitRef: reg(btn), fields: fields.length, name: accName(form) || accName(btn), button: accName(btn), ...describe(form) });
      }
    } finally { teardown(); }
    return out;
  }
  const formSaved = new WeakMap();
  const setVal = (f, v) => {
    const proto = f.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : f.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, "value");
    if (d && d.set) d.set.call(f, v); else f.value = v;
    f.dispatchEvent(new Event("input", { bubbles: true }));
    f.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const errLooks = (f) => { const cs = getComputedStyle(f); return `${cs.borderTopColor}|${cs.outlineColor}|${cs.outlineStyle}|${cs.backgroundColor}|${cs.boxShadow}`; };
  const ERR_RE = /błąd|błęd|wymagan|nieprawidłow|niepoprawn|uzupełnij|podaj|wpisz|wprowadź|musi|niewłaściw|required|invalid|error|please|enter a/i;
  const blockLines = (root) => new Set(norm(root.innerText || "").length ? (root.innerText || "").split("\n").map(norm).filter(Boolean) : []);
  function formPrepare(ref) {
    const form = refs.get(ref);
    if (!form) return null;
    const fields = formFields(form);
    formSaved.set(form, fields.map((f) => [f, f.value, f.checked]));
    const touched = [];
    for (const f of fields) {
      if (!TEXTY(f) || !visEl(f)) continue;
      const t = (f.type || "").toLowerCase();
      if (t === "email") setVal(f, "abc");
      else if (t === "tel") setVal(f, "abc");
      else setVal(f, "");
      touched.push(reg(f));
    }
    const scope = form.parentElement || form;
    form.__waBefore = { lines: blockLines(scope), looks: fields.map(errLooks), invalid: fields.map((f) => f.getAttribute("aria-invalid")) };
    return { touched, scopeLines: form.__waBefore.lines.size };
  }
  function formSubmit(ref, submitRef) {
    const form = refs.get(ref), btn = refs.get(submitRef);
    if (!form) return false;
    if (btn) { btn.focus({ preventScroll: true }); btn.click(); } else if (form.requestSubmit) form.requestSubmit();
    return true;
  }
  function formResult(ref) {
    const form = refs.get(ref);
    if (!form || !form.isConnected) return { gone: true };
    const fields = formFields(form);
    const b = form.__waBefore || { lines: new Set(), looks: [], invalid: [] };
    const scope = form.parentElement || form;
    const newLines = [...blockLines(scope)].filter((l) => !b.lines.has(l));
    const errLines = newLines.filter((l) => ERR_RE.test(l) && l.length < 200);
    const idText = (f, attr) => (f.getAttribute(attr) || "").split(/\s+/).filter(Boolean).map((id) => { const e = document.getElementById(id); return e ? norm(e.textContent) : ""; }).join(" ");
    const per = fields.map((f, i) => {
      const native = f.willValidate && !form.noValidate && f.validity && !f.validity.valid ? f.validationMessage : "";
      const desc = `${idText(f, "aria-describedby")} ${idText(f, "aria-errormessage")}`.trim();
      return {
        name: accName(f) || f.name || f.id || f.type, invalid: f.getAttribute("aria-invalid") === "true" && b.invalid[i] !== "true",
        native, desc, looks: errLooks(f) !== b.looks[i], linked: !!(desc && (ERR_RE.test(desc) || errLines.some((l) => desc.includes(l) || l.includes(desc)))), ref: reg(f),
      };
    });
    const a = deepActive();
    return {
      errLines: errLines.slice(0, 8), newLines: newLines.length,
      nativeInvalid: per.filter((p) => p.native).length, ariaInvalid: per.filter((p) => p.invalid).length,
      linked: per.filter((p) => p.linked).length, colorOnly: per.filter((p) => p.looks && !p.invalid && !p.linked && !p.native).length,
      focusField: !!(a && (fields.includes(a) || (a !== document.body && flatContains(form.parentElement || form, a) && ERR_RE.test(norm(a.textContent))))),
      fields: per.filter((p) => p.native || p.invalid || p.looks || p.linked).slice(0, 10).map((p) => ({ name: p.name, native: p.native, invalid: p.invalid, linked: p.linked, looks: p.looks })),
    };
  }
  function formRestore(ref) {
    const form = refs.get(ref);
    const saved = form && formSaved.get(form);
    if (!saved) return false;
    for (const [f, v, c] of saved) { try { if (f.type === "checkbox" || f.type === "radio") f.checked = c; else setVal(f, v); } catch { /* pole zniknęło */ } }
    return true;
  }
  const hasServiceWorker = () => !!(navigator.serviceWorker && navigator.serviceWorker.controller);

  // ---------------- Inspektor interaktywny (engine/inspect.mjs) — pełny opis jednego elementu ----------------
  function xpathOf(el) {
    const parts = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      let i = 1;
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
      parts.unshift(`${n.tagName.toLowerCase()}[${i}]`);
      if (!n.parentElement && n.getRootNode() instanceof ShadowRoot) { parts.unshift("#shadow-root"); break; }
    }
    return "/" + parts.join("/");
  }
  function inspectEl(ref) {
    const el = refs.get(ref);
    if (!el || !el.isConnected) return null;
    window.__waSel = el; // dla CDP (drzewo dostępności, listenery) po stronie Node
    setup();
    try {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const attrs = [...el.attributes].map((a) => [a.name, a.value]);
      const root = el.getRootNode();
      const byId = (id) => (root.getElementById ? root.getElementById(id) : null) || document.getElementById(id);
      const idrefs = ["aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-details", "aria-errormessage", "aria-activedescendant", "aria-flowto", "for", "headers", "list"]
        .filter((a) => el.hasAttribute(a))
        .map((a) => ({ attr: a, refs: (el.getAttribute(a) || "").trim().split(/\s+/).filter(Boolean).map((id) => {
          const t = byId(id);
          return { id, exists: !!t, text: t ? norm(t.textContent).slice(0, 200) : null, hidden: t ? !(t.getBoundingClientRect().width > 0) : null };
        }) }));
      let contrast = null;
      try {
        const c = ax().commons.color;
        const fg = c.getForegroundColor(el), bg = c.getBackgroundColor(el, []);
        if (fg && bg) {
          const px = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700;
          const large = px >= 24 || (bold && px >= 18.66);
          const ratio = Math.round(c.getContrast(bg, fg) * 100) / 100;
          contrast = { fg: fg.toHexString(), bg: bg.toHexString(), ratio, large, need: large ? 3 : 4.5, pass: ratio >= (large ? 3 : 4.5) };
        }
      } catch { /* tło z obrazem/gradientem — nie da się policzyć */ }
      const lab = (n) => ({ ref: reg(n), label: hostDesc(n), role: getRole(n) || null });
      const ancestors = [];
      for (let n = flatParent(el); n && n.nodeType === 1 && ancestors.length < 10; n = flatParent(n)) ancestors.unshift(lab(n));
      const kidsSrc = el.shadowRoot ? [...el.shadowRoot.children] : [...el.children];
      const langEl = flatClosest(el, (n) => n.nodeType === 1 && n.hasAttribute("lang"));
      const pick = ["display", "visibility", "opacity", "position", "z-index", "color", "background-color", "background-image", "font-size", "font-weight",
        "line-height", "letter-spacing", "outline-style", "outline-width", "outline-color", "box-shadow", "border", "cursor", "overflow", "pointer-events", "content"];
      let text = "";
      try { text = norm(el.innerText || "").slice(0, 600); } catch { /* brak */ }
      return {
        ref, tag: el.tagName.toLowerCase(), outerHTML: el.outerHTML.slice(0, 300000), outerLen: el.outerHTML.length,
        selector: selectorOf(el), shadow: shadowPath(el), xpath: xpathOf(el), text,
        role: getRole(el) || null, roleAttr: el.getAttribute("role"), name: accName(el),
        sr: srVisible(el), screen: onScreen(el), tabbable: isTabbable(el), tabIndex: el.tabIndex, focused: deepActive() === el,
        rect: { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
        styles: pick.map((p) => [p, cs.getPropertyValue(p)]).filter(([p, v]) => (v && v !== "none" && v !== "normal" && v !== "auto") || ["display", "visibility", "opacity", "color", "font-size"].includes(p)),
        attrs, idrefs, contrast, handlers: frameworkHandlers(el), obscured: obscureInfo(el),
        lang: langEl ? langEl.getAttribute("lang") : null, inConsent: !!flatClosest(el, (n) => n.nodeType === 1 && isConsentEl(n)),
        ancestors, children: kidsSrc.slice(0, 40).map(lab), childCount: kidsSrc.length,
        ctx: (() => { try { return focusContext(el); } catch { return null; } })(),
      };
    } finally {
      teardown();
    }
  }

  // ---------------- Kolejność fokusu (prawdziwe naciśnięcia Tab) ----------------
  const focusSeen = new Map();
  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  function focusStart() {
    focusSeen.clear();
    const d = document.createElement("div");
    d.id = "__wa_focus_start";
    d.tabIndex = -1;
    d.style.cssText = "position:absolute;top:0;left:0;width:1px;height:1px;outline:none";
    document.body.prepend(d);
    window.scrollTo(0, 0);
    d.focus({ preventScroll: true });
  }
  function focusStartRemove() {
    const d = document.getElementById("__wa_focus_start");
    if (d) d.remove();
  }
  function isClipped(el) {
    for (let n = el; n; n = flatParent(n)) {
      if (n.nodeType !== 1) continue;
      const s = getComputedStyle(n);
      if (s.clip && s.clip !== "auto" && /rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)/.test(s.clip)) return true;
      if (s.clipPath && /inset\(\s*(50%|100%)|circle\(\s*0/.test(s.clipPath)) return true;
    }
    return false;
  }
  function focusInfo(step) {
    const el = deepActive();
    window.__waActive = el;
    if (!el || el === document.body || el === document.documentElement || el.id === "__wa_focus_start") return { none: true };
    const r = el.getBoundingClientRect();
    const tiny = r.width < 2 || r.height < 2;
    const hidden = el.checkVisibility ? !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : false;
    const offscreen = !(r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth);
    const prev = focusSeen.has(el) ? focusSeen.get(el) : null;
    if (prev === null) focusSeen.set(el, step);
    let visibleText = "";
    try { visibleText = norm(el.innerText || (el.tagName === "INPUT" && /^(submit|button|reset)$/i.test(el.type) ? el.value : "")); } catch { /* brak */ }
    return {
      tag: el.tagName.toLowerCase(), selector: selectorOf(el), shadow: shadowPath(el), snippet: snippet(el), ref: reg(el),
      repeatOf: prev, invisible: tiny || hidden || isClipped(el), offscreen,
      isFrame: el.tagName === "IFRAME" || el.tagName === "FRAME",
      inAriaHidden: !!flatClosest(el, (n) => n.getAttribute && n.getAttribute("aria-hidden") === "true"),
      visibleText: visibleText.slice(0, 200), y: Math.round(r.top + window.scrollY),
      // położenie na stronie — do porównania kolejności Tab z kolejnością wizualną (2.4.3, 1.3.2)
      x: Math.round(r.left + window.scrollX), w: Math.round(r.width), h: Math.round(r.height),
      fixed: !!flatClosest(el, (n) => n.nodeType === 1 && /^(fixed|sticky)$/.test(getComputedStyle(n).position)),
      rtl: getComputedStyle(el).direction === "rtl",
      obscured: tiny || hidden ? null : obscureInfo(el),
      ctx: (() => { try { return focusContext(el); } catch { return null; } })(),
    };
  }

  window.__wa = {
    findConsent, consentVisible, consentButton, audit, qualityScan, autoScroll, focusStart, focusStartRemove, focusInfo,
    reg, describeEl, shotPrep, shotClear, markAll, consentRect,
    behaviorScan, motionWatch, refEl, keyProbeStart, keyState, keyReset, keyProbeStop, skipResult, obscureActive,
    rectOfRef, reflowScan, spacingApply, spacingScan, spacingRemove, controlContrastScan, hoverCandidates, tipVisible,
    inspectEl, deepActive, actState, actFocus, actPoint, activationCandidates, noiseWatch,
    announceStart, announceStop, activeRef, refEl2, dialogList, dialogInfo, focusInside, dialogClose,
    widgetCandidates, widgetState, widgetFocus, audioScan, siteSignature,
    formCandidates, formPrepare, formSubmit, formResult, formRestore, hasServiceWorker, pageFacts, focusContext,
    orderScan, orientationState, ocrCandidates,
    lastButton: null, _consentEls: consentEls,
  };
  return true;
}
