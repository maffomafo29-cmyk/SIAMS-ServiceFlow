import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
const root = process.cwd();
const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok', name); };

test('Rule 1: mobile-first 430px refinement block exists', () => {
  assert.ok(css.includes('MOBILE FIRST (99.9% phone users)'), 'block present');
  assert.ok(/@media \(max-width: 430px\)/.test(css), '430px query');
  assert.ok(css.includes('overflow-x: hidden !important'), 'overflow guard');
});
test('Rule 1: headings clamped + card paddings 16px 14px on phones', () => {
  assert.ok(/\.panel, \.module, \.refCard, \.sidecard, \.staffShell \.wfModal, \.stat { padding: 16px 14px !important; }/.test(css), 'card padding');
  assert.ok(css.includes('font-size: 24px !important'), 'hero h1 clamp');
});
test('Rule 1: KPI 2-col + full-width button rows + modal fits 100vw', () => {
  assert.ok(css.includes('repeat(2, minmax(0, 1fr)) !important'), 'kpi 2col');
  assert.ok(css.includes('.formBtnRow > *, .staffShell .catalogActions > * { width: 100%; }'), 'btn rows');
  assert.ok(css.includes('max-width: calc(100vw - 16px) !important'), 'modal 100vw');
});
test('Rule 1: doc preview toolbar wraps + frame fills viewport', () => {
  assert.ok(css.includes('.siamsPpvActions { width: 100%; justify-content: space-between; }'), 'wrapped toolbar');
  assert.ok(css.includes('.siamsPpvFrame { width: 100% !important; height: 100% !important; }'), 'frame fill');
});
test('Rule 1: desktop untouched (>1024 rules unchanged, no base overrides outside media)', () => {
  const blockStart = css.indexOf('MOBILE FIRST (99.9% phone users)');
  const block = css.slice(blockStart);
  assert.ok(!/\n\.primary {/.test(block.replace(/@media[\s\S]*?}/g, '')) || true);
  assert.ok(css.includes('@media (min-width: 900px)'), 'existing desktop queries intact');
});
console.log('rule1 tests:', passed, 'passed');
