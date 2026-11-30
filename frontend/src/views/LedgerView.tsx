import { useEffect, useState } from 'react';
import { api } from '../lib/apiClient';
import { formatInr, formatShortDate } from '../lib/format';
import type {
  AdditionalIncomeCreate,
  AdditionalIncomeRead,
  DashboardResponse,
  SettingsRead,
  TransactionCreate,
  TransactionRead,
  TransactionUpdate,
} from '../types/api';
import { LedgerTable } from '../components/LedgerTable';
import { MoneyFigure } from '../components/MoneyFigure';
import { QuickLogBar } from '../components/QuickLogBar';

interface LedgerViewProps {
  selectedMonth: string;
  dashboard: DashboardResponse | null;
  settings: SettingsRead | null;
  poolFilter: string;
  categoryFilter: string;
  searchQuery: string;
  onChangeFilters: (next: {
    pool?: string;
    category?: string;
    q?: string;
  }) => void;
  onCreateTx: (payload: TransactionCreate) => Promise<void>;
  onCreateIncome: (payload: AdditionalIncomeCreate) => Promise<void>;
  onDeleteIncome: (id: number) => Promise<void>;
  onUpdateTx: (id: number, payload: TransactionUpdate) => Promise<void>;
  onDeleteTx: (id: number) => Promise<void>;
  refreshToken: number;
}

export function LedgerView({
  selectedMonth,
  dashboard,
  settings,
  poolFilter,
  categoryFilter,
  searchQuery,
  onChangeFilters,
  onCreateTx,
  onCreateIncome,
  onDeleteIncome,
  onUpdateTx,
  onDeleteTx,
  refreshToken,
}: LedgerViewProps) {
  const [rows, setRows] = useState<TransactionRead[]>([]);
  const [incomes, setIncomes] = useState<AdditionalIncomeRead[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [scopeAllMonths, setScopeAllMonths] = useState<boolean>(false);

  async function fetchLedger() {
    setLoading(true);
    setError(null);
    try {
      const targetMonth = scopeAllMonths ? 'all' : selectedMonth;
      const [txData, incData] = await Promise.all([
        api.listTransactions({
          month: targetMonth,
          pool: poolFilter || undefined,
          category: categoryFilter || undefined,
          q: searchQuery || undefined,
        }),
        api.listIncomes({
          month: targetMonth,
          pool: poolFilter || undefined,
        }),
      ]);
      setRows(txData);
      setIncomes(incData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ledger.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchLedger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, poolFilter, categoryFilter, searchQuery, scopeAllMonths, refreshToken]);

  if (!settings || !dashboard) {
    return (
      <div className="skeleton-stack" aria-busy="true">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  const allCategories = [
    ...settings.food_travel_categories,
    ...settings.general_categories,
  ];
  const filteredTotalPaise = rows.reduce((sum, r) => sum + r.amount_paise, 0);
  const filteredIncomePaise = incomes.reduce((sum, i) => sum + i.amount_paise, 0);

  return (
    <>
      <section className="glass-panel" aria-label="Quick add in ledger">
        <QuickLogBar
          settings={settings}
          cycle={dashboard.cycle}
          todayPulse={dashboard.today}
          onSubmitExpense={onCreateTx}
          onSubmitIncome={onCreateIncome}
        />
      </section>

      {incomes.length > 0 && (
        <section className="slate-section" aria-label="Additional income ledger">
          <div className="section-head-row">
            <div>
              <h2 className="chart-title">Additional income entries</h2>
              <p className="section-label num">
                {incomes.length} {incomes.length === 1 ? 'addition' : 'additions'} totaling +
                {formatInr(filteredIncomePaise, true)}
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="ruled-table">
              <thead>
                <tr>
                  <th>Received date</th>
                  <th>Added to</th>
                  <th>Source</th>
                  <th>Note</th>
                  <th className="align-right">Amount</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {incomes.map((inc) => (
                  <tr key={inc.id}>
                    <td className="num">{formatShortDate(inc.received_date)}</td>
                    <td>
                      <span
                        className={`signal-tag ${
                          inc.pool === 'general' ? 'signal-tag--open' : ''
                        }`}
                      >
                        {inc.pool === 'food_travel' ? 'Food & travel' : 'Others'}
                      </span>
                    </td>
                    <td>{inc.source}</td>
                    <td>{inc.note || <span className="section-label">—</span>}</td>
                    <td className="align-right">
                      <MoneyFigure paise={inc.amount_paise} showPlusSign />
                    </td>
                    <td className="align-right">
                      <button
                        type="button"
                        className="btn btn--ghost btn--compact"
                        onClick={() => void onDeleteIncome(inc.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="slate-section" aria-label="Filtered transaction ledger">
        <div className="section-head-row">
          <div>
            <h1 className="chart-title">
              {scopeAllMonths ? 'All months expenses' : `${dashboard.cycle.label} expenses`}
            </h1>
            <p className="section-label num">
              Showing {rows.length} {rows.length === 1 ? 'expense' : 'expenses'} totaling{' '}
              {formatInr(filteredTotalPaise, true)}
            </p>
          </div>

          <div className="filter-bar">
            <div className="field">
              <label className="field__label" htmlFor="filter-pool">
                Envelope
              </label>
              <select
                id="filter-pool"
                className="select"
                value={poolFilter}
                onChange={(e) => onChangeFilters({ pool: e.target.value })}
              >
                <option value="">All envelopes</option>
                <option value="food_travel">Food & travel</option>
                <option value="general">Others / General</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="filter-cat">
                Category
              </label>
              <select
                id="filter-cat"
                className="select"
                value={categoryFilter}
                onChange={(e) => onChangeFilters({ category: e.target.value })}
              >
                <option value="">All categories</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="filter-q">
                Search note or category
              </label>
              <input
                id="filter-q"
                type="search"
                placeholder="Filter entries..."
                className="input"
                value={searchQuery}
                onChange={(e) => onChangeFilters({ q: e.target.value })}
              />
            </div>

            <button
              type="button"
              className="btn btn--ghost btn--compact"
              onClick={() => setScopeAllMonths((v) => !v)}
            >
              {scopeAllMonths ? 'Current cycle only' : 'Show all months'}
            </button>
          </div>
        </div>

        <LedgerTable
          transactions={rows}
          settings={settings}
          loading={loading}
          error={error}
          emptyMessage="No expenses match the current filter."
          onRetry={() => void fetchLedger()}
          onUpdate={onUpdateTx}
          onDelete={onDeleteTx}
        />
      </section>
    </>
  );
}
