import type {
  DepositChannel,
  DepositEntry,
  DepositMode,
  ExpenseEntry,
  FlowerVariety,
  KarachiShipment,
  KarachiShipmentLineItem,
  LedgerState,
  Party,
  PartyPayment,
  PurchaseLineItem,
  PurchaseRecord,
  SaleLineItem,
  SaleRecord,
  WastageEntry,
} from '../types/ledger.ts';

function getSaleGrossTotalLocal(sale: SaleRecord): number {
  return sale.lines.reduce((sum, l) => sum + l.units * l.rate, 0);
}

function parseReportDateToIsoLocal(raw: string): string {
  const cleaned = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return '2026-12-03';
}

function parseFlexibleDateInPeriod(raw: string, year: number, month: number): string {
  const cleaned = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  // DD.MM.YY or DD/MM/YY or DD-MM-YY
  const dmy = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]);
    const yrRaw = Number(dmy[3]);
    const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  // DD/Mon/YY or DD-Mon-YY (e.g. 1/Dec/26 or 04-Dec-2026)
  const monthNames: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    sept: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };
  const dMonY = cleaned.match(/^(\d{1,2})[./\-\s]+([a-zA-Z]{3,4})(?:[./\-\s]+(\d{2,4}))?$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const mon = monthNames[dMonY[2].toLowerCase()];
    if (day >= 1 && day <= 31 && mon) {
      const yrRaw = dMonY[3] ? Number(dMonY[3]) : year;
      const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const fallbackDay = Number(cleaned);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (Number.isInteger(fallbackDay) && fallbackDay >= 1 && fallbackDay <= daysInMonth) {
    return `${year}-${String(month).padStart(2, '0')}-${String(fallbackDay).padStart(2, '0')}`;
  }
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function mapChannelNameLocal(raw: string): DepositChannel {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('al habib') || lower.includes('alhabib') || lower.includes('habib') || lower.includes('bah')) return 'BAH';
  if (lower.includes('meezan') || lower.includes('mbl')) return 'MBL';
  if (lower.includes('jazz')) return 'JazzCash';
  return 'Counter Cash';
}

function slugToken(raw: string): string {
  const s = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || 'item';
}

function normalizeBillKey(raw: string): string {
  const cleaned = (raw || '').replace(/^bill\s*#?\s*/i, '').trim().toLowerCase();
  if (!cleaned) return '';
  const nums = cleaned.match(/\d+/g);
  if (nums && nums.length > 0 && cleaned.replace(/[\d\s.,/#&-]+/g, '') === '') {
    return nums.map((n) => String(Number(n))).join(',');
  }
  return cleaned.replace(/[^a-z0-9]+/g, '');
}

function linesSignature(lines: { varietyId: string; units: number; rate?: number }[]): string {
  return lines
    .filter((l) => l.units > 0)
    .map((l) => `${l.varietyId}:${Math.round(l.units)}:${Math.round(l.rate ?? 0)}`)
    .sort()
    .join('|');
}

function unitLinesSignature(lines: { varietyId: string; units: number }[]): string {
  return lines
    .filter((l) => l.units > 0)
    .map((l) => `${l.varietyId}:${Math.round(l.units)}`)
    .sort()
    .join('|');
}

export const SYNC_SUMMARY_VARIETY_ID = 'cash_ledger_sync';

export function isKarachiName(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (/^k\s*a\s*r\s*a?\s*c\s*h\s*i$/i.test(trimmed)) return true;
  if (/\bk\s*a\s*r\s*a?\s*c\s*h\s*i\b/i.test(trimmed)) return true;
  return trimmed.toUpperCase() === 'KHI';
}

export function isKarachiParty(
  party: Pick<Party, 'id' | 'srNo' | 'name' | 'partyCode'>
): boolean {
  return (
    party.id === 'p_111' ||
    party.srNo === 111 ||
    isKarachiName(party.name) ||
    (party.partyCode || '').trim().toUpperCase() === 'KHI'
  );
}

export function isKarachiBillSale(sale: SaleRecord, parties: Party[]): boolean {
  const billTrim = (sale.billNo || '').trim().replace(/^#/, '');
  if (billTrim === '111' || /^bill\s*#?\s*111$/i.test(billTrim)) return true;
  if (sale.partyId === 'p_111') return true;
  const party = parties.find((p) => p.id === sale.partyId);
  return party ? isKarachiParty(party) : false;
}

export function buildKarachiShipmentFromSale(
  sale: SaleRecord,
  varieties: FlowerVariety[],
  idOverride?: string
): KarachiShipment {
  const serviceIds = new Set(
    varieties.filter((v) => v.isService).map((v) => v.id)
  );
  serviceIds.add(SYNC_SUMMARY_VARIETY_ID);
  serviceIds.add('rent');

  const flowerLines: KarachiShipmentLineItem[] = sale.lines
    .filter((l) => l.units > 0 && !serviceIds.has(l.varietyId))
    .map((l) => ({
      varietyId: l.varietyId,
      units: Math.round(l.units),
      rate: l.rate > 0 ? l.rate : undefined,
    }));

  const cleanBill = (sale.billNo || '').trim().replace(/^#/, '');
  const referenceNo =
    !cleanBill || cleanBill === '111'
      ? 'KHI-111'
      : /^khi[-#\s]/i.test(cleanBill)
        ? cleanBill.toUpperCase()
        : `KHI-${cleanBill}`;

  return {
    id: idOverride || `migrated_khi_${sale.id}`,
    date: sale.date,
    referenceNo,
    transportMode: 'Cargo / Air',
    lines: flowerLines,
    notes: sale.notes?.trim()
      ? sale.notes.trim()
      : `Moved from Sales Ledger bill #${cleanBill || '111'}`,
  };
}

/**
 * Routes any `111` / `KARCHI` bills out of the Sales Ledger into Shipments to Karachi
 * (`karachiShipments`), avoiding stock double-deduction and removing the zero-balance
 * `p_111 KARCHI` credit customer entry so Karachi dispatches stay separate from debtors.
 */
export function migrateKarachiBillsInState(state: LedgerState): {
  state: LedgerState;
  changed: boolean;
} {
  const existingShipments = Array.isArray(state.karachiShipments)
    ? state.karachiShipments
    : [];
  const nextShipments = [...existingShipments];
  const nextSales: SaleRecord[] = [];
  let changed = !Array.isArray(state.karachiShipments);

  for (const sale of state.sales) {
    if (isKarachiBillSale(sale, state.parties)) {
      const shipment = buildKarachiShipmentFromSale(sale, state.varieties);
      if (shipment.lines.length > 0) {
        const sig = unitLinesSignature(shipment.lines);
        const alreadyPresent = nextShipments.some(
          (k) =>
            k.id === shipment.id ||
            (k.date === shipment.date &&
              k.referenceNo.toLowerCase() === shipment.referenceNo.toLowerCase() &&
              unitLinesSignature(k.lines) === sig)
        );
        if (!alreadyPresent) {
          nextShipments.push(shipment);
        }
      }
      changed = true;
    } else {
      nextSales.push(sale);
    }
  }

  const nextParties = state.parties.filter((party) => {
    if (!isKarachiParty(party)) return true;
    const hasOpening = Math.abs(party.openingBalance || 0) > 0;
    const hasPayments = state.payments.some((pay) => pay.partyId === party.id);
    const hasSales = nextSales.some((s) => s.partyId === party.id);
    if (!hasOpening && !hasPayments && !hasSales) {
      changed = true;
      return false;
    }
    return true;
  });

  if (!changed) {
    return { state, changed: false };
  }

  return {
    state: {
      ...state,
      parties: nextParties,
      sales: nextSales,
      karachiShipments: nextShipments,
    },
    changed: true,
  };
}

export function matchVarietyId(
  rawLabel: string,
  varieties: FlowerVariety[],
  context?: 'rose' | 'chrys' | 'spray' | 'carnation'
): string | null {
  const norm = (rawLabel || '')
    .trim()
    .toLowerCase()
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!norm) return null;

  let candidate: string | null = null;

  if (norm === '5' || norm === 'mdm red 50cm' || norm === 'mdm red 50' || norm === 'mdm 50cm' || norm === 'mdm 50') {
    candidate = 'mdm_red_50';
  } else if (norm === 'rent' || norm === 'rent / misc fee' || norm === 'rent misc fee') {
    candidate = 'rent';
  } else if (norm === 'chrys red' || norm === 'chrysanthemum red' || norm === 'chry red') {
    candidate = 'chrys_red';
  } else if (norm === 'chrys imp' || norm === 'chrysanthemum' || norm === 'chrys color' || norm === 'chrys colour' || norm === 'chrys') {
    candidate = 'chrys_imp';
  } else if (norm === 'ever red 60cm' || norm === 'ever red 60' || norm === 'everred 60cm' || norm === 'everred 60') {
    candidate = 'ever_red_60';
  } else if (norm === 'ever red 50cm' || norm === 'ever red 50' || norm === 'everred 50cm' || norm === 'everred 50') {
    candidate = 'ever_red_50';
  } else if (norm === 'up class 60cm' || norm === 'up class 60' || norm === 'upclass 60cm' || norm === 'upclass 60') {
    candidate = 'up_class_60';
  } else if (norm === 'up class 50cm' || norm === 'up class 50' || norm === 'upclass 50cm' || norm === 'upclass 50') {
    candidate = 'up_class_50';
  } else if (norm === 'up class 40cm' || norm === 'up class 40' || norm === 'upclass 40cm' || norm === 'upclass 40') {
    candidate = 'up_class_40';
  } else if (norm === 'rose imp' || norm === 'rose' || norm === 'roses' || norm === 'rose color' || norm === 'rose colour') {
    candidate = 'rose_imp';
  } else if (norm === 'gypso imp' || norm === 'gypsophilla' || norm === 'gypsophila' || norm === 'gypso') {
    candidate = 'gypso_imp';
  } else if (norm === 'spray red' || norm === 'spray rose red') {
    candidate = 'spray_red';
  } else if (norm === 'spray rose' || norm === 'spray' || norm === 'spray color' || norm === 'spray colour') {
    candidate = 'spray_rose';
  } else if (norm === 'deco imp' || norm === 'deco') {
    candidate = 'deco_imp';
  } else if (norm === 'carnation red' || norm === 'carnations red') {
    candidate = 'carnation_red';
  } else if (norm === 'carnation' || norm === 'carnations' || norm === 'carnation color' || norm === 'carnation colour') {
    candidate = 'carnation';
  } else if (norm === 'color' || norm === 'colour') {
    if (context === 'rose') candidate = 'rose_imp';
    else if (context === 'chrys') candidate = 'chrys_imp';
    else if (context === 'spray') candidate = 'spray_rose';
    else if (context === 'carnation') candidate = 'carnation';
  } else if (norm === 'red') {
    if (context === 'chrys') candidate = 'chrys_red';
    else if (context === 'spray') candidate = 'spray_red';
    else if (context === 'carnation') candidate = 'carnation_red';
  }

  if (candidate && varieties.some((v) => v.id === candidate)) {
    return candidate;
  }

  const direct = varieties.find((v) => {
    if (v.id === SYNC_SUMMARY_VARIETY_ID) return false;
    const vn = v.name.trim().toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
    const vs = v.shortLabel.trim().toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
    return vn === norm || vs === norm || v.id.toLowerCase() === norm;
  });

  return direct ? direct.id : null;
}

export interface ParsedCashLedgerDay {
  dayIndex: number; // 1..31
  date: string; // YYYY-MM-DD
  openingBalance?: number;
  cashSales: number;
  expenses: number;
  receivedFromDebtors: number;
  cashPurchases: number;
  counterCashDeposits: number[];
  bahOnlineTransfers: number[];
  mblOnlineTransfers: number[];
  jazzCashTransfers: number[];
}

export interface FileSyncStats {
  sourceName: string;
  format:
    | 'cash-ledger-csv'
    | 'sales-ledger-csv'
    | 'stock-sheet-csv'
    | 'daily-report-csv'
    | 'ignored';
  daysProcessed: number;
  depositsAdded: number;
  depositsUpdated: number;
  salesSynced: number;
  expensesSynced: number;
  paymentsSynced: number;
  karachiShipmentsSynced: number;
  purchasesSynced: number;
  wastageSynced: number;
  openingStockUpdated: number;
  changed: boolean;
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

function parseAmount(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,"\s]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;
  const isNeg = cleaned.startsWith('(') && cleaned.endsWith(')');
  const numStr = isNeg ? cleaned.slice(1, -1) : cleaned;
  const val = Number(numStr);
  if (!Number.isFinite(val)) return 0;
  return isNeg ? -val : Math.max(0, Math.round(val));
}

function parseExplicitNonNegative(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[,"\s]/g, '');
  if (!cleaned) return null;
  if (cleaned === '-' || cleaned === '—') return 0;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return Math.round(val);
}

function extractTranches(row: string[], totalColIdx: number, firstTrancheColIdx: number): number[] {
  const tranches: number[] = [];
  for (let c = firstTrancheColIdx; c < row.length; c++) {
    const val = parseAmount(row[c]);
    if (val > 0) tranches.push(val);
  }
  if (tranches.length > 0) return tranches;

  const fallback = parseAmount(row[totalColIdx]);
  return fallback > 0 ? [fallback] : [];
}

function resolvePeriodPrefix(periodStart: string): { year: number; month: number } {
  const parts = periodStart.split('-').map(Number);
  if (parts.length >= 2 && parts[0] >= 2000 && parts[1] >= 1 && parts[1] <= 12) {
    return { year: parts[0], month: parts[1] };
  }
  return { year: 2026, month: 12 };
}

function isGulfCashLedgerCsv(rows: string[][]): boolean {
  const headerSlice = rows.slice(0, 12);
  const joined = headerSlice.map((r) => r.join(' ').toLowerCase()).join('\n');
  return (
    joined.includes('cash ledger') &&
    joined.includes('cash deposit detail') &&
    (joined.includes('opening balance') || joined.includes('received from debtors'))
  );
}

function findSalesLedgerUnitsRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = rows[i];
    let tripleCount = 0;
    for (let c = 0; c < row.length - 2; c++) {
      const a = (row[c] || '').trim().toLowerCase();
      const b = (row[c + 1] || '').trim().toLowerCase();
      const d = (row[c + 2] || '').trim().toLowerCase();
      if (
        (a === 'units' || a === 'unit' || a === 'qty') &&
        (b === 'per unit' || b === 'rate' || b === 'price') &&
        (d === 'total' || d === 'amount')
      ) {
        tripleCount++;
        c += 2;
      }
    }
    if (tripleCount >= 2) return i;
  }
  return -1;
}

function isGulfSalesLedgerCsv(rows: string[][]): boolean {
  const unitsIdx = findSalesLedgerUnitsRow(rows);
  if (unitsIdx < 0) return false;
  const headerText = rows
    .slice(0, unitsIdx + 1)
    .map((r) => r.join(' ').toLowerCase())
    .join('\n');
  return (
    (headerText.includes('party code') && headerText.includes('party name')) ||
    (headerText.includes('cash sales') && headerText.includes('credit sales')) ||
    (headerText.includes('party name') && headerText.includes('total sale'))
  );
}

function findDailyStockSubheaderRow(rows: string[][]): number {
  for (let i = 1; i < Math.min(rows.length, 15); i++) {
    const row = rows[i];
    let groupCount = 0;
    for (let c = 0; c < row.length - 3; c++) {
      const a = (row[c] || '').trim().toLowerCase();
      const b = (row[c + 1] || '').trim().toLowerCase();
      const s = (row[c + 2] || '').trim().toLowerCase();
      const w = (row[c + 3] || '').trim().toLowerCase();
      if (
        a === 'opening' &&
        (b === 'purchases' || b === 'purchase') &&
        (s === 'sale' || s === 'sales') &&
        (w === 'wastage' || w === 'damage' || w === 'damaged')
      ) {
        groupCount++;
        c += 3;
      }
    }
    if (groupCount >= 2) return i;
  }
  return -1;
}

function isGulfDailyStockCsv(rows: string[][]): boolean {
  return findDailyStockSubheaderRow(rows) >= 1;
}

function isGulfSaleStatementCsv(rows: string[][]): boolean {
  const joined = rows
    .slice(0, 40)
    .map((r) => r.join(' ').toLowerCase())
    .join('\n');
  return (
    joined.includes('sale statement') &&
    joined.includes('opening balance') &&
    (joined.includes('stock received') ||
      joined.includes('less stock damaged') ||
      joined.includes('stock sold out'))
  );
}

function isPlaceholderSampleCsv(csvText: string): boolean {
  const lower = csvText.toLowerCase();
  return lower.includes('vance event florals') && lower.includes('grand meridian hotel');
}

function isDailyReportCsv(rows: string[][]): boolean {
  const joined = rows
    .slice(0, 20)
    .map((r) => r[0]?.trim().toUpperCase() || '')
    .join('|');
  return (
    joined.includes('REPORT DATE') &&
    (joined.includes('DEBIT BUYERS') || joined.includes('CASH BUYERS'))
  );
}

/**
 * Parses the Gulf International Traders Excel/Sheets Cash Ledger CSV format
 * (e.g., `December-2026 LAHROE WAHEED` exported to CSV).
 * Day rows appear sequentially (1..31); because copied Excel templates sometimes
 * leave old month tags or serials (`2/5/26`, `46331`), sequential day index maps
 * cleanly onto the ledger's configured year-month (`periodStart`).
 */
export function parseGulfCashLedgerCsv(
  csvText: string,
  periodStart: string
): ParsedCashLedgerDay[] {
  const rawLines = csvText.split(/\r?\n/);
  const rows = rawLines.map(parseCsvLine);
  if (!isGulfCashLedgerCsv(rows)) return [];

  let dateCol = 1;
  let partCol = 2;
  let cashInCol = 3;
  let cashOutCol = 4;
  let balCol = 5;
  let detailPartCol = 7;
  let detailTotalCol = 8;
  let firstTrancheCol = 12;

  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = rows[i];
    const dIdx = row.findIndex((c) => c.trim().toLowerCase() === 'date');
    if (dIdx >= 0 && row[dIdx + 1]?.trim().toLowerCase() === 'particulars') {
      headerRowIdx = i;
      dateCol = dIdx;
      partCol = dIdx + 1;
      cashInCol = dIdx + 2;
      cashOutCol = dIdx + 3;
      balCol = dIdx + 4;
      const rightPartIdx = row.findIndex(
        (c, idx) => idx > balCol && c.trim().toLowerCase() === 'particulars'
      );
      if (rightPartIdx >= 0) {
        detailPartCol = rightPartIdx;
        detailTotalCol = rightPartIdx + 1;
      }
      const nextRow = rows[i + 1] || [];
      const oneIdx = nextRow.findIndex(
        (c, idx) =>
          idx > detailTotalCol &&
          c.trim() === '1' &&
          nextRow[idx + 1]?.trim() === '2' &&
          nextRow[idx + 2]?.trim() === '3'
      );
      if (oneIdx >= 0) {
        firstTrancheCol = oneIdx;
      }
      break;
    }
  }

  if (headerRowIdx < 0) return [];

  const { year, month } = resolvePeriodPrefix(periodStart);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const days: ParsedCashLedgerDay[] = [];
  let current: ParsedCashLedgerDay | null = null;
  let nextDayIndex = 1;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const rawDate = (row[dateCol] || '').trim();
    const particular = (row[partCol] || '').trim().toLowerCase();
    const detailPart = (row[detailPartCol] || '').trim().toLowerCase();

    if (particular === 'total' || particular === 'closing balance') {
      break;
    }

    if (rawDate && /\d/.test(rawDate) && nextDayIndex <= daysInMonth) {
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(nextDayIndex).padStart(2, '0')}`;
      current = {
        dayIndex: nextDayIndex,
        date: isoDate,
        cashSales: 0,
        expenses: 0,
        receivedFromDebtors: 0,
        cashPurchases: 0,
        counterCashDeposits: [],
        bahOnlineTransfers: [],
        mblOnlineTransfers: [],
        jazzCashTransfers: [],
      };
      days.push(current);
      nextDayIndex += 1;
    }

    if (!current) continue;

    if (particular === 'opening balance') {
      const ob = parseAmount(row[balCol]);
      if (ob > 0) current.openingBalance = ob;
    } else if (particular === 'cash sales') {
      current.cashSales = parseAmount(row[cashInCol]);
    } else if (particular === 'expenses') {
      current.expenses = parseAmount(row[cashOutCol]);
    } else if (particular === 'received from debtors') {
      current.receivedFromDebtors = parseAmount(row[cashInCol]);
    } else if (particular === 'cash purchases') {
      current.cashPurchases = parseAmount(row[cashOutCol]);
    }

    if (detailPart === 'cash deposit') {
      current.counterCashDeposits = extractTranches(row, detailTotalCol, firstTrancheCol);
    } else if (detailPart.includes('bah')) {
      current.bahOnlineTransfers = extractTranches(row, detailTotalCol, firstTrancheCol);
    } else if (detailPart.includes('mbl')) {
      current.mblOnlineTransfers = extractTranches(row, detailTotalCol, firstTrancheCol);
    } else if (detailPart.includes('jazz')) {
      current.jazzCashTransfers = extractTranches(row, detailTotalCol, firstTrancheCol);
    }
  }

  return days;
}

function getDayCashSalesTotal(sales: SaleRecord[], date: string): number {
  return sales
    .filter((s) => s.date === date)
    .reduce((sum, sale) => {
      if (sale.mode === 'cash') {
        const gross = getSaleGrossTotalLocal(sale);
        return sum + (sale.paidCash > 0 ? sale.paidCash : Math.max(0, gross - sale.discount));
      }
      return sum + sale.paidCash;
    }, 0);
}

/**
 * Reconciles a single (date, channel) group of deposit tranches without duplicating
 * existing manually entered / PDF-seeded slips.
 */
function reconcileChannelTranches(
  deposits: DepositEntry[],
  date: string,
  channel: DepositChannel,
  mode: DepositMode,
  csvTranches: number[],
  refPrefix: string,
  noteLabel: string
): { nextDeposits: DepositEntry[]; added: number; updated: number } {
  const csvSum = csvTranches.reduce((a, b) => a + b, 0);
  const existingForGroup = deposits.filter((d) => d.date === date && d.channel === channel);
  const existingSum = existingForGroup.reduce((a, d) => a + d.amount, 0);

  if (existingSum === csvSum) {
    return { nextDeposits: deposits, added: 0, updated: 0 };
  }

  const mmdd = date.slice(5).replace('-', '');
  const manualEntries = existingForGroup.filter((d) => !d.id.startsWith('sync_dep_'));

  const remainingManualCounts = new Map<number, number>();
  for (const m of manualEntries) {
    remainingManualCounts.set(m.amount, (remainingManualCounts.get(m.amount) ?? 0) + 1);
  }

  const missingTranches: number[] = [];
  for (const amt of csvTranches) {
    const count = remainingManualCounts.get(amt) ?? 0;
    if (count > 0) {
      remainingManualCounts.set(amt, count - 1);
    } else {
      missingTranches.push(amt);
    }
  }

  const unmatchedManualLeft = Array.from(remainingManualCounts.values()).some((c) => c > 0);
  if (unmatchedManualLeft) {
    const manualSum = manualEntries.reduce((a, d) => a + d.amount, 0);
    const withoutSync = deposits.filter(
      (d) => !(d.date === date && d.channel === channel && d.id.startsWith('sync_dep_'))
    );
    const prevSyncCount = existingForGroup.length - manualEntries.length;
    if (csvSum > manualSum) {
      const diff = csvSum - manualSum;
      const syncEntry: DepositEntry = {
        id: `sync_dep_${date}_${refPrefix.toLowerCase()}_adj`,
        date,
        channel,
        mode,
        reference: `${refPrefix}-${mmdd}-SYNC`,
        partyNote: `${noteLabel} (synced adjustment)`,
        amount: diff,
      };
      return {
        nextDeposits: [...withoutSync, syncEntry],
        added: prevSyncCount === 0 ? 1 : 0,
        updated: prevSyncCount > 0 ? 1 : 0,
      };
    }
    if (prevSyncCount > 0) {
      return { nextDeposits: withoutSync, added: 0, updated: prevSyncCount };
    }
    return { nextDeposits: deposits, added: 0, updated: 0 };
  }

  const withoutSync = deposits.filter(
    (d) => !(d.date === date && d.channel === channel && d.id.startsWith('sync_dep_'))
  );
  const prevSyncEntries = existingForGroup.filter((d) => d.id.startsWith('sync_dep_'));

  const newSyncEntries: DepositEntry[] = missingTranches.map((amount, idx) => {
    const seq = manualEntries.length + idx + 1;
    const padded = String(seq).padStart(2, '0');
    return {
      id: `sync_dep_${date}_${refPrefix.toLowerCase()}_${seq}`,
      date,
      channel,
      mode,
      reference: `${refPrefix}-${mmdd}-${padded}`,
      partyNote: `${noteLabel} #${seq} (auto-synced)`,
      amount,
    };
  });

  const added = Math.max(0, newSyncEntries.length - prevSyncEntries.length);
  const updated =
    prevSyncEntries.length > 0 && newSyncEntries.length > 0
      ? Math.min(prevSyncEntries.length, newSyncEntries.length)
      : 0;

  return {
    nextDeposits: [...withoutSync, ...newSyncEntries],
    added,
    updated,
  };
}

interface SalesTriple {
  unitsCol: number;
  rateCol: number;
  totalCol: number;
  mode: 'cash' | 'credit';
}

interface SalesDaySlot {
  dayIndex: number;
  date: string;
  cash?: SalesTriple;
  credit?: SalesTriple;
}

interface ParsedPartyBlock {
  code: number;
  name: string;
  previousBalance: number;
  billNoByDayMode: Map<string, string>;
  linesByDayMode: Map<string, SaleLineItem[]>;
  receivedCashByDay: Map<string, number>;
  discountByDay: Map<string, number>;
}

function readBillNoFromRow(row: string[] | null, triple: SalesTriple | undefined): string {
  if (!row || !triple) return '';
  for (const col of [triple.unitsCol, triple.rateCol, triple.totalCol]) {
    const raw = (row[col] || '').trim();
    if (!raw || raw === '-' || raw === '—') continue;
    const cleaned = raw.replace(/^bill\s*(no\.?)?\s*#?\s*/i, '').trim();
    if (cleaned) return cleaned;
  }
  return '';
}

function readDayScalarFromRow(row: string[], slot: SalesDaySlot): number {
  const cols: number[] = [];
  if (slot.cash) cols.push(slot.cash.totalCol, slot.cash.unitsCol, slot.cash.rateCol);
  if (slot.credit) cols.push(slot.credit.totalCol, slot.credit.unitsCol, slot.credit.rateCol);
  let sum = 0;
  // Prefer total columns when populated; otherwise sum non-zero unique columns
  const cashTotal = slot.cash ? parseAmount(row[slot.cash.totalCol]) : 0;
  const creditTotal = slot.credit ? parseAmount(row[slot.credit.totalCol]) : 0;
  if (cashTotal > 0 || creditTotal > 0) {
    return cashTotal + creditTotal;
  }
  for (const col of cols) {
    const val = parseAmount(row[col]);
    if (val > 0) {
      sum += val;
      break;
    }
  }
  return sum;
}

function mergeGulfSalesLedgerCsv(
  state: LedgerState,
  rows: string[][],
  sourceName: string,
  emptyStats: FileSyncStats
): { nextState: LedgerState; stats: FileSyncStats } {
  const unitsRowIdx = findSalesLedgerUnitsRow(rows);
  if (unitsRowIdx < 0) return { nextState: state, stats: emptyStats };

  const unitsRow = rows[unitsRowIdx];
  const partRow = rows[unitsRowIdx - 1] || [];

  const triples: SalesTriple[] = [];
  for (let c = 0; c < unitsRow.length - 2; c++) {
    const a = (unitsRow[c] || '').trim().toLowerCase();
    const b = (unitsRow[c + 1] || '').trim().toLowerCase();
    const d = (unitsRow[c + 2] || '').trim().toLowerCase();
    if (
      (a === 'units' || a === 'unit' || a === 'qty') &&
      (b === 'per unit' || b === 'rate' || b === 'price') &&
      (d === 'total' || d === 'amount')
    ) {
      const labelSlice = [partRow[c], partRow[c + 1], partRow[c + 2]]
        .map((x) => (x || '').toLowerCase())
        .join(' ');
      let mode: 'cash' | 'credit';
      if (labelSlice.includes('credit') || labelSlice.includes('debit')) {
        mode = 'credit';
      } else if (labelSlice.includes('cash')) {
        mode = 'cash';
      } else {
        mode = triples.length % 2 === 0 ? 'cash' : 'credit';
      }
      triples.push({ unitsCol: c, rateCol: c + 1, totalCol: c + 2, mode });
      c += 2;
    }
  }

  if (triples.length === 0) {
    return { nextState: state, stats: { ...emptyStats, format: 'sales-ledger-csv' } };
  }

  const { year, month } = resolvePeriodPrefix(state.config.periodStart);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const daySlots: SalesDaySlot[] = [];
  let nextDayIdx = 1;
  for (let t = 0; t < triples.length && nextDayIdx <= daysInMonth; ) {
    const first = triples[t];
    const second = triples[t + 1];
    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(nextDayIdx).padStart(2, '0')}`;
    if (second && first.mode !== second.mode) {
      daySlots.push({
        dayIndex: nextDayIdx,
        date: isoDate,
        cash: first.mode === 'cash' ? first : second,
        credit: first.mode === 'credit' ? first : second,
      });
      t += 2;
    } else {
      daySlots.push({
        dayIndex: nextDayIdx,
        date: isoDate,
        cash: first.mode === 'cash' ? first : undefined,
        credit: first.mode === 'credit' ? first : undefined,
      });
      t += 1;
    }
    nextDayIdx += 1;
  }

  const firstTripleCol = triples[0].unitsCol;
  let partyCodeCol = 0;
  let partyNameCol = 1;
  for (let r = 0; r <= unitsRowIdx; r++) {
    const row = rows[r];
    for (let c = 0; c < Math.min(row.length, firstTripleCol); c++) {
      const cell = (row[c] || '').trim().toLowerCase();
      if (cell === 'party code' || cell === 'sr #' || cell === 'sr no' || cell === 'code') {
        partyCodeCol = c;
      } else if (cell === 'party name' || cell === 'customer name') {
        partyNameCol = c;
      }
    }
  }

  const blocks: ParsedPartyBlock[] = [];
  let activeBlock: ParsedPartyBlock | null = null;
  let pendingBillRow: string[] | null = null;

  for (let r = unitsRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const prefixCells = row.slice(0, firstTripleCol).map((c) => (c || '').trim());
    const prefixJoined = prefixCells.join(' ').toLowerCase();

    if (!row.some((c) => (c || '').trim().length > 0)) {
      continue;
    }

    if (/\bbill\s*no\.?\b/i.test(prefixJoined)) {
      pendingBillRow = row;
      activeBlock = null;
      continue;
    }

    // Check for start of a party block: numeric code 100..999 in partyCodeCol
    const codeRaw = (row[partyCodeCol] || '').trim();
    const isIntCode = /^\d{3}$/.test(codeRaw);
    const codeNum = isIntCode ? Number(codeRaw) : -1;
    const rawName = (row[partyNameCol] || '').trim();

    if (
      codeNum >= 100 &&
      codeNum <= 999 &&
      rawName &&
      !/^(total|grand total|previous balance|received cash|discount|particulars|date)$/i.test(rawName) &&
      !matchVarietyId(rawName, state.varieties)
    ) {
      const billNoByDayMode = new Map<string, string>();
      for (const slot of daySlots) {
        const cashBill = readBillNoFromRow(pendingBillRow, slot.cash);
        const creditBill = readBillNoFromRow(pendingBillRow, slot.credit);
        const sharedBill = cashBill || creditBill;
        if (cashBill || sharedBill) {
          billNoByDayMode.set(`${slot.date}|cash`, cashBill || sharedBill);
        }
        if (creditBill || sharedBill) {
          billNoByDayMode.set(`${slot.date}|credit`, creditBill || sharedBill);
        }
      }
      activeBlock = {
        code: codeNum,
        name: rawName,
        previousBalance: 0,
        billNoByDayMode,
        linesByDayMode: new Map(),
        receivedCashByDay: new Map(),
        discountByDay: new Map(),
      };
      blocks.push(activeBlock);
      pendingBillRow = null;
      continue;
    }

    if (!activeBlock) continue;

    // Pick label cell inside columns [0..firstTripleCol-1]
    let label = (row[partyNameCol] || '').trim();
    if (!label) {
      for (let c = partyCodeCol; c < firstTripleCol; c++) {
        const cand = (row[c] || '').trim();
        if (cand && (matchVarietyId(cand, state.varieties) || /[a-zA-Z]/.test(cand))) {
          label = cand;
          break;
        }
      }
    }
    const labelLower = label.toLowerCase();

    if (!labelLower) continue;

    if (labelLower === 'grand total') {
      activeBlock = null;
      continue;
    }
    if (labelLower === 'previous balance' || labelLower === 'prev balance' || labelLower === 'opening balance') {
      // Optional summary column between partyNameCol and firstTripleCol
      for (let c = partyNameCol + 1; c < firstTripleCol; c++) {
        const val = parseAmount(row[c]);
        if (val > 0) {
          activeBlock.previousBalance = val;
          break;
        }
      }
      continue;
    }
    if (labelLower === 'received cash' || labelLower === 'cash received') {
      for (const slot of daySlots) {
        const amt = readDayScalarFromRow(row, slot);
        if (amt > 0) {
          activeBlock.receivedCashByDay.set(
            slot.date,
            (activeBlock.receivedCashByDay.get(slot.date) ?? 0) + amt
          );
        }
      }
      continue;
    }
    if (labelLower === 'discount') {
      for (const slot of daySlots) {
        const amt = readDayScalarFromRow(row, slot);
        if (amt > 0) {
          activeBlock.discountByDay.set(
            slot.date,
            (activeBlock.discountByDay.get(slot.date) ?? 0) + amt
          );
        }
      }
      continue;
    }
    if (labelLower === 'total' || labelLower === 'total sale') {
      continue;
    }

    // Match flower variety (also check adjacent col if label is blank/numeric noise)
    let varietyId = matchVarietyId(label, state.varieties);
    if (!varietyId) {
      for (let c = 0; c < firstTripleCol; c++) {
        if (c === partyNameCol) continue;
        const alt = matchVarietyId(row[c] || '', state.varieties);
        if (alt) {
          varietyId = alt;
          break;
        }
      }
    }
    if (!varietyId) continue;

    for (const slot of daySlots) {
      const modes: ('cash' | 'credit')[] = ['cash', 'credit'];
      for (const mode of modes) {
        const triple = mode === 'cash' ? slot.cash : slot.credit;
        if (!triple) continue;
        let units = parseAmount(row[triple.unitsCol]);
        let rate = parseAmount(row[triple.rateCol]);
        const total = parseAmount(row[triple.totalCol]);
        if (varietyId === 'rent' && units === 0 && total > 0) {
          units = 1;
          rate = total;
        }
        if (units <= 0) continue;
        if (rate === 0 && total > 0) {
          rate = Math.round(total / units);
        }
        const key = `${slot.date}|${mode}`;
        const existing = activeBlock.linesByDayMode.get(key) ?? [];
        const same = existing.find((l) => l.varietyId === varietyId && l.rate === rate);
        if (same) {
          same.units += units;
        } else {
          existing.push({ varietyId, units, rate });
        }
        activeBlock.linesByDayMode.set(key, existing);
      }
    }
  }

  const migrated = migrateKarachiBillsInState(state);
  let nextParties = [...migrated.state.parties];
  let nextSales = [...migrated.state.sales];
  let nextPayments = [...migrated.state.payments];
  let nextShipments = [...migrated.state.karachiShipments];
  let changed = migrated.changed;

  let salesSynced = 0;
  let paymentsSynced = 0;
  let karachiShipmentsSynced = 0;
  const activeDates = new Set<string>();
  const datesWithItemizedCash = new Set<string>();
  const serviceIds = new Set(state.varieties.filter((v) => v.isService).map((v) => v.id));
  serviceIds.add(SYNC_SUMMARY_VARIETY_ID);
  serviceIds.add('rent');

  // Snapshot original cash totals per day before modifying sales (to shrink CSV-MMDD summary rows)
  const prevTotalCashByDate = new Map<string, number>();
  const prevItemizedCashByDate = new Map<string, number>();
  for (const slot of daySlots) {
    prevTotalCashByDate.set(slot.date, getDayCashSalesTotal(state.sales, slot.date));
    prevItemizedCashByDate.set(
      slot.date,
      getDayCashSalesTotal(
        state.sales.filter((s) => s.id !== `sync_sale_${slot.date}`),
        slot.date
      )
    );
  }

  for (const block of blocks) {
    const blockIsKarachi = block.code === 111 || isKarachiName(block.name);
    const hasAnyCreditLines = Array.from(block.linesByDayMode.keys()).some((k) =>
      k.endsWith('|credit')
    );
    const isCashBuyerSlot =
      !blockIsKarachi &&
      !hasAnyCreditLines &&
      (block.code >= 117 || /^cash(\s+buyer|\s+sale|\s*#?\d*)?$/i.test(block.name));

    if (blockIsKarachi) {
      // Combine all cash & credit columns per day and route directly to karachiShipments
      const karachiDates = new Set<string>();
      for (const k of block.linesByDayMode.keys()) {
        karachiDates.add(k.split('|')[0]);
      }
      for (const date of karachiDates) {
        const combined = [
          ...(block.linesByDayMode.get(`${date}|cash`) ?? []),
          ...(block.linesByDayMode.get(`${date}|credit`) ?? []),
        ].filter((l) => l.units > 0 && !serviceIds.has(l.varietyId));

        if (combined.length === 0) continue;
        activeDates.add(date);

        const rawBill =
          block.billNoByDayMode.get(`${date}|credit`) ||
          block.billNoByDayMode.get(`${date}|cash`) ||
          '111';
        const cleanBill = rawBill.replace(/^#/, '').trim() || '111';
        const refNo =
          cleanBill === '111'
            ? 'KHI-111'
            : /^khi[-#\s]/i.test(cleanBill)
              ? cleanBill.toUpperCase()
              : `KHI-${cleanBill}`;
        const syncId = `sync_khi_${date}_${slugToken(cleanBill)}`;

        const shipmentLines: KarachiShipmentLineItem[] = [];
        for (const l of combined) {
          const prev = shipmentLines.find((x) => x.varietyId === l.varietyId && x.rate === (l.rate > 0 ? l.rate : undefined));
          if (prev) {
            prev.units += l.units;
          } else {
            shipmentLines.push({
              varietyId: l.varietyId,
              units: l.units,
              rate: l.rate > 0 ? l.rate : undefined,
            });
          }
        }

        const newSig = linesSignature(shipmentLines);
        const newUnitSig = unitLinesSignature(shipmentLines);

        const existingManual = nextShipments.find(
          (k) =>
            !k.id.startsWith('sync_khi_') &&
            k.date === date &&
            (k.referenceNo.toLowerCase() === refNo.toLowerCase() ||
              unitLinesSignature(k.lines) === newUnitSig)
        );
        if (existingManual) continue;

        const existingSyncIdx = nextShipments.findIndex((k) => k.id === syncId);
        const candidate: KarachiShipment = {
          id: syncId,
          date,
          referenceNo: refNo,
          transportMode: 'Cargo / Air',
          lines: shipmentLines,
          notes: `Auto-synced from ${sourceName} (Sr #${block.code} ${block.name})`,
        };

        if (existingSyncIdx >= 0) {
          const prev = nextShipments[existingSyncIdx];
          if (linesSignature(prev.lines) !== newSig || prev.referenceNo !== refNo) {
            nextShipments[existingSyncIdx] = candidate;
            karachiShipmentsSynced += 1;
            changed = true;
          }
        } else {
          nextShipments.push(candidate);
          karachiShipmentsSynced += 1;
          changed = true;
        }
      }
      continue;
    }

    // Resolve partyId for non-Karachi credit parties
    let resolvedPartyId = 'cash_sale';
    if (!isCashBuyerSlot) {
      const existingParty = nextParties.find(
        (p) =>
          p.type === 'credit' &&
          (p.srNo === block.code || p.name.trim().toLowerCase() === block.name.trim().toLowerCase())
      );
      if (existingParty) {
        resolvedPartyId = existingParty.id;
      } else {
        const hasActivity = block.linesByDayMode.size > 0 || block.receivedCashByDay.size > 0;
        if (hasActivity) {
          resolvedPartyId = `p_${block.code}`;
          nextParties.push({
            id: resolvedPartyId,
            srNo: block.code,
            name: block.name.trim(),
            type: 'credit',
            openingBalance: block.previousBalance,
          });
          changed = true;
        }
      }
    }

    // Process itemized sales
    for (const [key, lines] of block.linesByDayMode.entries()) {
      if (lines.length === 0) continue;
      const [date, modeStr] = key.split('|');
      const mode: 'cash' | 'credit' = isCashBuyerSlot ? 'cash' : (modeStr as 'cash' | 'credit');
      const rawBill =
        block.billNoByDayMode.get(key) ||
        block.billNoByDayMode.get(`${date}|${mode === 'cash' ? 'credit' : 'cash'}`) ||
        `${block.code}-${date.slice(5).replace('-', '')}`;
      const cleanBill = rawBill.replace(/^#/, '').trim();

      // Safety net: any standalone bill #111 goes straight to Karachi shipments
      if (cleanBill === '111') {
        const flowerLines: KarachiShipmentLineItem[] = lines
          .filter((l) => l.units > 0 && !serviceIds.has(l.varietyId))
          .map((l) => ({
            varietyId: l.varietyId,
            units: l.units,
            rate: l.rate > 0 ? l.rate : undefined,
          }));
        if (flowerLines.length > 0) {
          activeDates.add(date);
          const syncId = `sync_khi_${date}_111`;
          const newSig = linesSignature(flowerLines);
          const newUnitSig = unitLinesSignature(flowerLines);
          const hasManual = nextShipments.some(
            (k) =>
              !k.id.startsWith('sync_khi_') &&
              k.date === date &&
              (k.referenceNo.toLowerCase() === 'khi-111' ||
                unitLinesSignature(k.lines) === newUnitSig)
          );
          if (!hasManual) {
            const idx = nextShipments.findIndex((k) => k.id === syncId);
            const ship: KarachiShipment = {
              id: syncId,
              date,
              referenceNo: 'KHI-111',
              transportMode: 'Cargo / Air',
              lines: flowerLines,
              notes: `Auto-synced bill #111 from ${sourceName}`,
            };
            if (idx >= 0) {
              if (linesSignature(nextShipments[idx].lines) !== newSig) {
                nextShipments[idx] = ship;
                karachiShipmentsSynced += 1;
                changed = true;
              }
            } else {
              nextShipments.push(ship);
              karachiShipmentsSynced += 1;
              changed = true;
            }
          }
        }
        continue;
      }

      activeDates.add(date);
      if (mode === 'cash') {
        datesWithItemizedCash.add(date);
      }

      const targetPartyId = mode === 'cash' ? 'cash_sale' : resolvedPartyId;
      const billKey = normalizeBillKey(cleanBill);
      const newSig = linesSignature(lines);
      const gross = lines.reduce((s, l) => s + l.units * l.rate, 0);
      const discount = mode === 'credit' ? (block.discountByDay.get(date) ?? 0) : 0;
      const paidCash = mode === 'cash' ? Math.max(0, gross - discount) : 0;

      // Skip if matching non-sync (PDF-seeded or manually entered) bill already exists
      const duplicateManual = nextSales.find((s) => {
        if (s.id.startsWith('sync_sl_') || s.id === `sync_sale_${date}`) return false;
        if (s.date !== date || s.mode !== mode) return false;
        if (mode === 'credit' && s.partyId !== targetPartyId) return false;
        const existingBillKey = normalizeBillKey(s.billNo);
        if (billKey && existingBillKey && billKey === existingBillKey) return true;
        if (linesSignature(s.lines) === newSig) return true;
        return false;
      });
      if (duplicateManual) continue;

      const partyKey = mode === 'cash' ? `cash_${block.code}` : slugToken(targetPartyId);
      const syncSaleId = `sync_sl_${date}_${mode}_${partyKey}_${slugToken(billKey || cleanBill)}`;
      const existingSyncIdx = nextSales.findIndex((s) => s.id === syncSaleId);
      const candidateSale: SaleRecord = {
        id: syncSaleId,
        date,
        billNo: cleanBill,
        partyId: targetPartyId,
        mode,
        lines,
        paidCash,
        discount,
        notes: `Auto-synced from ${sourceName}`,
      };

      if (existingSyncIdx >= 0) {
        const prev = nextSales[existingSyncIdx];
        if (
          linesSignature(prev.lines) !== newSig ||
          prev.paidCash !== paidCash ||
          prev.discount !== discount ||
          prev.billNo !== cleanBill
        ) {
          nextSales[existingSyncIdx] = candidateSale;
          salesSynced += 1;
          changed = true;
        }
      } else {
        nextSales.push(candidateSale);
        salesSynced += 1;
        changed = true;
      }
    }

    // Reconcile Received Cash for credit parties
    if (!isCashBuyerSlot && resolvedPartyId !== 'cash_sale') {
      for (const [date, received] of block.receivedCashByDay.entries()) {
        if (received <= 0) continue;
        activeDates.add(date);
        const syncPayId = `sync_sl_pay_${date}_${slugToken(resolvedPartyId)}`;
        const otherPartyPay = nextPayments
          .filter(
            (p) =>
              p.date === date &&
              p.partyId === resolvedPartyId &&
              p.id !== syncPayId &&
              p.id !== `sync_pay_${date}`
          )
          .reduce((s, p) => s + p.amount, 0);
        const paidAtSale = nextSales
          .filter((s) => s.date === date && s.mode === 'credit' && s.partyId === resolvedPartyId)
          .reduce((s, sale) => s + sale.paidCash, 0);
        const delta = received - (otherPartyPay + paidAtSale);
        const existingIdx = nextPayments.findIndex((p) => p.id === syncPayId);

        if (delta > 0) {
          const prevAmt = existingIdx >= 0 ? nextPayments[existingIdx].amount : 0;
          if (existingIdx < 0 || prevAmt !== delta) {
            const newPay: PartyPayment = {
              id: syncPayId,
              date,
              partyId: resolvedPartyId,
              amount: delta,
              discount: 0,
              method: 'Cash',
              reference: `SL-${date.slice(5).replace('-', '')}-${block.code}`,
              notes: `Auto-synced receipt from ${sourceName}`,
            };
            if (existingIdx >= 0) {
              nextPayments[existingIdx] = newPay;
            } else {
              nextPayments.push(newPay);
            }
            paymentsSynced += 1;
            changed = true;

            // Shrink unallocated Cash Ledger receipt placeholder on this date if present
            const unallocIdx = nextPayments.findIndex((p) => p.id === `sync_pay_${date}`);
            if (unallocIdx >= 0) {
              const addedDiff = delta - prevAmt;
              const rem = nextPayments[unallocIdx].amount - addedDiff;
              if (rem > 0) {
                nextPayments[unallocIdx] = { ...nextPayments[unallocIdx], amount: rem };
              } else {
                nextPayments.splice(unallocIdx, 1);
              }
            }
          }
        } else if (existingIdx >= 0) {
          nextPayments.splice(existingIdx, 1);
          changed = true;
        }
      }
    }
  }

  // Shrink or remove unitemized `sync_sale_${date}` (e.g. CSV-1204) once itemized cash sales arrive
  for (const date of datesWithItemizedCash) {
    const summaryId = `sync_sale_${date}`;
    const summaryIdx = nextSales.findIndex((s) => s.id === summaryId);
    if (summaryIdx < 0) continue;

    const prevTotal = prevTotalCashByDate.get(date) ?? 0;
    const prevItemized = prevItemizedCashByDate.get(date) ?? 0;
    const nowItemized = getDayCashSalesTotal(
      nextSales.filter((s) => s.id !== summaryId),
      date
    );

    if (nowItemized >= prevTotal) {
      nextSales.splice(summaryIdx, 1);
      changed = true;
    } else if (nowItemized > prevItemized) {
      const remaining = prevTotal - nowItemized;
      if (remaining > 0) {
        nextSales[summaryIdx] = {
          ...nextSales[summaryIdx],
          lines: [{ varietyId: SYNC_SUMMARY_VARIETY_ID, units: 1, rate: remaining }],
          paidCash: remaining,
        };
      } else {
        nextSales.splice(summaryIdx, 1);
      }
      changed = true;
    }
  }

  if (!changed) {
    return {
      nextState: state,
      stats: {
        ...emptyStats,
        format: 'sales-ledger-csv',
        daysProcessed: activeDates.size,
      },
    };
  }

  return {
    nextState: {
      ...migrated.state,
      updatedAt: new Date().toISOString(),
      parties: nextParties,
      sales: nextSales,
      payments: nextPayments,
      karachiShipments: nextShipments,
    },
    stats: {
      ...emptyStats,
      format: 'sales-ledger-csv',
      daysProcessed: activeDates.size,
      salesSynced,
      paymentsSynced,
      karachiShipmentsSynced,
      changed: true,
    },
  };
}

function mergeGulfDailyStockCsv(
  state: LedgerState,
  rows: string[][],
  sourceName: string,
  emptyStats: FileSyncStats
): { nextState: LedgerState; stats: FileSyncStats } {
  const subIdx = findDailyStockSubheaderRow(rows);
  if (subIdx < 1) return { nextState: state, stats: emptyStats };

  const headerRow = rows[subIdx - 1] || [];
  const subRow = rows[subIdx] || [];

  let dateCol = 0;
  for (let r = Math.max(0, subIdx - 2); r <= subIdx; r++) {
    const idx = (rows[r] || []).findIndex((c) => c.trim().toLowerCase() === 'date');
    if (idx >= 0) {
      dateCol = idx;
      break;
    }
  }

  interface StockColGroup {
    varietyId: string;
    openingCol: number;
    purchaseCol: number;
    saleCol: number;
    wastageCol: number;
  }

  const groups: StockColGroup[] = [];
  for (let c = 0; c < subRow.length - 3; c++) {
    const a = (subRow[c] || '').trim().toLowerCase();
    const b = (subRow[c + 1] || '').trim().toLowerCase();
    const s = (subRow[c + 2] || '').trim().toLowerCase();
    const w = (subRow[c + 3] || '').trim().toLowerCase();
    if (
      a === 'opening' &&
      (b === 'purchases' || b === 'purchase') &&
      (s === 'sale' || s === 'sales') &&
      (w === 'wastage' || w === 'damage' || w === 'damaged')
    ) {
      // Find variety label in headerRow across this 5-col span (handles centered/merged Excel exports)
      let matched: string | null = null;
      for (let hc = c; hc < Math.min(headerRow.length, c + 5); hc++) {
        matched = matchVarietyId(headerRow[hc] || '', state.varieties);
        if (matched) break;
      }
      if (matched && !groups.some((g) => g.varietyId === matched)) {
        groups.push({
          varietyId: matched,
          openingCol: c,
          purchaseCol: c + 1,
          saleCol: c + 2,
          wastageCol: c + 3,
        });
      }
      c += 3;
    }
  }

  if (groups.length === 0) {
    return { nextState: state, stats: { ...emptyStats, format: 'stock-sheet-csv' } };
  }

  const { year, month } = resolvePeriodPrefix(state.config.periodStart);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  let nextVarieties = [...state.varieties];
  let nextPurchases: PurchaseRecord[] = [...(state.purchases || [])];
  let nextWastage: WastageEntry[] = [...(state.wastage || [])];

  let openingStockUpdated = 0;
  let purchasesSynced = 0;
  let wastageSynced = 0;
  let daysProcessed = 0;
  let changed = false;

  let nextDayIndex = 1;
  for (let r = subIdx + 1; r < rows.length && nextDayIndex <= daysInMonth; r++) {
    const row = rows[r];
    const rawDate = (row[dateCol] || '').trim();
    const lowerDate = rawDate.toLowerCase();
    if (lowerDate === 'total' || lowerDate.startsWith('closing') || lowerDate.startsWith('grand')) {
      break;
    }
    if (!rawDate || !/\d/.test(rawDate)) continue;

    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(nextDayIndex).padStart(2, '0')}`;
    const mmdd = isoDate.slice(5).replace('-', '');

    // Day 1 opening stock reconciliation (only if row actually carries at least one non-zero opening)
    if (nextDayIndex === 1) {
      const parsedOpenings = new Map<string, number>();
      let hasPositiveOpening = false;
      for (const g of groups) {
        const val = parseExplicitNonNegative(row[g.openingCol]);
        if (val !== null) {
          parsedOpenings.set(g.varietyId, val);
          if (val > 0) hasPositiveOpening = true;
        }
      }
      if (hasPositiveOpening) {
        nextVarieties = nextVarieties.map((v) => {
          const nextOpen = parsedOpenings.get(v.id);
          if (nextOpen !== undefined && nextOpen !== v.openingStock) {
            openingStockUpdated += 1;
            changed = true;
            return { ...v, openingStock: nextOpen };
          }
          return v;
        });
      }
    }

    // Purchases delta for this day
    const syncPurchId = `sync_purch_${isoDate}`;
    const purchaseDeltaLines: PurchaseLineItem[] = [];
    for (const g of groups) {
      const sheetPurch = parseAmount(row[g.purchaseCol]);
      const manualPurch = nextPurchases
        .filter((p) => p.date === isoDate && p.id !== syncPurchId)
        .reduce(
          (sum, p) =>
            sum +
            p.lines
              .filter((l) => l.varietyId === g.varietyId)
              .reduce((ls, l) => ls + l.units, 0),
          0
        );
      const delta = sheetPurch - manualPurch;
      if (delta > 0) {
        purchaseDeltaLines.push({
          varietyId: g.varietyId,
          units: delta,
          costPerUnit: 0,
        });
      }
    }

    const existingPurchIdx = nextPurchases.findIndex((p) => p.id === syncPurchId);
    if (purchaseDeltaLines.length > 0) {
      const newSig = unitLinesSignature(purchaseDeltaLines);
      const candidate: PurchaseRecord = {
        id: syncPurchId,
        date: isoDate,
        supplier: 'Stock Sheet Sync',
        awbNo: `STK-${mmdd}`,
        paymentMode: 'Credit',
        lines: purchaseDeltaLines,
        notes: `Auto-synced purchases from ${sourceName}`,
      };
      if (existingPurchIdx >= 0) {
        if (unitLinesSignature(nextPurchases[existingPurchIdx].lines) !== newSig) {
          nextPurchases[existingPurchIdx] = candidate;
          purchasesSynced += 1;
          changed = true;
        }
      } else {
        nextPurchases.push(candidate);
        purchasesSynced += 1;
        changed = true;
      }
    } else if (existingPurchIdx >= 0) {
      nextPurchases.splice(existingPurchIdx, 1);
      changed = true;
    }

    // Wastage delta per variety for this day
    for (const g of groups) {
      const syncWasteId = `sync_waste_${isoDate}_${g.varietyId}`;
      const sheetWaste = parseAmount(row[g.wastageCol]);
      const manualWaste = nextWastage
        .filter((w) => w.date === isoDate && w.varietyId === g.varietyId && w.id !== syncWasteId)
        .reduce((sum, w) => sum + w.units, 0);
      const delta = sheetWaste - manualWaste;
      const existingIdx = nextWastage.findIndex((w) => w.id === syncWasteId);

      if (delta > 0) {
        if (existingIdx >= 0) {
          if (nextWastage[existingIdx].units !== delta) {
            nextWastage[existingIdx] = {
              ...nextWastage[existingIdx],
              units: delta,
              reason: `Auto-synced from ${sourceName}`,
            };
            wastageSynced += 1;
            changed = true;
          }
        } else {
          nextWastage.push({
            id: syncWasteId,
            date: isoDate,
            varietyId: g.varietyId,
            units: delta,
            reason: `Auto-synced from ${sourceName}`,
          });
          wastageSynced += 1;
          changed = true;
        }
      } else if (existingIdx >= 0) {
        nextWastage.splice(existingIdx, 1);
        changed = true;
      }
    }

    daysProcessed += 1;
    nextDayIndex += 1;
  }

  if (!changed) {
    return {
      nextState: state,
      stats: {
        ...emptyStats,
        format: 'stock-sheet-csv',
        daysProcessed,
      },
    };
  }

  return {
    nextState: {
      ...state,
      updatedAt: new Date().toISOString(),
      varieties: nextVarieties,
      purchases: nextPurchases,
      wastage: nextWastage,
    },
    stats: {
      ...emptyStats,
      format: 'stock-sheet-csv',
      daysProcessed,
      purchasesSynced,
      wastageSynced,
      openingStockUpdated,
      changed: true,
    },
  };
}

function mergeGulfSaleStatementCsv(
  state: LedgerState,
  rows: string[][],
  sourceName: string,
  emptyStats: FileSyncStats
): { nextState: LedgerState; stats: FileSyncStats } {
  const { year, month } = resolvePeriodPrefix(state.config.periodStart);

  // Locate the row(s) defining flower variety columns
  const openingRowIdx = rows.findIndex((r) =>
    r.some((c) => c.trim().toLowerCase() === 'opening balance')
  );
  if (openingRowIdx < 1) {
    return { nextState: state, stats: { ...emptyStats, format: 'stock-sheet-csv' } };
  }

  const colToVariety = new Map<number, string>();
  const scanStart = Math.max(0, openingRowIdx - 4);
  const maxCols = rows
    .slice(scanStart, openingRowIdx + 1)
    .reduce((m, r) => Math.max(m, r.length), 0);

  let activeParent: 'rose' | 'chrys' | 'spray' | 'carnation' | undefined;
  for (let c = 0; c < maxCols; c++) {
    // Check parent row headers from top down for merged group headers (e.g. ROSE above COLOR)
    for (let r = scanStart; r < openingRowIdx; r++) {
      const cell = (rows[r]?.[c] || '').trim().toLowerCase();
      if (cell === 'rose' || cell === 'roses') activeParent = 'rose';
      else if (cell === 'chrys' || cell === 'chrysanthemum') activeParent = 'chrys';
      else if (cell === 'spray' || cell === 'spray rose') activeParent = 'spray';
      else if (cell === 'carnation' || cell === 'carnations') activeParent = 'carnation';
      else if (cell === 'gypso' || cell === 'gypsophilla' || cell === 'deco' || cell === 'total') {
        activeParent = undefined;
      }
    }

    // Prefer lowest (most specific) row above openingRowIdx first
    let matched: string | null = null;
    for (let r = openingRowIdx - 1; r >= scanStart; r--) {
      const cell = (rows[r]?.[c] || '').trim();
      if (!cell) continue;
      matched = matchVarietyId(cell, state.varieties, activeParent);
      if (matched) break;
    }
    if (matched && !Array.from(colToVariety.values()).includes(matched)) {
      colToVariety.set(c, matched);
    }
  }

  if (colToVariety.size === 0) {
    return { nextState: state, stats: { ...emptyStats, format: 'stock-sheet-csv' } };
  }

  let nextVarieties = [...state.varieties];
  let nextPurchases: PurchaseRecord[] = [...(state.purchases || [])];
  let nextWastage: WastageEntry[] = [...(state.wastage || [])];

  let openingStockUpdated = 0;
  let purchasesSynced = 0;
  let wastageSynced = 0;
  let changed = false;

  // 1. Opening Balance row
  const openRow = rows[openingRowIdx];
  const parsedOpenings = new Map<string, number>();
  let hasPositiveOpen = false;
  for (const [col, varietyId] of colToVariety.entries()) {
    const val = parseExplicitNonNegative(openRow[col]);
    if (val !== null) {
      parsedOpenings.set(varietyId, val);
      if (val > 0) hasPositiveOpen = true;
    }
  }
  if (hasPositiveOpen) {
    nextVarieties = nextVarieties.map((v) => {
      const nextOpen = parsedOpenings.get(v.id);
      if (nextOpen !== undefined && nextOpen !== v.openingStock) {
        openingStockUpdated += 1;
        changed = true;
        return { ...v, openingStock: nextOpen };
      }
      return v;
    });
  }

  // 2. Stock Received & Less Stock Damaged rows
  const firstVarietyCol = Math.min(...Array.from(colToVariety.keys()));
  let inReceivedSection = false;
  let receivedSeq = 0;

  for (let r = openingRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const prefix = row.slice(0, firstVarietyCol).map((c) => (c || '').trim());
    const prefixLower = prefix.join(' ').toLowerCase();

    if (prefixLower.includes('total stock received')) {
      inReceivedSection = false;
      continue;
    }
    if (prefixLower.includes('stock received')) {
      inReceivedSection = true;
      // Check if quantities are also on the same row
      const sameRowLines: PurchaseLineItem[] = [];
      for (const [col, varietyId] of colToVariety.entries()) {
        const units = parseAmount(row[col]);
        if (units > 0) sameRowLines.push({ varietyId, units, costPerUnit: 0 });
      }
      if (sameRowLines.length === 0) continue;
    }
    if (prefixLower.includes('stock sold out') || prefixLower.includes('closing balance')) {
      inReceivedSection = false;
      continue;
    }

    if (
      prefixLower.includes('less stock damaged') ||
      prefixLower.includes('stock damaged') ||
      prefixLower === 'wastage' ||
      prefixLower.includes('less wastage')
    ) {
      inReceivedSection = false;
      const wasteDate = state.config.periodStart || `${year}-${String(month).padStart(2, '0')}-01`;
      for (const [col, varietyId] of colToVariety.entries()) {
        const sheetTotalDamaged = parseAmount(row[col]);
        const syncId = `sync_waste_stmt_${varietyId}`;
        const otherWaste = nextWastage
          .filter((w) => w.varietyId === varietyId && w.id !== syncId)
          .reduce((s, w) => s + w.units, 0);
        const delta = sheetTotalDamaged - otherWaste;
        const idx = nextWastage.findIndex((w) => w.id === syncId);
        if (delta > 0) {
          if (idx >= 0) {
            if (nextWastage[idx].units !== delta) {
              nextWastage[idx] = { ...nextWastage[idx], units: delta };
              wastageSynced += 1;
              changed = true;
            }
          } else {
            nextWastage.push({
              id: syncId,
              date: wasteDate,
              varietyId,
              units: delta,
              reason: `Auto-synced damaged stock from ${sourceName}`,
            });
            wastageSynced += 1;
            changed = true;
          }
        } else if (idx >= 0) {
          nextWastage.splice(idx, 1);
          changed = true;
        }
      }
      continue;
    }

    if (inReceivedSection) {
      if (prefixLower.includes('date') && prefixLower.includes('awb')) continue;
      const lines: PurchaseLineItem[] = [];
      for (const [col, varietyId] of colToVariety.entries()) {
        const units = parseAmount(row[col]);
        if (units > 0) lines.push({ varietyId, units, costPerUnit: 0 });
      }
      if (lines.length === 0) continue;

      receivedSeq += 1;
      const nonEmptyPrefix = prefix.filter((p) => p.length > 0 && !/stock received/i.test(p));
      const dateToken = nonEmptyPrefix.find((p) => /\d/.test(p) && (/[./-]/.test(p) || /[a-zA-Z]{3}/.test(p))) || nonEmptyPrefix[0] || '';
      const awbToken = nonEmptyPrefix.find((p) => p !== dateToken) || `STMT-${receivedSeq}`;
      const date = parseFlexibleDateInPeriod(dateToken, year, month);
      const syncId = `sync_purch_stmt_${date}_${slugToken(awbToken)}`;
      const newSig = unitLinesSignature(lines);

      const hasManual = nextPurchases.some(
        (p) =>
          !p.id.startsWith('sync_purch_stmt_') &&
          p.date === date &&
          (p.awbNo.trim().toLowerCase() === awbToken.trim().toLowerCase() ||
            unitLinesSignature(p.lines) === newSig)
      );
      if (hasManual) continue;

      const idx = nextPurchases.findIndex((p) => p.id === syncId);
      const candidate: PurchaseRecord = {
        id: syncId,
        date,
        supplier: 'Sale Statement Sync',
        awbNo: awbToken,
        paymentMode: 'Credit',
        lines,
        notes: `Auto-synced stock received from ${sourceName}`,
      };
      if (idx >= 0) {
        if (unitLinesSignature(nextPurchases[idx].lines) !== newSig) {
          nextPurchases[idx] = candidate;
          purchasesSynced += 1;
          changed = true;
        }
      } else {
        nextPurchases.push(candidate);
        purchasesSynced += 1;
        changed = true;
      }
    }
  }

  if (!changed) {
    return {
      nextState: state,
      stats: {
        ...emptyStats,
        format: 'stock-sheet-csv',
        daysProcessed: 1,
      },
    };
  }

  return {
    nextState: {
      ...state,
      updatedAt: new Date().toISOString(),
      varieties: nextVarieties,
      purchases: nextPurchases,
      wastage: nextWastage,
    },
    stats: {
      ...emptyStats,
      format: 'stock-sheet-csv',
      daysProcessed: 1,
      purchasesSynced,
      wastageSynced,
      openingStockUpdated,
      changed: true,
    },
  };
}

/**
 * Applies a Gulf Cash Ledger CSV, Sales Ledger CSV (auto-routing `111 KARCHI` to
 * Shipments to Karachi), Stock Sheet CSV (Daily Stock or Sale Statement), or Daily
 * Report CSV to the current LedgerState. Fully idempotent for 5-minute auto-sync.
 */
export function mergeCsvIntoLedger(
  state: LedgerState,
  csvText: string,
  sourceName: string
): { nextState: LedgerState; stats: FileSyncStats } {
  const emptyStats: FileSyncStats = {
    sourceName,
    format: 'ignored',
    daysProcessed: 0,
    depositsAdded: 0,
    depositsUpdated: 0,
    salesSynced: 0,
    expensesSynced: 0,
    paymentsSynced: 0,
    karachiShipmentsSynced: 0,
    purchasesSynced: 0,
    wastageSynced: 0,
    openingStockUpdated: 0,
    changed: false,
  };

  if (!csvText || !csvText.trim() || isPlaceholderSampleCsv(csvText)) {
    return { nextState: state, stats: emptyStats };
  }

  const rows = csvText.split(/\r?\n/).map(parseCsvLine);

  if (isGulfCashLedgerCsv(rows)) {
    const parsedDays = parseGulfCashLedgerCsv(csvText, state.config.periodStart);
    const activeDays = parsedDays.filter(
      (d) =>
        d.cashSales > 0 ||
        d.expenses > 0 ||
        d.receivedFromDebtors > 0 ||
        d.cashPurchases > 0 ||
        d.counterCashDeposits.length > 0 ||
        d.bahOnlineTransfers.length > 0 ||
        d.mblOnlineTransfers.length > 0 ||
        d.jazzCashTransfers.length > 0
    );

    if (activeDays.length === 0) {
      return {
        nextState: state,
        stats: { ...emptyStats, format: 'cash-ledger-csv' },
      };
    }

    let nextDeposits = [...state.deposits];
    let nextSales = [...state.sales];
    let nextExpenses = [...state.expenses];
    let nextPayments: PartyPayment[] = [...state.payments];
    let nextVarieties = [...state.varieties];

    let depositsAdded = 0;
    let depositsUpdated = 0;
    let salesSynced = 0;
    let expensesSynced = 0;
    let paymentsSynced = 0;
    let changed = false;

    const ensureSyncSummaryVariety = () => {
      if (!nextVarieties.some((v) => v.id === SYNC_SUMMARY_VARIETY_ID)) {
        nextVarieties = [
          ...nextVarieties,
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

    for (const day of activeDays) {
      const channels: {
        channel: DepositChannel;
        mode: DepositMode;
        tranches: number[];
        prefix: string;
        label: string;
      }[] = [
        {
          channel: 'Counter Cash',
          mode: 'Cash Deposit',
          tranches: day.counterCashDeposits,
          prefix: 'CD',
          label: 'Counter cash deposit',
        },
        {
          channel: 'BAH',
          mode: 'Online Transfer',
          tranches: day.bahOnlineTransfers,
          prefix: 'BAH',
          label: 'Bank Al Habib transfer',
        },
        {
          channel: 'MBL',
          mode: 'Online Transfer',
          tranches: day.mblOnlineTransfers,
          prefix: 'MBL',
          label: 'Meezan Bank tranche',
        },
        {
          channel: 'JazzCash',
          mode: 'Online Transfer',
          tranches: day.jazzCashTransfers,
          prefix: 'JC',
          label: 'JazzCash settlement',
        },
      ];

      for (const ch of channels) {
        if (ch.tranches.length === 0) {
          const hadSync = nextDeposits.some(
            (d) =>
              d.date === day.date &&
              d.channel === ch.channel &&
              d.id.startsWith('sync_dep_')
          );
          if (hadSync) {
            nextDeposits = nextDeposits.filter(
              (d) =>
                !(
                  d.date === day.date &&
                  d.channel === ch.channel &&
                  d.id.startsWith('sync_dep_')
                )
            );
            changed = true;
          }
          continue;
        }
        const res = reconcileChannelTranches(
          nextDeposits,
          day.date,
          ch.channel,
          ch.mode,
          ch.tranches,
          ch.prefix,
          ch.label
        );
        if (res.added > 0 || res.updated > 0 || res.nextDeposits !== nextDeposits) {
          nextDeposits = res.nextDeposits;
          depositsAdded += res.added;
          depositsUpdated += res.updated;
          changed = true;
        }
      }

      const syncSaleId = `sync_sale_${day.date}`;
      const manualSalesForDay = nextSales.filter((s) => s.id !== syncSaleId);
      const manualCashSum = getDayCashSalesTotal(manualSalesForDay, day.date);
      const existingSyncSale = nextSales.find((s) => s.id === syncSaleId);
      const cashDelta = day.cashSales - manualCashSum;

      if (cashDelta > 0) {
        ensureSyncSummaryVariety();
        const mmdd = day.date.slice(5).replace('-', '');
        if (!existingSyncSale || existingSyncSale.paidCash !== cashDelta) {
          const updatedSale: SaleRecord = {
            id: syncSaleId,
            date: day.date,
            billNo: `CSV-${mmdd}`,
            partyId: 'cash_sale',
            mode: 'cash',
            lines: [{ varietyId: SYNC_SUMMARY_VARIETY_ID, units: 1, rate: cashDelta }],
            paidCash: cashDelta,
            discount: 0,
            notes: `Auto-synced from ${sourceName} (itemized bills not in Cash Ledger sheet)`,
          };
          nextSales = [...manualSalesForDay, updatedSale];
          salesSynced += 1;
          changed = true;
        }
      } else if (existingSyncSale) {
        nextSales = manualSalesForDay;
        changed = true;
      }

      const syncExpId = `sync_exp_${day.date}`;
      const manualExpenses = nextExpenses.filter((e) => e.id !== syncExpId);
      const manualExpSum = manualExpenses
        .filter((e) => e.date === day.date)
        .reduce((a, e) => a + e.amount, 0);
      const existingSyncExp = nextExpenses.find((e) => e.id === syncExpId);
      const expDelta = day.expenses - manualExpSum;

      if (expDelta > 0) {
        if (!existingSyncExp || existingSyncExp.amount !== expDelta) {
          const updatedExp: ExpenseEntry = {
            id: syncExpId,
            date: day.date,
            category: 'Synced Expense',
            description: `Auto-synced from ${sourceName}`,
            amount: expDelta,
          };
          nextExpenses = [...manualExpenses, updatedExp];
          expensesSynced += 1;
          changed = true;
        }
      } else if (existingSyncExp) {
        nextExpenses = manualExpenses;
        changed = true;
      }

      const syncPayId = `sync_pay_${day.date}`;
      const manualPayments = nextPayments.filter((p) => p.id !== syncPayId);
      const manualPaySum = manualPayments
        .filter((p) => p.date === day.date)
        .reduce((a, p) => a + p.amount, 0);
      const existingSyncPay = nextPayments.find((p) => p.id === syncPayId);
      const payDelta = day.receivedFromDebtors - manualPaySum;

      if (payDelta > 0) {
        if (!existingSyncPay || existingSyncPay.amount !== payDelta) {
          const updatedPay: PartyPayment = {
            id: syncPayId,
            date: day.date,
            partyId: 'unallocated_sync',
            amount: payDelta,
            discount: 0,
            method: 'Cash',
            reference: `CSV-${day.date.slice(5).replace('-', '')}`,
            notes: `Auto-synced debtor receipt from ${sourceName}`,
          };
          nextPayments = [...manualPayments, updatedPay];
          paymentsSynced += 1;
          changed = true;
        }
      } else if (existingSyncPay) {
        nextPayments = manualPayments;
        changed = true;
      }
    }

    const day1 = parsedDays.find((d) => d.dayIndex === 1 && d.openingBalance !== undefined);
    let nextConfig = state.config;
    if (
      day1?.openingBalance !== undefined &&
      day1.openingBalance > 0 &&
      day1.openingBalance !== state.config.openingCashBalance
    ) {
      nextConfig = { ...state.config, openingCashBalance: day1.openingBalance };
      changed = true;
    }

    if (!changed) {
      return {
        nextState: state,
        stats: {
          ...emptyStats,
          format: 'cash-ledger-csv',
          daysProcessed: activeDays.length,
        },
      };
    }

    return {
      nextState: {
        ...state,
        updatedAt: new Date().toISOString(),
        config: nextConfig,
        varieties: nextVarieties,
        deposits: nextDeposits,
        sales: nextSales,
        expenses: nextExpenses,
        payments: nextPayments,
      },
      stats: {
        ...emptyStats,
        format: 'cash-ledger-csv',
        daysProcessed: activeDays.length,
        depositsAdded,
        depositsUpdated,
        salesSynced,
        expensesSynced,
        paymentsSynced,
        changed: true,
      },
    };
  }

  if (isGulfSalesLedgerCsv(rows)) {
    return mergeGulfSalesLedgerCsv(state, rows, sourceName, emptyStats);
  }

  if (isGulfDailyStockCsv(rows)) {
    return mergeGulfDailyStockCsv(state, rows, sourceName, emptyStats);
  }

  if (isGulfSaleStatementCsv(rows)) {
    return mergeGulfSaleStatementCsv(state, rows, sourceName, emptyStats);
  }

  if (isDailyReportCsv(rows)) {
    const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.length > 0));
    let reportDate = '2026-12-03';
    let activeSection: 'NONE' | 'DEBIT' | 'CASH' | 'STOCK' | 'DEPOSIT' = 'NONE';
    let cashSectionHasSeparateInvoiceCol = false;
    let stockWastageColIndex = 5;

    const newDeposits: DepositEntry[] = [];
    const newSales: SaleRecord[] = [];
    const nextWastage = [...state.wastage];
    const updatedParties = [...state.parties];
    let nextVarieties = [...state.varieties];

    let depositsAdded = 0;
    let cashSalesAdded = 0;
    let debitAdded = 0;
    let wastageAdded = 0;

    const ensureSyncVariety = () => {
      if (!nextVarieties.some((v) => v.id === SYNC_SUMMARY_VARIETY_ID)) {
        nextVarieties = [
          ...nextVarieties,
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

    const findOrCreateParty = (name: string): string => {
      const existing = updatedParties.find(
        (p) => p.type === 'credit' && p.name.toLowerCase() === name.trim().toLowerCase()
      );
      if (existing) return existing.id;
      const maxSr = updatedParties
        .filter((p) => p.type === 'credit')
        .reduce((m, p) => Math.max(m, p.srNo), 100);
      const id = `p_sync_${maxSr + 1}`;
      updatedParties.push({
        id,
        srNo: maxSr + 1,
        name: name.trim(),
        type: 'credit',
        openingBalance: 0,
      });
      return id;
    };

    for (const row of nonEmptyRows) {
      const col1 = (row[0] || '').trim();
      if (!col1 || col1 === 'Section / Item') continue;

      if (col1 === 'REPORT DATE') {
        reportDate = parseReportDateToIsoLocal(row[1] || '');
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
        const amount = parseAmount(row[4]);
        if (amount > 0) {
          const mode: DepositMode = (row[1] || '').toLowerCase().includes('cash deposit')
            ? 'Cash Deposit'
            : 'Online Transfer';
          const ref = (row[2] || '').trim() || `IMP-${reportDate}-${depositsAdded + 1}`;
          const alreadyExists =
            state.deposits.some(
              (d) => d.date === reportDate && d.reference === ref && d.amount === amount
            ) ||
            newDeposits.some(
              (d) => d.date === reportDate && d.reference === ref && d.amount === amount
            );
          if (!alreadyExists) {
            newDeposits.push({
              id: `sync_dr_dep_${reportDate}_${depositsAdded + 1}_${ref.replace(/[^a-zA-Z0-9_-]/g, '')}`,
              date: reportDate,
              channel: mapChannelNameLocal(col1),
              mode,
              reference: ref,
              partyNote: row[3] || `Auto-synced from ${sourceName}`,
              amount,
            });
            depositsAdded++;
          }
        }
      } else if (activeSection === 'CASH') {
        const billNo = cashSectionHasSeparateInvoiceCol
          ? (row[1] || `CSV-${cashSalesAdded + 1}`).replace(/^bill\s*#?/i, '').trim()
          : col1.replace(/^bill\s*#?/i, '').trim() || `CSV-${cashSalesAdded + 1}`;
        if (billNo === '111') continue;
        const itemsText = cashSectionHasSeparateInvoiceCol ? row[2] : row[1];
        const cashSaleAmt = parseAmount(cashSectionHasSeparateInvoiceCol ? row[3] : row[2]);
        const paidAmt = parseAmount(cashSectionHasSeparateInvoiceCol ? row[4] : row[3]);
        if (cashSaleAmt > 0 || paidAmt > 0) {
          const duplicate =
            state.sales.some(
              (s) => s.date === reportDate && s.mode === 'cash' && s.billNo === billNo
            ) ||
            newSales.some(
              (s) => s.date === reportDate && s.mode === 'cash' && s.billNo === billNo
            );
          if (!duplicate) {
            ensureSyncVariety();
            newSales.push({
              id: `sync_dr_sale_${reportDate}_${billNo.replace(/[^a-zA-Z0-9_-]/g, '')}`,
              date: reportDate,
              billNo,
              partyId: 'cash_sale',
              mode: 'cash',
              lines: [
                {
                  varietyId: SYNC_SUMMARY_VARIETY_ID,
                  units: 1,
                  rate: cashSaleAmt || paidAmt,
                },
              ],
              paidCash: paidAmt || cashSaleAmt,
              discount: 0,
              notes: itemsText
                ? `Auto-synced items: ${itemsText}`
                : `Auto-synced from ${sourceName}`,
            });
            cashSalesAdded++;
          }
        }
      } else if (activeSection === 'DEBIT') {
        const billNo = (row[1] || '').trim() || `CSV-DB-${debitAdded + 1}`;
        if (isKarachiName(col1) || billNo === '111') {
          continue;
        }
        const todaySale = parseAmount(row[3]);
        const paidCash = parseAmount(row[4]);
        if (todaySale > 0 || paidCash > 0) {
          const partyId = findOrCreateParty(col1);
          const duplicate =
            state.sales.some(
              (s) => s.date === reportDate && s.billNo === billNo && s.partyId === partyId
            ) ||
            newSales.some(
              (s) => s.date === reportDate && s.billNo === billNo && s.partyId === partyId
            );
          if (!duplicate) {
            ensureSyncVariety();
            newSales.push({
              id: `sync_dr_db_${reportDate}_${partyId}_${billNo.replace(/[^a-zA-Z0-9_-]/g, '')}`,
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
              notes: `Auto-synced Debit Buyer entry from ${sourceName}`,
            });
            debitAdded++;
          }
        }
      } else if (activeSection === 'STOCK') {
        const wasteUnits = parseAmount(row[stockWastageColIndex]);
        if (wasteUnits > 0) {
          const matchedId = matchVarietyId(col1, state.varieties);
          if (matchedId) {
            const existingWaste = nextWastage.some(
              (w) =>
                w.date === reportDate &&
                w.varietyId === matchedId &&
                w.units === wasteUnits
            );
            if (!existingWaste) {
              nextWastage.push({
                id: `sync_dr_waste_${reportDate}_${matchedId}_${wasteUnits}`,
                date: reportDate,
                varietyId: matchedId,
                units: wasteUnits,
                reason: `Auto-synced from ${sourceName}`,
              });
              wastageAdded++;
            }
          }
        }
      }
    }

    const totalAdded = depositsAdded + cashSalesAdded + debitAdded + wastageAdded;
    return {
      nextState:
        totalAdded > 0
          ? {
              ...state,
              updatedAt: new Date().toISOString(),
              varieties: nextVarieties,
              parties: updatedParties,
              sales: [...state.sales, ...newSales],
              deposits: [...state.deposits, ...newDeposits],
              wastage: nextWastage,
            }
          : state,
      stats: {
        ...emptyStats,
        format: 'daily-report-csv',
        daysProcessed: 1,
        depositsAdded,
        salesSynced: cashSalesAdded + debitAdded,
        wastageSynced: wastageAdded,
        changed: totalAdded > 0,
      },
    };
  }

  return { nextState: state, stats: emptyStats };
}
