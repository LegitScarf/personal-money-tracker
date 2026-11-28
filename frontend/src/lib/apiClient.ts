import type {
  AuthStatusResponse,
  CycleSummary,
  DashboardResponse,
  HistoryResponse,
  SettingsRead,
  SettingsUpdate,
  TransactionCreate,
  TransactionRead,
  TransactionUpdate,
} from '../types/api';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    if (res.status === 401 && !url.includes('/api/auth/unlock')) {
      window.dispatchEvent(new CustomEvent('tracker:unauthorized'));
    }
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (typeof err?.detail === 'string') {
        detail = err.detail;
      }
    } catch {
      // keep fallback detail
    }
    throw new Error(detail);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getAuthStatus(): Promise<AuthStatusResponse> {
    return requestJson<AuthStatusResponse>('/api/auth/status');
  },

  unlockLedger(passcode: string): Promise<AuthStatusResponse> {
    return requestJson<AuthStatusResponse>('/api/auth/unlock', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  lockLedger(): Promise<AuthStatusResponse> {
    return requestJson<AuthStatusResponse>('/api/auth/lock', {
      method: 'POST',
    });
  },

  getDashboard(month?: string): Promise<DashboardResponse> {
    const qs = month ? `?month=${encodeURIComponent(month)}` : '';
    return requestJson<DashboardResponse>(`/api/dashboard${qs}`);
  },

  listTransactions(params: {
    month?: string;
    pool?: string;
    category?: string;
    q?: string;
  }): Promise<TransactionRead[]> {
    const sp = new URLSearchParams();
    if (params.month) sp.set('month', params.month);
    if (params.pool) sp.set('pool', params.pool);
    if (params.category) sp.set('category', params.category);
    if (params.q) sp.set('q', params.q);
    const qs = sp.toString();
    return requestJson<TransactionRead[]>(`/api/transactions${qs ? `?${qs}` : ''}`);
  },

  createTransaction(payload: TransactionCreate): Promise<TransactionRead> {
    return requestJson<TransactionRead>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTransaction(id: number, payload: TransactionUpdate): Promise<TransactionRead> {
    return requestJson<TransactionRead>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteTransaction(id: number): Promise<TransactionRead> {
    return requestJson<TransactionRead>(`/api/transactions/${id}`, {
      method: 'DELETE',
    });
  },

  getHistory(): Promise<HistoryResponse> {
    return requestJson<HistoryResponse>('/api/cycles/history');
  },

  startNextCycle(month?: string): Promise<CycleSummary> {
    const qs = month ? `?month=${encodeURIComponent(month)}` : '';
    return requestJson<CycleSummary>(`/api/cycles/start-next${qs}`, {
      method: 'POST',
    });
  },

  getSettings(): Promise<SettingsRead> {
    return requestJson<SettingsRead>('/api/settings');
  },

  updateSettings(payload: SettingsUpdate): Promise<SettingsRead> {
    return requestJson<SettingsRead>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  loadSampleData(): Promise<{ created: number }> {
    return requestJson<{ created: number }>('/api/settings/sample-data/load', {
      method: 'POST',
    });
  },

  clearSampleData(): Promise<{ deleted: number }> {
    return requestJson<{ deleted: number }>('/api/settings/sample-data', {
      method: 'DELETE',
    });
  },

  restoreBackup(backupJson: unknown): Promise<{ cycles: number; transactions: number }> {
    return requestJson<{ cycles: number; transactions: number }>('/api/settings/restore', {
      method: 'POST',
      body: JSON.stringify(backupJson),
    });
  },
};
