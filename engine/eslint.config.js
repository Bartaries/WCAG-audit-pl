import globals from "globals";
export default [
  { ignores: ["node_modules/**", "vendor/**", "Claude-tmp/**", "*.bak-*"] },
  {
    files: ["**/*.mjs", "**/*.js"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.node } },
    rules: { "no-undef": "error", "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }] },
  },
  // kod wykonywany w badanej stronie
  { files: ["lib/page-lib.js", "lib/inspector-page.js"], languageOptions: { globals: { ...globals.browser } } },
  // funkcje przekazywane do page.evaluate korzystają z obiektów przeglądarki
  { files: ["**/*.mjs"], languageOptions: { globals: { window: "readonly", document: "readonly", Node: "readonly", navigator: "readonly", location: "readonly", getComputedStyle: "readonly", performance: "readonly", XPathResult: "readonly" } } },
];
