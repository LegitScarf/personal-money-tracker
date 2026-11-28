import { useState, type FormEvent } from 'react';
import { api } from '../lib/apiClient';

interface LockScreenProps {
  onUnlocked: () => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const [passcode, setPasscode] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!passcode.trim()) {
      setError('Enter your access passcode.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.unlockLedger(passcode.trim());
      setPasscode('');
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passcode.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="lock-shell">
      <section className="glass-panel lock-card" aria-label="Unlock personal ledger">
        <div className="allowance-primary">
          <h1 className="chart-title">Salary Ledger</h1>
          <p className="section-label">
            Personal monthly ledger is protected. Enter your access passcode to continue.
          </p>
        </div>

        <form className="lock-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="field__label" htmlFor="ledger-passcode">
              Access passcode
            </label>
            <input
              id="ledger-passcode"
              type="password"
              autoComplete="current-password"
              autoFocus
              placeholder="Enter passcode"
              className={`input ${error ? 'is-error' : ''}`}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="lock-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            className={`btn ${submitting ? 'is-loading' : ''}`}
            disabled={submitting}
          >
            {submitting ? 'Verifying...' : 'Unlock ledger'}
          </button>
        </form>
      </section>
    </main>
  );
}
