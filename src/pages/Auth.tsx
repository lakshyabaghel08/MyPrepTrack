import React, { useState } from 'react';
import { isCloudConfigured } from '../lib/supabase';
import { useStore } from '../store/store';
import { useToast } from '../ui/toast';

export function AuthPage() {
  const { signIn, signUp, continueLocal, db } = useStore();
  const { push } = useToast();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(true);

  const localRecords = db.tasks.length + Object.keys(db.progress).length + db.lectures.length + db.pyqs.length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    const res = mode === 'signin' ? await signIn(email.trim(), password, rememberMe) : await signUp(email.trim(), password);
    setBusy(false);
    if (res.error) setError(res.error);
    else if (res.needsConfirmation) setInfo('Check your inbox — confirm your email, then sign in.');
    else if (mode === 'signin') push('Signed in — your data is syncing', 'ok');
    else push('Account created — syncing started', 'ok');
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card card">
        <div className="auth-brand">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
          <div>
            <div className="brand-wordmark" style={{ color: 'var(--text)' }}>PrePTracK</div>
            <div className="brand-sub">UPSC CSE {db.settings.targetExamYear} · MPPSC 2026</div>
          </div>
        </div>

        <h1 style={{ fontSize: 20.5, margin: '14px 0 2px' }}>Sign in to sync</h1>
        <p className="small muted" style={{ marginBottom: 14 }}>
          Connects to your Supabase account with Row Level Security. You can also continue locally on this device at any time.
        </p>

        {!isCloudConfigured ? (
          <div className="card card-pad small" style={{ background: 'var(--warn-soft)', border: 'none', marginBottom: 12 }}>
            Cloud sync isn't configured in this build. Running in local mode.
          </div>
        ) : (
          <>
            <div className="seg" style={{ marginBottom: 14, width: '100%' }}>
              <button className={mode === 'signin' ? 'active' : ''} style={{ flex: 1 }} onClick={() => { setMode('signin'); setError(null); setInfo(null); }}>Sign in</button>
              <button className={mode === 'signup' ? 'active' : ''} style={{ flex: 1 }} onClick={() => { setMode('signup'); setError(null); setInfo(null); }}>Create account</button>
            </div>
            <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div className="field">
                <label>Email</label>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  autoFocus
                />
              </div>
              <div className="field">
                <label>Password</label>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint="done"
                />
              </div>
              {mode === 'signin' && (
                <label className="checkbox-row">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                  Remember me
                </label>
              )}
              {error && <div className="small" style={{ color: 'var(--bad)', background: 'var(--bad-soft)', padding: '8px 12px', borderRadius: 9 }}>{error}</div>}
              {info && <div className="small" style={{ color: 'var(--info)', background: 'var(--info-soft)', padding: '8px 12px', borderRadius: 9 }}>{info}</div>}
              <button className="btn primary block" disabled={busy} style={{ marginTop: 4, padding: '10px 0' }}>
                {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            </form>
          </>
        )}

        <div style={{ margin: '16px 0 4px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <hr className="divider grow" />
          <span className="tiny muted">or</span>
          <hr className="divider grow" />
        </div>
        <button className="btn block" onClick={continueLocal}>Continue on this device</button>
        {localRecords > 0 && <p className="tiny muted" style={{ marginTop: 8, textAlign: 'center' }}>{localRecords} local records found.</p>}
      </div>
    </div>
  );
}
