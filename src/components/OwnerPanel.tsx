import { useEffect, useState } from 'react';
import { supabase, type Activity } from '../supabase';

export default function OwnerPanel() {
  const [feed, setFeed] = useState<Activity[]>([]);
  const [online, setOnline] = useState<number | null>(null);
  const [status, setStatus] = useState('connecting');

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const channels: ReturnType<typeof supabase.channel>[] = [];
    const add = (rows: Activity[]) => setFeed((old) =>
      [...new Map([...old, ...rows].map((r) => [r.id, r])).values()].sort((a, b) => b.id - a.id).slice(0, 300));

    supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      const presence = supabase.channel('deckbox:online', { config: { private: true } });
      // Count only presence keys that also have a recent server-side heartbeat,
      // so a client cannot inflate the number by inventing keys.
      const count = async () => {
        const since = new Date(Date.now() - 45_000).toISOString();
        const { data } = await supabase.from('app_sessions').select('user_id').eq('revoked', false).gte('last_seen', since);
        const beating = new Set((data ?? []).map((r) => r.user_id));
        if (!cancelled) setOnline(Object.keys(presence.presenceState()).filter((k) => beating.has(k)).length);
      };
      presence.on('presence', { event: 'sync' }, count).subscribe();
      timer = window.setInterval(count, 10_000);

      const changes = supabase.channel('owner-feed')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log' }, (p) => add([p.new as Activity]))
        .subscribe(async (s) => {
          setStatus(s === 'SUBSCRIBED' ? 'live' : s.toLowerCase());
          if (s !== 'SUBSCRIBED') return;
          const { data } = await supabase.from('activity_log').select('*').order('id', { ascending: false }).limit(100);
          add(data ?? []);
        });
      channels.push(presence, changes);
    });

    return () => { cancelled = true; window.clearInterval(timer); channels.forEach((c) => supabase.removeChannel(c)); };
  }, []);

  return (
    <div className="panel">
      <h2>Active users now: {online ?? '...'} <span className="dim">(excluding you) · feed: {status}</span></h2>
      {feed.map((a) => (
        <div key={a.id} className="event">
          <span className="dim">{new Date(a.created_at).toLocaleString('en-GB')}</span> {a.actor_email} <b>{a.action}</b> {a.detail}
          {a.code && <details><summary>code</summary><pre className="console">{a.code}</pre></details>}
        </div>
      ))}
    </div>
  );
}
