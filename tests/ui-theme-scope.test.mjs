import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const theme = readFileSync(new URL("../assets/pest-ui-theme.css", import.meta.url), "utf8");
const webBuild = readFileSync(new URL("../scripts/build-web.mjs", import.meta.url), "utf8");
const mobileBuild = readFileSync(new URL("../scripts/build-mobile.mjs", import.meta.url), "utf8");
const navyAndColorGroups = ["--pest-navy-bg", "--pest-blue-bg", "--pest-teal-bg", "--pest-purple-bg", "--pest-amber-bg", "--pest-green-bg", "--pest-orange-bg"];

test("shared visual refresh is scoped to screen content and never overrides app navigation", () => {
  assert.match(theme, /\.app-workspace details\.app-collapsible/);
  assert.match(theme, /\.app-workspace input:focus/);
  assert.match(theme, /border-color:var\(--brand\)!important/);
  for (const token of navyAndColorGroups) assert.ok(theme.includes(token), "missing section tone " + token);
  assert.match(theme, /\\.app-workspace details\\.app-collapsible>summary/);
  assert.match(theme, /border-inline-start-width:7px/);
  assert.doesNotMatch(theme, /(?:^|[},\s])\.app-(?:shell-header|sidebar|top-navigation)\b/);
  assert.doesNotMatch(theme, /(?:^|[},\s])\.app-nav-(?:parent|child|grid-top)\b/);
});

test("web and Android builds both load the corrected shared theme version", () => {
  assert.match(webBuild, /pest-ui-theme\.css\?v=20261201-4/);
  assert.match(mobileBuild, /pest-ui-theme\.css\?v=20261201-4/);
  assert.match(mobileBuild, /copyFile\('assets\/pest-ui-theme\.css', 'www\/assets\/pest-ui-theme\.css'\)/);
});
