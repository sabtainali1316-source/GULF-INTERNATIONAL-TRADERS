import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, UserPlus } from 'lucide-react';
import { LedgerState } from '../../types/ledger';
import { getAllActiveDates, getSaleGrossTotal } from '../../utils/ledgerEngine';
import { PrintDocument } from '../../utils/printHelper';
import { buildWorkbookCustomerLedgerPrintHtml } from '../../utils/sheetPrintHelper';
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

interface CustomerLedgerSheetProps {
  state: LedgerState;
  onOpenReceivePayment: (partyId?: string) => void;
  onOpenAddParty: () => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

interface DayCustomerCell {
  billNo: string;
  particulars: string;
  sale: number;
  received: number;
  disc: number;
  balance: number;
}

export const CustomerLedgerSheet: React.FC<CustomerLedgerSheetProps> = ({
  state,
  onOpenReceivePayment,
  onOpenAddParty,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [dateScope, setDateScope] = useState<'active' | 'full'>('active');
  const [customerFilter, setCustomerFilter] = useState<'all' | 'active' | string>('all');

  const allDates = useMemo(() => getWorkbookDates(state), [state]);
  const activeDates = useMemo(() => {
    const active = getAllActiveDates(state);
    return active.length > 0 ? active : ['2026-12-01'];
  }, [state]);

  const visibleDates = useMemo(
    () => (dateScope === 'full' ? allDates : activeDates),
    [dateScope, allDates, activeDates]
  );

  const allCreditParties = useMemo(
    () =>
      state.parties
        .filter((p) => p.type === 'credit')
        .slice()
        .sort((a, b) => a.srNo - b.srNo),
    [state.parties]
  );

  // Compute full running ledger per customer across all dates in exact order
  const ledgerMatrix = useMemo(() => {
    const byParty = new Map<string, Map<string, DayCustomerCell>>();
    const partyTotals = new Map<
      string,
      { sale: number; received: number; disc: number; closing: number }
    >();

    for (const party of allCreditParties) {
      const dateMap = new Map<string, DayCustomerCell>();
      let running = party.openingBalance;
      let sumSale = 0;
      let sumRec = 0;
      let sumDisc = 0;

      for (const date of allDates) {
        const dSales = state.sales.filter((s) => s.partyId === party.id && s.date === date);
        const dPays = state.payments.filter((p) => p.partyId === party.id && p.date === date);

        const sale = dSales.reduce((a, s) => a + getSaleGrossTotal(s), 0);
        const rec =
          dSales.reduce((a, s) => a + s.paidCash, 0) +
          dPays.reduce((a, p) => a + p.amount, 0);
        const disc =
          dSales.reduce((a, s) => a + s.discount, 0) +
          dPays.reduce((a, p) => a + p.discount, 0);

        running = running + sale - rec - disc;
        sumSale += sale;
        sumRec += rec;
        sumDisc += disc;

        const bills = dSales.map((s) => s.billNo).filter(Boolean).join(', ');
        const parts: string[] = [];
        if (sale > 0) parts.push('Credit Sale');
        if (dPays.length > 0) {
          parts.push(dPays.map((p) => p.reference || p.method).join(', '));
        }

        dateMap.set(date, {
          billNo: bills,
          particulars: parts.join(' / '),
          sale,
          received: rec,
          disc,
          balance: running,
        });
      }

      byParty.set(party.id, dateMap);
      partyTotals.set(party.id, {
        sale: sumSale,
        received: sumRec,
        disc: sumDisc,
        closing: running,
      });
    }

    return { byParty, partyTotals };
  }, [allCreditParties, allDates, state.sales, state.payments]);

  const visibleParties = useMemo(() => {
    if (customerFilter === 'all') return allCreditParties;
    if (customerFilter === 'active') {
      return allCreditParties.filter((p) => {
        const t = ledgerMatrix.partyTotals.get(p.id);
        return (
          p.openingBalance !== 0 ||
          (t && (t.sale > 0 || t.received > 0 || t.disc > 0 || t.closing !== 0))
        );
      });
    }
    return allCreditParties.filter((p) => p.id === customerFilter);
  }, [allCreditParties, customerFilter, ledgerMatrix.partyTotals]);

  const grandTotals = useMemo(() => {
    let opening = 0;
    let sale = 0;
    let received = 0;
    let disc = 0;
    let closing = 0;
    for (const p of allCreditParties) {
      opening += p.openingBalance;
      const t = ledgerMatrix.partyTotals.get(p.id);
      if (t) {
        sale += t.sale;
        received += t.received;
        disc += t.disc;
        closing += t.closing;
      }
    }
    return { opening, sale, received, disc, closing };
  }, [allCreditParties, ledgerMatrix.partyTotals]);

  const handlePrint = useCallback(() => {
    const html = buildWorkbookCustomerLedgerPrintHtml(state, {
      dates: visibleDates,
      partyIds: visibleParties.map((p) => p.id),
    });
    onPrintReport({
      title: 'Customer Ledger — December 2026',
      subtitle: `${state.config.companyName} · ${visibleParties.length} customer(s)`,
      filename: `customer-ledger-dec-2026.html`,
      html,
    });
  }, [state, visibleDates, visibleParties, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const r1: (string | number)[] = ['Sr #'];
    const r2: (string | number)[] = ['Customer'];
    const r3: (string | number)[] = ['Date'];
    const r4: (string | number)[] = ['Opening Balance'];

    visibleParties.forEach((p) => {
      r1.push(p.srNo, '', '', '', '', '');
      r2.push(p.name, '', '', '', '', '');
      r3.push('Bill #', 'Particulars', 'Sale', 'Received', 'Disc', 'Balance');
      r4.push('', '', '', '', '', p.openingBalance);
    });
    r1.push('TOTAL', '', '', '');
    r2.push('All Customers', '', '', '');
    r3.push('Total Sale', 'Total Received', 'Total Disc', 'Total Blnc');
    r4.push('', '', '', grandTotals.opening);

    const rows: (string | number)[][] = [r1, r2, r3, r4];

    visibleDates.forEach((d) => {
      const row: (string | number)[] = [fmtExcelDate(d)];
      let daySale = 0;
      let dayRec = 0;
      let dayDisc = 0;
      let dayBlnc = 0;
      visibleParties.forEach((p) => {
        const c = ledgerMatrix.byParty.get(p.id)?.get(d);
        row.push(
          c?.billNo || '',
          c?.particulars || '',
          c?.sale || '',
          c?.received || '',
          c?.disc || '',
          c?.balance ?? p.openingBalance
        );
      });
      allCreditParties.forEach((p) => {
        const c = ledgerMatrix.byParty.get(p.id)?.get(d);
        daySale += c?.sale ?? 0;
        dayRec += c?.received ?? 0;
        dayDisc += c?.disc ?? 0;
        dayBlnc += c?.balance ?? p.openingBalance;
      });
      row.push(daySale || '', dayRec || '', dayDisc || '', dayBlnc);
      rows.push(row);
    });

    downloadCsvFile(`December-2026-Lahore-Customer-Ledger.csv`, rows);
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

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All {allCreditParties.length} Customers (Side-by-Side)</option>
            <option value="active">With Balance / Activity Only</option>
            {allCreditParties.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.srNo} — {p.name} ({fmtAcct(ledgerMatrix.partyTotals.get(p.id)?.closing ?? 0, true)})
              </option>
            ))}
          </select>

          <span className="hidden text-[11px] text-slate-400 xl:inline">
            Opening: <span className="font-mono text-slate-200">{fmtAcct(grandTotals.opening, true)}</span>
            {' · '}
            Receivable: <span className="font-mono font-semibold text-amber-300">{fmtAcct(grandTotals.closing, true)}</span>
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
            onClick={onOpenAddParty}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Party
          </button>
          <button
            onClick={() =>
              onOpenReceivePayment(
                customerFilter !== 'all' && customerFilter !== 'active' ? customerFilter : undefined
              )
            }
            className="inline-flex items-center gap-1 rounded bg-[#155a6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#196b82] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Receive Payment
          </button>
        </div>
      </div>

      {/* Exact PDF Page 4 Horizontal Side-by-Side Customer Ledger */}
      <div className="overflow-auto max-h-[calc(100vh-172px)] rounded border border-slate-700/80 bg-slate-950">
        <table className="w-max min-w-full border-collapse text-[11px] leading-tight">
          <thead className="sticky top-0 z-20">
            {/* Row 1: Sr # */}
            <tr>
              <th className={`${SHEET_BORDER} ${SHEET_BANNER} sticky left-0 z-30 w-[84px] px-2 py-1.5 text-center`}>
                Sr #
              </th>
              {visibleParties.map((p) => (
                <th
                  key={p.id}
                  colSpan={6}
                  className={`${SHEET_BORDER} ${SHEET_BANNER} px-2 py-1.5 text-center font-mono text-xs`}
                >
                  {p.srNo}
                </th>
              ))}
              <th
                colSpan={4}
                className={`${SHEET_BORDER} bg-[#0b3845] px-2 py-1.5 text-center font-display text-xs font-bold uppercase tracking-wider text-amber-200`}
              >
                All Customers Summary
              </th>
            </tr>

            {/* Row 2: Customer Names */}
            <tr>
              <th className={`${SHEET_BORDER} ${SHEET_SUBHEADER} sticky left-0 z-30 px-2 py-1.5 text-center`}>
                Customer
              </th>
              {visibleParties.map((p) => (
                <th
                  key={p.id}
                  colSpan={6}
                  className={`${SHEET_BORDER} ${SHEET_SUBHEADER} px-2 py-1.5 text-center whitespace-nowrap`}
                >
                  <div className="flex items-center justify-center gap-2">
                    <span>{p.name}</span>
                    <button
                      onClick={() => onOpenReceivePayment(p.id)}
                      title={`Receive payment from ${p.name}`}
                      className="no-print rounded border border-cyan-300/30 bg-cyan-950/50 px-1 py-0.5 text-[9.5px] font-medium text-cyan-100 hover:bg-cyan-900/70"
                    >
                      +Recv
                    </button>
                  </div>
                </th>
              ))}
              <th
                colSpan={4}
                className={`${SHEET_BORDER} bg-[#104959] px-2 py-1.5 text-center text-[10.5px] font-semibold text-slate-100`}
              >
                16 Credit Accounts
              </th>
            </tr>

            {/* Row 3: Column Headers */}
            <tr className="text-[10px]">
              <th className={`${SHEET_BORDER} ${SHEET_COL_HEADER} sticky left-0 z-30 px-2 py-1.5 text-center`}>
                Date
              </th>
              {visibleParties.map((p, i) => {
                const bg = i % 2 === 0 ? 'bg-[#0e3946]' : 'bg-[#123f4d]';
                return (
                  <React.Fragment key={p.id}>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[58px] px-1 py-1 text-center text-slate-200`}>Bill #</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[78px] px-1 py-1 text-left text-slate-200`}>Particulars</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[66px] px-1 py-1 text-right text-slate-200`}>Sale</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[66px] px-1 py-1 text-right text-slate-200`}>Received</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[48px] px-1 py-1 text-right text-slate-200`}>Disc</th>
                    <th className={`${SHEET_BORDER} ${bg} min-w-[74px] px-1 py-1 text-right text-white border-r-2 border-r-slate-500`}>
                      Balance
                    </th>
                  </React.Fragment>
                );
              })}
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[76px] px-1.5 py-1 text-right text-sky-200`}>
                Total Sale
              </th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[76px] px-1.5 py-1 text-right text-emerald-200`}>
                Total Rec.
              </th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[54px] px-1.5 py-1 text-right text-slate-200`}>
                Total Disc
              </th>
              <th className={`${SHEET_BORDER} bg-[#0b303b] min-w-[84px] px-1.5 py-1 text-right text-amber-200`}>
                Total Blnc
              </th>
            </tr>
          </thead>

          <tbody>
            {/* Row 4: Opening Balance Row (Matches PDF Page 4) */}
            <tr className="bg-slate-800/85 font-semibold text-white">
              <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-slate-800 px-2 py-1.5 text-center text-[10.5px] whitespace-nowrap`}>
                Opening
              </td>
              {visibleParties.map((p) => (
                <React.Fragment key={p.id}>
                  <td colSpan={5} className={`${SHEET_BORDER} px-1.5 py-1.5 text-right text-[10px] text-slate-400`}>
                    Bal b/f
                  </td>
                  <td className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1.5 py-1.5 text-right font-mono tabular-nums ${p.openingBalance > 0 ? 'text-white' : 'text-slate-500'}`}>
                    {fmtAcct(p.openingBalance)}
                  </td>
                </React.Fragment>
              ))}
              <td className={`${SHEET_BORDER} px-1.5 py-1.5 text-right font-mono text-slate-500`}>-</td>
              <td className={`${SHEET_BORDER} px-1.5 py-1.5 text-right font-mono text-slate-500`}>-</td>
              <td className={`${SHEET_BORDER} px-1.5 py-1.5 text-right font-mono text-slate-500`}>-</td>
              <td className={`${SHEET_BORDER} bg-[#0d333f] px-1.5 py-1.5 text-right font-mono tabular-nums font-bold text-amber-200`}>
                {fmtAcct(grandTotals.opening, true)}
              </td>
            </tr>

            {/* Daily Rows 1/Dec/26 .. 31/Dec/26 */}
            {visibleDates.map((d, rowIdx) => {
              let dayTotalSale = 0;
              let dayTotalRec = 0;
              let dayTotalDisc = 0;
              let dayTotalBlnc = 0;

              allCreditParties.forEach((p) => {
                const c = ledgerMatrix.byParty.get(p.id)?.get(d);
                dayTotalSale += c?.sale ?? 0;
                dayTotalRec += c?.received ?? 0;
                dayTotalDisc += c?.disc ?? 0;
                dayTotalBlnc += c?.balance ?? p.openingBalance;
              });

              const rowCls = rowIdx % 2 === 0 ? 'bg-slate-900/90' : 'bg-slate-900/55';

              return (
                <tr key={d} className={`${rowCls} hover:bg-slate-800/45`}>
                  <td className={`${SHEET_BORDER} sticky left-0 z-10 bg-[#0d2530] px-2 py-1 text-center font-mono text-[10.5px] font-medium text-cyan-100 whitespace-nowrap`}>
                    {fmtExcelDate(d)}
                  </td>
                  {visibleParties.map((p) => {
                    const c = ledgerMatrix.byParty.get(p.id)?.get(d);
                    const hasAct = c && (c.sale > 0 || c.received > 0 || c.disc > 0);
                    return (
                      <React.Fragment key={p.id}>
                        <td className={`${SHEET_BORDER} px-1 py-1 text-center font-mono text-[10px] text-slate-300 whitespace-nowrap`}>
                          {c?.billNo || ''}
                        </td>
                        <td
                          title={c?.particulars || undefined}
                          className={`${SHEET_BORDER} max-w-[100px] truncate px-1 py-1 text-left text-[10px] text-slate-400`}
                        >
                          {c?.particulars || ''}
                        </td>
                        <td
                          className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            c && c.sale > 0 ? 'font-medium text-sky-300' : 'text-slate-700'
                          }`}
                        >
                          {fmtAcct(c?.sale ?? 0)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            c && c.received > 0 ? 'font-medium text-emerald-300' : 'text-slate-700'
                          }`}
                        >
                          {fmtAcct(c?.received ?? 0)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} px-1 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            c && c.disc > 0 ? 'text-amber-300' : 'text-slate-700'
                          }`}
                        >
                          {fmtAcct(c?.disc ?? 0)}
                        </td>
                        <td
                          className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                            hasAct
                              ? 'font-semibold text-white bg-slate-800/45'
                              : (c?.balance ?? 0) > 0
                                ? 'text-slate-200'
                                : 'text-slate-600'
                          }`}
                        >
                          {fmtAcct(c?.balance ?? p.openingBalance)}
                        </td>
                      </React.Fragment>
                    );
                  })}

                  {/* Summary Right Block */}
                  <td
                    className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                      dayTotalSale > 0 ? 'font-semibold text-sky-200' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(dayTotalSale)}
                  </td>
                  <td
                    className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                      dayTotalRec > 0 ? 'font-semibold text-emerald-200' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(dayTotalRec)}
                  </td>
                  <td
                    className={`${SHEET_BORDER} bg-[#0b2730] px-1.5 py-1 text-right font-mono tabular-nums whitespace-nowrap ${
                      dayTotalDisc > 0 ? 'text-amber-200' : 'text-slate-600'
                    }`}
                  >
                    {fmtAcct(dayTotalDisc)}
                  </td>
                  <td className={`${SHEET_BORDER} bg-[#0e323d] px-1.5 py-1 text-right font-mono tabular-nums font-semibold text-amber-100 whitespace-nowrap`}>
                    {fmtAcct(dayTotalBlnc, true)}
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
              {visibleParties.map((p) => {
                const t = ledgerMatrix.partyTotals.get(p.id) || {
                  sale: 0,
                  received: 0,
                  disc: 0,
                  closing: p.openingBalance,
                };
                return (
                  <React.Fragment key={p.id}>
                    <td colSpan={2} className={`${SHEET_BORDER} px-1 py-2 text-right text-[10px] text-slate-300`}>
                      Closing
                    </td>
                    <td className={`${SHEET_BORDER} px-1 py-2 text-right font-mono tabular-nums text-sky-200`}>
                      {fmtAcct(t.sale)}
                    </td>
                    <td className={`${SHEET_BORDER} px-1 py-2 text-right font-mono tabular-nums text-emerald-200`}>
                      {fmtAcct(t.received)}
                    </td>
                    <td className={`${SHEET_BORDER} px-1 py-2 text-right font-mono tabular-nums text-amber-200`}>
                      {fmtAcct(t.disc)}
                    </td>
                    <td className={`${SHEET_BORDER} border-r-2 border-r-slate-500 px-1.5 py-2 text-right font-mono tabular-nums text-white`}>
                      {fmtAcct(t.closing)}
                    </td>
                  </React.Fragment>
                );
              })}
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-sky-200`}>
                {fmtAcct(grandTotals.sale, true)}
              </td>
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-emerald-200`}>
                {fmtAcct(grandTotals.received, true)}
              </td>
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-amber-200`}>
                {fmtAcct(grandTotals.disc)}
              </td>
              <td className={`${SHEET_BORDER} px-1.5 py-2 text-right font-mono tabular-nums text-amber-300`}>
                {fmtAcct(grandTotals.closing, true)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
