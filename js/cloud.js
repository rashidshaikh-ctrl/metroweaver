// Online storage for saved layouts, using Supabase's REST API.
import { https://odibugrqastrlwjmyzgw.supabase.co , sb_publishable_fTD-MtYYYt7xdEp-womBvg_lyiFPyBe } from './cloud-config.js';

export const enabled = !!(https://odibugrqastrlwjmyzgw.supabase.co && sb_publishable_fTD-MtYYYt7xdEp-womBvg_lyiFPyBe);
async function call(path, options = {}) {
  const res = await fetch(`${https://odibugrqastrlwjmyzgw.supabase.co}/rest/v1/${path}`, {
    ...options, signal: AbortSignal.timeout(8000),
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }
  });
  if (!res.ok && res.status !== 409) throw new Error(`Cloud error ${res.status}`); // 409: already uploaded
  return res;
}
export const load = async () => (await (await call('layouts?select=id,data&order=created_at.desc&limit=50')).json())
  .reverse().map(row => ({ ...row.data, id: row.id, synced: true }));
export const save = (owner, { id, synced, ...data }) => call('layouts', { method: 'POST', body: JSON.stringify({ id, owner, data }) });
export const removeMine = owner => call('rpc/delete_layouts', { method: 'POST', body: JSON.stringify({ p_owner: owner }) });
