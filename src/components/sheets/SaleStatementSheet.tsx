import React, { useCallback, useEffect, useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { LedgerState } from '../../types/ledger';
import { computeStockReconciliation } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookSaleStatementPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_SUBTOTAL_ROW,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtSlashFullDate,
} from './sheetHelpers';

interface SaleStatementSheetProps {
  state: LedgerState;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

/** Exact column ordering matching PDF Page 9 Sale Statement */
const STATEMENT_COLS = [
  { id: 'chrys_imp', label: 'CHRYS COLOR', group: 'single' },
  { id: 'chrys_red', label: 'CHRYS RED', group: 'single' },
  { id: 'rose_imp', label: 'COLOR', group: 'rose' },
  { id: 'ever_red_60', label: 'EVER RED 60CM', group: 'rose' },
  { id: 'ever_red_50', label: 'EVER RED 50CM', group: 'rose' },
  { id: 'up_class_60', label: 'UP CLASS 60CM', group: 'rose' },
  { id: 'up_class_50', label: 'UP CLASS 50CM', group: 'rose' },
  { id: 'up_class_40', label: 'UP CLASS 40CM', group: 'rose' },
  { id: 'mdm_red_50', label: 'MDM RED 50CM', group: 'rose' },
  { id: 'gypso_imp', label: 'GYPSO', group: 'single' },
  { id: 'spray_rose', label: 'SPRAY ROSE', group: 'single' },
] as const;

export const SaleStatementSheet: React.FC<SaleStatementSheetProps> = ({
  state,
  onPrintReport,
  registerPrintHandler,
}) => {
  const stockRows = useMemo(() => computeStockReconciliation(state), [state]);
  const stockMap = useMemo(
    () => new Map(stockRows.map((r) => [r.variety.id, r])),
    [stockRows]
  );

  const sortedPurchases = useMemo(
    () => state.purchases.slice().sort((a, b) => a.date.localeCompare(b.date)),
    [state.purchases]
  );

  // Include extra empty lines under STOCK RECEIVED so printed/viewed sheet mirrors Excel form cleanly
  const blankReceivedRows = Math.max(0, 6 - sortedPurchases.length);

  const totalKarachi = useMemo(
    () => STATEMENT_COLS.reduce((a, c) => a + (stockMap.get(c.id)?.sentToKarachi ?? 0), 0),
    [stockMap]
  );

  const sumField = (
    field: 'opening' | 'purchased' | 'totalAvailable' | 'sentToKarachi' | 'wastage' | 'sold' | 'closingBalance'
  ) => STATEMENT_COLS.reduce((a, c) => a + (stockMap.get(c.id)?.[field] ?? 0), 0);

  const handlePrint = useCallback(() => {
    const html = buildWorkbookSaleStatementPrintHtml(state);
    onPrintReport({
      title: 'Sale Statement of Lahore — December 2026',
      subtitle: state.config.companyName,
      filename: 'sale-statement-lahore-dec-2026.html',
      html,
    });
  }, [state, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const headers = [
      'Date / Section',
      'AWB',
      ...STATEMENT_COLS.map((c) => (c.group === 'rose' ? `ROSE - ${c.label}` : c.label)),
      'TOTAL',
    ];
    const rows: (string | number)[][] = [
      [state.config.companyName.toUpperCase()],
      ['SALE STATEMENT OF LAHORE FOR THE MONTH OF DECEMBER-2026'],
      headers,
      [
        'OPENING BALANCE AS ON 01-12-2026',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.opening ?? 0),
        sumField('opening'),
      ],
      ...sortedPurchases.map((p) => {
        const vals = STATEMENT_COLS.map((c) =>
          p.lines.filter((l) => l.varietyId === c.id).reduce((u, l) => u + l.units, 0)
        );
        return [
          fmtSlashFullDate(p.date),
          p.awbNo || p.supplier,
          ...vals,
          vals.reduce((a, b) => a + b, 0),
        ];
      }),
      [
        'TOTAL STOCK RECEIVED',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.purchased ?? 0),
        sumField('purchased'),
      ],
      [
        'TOTAL STOCK OPENING + RECEIVED',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.totalAvailable ?? 0),
        sumField('totalAvailable'),
      ],
      [
        'LESS SENT TO KARACHI',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.sentToKarachi ?? 0),
        sumField('sentToKarachi'),
      ],
      [
        'LESS STOCK DAMAGED',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.wastage ?? 0),
        sumField('wastage'),
      ],
      [
        'STOCK SOLD OUT',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.sold ?? 0),
        sumField('sold'),
      ],
      [
        'Closing Balance as on 31-12-2026',
        '',
        ...STATEMENT_COLS.map((c) => stockMap.get(c.id)?.closingBalance ?? 0),
        sumField('closingBalance'),
      ],
    ];
    downloadCsvFile('December-2026-Lahore-Sale-Statement.csv', rows);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/90 px-3 py-2">
        <span className="text-[11px] text-slate-300">
          Monthly Stock Reconciliation Statement · Closing:{' '}
          <strong className="font-mono text-emerald-300">
            {fmtAcct(sumField('closingBalance'), true)} stems
          </strong>
        </span>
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
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Statement
          </button>
        </div>
      </div>

      {/* Exact PDF Page 9 Sale Statement Table */}
      <div className="overflow-x-auto rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11.5px] leading-tight">
          <thead>
            <tr>
              <th
                colSpan={14}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-4 py-2.5 text-center text-base uppercase tracking-wider`}
              >
                {state.config.companyName}
              </th>
            </tr>
            <tr>
              <th
                colSpan={14}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-4 py-1.5 text-center text-xs uppercase tracking-wider`}
              >
                SALE STATEMENT OF LAHORE FOR THE MONTH OF DECEMBER-2026
              </th>
            </tr>
            <tr className="text-[10.5px]">
              <th
                colSpan={2}
                rowSpan={2}
                className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[230px] px-3 py-2 text-left uppercase`}
              >
                Particulars / Stock Received
              </th>
              <th rowSpan={2} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[78px] px-2 py-2 text-center`}>
                CHRYS<br />COLOR
              </th>
              <th rowSpan={2} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[74px] px-2 py-2 text-center`}>
                CHRYS<br />RED
              </th>
              <th colSpan={7} className={`${SHEET_BORDER} bg-[#155a6d] px-2 py-1 text-center font-bold uppercase tracking-wider text-white`}>
                ROSE
              </th>
              <th rowSpan={2} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[78px] px-2 py-2 text-center`}>
                GYPSO
              </th>
              <th rowSpan={2} className={`${SHEET_BORDER} ${SHEET_COL_HEADER} min-w-[82px] px-2 py-2 text-center`}>
                SPRAY<br />ROSE
              </th>
              <th rowSpan={2} className={`${SHEET_BORDER} bg-[#0b3845] min-w-[86px] px-2 py-2 text-right font-bold text-cyan-200`}>
                TOTAL
              </th>
            </tr>
            <tr className="text-[9.5px]">
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[70px] px-1.5 py-1.5 text-center text-slate-100`}>COLOR</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>EVER RED<br />60CM</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>EVER RED<br />50CM</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>UP CLASS<br />60CM</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>UP CLASS<br />50CM</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>UP CLASS<br />40CM</th>
              <th className={`${SHEET_BORDER} bg-[#0e3946] min-w-[72px] px-1.5 py-1.5 text-center text-slate-100`}>MDM RED<br />50CM</th>
            </tr>
          </thead>

          <tbody>
            {/* Opening Balance Row */}
            <tr className="bg-slate-800/85 font-semibold text-white">
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-2 text-left text-xs uppercase`}>
                OPENING BALANCE AS ON 01-12-2026
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.opening ?? 0;
                return (
                  <td
                    key={c.id}
                    className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums ${
                      v > 0 ? 'text-white' : 'text-slate-500'
                    }`}
                  >
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0e323d] px-2 py-2 text-right font-mono tabular-nums font-bold text-cyan-200`}>
                {fmtAcct(sumField('opening'), true)}
              </td>
            </tr>

            {/* STOCK RECEIVED Section Header */}
            <tr className="bg-[#0d2530] text-[10.5px] font-semibold uppercase text-cyan-100">
              <td className={`${SHEET_BORDER} w-[108px] px-3 py-1.5 text-center`}>Date</td>
              <td className={`${SHEET_BORDER} w-[132px] px-3 py-1.5 text-center`}>AWB / Supplier</td>
              <td colSpan={12} className={`${SHEET_BORDER} px-3 py-1.5 text-left tracking-wider`}>
                STOCK RECEIVED
              </td>
            </tr>

            {/* Recorded Purchases */}
            {sortedPurchases.map((p) => {
              const rowVals = STATEMENT_COLS.map((c) =>
                p.lines.filter((l) => l.varietyId === c.id).reduce((u, l) => u + l.units, 0)
              );
              const rowSum = rowVals.reduce((a, b) => a + b, 0);
              return (
                <tr key={p.id} className="bg-slate-900/90 hover:bg-slate-800/40">
                  <td className={`${SHEET_BORDER} px-2 py-1.5 text-center font-mono text-[11px] text-slate-200`}>
                    {fmtSlashFullDate(p.date)}
                  </td>
                  <td className={`${SHEET_BORDER} px-2 py-1.5 text-center font-mono text-[11px] text-cyan-200`}>
                    {p.awbNo || p.supplier}
                  </td>
                  {rowVals.map((v, i) => (
                    <td
                      key={STATEMENT_COLS[i].id}
                      className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${
                        v > 0 ? 'font-medium text-emerald-300' : 'text-slate-700'
                      }`}
                    >
                      {fmtAcct(v)}
                    </td>
                  ))}
                  <td className={`${SHEET_BORDER} bg-[#0b2730] px-2 py-1.5 text-right font-mono tabular-nums text-emerald-200`}>
                    {fmtAcct(rowSum)}
                  </td>
                </tr>
              );
            })}

            {/* Blank lines preserving exact Excel form look */}
            {Array.from({ length: blankReceivedRows }).map((_, idx) => (
              <tr key={`blank-${idx}`} className={idx % 2 === 0 ? 'bg-slate-900/60' : 'bg-slate-900/35'}>
                <td className={`${SHEET_BORDER} h-7 px-2 py-1 text-center text-slate-700`}>&nbsp;</td>
                <td className={`${SHEET_BORDER} px-2 py-1 text-center text-slate-700`}>&nbsp;</td>
                {STATEMENT_COLS.map((c) => (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1 text-right font-mono text-slate-700`}>
                    &nbsp;
                  </td>
                ))}
                <td className={`${SHEET_BORDER} bg-[#0b2730]/50 px-2 py-1 text-right font-mono text-slate-700`}>
                  -
                </td>
              </tr>
            ))}

            {/* TOTAL STOCK RECEIVED */}
            <tr className={SHEET_SUBTOTAL_ROW}>
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-1.5 text-left text-xs uppercase`}>
                TOTAL STOCK RECEIVED
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.purchased ?? 0;
                return (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${v > 0 ? 'text-emerald-200' : 'text-slate-500'}`}>
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0e323d] px-2 py-1.5 text-right font-mono tabular-nums text-emerald-200`}>
                {fmtAcct(sumField('purchased'))}
              </td>
            </tr>

            {/* TOTAL STOCK OPENING + RECEIVED */}
            <tr className="bg-slate-800/75 font-semibold text-white">
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-1.5 text-left text-xs uppercase`}>
                TOTAL STOCK OPENING + RECEIVED
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.totalAvailable ?? 0;
                return (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${v > 0 ? 'text-white' : 'text-slate-500'}`}>
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0e323d] px-2 py-1.5 text-right font-mono tabular-nums font-bold text-white`}>
                {fmtAcct(sumField('totalAvailable'), true)}
              </td>
            </tr>

            {/* LESS SENT TO KARACHI */}
            <tr className={totalKarachi > 0 ? 'bg-amber-950/30 text-amber-100' : 'bg-slate-900/90 text-slate-300'}>
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-1.5 text-left text-xs uppercase`}>
                LESS SENT TO KARACHI
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.sentToKarachi ?? 0;
                return (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${v > 0 ? 'font-semibold text-amber-300' : 'text-slate-600'}`}>
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0b2730] px-2 py-1.5 text-right font-mono tabular-nums ${totalKarachi > 0 ? 'font-semibold text-amber-200' : 'text-slate-600'}`}>
                {fmtAcct(totalKarachi)}
              </td>
            </tr>

            {/* LESS STOCK DAMAGED */}
            <tr className="bg-slate-900/90 text-slate-300">
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-1.5 text-left text-xs uppercase`}>
                LESS STOCK DAMAGED
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.wastage ?? 0;
                return (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${v > 0 ? 'font-semibold text-rose-300' : 'text-slate-600'}`}>
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0b2730] px-2 py-1.5 text-right font-mono tabular-nums ${sumField('wastage') > 0 ? 'font-semibold text-rose-200' : 'text-slate-600'}`}>
                {fmtAcct(sumField('wastage'))}
              </td>
            </tr>

            {/* STOCK SOLD OUT */}
            <tr className="bg-sky-950/30 font-semibold text-sky-100">
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-1.5 text-left text-xs uppercase`}>
                STOCK SOLD OUT
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.sold ?? 0;
                return (
                  <td key={c.id} className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums ${v > 0 ? 'text-sky-200' : 'text-slate-600'}`}>
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0e323d] px-2 py-1.5 text-right font-mono tabular-nums font-bold text-sky-200`}>
                {fmtAcct(sumField('sold'), true)}
              </td>
            </tr>
          </tbody>

          <tfoot>
            <tr className={SHEET_TOTAL_ROW}>
              <td colSpan={2} className={`${SHEET_BORDER} px-3 py-2.5 text-left text-xs uppercase tracking-wide`}>
                Closing Balance as on 31-12-2026
              </td>
              {STATEMENT_COLS.map((c) => {
                const v = stockMap.get(c.id)?.closingBalance ?? 0;
                return (
                  <td
                    key={c.id}
                    className={`${SHEET_BORDER} px-2 py-2.5 text-right font-mono tabular-nums text-sm ${
                      v > 0 ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {fmtAcct(v)}
                  </td>
                );
              })}
              <td className={`${SHEET_BORDER} bg-[#0d303b] px-2 py-2.5 text-right font-mono tabular-nums text-sm text-emerald-300`}>
                {fmtAcct(sumField('closingBalance'), true)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
