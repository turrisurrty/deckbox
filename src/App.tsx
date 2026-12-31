import { useEffect, useState } from 'react';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { configured, supabase, type Role } from './supabase';
import Setup from './components/Setup';
import Auth from './components/Auth';
import Workbench from './components/Workbench';
import AdminPanel from './components/AdminPanel';

const NOTICES: Record<string, string> = {
  blocked: 'Your account has been blocked by a moderator.',
  revoked: 'This session was ended by a moderator.',
  removed: 'Your account has been removed by a moderator.',
};
const HEARTBEAT_MS = 10_000;

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'editor' | 'admin'>('editor');
  const userId = session?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Heartbeat: reports this session, reads the current role, enforces moderation.
  useEffect(() => {
    if (!userId) { setRole(null); setTab('editor'); return; }
    let alive = true;
    const beat = async () => {
      const { data, error } = await supabase.rpc('heartbeat', { p_device: navigator.userAgent });
      if (!alive) return;
      if (error) { setError(error.message); return; }
      setError('');
      if (data.status === 'ok') { setRole(data.role); return; }
      alive = false;
      setNotice(NOTICES[data.status] + (data.reason ? ` Reason: ${data.reason}` : ''));
      await supabase.auth.signOut({ scope: 'local' });
    };
    beat();
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    return () => { alive = false; window.clearInterval(timer); };
  }, [userId]);

  if (!configured) return <Setup />;
  if (notice) return (
    <main className="center">
      <div className="notice" role="alert"><h1>MODERATION NOTICE</h1><p>{notice}</p>
        <button onClick={() => setNotice(null)}>OK</button></div>
    </main>
  );
  if (!session) return <Auth />;
  if (!role) return <main className="center">{error || 'Connecting...'}</main>;

  const tabs = role === 'admin' ? (['editor', 'admin'] as const) : (['editor'] as const);
  const current = (tabs as readonly string[]).includes(tab) ? tab : 'editor';

  return (
    <div className="app">
      <header>
        <strong>DeckBox&gt;_</strong>
        {tabs.map((t) => <button key={t} className={t === current ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
        <span className="spacer" />
        {error && <span className="err">offline: {error}</span>}
        <span>{session.user.email} [{role}]</span>
        <button onClick={() => supabase.auth.signOut({ scope: 'local' })}>sign out</button>
      </header>
      {/* The editor stays mounted so code and output survive tab switches. */}
      <div className="page" hidden={current !== 'editor'}><Workbench userId={session.user.id} /></div>
      {current === 'admin' && <AdminPanel />}
    </div>
  );
}
