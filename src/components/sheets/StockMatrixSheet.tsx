import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, Pencil, Plus, Printer, Trash2, Truck, X } from 'lucide-react';
import { KarachiShipment, LedgerState } from '../../types/ledger';
import { getAllActiveDates, getKarachiShipmentTotalUnits } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookStockSheetPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtExcelDate,
  getStockVarietyHeader,
  getWorkbookDates,
} from './sheetHelpers';

interface StockMatrixSheetProps {
  state: LedgerState;
  onOpenNewPurchase: () => void;
  onOpenLogWastage: () => void;
  onOpenSendKarachi: (varietyId?: string) => void;
  onDeleteWastage: (id: string) => void;
  onDeleteKarachiShipment: (shipment: KarachiShipment) => void;
  onUpdateOpeningStock: (varietyId: string, openingStock: number) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

interface DailyStockCell {
  opening: number;
  purchases: number;
  sale: number;
  karachi: number;
  wastage: number;
  balance: number;
}

export const StockMatrixSheet: React.FC<StockMatrixSheetProps> = ({
  state,
  onOpenNewPurchase,
  onOpenLogWastage,
  onOpenSendKarachi,
  onDeleteWastage,
  onDeleteKarachiShipment,
  onUpdateOpeningStock,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [dateScope, setDateScope] = useState<'active' | 'full'>('active');
  const [varietyScope, setVarietyScope] = useState<'active' | 'all'>('active');
  const [editingVarId, setEditingVarId] = useState<string | null>(null);
  const [editOpeningVal, setEditOpeningVal] = useState<string>('');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const activeDates = useMemo(() => {
    const active = getAllActiveDates(state);
    return active.length > 0 ? active : ['2026-12-01'];
  }, [state]);

  const visibleDates = useMemo(
    () => (dateScope === 'full' ? allDates : activeDates),
    [dateScope, allDates, activeDates]
  );

  const stockVarieties = useMemo(
    () => state.varieties.filter((v) => !v.isService),
    [state.varieties]
  );

  const hasAnyKarachi = (state.karachiShipments || []).length > 0;

  // Compute day-by-day running stock for every variety across all 31 dates
  const stockMatrix = useMemo(() => {
    const byVariety = new Map<string, Map<string, DailyStockCell>>();
    const totals = new Map<
      string,
      { opening: number; purchases: number; sale: number; karachi: number; wastage: number; closing: number }
    >();

    for (const v of stockVarieties) {
      const dateMap = new Map<string, DailyStockCell>();
      let running = v.openingStock;
      let sumPurch = 0;
      let sumSale = 0;
      let sumKhi = 0;
      let sumWaste = 0;

      for (const date of allDates) {
        const purchases = state.purchases
          .filter((p) => p.date === date)
          .reduce(
            (a, p) => a + p.lines.filter((l) => l.varietyId === v.id).reduce((s, l) => s + l.units, 0),
            0
          );
        const sale = state.sales
          .filter((s) => s.date === date)
          .reduce(
            (a, s) => a + s.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units, 0),
            0
          );
        const karachi = (state.karachiShipments || [])
          .filter((k) => k.date === date)
          .reduce(
            (a, k) => a + k.lines.filter((l) => l.varietyId === v.id).reduce((u, l) => u + l.units, 0),
            0
          );
        const wastage = state.wastage
          .filter((w) => w.date === date && w.varietyId === v.id)
          .reduce((a, w) => a + w.units, 0);

        const balance = running + purchases - sale - karachi - wastage;
        dateMap.set(date, { opening: running, purchases, sale, karachi, wastage, balance });

        running = balance;
        sumPurch += purchases;
        sumSale += sale;
        sumKhi += karachi;
        sumWaste += wastage;
      }

      byVariety.set(v.id, dateMap);
      totals.set(v.id, {
        opening: v.openingStock,
        purchases: sumPurch,
        sale: sumSale,
        karachi: sumKhi,
        wastage: sumWaste,
        closing: running,
      });
    }

    return { byVariety, totals };
  }, [stockVarieties, allDates, state.purchases, state.sales, state.karachiShipments, state.wastage]);

  const visibleVarieties = useMemo(() => {
    if (varietyScope === 'all') return stockVarieties;
    const filtered = stockVarieties.filter((v) => {
      const t = stockMatrix.totals.get(v.id);
      return t && (t.opening > 0 || t.purchases > 0 || t.sale > 0 || t.karachi > 0 || t.wastage > 0 || t.closing !== 0);
    });
    return filtered.length > 0 ? filtered : stockVarieties;
  }, [varietyScope, stockVarieties, stockMatrix.totals]);

  const totalClosingStems = useMemo(
    () =>
      stockVarieties.reduce((a, v) => a + (stockMatrix.totals.get(v.id)?.closing ?? 0), 0),
    [stockVarieties, stockMatrix.totals]
  );

  const totalSoldStems = useMemo(
    () => stockVarieties.reduce((a, v) => a + (stockMatrix.totals.get(v.id)?.sale ?? 0), 0),
    [stockVarieties, stockMatrix.totals]
  );

  const colsPerVariety = hasAnyKarachi ? 6 : 5;

  const handlePrint = useCallback(() => {
    const html = buildWorkbookStockSheetPrintHtml(state, {
      dates: visibleDates,
      varietyIds: visibleVarieties.map((v) => v.id),
      includeKarachiCol: hasAnyKarachi,
    });
    onPrintReport({
      title: 'Stock Sheet — December 2026',
      subtitle: `${state.config.companyName} · ${visibleVarieties.length} varieties`,
      filename: `stock-sheet-dec-2026.html`,
      html,
    });
  }, [state, visibleDates, visibleVarieties, hasAnyKarachi, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const h1: (string | number)[] = ['Date'];
    const h2: (string | number)[] = [''];
    visibleVarieties.forEach((v) => {
      const label = getStockVarietyHeader(v.id, v.shortLabel);
      if (hasAnyKarachi) {
        h1.push(label, '', '', '', '', '');
        h2.push('Opening', 'Purchases', 'Sale', 'Karachi', 'Wastage', 'Balance');
      } else {
        h1.push(label, '', '', '', '');
        h2.push('Opening', 'Purchases', 'Sale', 'Wastage', 'Balance');
      }
    });
    const rows: (string | number)[][] = [h1, h2];
    visibleDates.forEach((d) => {
      const row: (string | number)[] = [fmtExcelDate(d)];
      visibleVarieties.forEach((v) => {
        const c = stockMatrix.byVariety.get(v.id)?.get(d);
        if (hasAnyKarachi) {
          row.push(c?.opening ?? 0, c?.purchases ?? 0, c?.sale ?? 0, c?.karachi ?? 0, c?.wastage ?? 0, c?.balance ?? 0);
        } else {
          row.push(c?.opening ?? 0, c?.purchases ?? 0, c?.sale ?? 0, c?.wastage ?? 0, c?.balance ?? 0);
        }
      });
      rows.push(row);
    });
    downloadCsvFile('December-2026-Lahore-Stock-Sheet.csv', rows);
  };

  const commitOpeningEdit = (varietyId: string) => {
    const parsed = Math.max(0, Math.round(Number(editOpeningVal) || 0));
    onUpdateOpeningStock(varietyId, parsed);
    setEditingVarId(null);
  };

  const varietyMap = useMemo(
    () => new Map(state.varieties.map((v) => [v.id, v])),
    [state.varieties]
  );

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

          <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
            <button
              onClick={() => setVarietyScope('active')}
              className={`px-2.5 py-1 whitespace-nowrap ${
                varietyScope === 'active' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Active Varieties
            </button>
            <button
              onClick={() => setVarietyScope('all')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
                varietyScope === 'all' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              All 15 Varieties
            </button>
          </div>

          <span className="hidden text-[11px] text-slate-400 xl:inline">
            Sold: <span className="font-mono text-slate-200">{fmtAcct(totalSoldStems, true)}</span>
            {' · '}
            Closing Stock: <span className="font-mono font-semibold text-emerald-300">{fmtAcct(totalClosingStems, true)} stems</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
            onClick={onOpenLogWastage}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            + Wastage
          </button>
          <button
            onClick={() => onOpenSendKarachi()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Truck className="h-3.5 w-3.5" />
            Send to Karachi
          </button>
          <button
            onClick={onOpenNewPurchase}
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Purchase
          </button>
        </div>
      </div>

      {/* Exact PDF Page 5 Horizontal Daily Stock Matrix */}
      <div className="overflow-auto max-h-[calc(100vh-200px)] rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11px] leading-tight">
          <thead className="sticky top-0 z-20">
            <tr>
              <th
                colSpan={1 + visibleVarieties.length * colsPerVariety + 1}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-3 py-2 text-left text-sm`}
              >
                {state.config.companyName} — Stock Sheet (December 2026)
              </th>
            </tr>
            <tr>
              <th
                rowSpan={2}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} sticky left-0 z-30 w-[86px] px-2 py-1.5 text-center`}
              >
                Date
              </th>
              {visibleVarieties.map((v) => (
                <th
                  key={v.id}
                  colSpan={colsPerVariety}
                  className={`${SHEET_BORDER} ${SHEET_SUBHEADER} border-r-2 border-r-slate-500 px-2 py-1.5 text-center whitespace-nowrap`}
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>{getStockVarietyHeader(v.id, v.shortLabel)}</span>
                    {editingVarId === v.id ? (
                      <span className="no-print inline-flex items-center gap-1">
                        <input
                          type="number"
                          value={editOpeningVal}
                          onChange={(e) => setEditOpeningVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitOpeningEdit(v.id);
                            if (e.key === 'Escape') setEditingVarId(null);
                          }}
                          className="w-16 rounded border border-cyan-300 bg-slate-950 px-1 py-0.5 text-right font-mono text-[10px] text-white"
                          autoFocus
                        />
                        <button onClick={() => commitOpeningEdit(v.id)} className="text-emerald-300 hover:text-emerald-200">
                          <Check className="h-3 w-3" />
                        </button>
                        <button onClick={() => setEditingVarId(null)} className="text-slate-300 hover:text-white">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingVarId(v.id);
                          setEditOpeningVal(String(v.openingStock));
                        }}
                        title={`Edit Dec 1 opening stock for ${v.name}`}
                        className="no-print text-cyan-200/70 hover:text-white"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th
                rowSpan={2}
                className={`${SHEET_BORDER} bg-[#0b3845] min-w-[84px] px-2 py-1.5 text-right text-emerald-200`}
              >
                Day Total Bal
              </th>
            </tr>
            <tr className="text-[10px]">
              {visibleVarieties.map((v, i) => {
                const bg = i % 2 === 0 ? 'bg-[#0e3946]' : 'bg-[#123f4d]';
                return (
                  <React.Fragment key={v.id}>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[60px] px-1.5 py-1 text-right text-slate-200`}>Opening</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[60px] px-1.5 py-1 text-right text-emerald-200`}>Purchases</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[54px] px-1.5 py-1 text-right text-sky-200`}>Sale</th>
                    {hasAnyKarachi && (
                      <th className={`${SHEET_BORDER} ${bg} min-w-[54px] px-1.5 py-1 text-right text-amber-200`}>Karachi</th>
                    )}
                    <th className={`${SHEET_BORDER} ${bg} min-w-[54px] px-1.5 py-1 text-right text-rose-200`}>Wastage</th>
                    <th className={`${SHEET_BORDER} ${bg} border-r-2 border-r-slate-500 min-w-[62px] px-1.5 py-1 text-right text-white`}>
                      Balance
                    </th>
                  </React.Fragment>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {visibleDates.map((d, rIdx) => {
              const rowCls = rIdx % 2 === 0 ? 'bg-slate-900/90' : 'bg-slate-900/55';
              const dayClosingSum = stockVarieties.reduce(
                (a, v) => a + (stockMatrix.byVariety.get(v.id)?.get(d)?.balance ?? 0),
                0
              );

              return (
                <tr key={d} className={`${rowCls} hover:bg-slate-800/45`}>
                  <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-[#0d2530] px-2 py-1 text-center font-mono text-[10.5px] text-cyan-100 whitespace-nowrap`}>
                    {fmtExcelDate(d)}
                  </td>
                  {visibleVarieties.map((v) => {
                    const c = stockMatrix.byVariety.get(v.id)?.get(d);
                    return (
                      <React.Fragment key={v.id}>
                        <td className={`${SHEET_BORDER} px-1.5 py-1 text-right font-mono tabular-nums ${(c?.opening ?? 0) > 0 ? 'text-slate-200' : 'text-slate-600'}`}>
                          {fmtAcct(c?.opening ?? 0)}
                        </td>
                        <td className={`${SHEET_BORDER} px-1.5 py-1 text-right font-mono tabular-nums ${(c?.purchases ?? 0) > 0 ? 'font-medium text-emerald-300' : 'text-slate-700'}`}>
                          {fmtAcct(c?.purchases ?? 0)}
                        </td>
                        <td className={`${SHEET_BORDER} px-1.5 py-1 text-right font-mono tabular-nums ${(c?.sale ?? 0) > 0 ? 'font-medium text-sky-300' : 'text-slate-700'}`}>
                          {fmtAcct(c?.sale ?? 0)}
                        </td>
                        {hasAnyKarachi && (
                          <td className={`${SHEET_BORDER} px-1.5 py-1 text-right font-mono tabular-nums ${(c?.karachi ?? 0) > 0 ? 'font-medium text-amber-300' : 'text-slate-700'}`}>
                            {fmtAcct(c?.karachi ?? 0)}
                          </td>
                        )}
                        <td className={`${SHEET_BORDER} px-1.5 py-1 text-right font-mono tabular-nums ${(c?.wastage ?? 0) > 0 ? 'font-medium text-rose-300' : 'text-slate-700'}`}>
                          {fmtAcct(c?.wastage ?? 0)}
                        </td>
                        <td className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1.5 py-1 text-right font-mono tabular-nums ${(c?.balance ?? 0) > 0 ? 'font-semibold text-white bg-slate-800/35' : 'text-slate-600'}`}>
                          {fmtAcct(c?.balance ?? 0)}
                        </td>
                      </React.Fragment>
                    );
                  })}
                  <td className={`${SHEET_BORDER} bg-[#0e323d] px-2 py-1 text-right font-mono tabular-nums font-semibold text-emerald-200`}>
                    {fmtAcct(dayClosingSum, true)}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className={SHEET_TOTAL_ROW}>
              <td className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#123c49] px-2 py-2 text-center text-xs uppercase`}>
                Total / Bal
              </td>
              {visibleVarieties.map((v) => {
                const t = stockMatrix.totals.get(v.id) || {
                  opening: 0,
                  purchases: 0,
                  sale: 0,
                  karachi: 0,
                  wastage: 0,
                  closing: 0,
                };
                return (
                  <React.Fragment key={v.id}>
                    <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-slate-200`}>
                      {fmtAcct(t.opening)}
                    </td>
                    <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-emerald-200`}>
                      {fmtAcct(t.purchases)}
                    </td>
                    <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-sky-200`}>
                      {fmtAcct(t.sale)}
                    </td>
                    {hasAnyKarachi && (
                      <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-amber-200`}>
                        {fmtAcct(t.karachi)}
                      </td>
                    )}
                    <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-rose-200`}>
                      {fmtAcct(t.wastage)}
                    </td>
                    <td className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1.5 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                      {fmtAcct(t.closing)}
                    </td>
                  </React.Fragment>
                );
              })}
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                {fmtAcct(totalClosingStems, true)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Connected Karachi Dispatches & Wastage Register (only rendered when entries exist) */}
      {(hasAnyKarachi || state.wastage.length > 0) && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {hasAnyKarachi && (
            <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-900">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th colSpan={5} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-left uppercase tracking-wider text-amber-200`}>
                      Shipments Sent to Karachi ({state.karachiShipments.length})
                    </th>
                  </tr>
                  <tr className="bg-slate-800/80 text-slate-300">
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Date</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Ref # / Mode</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Items</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-right`}>Stems</th>
                    <th className={`${SHEET_BORDER} no-print w-8 px-1 py-1`} />
                  </tr>
                </thead>
                <tbody>
                  {state.karachiShipments.map((k) => (
                    <tr key={k.id} className="hover:bg-slate-800/40">
                      <td className={`${SHEET_BORDER} px-2 py-1 font-mono whitespace-nowrap`}>{fmtExcelDate(k.date)}</td>
                      <td className={`${SHEET_BORDER} px-2 py-1 whitespace-nowrap`}>{k.referenceNo} · {k.transportMode}</td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-slate-300`}>
                        {k.lines.map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} ×${l.units}`).join(', ')}
                      </td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-amber-200`}>
                        {fmtAcct(getKarachiShipmentTotalUnits(k), true)}
                      </td>
                      <td className={`${SHEET_BORDER} no-print px-1 py-1 text-center`}>
                        <button
                          onClick={() => onDeleteKarachiShipment(k)}
                          title="Delete Karachi shipment and restore stock"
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

          {state.wastage.length > 0 && (
            <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-900">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th colSpan={5} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2.5 py-1.5 text-left uppercase tracking-wider text-rose-200`}>
                      Damaged / Wastage Entries ({state.wastage.length})
                    </th>
                  </tr>
                  <tr className="bg-slate-800/80 text-slate-300">
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Date</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Variety</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-left`}>Reason</th>
                    <th className={`${SHEET_BORDER} px-2 py-1 text-right`}>Stems</th>
                    <th className={`${SHEET_BORDER} no-print w-8 px-1 py-1`} />
                  </tr>
                </thead>
                <tbody>
                  {state.wastage.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-800/40">
                      <td className={`${SHEET_BORDER} px-2 py-1 font-mono whitespace-nowrap`}>{fmtExcelDate(w.date)}</td>
                      <td className={`${SHEET_BORDER} px-2 py-1 whitespace-nowrap`}>{varietyMap.get(w.varietyId)?.name || w.varietyId}</td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-slate-300`}>{w.reason || '-'}</td>
                      <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-rose-200`}>
                        {fmtAcct(w.units, true)}
                      </td>
                      <td className={`${SHEET_BORDER} no-print px-1 py-1 text-center`}>
                        <button
                          onClick={() => onDeleteWastage(w.id)}
                          title="Remove wastage entry"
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
      )}
    </div>
  );
};
