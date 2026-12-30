import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configured = Boolean(url && key);
export const supabase = createClient(url || 'http://localhost', key || 'missing');

export type Role = 'user' | 'admin' | 'owner';
export type Profile = { id: string; email: string; role: Role; blocked: boolean; block_reason: string | null };
export type Snippet = { id: string; user_id: string; title: string; code: string; updated_at: string };
export type Session = { session_id: string; user_id: string; device: string | null; last_seen: string; revoked: boolean };
export type Activity = { id: number; actor_email: string | null; action: string; detail: string | null; code: string | null; created_at: string };
