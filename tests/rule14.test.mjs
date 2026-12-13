import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
const root = process.cwd();
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok', name); };

test('Rule 14: SF WhatsAppIcon component + used on Send via WhatsApp', () => {
  const w = read('src/components/WhatsAppIcon.tsx');
  assert.ok(w.includes('M17.472 14.382'), 'authentic glyph');
  const a = read('src/App.tsx');
  assert.ok(a.includes('sendInvoiceWhatsApp(invoiceEditor, invItems)') && a.includes('<WhatsAppIcon size={16}'), 'button uses icon');
  assert.ok(a.includes("from './components/WhatsAppIcon'"), 'imported');
});
console.log('rule14 tests:', passed, 'passed');
