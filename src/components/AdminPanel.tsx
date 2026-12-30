import { useCallback, useEffect, useState } from 'react';
import { supabase, type Profile, type Role, type Session, type Snippet } from '../supabase';

export default function AdminPanel({ role, selfId }: { role: Role; selfId: string }) {
  const [users, setUsers] = useState<Profile[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [open, setOpen] = useState<Snippet | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [u, s, c] = await Promise.all([
      supabase.from('profiles').select('*').order('email'),
      supabase.from('app_sessions').select('*').eq('revoked', false).order('last_seen', { ascending: false }).limit(200),
      supabase.from('snippets').select('*').order('updated_at', { ascending: false }).limit(200),
    ]);
    setUsers(u.data ?? []);
    setSessions(s.data ?? []);
    setSnippets(c.data ?? []);
  }, []);
  useEffect(() => { load(); const t = window.setInterval(load, 10_000); return () => window.clearInterval(t); }, [load]);

  async function act(question: string, request: PromiseLike<{ error: { message: string } | null }>) {
    if (!confirm(question)) return;
    const { error } = await request;
    setError(error?.message ?? '');
    load();
  }
  // Supabase builders are lazy: nothing is sent unless the confirm above passes.
  const email = (id: string) => users.find((u) => u.id === id)?.email ?? id;
  const canModerate = (u?: Profile) => !!u && u.id !== selfId && u.role !== 'owner' && (role === 'owner' || u.role === 'user');

  return (
    <div className="panel">
      <p className="err">{error}</p>
      <h2>Users</h2>
      <input placeholder="block reason (shown to the user)" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      <table><tbody>
        {users.map((u) => (
          <tr key={u.id}>
            <td>{u.email}</td><td>{u.role}</td><td className="err">{u.blocked ? 'BLOCKED' : ''}</td>
            <td>
              {role === 'owner' && u.role !== 'owner' && (
                <button onClick={() => act(`${u.role === 'admin' ? 'Remove admin rights from' : 'Make admin:'} ${u.email}?`, supabase.rpc('set_admin', { target: u.id, p_admin: u.role !== 'admin' }))}>
                  {u.role === 'admin' ? 'revoke admin' : 'make admin'}
                </button>
              )}
              {canModerate(u) && <>
                <button onClick={() => act(`${u.blocked ? 'Unblock' : 'Block'} ${u.email}?`, supabase.rpc('set_blocked', { target: u.id, p_blocked: !u.blocked, p_reason: reason || null }))}>{u.blocked ? 'unblock' : 'block'}</button>
                <button onClick={() => act(`Permanently remove ${u.email} and their saved code?`, supabase.rpc('remove_user', { target: u.id }))}>remove</button>
              </>}
            </td>
          </tr>
        ))}
      </tbody></table>

      <h2>Sessions</h2>
      <table><tbody>
        {sessions.map((s) => (
          <tr key={s.session_id}>
            <td>{email(s.user_id)}</td><td className="dim clip">{s.device}</td><td>{new Date(s.last_seen).toLocaleString('en-GB')}</td>
            <td>{canModerate(users.find((u) => u.id === s.user_id)) &&
              <button onClick={() => act(`End this session of ${email(s.user_id)}?`, supabase.rpc('remove_session', { target_session: s.session_id }))}>end session</button>}</td>
          </tr>
        ))}
      </tbody></table>

      <h2>Saved snippets</h2>
      <table><tbody>
        {snippets.map((c) => (
          <tr key={c.id}>
            <td>{email(c.user_id)}</td><td>{c.title}</td><td>{new Date(c.updated_at).toLocaleString('en-GB')}</td>
            <td>
              <button onClick={() => setOpen(c)}>view</button>
              {(role === 'owner' || users.find((u) => u.id === c.user_id)?.role !== 'owner') &&
                <button onClick={() => act(`Delete ${c.title} by ${email(c.user_id)}?`, supabase.from('snippets').delete().eq('id', c.id))}>delete</button>}
            </td>
          </tr>
        ))}
      </tbody></table>
      {open && <><h2>{open.title} <button onClick={() => setOpen(null)}>close</button></h2><pre className="console">{open.code}</pre></>}
    </div>
  );
}
