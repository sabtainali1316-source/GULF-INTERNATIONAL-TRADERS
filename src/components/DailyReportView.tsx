import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Printer, Upload } from 'lucide-react';
import { LedgerState } from '../types/ledger';
import {
  computePartyBalances,
  computeStockReconciliation,
  CsvImportSummary,
  formatDisplayDate,
  formatNumber,
  formatPKR,
  generateDailyReportCsv,
  getAllActiveDates,
  getKarachiTodayIso,
  getSaleGrossTotal,
  parseAndApplyDailyReportCsv,
} from '../utils/ledgerEngine';
import { buildDailyReportHtml, PrintDocument } from '../utils/printHelper';

interface DailyReportViewProps {
  state: LedgerState;
  onApplyImport: (nextState: LedgerState, summary: CsvImportSummary) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  state,
  onApplyImport,
  onPrintReport,
  registerPrintHandler,
}) => {
  const dates = getAllActiveDates(state);
  const [reportDate, setReportDate] = useState<string>(
    dates.length > 0 ? dates[dates.length - 1] : getKarachiTodayIso()
  );
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    nextState: LedgerState;
    summary: CsvImportSummary;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePrint = useCallback(() => {
    const html = buildDailyReportHtml(state, reportDate);
    onPrintReport({
      title: `Daily Report — ${formatDisplayDate(reportDate)}`,
      subtitle: `White-paper printable format · ${state.config.companyName}`,
      filename: `gulf-daily-report-${reportDate}.html`,
      html,
    });
  }, [state, reportDate, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const partyMap = new Map(state.parties.map((p) => [p.id, p]));
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));

  const dateParts = reportDate.split('-').map(Number);
  const priorDateObj = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2] - 1));
  const priorIso = priorDateObj.toISOString().slice(0, 10);
  const priorBalanceMap = new Map(
    computePartyBalances(state, priorIso).map((pb) => [pb.party.id, pb.closingBalance])
  );

  const dayCreditSales = state.sales.filter((s) => s.date === reportDate && s.mode === 'credit');
  const dayPayments = state.payments.filter((p) => p.date === reportDate);
  const debitPartyIds = Array.from(
    new Set([
      ...dayCreditSales.map((s) => s.partyId),
      ...dayPayments.map((p) => p.partyId),
    ])
  );

  const debitRows = debitPartyIds
    .map((partyId) => {
      const party = partyMap.get(partyId);
      if (!party) return null;
      const prevBal = priorBalanceMap.get(partyId) ?? party.openingBalance;
      const pSales = dayCreditSales.filter((s) => s.partyId === partyId);
      const pPays = dayPayments.filter((p) => p.partyId === partyId);
      const todaySale = pSales.reduce((acc, s) => acc + getSaleGrossTotal(s), 0);
      const paidCash =
        pSales.reduce((acc, s) => acc + s.paidCash, 0) +
        pPays.reduce((acc, p) => acc + p.amount, 0);
      const discount =
        pSales.reduce((acc, s) => acc + s.discount, 0) +
        pPays.reduce((acc, p) => acc + p.discount, 0);
      const endBal = prevBal + todaySale - paidCash - discount;
      const docNums =
        pSales.map((s) => s.billNo).filter(Boolean).join(' / ') ||
        pPays.map((p) => p.reference || p.method).join(' / ') ||
        'Receipt';
      return { party, docNums, prevBal, todaySale, paidCash, endBal };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const debitTotals = debitRows.reduce(
    (acc, r) => ({
      prevBal: acc.prevBal + r.prevBal,
      todaySale: acc.todaySale + r.todaySale,
      paidCash: acc.paidCash + r.paidCash,
      endBal: acc.endBal + r.endBal,
    }),
    { prevBal: 0, todaySale: 0, paidCash: 0, endBal: 0 }
  );

  const dayCashSales = state.sales.filter((s) => s.date === reportDate && s.mode === 'cash');
  const cashTotals = dayCashSales.reduce(
    (acc, s) => {
      const gross = getSaleGrossTotal(s);
      const paid = s.paidCash > 0 ? s.paidCash : gross - s.discount;
      return { gross: acc.gross + gross, paid: acc.paid + paid };
    },
    { gross: 0, paid: 0 }
  );

  const stockRows = computeStockReconciliation(state, reportDate).filter(
    (r) =>
      r.totalAvailable > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  const stockTotals = stockRows.reduce(
    (acc, r) => ({
      totalAvailable: acc.totalAvailable + r.totalAvailable,
      sold: acc.sold + r.sold,
      sentToKarachi: acc.sentToKarachi + r.sentToKarachi,
      afterSold: acc.afterSold + r.afterSold,
      wastage: acc.wastage + r.wastage,
      closingBalance: acc.closingBalance + r.closingBalance,
    }),
    { totalAvailable: 0, sold: 0, sentToKarachi: 0, afterSold: 0, wastage: 0, closingBalance: 0 }
  );

  const dayDeposits = state.deposits.filter((d) => d.date === reportDate);
  const depositCashTotal = dayDeposits
    .filter((d) => d.mode === 'Cash Deposit')
    .reduce((a, d) => a + d.amount, 0);
  const depositOnlineTotal = dayDeposits
    .filter((d) => d.mode === 'Online Transfer')
    .reduce((a, d) => a + d.amount, 0);

  const handleDownloadCsv = () => {
    const csv = generateDailyReportCsv(state, reportDate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gulf-international-traders-daily-report-${reportDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseAndApplyDailyReportCsv(state, content);
      setImportPreview({
        fileName: file.name,
        nextState: parsed.nextState,
        summary: parsed.summary,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Control Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Report Date
            </label>
            <input
              type="date"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Jump
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {dates.map((d) => (
                <button
                  key={d}
                  onClick={() => setReportDate(d)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    reportDate === d
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {formatDisplayDate(d)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
          <button
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Daily CSV
          </button>
        </div>
      </div>

      {/* CSV Import Confirmation Banner */}
      {importPreview && (
        <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-emerald-300">
              Ready to import &quot;{importPreview.fileName}&quot; ({formatDisplayDate(importPreview.summary.reportDate)})
            </p>
            <p className="mt-0.5 text-xs text-emerald-200/80 tabular-nums">
              New deposits: {importPreview.summary.depositsImported} · Cash sales: {importPreview.summary.cashSalesImported} · Debit entries: {importPreview.summary.debitEntriesImported} · Wastage rows: {importPreview.summary.wastageImported}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setImportPreview(null)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onApplyImport(importPreview.nextState, importPreview.summary);
                setReportDate(importPreview.summary.reportDate);
                setImportPreview(null);
              }}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Apply CSV Import
            </button>
          </div>
        </div>
      )}

      {/* Printable 5-Section Daily Report */}
      <div className="space-y-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-end justify-between border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              {state.config.companyName} · {state.config.branchName}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-white">
              Daily Business &amp; Reconciliation Report
            </h2>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-400">Report Date</p>
            <p className="font-display text-base font-bold text-white">
              {formatDisplayDate(reportDate)}
            </p>
          </div>
        </div>

        {/* Section 1: DEBIT BUYERS */}
        <div>
          <h3 className="mb-2 font-display text-xs font-bold uppercase tracking-wider text-slate-300">
            1. Debit Buyers (Credit Bills &amp; Recoveries)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-3 py-2.5 font-semibold">Party Name</th>
                  <th className="px-3 py-2.5 font-semibold">Invoice / Doc #</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Previous Balance</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Today&apos;s Sale</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Paid Cash</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {debitRows.map((r) => (
                  <tr key={r.party.id}>
                    <td className="px-3 py-2 font-medium text-slate-100">{r.party.name}</td>
                    <td className="px-3 py-2 font-mono text-slate-300">{r.docNums}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {formatPKR(r.prevBal)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-white tabular-nums">
                      {formatPKR(r.todaySale)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-emerald-400 tabular-nums">
                      {formatPKR(r.paidCash)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-white tabular-nums">
                      {formatPKR(r.endBal)}
                    </td>
                  </tr>
                ))}
                {debitRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                      No debit buyer activity on {formatDisplayDate(reportDate)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-800 bg-slate-950/60 font-semibold text-white">
                  <td colSpan={2} className="px-3 py-2">
                    DEBIT BUYERS TOTAL
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatPKR(debitTotals.prevBal)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatPKR(debitTotals.todaySale)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-emerald-400 tabular-nums">
                    {formatPKR(debitTotals.paidCash)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatPKR(debitTotals.endBal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section 2: CASH BUYERS */}
        <div>
          <h3 className="mb-2 font-display text-xs font-bold uppercase tracking-wider text-slate-300">
            2. Cash Buyers (By Bill #)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-3 py-2.5 font-semibold">Bill #</th>
                  <th className="px-3 py-2.5 font-semibold">Items</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Cash Sale</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Paid Cash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {dayCashSales.map((s) => {
                  const gross = getSaleGrossTotal(s);
                  const paid = s.paidCash > 0 ? s.paidCash : gross - s.discount;
                  return (
                    <tr key={s.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-white whitespace-nowrap">
                        #{s.billNo}
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {s.lines
                          .map(
                            (l) =>
                              `${varietyMap.get(l.varietyId)?.name || l.varietyId} x${l.units}`
                          )
                          .join(' | ')}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-white tabular-nums">
                        {formatPKR(gross)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-400 tabular-nums">
                        {formatPKR(paid)}
                      </td>
                    </tr>
                  );
                })}
                {dayCashSales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                      No cash buyer sales recorded on {formatDisplayDate(reportDate)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-800 bg-slate-950/60 font-semibold text-white">
                  <td colSpan={2} className="px-3 py-2">
                    TOTAL CASH SALE
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatPKR(cashTotals.gross)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-emerald-400 tabular-nums">
                    {formatPKR(cashTotals.paid)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section 3: STOCK RECONCILIATION */}
        <div>
          <h3 className="mb-2 font-display text-xs font-bold uppercase tracking-wider text-slate-300">
            3. Stock Reconciliation
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-3 py-2.5 font-semibold">Variety</th>
                  <th className="px-3 py-2.5 font-semibold">Category</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Stock</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Sold Stock</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Sent to KHI</th>
                  <th className="px-3 py-2.5 text-right font-semibold">After Out</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Wastage</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Final Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {stockRows.map((r) => (
                  <tr key={r.variety.id}>
                    <td className="px-3 py-2 font-medium text-slate-100">{r.variety.name}</td>
                    <td className="px-3 py-2 text-slate-400">{r.variety.shortLabel}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {formatNumber(r.totalAvailable)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {formatNumber(r.sold)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-sky-300 tabular-nums">
                      {r.sentToKarachi > 0 ? formatNumber(r.sentToKarachi) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {formatNumber(r.afterSold)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-rose-400 tabular-nums">
                      {formatNumber(r.wastage)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-white tabular-nums">
                      {formatNumber(r.closingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-800 bg-slate-950/60 font-semibold text-white">
                  <td colSpan={2} className="px-3 py-2">
                    STOCK TOTAL
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatNumber(stockTotals.totalAvailable)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatNumber(stockTotals.sold)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-sky-300 tabular-nums">
                    {formatNumber(stockTotals.sentToKarachi)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatNumber(stockTotals.afterSold)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatNumber(stockTotals.wastage)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatNumber(stockTotals.closingBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section 4: CASH DEPOSIT & ONLINE TRANSFERS */}
        <div>
          <h3 className="mb-2 font-display text-xs font-bold uppercase tracking-wider text-slate-300">
            4. Cash Deposit &amp; Online Transfers
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-3 py-2.5 font-semibold">Channel</th>
                  <th className="px-3 py-2.5 font-semibold">Type</th>
                  <th className="px-3 py-2.5 font-semibold">Reference / Slip #</th>
                  <th className="px-3 py-2.5 font-semibold">Party / Note</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {dayDeposits.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-medium text-slate-100">
                      {d.channel === 'BAH'
                        ? 'Bank Al Habib'
                        : d.channel === 'MBL'
                          ? 'Meezan Bank'
                          : d.channel}
                    </td>
                    <td className="px-3 py-2 text-slate-400">{d.mode}</td>
                    <td className="px-3 py-2 font-mono text-slate-300">{d.reference}</td>
                    <td className="px-3 py-2 text-slate-400">{d.partyNote}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-white tabular-nums">
                      {formatPKR(d.amount)}
                    </td>
                  </tr>
                ))}
                {dayDeposits.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                      No deposits or transfers recorded on {formatDisplayDate(reportDate)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-800 bg-slate-950/60 font-semibold text-white">
                  <td className="px-3 py-2">TOTAL DEPOSITS &amp; TRANSFERS</td>
                  <td className="px-3 py-2 font-mono tabular-nums">
                    Deposit: {formatPKR(depositCashTotal)}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums">
                    Online: {formatPKR(depositOnlineTotal)}
                  </td>
                  <td />
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {formatPKR(depositCashTotal + depositOnlineTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
