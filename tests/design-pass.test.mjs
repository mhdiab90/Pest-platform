import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const mod = fs.readFileSync(new URL('../financial-module.js', import.meta.url), 'utf8');

test('design pass defines a readable type scale for the workspace', () => {
  assert.ok(html.includes('Design pass: readable type scale'), 'design pass block missing');
  assert.ok(html.includes('.app-workspace .text-xs{font-size:.8rem!important'), 'text-xs scale missing');
  assert.ok(html.includes('.app-workspace table{font-size:.893rem!important'), 'table type scale missing');
  assert.ok(html.includes('.app-workspace th,.app-workspace td{padding:10px 9px!important}'), 'row padding missing');
  assert.ok(html.includes('font-variant-numeric:tabular-nums!important'), 'tabular figures missing');
  assert.ok(html.includes('--zebra-row:color-mix(in srgb,var(--brand) 7%,#fff)'), 'themed zebra rows missing');
});

test('design pass lifts the low-contrast tokens', () => {
  assert.ok(html.includes('--ink-faint:#5b6b7f'), 'faint ink token missing');
  assert.ok(html.includes('--ink-muted:#526174'), 'muted ink token missing');
  assert.ok(html.includes('.text-slate-400,.pest-finance-workspace .text-slate-400{color:var(--ink-faint)!important}'), 'slate-400 override missing');
  assert.ok(html.includes('--data-line:color-mix(in srgb,var(--brand) 32%,#9fb0c4)'), 'stronger data line missing');
  assert.ok(html.includes('color:#92400e!important'), 'amber ink override missing');
});

test('collapsible section headers use an svg chevron instead of a unicode glyph', () => {
  assert.ok(!mod.includes("collapsed?'⌄':'⌃'"), 'unicode chevron still present');
  assert.ok(mod.includes("'M6 9l6 6 6-6'"), 'svg chevron path missing');
  assert.ok(mod.includes("rotate(-90deg)"), 'chevron rotation state missing');
});
