import assert from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiSource = () => readFileSync(path.join(ROOT, 'api/index.ts'), 'utf8');
const appSource = () => readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

describe('Push subscriptions diagnostics + renewal', () => {
  it('admin-only GET /api/push/subscriptions lists device metadata without secrets', async () => {
    const src = apiSource();
    assert.ok(src.includes("subPath === '/subscriptions'"), 'subscriptions route must exist');
    assert.ok(src.includes("authUser.role !== 'admin'"), 'route must be admin-only');
    assert.ok(src.includes('sf_push_subscriptions'), 'route must read sf_push_subscriptions');
    assert.ok(src.includes('LEFT JOIN sf_users'), 'route must resolve subscription owners');
    assert.ok(src.includes('endpointTail'), 'route must return only endpoint host + tail, not the full endpoint');
  });

  it('client drops stale-key subscriptions and renews with auth from the page', async () => {
    const src = appSource();
    assert.ok(src.includes('Stale-key guard'), 'subscribePush must guard against old VAPID keys');
    assert.ok(src.includes('applicationServerKey'), 'guard must compare applicationServerKey');
    assert.ok(src.includes('pushsubscriptionchange'), 'page must handle subscription renewal');
    assert.ok(src.includes("__sfPushRenewalBound"), 'renewal listener must be bound once');
  });
});
