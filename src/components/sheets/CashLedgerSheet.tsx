import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2 } from 'lucide-react';
import { DepositChannel, DepositEntry, LedgerState } from '../../types/ledger';
import { getAllActiveDates } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookCashLedgerPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_TOTAL_ROW,
  computeCashRowsForDates,
  downloadCsvFile,
  fmtAcct,
  fmtSlashShortDate,
  getWorkbookDates,
} from './sheetHelpers';

interface CashLedgerSheetProps {
  state: LedgerState;
  onOpenNewDeposit: (date?: string) => void;
  onDeleteDeposit: (id: string) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

const CHANNEL_ROWS: {
  channel: DepositChannel;
  label: string;
  rowClass: string;
  numClass: string;
}[] = [
  {
    channel: 'Counter Cash',
    label: 'Cash Deposit',
    rowClass: 'bg-slate-900 text-slate-200',
    numClass: 'text-slate-200',
  },
  {
    channel: 'BAH',
    label: 'Online Transfer to BAH',
    rowClass: 'bg-emerald-950/50 text-emerald-100',
    numClass: 'text-emerald-200',
  },
  {
    channel: 'MBL',
    label: 'Online Transfer to MBL',
    rowClass: 'bg-fuchsia-950/40 text-fuchsia-100',
    numClass: 'text-fuchsia-200',
  },
  {
    channel: 'JazzCash',
    label: 'Jazz Cash',
    rowClass: 'bg-amber-950/40 text-amber-100',
    numClass: 'text-amber-200',
  },
];

const TRANCHE_COLS = Array.from({ length: 20 }, (_, i) => i + 1);

export const CashLedgerSheet: React.FC<CashLedgerSheetProps> = ({
  state,
  onOpenNewDeposit,
  onDeleteDeposit,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [scope, setScope] = useState<'active' | 'full'>('active');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const activeDates = useMemo(() => {
    const active = getAllActiveDates(state);
    return active.length > 0 ? active : ['2026-12-01'];
  }, [state]);

  const fullMonthCashRows = useMemo(
    () => computeCashRowsForDates(state, allDates),
    [state, allDates]
  );

  const visibleRows = useMemo(() => {
    if (scope === 'full') return fullMonthCashRows;
    const activeSet = new Set(activeDates);
    // Always include Dec 1 so Opening Balance row appears right at top
    if (allDates[0]) activeSet.add(allDates[0]);
    return fullMonthCashRows.filter((r) => activeSet.has(r.date));
  }, [scope, fullMonthCashRows, activeDates, allDates]);

  const depositsByDateAndChannel = useMemo(() => {
    const map = new Map<string, DepositEntry[]>();
    for (const d of state.deposits) {
      const key = `${d.date}__${d.channel}`;
      const list = map.get(key) || [];
      list.push(d);
      map.set(key, list);
    }
    return map;
  }, [state.deposits]);

  const maxVisibleTranches = useMemo(() => {
    let max = 10;
    for (const row of visibleRows) {
      for (const ch of CHANNEL_ROWS) {
        const len = (depositsByDateAndChannel.get(`${row.date}__${ch.channel}`) || []).length;
        if (len > max) max = len;
      }
    }
    return scope === 'full' ? 20 : Math.min(20, Math.max(10, max));
  }, [visibleRows, depositsByDateAndChannel, scope]);

  const [showAll20, setShowAll20] = useState(true);
  const trancheCols = showAll20 ? TRANCHE_COLS : TRANCHE_COLS.slice(0, maxVisibleTranches);

  const totals = useMemo(() => {
    let cashIn = 0;
    let cashOut = 0;
    for (const r of fullMonthCashRows) {
      cashIn += r.cashSales + r.receivedFromDebtors;
      cashOut += r.expenses + r.cashDeposit + r.cashPurchases;
    }
    const closing = state.config.openingCashBalance + cashIn - cashOut;
    return { cashIn, cashOut, closing };
  }, [fullMonthCashRows, state.config.openingCashBalance]);

  const handlePrint = useCallback(() => {
    const html = buildWorkbookCashLedgerPrintHtml(state, { fullMonth: scope === 'full' });
    onPrintReport({
      title: 'Cash Ledger — December 2026',
      subtitle: `${state.config.companyName} · ${scope === 'full' ? 'Full Month (1–31 Dec)' : 'Active Days'}`,
      filename: `cash-ledger-dec-2026-${scope}.html`,
      html,
    });
  }, [state, scope, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [
      [state.config.companyName, '', '', '', '', '', 'Cash Deposit Detail'],
      [
        'Date',
        'Particulars',
        'Cash In',
        'Cash Out',
        'Balance',
        '',
        'Particulars',
        'Deposit',
        'Sum',
        ...TRANCHE_COLS.map(String),
      ],
    ];

    visibleRows.forEach((row, idx) => {
      const isFirstDay = idx === 0 && row.date === allDates[0];
      if (isFirstDay) {
        rows.push([
          fmtSlashShortDate(row.date),
          'Opening Balance',
          '',
          '',
          row.openingBalance,
          '',
          '',
          '',
          '',
        ]);
      }

      const b1 = row.openingBalance + row.cashSales;
      const b2 = b1 - row.expenses;
      const b3 = b2 + row.receivedFromDebtors;
      const b4 = b3 - row.cashDeposit;
      const b5 = b4 - row.cashPurchases;

      const leftLines: [string, number | '', number | '', number][] = [
        ['Cash Sales', row.cashSales || '', '', b1],
        ['Expenses', '', row.expenses || '', b2],
        ['Received From Debtors', row.receivedFromDebtors || '', '', b3],
        ['Cash Deposit', '', row.cashDeposit || '', b4],
        ['Cash Purchases', '', row.cashPurchases || '', b5],
      ];

      leftLines.forEach((l, li) => {
        const ch = CHANNEL_ROWS[li];
        const entries = ch ? depositsByDateAndChannel.get(`${row.date}__${ch.channel}`) || [] : [];
        const sum = entries.reduce((a, e) => a + e.amount, 0);
        const rightCells = ch
          ? [
              ch.label,
              sum || '',
              sum || '',
              ...TRANCHE_COLS.map((_, ti) => entries[ti]?.amount ?? ''),
            ]
          : ['Total', row.cashDeposit || '', row.cashDeposit || ''];

        rows.push([
          !isFirstDay && li === 0 ? fmtSlashShortDate(row.date) : '',
          l[0],
          l[1],
          l[2],
          l[3],
          '',
          ...rightCells,
        ]);
      });
    });

    rows.push(['', 'Total', totals.cashIn, totals.cashOut, '']);
    rows.push(['', 'Closing balance', '', '', totals.closing]);

    downloadCsvFile(`December-2026-Lahore-Cash-Ledger-${scope}.csv`, rows);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact Excel Sheet Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
            <button
              onClick={() => setScope('active')}
              className={`px-2.5 py-1 whitespace-nowrap transition ${
                scope === 'active'
                  ? 'bg-[#155a6d] text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Active Days ({activeDates.length})
            </button>
            <button
              onClick={() => setScope('full')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap transition ${
                scope === 'full'
                  ? 'bg-[#155a6d] text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Full Month (1–31 Dec)
            </button>
          </div>

          <button
            onClick={() => setShowAll20((v) => !v)}
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
          >
            {showAll20 ? 'Cols 1–20' : `Cols 1–${maxVisibleTranches}`}
          </button>

          <span className="hidden text-[11px] text-slate-400 lg:inline">
            Opening: <span className="font-mono text-slate-200">{fmtAcct(state.config.openingCashBalance, true)}</span>
            {' · '}
            Closing: <span className="font-mono font-semibold text-emerald-300">{fmtAcct(totals.closing, true)}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            onClick={() => onOpenNewDeposit()}
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Deposit
          </button>
        </div>
      </div>

      {/* Exact Page 1 Side-by-Side Excel Grid */}
      <div className="overflow-auto max-h-[calc(100vh-172px)] rounded border border-slate-700/80 bg-slate-950 shadow-inner">
        <table className="w-max min-w-full border-collapse text-[11.5px] leading-tight">
          <thead className="sticky top-0 z-20">
            {/* Top Company Banner Row */}
            <tr>
              <th
                colSpan={5}
                className={`${SHEET_BORDER} ${SHEET_BANNER} sticky left-0 z-30 px-3 py-2 text-center text-sm`}
              >
                {state.config.companyName}
              </th>
              <th className="w-2.5 border-y border-slate-800 bg-slate-950 p-0" />
              <th
                colSpan={3 + trancheCols.length}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-left text-sm`}
              >
                {state.config.branchName} · December 2026 ({state.config.managerName})
              </th>
            </tr>

            {/* Section Header Row */}
            <tr>
              <th
                colSpan={5}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} sticky left-0 z-30 px-3 py-1.5 text-center text-xs uppercase tracking-wider`}
              >
                Cash Ledger
              </th>
              <th className="w-2.5 border-y border-slate-800 bg-slate-950 p-0" />
              <th
                colSpan={3 + trancheCols.length}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-3 py-1.5 text-left text-xs uppercase tracking-wider`}
              >
                Cash Deposit Detail
              </th>
            </tr>

            {/* Column Header Row */}
            <tr className="text-[11px]">
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 w-[68px] px-2 py-1.5 text-center`}>
                Date
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-[68px] z-30 w-[162px] px-2 py-1.5 text-left`}>
                Particulars
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[92px] px-2 py-1.5 text-right`}>
                Cash In
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[92px] px-2 py-1.5 text-right`}>
                Cash Out
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[96px] px-2 py-1.5 text-right`}>
                Balance
              </th>
              <th className="w-2.5 bg-slate-950 p-0" />
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[166px] px-2 py-1.5 text-left`}>
                Particulars
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[88px] px-2 py-1.5 text-right`}>
                Deposit
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} w-[88px] px-2 py-1.5 text-right`}>
                Sum
              </th>
              {trancheCols.map((n) => (
                <th
                  key={n}
                  className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[74px] px-1.5 py-1.5 text-center font-mono`}
                >
                  {n}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visibleRows.map((row, idx) => {
              const isFirstDay = idx === 0 && row.date === allDates[0];
              const balAfterSales = row.openingBalance + row.cashSales;
              const balAfterExp = balAfterSales - row.expenses;
              const balAfterDebtors = balAfterExp + row.receivedFromDebtors;
              const balAfterDep = balAfterDebtors - row.cashDeposit;
              const balAfterPurch = balAfterDep - row.cashPurchases;

              const leftEntries: {
                label: string;
                cashIn: number;
                cashOut: number;
                balance: number;
              }[] = [
                { label: 'Cash Sales', cashIn: row.cashSales, cashOut: 0, balance: balAfterSales },
                { label: 'Expenses', cashIn: 0, cashOut: row.expenses, balance: balAfterExp },
                {
                  label: 'Received From Debtors',
                  cashIn: row.receivedFromDebtors,
                  cashOut: 0,
                  balance: balAfterDebtors,
                },
                {
                  label: 'Cash Deposit',
                  cashIn: 0,
                  cashOut: row.cashDeposit,
                  balance: balAfterDep,
                },
                {
                  label: 'Cash Purchases',
                  cashIn: 0,
                  cashOut: row.cashPurchases,
                  balance: balAfterPurch,
                },
              ];

              const rowSpanCount = isFirstDay ? 6 : 5;
              const dayStripe = idx % 2 === 0 ? 'bg-slate-900/95' : 'bg-slate-900/60';
              const dayDivider = 'border-b-2 border-b-slate-600/90';

              return (
                <React.Fragment key={row.date}>
                  {/* Opening Balance row on Day 1 (matches PDF Page 1 exact layout) */}
                  {isFirstDay && (
                    <tr className="bg-slate-800/75 font-semibold text-white">
                      <td
                        rowSpan={rowSpanCount}
                        className={`${SHEET_BORDER} ${dayDivider} sticky left-0 z-10 bg-[#0d2530] px-1.5 py-1 text-center align-middle font-mono text-[11px] font-semibold text-cyan-100 whitespace-nowrap`}
                      >
                        <div>{fmtSlashShortDate(row.date)}</div>
                        <button
                          onClick={() => onOpenNewDeposit(row.date)}
                          title={`Add deposit on ${fmtSlashShortDate(row.date)}`}
                          className="no-print mt-1 inline-flex items-center rounded border border-cyan-500/30 bg-cyan-950/60 px-1 py-0.5 text-[9.5px] font-medium text-cyan-200 hover:bg-cyan-900/60"
                        >
                          +Dep
                        </button>
                      </td>
                      <td
                        className={`${SHEET_BORDER} sticky left-[68px] z-10 bg-slate-800/95 px-2 py-1 text-left font-semibold text-white whitespace-nowrap`}
                      >
                        Opening Balance
                      </td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-slate-500`}>
                        -
                      </td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-slate-500`}>
                        -
                      </td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums font-bold text-white`}>
                        {fmtAcct(row.openingBalance, true)}
                      </td>
                      <td className="w-2.5 bg-slate-950 p-0" />
                      <td
                        colSpan={3 + trancheCols.length}
                        className={`${SHEET_BORDER} bg-slate-900/40 px-2 py-1 text-[10.5px] text-slate-400`}
                      >
                        Tranches for {fmtSlashShortDate(row.date)} (hover any amount to delete)
                      </td>
                    </tr>
                  )}

                  {leftEntries.map((entry, li) => {
                    const isLastOfDay = li === leftEntries.length - 1;
                    const bottomCls = isLastOfDay ? dayDivider : '';
                    const channelDef = CHANNEL_ROWS[li];
                    const channelDeposits = channelDef
                      ? depositsByDateAndChannel.get(`${row.date}__${channelDef.channel}`) || []
                      : [];
                    const channelSum = channelDeposits.reduce((a, d) => a + d.amount, 0);

                    return (
                      <tr key={`${row.date}-${entry.label}`} className={`${dayStripe} hover:bg-slate-800/50`}>
                        {/* Merged Date Cell for Days 2..31 */}
                        {!isFirstDay && li === 0 && (
                          <td
                            rowSpan={rowSpanCount}
                            className={`${SHEET_BORDER} ${dayDivider} sticky left-0 z-10 bg-[#0d2530] px-1.5 py-1 text-center align-middle font-mono text-[11px] font-semibold text-cyan-100 whitespace-nowrap`}
                          >
                            <div>{fmtSlashShortDate(row.date)}</div>
                            <button
                              onClick={() => onOpenNewDeposit(row.date)}
                              title={`Add deposit on ${fmtSlashShortDate(row.date)}`}
                              className="no-print mt-1 inline-flex items-center rounded border border-cyan-500/30 bg-cyan-950/60 px-1 py-0.5 text-[9.5px] font-medium text-cyan-200 hover:bg-cyan-900/60"
                            >
                              +Dep
                            </button>
                          </td>
                        )}

                        <td
                          className={`${SHEET_BORDER} ${bottomCls} sticky left-[68px] z-10 ${dayStripe} px-2 py-1 text-left text-slate-200 whitespace-nowrap`}
                        >
                          {entry.label}
                        </td>
                        <td
                          className={`${SHEET_BORDER} ${bottomCls} px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            entry.cashIn > 0 ? 'font-medium text-emerald-300' : 'text-slate-600'
                          }`}
                        >
                          {fmtAcct(entry.cashIn)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} ${bottomCls} px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            entry.cashOut > 0 ? 'font-medium text-rose-300' : 'text-slate-600'
                          }`}
                        >
                          {fmtAcct(entry.cashOut)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} ${bottomCls} px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            isLastOfDay ? 'font-bold text-white bg-slate-800/40' : 'text-slate-200'
                          }`}
                        >
                          {fmtAcct(entry.balance, true)}
                        </td>

                        {/* Gap separator column */}
                        <td className="w-2.5 bg-slate-950 p-0" />

                        {/* Right Side: Cash Deposit Detail (4 channels + Day Total row) */}
                        {channelDef ? (
                          <>
                            <td
                              className={`${SHEET_BORDER} ${channelDef.rowClass} px-2 py-1 text-left whitespace-nowrap font-medium`}
                            >
                              {channelDef.label}
                            </td>
                            <td
                              className={`${SHEET_BORDER} ${channelDef.rowClass} px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                                channelSum > 0 ? `font-semibold ${channelDef.numClass}` : 'text-slate-600'
                              }`}
                            >
                              {fmtAcct(channelSum)}
                            </td>
                            <td
                              className={`${SHEET_BORDER} ${channelDef.rowClass} px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                                channelSum > 0 ? channelDef.numClass : 'text-slate-600'
                              }`}
                            >
                              {fmtAcct(channelSum)}
                            </td>
                            {trancheCols.map((colNum, ti) => {
                              const dep = channelDeposits[ti];
                              return (
                                <td
                                  key={colNum}
                                  title={
                                    dep
                                      ? `${dep.reference || dep.channel} · ${dep.mode}${dep.partyNote ? ` · ${dep.partyNote}` : ''}`
                                      : undefined
                                  }
                                  className={`${SHEET_BORDER} ${channelDef.rowClass} group relative px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap`}
                                >
                                  {dep ? (
                                    <span className="inline-flex items-center justify-end gap-1">
                                      <span className={channelDef.numClass}>{fmtAcct(dep.amount)}</span>
                                      <button
                                        onClick={() => onDeleteDeposit(dep.id)}
                                        title={`Delete ${dep.reference || 'deposit'} (${fmtAcct(dep.amount)})`}
                                        className="no-print hidden rounded p-0.5 text-rose-300 hover:bg-rose-500/25 group-hover:inline-flex"
                                      >
                                        <Trash2 className="h-2.5 w-2.5" />
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="text-slate-700/70">&nbsp;</span>
                                  )}
                                </td>
                              );
                            })}
                          </>
                        ) : (
                          <>
                            <td
                              className={`${SHEET_BORDER} ${bottomCls} bg-slate-800/80 px-2 py-1 text-left font-semibold text-slate-100 whitespace-nowrap`}
                            >
                              Total Deposit ({fmtSlashShortDate(row.date)})
                            </td>
                            <td
                              className={`${SHEET_BORDER} ${bottomCls} bg-slate-800/80 px-2 py-1 text-right font-mono tabular-nums font-bold text-white whitespace-nowrap`}
                            >
                              {fmtAcct(row.cashDeposit)}
                            </td>
                            <td
                              className={`${SHEET_BORDER} ${bottomCls} bg-slate-800/80 px-2 py-1 text-right font-mono tabular-nums font-bold text-white whitespace-nowrap`}
                            >
                              {fmtAcct(row.cashDeposit)}
                            </td>
                            {trancheCols.map((colNum) => (
                              <td
                                key={colNum}
                                className={`${SHEET_BORDER} ${bottomCls} bg-slate-900/50 px-1.5 py-1`}
                              />
                            ))}
                          </>
                        )}
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className={SHEET_TOTAL_ROW}>
              <td
                colSpan={2}
                className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#123c49] px-2 py-2 text-left text-xs uppercase tracking-wide`}
              >
                Total
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                {fmtAcct(totals.cashIn, true)}
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-rose-300`}>
                {fmtAcct(totals.cashOut, true)}
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-slate-400`}>
                -
              </td>
              <td className="w-2.5 bg-slate-950 p-0" />
              <td
                className={`${SHEET_BORDER} px-2 py-2 text-left text-xs uppercase tracking-wide`}
              >
                Grand Total Deposits
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-white`}>
                {fmtAcct(
                  fullMonthCashRows.reduce((a, r) => a + r.cashDeposit, 0),
                  true
                )}
              </td>
              <td
                colSpan={1 + trancheCols.length}
                className={`${SHEET_BORDER} px-2 py-2 text-left text-[11px] font-normal text-slate-300`}
              >
                BAH: <span className="font-mono text-emerald-200">{fmtAcct(fullMonthCashRows.reduce((a, r) => a + r.bahDeposit, 0), true)}</span>
                {' · '}
                MBL: <span className="font-mono text-fuchsia-200">{fmtAcct(fullMonthCashRows.reduce((a, r) => a + r.mblDeposit, 0), true)}</span>
                {' · '}
                JazzCash: <span className="font-mono text-amber-200">{fmtAcct(fullMonthCashRows.reduce((a, r) => a + r.jazzCashDeposit, 0), true)}</span>
                {' · '}
                Counter Cash: <span className="font-mono text-slate-100">{fmtAcct(fullMonthCashRows.reduce((a, r) => a + r.counterDeposit, 0), true)}</span>
              </td>
            </tr>
            <tr className="bg-[#0d303b] font-bold text-white">
              <td
                colSpan={2}
                className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#0d303b] px-2 py-2 text-left text-xs uppercase tracking-wide`}
              >
                Closing balance
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2`} />
              <td className={`${SHEET_BORDER} px-2 py-2`} />
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-sm text-emerald-300`}>
                {fmtAcct(totals.closing, true)}
              </td>
              <td className="w-2.5 bg-slate-950 p-0" />
              <td
                colSpan={3 + trancheCols.length}
                className={`${SHEET_BORDER} px-2 py-2 text-left text-[11px] font-normal text-slate-300`}
              >
                Formula: Opening ({fmtAcct(state.config.openingCashBalance, true)}) + Cash In ({fmtAcct(totals.cashIn, true)}) − Cash Out ({fmtAcct(totals.cashOut, true)}) = <strong className="font-mono text-emerald-300">{fmtAcct(totals.closing, true)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
