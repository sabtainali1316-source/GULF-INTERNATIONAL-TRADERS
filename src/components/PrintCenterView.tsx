import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Printer,
  Square,
} from 'lucide-react';
import { LedgerState } from '../types/ledger';
import {
  computeDailyCashLedger,
  computeMonthlyReport,
  computePartyBalances,
  computeStockReconciliation,
  formatDisplayDate,
  formatMonthLabel,
  formatNumber,
  formatPKR,
  generateDailyReportCsv,
  generateMonthlyReportCsv,
  getAllActiveDates,
  getKarachiShipmentTotalUnits,
  getKarachiTodayIso,
  getSaleGrossTotal,
  getServiceVarietyIds,
  getWastageLossValue,
} from '../utils/ledgerEngine';
import {
  buildCashLedgerReportHtml,
  buildCombinedReportPacketHtml,
  buildDailyReportHtml,
  buildExpensesReportHtml,
  buildInvoiceHtml,
  buildKarachiChallanHtml,
  buildKarachiShipmentsReportHtml,
  buildMonthlyReportHtml,
  buildOverviewReportHtml,
  buildPartiesReportHtml,
  buildPartyStatementHtml,
  buildSalesRegisterReportHtml,
  buildStockPurchasesReportHtml,
  buildWastageLogReportHtml,
  downloadPrintableHtml,
  PrintDocument,
  PrintPacketSectionId,
} from '../utils/printHelper';

interface PrintCenterViewProps {
  state: LedgerState;
  defaultDate: string;
  onExportJsonBackup: () => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
  onNotify: (message: string) => void;
}

const CORE_SECTIONS: PrintPacketSectionId[] = [
  'overview',
  'cash',
  'sales',
  'parties',
  'stock',
  'wastage',
  'karachi',
  'expenses',
  'daily',
  'monthly',
];

const DAILY_CLOSE_SECTIONS: PrintPacketSectionId[] = [
  'overview',
  'cash',
  'sales',
  'stock',
  'daily',
];

function downloadCsvFile(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const PrintCenterView: React.FC<PrintCenterViewProps> = ({
  state,
  defaultDate,
  onExportJsonBackup,
  onPrintReport,
  registerPrintHandler,
  onNotify,
}) => {
  const activeDates = useMemo(() => getAllActiveDates(state), [state]);
  const initialDate = useMemo(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(defaultDate)) return defaultDate;
    if (activeDates.length > 0) return activeDates[activeDates.length - 1];
    return getKarachiTodayIso();
  }, [defaultDate, activeDates]);

  const [reportDate, setReportDate] = useState<string>(initialDate);
  const [reportMonth, setReportMonth] = useState<string>(initialDate.slice(0, 7));
  const [scopeMode, setScopeMode] = useState<'day' | 'all'>('all');
  const [partiesFilter, setPartiesFilter] = useState<'ALL' | 'WITH_BALANCE'>('ALL');
  const [monthlyScope, setMonthlyScope] = useState<'all' | 'sales' | 'stock'>('all');
  const [includeCover, setIncludeCover] = useState<boolean>(true);
  const [selectedSections, setSelectedSections] = useState<Set<PrintPacketSectionId>>(
    () => new Set(CORE_SECTIONS)
  );

  // Single-record quick print selectors
  const partyBalances = useMemo(() => computePartyBalances(state), [state]);
  const [selectedPartyId, setSelectedPartyId] = useState<string>(
    () => partyBalances[0]?.party.id || ''
  );
  const [invoiceScope, setInvoiceScope] = useState<'day' | 'all'>('all');
  const sortedSales = useMemo(() => {
    const base =
      invoiceScope === 'day'
        ? state.sales.filter((s) => s.date === reportDate)
        : state.sales;
    return base
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.billNo.localeCompare(a.billNo));
  }, [state.sales, invoiceScope, reportDate]);
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const sortedShipments = useMemo(
    () =>
      (state.karachiShipments || [])
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date) || b.referenceNo.localeCompare(a.referenceNo)),
    [state.karachiShipments]
  );
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>('');

  useEffect(() => {
    if (!partyBalances.some((pb) => pb.party.id === selectedPartyId)) {
      setSelectedPartyId(partyBalances[0]?.party.id || '');
    }
  }, [partyBalances, selectedPartyId]);

  useEffect(() => {
    if (!sortedSales.some((s) => s.id === selectedSaleId)) {
      setSelectedSaleId(sortedSales[0]?.id || '');
    }
  }, [sortedSales, selectedSaleId]);

  useEffect(() => {
    if (!sortedShipments.some((k) => k.id === selectedShipmentId)) {
      setSelectedShipmentId(sortedShipments[0]?.id || '');
    }
  }, [sortedShipments, selectedShipmentId]);

  const dateFilter = scopeMode === 'day' ? reportDate : 'ALL';
  const serviceIds = useMemo(() => getServiceVarietyIds(state.varieties), [state.varieties]);
  const partyNameMap = useMemo(
    () => new Map(state.parties.map((p) => [p.id, p.name])),
    [state.parties]
  );

  // Live metrics per report row
  const metrics = useMemo(() => {
    const cashRows = computeDailyCashLedger(state);
    const matchedCash =
      scopeMode === 'day'
        ? cashRows.find((r) => r.date === reportDate)
        : cashRows[cashRows.length - 1];
    const cashClosing = matchedCash
      ? matchedCash.closingBalance
      : cashRows.length > 0
        ? cashRows[cashRows.length - 1].closingBalance
        : state.config.openingCashBalance;

    const scopedDeposits = state.deposits.filter((d) =>
      scopeMode === 'day' ? d.date === reportDate : true
    );
    const depositTotal = scopedDeposits.reduce((sum, d) => sum + d.amount, 0);

    const scopedSales = state.sales.filter((s) =>
      scopeMode === 'day' ? s.date === reportDate : true
    );
    const salesGross = scopedSales.reduce((sum, s) => sum + getSaleGrossTotal(s), 0);

    const scopedPayments = state.payments.filter((p) =>
      scopeMode === 'day' ? p.date === reportDate : true
    );

    const activeParties = partyBalances.filter((pb) =>
      partiesFilter === 'WITH_BALANCE' ? pb.closingBalance > 0 : true
    );
    const statementParties = partyBalances.filter((pb) =>
      partiesFilter === 'WITH_BALANCE'
        ? pb.closingBalance !== 0
        : pb.closingBalance !== 0 ||
          pb.totalSales > 0 ||
          pb.debtorReceipts > 0 ||
          pb.party.openingBalance !== 0
    );
    const totalReceivables = activeParties.reduce((sum, pb) => sum + pb.closingBalance, 0);

    const stockRows = computeStockReconciliation(
      state,
      scopeMode === 'day' ? reportDate : undefined
    );
    const closingStems = stockRows.reduce((sum, r) => sum + r.closingBalance, 0);
    const soldStems = stockRows.reduce((sum, r) => sum + r.sold, 0);

    const scopedPurchases = state.purchases.filter((p) =>
      scopeMode === 'day' ? p.date === reportDate : true
    );

    const varietyMap = new Map(state.varieties.map((v) => [v.id, v]));
    const scopedWastage = state.wastage.filter((w) =>
      scopeMode === 'day' ? w.date === reportDate : true
    );
    const wastageStems = scopedWastage.reduce((sum, w) => sum + w.units, 0);
    const wastageLossValue = scopedWastage.reduce(
      (sum, w) => sum + getWastageLossValue(w, varietyMap),
      0
    );

    const scopedKarachi = (state.karachiShipments || []).filter((k) =>
      scopeMode === 'day' ? k.date === reportDate : true
    );
    const karachiStems = scopedKarachi.reduce(
      (sum, k) => sum + getKarachiShipmentTotalUnits(k, serviceIds),
      0
    );

    const scopedExpenses = state.expenses.filter((e) =>
      scopeMode === 'day' ? e.date === reportDate : true
    );
    const expensesTotal = scopedExpenses.reduce((sum, e) => sum + e.amount, 0);

    const daySales = state.sales.filter((s) => s.date === reportDate);
    const daySalesGross = daySales.reduce((sum, s) => sum + getSaleGrossTotal(s), 0);
    const dayDepositsCount = state.deposits.filter((d) => d.date === reportDate).length;

    const monthly = computeMonthlyReport(state, reportMonth);

    return {
      cashClosing,
      depositsCount: scopedDeposits.length,
      depositTotal,
      salesCount: scopedSales.length,
      salesGross,
      paymentsCount: scopedPayments.length,
      partiesCount: activeParties.length,
      statementPartiesCount: statementParties.length,
      totalReceivables,
      closingStems,
      soldStems,
      purchasesCount: scopedPurchases.length,
      wastageCount: scopedWastage.length,
      wastageStems,
      wastageLossValue,
      karachiCount: scopedKarachi.length,
      karachiStems,
      expensesCount: scopedExpenses.length,
      expensesTotal,
      daySalesCount: daySales.length,
      daySalesGross,
      dayDepositsCount,
      monthlyBills: monthly.billCount,
      monthlyGross: monthly.totalSalesGross,
      monthlySoldStems: monthly.stockTotals.sold,
      monthlyClosingStems: monthly.stockTotals.closingBalance,
      invoiceCount: scopedSales.length,
    };
  }, [state, scopeMode, reportDate, reportMonth, partiesFilter, partyBalances, serviceIds]);

  const orderedSelectedSections = useMemo(() => {
    const order: PrintPacketSectionId[] = [
      'overview',
      'cash',
      'sales',
      'parties',
      'stock',
      'wastage',
      'karachi',
      'expenses',
      'daily',
      'monthly',
      'partyStatements',
      'dayInvoices',
    ];
    return order.filter((id) => selectedSections.has(id));
  }, [selectedSections]);

  const estimatedPageCount = useMemo(() => {
    let count = includeCover ? 1 : 0;
    for (const id of orderedSelectedSections) {
      if (id === 'partyStatements') count += metrics.statementPartiesCount;
      else if (id === 'dayInvoices') count += metrics.invoiceCount;
      else count += 1;
    }
    return count;
  }, [orderedSelectedSections, includeCover, metrics.statementPartiesCount, metrics.invoiceCount]);

  const toggleSection = (id: PrintPacketSectionId) => {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const buildPacket = useCallback(() => {
    return buildCombinedReportPacketHtml(state, {
      sections: orderedSelectedSections,
      reportDate,
      reportMonth,
      scopeMode,
      partiesFilter,
      monthlyScope,
      includeCover,
    });
  }, [
    state,
    orderedSelectedSections,
    reportDate,
    reportMonth,
    scopeMode,
    partiesFilter,
    monthlyScope,
    includeCover,
  ]);

  const handlePrintPacket = useCallback(() => {
    if (orderedSelectedSections.length === 0) {
      onNotify('Select at least one report section to print');
      return;
    }
    const html = buildPacket();
    const scopeTag = scopeMode === 'day' ? reportDate : `full-${reportDate}`;
    onPrintReport({
      title: `Complete Ledger Report Packet — ${formatDisplayDate(reportDate)}`,
      subtitle: `${orderedSelectedSections.length} section(s) · ${estimatedPageCount} printable sheet(s) · ${scopeMode === 'day' ? 'Selected Day' : 'All Dates'}`,
      filename: `gulf-complete-report-packet-${scopeTag}.html`,
      html,
    });
  }, [
    orderedSelectedSections.length,
    buildPacket,
    scopeMode,
    reportDate,
    estimatedPageCount,
    onPrintReport,
    onNotify,
  ]);

  useEffect(() => {
    registerPrintHandler(handlePrintPacket);
  }, [registerPrintHandler, handlePrintPacket]);

  const handleDownloadPacket = () => {
    if (orderedSelectedSections.length === 0) {
      onNotify('Select at least one report section to download');
      return;
    }
    const html = buildPacket();
    const scopeTag = scopeMode === 'day' ? reportDate : `full-${reportDate}`;
    downloadPrintableHtml(`gulf-complete-report-packet-${scopeTag}.html`, html);
    onNotify('Downloaded complete printable report packet (.html)');
  };

  const handleDownloadDailyCsv = () => {
    const csv = generateDailyReportCsv(state, reportDate);
    downloadCsvFile(`gulf-daily-report-${reportDate}.csv`, csv);
    onNotify(`Downloaded Daily Report CSV (${formatDisplayDate(reportDate)})`);
  };

  const handleDownloadMonthlyCsv = () => {
    const csv = generateMonthlyReportCsv(state, reportMonth);
    downloadCsvFile(`gulf-monthly-sales-stock-report-${reportMonth}.csv`, csv);
    onNotify(`Downloaded Monthly Report CSV (${formatMonthLabel(reportMonth)})`);
  };

  const handleDownloadAllFourBackups = () => {
    const html = buildPacket();
    const scopeTag = scopeMode === 'day' ? reportDate : `full-${reportDate}`;
    if (orderedSelectedSections.length > 0) {
      downloadPrintableHtml(`gulf-complete-report-packet-${scopeTag}.html`, html);
    }
    window.setTimeout(() => {
      downloadCsvFile(
        `gulf-daily-report-${reportDate}.csv`,
        generateDailyReportCsv(state, reportDate)
      );
    }, 220);
    window.setTimeout(() => {
      downloadCsvFile(
        `gulf-monthly-sales-stock-report-${reportMonth}.csv`,
        generateMonthlyReportCsv(state, reportMonth)
      );
    }, 440);
    window.setTimeout(() => {
      onExportJsonBackup();
    }, 660);
    onNotify('Downloading daily archive bundle (HTML packet, Daily CSV, Monthly CSV, JSON backup)');
  };

  // Individual report builders
  const openOrDownloadSingle = (
    id: PrintPacketSectionId,
    action: 'print' | 'download'
  ) => {
    const scopeSuffix = scopeMode === 'day' ? reportDate : 'all-dates';
    let doc: PrintDocument;

    switch (id) {
      case 'overview':
        doc = {
          title: `Overview Summary — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-overview-${scopeSuffix}.html`,
          html: buildOverviewReportHtml(state, dateFilter),
        };
        break;
      case 'cash':
        doc = {
          title: `Cash Ledger & Deposits — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-cash-ledger-${scopeSuffix}.html`,
          html: buildCashLedgerReportHtml(state, {
            selectedDate: dateFilter,
            selectedChannel: 'ALL',
          }),
        };
        break;
      case 'sales':
        doc = {
          title: `Sales & Billing Register — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-sales-register-${scopeSuffix}.html`,
          html: buildSalesRegisterReportHtml(state, {
            dateFilter,
            modeFilter: 'ALL',
            searchQuery: '',
          }),
        };
        break;
      case 'parties':
        doc = {
          title: `Parties & Debtors — ${partiesFilter === 'WITH_BALANCE' ? 'With Balance' : 'All Accounts'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-parties-ledger-${reportDate}.html`,
          html: buildPartiesReportHtml(state, {
            filterMode: partiesFilter,
            searchQuery: '',
          }),
        };
        break;
      case 'stock':
        doc = {
          title: `Stock & Purchases — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-stock-purchases-${scopeSuffix}.html`,
          html: buildStockPurchasesReportHtml(state, { dateFilter }),
        };
        break;
      case 'wastage':
        doc = {
          title: `Wastage & Damage Log — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-wastage-log-${scopeSuffix}.html`,
          html: buildWastageLogReportHtml(state, { dateFilter }),
        };
        break;
      case 'karachi':
        doc = {
          title: `Shipments to Karachi — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-karachi-shipments-${scopeSuffix}.html`,
          html: buildKarachiShipmentsReportHtml(state, { dateFilter }),
        };
        break;
      case 'expenses':
        doc = {
          title: `Expenses Register — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-expenses-${scopeSuffix}.html`,
          html: buildExpensesReportHtml(state, {
            categoryFilter: 'ALL',
            dateFilter,
          }),
        };
        break;
      case 'daily':
        doc = {
          title: `Daily Report — ${formatDisplayDate(reportDate)}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-daily-report-${reportDate}.html`,
          html: buildDailyReportHtml(state, reportDate),
        };
        break;
      case 'monthly':
        doc = {
          title: `Monthly Report — ${formatMonthLabel(reportMonth)}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-monthly-${monthlyScope}-report-${reportMonth}.html`,
          html: buildMonthlyReportHtml(state, reportMonth, monthlyScope),
        };
        break;
      case 'partyStatements':
        doc = {
          title: `All Credit Party Statements (${metrics.statementPartiesCount})`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-all-party-statements-${reportDate}.html`,
          html: buildCombinedReportPacketHtml(state, {
            sections: ['partyStatements'],
            reportDate,
            reportMonth,
            scopeMode,
            partiesFilter,
            monthlyScope,
            includeCover: false,
          }),
        };
        break;
      case 'dayInvoices':
        doc = {
          title: `Sale Invoices (${metrics.invoiceCount}) — ${scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All Dates'}`,
          subtitle: `${state.config.companyName} · ${state.config.branchName}`,
          filename: `gulf-sale-invoices-${scopeSuffix}.html`,
          html: buildCombinedReportPacketHtml(state, {
            sections: ['dayInvoices'],
            reportDate,
            reportMonth,
            scopeMode,
            partiesFilter,
            monthlyScope,
            includeCover: false,
          }),
        };
        break;
    }

    if (action === 'print') {
      onPrintReport(doc);
    } else {
      downloadPrintableHtml(doc.filename, doc.html);
      onNotify(`Saved ${doc.filename}`);
    }
  };

  const coreReportRows: {
    id: PrintPacketSectionId;
    index: string;
    title: string;
    description: string;
    scopeText: string;
    figurePrimary: string;
    figureSecondary: string;
    extraCsv?: () => void;
  }[] = [
    {
      id: 'overview',
      index: '01',
      title: 'Overview Summary',
      description: 'Branch cash summary, sales snapshot, deposits & stock overview',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `PKR ${formatPKR(metrics.cashClosing)}`,
      figureSecondary: 'Cash closing',
    },
    {
      id: 'cash',
      index: '02',
      title: 'Cash Ledger & Deposits',
      description: 'Daily cash flow plus BAH, MBL, JazzCash & counter deposits',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `PKR ${formatPKR(metrics.depositTotal)}`,
      figureSecondary: `${formatNumber(metrics.depositsCount)} slips`,
    },
    {
      id: 'sales',
      index: '03',
      title: 'Sales & Billing Register',
      description: 'Cash & credit sale invoices with debtor recovery log',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `PKR ${formatPKR(metrics.salesGross)}`,
      figureSecondary: `${formatNumber(metrics.salesCount)} bills · ${formatNumber(metrics.paymentsCount)} receipts`,
    },
    {
      id: 'parties',
      index: '04',
      title: 'Parties & Debtors Summary',
      description: 'Opening balances, month sales, receipts & closing receivables',
      scopeText: partiesFilter === 'WITH_BALANCE' ? 'With balance' : 'All accounts',
      figurePrimary: `PKR ${formatPKR(metrics.totalReceivables)}`,
      figureSecondary: `${formatNumber(metrics.partiesCount)} accounts`,
    },
    {
      id: 'stock',
      index: '05',
      title: 'Stock & Purchases',
      description: 'Variety stock reconciliation, AWB shipments & wastage entries',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `${formatNumber(metrics.closingStems)} stems`,
      figureSecondary: `${formatNumber(metrics.soldStems)} sold · ${formatNumber(metrics.purchasesCount)} AWBs`,
    },
    {
      id: 'wastage',
      index: '06',
      title: 'Wastage & Damage Log',
      description: 'Detailed damaged stems register, loss value, breakdown & claims',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `${formatNumber(metrics.wastageStems)} stems`,
      figureSecondary: `PKR ${formatPKR(metrics.wastageLossValue)} · ${formatNumber(metrics.wastageCount)} entries`,
    },
    {
      id: 'karachi',
      index: '07',
      title: 'Shipments to Karachi',
      description: 'Lahore to Karachi outbound stock dispatch register',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `${formatNumber(metrics.karachiStems)} stems`,
      figureSecondary: `${formatNumber(metrics.karachiCount)} dispatches`,
    },
    {
      id: 'expenses',
      index: '08',
      title: 'Expenses Register',
      description: 'Recorded expense vouchers & category-wise totals',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `PKR ${formatPKR(metrics.expensesTotal)}`,
      figureSecondary: `${formatNumber(metrics.expensesCount)} vouchers`,
    },
    {
      id: 'daily',
      index: '09',
      title: 'Daily Business Report',
      description: 'Debit buyers, cash buyers, stock reconciliation & deposits',
      scopeText: formatDisplayDate(reportDate),
      figurePrimary: `PKR ${formatPKR(metrics.daySalesGross)}`,
      figureSecondary: `${formatNumber(metrics.daySalesCount)} bills · ${formatNumber(metrics.dayDepositsCount)} deposits`,
      extraCsv: handleDownloadDailyCsv,
    },
    {
      id: 'monthly',
      index: '10',
      title: 'Monthly Sales & Stock Report',
      description: 'Day-by-day movement, variety sales, party recovery & stock',
      scopeText: formatMonthLabel(reportMonth),
      figurePrimary: `PKR ${formatPKR(metrics.monthlyGross)}`,
      figureSecondary: `${formatNumber(metrics.monthlyBills)} bills · ${formatNumber(metrics.monthlySoldStems)} stems`,
      extraCsv: handleDownloadMonthlyCsv,
    },
  ];

  const detailedRows: {
    id: PrintPacketSectionId;
    index: string;
    title: string;
    description: string;
    scopeText: string;
    figurePrimary: string;
    figureSecondary: string;
    empty: boolean;
  }[] = [
    {
      id: 'partyStatements',
      index: '11',
      title: 'Individual Party Statements',
      description: 'Separate ledger statement page for every active credit party',
      scopeText: partiesFilter === 'WITH_BALANCE' ? 'Non-zero only' : 'Active accounts',
      figurePrimary: `${formatNumber(metrics.statementPartiesCount)} sheets`,
      figureSecondary: '1 page per party',
      empty: metrics.statementPartiesCount === 0,
    },
    {
      id: 'dayInvoices',
      index: '12',
      title: 'Individual Sale Invoices',
      description: 'Separate printed invoice page for each sale bill in scope',
      scopeText: scopeMode === 'day' ? formatDisplayDate(reportDate) : 'All dates',
      figurePrimary: `${formatNumber(metrics.invoiceCount)} bills`,
      figureSecondary: '1 page per bill',
      empty: metrics.invoiceCount === 0,
    },
  ];

  const selectedPartyObj = partyBalances.find((pb) => pb.party.id === selectedPartyId) || null;
  const selectedSaleObj = sortedSales.find((s) => s.id === selectedSaleId) || null;
  const selectedShipmentObj = sortedShipments.find((k) => k.id === selectedShipmentId) || null;

  return (
    <div className="space-y-6">
      {/* Top Date, Month & Packet Control Bar */}
      <div className="no-print rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="print-center-date"
                className="block text-xs font-medium text-slate-400"
              >
                Report Date
              </label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  id="print-center-date"
                  type="date"
                  value={reportDate}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setReportDate(e.target.value);
                    setReportMonth(e.target.value.slice(0, 7));
                  }}
                  className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
                {activeDates.length > 0 && (
                  <select
                    aria-label="Jump to recorded date"
                    value={activeDates.includes(reportDate) ? reportDate : ''}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setReportDate(e.target.value);
                      setReportMonth(e.target.value.slice(0, 7));
                    }}
                    className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">Active dates...</option>
                    {activeDates
                      .slice()
                      .reverse()
                      .map((d) => (
                        <option key={d} value={d}>
                          {formatDisplayDate(d)}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="print-center-month"
                className="block text-xs font-medium text-slate-400"
              >
                Monthly Report
              </label>
              <input
                id="print-center-month"
                type="month"
                value={reportMonth}
                onChange={(e) => {
                  if (e.target.value) setReportMonth(e.target.value);
                }}
                className="mt-1 h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-400">
                Ledger Date Scope
              </span>
              <div
                role="tablist"
                aria-label="Ledger report scope"
                className="mt-1 flex h-9 items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={scopeMode === 'day'}
                  onClick={() => setScopeMode('day')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    scopeMode === 'day'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Selected Day
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={scopeMode === 'all'}
                  onClick={() => setScopeMode('all')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    scopeMode === 'all'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All Dates
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPacket}
              disabled={orderedSelectedSections.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-300" />
              Save Packet (.html)
            </button>
            <button
              type="button"
              onClick={handlePrintPacket}
              disabled={orderedSelectedSections.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print All Selected ({orderedSelectedSections.length})
            </button>
          </div>
        </div>
      </div>

      {/* Daily Manual Save Bundle Strip */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              End-of-Day Manual Save &amp; Backup
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              Save printable sheets, Excel CSV files, and a restorable JSON backup to your device for {formatDisplayDate(reportDate)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadAllFourBackups}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
          >
            <PackageCheck className="h-4 w-4 text-emerald-400" />
            Download All 4 Files
          </button>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-800 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
          <div className="flex flex-col justify-between gap-3 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FileText className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Combined Report Packet</span>
              </div>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {orderedSelectedSections.length} sections · {estimatedPageCount} printable sheets (.html / PDF)
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadPacket}
              disabled={orderedSelectedSections.length === 0}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save HTML Packet
            </button>
          </div>

          <div className="flex flex-col justify-between gap-3 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FileSpreadsheet className="h-4 w-4 text-sky-400 shrink-0" />
                <span>Daily Report CSV</span>
              </div>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                Excel spreadsheet for {formatDisplayDate(reportDate)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadDailyCsv}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save Daily CSV
            </button>
          </div>

          <div className="flex flex-col justify-between gap-3 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FileSpreadsheet className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Monthly Report CSV</span>
              </div>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                Sales &amp; stock summary for {formatMonthLabel(reportMonth)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadMonthlyCsv}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save Monthly CSV
            </button>
          </div>

          <div className="flex flex-col justify-between gap-3 px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FileJson className="h-4 w-4 text-slate-300 shrink-0" />
                <span>Full Ledger Backup</span>
              </div>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                Complete restorable database snapshot (.json)
              </p>
            </div>
            <button
              type="button"
              onClick={onExportJsonBackup}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save JSON Backup
            </button>
          </div>
        </div>
      </section>

      {/* Unified All-Reports Checklist Table (Overview -> Monthly Report) */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              All Ledger Reports (Overview to Monthly Report)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {orderedSelectedSections.length} of 11 selected · {estimatedPageCount} total printable sheets · Open any sheet individually or combine checked reports into one PDF
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 pr-2 text-slate-300 select-none">
              <input
                type="checkbox"
                checked={includeCover}
                onChange={(e) => setIncludeCover(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Cover page
            </label>
            <button
              type="button"
              onClick={() => setSelectedSections(new Set(CORE_SECTIONS))}
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap"
            >
              All Core (9)
            </button>
            <button
              type="button"
              onClick={() => setSelectedSections(new Set(DAILY_CLOSE_SECTIONS))}
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap"
            >
              Daily Close (5)
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedSections(
                  new Set([...CORE_SECTIONS, 'partyStatements', 'dayInvoices'])
                )
              }
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap"
            >
              Everything (11)
            </button>
            <button
              type="button"
              onClick={() => setSelectedSections(new Set())}
              className="rounded-md border border-slate-800 px-2.5 py-1.5 font-medium text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="w-12 px-4 py-2.5 text-center font-semibold">Include</th>
                <th className="px-3 py-2.5 font-semibold">Report Section</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Scope / Filter</th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Live Snapshot</th>
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {coreReportRows.map((row) => {
                const checked = selectedSections.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={`transition hover:bg-slate-800/40 ${
                      checked ? '' : 'opacity-65'
                    }`}
                  >
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleSection(row.id)}
                        aria-label={`Include ${row.title} in combined packet`}
                        aria-pressed={checked}
                        className="inline-flex items-center justify-center rounded p-1 text-slate-300 transition hover:text-white"
                      >
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-600" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSection(row.id)}
                        className="text-left"
                      >
                        <div className="font-medium text-slate-100">
                          <span className="mr-2 font-mono text-slate-500 tabular-nums">
                            {row.index}.
                          </span>
                          {row.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {row.description}
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-300">
                      {row.id === 'parties' ? (
                        <div className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 p-0.5">
                          <button
                            type="button"
                            onClick={() => setPartiesFilter('ALL')}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                              partiesFilter === 'ALL'
                                ? 'bg-slate-800 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => setPartiesFilter('WITH_BALANCE')}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                              partiesFilter === 'WITH_BALANCE'
                                ? 'bg-slate-800 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            With Balance
                          </button>
                        </div>
                      ) : row.id === 'monthly' ? (
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-slate-300">{row.scopeText}</span>
                          <div className="inline-flex w-fit items-center gap-1 rounded-md border border-slate-800 bg-slate-950 p-0.5">
                            {(
                              [
                                { id: 'all', label: 'Full' },
                                { id: 'sales', label: 'Sales' },
                                { id: 'stock', label: 'Stock' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setMonthlyScope(opt.id)}
                                className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                                  monthlyScope === opt.id
                                    ? 'bg-slate-800 text-white'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">{row.scopeText}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="font-mono font-semibold text-white tabular-nums">
                        {row.figurePrimary}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {row.figureSecondary}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.extraCsv && (
                          <button
                            type="button"
                            onClick={row.extraCsv}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
                            CSV
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openOrDownloadSingle(row.id, 'download')}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5 text-slate-400" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => openOrDownloadSingle(row.id, 'print')}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-white transition hover:bg-slate-700 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5 text-emerald-400" />
                          Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {/* Subheader for optional multi-page attachments */}
              <tr className="bg-slate-950/70">
                <td colSpan={5} className="px-4 py-2 text-[11px] font-semibold text-slate-400">
                  Optional Detailed Multi-Page Attachments (unchecked by default to keep packet compact)
                </td>
              </tr>

              {detailedRows.map((row) => {
                const checked = selectedSections.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={`transition hover:bg-slate-800/40 ${
                      checked ? '' : 'opacity-70'
                    }`}
                  >
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleSection(row.id)}
                        disabled={row.empty}
                        aria-label={`Include ${row.title} in combined packet`}
                        aria-pressed={checked}
                        className="inline-flex items-center justify-center rounded p-1 text-slate-300 transition hover:text-white disabled:opacity-30"
                      >
                        {checked && !row.empty ? (
                          <CheckSquare className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-600" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        disabled={row.empty}
                        onClick={() => toggleSection(row.id)}
                        className="text-left disabled:cursor-not-allowed"
                      >
                        <div className="font-medium text-slate-100">
                          <span className="mr-2 font-mono text-slate-500 tabular-nums">
                            {row.index}.
                          </span>
                          {row.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {row.description}
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-300">
                      {row.scopeText}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="font-mono font-semibold text-white tabular-nums">
                        {row.figurePrimary}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {row.figureSecondary}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={row.empty}
                          onClick={() => openOrDownloadSingle(row.id, 'download')}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-35 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5 text-slate-400" />
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={row.empty}
                          onClick={() => openOrDownloadSingle(row.id, 'print')}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-white transition hover:bg-slate-700 disabled:opacity-35 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5 text-emerald-400" />
                          Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Single-Record Quick Print (Individual Party Statement, Sale Bill & Karachi Challan) */}
      <div
        className={`grid grid-cols-1 gap-6 items-stretch ${
          sortedShipments.length > 0 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
        }`}
      >
        {/* Single Party Ledger Statement */}
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Single Party Statement
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Print or save one credit buyer&apos;s full running balance ledger.
            </p>
            <select
              aria-label="Choose credit party"
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="mt-3 h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              {partyBalances.map((pb) => (
                <option key={pb.party.id} value={pb.party.id}>
                  #{pb.party.srNo} — {pb.party.name} (Bal: PKR {formatPKR(pb.closingBalance)})
                </option>
              ))}
              {partyBalances.length === 0 && <option value="">No credit parties saved</option>}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!selectedPartyObj}
              onClick={() => {
                if (!selectedPartyObj) return;
                const html = buildPartyStatementHtml(state, selectedPartyObj);
                const slug = selectedPartyObj.party.name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '');
                downloadPrintableHtml(`gulf-statement-${slug || selectedPartyObj.party.srNo}.html`, html);
                onNotify(`Saved statement for ${selectedPartyObj.party.name}`);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save .html
            </button>
            <button
              type="button"
              disabled={!selectedPartyObj}
              onClick={() => {
                if (!selectedPartyObj) return;
                const html = buildPartyStatementHtml(state, selectedPartyObj);
                const slug = selectedPartyObj.party.name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '');
                onPrintReport({
                  title: `Party Statement — ${selectedPartyObj.party.name}`,
                  subtitle: `Sr #${selectedPartyObj.party.srNo} · Closing PKR ${formatPKR(selectedPartyObj.closingBalance)}`,
                  filename: `gulf-statement-${slug || selectedPartyObj.party.srNo}.html`,
                  html,
                });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-emerald-400" />
              Print Statement
            </button>
          </div>
        </section>

        {/* Single Sale Invoice */}
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Single Sale Invoice
              </h3>
              <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setInvoiceScope('day')}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    invoiceScope === 'day'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Day
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceScope('all')}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    invoiceScope === 'all'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All
                </button>
              </div>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Print or save an individual customer bill.
            </p>
            <select
              aria-label="Choose sale bill"
              value={selectedSaleId}
              onChange={(e) => setSelectedSaleId(e.target.value)}
              className="mt-3 h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              {sortedSales.map((s) => {
                const partyLabel =
                  s.mode === 'cash'
                    ? 'Cash Buyer'
                    : partyNameMap.get(s.partyId) || s.partyId;
                return (
                  <option key={s.id} value={s.id}>
                    Bill #{s.billNo} · {formatDisplayDate(s.date)} · {partyLabel} (PKR{' '}
                    {formatPKR(getSaleGrossTotal(s))})
                  </option>
                );
              })}
              {sortedSales.length === 0 && (
                <option value="">No bills found for this filter</option>
              )}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!selectedSaleObj}
              onClick={() => {
                if (!selectedSaleObj) return;
                const html = buildInvoiceHtml(state, selectedSaleObj);
                downloadPrintableHtml(`gulf-invoice-${selectedSaleObj.billNo}.html`, html);
                onNotify(`Saved Bill #${selectedSaleObj.billNo}`);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Save .html
            </button>
            <button
              type="button"
              disabled={!selectedSaleObj}
              onClick={() => {
                if (!selectedSaleObj) return;
                const html = buildInvoiceHtml(state, selectedSaleObj);
                onPrintReport({
                  title: `Sale Invoice #${selectedSaleObj.billNo}`,
                  subtitle: `${formatDisplayDate(selectedSaleObj.date)} · PKR ${formatPKR(getSaleGrossTotal(selectedSaleObj))}`,
                  filename: `gulf-invoice-${selectedSaleObj.billNo}.html`,
                  html,
                });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-emerald-400" />
              Print Invoice
            </button>
          </div>
        </section>

        {/* Single Karachi Dispatch Challan (shown when shipments exist) */}
        {sortedShipments.length > 0 && (
          <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Karachi Dispatch Challan
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Print or save an individual Lahore → Karachi dispatch note.
              </p>
              <select
                aria-label="Choose Karachi shipment"
                value={selectedShipmentId}
                onChange={(e) => setSelectedShipmentId(e.target.value)}
                className="mt-3 h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {sortedShipments.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.referenceNo} · {formatDisplayDate(k.date)} (
                    {formatNumber(getKarachiShipmentTotalUnits(k, serviceIds))} stems)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!selectedShipmentObj}
                onClick={() => {
                  if (!selectedShipmentObj) return;
                  const html = buildKarachiChallanHtml(state, selectedShipmentObj);
                  downloadPrintableHtml(
                    `gulf-challan-${selectedShipmentObj.referenceNo}.html`,
                    html
                  );
                  onNotify(`Saved challan ${selectedShipmentObj.referenceNo}`);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Save .html
              </button>
              <button
                type="button"
                disabled={!selectedShipmentObj}
                onClick={() => {
                  if (!selectedShipmentObj) return;
                  const html = buildKarachiChallanHtml(state, selectedShipmentObj);
                  onPrintReport({
                    title: `Karachi Challan — ${selectedShipmentObj.referenceNo}`,
                    subtitle: `${formatDisplayDate(selectedShipmentObj.date)} · ${selectedShipmentObj.transportMode}`,
                    filename: `gulf-challan-${selectedShipmentObj.referenceNo}.html`,
                    html,
                  });
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 text-emerald-400" />
                Print Challan
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
