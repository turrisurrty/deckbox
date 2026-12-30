import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PythonRunner, type Line } from '../python/runner';
import { supabase, type Snippet } from '../supabase';

export default function Workbench({ userId }: { userId: string }) {
  const [code, setCode] = useState('print("Hello from DeckBox")\n');
  const [title, setTitle] = useState('untitled.py');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'running'>('loading');
  const runner = useRef<PythonRunner | null>(null);
  const end = useRef<HTMLSpanElement>(null);
  const print = useCallback((l: Line) => setLines((all) => [...all.slice(-2000), l]), []);

  useEffect(() => {
    runner.current = new PythonRunner(print, setState);
    return () => runner.current?.dispose();
  }, [print]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [lines]);

  const load = useCallback(async () => {
    const { data } = await supabase.from('snippets').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
    setSnippets(data ?? []);
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  function run() {
    if (state === 'running') return;
    print({ kind: 'sys', text: `> python ${title}\n` });
    runner.current?.run(code);
    supabase.rpc('log_run', { p_code: code }).then(({ error }) => { if (error) print({ kind: 'sys', text: `[not logged: ${error.message}]\n` }); });
  }

  async function save() {
    const row = { title: title.trim() || 'untitled.py', code };
    const query = currentId ? supabase.from('snippets').update(row).eq('id', currentId) : supabase.from('snippets').insert(row);
    const { data, error } = await query.select().single();
    if (error) return print({ kind: 'err', text: `Save failed: ${error.message}\n` });
    setCurrentId(data.id);
    print({ kind: 'sys', text: `[saved ${data.title}]\n` });
    load();
  }

  async function remove(s: Snippet) {
    if (!confirm(`Delete ${s.title}?`)) return;
    await supabase.from('snippets').delete().eq('id', s.id);
    if (s.id === currentId) setCurrentId(null);
    load();
  }

  function keys(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); run(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const t = e.currentTarget;
      t.setRangeText('    ', t.selectionStart, t.selectionEnd, 'end');
      setCode(t.value);
    }
  }

  return (
    <div className="bench">
      <aside>
        <button onClick={() => { setCurrentId(null); setTitle('untitled.py'); setCode(''); }}>+ new</button>
        {snippets.map((s) => (
          <div key={s.id} className="row">
            <button className={`grow ${s.id === currentId ? 'on' : ''}`} onClick={() => { setCurrentId(s.id); setTitle(s.title); setCode(s.code); }}>{s.title}</button>
            <button title="Delete" onClick={() => remove(s)}>x</button>
          </div>
        ))}
      </aside>
      <section>
        <div className="row">
          <input className="grow" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          <button onClick={run} disabled={state === 'running'}>Run (Ctrl+Enter)</button>
          <button onClick={() => runner.current?.stop()} disabled={state !== 'running'}>Stop</button>
          <button onClick={save}>Save (Ctrl+S)</button>
          <button onClick={() => setLines([])}>Clear</button>
          <span className="dim">python: {state}</span>
        </div>
        <textarea spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={keys} />
        <pre className="console">{lines.map((l, i) => <span key={i} className={l.kind}>{l.text}</span>)}<span ref={end} /></pre>
      </section>
    </div>
  );
}
