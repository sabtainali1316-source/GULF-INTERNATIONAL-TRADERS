import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Search,
} from 'lucide-react';
import { LedgerState } from '../types/ledger';
import {
  computeMonthlyReport,
  formatDisplayDate,
  formatMonthLabel,
  formatNumber,
  formatPKR,
  generateMonthlyReportCsv,
  getAllActiveMonths,
  getPurchaseTotalCost,
  getPurchaseTotalUnits,
  getServiceVarietyIds,
  MonthlyDailyRow,
} from '../utils/ledgerEngine';
import { buildMonthlyReportHtml, PrintDocument } from '../utils/printHelper';

type ReportScope = 'all' | 'sales' | 'stock';
type VarietySort = 'revenue' | 'stems' | 'rate';

interface MonthlyReportViewProps {
  state: LedgerState;
  defaultDate: string;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [rawY, rawM] = monthKey.split('-').map(Number);
  const year = rawY && rawY >= 1970 && rawY <= 2100 ? rawY : 2026;
  const month = rawM && rawM >= 1 && rawM <= 12 ? rawM : 12;
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  state,
  defaultDate,
  onPrintReport,
  registerPrintHandler,
}) => {
  const activeMonths = useMemo(() => getAllActiveMonths(state), [state]);
  const initialMonth = useMemo(() => {
    if (activeMonths.length > 0) return activeMonths[activeMonths.length - 1];
    if (/^\d{4}-\d{2}-\d{2}$/.test(defaultDate)) return defaultDate.slice(0, 7);
    return '2026-12';
  }, [activeMonths, defaultDate]);

  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonth);
  const [scope, setScope] = useState<ReportScope>('all');
  const [showAllCalendarDays, setShowAllCalendarDays] = useState(false);
  const [showAllParties, setShowAllParties] = useState(false);
  const [showAllVarieties, setShowAllVarieties] = useState(false);
  const [partySearch, setPartySearch] = useState('');
  const [stockSearch, setStockSearch] = useState('');
  const [varietySort, setVarietySort] = useState<VarietySort>('revenue');
  const [hoveredDay, setHoveredDay] = useState<MonthlyDailyRow | null>(null);

  const report = useMemo(
    () => computeMonthlyReport(state, selectedMonth),
    [state, selectedMonth]
  );

  const serviceIds = useMemo(() => getServiceVarietyIds(state.varieties), [state.varieties]);
  const varietyNameMap = useMemo(
    () => new Map(state.varieties.map((v) => [v.id, v.name])),
    [state.varieties]
  );

  const handlePrint = useCallback(() => {
    const html = buildMonthlyReportHtml(state, selectedMonth, scope);
    const label =
      scope === 'sales'
        ? 'Monthly Sales Report'
        : scope === 'stock'
          ? 'Monthly Stock Report'
          : 'Monthly Sales & Stock Report';
    onPrintReport({
      title: `${label} — ${report.monthLabel}`,
      subtitle: `${formatDisplayDate(report.monthStart)} to ${formatDisplayDate(report.monthEnd)} · ${state.config.companyName}`,
      filename: `gulf-monthly-${scope}-report-${selectedMonth}.html`,
      html,
    });
  }, [state, selectedMonth, scope, report.monthLabel, report.monthStart, report.monthEnd, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleExportCsv = () => {
    const csv = generateMonthlyReportCsv(state, selectedMonth);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gulf-monthly-sales-stock-report-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const visibleDailyRows = useMemo(
    () => (showAllCalendarDays ? report.dailyRows : report.dailyRows.filter((d) => d.hasActivity)),
    [report.dailyRows, showAllCalendarDays]
  );

  const soldVarietyRows = useMemo(() => {
    const base = report.stockRows.filter((r) => r.sold > 0 || r.salesRevenue > 0);
    return base.slice().sort((a, b) => {
      if (varietySort === 'stems') return b.sold - a.sold || b.salesRevenue - a.salesRevenue;
      if (varietySort === 'rate') return b.avgSaleRate - a.avgSaleRate || b.sold - a.sold;
      return b.salesRevenue - a.salesRevenue || b.sold - a.sold;
    });
  }, [report.stockRows, varietySort]);

  const filteredPartyRows = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    return report.partyRows.filter((r) => {
      if (!showAllParties && !r.hasActivity && r.openingBalance === 0 && r.closingBalance === 0) {
        return false;
      }
      if (!showAllParties && !r.hasActivity && q.length === 0) {
        return false;
      }
      if (!q) return true;
      return (
        r.party.name.toLowerCase().includes(q) ||
        String(r.party.srNo).includes(q) ||
        (r.party.city || '').toLowerCase().includes(q)
      );
    });
  }, [report.partyRows, showAllParties, partySearch]);

  const filteredPartyTotals = useMemo(
    () =>
      filteredPartyRows.reduce(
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
      ),
    [filteredPartyRows]
  );

  const filteredStockRows = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return report.stockRows.filter((r) => {
      const hasStockMovement =
        r.opening !== 0 ||
        r.purchased > 0 ||
        r.sold > 0 ||
        r.sentToKarachi > 0 ||
        r.wastage > 0 ||
        r.closingBalance !== 0;
      if (!showAllVarieties && !hasStockMovement) return false;
      if (!q) return true;
      return (
        r.variety.name.toLowerCase().includes(q) ||
        r.variety.shortLabel.toLowerCase().includes(q)
      );
    });
  }, [report.stockRows, showAllVarieties, stockSearch]);

  const filteredStockTotals = useMemo(
    () =>
      filteredStockRows.reduce(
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
      ),
    [filteredStockRows]
  );

  const monthPurchases = useMemo(
    () =>
      state.purchases
        .filter((p) => p.date >= report.monthStart && p.date <= report.monthEnd)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date)),
    [state.purchases, report.monthStart, report.monthEnd]
  );

  const monthWastage = useMemo(
    () =>
      state.wastage
        .filter((w) => w.date >= report.monthStart && w.date <= report.monthEnd)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date)),
    [state.wastage, report.monthStart, report.monthEnd]
  );

  const maxDailySales = useMemo(
    () => Math.max(1, ...report.dailyRows.map((d) => d.totalSalesGross)),
    [report.dailyRows]
  );

  const sellThroughPct =
    report.stockTotals.totalAvailable > 0
      ? (report.stockTotals.sold / report.stockTotals.totalAvailable) * 100
      : 0;

  const activePartyCount = useMemo(
    () => report.partyRows.filter((r) => r.hasActivity).length,
    [report.partyRows]
  );

  const showSales = scope === 'all' || scope === 'sales';
  const showStock = scope === 'all' || scope === 'stock';
  const highlightedDay = hoveredDay ?? report.peakSalesDay;

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setHoveredDay(null);
                setSelectedMonth((prev) => shiftMonth(prev, -1));
              }}
              title="Previous month"
              aria-label="Previous month"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) {
                  setHoveredDay(null);
                  setSelectedMonth(e.target.value);
                }
              }}
              aria-label="Select report month"
              className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setHoveredDay(null);
                setSelectedMonth((prev) => shiftMonth(prev, 1));
              }}
              title="Next month"
              aria-label="Next month"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {activeMonths.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              {activeMonths.map((mk) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => {
                    setHoveredDay(null);
                    setSelectedMonth(mk);
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    selectedMonth === mk
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {formatMonthLabel(mk)}
                </button>
              ))}
            </div>
          )}

          {/* Section Switcher */}
          <div
            role="tablist"
            aria-label="Report section filter"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1"
          >
            {(
              [
                { id: 'all', label: 'Full Report' },
                { id: 'sales', label: 'Sales Only' },
                { id: 'stock', label: 'Stock Only' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={scope === tab.id}
                onClick={() => setScope(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  scope === tab.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5 text-slate-300" />
            Print Report
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Monthly CSV
          </button>
        </div>
      </div>

      {/* Report Header & Unified KPI Strip */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div>
            <p className="text-xs font-medium text-emerald-400">
              {state.config.companyName} · {state.config.branchName}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-white">
              {report.monthLabel} — {scope === 'sales' ? 'Sales Report' : scope === 'stock' ? 'Stock Report' : 'Sales & Stock Report'}
            </h2>
            <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
              {formatDisplayDate(report.monthStart)} to {formatDisplayDate(report.monthEnd)}
              <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
              {report.activeDaysCount} of {report.daysInMonth} days active
              {report.billCount > 0 && (
                <>
                  <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                  Avg daily sale: PKR {formatPKR(report.avgDailySales)}
                  <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                  Avg bill: PKR {formatPKR(report.avgBillValue)}
                </>
              )}
              {report.topVariety && (
                <>
                  <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                  Top variety: {report.topVariety.variety.name} ({formatNumber(report.topVariety.sold)} stems)
                </>
              )}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-slate-400">Currency</p>
            <p className="font-mono text-sm font-semibold text-slate-200">{state.config.currency}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-800 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-400">Total Gross Sales</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
              {formatPKR(report.totalSalesGross)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              {formatNumber(report.billCount)} bills · Cash {formatPKR(report.cashSalesGross)} · Credit {formatPKR(report.creditSalesGross)}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-400">Cash Collected (Month)</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {formatPKR(report.totalCollected)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              At sale {formatPKR(report.cashCollectedAtSale)} · Receipts {formatPKR(report.debtorReceipts)}
              {report.totalDiscounts > 0 ? ` · Disc ${formatPKR(report.totalDiscounts)}` : ''}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-400">Flower Stems Sold</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
              {formatNumber(report.stockTotals.sold)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              Of {formatNumber(report.stockTotals.totalAvailable)} available · {sellThroughPct.toFixed(1)}% sold
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-400">Closing Chiller Stock</p>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                report.stockTotals.closingBalance < 0 ? 'text-rose-400' : 'text-white'
              }`}
            >
              {formatNumber(report.stockTotals.closingBalance)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              In +{formatNumber(report.stockTotals.purchased)} · KHI −{formatNumber(report.stockTotals.sentToKarachi)} · Waste −{formatNumber(report.stockTotals.wastage)}
            </p>
          </div>
        </div>
      </div>

      {/* Empty activity notice when viewing an unpopulated month */}
      {report.activeDaysCount === 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-6 py-5 text-sm text-slate-300">
          No bills, debtor receipts, AWB purchases, Karachi shipments, or wastage entries have been recorded in{' '}
          <span className="font-semibold text-white">{report.monthLabel}</span> yet. Carried-forward stock and party opening balances are shown below.
        </div>
      )}

      {/* ==================== SALES SECTION ==================== */}
      {showSales && (
        <>
          {/* Daily Sales Trend Bar Chart (Full 1–31 calendar month axis) */}
          <section className="rounded-xl border border-slate-800 bg-slate-900 px-6 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  Daily Sales Trend — {report.monthLabel}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {highlightedDay && highlightedDay.totalSalesGross > 0 ? (
                    <>
                      <span className="font-medium text-slate-200">
                        {hoveredDay ? formatDisplayDate(highlightedDay.date) : `Peak · ${formatDisplayDate(highlightedDay.date)}`}
                      </span>
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      PKR {formatPKR(highlightedDay.totalSalesGross)} ({highlightedDay.billCount} {highlightedDay.billCount === 1 ? 'bill' : 'bills'})
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      Cash {formatPKR(highlightedDay.cashSalesGross)} / Credit {formatPKR(highlightedDay.creditSalesGross)}
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      {formatNumber(highlightedDay.stemsSold)} stems
                    </>
                  ) : (
                    'Hover or tap any day column to inspect daily cash and credit sales.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
                  Cash sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-400" aria-hidden="true" />
                  Credit sales
                </span>
              </div>
            </div>

            <div className="mt-5 overflow-x-auto">
              <div className="min-w-[620px]">
                <div
                  className="flex h-36 items-end gap-1 border-b border-slate-800 pb-1"
                  onMouseLeave={() => setHoveredDay(null)}
                >
                  {report.dailyRows.map((d) => {
                    const totalPct =
                      d.totalSalesGross > 0
                        ? Math.max(4, (d.totalSalesGross / maxDailySales) * 100)
                        : 0;
                    const cashRatio =
                      d.totalSalesGross > 0 ? (d.cashSalesGross / d.totalSalesGross) * 100 : 0;
                    const creditRatio = 100 - cashRatio;
                    const isActive = hoveredDay?.date === d.date;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onMouseEnter={() => setHoveredDay(d)}
                        onFocus={() => setHoveredDay(d)}
                        onClick={() => setHoveredDay(d)}
                        aria-label={`${formatDisplayDate(d.date)}: PKR ${formatPKR(d.totalSalesGross)}`}
                        className={`group flex h-full flex-1 flex-col items-center justify-end rounded-t px-0.5 transition focus:outline-none ${
                          isActive ? 'bg-slate-800/70' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        {totalPct > 0 ? (
                          <div
                            className="flex w-full max-w-[22px] flex-col overflow-hidden rounded-t-xs transition-opacity"
                            style={{ height: `${totalPct}%` }}
                          >
                            {d.creditSalesGross > 0 && (
                              <div
                                className="w-full bg-sky-400/90 group-hover:bg-sky-300"
                                style={{ height: `${creditRatio}%` }}
                              />
                            )}
                            {d.cashSalesGross > 0 && (
                              <div
                                className="w-full bg-emerald-500/90 group-hover:bg-emerald-400"
                                style={{ height: `${cashRatio}%` }}
                              />
                            )}
                          </div>
                        ) : (
                          <div className="h-[2px] w-full max-w-[16px] bg-slate-800" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex gap-1">
                  {report.dailyRows.map((d) => {
                    const dayNum = Number(d.date.slice(8, 10));
                    const hasSales = d.totalSalesGross > 0;
                    return (
                      <span
                        key={d.date}
                        className={`flex-1 text-center font-mono text-[10px] tabular-nums ${
                          hoveredDay?.date === d.date
                            ? 'font-semibold text-white'
                            : hasSales
                              ? 'text-slate-300'
                              : 'text-slate-600'
                        }`}
                      >
                        {dayNum}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Table 1: Day-by-Day Sales & Stock Movement */}
          <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  1. Day-by-Day Sales &amp; Stock Movement
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {report.activeDaysCount} active {report.activeDaysCount === 1 ? 'day' : 'days'} recorded · Showing {visibleDailyRows.length} rows
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => setShowAllCalendarDays(false)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    !showAllCalendarDays
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Active Days ({report.activeDaysCount})
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllCalendarDays(true)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    showAllCalendarDays
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All {report.daysInMonth} Days
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Date</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Bills</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Cash Sales</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Credit Sales</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Total Sales</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Discount</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Net Sales</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Collected</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Sold Stems</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Purchased</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">To KHI</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Wastage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {visibleDailyRows.map((d) => (
                    <tr
                      key={d.date}
                      className={`transition hover:bg-slate-800/40 ${
                        !d.hasActivity ? 'text-slate-600' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap text-slate-200">
                        {formatDisplayDate(d.date)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {d.billCount > 0 ? formatNumber(d.billCount) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {d.cashSalesGross > 0 ? formatPKR(d.cashSalesGross) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {d.creditSalesGross > 0 ? formatPKR(d.creditSalesGross) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-white">
                        {d.totalSalesGross > 0 ? formatPKR(d.totalSalesGross) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        {d.discounts > 0 ? formatPKR(d.discounts) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {d.netSales > 0 ? formatPKR(d.netSales) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-400">
                        {d.totalCollected > 0 ? formatPKR(d.totalCollected) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {d.stemsSold > 0 ? formatNumber(d.stemsSold) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-300">
                        {d.stemsPurchased > 0 ? `+${formatNumber(d.stemsPurchased)}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-300">
                        {d.sentToKarachi > 0 ? formatNumber(d.sentToKarachi) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-400">
                        {d.wastage > 0 ? formatNumber(d.wastage) : '—'}
                      </td>
                    </tr>
                  ))}
                  {visibleDailyRows.length === 0 && (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-slate-500">
                        No daily activity recorded in {report.monthLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-700 bg-slate-950/70 font-semibold text-white">
                    <td className="px-4 py-3 whitespace-nowrap">Month Total</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(report.billCount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(report.cashSalesGross)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(report.creditSalesGross)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(report.totalSalesGross)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                      {formatPKR(report.saleDiscounts)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(report.netSales)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400">
                      {formatPKR(report.totalCollected)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(report.stockTotals.sold)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-300">
                      {report.stockTotals.purchased > 0
                        ? `+${formatNumber(report.stockTotals.purchased)}`
                        : '0'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-sky-300">
                      {formatNumber(report.stockTotals.sentToKarachi)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-400">
                      {formatNumber(report.stockTotals.wastage)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Table 2: Sales Breakdown by Flower Variety */}
          <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  2. Sales Breakdown by Flower Variety
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {soldVarietyRows.length} varieties sold · Reconciled to PKR {formatPKR(report.totalSalesGross)} total gross sales
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
                {(
                  [
                    { id: 'revenue', label: 'By Revenue' },
                    { id: 'stems', label: 'By Stems' },
                    { id: 'rate', label: 'By Avg Rate' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVarietySort(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      varietySort === opt.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <th className="px-4 py-2.5 font-semibold">Variety</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Bills</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Stems Sold</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Avg Rate</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Gross Revenue</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap w-48">Revenue Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {soldVarietyRows.map((r) => (
                    <tr key={r.variety.id} className="transition hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-slate-100">{r.variety.name}</span>
                        {r.variety.shortLabel && (
                          <span className="ml-2 text-slate-500">{r.variety.shortLabel}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {formatNumber(r.billCount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-white">
                        {formatNumber(r.sold)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {formatPKR(r.avgSaleRate)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-white">
                        {formatPKR(r.salesRevenue)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-2.5">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${Math.min(100, r.revenueSharePct)}%` }}
                            />
                          </div>
                          <span className="w-11 text-right font-mono tabular-nums text-slate-300">
                            {r.revenueSharePct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {report.serviceRows.map((s) => {
                    const share =
                      report.totalSalesGross > 0 ? (s.revenue / report.totalSalesGross) * 100 : 0;
                    return (
                      <tr key={s.varietyId} className="bg-slate-950/30 transition hover:bg-slate-800/40">
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-slate-200">{s.name}</span>
                          <span className="ml-2 text-slate-500">Service / Non-stock line</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {formatNumber(s.billCount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          —
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          —
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-200">
                          {formatPKR(s.revenue)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {share.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                  {soldVarietyRows.length === 0 && report.serviceRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No flower sales recorded in {report.monthLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-700 bg-slate-950/70 font-semibold text-white">
                    <td className="px-4 py-3">Total Sales Revenue</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(report.billCount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(report.stockTotals.sold)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                      {report.stockTotals.sold > 0
                        ? formatPKR(report.stockTotals.salesRevenue / report.stockTotals.sold)
                        : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(report.totalSalesGross)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {report.totalSalesGross > 0 ? '100.0%' : '0.0%'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Table 3: Monthly Credit Party Sales & Recovery */}
          <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  3. Credit Party Sales &amp; Recovery
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  Opening carried forward to {formatDisplayDate(report.monthStart)} · Closing as of {formatDisplayDate(report.monthEnd)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Filter party..."
                    className="h-8 w-44 rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
                  <button
                    type="button"
                    onClick={() => setShowAllParties(false)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      !showAllParties
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Active ({activePartyCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllParties(true)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      showAllParties
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({report.partyRows.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <th className="px-4 py-2.5 font-semibold w-14">Sr</th>
                    <th className="px-3 py-2.5 font-semibold">Party Name</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Opening Bal</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Bills</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Month Sales</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Paid in Month</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Discount</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Closing Bal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredPartyRows.map((r) => (
                    <tr key={r.party.id} className="transition hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-slate-400 tabular-nums">
                        {r.party.srNo}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-slate-100">{r.party.name}</span>
                        {r.party.city && (
                          <span className="ml-2 text-slate-500">{r.party.city}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {r.openingBalance !== 0 ? formatPKR(r.openingBalance) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {r.billCount > 0 ? formatNumber(r.billCount) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-white">
                        {r.totalSales > 0 ? formatPKR(r.totalSales) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-400">
                        {r.totalPaid > 0 ? formatPKR(r.totalPaid) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        {r.totalDiscounts > 0 ? formatPKR(r.totalDiscounts) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-white">
                        {formatPKR(r.closingBalance)}
                      </td>
                    </tr>
                  ))}
                  {filteredPartyRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        No matching party activity in {report.monthLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-700 bg-slate-950/70 font-semibold text-white">
                    <td colSpan={2} className="px-4 py-3">
                      {showAllParties && !partySearch.trim()
                        ? `All Parties Total (${filteredPartyRows.length})`
                        : `Shown Subtotal (${filteredPartyRows.length})`}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(filteredPartyTotals.openingBalance)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(filteredPartyTotals.billCount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(filteredPartyTotals.totalSales)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400">
                      {formatPKR(filteredPartyTotals.totalPaid)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                      {formatPKR(filteredPartyTotals.totalDiscounts)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatPKR(filteredPartyTotals.closingBalance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </>
      )}

      {/* ==================== STOCK SECTION ==================== */}
      {showStock && (
        <>
          {/* Table 4 (or 1): Monthly Stock Reconciliation */}
          <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  {showSales ? '4.' : '1.'} Monthly Stock Reconciliation
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  Opening as of {formatDisplayDate(report.monthStart)} · Closing as of {formatDisplayDate(report.monthEnd)} · {report.purchaseCount} AWB {report.purchaseCount === 1 ? 'purchase' : 'purchases'} · {report.karachiShipmentCount} Karachi {report.karachiShipmentCount === 1 ? 'dispatch' : 'dispatches'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Filter variety..."
                    className="h-8 w-44 rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
                  <button
                    type="button"
                    onClick={() => setShowAllVarieties(false)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      !showAllVarieties
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Active Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllVarieties(true)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      showAllVarieties
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({report.stockRows.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Variety</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Opening</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Purchased</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Total Avail.</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Sold</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">To KHI</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">After Out</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Wastage</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Closing</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Sell %</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Sales Value</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Purchase Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredStockRows.map((r) => (
                    <tr key={r.variety.id} className="transition hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{r.variety.name}</div>
                        {r.variety.shortLabel && (
                          <div className="text-[11px] text-slate-500">{r.variety.shortLabel}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {formatNumber(r.opening)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-300">
                        {r.purchased > 0 ? `+${formatNumber(r.purchased)}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {formatNumber(r.totalAvailable)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-white">
                        {r.sold > 0 ? formatNumber(r.sold) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-300">
                        {r.sentToKarachi > 0 ? formatNumber(r.sentToKarachi) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {formatNumber(r.afterSold)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-400">
                        {r.wastage > 0 ? formatNumber(r.wastage) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          r.closingBalance < 0 ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        {formatNumber(r.closingBalance)}
                        {r.closingBalance < 0 && (
                          <span className="ml-1 font-sans text-[10px] font-medium text-rose-300">
                            (Short)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {r.totalAvailable > 0 ? `${r.sellThroughPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {r.salesRevenue > 0 ? formatPKR(r.salesRevenue) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        {r.purchaseCost > 0 ? formatPKR(r.purchaseCost) : '—'}
                      </td>
                    </tr>
                  ))}
                  {filteredStockRows.length === 0 && (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-slate-500">
                        No matching flower varieties found.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-700 bg-slate-950/70 font-semibold text-white">
                    <td className="px-4 py-3 whitespace-nowrap">
                      Stock Total ({filteredStockRows.length})
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(filteredStockTotals.opening)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-300">
                      {filteredStockTotals.purchased > 0
                        ? `+${formatNumber(filteredStockTotals.purchased)}`
                        : '0'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(filteredStockTotals.totalAvailable)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(filteredStockTotals.sold)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-sky-300">
                      {formatNumber(filteredStockTotals.sentToKarachi)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(filteredStockTotals.afterSold)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-rose-400">
                      {formatNumber(filteredStockTotals.wastage)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums ${
                        filteredStockTotals.closingBalance < 0 ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {formatNumber(filteredStockTotals.closingBalance)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                      {filteredStockTotals.totalAvailable > 0
                        ? `${((filteredStockTotals.sold / filteredStockTotals.totalAvailable) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPKR(filteredStockTotals.salesRevenue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {formatPKR(filteredStockTotals.purchaseCost)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Compact 2-Column AWB Purchases & Wastage Logs for the Month */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
            <section className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
              <div className="border-b border-slate-800 px-6 py-4">
                <h3 className="font-display text-sm font-semibold text-white">
                  Monthly AWB Purchases
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {monthPurchases.length} {monthPurchases.length === 1 ? 'shipment' : 'shipments'} · {formatNumber(report.stockTotals.purchased)} stems · PKR {formatPKR(report.totalPurchaseCost)}
                </p>
              </div>
              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-4 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">AWB / Supplier</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Stems</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {monthPurchases.map((p) => (
                      <tr key={p.id} className="transition hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-300">
                          {formatDisplayDate(p.date)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-medium text-slate-100">
                            {p.awbNo || '—'}
                          </span>
                          <span className="ml-2 text-slate-400">{p.supplier}</span>
                          <span className="ml-2 text-slate-500">{p.paymentMode}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-300">
                          +{formatNumber(getPurchaseTotalUnits(p, serviceIds))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white">
                          {formatPKR(getPurchaseTotalCost(p))}
                        </td>
                      </tr>
                    ))}
                    {monthPurchases.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          No AWB purchases logged in {report.monthLabel}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
              <div className="border-b border-slate-800 px-6 py-4">
                <h3 className="font-display text-sm font-semibold text-white">
                  Monthly Wastage &amp; Write-Offs
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {monthWastage.length} {monthWastage.length === 1 ? 'entry' : 'entries'} · {formatNumber(report.stockTotals.wastage)} stems removed
                  {report.stockTotals.totalAvailable > 0
                    ? ` (${((report.stockTotals.wastage / report.stockTotals.totalAvailable) * 100).toFixed(1)}% of stock)`
                    : ''}
                </p>
              </div>
              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-4 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">Variety</th>
                      <th className="px-3 py-2.5 font-semibold">Reason</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Stems</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {monthWastage.map((w) => (
                      <tr key={w.id} className="transition hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-300">
                          {formatDisplayDate(w.date)}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-100">
                          {varietyNameMap.get(w.varietyId) || w.varietyId}
                        </td>
                        <td className="px-3 py-2.5 text-slate-400">{w.reason || '—'}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-400">
                          −{formatNumber(w.units)}
                        </td>
                      </tr>
                    ))}
                    {monthWastage.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          No wastage recorded in {report.monthLabel}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
