import { useState } from 'react';
import type {
  PoolType,
  SettingsRead,
  TransactionRead,
  TransactionUpdate,
} from '../types/api';
import { formatShortDate, parseRupeesInputToPaise } from '../lib/format';
import { MoneyFigure } from './MoneyFigure';

interface LedgerTableProps {
  transactions: TransactionRead[];
  settings: SettingsRead;
  loading: boolean;
  error: string | null;
  emptyMessage?: string;
  onRetry: () => void;
  onUpdate: (id: number, payload: TransactionUpdate) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function LedgerTable({
  transactions,
  settings,
  loading,
  error,
  emptyMessage = 'No expenses recorded in this view yet.',
  onRetry,
  onUpdate,
  onDelete,
}: LedgerTableProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPool, setEditPool] = useState<PoolType>('food_travel');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editAmount, setEditAmount] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');
  const [busyId, setBusyId] = useState<number | null>(null);

  function beginEdit(tx: TransactionRead) {
    setEditingId(tx.id);
    setEditPool(tx.pool);
    setEditCategory(tx.category);
    setEditAmount((tx.amount_paise / 100).toString());
    setEditDate(tx.spent_date);
    setEditNote(tx.note);
  }

  async function saveEdit(id: number) {
    const paise = parseRupeesInputToPaise(editAmount);
    if (!paise) return;
    setBusyId(id);
    try {
      await onUpdate(id, {
        pool: editPool,
        category: editCategory,
        amount_paise: paise,
        spent_date: editDate,
        note: editNote,
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: number) {
    setBusyId(id);
    try {
      await onDelete(id);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="skeleton-stack" aria-busy="true" aria-label="Loading transactions">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-box state-box--error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn--ghost btn--compact" onClick={onRetry}>
          Retry loading ledger
        </button>
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className="state-box">
        <p className="section-label">{emptyMessage}</p>
        <p className="topbar__subtitle">
          Use the quick-log bar above or one-tap presets to add your first entry.
        </p>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="ruled-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Envelope</th>
            <th>Category</th>
            <th>Note</th>
            <th className="align-right">Amount</th>
            <th className="align-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((tx) => {
            const isEditing = editingId === tx.id;
            const editCategories =
              editPool === 'food_travel'
                ? settings.food_travel_categories
                : settings.general_categories;

            if (isEditing) {
              return (
                <tr key={tx.id}>
                  <td>
                    <input
                      type="date"
                      className="input num"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      aria-label="Edit spent date"
                    />
                  </td>
                  <td>
                    <select
                      className="select"
                      value={editPool}
                      onChange={(e) => {
                        const nextPool = e.target.value as PoolType;
                        setEditPool(nextPool);
                        const nextList =
                          nextPool === 'food_travel'
                            ? settings.food_travel_categories
                            : settings.general_categories;
                        if (!nextList.includes(editCategory)) {
                          setEditCategory(nextList[0] ?? 'Other');
                        }
                      }}
                      aria-label="Edit envelope"
                    >
                      <option value="food_travel">Food & travel</option>
                      <option value="general">General pool</option>
                    </select>
                  </td>
                  <td>
                    <select
                      className="select"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      aria-label="Edit category"
                    >
                      {editCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="text"
                      className="input"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      aria-label="Edit note"
                    />
                  </td>
                  <td className="align-right">
                    <input
                      type="number"
                      step="0.01"
                      min="0.5"
                      className="input num"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      aria-label="Edit rupee amount"
                    />
                  </td>
                  <td className="align-right">
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn--compact"
                        disabled={busyId === tx.id}
                        onClick={() => void saveEdit(tx.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--compact"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }

            return (
              <tr key={tx.id}>
                <td className="num">{formatShortDate(tx.spent_date)}</td>
                <td>
                  <span
                    className={`signal-tag ${
                      tx.pool === 'general' ? 'signal-tag--open' : ''
                    }`}
                  >
                    {tx.pool === 'food_travel' ? 'Food & travel' : 'General'}
                  </span>
                </td>
                <td>{tx.category}</td>
                <td>
                  {tx.note || <span className="section-label">—</span>}
                  {tx.is_sample && (
                    <span className="topbar__subtitle"> (sample)</span>
                  )}
                </td>
                <td className="align-right">
                  <MoneyFigure paise={tx.amount_paise} />
                </td>
                <td className="align-right">
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--compact"
                      disabled={busyId === tx.id}
                      onClick={() => beginEdit(tx)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--compact"
                      disabled={busyId === tx.id}
                      onClick={() => void handleDelete(tx.id)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
