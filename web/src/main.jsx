
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CreateOrder } from './CreateOrder.jsx';
import { AdminDashboard } from './AdminDashboard.jsx';
import { RiderDashboard } from './RiderDashboard.jsx';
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
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  if (!session) {
    return (
      <main className="login-screen">
        <section className="login-brand">
          <div className="brand-content">
            <div className="brand-logo">D</div>
            <h1>Dispatch<span>IQ</span></h1>
            <p className="brand-tagline">
              Smarter deliveries.<br />
              Real-time control.
            </p>
            <p className="brand-description">
              One intelligent platform to manage orders,
              track riders and keep every delivery moving.
            </p>
            <div className="delivery-visual">
              <div className="visual-line"></div>
              <div className="visual-point">A</div>
              <div className="visual-package">📦</div>
              <div className="visual-point">B</div>
            </div>
            <div className="brand-footer">
              REAL-TIME DELIVERY MANAGEMENT
            </div>
          </div>
        </section>

        <section className="login-area">
          <div className="login-card">
            <div className="login-card-icon">↗</div>
            <p className="login-eyebrow">WELCOME BACK</p>
            <h2>Sign in to DispatchIQ</h2>
            <p className="login-subtitle">
              Enter your credentials to access your workspace.
            </p>

            <form onSubmit={signIn}>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  placeholder="name@example.com"
                  autoComplete="username"
                  required
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
              </label>

              {error && <p className="login-error" role="alert">{error}</p>}

              <button className="login-submit" disabled={pending}>
                {pending ? 'Signing in...' : 'Sign in to workspace →'}
              </button>
            </form>

            <p className="login-security">
              <span>●</span> Secure access for authorised users
            </p>
          </div>

          <p className="login-copyright">
            © 2026 DispatchIQ · Delivery Operations Platform
          </p>
        </section>
      </main>
    );
  }

  const isAdmin = session.user.role === 'admin';

  return (
    <main className="panel">
      <h1>DispatchIQ</h1>
      <p className="subtitle">Real-Time Delivery Management Console</p>

      <div className="session-bar">
        <div>
          <p>
            Signed in as <strong>{isAdmin ? 'Admin' : 'Rider'}</strong>
          </p>
          <small>{session.user.email}</small>
        </div>
        <button type="button" onClick={() => setSession(null)}>
          Sign out
        </button>
      </div>

      {isAdmin ? (
        <>
          <CreateOrder token={session.token} />
          <AdminDashboard token={session.token} />
        </>
      ) : (
        <RiderDashboard token={session.token} />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Console />);
