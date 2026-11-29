import { scFromAxeTags } from "../wcag.mjs";

// env: { page, level, ensureInjected, injectFrames }
export async function runAxe(env, scope, ruleIds = null) {
  const { page, level, ensureInjected, injectFrames } = env;
  await ensureInjected();
  await injectFrames();
  const tags = ["wcag2a", "wcag21a", "wcag22a"];
  if (level !== "A") tags.push("wcag2aa", "wcag21aa", "wcag22aa");
  if (level === "AAA") tags.push("wcag2aaa", "wcag21aaa", "wcag22aaa");
  return page.evaluate(async ({ tags, scope, ruleIds }) => {
    const cons = window.__wa._consentEls.filter((e) => e.isConnected);
    let ctx = document;
    if (scope === "consent") ctx = { include: cons };
    else if (cons.length) ctx = { exclude: cons };
    const runOnly = ruleIds ? { type: "rule", values: ruleIds } : { type: "tag", values: tags };
    const r = await window.axe.run(ctx, { runOnly, resultTypes: ["violations", "incomplete"], elementRef: true });
    const slim = (list) => list.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, description: v.description, helpUrl: v.helpUrl, tags: v.tags,
      nodes: v.nodes.map((n) => ({ html: n.html, target: n.target, failureSummary: n.failureSummary || "", ref: n.element ? window.__wa.reg(n.element) : null })),
    }));
    return { violations: slim(r.violations), incomplete: slim(r.incomplete), testEngine: r.testEngine && r.testEngine.version };
  }, { tags, scope, ruleIds });
}

export function axeFindings(res, kind) {
  const list = kind === "error" ? res.violations || [] : res.incomplete || [];
  return list.map((v) => {
    const sc = scFromAxeTags(v.tags);
    return {
      id: v.id, source: "axe", kind: kind === "error" ? "error" : "review",
      severity: v.impact || "moderate", wave: /contrast/.test(v.id) ? "Contrast" : (kind === "error" ? "Error" : "Alert"),
      title: `${v.help} — ${v.nodes.length}×`, sc, what: v.description, helpUrl: v.helpUrl,
      occurrences: v.nodes.map((n) => {
        let selector = (n.target || []).map((t) => (Array.isArray(t) ? t.join(" ⟫ ") : t)).join(" ⟫ ");
        if (selector.length > 160) selector = "…" + selector.slice(-157);
        let note = n.failureSummary ? n.failureSummary.split("\n").map((s) => s.trim()).filter(Boolean).join(" ") : "";
        // przy wynikach nierozstrzygniętych axe i tak pisze „Napraw…”, co myli — zostaw sam powód
        if (kind !== "error") note = note.replace(/^(Napraw[^:]*|Fix [^:]*):\s*/i, "");
        return { snippet: (n.html || "").replace(/\s*\n\s*/g, " "), selector, note, ref: n.ref };
      }),
    };
  });
}
