import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const theme = readFileSync(new URL("../assets/pest-ui-theme.css", import.meta.url), "utf8");
const webBuild = readFileSync(new URL("../scripts/build-web.mjs", import.meta.url), "utf8");
const mobileBuild = readFileSync(new URL("../scripts/build-mobile.mjs", import.meta.url), "utf8");
const netlifyConfig = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");

test("finance screens use unique icons and retain all 17 IDs", () => {
  const start = shell.indexOf("const FINANCE_SCREENS=");
  const finance = shell.slice(start, shell.indexOf("];", start) + 2);
  const ids = [...finance.matchAll(/id:'([^']+)'/g)].map(m => m[1]);
  const icons = [...finance.matchAll(/icon:'([^']+)'/g)].map(m => m[1]);
  assert.equal(ids.length, 17);
  assert.equal(new Set(ids).size, 17);
  assert.equal(new Set(icons).size, 17);
});

test("navigation order preserves route IDs, admin and selected-project conditions", () => {
  const start = shell.indexOf("const navGroups=[");
  const end = shell.indexOf("\n];", start);
  assert.ok(end > start, "navigation block terminator is missing");
  const nav = shell.slice(start, end + 3);
  for (const id of ["dashboard","financeGroup","financial","cashCustody","custodyStatement","statement","reports","pestCrmGroup","pestCrm","projectsGroup","projects","projectDetail","hrSalariesGroup","hr_payroll","hr_payroll_approval","hr_attendance","hr_adjustments","hr_benefits","hr_reports","hr_settings","communicationGroup","tasks","messages","announcements","master","settingsGroup","attachments","settings","profile","companySettings","aiSettings","adminGroup","userRequests","userManagement","userPermissions","auditLogs"]) assert.ok(nav.includes("id:'" + id + "'"));
  assert.match(nav, /isAdmin\?/);
  assert.match(nav, /selectedProjectCode\?/);
});

test("header centers search and keeps all original controls in three groups", () => {
  const start = shell.indexOf("<header className={'app-shell-header");
  const header = shell.slice(start, shell.indexOf("</header>", start));
  assert.match(header, /app-shell-center-search/);
  assert.equal((header.match(/app-action-cluster /g) || []).length, 3);
  for (const marker of ['data-header-popover="notifications"','data-header-popover="presence"','data-header-popover="theme"','data-header-popover="user"','toggleNavigationMode','toggleDesktopNavigation','toggleMobileHeaderSize','toggleMobileNavigation','setLang','setTheme','onClick={logout}','globalSearch']) assert.ok(header.includes(marker), "missing header control " + marker);
});

test("shell-overhaul styles actual header, sidebar, launcher and dashboard components", () => {
  assert.match(shell, /<style id="pest-modern-shell-overhaul">/);
  for (const selector of [".app-shell-header",".app-shell-center-search",".app-action-cluster",".app-sidebar",".app-launcher-app-grid",".app-launcher-app",".app-dashboard-kpi"]) assert.ok(shell.includes(selector));
  assert.match(shell, /white-space:\s*nowrap\s*!important/);
});

test("workspace theme retains original font scale and active brand color", () => {
  assert.doesNotMatch(theme, /font-size\s*:/);
  assert.match(theme, /var\(--brand/);
  assert.match(theme, /\.app-workspace details\.app-collapsible/);
  assert.match(theme, /\.app-workspace input:focus/);
  assert.match(theme, /pest-statement-table/);
  assert.match(theme, /overflow-x:hidden!important/);
  assert.match(theme, /white-space:normal!important/);
  assert.doesNotMatch(theme, /\.app-(?:shell-header|sidebar|top-navigation|nav-parent|nav-child)/);
});

test("web and Android builds load the shared theme; Netlify builds web-dist", () => {
  assert.match(webBuild, /pest-ui-theme\.css\?v=20261231-5/);
  assert.match(mobileBuild, /pest-ui-theme\.css\?v=20261231-5/);
  assert.ok(mobileBuild.includes("copyFile('assets/pest-ui-theme.css', 'www/assets/pest-ui-theme.css')"));
  assert.doesNotMatch(webBuild + mobileBuild, /pest-ui-modern-theme\.css/);
  assert.match(netlifyConfig, /command = "npm run build:web"/);
  assert.match(netlifyConfig, /publish = "web-dist"/);
});
