import { useState, type FormEvent } from 'react';
import { resetConfig, supabase } from '../supabase';

export default function Auth() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(mode: 'in' | 'up', e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setMessage('');
    const creds = { email, password };
    const { data, error } = mode === 'in' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    if (error) setMessage(error.message);
    else if (!data.session) setMessage('Check your email to confirm the account, then sign in.');
    setBusy(false);
  }

  return (
    <main className="center">
      <form className="auth" onSubmit={(e) => submit('in', e)}>
        <h1>DeckBox&gt;_</h1>
        <label>email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>password<input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <div className="row">
          <button type="submit" disabled={busy}>sign in</button>
          <button type="button" disabled={busy || !email || password.length < 8} onClick={() => submit('up')}>create account</button>
        </div>
        <p className="dim">Code you run or save is recorded in the server's database. Saved code is also visible to admins.</p>
        <p className="err">{message}</p>
        <button type="button" onClick={resetConfig}>change server settings</button>
      </form>
    </main>
  );
}
