import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const moduleSource = fs.readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const shell = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("data lines, table headers and titles follow the active theme", () => {
  assert.match(shell, /--data-line:color-mix\(in srgb,var\(--brand\)/);
  assert.match(shell, /--thead-bg:color-mix\(in srgb,var\(--brand\)/);
  assert.match(shell, /--thead-fg:color-mix\(in srgb,var\(--brand\)/);
  assert.match(shell, /--panel-title:color-mix\(in srgb,var\(--brand\)/);
  assert.match(shell, /\.pest-finance-workspace table thead th\{background:var\(--thead-bg\)!important;color:var\(--thead-fg\)!important/);
  assert.match(shell, /\.pest-finance-workspace table tbody td\{border-color:var\(--data-line\)!important/);
  assert.match(shell, /\[data-pest-export-actions\] span\.block\.font-bold\{color:var\(--panel-title\)!important/);
});

test("the invoices tab opens on a register with a summary band and status pills", () => {
  assert.match(moduleSource, /if\(tab==='invoices'\)content=h\('div',\{className:'space-y-4'\},invoiceRegisterPanel\(\),renderInvoices\(\)\);/);
  assert.match(moduleSource, /const invoiceRegisterPanel=\(\)=>\{/);
  assert.match(moduleSource, /المرتجعات \(إشعارات دائنة\)/);
  assert.match(moduleSource, /مرتجع — إشعار دائن/);
});

test("a credited invoice shows its reduced open amount in the register", () => {
  assert.match(moduleSource, /const manualAllocated=isReturn\?0:manualAllocatedForInvoice\(doc\.id\),remaining=isReturn\?0:Math\.max\(0,total-paid-n\(doc\.creditedTotal\|\|0\)-manualAllocated\);/);
});

test("the reports tab carries one reconciliation strip at the top", () => {
  assert.match(moduleSource, /const reportsReconciliationStrip=\(\)=>\{/);
  assert.match(moduleSource, /reportsReconciliationStrip\(\),h\('div',\{className:'rounded-2xl border bg-slate-50/);
  assert.match(moduleSource, /'data-pest-reconciliation':'true'/);
  assert.match(moduleSource, /رصيد حساب العملاء 1210/);
});

test("the sales register reads the page filter bar instead of repeating it", () => {
  assert.match(moduleSource, /الفترة: '\+period\.from\+' إلى '\+period\.to\+' — تُضبط من شريط الفلاتر أعلى الصفحة\.'/);
});

test("report tables take their period from the page filter bar only", () => {
  const hideDateFilterCalls = moduleSource.split("hideDateFilter:true").length - 1;
  assert.ok(hideDateFilterCalls >= 3, "register, credit notes and aging tables hide their own date inputs");
  assert.match(moduleSource, /الفترة: '\+period\.from\+' إلى '\+period\.to\+' — تُضبط من شريط الفلاتر أعلى الصفحة\.'/);
});

test("the finance tab strip follows the active theme", () => {
  assert.match(shell, /\.bg-blue-600,\.bg-blue-700\{background-color:var\(--brand\)!important\}/);
  assert.match(shell, /\.border-blue-700\{border-color:var\(--brand\)!important\}/);
});
