import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2 } from 'lucide-react';
import { LedgerState } from '../../types/ledger';
import { getPurchaseTotalCost, getPurchaseTotalUnits } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookPurchaseSheetPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtSlashFullDate,
  getStockVarietyHeader,
  getWorkbookDates,
} from './sheetHelpers';

interface PurchaseSheetProps {
  state: LedgerState;
  onOpenNewPurchase: () => void;
  onDeletePurchase: (id: string) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const PurchaseSheet: React.FC<PurchaseSheetProps> = ({
  state,
  onOpenNewPurchase,
  onDeletePurchase,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [dateScope, setDateScope] = useState<'active' | 'full'>('active');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const purchaseDates = useMemo(() => {
    const set = new Set(state.purchases.map((p) => p.date));
    const list = Array.from(set).sort();
    // Show first 4 days of December by default when no purchases logged yet so exact Excel columns remain visible
    return list.length > 0 ? list : allDates.slice(0, 4);
  }, [state.purchases, allDates]);

  const visibleDates = useMemo(
    () => (dateScope === 'full' ? allDates : purchaseDates),
    [dateScope, allDates, purchaseDates]
  );

  const stockVarieties = useMemo(
    () => state.varieties.filter((v) => !v.isService),
    [state.varieties]
  );
  const serviceIds = useMemo(
    () => new Set(state.varieties.filter((v) => v.isService).map((v) => v.id)),
    [state.varieties]
  );
  const varietyMap = useMemo(
    () => new Map(state.varieties.map((v) => [v.id, v])),
    [state.varieties]
  );

  const grandTotals = useMemo(() => {
    let totalUnits = 0;
    let totalCost = 0;
    let cashCost = 0;
    let creditCost = 0;
    for (const p of state.purchases) {
      const c = getPurchaseTotalCost(p);
      totalUnits += getPurchaseTotalUnits(p, serviceIds);
      totalCost += c;
      if (p.paymentMode === 'Cash') cashCost += c;
      else creditCost += c;
    }
    return { totalUnits, totalCost, cashCost, creditCost };
  }, [state.purchases, serviceIds]);

  const handlePrint = useCallback(() => {
    const html = buildWorkbookPurchaseSheetPrintHtml(state, { dates: visibleDates });
    onPrintReport({
      title: 'Purchase Sheet — December 2026',
      subtitle: `${state.config.companyName} · ${state.purchases.length} AWB shipment(s)`,
      filename: 'purchase-sheet-dec-2026.html',
      html,
    });
  }, [state, visibleDates, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [
      ['Date', 'Supplier', 'AWB #', 'Payment Mode', 'Variety', 'Units', 'Cost Per Unit', 'Total Cost'],
    ];
    state.purchases
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((p) => {
        p.lines.forEach((l) => {
          rows.push([
            fmtSlashFullDate(p.date),
            p.supplier,
            p.awbNo,
            p.paymentMode,
            varietyMap.get(l.varietyId)?.name || l.varietyId,
            l.units,
            l.costPerUnit,
            l.units * l.costPerUnit,
          ]);
        });
      });
    downloadCsvFile('December-2026-Lahore-Purchase-Sheet.csv', rows);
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
              Compact ({visibleDates.length} dates)
            </button>
            <button
              onClick={() => setDateScope('full')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
                dateScope === 'full' ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              All 31 Days (1–31 Dec)
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            Suppliers: <span className="text-slate-200">{state.config.suppliers.join(', ')}</span>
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
            onClick={onOpenNewPurchase}
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add AWB Purchase
          </button>
        </div>
      </div>

      {/* Exact PDF Page 6 Variety-Grouped Purchase Matrix */}
      <div className="overflow-auto max-h-[calc(100vh-220px)] rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11px] leading-tight">
          <thead className="sticky top-0 z-20">
            <tr>
              <th
                colSpan={1 + visibleDates.length * 7 + 3}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-left text-sm`}
              >
                {state.config.companyName} — Purchase Sheet (December 2026)
              </th>
            </tr>
            <tr>
              <th
                rowSpan={2}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} sticky left-0 z-30 w-[160px] px-2 py-1.5 text-left`}
              >
                Variety / Particulars
              </th>
              {visibleDates.map((d) => (
                <th
                  key={d}
                  colSpan={7}
                  className={`${SHEET_BORDER} ${SHEET_SUBHEADER} border-r-2 border-r-slate-500 px-2 py-1 text-center font-mono`}
                >
                  {fmtSlashFullDate(d)}
                </th>
              ))}
              <th colSpan={3} className={`${SHEET_BORDER} bg-[#0b3845] px-2 py-1 text-center text-cyan-200`}>
                Month Summary
              </th>
            </tr>
            <tr className="text-[10px]">
              {visibleDates.map((d) => (
                <React.Fragment key={d}>
                  <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[92px] px-1 py-1 text-left`}>Supplier / AWB</th>
                  <th colSpan={3} className={`${SHEET_BORDER} bg-emerald-950/60 px-1 py-1 text-center text-emerald-200`}>
                    Cash Purchases
                  </th>
                  <th colSpan={3} className={`${SHEET_BORDER} border-r-2 border-r-slate-500 bg-sky-950/60 px-1 py-1 text-center text-sky-200`}>
                    Credit Purchases
                  </th>
                </React.Fragment>
              ))}
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[70px] px-1.5 py-1 text-right text-slate-200`}>Total Stems</th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[82px] px-1.5 py-1 text-right text-slate-200`}>Total Amount</th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[66px] px-1.5 py-1 text-right text-slate-200`}>Avg Rate</th>
            </tr>
            <tr className="text-[9.5px] text-slate-300">
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 px-2 py-0.5 text-left`}>
                15 Varieties
              </th>
              {visibleDates.map((d) => (
                <React.Fragment key={d}>
                  <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-1 py-0.5 text-left`}>Particulars</th>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[46px] px-1 py-0.5 text-right`}>Units</th>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[48px] px-1 py-0.5 text-right`}>Per Unit</th>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[64px] px-1 py-0.5 text-right`}>Total</th>
                  <th className={`${SHEET_BORDER} bg-[#0f3348] min-w-[46px] px-1 py-0.5 text-right`}>Units</th>
                  <th className={`${SHEET_BORDER} bg-[#0f3348] min-w-[48px] px-1 py-0.5 text-right`}>Per Unit</th>
                  <th className={`${SHEET_BORDER} border-r-2 border-r-slate-500 bg-[#0f3348] min-w-[64px] px-1 py-0.5 text-right`}>
                    Total
                  </th>
                </React.Fragment>
              ))}
              <th className={`${SHEET_BORDER} bg-[#0b303b] px-1.5 py-0.5 text-right`}>Qty</th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] px-1.5 py-0.5 text-right`}>PKR</th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] px-1.5 py-0.5 text-right`}>PKR/stem</th>
            </tr>
          </thead>

          <tbody>
            {stockVarieties.map((v, rIdx) => {
              let mUnits = 0;
              let mCost = 0;
              for (const p of state.purchases) {
                for (const l of p.lines) {
                  if (l.varietyId === v.id) {
                    mUnits += l.units;
                    mCost += l.units * l.costPerUnit;
                  }
                }
              }
              const avgRate = mUnits > 0 ? Math.round(mCost / mUnits) : 0;
              const rowCls = rIdx % 2 === 0 ? 'bg-slate-900/90' : 'bg-slate-900/55';

              return (
                <tr key={v.id} className={`${rowCls} hover:bg-slate-800/45`}>
                  <td className={`${SHEET_BORDER} sticky left-0 z-10 ${rowCls} px-2 py-1.5 font-medium text-slate-100 whitespace-nowrap`}>
                    {getStockVarietyHeader(v.id, v.name)}
                  </td>
                  {visibleDates.map((d) => {
                    const dayP = state.purchases.filter(
                      (p) => p.date === d && p.lines.some((l) => l.varietyId === v.id)
                    );
                    const cashUnits = dayP
                      .filter((p) => p.paymentMode === 'Cash')
                      .reduce((a, p) => a + p.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units, 0), 0);
                    const cashAmt = dayP
                      .filter((p) => p.paymentMode === 'Cash')
                      .reduce((a, p) => a + p.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units * l.costPerUnit, 0), 0);
                    const creditUnits = dayP
                      .filter((p) => p.paymentMode === 'Credit')
                      .reduce((a, p) => a + p.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units, 0), 0);
                    const creditAmt = dayP
                      .filter((p) => p.paymentMode === 'Credit')
                      .reduce((a, p) => a + p.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units * l.costPerUnit, 0), 0);
                    const supplierText = dayP
                      .map((p) => `${p.supplier}${p.awbNo ? ` #${p.awbNo}` : ''}`)
                      .join(', ');

                    return (
                      <React.Fragment key={d}>
                        <td
                          title={supplierText || undefined}
                          className={`${SHEET_BORDER} max-w-[110px] truncate px-1.5 py-1.5 text-left text-[10px] text-slate-300`}
                        >
                          {supplierText || <span className="text-slate-700">-</span>}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1.5 text-right font-mono tabular-nums ${cashUnits > 0 ? 'text-slate-100' : 'text-slate-700'}`}>
                          {fmtAcct(cashUnits)}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1.5 text-right font-mono tabular-nums ${cashUnits > 0 ? 'text-slate-300' : 'text-slate-700'}`}>
                          {cashUnits > 0 ? fmtAcct(cashAmt / cashUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1.5 text-right font-mono tabular-nums ${cashAmt > 0 ? 'font-medium text-emerald-300' : 'text-slate-700'}`}>
                          {fmtAcct(cashAmt)}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1.5 text-right font-mono tabular-nums ${creditUnits > 0 ? 'text-slate-100' : 'text-slate-700'}`}>
                          {fmtAcct(creditUnits)}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1.5 text-right font-mono tabular-nums ${creditUnits > 0 ? 'text-slate-300' : 'text-slate-700'}`}>
                          {creditUnits > 0 ? fmtAcct(creditAmt / creditUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1 py-1.5 text-right font-mono tabular-nums ${creditAmt > 0 ? 'font-medium text-sky-300' : 'text-slate-700'}`}>
                          {fmtAcct(creditAmt)}
                        </td>
                      </React.Fragment>
                    );
                  })}
                  <td className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1.5 text-right font-mono tabular-nums ${mUnits > 0 ? 'font-semibold text-white' : 'text-slate-600'}`}>
                    {fmtAcct(mUnits)}
                  </td>
                  <td className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1.5 text-right font-mono tabular-nums ${mCost > 0 ? 'font-semibold text-cyan-200' : 'text-slate-600'}`}>
                    {fmtAcct(mCost)}
                  </td>
                  <td className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1.5 text-right font-mono tabular-nums ${avgRate > 0 ? 'text-slate-200' : 'text-slate-600'}`}>
                    {avgRate > 0 ? fmtAcct(avgRate) : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className={SHEET_TOTAL_ROW}>
              <td className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#123c49] px-2 py-2 text-left text-xs uppercase`}>
                Total Purchases
              </td>
              {visibleDates.map((d) => {
                const cashTot = state.purchases
                  .filter((p) => p.date === d && p.paymentMode === 'Cash')
                  .reduce((a, p) => a + getPurchaseTotalCost(p), 0);
                const creditTot = state.purchases
                  .filter((p) => p.date === d && p.paymentMode === 'Credit')
                  .reduce((a, p) => a + getPurchaseTotalCost(p), 0);
                return (
                  <React.Fragment key={d}>
                    <td className={`${SHEET_BORDER} px-1 py-2 text-slate-400`} />
                    <td colSpan={3} className={`${SHEET_BORDER} px-1 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                      {fmtAcct(cashTot)}
                    </td>
                    <td colSpan={3} className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1 py-2 text-right font-mono tabular-nums text-sky-300`}>
                      {fmtAcct(creditTot)}
                    </td>
                  </React.Fragment>
                );
              })}
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-white`}>
                {fmtAcct(grandTotals.totalUnits)}
              </td>
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-cyan-200`}>
                {fmtAcct(grandTotals.totalCost)}
              </td>
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-slate-300`}>
                {grandTotals.totalUnits > 0 ? fmtAcct(grandTotals.totalCost / grandTotals.totalUnits) : '-'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* AWB Shipment Log Table */}
      <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-900">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              <th colSpan={8} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-left uppercase tracking-wider`}>
                Recorded AWB Shipments ({state.purchases.length})
              </th>
            </tr>
            <tr className="bg-slate-800/80 text-slate-300">
              <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Date</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Supplier</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>AWB #</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Mode</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Varieties</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-right`}>Stems</th>
              <th className={`${SHEET_BORDER} px-2 py-1 text-right`}>Amount (PKR)</th>
              <th className={`${SHEET_BORDER} no-print w-8 px-1 py-1`} />
            </tr>
          </thead>
          <tbody>
            {state.purchases.length === 0 ? (
              <tr>
                <td colSpan={8} className={`${SHEET_BORDER} px-3 py-4 text-center text-slate-400`}>
                  No AWB purchases logged for December 2026 yet. Click <strong>+ Add AWB Purchase</strong> to record incoming Malaysia, Kap Lok, or Fresh Ex shipments.
                </td>
              </tr>
            ) : (
              state.purchases
                .slice()
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/40">
                    <td className={`${SHEET_BORDER} px-2 py-1 font-mono whitespace-nowrap`}>{fmtSlashFullDate(p.date)}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 whitespace-nowrap font-medium text-white`}>{p.supplier}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 font-mono whitespace-nowrap text-cyan-200`}>{p.awbNo || '-'}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 whitespace-nowrap`}>{p.paymentMode}</td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-slate-300`}>
                      {p.lines.map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} (${l.units} × ${l.costPerUnit})`).join(' · ')}
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums`}>
                      {fmtAcct(getPurchaseTotalUnits(p, serviceIds), true)}
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums font-semibold text-white`}>
                      {fmtAcct(getPurchaseTotalCost(p), true)}
                    </td>
                    <td className={`${SHEET_BORDER} no-print px-1 py-1 text-center`}>
                      <button
                        onClick={() => onDeletePurchase(p.id)}
                        title={`Delete AWB ${p.awbNo}`}
                        className="text-rose-300 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
