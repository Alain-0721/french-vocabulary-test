export function apiUrl(path) {
  if (!/^\/api\//.test(path)) throw Error('无效的接口地址。');
  const configured = Boolean(import.meta.env?.VITE_SITE_URL && import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY);
  const nativeBuild = import.meta.env?.VITE_NATIVE_APP === 'true' && import.meta.env?.MODE !== 'franlumi-android';
  return nativeBuild && configured
    ? new URL(path, import.meta.env.VITE_SITE_URL).href
    : path;
}

export async function apiFetch(path, options = {}) {
  const configured = Boolean(import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY);
  if (!configured) return fetch(path, options);
  const {supabaseClient} = await import('./supabase-client.js');
  const {data, error} = await supabaseClient().auth.getSession();
  if (error) throw error;
  const headers = new Headers(options.headers);
  if (data.session?.access_token) headers.set('Authorization', 'Bearer ' + data.session.access_token);
  return fetch(apiUrl(path), {...options, credentials: 'omit', headers});
}
