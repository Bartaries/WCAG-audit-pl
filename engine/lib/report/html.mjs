import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";

// ---------------------------------------------------------------------------
// Raport HTML: ten sam Markdown + osadzone zrzuty + diagramy Mermaid
// ---------------------------------------------------------------------------
export async function writeHtml(R) {
  const { md, htmlPath, outBase, opts, hostname, finalUrl, ENGINE_DIR } = R;
  let marked;
  try { ({ marked } = await import("marked")); } catch {
    console.warn("   Brak biblioteki „marked” (npm install w katalogu engine) — pomijam raport HTML.");
    return false;
  }
  const escH = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const slugs = new Map();
  const toc = [];
  const slug = (t) => {
    let b = t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sekcja";
    const c = slugs.get(b) || 0; slugs.set(b, c + 1);
    return c ? `${b}-${c}` : b;
  };
  const CALLOUT = { NOTE: ["note", "Informacja"], TIP: ["tip", "Wskazówka"], IMPORTANT: ["important", "Ważne"], WARNING: ["warning", "Uwaga"], CAUTION: ["caution", "Ostrzeżenie"] };
  const imgData = (href) => {
    try {
      const file = join(dirname(outBase), href);
      if (!existsSync(file)) return null;
      return `data:image/${/\.png$/i.test(file) ? "png" : "jpeg"};base64,${readFileSync(file).toString("base64")}`;
    } catch { return null; }
  };
  marked.use({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const plain = inner.replace(/<[^>]+>/g, "");
        // zgłoszenia „[Z#18] …” — stała kotwica f-z18 (linki z sekcji zgodności)
        const fm = /^\[([A-Z]?#\d+)\]/.exec(plain);
        const id = fm ? `f-${fm[1].replace("#", "").toLowerCase()}` : slug(plain);
        if (depth === 2) toc.push({ id, text: plain });
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      code({ text, lang }) {
        if (lang === "mermaid") return `<figure class="diagram"><pre class="mermaid">${escH(text)}</pre></figure>\n`;
        return false;
      },
      image({ href, text }) {
        const src = imgData(href);
        if (!src) return `<em>(brak pliku zrzutu: ${escH(href)})</em>`;
        return `<img class="shot" src="${src}" alt="${escH(text)}" loading="lazy">`;
      },
      blockquote({ tokens, text }) {
        const m = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/.exec(text);
        let body = this.parser.parse(tokens);
        if (!m) return `<blockquote>${body}</blockquote>\n`;
        body = body.replace(/\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br>)?\s*/, "");
        const [cls, title] = CALLOUT[m[1]];
        return `<div class="callout callout-${cls}" role="note"><p class="callout-title">${title}</p>${body}</div>\n`;
      },
    },
  });
  let body = marked.parse(md);
  body = body.replace(/<table>/g, '<div class="table-wrap" tabindex="0" role="region" aria-label="Tabela (przewijana w poziomie)"><table>').replace(/<\/table>/g, "</table></div>");

  // Mermaid: wspólna lokalna kopia obok raportów, awaryjnie CDN
  const assetsDir = join(dirname(outBase), "assets");
  const vendor = join(ENGINE_DIR, "vendor", "mermaid.min.js");
  try {
    if (existsSync(vendor) && !existsSync(join(assetsDir, "mermaid.min.js"))) {
      mkdirSync(assetsDir, { recursive: true });
      copyFileSync(vendor, join(assetsDir, "mermaid.min.js"));
    }
  } catch { /* zostaje CDN */ }

  const title = `Audyt WCAG 2.2 ${opts.level} — ${hostname || finalUrl}`;
  const html = `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escH(title)}</title>
<style>
:root{--bg:#fbfbfa;--fg:#1d1d1f;--muted:#5b5b62;--card:#fff;--line:#d9d9de;--accent:#1a56c4;--code:#f2f2f4;
--note:#1a56c4;--tip:#1d7a3a;--important:#6b3fb8;--warning:#8a5a00;--caution:#b00020;color-scheme:light}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#141416;--fg:#ececf0;--muted:#a7a7b2;--card:#1d1d21;--line:#38383f;--accent:#8ab4ff;--code:#26262b;
--note:#8ab4ff;--tip:#6fd391;--important:#c5a3ff;--warning:#f2c14e;--caution:#ff8a8a;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#141416;--fg:#ececf0;--muted:#a7a7b2;--card:#1d1d21;--line:#38383f;--accent:#8ab4ff;--code:#26262b;
--note:#8ab4ff;--tip:#6fd391;--important:#c5a3ff;--warning:#f2c14e;--caution:#ff8a8a;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.skip{position:absolute;left:-9999px;top:0;background:var(--accent);color:#fff;padding:8px 14px;z-index:10}
.skip:focus{left:8px;top:8px}
.layout{display:grid;grid-template-columns:260px minmax(0,1fr);gap:32px;max-width:1280px;margin:0 auto;padding:24px}
nav.toc{position:sticky;top:16px;align-self:start;max-height:calc(100vh - 32px);overflow:auto;font-size:14px;border-right:1px solid var(--line);padding-right:16px}
nav.toc h2{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:0 0 8px}
nav.toc ol{list-style:none;margin:0;padding:0}
nav.toc li{margin:2px 0}
nav.toc a{display:block;padding:4px 8px;border-radius:6px;text-decoration:none;color:var(--fg)}
nav.toc a:hover{background:var(--code)}
main{min-width:0}
h1{font-size:1.9rem;line-height:1.25;margin:0 0 16px}
h2{font-size:1.45rem;margin:40px 0 12px;padding-top:12px;border-top:2px solid var(--line)}
h3{font-size:1.12rem;margin:28px 0 8px;padding:10px 12px;background:var(--card);border:1px solid var(--line);border-left:5px solid var(--accent);border-radius:8px}
hr{border:0;border-top:1px dashed var(--line);margin:24px 0}
.table-wrap{overflow-x:auto;margin:12px 0;border:1px solid var(--line);border-radius:8px;background:var(--card)}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{background:var(--code);font-weight:600}
code{background:var(--code);padding:1px 5px;border-radius:4px;font-size:.88em;word-break:break-word}
pre{background:var(--code);padding:12px;border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.45}
pre code{background:none;padding:0;word-break:normal}
blockquote{margin:12px 0;padding:8px 16px;border-left:4px solid var(--line);color:var(--fg);background:var(--card);border-radius:0 8px 8px 0}
.callout{margin:16px 0;padding:10px 16px;border-radius:8px;border:1px solid var(--line);border-left:5px solid var(--c);background:var(--card)}
.callout-title{margin:0 0 4px;font-weight:700;color:var(--c)}
.callout p:last-child{margin-bottom:0}
.callout-note{--c:var(--note)}.callout-tip{--c:var(--tip)}.callout-important{--c:var(--important)}.callout-warning{--c:var(--warning)}.callout-caution{--c:var(--caution)}
img.shot{display:block;max-width:100%;height:auto;margin:8px 0 16px;border:1px solid var(--line);border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.12)}
details{margin:12px 0;padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
summary{cursor:pointer;font-weight:600}
figure.diagram{margin:16px 0;padding:12px;background:#fff;border:1px solid var(--line);border-radius:8px;overflow-x:auto}
pre.mermaid{background:#fff;color:#1d1d1f;margin:0}
.cf-filter{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 4px}
.cf-filter button{font:inherit;font-size:14px;padding:4px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--fg);cursor:pointer;min-height:32px}
.cf-filter button[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:var(--bg)}
.cf-filter [role="status"]{font-size:14px;color:var(--muted)}
.theme-toggle{float:right;font:inherit;font-size:14px;padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg);cursor:pointer}
@media (max-width:900px){.layout{grid-template-columns:1fr;padding:16px}nav.toc{position:static;max-height:none;border-right:0;border-bottom:1px solid var(--line);padding:0 0 12px}}
@media print{nav.toc,.theme-toggle,.skip{display:none}.layout{display:block}details{border:0}details>*{display:block}}
</style>
</head>
<body>
<a class="skip" href="#tresc">Przejdź do treści raportu</a>
<div class="layout">
<nav class="toc" aria-label="Spis treści">
<h2>Spis treści</h2>
<ol>
${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join("\n")}
</ol>
</nav>
<main id="tresc">
<button class="theme-toggle" type="button" id="theme" aria-pressed="false">Tryb ciemny</button>
${body}
</main>
</div>
<script>
(function(){
  var b=document.getElementById("theme"),r=document.documentElement;
  function dark(){return r.dataset.theme?r.dataset.theme==="dark":matchMedia("(prefers-color-scheme: dark)").matches}
  function sync(){var d=dark();b.setAttribute("aria-pressed",d?"true":"false");b.textContent=d?"Tryb jasny":"Tryb ciemny"}
  b.addEventListener("click",function(){r.dataset.theme=dark()?"light":"dark";sync()});sync();
  try{matchMedia("(prefers-color-scheme: dark)").addEventListener("change",sync)}catch(e){}
})();
// Sekcja zgodności: filtr wyników (np. tylko ⚠️ i ⬜ — lista do ręcznej weryfikacji)
(function(){
  var h=[].slice.call(document.querySelectorAll("h2")).find(function(x){return /^zgodnosc-z-wcag/.test(x.id)});
  if(!h)return;
  var rows=[],n=h.nextElementSibling;
  while(n&&n.tagName!=="H2"){[].forEach.call(n.querySelectorAll?n.querySelectorAll("tbody tr"):[],function(tr){if(tr.cells.length===4&&/^[0-9]\.[0-9]+\.[0-9]+ /.test(tr.cells[0].textContent)){tr.cells[2].style.whiteSpace="nowrap";rows.push(tr)}});n=n.nextElementSibling}
  if(!rows.length)return;
  var F=[["Wszystkie",null],["❌ NOK",["❌"]],["⚠️ Do weryfikacji",["⚠"]],["⬜ Nie badane",["⬜"]],["⚠️ + ⬜ (do pracy ręcznej)",["⚠","⬜"]],["✅ OK",["✅"]],["➖ N/D",["➖"]]];
  var bar=document.createElement("div");bar.className="cf-filter";bar.setAttribute("role","group");bar.setAttribute("aria-label","Filtr wyników zgodności");
  var st=document.createElement("span");st.setAttribute("role","status");
  function apply(btn,re){
    [].forEach.call(bar.querySelectorAll("button"),function(b){b.setAttribute("aria-pressed",b===btn?"true":"false")});
    var shown=0;rows.forEach(function(tr){var t=tr.cells[2].textContent.trim();var ok=!re||re.some(function(p){return t.indexOf(p)===0});tr.hidden=!ok;if(ok)shown++});
    st.textContent="Widoczne kryteria: "+shown+" z "+rows.length;
  }
  F.forEach(function(f,i){var b=document.createElement("button");b.type="button";b.textContent=f[0];b.addEventListener("click",function(){apply(b,f[1])});bar.appendChild(b);if(i===0)b.setAttribute("aria-pressed","true")});
  bar.appendChild(st);
  h.parentNode.insertBefore(bar,h.nextSibling);
  apply(bar.querySelector("button"),null);
})();
function initMermaid(){
  if(!window.mermaid||window.__mmDone)return;window.__mmDone=true;
  mermaid.initialize({startOnLoad:false,theme:"base",securityLevel:"strict",themeVariables:{fontFamily:"system-ui,sans-serif",primaryColor:"#eef2fb",primaryBorderColor:"#1a56c4",primaryTextColor:"#1d1d1f",lineColor:"#5b5b62",pie1:"#1a56c4",pie2:"#c0392b",pie3:"#1d7a3a",pie4:"#6b3fb8",pie5:"#8a5a00",pieSectionTextColor:"#ffffff",pieStrokeColor:"#ffffff",pieStrokeWidth:"2px",pieOuterStrokeWidth:"0px",pieLegendTextColor:"#1d1d1f",pieTitleTextColor:"#1d1d1f"}});
  mermaid.run({querySelector:"pre.mermaid"}).catch(function(){});
}
</script>
<script src="assets/mermaid.min.js" onload="initMermaid()" onerror="var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js';s.onload=initMermaid;document.head.appendChild(s)"></script>
</body>
</html>
`;
  writeFileSync(htmlPath, html, "utf-8");
  return true;
}
