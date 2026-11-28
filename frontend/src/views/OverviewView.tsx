import type {
  AppTab,
  DashboardResponse,
  SettingsRead,
  TransactionCreate,
  TransactionUpdate,
} from '../types/api';
import { formatBpsPercent, formatInr } from '../lib/format';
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

  const { cycle, today, daily_strip, category_breakdown, recent_transactions } = dashboard;

  let paceBadgeLabel = 'Within daily pace';
  let paceBadgeOpen = false;
  if (today.is_pool_exhausted) {
    paceBadgeLabel = '₹3,000 cap exhausted';
    paceBadgeOpen = true;
  } else if (today.is_over_today_allowance) {
    paceBadgeLabel = 'Over today allowance';
    paceBadgeOpen = true;
  }

  return (
    <>
      {/* Signature Dusk Smoked-Glass Panel: Today's Rolling Allowance + Inline Quick-Log */}
      <section className="glass-panel" aria-label="Daily rolling allowance">
        <div className="allowance-strip">
          <div className="allowance-primary">
            <span className="section-label">
              Remaining to spend today (Day {today.day_index} of {cycle.calendar_days},{' '}
              {cycle.label})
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
              Started today with {formatInr(today.effective_allowance_paise, true)} capacity
              ({formatInr(cycle.base_daily_allowance_paise)} base pace adjusted for prior days);{' '}
              {formatInr(today.spent_today_paise, true)} spent on food & travel today.
            </p>
          </div>

          <div className="allowance-secondary">
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-row__label">Today starting allowance</span>
                <MoneyFigure paise={today.effective_allowance_paise} alwaysShowPaise />
              </div>

              {today.locked_surplus_daily_paise > 0 && (
                <div className="kv-row">
                  <span className="kv-row__label">Uncapped rolling rate</span>
                  <MoneyFigure paise={today.raw_allowance_paise} alwaysShowPaise />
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

              <div className="kv-row">
                <span className="kv-row__label">Remaining days in cycle</span>
                <span className="num">
                  {today.remaining_days_including_today}d (incl. today)
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="slate-section" style={{ marginTop: 'var(--space-lg)' }}>
          <QuickLogBar
            settings={settings}
            cycle={cycle}
            todayPulse={today}
            onSubmitExpense={onCreateTx}
          />
        </div>
      </section>

      {/* 30-day bar strip + Dusk's ruled 4-figure tally */}
      <DailyStripChart cycle={cycle} dailyStrip={daily_strip} />

      {/* Stacked horizontal bar for the INR 10,000 monthly pool */}
      <section className="slate-section">
        <PoolSplitBar cycle={cycle} />
      </section>

      {/* Bottom Split: Recent Ledger Rows + Dusk Bone Well Category Summary */}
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

        {/* Dusk Bone Well: light high-contrast sheet for category tally */}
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
                  Your ledger is clean for {cycle.label}. Log your first expense above, or
                  preview the tracker with reversible 3-month sample entries.
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn--compact"
                    onClick={() => void onLoadSampleData()}
                  >
                    Load 3-month sample ledger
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
