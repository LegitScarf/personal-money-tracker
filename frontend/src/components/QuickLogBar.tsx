import { useState, type FormEvent } from 'react';
import type {
  CycleSummary,
  PoolType,
  SettingsRead,
  TodayPulse,
  TransactionCreate,
} from '../types/api';
import {
  formatInr,
  getTodayIstIso,
  parseRupeesInputToPaise,
  shiftIsoDate,
} from '../lib/format';

interface QuickLogBarProps {
  settings: SettingsRead;
  cycle: CycleSummary;
  todayPulse: TodayPulse;
  onSubmitExpense: (payload: TransactionCreate) => Promise<void>;
}

export function QuickLogBar({
  settings,
  cycle,
  todayPulse,
  onSubmitExpense,
}: QuickLogBarProps) {
  const todayIso = getTodayIstIso();
  const yesterdayIso = shiftIsoDate(todayIso, -1);

  const [pool, setPool] = useState<PoolType>('food_travel');
  const [category, setCategory] = useState<string>(
    settings.food_travel_categories[0] ?? 'Meals'
  );
  const [amountStr, setAmountStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [spentDate, setSpentDate] = useState<string>(
    todayIso >= cycle.start_date && todayIso <= cycle.end_date
      ? todayIso
      : cycle.end_date
  );
  const [assignNextCycle, setAssignNextCycle] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const categories =
    pool === 'food_travel'
      ? settings.food_travel_categories
      : settings.general_categories;

  function handlePoolChange(nextPool: PoolType) {
    setPool(nextPool);
    const nextCats =
      nextPool === 'food_travel'
        ? settings.food_travel_categories
        : settings.general_categories;
    if (!nextCats.includes(category)) {
      setCategory(nextCats[0] ?? 'Other');
    }
  }

  const draftPaise = parseRupeesInputToPaise(amountStr) ?? 0;

  // Live tomorrow projection when entering a Food & Travel spend in the current cycle
  let liveProjectionText: string | null = null;
  if (
    pool === 'food_travel' &&
    draftPaise > 0 &&
    !assignNextCycle &&
    todayPulse.days_after_today > 0
  ) {
    const currentSpentThroughToday = cycle.food_travel_spent_paise;
    const remBudgetAfterDraft =
      cycle.food_travel_budget_paise - (currentSpentThroughToday + draftPaise);
    const remDaysTomorrow = Math.max(
      1,
      cycle.nominal_days - todayPulse.day_index
    );
    const rawProjected =
      remBudgetAfterDraft > 0
        ? Math.round(remBudgetAfterDraft / remDaysTomorrow)
        : 0;
    const cappedProjected =
      cycle.daily_cap_paise && rawProjected > cycle.daily_cap_paise
        ? cycle.daily_cap_paise
        : rawProjected;
    const delta = cappedProjected - todayPulse.effective_allowance_paise;
    const deltaSign = delta >= 0 ? '+' : '';
    liveProjectionText = `With ₹${amountStr} logged, tomorrow's allowance becomes ${formatInr(
      cappedProjected,
      true
    )} (${deltaSign}${formatInr(delta, true)} vs today).`;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const paise = parseRupeesInputToPaise(amountStr);
    if (!paise) {
      setErrorMsg('Enter a valid rupee amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitExpense({
        pool,
        category,
        amount_paise: paise,
        spent_date: spentDate,
        note: note.trim(),
        assign_to_next_cycle: assignNextCycle,
      });
      setAmountStr('');
      setNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePresetClick(preset: {
    label: string;
    amount_paise: number;
    category: string;
    pool: PoolType;
  }) {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onSubmitExpense({
        pool: preset.pool,
        category: preset.category,
        amount_paise: preset.amount_paise,
        spent_date: spentDate,
        note: preset.label,
        assign_to_next_cycle: assignNextCycle,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save preset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="quick-log" aria-label="Record an expense">
      <div className="quick-log__presets">
        <span className="section-label">One-tap log:</span>
        {settings.quick_presets.map((p) => (
          <button
            key={`${p.label}-${p.amount_paise}`}
            type="button"
            className="preset-chip"
            disabled={submitting}
            onClick={() => void handlePresetClick(p)}
          >
            <span>{p.label}</span>
            <span className="num">{formatInr(p.amount_paise)}</span>
          </button>
        ))}

        <button
          type="button"
          className="preset-chip"
          onClick={() => setSpentDate(todayIso)}
        >
          Date: Today
        </button>
        <button
          type="button"
          className="preset-chip"
          onClick={() => setSpentDate(yesterdayIso)}
        >
          Yesterday
        </button>
      </div>

      <form className="quick-log__form" onSubmit={(e) => void handleSubmit(e)}>
        <div className="field">
          <label className="field__label" htmlFor="ql-amount">
            Amount (INR)
          </label>
          <input
            id="ql-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.5"
            placeholder="e.g. 25"
            className={`input num ${errorMsg ? 'is-error' : ''}`}
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-pool">
            Envelope
          </label>
          <select
            id="ql-pool"
            className="select"
            value={pool}
            onChange={(e) => handlePoolChange(e.target.value as PoolType)}
          >
            <option value="food_travel">Food & travel (₹3k)</option>
            <option value="general">General pool (₹7k)</option>
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-category">
            Category
          </label>
          <select
            id="ql-category"
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-note">
            Note (optional)
          </label>
          <input
            id="ql-note"
            type="text"
            maxLength={200}
            placeholder="Darshini, Namma Metro, auto..."
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-date">
            Spent date (IST)
          </label>
          <input
            id="ql-date"
            type="date"
            className="input num"
            value={spentDate}
            onChange={(e) => setSpentDate(e.target.value)}
          />
        </div>

        <button
          type="submit"
          className={`btn ${submitting ? 'is-loading' : ''}`}
          disabled={submitting}
        >
          {submitting ? 'Saving...' : 'Add spend'}
        </button>
      </form>

      <div className="quick-log__footer">
        <div>
          {errorMsg ? (
            <span role="alert">{errorMsg}</span>
          ) : liveProjectionText ? (
            <span className="num">{liveProjectionText}</span>
          ) : (
            <span>
              Unspent daily allowance rolls forward automatically across remaining days.
            </span>
          )}
        </div>

        {todayPulse.is_near_cycle_end && (
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={assignNextCycle}
              onChange={(e) => setAssignNextCycle(e.target.checked)}
            />
            <span>
              Salary credited early? Count toward next cycle ({todayPulse.next_month_key})
            </span>
          </label>
        )}
      </div>
    </section>
  );
}
