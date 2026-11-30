import type { AppTab, CycleSummary, ThemeType } from '../types/api';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  selectedMonth: string;
  availableCycles: CycleSummary[];
  onSelectMonth: (month: string) => void;
  theme: ThemeType;
  onToggleTheme: () => void;
  lockEnabled?: boolean;
  onLock?: () => void;
}

const TABS: { id: AppTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'lending', label: 'Lending' },
  { id: 'history', label: 'History' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  selectedMonth,
  availableCycles,
  onSelectMonth,
  theme,
  onToggleTheme,
  lockEnabled = false,
  onLock,
}: TopBarProps) {
  const showCyclePicker =
    (activeTab === 'overview' || activeTab === 'ledger') && availableCycles.length > 0;

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="topbar__brand">
          <a
            href="?tab=overview"
            className="topbar__title"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('overview');
            }}
          >
            Salary Ledger
          </a>
          <span className="topbar__subtitle">Monthly pool & receivables</span>
        </div>

        <nav className="topbar__nav" aria-label="Primary sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-link ${activeTab === t.id ? 'is-active' : ''}`}
              aria-current={activeTab === t.id ? 'page' : undefined}
              onClick={() => onSelectTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="topbar__controls">
          {showCyclePicker && (
            <label className="sr-only" htmlFor="topbar-cycle-select">
              Active cycle month
            </label>
          )}
          {showCyclePicker && (
            <select
              id="topbar-cycle-select"
              className="select"
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              aria-label="Select billing month"
            >
              {availableCycles.map((c) => (
                <option key={c.month_key} value={c.month_key}>
                  {c.label} ({c.status === 'active' ? 'Active' : 'Closed'})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="btn btn--ghost btn--compact"
            onClick={onToggleTheme}
            title="Switch Hallmark theme material"
          >
            {theme === 'dusk' ? 'Theme: Dusk' : 'Theme: Almanac'}
          </button>

          {lockEnabled && onLock && (
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              onClick={onLock}
              title="Lock session"
            >
              Lock
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
