import { useEffect, useState } from 'react';
import { api } from '../lib/apiClient';
import { formatBpsPercent, formatInr } from '../lib/format';
import type { HistoryResponse } from '../types/api';
import { HistoryChart } from '../components/HistoryChart';
import { MoneyFigure } from '../components/MoneyFigure';

interface HistoryViewProps {
  onInspectMonth: (monthKey: string) => void;
  onDataChanged: () => Promise<void>;
  refreshToken: number;
}

export function HistoryView({
  onInspectMonth,
  onDataChanged,
  refreshToken,
}: HistoryViewProps) {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [confirmDeleteMonth, setConfirmDeleteMonth] = useState<string | null>(null);

  async function loadHistory() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHistory();
      setHistory(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load monthly history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, [refreshToken]);

  async function handleStartNextCycle() {
    setBusyAction(true);
    try {
      const next = await api.startNextCycle();
      await onDataChanged();
      await loadHistory();
      onInspectMonth(next.month_key);
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePurgeMonth(monthKey: string, transactionsOnly: boolean) {
    setBusyAction(true);
    try {
      await api.deleteCycle(monthKey, transactionsOnly);
      setConfirmDeleteMonth(null);
      await onDataChanged();
      await loadHistory();
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleSample(load: boolean) {
    setBusyAction(true);
    try {
      if (load) {
        await api.loadSampleData();
      } else {
        await api.clearSampleData();
      }
      await onDataChanged();
      await loadHistory();
    } finally {
      setBusyAction(false);
    }
  }

  if (loading && !history) {
    return (
      <div className="skeleton-stack" aria-busy="true">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  if (error || !history) {
    return (
      <div className="state-box state-box--error" role="alert">
        <p>{error ?? 'Unable to load history.'}</p>
        <button
          type="button"
          className="btn btn--ghost btn--compact"
          onClick={() => void loadHistory()}
        >
          Retry history
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="glass-panel" aria-label="Cumulative multi-month summary">
        <div className="section-head-row" style={{ marginBottom: 'var(--space-md)' }}>
          <div>
            <h1 className="chart-title">Multi-month spending & savings</h1>
            <p className="section-label">
              Across {history.cycles.length}{' '}
              {history.cycles.length === 1 ? 'billing cycle' : 'billing cycles'}
            </p>
          </div>

          <div className="row-actions">
            {history.has_sample_data ? (
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                disabled={busyAction}
                onClick={() => void handleToggleSample(false)}
              >
                Remove sample entries
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                disabled={busyAction}
                onClick={() => void handleToggleSample(true)}
              >
                Load 3-month sample history
              </button>
            )}

            <button
              type="button"
              className="btn btn--compact"
              disabled={busyAction}
              onClick={() => void handleStartNextCycle()}
            >
              Close active month & open next cycle
            </button>
          </div>
        </div>

        <div className="ruled-tally">
          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Cumulative net pool</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={history.all_time_net_pool_paise} />
            </span>
            <span className="ruled-tally__sub num">
              {history.all_time_additional_income_paise > 0
                ? `Includes +${formatInr(history.all_time_additional_income_paise)} extra income`
                : 'All tracked months'}
            </span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Cumulative total spent</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={history.all_time_spent_paise} />
            </span>
            <span className="ruled-tally__sub">Food, travel & others</span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Cumulative net saved</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={history.all_time_saved_paise} />
            </span>
            <span className="ruled-tally__sub num">
              Includes {formatInr(history.all_time_food_travel_saved_paise)} food/travel surplus
            </span>
          </div>

          <div className="ruled-tally__item">
            <span className="ruled-tally__label">Average saved per month</span>
            <span className="ruled-tally__value">
              <MoneyFigure paise={history.average_monthly_saved_paise} />
            </span>
            <span className="ruled-tally__sub">Net monthly retention</span>
          </div>
        </div>
      </section>

      <section className="slate-section">
        <HistoryChart cycles={history.cycles} />
      </section>

      <section className="slate-section" aria-label="Monthly archive ledger">
        <h2 className="chart-title">Monthly cycle archive</h2>
        <div className="table-wrap">
          <table className="ruled-table">
            <thead>
              <tr>
                <th>Cycle</th>
                <th>Status</th>
                <th className="align-right">Food & travel</th>
                <th className="align-right">Others pool</th>
                <th className="align-right">Total spent</th>
                <th className="align-right">Net saved</th>
                <th className="align-right">Saved %</th>
                <th className="align-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {history.cycles.map((c) => {
                const isConfirming = confirmDeleteMonth === c.month_key;
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.label}</strong>{' '}
                      {c.total_additional_income_paise > 0 && (
                        <span className="topbar__subtitle num">
                          (+{formatInr(c.total_additional_income_paise)} added)
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className={`signal-tag ${
                          c.status === 'closed' ? 'signal-tag--open' : ''
                        }`}
                      >
                        {c.status === 'active' ? 'Active' : 'Closed'}
                      </span>
                    </td>
                    <td className="align-right num">
                      {formatInr(c.food_travel_spent_paise)} /{' '}
                      <span className="topbar__subtitle">
                        {formatInr(c.food_travel_budget_paise)}
                      </span>
                    </td>
                    <td className="align-right num">
                      {formatInr(c.general_spent_paise)} /{' '}
                      <span className="topbar__subtitle">
                        {formatInr(c.general_budget_paise)}
                      </span>
                    </td>
                    <td className="align-right">
                      <MoneyFigure paise={c.total_spent_paise} />
                    </td>
                    <td className="align-right">
                      <MoneyFigure paise={c.net_saved_paise} />
                    </td>
                    <td className="align-right num">
                      {formatBpsPercent(c.savings_rate_bps)}
                    </td>
                    <td className="align-right">
                      {isConfirming ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--compact is-error"
                            disabled={busyAction}
                            onClick={() => void handlePurgeMonth(c.month_key, false)}
                          >
                            Delete cycle
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--compact"
                            disabled={busyAction}
                            onClick={() => void handlePurgeMonth(c.month_key, true)}
                          >
                            Clear records only
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--compact"
                            onClick={() => setConfirmDeleteMonth(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--ghost btn--compact"
                            onClick={() => onInspectMonth(c.month_key)}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--compact"
                            onClick={() => setConfirmDeleteMonth(c.month_key)}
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
      </section>
    </>
  );
}
