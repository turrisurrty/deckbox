import { createClient } from '@supabase/supabase-js';

const stored = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const STORE = 'deckbox.config';
function saved(): { url?: string; key?: string } {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '{}'); } catch { return {}; }
}
// Build-time values win; otherwise the values entered on the first-run setup screen.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || saved().url;
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || saved().key;
export const configured = Boolean(url && key);
export const supabase = createClient(url || 'http://localhost', key || 'missing');

function isSecretKey(k: string) {
  if (k.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; }
  catch { return false; }
}

/** Returns an error message, or saves the settings and restarts the UI. */
export function saveConfig(rawUrl: string, rawKey: string): string {
  const u = rawUrl.trim().match(/^https:\/\/[a-z0-9-]+\.supabase\.co/i)?.[0];
  const k = rawKey.trim();
  if (!u) return 'The URL must look like https://abcdefgh.supabase.co';
  if (isSecretKey(k)) return 'That is a SECRET key. Use the publishable (or anon) key.';
  if (k.length < 20) return 'That key looks too short.';
  localStorage.setItem(STORE, JSON.stringify({ url: u, key: k }));
  location.reload();
  return '';
}

export function resetConfig() {
  localStorage.removeItem(STORE);
  location.reload();
}

export type Role = 'user' | 'admin';
export type Profile = { id: string; email: string; role: Role; blocked: boolean; block_reason: string | null };
export type Snippet = { id: string; user_id: string; title: string; code: string; updated_at: string };
export type Session = { session_id: string; user_id: string; device: string | null; last_seen: string; revoked: boolean };
