import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const finance = readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const crm = readFileSync(new URL("../pest-crm-module.js", import.meta.url), "utf8");

test("spreadsheet grid is mounted globally so dynamically rendered application tables are enhanced", () => {
  assert.match(app, /function installPestSpreadsheetGrid\(root\)/);
  assert.match(app, /installPestSpreadsheetGrid\(document\.body\)/);
  assert.match(app, /root\.querySelectorAll\("table"\)\.forEach\(decorate\)/);
  assert.match(app, /observer\.observe\(root,\{childList:true,subtree:true,characterData:true\}\)/);
  assert.match(app, /const candidates=new Set\(\)/);
});

test("spreadsheet grid supports full-text search and multiple independent column filters", () => {
  for (const operator of ["contains", "notContains", "equals", "notEquals", "starts", "ends", "greater", "less", "empty", "notEmpty"]) {
    assert.ok(app.includes('["' + operator + '"'), "missing filter operator: " + operator);
  }
  assert.match(app, /state\.filters\.push\(state\.draftFilter\?Object\.assign\(\{\},state\.draftFilter\)/);
  assert.match(app, /activeFilters\.every\(filter=>\{/);
  assert.match(app, /return matches\(values\[Number\(filter\.column\)\]\|\|"",filter\)/);
  assert.match(app, /searchPlaceholder:"ابحث في كل بيانات الجدول/);
});


test("adding a value filter immediately applies it to the table and Enter submits it", () => {
  const start = app.indexOf("const add=button(t.addFilter");
  const end = app.indexOf("first.append(labelWrap(t.column", start);
  assert.ok(start >= 0 && end > start, "filter add handler must exist");
  const handler = app.slice(start, end);
  assert.match(handler, /renderFilterChips\(state,key\);\s*apply\(state,key\);\s*savePrefs\(state,key\);/);
  assert.match(handler, /value\.addEventListener\("keydown"[\s\S]*?add\.click\(\)/);
  assert.match(app, /activeFilters\.every\(filter=>\{/);
  assert.match(app, /return matches\(values\[Number\(filter\.column\)\]\|\|"",filter\)/);
});

test("column selector supports typing, mouse selection, and Enter / arrow-key selection", () => {
  assert.match(app, /const column=el\("input","pest-grid-input"\);column\.type="text"/);
  assert.match(app, /column\.addEventListener\("input",\(\)=>\{\s*state\.filterColumnValue="";[\s\S]*?renderColumnSuggestions\(\)/);
  assert.match(app, /column\.addEventListener\("keydown",event=>\{[\s\S]*?\["ArrowDown","ArrowUp","PageDown","PageUp","Home","End"\]\.includes\(event\.key\)[\s\S]*?navigateMenu\(event,columnMenu,columnActiveIndex\)[\s\S]*?event\.key==="Enter"[\s\S]*?option\.click\(\)/);
  assert.match(app, /const navigateMenu=\(event,menu,current\)=>/);
  assert.match(app, /markMenuActive\(menu,next\)/);
  assert.match(app, /option\.scrollIntoView\(\{block:"nearest"\}\)/);
  assert.match(app, /const filterColumnOptions=state=>/);
  assert.match(app, /option\.addEventListener\("click",\(\)=>selectFilterColumn\(item\)\)/);
  assert.ok(app.includes('preferredColumn=state.filterColumnCleared?"":state.draftFilter?String(state.draftFilter.column):selectedColumn'));
});
test("clearing the selected column enables unrestricted global row search", () => {
  assert.ok(app.includes('const clearColumn=el("button","pest-grid-clear-column","×")'));
  assert.ok(app.includes('clearColumn.addEventListener("click",()=>{'));
  assert.ok(app.includes('state.filterColumnCleared=true;state.filterColumnValue="";state.filterSelection=null;state.draftFilter=null;'));
  assert.ok(app.includes('column.value="";value.value="";value.disabled=false;operator.value="contains";clearColumn.hidden=true;'));
  assert.ok(app.includes('preferredColumn=state.filterColumnCleared?"":state.draftFilter?String(state.draftFilter.column):selectedColumn'));
  assert.ok(app.includes('if(!selectedColumn||(special?!validSpecial:(!Number.isInteger(column)||column<0||column>=state.headers.length))||(!noValueRequired&&!clean(value)))state.draftFilter=null;'));
  assert.ok(app.includes('if(!selectedColumn||(special?!validSpecial:(!Number.isInteger(index)||index<0||index>=state.headers.length)))return;'));
  assert.ok(app.includes('searchMetadata=Array.from(row.attributes||[]).filter(attribute=>attribute.name.indexOf("data-pest-search-")===0).map(attribute=>attribute.value).join(" ")'));
  assert.ok(app.includes('rowSearchText=[values.join(" "),row.getAttribute("data-search")||"",searchMetadata].filter(Boolean).join(" ")'));
});

test("column value filter applies live while typing and supports keyboard selection", () => {
  assert.match(app, /operator\.addEventListener\("change",\(\)=>\{value\.disabled=\["empty","notEmpty"\]\.includes\(operator\.value\);[\s\S]*?updateDraftFilter\(state,key\);\}\)/);
  assert.match(app, /value\.addEventListener\("input",\(\)=>\{state\.filterSelection=null;updateDraftFilter\(state,key\);/);
  assert.match(app, /value\.addEventListener\("keydown",event=>\{[\s\S]*?\["ArrowDown","ArrowUp","PageDown","PageUp","Home","End"\]\.includes\(event\.key\)[\s\S]*?navigateMenu\(event,suggestionMenu,valueActiveIndex\)[\s\S]*?event\.key==="Enter"/);
  assert.ok(app.includes('state.draftFilter?[...state.filters,state.draftFilter]:state.filters'));
});

test("opening filter fields shows complete choices without clearing current text", () => {
  assert.ok(app.includes("const renderSuggestions=(showAll=false)=>{"));
  assert.ok(app.includes('const query=showAll?"":normalizeFilterSearchText(value.value),options=filterLookupOptions'));
  assert.ok(app.includes('const matching=options.filter(item=>!query||normalizeFilterSearchText(item.searchText).includes(query));'));
  assert.ok(app.includes('value.addEventListener("focus",()=>{if(filterColumnLookupKind(state))renderSuggestions(true);});'));
  assert.ok(app.includes('value.addEventListener("click",()=>{if(filterColumnLookupKind(state))renderSuggestions(true);});'));
  assert.ok(app.includes("const renderColumnSuggestions=(showAll=false)=>{"));
  assert.ok(app.includes('const query=showAll?"":normalizeFilterSearchText(column.value),options=filterColumnOptions'));
  assert.ok(app.includes('column.addEventListener("focus",()=>renderColumnSuggestions(true));'));
  assert.ok(app.includes('column.addEventListener("click",()=>renderColumnSuggestions(true));'));
  assert.ok(app.includes('value.addEventListener("input",()=>{state.filterSelection=null;updateDraftFilter(state,key);if(filterColumnLookupKind(state))renderSuggestions();else closeSuggestions();});'));
  assert.ok(!app.includes('includes(query)).slice(0,14)'));
  assert.ok(!app.includes('includes(query)).slice(0,24)'));
});
test("filter dropdowns stay open while scrolling inside and reposition when the page scrolls", () => {
  assert.match(app, /\.pest-grid-filter-suggestions\{[^}]*overflow-y:auto/);
  assert.match(app, /overscroll-behavior:contain/);
  assert.match(app, /const scrollDismissSuggestions=event=>[\s\S]*?columnMenu\.contains\(target\)[\s\S]*?suggestionMenu\.contains\(target\)[\s\S]*?placeMenu\(column,columnMenu\)[\s\S]*?placeSuggestions\(\)/);
  assert.match(app, /event\.key==="PageDown"/);
  assert.match(app, /event\.key==="PageUp"/);
  assert.match(app, /event\.key==="Home"/);
  assert.match(app, /event\.key==="End"/);
});

test("value filtering compares localized numeric amounts correctly", () => {
  const gridStart = app.indexOf("function installPestSpreadsheetGrid(root)");
  const helperStart = app.indexOf("  const normalizeFilterText=", gridStart);
  const helperEnd = app.indexOf("  const hash=", helperStart);
  const matchesStart = app.indexOf("  const matches=", helperEnd);
  const matchesEnd = app.indexOf("  const apply=", matchesStart);
  assert.ok(gridStart >= 0 && helperStart > gridStart && helperEnd > helperStart && matchesEnd > matchesStart);
  const helpers = app.slice(helperStart, helperEnd) + app.slice(matchesStart, matchesEnd);
  const sandbox = {};
  vm.runInNewContext(
    `const clean=value=>String(value==null?"":value).replace(/\\s+/g," ").trim();
     const arabic=()=>true;
     ${helpers}
     globalThis.gridTest={parseNumber,matches};`,
    sandbox
  );
  const { parseNumber, matches } = sandbox.gridTest;
  assert.equal(parseNumber("١٬٢٣٤٫٥٠ ج.م"), 1234.5);
  assert.equal(matches("١٬٢٣٤٫٥٠ ج.م", { operator: "equals", value: "1234.50" }), true);
  assert.equal(matches("1,234.50 EGP", { operator: "greater", value: "1000" }), true);
  assert.equal(matches("95", { operator: "less", value: "100" }), true);
  assert.equal(matches("١٬٢٣٤٫٥٠ ج.م", { operator: "contains", value: "1234.5" }), true);
  assert.equal(matches("1234.50", { operator: "contains", value: "1234" }), true);
  assert.equal(matches("abc 123", { operator: "notContains", value: "xyz" }), true);
  assert.equal(matches("100", { operator: "notEquals", value: "90" }), true);
  assert.equal(matches("123", { operator: "starts", value: "12" }), true);
  assert.equal(matches("123", { operator: "ends", value: "23" }), true);
  assert.equal(matches("", { operator: "empty", value: "" }), true);
  assert.equal(matches("0", { operator: "notEmpty", value: "" }), true);
  assert.equal(matches("invoice 123", { operator: "equals", value: "123" }), false);
});

test("global table filters provide live account and cost center autocomplete with code-or-name matching", () => {
  assert.match(app, /const filterColumnKind=header=>/);
  assert.ok(app.includes("const centerHeader=/مركز.*تكلف|تكلف.*مركز|مراكز.*تكلف"));
  assert.ok(app.includes('compact.includes("رقمالحساب")'));
  assert.match(app, /window\.PEST_FINANCE_FILTER_LOOKUPS/);
  assert.match(app, /const renderSuggestions=\(showAll=false\)=>/);
  assert.match(app, /operator\.value="contains"/);
  assert.match(app, /filterSelection=\{code:item\.code,name:item\.name,label:item\.label\}/);
  assert.match(app, /matchAny:\[selection\.code,selection\.name\]\.filter\(Boolean\)/);
  assert.match(app, /filterSuggestionMenu/);
  assert.match(app, /pest-grid-filter-suggestion/);
  const gridStart = app.indexOf("function installPestSpreadsheetGrid(root)");
  const helperStart = app.indexOf("  const normalizeFilterText=", gridStart);
  const helperEnd = app.indexOf("  const hash=", helperStart);
  const matchesStart = app.indexOf("  const matches=", helperEnd);
  const matchesEnd = app.indexOf("  const updateDraftFilter=", matchesStart);
  assert.ok(gridStart >= 0 && helperStart > gridStart && helperEnd > helperStart && matchesEnd > matchesStart);
  const helpers = app.slice(helperStart, helperEnd) + app.slice(matchesStart, matchesEnd);
  const sandbox = {};
  vm.runInNewContext(
    `const clean=value=>String(value==null?"":value).replace(/\\s+/g," ").trim();
     const arabic=()=>true;
     ${helpers}
     globalThis.gridTest={matches};`,
    sandbox
  );
  const {matches}=sandbox.gridTest;
  const selected={operator:"contains",value:"4010 — إيرادات المبيعات",matchAny:["4010","إيرادات المبيعات"]};
  assert.equal(matches("4010 — إيرادات المبيعات",selected),true);
  assert.equal(matches("إيرادات المبيعات",selected),true);
  assert.equal(matches("4010",selected),true);
  assert.equal(matches("4020 — إيرادات أخرى",selected),false);
  assert.equal(matches("مركز 07", {operator:"contains",value:"07 — مركز الإنتاج",matchAny:["07","مركز الإنتاج"]}),true);
});

test("journal register exposes all special filter scopes in the requested order and searches the correct metadata", () => {
  assert.match(app, /const isJournalLineFilterTable=state=>/);
  assert.match(app, /const journalFilterKinds=\["accounts","costCenters","analytics","invoiceNumber","checkNumber","documentNumber","journalNumber"\]/);
  const order=app.indexOf('journalFilterKinds.map(kind=>({value:"@"+kind,label:journalFilterSelectionLabel("@"+kind)}))');
  assert.ok(order>=0,"journal special columns must be listed before the ordinary table columns");
  for(const label of ['"@accounts":"الحسابات"','"@costCenters":"مراكز التكلفة"','"@analytics":"التحليلي"','"@invoiceNumber":"رقم الفاتورة"','"@checkNumber":"رقم الشيك"','"@documentNumber":"رقم المستند"','"@journalNumber":"رقم القيد"'])assert.ok(app.includes(label),"missing special column "+label);
  assert.match(app, /pest:journal-search-scope/);
  assert.match(app, /filterColumnSelectionKind\(state,state&&state\.filterColumnValue\)/);
  for(const attr of ["data-pest-search-cost-centers","data-pest-search-analytics","data-pest-search-invoice-number","data-pest-search-check-number","data-pest-search-document-number","data-pest-search-journal-number"])assert.ok(finance.includes(attr),"missing row search metadata "+attr);
  assert.match(app, /return Boolean\(attribute\)&&matches\(row\.getAttribute\(attribute\)\|\|"",filter\)/);
});

test("spreadsheet grid supports ascending/descending sorting, pagination, and saved column visibility", () => {
  assert.match(app, /state\.sortDirection=state\.sortDirection==="asc"\?"desc":"asc"/);
  assert.match(app, /state\.hiddenColumns\.add\(index\)/);
  assert.match(app, /state\.hiddenColumns\.delete\(index\)/);
  assert.match(app, /\[\[25,"25"\],\[50,"50"\],\[100,"100"\],\[250,"250"\],\[0/);
  assert.match(app, /localStorage\.setItem\(key,JSON\.stringify\(\{sortColumn/);
});

test("spreadsheet grid supports multi-row selection, select-visible, copy and CSV export", () => {
  assert.match(app, /state\.selected\.add\(k\)/);
  assert.match(app, /state\.visibleRows\.forEach\(row=>/);
  assert.match(app, /exportSelected\(state,"copy"\)/);
  assert.match(app, /exportSelected\(state,"csv"\)/);
  assert.match(app, /text\/csv;charset=utf-8/);
});

test("financial and CRM screens keep using real semantic tables covered by the global grid", () => {
  assert.match(finance, /h\('table'/);
  assert.match(crm, /h\(['"]table['"]/);
  assert.match(app, /<table\b/);
});

test("spreadsheet controls refresh their labels and direction when the app language changes", () => {
  assert.match(app, /window\.PEST_REFRESH_SPREADSHEET_GRID_LANGUAGE/);
  assert.match(app, /useEffect\(\(\)=>\{if\(window\.PEST_REFRESH_SPREADSHEET_GRID_LANGUAGE\)window\.PEST_REFRESH_SPREADSHEET_GRID_LANGUAGE\(\);\},\[lang\]\)/);
  assert.match(app, /bar\.setAttribute\("dir"/);
});


test("spreadsheet grid batches DOM observation and ignores its own row and control mutations", () => {
  assert.match(app, /const pendingTables=new Set\(\)/);
  assert.match(app, /const scheduleGridRefresh=table=>/);
  assert.match(app, /const isGridOnlyMutation=\(record,table\)=>/);
  assert.match(app, /state\.baseRows\.includes\(node\)/);
  assert.match(app, /if\(!newTable&&!newHeaders&&!newData\)\{ensureSelectionColumn\(state\);return;\}/);
  const selectionStart=app.indexOf("const ensureSelectionColumn=state=>{");
  const selectionEnd=app.indexOf("const getValue=",selectionStart);
  const selection=app.slice(selectionStart,selectionEnd);
  assert.match(selection, /table\.tFoot&&table\.tFoot\.rows\.length/);
  assert.match(selection, /pest-grid-select-footer-spacer/);
  assert.match(selection, /row\.insertBefore\(td,row\.firstChild\)/);
  assert.doesNotMatch(app, /activeStates\.forEach\(state=>\{if\(!state\.host\.isConnected\)activeStates\.delete\(state\);\}\);/);
});

test("spreadsheet grid removes the orphaned filter toolbar when its table host is removed", () => {
  assert.match(app, /const disposeState=state=>\{/);
  assert.match(app, /state\.toolbar\.remove\(\)/);
  assert.match(app, /states\.delete\(state\.host\)/);
  assert.match(app, /if\(state&&!state\.host\.isConnected\)disposeState\(state\)/);
  assert.match(app, /if\(!state\.host\.isConnected\)\{disposeState\(state\);return;\}/);
});

test("financial workspace loads review and journal lists only when their sections are opened", () => {
  assert.match(finance, /const initialOnly=Boolean\(options&&options\.initialOnly\)/);
  assert.match(finance, /refresh\(\{initialOnly:true\}\)/);
  assert.match(finance, /if\(tab!=='journal'\|\|!canFinance\('journal','view'\)\)return/);
  assert.match(finance, /Promise\.all\(\[api\('\?resource=documents'\),api\('\?resource=journals'\)\]\)/);
  assert.match(finance, /window\.setInterval\(sync,60000\)/);
});
