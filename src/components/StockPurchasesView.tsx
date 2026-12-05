import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Info, PackagePlus, Pencil, Printer, Trash2, Truck } from 'lucide-react';
import { LedgerState, PurchaseRecord } from '../types/ledger';
import {
  computeStockReconciliation,
  formatDisplayDate,
  formatNumber,
  formatPKR,
  getAllActiveDates,
  getPurchaseTotalCost,
  getPurchaseTotalUnits,
} from '../utils/ledgerEngine';
import { SYNC_SUMMARY_VARIETY_ID } from '../utils/cashLedgerSync';
import { buildStockPurchasesReportHtml, PrintDocument } from '../utils/printHelper';

interface StockPurchasesViewProps {
  state: LedgerState;
  onOpenNewPurchase: () => void;
  onOpenLogWastage: () => void;
  onOpenSendKarachi: () => void;
  onEditPurchase: (purchase: PurchaseRecord) => void;
  onDeletePurchase: (id: string) => void;
  onDeleteWastage: (id: string) => void;
  onUpdateOpeningStock: (varietyId: string, openingStock: number) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const StockPurchasesView: React.FC<StockPurchasesViewProps> = ({
  state,
  onOpenNewPurchase,
  onOpenLogWastage,
  onOpenSendKarachi,
  onEditPurchase,
  onDeletePurchase,
  onDeleteWastage,
  onUpdateOpeningStock,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [subTab, setSubTab] = useState<'STOCK' | 'PURCHASES' | 'WASTAGE'>('STOCK');
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [editingOpeningId, setEditingOpeningId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('0');

  const handlePrint = useCallback(() => {
    const html = buildStockPurchasesReportHtml(state, { dateFilter });
    const suffix = dateFilter === 'ALL' ? 'cumulative' : dateFilter;
    onPrintReport({
      title: 'Stock Reconciliation & Purchases Report',
      subtitle: `White-paper printable format · ${state.config.companyName}`,
      filename: `gulf-stock-purchases-${suffix}.html`,
      html,
    });
  }, [state, dateFilter, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const dates = getAllActiveDates(state);
  const stockRows = computeStockReconciliation(
    state,
    dateFilter === 'ALL' ? undefined : dateFilter
  );

  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const serviceIds = new Set(state.varieties.filter((v) => v.isService).map((v) => v.id));

  const unitemizedSyncSales = state.sales.filter(
    (s) =>
      (dateFilter === 'ALL' ? true : s.date === dateFilter) &&
      s.lines.some((l) => l.varietyId === SYNC_SUMMARY_VARIETY_ID)
  );
  const unitemizedSyncTotal = unitemizedSyncSales.reduce(
    (sum, s) =>
      sum +
      s.lines
        .filter((l) => l.varietyId === SYNC_SUMMARY_VARIETY_ID)
        .reduce((ls, l) => ls + l.units * l.rate, 0),
    0
  );
  const unitemizedSyncDates = Array.from(new Set(unitemizedSyncSales.map((s) => s.date)))
    .sort()
    .map(formatDisplayDate);

  const totals = stockRows.reduce(
    (acc, r) => ({
      opening: acc.opening + r.opening,
      purchased: acc.purchased + r.purchased,
      totalAvailable: acc.totalAvailable + r.totalAvailable,
      sold: acc.sold + r.sold,
      sentToKarachi: acc.sentToKarachi + r.sentToKarachi,
      afterSold: acc.afterSold + r.afterSold,
      wastage: acc.wastage + r.wastage,
      closingBalance: acc.closingBalance + r.closingBalance,
      salesRevenue: acc.salesRevenue + r.salesRevenue,
    }),
    {
      opening: 0,
      purchased: 0,
      totalAvailable: 0,
      sold: 0,
      sentToKarachi: 0,
      afterSold: 0,
      wastage: 0,
      closingBalance: 0,
      salesRevenue: 0,
    }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
          <button
            onClick={() => setSubTab('STOCK')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === 'STOCK'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Stock Reconciliation
          </button>
          <button
            onClick={() => setSubTab('PURCHASES')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === 'PURCHASES'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            AWB Purchases ({state.purchases.length})
          </button>
          <button
            onClick={() => setSubTab('WASTAGE')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === 'WASTAGE'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Wastage Log ({state.wastage.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
          <button
            onClick={onOpenSendKarachi}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Truck className="h-3.5 w-3.5 text-sky-400" />
            Send to Karachi
          </button>
          <button
            onClick={onOpenLogWastage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            Log Wastage
          </button>
          <button
            onClick={onOpenNewPurchase}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <PackagePlus className="h-3.5 w-3.5" />
            Log AWB Purchase
          </button>
        </div>
      </div>

      {subTab === 'STOCK' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Flower Stock Reconciliation
              </h2>
              <p className="text-xs text-slate-400">
                Opening + Purchases − Sold − Sent to Karachi − Wastage = Remaining Balance ({formatNumber(totals.closingBalance)} stems in chiller)
              </p>
            </div>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">Cumulative Period (All Dates)</option>
              {dates.map((d) => (
                <option key={d} value={d}>
                  Single Day: {formatDisplayDate(d)}
                </option>
              ))}
            </select>
          </div>

          {unitemizedSyncSales.length > 0 && unitemizedSyncTotal > 0 && (
            <div className="flex items-start gap-2.5 border-b border-slate-800 bg-amber-500/5 px-5 py-2.5 text-xs text-amber-200/90">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <p>
                <span className="font-mono font-semibold text-amber-200">
                  PKR {formatPKR(unitemizedSyncTotal)}
                </span>{' '}
                in cash sales ({unitemizedSyncDates.join(', ')}) was imported from a Cash Ledger
                summary without flower stem quantities. Enter itemized cash bills in{' '}
                <span className="font-semibold text-white">Sales &amp; Billing</span> (or adjust
                opening stock above) to reflect exact stem deductions.
              </p>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-4 py-3 font-semibold">Variety</th>
                  <th className="px-4 py-3 text-right font-semibold">Opening</th>
                  <th className="px-4 py-3 text-right font-semibold">+ Purchased</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Stock</th>
                  <th className="px-4 py-3 text-right font-semibold">- Sold</th>
                  <th className="px-4 py-3 text-right font-semibold">- Sent KHI</th>
                  <th className="px-4 py-3 text-right font-semibold">After Out</th>
                  <th className="px-4 py-3 text-right font-semibold">- Wastage</th>
                  <th className="px-4 py-3 text-right font-semibold">Closing Bal</th>
                  <th className="px-4 py-3 text-right font-semibold">Sales Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {stockRows.map((row) => {
                  const isEditing = editingOpeningId === row.variety.id;
                  return (
                    <tr key={row.variety.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-100">{row.variety.name}</div>
                        <div className="text-[11px] text-slate-400">{row.variety.shortLabel}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                        {dateFilter === 'ALL' && isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              className="w-20 rounded border border-emerald-500 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-xs text-slate-100 focus:outline-none"
                            />
                            <button
                              onClick={() => {
                                onUpdateOpeningStock(
                                  row.variety.id,
                                  Math.max(0, Number(editingValue) || 0)
                                );
                                setEditingOpeningId(null);
                              }}
                              className="text-[11px] font-semibold text-emerald-400 hover:underline"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              if (dateFilter !== 'ALL') return;
                              setEditingOpeningId(row.variety.id);
                              setEditingValue(String(row.variety.openingStock));
                            }}
                            disabled={dateFilter !== 'ALL'}
                            className={
                              dateFilter === 'ALL'
                                ? 'hover:text-emerald-400 hover:underline'
                                : 'cursor-default'
                            }
                            title={
                              dateFilter === 'ALL'
                                ? 'Click to edit Dec 1 opening stock'
                                : 'Switch to Cumulative Period to edit base opening stock'
                            }
                          >
                            {formatNumber(row.opening)}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-emerald-400 tabular-nums">
                        {row.purchased > 0 ? formatNumber(row.purchased) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-200 tabular-nums">
                        {formatNumber(row.totalAvailable)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                        {row.sold > 0 ? formatNumber(row.sold) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-sky-300 tabular-nums">
                        {row.sentToKarachi > 0 ? formatNumber(row.sentToKarachi) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                        {formatNumber(row.afterSold)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-rose-400 tabular-nums">
                        {row.wastage > 0 ? formatNumber(row.wastage) : '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-bold tabular-nums ${
                          row.closingBalance < 0 ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        {formatNumber(row.closingBalance)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                        {row.salesRevenue > 0 ? formatPKR(row.salesRevenue) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-800 bg-slate-950/60 font-semibold text-white">
                  <td className="px-4 py-3">Total Stems</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(totals.opening)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                    {formatNumber(totals.purchased)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(totals.totalAvailable)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(totals.sold)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sky-300 tabular-nums">
                    {formatNumber(totals.sentToKarachi)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(totals.afterSold)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-rose-400 tabular-nums">
                    {formatNumber(totals.wastage)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                    {formatNumber(totals.closingBalance)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatPKR(totals.salesRevenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {subTab === 'PURCHASES' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-white">
              Incoming Stock &amp; AWB Purchases
            </h2>
            <p className="text-xs text-slate-400">
              Malaysia, Kap Lok, Fresh Ex, and local shipments · Cash purchases auto-deduct from Cash Ledger
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Supplier</th>
                  <th className="px-4 py-3 font-semibold">AWB #</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold">Varieties Received</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Stems</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Cost</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {state.purchases
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDisplayDate(p.date)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">{p.supplier}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">{p.awbNo || '—'}</td>
                      <td className="px-4 py-3 text-slate-300">{p.paymentMode}</td>
                      <td className="px-4 py-3 text-slate-400">
                        {p.lines
                          .map(
                            (l) =>
                              `${varietyMap.get(l.varietyId)?.name || l.varietyId} (${formatNumber(l.units)})`
                          )
                          .join(' · ')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-100 tabular-nums">
                        {formatNumber(getPurchaseTotalUnits(p, serviceIds))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                        {formatPKR(getPurchaseTotalCost(p))}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => onEditPurchase(p)}
                          className="mr-1 rounded p-1 text-slate-400 hover:bg-amber-500/10 hover:text-amber-300"
                          title="Edit AWB purchase"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onDeletePurchase(p.id)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                          title="Delete AWB purchase"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                {state.purchases.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No incoming AWB purchases recorded yet for December 2026. Click &quot;Log AWB Purchase&quot; to add a shipment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'WASTAGE' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-white">
              Damaged &amp; Wastage Stems Log
            </h2>
            <p className="text-xs text-slate-400">
              Wastage stems deduct directly from chiller stock reconciliation
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Variety</th>
                  <th className="px-4 py-3 text-right font-semibold">Stems Lost</th>
                  <th className="px-4 py-3 font-semibold">Reason / Notes</th>
                  <th className="px-4 py-3 text-right font-semibold">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {state.wastage
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((w) => (
                    <tr key={w.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDisplayDate(w.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-white">
                        {varietyMap.get(w.varietyId)?.name || w.varietyId}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-rose-400 tabular-nums">
                        {formatNumber(w.units)}
                      </td>
                      <td className="px-4 py-3 text-slate-400">{w.reason}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => onDeleteWastage(w.id)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                {state.wastage.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No flower wastage recorded yet in December 2026.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
