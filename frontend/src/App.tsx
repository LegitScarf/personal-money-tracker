import { useCallback, useEffect, useState } from 'react';
import { LockScreen } from './components/LockScreen';
import { TopBar } from './components/TopBar';
import { api } from './lib/apiClient';
import { formatInr } from './lib/format';
import type {
  AdditionalIncomeCreate,
  AdditionalIncomeRead,
  AppTab,
  DashboardResponse,
  LoanRead,
  SettingsRead,
  ThemeType,
  TransactionCreate,
  TransactionRead,
  TransactionUpdate,
} from './types/api';
import { HistoryView } from './views/HistoryView';
import { LedgerView } from './views/LedgerView';
import { LendingView } from './views/LendingView';
import { OverviewView } from './views/OverviewView';
import { SettingsView } from './views/SettingsView';

type UndoItem =
  | { kind: 'expense'; data: TransactionRead }
  | { kind: 'income'; data: AdditionalIncomeRead }
  | { kind: 'loan'; data: LoanRead };

function readUrlState(): {
  tab: AppTab;
  month: string;
  pool: string;
  category: string;
  q: string;
} {
  const sp = new URLSearchParams(window.location.search);
  const rawTab = sp.get('tab');
  const tab: AppTab =
    rawTab === 'ledger' ||
    rawTab === 'lending' ||
    rawTab === 'history' ||
    rawTab === 'settings'
      ? rawTab
      : 'overview';
  return {
    tab,
    month: sp.get('month') ?? '',
    pool: sp.get('pool') ?? '',
    category: sp.get('category') ?? '',
    q: sp.get('q') ?? '',
  };
}

export function App() {
  const initialUrl = readUrlState();
  const [activeTab, setActiveTab] = useState<AppTab>(initialUrl.tab);
  const [selectedMonth, setSelectedMonth] = useState<string>(initialUrl.month);
  const [poolFilter, setPoolFilter] = useState<string>(initialUrl.pool);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialUrl.category);
  const [searchQuery, setSearchQuery] = useState<string>(initialUrl.q);

  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [lockEnabled, setLockEnabled] = useState<boolean>(false);
  const [authenticated, setAuthenticated] = useState<boolean>(false);

  const [theme, setTheme] = useState<ThemeType>('dusk');
  const [settings, setSettings] = useState<SettingsRead | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<number>(0);
  const [undoItem, setUndoItem] = useState<UndoItem | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams();
    if (activeTab !== 'overview') sp.set('tab', activeTab);
    if (selectedMonth) sp.set('month', selectedMonth);
    if (poolFilter) sp.set('pool', poolFilter);
    if (categoryFilter) sp.set('category', categoryFilter);
    if (searchQuery) sp.set('q', searchQuery);
    const qs = sp.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [activeTab, selectedMonth, poolFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    function onPopState() {
      const st = readUrlState();
      setActiveTab(st.tab);
      setSelectedMonth(st.month);
      setPoolFilter(st.pool);
      setCategoryFilter(st.category);
      setSearchQuery(st.q);
    }
    function onUnauthorized() {
      setAuthenticated(false);
    }
    window.addEventListener('popstate', onPopState);
    window.addEventListener('tracker:unauthorized', onUnauthorized);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('tracker:unauthorized', onUnauthorized);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((res) => {
        if (!active) return;
        setLockEnabled(res.lock_enabled);
        setAuthenticated(res.authenticated);
        setAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setAuthChecked(true);
        setAuthenticated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadCoreState = useCallback(
    async (monthOverride?: string) => {
      setLoading(true);
      setError(null);
      try {
        const targetMonth = monthOverride !== undefined ? monthOverride : selectedMonth;
        const [settingsData, dashData] = await Promise.all([
          api.getSettings(),
          api.getDashboard(targetMonth || undefined),
        ]);
        setSettings((prev) => {
          if (!prev) {
            setTheme(settingsData.default_theme);
          }
          return settingsData;
        });
        setDashboard(dashData);
        const validMonths = dashData.available_cycles.map((c) => c.month_key);
        if (!targetMonth || !validMonths.includes(targetMonth)) {
          setSelectedMonth(dashData.cycle.month_key);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to connect to backend API.');
      } finally {
        setLoading(false);
      }
    },
    [selectedMonth]
  );

  useEffect(() => {
    if (authChecked && authenticated) {
      void loadCoreState();
    }
  }, [authChecked, authenticated, loadCoreState]);

  async function refreshAll() {
    await loadCoreState();
    setRefreshToken((n) => n + 1);
  }

  async function handleCreateTx(payload: TransactionCreate) {
    setUndoItem(null);
    await api.createTransaction(payload);
    await refreshAll();
  }

  async function handleCreateIncome(payload: AdditionalIncomeCreate) {
    setUndoItem(null);
    await api.createIncome(payload);
    await refreshAll();
  }

  async function handleDeleteIncome(id: number) {
    const removed = await api.deleteIncome(id);
    setUndoItem({ kind: 'income', data: removed });
    await refreshAll();
  }

  async function handleUpdateTx(id: number, payload: TransactionUpdate) {
    await api.updateTransaction(id, payload);
    await refreshAll();
  }

  async function handleDeleteTx(id: number) {
    const removed = await api.deleteTransaction(id);
    setUndoItem({ kind: 'expense', data: removed });
    await refreshAll();
  }

  async function handleDeleteLoanWithUndo(id: number) {
    const removed = await api.deleteLoan(id);
    setUndoItem({ kind: 'loan', data: removed });
    await refreshAll();
  }

  async function handleUndo() {
    if (!undoItem) return;
    const current = undoItem;
    setUndoItem(null);

    if (current.kind === 'expense') {
      const s = current.data;
      await api.createTransaction({
        pool: s.pool,
        category: s.category,
        amount_paise: s.amount_paise,
        spent_date: s.spent_date,
        note: s.note,
        cycle_id: s.cycle_id,
      });
    } else if (current.kind === 'income') {
      const inc = current.data;
      await api.createIncome({
        pool: inc.pool,
        source: inc.source,
        amount_paise: inc.amount_paise,
        received_date: inc.received_date,
        note: inc.note,
        cycle_id: inc.cycle_id,
      });
    } else {
      const l = current.data;
      const recreated = await api.createLoan({
        person_name: l.person_name,
        principal_paise: l.principal_paise,
        lent_date: l.lent_date,
        note: l.note,
      });
      if (l.repaid_paise > 0) {
        await api.repayLoan(recreated.id, {
          amount_paise: l.repaid_paise,
          settled_date: l.settled_date ?? undefined,
        });
      }
    }
    await refreshAll();
  }

  function handleToggleTheme() {
    const nextTheme: ThemeType = theme === 'dusk' ? 'almanac' : 'dusk';
    setTheme(nextTheme);
    void api.updateSettings({ default_theme: nextTheme, apply_to_active_cycle: false });
  }

  async function handleLock() {
    await api.lockLedger();
    setDashboard(null);
    setAuthenticated(false);
  }

  if (!authChecked) {
    return (
      <div className="app-shell">
        <main className="container">
          <div className="skeleton-stack" aria-busy="true" aria-label="Checking session">
            <div className="skeleton-line" />
            <div className="skeleton-line" />
          </div>
        </main>
      </div>
    );
  }

  if (lockEnabled && !authenticated) {
    return (
      <div className="app-shell">
        <LockScreen
          onUnlocked={() => {
            setAuthenticated(true);
          }}
        />
      </div>
    );
  }

  let undoLabel = '';
  let undoAmount = 0;
  if (undoItem?.kind === 'expense') {
    undoLabel = undoItem.data.category;
    undoAmount = undoItem.data.amount_paise;
  } else if (undoItem?.kind === 'income') {
    undoLabel = `income (${undoItem.data.source})`;
    undoAmount = undoItem.data.amount_paise;
  } else if (undoItem?.kind === 'loan') {
    undoLabel = `loan for ${undoItem.data.person_name}`;
    undoAmount = undoItem.data.principal_paise;
  }

  return (
    <div className="app-shell">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        selectedMonth={selectedMonth}
        availableCycles={dashboard?.available_cycles ?? []}
        onSelectMonth={(m) => {
          setSelectedMonth(m);
          void loadCoreState(m);
        }}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        lockEnabled={lockEnabled}
        onLock={() => void handleLock()}
      />

      <main className="container">
        {undoItem && (
          <div className="undo-banner" role="status">
            <span>
              Removed <strong>{undoLabel}</strong> (
              <span className="num">{formatInr(undoAmount)}</span>)
            </span>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn--compact"
                onClick={() => void handleUndo()}
              >
                Undo delete
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => setUndoItem(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewView
            dashboard={dashboard}
            settings={settings}
            loading={loading}
            error={error}
            onRetry={() => void loadCoreState()}
            onCreateTx={handleCreateTx}
            onCreateIncome={handleCreateIncome}
            onDeleteIncome={handleDeleteIncome}
            onUpdateTx={handleUpdateTx}
            onDeleteTx={handleDeleteTx}
            onNavigateTab={setActiveTab}
            onLoadSampleData={async () => {
              await api.loadSampleData();
              await refreshAll();
            }}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            selectedMonth={selectedMonth}
            dashboard={dashboard}
            settings={settings}
            poolFilter={poolFilter}
            categoryFilter={categoryFilter}
            searchQuery={searchQuery}
            onChangeFilters={(next) => {
              if (next.pool !== undefined) setPoolFilter(next.pool);
              if (next.category !== undefined) setCategoryFilter(next.category);
              if (next.q !== undefined) setSearchQuery(next.q);
            }}
            onCreateTx={handleCreateTx}
            onCreateIncome={handleCreateIncome}
            onDeleteIncome={handleDeleteIncome}
            onUpdateTx={handleUpdateTx}
            onDeleteTx={handleDeleteTx}
            refreshToken={refreshToken}
          />
        )}

        {activeTab === 'lending' && (
          <LendingView
            onDeleteLoanWithUndo={handleDeleteLoanWithUndo}
            onDataChanged={refreshAll}
            refreshToken={refreshToken}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            onInspectMonth={(monthKey) => {
              setSelectedMonth(monthKey);
              setActiveTab('overview');
              void loadCoreState(monthKey);
            }}
            onDataChanged={async () => {
              setSelectedMonth('');
              await loadCoreState('');
              setRefreshToken((n) => n + 1);
            }}
            refreshToken={refreshToken}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            theme={theme}
            onApplySettings={async (updated) => {
              setSettings(updated);
              await refreshAll();
            }}
            onThemeChange={(t) => setTheme(t)}
            onDataChanged={refreshAll}
          />
        )}
      </main>
    </div>
  );
}
