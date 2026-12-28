import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../lib/apiClient';
import { formatInr, parseRupeesInputToPaise } from '../lib/format';
import type { BudgetMode, SettingsRead, ThemeType } from '../types/api';

interface SettingsViewProps {
  settings: SettingsRead | null;
  theme: ThemeType;
  onApplySettings: (updated: SettingsRead) => Promise<void>;
  onThemeChange: (nextTheme: ThemeType) => void;
  onDataChanged: () => Promise<void>;
}

export function SettingsView({
  settings,
  theme,
  onApplySettings,
  onThemeChange,
  onDataChanged,
}: SettingsViewProps) {
  const [netRupees, setNetRupees] = useState<string>(
    settings ? (settings.net_pool_paise / 100).toString() : '10000'
  );
  const [ftRupees, setFtRupees] = useState<string>(
    settings ? (settings.food_travel_budget_paise / 100).toString() : '4000'
  );
  const [budgetMode, setBudgetMode] = useState<BudgetMode>(
    settings?.budget_mode ?? 'weekly_carry_forward'
  );
  const [fixed30, setFixed30] = useState<boolean>(settings?.use_fixed_30_days ?? true);
  const [capRupees, setCapRupees] = useState<string>(
    settings?.daily_cap_paise ? (settings.daily_cap_paise / 100).toString() : ''
  );
  const [applyActive, setApplyActive] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!settings) {
    return (
      <div className="skeleton-stack" aria-busy="true">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  async function handleSaveBudget(e: FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    const netPaise = parseRupeesInputToPaise(netRupees);
    const ftPaise = parseRupeesInputToPaise(ftRupees);
    if (!netPaise || !ftPaise) {
      setErrorMessage('Enter positive rupee values for both budget pools.');
      return;
    }
    if (ftPaise > netPaise) {
      setErrorMessage('Food & travel cap cannot exceed your total monthly net pool.');
      return;
    }

    const trimmedCap = capRupees.trim();
    const capPaise = trimmedCap ? parseRupeesInputToPaise(trimmedCap) : null;
    if (trimmedCap && !capPaise) {
      setErrorMessage('Daily windfall cap must be empty or a positive rupee value.');
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateSettings({
        net_pool_paise: netPaise,
        food_travel_budget_paise: ftPaise,
        use_fixed_30_days: fixed30,
        budget_mode: budgetMode,
        daily_cap_paise: capPaise ?? undefined,
        clear_daily_cap: !trimmedCap,
        default_theme: theme,
        apply_to_active_cycle: applyActive,
      });
      await onApplySettings(updated);
      setStatusMessage('Budget configuration saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.restoreBackup(json);
      await onDataChanged();
      setStatusMessage(
        `Restored ${res.cycles} cycles and ${res.transactions} transactions from backup.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSampleAction(load: boolean) {
    setStatusMessage(null);
    setErrorMessage(null);
    setSaving(true);
    try {
      if (load) {
        const res = await api.loadSampleData();
        await onDataChanged();
        setStatusMessage(`Loaded ${res.created} sample transactions across 3 months.`);
      } else {
        const res = await api.clearSampleData();
        await onDataChanged();
        setStatusMessage(`Removed ${res.deleted} sample transactions.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sample operation failed.');
    } finally {
      setSaving(false);
    }
  }

  const previewGeneralPaise = Math.max(
    0,
    (parseRupeesInputToPaise(netRupees) ?? 0) - (parseRupeesInputToPaise(ftRupees) ?? 0)
  );

  return (
    <div className="settings-grid">
      <form className="settings-block" onSubmit={(e) => void handleSaveBudget(e)}>
        <div>
          <h1 className="chart-title">Monthly envelopes & rolling rules</h1>
          <p className="section-label">
            Closed past cycles keep their historical snapshots untouched.
          </p>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="set-net-pool">
            Monthly net spendable pool after rent & investments (INR)
          </label>
          <input
            id="set-net-pool"
            type="number"
            step="1"
            min="100"
            className="input num"
            value={netRupees}
            onChange={(e) => setNetRupees(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="set-ft-pool">
            Food & travel rolling cap (INR)
          </label>
          <input
            id="set-ft-pool"
            type="number"
            step="1"
            min="100"
            className="input num"
            value={ftRupees}
            onChange={(e) => setFtRupees(e.target.value)}
          />
          <span className="topbar__subtitle num">
            Remaining general pool allocation: {formatInr(previewGeneralPaise)}
          </span>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="set-budget-mode">
            Daily budget calculation method
          </label>
          <select
            id="set-budget-mode"
            className="select"
            value={budgetMode}
            onChange={(e) => setBudgetMode(e.target.value as BudgetMode)}
          >
            <option value="weekly_carry_forward">
              Weekly carry-forward (4 balanced weeks, remaining adds to next day)
            </option>
            <option value="monthly_rolling">
              Monthly equal redistribution (legacy rolling average)
            </option>
          </select>
          {budgetMode === 'weekly_carry_forward' && (
            <span className="topbar__subtitle num">
              Weekly food & travel target:{' '}
              {formatInr(Math.round((parseRupeesInputToPaise(ftRupees) ?? 0) / 4))}/week
              (continuous day-to-day carry across all 4 weeks)
            </span>
          )}
        </div>

        {budgetMode === 'monthly_rolling' && (
          <div className="field">
            <label className="field__label" htmlFor="set-day-mode">
              Daily allowance denominator
            </label>
            <select
              id="set-day-mode"
              className="select"
              value={fixed30 ? 'fixed30' : 'calendar'}
              onChange={(e) => setFixed30(e.target.value === 'fixed30')}
            >
              <option value="fixed30">
                Fixed 30-day average (₹3,000 / 30 = ₹100.00 base/day)
              </option>
              <option value="calendar">
                Exact calendar days in month (28, 29, 30, or 31 days)
              </option>
            </select>
          </div>
        )}

        <div className="field">
          <label className="field__label" htmlFor="set-cap">
            Optional daily windfall cap in INR (leave blank for uncapped rolling)
          </label>
          <input
            id="set-cap"
            type="number"
            step="1"
            min="10"
            placeholder="e.g. 150 to lock late-month surplus into savings"
            className="input num"
            value={capRupees}
            onChange={(e) => setCapRupees(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="set-theme">
            Hallmark visual material
          </label>
          <select
            id="set-theme"
            className="select"
            value={theme}
            onChange={(e) => onThemeChange(e.target.value as ThemeType)}
          >
            <option value="dusk">Dusk (slate, smoked glass & bone wells)</option>
            <option value="almanac">Almanac (cool slate ledger & mono figures)</option>
          </select>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={applyActive}
            onChange={(e) => setApplyActive(e.target.checked)}
          />
          <span>Apply changes immediately to the active monthly cycle</span>
        </label>

        {errorMessage && (
          <p role="alert" style={{ color: 'var(--color-accent-2)', fontSize: 'var(--text-sm)' }}>
            {errorMessage}
          </p>
        )}
        {statusMessage && (
          <p role="status" style={{ color: 'var(--color-accent)', fontSize: 'var(--text-sm)' }}>
            {statusMessage}
          </p>
        )}

        <div>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? 'Saving...' : 'Save configuration'}
          </button>
        </div>
      </form>

      <div className="settings-block">
        <div>
          <h2 className="chart-title">Data portability & sample sandbox</h2>
          <p className="section-label">
            Export your ledger anytime as CSV or full JSON backup, or test multi-month views
            with reversible sample entries.
          </p>
        </div>

        <div className="row-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
          <a href="/api/settings/export.csv" download className="btn btn--ghost">
            Download CSV ledger
          </a>
          <a href="/api/settings/backup.json" download className="btn btn--ghost">
            Download JSON backup
          </a>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="restore-json-input">
            Restore from JSON backup file
          </label>
          <input
            id="restore-json-input"
            type="file"
            accept="application/json,.json"
            className="input"
            onChange={(e) => void handleRestoreFile(e)}
          />
        </div>

        <div className="slate-section">
          <span className="field__label">Sample multi-month dataset (reversible)</span>
          <p className="topbar__subtitle">
            Sample transactions are tagged separately so removing them never deletes your own
            logged expenses.
          </p>
          <div className="row-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              disabled={saving}
              onClick={() => void handleSampleAction(true)}
            >
              Load 3-month sample data
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              disabled={saving}
              onClick={() => void handleSampleAction(false)}
            >
              Remove sample data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
