import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../assets/pest-ui-modern-theme.css", import.meta.url), "utf8");
const webBuild = readFileSync(new URL("../scripts/build-web.mjs", import.meta.url), "utf8");
const mobileBuild = readFileSync(new URL("../scripts/build-mobile.mjs", import.meta.url), "utf8");
const netlifyConfig = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");

test("modern visual layer follows the live brand color and stays inside workspace content", () => {
  assert.match(css, /--ui-brand:\s*var\(--brand/);
  assert.match(css, /\.app-workspace\s*\{/);
  assert.match(css, /\.app-workspace button:focus-visible/);
  assert.match(css, /table:not\(\.pest-finance-table\):not\(\.pest-grid-enhanced\)/);
  assert.doesNotMatch(css, /(^|\n)\s*(?:body|header|button|table)\s*\{/m);
  assert.doesNotMatch(css, /(^|\n)\s*\.app-(?:shell-header|sidebar|top-navigation|nav-parent|nav-child)\b/m);
  assert.doesNotMatch(css, /\.app-workspace details\.app-collapsible\s*\{/);
});

test("web and Android builds include the modern theme after the existing shared theme", () => {
  assert.match(webBuild, /pest-ui-modern-theme\.css\?v=20261231-2/);
  assert.match(webBuild, /assets\/pest-ui-modern-theme\.css/);
  assert.ok(webBuild.indexOf("sharedThemeLink") < webBuild.indexOf("modernThemeLink"));
  assert.match(mobileBuild, /pest-ui-modern-theme\.css\?v=20261231-2/);
  assert.match(mobileBuild, /copyFile\('assets\/pest-ui-modern-theme\.css', 'www\/assets\/pest-ui-modern-theme\.css'\)/);
  assert.ok(mobileBuild.indexOf("sharedThemeLink") < mobileBuild.indexOf("modernThemeLink"));
});


test("modern theme styles actual Pest Platform workspace cards and primary buttons", () => {
  const app = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(app, /rounded-2xl border border-slate-200 bg-white/);
  assert.match(css, /\.app-workspace section\.bg-white/);
  assert.match(css, /\.app-workspace \.bg-white\.rounded-xl\.border/);
  assert.match(css, /button\[class\*="bg-blue-"\]/);
  assert.match(css, /background:[\s\S]*linear-gradient/);
  assert.match(netlifyConfig, /command = "npm run build:web"/);
  assert.match(netlifyConfig, /publish = "web-dist"/);
});
