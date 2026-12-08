import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { LedgerState } from '../types/ledger';
import {
  computeStockReconciliation,
  formatDisplayDate,
  formatNumber,
} from '../utils/ledgerEngine';
import {
  buildStockCalculatorReportHtml,
  PrintDocument,
  StockCalculatorCategoryReport,
} from '../utils/printHelper';

type CategoryId = 'roses' | 'gypso' | 'spray_roses';
type UnitLabel = 'Units' | 'Bunches' | 'Stems' | 'Boxes';

interface StockColorItem {
  id: string;
  name: string;
  swatchClass: string;
  quantity: number;
  isCustom?: boolean;
}

interface StockCalculatorStore {
  version: number;
  unit: UnitLabel;
  notes: string;
  updatedAt: string;
  items: Record<CategoryId, StockColorItem[]>;
}

const STORAGE_KEY = 'gulf_stock_calculator_v1';

const SWATCH_CHOICES: { label: string; className: string }[] = [
  { label: 'Red', className: 'bg-red-600 ring-red-400/40' },
  { label: 'White', className: 'bg-slate-50 ring-slate-300/60' },
  { label: 'Baby Pink', className: 'bg-pink-300 ring-pink-200/50' },
  { label: 'Hot Pink', className: 'bg-pink-600 ring-pink-400/40' },
  { label: 'Peach', className: 'bg-orange-200 ring-orange-200/50' },
  { label: 'Orange', className: 'bg-orange-500 ring-orange-300/40' },
  { label: 'Yellow', className: 'bg-yellow-400 ring-yellow-200/50' },
  { label: 'Lavender', className: 'bg-purple-400 ring-purple-300/40' },
  { label: 'Cream', className: 'bg-amber-100 ring-amber-200/50' },
  { label: 'Coral', className: 'bg-rose-400 ring-rose-300/40' },
  { label: 'Burgundy', className: 'bg-rose-950 ring-rose-500/40' },
  { label: 'Blue', className: 'bg-blue-500 ring-blue-300/40' },
  { label: 'Green', className: 'bg-lime-400 ring-lime-200/50' },
  { label: 'Mix', className: 'bg-gradient-to-br from-rose-500 via-amber-200 to-pink-500 ring-rose-300/40' },
];

const DEFAULT_ITEMS: Record<CategoryId, StockColorItem[]> = {
  roses: [
    { id: 'rose_red', name: 'Red', swatchClass: 'bg-red-600 ring-red-400/40', quantity: 0 },
    { id: 'rose_white', name: 'White', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0 },
    { id: 'rose_baby_pink', name: 'Baby Pink', swatchClass: 'bg-pink-300 ring-pink-200/50', quantity: 0 },
    { id: 'rose_hot_pink', name: 'Hot Pink / Dark Pink', swatchClass: 'bg-pink-600 ring-pink-400/40', quantity: 0 },
    { id: 'rose_peach', name: 'Peach', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0 },
    { id: 'rose_orange', name: 'Orange', swatchClass: 'bg-orange-500 ring-orange-300/40', quantity: 0 },
    { id: 'rose_yellow', name: 'Yellow', swatchClass: 'bg-yellow-400 ring-yellow-200/50', quantity: 0 },
    { id: 'rose_lavender', name: 'Lavender / Purple', swatchClass: 'bg-purple-400 ring-purple-300/40', quantity: 0 },
    { id: 'rose_cream', name: 'Cream / Champagne', swatchClass: 'bg-amber-100 ring-amber-200/50', quantity: 0 },
    { id: 'rose_coral', name: 'Coral', swatchClass: 'bg-rose-400 ring-rose-300/40', quantity: 0 },
    { id: 'rose_burgundy', name: 'Burgundy / Deep Red', swatchClass: 'bg-rose-950 ring-rose-500/40', quantity: 0 },
    {
      id: 'rose_bicolor',
      name: 'Bi-Color / Two-Tone',
      swatchClass: 'bg-gradient-to-br from-rose-500 to-amber-100 ring-rose-300/40',
      quantity: 0,
    },
    { id: 'rose_blue', name: 'Blue (Dyed)', swatchClass: 'bg-blue-500 ring-blue-300/40', quantity: 0 },
    { id: 'rose_black', name: 'Black / Dark Maroon', swatchClass: 'bg-slate-950 ring-slate-500/60', quantity: 0 },
    { id: 'rose_green', name: 'Green', swatchClass: 'bg-lime-400 ring-lime-200/50', quantity: 0 },
  ],
  gypso: [
    { id: 'gypso_white', name: 'White (Natural)', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0 },
    { id: 'gypso_pink', name: 'Pink (Tinted)', swatchClass: 'bg-pink-400 ring-pink-300/40', quantity: 0 },
    { id: 'gypso_blue', name: 'Blue (Tinted)', swatchClass: 'bg-sky-400 ring-sky-300/40', quantity: 0 },
    { id: 'gypso_purple', name: 'Purple / Lavender (Tinted)', swatchClass: 'bg-violet-400 ring-violet-300/40', quantity: 0 },
    { id: 'gypso_yellow', name: 'Yellow (Tinted)', swatchClass: 'bg-yellow-300 ring-yellow-200/50', quantity: 0 },
    { id: 'gypso_peach', name: 'Peach (Tinted)', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0 },
    { id: 'gypso_red', name: 'Red (Tinted)', swatchClass: 'bg-red-500 ring-red-400/40', quantity: 0 },
    {
      id: 'gypso_rainbow',
      name: 'Rainbow / Mix',
      swatchClass: 'bg-gradient-to-br from-pink-400 via-yellow-300 to-sky-400 ring-slate-300/40',
      quantity: 0,
    },
  ],
  spray_roses: [
    { id: 'spray_red', name: 'Red', swatchClass: 'bg-red-600 ring-red-400/40', quantity: 0 },
    { id: 'spray_white', name: 'White', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0 },
    { id: 'spray_baby_pink', name: 'Baby Pink', swatchClass: 'bg-pink-300 ring-pink-200/50', quantity: 0 },
    { id: 'spray_hot_pink', name: 'Hot Pink / Dark Pink', swatchClass: 'bg-pink-600 ring-pink-400/40', quantity: 0 },
    { id: 'spray_peach', name: 'Peach', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0 },
    { id: 'spray_orange', name: 'Orange', swatchClass: 'bg-orange-500 ring-orange-300/40', quantity: 0 },
    { id: 'spray_yellow', name: 'Yellow', swatchClass: 'bg-yellow-400 ring-yellow-200/50', quantity: 0 },
    { id: 'spray_lavender', name: 'Lavender / Purple', swatchClass: 'bg-purple-400 ring-purple-300/40', quantity: 0 },
    { id: 'spray_cream', name: 'Cream / Champagne', swatchClass: 'bg-amber-100 ring-amber-200/50', quantity: 0 },
    { id: 'spray_coral', name: 'Coral', swatchClass: 'bg-rose-400 ring-rose-300/40', quantity: 0 },
    { id: 'spray_burgundy', name: 'Burgundy / Deep Red', swatchClass: 'bg-rose-950 ring-rose-500/40', quantity: 0 },
    {
      id: 'spray_bicolor',
      name: 'Bi-Color / Mix',
      swatchClass: 'bg-gradient-to-br from-pink-500 to-amber-100 ring-pink-300/40',
      quantity: 0,
    },
  ],
};

const CATEGORY_META: {
  id: CategoryId;
  title: string;
  subtitle: string;
  accentText: string;
  accentBorder: string;
}[] = [
  {
    id: 'roses',
    title: 'Roses',
    subtitle: 'All standard rose colors & varieties',
    accentText: 'text-rose-400',
    accentBorder: 'border-rose-500/30',
  },
  {
    id: 'gypso',
    title: 'Gypso (Gypsophila)',
    subtitle: 'Natural white & tinted gypso shades',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-500/30',
  },
  {
    id: 'spray_roses',
    title: 'Spray Roses',
    subtitle: 'All spray rose colors & mixes',
    accentText: 'text-pink-400',
    accentBorder: 'border-pink-500/30',
  },
];

const ALLOWED_UNITS: UnitLabel[] = ['Units', 'Bunches', 'Stems', 'Boxes'];

function cloneDefaultItems(): Record<CategoryId, StockColorItem[]> {
  return {
    roses: DEFAULT_ITEMS.roses.map((item) => ({ ...item })),
    gypso: DEFAULT_ITEMS.gypso.map((item) => ({ ...item })),
    spray_roses: DEFAULT_ITEMS.spray_roses.map((item) => ({ ...item })),
  };
}

function sanitizeQty(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 9999999);
}

function loadStoredCalculator(): StockCalculatorStore {
  const fallback: StockCalculatorStore = {
    version: 1,
    unit: 'Units',
    notes: '',
    updatedAt: new Date().toISOString(),
    items: cloneDefaultItems(),
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StockCalculatorStore>;
    if (!parsed || typeof parsed !== 'object' || !parsed.items) return fallback;

    const unit = ALLOWED_UNITS.includes(parsed.unit as UnitLabel)
      ? (parsed.unit as UnitLabel)
      : 'Units';
    const notes = typeof parsed.notes === 'string' ? parsed.notes.slice(0, 500) : '';

    const merged: Record<CategoryId, StockColorItem[]> = cloneDefaultItems();
    (['roses', 'gypso', 'spray_roses'] as CategoryId[]).forEach((cat) => {
      const savedList = Array.isArray(parsed.items?.[cat]) ? parsed.items[cat] : [];
      const savedById = new Map<string, StockColorItem>();
      savedList.forEach((entry) => {
        if (entry && typeof entry.id === 'string' && typeof entry.name === 'string') {
          savedById.set(entry.id, entry);
        }
      });

      const base = merged[cat].map((def) => {
        const match = savedById.get(def.id);
        return match ? { ...def, quantity: sanitizeQty(match.quantity) } : def;
      });

      const defaultIds = new Set(base.map((b) => b.id));
      const customs = savedList
        .filter(
          (entry) =>
            entry &&
            entry.isCustom &&
            typeof entry.id === 'string' &&
            !defaultIds.has(entry.id) &&
            typeof entry.name === 'string' &&
            entry.name.trim().length > 0
        )
        .map((entry) => ({
          id: entry.id,
          name: entry.name.trim().slice(0, 80),
          swatchClass:
            typeof entry.swatchClass === 'string' && entry.swatchClass.trim()
              ? entry.swatchClass
              : SWATCH_CHOICES[0].className,
          quantity: sanitizeQty(entry.quantity),
          isCustom: true,
        }));

      merged[cat] = [...base, ...customs];
    });

    return {
      version: 1,
      unit,
      notes,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
      items: merged,
    };
  } catch {
    return fallback;
  }
}

function classifyLedgerVariety(id: string, name: string): CategoryId | null {
  const key = `${id} ${name}`.toLowerCase();
  if (key.includes('spray')) return 'spray_roses';
  if (key.includes('gypso')) return 'gypso';
  if (
    key.includes('rose') ||
    key.includes('ever_red') ||
    key.includes('ever red') ||
    key.includes('up_class') ||
    key.includes('up class') ||
    key.includes('mdm_red') ||
    key.includes('mdm red')
  ) {
    return 'roses';
  }
  return null;
}

interface StockCalculatorViewProps {
  state: LedgerState;
  workingDate: string;
  onNotify: (msg: string) => void;
  onPrintReport: (doc: PrintDocument) => void;
  registerPrintHandler: (handler: () => void) => void;
}

export const StockCalculatorView: React.FC<StockCalculatorViewProps> = ({
  state,
  workingDate,
  onNotify,
  onPrintReport,
  registerPrintHandler,
}) => {
  const [store, setStore] = useState<StockCalculatorStore>(() => loadStoredCalculator());
  const [reportDate, setReportDate] = useState<string>(workingDate);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CategoryId>('ALL');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [quickAddDrafts, setQuickAddDrafts] = useState<Record<string, string>>({});
  const [addingCategory, setAddingCategory] = useState<CategoryId | null>(null);
  const [newColorName, setNewColorName] = useState('');
  const [newColorSwatch, setNewColorSwatch] = useState(SWATCH_CHOICES[0].className);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setReportDate(workingDate);
  }, [workingDate]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage quota errors
    }
  }, [store]);

  // Live reference closing balances from the existing ledger (read-only)
  const ledgerStockByCategory = useMemo(() => {
    const rows = computeStockReconciliation(state);
    const sums: Record<CategoryId, number> = {
      roses: 0,
      gypso: 0,
      spray_roses: 0,
    };
    rows.forEach((row) => {
      const cat = classifyLedgerVariety(row.variety.id, row.variety.name);
      if (cat) {
        sums[cat] += row.closingBalance;
      }
    });
    return sums;
  }, [state]);

  const categoryTotals = useMemo(() => {
    const calc = (list: StockColorItem[]) => ({
      total: Math.round(list.reduce((sum, item) => sum + item.quantity, 0) * 100) / 100,
      activeColors: list.filter((item) => item.quantity > 0).length,
      totalColors: list.length,
    });
    const roses = calc(store.items.roses);
    const gypso = calc(store.items.gypso);
    const spray_roses = calc(store.items.spray_roses);
    return {
      roses,
      gypso,
      spray_roses,
      grandTotal: Math.round((roses.total + gypso.total + spray_roses.total) * 100) / 100,
      grandActiveColors: roses.activeColors + gypso.activeColors + spray_roses.activeColors,
      grandLedgerTotal:
        ledgerStockByCategory.roses +
        ledgerStockByCategory.gypso +
        ledgerStockByCategory.spray_roses,
    };
  }, [store.items, ledgerStockByCategory]);

  const updateItemQuantity = (category: CategoryId, id: string, nextQty: number) => {
    const safe = sanitizeQty(nextQty);
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        ...prev.items,
        [category]: prev.items[category].map((item) =>
          item.id === id ? { ...item, quantity: safe } : item
        ),
      },
    }));
  };

  const applyQuickAdd = (category: CategoryId, id: string) => {
    const raw = (quickAddDrafts[id] || '').trim();
    if (!raw) return;
    const delta = Number(raw);
    if (!Number.isFinite(delta) || delta === 0) {
      setQuickAddDrafts((prev) => ({ ...prev, [id]: '' }));
      return;
    }
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        ...prev.items,
        [category]: prev.items[category].map((item) =>
          item.id === id
            ? { ...item, quantity: sanitizeQty(item.quantity + delta) }
            : item
        ),
      },
    }));
    setQuickAddDrafts((prev) => ({ ...prev, [id]: '' }));
  };

  const handleAddCustomColor = (category: CategoryId, e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newColorName.trim().slice(0, 80);
    if (!cleaned) return;
    const exists = store.items[category].some(
      (item) => item.name.trim().toLowerCase() === cleaned.toLowerCase()
    );
    if (exists) {
      onNotify(`"${cleaned}" is already listed in this section`);
      return;
    }
    const newItem: StockColorItem = {
      id: `custom_${category}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleaned,
      swatchClass: newColorSwatch,
      quantity: 0,
      isCustom: true,
    };
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        ...prev.items,
        [category]: [...prev.items[category], newItem],
      },
    }));
    setNewColorName('');
    setAddingCategory(null);
    onNotify(`Added color: ${cleaned}`);
  };

  const handleDeleteCustomColor = (category: CategoryId, id: string, name: string) => {
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        ...prev.items,
        [category]: prev.items[category].filter((item) => item.id !== id),
      },
    }));
    onNotify(`Removed custom color: ${name}`);
  };

  const handleClearAllQuantities = () => {
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        roses: prev.items.roses.map((item) => ({ ...item, quantity: 0 })),
        gypso: prev.items.gypso.map((item) => ({ ...item, quantity: 0 })),
        spray_roses: prev.items.spray_roses.map((item) => ({ ...item, quantity: 0 })),
      },
    }));
    setQuickAddDrafts({});
    setConfirmClear(false);
    onNotify('All stock calculator quantities cleared');
  };

  const handleClearCategory = (category: CategoryId, title: string) => {
    setStore((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: {
        ...prev.items,
        [category]: prev.items[category].map((item) => ({ ...item, quantity: 0 })),
      },
    }));
    onNotify(`Cleared ${title} quantities`);
  };

  const buildReportCategories = useCallback((): StockCalculatorCategoryReport[] => {
    return CATEGORY_META.map((meta) => ({
      title: meta.title,
      ledgerStock: ledgerStockByCategory[meta.id],
      items: store.items[meta.id].map((item) => ({
        name: item.name,
        quantity: item.quantity,
      })),
    }));
  }, [ledgerStockByCategory, store.items]);

  const handlePrint = useCallback(() => {
    const html = buildStockCalculatorReportHtml(state, {
      reportDate,
      unit: store.unit,
      notes: store.notes,
      inStockOnly,
      categories: buildReportCategories(),
    });
    onPrintReport({
      title: 'Flower Stock Report (Stock Calculator)',
      subtitle: `${formatDisplayDate(reportDate)} · ${store.unit} · ${state.config.companyName}`,
      filename: `gulf-stock-report-${reportDate}.html`,
      html,
    });
  }, [state, reportDate, store.unit, store.notes, inStockOnly, buildReportCategories, onPrintReport]);

  useEffect(() => {
    registerPrintHandler(handlePrint);
  }, [registerPrintHandler, handlePrint]);

  const handleCopyWhatsAppReport = async () => {
    const lines: string[] = [
      `*${state.config.companyName}*`,
      `${state.config.branchName} — Stock Report`,
      `Date: ${formatDisplayDate(reportDate)}`,
      `Unit: ${store.unit}`,
      '',
    ];

    CATEGORY_META.forEach((meta) => {
      const list = store.items[meta.id];
      const total = categoryTotals[meta.id].total;
      const nonZero = list.filter((item) => item.quantity > 0);
      lines.push(`*${meta.title.toUpperCase()} — ${formatNumber(total)} ${store.unit}*`);
      if (nonZero.length === 0) {
        lines.push('  • None (0)');
      } else {
        nonZero.forEach((item) => {
          lines.push(`  • ${item.name}: ${formatNumber(item.quantity)}`);
        });
      }
      lines.push('');
    });

    lines.push(`*GRAND TOTAL: ${formatNumber(categoryTotals.grandTotal)} ${store.unit}*`);
    if (store.notes.trim()) {
      lines.push(`Note: ${store.notes.trim()}`);
    }

    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.className = 'fixed -top-96 left-0 opacity-0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    onNotify('Stock report copied (ready for WhatsApp)');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const visibleCategories =
    categoryFilter === 'ALL'
      ? CATEGORY_META
      : CATEGORY_META.filter((c) => c.id === categoryFilter);

  const renderLedgerDiff = (counted: number, ledgerQty: number) => {
    const diff = Math.round((counted - ledgerQty) * 100) / 100;
    const diffLabel = diff === 0 ? 'Matched' : `${diff > 0 ? '+' : ''}${formatNumber(diff)}`;
    const diffClass =
      diff === 0
        ? 'text-emerald-400'
        : diff > 0
          ? 'text-sky-300'
          : 'text-amber-300';
    return (
      <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-1.5 text-[11px] tabular-nums">
        <span className="text-slate-400">Ledger: {formatNumber(ledgerQty)}</span>
        {counted > 0 ? (
          <span className={`font-semibold ${diffClass}`}>{diffLabel}</span>
        ) : (
          <span className="text-slate-500">Not counted</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
            Roses Total
          </p>
          <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {formatNumber(categoryTotals.roses.total)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
            {categoryTotals.roses.activeColors} of {categoryTotals.roses.totalColors} colors ·{' '}
            {store.unit}
          </p>
          {renderLedgerDiff(categoryTotals.roses.total, ledgerStockByCategory.roses)}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
            Gypso Total
          </p>
          <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {formatNumber(categoryTotals.gypso.total)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
            {categoryTotals.gypso.activeColors} of {categoryTotals.gypso.totalColors} shades ·{' '}
            {store.unit}
          </p>
          {renderLedgerDiff(categoryTotals.gypso.total, ledgerStockByCategory.gypso)}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-pink-400">
            Spray Roses Total
          </p>
          <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {formatNumber(categoryTotals.spray_roses.total)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
            {categoryTotals.spray_roses.activeColors} of {categoryTotals.spray_roses.totalColors}{' '}
            colors · {store.unit}
          </p>
          {renderLedgerDiff(categoryTotals.spray_roses.total, ledgerStockByCategory.spray_roses)}
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Grand Total Stock
          </p>
          <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {formatNumber(categoryTotals.grandTotal)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-200/80 tabular-nums">
            {categoryTotals.grandActiveColors} active colors · {store.unit}
          </p>
          {renderLedgerDiff(categoryTotals.grandTotal, categoryTotals.grandLedgerTotal)}
        </div>
      </div>

      {/* Controls & Report Action Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Category Filter Tabs */}
          <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-950 p-1">
            {(
              [
                { id: 'ALL', label: 'All Stock' },
                { id: 'roses', label: 'Roses' },
                { id: 'gypso', label: 'Gypso' },
                { id: 'spray_roses', label: 'Spray Roses' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  categoryFilter === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Report Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyWhatsAppReport()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>{copied ? 'Copied' : 'Copy Report'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF Report</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className="font-medium">Date</span>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value || workingDate)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className="font-medium">Unit</span>
              <select
                value={store.unit}
                onChange={(e) =>
                  setStore((prev) => ({
                    ...prev,
                    unit: e.target.value as UnitLabel,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {ALLOWED_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setInStockOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                inStockOnly
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>In Stock Only</span>
            </button>
          </div>

          {!confirmClear ? (
            <button
              type="button"
              disabled={categoryTotals.grandTotal === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/30 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear All Qty</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-rose-300">Reset all counts to 0?</span>
              <button
                type="button"
                onClick={handleClearAllQuantities}
                className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                Yes, Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Flower Category Sections */}
      <div className="space-y-5">
        {visibleCategories.map((meta) => {
          const allItems = store.items[meta.id];
          const displayItems = inStockOnly
            ? allItems.filter((item) => item.quantity > 0)
            : allItems;
          const stats = categoryTotals[meta.id];
          const isAdding = addingCategory === meta.id;

          return (
            <section
              key={meta.id}
              className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
            >
              {/* Section Header */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-3.5 sm:px-5`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className={`font-display text-base font-bold text-white`}>
                      {meta.title}
                    </h2>
                    <span className={`text-xs font-semibold tabular-nums ${meta.accentText}`}>
                      {formatNumber(stats.total)} {store.unit}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {meta.subtitle} · {stats.activeColors} active of {stats.totalColors}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {stats.total > 0 && (
                    <button
                      type="button"
                      onClick={() => handleClearCategory(meta.id, meta.title)}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
                    >
                      Clear Section
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isAdding) {
                        setAddingCategory(null);
                      } else {
                        setAddingCategory(meta.id);
                        setNewColorName('');
                        setNewColorSwatch(SWATCH_CHOICES[0].className);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-emerald-500/40 hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Add Color</span>
                  </button>
                </div>
              </div>

              {/* Inline Add Custom Color Form */}
              {isAdding && (
                <form
                  onSubmit={(e) => handleAddCustomColor(meta.id, e)}
                  className="flex flex-col gap-3 border-b border-slate-800 bg-slate-950/70 px-4 py-3 sm:flex-row sm:items-center sm:px-5"
                >
                  <input
                    type="text"
                    autoFocus
                    required
                    maxLength={80}
                    value={newColorName}
                    onChange={(e) => setNewColorName(e.target.value)}
                    placeholder={
                      meta.id === 'roses'
                        ? 'e.g. Jumilia, Quicksand, Toffee, Sweet Revival...'
                        : meta.id === 'gypso'
                          ? 'e.g. XLence White, Million Star, Gold Tinted...'
                          : 'e.g. Mimi Eden, Bombastic, Majolika, Snowflake...'
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SWATCH_CHOICES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        title={sw.label}
                        onClick={() => setNewColorSwatch(sw.className)}
                        className={`h-5 w-5 rounded-full ring-2 transition ${sw.className} ${
                          newColorSwatch === sw.className
                            ? 'scale-110 ring-emerald-400'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingCategory(null)}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Column Header (Desktop) */}
              {displayItems.length > 0 && (
                <div className="hidden grid-cols-12 items-center gap-3 border-b border-slate-800/80 bg-slate-950/40 px-5 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 sm:grid">
                  <div className="col-span-5">Color / Variety</div>
                  <div className="col-span-3 text-center">Quantity ({store.unit})</div>
                  <div className="col-span-3 text-center">Quick Add (+ / −)</div>
                  <div className="col-span-1 text-right">Share</div>
                </div>
              )}

              {/* Color Rows */}
              {displayItems.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">
                  No {meta.title.toLowerCase()} counted yet. Turn off &ldquo;In Stock Only&rdquo; to
                  enter quantities.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70">
                  {displayItems.map((item) => {
                    const sharePct =
                      stats.total > 0 ? Math.round((item.quantity / stats.total) * 100) : 0;
                    const hasQty = item.quantity > 0;
                    const draft = quickAddDrafts[item.id] ?? '';

                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col gap-2.5 px-4 py-3 transition sm:grid sm:grid-cols-12 sm:items-center sm:gap-3 sm:px-5 sm:py-2.5 ${
                          hasQty ? 'bg-emerald-500/[0.04]' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        {/* Swatch + Color Name */}
                        <div className="flex min-w-0 items-center justify-between gap-2 sm:col-span-5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`h-3.5 w-3.5 shrink-0 rounded-full ring-1 ${item.swatchClass}`}
                              aria-hidden="true"
                            />
                            <span
                              className={`truncate text-xs font-medium sm:text-[13px] ${
                                hasQty ? 'font-semibold text-white' : 'text-slate-300'
                              }`}
                            >
                              {item.name}
                            </span>
                            {item.isCustom && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteCustomColor(meta.id, item.id, item.name)
                                }
                                title={`Delete custom color ${item.name}`}
                                className="rounded p-1 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          {hasQty && (
                            <span className="text-[11px] font-medium text-emerald-400 tabular-nums sm:hidden">
                              {sharePct}%
                            </span>
                          )}
                        </div>

                        {/* Controls Row on Mobile / Grid Cells on Desktop */}
                        <div className="flex items-center justify-between gap-2 sm:contents">
                          {/* Main Quantity Stepper & Input */}
                          <div className="flex items-center gap-1 sm:col-span-3 sm:justify-center">
                            <button
                              type="button"
                              aria-label={`Decrease ${item.name}`}
                              disabled={item.quantity <= 0}
                              onClick={() =>
                                updateItemQuantity(meta.id, item.id, item.quantity - 1)
                              }
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-35"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              inputMode="decimal"
                              aria-label={`${item.name} quantity`}
                              value={item.quantity === 0 ? '' : item.quantity}
                              placeholder="0"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateItemQuantity(
                                  meta.id,
                                  item.id,
                                  val === '' ? 0 : Number(val)
                                );
                              }}
                              className={`h-8 w-20 rounded-lg border bg-slate-950 px-2 text-center text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none sm:w-24 ${
                                hasQty
                                  ? 'border-emerald-500/50 text-emerald-300'
                                  : 'border-slate-700 text-slate-100 placeholder:text-slate-600'
                              }`}
                            />
                            <button
                              type="button"
                              aria-label={`Increase ${item.name}`}
                              onClick={() =>
                                updateItemQuantity(meta.id, item.id, item.quantity + 1)
                              }
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Quick Add Box (adds to existing count on Enter / +) */}
                          <div className="flex items-center gap-1 sm:col-span-3 sm:justify-center">
                            <input
                              type="number"
                              step="any"
                              inputMode="numeric"
                              value={draft}
                              placeholder="+ add"
                              aria-label={`Add to ${item.name} quantity`}
                              onChange={(e) =>
                                setQuickAddDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  applyQuickAdd(meta.id, item.id);
                                }
                              }}
                              className="h-8 w-16 rounded-lg border border-slate-800 bg-slate-950/80 px-2 text-center text-xs text-slate-200 tabular-nums placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none sm:w-20"
                            />
                            <button
                              type="button"
                              disabled={!draft.trim()}
                              onClick={() => applyQuickAdd(meta.id, item.id)}
                              title="Add to quantity"
                              className="flex h-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:border-slate-800 disabled:bg-slate-950 disabled:text-slate-600"
                            >
                              Add
                            </button>
                            {hasQty && (
                              <button
                                type="button"
                                onClick={() => updateItemQuantity(meta.id, item.id, 0)}
                                title={`Reset ${item.name} to 0`}
                                className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Share % (Desktop) */}
                        <div className="hidden text-right text-xs tabular-nums sm:col-span-1 sm:block">
                          {hasQty ? (
                            <span className="font-medium text-emerald-400">{sharePct}%</span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Section Subtotal Footer */}
              <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs sm:px-5">
                <span className="font-semibold text-slate-300">
                  {meta.title} Subtotal
                </span>
                <span className="font-display text-sm font-bold text-white tabular-nums">
                  {formatNumber(stats.total)} {store.unit}
                </span>
              </div>
            </section>
          );
        })}
      </div>

      {/* Report Notes & Grand Total Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="stock-calc-notes"
              className="block text-xs font-semibold text-slate-300"
            >
              Stock Report Notes (Optional)
            </label>
            <input
              id="stock-calc-notes"
              type="text"
              maxLength={500}
              value={store.notes}
              onChange={(e) =>
                setStore((prev) => ({
                  ...prev,
                  notes: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              placeholder="e.g. Chiller #1 & #2 evening count, fresh shipment included..."
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="flex shrink-0 items-center justify-between gap-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 sm:justify-end">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Grand Total
            </span>
            <span className="font-display text-lg font-bold text-white tabular-nums">
              {formatNumber(categoryTotals.grandTotal)} {store.unit}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
