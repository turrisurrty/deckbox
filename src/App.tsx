import { useEffect, useState } from 'react';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { configured, supabase, type Role } from './supabase';
import Auth from './components/Auth';
import Workbench from './components/Workbench';
import AdminPanel from './components/AdminPanel';
import OwnerPanel from './components/OwnerPanel';

const NOTICES: Record<string, string> = {
  blocked: 'Your account has been blocked by a moderator.',
  revoked: 'This session was ended by a moderator.',
  removed: 'Your account has been removed by a moderator.',
  superseded: 'The owner account signed in somewhere else. This session is now closed.',
};
const HEARTBEAT_MS = 10_000;

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'editor' | 'admin' | 'owner'>('editor');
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

  // Presence: announce this signed-in client to the owner's live counter.
  useEffect(() => {
    if (!userId || !role || role === 'owner') return;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel = supabase.channel('deckbox:online', { config: { private: true, presence: { key: userId } } });
      channel.subscribe((s) => { if (s === 'SUBSCRIBED') channel!.track({ at: Date.now() }); });
    });
    return () => { cancelled = true; if (channel) supabase.removeChannel(channel); };
  }, [userId, role]);

  if (!configured) return <main className="center">Missing configuration. Copy .env.example to .env, fill it in and rebuild.</main>;
  if (notice) return (
    <main className="center">
      <div className="notice" role="alert"><h1>MODERATION NOTICE</h1><p>{notice}</p>
        <button onClick={() => setNotice(null)}>OK</button></div>
    </main>
  );
  if (!session) return <Auth />;
  if (!role) return <main className="center">{error || 'Connecting...'}</main>;

  const tabs = role === 'owner' ? (['editor', 'admin', 'owner'] as const) : role === 'admin' ? (['editor', 'admin'] as const) : (['editor'] as const);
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
      {current === 'admin' && <AdminPanel role={role} selfId={session.user.id} />}
      {current === 'owner' && <OwnerPanel />}
    </div>
  );
}
