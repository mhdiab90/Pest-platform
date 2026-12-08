import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const theme = readFileSync(new URL("../assets/pest-ui-theme.css", import.meta.url), "utf8");

test("all enhanced tables provide auto-fit and persistent per-column width controls", () => {
  assert.match(html, /columnWidths:Array\.isArray\(saved\.columnWidths\)/);
  assert.match(html, /defaultColumnWidthWeights/);
  assert.match(html, /applyColumnWidths/);
  assert.match(html, /ملاءمة تلقائية/);
  assert.match(html, /ضبط عرض العمود/);
  assert.match(html, /columnWidths:state\.columnWidths/);
  const columnsMenu = html.slice(html.indexOf("const renderColumns="), html.indexOf("const renderFilterChips="));
  assert.ok(columnsMenu.indexOf("normalizedColumnWeights(state)") < columnsMenu.indexOf("range.value=String(state.columnWidths[index]||5)"));
  assert.match(html, /grid-template-columns:minmax\(0,1fr\)/);
});

test("global table styling removes forced minimum widths and horizontal scrolling", () => {
  assert.match(theme, /overflow-x:hidden!important/);
  assert.match(theme, /min-width:0!important/);
  assert.match(theme, /table-layout:fixed!important/);
  assert.match(theme, /white-space:normal!important/);
});
