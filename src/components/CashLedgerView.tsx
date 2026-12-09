import React, { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, Printer, Trash2, X } from 'lucide-react';
import { DepositChannel, DepositEntry, LedgerState } from '../types/ledger';
import {
  computeDailyCashLedger,
  formatDisplayDate,
  formatPKR,
  getAllActiveDates,
} from '../utils/ledgerEngine';
import { buildCashLedgerReportHtml, PrintDocument } from '../utils/printHelper';
import { ProofRowButton } from './ProofAttachmentControls';

interface CashLedgerViewProps {
  state: LedgerState;
  onOpenNewDeposit: () => void;
  onEditDeposit: (deposit: DepositEntry) => void;
  onDeleteDeposit: (id: string) => void;
  onUpdateOpeningCash: (amount: number) => void;
  onViewDepositProof: (deposit: DepositEntry) => void;
  onAttachDepositProof: (deposit: DepositEntry, file: File) => Promise<void>;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const CashLedgerView: React.FC<CashLedgerViewProps> = ({
  state,
  onOpenNewDeposit,
  onEditDeposit,
  onDeleteDeposit,
  onUpdateOpeningCash,
  onViewDepositProof,
  onAttachDepositProof,
  onPrintReport,
  registerPrintHandler,
}) => {
  const cashRows = computeDailyCashLedger(state);
  const dates = getAllActiveDates(state);
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [selectedChannel, setSelectedChannel] = useState<'ALL' | DepositChannel>('ALL');
  const [editingOpening, setEditingOpening] = useState(false);
  const [openingInput, setOpeningInput] = useState('');

  const startEditingOpening = () => {
    setOpeningInput(String(state.config.openingCashBalance));
    setEditingOpening(true);
  };

  const commitOpeningEdit = () => {
    const cleaned = openingInput.replace(/,/g, '').trim();
    const parsed = cleaned === '' ? 0 : Number(cleaned);
    if (!Number.isFinite(parsed)) {
      setEditingOpening(false);
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    onUpdateOpeningCash(rounded);
    setEditingOpening(false);
  };

  const cancelOpeningEdit = () => {
    setEditingOpening(false);
  };

  const handlePrint = useCallback(() => {
    const html = buildCashLedgerReportHtml(state, { selectedDate, selectedChannel });
    const suffix = selectedDate === 'ALL' ? 'all-dates' : selectedDate;
    onPrintReport({
      title: 'Cash Ledger & Bank Deposits Report',
      subtitle: `White-paper printable format · ${state.config.companyName}`,
      filename: `gulf-cash-ledger-${suffix}.html`,
      html,
    });
  }, [state, selectedDate, selectedChannel, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const totals = cashRows.reduce(
    (acc, r) => ({
      cashSales: acc.cashSales + r.cashSales,
      expenses: acc.expenses + r.expenses,
      receivedFromDebtors: acc.receivedFromDebtors + r.receivedFromDebtors,
      cashDeposit: acc.cashDeposit + r.cashDeposit,
      bahDeposit: acc.bahDeposit + r.bahDeposit,
      mblDeposit: acc.mblDeposit + r.mblDeposit,
      jazzCashDeposit: acc.jazzCashDeposit + r.jazzCashDeposit,
      counterDeposit: acc.counterDeposit + r.counterDeposit,
      cashPurchases: acc.cashPurchases + r.cashPurchases,
    }),
    {
      cashSales: 0,
      expenses: 0,
      receivedFromDebtors: 0,
      cashDeposit: 0,
      bahDeposit: 0,
      mblDeposit: 0,
      jazzCashDeposit: 0,
      counterDeposit: 0,
      cashPurchases: 0,
    }
  );

  const closingCash =
    cashRows.length > 0
      ? cashRows[cashRows.length - 1].closingBalance
      : state.config.openingCashBalance;

  const filteredDeposits = state.deposits
    .filter((d) => (selectedDate === 'ALL' ? true : d.date === selectedDate))
    .filter((d) => (selectedChannel === 'ALL' ? true : d.channel === selectedChannel))
    .slice()
    .sort((a, b) =>
      a.date === b.date ? a.channel.localeCompare(b.channel) : b.date.localeCompare(a.date)
    );

  const filteredDepositSum = filteredDeposits.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="space-y-6">
      {/* Daily Cash Ledger Sheet */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Daily Cash Ledger</h2>
            <p className="text-xs text-slate-400">
              Opening Balance + Cash Sales + Debtor Receipts - Expenses - Bank/Wallet Deposits - Cash Purchases
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-right">
              <span className="block text-[11px] font-medium text-slate-400">Opening Balance</span>
              {editingOpening ? (
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="text-[11px] font-medium text-slate-400">PKR</span>
                  <input
                    type="number"
                    step="any"
                    autoFocus
                    value={openingInput}
                    onChange={(e) => setOpeningInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitOpeningEdit();
                      if (e.key === 'Escape') cancelOpeningEdit();
                    }}
                    className="w-28 rounded-lg border border-emerald-500 bg-slate-900 px-2 py-0.5 text-right font-mono text-sm font-semibold text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitOpeningEdit}
                    title="Save opening balance"
                    className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelOpeningEdit}
                    title="Cancel"
                    className="rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startEditingOpening}
                  title="Click to edit opening cash balance"
                  className="group inline-flex items-center gap-1.5 font-display text-base font-bold text-slate-100 tabular-nums transition hover:text-emerald-400"
                >
                  <span>PKR {formatPKR(state.config.openingCashBalance)}</span>
                  <Pencil className="h-3 w-3 text-slate-500 transition group-hover:text-emerald-400" />
                </button>
              )}
            </div>
            <div className="text-right">
              <span className="text-xs font-medium text-slate-400">Current Closing Cash</span>
              <p className="font-display text-lg font-bold text-emerald-400 tabular-nums">
                PKR {formatPKR(closingCash)}
              </p>
            </div>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 text-right font-semibold">Opening</th>
                <th className="px-4 py-3 text-right font-semibold">+ Cash Sales</th>
                <th className="px-4 py-3 text-right font-semibold">+ Debtor Recv</th>
                <th className="px-4 py-3 text-right font-semibold">- Expenses</th>
                <th className="px-4 py-3 text-right font-semibold">- BAH</th>
                <th className="px-4 py-3 text-right font-semibold">- MBL</th>
                <th className="px-4 py-3 text-right font-semibold">- JazzCash</th>
                <th className="px-4 py-3 text-right font-semibold">- Total Deposit</th>
                <th className="px-4 py-3 text-right font-semibold">- Cash Purch.</th>
                <th className="px-4 py-3 text-right font-semibold">Closing Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {cashRows.map((row, idx) => (
                <tr key={row.date} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-100 whitespace-nowrap">
                    {formatDisplayDate(row.date)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                    {idx === 0 ? (
                      <button
                        type="button"
                        onClick={startEditingOpening}
                        title="Click to edit starting opening balance"
                        className="group inline-flex items-center gap-1 hover:text-emerald-400 hover:underline"
                      >
                        <span>{formatPKR(row.openingBalance)}</span>
                        <Pencil className="h-2.5 w-2.5 text-slate-500 group-hover:text-emerald-400" />
                      </button>
                    ) : (
                      formatPKR(row.openingBalance)
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                    {row.cashSales > 0 ? formatPKR(row.cashSales) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                    {row.receivedFromDebtors > 0 ? formatPKR(row.receivedFromDebtors) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-rose-400 tabular-nums">
                    {row.expenses > 0 ? formatPKR(row.expenses) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                    {row.bahDeposit > 0 ? formatPKR(row.bahDeposit) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                    {row.mblDeposit > 0 ? formatPKR(row.mblDeposit) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                    {row.jazzCashDeposit > 0 ? formatPKR(row.jazzCashDeposit) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium text-slate-100 tabular-nums">
                    {row.cashDeposit > 0 ? formatPKR(row.cashDeposit) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                    {row.cashPurchases > 0 ? formatPKR(row.cashPurchases) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-white tabular-nums">
                    {formatPKR(row.closingBalance)}
                  </td>
                </tr>
              ))}
              {cashRows.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-6 text-center text-slate-500">
                    No daily transactions recorded yet. You can edit the starting Opening Balance above.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-800 bg-slate-950/60 font-semibold text-white">
                <td className="px-4 py-3">Period Totals</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <button
                    type="button"
                    onClick={startEditingOpening}
                    title="Click to edit starting opening balance"
                    className="hover:text-emerald-400 hover:underline"
                  >
                    {formatPKR(state.config.openingCashBalance)}
                  </button>
                </td>
                <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                  {formatPKR(totals.cashSales)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                  {formatPKR(totals.receivedFromDebtors)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-rose-400 tabular-nums">
                  {formatPKR(totals.expenses)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatPKR(totals.bahDeposit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatPKR(totals.mblDeposit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatPKR(totals.jazzCashDeposit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatPKR(totals.cashDeposit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatPKR(totals.cashPurchases)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                  {formatPKR(closingCash)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Individual Bank Deposits & Online Transfers Register */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Bank Deposits &amp; Online Transfer Tranches
            </h2>
            <p className="text-xs text-slate-400 tabular-nums">
              Itemized Bank Al Habib (BAH), Meezan Bank (MBL), JazzCash, and Counter Cash slips ({filteredDeposits.length} entries · Total PKR {formatPKR(filteredDepositSum)})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">All Dates</option>
              {dates.map((d) => (
                <option key={d} value={d}>
                  {formatDisplayDate(d)}
                </option>
              ))}
            </select>
            <select
              value={selectedChannel}
              onChange={(e) => setSelectedChannel(e.target.value as 'ALL' | DepositChannel)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">All Channels</option>
              <option value="BAH">Bank Al Habib (BAH)</option>
              <option value="MBL">Meezan Bank (MBL)</option>
              <option value="JazzCash">JazzCash</option>
              <option value="Counter Cash">Counter Cash</option>
            </select>
            <button
              onClick={onOpenNewDeposit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Deposit
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Channel</th>
                <th className="px-4 py-2.5 font-semibold">Mode</th>
                <th className="px-4 py-2.5 font-semibold">Reference / Slip #</th>
                <th className="px-4 py-2.5 font-semibold">Party / Note</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount (PKR)</th>
                <th className="px-4 py-2.5 text-center font-semibold">Proof</th>
                <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredDeposits.map((dep) => (
                <tr key={dep.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 text-slate-300 whitespace-nowrap">
                    {formatDisplayDate(dep.date)}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-white">
                    {dep.channel === 'BAH'
                      ? 'Bank Al Habib (BAH)'
                      : dep.channel === 'MBL'
                        ? 'Meezan Bank (MBL)'
                        : dep.channel}
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">{dep.mode}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-300">{dep.reference}</td>
                  <td className="px-4 py-2.5 text-slate-400">{dep.partyNote}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-white tabular-nums">
                    {formatPKR(dep.amount)}
                  </td>
                  <td className="px-4 py-2.5 text-center whitespace-nowrap">
                    <ProofRowButton
                      proof={dep.proof}
                      onView={() => onViewDepositProof(dep)}
                      onQuickAttach={(file) => onAttachDepositProof(dep, file)}
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      onClick={() => onEditDeposit(dep)}
                      className="mr-1 rounded p-1 text-slate-400 hover:bg-amber-500/10 hover:text-amber-300"
                      title="Edit deposit entry"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteDeposit(dep.id)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      title="Delete deposit entry"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredDeposits.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No deposit entries match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
