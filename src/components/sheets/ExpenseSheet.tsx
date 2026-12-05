import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2 } from 'lucide-react';
import { LedgerState } from '../../types/ledger';
import { getAllActiveDates } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookExpenseSheetPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtExcelDate,
  getWorkbookDates,
} from './sheetHelpers';

interface ExpenseSheetProps {
  state: LedgerState;
  onOpenAddExpense: (date?: string) => void;
  onDeleteExpense: (id: string) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const ExpenseSheet: React.FC<ExpenseSheetProps> = ({
  state,
  onOpenAddExpense,
  onDeleteExpense,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [dateScope, setDateScope] = useState<'active' | 'full'>('full');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const activeDates = useMemo(() => {
    const active = getAllActiveDates(state);
    return active.length > 0 ? active : ['2026-12-01'];
  }, [state]);

  const visibleDates = useMemo(
    () => (dateScope === 'full' ? allDates : activeDates),
    [dateScope, allDates, activeDates]
  );

  // All 18 exact Excel expense category columns + any extra custom/synced category
  const categories = useMemo(() => {
    const base = [...state.config.expenseCategories];
    const extras = new Set<string>();
    for (const e of state.expenses) {
      if (!base.includes(e.category)) extras.add(e.category);
    }
    return [...base, ...Array.from(extras)];
  }, [state.config.expenseCategories, state.expenses]);

  // Matrix lookup: date__category -> total amount
  const cellMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of state.expenses) {
      const key = `${e.date}__${e.category}`;
      map.set(key, (map.get(key) || 0) + e.amount);
    }
    return map;
  }, [state.expenses]);

  const colTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of categories) {
      map.set(
        cat,
        state.expenses
          .filter((e) => e.category === cat)
          .reduce((a, e) => a + e.amount, 0)
      );
    }
    return map;
  }, [categories, state.expenses]);

  const grandTotal = useMemo(
    () => state.expenses.reduce((a, e) => a + e.amount, 0),
    [state.expenses]
  );

  const handlePrint = useCallback(() => {
    const html = buildWorkbookExpenseSheetPrintHtml(state, { fullMonth: dateScope === 'full' });
    onPrintReport({
      title: 'Expense Sheet — December 2026',
      subtitle: `${state.config.companyName} · ${categories.length} expense heads`,
      filename: 'expense-sheet-dec-2026.html',
      html,
    });
  }, [state, dateScope, categories.length, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [['Date', ...categories, 'Total']];
    visibleDates.forEach((d) => {
      let rowSum = 0;
      const cells = categories.map((c) => {
        const v = cellMap.get(`${d}__${c}`) || 0;
        rowSum += v;
        return v || '';
      });
      rows.push([fmtExcelDate(d), ...cells, rowSum || '']);
    });
    rows.push(['Total', ...categories.map((c) => colTotals.get(c) || ''), grandTotal]);
    downloadCsvFile('December-2026-Lahore-Expense-Sheet.csv', rows);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
            <button
              onClick={() => setDateScope('active')}
              className={`px-2.5 py-1 whitespace-nowrap ${
                dateScope === 'active' ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Active Days ({activeDates.length})
            </button>
            <button
              onClick={() => setDateScope('full')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
                dateScope === 'full' ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Full Month (1–31 Dec)
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            Total Expenses: <span className="font-mono font-semibold text-rose-300">{fmtAcct(grandTotal, true)} PKR</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            onClick={() => onOpenAddExpense()}
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Expense
          </button>
        </div>
      </div>

      {/* Exact PDF Page 7 Daily 18-Column Expense Matrix */}
      <div className="overflow-auto max-h-[calc(100vh-235px)] rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11px] leading-tight">
          <thead className="sticky top-0 z-20">
            <tr>
              <th
                colSpan={categories.length + 2}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-left text-sm`}
              >
                {state.config.companyName} — Expense Sheet (December 2026)
              </th>
            </tr>
            <tr className="text-[10.5px]">
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 w-[86px] px-2 py-2 text-center`}>
                Date
              </th>
              {categories.map((cat) => (
                <th
                  key={cat}
                  className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[82px] px-1.5 py-2 text-center leading-snug`}
                >
                  {cat}
                </th>
              ))}
              <th className={`${SHEET_BORDER} bg-[#0b3845] sticky right-0 z-30 min-w-[86px] px-2 py-2 text-right font-bold text-rose-200`}>
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {visibleDates.map((d, rIdx) => {
              let rowTotal = 0;
              for (const cat of categories) {
                rowTotal += cellMap.get(`${d}__${cat}`) || 0;
              }
              const rowCls =
                rowTotal > 0
                  ? 'bg-rose-950/20'
                  : rIdx % 2 === 0
                    ? 'bg-slate-900/90'
                    : 'bg-slate-900/55';

              return (
                <tr key={d} className={`${rowCls} hover:bg-slate-800/45`}>
                  <td
                    onClick={() => onOpenAddExpense(d)}
                    title={`Click to add expense on ${fmtExcelDate(d)}`}
                    className={`${SHEET_BORDER} sticky left-0 z-10 cursor-pointer bg-[#0d2530] px-2 py-1 text-center font-mono text-[10.5px] text-cyan-100 hover:bg-[#133848] whitespace-nowrap`}
                  >
                    {fmtExcelDate(d)}
                  </td>
                  {categories.map((cat) => {
                    const val = cellMap.get(`${d}__${cat}`) || 0;
                    return (
                      <td
                        key={cat}
                        onClick={() => onOpenAddExpense(d)}
                        title={`Add ${cat} expense on ${fmtExcelDate(d)}`}
                        className={`${SHEET_BORDER} cursor-pointer px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                          val > 0 ? 'font-semibold text-rose-200 bg-rose-950/35' : 'text-slate-700'
                        }`}
                      >
                        {fmtAcct(val)}
                      </td>
                    );
                  })}
                  <td
                    className={`${SHEET_BORDER} sticky right-0 z-10 bg-[#0e323d] px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                      rowTotal > 0 ? 'font-bold text-rose-200' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(rowTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className={SHEET_TOTAL_ROW}>
              <td className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#123c49] px-2 py-2 text-center text-xs uppercase`}>
                Total
              </td>
              {categories.map((cat) => {
                const t = colTotals.get(cat) || 0;
                return (
                  <td
                    key={cat}
                    className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                      t > 0 ? 'text-rose-200' : 'text-slate-500'
                    }`}
                  >
                    {fmtAcct(t)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} sticky right-0 z-30 bg-[#0d303b] px-2 py-2 text-right font-mono tabular-nums text-rose-300`}>
                {fmtAcct(grandTotal, true)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Voucher Details List (for quick audit & deletion) */}
      {state.expenses.length > 0 && (
        <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-900">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th colSpan={5} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-left uppercase tracking-wider`}>
                  Recorded Expense Vouchers ({state.expenses.length})
                </th>
              </tr>
              <tr className="bg-slate-800/80 text-slate-300">
                <th className={`${SHEET_BORDER} w-[96px] px-2 py-1 text-left`}>Date</th>
                <th className={`${SHEET_BORDER} w-[180px] px-2 py-1 text-left`}>Expense Head</th>
                <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Description / Note</th>
                <th className={`${SHEET_BORDER} w-[110px] px-2 py-1 text-right`}>Amount (PKR)</th>
                <th className={`${SHEET_BORDER} no-print w-8 px-1 py-1`} />
              </tr>
            </thead>
            <tbody>
              {state.expenses
                .slice()
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((e) => (
                  <tr key={e.id} className="hover:bg-slate-800/40">
                    <td className={`${SHEET_BORDER} px-2 py-1 font-mono whitespace-nowrap`}>{fmtExcelDate(e.date)}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 font-medium text-white whitespace-nowrap`}>{e.category}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-slate-300`}>{e.description || '-'}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums font-semibold text-rose-200`}>
                      {fmtAcct(e.amount, true)}
                    </td>
                    <td className={`${SHEET_BORDER} no-print px-1 py-1 text-center`}>
                      <button
                        onClick={() => onDeleteExpense(e.id)}
                        title="Delete expense voucher"
                        className="text-rose-300 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
