import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const moduleSource = fs.readFileSync(new URL('../financial-module.js', import.meta.url), 'utf8');
const reactSource = fs.readFileSync(new URL('../node_modules/react/umd/react.development.js', import.meta.url), 'utf8');
const reactDomSource = fs.readFileSync(new URL('../node_modules/react-dom/umd/react-dom.development.js', import.meta.url), 'utf8');

test('visible dates render as dd/mm/yyyy and the raw values stay ISO', async () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <div class="app-workspace">
      <table><tbody><tr><td id="d">2026-11-20</td><td id="inline">حتى 2026-12-07</td><td id="num">1,368.00</td></tr></tbody></table>
      <input id="in" type="date" value="2026-11-20">
    </div></body></html>`, { runScripts: 'dangerously', pretendToBeVisual: true });
  for (const source of [reactSource, reactDomSource, moduleSource]) {
    const tag = dom.window.document.createElement('script');
    tag.textContent = source;
    dom.window.document.body.appendChild(tag);
  }
  const script = { };
  await new Promise(r => setTimeout(r, 250));
  const doc = dom.window.document;
  assert.equal(doc.getElementById('d').textContent, '20/11/2026', 'table date not reformatted');
  assert.equal(doc.getElementById('inline').textContent, 'حتى 07/12/2026', 'inline date not reformatted');
  assert.equal(doc.getElementById('num').textContent, '1,368.00', 'a number was reformatted');
  assert.equal(doc.getElementById('in').value, '2026-11-20', 'input value must stay ISO for the date picker');
});
