import type {
  AdditionalIncomeCreate,
  AppTab,
  DashboardResponse,
  SettingsRead,
  TransactionCreate,
  TransactionUpdate,
} from '../types/api';
import { formatBpsPercent, formatInr, formatShortDate } from '../lib/format';
import { DailyStripChart } from '../components/DailyStripChart';
import { LedgerTable } from '../components/LedgerTable';
import { MoneyFigure } from '../components/MoneyFigure';
import { PoolSplitBar } from '../components/PoolSplitBar';
import { QuickLogBar } from '../components/QuickLogBar';

interface OverviewViewProps {
  dashboard: DashboardResponse | null;
  settings: SettingsRead | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreateTx: (payload: TransactionCreate) => Promise<void>;
  onCreateIncome: (payload: AdditionalIncomeCreate) => Promise<void>;
  onDeleteIncome: (id: number) => Promise<void>;
  onUpdateTx: (id: number, payload: TransactionUpdate) => Promise<void>;
  onDeleteTx: (id: number) => Promise<void>;
  onNavigateTab: (tab: AppTab) => void;
  onLoadSampleData: () => Promise<void>;
}

export function OverviewView({
  dashboard,
  settings,
  loading,
  error,
  onRetry,
  onCreateTx,
  onCreateIncome,
  onDeleteIncome,
  onUpdateTx,
  onDeleteTx,
  onNavigateTab,
  onLoadSampleData,
}: OverviewViewProps) {
  if (loading && !dashboard) {
    return (
      <div className="skeleton-stack" aria-busy="true" aria-label="Loading dashboard">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  if (error || !dashboard || !settings) {
    return (
      <div className="state-box state-box--error" role="alert">
        <p>{error ?? 'Unable to load dashboard state.'}</p>
        <button type="button" className="btn btn--ghost btn--compact" onClick={onRetry}>
          Retry dashboard
        </button>
      </div>
    );
  }

  const {
    cycle,
    today,
    daily_strip,
    category_breakdown,
    recent_transactions,
    recent_incomes,
    open_loans_paise,
    open_loans_people_count,
  } = dashboard;

  let paceBadgeLabel = 'Within daily pace';
  let paceBadgeOpen = false;
  if (today.is_pool_exhausted) {
    paceBadgeLabel = 'Food & travel cap exhausted';
    paceBadgeOpen = true;
  } else if (today.is_over_today_allowance) {
    paceBadgeLabel = 'Over today allowance';
    paceBadgeOpen = true;
  }

  const isWeeklyMode = cycle.budget_mode === 'weekly_carry_forward';
  const carrySign = today.carry_in_paise >= 0 ? '+' : '−';

  return (
    <>
      <section className="glass-panel" aria-label="Daily rolling allowance">
        <div className="allowance-strip">
          <div className="allowance-primary">
            <span className="section-label">
              {isWeeklyMode && today.week_index
                ? `Remaining to spend today (Week ${today.week_index} of 4 · Day ${today.week_day_index} of ${today.week_total_days}, ${cycle.label})`
                : `Remaining to spend today (Day ${today.day_index} of ${cycle.calendar_days}, ${cycle.label})`}
            </span>

            <div className="statement-row">
              <MoneyFigure
                paise={today.remaining_today_paise}
                statement
                alwaysShowPaise
                className="statement-figure"
              />
              <span className={`signal-tag ${paceBadgeOpen ? 'signal-tag--open' : ''}`}>
                {paceBadgeLabel}
              </span>
            </div>

            <p className="section-label">
              {isWeeklyMode ? (
                <>
                  Base {formatInr(today.base_daily_paise, true)} {carrySign}{' '}
                  {formatInr(Math.abs(today.carry_in_paise), true)} carry-in ={' '}
                  {formatInr(today.effective_allowance_paise, true)} available today;{' '}
                  {formatInr(today.spent_today_paise, true)} spent on food & travel today.
                </>
              ) : (
                <>
                  Started today with {formatInr(today.effective_allowance_paise, true)} capacity
                  ({formatInr(cycle.base_daily_allowance_paise)} base pace adjusted for prior days
                  and added income); {formatInr(today.spent_today_paise, true)} spent on food &
                  travel today.
                </>
              )}
            </p>
          </div>

          <div className="allowance-secondary">
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-row__label">Today starting allowance</span>
                <MoneyFigure paise={today.effective_allowance_paise} alwaysShowPaise />
              </div>

              {isWeeklyMode && today.week_index && today.week_budget_paise !== null && (
                <div className="kv-row">
                  <span className="kv-row__label">
                    Week {today.week_index} budget left
                  </span>
                  <span className="num">
                    <MoneyFigure paise={today.week_remaining_paise ?? 0} />{' '}
                    <span className="topbar__subtitle">
                      / {formatInr(today.week_budget_paise)}
                    </span>
                  </span>
                </div>
              )}

              {cycle.total_additional_income_paise > 0 && (
                <div className="kv-row">
                  <span className="kv-row__label">Additional income this cycle</span>
                  <MoneyFigure
                    paise={cycle.total_additional_income_paise}
                    showPlusSign
                  />
                </div>
              )}

              <div className="kv-row">
                <span className="kv-row__label">Food & travel spent today</span>
                <MoneyFigure paise={today.spent_today_paise} />
              </div>

              <div className="kv-row">
                <span className="kv-row__label">
                  {today.days_after_today > 0
                    ? 'Tomorrow projected allowance'
                    : 'Projected end-of-cycle surplus'}
                </span>
                <span>
                  <MoneyFigure paise={today.tomorrow_allowance_paise} alwaysShowPaise />{' '}
                  {today.days_after_today > 0 && (
                    <span className="topbar__subtitle num">
                      ({today.tomorrow_delta_paise >= 0 ? '+' : ''}
                      {formatInr(today.tomorrow_delta_paise, true)})
                    </span>
                  )}
                </span>
              </div>

              {open_loans_paise > 0 ? (
                <div className="kv-row">
                  <span className="kv-row__label">Pending from friends</span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--compact"
                    onClick={() => onNavigateTab('lending')}
                  >
                    <MoneyFigure paise={open_loans_paise} /> ({open_loans_people_count})
                  </button>
                </div>
              ) : (
                <div className="kv-row">
                  <span className="kv-row__label">Remaining days in cycle</span>
                  <span className="num">
                    {today.remaining_days_including_today}d (incl. today)
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="slate-section" style={{ marginTop: 'var(--space-lg)' }}>
          <QuickLogBar
            settings={settings}
            cycle={cycle}
            todayPulse={today}
            onSubmitExpense={onCreateTx}
            onSubmitIncome={onCreateIncome}
          />
        </div>
      </section>

      <DailyStripChart cycle={cycle} dailyStrip={daily_strip} />

      <section className="slate-section">
        <PoolSplitBar cycle={cycle} />
      </section>

      {recent_incomes.length > 0 && (
        <section className="slate-section" aria-label="Additional income in cycle">
          <div className="section-head-row">
            <h2 className="chart-title">
              Additional income added in {cycle.label}
            </h2>
            <span className="section-label num">
              +{formatInr(cycle.total_additional_income_paise)} total added
            </span>
          </div>
          <div className="table-wrap">
            <table className="ruled-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Added to</th>
                  <th>Source</th>
                  <th>Note</th>
                  <th className="align-right">Amount</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {recent_incomes.map((inc) => (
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

      <div className="two-col-layout">
        <section className="slate-section" aria-label="Recent entries">
          <div className="section-head-row">
            <h2 className="chart-title">Recent transactions</h2>
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              onClick={() => onNavigateTab('ledger')}
            >
              Open full ledger ({cycle.transaction_count})
            </button>
          </div>

          <LedgerTable
            transactions={recent_transactions}
            settings={settings}
            loading={false}
            error={null}
            emptyMessage="No expenses logged in this cycle yet."
            onRetry={onRetry}
            onUpdate={onUpdateTx}
            onDelete={onDeleteTx}
          />
        </section>

        <aside className="bone-well" aria-label="Cycle category breakdown">
          <div>
            <h2 className="chart-title" style={{ color: 'var(--color-well-ink)' }}>
              Category sheet ({cycle.label})
            </h2>
            <p className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
              Share of total monthly spending across both envelopes
            </p>
          </div>

          <div className="bone-well__card">
            {category_breakdown.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                <p className="muted-text" style={{ fontSize: 'var(--text-sm)' }}>
                  Your ledger is clean for {cycle.label}. Log expenses or additional income
                  above, or track friends who owe you money in the Lending tab.
                </p>
                <div className="row-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn--compact"
                    onClick={() => onNavigateTab('lending')}
                  >
                    Open lending tab
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--compact"
                    style={{ color: 'var(--color-well-ink)', borderColor: 'var(--color-well-rule)' }}
                    onClick={() => void onLoadSampleData()}
                  >
                    Preview sample data
                  </button>
                </div>
              </div>
            ) : (
              <div className="kv-list">
                {category_breakdown.map((item) => (
                  <div
                    key={`${item.pool}-${item.category}`}
                    className="kv-row"
                    style={{ borderColor: 'var(--color-well-rule)' }}
                  >
                    <div>
                      <span style={{ fontWeight: 500 }}>{item.category}</span>{' '}
                      <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                        ({item.count})
                      </span>
                    </div>
                    <div className="num">
                      <strong>{formatInr(item.amount_paise)}</strong>{' '}
                      <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                        {formatBpsPercent(item.share_bps)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
