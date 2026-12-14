import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('sf-hero-ac.png is the sole landing background image', () => {
  const p = new URL('../public/sf-hero-ac.png', import.meta.url);
  assert.ok(fs.existsSync(p), 'sf-hero-ac.png exists in public/');
  assert.ok(fs.statSync(p).size > 40000, 'sf-hero-ac.png is a real photo (>40KB)');
  // old generated showcase images must be gone
  for (const n of ['sf-coldroom.jpg', 'sf-hvac.jpg', 'sf-repair.jpg']) {
    assert.ok(!fs.existsSync(new URL('../public/' + n, import.meta.url)), n + ' removed');
  }
});

test('home hero keeps orbit pods/headline/guarantee + sf-hero-ac backdrop scrim', () => {
  assert.ok(app.includes('sfHomeHero'), 'home-only hero class');
  assert.ok(app.includes('orbitStage'), 'orbiting pods intact');
  assert.ok(app.includes('5-Minute Response Guarantee'), 'guarantee intact');
  assert.ok(css.includes("url('/sf-hero-ac.png')"), 'sf-hero-ac backdrop');
  assert.ok(css.includes('rgba(4, 7, 15, 0.68)'), 'smoked scrim 0.68');
  assert.ok(!css.includes("url('/sf-coldroom.jpg')"), 'coldroom backdrop removed');
});

test('foreground blocks wrapped in siams-glow-card with glowing logo', () => {
  assert.ok(app.includes('className="siams-glow-card"'), 'glow-card wrapper present');
  assert.ok(app.match(/siams-glow-card/g) && app.match(/siams-glow-card/g).length >= 2, 'hero + enquiry cards wrapped');
  assert.ok(css.includes('.siams-glow-card'), 'glow-card CSS rule');
  assert.ok(css.includes("url('/siams-logo.png')"), 'glowing SIAMS logo');
  assert.ok(css.includes('blur(34px)'), 'logo blur 34px');
  assert.ok(css.includes('opacity: 0.32'), 'logo opacity 0.32');
  assert.ok(!app.includes('sfShowcase'), 'inline showcase boxes removed');
});

test('SW bumped to v7 with sf-hero-ac.png', () => {
  assert.ok(sw.includes('v7'), 'sw v7 marker');
  assert.ok(sw.includes('/sf-hero-ac.png'), 'hero-ac precached');
  assert.ok(!sw.includes('/sf-coldroom.jpg'), 'old images not precached');
});
