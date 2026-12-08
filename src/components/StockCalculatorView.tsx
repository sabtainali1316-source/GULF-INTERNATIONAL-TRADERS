import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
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
  includeInPrint: boolean;
  isCustom?: boolean;
}

interface StockCalculatorStore {
  version: number;
  unit: UnitLabel;
  notes: string;
  updatedAt: string;
  includedCategories: Record<CategoryId, boolean>;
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
    { id: 'rose_red', name: 'Red', swatchClass: 'bg-red-600 ring-red-400/40', quantity: 0, includeInPrint: true },
    { id: 'rose_white', name: 'White', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0, includeInPrint: true },
    { id: 'rose_baby_pink', name: 'Baby Pink', swatchClass: 'bg-pink-300 ring-pink-200/50', quantity: 0, includeInPrint: true },
    { id: 'rose_hot_pink', name: 'Hot Pink / Dark Pink', swatchClass: 'bg-pink-600 ring-pink-400/40', quantity: 0, includeInPrint: true },
    { id: 'rose_peach', name: 'Peach', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0, includeInPrint: true },
    { id: 'rose_orange', name: 'Orange', swatchClass: 'bg-orange-500 ring-orange-300/40', quantity: 0, includeInPrint: true },
    { id: 'rose_yellow', name: 'Yellow', swatchClass: 'bg-yellow-400 ring-yellow-200/50', quantity: 0, includeInPrint: true },
    { id: 'rose_lavender', name: 'Lavender / Purple', swatchClass: 'bg-purple-400 ring-purple-300/40', quantity: 0, includeInPrint: true },
    { id: 'rose_cream', name: 'Cream / Champagne', swatchClass: 'bg-amber-100 ring-amber-200/50', quantity: 0, includeInPrint: true },
    { id: 'rose_coral', name: 'Coral', swatchClass: 'bg-rose-400 ring-rose-300/40', quantity: 0, includeInPrint: true },
    { id: 'rose_burgundy', name: 'Burgundy / Deep Red', swatchClass: 'bg-rose-950 ring-rose-500/40', quantity: 0, includeInPrint: true },
    {
      id: 'rose_bicolor',
      name: 'Bi-Color / Two-Tone',
      swatchClass: 'bg-gradient-to-br from-rose-500 to-amber-100 ring-rose-300/40',
      quantity: 0,
      includeInPrint: true,
    },
    { id: 'rose_blue', name: 'Blue (Dyed)', swatchClass: 'bg-blue-500 ring-blue-300/40', quantity: 0, includeInPrint: true },
    { id: 'rose_black', name: 'Black / Dark Maroon', swatchClass: 'bg-slate-950 ring-slate-500/60', quantity: 0, includeInPrint: true },
    { id: 'rose_green', name: 'Green', swatchClass: 'bg-lime-400 ring-lime-200/50', quantity: 0, includeInPrint: true },
  ],
  gypso: [
    { id: 'gypso_white', name: 'White (Natural)', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0, includeInPrint: true },
    { id: 'gypso_pink', name: 'Pink (Tinted)', swatchClass: 'bg-pink-400 ring-pink-300/40', quantity: 0, includeInPrint: true },
    { id: 'gypso_blue', name: 'Blue (Tinted)', swatchClass: 'bg-sky-400 ring-sky-300/40', quantity: 0, includeInPrint: true },
    { id: 'gypso_purple', name: 'Purple / Lavender (Tinted)', swatchClass: 'bg-violet-400 ring-violet-300/40', quantity: 0, includeInPrint: true },
    { id: 'gypso_yellow', name: 'Yellow (Tinted)', swatchClass: 'bg-yellow-300 ring-yellow-200/50', quantity: 0, includeInPrint: true },
    { id: 'gypso_peach', name: 'Peach (Tinted)', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0, includeInPrint: true },
    { id: 'gypso_red', name: 'Red (Tinted)', swatchClass: 'bg-red-500 ring-red-400/40', quantity: 0, includeInPrint: true },
    {
      id: 'gypso_rainbow',
      name: 'Rainbow / Mix',
      swatchClass: 'bg-gradient-to-br from-pink-400 via-yellow-300 to-sky-400 ring-slate-300/40',
      quantity: 0,
      includeInPrint: true,
    },
  ],
  spray_roses: [
    { id: 'spray_red', name: 'Red', swatchClass: 'bg-red-600 ring-red-400/40', quantity: 0, includeInPrint: true },
    { id: 'spray_white', name: 'White', swatchClass: 'bg-slate-50 ring-slate-300/60', quantity: 0, includeInPrint: true },
    { id: 'spray_baby_pink', name: 'Baby Pink', swatchClass: 'bg-pink-300 ring-pink-200/50', quantity: 0, includeInPrint: true },
    { id: 'spray_hot_pink', name: 'Hot Pink / Dark Pink', swatchClass: 'bg-pink-600 ring-pink-400/40', quantity: 0, includeInPrint: true },
    { id: 'spray_peach', name: 'Peach', swatchClass: 'bg-orange-200 ring-orange-200/50', quantity: 0, includeInPrint: true },
    { id: 'spray_orange', name: 'Orange', swatchClass: 'bg-orange-500 ring-orange-300/40', quantity: 0, includeInPrint: true },
    { id: 'spray_yellow', name: 'Yellow', swatchClass: 'bg-yellow-400 ring-yellow-200/50', quantity: 0, includeInPrint: true },
    { id: 'spray_lavender', name: 'Lavender / Purple', swatchClass: 'bg-purple-400 ring-purple-300/40', quantity: 0, includeInPrint: true },
    { id: 'spray_cream', name: 'Cream / Champagne', swatchClass: 'bg-amber-100 ring-amber-200/50', quantity: 0, includeInPrint: true },
    { id: 'spray_coral', name: 'Coral', swatchClass: 'bg-rose-400 ring-rose-300/40', quantity: 0, includeInPrint: true },
    { id: 'spray_burgundy', name: 'Burgundy / Deep Red', swatchClass: 'bg-rose-950 ring-rose-500/40', quantity: 0, includeInPrint: true },
    {
      id: 'spray_bicolor',
      name: 'Bi-Color / Mix',
      swatchClass: 'bg-gradient-to-br from-pink-500 to-amber-100 ring-pink-300/40',
      quantity: 0,
      includeInPrint: true,
    },
  ],
};

const CATEGORY_META: {
  id: CategoryId;
  shortTitle: string;
  title: string;
  unitNoun: string;
  subtitle: string;
  accentText: string;
  accentBorder: string;
  accentBar: string;
  fileSlug: string;
}[] = [
  {
    id: 'roses',
    shortTitle: 'Roses',
    title: 'Roses',
    unitNoun: 'colors',
    subtitle: 'All standard rose colors & varieties',
    accentText: 'text-rose-400',
    accentBorder: 'border-rose-500/35',
    accentBar: 'border-t-rose-500/70',
    fileSlug: 'roses',
  },
  {
    id: 'gypso',
    shortTitle: 'Gypso',
    title: 'Gypso (Gypsophila)',
    unitNoun: 'shades',
    subtitle: 'Natural white & tinted gypso shades',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-500/35',
    accentBar: 'border-t-sky-400/70',
    fileSlug: 'gypso',
  },
  {
    id: 'spray_roses',
    shortTitle: 'Spray Roses',
    title: 'Spray Roses',
    unitNoun: 'colors',
    subtitle: 'All spray rose colors & mixes',
    accentText: 'text-pink-400',
    accentBorder: 'border-pink-500/35',
    accentBar: 'border-t-pink-500/70',
    fileSlug: 'spray-roses',
  },
];

const ALLOWED_UNITS: UnitLabel[] = ['Units', 'Bunches', 'Stems', 'Boxes'];

const DEFAULT_INCLUDED_CATEGORIES: Record<CategoryId, boolean> = {
  roses: true,
  gypso: true,
  spray_roses: true,
};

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

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function loadStoredCalculator(): StockCalculatorStore {
  const fallback: StockCalculatorStore = {
    version: 2,
    unit: 'Units',
    notes: '',
    updatedAt: new Date().toISOString(),
    includedCategories: { ...DEFAULT_INCLUDED_CATEGORIES },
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

    const rawInc = parsed.includedCategories;
    const includedCategories: Record<CategoryId, boolean> = {
      roses: rawInc?.roses !== false,
      gypso: rawInc?.gypso !== false,
      spray_roses: rawInc?.spray_roses !== false,
    };

    const merged: Record<CategoryId, StockColorItem[]> = cloneDefaultItems();
    (['roses', 'gypso', 'spray_roses'] as CategoryId[]).forEach((cat) => {
      const savedList = Array.isArray(parsed.items?.[cat]) ? parsed.items[cat] : [];
      const savedById = new Map<string, Partial<StockColorItem>>();
      savedList.forEach((entry) => {
        if (entry && typeof entry.id === 'string' && typeof entry.name === 'string') {
          savedById.set(entry.id, entry);
        }
      });

      const base = merged[cat].map((def) => {
        const match = savedById.get(def.id);
        return match
          ? {
              ...def,
              quantity: sanitizeQty(match.quantity),
              includeInPrint: match.includeInPrint !== false,
            }
          : def;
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
          includeInPrint: entry.includeInPrint !== false,
          isCustom: true,
        }));

      merged[cat] = [...base, ...customs];
    });

    return {
      version: 2,
      unit,
      notes,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
      includedCategories,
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

async function copyTextToClipboard(text: string): Promise<void> {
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
  const [printOnlyView, setPrintOnlyView] = useState(false);
  const [quickAddDrafts, setQuickAddDrafts] = useState<Record<string, string>>({});
  const [addingCategory, setAddingCategory] = useState<CategoryId | null>(null);
  const [newColorName, setNewColorName] = useState('');
  const [newColorSwatch, setNewColorSwatch] = useState(SWATCH_CHOICES[0].className);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<'combined' | CategoryId | null>(null);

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
    const calc = (cat: CategoryId) => {
      const list = store.items[cat];
      const catIncluded = store.includedCategories[cat];
      const total = roundTwo(list.reduce((sum, item) => sum + item.quantity, 0));
      const activeColors = list.filter((item) => item.quantity > 0).length;
      const checkedRows = list.filter((item) => item.includeInPrint);
      const checkedRowQty = roundTwo(checkedRows.reduce((sum, item) => sum + item.quantity, 0));
      const checkedActiveColors = checkedRows.filter((item) => item.quantity > 0).length;
      const combinedPrintTotal = catIncluded ? checkedRowQty : 0;
      const combinedExcludedTotal = roundTwo(total - combinedPrintTotal);
      const rowExcludedTotal = roundTwo(total - checkedRowQty);
      return {
        total,
        activeColors,
        totalColors: list.length,
        catIncluded,
        selectedRowCount: checkedRows.length,
        checkedRowQty,
        checkedActiveColors,
        rowExcludedTotal,
        combinedPrintTotal,
        combinedExcludedTotal,
      };
    };

    const roses = calc('roses');
    const gypso = calc('gypso');
    const spray_roses = calc('spray_roses');

    const grandTotal = roundTwo(roses.total + gypso.total + spray_roses.total);
    const grandPrintTotal = roundTwo(
      roses.combinedPrintTotal + gypso.combinedPrintTotal + spray_roses.combinedPrintTotal
    );
    const grandExcludedTotal = roundTwo(grandTotal - grandPrintTotal);
    const selectedCategoryCount = [roses, gypso, spray_roses].filter(
      (c) => c.catIncluded && c.selectedRowCount > 0
    ).length;
    const grandPrintRows =
      (roses.catIncluded ? roses.selectedRowCount : 0) +
      (gypso.catIncluded ? gypso.selectedRowCount : 0) +
      (spray_roses.catIncluded ? spray_roses.selectedRowCount : 0);

    return {
      roses,
      gypso,
      spray_roses,
      grandTotal,
      grandPrintTotal,
      grandExcludedTotal,
      selectedCategoryCount,
      grandPrintRows,
      grandActiveColors: roses.activeColors + gypso.activeColors + spray_roses.activeColors,
      grandLedgerTotal:
        ledgerStockByCategory.roses +
        ledgerStockByCategory.gypso +
        ledgerStockByCategory.spray_roses,
    };
  }, [store.items, store.includedCategories, ledgerStockByCategory]);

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

  const toggleCategoryPrint = (category: CategoryId) => {
    setStore((prev) => {
      const nextIncluded = !prev.includedCategories[category];
      const hasAnyRowChecked = prev.items[category].some((item) => item.includeInPrint);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        includedCategories: {
          ...prev.includedCategories,
          [category]: nextIncluded,
        },
        // If turning category back on while every row was unchecked, re-check all rows
        items:
          nextIncluded && !hasAnyRowChecked
            ? {
                ...prev.items,
                [category]: prev.items[category].map((item) => ({
                  ...item,
                  includeInPrint: true,
                })),
              }
            : prev.items,
      };
    });
  };

  const toggleRowPrint = (category: CategoryId, id: string) => {
    setStore((prev) => {
      const nextList = prev.items[category].map((item) =>
        item.id === id ? { ...item, includeInPrint: !item.includeInPrint } : item
      );
      const turnedOn = nextList.find((item) => item.id === id)?.includeInPrint;
      const anyChecked = nextList.some((item) => item.includeInPrint);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        includedCategories: {
          ...prev.includedCategories,
          [category]: turnedOn ? true : anyChecked ? prev.includedCategories[category] : false,
        },
        items: {
          ...prev.items,
          [category]: nextList,
        },
      };
    });
  };

  const setSectionPrintSelection = (
    category: CategoryId,
    mode: 'all' | 'in_stock' | 'none'
  ) => {
    setStore((prev) => {
      const nextList = prev.items[category].map((item) => ({
        ...item,
        includeInPrint:
          mode === 'all' ? true : mode === 'none' ? false : item.quantity > 0,
      }));
      const anyChecked = nextList.some((item) => item.includeInPrint);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        includedCategories: {
          ...prev.includedCategories,
          [category]: mode === 'none' ? false : anyChecked,
        },
        items: {
          ...prev.items,
          [category]: nextList,
        },
      };
    });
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
      includeInPrint: true,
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

  const buildSelectedCategoryReport = useCallback(
    (catId: CategoryId): StockCalculatorCategoryReport => {
      const meta = CATEGORY_META.find((m) => m.id === catId)!;
      return {
        title: meta.title,
        ledgerStock: ledgerStockByCategory[catId],
        items: store.items[catId]
          .filter((item) => item.includeInPrint)
          .map((item) => ({
            name: item.name,
            quantity: item.quantity,
          })),
      };
    },
    [ledgerStockByCategory, store.items]
  );

  const handlePrintSelected = useCallback(() => {
    const selectedMetas = CATEGORY_META.filter(
      (meta) =>
        store.includedCategories[meta.id] &&
        store.items[meta.id].some((item) => item.includeInPrint)
    );

    if (selectedMetas.length === 0) {
      onNotify('Check at least one category and color to include in print');
      return;
    }

    const categories = selectedMetas.map((meta) => buildSelectedCategoryReport(meta.id));
    const isAllThree = selectedMetas.length === CATEGORY_META.length;
    const isSingle = selectedMetas.length === 1;
    const heading = isAllThree
      ? 'Flower Stock Report (Stock Calculator)'
      : isSingle
        ? `${selectedMetas[0].title} Stock Report`
        : `${selectedMetas.map((m) => m.shortTitle).join(' & ')} Stock Report`;
    const slug = isAllThree
      ? 'stock-report'
      : selectedMetas.map((m) => m.fileSlug).join('-');

    const html = buildStockCalculatorReportHtml(state, {
      reportDate,
      unit: store.unit,
      notes: store.notes,
      inStockOnly,
      reportHeading: heading,
      categories,
    });

    onPrintReport({
      title: heading,
      subtitle: `${formatDisplayDate(reportDate)} · ${store.unit} · ${selectedMetas
        .map((m) => m.shortTitle)
        .join(', ')}`,
      filename: `gulf-${slug}-${reportDate}.html`,
      html,
    });
  }, [
    state,
    reportDate,
    store.unit,
    store.notes,
    store.includedCategories,
    store.items,
    inStockOnly,
    buildSelectedCategoryReport,
    onPrintReport,
    onNotify,
  ]);

  const handlePrintSingleCategory = useCallback(
    (catId: CategoryId) => {
      const meta = CATEGORY_META.find((m) => m.id === catId)!;
      const report = buildSelectedCategoryReport(catId);
      if (report.items.length === 0) {
        onNotify(`Check at least one color in ${meta.shortTitle} to print`);
        return;
      }
      const heading = `${meta.title} Stock Report`;
      const html = buildStockCalculatorReportHtml(state, {
        reportDate,
        unit: store.unit,
        notes: store.notes,
        inStockOnly,
        reportHeading: heading,
        categories: [report],
      });
      onPrintReport({
        title: heading,
        subtitle: `${formatDisplayDate(reportDate)} · ${store.unit} · ${report.items.length} colors selected`,
        filename: `gulf-${meta.fileSlug}-stock-${reportDate}.html`,
        html,
      });
    },
    [
      state,
      reportDate,
      store.unit,
      store.notes,
      inStockOnly,
      buildSelectedCategoryReport,
      onPrintReport,
      onNotify,
    ]
  );

  useEffect(() => {
    registerPrintHandler(handlePrintSelected);
  }, [registerPrintHandler, handlePrintSelected]);

  const markCopied = (target: 'combined' | CategoryId) => {
    setCopiedTarget(target);
    window.setTimeout(() => {
      setCopiedTarget((curr) => (curr === target ? null : curr));
    }, 2000);
  };

  const handleCopyCategories = async (
    target: 'combined' | CategoryId,
    catIds: CategoryId[]
  ) => {
    const validMetas = catIds
      .map((id) => CATEGORY_META.find((m) => m.id === id)!)
      .filter((meta) => store.items[meta.id].some((item) => item.includeInPrint));

    if (validMetas.length === 0) {
      onNotify('Check at least one category and color to copy');
      return;
    }

    const isSingle = validMetas.length === 1;
    const headerTitle = isSingle
      ? `${state.config.branchName} — ${validMetas[0].title} Stock Report`
      : `${state.config.branchName} — Stock Report`;

    const lines: string[] = [
      `*${state.config.companyName}*`,
      headerTitle,
      `Date: ${formatDisplayDate(reportDate)}`,
      `Unit: ${store.unit}`,
      '',
    ];

    let totalCopied = 0;
    validMetas.forEach((meta) => {
      const checked = store.items[meta.id].filter((item) => item.includeInPrint);
      const sectionTotal = roundTwo(checked.reduce((sum, item) => sum + item.quantity, 0));
      totalCopied = roundTwo(totalCopied + sectionTotal);
      const nonZero = checked.filter((item) => item.quantity > 0);
      lines.push(`*${meta.title.toUpperCase()} — ${formatNumber(sectionTotal)} ${store.unit}*`);
      if (nonZero.length === 0) {
        lines.push('  • None (0)');
      } else {
        nonZero.forEach((item) => {
          lines.push(`  • ${item.name}: ${formatNumber(item.quantity)}`);
        });
      }
      lines.push('');
    });

    if (!isSingle) {
      lines.push(`*SELECTED TOTAL: ${formatNumber(totalCopied)} ${store.unit}*`);
    }
    if (store.notes.trim()) {
      lines.push(`Note: ${store.notes.trim()}`);
    }

    await copyTextToClipboard(lines.join('\n'));
    markCopied(target);
    onNotify(
      isSingle
        ? `${validMetas[0].shortTitle} stock report copied`
        : `Selected stock report copied (${validMetas.map((m) => m.shortTitle).join(', ')})`
    );
  };

  const handleCopySelected = () => {
    const selectedIds = CATEGORY_META.filter(
      (meta) =>
        store.includedCategories[meta.id] &&
        store.items[meta.id].some((item) => item.includeInPrint)
    ).map((meta) => meta.id);
    void handleCopyCategories('combined', selectedIds);
  };

  const visibleCategories =
    categoryFilter === 'ALL'
      ? CATEGORY_META
      : CATEGORY_META.filter((c) => c.id === categoryFilter);

  const renderLedgerDiff = (counted: number, ledgerQty: number) => {
    const diff = roundTwo(counted - ledgerQty);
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
      {/* Top KPI Summary Cards (Each category separate with Print toggle) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
        {CATEGORY_META.map((meta) => {
          const stats = categoryTotals[meta.id];
          const isIncluded = stats.catIncluded && stats.selectedRowCount > 0;
          const isPartial =
            isIncluded && stats.selectedRowCount < stats.totalColors;

          return (
            <div
              key={meta.id}
              className={`rounded-xl border border-t-2 bg-slate-900 p-3.5 transition sm:p-4 ${
                isIncluded
                  ? `border-slate-800 ${meta.accentBar}`
                  : 'border-slate-800/70 border-t-slate-700 opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCategoryFilter((curr) => (curr === meta.id ? 'ALL' : meta.id))
                  }
                  className={`text-left text-[11px] font-semibold uppercase tracking-wider hover:underline ${meta.accentText}`}
                  title={`Focus on ${meta.shortTitle}`}
                >
                  {meta.shortTitle}
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-medium text-slate-300 select-none">
                  <input
                    type="checkbox"
                    checked={stats.catIncluded}
                    onChange={() => toggleCategoryPrint(meta.id)}
                    className="h-3.5 w-3.5 cursor-pointer rounded border-slate-600 bg-slate-950 accent-emerald-500"
                    aria-label={`Include ${meta.shortTitle} in combined print`}
                  />
                  <span className={isIncluded ? 'text-emerald-300' : 'text-slate-500'}>
                    Print
                  </span>
                </label>
              </div>

              <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
                {formatNumber(stats.total)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                {stats.activeColors}/{stats.totalColors} {meta.unitNoun} · {store.unit}
              </p>

              <div className="mt-1.5 text-[11px] font-medium tabular-nums">
                {!isIncluded ? (
                  <span className="text-amber-300/90">Skipped in combined print</span>
                ) : isPartial || stats.rowExcludedTotal > 0 ? (
                  <span className="text-emerald-300">
                    In Print: {formatNumber(stats.combinedPrintTotal)} ({stats.selectedRowCount}/
                    {stats.totalColors})
                  </span>
                ) : (
                  <span className="text-emerald-400">
                    In Print: {formatNumber(stats.combinedPrintTotal)}
                  </span>
                )}
              </div>

              {renderLedgerDiff(stats.total, ledgerStockByCategory[meta.id])}
            </div>
          );
        })}

        {/* Combined Stock vs Print Card */}
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Selected For Print
          </p>
          <p className="mt-1 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {formatNumber(categoryTotals.grandPrintTotal)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-200/80 tabular-nums">
            {categoryTotals.selectedCategoryCount} of 3 sections · {store.unit}
          </p>
          <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
            <span className="text-slate-300">
              All Stock: {formatNumber(categoryTotals.grandTotal)}
            </span>
            {categoryTotals.grandExcludedTotal > 0 && (
              <span className="text-amber-300">
                −{formatNumber(categoryTotals.grandExcludedTotal)} off
              </span>
            )}
          </div>
          {renderLedgerDiff(categoryTotals.grandTotal, categoryTotals.grandLedgerTotal)}
        </div>
      </div>

      {/* Controls & Separate Print Selection Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4">
        {/* Row 1: View Tabs + Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-950 p-1">
            {(
              [
                { id: 'ALL', label: 'All Sections (3)' },
                { id: 'roses', label: 'Roses Only' },
                { id: 'gypso', label: 'Gypso Only' },
                { id: 'spray_roses', label: 'Spray Roses Only' },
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

          <div className="flex flex-wrap items-center gap-2">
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

            <button
              type="button"
              onClick={() => setPrintOnlyView((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                printOnlyView
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
              title="Show only colors currently checked for print"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Print List Only</span>
            </button>
          </div>
        </div>

        {/* Row 2: Combined Print Checklist + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Add to Print:
            </span>
            {CATEGORY_META.map((meta) => {
              const stats = categoryTotals[meta.id];
              const active = stats.catIncluded && stats.selectedRowCount > 0;
              return (
                <label
                  key={meta.id}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition select-none ${
                    active
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-100'
                      : 'border-slate-800 bg-slate-950 text-slate-500 hover:border-slate-700 hover:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={stats.catIncluded}
                    onChange={() => toggleCategoryPrint(meta.id)}
                    className="h-3.5 w-3.5 cursor-pointer rounded border-slate-600 bg-slate-950 accent-emerald-500"
                  />
                  <span>{meta.shortTitle}</span>
                  <span className="tabular-nums text-[11px] text-slate-400">
                    ({formatNumber(stats.checkedRowQty)})
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySelected}
              disabled={categoryTotals.grandPrintRows === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedTarget === 'combined' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>{copiedTarget === 'combined' ? 'Copied' : 'Copy Selected'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintSelected}
              disabled={categoryTotals.grandPrintRows === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>
                Print Selected ({formatNumber(categoryTotals.grandPrintTotal)})
              </span>
            </button>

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
                <span className="text-[11px] font-medium text-rose-300">Reset all to 0?</span>
                <button
                  type="button"
                  onClick={handleClearAllQuantities}
                  className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                >
                  Yes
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
      </div>

      {/* Separate Flower Category Sections */}
      <div className="space-y-6">
        {visibleCategories.map((meta) => {
          const allItems = store.items[meta.id];
          const displayItems = allItems.filter((item) => {
            if (inStockOnly && item.quantity <= 0) return false;
            if (printOnlyView && !item.includeInPrint) return false;
            return true;
          });
          const stats = categoryTotals[meta.id];
          const isAdding = addingCategory === meta.id;
          const isSectionInCombinedPrint = stats.catIncluded && stats.selectedRowCount > 0;

          return (
            <section
              key={meta.id}
              className={`overflow-hidden rounded-xl border border-t-2 bg-slate-900 transition ${
                isSectionInCombinedPrint
                  ? `border-slate-800 ${meta.accentBar}`
                  : 'border-slate-800/80 border-t-slate-700'
              }`}
            >
              {/* Section Header with Independent Print Toggle + Copy/Print */}
              <div className="flex flex-col gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={stats.catIncluded}
                    onChange={() => toggleCategoryPrint(meta.id)}
                    aria-label={`Include ${meta.title} section in combined print`}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-600 bg-slate-950 accent-emerald-500"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h2 className="font-display text-base font-bold text-white">
                        {meta.title}
                      </h2>
                      <span className={`text-xs font-semibold tabular-nums ${meta.accentText}`}>
                        Stock: {formatNumber(stats.total)} {store.unit}
                      </span>
                      <span className="text-slate-600">·</span>
                      {isSectionInCombinedPrint ? (
                        <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                          Print: {formatNumber(stats.checkedRowQty)} {store.unit} (
                          {stats.selectedRowCount}/{stats.totalColors})
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-amber-300">
                          Excluded from combined print
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {meta.subtitle} · {stats.activeColors} with stock · Ledger Ref:{' '}
                      <span className="tabular-nums text-slate-300">
                        {formatNumber(ledgerStockByCategory[meta.id])}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Per-Section Selection + Standalone Copy / Print + Add Color */}
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                    <span className="px-2 text-slate-500">Pick:</span>
                    <button
                      type="button"
                      onClick={() => setSectionPrintSelection(meta.id, 'all')}
                      className="rounded-md px-2 py-1 font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSectionPrintSelection(meta.id, 'in_stock')}
                      className="rounded-md px-2 py-1 font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                      title="Check only colors with quantity above 0"
                    >
                      In Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setSectionPrintSelection(meta.id, 'none')}
                      className="rounded-md px-2 py-1 font-medium text-slate-400 transition hover:bg-slate-800 hover:text-amber-300"
                    >
                      None
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={stats.selectedRowCount === 0}
                    onClick={() => void handleCopyCategories(meta.id, [meta.id])}
                    title={`Copy only ${meta.shortTitle} checked colors`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {copiedTarget === meta.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span>{copiedTarget === meta.id ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={stats.selectedRowCount === 0}
                    onClick={() => handlePrintSingleCategory(meta.id)}
                    title={`Print only ${meta.shortTitle} checked colors`}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print {meta.shortTitle}</span>
                  </button>

                  {stats.total > 0 && (
                    <button
                      type="button"
                      onClick={() => handleClearCategory(meta.id, meta.shortTitle)}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
                    >
                      Clear Qty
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
                  <div className="col-span-5 flex items-center gap-2.5">
                    <span className="w-4 text-center">Prt</span>
                    <span>Color / Variety</span>
                  </div>
                  <div className="col-span-3 text-center">Quantity ({store.unit})</div>
                  <div className="col-span-3 text-center">Quick Add (+ / −)</div>
                  <div className="col-span-1 text-right">Share</div>
                </div>
              )}

              {/* Color Rows */}
              {displayItems.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">
                  {printOnlyView && !inStockOnly
                    ? `No ${meta.shortTitle.toLowerCase()} colors checked for print. Click "All" above or turn off "Print List Only".`
                    : `No matching ${meta.shortTitle.toLowerCase()} items. Adjust "In Stock Only" or "Print List Only" to view all rows.`}
                </div>
              ) : (
                <div
                  className={`divide-y divide-slate-800/70 transition ${
                    stats.catIncluded ? '' : 'opacity-65'
                  }`}
                >
                  {displayItems.map((item) => {
                    const sharePct =
                      stats.total > 0 ? Math.round((item.quantity / stats.total) * 100) : 0;
                    const hasQty = item.quantity > 0;
                    const draft = quickAddDrafts[item.id] ?? '';
                    const isRowChecked = item.includeInPrint;

                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col gap-2.5 px-4 py-3 transition sm:grid sm:grid-cols-12 sm:items-center sm:gap-3 sm:px-5 sm:py-2.5 ${
                          !isRowChecked
                            ? 'bg-slate-950/40 opacity-50 hover:opacity-75'
                            : hasQty
                              ? 'bg-emerald-500/[0.04]'
                              : 'hover:bg-slate-800/30'
                        }`}
                      >
                        {/* Print Checkbox + Swatch + Color Name */}
                        <div className="flex min-w-0 items-center justify-between gap-2 sm:col-span-5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isRowChecked}
                              onChange={() => toggleRowPrint(meta.id, item.id)}
                              aria-label={`Include ${item.name} in ${meta.shortTitle} print`}
                              title={
                                isRowChecked
                                  ? 'Included in print (click to skip)'
                                  : 'Skipped in print (click to include)'
                              }
                              className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-600 bg-slate-950 accent-emerald-500"
                            />
                            <span
                              className={`h-3.5 w-3.5 shrink-0 rounded-full ring-1 ${item.swatchClass}`}
                              aria-hidden="true"
                            />
                            <span
                              className={`truncate text-xs font-medium sm:text-[13px] ${
                                !isRowChecked
                                  ? 'text-slate-400'
                                  : hasQty
                                    ? 'font-semibold text-white'
                                    : 'text-slate-200'
                              }`}
                            >
                              {item.name}
                            </span>
                            {!isRowChecked && (
                              <span className="shrink-0 text-[10px] font-medium text-amber-300/90">
                                Off print
                              </span>
                            )}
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
                                hasQty && isRowChecked
                                  ? 'border-emerald-500/50 text-emerald-300'
                                  : hasQty
                                    ? 'border-amber-500/40 text-amber-200'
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
                            <span
                              className={
                                isRowChecked
                                  ? 'font-medium text-emerald-400'
                                  : 'font-medium text-slate-500'
                              }
                            >
                              {sharePct}%
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Section Subtotal Footer: Separate Counted vs Print Total */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs sm:px-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-slate-300">
                    {meta.shortTitle} Subtotal
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    Total Stock:{' '}
                    <strong className="text-white">
                      {formatNumber(stats.total)} {store.unit}
                    </strong>
                  </span>
                  {stats.rowExcludedTotal > 0 && (
                    <span className="text-amber-300/90 tabular-nums">
                      Skipped: {formatNumber(stats.rowExcludedTotal)} {store.unit}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-slate-400">
                    {stats.selectedRowCount}/{stats.totalColors} checked
                  </span>
                  <span className="font-display text-sm font-bold text-emerald-300">
                    Print: {formatNumber(stats.checkedRowQty)} {store.unit}
                  </span>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Report Notes & Separate Totals Footer */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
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

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950 px-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                All Stock
              </span>
              <span className="font-display text-base font-bold text-white tabular-nums">
                {formatNumber(categoryTotals.grandTotal)} {store.unit}
              </span>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                In Print
              </span>
              <span className="font-display text-lg font-bold text-white tabular-nums">
                {formatNumber(categoryTotals.grandPrintTotal)} {store.unit}
              </span>
            </div>

            <button
              type="button"
              onClick={handlePrintSelected}
              disabled={categoryTotals.grandPrintRows === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Printer className="h-4 w-4" />
              <span>Print Selected</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
