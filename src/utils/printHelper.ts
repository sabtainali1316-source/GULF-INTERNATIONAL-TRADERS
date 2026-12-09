import {
  DepositChannel,
  KarachiShipment,
  LedgerState,
  PartyComputedBalance,
  PartyType,
  SaleRecord,
  WastageEntry,
} from '../types/ledger';
import {
  computeDailyCashLedger,
  computeMonthlyReport,
  computePartyBalances,
  computeStockReconciliation,
  filterWastageEntries,
  formatDisplayDate,
  formatMonthLabel,
  formatNumber,
  formatPKR,
  getKarachiShipmentEstimatedValue,
  getKarachiShipmentTotalUnits,
  getPurchaseTotalCost,
  getPurchaseTotalUnits,
  getSaleGrossTotal,
  getSaleStemsTotal,
  getServiceVarietyIds,
  getWastageLossValue,
  getWastageUnitCostInfo,
  isWastageClaimAction,
  WastageFilterOptions,
} from './ledgerEngine';
import { BRAND_MARK_SVG_STRING } from '../components/BrandMark';

export interface PrintDocument {
  title: string;
  subtitle: string;
  filename: string;
  html: string;
}

function escapeHtml(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRINT_STYLES = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 11.5px;
    line-height: 1.45;
  }
  .toolbar {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid #e2e8f0;
  }
  .btn {
    background: #047857;
    color: #ffffff;
    border: none;
    border-radius: 6px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-bottom: 2px solid #0f172a;
    padding-bottom: 12px;
    margin-bottom: 16px;
  }
  .header-brand-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .header-logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border: 1px solid #cbd5e1;
    border-radius: 7px;
    background: #f8fafc;
    flex-shrink: 0;
  }
  .brand { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #047857; }
  h1 { margin: 4px 0 0 0; font-size: 19px; color: #0f172a; }
  .meta-right { text-align: right; }
  .meta-label { font-size: 10.5px; color: #64748b; }
  .meta-val { font-size: 13px; font-weight: 700; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 16px;
  }
  .kpi-card {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 8px 10px;
    background: #f8fafc;
  }
  .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
  .kpi-value { margin-top: 3px; font-size: 13.5px; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, monospace; }
  h2 {
    margin: 18px 0 6px 0;
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #334155;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 8px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 5px 7px;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f1f5f9;
    font-weight: 700;
    font-size: 10.5px;
    color: #334155;
  }
  tfoot td {
    background: #f8fafc;
    font-weight: 700;
    border-top: 2px solid #94a3b8;
  }
  .num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; }
  .mono-left { text-align: left; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; }
  .empty { text-align: center; color: #64748b; padding: 12px; }
  .summary-box {
    margin-top: 14px;
    margin-left: auto;
    width: 280px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 10px 12px;
    background: #f8fafc;
  }
  .summary-row {
    display: flex;
    justify-content: space-between;
    padding: 4px 0;
  }
  .summary-row.total {
    border-top: 1px solid #cbd5e1;
    margin-top: 4px;
    padding-top: 8px;
    font-weight: 700;
    font-size: 13px;
  }
  .footer-sign {
    margin-top: 30px;
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: #475569;
    page-break-inside: avoid;
  }
  .sign-line {
    border-top: 1px solid #94a3b8;
    width: 180px;
    padding-top: 4px;
    text-align: center;
  }
  .kpi-sub { margin-top: 2px; font-size: 9.5px; color: #64748b; }
  .split-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 10px; }
  .footer-sign-3 {
    margin-top: 32px;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 24px;
    font-size: 10.5px;
    color: #475569;
    page-break-inside: avoid;
  }
  .footer-sign-3 .sign-line { width: 100%; }
  @media print {
    body { padding: 0; }
    .toolbar { display: none !important; }
    .split-grid { page-break-inside: avoid; }
  }
`;

function wrapPrintableDocument(
  state: LedgerState,
  docTitle: string,
  heading: string,
  metaLabel: string,
  metaValue: string,
  bodyContent: string
): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="header">
    <div class="header-brand-wrap">
      <div class="header-logo">${BRAND_MARK_SVG_STRING}</div>
      <div>
        <div class="brand">${escapeHtml(state.config.companyName)} · ${escapeHtml(state.config.branchName)}</div>
        <h1>${escapeHtml(heading)}</h1>
      </div>
    </div>
    <div class="meta-right">
      <div class="meta-label">${escapeHtml(metaLabel)}</div>
      <div class="meta-val">${escapeHtml(metaValue)}</div>
    </div>
  </div>
  ${bodyContent}
  <div class="footer-sign">
    <div class="sign-line">Prepared By</div>
    <div class="sign-line">Checked &amp; Approved By</div>
  </div>
</body>
</html>`;
}

function channelDisplayName(channel: DepositChannel): string {
  if (channel === 'BAH') return 'Bank Al Habib (BAH)';
  if (channel === 'MBL') return 'Meezan Bank (MBL)';
  return channel;
}

/* ==================== 1. DAILY REPORT ==================== */
export function buildDailyReportHtml(state: LedgerState, reportDate: string): string {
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
    new Set([...dayCreditSales.map((s) => s.partyId), ...dayPayments.map((p) => p.partyId)])
  );

  let debitPrevTotal = 0;
  let debitSaleTotal = 0;
  let debitPaidTotal = 0;
  let debitBalTotal = 0;

  const debitRowsHtml = debitPartyIds
    .map((partyId) => {
      const party = partyMap.get(partyId);
      if (!party) return '';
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

      debitPrevTotal += prevBal;
      debitSaleTotal += todaySale;
      debitPaidTotal += paidCash;
      debitBalTotal += endBal;

      return `<tr>
        <td>${escapeHtml(party.name)}</td>
        <td class="mono-left">${escapeHtml(docNums)}</td>
        <td class="num">${escapeHtml(formatPKR(prevBal))}</td>
        <td class="num">${escapeHtml(formatPKR(todaySale))}</td>
        <td class="num">${escapeHtml(formatPKR(paidCash))}</td>
        <td class="num">${escapeHtml(formatPKR(endBal))}</td>
      </tr>`;
    })
    .join('');

  const dayCashSales = state.sales.filter((s) => s.date === reportDate && s.mode === 'cash');
  let cashGrossSum = 0;
  let cashPaidSum = 0;

  const cashRowsHtml = dayCashSales
    .map((s) => {
      const gross = getSaleGrossTotal(s);
      const paid = s.paidCash > 0 ? s.paidCash : gross - s.discount;
      cashGrossSum += gross;
      cashPaidSum += paid;
      const items = s.lines
        .map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} x${l.units}`)
        .join(' | ');
      return `<tr>
        <td class="mono-left">#${escapeHtml(s.billNo)}</td>
        <td>${escapeHtml(items)}</td>
        <td class="num">${escapeHtml(formatPKR(gross))}</td>
        <td class="num">${escapeHtml(formatPKR(paid))}</td>
      </tr>`;
    })
    .join('');

  const stockRows = computeStockReconciliation(state, reportDate).filter(
    (r) =>
      r.totalAvailable > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  let sAvail = 0;
  let sSold = 0;
  let sKhi = 0;
  let sAfter = 0;
  let sWaste = 0;
  let sFinal = 0;
  const stockRowsHtml = stockRows
    .map((r) => {
      sAvail += r.totalAvailable;
      sSold += r.sold;
      sKhi += r.sentToKarachi;
      sAfter += r.afterSold;
      sWaste += r.wastage;
      sFinal += r.closingBalance;
      return `<tr>
        <td>${escapeHtml(r.variety.name)}</td>
        <td>${escapeHtml(r.variety.shortLabel)}</td>
        <td class="num">${escapeHtml(formatNumber(r.totalAvailable))}</td>
        <td class="num">${escapeHtml(formatNumber(r.sold))}</td>
        <td class="num">${r.sentToKarachi > 0 ? escapeHtml(formatNumber(r.sentToKarachi)) : '—'}</td>
        <td class="num">${escapeHtml(formatNumber(r.afterSold))}</td>
        <td class="num">${escapeHtml(formatNumber(r.wastage))}</td>
        <td class="num">${escapeHtml(formatNumber(r.closingBalance))}</td>
      </tr>`;
    })
    .join('');

  const dayDeposits = state.deposits.filter((d) => d.date === reportDate);
  let depCash = 0;
  let depOnline = 0;
  const depositRowsHtml = dayDeposits
    .map((d) => {
      if (d.mode === 'Cash Deposit') depCash += d.amount;
      else depOnline += d.amount;
      return `<tr>
        <td>${escapeHtml(channelDisplayName(d.channel))}</td>
        <td>${escapeHtml(d.mode)}</td>
        <td class="mono-left">${escapeHtml(d.reference)}</td>
        <td>${escapeHtml(d.partyNote)}</td>
        <td class="num">${escapeHtml(formatPKR(d.amount))}</td>
      </tr>`;
    })
    .join('');

  const body = `
  <h2>1. Debit Buyers (Credit Bills &amp; Recoveries)</h2>
  <table>
    <thead>
      <tr>
        <th>Party Name</th>
        <th>Invoice / Doc #</th>
        <th class="num">Previous Balance</th>
        <th class="num">Today's Sale</th>
        <th class="num">Paid Cash</th>
        <th class="num">Total Balance</th>
      </tr>
    </thead>
    <tbody>
      ${debitRowsHtml || '<tr><td colspan="6" class="empty">No debit buyer activity on this date</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2">DEBIT BUYERS TOTAL</td>
        <td class="num">${escapeHtml(formatPKR(debitPrevTotal))}</td>
        <td class="num">${escapeHtml(formatPKR(debitSaleTotal))}</td>
        <td class="num">${escapeHtml(formatPKR(debitPaidTotal))}</td>
        <td class="num">${escapeHtml(formatPKR(debitBalTotal))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. Cash Buyers</h2>
  <table>
    <thead>
      <tr>
        <th>Bill #</th>
        <th>Items</th>
        <th class="num">Cash Sale</th>
        <th class="num">Paid Cash</th>
      </tr>
    </thead>
    <tbody>
      ${cashRowsHtml || '<tr><td colspan="4" class="empty">No cash buyer sales on this date</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2">TOTAL CASH SALE</td>
        <td class="num">${escapeHtml(formatPKR(cashGrossSum))}</td>
        <td class="num">${escapeHtml(formatPKR(cashPaidSum))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>3. Stock Reconciliation</h2>
  <table>
    <thead>
      <tr>
        <th>Variety</th>
        <th>Category</th>
        <th class="num">Total Stock</th>
        <th class="num">Sold Stock</th>
        <th class="num">Sent to KHI</th>
        <th class="num">After Out</th>
        <th class="num">Wastage</th>
        <th class="num">Final Stock</th>
      </tr>
    </thead>
    <tbody>
      ${stockRowsHtml || '<tr><td colspan="8" class="empty">No stock movement</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2">STOCK TOTAL</td>
        <td class="num">${escapeHtml(formatNumber(sAvail))}</td>
        <td class="num">${escapeHtml(formatNumber(sSold))}</td>
        <td class="num">${escapeHtml(formatNumber(sKhi))}</td>
        <td class="num">${escapeHtml(formatNumber(sAfter))}</td>
        <td class="num">${escapeHtml(formatNumber(sWaste))}</td>
        <td class="num">${escapeHtml(formatNumber(sFinal))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>4. Cash Deposit &amp; Online Transfers</h2>
  <table>
    <thead>
      <tr>
        <th>Channel</th>
        <th>Type</th>
        <th>Reference / Slip #</th>
        <th>Party / Note</th>
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${depositRowsHtml || '<tr><td colspan="5" class="empty">No deposits recorded on this date</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td>TOTAL DEPOSITS &amp; TRANSFERS</td>
        <td class="mono-left">Deposit: ${escapeHtml(formatPKR(depCash))}</td>
        <td class="mono-left">Online: ${escapeHtml(formatPKR(depOnline))}</td>
        <td></td>
        <td class="num">${escapeHtml(formatPKR(depCash + depOnline))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    `Daily Report — ${formatDisplayDate(reportDate)}`,
    'Daily Business & Reconciliation Report',
    'Report Date',
    formatDisplayDate(reportDate),
    body
  );
}

/* ==================== 2. CASH LEDGER & DEPOSITS REPORT ==================== */
export function buildCashLedgerReportHtml(
  state: LedgerState,
  options: { selectedDate: string; selectedChannel: 'ALL' | DepositChannel }
): string {
  const cashRows = computeDailyCashLedger(state);
  const totals = cashRows.reduce(
    (acc, r) => ({
      cashSales: acc.cashSales + r.cashSales,
      expenses: acc.expenses + r.expenses,
      receivedFromDebtors: acc.receivedFromDebtors + r.receivedFromDebtors,
      cashDeposit: acc.cashDeposit + r.cashDeposit,
      bahDeposit: acc.bahDeposit + r.bahDeposit,
      mblDeposit: acc.mblDeposit + r.mblDeposit,
      jazzCashDeposit: acc.jazzCashDeposit + r.jazzCashDeposit,
      cashPurchases: acc.cashPurchases + r.cashPurchases,
    }),
    {
      cashSales: 0,
      expenses: 0,
      receivedFromDebtors: 0,
      cashDeposit: 0,
      bahDeposit: 0,
      mblDeposit: 0,
      jazzCashDeposit: 0,
      cashPurchases: 0,
    }
  );
  const closingCash =
    cashRows.length > 0
      ? cashRows[cashRows.length - 1].closingBalance
      : state.config.openingCashBalance;

  const filteredDeposits = state.deposits
    .filter((d) => (options.selectedDate === 'ALL' ? true : d.date === options.selectedDate))
    .filter((d) =>
      options.selectedChannel === 'ALL' ? true : d.channel === options.selectedChannel
    )
    .slice()
    .sort((a, b) =>
      a.date === b.date ? a.channel.localeCompare(b.channel) : a.date.localeCompare(b.date)
    );

  const filteredDepositSum = filteredDeposits.reduce((s, d) => s + d.amount, 0);

  const filterNote = [
    options.selectedDate === 'ALL' ? 'All Dates' : formatDisplayDate(options.selectedDate),
    options.selectedChannel === 'ALL'
      ? 'All Channels'
      : channelDisplayName(options.selectedChannel),
  ].join(' · ');

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Opening Cash</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(state.config.openingCashBalance))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Cash In</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.cashSales + totals.receivedFromDebtors))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Deposits</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.cashDeposit))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Closing Cash In Hand</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(closingCash))}</div>
    </div>
  </div>

  <h2>1. Daily Cash Ledger</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th class="num">Opening</th>
        <th class="num">+ Cash Sales</th>
        <th class="num">+ Debtor Recv</th>
        <th class="num">- Expenses</th>
        <th class="num">- BAH</th>
        <th class="num">- MBL</th>
        <th class="num">- JazzCash</th>
        <th class="num">- Total Dep.</th>
        <th class="num">- Cash Purch.</th>
        <th class="num">Closing</th>
      </tr>
    </thead>
    <tbody>
      ${cashRows
        .map(
          (r) => `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(r.date))}</td>
        <td class="num">${escapeHtml(formatPKR(r.openingBalance))}</td>
        <td class="num">${r.cashSales > 0 ? escapeHtml(formatPKR(r.cashSales)) : '—'}</td>
        <td class="num">${r.receivedFromDebtors > 0 ? escapeHtml(formatPKR(r.receivedFromDebtors)) : '—'}</td>
        <td class="num">${r.expenses > 0 ? escapeHtml(formatPKR(r.expenses)) : '—'}</td>
        <td class="num">${r.bahDeposit > 0 ? escapeHtml(formatPKR(r.bahDeposit)) : '—'}</td>
        <td class="num">${r.mblDeposit > 0 ? escapeHtml(formatPKR(r.mblDeposit)) : '—'}</td>
        <td class="num">${r.jazzCashDeposit > 0 ? escapeHtml(formatPKR(r.jazzCashDeposit)) : '—'}</td>
        <td class="num">${r.cashDeposit > 0 ? escapeHtml(formatPKR(r.cashDeposit)) : '—'}</td>
        <td class="num">${r.cashPurchases > 0 ? escapeHtml(formatPKR(r.cashPurchases)) : '—'}</td>
        <td class="num">${escapeHtml(formatPKR(r.closingBalance))}</td>
      </tr>`
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>Period Totals</td>
        <td class="num">${escapeHtml(formatPKR(state.config.openingCashBalance))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.cashSales))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.receivedFromDebtors))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.expenses))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.bahDeposit))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.mblDeposit))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.jazzCashDeposit))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.cashDeposit))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.cashPurchases))}</td>
        <td class="num">${escapeHtml(formatPKR(closingCash))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. Bank Deposits &amp; Online Transfer Tranches (${escapeHtml(filterNote)})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Channel</th>
        <th>Mode</th>
        <th>Reference / Slip #</th>
        <th>Party / Note</th>
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${
        filteredDeposits.length > 0
          ? filteredDeposits
              .map(
                (d) => `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(d.date))}</td>
        <td>${escapeHtml(channelDisplayName(d.channel))}</td>
        <td>${escapeHtml(d.mode)}</td>
        <td class="mono-left">${escapeHtml(d.reference)}</td>
        <td>${escapeHtml(d.partyNote)}</td>
        <td class="num">${escapeHtml(formatPKR(d.amount))}</td>
      </tr>`
              )
              .join('')
          : '<tr><td colspan="6" class="empty">No deposit entries match this filter</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="5">TOTAL DEPOSITS (${filteredDeposits.length} slips)</td>
        <td class="num">${escapeHtml(formatPKR(filteredDepositSum))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    'Cash Ledger & Deposits Report',
    'Cash Ledger & Bank Deposits Report',
    'Period',
    `${formatDisplayDate(state.config.periodStart)} – ${formatDisplayDate(state.config.periodEnd)}`,
    body
  );
}

/* ==================== 3. SALES & BILLING REGISTER REPORT ==================== */
export function buildSalesRegisterReportHtml(
  state: LedgerState,
  options: { dateFilter: string; modeFilter: 'ALL' | PartyType; searchQuery: string }
): string {
  const partyMap = new Map(state.parties.map((p) => [p.id, p]));
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const serviceIds = getServiceVarietyIds(state.varieties);

  const filteredSales = state.sales
    .filter((s) => (options.dateFilter === 'ALL' ? true : s.date === options.dateFilter))
    .filter((s) => (options.modeFilter === 'ALL' ? true : s.mode === options.modeFilter))
    .filter((s) => {
      if (!options.searchQuery.trim()) return true;
      const q = options.searchQuery.toLowerCase();
      const party = s.mode === 'credit' ? partyMap.get(s.partyId) : undefined;
      return (
        s.billNo.toLowerCase().includes(q) ||
        (party?.name.toLowerCase().includes(q) ?? false) ||
        (party ? String(party.srNo).includes(q) : false)
      );
    })
    .slice()
    .sort((a, b) =>
      a.date === b.date ? a.billNo.localeCompare(b.billNo) : a.date.localeCompare(b.date)
    );

  const totals = filteredSales.reduce(
    (acc, s) => {
      const gross = getSaleGrossTotal(s);
      const stems = getSaleStemsTotal(s, serviceIds);
      return {
        gross: acc.gross + gross,
        paidCash: acc.paidCash + s.paidCash,
        stems: acc.stems + stems,
        cashGross: acc.cashGross + (s.mode === 'cash' ? gross : 0),
        creditGross: acc.creditGross + (s.mode === 'credit' ? gross : 0),
      };
    },
    { gross: 0, paidCash: 0, stems: 0, cashGross: 0, creditGross: 0 }
  );

  const filteredPayments =
    options.modeFilter === 'cash'
      ? []
      : state.payments
          .filter((p) => (options.dateFilter === 'ALL' ? true : p.date === options.dateFilter))
          .filter((p) => {
            if (!options.searchQuery.trim()) return true;
            const q = options.searchQuery.toLowerCase();
            const party = partyMap.get(p.partyId);
            return (
              (party?.name.toLowerCase().includes(q) ?? false) ||
              (party ? String(party.srNo).includes(q) : false) ||
              (p.reference?.toLowerCase().includes(q) ?? false) ||
              (p.notes?.toLowerCase().includes(q) ?? false)
            );
          })
          .slice()
          .sort((a, b) => a.date.localeCompare(b.date));

  const debtorCashTotal = filteredPayments.reduce((s, p) => s + p.amount, 0);
  const debtorDiscountTotal = filteredPayments.reduce((s, p) => s + p.discount, 0);

  const filterLabel = [
    options.dateFilter === 'ALL' ? 'All Dates' : formatDisplayDate(options.dateFilter),
    options.modeFilter === 'ALL'
      ? 'Cash & Credit'
      : options.modeFilter === 'cash'
        ? 'Cash Buyers Only'
        : 'Debit / Credit Parties Only',
    options.searchQuery.trim() ? `Query: "${options.searchQuery.trim()}"` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Invoices · Stems</div>
      <div class="kpi-value">${escapeHtml(formatNumber(filteredSales.length))} · ${escapeHtml(formatNumber(totals.stems))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Gross Sales</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.gross))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Cash Paid on Bills</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.paidCash))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Cash from Debtors</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(debtorCashTotal))}</div>
    </div>
  </div>

  <h2>Sales Register (${escapeHtml(filterLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Bill #</th>
        <th>Party / Mode</th>
        <th>Items Breakdown</th>
        <th class="num">Stems</th>
        <th class="num">Bill Total</th>
        <th class="num">Paid Cash</th>
      </tr>
    </thead>
    <tbody>
      ${
        filteredSales.length > 0
          ? filteredSales
              .map((sale) => {
                const party = sale.mode === 'credit' ? partyMap.get(sale.partyId) : undefined;
                const partyLabel =
                  sale.mode === 'cash'
                    ? 'Cash Sale'
                    : party
                      ? `${party.name} (Sr #${party.srNo})`
                      : sale.partyId;
                const gross = getSaleGrossTotal(sale);
                const stems = getSaleStemsTotal(sale, serviceIds);
                const items = sale.lines
                  .map(
                    (l) =>
                      `${varietyMap.get(l.varietyId)?.name || l.varietyId} (${l.units} × ${l.rate})`
                  )
                  .join(' · ');
                return `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(sale.date))}</td>
        <td class="mono-left">#${escapeHtml(sale.billNo)}</td>
        <td>${escapeHtml(partyLabel)}</td>
        <td>${escapeHtml(items)}</td>
        <td class="num">${escapeHtml(formatNumber(stems))}</td>
        <td class="num">${escapeHtml(formatPKR(gross))}</td>
        <td class="num">${sale.paidCash > 0 ? escapeHtml(formatPKR(sale.paidCash)) : '—'}</td>
      </tr>`;
              })
              .join('')
          : '<tr><td colspan="7" class="empty">No sale bills match this filter</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="4">TOTAL (${filteredSales.length} bills · Cash ${escapeHtml(formatPKR(totals.cashGross))} · Credit ${escapeHtml(formatPKR(totals.creditGross))})</td>
        <td class="num">${escapeHtml(formatNumber(totals.stems))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.gross))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.paidCash))}</td>
      </tr>
    </tfoot>
  </table>
  ${
    options.modeFilter !== 'cash'
      ? `
  <h2>Cash Received from Debtors (${filteredPayments.length} receipt${filteredPayments.length === 1 ? '' : 's'})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Debtor / Party</th>
        <th>Method</th>
        <th>Reference</th>
        <th>Notes</th>
        <th class="num">Discount</th>
        <th class="num">Received (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${
        filteredPayments.length > 0
          ? filteredPayments
              .map((pay) => {
                const party = partyMap.get(pay.partyId);
                const label =
                  pay.partyId === 'unallocated_sync'
                    ? 'Unallocated Debtor Receipt (CSV Sync)'
                    : party
                      ? `${party.name} (Sr #${party.srNo})`
                      : pay.partyId;
                return `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(pay.date))}</td>
        <td>${escapeHtml(label)}</td>
        <td>${escapeHtml(pay.method)}</td>
        <td class="mono-left">${escapeHtml(pay.reference || '—')}</td>
        <td>${escapeHtml(pay.notes || '—')}</td>
        <td class="num">${pay.discount > 0 ? escapeHtml(formatPKR(pay.discount)) : '—'}</td>
        <td class="num">${escapeHtml(formatPKR(pay.amount))}</td>
      </tr>`;
              })
              .join('')
          : '<tr><td colspan="7" class="empty">No debtor receipts match this filter</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="5">TOTAL RECEIVED FROM DEBTORS (${filteredPayments.length})</td>
        <td class="num">${debtorDiscountTotal > 0 ? escapeHtml(formatPKR(debtorDiscountTotal)) : '—'}</td>
        <td class="num">${escapeHtml(formatPKR(debtorCashTotal))}</td>
      </tr>
    </tfoot>
  </table>`
      : ''
  }`;

  return wrapPrintableDocument(
    state,
    'Sales & Billing Register Report',
    'Sales & Billing Register Report',
    'Filter',
    filterLabel,
    body
  );
}

/* ==================== 4. PARTIES & DEBTORS REPORT ==================== */
export function buildPartiesReportHtml(
  state: LedgerState,
  options: { filterMode: 'ALL' | 'WITH_BALANCE'; searchQuery: string }
): string {
  const computed = computePartyBalances(state);
  const filtered = computed.filter((item) => {
    if (options.filterMode === 'WITH_BALANCE' && item.closingBalance <= 0) return false;
    if (options.searchQuery.trim()) {
      const q = options.searchQuery.toLowerCase();
      return (
        item.party.name.toLowerCase().includes(q) ||
        String(item.party.srNo).includes(q) ||
        (item.party.city?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const totals = filtered.reduce(
    (acc, p) => ({
      opening: acc.opening + p.party.openingBalance,
      sales: acc.sales + p.totalSales,
      received: acc.received + p.paidAtSale + p.debtorReceipts,
      discounts: acc.discounts + p.totalDiscounts,
      closing: acc.closing + p.closingBalance,
    }),
    { opening: 0, sales: 0, received: 0, discounts: 0, closing: 0 }
  );

  const filterLabel =
    options.filterMode === 'WITH_BALANCE' ? 'Outstanding Balances Only' : 'All Credit Parties';

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Opening Receivables</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.opening))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Credit Sales</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.sales))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Recovered</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.received))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Closing Receivables</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totals.closing))}</div>
    </div>
  </div>

  <h2>Credit Party Balances (${escapeHtml(filterLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Sr #</th>
        <th>Party Name</th>
        <th>City</th>
        <th class="num">Opening Bal</th>
        <th class="num">Total Sales</th>
        <th class="num">Received Cash</th>
        <th class="num">Discount</th>
        <th class="num">Closing Bal</th>
      </tr>
    </thead>
    <tbody>
      ${
        filtered.length > 0
          ? filtered
              .map(
                (r) => `<tr>
        <td class="mono-left">${escapeHtml(r.party.srNo)}</td>
        <td>${escapeHtml(r.party.name)}</td>
        <td>${escapeHtml(r.party.city || '—')}</td>
        <td class="num">${r.party.openingBalance > 0 ? escapeHtml(formatPKR(r.party.openingBalance)) : '—'}</td>
        <td class="num">${r.totalSales > 0 ? escapeHtml(formatPKR(r.totalSales)) : '—'}</td>
        <td class="num">${r.paidAtSale + r.debtorReceipts > 0 ? escapeHtml(formatPKR(r.paidAtSale + r.debtorReceipts)) : '—'}</td>
        <td class="num">${r.totalDiscounts > 0 ? escapeHtml(formatPKR(r.totalDiscounts)) : '—'}</td>
        <td class="num">${escapeHtml(formatPKR(r.closingBalance))}</td>
      </tr>`
              )
              .join('')
          : '<tr><td colspan="8" class="empty">No credit parties match this filter</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL (${filtered.length} credit parties)</td>
        <td class="num">${escapeHtml(formatPKR(totals.opening))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.sales))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.received))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.discounts))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.closing))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    'Parties & Receivables Report',
    'Credit Party Balances & Receivables Report',
    'View',
    filterLabel,
    body
  );
}

/* ==================== 4B. INDIVIDUAL PARTY STATEMENT ==================== */
export function buildPartyStatementHtml(
  state: LedgerState,
  partyObj: PartyComputedBalance
): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const pSales = state.sales
    .filter((s) => s.partyId === partyObj.party.id)
    .map((s) => ({
      date: s.date,
      ref: `Bill #${s.billNo}`,
      detail: s.lines
        .map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} ×${l.units} @ ${l.rate}`)
        .join(', '),
      debit: getSaleGrossTotal(s),
      credit: s.paidCash + s.discount,
    }));

  const pPays = state.payments
    .filter((p) => p.partyId === partyObj.party.id)
    .map((p) => ({
      date: p.date,
      ref: p.method + (p.reference ? ` · ${p.reference}` : ''),
      detail: p.notes || 'Debtor receipt',
      debit: 0,
      credit: p.amount + p.discount,
    }));

  const merged = [...pSales, ...pPays].sort((a, b) => a.date.localeCompare(b.date));
  let running = partyObj.party.openingBalance;
  const rowsHtml = merged
    .map((entry) => {
      running = running + entry.debit - entry.credit;
      return `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(entry.date))}</td>
        <td class="mono-left">${escapeHtml(entry.ref)}</td>
        <td>${escapeHtml(entry.detail)}</td>
        <td class="num">${entry.debit > 0 ? escapeHtml(formatPKR(entry.debit)) : '—'}</td>
        <td class="num">${entry.credit > 0 ? escapeHtml(formatPKR(entry.credit)) : '—'}</td>
        <td class="num">${escapeHtml(formatPKR(running))}</td>
      </tr>`;
    })
    .join('');

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Opening Balance</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(partyObj.party.openingBalance))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Period Sales</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(partyObj.totalSales))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Receipts &amp; Disc.</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(partyObj.paidAtSale + partyObj.debtorReceipts + partyObj.totalDiscounts))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Closing Balance</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(partyObj.closingBalance))}</div>
    </div>
  </div>

  <h2>Ledger Statement — ${escapeHtml(partyObj.party.name)} (Sr #${escapeHtml(partyObj.party.srNo)})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Ref / Mode</th>
        <th>Details</th>
        <th class="num">Debit (+)</th>
        <th class="num">Credit (-)</th>
        <th class="num">Running Bal</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapeHtml(formatDisplayDate(state.config.periodStart))}</td>
        <td class="mono-left">Opening</td>
        <td>Balance brought forward</td>
        <td class="num">—</td>
        <td class="num">—</td>
        <td class="num">${escapeHtml(formatPKR(partyObj.party.openingBalance))}</td>
      </tr>
      ${rowsHtml || '<tr><td colspan="6" class="empty">No transactions recorded in this period</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">CLOSING BALANCE</td>
        <td class="num">${escapeHtml(formatPKR(partyObj.totalSales))}</td>
        <td class="num">${escapeHtml(formatPKR(partyObj.paidAtSale + partyObj.debtorReceipts + partyObj.totalDiscounts))}</td>
        <td class="num">${escapeHtml(formatPKR(partyObj.closingBalance))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    `Party Statement — ${partyObj.party.name}`,
    `Party Ledger Statement: ${partyObj.party.name}`,
    `Sr #${partyObj.party.srNo}${partyObj.party.city ? ` · ${partyObj.party.city}` : ''}`,
    `Balance: PKR ${formatPKR(partyObj.closingBalance)}`,
    body
  );
}

/* ==================== 5. STOCK & PURCHASES REPORT ==================== */
export function buildStockPurchasesReportHtml(
  state: LedgerState,
  options: { dateFilter: string }
): string {
  const stockRows = computeStockReconciliation(
    state,
    options.dateFilter === 'ALL' ? undefined : options.dateFilter
  );
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const serviceIds = new Set(state.varieties.filter((v) => v.isService).map((v) => v.id));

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

  const scopeLabel =
    options.dateFilter === 'ALL'
      ? 'Cumulative Period (All Dates)'
      : `Single Day: ${formatDisplayDate(options.dateFilter)}`;

  const purchasesSorted = state.purchases
    .filter((p) => (options.dateFilter === 'ALL' ? true : p.date === options.dateFilter))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const wastageSorted = state.wastage
    .filter((w) => (options.dateFilter === 'ALL' ? true : w.date === options.dateFilter))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Opening + Purchased</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totals.totalAvailable))} stems</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Stems Sold${totals.sentToKarachi > 0 ? ' · Sent KHI' : ''}</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totals.sold))}${totals.sentToKarachi > 0 ? ` · ${escapeHtml(formatNumber(totals.sentToKarachi))}` : ' stems'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Wastage</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totals.wastage))} stems</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Closing Stock</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totals.closingBalance))} stems</div>
    </div>
  </div>

  <h2>1. Flower Stock Reconciliation (${escapeHtml(scopeLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Variety</th>
        <th class="num">Opening</th>
        <th class="num">+ Purchased</th>
        <th class="num">Total Stock</th>
        <th class="num">- Sold</th>
        <th class="num">- Sent KHI</th>
        <th class="num">After Out</th>
        <th class="num">- Wastage</th>
        <th class="num">Closing Bal</th>
        <th class="num">Sales Value</th>
      </tr>
    </thead>
    <tbody>
      ${stockRows
        .map(
          (r) => `<tr>
        <td>${escapeHtml(r.variety.name)} <span style="color:#64748b;font-size:10px">(${escapeHtml(r.variety.shortLabel)})</span></td>
        <td class="num">${escapeHtml(formatNumber(r.opening))}</td>
        <td class="num">${r.purchased > 0 ? escapeHtml(formatNumber(r.purchased)) : '—'}</td>
        <td class="num">${escapeHtml(formatNumber(r.totalAvailable))}</td>
        <td class="num">${r.sold > 0 ? escapeHtml(formatNumber(r.sold)) : '—'}</td>
        <td class="num">${r.sentToKarachi > 0 ? escapeHtml(formatNumber(r.sentToKarachi)) : '—'}</td>
        <td class="num">${escapeHtml(formatNumber(r.afterSold))}</td>
        <td class="num">${r.wastage > 0 ? escapeHtml(formatNumber(r.wastage)) : '—'}</td>
        <td class="num">${escapeHtml(formatNumber(r.closingBalance))}</td>
        <td class="num">${r.salesRevenue > 0 ? escapeHtml(formatPKR(r.salesRevenue)) : '—'}</td>
      </tr>`
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>TOTAL STEMS</td>
        <td class="num">${escapeHtml(formatNumber(totals.opening))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.purchased))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.totalAvailable))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.sold))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.sentToKarachi))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.afterSold))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.wastage))}</td>
        <td class="num">${escapeHtml(formatNumber(totals.closingBalance))}</td>
        <td class="num">${escapeHtml(formatPKR(totals.salesRevenue))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. Incoming AWB Purchases (${purchasesSorted.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Supplier</th>
        <th>AWB #</th>
        <th>Payment</th>
        <th>Varieties Received</th>
        <th class="num">Stems</th>
        <th class="num">Total Cost</th>
      </tr>
    </thead>
    <tbody>
      ${
        purchasesSorted.length > 0
          ? purchasesSorted
              .map(
                (p) => `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(p.date))}</td>
        <td>${escapeHtml(p.supplier)}</td>
        <td class="mono-left">${escapeHtml(p.awbNo || '—')}</td>
        <td>${escapeHtml(p.paymentMode)}</td>
        <td>${escapeHtml(p.lines.map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} (${formatNumber(l.units)})`).join(' · '))}</td>
        <td class="num">${escapeHtml(formatNumber(getPurchaseTotalUnits(p, serviceIds)))}</td>
        <td class="num">${escapeHtml(formatPKR(getPurchaseTotalCost(p)))}</td>
      </tr>`
              )
              .join('')
          : '<tr><td colspan="7" class="empty">No AWB purchases recorded for this selection</td></tr>'
      }
    </tbody>
  </table>

  <h2>3. Damaged &amp; Wastage Log (${wastageSorted.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Variety / Color</th>
        <th>Category / Stage</th>
        <th>Supplier / AWB</th>
        <th>Action</th>
        <th class="num">Stems Lost</th>
        <th class="num">Est. Loss (PKR)</th>
        <th>Reason / Notes</th>
      </tr>
    </thead>
    <tbody>
      ${
        wastageSorted.length > 0
          ? wastageSorted
              .map((w) => {
                const vName = varietyMap.get(w.varietyId)?.name || w.varietyId;
                const { rate, isEstimated } = getWastageUnitCostInfo(w, varietyMap);
                const lossVal = getWastageLossValue(w, varietyMap);
                const noteLine = w.notes
                  ? `<div style="color:#475569;font-size:10px;margin-top:2px">${escapeHtml(w.notes)}</div>`
                  : '';
                const byLine = w.reportedBy
                  ? `<div style="color:#64748b;font-size:9.5px">By: ${escapeHtml(w.reportedBy)}</div>`
                  : '';
                return `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(w.date))}</td>
        <td><strong>${escapeHtml(vName)}</strong>${
          w.color
            ? `<div style="color:#475569;font-size:10px">${escapeHtml(w.color)}</div>`
            : ''
        }</td>
        <td>${escapeHtml(w.category || 'Other')}${
          w.stage
            ? `<div style="color:#64748b;font-size:10px">${escapeHtml(w.stage)}</div>`
            : ''
        }</td>
        <td>${escapeHtml(w.supplierOrAwb || '—')}</td>
        <td>${escapeHtml(w.actionTaken || 'Discarded')}${byLine}</td>
        <td class="num">${escapeHtml(formatNumber(w.units))}</td>
        <td class="num">${escapeHtml(formatPKR(lossVal))}<div style="color:#64748b;font-size:9.5px">${isEstimated ? 'Est. ' : ''}@${escapeHtml(formatPKR(rate))}</div></td>
        <td>${escapeHtml(w.reason)}${noteLine}</td>
      </tr>`;
              })
              .join('')
          : '<tr><td colspan="8" class="empty">No wastage recorded for this selection</td></tr>'
      }
    </tbody>
    ${
      wastageSorted.length > 0
        ? `<tfoot>
      <tr>
        <td colspan="5">TOTAL WASTAGE (${wastageSorted.length} ${wastageSorted.length === 1 ? 'entry' : 'entries'})</td>
        <td class="num">${escapeHtml(
          formatNumber(wastageSorted.reduce((s, w) => s + w.units, 0))
        )}</td>
        <td class="num">${escapeHtml(
          formatPKR(wastageSorted.reduce((s, w) => s + getWastageLossValue(w, varietyMap), 0))
        )}</td>
        <td></td>
      </tr>
    </tfoot>`
        : ''
    }
  </table>`;

  return wrapPrintableDocument(
    state,
    'Stock & Purchases Report',
    'Flower Stock Reconciliation & Purchases Report',
    'Scope',
    scopeLabel,
    body
  );
}

/* ==================== 5B. STANDALONE WASTAGE & DAMAGE LOG REPORT ==================== */
export function buildWastageLogReportHtml(
  state: LedgerState,
  options: WastageFilterOptions = {}
): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const dateFilter = options.dateFilter && options.dateFilter !== 'ALL' ? options.dateFilter : 'ALL';
  const filtered = filterWastageEntries(state.wastage, varietyMap, options);

  const stockRows = computeStockReconciliation(
    state,
    dateFilter === 'ALL' ? undefined : dateFilter
  );
  const totalAvailableStock = stockRows.reduce((acc, r) => acc + Math.max(0, r.totalAvailable), 0);

  const totalStems = filtered.reduce((acc, w) => acc + w.units, 0);
  const totalLoss = filtered.reduce((acc, w) => acc + getWastageLossValue(w, varietyMap), 0);
  const claimRows = filtered.filter((w) => isWastageClaimAction(w.actionTaken));
  const claimStems = claimRows.reduce((acc, w) => acc + w.units, 0);
  const claimLoss = claimRows.reduce((acc, w) => acc + getWastageLossValue(w, varietyMap), 0);
  const pctOfStock =
    totalAvailableStock > 0 ? ((totalStems / totalAvailableStock) * 100).toFixed(2) : '0.00';

  const byVarietyMap = new Map<
    string,
    { label: string; count: number; stems: number; loss: number }
  >();
  const byCategoryMap = new Map<
    string,
    { label: string; count: number; stems: number; loss: number }
  >();

  for (const w of filtered) {
    const vLabel = varietyMap.get(w.varietyId)?.name || w.varietyId;
    const loss = getWastageLossValue(w, varietyMap);
    const prevV = byVarietyMap.get(w.varietyId) || { label: vLabel, count: 0, stems: 0, loss: 0 };
    prevV.count += 1;
    prevV.stems += w.units;
    prevV.loss += loss;
    byVarietyMap.set(w.varietyId, prevV);

    const catLabel = w.category || 'Other';
    const prevC = byCategoryMap.get(catLabel) || { label: catLabel, count: 0, stems: 0, loss: 0 };
    prevC.count += 1;
    prevC.stems += w.units;
    prevC.loss += loss;
    byCategoryMap.set(catLabel, prevC);
  }

  const byVariety = Array.from(byVarietyMap.values()).sort((a, b) => b.stems - a.stems);
  const byCategory = Array.from(byCategoryMap.values()).sort((a, b) => b.stems - a.stems);

  const activeFilters: string[] = [];
  if (dateFilter !== 'ALL') activeFilters.push(`Date: ${formatDisplayDate(dateFilter)}`);
  if (options.varietyFilter && options.varietyFilter !== 'ALL') {
    activeFilters.push(
      `Variety: ${varietyMap.get(options.varietyFilter)?.name || options.varietyFilter}`
    );
  }
  if (options.categoryFilter && options.categoryFilter !== 'ALL') {
    activeFilters.push(`Category: ${options.categoryFilter}`);
  }
  if (options.stageFilter && options.stageFilter !== 'ALL') {
    activeFilters.push(`Stage: ${options.stageFilter}`);
  }
  if (options.actionFilter && options.actionFilter !== 'ALL') {
    activeFilters.push(`Action: ${options.actionFilter}`);
  }
  if (options.searchQuery?.trim()) {
    activeFilters.push(`Search: "${options.searchQuery.trim()}"`);
  }

  const scopeLabel =
    dateFilter === 'ALL' ? 'Cumulative (All Dates)' : formatDisplayDate(dateFilter);
  const printedOn = new Date().toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const filterBarHtml =
    activeFilters.length > 0
      ? `<div style="margin:-8px 0 12px 0;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;font-size:10.5px;color:#334155;">
          <strong>Active Filters:</strong> ${escapeHtml(activeFilters.join(' · '))}
        </div>`
      : '';

  const varietyRowsHtml =
    byVariety.length > 0
      ? byVariety
          .map((row) => {
            const share = totalStems > 0 ? ((row.stems / totalStems) * 100).toFixed(1) : '0.0';
            return `<tr>
              <td>${escapeHtml(row.label)}</td>
              <td class="num">${escapeHtml(formatNumber(row.count))}</td>
              <td class="num">${escapeHtml(formatNumber(row.stems))}</td>
              <td class="num">${escapeHtml(share)}%</td>
              <td class="num">${escapeHtml(formatPKR(row.loss))}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="5" class="empty">No entries</td></tr>';

  const categoryRowsHtml =
    byCategory.length > 0
      ? byCategory
          .map((row) => {
            const share = totalStems > 0 ? ((row.stems / totalStems) * 100).toFixed(1) : '0.0';
            return `<tr>
              <td>${escapeHtml(row.label)}</td>
              <td class="num">${escapeHtml(formatNumber(row.count))}</td>
              <td class="num">${escapeHtml(formatNumber(row.stems))}</td>
              <td class="num">${escapeHtml(share)}%</td>
              <td class="num">${escapeHtml(formatPKR(row.loss))}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="5" class="empty">No entries</td></tr>';

  const registerRowsHtml =
    filtered.length > 0
      ? filtered
          .map((w, idx) => {
            const vName = varietyMap.get(w.varietyId)?.name || w.varietyId;
            const { rate, isEstimated } = getWastageUnitCostInfo(w, varietyMap);
            const lossVal = getWastageLossValue(w, varietyMap);
            return `<tr>
              <td class="num" style="color:#64748b">${idx + 1}</td>
              <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(w.date))}</td>
              <td><strong>${escapeHtml(vName)}</strong>${
                w.color
                  ? `<div style="color:#475569;font-size:10px">${escapeHtml(w.color)}</div>`
                  : ''
              }</td>
              <td>${escapeHtml(w.category || 'Other')}<div style="color:#64748b;font-size:9.5px">${escapeHtml(w.stage || 'Chiller Storage')}</div></td>
              <td>${escapeHtml(w.supplierOrAwb || '—')}</td>
              <td class="num"><strong>${escapeHtml(formatNumber(w.units))}</strong></td>
              <td class="num">${escapeHtml(formatPKR(rate))}${
                isEstimated ? '<div style="color:#64748b;font-size:9px">Est.</div>' : ''
              }</td>
              <td class="num">${escapeHtml(formatPKR(lossVal))}</td>
              <td>${escapeHtml(w.actionTaken || 'Discarded')}${
                w.reportedBy
                  ? `<div style="color:#64748b;font-size:9.5px">By: ${escapeHtml(w.reportedBy)}</div>`
                  : ''
              }</td>
              <td>${escapeHtml(w.reason)}${
                w.notes
                  ? `<div style="color:#475569;font-size:9.5px;margin-top:2px">${escapeHtml(w.notes)}</div>`
                  : ''
              }</td>
              <td style="text-align:center;font-size:10px">${w.proof ? 'Yes' : '—'}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="11" class="empty">No wastage entries match this selection</td></tr>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Wastage &amp; Damage Log Report</title>
  <style>${PRINT_STYLES}
    .split-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 10px; }
    @media print { .split-grid { page-break-inside: avoid; } }
    .kpi-sub { margin-top: 2px; font-size: 9.5px; color: #64748b; }
    .footer-sign-3 { margin-top: 32px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; font-size: 10.5px; color: #475569; page-break-inside: avoid; }
    .footer-sign-3 .sign-line { width: 100%; }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(state.config.companyName)} · ${escapeHtml(state.config.branchName)}</div>
      <h1>Flower Wastage &amp; Damage Log Report</h1>
    </div>
    <div class="meta-right">
      <div class="meta-label">Scope · Printed ${escapeHtml(printedOn)}</div>
      <div class="meta-val">${escapeHtml(scopeLabel)}</div>
    </div>
  </div>
  ${filterBarHtml}
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Total Stems Lost</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totalStems))} stems</div>
      <div class="kpi-sub">${escapeHtml(pctOfStock)}% of ${escapeHtml(formatNumber(totalAvailableStock))} total stock</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Entries Logged</div>
      <div class="kpi-value">${escapeHtml(formatNumber(filtered.length))}</div>
      <div class="kpi-sub">${escapeHtml(formatNumber(filtered.filter((w) => Boolean(w.proof)).length))} with photo proof</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Est. Loss Value</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totalLoss))}</div>
      <div class="kpi-sub">At recorded or default rate</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Supplier Claims</div>
      <div class="kpi-value">${escapeHtml(formatNumber(claimStems))} stems</div>
      <div class="kpi-sub">PKR ${escapeHtml(formatPKR(claimLoss))} (${escapeHtml(formatNumber(claimRows.length))} ${claimRows.length === 1 ? 'case' : 'cases'})</div>
    </div>
  </div>

  <div class="split-grid">
    <div>
      <h2>1. Breakdown by Variety</h2>
      <table>
        <thead>
          <tr>
            <th>Variety</th>
            <th class="num">Entries</th>
            <th class="num">Stems</th>
            <th class="num">Share</th>
            <th class="num">Loss (PKR)</th>
          </tr>
        </thead>
        <tbody>${varietyRowsHtml}</tbody>
      </table>
    </div>
    <div>
      <h2>2. Breakdown by Damage Category</h2>
      <table>
        <thead>
          <tr>
            <th>Category</th>
            <th class="num">Entries</th>
            <th class="num">Stems</th>
            <th class="num">Share</th>
            <th class="num">Loss (PKR)</th>
          </tr>
        </thead>
        <tbody>${categoryRowsHtml}</tbody>
      </table>
    </div>
  </div>

  <h2>3. Detailed Wastage &amp; Damage Register (${filtered.length})</h2>
  <table style="font-size:10.5px;">
    <thead>
      <tr>
        <th class="num">#</th>
        <th>Date</th>
        <th>Variety / Color</th>
        <th>Category / Stage</th>
        <th>Supplier / AWB</th>
        <th class="num">Stems</th>
        <th class="num">Cost/Stem</th>
        <th class="num">Loss (PKR)</th>
        <th>Action / By</th>
        <th>Reason &amp; Notes</th>
        <th style="text-align:center">Photo</th>
      </tr>
    </thead>
    <tbody>${registerRowsHtml}</tbody>
    ${
      filtered.length > 0
        ? `<tfoot>
      <tr>
        <td colspan="5">TOTAL (${escapeHtml(formatNumber(filtered.length))} ${filtered.length === 1 ? 'entry' : 'entries'})</td>
        <td class="num">${escapeHtml(formatNumber(totalStems))}</td>
        <td></td>
        <td class="num">${escapeHtml(formatPKR(totalLoss))}</td>
        <td colspan="3"></td>
      </tr>
    </tfoot>`
        : ''
    }
  </table>

  <div class="footer-sign-3">
    <div class="sign-line">Reported By</div>
    <div class="sign-line">Store / Chiller Incharge</div>
    <div class="sign-line">Approved By Manager</div>
  </div>
</body>
</html>`;
}

/* ==================== 5C. SINGLE-ENTRY WASTAGE CLAIM VOUCHER ==================== */
export function buildWastageVoucherHtml(state: LedgerState, entry: WastageEntry): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const varietyName = varietyMap.get(entry.varietyId)?.name || entry.varietyId;
  const { rate, isEstimated } = getWastageUnitCostInfo(entry, varietyMap);
  const totalLoss = getWastageLossValue(entry, varietyMap);
  const voucherRef = `WV-${entry.date.replace(/-/g, '')}-${entry.id.slice(-5).toUpperCase()}`;
  const isClaim = isWastageClaimAction(entry.actionTaken);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Wastage Voucher ${escapeHtml(voucherRef)}</title>
  <style>${PRINT_STYLES}
    .voucher-box { border: 1.5px solid #0f172a; border-radius: 8px; padding: 18px 20px; max-width: 760px; margin: 0 auto; }
    .voucher-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; margin: 14px 0; }
    .v-field { border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .v-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .v-val { margin-top: 2px; font-size: 12.5px; font-weight: 600; color: #0f172a; }
    .notes-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; min-height: 54px; margin-top: 8px; white-space: pre-wrap; }
    .footer-sign-3 { margin-top: 40px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; font-size: 10.5px; color: #475569; page-break-inside: avoid; }
    .footer-sign-3 .sign-line { width: 100%; }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save Voucher PDF</button>
  </div>
  <div class="voucher-box">
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(state.config.companyName)} · ${escapeHtml(state.config.branchName)}</div>
        <h1>${isClaim ? 'Supplier Damage / Claim Voucher' : 'Flower Wastage & Damage Voucher'}</h1>
      </div>
      <div class="meta-right">
        <div class="meta-label">Voucher Ref</div>
        <div class="meta-val mono-left">${escapeHtml(voucherRef)}</div>
      </div>
    </div>

    <div class="voucher-grid">
      <div class="v-field">
        <div class="v-label">Date Recorded</div>
        <div class="v-val">${escapeHtml(formatDisplayDate(entry.date))}</div>
      </div>
      <div class="v-field">
        <div class="v-label">Supplier / AWB Reference</div>
        <div class="v-val">${escapeHtml(entry.supplierOrAwb || 'Not specified')}</div>
      </div>
      <div class="v-field">
        <div class="v-label">Damage Category</div>
        <div class="v-val">${escapeHtml(entry.category || 'Other')}</div>
      </div>
      <div class="v-field">
        <div class="v-label">Stage / Location Found</div>
        <div class="v-val">${escapeHtml(entry.stage || 'Chiller Storage')}</div>
      </div>
      <div class="v-field">
        <div class="v-label">Action / Disposal Status</div>
        <div class="v-val">${escapeHtml(entry.actionTaken || 'Discarded')}</div>
      </div>
      <div class="v-field">
        <div class="v-label">Reported / Checked By</div>
        <div class="v-val">${escapeHtml(entry.reportedBy || '—')}</div>
      </div>
    </div>

    <h2>Damaged Stock Valuation</h2>
    <table>
      <thead>
        <tr>
          <th>Flower Variety</th>
          <th>Color / Grade</th>
          <th class="num">Stems Lost</th>
          <th class="num">Cost / Stem (PKR)</th>
          <th class="num">${isClaim ? 'Claim / Loss Value (PKR)' : 'Total Loss Value (PKR)'}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${escapeHtml(varietyName)}</strong></td>
          <td>${escapeHtml(entry.color || '—')}</td>
          <td class="num"><strong>${escapeHtml(formatNumber(entry.units))}</strong></td>
          <td class="num">${escapeHtml(formatPKR(rate))}${isEstimated ? ' <span style="color:#64748b;font-size:9.5px">(Est.)</span>' : ''}</td>
          <td class="num"><strong>PKR ${escapeHtml(formatPKR(totalLoss))}</strong></td>
        </tr>
      </tbody>
    </table>

    <h2>Reason Summary</h2>
    <div class="notes-box">${escapeHtml(entry.reason || '—')}</div>

    ${
      entry.notes
        ? `<h2>Detailed Inspection Notes / Claim Remarks</h2>
    <div class="notes-box">${escapeHtml(entry.notes)}</div>`
        : ''
    }

    <div style="margin-top:12px;font-size:10.5px;color:#475569;">
      <strong>Photo Proof on File:</strong> ${
        entry.proof
          ? `Yes — ${escapeHtml(entry.proof.name)} (stored securely in ledger)`
          : 'No photo attached'
      }
    </div>

    <div class="footer-sign-3">
      <div class="sign-line">Reported By${entry.reportedBy ? ` (${escapeHtml(entry.reportedBy)})` : ''}</div>
      <div class="sign-line">Store / Chiller Incharge</div>
      <div class="sign-line">Approved By Manager</div>
    </div>
  </div>
</body>
</html>`;
}

/* ==================== 6. EXPENSES REPORT ==================== */
export function buildExpensesReportHtml(
  state: LedgerState,
  options: { categoryFilter: string; dateFilter?: string }
): string {
  const dateFilter = options.dateFilter && options.dateFilter !== 'ALL' ? options.dateFilter : 'ALL';
  const dateScopedExpenses = state.expenses.filter((e) =>
    dateFilter === 'ALL' ? true : e.date === dateFilter
  );

  const categoryTotals = state.config.expenseCategories.map((cat) => ({
    category: cat,
    amount: dateScopedExpenses
      .filter((e) => e.category === cat)
      .reduce((a, e) => a + e.amount, 0),
  }));

  const customCats = Array.from(
    new Set(
      dateScopedExpenses
        .map((e) => e.category)
        .filter((c) => !state.config.expenseCategories.includes(c))
    )
  ).map((cat) => ({
    category: cat,
    amount: dateScopedExpenses
      .filter((e) => e.category === cat)
      .reduce((a, e) => a + e.amount, 0),
  }));

  const allCats = [...categoryTotals, ...customCats];
  const grandTotal = dateScopedExpenses.reduce((a, e) => a + e.amount, 0);

  const filteredExpenses = dateScopedExpenses
    .filter((e) =>
      options.categoryFilter === 'ALL' ? true : e.category === options.categoryFilter
    )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const filteredTotal = filteredExpenses.reduce((a, e) => a + e.amount, 0);

  const catLabel =
    options.categoryFilter === 'ALL' ? 'All Categories' : `Category: ${options.categoryFilter}`;
  const scopeLabel =
    dateFilter === 'ALL' ? catLabel : `${formatDisplayDate(dateFilter)} · ${catLabel}`;

  const body = `
  <h2>1. Recorded Expense Vouchers (${escapeHtml(scopeLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Expense Head</th>
        <th>Description</th>
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${
        filteredExpenses.length > 0
          ? filteredExpenses
              .map(
                (e) => `<tr>
        <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(e.date))}</td>
        <td>${escapeHtml(e.category)}</td>
        <td>${escapeHtml(e.description || '—')}</td>
        <td class="num">${escapeHtml(formatPKR(e.amount))}</td>
      </tr>`
              )
              .join('')
          : '<tr><td colspan="4" class="empty">No expense vouchers recorded for this selection</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL (${filteredExpenses.length} vouchers)</td>
        <td class="num">${escapeHtml(formatPKR(filteredTotal))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. Expense Head Summary (All Categories)</h2>
  <table>
    <thead>
      <tr>
        <th>Category</th>
        <th class="num">Period Total (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${allCats
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.category)}</td>
        <td class="num">${row.amount > 0 ? escapeHtml(formatPKR(row.amount)) : '—'}</td>
      </tr>`
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>GRAND TOTAL EXPENSES</td>
        <td class="num">${escapeHtml(formatPKR(grandTotal))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    'Expenses Report',
    'Operational Expenses Report',
    'Filter',
    scopeLabel,
    body
  );
}

/* ==================== 7. SINGLE INVOICE ==================== */
export function buildInvoiceHtml(state: LedgerState, sale: SaleRecord): string {
  const party =
    sale.mode === 'credit' ? state.parties.find((p) => p.id === sale.partyId) : undefined;
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const gross = getSaleGrossTotal(sale);
  const netBalance = Math.max(0, gross - sale.paidCash - sale.discount);

  const lineRows = sale.lines
    .map(
      (line) => `<tr>
      <td>${escapeHtml(varietyMap.get(line.varietyId)?.name || line.varietyId)}</td>
      <td class="num">${escapeHtml(formatNumber(line.units))}</td>
      <td class="num">${escapeHtml(formatPKR(line.rate))}</td>
      <td class="num">${escapeHtml(formatPKR(line.units * line.rate))}</td>
    </tr>`
    )
    .join('');

  const customerLine =
    sale.mode === 'cash'
      ? `<strong>Buyer:</strong> Cash Sale · Bill #${escapeHtml(sale.billNo)}`
      : `<strong>Customer / Party:</strong> ${escapeHtml(party ? `${party.name} (Sr #${party.srNo})` : sale.partyId)}`;

  const body = `
  <p style="margin:0 0 14px 0;">
    ${customerLine}
    ${sale.notes ? `<br/><strong>Notes:</strong> ${escapeHtml(sale.notes)}` : ''}
  </p>

  <table>
    <thead>
      <tr>
        <th>Flower Variety</th>
        <th class="num">Units</th>
        <th class="num">Rate (PKR)</th>
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${lineRows}
    </tbody>
  </table>

  <div class="summary-box">
    <div class="summary-row">
      <span>Gross Amount</span>
      <span class="num">PKR ${escapeHtml(formatPKR(gross))}</span>
    </div>
    ${
      sale.discount > 0
        ? `<div class="summary-row"><span>Discount</span><span class="num">PKR ${escapeHtml(formatPKR(sale.discount))}</span></div>`
        : ''
    }
    <div class="summary-row">
      <span>Cash Paid</span>
      <span class="num">PKR ${escapeHtml(formatPKR(sale.paidCash))}</span>
    </div>
    <div class="summary-row total">
      <span>Balance Due</span>
      <span class="num">PKR ${escapeHtml(formatPKR(netBalance))}</span>
    </div>
  </div>`;

  return wrapPrintableDocument(
    state,
    `Invoice #${sale.billNo} — ${state.config.companyName}`,
    `Sales Invoice #${sale.billNo}`,
    sale.mode === 'credit' ? 'Credit / Debit Bill' : 'Cash Sale',
    formatDisplayDate(sale.date),
    body
  );
}

/* ==================== 8. OVERVIEW DAILY CASH EQUATION REPORT ==================== */
export function buildOverviewReportHtml(state: LedgerState, selectedDate: string): string {
  const cashRows = computeDailyCashLedger(state);
  const partyMap = new Map(state.parties.map((p) => [p.id, p]));

  const periodTotals = cashRows.reduce(
    (acc, r) => ({
      receivedFromDebtors: acc.receivedFromDebtors + r.receivedFromDebtors,
      cashSales: acc.cashSales + r.cashSales,
      cashDepositOnly: acc.cashDepositOnly + r.cashDepositOnly,
      onlineTransfers: acc.onlineTransfers + r.onlineTransfers,
      expenses: acc.expenses + r.expenses,
      cashPurchases: acc.cashPurchases + r.cashPurchases,
    }),
    {
      receivedFromDebtors: 0,
      cashSales: 0,
      cashDepositOnly: 0,
      onlineTransfers: 0,
      expenses: 0,
      cashPurchases: 0,
    }
  );

  let openingBalance = state.config.openingCashBalance;
  let receivedFromDebtors = periodTotals.receivedFromDebtors;
  let cashSales = periodTotals.cashSales;
  let cashDepositOnly = periodTotals.cashDepositOnly;
  let onlineTransfers = periodTotals.onlineTransfers;
  let expenses = periodTotals.expenses;
  let cashPurchases = periodTotals.cashPurchases;
  let closingBalance =
    cashRows.length > 0
      ? cashRows[cashRows.length - 1].closingBalance
      : state.config.openingCashBalance;
  let scopeLabel = 'All Dates (Cumulative Period)';

  if (selectedDate !== 'ALL') {
    scopeLabel = formatDisplayDate(selectedDate);
    const matched = cashRows.find((r) => r.date === selectedDate);
    if (matched) {
      openingBalance = matched.openingBalance;
      receivedFromDebtors = matched.receivedFromDebtors;
      cashSales = matched.cashSales;
      cashDepositOnly = matched.cashDepositOnly;
      onlineTransfers = matched.onlineTransfers;
      expenses = matched.expenses;
      cashPurchases = matched.cashPurchases;
      closingBalance = matched.closingBalance;
    } else {
      const prior = cashRows.filter((r) => r.date < selectedDate);
      openingBalance =
        prior.length > 0
          ? prior[prior.length - 1].closingBalance
          : state.config.openingCashBalance;
      receivedFromDebtors = 0;
      cashSales = 0;
      cashDepositOnly = 0;
      onlineTransfers = 0;
      expenses = 0;
      cashPurchases = 0;
      closingBalance = openingBalance;
    }
  }

  const totalAvailable = openingBalance + receivedFromDebtors + cashSales;
  const scopedPayments = state.payments.filter((p) =>
    selectedDate === 'ALL' ? true : p.date === selectedDate
  );
  const scopedExpenses = state.expenses.filter((e) =>
    selectedDate === 'ALL' ? true : e.date === selectedDate
  );

  const body = `
  <h2>1. Daily Cash Reconciliation Summary (${escapeHtml(scopeLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Line Item</th>
        <th>Details</th>
        <th class="num">Amount (PKR)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Opening Balance</strong></td>
        <td>${selectedDate === 'ALL' ? 'Period starting cash balance' : 'Brought forward from previous closing'}</td>
        <td class="num">${escapeHtml(formatPKR(openingBalance))}</td>
      </tr>
      <tr>
        <td><strong>+ Cash Received from Debtors</strong></td>
        <td>${scopedPayments.length} receipt(s)${scopedPayments.length > 0 ? ': ' + escapeHtml(scopedPayments.map((p) => `${partyMap.get(p.partyId)?.name || (p.partyId === 'unallocated_sync' ? 'Unallocated Debtor Receipt (CSV Sync)' : p.partyId)} (${formatPKR(p.amount)})`).join(', ')) : ''}</td>
        <td class="num">+ ${escapeHtml(formatPKR(receivedFromDebtors))}</td>
      </tr>
      <tr>
        <td><strong>+ Cash Sale</strong></td>
        <td>${state.sales.filter((s) => (selectedDate === 'ALL' ? true : s.date === selectedDate) && s.mode === 'cash').length} cash bill(s)</td>
        <td class="num">+ ${escapeHtml(formatPKR(cashSales))}</td>
      </tr>
      <tr style="background:#f1f5f9;font-weight:700;">
        <td colspan="2">= TOTAL (Opening + Debtors Received + Cash Sale)</td>
        <td class="num">PKR ${escapeHtml(formatPKR(totalAvailable))}</td>
      </tr>
      <tr>
        <td><strong>- Cash Deposit</strong></td>
        <td>Bank counter cash deposits</td>
        <td class="num">- ${escapeHtml(formatPKR(cashDepositOnly))}</td>
      </tr>
      <tr>
        <td><strong>- Online Transfers</strong></td>
        <td>Online bank &amp; JazzCash transfers</td>
        <td class="num">- ${escapeHtml(formatPKR(onlineTransfers))}</td>
      </tr>
      <tr>
        <td><strong>- Expenses</strong></td>
        <td>${scopedExpenses.length > 0 ? escapeHtml(scopedExpenses.map((e) => `${e.category} (${formatPKR(e.amount)})`).join(', ')) : 'No expenses'}</td>
        <td class="num">- ${escapeHtml(formatPKR(expenses))}</td>
      </tr>
      ${
        cashPurchases > 0
          ? `<tr>
        <td><strong>- Cash Purchases (AWB)</strong></td>
        <td>Stock purchases paid in cash</td>
        <td class="num">- ${escapeHtml(formatPKR(cashPurchases))}</td>
      </tr>`
          : ''
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2">= CLOSING CASH BALANCE IN HAND</td>
        <td class="num">PKR ${escapeHtml(formatPKR(closingBalance))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. All-Dates Daily Report Comparison</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th class="num">Opening</th>
        <th class="num">+ Debtors</th>
        <th class="num">+ Cash Sale</th>
        <th class="num">= Total</th>
        <th class="num">- Cash Dep.</th>
        <th class="num">- Online</th>
        <th class="num">- Expenses</th>
        <th class="num">Closing</th>
      </tr>
    </thead>
    <tbody>
      ${cashRows
        .map((r) => {
          const tot = r.openingBalance + r.receivedFromDebtors + r.cashSales;
          return `<tr>
          <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(r.date))}</td>
          <td class="num">${escapeHtml(formatPKR(r.openingBalance))}</td>
          <td class="num">${r.receivedFromDebtors > 0 ? escapeHtml(formatPKR(r.receivedFromDebtors)) : '—'}</td>
          <td class="num">${r.cashSales > 0 ? escapeHtml(formatPKR(r.cashSales)) : '—'}</td>
          <td class="num">${escapeHtml(formatPKR(tot))}</td>
          <td class="num">${r.cashDepositOnly > 0 ? escapeHtml(formatPKR(r.cashDepositOnly)) : '—'}</td>
          <td class="num">${r.onlineTransfers > 0 ? escapeHtml(formatPKR(r.onlineTransfers)) : '—'}</td>
          <td class="num">${r.expenses > 0 ? escapeHtml(formatPKR(r.expenses)) : '—'}</td>
          <td class="num">${escapeHtml(formatPKR(r.closingBalance))}</td>
        </tr>`;
        })
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>Period Totals</td>
        <td class="num">${escapeHtml(formatPKR(state.config.openingCashBalance))}</td>
        <td class="num">${escapeHtml(formatPKR(periodTotals.receivedFromDebtors))}</td>
        <td class="num">${escapeHtml(formatPKR(periodTotals.cashSales))}</td>
        <td class="num">${escapeHtml(formatPKR(state.config.openingCashBalance + periodTotals.receivedFromDebtors + periodTotals.cashSales))}</td>
        <td class="num">${escapeHtml(formatPKR(periodTotals.cashDepositOnly))}</td>
        <td class="num">${escapeHtml(formatPKR(periodTotals.onlineTransfers))}</td>
        <td class="num">${escapeHtml(formatPKR(periodTotals.expenses))}</td>
        <td class="num">${escapeHtml(formatPKR(cashRows.length > 0 ? cashRows[cashRows.length - 1].closingBalance : state.config.openingCashBalance))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    `Overview Daily Cash Report — ${scopeLabel}`,
    'Overview — Daily Cash Report',
    'Report Scope',
    scopeLabel,
    body
  );
}

/* ==================== 9. KARACHI SHIPMENTS REPORT ==================== */
export function buildKarachiShipmentsReportHtml(
  state: LedgerState,
  options: { dateFilter: string }
): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const rateMap = new Map(state.varieties.map((v) => [v.id, v.defaultRate]));
  const serviceIds = getServiceVarietyIds(state.varieties);

  const filtered = (state.karachiShipments || [])
    .filter((s) => (options.dateFilter === 'ALL' ? true : s.date === options.dateFilter))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalStems = filtered.reduce((a, s) => a + getKarachiShipmentTotalUnits(s, serviceIds), 0);
  const totalBoxes = filtered.reduce((a, s) => a + (s.boxes || 0), 0);
  const totalFreight = filtered.reduce((a, s) => a + (s.freightCost || 0), 0);
  const totalValue = filtered.reduce((a, s) => a + getKarachiShipmentEstimatedValue(s, rateMap), 0);

  const stockRows = computeStockReconciliation(
    state,
    options.dateFilter === 'ALL' ? undefined : options.dateFilter
  ).filter(
    (r) =>
      r.totalAvailable > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  const impactTotals = stockRows.reduce(
    (acc, r) => ({
      totalAvailable: acc.totalAvailable + r.totalAvailable,
      sold: acc.sold + r.sold,
      sentToKarachi: acc.sentToKarachi + r.sentToKarachi,
      wastage: acc.wastage + r.wastage,
      closingBalance: acc.closingBalance + r.closingBalance,
    }),
    { totalAvailable: 0, sold: 0, sentToKarachi: 0, wastage: 0, closingBalance: 0 }
  );

  const scopeLabel =
    options.dateFilter === 'ALL' ? 'All Dates (Cumulative)' : formatDisplayDate(options.dateFilter);

  const body = `
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Shipments Sent</div>
      <div class="kpi-value">${escapeHtml(formatNumber(filtered.length))} (${escapeHtml(formatNumber(totalBoxes))} boxes)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Stems to KHI</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totalStems))} stems</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Est. Dispatch Value</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totalValue))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Freight</div>
      <div class="kpi-value">PKR ${escapeHtml(formatPKR(totalFreight))}</div>
    </div>
  </div>

  <h2>1. Karachi Dispatch Register (${escapeHtml(scopeLabel)})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Ref / Bilty #</th>
        <th>Transport / Vehicle</th>
        <th>Receiver</th>
        <th>Flower Varieties Sent</th>
        <th class="num">Boxes</th>
        <th class="num">Stems</th>
        <th class="num">Est. Value</th>
        <th class="num">Freight</th>
      </tr>
    </thead>
    <tbody>
      ${
        filtered.length > 0
          ? filtered
              .map((s) => {
                const stems = getKarachiShipmentTotalUnits(s, serviceIds);
                const val = getKarachiShipmentEstimatedValue(s, rateMap);
                return `<tr>
          <td style="white-space:nowrap">${escapeHtml(formatDisplayDate(s.date))}</td>
          <td class="mono-left">${escapeHtml(s.referenceNo)}</td>
          <td>${escapeHtml(s.transportMode)}${s.vehicleOrFlight ? ` · ${escapeHtml(s.vehicleOrFlight)}` : ''}</td>
          <td>${escapeHtml(s.receiverName || 'Karachi Branch')}</td>
          <td>${escapeHtml(s.lines.map((l) => `${varietyMap.get(l.varietyId)?.name || l.varietyId} (${formatNumber(l.units)})`).join(' · '))}${s.notes ? `<br/><span style="color:#64748b;font-size:10px">${escapeHtml(s.notes)}</span>` : ''}</td>
          <td class="num">${s.boxes ? escapeHtml(formatNumber(s.boxes)) : '—'}</td>
          <td class="num">${escapeHtml(formatNumber(stems))}</td>
          <td class="num">${val > 0 ? escapeHtml(formatPKR(val)) : '—'}</td>
          <td class="num">${s.freightCost ? escapeHtml(formatPKR(s.freightCost)) : '—'}</td>
        </tr>`;
              })
              .join('')
          : '<tr><td colspan="9" class="empty">No shipments sent to Karachi for this selection</td></tr>'
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="5">TOTAL (${filtered.length} dispatches)</td>
        <td class="num">${escapeHtml(formatNumber(totalBoxes))}</td>
        <td class="num">${escapeHtml(formatNumber(totalStems))}</td>
        <td class="num">${escapeHtml(formatPKR(totalValue))}</td>
        <td class="num">${escapeHtml(formatPKR(totalFreight))}</td>
      </tr>
    </tfoot>
  </table>

  <h2>2. Flower Stock Impact Summary</h2>
  <table>
    <thead>
      <tr>
        <th>Variety</th>
        <th class="num">Total Avail.</th>
        <th class="num">- Sold (LHR)</th>
        <th class="num">- Sent to KHI</th>
        <th class="num">- Wastage</th>
        <th class="num">Remaining LHR Stock</th>
      </tr>
    </thead>
    <tbody>
      ${stockRows
        .map(
          (r) => `<tr>
        <td>${escapeHtml(r.variety.name)}</td>
        <td class="num">${escapeHtml(formatNumber(r.totalAvailable))}</td>
        <td class="num">${r.sold > 0 ? escapeHtml(formatNumber(r.sold)) : '—'}</td>
        <td class="num">${r.sentToKarachi > 0 ? escapeHtml(formatNumber(r.sentToKarachi)) : '—'}</td>
        <td class="num">${r.wastage > 0 ? escapeHtml(formatNumber(r.wastage)) : '—'}</td>
        <td class="num">${escapeHtml(formatNumber(r.closingBalance))}</td>
      </tr>`
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>TOTAL STEMS</td>
        <td class="num">${escapeHtml(formatNumber(impactTotals.totalAvailable))}</td>
        <td class="num">${escapeHtml(formatNumber(impactTotals.sold))}</td>
        <td class="num">${escapeHtml(formatNumber(impactTotals.sentToKarachi))}</td>
        <td class="num">${escapeHtml(formatNumber(impactTotals.wastage))}</td>
        <td class="num">${escapeHtml(formatNumber(impactTotals.closingBalance))}</td>
      </tr>
    </tfoot>
  </table>`;

  return wrapPrintableDocument(
    state,
    `Karachi Shipments Report — ${scopeLabel}`,
    'Shipments Sent to Karachi — Stock Dispatch Report',
    'Route: Lahore → Karachi',
    scopeLabel,
    body
  );
}

/* ==================== 9B. SINGLE KARACHI DISPATCH CHALLAN ==================== */
export function buildKarachiChallanHtml(
  state: LedgerState,
  shipment: KarachiShipment
): string {
  const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
  const rateMap = new Map(state.varieties.map((v) => [v.id, v.defaultRate]));
  const totalStems = getKarachiShipmentTotalUnits(shipment);
  const totalValue = getKarachiShipmentEstimatedValue(shipment, rateMap);

  const lineRows = shipment.lines
    .map((line, i) => {
      const rate =
        typeof line.rate === 'number' && Number.isFinite(line.rate)
          ? line.rate
          : (rateMap.get(line.varietyId) ?? 0);
      return `<tr>
        <td class="mono-left">${i + 1}</td>
        <td>${escapeHtml(varietyMap.get(line.varietyId)?.name || line.varietyId)}</td>
        <td class="num">${escapeHtml(formatNumber(line.units))}</td>
        <td class="num">${rate > 0 ? escapeHtml(formatPKR(rate)) : '—'}</td>
        <td class="num">${rate > 0 ? escapeHtml(formatPKR(line.units * rate)) : '—'}</td>
      </tr>`;
    })
    .join('');

  const body = `
  <table style="margin-bottom:14px;">
    <tbody>
      <tr>
        <th style="width:18%;">From Branch</th>
        <td>${escapeHtml(state.config.branchName)}</td>
        <th style="width:18%;">Destination</th>
        <td><strong>Karachi</strong> — ${escapeHtml(shipment.receiverName || 'Karachi Branch')}</td>
      </tr>
      <tr>
        <th>Challan / Bilty #</th>
        <td class="mono-left"><strong>${escapeHtml(shipment.referenceNo)}</strong></td>
        <th>Transport Mode</th>
        <td>${escapeHtml(shipment.transportMode)}${shipment.vehicleOrFlight ? ` (${escapeHtml(shipment.vehicleOrFlight)})` : ''}</td>
      </tr>
      <tr>
        <th>Dispatch Date</th>
        <td>${escapeHtml(formatDisplayDate(shipment.date))}</td>
        <th>Total Boxes</th>
        <td class="mono-left">${shipment.boxes ? escapeHtml(formatNumber(shipment.boxes)) : '—'}</td>
      </tr>
      ${
        shipment.notes
          ? `<tr><th>Notes</th><td colspan="3">${escapeHtml(shipment.notes)}</td></tr>`
          : ''
      }
    </tbody>
  </table>

  <h2>Dispatched Flower Varieties (Deducted from Lahore Stock)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:40px;">#</th>
        <th>Flower Variety</th>
        <th class="num">Stems Sent</th>
        <th class="num">Est. Rate (PKR)</th>
        <th class="num">Est. Value (PKR)</th>
      </tr>
    </thead>
    <tbody>
      ${lineRows}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2">TOTAL DISPATCHED</td>
        <td class="num">${escapeHtml(formatNumber(totalStems))}</td>
        <td></td>
        <td class="num">PKR ${escapeHtml(formatPKR(totalValue))}</td>
      </tr>
    </tfoot>
  </table>

  ${
    shipment.freightCost && shipment.freightCost > 0
      ? `<div class="summary-box">
          <div class="summary-row">
            <span>Est. Stock Value</span>
            <span class="num">PKR ${escapeHtml(formatPKR(totalValue))}</span>
          </div>
          <div class="summary-row total">
            <span>Cargo / Freight Cost</span>
            <span class="num">PKR ${escapeHtml(formatPKR(shipment.freightCost))}</span>
          </div>
        </div>`
      : ''
  }`;

  return wrapPrintableDocument(
    state,
    `Karachi Dispatch Challan ${shipment.referenceNo}`,
    `Dispatch Challan — ${shipment.referenceNo}`,
    'Stock Transfer: Lahore → Karachi',
    formatDisplayDate(shipment.date),
    body
  );
}

/* ==================== MONTHLY SALES & STOCK REPORT ==================== */
export function buildMonthlyReportHtml(
  state: LedgerState,
  monthKey: string,
  scope: 'all' | 'sales' | 'stock' = 'all'
): string {
  const report = computeMonthlyReport(state, monthKey);
  const showSales = scope === 'all' || scope === 'sales';
  const showStock = scope === 'all' || scope === 'stock';

  const scopeTitle =
    scope === 'sales'
      ? 'Monthly Sales Report'
      : scope === 'stock'
        ? 'Monthly Stock Report'
        : 'Monthly Sales & Stock Report';

  const activeDaily = report.dailyRows.filter((d) => d.hasActivity);
  const soldVarieties = report.stockRows
    .filter((r) => r.sold > 0 || r.salesRevenue > 0)
    .slice()
    .sort((a, b) => b.salesRevenue - a.salesRevenue || b.sold - a.sold);
  const activeStock = report.stockRows.filter(
    (r) =>
      r.opening !== 0 ||
      r.purchased > 0 ||
      r.sold > 0 ||
      r.sentToKarachi > 0 ||
      r.wastage > 0 ||
      r.closingBalance !== 0
  );
  const visibleParties = report.partyRows.filter(
    (r) => r.hasActivity || r.openingBalance !== 0 || r.closingBalance !== 0
  );
  const sellThroughTotal =
    report.stockTotals.totalAvailable > 0
      ? ((report.stockTotals.sold / report.stockTotals.totalAvailable) * 100).toFixed(1)
      : '0.0';

  const kpiHtml = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Gross Sales</div>
        <div class="kpi-value">PKR ${escapeHtml(formatPKR(report.totalSalesGross))}</div>
        <div class="meta-label">${report.billCount} bills (${report.cashBillCount} cash · ${report.creditBillCount} credit)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Collected</div>
        <div class="kpi-value">PKR ${escapeHtml(formatPKR(report.totalCollected))}</div>
        <div class="meta-label">At sale ${escapeHtml(formatPKR(report.cashCollectedAtSale))} · Receipts ${escapeHtml(formatPKR(report.debtorReceipts))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stems Sold</div>
        <div class="kpi-value">${escapeHtml(formatNumber(report.stockTotals.sold))}</div>
        <div class="meta-label">Of ${escapeHtml(formatNumber(report.stockTotals.totalAvailable))} avail. (${sellThroughTotal}%)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Closing Stock</div>
        <div class="kpi-value">${escapeHtml(formatNumber(report.stockTotals.closingBalance))}</div>
        <div class="meta-label">KHI: ${escapeHtml(formatNumber(report.stockTotals.sentToKarachi))} · Waste: ${escapeHtml(formatNumber(report.stockTotals.wastage))}</div>
      </div>
    </div>`;

  const dailySectionHtml = showSales
    ? `
    <h2>1. Day-by-Day Sales &amp; Stock Movement (${activeDaily.length} Active Days)</h2>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th class="num">Bills</th>
          <th class="num">Cash Sales</th>
          <th class="num">Credit Sales</th>
          <th class="num">Total Sales</th>
          <th class="num">Discount</th>
          <th class="num">Net Sales</th>
          <th class="num">Collected</th>
          <th class="num">Stems Sold</th>
          <th class="num">Purchased</th>
          <th class="num">To KHI</th>
          <th class="num">Wastage</th>
        </tr>
      </thead>
      <tbody>
        ${
          activeDaily.length > 0
            ? activeDaily
                .map(
                  (d) => `
          <tr>
            <td>${escapeHtml(formatDisplayDate(d.date))}</td>
            <td class="num">${d.billCount || '—'}</td>
            <td class="num">${d.cashSalesGross > 0 ? escapeHtml(formatPKR(d.cashSalesGross)) : '—'}</td>
            <td class="num">${d.creditSalesGross > 0 ? escapeHtml(formatPKR(d.creditSalesGross)) : '—'}</td>
            <td class="num">${d.totalSalesGross > 0 ? escapeHtml(formatPKR(d.totalSalesGross)) : '—'}</td>
            <td class="num">${d.discounts > 0 ? escapeHtml(formatPKR(d.discounts)) : '—'}</td>
            <td class="num">${d.netSales > 0 ? escapeHtml(formatPKR(d.netSales)) : '—'}</td>
            <td class="num">${d.totalCollected > 0 ? escapeHtml(formatPKR(d.totalCollected)) : '—'}</td>
            <td class="num">${d.stemsSold > 0 ? escapeHtml(formatNumber(d.stemsSold)) : '—'}</td>
            <td class="num">${d.stemsPurchased > 0 ? escapeHtml(formatNumber(d.stemsPurchased)) : '—'}</td>
            <td class="num">${d.sentToKarachi > 0 ? escapeHtml(formatNumber(d.sentToKarachi)) : '—'}</td>
            <td class="num">${d.wastage > 0 ? escapeHtml(formatNumber(d.wastage)) : '—'}</td>
          </tr>`
                )
                .join('')
            : `<tr><td colspan="12" class="empty">No sales or stock activity recorded in ${escapeHtml(report.monthLabel)}</td></tr>`
        }
      </tbody>
      <tfoot>
        <tr>
          <td>MONTH TOTAL</td>
          <td class="num">${escapeHtml(formatNumber(report.billCount))}</td>
          <td class="num">${escapeHtml(formatPKR(report.cashSalesGross))}</td>
          <td class="num">${escapeHtml(formatPKR(report.creditSalesGross))}</td>
          <td class="num">${escapeHtml(formatPKR(report.totalSalesGross))}</td>
          <td class="num">${escapeHtml(formatPKR(report.saleDiscounts))}</td>
          <td class="num">${escapeHtml(formatPKR(report.netSales))}</td>
          <td class="num">${escapeHtml(formatPKR(report.totalCollected))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.sold))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.purchased))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.sentToKarachi))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.wastage))}</td>
        </tr>
      </tfoot>
    </table>

    <h2>2. Sales Breakdown by Flower Variety</h2>
    <table>
      <thead>
        <tr>
          <th>Variety</th>
          <th>Category</th>
          <th class="num">Bills</th>
          <th class="num">Stems Sold</th>
          <th class="num">Avg Rate</th>
          <th class="num">Gross Revenue (PKR)</th>
          <th class="num">Share %</th>
        </tr>
      </thead>
      <tbody>
        ${
          soldVarieties.length > 0 || report.serviceRows.length > 0
            ? [
                ...soldVarieties.map(
                  (r) => `
          <tr>
            <td>${escapeHtml(r.variety.name)}</td>
            <td>${escapeHtml(r.variety.shortLabel)}</td>
            <td class="num">${escapeHtml(formatNumber(r.billCount))}</td>
            <td class="num">${escapeHtml(formatNumber(r.sold))}</td>
            <td class="num">${escapeHtml(formatPKR(r.avgSaleRate))}</td>
            <td class="num">${escapeHtml(formatPKR(r.salesRevenue))}</td>
            <td class="num">${r.revenueSharePct.toFixed(1)}%</td>
          </tr>`
                ),
                ...report.serviceRows.map(
                  (s) => `
          <tr>
            <td>${escapeHtml(s.name)}</td>
            <td>Service / Charge</td>
            <td class="num">${escapeHtml(formatNumber(s.billCount))}</td>
            <td class="num">—</td>
            <td class="num">—</td>
            <td class="num">${escapeHtml(formatPKR(s.revenue))}</td>
            <td class="num">${report.totalSalesGross > 0 ? ((s.revenue / report.totalSalesGross) * 100).toFixed(1) : '0.0'}%</td>
          </tr>`
                ),
              ].join('')
            : `<tr><td colspan="7" class="empty">No flower sales recorded in ${escapeHtml(report.monthLabel)}</td></tr>`
        }
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">TOTAL SALES REVENUE</td>
          <td class="num">${escapeHtml(formatNumber(report.billCount))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.sold))}</td>
          <td class="num">${report.stockTotals.sold > 0 ? escapeHtml(formatPKR(report.stockTotals.salesRevenue / report.stockTotals.sold)) : '—'}</td>
          <td class="num">${escapeHtml(formatPKR(report.totalSalesGross))}</td>
          <td class="num">100.0%</td>
        </tr>
      </tfoot>
    </table>

    <h2>3. Credit Party Sales &amp; Recovery (${escapeHtml(formatDisplayDate(report.monthStart))} to ${escapeHtml(formatDisplayDate(report.monthEnd))})</h2>
    <table>
      <thead>
        <tr>
          <th class="num">Sr #</th>
          <th>Party Name</th>
          <th class="num">Opening Bal</th>
          <th class="num">Bills</th>
          <th class="num">Month Sales</th>
          <th class="num">Paid in Month</th>
          <th class="num">Discount</th>
          <th class="num">Closing Bal</th>
        </tr>
      </thead>
      <tbody>
        ${
          visibleParties.length > 0
            ? visibleParties
                .map(
                  (r) => `
          <tr>
            <td class="num">${r.party.srNo}</td>
            <td>${escapeHtml(r.party.name)}</td>
            <td class="num">${escapeHtml(formatPKR(r.openingBalance))}</td>
            <td class="num">${r.billCount || '—'}</td>
            <td class="num">${r.totalSales > 0 ? escapeHtml(formatPKR(r.totalSales)) : '—'}</td>
            <td class="num">${r.totalPaid > 0 ? escapeHtml(formatPKR(r.totalPaid)) : '—'}</td>
            <td class="num">${r.totalDiscounts > 0 ? escapeHtml(formatPKR(r.totalDiscounts)) : '—'}</td>
            <td class="num">${escapeHtml(formatPKR(r.closingBalance))}</td>
          </tr>`
                )
                .join('')
            : `<tr><td colspan="8" class="empty">No credit party balances or activity in ${escapeHtml(report.monthLabel)}</td></tr>`
        }
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">PARTY TOTAL</td>
          <td class="num">${escapeHtml(formatPKR(report.partyTotals.openingBalance))}</td>
          <td class="num">${escapeHtml(formatNumber(report.partyTotals.billCount))}</td>
          <td class="num">${escapeHtml(formatPKR(report.partyTotals.totalSales))}</td>
          <td class="num">${escapeHtml(formatPKR(report.partyTotals.totalPaid))}</td>
          <td class="num">${escapeHtml(formatPKR(report.partyTotals.totalDiscounts))}</td>
          <td class="num">${escapeHtml(formatPKR(report.partyTotals.closingBalance))}</td>
        </tr>
      </tfoot>
    </table>`
    : '';

  const stockSectionNo = showSales ? '4' : '1';
  const stockSectionHtml = showStock
    ? `
    <h2>${stockSectionNo}. Monthly Stock Reconciliation (${escapeHtml(report.monthLabel)})</h2>
    <table>
      <thead>
        <tr>
          <th>Variety</th>
          <th>Category</th>
          <th class="num">Opening</th>
          <th class="num">Purchased</th>
          <th class="num">Total Avail.</th>
          <th class="num">Sold</th>
          <th class="num">Sent to KHI</th>
          <th class="num">After Out</th>
          <th class="num">Wastage</th>
          <th class="num">Closing</th>
          <th class="num">Sell %</th>
          <th class="num">Sales Value</th>
          <th class="num">Purchase Cost</th>
        </tr>
      </thead>
      <tbody>
        ${
          activeStock.length > 0
            ? activeStock
                .map(
                  (r) => `
          <tr>
            <td>${escapeHtml(r.variety.name)}</td>
            <td>${escapeHtml(r.variety.shortLabel)}</td>
            <td class="num">${escapeHtml(formatNumber(r.opening))}</td>
            <td class="num">${r.purchased > 0 ? escapeHtml(formatNumber(r.purchased)) : '—'}</td>
            <td class="num">${escapeHtml(formatNumber(r.totalAvailable))}</td>
            <td class="num">${r.sold > 0 ? escapeHtml(formatNumber(r.sold)) : '—'}</td>
            <td class="num">${r.sentToKarachi > 0 ? escapeHtml(formatNumber(r.sentToKarachi)) : '—'}</td>
            <td class="num">${escapeHtml(formatNumber(r.afterSold))}</td>
            <td class="num">${r.wastage > 0 ? escapeHtml(formatNumber(r.wastage)) : '—'}</td>
            <td class="num">${escapeHtml(formatNumber(r.closingBalance))}</td>
            <td class="num">${r.totalAvailable > 0 ? `${r.sellThroughPct.toFixed(1)}%` : '—'}</td>
            <td class="num">${r.salesRevenue > 0 ? escapeHtml(formatPKR(r.salesRevenue)) : '—'}</td>
            <td class="num">${r.purchaseCost > 0 ? escapeHtml(formatPKR(r.purchaseCost)) : '—'}</td>
          </tr>`
                )
                .join('')
            : `<tr><td colspan="13" class="empty">No stock balances recorded for ${escapeHtml(report.monthLabel)}</td></tr>`
        }
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">STOCK TOTAL</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.opening))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.purchased))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.totalAvailable))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.sold))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.sentToKarachi))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.afterSold))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.wastage))}</td>
          <td class="num">${escapeHtml(formatNumber(report.stockTotals.closingBalance))}</td>
          <td class="num">${sellThroughTotal}%</td>
          <td class="num">${escapeHtml(formatPKR(report.stockTotals.salesRevenue))}</td>
          <td class="num">${escapeHtml(formatPKR(report.stockTotals.purchaseCost))}</td>
        </tr>
      </tfoot>
    </table>`
    : '';

  const body = `
    ${kpiHtml}
    ${dailySectionHtml}
    ${stockSectionHtml}
  `;

  return wrapPrintableDocument(
    state,
    `${scopeTitle} — ${report.monthLabel}`,
    scopeTitle,
    `${formatDisplayDate(report.monthStart)} – ${formatDisplayDate(report.monthEnd)}`,
    report.monthLabel,
    body
  );
}

/* ==================== COMBINED REPORT PACKET ==================== */
export type PrintPacketSectionId =
  | 'overview'
  | 'cash'
  | 'sales'
  | 'parties'
  | 'stock'
  | 'wastage'
  | 'karachi'
  | 'expenses'
  | 'daily'
  | 'monthly'
  | 'partyStatements'
  | 'dayInvoices';

export interface CombinedPacketOptions {
  sections: PrintPacketSectionId[];
  reportDate: string;
  reportMonth: string;
  scopeMode: 'day' | 'all';
  partiesFilter: 'ALL' | 'WITH_BALANCE';
  monthlyScope: 'all' | 'sales' | 'stock';
  includeCover?: boolean;
}

function extractPrintableInner(fullHtml: string): string {
  const headerIdx = fullHtml.indexOf('<div class="header">');
  const bodyCloseIdx = fullHtml.lastIndexOf('</body>');
  if (headerIdx === -1 || bodyCloseIdx === -1 || bodyCloseIdx <= headerIdx) {
    return fullHtml;
  }
  return fullHtml.slice(headerIdx, bodyCloseIdx).trim();
}

export function buildCombinedReportPacketHtml(
  state: LedgerState,
  options: CombinedPacketOptions
): string {
  const dateFilter = options.scopeMode === 'day' ? options.reportDate : 'ALL';
  const scopeSubtitle =
    options.scopeMode === 'day'
      ? `Single Day (${formatDisplayDate(options.reportDate)})`
      : 'All Dates (Cumulative)';

  const selected = new Set(options.sections);
  const pages: { label: string; scope: string; innerHtml: string }[] = [];

  if (selected.has('overview')) {
    pages.push({
      label: 'Overview Summary',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(buildOverviewReportHtml(state, dateFilter)),
    });
  }

  if (selected.has('cash')) {
    pages.push({
      label: 'Cash Ledger & Deposits',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(
        buildCashLedgerReportHtml(state, { selectedDate: dateFilter, selectedChannel: 'ALL' })
      ),
    });
  }

  if (selected.has('sales')) {
    pages.push({
      label: 'Sales & Billing Register',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(
        buildSalesRegisterReportHtml(state, {
          dateFilter,
          modeFilter: 'ALL',
          searchQuery: '',
        })
      ),
    });
  }

  if (selected.has('parties')) {
    pages.push({
      label: 'Parties & Debtors Summary',
      scope: options.partiesFilter === 'WITH_BALANCE' ? 'Accounts with Balance' : 'All Credit Accounts',
      innerHtml: extractPrintableInner(
        buildPartiesReportHtml(state, {
          filterMode: options.partiesFilter,
          searchQuery: '',
        })
      ),
    });
  }

  if (selected.has('stock')) {
    pages.push({
      label: 'Stock & Purchases Reconciliation',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(buildStockPurchasesReportHtml(state, { dateFilter })),
    });
  }

  if (selected.has('wastage')) {
    pages.push({
      label: 'Wastage & Damage Log',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(buildWastageLogReportHtml(state, { dateFilter })),
    });
  }

  if (selected.has('karachi')) {
    pages.push({
      label: 'Shipments to Karachi',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(buildKarachiShipmentsReportHtml(state, { dateFilter })),
    });
  }

  if (selected.has('expenses')) {
    pages.push({
      label: 'Expenses Register',
      scope: scopeSubtitle,
      innerHtml: extractPrintableInner(
        buildExpensesReportHtml(state, { categoryFilter: 'ALL', dateFilter })
      ),
    });
  }

  if (selected.has('daily')) {
    pages.push({
      label: 'Daily Business & Reconciliation Report',
      scope: formatDisplayDate(options.reportDate),
      innerHtml: extractPrintableInner(buildDailyReportHtml(state, options.reportDate)),
    });
  }

  if (selected.has('monthly')) {
    const mScopeLabel =
      options.monthlyScope === 'sales'
        ? 'Sales Only'
        : options.monthlyScope === 'stock'
          ? 'Stock Only'
          : 'Sales & Stock';
    pages.push({
      label: `Monthly Report (${mScopeLabel})`,
      scope: formatMonthLabel(options.reportMonth),
      innerHtml: extractPrintableInner(
        buildMonthlyReportHtml(state, options.reportMonth, options.monthlyScope)
      ),
    });
  }

  if (selected.has('partyStatements')) {
    const partyBalances = computePartyBalances(state).filter(
      (pb) =>
        options.partiesFilter === 'WITH_BALANCE'
          ? pb.closingBalance !== 0
          : pb.closingBalance !== 0 || pb.totalSales > 0 || pb.debtorReceipts > 0 || pb.party.openingBalance !== 0
    );
    for (const pb of partyBalances) {
      pages.push({
        label: `Party Statement — ${pb.party.name} (#${pb.party.srNo})`,
        scope: 'All-time ledger statement',
        innerHtml: extractPrintableInner(buildPartyStatementHtml(state, pb)),
      });
    }
  }

  if (selected.has('dayInvoices')) {
    const daySales = state.sales
      .filter((s) => (options.scopeMode === 'day' ? s.date === options.reportDate : true))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.billNo.localeCompare(b.billNo));
    for (const sale of daySales) {
      pages.push({
        label: `Sale Invoice #${sale.billNo}`,
        scope: formatDisplayDate(sale.date),
        innerHtml: extractPrintableInner(buildInvoiceHtml(state, sale)),
      });
    }
  }

  const cashRows = computeDailyCashLedger(state);
  const latestCash = cashRows.length
    ? cashRows[cashRows.length - 1].closingBalance
    : state.config.openingCashBalance;
  const totalReceivables = computePartyBalances(state).reduce(
    (sum, pb) => sum + pb.closingBalance,
    0
  );
  const monthSummary = computeMonthlyReport(state, options.reportMonth);
  const totalClosingStock = computeStockReconciliation(state).reduce(
    (sum, row) => sum + row.closingBalance,
    0
  );
  const generatedLabel = `${new Date().toLocaleString('en-US', {
    timeZone: 'Asia/Karachi',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })} PKT`;

  const includeCover = options.includeCover ?? true;
  const coverHtml = includeCover
    ? `
    <section class="packet-cover">
      <div class="header">
        <div>
          <div class="brand">${escapeHtml(state.config.companyName)} · ${escapeHtml(state.config.branchName)}</div>
          <h1>Complete Ledger Report Packet</h1>
        </div>
        <div class="meta-right">
          <div class="meta-label">Saved ${escapeHtml(generatedLabel)}</div>
          <div class="meta-val">${escapeHtml(formatDisplayDate(options.reportDate))}</div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Latest Cash In Hand</div>
          <div class="kpi-value">PKR ${escapeHtml(formatPKR(latestCash))}</div>
          <div class="meta-label">Current ledger closing</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(formatMonthLabel(options.reportMonth))} Sales</div>
          <div class="kpi-value">PKR ${escapeHtml(formatPKR(monthSummary.totalSalesGross))}</div>
          <div class="meta-label">${monthSummary.billCount} bills recorded</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Party Receivables</div>
          <div class="kpi-value">PKR ${escapeHtml(formatPKR(totalReceivables))}</div>
          <div class="meta-label">Net credit balances</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Chiller Stock</div>
          <div class="kpi-value">${escapeHtml(formatNumber(totalClosingStock))} stems</div>
          <div class="meta-label">Current closing balance</div>
        </div>
      </div>

      <h2>Included Report Sections (${pages.length} Total)</h2>
      <table>
        <thead>
          <tr>
            <th class="num" style="width:42px">#</th>
            <th>Report Section</th>
            <th>Date / Filter Scope</th>
          </tr>
        </thead>
        <tbody>
          ${
            pages.length > 0
              ? pages
                  .map(
                    (pg, idx) => `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtml(pg.label)}</td>
              <td>${escapeHtml(pg.scope)}</td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="3" class="empty">No report sections selected.</td></tr>`
          }
        </tbody>
      </table>

      <div class="footer-sign">
        <div class="sign-line">Prepared By</div>
        <div class="sign-line">Checked &amp; Approved By</div>
      </div>
    </section>`
    : '';

  const sectionsHtml = pages
    .map(
      (pg, idx) => `
    <section class="packet-section ${includeCover || idx > 0 ? 'page-break' : ''}">
      <div class="packet-bar">Section ${idx + 1} of ${pages.length} · ${escapeHtml(pg.label)} · ${escapeHtml(pg.scope)}</div>
      ${pg.innerHtml}
    </section>`
    )
    .join('\n');

  const packetExtraStyles = `
    @page { size: A4; margin: 11mm; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    .packet-bar {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-bottom: 6px;
    }
    .packet-section {
      margin-top: 28px;
      padding-top: 20px;
      border-top: 2px dashed #cbd5e1;
    }
    .packet-section:first-of-type:not(.page-break) {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
    }
    @media print {
      .packet-section {
        margin-top: 0;
        padding-top: 0;
        border-top: none;
      }
      .page-break {
        page-break-before: always;
        break-before: page;
      }
    }
  `;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(state.config.companyName)} — Complete Report Packet (${escapeHtml(options.reportDate)})</title>
  <style>${PRINT_STYLES}${packetExtraStyles}</style>
</head>
<body>
  <div class="toolbar">
    <span style="margin-right:auto;font-size:11.5px;color:#475569;align-self:center;">
      ${escapeHtml(state.config.companyName)} · ${pages.length} report section(s) · Scope: ${escapeHtml(scopeSubtitle)}
    </span>
    <button class="btn" onclick="window.print()">Print / Save Entire Packet as PDF</button>
  </div>
  ${coverHtml}
  ${sectionsHtml}
</body>
</html>`;
}

/* ==================== PRINT & DOWNLOAD HELPERS ==================== */
export function triggerIframePrint(html: string): boolean {
  try {
    const existing = document.getElementById('git-print-frame');
    if (existing) existing.remove();

    const frame = document.createElement('iframe');
    frame.id = 'git-print-frame';
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.opacity = '0';
    frame.setAttribute('aria-hidden', 'true');

    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        // Fallback handled gracefully by PrintPreviewModal download button
      }
      window.setTimeout(() => {
        frame.remove();
      }, 60000);
    };

    document.body.appendChild(frame);
    frame.srcdoc = html;
    return true;
  } catch {
    return false;
  }
}

export function downloadPrintableHtml(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface StockCalculatorCategoryReport {
  title: string;
  ledgerStock: number;
  items: { name: string; quantity: number }[];
}

export function buildStockCalculatorReportHtml(
  state: LedgerState,
  options: {
    reportDate: string;
    unit: string;
    notes: string;
    inStockOnly: boolean;
    reportHeading?: string;
    categories: StockCalculatorCategoryReport[];
  }
): string {
  const { reportDate, unit, notes, inStockOnly, reportHeading, categories } = options;
  const safeUnit = escapeHtml(unit);
  const heading = reportHeading?.trim() || 'Flower Stock Report (Stock Calculator)';

  const catTotals = categories.map((cat) => {
    const total = Math.round(cat.items.reduce((s, i) => s + (i.quantity || 0), 0) * 100) / 100;
    const active = cat.items.filter((i) => i.quantity > 0).length;
    return { ...cat, total, active };
  });

  const grandTotal =
    Math.round(catTotals.reduce((s, c) => s + c.total, 0) * 100) / 100;
  const grandLedger =
    Math.round(catTotals.reduce((s, c) => s + c.ledgerStock, 0) * 100) / 100;

  let kpiGridStyle = '';
  let kpiCards = '';

  if (catTotals.length === 1) {
    const only = catTotals[0];
    const diff = Math.round((only.total - only.ledgerStock) * 100) / 100;
    const diffText =
      only.total === 0
        ? '—'
        : diff === 0
          ? 'Matched'
          : `${diff > 0 ? '+' : ''}${formatNumber(diff)}`;

    kpiCards = `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(only.title)} Total</div>
        <div class="kpi-value">${formatNumber(only.total)} ${safeUnit}</div>
        <div class="meta-label">Included in print</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Colors Included</div>
        <div class="kpi-value">${only.active} / ${only.items.length}</div>
        <div class="meta-label">Active of selected</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Ledger Stock Ref</div>
        <div class="kpi-value">${formatNumber(only.ledgerStock)}</div>
        <div class="meta-label">Closing balance</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Variance</div>
        <div class="kpi-value">${diffText}</div>
        <div class="meta-label">Print vs ledger</div>
      </div>`;
  } else {
    const colCount = Math.min(Math.max(catTotals.length + 1, 2), 4);
    kpiGridStyle = ` style="grid-template-columns: repeat(${colCount}, 1fr);"`;
    kpiCards = [
      ...catTotals.map(
        (c) => `
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(c.title)}</div>
          <div class="kpi-value">${formatNumber(c.total)} ${safeUnit}</div>
          <div class="meta-label">${c.active} active · Ledger: ${formatNumber(c.ledgerStock)}</div>
        </div>`
      ),
      `
      <div class="kpi-card">
        <div class="kpi-label">Selected Total</div>
        <div class="kpi-value">${formatNumber(grandTotal)} ${safeUnit}</div>
        <div class="meta-label">Ledger Ref: ${formatNumber(grandLedger)}</div>
      </div>`,
    ].join('');
  }

  const sectionTables = catTotals
    .map((cat) => {
      const rows = inStockOnly ? cat.items.filter((i) => i.quantity > 0) : cat.items;
      const bodyRows =
        rows.length === 0
          ? `<tr><td colspan="4" class="empty">No selected ${escapeHtml(cat.title.toLowerCase())} with stock (0 ${safeUnit}).</td></tr>`
          : rows
              .map((item, idx) => {
                const share =
                  cat.total > 0 ? `${Math.round((item.quantity / cat.total) * 100)}%` : '—';
                return `
                  <tr>
                    <td class="num">${idx + 1}</td>
                    <td>${escapeHtml(item.name)}</td>
                    <td class="num">${formatNumber(item.quantity)}</td>
                    <td class="num">${share}</td>
                  </tr>`;
              })
              .join('');

      const diff = Math.round((cat.total - cat.ledgerStock) * 100) / 100;
      const diffText =
        cat.total === 0
          ? '—'
          : diff === 0
            ? 'Matched'
            : `${diff > 0 ? '+' : ''}${formatNumber(diff)}`;

      return `
        <h2>${escapeHtml(cat.title)} (${formatNumber(cat.total)} ${safeUnit})</h2>
        <table>
          <thead>
            <tr>
              <th style="width:42px;" class="num">#</th>
              <th>Color / Variety</th>
              <th style="width:120px;" class="num">Qty (${safeUnit})</th>
              <th style="width:80px;" class="num">Share</th>
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">${escapeHtml(cat.title)} Subtotal (${rows.length} listed · Ledger Ref: ${formatNumber(cat.ledgerStock)} · Variance: ${diffText})</td>
              <td class="num">${formatNumber(cat.total)}</td>
              <td class="num">${cat.total > 0 ? '100%' : '—'}</td>
            </tr>
          </tfoot>
        </table>`;
    })
    .join('');

  const notesBlock = notes.trim()
    ? `<div style="margin-top:12px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;"><strong>Notes:</strong> ${escapeHtml(notes.trim())}</div>`
    : '';

  const summaryBlock =
    catTotals.length === 1
      ? `
      <div class="summary-box">
        <div class="summary-row total">
          <span>${escapeHtml(catTotals[0].title)} Total</span>
          <span class="num">${formatNumber(catTotals[0].total)} ${safeUnit}</span>
        </div>
      </div>`
      : `
      <div class="summary-box">
        ${catTotals
          .map(
            (c) => `
            <div class="summary-row">
              <span>${escapeHtml(c.title)}</span>
              <span class="num">${formatNumber(c.total)} ${safeUnit}</span>
            </div>`
          )
          .join('')}
        <div class="summary-row total">
          <span>Total Selected Stock</span>
          <span class="num">${formatNumber(grandTotal)} ${safeUnit}</span>
        </div>
      </div>`;

  const body = `
    <div class="kpi-grid"${kpiGridStyle}>${kpiCards}</div>
    ${sectionTables}
    ${summaryBlock}
    ${notesBlock}
    <div class="footer-sign">
      <div class="sign-line">Counted By</div>
      <div class="sign-line">Verified By</div>
    </div>
  `;

  return wrapPrintableDocument(
    state,
    `${heading} - ${formatDisplayDate(reportDate)}`,
    heading,
    'Report Date',
    `${formatDisplayDate(reportDate)} · ${unit}`,
    body
  );
}

