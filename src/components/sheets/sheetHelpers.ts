import { DailyCashRow, LedgerState } from '../../types/ledger';
import { getPurchaseTotalCost, getSaleGrossTotal } from '../../utils/ledgerEngine';

/**
 * Generates all calendar ISO dates between periodStart and periodEnd (defaults to Dec 1–31, 2026)
 * plus any out-of-range active dates present in state so nothing is ever hidden.
 */
export function getWorkbookDates(state: LedgerState): string[] {
  const start = state.config.periodStart || '2026-12-01';
  const end = state.config.periodEnd || '2026-12-31';
  const set = new Set<string>();

  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (sy && sm && sd && ey && em && ed) {
    const cur = new Date(Date.UTC(sy, sm - 1, sd));
    const last = new Date(Date.UTC(ey, em - 1, ed));
    let guard = 0;
    while (cur <= last && guard < 62) {
      set.add(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
      guard++;
    }
  }

  state.sales.forEach((s) => set.add(s.date));
  state.payments.forEach((p) => set.add(p.date));
  state.deposits.forEach((d) => set.add(d.date));
  state.expenses.forEach((e) => set.add(e.date));
  state.purchases.forEach((p) => set.add(p.date));
  state.wastage.forEach((w) => set.add(w.date));
  (state.karachiShipments || []).forEach((k) => set.add(k.date));

  return Array.from(set).sort();
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Excel Cash Ledger date format: 1/12/26 */
export function fmtSlashShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${String(y).slice(-2)}`;
}

/** Excel Purchase Sheet date format: 01/12/2026 */
export function fmtSlashFullDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/** Excel Daily Sales date format: 01.12.26 */
export function fmtDotDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${String(y).slice(-2)}`;
}

/** Excel Ledger / Stock / Expense / Summary date format: 1/Dec/26 */
export function fmtExcelDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d}/${SHORT_MONTHS[m - 1] ?? m}/${String(y).slice(-2)}`;
}

/** Accounting number format: renders "-" for zero like Excel accounting format */
export function fmtAcct(value: number, showZero = false): string {
  const rounded = Math.round(value);
  if (rounded === 0) return showZero ? '0' : '-';
  if (rounded < 0) return `(${Math.abs(rounded).toLocaleString('en-US')})`;
  return rounded.toLocaleString('en-US');
}

/** Compute daily cash rows across an arbitrary sorted list of dates */
export function computeCashRowsForDates(state: LedgerState, dates: string[]): DailyCashRow[] {
  let runningOpening = state.config.openingCashBalance;
  const rows: DailyCashRow[] = [];

  for (const date of dates) {
    const daySales = state.sales.filter((s) => s.date === date);
    const cashSales = daySales.reduce((sum, sale) => {
      if (sale.mode === 'cash') {
        const gross = getSaleGrossTotal(sale);
        return sum + (sale.paidCash > 0 ? sale.paidCash : Math.max(0, gross - sale.discount));
      }
      return sum + sale.paidCash;
    }, 0);

    const expenses = state.expenses
      .filter((e) => e.date === date)
      .reduce((sum, e) => sum + e.amount, 0);

    const receivedFromDebtors = state.payments
      .filter((p) => p.date === date)
      .reduce((sum, p) => sum + p.amount, 0);

    const dayDeposits = state.deposits.filter((d) => d.date === date);
    const bahDeposit = dayDeposits
      .filter((d) => d.channel === 'BAH')
      .reduce((sum, d) => sum + d.amount, 0);
    const mblDeposit = dayDeposits
      .filter((d) => d.channel === 'MBL')
      .reduce((sum, d) => sum + d.amount, 0);
    const jazzCashDeposit = dayDeposits
      .filter((d) => d.channel === 'JazzCash')
      .reduce((sum, d) => sum + d.amount, 0);
    const counterDeposit = dayDeposits
      .filter((d) => d.channel === 'Counter Cash')
      .reduce((sum, d) => sum + d.amount, 0);
    const cashDepositOnly = dayDeposits
      .filter((d) => d.mode === 'Cash Deposit')
      .reduce((sum, d) => sum + d.amount, 0);
    const onlineTransfers = dayDeposits
      .filter((d) => d.mode === 'Online Transfer')
      .reduce((sum, d) => sum + d.amount, 0);
    const cashDeposit = bahDeposit + mblDeposit + jazzCashDeposit + counterDeposit;

    const cashPurchases = state.purchases
      .filter((p) => p.date === date && p.paymentMode === 'Cash')
      .reduce((sum, p) => sum + getPurchaseTotalCost(p), 0);

    const closingBalance =
      runningOpening + cashSales - expenses + receivedFromDebtors - cashDeposit - cashPurchases;

    rows.push({
      date,
      openingBalance: runningOpening,
      cashSales,
      expenses,
      receivedFromDebtors,
      cashDeposit,
      cashDepositOnly,
      onlineTransfers,
      bahDeposit,
      mblDeposit,
      jazzCashDeposit,
      counterDeposit,
      cashPurchases,
      closingBalance,
    });

    runningOpening = closingBalance;
  }

  return rows;
}

/** Shared Excel dark-workbook surface styling tokens */
export const SHEET_BORDER = 'border border-slate-700/75';
export const SHEET_BANNER = 'bg-[#104959] text-white font-display font-bold tracking-wide';
export const SHEET_SUBHEADER = 'bg-[#155a6d] text-slate-50 font-semibold';
export const SHEET_COL_HEADER = 'bg-[#0e3946] text-slate-100 font-semibold';
export const SHEET_TOTAL_ROW = 'bg-[#123c49] text-white font-bold';
export const SHEET_SUBTOTAL_ROW = 'bg-slate-800/90 text-slate-100 font-semibold';

/** Trigger browser CSV file download */
export function downloadCsvFile(filename: string, rows: (string | number)[][]): void {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? '');
          return s.includes(',') || s.includes('"') || s.includes('\n')
            ? `"${s.replace(/"/g, '""')}"`
            : s;
        })
        .join(',')
    )
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Returns exact display label for workbook flower variety in Stock Sheet (PDF Page 5) */
export function getStockVarietyHeader(id: string, fallback: string): string {
  const map: Record<string, string> = {
    chrys_imp: 'Chrysanthemum',
    rose_imp: 'Rose',
    gypso_imp: 'Gypsophilla',
    spray_rose: 'Spray Rose',
    deco_imp: 'Deco',
    carnation: 'Carnation',
    ever_red_60: 'EVER RED 60CM',
    ever_red_50: 'EVER RED 50CM',
    up_class_60: 'UP CLASS 60CM',
    up_class_50: 'UP CLASS 50CM',
    up_class_40: 'UP CLASS 40CM',
    carnation_red: 'Carnation Red',
    chrys_red: 'Chrys Red',
    spray_red: 'Spray Rose Red',
    mdm_red_50: 'MDM Red 50cm',
  };
  return map[id] || fallback;
}
