import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Landmark,
  Plus,
  ReceiptText,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { formatDisplayDate } from '../utils/ledgerEngine';

interface FloatingQuickActionsProps {
  activeDate: string;
  karachiToday: string;
  hidden?: boolean;
  onSyncKarachiToday: () => void;
  onNewSale: () => void;
  onDebtorPayment: () => void;
  onLogDeposit: () => void;
  onRecordExpense: () => void;
  onLogWastage: () => void;
}

export const FloatingQuickActions: React.FC<FloatingQuickActionsProps> = ({
  activeDate,
  karachiToday,
  hidden = false,
  onSyncKarachiToday,
  onNewSale,
  onDebtorPayment,
  onLogDeposit,
  onRecordExpense,
  onLogWastage,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (hidden && open) {
      setOpen(false);
    }
  }, [hidden, open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (hidden) return null;

  const isSyncedToToday = activeDate === karachiToday;

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const actions = [
    {
      id: 'sale',
      label: 'New Sale Bill',
      hint: 'Cash or credit invoice',
      icon: ShoppingBag,
      iconClass: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
      onClick: onNewSale,
    },
    {
      id: 'payment',
      label: 'Debtors Payment',
      hint: 'Record party receipt',
      icon: Users,
      iconClass: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
      onClick: onDebtorPayment,
    },
    {
      id: 'deposit',
      label: 'Log Deposit',
      hint: 'Bank or counter cash',
      icon: Landmark,
      iconClass: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
      onClick: onLogDeposit,
    },
    {
      id: 'expense',
      label: 'Record Expense',
      hint: 'Daily cash voucher',
      icon: ReceiptText,
      iconClass: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
      onClick: onRecordExpense,
    },
    {
      id: 'wastage',
      label: 'Log Wastage',
      hint: 'Damaged or spoiled stems',
      icon: AlertTriangle,
      iconClass: 'border-purple-500/30 bg-purple-500/15 text-purple-300',
      onClick: onLogWastage,
    },
  ];

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="no-print fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[1px] transition-opacity"
        />
      )}

      <div
        ref={containerRef}
        className="no-print fixed bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] right-[calc(env(safe-area-inset-right)+1.25rem)] z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6"
      >
        {open && (
          <div
            role="menu"
            aria-label="Quick ledger actions"
            className="w-[min(16rem,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl shadow-slate-950/80"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Quick Entry
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-200">
                  {formatDisplayDate(activeDate)}{' '}
                  <span className="text-slate-400">· Karachi</span>
                </p>
              </div>
              {!isSyncedToToday && (
                <button
                  type="button"
                  onClick={onSyncKarachiToday}
                  className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                  title={`Reset date to today in Karachi (${formatDisplayDate(karachiToday)})`}
                >
                  Today
                </button>
              )}
            </div>

            <div className="max-h-[65dvh] space-y-1 overflow-y-auto p-2">
              {actions.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(item.onClick)}
                    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-800/90 focus:bg-slate-800 focus:outline-none"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${item.iconClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-white">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-slate-400">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={open ? 'Close quick entry menu' : 'Open quick entry menu'}
          title={open ? 'Close quick actions' : 'Quick add entry'}
          className={`flex h-14 w-14 items-center justify-center rounded-full border text-white shadow-2xl transition active:scale-95 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 focus:ring-offset-2 focus:ring-offset-slate-950 ${
            open
              ? 'border-slate-600 bg-slate-800 hover:bg-slate-700'
              : 'border-emerald-400/35 bg-emerald-600 shadow-emerald-950/70 hover:bg-emerald-500'
          }`}
        >
          <Plus
            className={`h-6 w-6 transition-transform duration-200 ${
              open ? 'rotate-45' : 'rotate-0'
            }`}
          />
        </button>
      </div>
    </>
  );
};
