import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const moduleSource = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const shell = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const distDir = new URL("../web-dist/", import.meta.url);
const bundleName = fs.readdirSync(distDir).find((name) => /^app\..*\.js$/.test(name));
const bundle = fs.readFileSync(new URL(bundleName, distDir), "utf8");

test("a panel does not repeat the export toolbar its own table already provides", () => {
  assert.match(moduleSource, /const nodeHasExportTable=node=>\{/);
  assert.match(moduleSource, /if\(props\['data-pest-export-scope'\]==='table'\)return true;/);
  assert.match(
    moduleSource,
    /canExportFinancialReport\(\)&&!nodeHasExportTable\(child\)\?h\('div',\{className:'flex justify-end'\},exportToolbar\(null,title\)\)/,
  );
});

test("the injected grid toolbar adds its own search box only when the table has none", () => {
  assert.match(shell, /const hasNativeSearch=Boolean\(nativeHost&&nativeHost\.querySelector&&nativeHost\.querySelector\('input\[type="search"\]'\)\);/);
  assert.match(shell, /if\(!hasNativeSearch\)first\.append\(labelWrap\(t\.search,search\)\);/);
  assert.match(shell, /const nativeSearch=gridHost\?gridHost\.querySelector\('input\[type="search"\]'\):null;/);
  assert.match(shell, /if\(nativeSearch&&nativeSearch!==state\.searchInput\)\{/);
  assert.ok(bundle.includes('closest(".pest-finance-table-container")'), "the shipped web bundle must carry the container lookup");
  assert.ok(bundle.includes('input[type="search"]'), "the shipped web bundle must carry the native-search check");
});

test("one table, one control row: search, dates, filter builder, count, exports and paging share it", () => {
  assert.match(moduleSource, /className:'pest-finance-table-controls flex flex-wrap items-end justify-between gap-2 mb-2 no-print'/);
  assert.match(moduleSource, /h\('div',\{key:'gridslot','data-pest-grid-slot':'true',style:\{display:'contents'\}\}\),/);
  assert.match(shell, /const gridSlot=anchor&&anchor\.querySelector\?anchor\.querySelector\("\[data-pest-grid-slot\]"\):null;/);
  assert.match(shell, /if\(gridSlot\)gridSlot\.append\(toolbar\);else if\(anchor\)anchor\.insertBefore\(toolbar,host\);/);
  assert.match(shell, /\.pest-finance-table-controls \.pest-grid-toolbar,\.pest-finance-table-controls \.pest-grid-toolbar>\*\{display:contents\}/);
});
