import { useEffect, useState, type FormEvent } from 'react';
import type {
  AdditionalIncomeCreate,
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
  onSubmitIncome: (payload: AdditionalIncomeCreate) => Promise<void>;
}

function defaultDateForCycle(todayIso: string, cycle: CycleSummary): string {
  if (todayIso >= cycle.start_date && todayIso <= cycle.end_date) {
    return todayIso;
  }
  if (todayIso < cycle.start_date) {
    return cycle.start_date;
  }
  return cycle.end_date;
}

export function QuickLogBar({
  settings,
  cycle,
  todayPulse,
  onSubmitExpense,
  onSubmitIncome,
}: QuickLogBarProps) {
  const todayIso = getTodayIstIso();
  const yesterdayIso = shiftIsoDate(todayIso, -1);

  const [mode, setMode] = useState<'expense' | 'income'>('expense');
  const [pool, setPool] = useState<PoolType>('food_travel');
  const [category, setCategory] = useState<string>(
    settings.food_travel_categories[0] ?? 'Meals'
  );
  const [incomeSource, setIncomeSource] = useState<string>(
    settings.income_sources?.[0] ?? 'Reimbursement'
  );
  const [amountStr, setAmountStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>(
    defaultDateForCycle(todayIso, cycle)
  );
  const [assignNextCycle, setAssignNextCycle] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setEntryDate(defaultDateForCycle(todayIso, cycle));
  }, [cycle.id, cycle.start_date, cycle.end_date, todayIso]);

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

  const isWeeklyMode = cycle.budget_mode === 'weekly_carry_forward';
  const draftPaise = parseRupeesInputToPaise(amountStr) ?? 0;

  let liveProjectionText: string | null = null;
  if (mode === 'expense') {
    if (
      pool === 'food_travel' &&
      draftPaise > 0 &&
      !assignNextCycle &&
      todayPulse.days_after_today > 0
    ) {
      let rawProjected: number;
      if (isWeeklyMode) {
        const projectedCarryOut = todayPulse.remaining_today_paise - draftPaise;
        rawProjected = Math.max(0, todayPulse.next_day_base_paise + projectedCarryOut);
      } else {
        const currentSpentThroughToday = cycle.food_travel_spent_paise;
        const remBudgetAfterDraft =
          cycle.food_travel_budget_paise - (currentSpentThroughToday + draftPaise);
        const remDaysTomorrow = Math.max(
          1,
          cycle.nominal_days - todayPulse.day_index
        );
        rawProjected =
          remBudgetAfterDraft > 0
            ? Math.round(remBudgetAfterDraft / remDaysTomorrow)
            : 0;
      }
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
  } else if (draftPaise > 0) {
    if (pool === 'food_travel') {
      if (isWeeklyMode) {
        liveProjectionText = `Adding ${formatInr(
          draftPaise
        )} to Food & travel adds +${formatInr(
          draftPaise,
          true
        )} directly to today's carry-forward balance (new monthly cap ${formatInr(
          cycle.food_travel_budget_paise + draftPaise
        )}).`;
      } else {
        const remDays = Math.max(1, todayPulse.remaining_days_including_today);
        const dailyBoost = Math.round(draftPaise / remDays);
        liveProjectionText = `Adding ${formatInr(
          draftPaise
        )} to Food & travel boosts daily allowance by +${formatInr(
          dailyBoost,
          true
        )}/day across ${remDays}d (new cap ${formatInr(
          cycle.food_travel_budget_paise + draftPaise
        )}).`;
      }
    } else {
      liveProjectionText = `Adding ${formatInr(
        draftPaise
      )} to Others / General raises General capacity to ${formatInr(
        cycle.general_budget_paise + draftPaise
      )} (monthly pool ${formatInr(cycle.net_pool_paise + draftPaise)}).`;
    }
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
      const inCurrentCycleBounds =
        !assignNextCycle &&
        entryDate >= cycle.start_date &&
        entryDate <= cycle.end_date;

      if (mode === 'expense') {
        await onSubmitExpense({
          pool,
          category,
          amount_paise: paise,
          spent_date: entryDate,
          note: note.trim(),
          cycle_id: inCurrentCycleBounds ? cycle.id : undefined,
          assign_to_next_cycle: assignNextCycle,
        });
      } else {
        await onSubmitIncome({
          pool,
          source: incomeSource,
          amount_paise: paise,
          received_date: entryDate,
          note: note.trim(),
          cycle_id: inCurrentCycleBounds ? cycle.id : undefined,
          assign_to_next_cycle: assignNextCycle,
        });
      }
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
      const inCurrentCycleBounds =
        !assignNextCycle &&
        entryDate >= cycle.start_date &&
        entryDate <= cycle.end_date;
      await onSubmitExpense({
        pool: preset.pool,
        category: preset.category,
        amount_paise: preset.amount_paise,
        spent_date: entryDate,
        note: preset.label,
        cycle_id: inCurrentCycleBounds ? cycle.id : undefined,
        assign_to_next_cycle: assignNextCycle,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save preset.');
    } finally {
      setSubmitting(false);
    }
  }

  const incomeSources = settings.income_sources?.length
    ? settings.income_sources
    : ['Reimbursement', 'Bonus', 'Cashback', 'Gift', 'Freelance', 'Other income'];

  return (
    <section
      className="quick-log"
      aria-label={mode === 'expense' ? 'Record an expense' : 'Add monthly income'}
    >
      <div className="mode-bar">
        <div className="mode-tabs" role="tablist" aria-label="Entry mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'expense'}
            className={`tab-link ${mode === 'expense' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('expense');
              setErrorMsg(null);
            }}
          >
            Log expense
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'income'}
            className={`tab-link ${mode === 'income' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('income');
              setErrorMsg(null);
            }}
          >
            Add additional income
          </button>
        </div>

        <div className="quick-log__presets">
          {mode === 'expense' &&
            settings.quick_presets.map((p) => (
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
            onClick={() => setEntryDate(defaultDateForCycle(todayIso, cycle))}
          >
            Date: Today
          </button>
          <button
            type="button"
            className="preset-chip"
            onClick={() => setEntryDate(yesterdayIso)}
          >
            Yesterday
          </button>
        </div>
      </div>

      <form className="quick-log__form" onSubmit={(e) => void handleSubmit(e)}>
        <div className="field">
          <label className="field__label" htmlFor="ql-amount">
            {mode === 'expense' ? 'Amount (INR)' : 'Income amount (INR)'}
          </label>
          <input
            id="ql-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.5"
            placeholder={mode === 'expense' ? 'e.g. 25' : 'e.g. 500'}
            className={`input num ${errorMsg ? 'is-error' : ''}`}
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-pool">
            {mode === 'expense' ? 'Envelope' : 'Add into category'}
          </label>
          <select
            id="ql-pool"
            className="select"
            value={pool}
            onChange={(e) => handlePoolChange(e.target.value as PoolType)}
          >
            <option value="food_travel">Food & travel</option>
            <option value="general">Others / General pool</option>
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-category">
            {mode === 'expense' ? 'Category' : 'Income source'}
          </label>
          {mode === 'expense' ? (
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
          ) : (
            <select
              id="ql-category"
              className="select"
              value={incomeSource}
              onChange={(e) => setIncomeSource(e.target.value)}
            >
              {incomeSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-note">
            Note (optional)
          </label>
          <input
            id="ql-note"
            type="text"
            maxLength={200}
            placeholder={
              mode === 'expense'
                ? 'Darshini, Namma Metro, auto...'
                : 'Cashback, travel reimbursement, bonus...'
            }
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="ql-date">
            {mode === 'expense' ? 'Spent date (IST)' : 'Received date (IST)'}
          </label>
          <input
            id="ql-date"
            type="date"
            className="input num"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
          />
        </div>

        <button
          type="submit"
          className={`btn ${submitting ? 'is-loading' : ''}`}
          disabled={submitting}
        >
          {submitting
            ? 'Saving...'
            : mode === 'expense'
              ? 'Add spend'
              : 'Add income'}
        </button>
      </form>

      <div className="quick-log__footer">
        <div>
          {errorMsg ? (
            <span role="alert">{errorMsg}</span>
          ) : liveProjectionText ? (
            <span className="num">{liveProjectionText}</span>
          ) : mode === 'expense' ? (
            <span>
              {isWeeklyMode
                ? 'Unspent daily balance carries directly into tomorrow’s budget (continuous across 4 balanced weeks).'
                : 'Unspent daily allowance rolls forward automatically across remaining days.'}
            </span>
          ) : (
            <span>
              Additional income boosts either your rolling Food & travel budget or your Others pool.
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
              Count toward next cycle ({todayPulse.next_month_key})
            </span>
          </label>
        )}
      </div>
    </section>
  );
}
