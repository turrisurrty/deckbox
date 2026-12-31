import { useState } from 'react';
import { saveConfig } from '../supabase';

export default function Setup() {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  return (
    <main className="center">
      <form className="auth" onSubmit={(e) => { e.preventDefault(); setMessage(saveConfig(url, key)); }}>
        <h1>DeckBox setup&gt;_</h1>
        <p className="dim">Paste these two values from your Supabase project. You only do this once per computer.</p>
        <label>project URL<input required value={url} placeholder="https://abcdefgh.supabase.co" onChange={(e) => setUrl(e.target.value)} /></label>
        <label>publishable or anon key<input required value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <button type="submit">save and continue</button>
        <p className="err">{message}</p>
      </form>
    </main>
  );
}
