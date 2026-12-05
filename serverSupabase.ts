import {createClient, type SupabaseClient} from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function isSafeSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function readSupabaseCredentials(): {url: string; key: string} {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  return {url, key};
}

function isServerSecretKey(key: string): boolean {
  return Boolean(key) && !key.startsWith('sb_publishable_');
}

export function isSupabaseConfigured(): boolean {
  const {url, key} = readSupabaseCredentials();
  return Boolean(url && isServerSecretKey(key) && isSafeSupabaseUrl(url));
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const {url, key} = readSupabaseCredentials();
  if (!url || !isServerSecretKey(key) || !isSafeSupabaseUrl(url)) {
    return null;
  }
  const signature = `${url}|${key.length}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }
  cachedSignature = signature;
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return cachedClient;
}

export async function checkSupabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  schemaReady: boolean;
}> {
  const client = getSupabaseAdmin();
  if (!client) {
    return {configured: false, connected: false, schemaReady: false};
  }
  try {
    const [membersRes, vaultsRes, ussdRes] = await Promise.all([
      client.from('financial_members').select('*', {head: true, count: 'exact'}),
      client.from('survivor_vaults').select('*', {head: true, count: 'exact'}),
      client.from('ussd_sessions').select('*', {head: true, count: 'exact'}),
    ]);
    const schemaReady = !membersRes.error && !vaultsRes.error && !ussdRes.error;
    return {
      configured: true,
      connected: true,
      schemaReady,
    };
  } catch {
    return {configured: true, connected: false, schemaReady: false};
  }
}
