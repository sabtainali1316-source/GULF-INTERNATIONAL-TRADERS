import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { LedgerState } from '../../types/ledger';
import { computePartyBalances, getSaleGrossTotal } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookSummaryPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtExcelDate,
  getWorkbookDates,
} from './sheetHelpers';

interface SummarySheetProps {
  state: LedgerState;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const SummarySheet: React.FC<SummarySheetProps> = ({
  state,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [showBlankRows, setShowBlankRows] = useState(true);

  const allDates = useMemo(() => getWorkbookDates(state), [state]);

  const dateWiseRows = useMemo(() => {
    const map = new Map<string, { cash: number; credit: number }>();
    for (const d of allDates) map.set(d, { cash: 0, credit: 0 });
    for (const s of state.sales) {
      const cur = map.get(s.date) || { cash: 0, credit: 0 };
      const gross = getSaleGrossTotal(s);
      if (s.mode === 'cash') cur.cash += gross;
      else cur.credit += gross;
      map.set(s.date, cur);
    }
    return allDates.map((d) => {
      const v = map.get(d) || { cash: 0, credit: 0 };
      return {
        date: d,
        cashSales: v.cash,
        creditSales: v.credit,
        totalSales: v.cash + v.credit,
      };
    });
  }, [allDates, state.sales]);

  const visibleDateRows = useMemo(
    () => (showBlankRows ? dateWiseRows : dateWiseRows.filter((r) => r.totalSales > 0)),
    [showBlankRows, dateWiseRows]
  );

  const dateTotals = useMemo(() => {
    const cash = dateWiseRows.reduce((a, r) => a + r.cashSales, 0);
    const credit = dateWiseRows.reduce((a, r) => a + r.creditSales, 0);
    const total = cash + credit;
    const cashPct = total > 0 ? (cash / total) * 100 : 0;
    const creditPct = total > 0 ? (credit / total) * 100 : 0;
    return { cash, credit, total, cashPct, creditPct };
  }, [dateWiseRows]);

  const customerBalances = useMemo(() => computePartyBalances(state), [state]);
  const totalReceivable = useMemo(
    () => customerBalances.reduce((a, c) => a + c.closingBalance, 0),
    [customerBalances]
  );

  const handlePrint = useCallback(() => {
    const html = buildWorkbookSummaryPrintHtml(state, { fullMonth: showBlankRows });
    onPrintReport({
      title: 'Date Wise & Customer Wise Summary — December 2026',
      subtitle: state.config.companyName,
      filename: 'summary-dec-2026.html',
      html,
    });
  }, [state, showBlankRows, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const maxLen = Math.max(visibleDateRows.length, customerBalances.length);
    const rows: (string | number)[][] = [
      ['Date Wise', '', '', '', '', 'Customer Wise', '', ''],
      ['Date', 'Cash Sales', 'Credit Sales', 'Total Sales', '', 'Customers', 'Balances', 'Sr #'],
    ];
    for (let i = 0; i < maxLen; i++) {
      const dr = visibleDateRows[i];
      const cr = customerBalances[i];
      rows.push([
        dr ? fmtExcelDate(dr.date) : '',
        dr ? dr.cashSales || '' : '',
        dr ? dr.creditSales || '' : '',
        dr ? dr.totalSales || '' : '',
        '',
        cr ? cr.party.name : '',
        cr ? cr.closingBalance : '',
        cr ? cr.party.srNo : '',
      ]);
    }
    rows.push([
      'Total',
      dateTotals.cash,
      dateTotals.credit,
      dateTotals.total,
      '',
      'Total Receivables',
      totalReceivable,
      '',
    ]);
    rows.push([
      'Share %',
      `${dateTotals.cashPct.toFixed(2)}%`,
      `${dateTotals.creditPct.toFixed(2)}%`,
      '100.00%',
      '',
      '',
      '',
      '',
    ]);
    downloadCsvFile('December-2026-Lahore-Summary.csv', rows);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/90 px-3 py-2">
        <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
          <button
            onClick={() => setShowBlankRows(false)}
            className={`px-2.5 py-1 whitespace-nowrap ${
              !showBlankRows ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Active Dates Only
          </button>
          <button
            onClick={() => setShowBlankRows(true)}
            className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
              showBlankRows ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Full Month (1–31 Dec)
          </button>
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
        </div>
      </div>

      {/* Exact PDF Page 8 Two Side-by-Side Tables */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        {/* LEFT TABLE: Date Wise */}
        <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-950">
          <table className="w-full border-collapse text-[11.5px] leading-tight">
            <thead>
              <tr>
                <th colSpan={4} className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-center text-sm`}>
                  {state.config.companyName}
                </th>
              </tr>
              <tr>
                <th colSpan={4} className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-3 py-1.5 text-center text-xs uppercase tracking-wider`}>
                  Date Wise
                </th>
              </tr>
              <tr className="text-[11px]">
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[96px] px-2.5 py-1.5 text-center`}>Date</th>
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-right`}>Cash Sales</th>
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-right`}>Credit Sales</th>
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-right`}>Total Sales</th>
              </tr>
            </thead>
            <tbody>
              {visibleDateRows.map((r, i) => (
                <tr
                  key={r.date}
                  className={`${
                    r.totalSales > 0
                      ? 'bg-slate-900 text-slate-100'
                      : i % 2 === 0
                        ? 'bg-slate-900/75'
                        : 'bg-slate-900/45'
                  } hover:bg-slate-800/45`}
                >
                  <td className={`${SHEET_BORDER} px-2.5 py-1 text-center font-mono text-[11px] text-cyan-100 whitespace-nowrap`}>
                    {fmtExcelDate(r.date)}
                  </td>
                  <td
                    className={`${SHEET_BORDER} px-2.5 py-1 text-right font-mono tabular-nums ${
                      r.cashSales > 0 ? 'font-medium text-emerald-300' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(r.cashSales)}
                  </td>
                  <td
                    className={`${SHEET_BORDER} px-2.5 py-1 text-right font-mono tabular-nums ${
                      r.creditSales > 0 ? 'font-medium text-sky-300' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(r.creditSales)}
                  </td>
                  <td
                    className={`${SHEET_BORDER} px-2.5 py-1 text-right font-mono tabular-nums ${
                      r.totalSales > 0 ? 'font-semibold text-white' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(r.totalSales)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={SHEET_TOTAL_ROW}>
                <td className={`${SHEET_BORDER} px-2.5 py-2 text-center uppercase`}>Total</td>
                <td className={`${SHEET_BORDER} px-2.5 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                  {fmtAcct(dateTotals.cash, true)}
                </td>
                <td className={`${SHEET_BORDER} px-2.5 py-2 text-right font-mono tabular-nums text-sky-300`}>
                  {fmtAcct(dateTotals.credit, true)}
                </td>
                <td className={`${SHEET_BORDER} px-2.5 py-2 text-right font-mono tabular-nums text-white`}>
                  {fmtAcct(dateTotals.total, true)}
                </td>
              </tr>
              <tr className="bg-[#0d303b] font-semibold text-slate-100">
                <td className={`${SHEET_BORDER} px-2.5 py-1.5 text-center text-[10.5px] text-slate-300`}>
                  % Share
                </td>
                <td className={`${SHEET_BORDER} px-2.5 py-1.5 text-right font-mono tabular-nums text-emerald-200`}>
                  {dateTotals.cashPct.toFixed(2)}%
                </td>
                <td className={`${SHEET_BORDER} px-2.5 py-1.5 text-right font-mono tabular-nums text-sky-200`}>
                  {dateTotals.creditPct.toFixed(2)}%
                </td>
                <td className={`${SHEET_BORDER} px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-200`}>
                  100.00%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* RIGHT TABLE: Customer Wise */}
        <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-950">
          <table className="w-full border-collapse text-[11.5px] leading-tight">
            <thead>
              <tr>
                <th colSpan={3} className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-center text-sm`}>
                  Lahore Branch · {state.config.managerName}
                </th>
              </tr>
              <tr>
                <th colSpan={3} className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-3 py-1.5 text-center text-xs uppercase tracking-wider`}>
                  Customer Wise
                </th>
              </tr>
              <tr className="text-[11px]">
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-3 py-1.5 text-left`}>Customers</th>
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[130px] px-3 py-1.5 text-right`}>Balances</th>
                <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[66px] px-2 py-1.5 text-center`}>Sr #</th>
              </tr>
            </thead>
            <tbody>
              {customerBalances.map((row, i) => (
                <tr
                  key={row.party.id}
                  className={`${i % 2 === 0 ? 'bg-slate-900/90' : 'bg-slate-900/55'} hover:bg-slate-800/45`}
                >
                  <td className={`${SHEET_BORDER} px-3 py-1.5 text-left font-medium text-slate-100`}>
                    {row.party.name}
                  </td>
                  <td
                    className={`${SHEET_BORDER} px-3 py-1.5 text-right font-mono tabular-nums ${
                      row.closingBalance > 0 ? 'font-semibold text-amber-200' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(row.closingBalance)}
                  </td>
                  <td className={`${SHEET_BORDER} px-2 py-1.5 text-center font-mono text-slate-400`}>
                    {row.party.srNo}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={SHEET_TOTAL_ROW}>
                <td className={`${SHEET_BORDER} px-3 py-2 text-left text-xs uppercase`}>
                  Total Balance Receivable
                </td>
                <td className={`${SHEET_BORDER} px-3 py-2 text-right font-mono tabular-nums text-sm text-amber-300`}>
                  {fmtAcct(totalReceivable, true)}
                </td>
                <td className={`${SHEET_BORDER} px-2 py-2 text-center font-mono text-slate-300`}>
                  {customerBalances.length}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
