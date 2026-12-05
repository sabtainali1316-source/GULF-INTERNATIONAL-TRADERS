import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { LedgerState, SaleRecord } from '../../types/ledger';
import { computePartyBalances, getAllActiveDates, getSaleGrossTotal } from '../../utils/ledgerEngine';
import { PrintDocument, buildInvoiceHtml } from '../../utils/printHelper';
import { buildWorkbookDailySalesPrintHtml } from '../../utils/sheetPrintHelper';
import {
  SHEET_BANNER,
  SHEET_BORDER,
  SHEET_COL_HEADER,
  SHEET_SUBHEADER,
  SHEET_SUBTOTAL_ROW,
  SHEET_TOTAL_ROW,
  downloadCsvFile,
  fmtAcct,
  fmtDotDate,
  getWorkbookDates,
} from './sheetHelpers';

interface DailySalesSheetProps {
  state: LedgerState;
  onOpenNewSale: () => void;
  onDeleteSale: (id: string) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const DailySalesSheet: React.FC<DailySalesSheetProps> = ({
  state,
  onOpenNewSale,
  onDeleteSale,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [dateScope, setDateScope] = useState<'active' | 'single' | 'full'>('active');
  const [singleDate, setSingleDate] = useState<string>('2026-12-01');
  const [partyScope, setPartyScope] = useState<'active' | 'all'>('active');
  const [rowScope, setRowScope] = useState<'nonzero' | 'all16'>('nonzero');
  const [search, setSearch] = useState('');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const activeDates = useMemo(() => {
    const set = new Set<string>();
    state.sales.forEach((s) => set.add(s.date));
    state.payments.forEach((p) => set.add(p.date));
    const list = Array.from(set).sort();
    return list.length > 0 ? list : getAllActiveDates(state).slice(0, 1);
  }, [state.sales, state.payments, state]);

  useEffect(() => {
    if (activeDates.length > 0 && !activeDates.includes(singleDate)) {
      setSingleDate(activeDates[activeDates.length - 1]);
    }
  }, [activeDates, singleDate]);

  const visibleDates = useMemo(() => {
    if (dateScope === 'single') return [singleDate];
    if (dateScope === 'full') return allDates;
    return activeDates;
  }, [dateScope, singleDate, allDates, activeDates]);

  const creditParties = useMemo(
    () =>
      state.parties
        .filter((p) => p.type === 'credit')
        .slice()
        .sort((a, b) => a.srNo - b.srNo),
    [state.parties]
  );

  // Check if any sale uses synthetic varietyId like cash_ledger_sync
  const extraVarietyIds = useMemo(() => {
    const known = new Set(state.varieties.map((v) => v.id));
    const extras = new Set<string>();
    for (const s of state.sales) {
      for (const l of s.lines) {
        if (!known.has(l.varietyId)) extras.add(l.varietyId);
      }
    }
    return Array.from(extras);
  }, [state.sales, state.varieties]);

  const allRowVarieties = useMemo(
    () => [
      ...state.varieties.map((v) => ({
        id: v.id,
        label: v.id === 'rent' ? 'Rent' : v.name,
        isService: Boolean(v.isService),
      })),
      ...extraVarietyIds.map((id) => ({
        id,
        label: id === 'cash_ledger_sync' ? 'Cash Sales (CSV Sync)' : id,
        isService: true,
      })),
    ],
    [state.varieties, extraVarietyIds]
  );

  // Per-date Cash vs Credit Totals across ALL sales (for exact Excel top header rows)
  const dateHeaderTotals = useMemo(() => {
    const map = new Map<string, { cash: number; credit: number; combined: number }>();
    for (const d of allDates) {
      map.set(d, { cash: 0, credit: 0, combined: 0 });
    }
    for (const s of state.sales) {
      const entry = map.get(s.date) || { cash: 0, credit: 0, combined: 0 };
      const gross = getSaleGrossTotal(s);
      if (s.mode === 'cash') {
        entry.cash += gross;
      } else {
        entry.credit += gross;
      }
      entry.combined += gross;
      map.set(s.date, entry);
    }
    return map;
  }, [state.sales, allDates]);

  const grandTotalSales = useMemo(
    () => state.sales.reduce((sum, s) => sum + getSaleGrossTotal(s), 0),
    [state.sales]
  );

  const visibleCreditParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return creditParties.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !String(p.srNo).includes(q)) {
        const hasMatchingBill = state.sales.some(
          (s) => s.partyId === p.id && s.billNo.toLowerCase().includes(q)
        );
        if (!hasMatchingBill) return false;
      }
      if (partyScope === 'active') {
        const hasSale = state.sales.some(
          (s) => s.partyId === p.id && visibleDates.includes(s.date)
        );
        const hasPay = state.payments.some(
          (pay) => pay.partyId === p.id && visibleDates.includes(pay.date)
        );
        return hasSale || hasPay;
      }
      return true;
    });
  }, [creditParties, partyScope, search, state.sales, state.payments, visibleDates]);

  // Cash sale bills (strictly labeled by Bill No., no fake serial numbers!)
  const visibleCashBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const dateSet = new Set(visibleDates);
    return state.sales
      .filter((s) => s.mode === 'cash' && dateSet.has(s.date))
      .filter((s) => {
        if (!q) return true;
        return (
          s.billNo.toLowerCase().includes(q) ||
          (s.notes?.toLowerCase().includes(q) ?? false) ||
          'cash sale'.includes(q)
        );
      })
      .slice()
      .sort((a, b) =>
        a.date === b.date
          ? a.billNo.localeCompare(b.billNo, undefined, { numeric: true })
          : a.date.localeCompare(b.date)
      );
  }, [state.sales, visibleDates, search]);

  // Precompute party balances strictly before each date
  const priorBalancesByDate = useMemo(() => {
    const cache = new Map<string, Map<string, number>>();
    for (const d of visibleDates) {
      const [y, m, day] = d.split('-').map(Number);
      const prev = new Date(Date.UTC(y, m - 1, day - 1)).toISOString().slice(0, 10);
      const balances = computePartyBalances(state, prev);
      cache.set(d, new Map(balances.map((b) => [b.party.id, b.closingBalance])));
    }
    return cache;
  }, [state, visibleDates]);

  // Grand Variety Summary (bottom of PDF Page 3)
  const varietySummary = useMemo(() => {
    return allRowVarieties.map((v) => {
      const perDate = new Map<
        string,
        { cashUnits: number; cashAmt: number; creditUnits: number; creditAmt: number }
      >();
      let monthUnits = 0;
      let monthAmt = 0;
      for (const s of state.sales) {
        for (const l of s.lines) {
          if (l.varietyId !== v.id) continue;
          const cell = perDate.get(s.date) || {
            cashUnits: 0,
            cashAmt: 0,
            creditUnits: 0,
            creditAmt: 0,
          };
          const amt = l.units * l.rate;
          if (s.mode === 'cash') {
            cell.cashUnits += l.units;
            cell.cashAmt += amt;
          } else {
            cell.creditUnits += l.units;
            cell.creditAmt += amt;
          }
          perDate.set(s.date, cell);
          monthUnits += l.units;
          monthAmt += amt;
        }
      }
      return { variety: v, perDate, monthUnits, monthAmt };
    });
  }, [allRowVarieties, state.sales]);

  const totalStemsAllMonth = useMemo(
    () =>
      varietySummary
        .filter((r) => !r.variety.isService)
        .reduce((a, r) => a + r.monthUnits, 0),
    [varietySummary]
  );

  const handlePrint = useCallback(() => {
    const html = buildWorkbookDailySalesPrintHtml(state, {
      dates: visibleDates,
      includeAllParties: partyScope === 'all',
      includeAll16Rows: rowScope === 'all16',
    });
    onPrintReport({
      title: 'Daily Sales Sheet — December 2026',
      subtitle: `${state.config.companyName} · ${visibleDates.length} date(s)`,
      filename: `daily-sales-sheet-dec-2026.html`,
      html,
    });
  }, [state, visibleDates, partyScope, rowScope, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handlePrintSingleBill = (sale: SaleRecord) => {
    onPrintReport({
      title: `Bill #${sale.billNo}`,
      subtitle: `${sale.mode === 'cash' ? 'Cash Sale' : 'Credit Sale'} · ${fmtDotDate(sale.date)}`,
      filename: `bill-${sale.billNo}.html`,
      html: buildInvoiceHtml(state, sale),
    });
  };

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [
      ['Date', 'Bill No.', 'Type', 'Party Code', 'Party Name', 'Particulars', 'Units', 'Per Unit', 'Total'],
    ];
    const partyMap = new Map(state.parties.map((p) => [p.id, p]));
    const varMap = new Map(allRowVarieties.map((v) => [v.id, v.label]));
    const dateSet = new Set(visibleDates);

    state.sales
      .filter((s) => dateSet.has(s.date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.billNo.localeCompare(b.billNo))
      .forEach((s) => {
        const p = s.mode === 'credit' ? partyMap.get(s.partyId) : undefined;
        s.lines.forEach((l) => {
          rows.push([
            fmtDotDate(s.date),
            s.billNo,
            s.mode === 'cash' ? 'Cash' : 'Credit',
            p ? p.srNo : '',
            p ? p.name : 'Cash Sale',
            varMap.get(l.varietyId) || l.varietyId,
            l.units,
            l.rate,
            l.units * l.rate,
          ]);
        });
      });

    downloadCsvFile(`December-2026-Lahore-Daily-Sales.csv`, rows);
  };

  return (
    <div className="flex flex-col gap-2.5">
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
              Active Dates ({activeDates.length})
            </button>
            <button
              onClick={() => setDateScope('single')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
                dateScope === 'single' ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Single Day
            </button>
            <button
              onClick={() => setDateScope('full')}
              className={`border-l border-slate-700 px-2.5 py-1 whitespace-nowrap ${
                dateScope === 'full' ? 'bg-[#155a6d] text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              All 31 Days
            </button>
          </div>

          {dateScope === 'single' && (
            <select
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-mono text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              {allDates.map((d) => (
                <option key={d} value={d}>
                  {fmtDotDate(d)}
                  {dateHeaderTotals.get(d)?.combined ? ` (${fmtAcct(dateHeaderTotals.get(d)!.combined)})` : ''}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
            <button
              onClick={() => setPartyScope('active')}
              className={`px-2 py-1 whitespace-nowrap ${
                partyScope === 'active' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Active Parties
            </button>
            <button
              onClick={() => setPartyScope('all')}
              className={`border-l border-slate-700 px-2 py-1 whitespace-nowrap ${
                partyScope === 'all' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              All 16 Parties
            </button>
          </div>

          <div className="inline-flex overflow-hidden rounded border border-slate-700 bg-slate-950 text-[11px] font-medium">
            <button
              onClick={() => setRowScope('nonzero')}
              className={`px-2 py-1 whitespace-nowrap ${
                rowScope === 'nonzero' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Non-Zero Items
            </button>
            <button
              onClick={() => setRowScope('all16')}
              className={`border-l border-slate-700 px-2 py-1 whitespace-nowrap ${
                rowScope === 'all16' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              All 16 Rows
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Party or Bill #..."
              className="w-36 rounded border border-slate-700 bg-slate-950 py-1 pl-6 pr-2 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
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
            onClick={onOpenNewSale}
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Sale Bill
          </button>
        </div>
      </div>

      {/* Exact PDF Pages 2–3 Daily Sales Matrix */}
      <div className="overflow-auto max-h-[calc(100vh-172px)] rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11px] leading-tight">
          <thead className="sticky top-0 z-20">
            {/* Row 1: Total Sale per Date */}
            <tr>
              <th className={`${SHEET_BORDER} ${SHEET_BANNER} sticky left-0 z-30 w-[72px] px-2 py-1.5 text-center`}>
                Party Code
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_BANNER} sticky left-[72px] z-30 w-[166px] px-2 py-1.5 text-left`}>
                Party Name / Particulars
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_BANNER} w-[92px] px-2 py-1.5 text-right`}>
                Total Sale
              </th>
              {visibleDates.map((d) => {
                const tot = dateHeaderTotals.get(d)?.combined ?? 0;
                return (
                  <th
                    key={d}
                    colSpan={6}
                    className={`${SHEET_BORDER} ${SHEET_BANNER} px-2 py-1.5 text-center font-mono tabular-nums`}
                  >
                    {fmtAcct(tot)}
                  </th>
                );
              })}
              <th
                colSpan={2}
                className={`${SHEET_BORDER} ${SHEET_BANNER} px-2 py-1.5 text-right font-mono tabular-nums text-emerald-200`}
              >
                {fmtAcct(grandTotalSales, true)}
              </th>
            </tr>

            {/* Row 2: Date Headers */}
            <tr>
              <th
                colSpan={2}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} sticky left-0 z-30 px-2 py-1 text-left text-[10.5px] uppercase tracking-wider`}
              >
                Daily Sales Sheet · Dec 2026
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-2 py-1 text-center text-[10.5px]`}>
                Date
              </th>
              {visibleDates.map((d) => (
                <th
                  key={d}
                  colSpan={6}
                  className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-2 py-1 text-center font-mono text-[11px]`}
                >
                  {fmtDotDate(d)}
                </th>
              ))}
              <th className={`${SHEET_BORDER} ${SHEET_SUBHEADER} w-[92px] px-2 py-1 text-right`}>
                Month PKR
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_SUBHEADER} w-[68px] px-2 py-1 text-right`}>
                Units
              </th>
            </tr>

            {/* Row 3: Cash Sales | Credit Sales daily totals */}
            <tr>
              <th
                colSpan={3}
                className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 px-2 py-1 text-right text-[10px] text-slate-300`}
              >
                Daily Split Totals →
              </th>
              {visibleDates.map((d) => {
                const t = dateHeaderTotals.get(d) || { cash: 0, credit: 0, combined: 0 };
                return (
                  <React.Fragment key={d}>
                    <th
                      colSpan={3}
                      className={`${SHEET_BORDER} bg-emerald-950/65 px-1.5 py-1 text-center text-emerald-200`}
                    >
                      <span className="font-semibold">Cash Sales</span>{' '}
                      <span className="font-mono tabular-nums text-emerald-100">
                        ({fmtAcct(t.cash)})
                      </span>
                    </th>
                    <th
                      colSpan={3}
                      className={`${SHEET_BORDER} bg-sky-950/65 px-1.5 py-1 text-center text-sky-200`}
                    >
                      <span className="font-semibold">Credit Sales</span>{' '}
                      <span className="font-mono tabular-nums text-sky-100">
                        ({fmtAcct(t.credit)})
                      </span>
                    </th>
                  </React.Fragment>
                );
              })}
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2 py-1 text-right font-mono text-[10px]`}>
                PKR
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2 py-1 text-right font-mono text-[10px]`}>
                Stems
              </th>
            </tr>

            {/* Row 4: Units | Per Unit | Total sub-columns */}
            <tr className="text-[10px] text-slate-300">
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 px-2 py-1 text-center`}>
                Sr / Bill
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-[72px] z-30 px-2 py-1 text-left`}>
                Particulars
              </th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2 py-1 text-right`}>
                Opening / Bill
              </th>
              {visibleDates.map((d) => (
                <React.Fragment key={d}>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[46px] px-1 py-1 text-right`}>Units</th>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[50px] px-1 py-1 text-right`}>Rate</th>
                  <th className={`${SHEET_BORDER} bg-[#0d343e] min-w-[70px] px-1 py-1 text-right`}>Total</th>
                  <th className={`${SHEET_BORDER} bg-[#0f3348] min-w-[46px] px-1 py-1 text-right`}>Units</th>
                  <th className={`${SHEET_BORDER} bg-[#0f3348] min-w-[50px] px-1 py-1 text-right`}>Rate</th>
                  <th className={`${SHEET_BORDER} bg-[#0f3348] min-w-[70px] px-1 py-1 text-right`}>Total</th>
                </React.Fragment>
              ))}
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2 py-1 text-right`}>Total</th>
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} px-2 py-1 text-right`}>Qty</th>
            </tr>
          </thead>

          <tbody>
            {/* ========== SECTION A: CREDIT PARTIES (101..116) ========== */}
            <tr>
              <td
                colSpan={3 + visibleDates.length * 6 + 2}
                className={`${SHEET_BORDER} bg-slate-800/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200`}
              >
                Debit / Credit Parties (Sr #101 – #{creditParties[creditParties.length - 1]?.srNo ?? 116}) · Showing {visibleCreditParties.length} of {creditParties.length}
              </td>
            </tr>

            {visibleCreditParties.map((party) => {
              const pSalesAll = state.sales.filter((s) => s.partyId === party.id);
              const pPaymentsAll = state.payments.filter((p) => p.partyId === party.id);

              const monthPartyTotal = pSalesAll.reduce((a, s) => a + getSaleGrossTotal(s), 0);
              const monthPartyUnits = pSalesAll.reduce(
                (a, s) =>
                  a +
                  s.lines.reduce((u, l) => (l.varietyId === 'rent' ? u : u + l.units), 0),
                0
              );

              const partyRowsToShow =
                rowScope === 'all16'
                  ? state.varieties.map((v) => ({
                      id: v.id,
                      label: v.id === 'rent' ? 'Rent' : v.name,
                      isService: Boolean(v.isService),
                    }))
                  : allRowVarieties.filter((v) =>
                      pSalesAll.some(
                        (s) =>
                          visibleDates.includes(s.date) &&
                          s.lines.some((l) => l.varietyId === v.id && l.units > 0)
                      )
                    );

              return (
                <React.Fragment key={party.id}>
                  {/* Party Block Header + Bill No. Row */}
                  <tr className="bg-[#123344] font-semibold text-white">
                    <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-[#123344] px-2 py-1.5 text-center font-mono text-sky-200`}>
                      {party.srNo}
                    </td>
                    <td className={`${SHEET_BORDER} sticky left-[72px] z-10 bg-[#123344] px-2 py-1.5 text-left whitespace-nowrap`}>
                      {party.name}
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono text-[10.5px] text-slate-300`}>
                      Bill No. →
                    </td>
                    {visibleDates.map((d) => {
                      const dSales = pSalesAll.filter((s) => s.date === d);
                      return (
                        <td
                          key={d}
                          colSpan={6}
                          className={`${SHEET_BORDER} px-2 py-1 text-center font-mono text-[10.5px] text-sky-100`}
                        >
                          {dSales.length > 0 ? (
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              {dSales.map((s) => (
                                <span
                                  key={s.id}
                                  className="inline-flex items-center gap-1 text-sky-100"
                                >
                                  <span>#{s.billNo}</span>
                                  <button
                                    onClick={() => handlePrintSingleBill(s)}
                                    title={`Print Bill #${s.billNo}`}
                                    className="no-print text-slate-300 hover:text-white"
                                  >
                                    <Printer className="h-2.5 w-2.5" />
                                  </button>
                                  <button
                                    onClick={() => onDeleteSale(s.id)}
                                    title={`Delete Bill #${s.billNo}`}
                                    className="no-print text-rose-300 hover:text-rose-200"
                                  >
                                    <Trash2 className="h-2.5 w-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                      );
                    })}
                    <td className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums text-sky-200`}>
                      {fmtAcct(monthPartyTotal)}
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1.5 text-right font-mono tabular-nums text-slate-200`}>
                      {fmtAcct(monthPartyUnits)}
                    </td>
                  </tr>

                  {/* Flower Variety Lines */}
                  {partyRowsToShow.map((v) => {
                    let rowMonthAmt = 0;
                    let rowMonthUnits = 0;
                    pSalesAll.forEach((s) =>
                      s.lines.forEach((l) => {
                        if (l.varietyId === v.id) {
                          rowMonthUnits += l.units;
                          rowMonthAmt += l.units * l.rate;
                        }
                      })
                    );

                    return (
                      <tr key={`${party.id}-${v.id}`} className="bg-slate-900/80 hover:bg-slate-800/50">
                        <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-slate-900 px-2 py-0.5 text-center text-slate-600`}>
                          &nbsp;
                        </td>
                        <td className={`${SHEET_BORDER} sticky left-[72px] z-10 bg-slate-900 px-2 py-0.5 text-left text-slate-300 whitespace-nowrap`}>
                          {v.label}
                        </td>
                        <td className={`${SHEET_BORDER} px-2 py-0.5 text-right text-slate-600`}>
                          &nbsp;
                        </td>
                        {visibleDates.map((d) => {
                          const lines = pSalesAll
                            .filter((s) => s.date === d)
                            .flatMap((s) => s.lines.filter((l) => l.varietyId === v.id));
                          const units = lines.reduce((a, l) => a + l.units, 0);
                          const amt = lines.reduce((a, l) => a + l.units * l.rate, 0);
                          const rate = units > 0 ? Math.round(amt / units) : 0;

                          return (
                            <React.Fragment key={d}>
                              {/* Cash cols (blank for credit party) */}
                              <td className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                              <td className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                              <td className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                              {/* Credit cols */}
                              <td
                                className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  units > 0 ? 'text-slate-100' : 'text-slate-700'
                                }`}
                              >
                                {fmtAcct(units)}
                              </td>
                              <td
                                className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  rate > 0 ? 'text-slate-300' : 'text-slate-700'
                                }`}
                              >
                                {fmtAcct(rate)}
                              </td>
                              <td
                                className={`${SHEET_BORDER} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  amt > 0 ? 'font-medium text-sky-200' : 'text-slate-700'
                                }`}
                              >
                                {fmtAcct(amt)}
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td
                          className={`${SHEET_BORDER} px-2 py-0.5 text-right font-mono tabular-nums ${
                            rowMonthAmt > 0 ? 'text-slate-200' : 'text-slate-600'
                          }`}
                        >
                          {fmtAcct(rowMonthAmt)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} px-2 py-0.5 text-right font-mono tabular-nums ${
                            rowMonthUnits > 0 ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {fmtAcct(rowMonthUnits)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Party Block 5 Footer Rows: Total, Previous Balance, Received Cash, Discount, Grand Total */}
                  {(['Total', 'Previous Balance', 'Received Cash', 'Discount', 'Grand Total'] as const).map(
                    (footerLabel) => {
                      const isGrand = footerLabel === 'Grand Total';
                      const rowBg = isGrand
                        ? 'bg-slate-800/95 font-bold text-white border-b-2 border-b-slate-600'
                        : 'bg-slate-900/95 text-slate-300';

                      return (
                        <tr key={`${party.id}-${footerLabel}`} className={rowBg}>
                          <td
                            className={`${SHEET_BORDER} ${
                              isGrand ? 'border-b-2 border-b-slate-600' : ''
                            } sticky left-0 z-10 bg-slate-900 px-2 py-0.5`}
                          />
                          <td
                            className={`${SHEET_BORDER} ${
                              isGrand ? 'border-b-2 border-b-slate-600 font-bold text-white' : ''
                            } sticky left-[72px] z-10 bg-slate-900 px-2 py-0.5 text-left whitespace-nowrap`}
                          >
                            {footerLabel}
                          </td>
                          <td
                            className={`${SHEET_BORDER} ${
                              isGrand ? 'border-b-2 border-b-slate-600' : ''
                            } px-2 py-0.5 text-right font-mono tabular-nums text-slate-400`}
                          >
                            {footerLabel === 'Previous Balance' ? fmtAcct(party.openingBalance) : ''}
                          </td>
                          {visibleDates.map((d) => {
                            const dSales = pSalesAll.filter((s) => s.date === d);
                            const dPays = pPaymentsAll.filter((p) => p.date === d);
                            const daySale = dSales.reduce((a, s) => a + getSaleGrossTotal(s), 0);
                            const dayPrev =
                              priorBalancesByDate.get(d)?.get(party.id) ?? party.openingBalance;
                            const dayRec =
                              dSales.reduce((a, s) => a + s.paidCash, 0) +
                              dPays.reduce((a, p) => a + p.amount, 0);
                            const dayDisc =
                              dSales.reduce((a, s) => a + s.discount, 0) +
                              dPays.reduce((a, p) => a + p.discount, 0);
                            const dayGrand = dayPrev + daySale - dayRec - dayDisc;

                            const val =
                              footerLabel === 'Total'
                                ? daySale
                                : footerLabel === 'Previous Balance'
                                  ? dayPrev
                                  : footerLabel === 'Received Cash'
                                    ? dayRec
                                    : footerLabel === 'Discount'
                                      ? dayDisc
                                      : dayGrand;

                            return (
                              <React.Fragment key={d}>
                                <td
                                  colSpan={3}
                                  className={`${SHEET_BORDER} ${
                                    isGrand ? 'border-b-2 border-b-slate-600' : ''
                                  } px-1 py-0.5 text-right font-mono text-slate-700`}
                                >
                                  -
                                </td>
                                <td
                                  colSpan={3}
                                  className={`${SHEET_BORDER} ${
                                    isGrand ? 'border-b-2 border-b-slate-600 font-bold text-white' : ''
                                  } px-1.5 py-0.5 text-right font-mono tabular-nums ${
                                    footerLabel === 'Received Cash' && val > 0
                                      ? 'text-emerald-300'
                                      : val === 0
                                        ? 'text-slate-600'
                                        : 'text-slate-100'
                                  }`}
                                >
                                  {fmtAcct(val)}
                                </td>
                              </React.Fragment>
                            );
                          })}
                          <td
                            colSpan={2}
                            className={`${SHEET_BORDER} ${
                              isGrand ? 'border-b-2 border-b-slate-600 font-bold text-white' : ''
                            } px-2 py-0.5 text-right font-mono tabular-nums text-slate-300`}
                          >
                            {isGrand
                              ? fmtAcct(
                                  party.openingBalance +
                                    monthPartyTotal -
                                    pSalesAll.reduce((a, s) => a + s.paidCash + s.discount, 0) -
                                    pPaymentsAll.reduce((a, p) => a + p.amount + p.discount, 0),
                                  true
                                )
                              : footerLabel === 'Received Cash'
                                ? fmtAcct(
                                    pSalesAll.reduce((a, s) => a + s.paidCash, 0) +
                                      pPaymentsAll.reduce((a, p) => a + p.amount, 0)
                                  )
                                : ''}
                          </td>
                        </tr>
                      );
                    }
                  )}
                </React.Fragment>
              );
            })}

            {/* ========== SECTION B: CASH SALE BILLS (By Bill No., No Serials) ========== */}
            <tr>
              <td
                colSpan={3 + visibleDates.length * 6 + 2}
                className={`${SHEET_BORDER} bg-slate-800/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200`}
              >
                Cash Sales (By Bill No.) · {visibleCashBills.length} bill(s)
              </td>
            </tr>

            {visibleCashBills.map((sale) => {
              const billGross = getSaleGrossTotal(sale);
              const billStems = sale.lines.reduce(
                (a, l) =>
                  l.varietyId === 'rent' || l.varietyId === 'cash_ledger_sync' ? a : a + l.units,
                0
              );
              const rowsForBill =
                rowScope === 'all16'
                  ? allRowVarieties.filter(
                      (v) =>
                        v.id !== 'cash_ledger_sync' ||
                        sale.lines.some((l) => l.varietyId === 'cash_ledger_sync')
                    )
                  : allRowVarieties.filter((v) => sale.lines.some((l) => l.varietyId === v.id));

              return (
                <React.Fragment key={sale.id}>
                  <tr className="bg-emerald-950/35 font-semibold text-white">
                    <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-[#0d2d28] px-2 py-1 text-center font-mono text-emerald-200 whitespace-nowrap`}>
                      #{sale.billNo}
                    </td>
                    <td className={`${SHEET_BORDER} sticky left-[72px] z-10 bg-[#0d2d28] px-2 py-1 text-left whitespace-nowrap`}>
                      <div className="flex items-center justify-between gap-2">
                        <span>Cash Bill #{sale.billNo}</span>
                        <span className="no-print inline-flex items-center gap-1">
                          <button
                            onClick={() => handlePrintSingleBill(sale)}
                            title={`Print Bill #${sale.billNo}`}
                            className="text-slate-300 hover:text-white"
                          >
                            <Printer className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => onDeleteSale(sale.id)}
                            title={`Delete Bill #${sale.billNo}`}
                            className="text-rose-300 hover:text-rose-200"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono text-[10.5px] text-emerald-200`}>
                      {fmtDotDate(sale.date)}
                    </td>
                    {visibleDates.map((d) => (
                      <React.Fragment key={d}>
                        <td
                          colSpan={3}
                          className={`${SHEET_BORDER} px-1.5 py-1 text-center font-mono text-[10.5px] ${
                            d === sale.date ? 'text-emerald-200 font-semibold' : 'text-slate-700'
                          }`}
                        >
                          {d === sale.date ? `Bill #${sale.billNo}` : '-'}
                        </td>
                        <td colSpan={3} className={`${SHEET_BORDER} px-1 py-1 text-center text-slate-700`}>
                          -
                        </td>
                      </React.Fragment>
                    ))}
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-emerald-200`}>
                      {fmtAcct(billGross, true)}
                    </td>
                    <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-slate-200`}>
                      {fmtAcct(billStems)}
                    </td>
                  </tr>

                  {rowsForBill.map((v, rIdx) => {
                    const isLast = rIdx === rowsForBill.length - 1;
                    const line = sale.lines.find((l) => l.varietyId === v.id);
                    const amt = line ? line.units * line.rate : 0;
                    const bCls = isLast ? 'border-b-2 border-b-slate-700' : '';
                    return (
                      <tr key={`${sale.id}-${v.id}`} className="bg-slate-900/75 hover:bg-slate-800/40">
                        <td className={`${SHEET_BORDER} ${bCls} sticky left-0 z-10 bg-slate-900 px-2 py-0.5`} />
                        <td className={`${SHEET_BORDER} ${bCls} sticky left-[72px] z-10 bg-slate-900 px-2 py-0.5 text-left text-slate-300 whitespace-nowrap`}>
                          {v.label}
                        </td>
                        <td className={`${SHEET_BORDER} ${bCls} px-2 py-0.5 text-right text-slate-600`}>
                          &nbsp;
                        </td>
                        {visibleDates.map((d) => {
                          const active = d === sale.date && line;
                          return (
                            <React.Fragment key={d}>
                              <td
                                className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  active ? 'text-slate-100' : 'text-slate-700'
                                }`}
                              >
                                {active ? fmtAcct(line.units) : '-'}
                              </td>
                              <td
                                className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  active ? 'text-slate-300' : 'text-slate-700'
                                }`}
                              >
                                {active ? fmtAcct(line.rate) : '-'}
                              </td>
                              <td
                                className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono tabular-nums ${
                                  active ? 'font-medium text-emerald-200' : 'text-slate-700'
                                }`}
                              >
                                {active ? fmtAcct(amt) : '-'}
                              </td>
                              <td className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                              <td className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                              <td className={`${SHEET_BORDER} ${bCls} px-1 py-0.5 text-right font-mono text-slate-700`}>-</td>
                            </React.Fragment>
                          );
                        })}
                        <td className={`${SHEET_BORDER} ${bCls} px-2 py-0.5 text-right font-mono tabular-nums text-slate-200`}>
                          {line ? fmtAcct(amt) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} ${bCls} px-2 py-0.5 text-right font-mono tabular-nums text-slate-300`}>
                          {line && !v.isService ? fmtAcct(line.units) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}

            {/* ========== SECTION C: GRAND VARIETY SUMMARY (Bottom of PDF Page 3) ========== */}
            <tr>
              <td
                colSpan={3 + visibleDates.length * 6 + 2}
                className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-3 py-1.5 text-[11px] uppercase tracking-wider`}
              >
                Grand Variety Summary (Units &amp; Value per Flower Variety)
              </td>
            </tr>
            {varietySummary
              .filter((r) => rowScope === 'all16' || r.monthAmt > 0 || r.monthUnits > 0)
              .map((row) => (
                <tr key={`sum-${row.variety.id}`} className={`${SHEET_SUBTOTAL_ROW} text-[11px]`}>
                  <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-slate-800 px-2 py-1 text-center text-slate-400`}>
                    SUM
                  </td>
                  <td className={`${SHEET_BORDER} sticky left-[72px] z-10 bg-slate-800 px-2 py-1 text-left whitespace-nowrap`}>
                    {row.variety.label}
                  </td>
                  <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-slate-200`}>
                    {row.variety.isService ? '-' : fmtAcct(row.monthUnits)}
                  </td>
                  {visibleDates.map((d) => {
                    const c = row.perDate.get(d);
                    return (
                      <React.Fragment key={d}>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums text-emerald-200`}>
                          {c ? fmtAcct(c.cashUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono text-slate-500`}>
                          {c && c.cashUnits > 0 ? fmtAcct(c.cashAmt / c.cashUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums text-emerald-200`}>
                          {c ? fmtAcct(c.cashAmt) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums text-sky-200`}>
                          {c ? fmtAcct(c.creditUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono text-slate-500`}>
                          {c && c.creditUnits > 0 ? fmtAcct(c.creditAmt / c.creditUnits) : '-'}
                        </td>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums text-sky-200`}>
                          {c ? fmtAcct(c.creditAmt) : '-'}
                        </td>
                      </React.Fragment>
                    );
                  })}
                  <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-white`}>
                    {fmtAcct(row.monthAmt)}
                  </td>
                  <td className={`${SHEET_BORDER} px-2 py-1 text-right font-mono tabular-nums text-cyan-200`}>
                    {row.variety.isService ? '-' : fmtAcct(row.monthUnits)}
                  </td>
                </tr>
              ))}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className={SHEET_TOTAL_ROW}>
              <td
                colSpan={2}
                className={`${SHEET_BORDER} sticky left-0 z-30 bg-[#123c49] px-2 py-2 text-left text-xs uppercase`}
              >
                Grand Total (All Dates)
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums`}>
                {fmtAcct(totalStemsAllMonth, true)}
              </td>
              {visibleDates.map((d) => {
                const t = dateHeaderTotals.get(d) || { cash: 0, credit: 0, combined: 0 };
                return (
                  <React.Fragment key={d}>
                    <td colSpan={3} className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                      {fmtAcct(t.cash)}
                    </td>
                    <td colSpan={3} className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-sky-300`}>
                      {fmtAcct(t.credit)}
                    </td>
                  </React.Fragment>
                );
              })}
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-emerald-300`}>
                {fmtAcct(grandTotalSales, true)}
              </td>
              <td className={`${SHEET_BORDER} px-2 py-2 text-right font-mono tabular-nums text-cyan-200`}>
                {fmtAcct(totalStemsAllMonth, true)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
