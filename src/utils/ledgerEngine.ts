import {
  DailyCashRow,
  DepositChannel,
  DepositEntry,
  DepositMode,
  FlowerVariety,
  KarachiShipment,
  LedgerState,
  PartyComputedBalance,
  PurchaseRecord,
  SaleLineItem,
  SaleRecord,
  StockRow,
  WastageAction,
  WastageCategory,
  WastageEntry,
  WastageStage,
} from '../types/ledger';
import {
  SYNC_SUMMARY_VARIETY_ID,
  isKarachiName,
  matchVarietyId,
} from './cashLedgerSync';

export function formatPKR(value: number): string {
  const rounded = Math.round(value);
  return rounded.toLocaleString('en-PK');
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

export const KARACHI_TIME_ZONE = 'Asia/Karachi';

export function getKarachiTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: KARACHI_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback below uses fixed UTC+5 offset (Pakistan Standard Time, no DST)
  }
  const pktMs = now.getTime() + 5 * 60 * 60 * 1000;
  return new Date(pktMs).toISOString().slice(0, 10);
}

export function formatKarachiDateTime(input: string | Date = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' ? input : '';
  }
  try {
    const formatted = date.toLocaleString('en-PK', {
      timeZone: KARACHI_TIME_ZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${formatted} PKT`;
  } catch {
    return `${getKarachiTodayIso(date)} PKT`;
  }
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const BUILTIN_SERVICE_VARIETY_IDS = new Set<string>([SYNC_SUMMARY_VARIETY_ID, 'rent']);

export function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getServiceVarietyIds(varieties: LedgerState['varieties']): Set<string> {
  const set = new Set<string>(BUILTIN_SERVICE_VARIETY_IDS);
  for (const v of varieties) {
    if (v.isService) set.add(v.id);
  }
  return set;
}

export function getSaleGrossTotal(sale: SaleRecord): number {
  return sale.lines.reduce(
    (acc, line) => acc + toFiniteNumber(line.units) * toFiniteNumber(line.rate),
    0
  );
}

export function getSaleStemsTotal(
  sale: SaleRecord,
  serviceVarietyIds?: Set<string>
): number {
  return sale.lines.reduce((acc, line) => {
    if (BUILTIN_SERVICE_VARIETY_IDS.has(line.varietyId) || serviceVarietyIds?.has(line.varietyId)) {
      return acc;
    }
    return acc + toFiniteNumber(line.units);
  }, 0);
}

export function getPurchaseTotalCost(purchase: PurchaseRecord): number {
  return purchase.lines.reduce(
    (acc, line) => acc + toFiniteNumber(line.units) * toFiniteNumber(line.costPerUnit),
    0
  );
}

export function getPurchaseTotalUnits(
  purchase: PurchaseRecord,
  serviceVarietyIds?: Set<string>
): number {
  return purchase.lines.reduce((acc, line) => {
    if (BUILTIN_SERVICE_VARIETY_IDS.has(line.varietyId) || serviceVarietyIds?.has(line.varietyId)) {
      return acc;
    }
    return acc + toFiniteNumber(line.units);
  }, 0);
}

export function getKarachiShipmentTotalUnits(
  shipment: KarachiShipment,
  serviceVarietyIds?: Set<string>
): number {
  return shipment.lines.reduce((acc, line) => {
    if (BUILTIN_SERVICE_VARIETY_IDS.has(line.varietyId) || serviceVarietyIds?.has(line.varietyId)) {
      return acc;
    }
    return acc + toFiniteNumber(line.units);
  }, 0);
}

export function getKarachiShipmentEstimatedValue(
  shipment: KarachiShipment,
  varietyDefaultRateMap?: Map<string, number>
): number {
  return shipment.lines.reduce((acc, line) => {
    const rate =
      typeof line.rate === 'number' && Number.isFinite(line.rate)
        ? line.rate
        : (varietyDefaultRateMap?.get(line.varietyId) ?? 0);
    return acc + toFiniteNumber(line.units) * toFiniteNumber(rate);
  }, 0);
}

export function getAllActiveDates(state: LedgerState): string[] {
  const set = new Set<string>();
  state.sales.forEach((s) => set.add(s.date));
  state.payments.forEach((p) => set.add(p.date));
  state.deposits.forEach((d) => set.add(d.date));
  state.expenses.forEach((e) => set.add(e.date));
  state.purchases.forEach((p) => set.add(p.date));
  state.wastage.forEach((w) => set.add(w.date));
  (state.karachiShipments || []).forEach((k) => set.add(k.date));
  return Array.from(set).sort();
}

export function computeDailyCashLedger(state: LedgerState): DailyCashRow[] {
  const dates = getAllActiveDates(state);
  let runningOpening = state.config.openingCashBalance;
  const rows: DailyCashRow[] = [];

  for (const date of dates) {
    const daySales = state.sales.filter((s) => s.date === date);
    // Cash inflows from sales = cash buyer sales paid + any cash paid directly at credit invoice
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

export function computePartyBalances(state: LedgerState, upToDate?: string): PartyComputedBalance[] {
  return state.parties
    .filter((party) => party.type === 'credit')
    .slice()
    .sort((a, b) => a.srNo - b.srNo)
    .map((party) => {
      const partySales = state.sales.filter(
        (s) => s.partyId === party.id && (!upToDate || s.date <= upToDate)
      );
      const partyPayments = state.payments.filter(
        (p) => p.partyId === party.id && (!upToDate || p.date <= upToDate)
      );

      const totalSales = partySales.reduce((acc, s) => acc + getSaleGrossTotal(s), 0);
      const paidAtSale = partySales.reduce((acc, s) => acc + s.paidCash, 0);
      const saleDiscounts = partySales.reduce((acc, s) => acc + s.discount, 0);
      const debtorReceipts = partyPayments.reduce((acc, p) => acc + p.amount, 0);
      const paymentDiscounts = partyPayments.reduce((acc, p) => acc + p.discount, 0);
      const totalDiscounts = saleDiscounts + paymentDiscounts;

      const closingBalance =
        party.openingBalance + totalSales - paidAtSale - debtorReceipts - totalDiscounts;

      const allDates = [
        ...partySales.map((s) => s.date),
        ...partyPayments.map((p) => p.date),
      ].sort();

      return {
        party,
        totalSales,
        paidAtSale,
        debtorReceipts,
        totalDiscounts,
        closingBalance,
        billCount: partySales.length,
        lastActivityDate: allDates.length ? allDates[allDates.length - 1] : null,
      };
    });
}

export function computeStockReconciliation(
  state: LedgerState,
  targetDate?: string
): StockRow[] {
  const serviceIds = getServiceVarietyIds(state.varieties);
  const seenIds = new Set<string>();
  const flowerVarieties: LedgerState['varieties'] = [];

  for (const v of state.varieties) {
    if (!v.id || serviceIds.has(v.id) || seenIds.has(v.id)) continue;
    seenIds.add(v.id);
    flowerVarieties.push(v);
  }

  // Ensure any non-service variety referenced in transactions is never silently dropped
  const ensureReferencedVariety = (varietyId: string | undefined) => {
    if (!varietyId || serviceIds.has(varietyId) || seenIds.has(varietyId)) return;
    seenIds.add(varietyId);
    flowerVarieties.push({
      id: varietyId,
      name: varietyId,
      shortLabel: 'Unlisted',
      defaultRate: 0,
      openingStock: 0,
    });
  };

  for (const purchase of state.purchases) {
    for (const line of purchase.lines) ensureReferencedVariety(line.varietyId);
  }
  for (const sale of state.sales) {
    for (const line of sale.lines) ensureReferencedVariety(line.varietyId);
  }
  for (const shipment of state.karachiShipments || []) {
    for (const line of shipment.lines) ensureReferencedVariety(line.varietyId);
  }
  for (const waste of state.wastage) {
    ensureReferencedVariety(waste.varietyId);
  }

  return flowerVarieties.map((variety) => {
    const openingBase = toFiniteNumber(variety.openingStock);

    let priorPurchases = 0;
    let priorSold = 0;
    let priorKarachi = 0;
    let priorWastage = 0;

    let periodPurchases = 0;
    let periodSold = 0;
    let periodKarachi = 0;
    let periodWastage = 0;
    let periodRevenue = 0;

    for (const purchase of state.purchases) {
      const qty = purchase.lines
        .filter((l) => l.varietyId === variety.id)
        .reduce((a, l) => a + toFiniteNumber(l.units), 0);
      if (!targetDate) {
        periodPurchases += qty;
      } else if (purchase.date < targetDate) {
        priorPurchases += qty;
      } else if (purchase.date === targetDate) {
        periodPurchases += qty;
      }
    }

    for (const sale of state.sales) {
      for (const line of sale.lines) {
        if (line.varietyId !== variety.id) continue;
        const units = toFiniteNumber(line.units);
        const rate = toFiniteNumber(line.rate);
        if (!targetDate) {
          periodSold += units;
          periodRevenue += units * rate;
        } else if (sale.date < targetDate) {
          priorSold += units;
        } else if (sale.date === targetDate) {
          periodSold += units;
          periodRevenue += units * rate;
        }
      }
    }

    for (const shipment of state.karachiShipments || []) {
      const qty = shipment.lines
        .filter((l) => l.varietyId === variety.id)
        .reduce((a, l) => a + toFiniteNumber(l.units), 0);
      if (!targetDate) {
        periodKarachi += qty;
      } else if (shipment.date < targetDate) {
        priorKarachi += qty;
      } else if (shipment.date === targetDate) {
        periodKarachi += qty;
      }
    }

    for (const waste of state.wastage) {
      if (waste.varietyId !== variety.id) continue;
      const units = toFiniteNumber(waste.units);
      if (!targetDate) {
        periodWastage += units;
      } else if (waste.date < targetDate) {
        priorWastage += units;
      } else if (waste.date === targetDate) {
        periodWastage += units;
      }
    }

    const opening = targetDate
      ? openingBase + priorPurchases - priorSold - priorKarachi - priorWastage
      : openingBase;
    const totalAvailable = opening + periodPurchases;
    const afterSold = totalAvailable - periodSold - periodKarachi;
    const closingBalance = afterSold - periodWastage;

    return {
      variety,
      opening,
      purchased: periodPurchases,
      totalAvailable,
      sold: periodSold,
      sentToKarachi: periodKarachi,
      afterSold,
      wastage: periodWastage,
      closingBalance,
      salesRevenue: periodRevenue,
    };
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateDailyReportCsv(state: LedgerState, date: string): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const partyMap = new Map(state.parties.map((p) => [p.id, p]));

  // Calculate previous balances strictly before `date`
  const priorBalances = new Map(
    computePartyBalances(state).map((pb) => [pb.party.id, pb.closingBalance])
  );
  // Actually compute strictly prior to `date`
  const priorDateParts = date.split('-').map(Number);
  const priorDateObj = new Date(Date.UTC(priorDateParts[0], priorDateParts[1] - 1, priorDateParts[2] - 1));
  const priorIso = priorDateObj.toISOString().slice(0, 10);
  const priorBalanceMap = new Map(
    computePartyBalances(state, priorIso).map((pb) => [pb.party.id, pb.closingBalance])
  );
  void priorBalances;

  const lines: string[][] = [];
  lines.push(['Section / Item', 'Col 2', 'Col 3', 'Col 4', 'Col 5', 'Col 6', 'Col 7']);
  lines.push(['REPORT DATE', formatDisplayDate(date), '', '', '', '', '']);
  lines.push(['', '', '', '', '', '', '']);

  // DEBIT BUYERS
  lines.push(['DEBIT BUYERS', 'Invoice / Doc #', 'Previous Balance', "Today's Sale", 'Paid Cash', 'Total Balance', '']);

  const dayCreditSales = state.sales.filter((s) => s.date === date && s.mode === 'credit');
  const dayPayments = state.payments.filter((p) => p.date === date);

  const debitPartyIds = Array.from(
    new Set([
      ...dayCreditSales.map((s) => s.partyId),
      ...dayPayments.map((p) => p.partyId),
    ])
  );

  let debitPrevTotal = 0;
  let debitSaleTotal = 0;
  let debitPaidTotal = 0;
  let debitBalTotal = 0;

  for (const partyId of debitPartyIds) {
    const party = partyMap.get(partyId);
    if (!party) continue;
    const prevBal = priorBalanceMap.get(partyId) ?? party.openingBalance;
    const pSales = dayCreditSales.filter((s) => s.partyId === partyId);
    const pPays = dayPayments.filter((p) => p.partyId === partyId);

    const todaySale = pSales.reduce((acc, s) => acc + getSaleGrossTotal(s), 0);
    const paidCash =
      pSales.reduce((acc, s) => acc + s.paidCash, 0) +
      pPays.reduce((acc, p) => acc + p.amount, 0);
    const discounts =
      pSales.reduce((acc, s) => acc + s.discount, 0) +
      pPays.reduce((acc, p) => acc + p.discount, 0);
    const endBal = prevBal + todaySale - paidCash - discounts;
    const docNums =
      pSales.map((s) => s.billNo).filter(Boolean).join(' / ') ||
      pPays.map((p) => p.reference || p.method).join(' / ') ||
      'Receipt';

    debitPrevTotal += prevBal;
    debitSaleTotal += todaySale;
    debitPaidTotal += paidCash;
    debitBalTotal += endBal;

    lines.push([
      party.name,
      docNums,
      prevBal.toFixed(2),
      todaySale.toFixed(2),
      paidCash.toFixed(2),
      endBal.toFixed(2),
      '',
    ]);
  }

  lines.push([
    'DEBIT BUYERS TOTAL',
    '',
    debitPrevTotal.toFixed(2),
    debitSaleTotal.toFixed(2),
    debitPaidTotal.toFixed(2),
    debitBalTotal.toFixed(2),
    '',
  ]);
  lines.push(['', '', '', '', '', '', '']);

  // CASH BUYERS (tracked by Bill # only, no serial accounts)
  lines.push(['CASH BUYERS', 'Items', 'Cash Sale', 'Paid Cash', '', '', '']);
  const dayCashSales = state.sales.filter((s) => s.date === date && s.mode === 'cash');
  let cashSaleSum = 0;
  let cashPaidSum = 0;

  for (const sale of dayCashSales) {
    const gross = getSaleGrossTotal(sale);
    const paid = sale.paidCash > 0 ? sale.paidCash : gross - sale.discount;
    const itemsSummary = sale.lines
      .map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} x${l.units}`)
      .join(' | ');
    cashSaleSum += gross;
    cashPaidSum += paid;
    lines.push([
      `Bill #${sale.billNo}`,
      itemsSummary,
      gross.toFixed(2),
      paid.toFixed(2),
      '',
      '',
      '',
    ]);
  }
  lines.push(['TOTAL CASH SALE', '', cashSaleSum.toFixed(2), cashPaidSum.toFixed(2), '', '', '']);
  lines.push(['', '', '', '', '', '', '']);

  // STOCK RECONCILIATION
  lines.push([
    'STOCK RECONCILIATION',
    'Category',
    'Total Stock',
    'Sold Stock',
    'Sent to Karachi',
    'After Out',
    'Wastage',
    'Total Stock (With Wastage)',
  ]);
  const stockRows = computeStockReconciliation(state, date).filter(
    (r) =>
      r.totalAvailable > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  let totStock = 0;
  let totSold = 0;
  let totKhi = 0;
  let totAfter = 0;
  let totWaste = 0;
  let totFinal = 0;

  for (const row of stockRows) {
    totStock += row.totalAvailable;
    totSold += row.sold;
    totKhi += row.sentToKarachi;
    totAfter += row.afterSold;
    totWaste += row.wastage;
    totFinal += row.closingBalance;
    lines.push([
      row.variety.name,
      row.variety.shortLabel,
      String(row.totalAvailable),
      String(row.sold),
      String(row.sentToKarachi),
      String(row.afterSold),
      String(row.wastage),
      String(row.closingBalance),
    ]);
  }
  lines.push([
    'STOCK TOTAL',
    '',
    String(totStock),
    String(totSold),
    String(totKhi),
    String(totAfter),
    String(totWaste),
    String(totFinal),
  ]);
  lines.push(['', '', '', '', '', '', '']);

  // CASH DEPOSIT & ONLINE TRANSFERS
  lines.push(['CASH DEPOSIT & ONLINE TRANSFERS', 'Type', 'Reference / Slip #', 'Party / Note', 'Amount', '', '']);
  const dayDeposits = state.deposits.filter((d) => d.date === date);
  let depCashTotal = 0;
  let depOnlineTotal = 0;

  for (const dep of dayDeposits) {
    if (dep.mode === 'Cash Deposit') depCashTotal += dep.amount;
    else depOnlineTotal += dep.amount;
    const label =
      dep.channel === 'BAH'
        ? 'Bank Al Habib'
        : dep.channel === 'MBL'
          ? 'Meezan Bank'
          : dep.channel;
    lines.push([
      label,
      dep.mode,
      dep.reference,
      dep.partyNote,
      dep.amount.toFixed(2),
      '',
      '',
    ]);
  }
  lines.push([
    'TOTAL DEPOSITS & TRANSFERS',
    `Deposit: ${depCashTotal.toFixed(2)}`,
    `Online: ${depOnlineTotal.toFixed(2)}`,
    '',
    (depCashTotal + depOnlineTotal).toFixed(2),
    '',
    '',
  ]);

  return lines.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseReportDateToIso(dateStr: string): string {
  const cleaned = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return getKarachiTodayIso();
}

function mapChannelName(raw: string): DepositChannel {
  const lower = raw.toLowerCase();
  if (lower.includes('al habib') || lower.includes('alhabib') || lower.includes('habib') || lower.includes('bah')) return 'BAH';
  if (lower.includes('meezan') || lower.includes('mbl')) return 'MBL';
  if (lower.includes('jazz')) return 'JazzCash';
  return 'Counter Cash';
}

export interface CsvImportSummary {
  reportDate: string;
  depositsImported: number;
  cashSalesImported: number;
  debitEntriesImported: number;
  wastageImported: number;
}

export function parseAndApplyDailyReportCsv(
  state: LedgerState,
  csvText: string
): { nextState: LedgerState; summary: CsvImportSummary } {
  const rawLines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows = rawLines.map(parseCsvLine);

  let reportDate = '2026-12-03';
  let activeSection: 'NONE' | 'DEBIT' | 'CASH' | 'STOCK' | 'DEPOSIT' = 'NONE';

  const newDeposits: DepositEntry[] = [];
  const newSales: SaleRecord[] = [];
  const newShipments = [...(state.karachiShipments || [])];
  const newWastage = [...state.wastage];
  const updatedParties = [...state.parties];
  let updatedVarieties = [...state.varieties];

  let depositsImported = 0;
  let cashSalesImported = 0;
  let debitEntriesImported = 0;
  let wastageImported = 0;

  let cashSectionHasSeparateInvoiceCol = false;
  let stockWastageColIndex = 5;

  const ensureSyncSummaryVariety = () => {
    if (!updatedVarieties.some((v) => v.id === SYNC_SUMMARY_VARIETY_ID)) {
      updatedVarieties = [
        ...updatedVarieties,
        {
          id: SYNC_SUMMARY_VARIETY_ID,
          name: 'Cash Sale (CSV Sync)',
          shortLabel: 'Summary',
          defaultRate: 0,
          openingStock: 0,
          isService: true,
        },
      ];
    }
  };

  const tryParseItemsText = (raw: string | undefined, fallbackTotal: number): SaleLineItem[] | null => {
    if (!raw || !raw.trim()) return null;
    const segments = raw
      .split(/(?:\s*[|·;+]+\s*|,(?!\d{3}\b)\s*)/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return null;

    const parsed: { varietyId: string; units: number; rate?: number }[] = [];
    for (const seg of segments) {
      // Matches "Rose Imp (50 × 240)" or "Rose Imp (1,200 x 240)"
      const parenMatch = seg.match(
        /^(.+?)\s*\(\s*(\d[\d,]*)\s*[x×*]\s*(\d[\d,]*(?:\.\d+)?)\s*\)$/i
      );
      if (parenMatch) {
        const vId = matchVarietyId(parenMatch[1], updatedVarieties);
        const units = toFiniteNumber(parenMatch[2]);
        const rate = toFiniteNumber(parenMatch[3]);
        if (!vId || units <= 0) return null;
        parsed.push({ varietyId: vId, units, rate });
        continue;
      }
      // Matches "Rose Imp x50" or "Rose Imp x 1,200" or "Rose Imp ×50"
      const multMatch = seg.match(/^(.+?)\s*[x×*]\s*(\d[\d,]*)$/i);
      if (multMatch) {
        const vId = matchVarietyId(multMatch[1], updatedVarieties);
        const units = toFiniteNumber(multMatch[2]);
        if (!vId || units <= 0) return null;
        parsed.push({ varietyId: vId, units });
        continue;
      }
      return null;
    }

    if (parsed.length === 0) return null;
    if (parsed.every((p) => p.rate !== undefined)) {
      return parsed.map((p) => ({ varietyId: p.varietyId, units: p.units, rate: p.rate || 0 }));
    }
    const knownTotal = parsed.reduce((s, p) => s + (p.rate !== undefined ? p.units * p.rate : 0), 0);
    const unratedUnits = parsed.reduce((s, p) => s + (p.rate === undefined ? p.units : 0), 0);
    const remainingTotal = Math.max(0, fallbackTotal - knownTotal);
    const avgRate = unratedUnits > 0 && remainingTotal > 0 ? Math.round(remainingTotal / unratedUnits) : 0;
    return parsed.map((p) => ({
      varietyId: p.varietyId,
      units: p.units,
      rate: p.rate ?? avgRate,
    }));
  };

  const findOrCreateParty = (name: string): string => {
    const existing = updatedParties.find(
      (p) => p.type === 'credit' && p.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (existing) return existing.id;
    const maxSr = updatedParties
      .filter((p) => p.type === 'credit')
      .reduce((m, p) => Math.max(m, p.srNo), 100);
    const id = `p_${Date.now()}_${updatedParties.length}`;
    updatedParties.push({
      id,
      srNo: maxSr + 1,
      name: name.trim(),
      type: 'credit',
      openingBalance: 0,
    });
    return id;
  };

  for (const row of rows) {
    const col1 = (row[0] || '').trim();
    if (!col1 || col1 === 'Section / Item') continue;

    if (col1 === 'REPORT DATE') {
      reportDate = parseReportDateToIso(row[1] || '');
      continue;
    }
    if (col1 === 'DEBIT BUYERS') {
      activeSection = 'DEBIT';
      continue;
    }
    if (col1 === 'CASH BUYERS') {
      activeSection = 'CASH';
      const col2Lower = (row[1] || '').toLowerCase();
      cashSectionHasSeparateInvoiceCol =
        col2Lower.includes('invoice') || col2Lower.includes('bill');
      continue;
    }
    if (col1 === 'STOCK RECONCILIATION') {
      activeSection = 'STOCK';
      const foundIdx = row.findIndex((c) => c.trim().toLowerCase() === 'wastage');
      stockWastageColIndex = foundIdx >= 0 ? foundIdx : 5;
      continue;
    }
    if (col1 === 'CASH DEPOSIT & ONLINE TRANSFERS') {
      activeSection = 'DEPOSIT';
      continue;
    }

    if (
      col1.startsWith('DEBIT BUYERS TOTAL') ||
      col1.startsWith('TOTAL CASH SALE') ||
      col1.startsWith('STOCK TOTAL') ||
      col1.startsWith('TOTAL DEPOSITS')
    ) {
      activeSection = 'NONE';
      continue;
    }

    if (activeSection === 'DEPOSIT') {
      const amount = Number(String(row[4] || '0').replace(/,/g, ''));
      if (amount > 0) {
        const mode: DepositMode =
          (row[1] || '').toLowerCase().includes('cash deposit') ? 'Cash Deposit' : 'Online Transfer';
        const ref = row[2] || `IMP-${Date.now()}`;
        const alreadyExists = state.deposits.some(
          (d) => d.date === reportDate && d.reference === ref && d.amount === amount
        );
        if (!alreadyExists) {
          newDeposits.push({
            id: `dep_imp_${Date.now()}_${depositsImported}`,
            date: reportDate,
            channel: mapChannelName(col1),
            mode,
            reference: ref,
            partyNote: row[3] || 'Imported from CSV',
            amount,
          });
          depositsImported++;
        }
      }
    } else if (activeSection === 'CASH') {
      const billNo = cashSectionHasSeparateInvoiceCol
        ? (row[1] || `CSV-${Date.now()}`).replace(/^bill\s*#?/i, '').trim()
        : col1.replace(/^bill\s*#?/i, '').trim() || `CSV-${Date.now()}`;
      const itemsText = cashSectionHasSeparateInvoiceCol ? row[2] : row[1];
      const cashSaleAmt = Number(
        String((cashSectionHasSeparateInvoiceCol ? row[3] : row[2]) || '0').replace(/,/g, '')
      );
      const paidAmt = Number(
        String((cashSectionHasSeparateInvoiceCol ? row[4] : row[3]) || '0').replace(/,/g, '')
      );
      if (cashSaleAmt > 0 || paidAmt > 0) {
        const totalAmt = cashSaleAmt || paidAmt;
        const parsedLines = tryParseItemsText(itemsText, totalAmt);
        if (billNo === '111') {
          if (parsedLines && parsedLines.length > 0) {
            newShipments.push({
              id: `khi_imp_${Date.now()}_${newShipments.length}`,
              date: reportDate,
              referenceNo: 'KHI-111',
              transportMode: 'Cargo / Air',
              lines: parsedLines.map((l) => ({
                varietyId: l.varietyId,
                units: l.units,
                rate: l.rate > 0 ? l.rate : undefined,
              })),
              notes: itemsText ? `Imported bill #111: ${itemsText}` : 'Imported bill #111 from CSV',
            });
          }
          continue;
        }
        const duplicate = state.sales.some(
          (s) => s.date === reportDate && s.mode === 'cash' && s.billNo === billNo
        );
        if (!duplicate) {
          if (!parsedLines) ensureSyncSummaryVariety();
          newSales.push({
            id: `sale_imp_${Date.now()}_${cashSalesImported}`,
            date: reportDate,
            billNo,
            partyId: 'cash_sale',
            mode: 'cash',
            lines: parsedLines ?? [
              {
                varietyId: SYNC_SUMMARY_VARIETY_ID,
                units: 1,
                rate: totalAmt,
              },
            ],
            paidCash: paidAmt || cashSaleAmt,
            discount: 0,
            notes: itemsText ? `Imported items: ${itemsText}` : 'Imported from CSV',
          });
          cashSalesImported++;
        }
      }
    } else if (activeSection === 'DEBIT') {
      const billNo = (row[1] || '').trim() || `CSV-DB-${Date.now()}`;
      if (isKarachiName(col1) || billNo === '111') {
        continue;
      }
      const todaySale = Number(String(row[3] || '0').replace(/,/g, ''));
      const paidCash = Number(String(row[4] || '0').replace(/,/g, ''));
      if (todaySale > 0 || paidCash > 0) {
        const partyId = findOrCreateParty(col1);
        const duplicate = state.sales.some(
          (s) => s.date === reportDate && s.billNo === billNo && s.partyId === partyId
        );
        if (!duplicate) {
          if (todaySale > 0) ensureSyncSummaryVariety();
          newSales.push({
            id: `sale_db_imp_${Date.now()}_${debitEntriesImported}`,
            date: reportDate,
            billNo,
            partyId,
            mode: 'credit',
            lines:
              todaySale > 0
                ? [{ varietyId: SYNC_SUMMARY_VARIETY_ID, units: 1, rate: todaySale }]
                : [],
            paidCash,
            discount: 0,
            notes: 'Imported Debit Buyer entry from CSV',
          });
          debitEntriesImported++;
        }
      }
    } else if (activeSection === 'STOCK') {
      const wasteUnits = Number(String(row[stockWastageColIndex] || '0').replace(/,/g, ''));
      if (wasteUnits > 0) {
        const matchedId = matchVarietyId(col1, updatedVarieties);
        if (matchedId) {
          newWastage.push({
            id: `waste_imp_${Date.now()}_${wastageImported}`,
            date: reportDate,
            varietyId: matchedId,
            units: wasteUnits,
            reason: 'Imported from Daily Report CSV',
          });
          wastageImported++;
        }
      }
    }
  }

  return {
    nextState: {
      ...state,
      varieties: updatedVarieties,
      parties: updatedParties,
      sales: [...state.sales, ...newSales],
      deposits: [...state.deposits, ...newDeposits],
      wastage: newWastage,
      karachiShipments: newShipments,
    },
    summary: {
      reportDate,
      depositsImported,
      cashSalesImported,
      debitEntriesImported,
      wastageImported,
    },
  };
}

/* ==================== MONTHLY REPORT (SALES & STOCK) ==================== */

export interface MonthlyStockRow extends StockRow {
  purchaseCost: number;
  avgSaleRate: number;
  billCount: number;
  revenueSharePct: number;
  sellThroughPct: number;
  wastagePct: number;
}

export interface MonthlyServiceLineRow {
  varietyId: string;
  name: string;
  units: number;
  revenue: number;
  billCount: number;
}

export interface MonthlyDailyRow {
  date: string;
  billCount: number;
  cashBillCount: number;
  creditBillCount: number;
  cashSalesGross: number;
  creditSalesGross: number;
  totalSalesGross: number;
  discounts: number;
  netSales: number;
  cashCollectedAtSale: number;
  debtorReceipts: number;
  totalCollected: number;
  stemsSold: number;
  stemsPurchased: number;
  purchaseCost: number;
  sentToKarachi: number;
  wastage: number;
  hasActivity: boolean;
}

export interface MonthlyPartyRow {
  party: LedgerState['parties'][number];
  openingBalance: number;
  billCount: number;
  totalSales: number;
  paidAtSale: number;
  debtorReceipts: number;
  totalPaid: number;
  totalDiscounts: number;
  closingBalance: number;
  hasActivity: boolean;
}

export interface MonthlyReportData {
  monthKey: string;
  monthLabel: string;
  monthStart: string;
  monthEnd: string;
  daysInMonth: number;
  activeDaysCount: number;
  billCount: number;
  cashBillCount: number;
  creditBillCount: number;
  cashSalesGross: number;
  creditSalesGross: number;
  totalSalesGross: number;
  saleDiscounts: number;
  paymentDiscounts: number;
  totalDiscounts: number;
  netSales: number;
  cashCollectedAtSale: number;
  debtorReceipts: number;
  totalCollected: number;
  avgDailySales: number;
  avgBillValue: number;
  purchaseCount: number;
  totalPurchaseCost: number;
  karachiShipmentCount: number;
  wastageEntryCount: number;
  stockRows: MonthlyStockRow[];
  serviceRows: MonthlyServiceLineRow[];
  stockTotals: {
    opening: number;
    purchased: number;
    totalAvailable: number;
    sold: number;
    sentToKarachi: number;
    afterSold: number;
    wastage: number;
    closingBalance: number;
    purchaseCost: number;
    salesRevenue: number;
  };
  dailyRows: MonthlyDailyRow[];
  partyRows: MonthlyPartyRow[];
  partyTotals: {
    openingBalance: number;
    billCount: number;
    totalSales: number;
    totalPaid: number;
    totalDiscounts: number;
    closingBalance: number;
  };
  topVariety: MonthlyStockRow | null;
  peakSalesDay: MonthlyDailyRow | null;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getMonthDateBounds(monthKey: string): {
  monthStart: string;
  monthEnd: string;
  priorIso: string;
  daysInMonth: number;
} {
  const [rawY, rawM] = monthKey.split('-').map(Number);
  const year = rawY && rawY >= 1970 && rawY <= 2100 ? rawY : 2026;
  const month = rawM && rawM >= 1 && rawM <= 12 ? rawM : 12;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const monthStart = `${year}-${mm}-01`;
  const monthEnd = `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;
  const priorDateObj = new Date(Date.UTC(year, month - 1, 0));
  const priorIso = priorDateObj.toISOString().slice(0, 10);
  return { monthStart, monthEnd, priorIso, daysInMonth };
}

export function getAllActiveMonths(state: LedgerState): string[] {
  const dates = getAllActiveDates(state);
  const set = new Set<string>();
  for (const d of dates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      set.add(d.slice(0, 7));
    }
  }
  return Array.from(set).sort();
}

export function computeMonthlyReport(state: LedgerState, monthKey: string): MonthlyReportData {
  const { monthStart, monthEnd, priorIso, daysInMonth } = getMonthDateBounds(monthKey);
  const inMonth = (date: string) => date >= monthStart && date <= monthEnd;
  const serviceIds = getServiceVarietyIds(state.varieties);

  // Collect all unique flower varieties (including any referenced in transactions)
  const seenIds = new Set<string>();
  const flowerVarieties: LedgerState['varieties'] = [];
  for (const v of state.varieties) {
    if (!v.id || serviceIds.has(v.id) || seenIds.has(v.id)) continue;
    seenIds.add(v.id);
    flowerVarieties.push(v);
  }
  const ensureReferencedVariety = (varietyId: string | undefined) => {
    if (!varietyId || serviceIds.has(varietyId) || seenIds.has(varietyId)) return;
    seenIds.add(varietyId);
    flowerVarieties.push({
      id: varietyId,
      name: varietyId,
      shortLabel: 'Unlisted',
      defaultRate: 0,
      openingStock: 0,
    });
  };
  for (const p of state.purchases) {
    for (const l of p.lines) ensureReferencedVariety(l.varietyId);
  }
  for (const s of state.sales) {
    for (const l of s.lines) ensureReferencedVariety(l.varietyId);
  }
  for (const k of state.karachiShipments || []) {
    for (const l of k.lines) ensureReferencedVariety(l.varietyId);
  }
  for (const w of state.wastage) {
    ensureReferencedVariety(w.varietyId);
  }

  const monthSales = state.sales.filter((s) => inMonth(s.date));
  const monthPayments = state.payments.filter((p) => inMonth(p.date));
  const monthPurchases = state.purchases.filter((p) => inMonth(p.date));
  const monthKarachi = (state.karachiShipments || []).filter((k) => inMonth(k.date));
  const monthWastage = state.wastage.filter((w) => inMonth(w.date));

  let cashBillCount = 0;
  let creditBillCount = 0;
  let cashSalesGross = 0;
  let creditSalesGross = 0;
  let saleDiscounts = 0;
  let cashCollectedAtSale = 0;

  const serviceAgg = new Map<string, { units: number; revenue: number; billIds: Set<string> }>();
  const varietyNameMap = new Map(state.varieties.map((v) => [v.id, v.name]));

  for (const sale of monthSales) {
    const gross = getSaleGrossTotal(sale);
    const disc = toFiniteNumber(sale.discount);
    const paid = toFiniteNumber(sale.paidCash);
    saleDiscounts += disc;
    if (sale.mode === 'cash') {
      cashBillCount += 1;
      cashSalesGross += gross;
      cashCollectedAtSale += paid > 0 ? paid : Math.max(0, gross - disc);
    } else {
      creditBillCount += 1;
      creditSalesGross += gross;
      cashCollectedAtSale += paid;
    }

    for (const line of sale.lines) {
      if (serviceIds.has(line.varietyId)) {
        const units = toFiniteNumber(line.units);
        const rate = toFiniteNumber(line.rate);
        const entry = serviceAgg.get(line.varietyId) ?? {
          units: 0,
          revenue: 0,
          billIds: new Set<string>(),
        };
        entry.units += units;
        entry.revenue += units * rate;
        entry.billIds.add(sale.id);
        serviceAgg.set(line.varietyId, entry);
      }
    }
  }

  const totalSalesGross = cashSalesGross + creditSalesGross;
  const debtorReceipts = monthPayments.reduce((sum, p) => sum + toFiniteNumber(p.amount), 0);
  const paymentDiscounts = monthPayments.reduce((sum, p) => sum + toFiniteNumber(p.discount), 0);
  const totalDiscounts = saleDiscounts + paymentDiscounts;
  const netSales = Math.max(0, totalSalesGross - saleDiscounts);
  const totalCollected = cashCollectedAtSale + debtorReceipts;

  // Stock reconciliation & variety sales for the selected month
  const stockRowsRaw = flowerVarieties.map((variety) => {
    const openingBase = toFiniteNumber(variety.openingStock);
    let priorPurchases = 0;
    let priorSold = 0;
    let priorKarachi = 0;
    let priorWastage = 0;

    let purchased = 0;
    let purchaseCost = 0;
    let sold = 0;
    let salesRevenue = 0;
    let sentToKarachi = 0;
    let wastage = 0;
    const billIds = new Set<string>();

    for (const p of state.purchases) {
      for (const l of p.lines) {
        if (l.varietyId !== variety.id) continue;
        const units = toFiniteNumber(l.units);
        const cost = toFiniteNumber(l.costPerUnit);
        if (p.date < monthStart) {
          priorPurchases += units;
        } else if (p.date <= monthEnd) {
          purchased += units;
          purchaseCost += units * cost;
        }
      }
    }

    for (const s of state.sales) {
      for (const l of s.lines) {
        if (l.varietyId !== variety.id) continue;
        const units = toFiniteNumber(l.units);
        const rate = toFiniteNumber(l.rate);
        if (s.date < monthStart) {
          priorSold += units;
        } else if (s.date <= monthEnd) {
          sold += units;
          salesRevenue += units * rate;
          if (units > 0) billIds.add(s.id);
        }
      }
    }

    for (const k of state.karachiShipments || []) {
      for (const l of k.lines) {
        if (l.varietyId !== variety.id) continue;
        const units = toFiniteNumber(l.units);
        if (k.date < monthStart) {
          priorKarachi += units;
        } else if (k.date <= monthEnd) {
          sentToKarachi += units;
        }
      }
    }

    for (const w of state.wastage) {
      if (w.varietyId !== variety.id) continue;
      const units = toFiniteNumber(w.units);
      if (w.date < monthStart) {
        priorWastage += units;
      } else if (w.date <= monthEnd) {
        wastage += units;
      }
    }

    const opening = openingBase + priorPurchases - priorSold - priorKarachi - priorWastage;
    const totalAvailable = opening + purchased;
    const afterSold = totalAvailable - sold - sentToKarachi;
    const closingBalance = afterSold - wastage;

    return {
      variety,
      opening,
      purchased,
      totalAvailable,
      sold,
      sentToKarachi,
      afterSold,
      wastage,
      closingBalance,
      salesRevenue,
      purchaseCost,
      avgSaleRate: sold > 0 ? salesRevenue / sold : 0,
      billCount: billIds.size,
      revenueSharePct: 0,
      sellThroughPct: totalAvailable > 0 ? (sold / totalAvailable) * 100 : 0,
      wastagePct: totalAvailable > 0 ? (wastage / totalAvailable) * 100 : 0,
    };
  });

  const stockRows: MonthlyStockRow[] = stockRowsRaw.map((row) => ({
    ...row,
    revenueSharePct: totalSalesGross > 0 ? (row.salesRevenue / totalSalesGross) * 100 : 0,
  }));

  const stockTotals = stockRows.reduce(
    (acc, r) => ({
      opening: acc.opening + r.opening,
      purchased: acc.purchased + r.purchased,
      totalAvailable: acc.totalAvailable + r.totalAvailable,
      sold: acc.sold + r.sold,
      sentToKarachi: acc.sentToKarachi + r.sentToKarachi,
      afterSold: acc.afterSold + r.afterSold,
      wastage: acc.wastage + r.wastage,
      closingBalance: acc.closingBalance + r.closingBalance,
      purchaseCost: acc.purchaseCost + r.purchaseCost,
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
      purchaseCost: 0,
      salesRevenue: 0,
    }
  );

  const serviceRows: MonthlyServiceLineRow[] = Array.from(serviceAgg.entries()).map(
    ([varietyId, data]) => ({
      varietyId,
      name: varietyNameMap.get(varietyId) || varietyId,
      units: data.units,
      revenue: data.revenue,
      billCount: data.billIds.size,
    })
  );

  // Full calendar day-by-day rows for the month
  const [yStr, mStr] = monthStart.split('-');
  const dailyRows: MonthlyDailyRow[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${yStr}-${mStr}-${String(day).padStart(2, '0')}`;
    const dSales = monthSales.filter((s) => s.date === date);
    const dPayments = monthPayments.filter((p) => p.date === date);
    const dPurchases = monthPurchases.filter((p) => p.date === date);
    const dKarachi = monthKarachi.filter((k) => k.date === date);
    const dWastage = monthWastage.filter((w) => w.date === date);

    let dCashBills = 0;
    let dCreditBills = 0;
    let dCashGross = 0;
    let dCreditGross = 0;
    let dSaleDisc = 0;
    let dPaidAtSale = 0;
    let dStemsSold = 0;

    for (const s of dSales) {
      const gross = getSaleGrossTotal(s);
      const disc = toFiniteNumber(s.discount);
      const paid = toFiniteNumber(s.paidCash);
      dSaleDisc += disc;
      dStemsSold += getSaleStemsTotal(s, serviceIds);
      if (s.mode === 'cash') {
        dCashBills += 1;
        dCashGross += gross;
        dPaidAtSale += paid > 0 ? paid : Math.max(0, gross - disc);
      } else {
        dCreditBills += 1;
        dCreditGross += gross;
        dPaidAtSale += paid;
      }
    }

    const dDebtorReceipts = dPayments.reduce((sum, p) => sum + toFiniteNumber(p.amount), 0);
    const dStemsPurchased = dPurchases.reduce(
      (sum, p) => sum + getPurchaseTotalUnits(p, serviceIds),
      0
    );
    const dPurchaseCost = dPurchases.reduce((sum, p) => sum + getPurchaseTotalCost(p), 0);
    const dSentToKarachi = dKarachi.reduce(
      (sum, k) => sum + getKarachiShipmentTotalUnits(k, serviceIds),
      0
    );
    const dWasteUnits = dWastage.reduce((sum, w) => sum + toFiniteNumber(w.units), 0);
    const dTotalGross = dCashGross + dCreditGross;
    const hasActivity =
      dSales.length > 0 ||
      dPayments.length > 0 ||
      dPurchases.length > 0 ||
      dKarachi.length > 0 ||
      dWastage.length > 0;

    dailyRows.push({
      date,
      billCount: dSales.length,
      cashBillCount: dCashBills,
      creditBillCount: dCreditBills,
      cashSalesGross: dCashGross,
      creditSalesGross: dCreditGross,
      totalSalesGross: dTotalGross,
      discounts: dSaleDisc,
      netSales: Math.max(0, dTotalGross - dSaleDisc),
      cashCollectedAtSale: dPaidAtSale,
      debtorReceipts: dDebtorReceipts,
      totalCollected: dPaidAtSale + dDebtorReceipts,
      stemsSold: dStemsSold,
      stemsPurchased: dStemsPurchased,
      purchaseCost: dPurchaseCost,
      sentToKarachi: dSentToKarachi,
      wastage: dWasteUnits,
      hasActivity,
    });
  }

  const activeSalesDays = dailyRows.filter((d) => d.billCount > 0 || d.totalSalesGross > 0);
  const activeDaysCount = dailyRows.filter((d) => d.hasActivity).length;

  // Party-wise monthly sales & recovery with carried-forward opening balance as of monthStart
  const priorBalanceMap = new Map(
    computePartyBalances(state, priorIso).map((pb) => [pb.party.id, pb.closingBalance])
  );

  const partyRows: MonthlyPartyRow[] = state.parties
    .filter((p) => p.type === 'credit')
    .slice()
    .sort((a, b) => a.srNo - b.srNo)
    .map((party) => {
      const openingBalance = priorBalanceMap.get(party.id) ?? toFiniteNumber(party.openingBalance);
      const pSales = monthSales.filter((s) => s.partyId === party.id);
      const pPays = monthPayments.filter((p) => p.partyId === party.id);

      const totalSales = pSales.reduce((sum, s) => sum + getSaleGrossTotal(s), 0);
      const paidAtSale = pSales.reduce((sum, s) => sum + toFiniteNumber(s.paidCash), 0);
      const pSaleDisc = pSales.reduce((sum, s) => sum + toFiniteNumber(s.discount), 0);
      const pReceipts = pPays.reduce((sum, p) => sum + toFiniteNumber(p.amount), 0);
      const pPayDisc = pPays.reduce((sum, p) => sum + toFiniteNumber(p.discount), 0);
      const totalPaid = paidAtSale + pReceipts;
      const pTotalDisc = pSaleDisc + pPayDisc;
      const closingBalance = openingBalance + totalSales - totalPaid - pTotalDisc;

      return {
        party,
        openingBalance,
        billCount: pSales.length,
        totalSales,
        paidAtSale,
        debtorReceipts: pReceipts,
        totalPaid,
        totalDiscounts: pTotalDisc,
        closingBalance,
        hasActivity: pSales.length > 0 || pPays.length > 0,
      };
    });

  const partyTotals = partyRows.reduce(
    (acc, r) => ({
      openingBalance: acc.openingBalance + r.openingBalance,
      billCount: acc.billCount + r.billCount,
      totalSales: acc.totalSales + r.totalSales,
      totalPaid: acc.totalPaid + r.totalPaid,
      totalDiscounts: acc.totalDiscounts + r.totalDiscounts,
      closingBalance: acc.closingBalance + r.closingBalance,
    }),
    {
      openingBalance: 0,
      billCount: 0,
      totalSales: 0,
      totalPaid: 0,
      totalDiscounts: 0,
      closingBalance: 0,
    }
  );

  const topVariety =
    stockRows
      .filter((r) => r.salesRevenue > 0 || r.sold > 0)
      .slice()
      .sort((a, b) => b.salesRevenue - a.salesRevenue || b.sold - a.sold)[0] ?? null;

  const peakSalesDay =
    activeSalesDays
      .slice()
      .sort((a, b) => b.totalSalesGross - a.totalSalesGross)[0] ?? null;

  const totalPurchaseCost = monthPurchases.reduce((sum, p) => sum + getPurchaseTotalCost(p), 0);

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    monthStart,
    monthEnd,
    daysInMonth,
    activeDaysCount,
    billCount: monthSales.length,
    cashBillCount,
    creditBillCount,
    cashSalesGross,
    creditSalesGross,
    totalSalesGross,
    saleDiscounts,
    paymentDiscounts,
    totalDiscounts,
    netSales,
    cashCollectedAtSale,
    debtorReceipts,
    totalCollected,
    avgDailySales: activeSalesDays.length > 0 ? totalSalesGross / activeSalesDays.length : 0,
    avgBillValue: monthSales.length > 0 ? totalSalesGross / monthSales.length : 0,
    purchaseCount: monthPurchases.length,
    totalPurchaseCost,
    karachiShipmentCount: monthKarachi.length,
    wastageEntryCount: monthWastage.length,
    stockRows,
    serviceRows,
    stockTotals,
    dailyRows,
    partyRows,
    partyTotals,
    topVariety,
    peakSalesDay,
  };
}

export function generateMonthlyReportCsv(state: LedgerState, monthKey: string): string {
  const report = computeMonthlyReport(state, monthKey);
  const lines: string[][] = [];

  lines.push([
    `${state.config.companyName} — ${state.config.branchName}`,
    'MONTHLY SALES & STOCK REPORT',
    report.monthLabel,
    `${formatDisplayDate(report.monthStart)} to ${formatDisplayDate(report.monthEnd)}`,
  ]);
  lines.push([]);

  // 1. Summary KPIs
  lines.push(['SUMMARY', 'Value']);
  lines.push(['Active Days', String(report.activeDaysCount)]);
  lines.push(['Total Sale Bills', `${report.billCount} (Cash: ${report.cashBillCount}, Credit: ${report.creditBillCount})`]);
  lines.push(['Cash Sales (PKR)', report.cashSalesGross.toFixed(2)]);
  lines.push(['Credit Sales (PKR)', report.creditSalesGross.toFixed(2)]);
  lines.push(['Total Gross Sales (PKR)', report.totalSalesGross.toFixed(2)]);
  lines.push(['Sale Discounts (PKR)', report.saleDiscounts.toFixed(2)]);
  lines.push(['Net Sales (PKR)', report.netSales.toFixed(2)]);
  lines.push(['Cash Collected at Sale (PKR)', report.cashCollectedAtSale.toFixed(2)]);
  lines.push(['Debtor Receipts (PKR)', report.debtorReceipts.toFixed(2)]);
  lines.push(['Total Collected (PKR)', report.totalCollected.toFixed(2)]);
  lines.push(['Total Stems Sold', String(report.stockTotals.sold)]);
  lines.push(['Total Stems Purchased', String(report.stockTotals.purchased)]);
  lines.push(['Total Purchase Cost (PKR)', report.totalPurchaseCost.toFixed(2)]);
  lines.push(['Sent to Karachi (Stems)', String(report.stockTotals.sentToKarachi)]);
  lines.push(['Wastage (Stems)', String(report.stockTotals.wastage)]);
  lines.push(['Closing Stock (Stems)', String(report.stockTotals.closingBalance)]);
  lines.push([]);

  // 2. Daily Breakdown (Active Days)
  lines.push([
    'DAILY SALES & STOCK MOVEMENT',
    'Bills',
    'Cash Sales',
    'Credit Sales',
    'Total Sales',
    'Discounts',
    'Net Sales',
    'Cash at Sale',
    'Debtor Receipts',
    'Total Collected',
    'Stems Sold',
    'Purchased',
    'Sent to KHI',
    'Wastage',
  ]);
  const activeDaily = report.dailyRows.filter((d) => d.hasActivity);
  for (const d of activeDaily) {
    lines.push([
      formatDisplayDate(d.date),
      String(d.billCount),
      d.cashSalesGross.toFixed(2),
      d.creditSalesGross.toFixed(2),
      d.totalSalesGross.toFixed(2),
      d.discounts.toFixed(2),
      d.netSales.toFixed(2),
      d.cashCollectedAtSale.toFixed(2),
      d.debtorReceipts.toFixed(2),
      d.totalCollected.toFixed(2),
      String(d.stemsSold),
      String(d.stemsPurchased),
      String(d.sentToKarachi),
      String(d.wastage),
    ]);
  }
  lines.push([
    'MONTH TOTAL',
    String(report.billCount),
    report.cashSalesGross.toFixed(2),
    report.creditSalesGross.toFixed(2),
    report.totalSalesGross.toFixed(2),
    report.saleDiscounts.toFixed(2),
    report.netSales.toFixed(2),
    report.cashCollectedAtSale.toFixed(2),
    report.debtorReceipts.toFixed(2),
    report.totalCollected.toFixed(2),
    String(report.stockTotals.sold),
    String(report.stockTotals.purchased),
    String(report.stockTotals.sentToKarachi),
    String(report.stockTotals.wastage),
  ]);
  lines.push([]);

  // 3. Monthly Stock Reconciliation
  lines.push([
    'MONTHLY STOCK RECONCILIATION',
    'Category',
    'Opening Stock',
    'Purchased',
    'Total Available',
    'Sold Stems',
    'Sent to KHI',
    'After Out',
    'Wastage',
    'Closing Stock',
    'Avg Sale Rate',
    'Sales Value (PKR)',
    'Purchase Cost (PKR)',
    'Sell-Through %',
  ]);
  const activeStock = report.stockRows.filter(
    (r) =>
      r.opening !== 0 ||
      r.purchased > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  for (const r of activeStock) {
    lines.push([
      r.variety.name,
      r.variety.shortLabel,
      String(r.opening),
      String(r.purchased),
      String(r.totalAvailable),
      String(r.sold),
      String(r.sentToKarachi),
      String(r.afterSold),
      String(r.wastage),
      String(r.closingBalance),
      r.sold > 0 ? r.avgSaleRate.toFixed(2) : '0.00',
      r.salesRevenue.toFixed(2),
      r.purchaseCost.toFixed(2),
      `${r.sellThroughPct.toFixed(1)}%`,
    ]);
  }
  lines.push([
    'STOCK TOTAL',
    '',
    String(report.stockTotals.opening),
    String(report.stockTotals.purchased),
    String(report.stockTotals.totalAvailable),
    String(report.stockTotals.sold),
    String(report.stockTotals.sentToKarachi),
    String(report.stockTotals.afterSold),
    String(report.stockTotals.wastage),
    String(report.stockTotals.closingBalance),
    '',
    report.stockTotals.salesRevenue.toFixed(2),
    report.stockTotals.purchaseCost.toFixed(2),
    report.stockTotals.totalAvailable > 0
      ? `${((report.stockTotals.sold / report.stockTotals.totalAvailable) * 100).toFixed(1)}%`
      : '0.0%',
  ]);
  if (report.serviceRows.length > 0) {
    lines.push([]);
    lines.push(['OTHER / SERVICE CHARGES', 'Bills', 'Qty', 'Revenue (PKR)']);
    for (const s of report.serviceRows) {
      lines.push([s.name, String(s.billCount), String(s.units), s.revenue.toFixed(2)]);
    }
  }
  lines.push([]);

  // 4. Party-Wise Monthly Sales & Recovery
  lines.push([
    'PARTY SALES & RECOVERY',
    'Sr #',
    'Opening Balance',
    'Bills',
    'Month Sales',
    'Paid at Sale',
    'Debtor Receipts',
    'Total Paid',
    'Discounts',
    'Closing Balance',
  ]);
  for (const r of report.partyRows) {
    if (!r.hasActivity && r.openingBalance === 0 && r.closingBalance === 0) continue;
    lines.push([
      r.party.name,
      String(r.party.srNo),
      r.openingBalance.toFixed(2),
      String(r.billCount),
      r.totalSales.toFixed(2),
      r.paidAtSale.toFixed(2),
      r.debtorReceipts.toFixed(2),
      r.totalPaid.toFixed(2),
      r.totalDiscounts.toFixed(2),
      r.closingBalance.toFixed(2),
    ]);
  }
  lines.push([
    'PARTY TOTAL',
    '',
    report.partyTotals.openingBalance.toFixed(2),
    String(report.partyTotals.billCount),
    report.partyTotals.totalSales.toFixed(2),
    '',
    '',
    report.partyTotals.totalPaid.toFixed(2),
    report.partyTotals.totalDiscounts.toFixed(2),
    report.partyTotals.closingBalance.toFixed(2),
  ]);

  return lines.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

/* ==================== WASTAGE CONSTANTS & HELPERS ==================== */
export const WASTAGE_CATEGORIES: WastageCategory[] = [
  'Transit Damage',
  'Chiller / Cold Burn',
  'Wilted / Expired',
  'Mold / Botrytis',
  'Broken Stems / Heads',
  'Handling / Packing',
  'Customer Return',
  'Shortage / Unusable',
  'Other',
];

export const WASTAGE_STAGES: WastageStage[] = [
  'On Arrival (AWB)',
  'Chiller Storage',
  'Sorting / Grading',
  'Sales Counter',
  'Customer Return',
  'Karachi Dispatch',
];

export const WASTAGE_ACTIONS: WastageAction[] = [
  'Discarded',
  'Supplier Claim',
  'Composted / Donated',
  'Re-trimmed (Partial)',
  'Pending Inspection',
];

export const WASTAGE_COLOR_SUGGESTIONS: string[] = [
  'Red',
  'White',
  'Baby Pink',
  'Hot Pink',
  'Peach',
  'Orange',
  'Yellow',
  'Lavender',
  'Cream',
  'Coral',
  'Burgundy',
  'Bi-Color',
  'Blue',
  'Green',
  'Mix',
];

export interface WastageFilterOptions {
  dateFilter?: string;
  varietyFilter?: string;
  categoryFilter?: string;
  stageFilter?: string;
  actionFilter?: string;
  searchQuery?: string;
}

export function getSuggestedWastageUnitCost(state: LedgerState, varietyId: string): number {
  const sortedPurchases = state.purchases
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const purchase of sortedPurchases) {
    const line = purchase.lines.find((l) => l.varietyId === varietyId && l.costPerUnit > 0);
    if (line) return Math.round(toFiniteNumber(line.costPerUnit));
  }
  const variety = state.varieties.find((v) => v.id === varietyId);
  return variety ? Math.round(toFiniteNumber(variety.defaultRate)) : 0;
}

export function getWastageUnitCostInfo(
  entry: WastageEntry,
  varietyMap: Map<string, FlowerVariety>
): { rate: number; isEstimated: boolean } {
  if (typeof entry.unitCost === 'number' && Number.isFinite(entry.unitCost) && entry.unitCost >= 0) {
    return { rate: entry.unitCost, isEstimated: false };
  }
  const fallback = varietyMap.get(entry.varietyId)?.defaultRate ?? 0;
  return { rate: toFiniteNumber(fallback), isEstimated: true };
}

export function getWastageLossValue(
  entry: WastageEntry,
  varietyMap: Map<string, FlowerVariety>
): number {
  const { rate } = getWastageUnitCostInfo(entry, varietyMap);
  return Math.max(0, toFiniteNumber(entry.units) * rate);
}

export function isWastageClaimAction(action?: WastageAction): boolean {
  return action === 'Supplier Claim' || action === 'Pending Inspection';
}

export function filterWastageEntries(
  entries: WastageEntry[],
  varietyMap: Map<string, FlowerVariety>,
  filters: WastageFilterOptions = {}
): WastageEntry[] {
  const dateFilter = filters.dateFilter && filters.dateFilter !== 'ALL' ? filters.dateFilter : null;
  const varietyFilter =
    filters.varietyFilter && filters.varietyFilter !== 'ALL' ? filters.varietyFilter : null;
  const categoryFilter =
    filters.categoryFilter && filters.categoryFilter !== 'ALL' ? filters.categoryFilter : null;
  const stageFilter =
    filters.stageFilter && filters.stageFilter !== 'ALL' ? filters.stageFilter : null;
  const actionFilter =
    filters.actionFilter && filters.actionFilter !== 'ALL' ? filters.actionFilter : null;
  const q = (filters.searchQuery || '').trim().toLowerCase();

  return entries
    .filter((w) => {
      if (dateFilter && w.date !== dateFilter) return false;
      if (varietyFilter && w.varietyId !== varietyFilter) return false;
      if (categoryFilter && (w.category || 'Other') !== categoryFilter) return false;
      if (stageFilter && (w.stage || 'Chiller Storage') !== stageFilter) return false;
      if (actionFilter && (w.actionTaken || 'Discarded') !== actionFilter) return false;
      if (q) {
        const varietyName = varietyMap.get(w.varietyId)?.name || w.varietyId;
        const haystack = [
          w.date,
          varietyName,
          w.color,
          w.category,
          w.stage,
          w.supplierOrAwb,
          w.actionTaken,
          w.reportedBy,
          w.reason,
          w.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}


