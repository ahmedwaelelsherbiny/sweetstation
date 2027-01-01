const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

let mod;
before(async () => { mod = await import('../scripts/keep-alive.mjs'); });

test('keep-alive reads the public config without privileged keys', () => {
  const config = mod.readConfig();
  assert.match(config.url, /^https:\/\/[a-z0-9-]+\.supabase\.co$/);
  assert.ok(config.key.length > 20);
  assert.doesNotMatch(config.key, /^sb_secret_/);
  const payload = JSON.parse(Buffer.from(config.key.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(payload.role, 'anon');
});

test('keep-alive calls the public menu RPC with the anonymous key', async () => {
  const config = mod.readConfig();
  const calls = [];
  const status = await mod.run(async (url, options) => { calls.push({ url, options }); return { ok: true, status: 200 }; }, config);
  assert.equal(status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, config.url + '/rest/v1/rpc/ss_public_menu');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.apikey, config.key);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + config.key);
  assert.equal(calls[0].options.body, '{}');
});

test('keep-alive fails on error responses and unsafe configuration', async () => {
  const config = mod.readConfig();
  await assert.rejects(() => mod.run(async () => ({ ok: false, status: 503 }), config), /503/);
  await assert.rejects(() => mod.run(async () => ({ ok: true, status: 200 }), { ...config, url: 'http://example.supabase.co' }), /Invalid Supabase URL/);
  await assert.rejects(() => mod.run(async () => ({ ok: true, status: 200 }), { ...config, key: 'sb_secret_example' }), /secret key/);
  const service = 'e30.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.abc';
  await assert.rejects(() => mod.run(async () => ({ ok: true, status: 200 }), { ...config, key: service }), /service role key/);
});

test('keep-alive workflow runs the script on a daily schedule', () => {
  const workflow = fs.readFileSync('.github/workflows/keep-alive.yml', 'utf8');
  assert.match(workflow, /schedule:/);
  assert.match(workflow, /cron: '\d+ \d+ \* \* \*'/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /node scripts\/keep-alive\.mjs/);
  assert.doesNotMatch(workflow, /service_role|sb_secret_/);
});
