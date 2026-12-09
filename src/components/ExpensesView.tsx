import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { ExpenseEntry, LedgerState } from '../types/ledger';
import { formatDisplayDate, formatPKR } from '../utils/ledgerEngine';
import { buildExpensesReportHtml, PrintDocument } from '../utils/printHelper';
import { ProofRowButton } from './ProofAttachmentControls';

interface ExpensesViewProps {
  state: LedgerState;
  onOpenAddExpense: () => void;
  onEditExpense: (expense: ExpenseEntry) => void;
  onDeleteExpense: (id: string) => void;
  onViewExpenseProof: (expense: ExpenseEntry) => void;
  onAttachExpenseProof: (expense: ExpenseEntry, file: File) => Promise<void>;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  state,
  onOpenAddExpense,
  onEditExpense,
  onDeleteExpense,
  onViewExpenseProof,
  onAttachExpenseProof,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const handlePrint = useCallback(() => {
    const html = buildExpensesReportHtml(state, { categoryFilter });
    const suffix =
      categoryFilter === 'ALL'
        ? 'all'
        : categoryFilter.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    onPrintReport({
      title: 'Operational Expenses Report',
      subtitle: `White-paper printable format · ${state.config.companyName}`,
      filename: `gulf-expenses-${suffix || 'filtered'}.html`,
      html,
    });
  }, [state, categoryFilter, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const categoryTotals = state.config.expenseCategories.map((cat) => {
    const sum = state.expenses
      .filter((e) => e.category === cat)
      .reduce((a, e) => a + e.amount, 0);
    return { category: cat, amount: sum };
  });

  const customCats = Array.from(
    new Set(
      state.expenses
        .map((e) => e.category)
        .filter((c) => !state.config.expenseCategories.includes(c))
    )
  ).map((cat) => ({
    category: cat,
    amount: state.expenses
      .filter((e) => e.category === cat)
      .reduce((a, e) => a + e.amount, 0),
  }));

  const allCategoryTotals = [...categoryTotals, ...customCats];
  const totalExpenses = state.expenses.reduce((a, e) => a + e.amount, 0);

  const filteredExpenses = state.expenses
    .filter((e) => (categoryFilter === 'ALL' ? true : e.category === categoryFilter))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Category Summary Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 lg:col-span-5">
        <div className="border-b border-slate-800 px-5 py-4 sm:px-6">
          <h2 className="font-display text-base font-semibold text-white">
            Expense Head Summary
          </h2>
          <p className="text-xs text-slate-400 tabular-nums">
            All {allCategoryTotals.length} operational expense accounts · Total PKR {formatPKR(totalExpenses)}
          </p>
        </div>

        <div className="max-h-[540px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 text-right font-semibold">Period Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {allCategoryTotals.map((row) => (
                <tr
                  key={row.category}
                  onClick={() =>
                    setCategoryFilter((prev) =>
                      prev === row.category ? 'ALL' : row.category
                    )
                  }
                  className={`cursor-pointer transition hover:bg-slate-800/40 ${
                    categoryFilter === row.category ? 'bg-emerald-500/10' : ''
                  }`}
                >
                  <td className="px-4 py-2.5 font-medium text-slate-200">{row.category}</td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                      row.amount > 0 ? 'font-semibold text-white' : 'text-slate-600'
                    }`}
                  >
                    {row.amount > 0 ? formatPKR(row.amount) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expense Ledger Entries */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Recorded Expense Vouchers
            </h2>
            <p className="text-xs text-slate-400">
              {categoryFilter === 'ALL'
                ? 'Showing all expense vouchers'
                : `Filtered by: ${categoryFilter}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {categoryFilter !== 'ALL' && (
              <button
                onClick={() => setCategoryFilter('ALL')}
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Clear Filter
              </button>
            )}
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              onClick={onOpenAddExpense}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 text-right font-semibold">Amount (PKR)</th>
                <th className="px-4 py-3 text-center font-semibold">Proof</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredExpenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                    {formatDisplayDate(exp.date)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-white">{exp.category}</td>
                  <td className="px-4 py-3 text-slate-400">{exp.description || '—'}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-rose-400 tabular-nums">
                    {formatPKR(exp.amount)}
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <ProofRowButton
                      proof={exp.proof}
                      onView={() => onViewExpenseProof(exp)}
                      onQuickAttach={(file) => onAttachExpenseProof(exp, file)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      onClick={() => onEditExpense(exp)}
                      className="mr-1 rounded p-1 text-slate-400 hover:bg-amber-500/10 hover:text-amber-300"
                      title="Edit expense voucher"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteExpense(exp.id)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      title="Delete expense voucher"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No expense entries recorded for this selection.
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
