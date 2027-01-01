// Daily keep-alive for the free Supabase project.
// Sends one lightweight public RPC call so the project keeps database activity
// and is not paused for inactivity. Uses only the public anonymous key that is
// already shipped to every visitor; no privileged key is ever read or required.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function readConfig(file = 'supabase-config.js') {
  const source = fs.readFileSync(file, 'utf8');
  const url = source.match(/supabaseUrl:\s*'([^']+)'/);
  const key = source.match(/supabaseAnonKey:\s*'([^']+)'/);
  if (!url || !key) throw new Error('Missing Supabase configuration');
  return { url: url[1], key: key[1] };
}

function assertPublicConfig({ url, key }) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw new Error('Invalid Supabase URL');
  if (key.startsWith('sb_secret_')) throw new Error('Refusing to use a secret key');
  if (key.split('.').length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (payload.role === 'service_role') throw new Error('Refusing to use a service role key');
    } catch (error) {
      if (error.message === 'Refusing to use a service role key') throw error;
    }
  }
}

export async function run(fetchImpl = fetch, config = readConfig()) {
  assertPublicConfig(config);
  const response = await fetchImpl(config.url + '/rest/v1/rpc/ss_public_menu', {
    method: 'POST',
    headers: { apikey: config.key, Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
    body: '{}'
  });
  if (!response.ok) throw new Error('Keep-alive request failed with status ' + response.status);
  return response.status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run()
    .then(status => console.log('Keep-alive request succeeded (' + status + ')'))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
