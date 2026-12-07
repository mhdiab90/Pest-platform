import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const mod = fs.readFileSync(new URL('../financial-module.js', import.meta.url), 'utf8');

test('top navigation is the default shape for users without a saved preference', () => {
  assert.ok(html.includes("return {uid,mode:'side',recent:"), 'sidebar mode is not forced for every user');
  assert.ok(html.includes("localStorage.setItem('pestNavigation:'+uid,JSON.stringify({mode:'side'"), 'stale navigation preference not overwritten');
  assert.ok(html.includes("document.body.dataset.pestNavMode=navMode"), 'nav mode body flag missing');
  assert.ok(!html.includes('.pest-fin-tabs{display:none!important}'), 'finance strip is still hidden');
  assert.ok(!html.includes('.app-nav-icon-rail.is-horizontal{display:none!important}'), 'icon rail is still hidden');
});

test('every finance screen is reachable from the top menu', () => {
  const ids = ['overview','journal','openingBalances','review','smartClosingReview','invoices','assignments','partyStatements','partnerCurrent','masters','inventory','cash','bank','tax','accountAnalysis','reports','legacyImport'];
  for (const id of ids) assert.ok(html.includes(`{id:'fin:${id}'`), 'missing finance screen ' + id);
  assert.ok(html.includes("if(String(nextTab).indexOf('fin:')===0)"), 'fin: route missing');
  assert.ok(html.includes('window.PEST_FINANCE_SET_TAB'), 'module bridge not called');
});

test('the module exposes its screens and announces the active one', () => {
  assert.ok(mod.includes('window.PEST_FINANCE_NAV=nav.map'), 'finance nav not exposed');
  assert.ok(mod.includes('window.PEST_FINANCE_SET_TAB=id=>'), 'finance set-tab bridge missing');
  assert.ok(mod.includes('pest:finance-tab'), 'finance tab announcement missing');
  assert.ok(mod.includes("className:'flex flex-wrap gap-2 pest-fin-tabs'"), 'finance strip not tagged');
});

test('recently used screens keep six entries and can be removed', () => {
  assert.ok(html.includes('.filter(Boolean).slice(0,6);'), 'recent cap not six');
  assert.ok(html.includes('removeRecentScreen=id=>'), 'remove handler missing');
  assert.ok(html.includes('app-recent-remove'), 'remove control missing');
  assert.ok(html.includes("localStorage.setItem('pestNavigation:'+uid"), 'recent not persisted per user');
});
