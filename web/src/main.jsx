import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CreateOrder } from './CreateOrder.jsx';
import './style.css';

function Console() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function signIn(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSession(result);
    } catch (failure) {
      setError(failure instanceof SyntaxError ? 'The API returned an unexpected response.' : failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="panel">
      <h1>Delivery Management Console</h1>
      {session ? (
        <>
          <p>Signed in as <strong>{session.user.role === 'admin' ? 'Admin' : 'Rider'}</strong></p>
          <p>{session.user.email}</p>
          {session.user.role === 'admin' && <CreateOrder token={session.token} />}
          <button type="button" onClick={() => setSession(null)}>Sign out</button>
        </>
      ) : (
        <form onSubmit={signIn}>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          {error && <p role="alert">{error}</p>}
          <button disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
        </form>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Console />);
