import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/apiClient';
import {
  formatInr,
  formatShortDate,
  getTodayIstIso,
  parseRupeesInputToPaise,
  shiftIsoDate,
} from '../lib/format';
import type {
  LendingOverviewResponse,
  LoanRead,
  PersonDebtSummary,
} from '../types/api';
import { MoneyFigure } from '../components/MoneyFigure';

interface LendingViewProps {
  onDeleteLoanWithUndo: (loanId: number) => Promise<void>;
  onDataChanged: () => Promise<void>;
  refreshToken: number;
}

export function LendingView({
  onDeleteLoanWithUndo,
  onDataChanged,
  refreshToken,
}: LendingViewProps) {
  const todayIso = getTodayIstIso();
  const yesterdayIso = shiftIsoDate(todayIso, -1);

  const [data, setData] = useState<LendingOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [personName, setPersonName] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [lentDate, setLentDate] = useState<string>(todayIso);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [partialId, setPartialId] = useState<number | null>(null);
  const [partialStr, setPartialStr] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState<boolean>(false);

  async function loadLending() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getLendingOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lending records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLending();
  }, [refreshToken]);

  async function handleAddLoan(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmedName = personName.trim();
    if (!trimmedName) {
      setFormError('Enter the name of the person you lent money to.');
      return;
    }
    const paise = parseRupeesInputToPaise(amountStr);
    if (!paise) {
      setFormError('Enter a valid rupee amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      await api.createLoan({
        person_name: trimmedName,
        principal_paise: paise,
        lent_date: lentDate,
        note: note.trim(),
      });
      setAmountStr('');
      setNote('');
      await loadLending();
      await onDataChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save loan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSettleFull(loan: LoanRead) {
    setBusyKey(`loan-${loan.id}`);
    try {
      await api.repayLoan(loan.id, { settle_in_full: true });
      await loadLending();
      await onDataChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSavePartial(loan: LoanRead) {
    const paise = parseRupeesInputToPaise(partialStr);
    if (!paise) return;
    setBusyKey(`loan-${loan.id}`);
    try {
      await api.repayLoan(loan.id, { amount_paise: paise });
      setPartialId(null);
      setPartialStr('');
      await loadLending();
      await onDataChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSettleAllPerson(person: PersonDebtSummary) {
    setBusyKey(`person-${person.person_key}`);
    try {
      await api.settleAllForPerson(person.person_key);
      await loadLending();
      await onDataChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReopenLoan(loan: LoanRead) {
    setBusyKey(`reopen-${loan.id}`);
    try {
      await api.updateLoan(loan.id, { status: 'open', repaid_paise: 0 });
      await loadLending();
      await onDataChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCopyReminder(person: PersonDebtSummary) {
    const details = person.items
      .map(
        (it) =>
          `${formatInr(it.outstanding_paise)}${it.note ? ` (${it.note})` : ''} on ${formatShortDate(
            it.lent_date
          )}`
      )
      .join(', ');
    const text = `Hi ${person.person_name}, quick reminder for ${formatInr(
      person.outstanding_paise
    )} pending: ${details}.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(person.person_key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard unavailable in insecure context
    }
  }

  if (loading && !data) {
    return (
      <div className="skeleton-stack" aria-busy="true" aria-label="Loading receivables">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="state-box state-box--error" role="alert">
        <p>{error ?? 'Unable to load lending overview.'}</p>
        <button
          type="button"
          className="btn btn--ghost btn--compact"
          onClick={() => void loadLending()}
        >
          Retry loading
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="glass-panel" aria-label="Lending summary and quick entry">
        <div className="section-head-row" style={{ marginBottom: 'var(--space-md)' }}>
          <div>
            <h1 className="chart-title">People who owe you money</h1>
            <p className="section-label">
              Track whom to collect from, log partial returns, or settle tabs in one click.
            </p>
          </div>
        </div>

        <div className="ruled-tally" style={{ marginBottom: 'var(--space-lg)' }}>
          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Pending to collect</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={data.total_outstanding_paise} />
            </span>
            <span className="ruled-tally__sub num">
              Across {data.open_people_count}{' '}
              {data.open_people_count === 1 ? 'person' : 'people'}
            </span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Open unsettled items</span>
            <span className="ruled-tally__value num">{data.open_loans_count}</span>
            <span className="ruled-tally__sub">Active receivables</span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Collected back</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={data.total_collected_paise} />
            </span>
            <span className="ruled-tally__sub">Returned to you</span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Total ever lent</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={data.total_principal_lent_paise} />
            </span>
            <span className="ruled-tally__sub">Cumulative principal</span>
          </div>
        </div>

        <div className="slate-section">
          <div className="quick-log__presets">
            <span className="section-label">Record money lent:</span>
            <button
              type="button"
              className="preset-chip"
              onClick={() => setLentDate(todayIso)}
            >
              Date: Today
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => setLentDate(yesterdayIso)}
            >
              Yesterday
            </button>
          </div>

          <form className="loan-form-grid" onSubmit={(e) => void handleAddLoan(e)}>
            <div className="field">
              <label className="field__label" htmlFor="loan-person">
                Person name
              </label>
              <input
                id="loan-person"
                type="text"
                list="known-borrowers-list"
                maxLength={64}
                placeholder="e.g. Rahul, Flatmate..."
                className={`input ${formError ? 'is-error' : ''}`}
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
              />
              <datalist id="known-borrowers-list">
                {data.known_people.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="loan-amount">
                Amount lent (INR)
              </label>
              <input
                id="loan-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                placeholder="e.g. 350"
                className={`input num ${formError ? 'is-error' : ''}`}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="loan-note">
                Reason / note (optional)
              </label>
              <input
                id="loan-note"
                type="text"
                maxLength={200}
                placeholder="Dinner split, cab share, urgent UPI..."
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="loan-date">
                Date lent (IST)
              </label>
              <input
                id="loan-date"
                type="date"
                className="input num"
                value={lentDate}
                onChange={(e) => setLentDate(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className={`btn ${submitting ? 'is-loading' : ''}`}
              disabled={submitting}
            >
              {submitting ? 'Saving...' : 'Add to tab'}
            </button>
          </form>

          <div className="quick-log__footer">
            {formError ? (
              <span role="alert" style={{ color: 'var(--color-accent-2)' }}>
                {formError}
              </span>
            ) : (
              <span>
                Repayments recorded below clear owed balances without double-counting as new
                monthly income.
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="slate-section" aria-label="Open tabs by person">
        <div className="section-head-row">
          <h2 className="chart-title">Active collection list ({data.people.length})</h2>
          {data.settled_loans.length > 0 && (
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              onClick={() => setShowSettled((v) => !v)}
            >
              {showSettled
                ? 'Hide settled history'
                : `Show settled history (${data.settled_loans.length})`}
            </button>
          )}
        </div>

        {data.people.length === 0 ? (
          <div className="state-box">
            <p className="section-label">Nobody owes you money right now.</p>
            <p className="topbar__subtitle">
              Whenever you split a bill or spot someone via UPI, add them above to track
              collection.
            </p>
          </div>
        ) : (
          <div className="person-stack">
            {data.people.map((person) => (
              <article key={person.person_key} className="person-sheet">
                <div className="person-sheet__head">
                  <div>
                    <h3 className="chart-title">{person.person_name}</h3>
                    <span className="section-label num">
                      {person.open_count}{' '}
                      {person.open_count === 1 ? 'open entry' : 'open entries'}, last lent{' '}
                      {formatShortDate(person.last_lent_date)}
                    </span>
                  </div>

                  <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                    <span className="ruled-tally__value" style={{ marginRight: 'var(--space-xs)' }}>
                      <MoneyFigure paise={person.outstanding_paise} />
                    </span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--compact"
                      onClick={() => void handleCopyReminder(person)}
                    >
                      {copiedKey === person.person_key ? 'Copied reminder' : 'Copy reminder'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--compact"
                      disabled={busyKey === `person-${person.person_key}`}
                      onClick={() => void handleSettleAllPerson(person)}
                    >
                      Mark all collected
                    </button>
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="ruled-table">
                    <thead>
                      <tr>
                        <th>Date lent</th>
                        <th>Note</th>
                        <th className="align-right">Lent</th>
                        <th className="align-right">Collected</th>
                        <th className="align-right">Pending</th>
                        <th className="align-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {person.items.map((item) => {
                        const isPartialOpen = partialId === item.id;
                        const isRowBusy = busyKey === `loan-${item.id}`;
                        return (
                          <tr key={item.id}>
                            <td className="num">{formatShortDate(item.lent_date)}</td>
                            <td>
                              {item.note || <span className="section-label">—</span>}
                            </td>
                            <td className="align-right">
                              <MoneyFigure paise={item.principal_paise} />
                            </td>
                            <td className="align-right">
                              <MoneyFigure paise={item.repaid_paise} />
                            </td>
                            <td className="align-right">
                              <strong>
                                <MoneyFigure paise={item.outstanding_paise} />
                              </strong>
                            </td>
                            <td className="align-right">
                              {isPartialOpen ? (
                                <div className="repay-inline">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="1"
                                    placeholder="INR"
                                    className="input num"
                                    value={partialStr}
                                    onChange={(e) => setPartialStr(e.target.value)}
                                    aria-label="Partial amount collected"
                                  />
                                  <button
                                    type="button"
                                    className="btn btn--compact"
                                    disabled={isRowBusy}
                                    onClick={() => void handleSavePartial(item)}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn--ghost btn--compact"
                                    onClick={() => {
                                      setPartialId(null);
                                      setPartialStr('');
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="row-actions">
                                  <button
                                    type="button"
                                    className="btn btn--compact"
                                    disabled={isRowBusy}
                                    onClick={() => void handleSettleFull(item)}
                                  >
                                    Collected
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn--ghost btn--compact"
                                    disabled={isRowBusy}
                                    onClick={() => {
                                      setPartialId(item.id);
                                      setPartialStr('');
                                    }}
                                  >
                                    Partial
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn--ghost btn--compact"
                                    disabled={isRowBusy}
                                    onClick={() => void onDeleteLoanWithUndo(item.id)}
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {showSettled && data.settled_loans.length > 0 && (
        <section className="slate-section" aria-label="Settled loan history">
          <h2 className="chart-title">Settled collection history</h2>
          <div className="table-wrap">
            <table className="ruled-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Date lent</th>
                  <th>Settled on</th>
                  <th>Note</th>
                  <th className="align-right">Amount collected</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.settled_loans.map((loan) => (
                  <tr key={loan.id}>
                    <td>
                      <strong>{loan.person_name}</strong>
                    </td>
                    <td className="num">{formatShortDate(loan.lent_date)}</td>
                    <td className="num">
                      {loan.settled_date ? formatShortDate(loan.settled_date) : '—'}
                    </td>
                    <td>{loan.note || <span className="section-label">—</span>}</td>
                    <td className="align-right">
                      <MoneyFigure paise={loan.principal_paise} />
                    </td>
                    <td className="align-right">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn--ghost btn--compact"
                          disabled={busyKey === `reopen-${loan.id}`}
                          onClick={() => void handleReopenLoan(loan)}
                        >
                          Reopen
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--compact"
                          onClick={() => void onDeleteLoanWithUndo(loan.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
