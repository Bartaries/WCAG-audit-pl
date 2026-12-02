// E17 — spójność między podstronami: 3.2.3 (kolejność nawigacji), 3.2.4 (te same funkcje — te same nazwy),
// 3.2.6 (pomoc w tym samym miejscu). Podstrony z nawigacji/nagłówka/stopki tej samej domeny, w nowych kartach
// tego samego kontekstu przeglądarki (zgoda na cookies zostaje).

const SKIP_RE = /\.(pdf|zip|docx?|xlsx?|pptx?|jpe?g|png|gif|svg|mp[34]|webp|txt|csv)$/i;
const OUT_RE = /wylog|logout|log-out|sign-?out|koszyk\/usu|delete|usun/i;

export function pickSubpages(sig, max = 3) {
  const here = new URL(sig.url);
  const curPath = here.pathname.replace(/\/+$/, "") || "/";
  const out = [];
  for (const r of sig.regions) {
    for (const l of r.links) {
      if (!l.path || !l.path.startsWith("/") || l.path === curPath || SKIP_RE.test(l.path) || OUT_RE.test(l.path)) continue;
      const u = here.origin + l.path;
      if (!out.includes(u)) out.push(u);
    }
  }
  return out.slice(0, max * 2); // zapas na strony, które się nie otworzą
}

export async function collectSubpages({ context, sig, inject, max = 3, timeout = 30000, log = () => {} }) {
  const pages = [];
  for (const url of pickSubpages(sig, max)) {
    if (pages.length >= max) break;
    const p = await context.newPage();
    try {
      const resp = await p.goto(url, { waitUntil: "domcontentloaded", timeout });
      if (!resp || resp.status() >= 400) { log(`   ${url}: HTTP ${resp ? resp.status() : "?"} — pominięto`); continue; }
      await p.waitForTimeout(1500);
      await inject(p);
      const s = await p.evaluate(() => window.__wa.siteSignature());
      if (s && s.regions.length) { pages.push(s); log(`   ${url}: ${s.regions.length} bloków nawigacji`); }
    } catch (e) { log(`   ${url}: ${e.message.split("\n")[0]}`); } finally { await p.close().catch(() => {}); }
  }
  return pages;
}

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const shortUrl = (u) => { try { const x = new URL(u); return x.pathname || "/"; } catch { return u; } };

export function compareConsistency(main, subs) {
  const res = { pages: [main, ...subs].map((s) => shortUrl(s.url)), order: [], names: [], help: [], helpNote: null, hasHelp: !!main.help };
  for (const r of main.regions) {
    const paths = r.links.map((l) => l.path);
    for (const s of subs) {
      const o = s.regions.find((x) => x.key === r.key) || s.regions.find((x) => x.kind === r.kind && x.links.filter((l) => paths.includes(l.path)).length >= 2);
      if (!o) continue;
      const common = paths.filter((p, i) => paths.indexOf(p) === i && o.links.some((l) => l.path === p));
      if (common.length < 2) continue;
      const otherOrder = o.links.map((l) => l.path).filter((p, i, a) => common.includes(p) && a.indexOf(p) === i);
      if (otherOrder.join("|") !== common.join("|")) {
        const nm = (list, p) => (list.find((l) => l.path === p) || {}).name || p;
        res.order.push({ region: r.key, page: shortUrl(s.url), main: common.map((p) => nm(r.links, p)), other: otherOrder.map((p) => nm(o.links, p)) });
      }
    }
  }
  // 3.2.4: ten sam adres w blokach nawigacji — różne nazwy
  const nameOf = (sig) => { const m = new Map(); for (const r of sig.regions) for (const l of r.links) if (l.name && !m.has(l.path)) m.set(l.path, l.name); return m; };
  const mm = nameOf(main);
  for (const s of subs) {
    for (const [p, n] of nameOf(s)) {
      const n0 = mm.get(p);
      if (n0 && norm(n0) !== norm(n) && !norm(n).includes(norm(n0)) && !norm(n0).includes(norm(n))) res.names.push({ path: p, main: n0, page: shortUrl(s.url), other: n });
    }
  }
  // 3.2.6: pomoc w tym samym miejscu (region i kolejność względem pozostałych linków regionu)
  if (main.help) {
    for (const s of subs) {
      if (!s.help) { res.help.push({ page: shortUrl(s.url), main: main.help, other: null }); continue; }
      const sameRegion = s.help.region === main.help.region;
      const mr = main.regions.find((r) => r.key === main.help.region), sr = s.regions.find((r) => r.key === s.help.region);
      let sameOrder = true;
      if (sameRegion && mr && sr && main.help.index >= 0 && s.help.index >= 0) {
        const before = (r, idx) => r.links.slice(0, idx).map((l) => l.path).filter((p) => mr.links.some((x) => x.path === p) && sr.links.some((x) => x.path === p));
        sameOrder = before(mr, main.help.index).join("|") === before(sr, s.help.index).join("|");
      }
      if (!sameRegion || !sameOrder) res.help.push({ page: shortUrl(s.url), main: main.help, other: s.help });
    }
    res.helpNote = res.help.some((h) => h.other === null) ? "Na części podstron nie znaleziono linku do pomocy — 3.2.6 wymaga spójnego położenia tylko tam, gdzie pomoc jest." : null;
  }
  return res;
}
