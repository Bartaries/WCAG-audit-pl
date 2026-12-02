#!/usr/bin/env node
// Porównuje wynik skanera (--json) z oczekiwaniami. Każde zgłoszenie spoza expected.json to błąd testu
// (tak wychodzą fałszywe alarmy), tak samo jak brak oczekiwanego lub inna liczba wystąpień.
//   node compare.mjs expected.json wynik.json
//   node compare.mjs --update expected.json wynik.json   (zapisuje bieżący wynik jako oczekiwany)
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const update = args[0] === "--update";
if (update) args.shift();
const [expPath, gotPath] = args;
const got = JSON.parse(readFileSync(gotPath, "utf-8"));

const snapshot = (d) => {
  const findings = {};
  for (const f of d.findings) findings[`${f.section}:${f.id}`] = (findings[`${f.section}:${f.id}`] || 0) + f.count;
  return {
    firstHeading: d.headings[0] || null,
    headingCount: d.headings.length,
    consentClosed: d.consent ? d.consent.closed : null,
    tabSteps: d.tabSteps,
    conformance: d.conformance || {},
    findings: Object.fromEntries(Object.entries(findings).sort()),
  };
};
const cur = snapshot(got);

if (update) {
  writeFileSync(expPath, JSON.stringify(cur, null, 2) + "\n", "utf-8");
  console.log(`✓ Zapisano ${Object.keys(cur.findings).length} oczekiwanych wyników do ${expPath}`);
  process.exit(0);
}

const exp = JSON.parse(readFileSync(expPath, "utf-8"));
const errors = [];
for (const k of ["firstHeading", "headingCount", "consentClosed", "tabSteps"]) {
  if (JSON.stringify(exp[k]) !== JSON.stringify(cur[k])) errors.push(`${k}: oczekiwano ${JSON.stringify(exp[k])}, jest ${JSON.stringify(cur[k])}`);
}
// Zgodność kryterium po kryterium: żadne kryterium nie może po cichu zmienić stanu (OK/NOK/do weryfikacji/N/D/nie badane)
for (const [sc, st] of Object.entries(exp.conformance || {})) {
  if (cur.conformance[sc] !== st) errors.push(`zgodność ${sc}: oczekiwano ${st}, jest ${cur.conformance[sc] ?? "brak"}`);
}
for (const sc of Object.keys(cur.conformance)) if (exp.conformance && !(sc in exp.conformance)) errors.push(`zgodność: nowe kryterium ${sc}`);
for (const [k, n] of Object.entries(exp.findings)) {
  if (!(k in cur.findings)) errors.push(`BRAK zgłoszenia ${k} (oczekiwano ${n})`);
  else if (cur.findings[k] !== n) errors.push(`${k}: oczekiwano ${n}, jest ${cur.findings[k]}`);
}
for (const [k, n] of Object.entries(cur.findings)) {
  if (!(k in exp.findings)) errors.push(`NOWE zgłoszenie ${k} (${n}) — fałszywy alarm albo zaktualizuj expected.json`);
}
if (errors.length) {
  console.log(`✗ Wyniki różnią się od oczekiwanych (${errors.length}):`);
  errors.forEach((e) => console.log(`   - ${e}`));
  process.exit(1);
}
console.log(`✓ Wyniki zgodne z oczekiwanymi (${Object.keys(exp.findings).length} reguł, ${cur.tabSteps} kroków Tab)`);
