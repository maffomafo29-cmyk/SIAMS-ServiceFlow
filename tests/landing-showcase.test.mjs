import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('3 engineering photos saved in public/', () => {
  for (const n of ['sf-coldroom.jpg', 'sf-hvac.jpg', 'sf-repair.jpg']) {
    const p = new URL('../public/' + n, import.meta.url);
    assert.ok(fs.existsSync(p), n + ' exists');
    assert.ok(fs.statSync(p).size > 40000, n + ' is a real photo (>40KB)');
  }
});

test('home hero keeps orbit pods/headline/guarantee + cold-room backdrop scrim', () => {
  assert.ok(app.includes('sfHomeHero'), 'home-only hero class');
  assert.ok(app.includes('orbitStage'), 'orbiting pods intact');
  assert.ok(app.includes('5-Minute Response Guarantee'), 'guarantee intact');
  assert.ok(css.includes("url('/sf-coldroom.jpg')"), 'coldroom backdrop');
  assert.ok(css.includes('rgba(4, 7, 15, 0.80)'), 'smoked scrim 0.80');
});

test('3-card tinted glass showcase below Quick Enquiry', () => {
  assert.ok(app.includes('Walk-In Cold Rooms'), 'cold card');
  assert.ok(app.includes('Commercial &amp; Industrial HVAC') || app.includes('Commercial & Industrial HVAC'), 'hvac card');
  assert.ok(app.includes('24/7 Emergency Repairs'), 'repair card');
  assert.ok(css.includes('blur(22px) saturate(180%)'), 'frosted liquid glass');
  assert.ok(css.includes('.sfTintCold') && css.includes('.sfTintHvac') && css.includes('.sfTintRepair'), 'three tints');
  const formEnd = app.indexOf('sfHomeHero');
  const show = app.indexOf('sfShowcase');
  const account = app.indexOf('Already have an account');
  assert.ok(show > formEnd && show < account, 'showcase sits below enquiry card, above account card');
});

test('SW bumped to v18', () => {
  assert.ok(sw.includes('v18'), 'sw v6 marker');
});
