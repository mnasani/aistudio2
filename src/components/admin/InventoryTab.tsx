import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  ImagePlus,
  Layers,
  Package,
  PackagePlus,
  Palette,
  Pencil,
  Plus,
  Ruler,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, exportToCsv } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  AVAILABLE_SIZES,
  CATEGORY_SUBTYPES,
  getProductPriceRange,
  getVariantPricing,
  isProductBestSeller,
  suggestSizeGroupKey,
  type AppSettings,
  type AttributeColor,
  type AttributeSizeGroup,
  type Product,
  type ProductBadge,
  type ProductCategory,
  type ProductVariantInput,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';
import { AttributeCatalogPanel } from './AttributeCatalogPanel';

export type InventoryStockFilter = 'all' | 'low' | 'out';

interface InventoryTabProps {
  products: Product[];
  settings: AppSettings;
  canManage: boolean;
  canDelete?: boolean;
  initialStockFilter?: InventoryStockFilter;
  stockFilterNonce?: number;
  onRefresh: () => void;
}

interface EditableVariantRow {
  rowKey: string;
  size: string;
  color: string;
  colorHex: string;
  priceDelta: string;
  discountPercent: string;
  stock: string;
}

export function InventoryTab({
  products,
  settings,
  canManage,
  canDelete = false,
  initialStockFilter = 'all',
  stockFilterNonce = 0,
  onRefresh,
}: InventoryTabProps) {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<'products' | 'attributes'>('products');
  const [sizeGroups, setSizeGroups] = useState<AttributeSizeGroup[]>([]);
  const [colorPalette, setColorPalette] = useState<AttributeColor[]>([]);

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<InventoryStockFilter>(initialStockFilter);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [quickUploadId, setQuickUploadId] = useState<number | null>(null);
  const [restockingId, setRestockingId] = useState<number | null>(null);

  useEffect(() => {
    setStockFilter(initialStockFilter);
  }, [initialStockFilter, stockFilterNonce]);

  useEffect(() => {
    api
      .getAdminAttributes()
      .then((res) => {
        setSizeGroups(res.sizeGroups);
        setColorPalette(res.colors);
      })
      .catch(() => {
        // Fallback to default constants if offline
      });
  }, []);

  // Form state
  const [code, setCode] = useState('');
  const [category, setCategory] = useState<ProductCategory>('نسائي');
  const [subType, setSubType] = useState('فساتين');
  const [sizeGroupKey, setSizeGroupKey] = useState('clothing_adult');
  const [name, setName] = useState('');
  const [size, setSize] = useState('M');
  const [color, setColor] = useState('');
  const [image, setImage] = useState('');
  const [badge, setBadge] = useState<ProductBadge>('عادي');
  const [discountPercent, setDiscountPercent] = useState(10);
  const [cost, setCost] = useState('0');
  const [price, setPrice] = useState('0');
  const [stock, setStock] = useState('1');
  const [syncAccounting, setSyncAccounting] = useState(true);

  // Variants builder state
  const [useVariants, setUseVariants] = useState(false);
  const [pickedSizes, setPickedSizes] = useState<string[]>([]);
  const [pickedColors, setPickedColors] = useState<string[]>([]);
  const [variantRows, setVariantRows] = useState<EditableVariantRow[]>([]);
  const [defaultVariantStock, setDefaultVariantStock] = useState('4');

  // Bulk adjustment bar state (for raising/lowering price or setting discount on a specific size/color/all)
  const [bulkScope, setBulkScope] = useState<'all' | 'size' | 'color'>('all');
  const [bulkTargetValue, setBulkTargetValue] = useState('');
  const [bulkPriceDelta, setBulkPriceDelta] = useState('');
  const [bulkDiscount, setBulkDiscount] = useState('');
  const [bulkStock, setBulkStock] = useState('');

  const activeSizeGroup = useMemo(
    () => sizeGroups.find((g) => g.key === sizeGroupKey) || sizeGroups[0] || null,
    [sizeGroups, sizeGroupKey]
  );

  const currentSizesList = useMemo(
    () => (activeSizeGroup && activeSizeGroup.sizes.length > 0 ? activeSizeGroup.sizes : AVAILABLE_SIZES),
    [activeSizeGroup]
  );

  const colorHexByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of colorPalette) map.set(c.name.trim(), c.hex);
    return map;
  }, [colorPalette]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock < settings.lowStockThreshold).length,
    [products, settings.lowStockThreshold]
  );
  const outOfStockCount = useMemo(() => products.filter((p) => p.stock === 0).length, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchStock =
        stockFilter === 'all' ||
        (stockFilter === 'low' && p.stock < settings.lowStockThreshold) ||
        (stockFilter === 'out' && p.stock === 0);
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        Boolean(p.variants?.some((v) => v.size.toLowerCase().includes(q) || v.color.toLowerCase().includes(q)));
      return matchStock && matchQ;
    });
  }, [products, search, stockFilter, settings.lowStockThreshold]);

  const totalPieces = products.reduce((s, p) => s + p.stock, 0);

  async function handleQuickRestock(p: Product, addQty: number) {
    setRestockingId(p.id);
    try {
      let nextVariants: ProductVariantInput[] | undefined;
      if (p.variants && p.variants.length > 0) {
        // Add stock to the lowest-stock variant so variant stock & total stock stay in sync
        let minIdx = 0;
        for (let i = 1; i < p.variants.length; i++) {
          if (p.variants[i].stock < p.variants[minIdx].stock) minIdx = i;
        }
        nextVariants = p.variants.map((v, idx) => ({
          size: v.size,
          color: v.color,
          colorHex: v.colorHex,
          priceDelta: v.priceDelta,
          discountPercent: v.discountPercent,
          stock: idx === minIdx ? v.stock + addQty : v.stock,
        }));
      }

      await api.updateProduct(p.id, {
        code: p.code,
        name: p.name,
        category: p.category,
        subType: p.subType,
        size: p.size,
        color: p.color,
        sizeGroupKey: p.sizeGroupKey || '',
        cost: p.cost,
        price: p.price,
        stock: p.stock + addQty,
        badge: p.badge,
        discountPercent: p.discountPercent,
        image: p.image,
        syncAccounting: false,
        ...(nextVariants ? { variants: nextVariants } : {}),
      });
      showToast(`تم تزويد مخزون "${p.name}" بـ +${addQty} قطع`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث كمية المخزون', 'error');
    } finally {
      setRestockingId(null);
    }
  }

  function resetBulkBar() {
    setBulkScope('all');
    setBulkTargetValue('');
    setBulkPriceDelta('');
    setBulkDiscount('');
    setBulkStock('');
  }

  function openCreate() {
    setEditing(null);
    const defaultCat: ProductCategory = 'نسائي';
    const defaultSub = CATEGORY_SUBTYPES[defaultCat][0];
    const suggestedKey = suggestSizeGroupKey(defaultCat, defaultSub);
    const group = sizeGroups.find((g) => g.key === suggestedKey);
    setCode(`MD-${Math.floor(100 + Math.random() * 900)}`);
    setCategory(defaultCat);
    setSubType(defaultSub);
    setSizeGroupKey(group ? group.key : sizeGroups[0]?.key || 'clothing_adult');
    setName('');
    setSize(group?.sizes[0] || 'M');
    setColor(colorPalette[0]?.name || 'أسود');
    setImage('');
    setBadge('عادي');
    setDiscountPercent(10);
    setCost('');
    setPrice('');
    setStock('10');
    setSyncAccounting(true);
    setUseVariants(false);
    setPickedSizes([]);
    setPickedColors([]);
    setVariantRows([]);
    setDefaultVariantStock('4');
    resetBulkBar();
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    const nextSub = p.subType || CATEGORY_SUBTYPES[p.category]?.[0] || '';
    const resolvedGroupKey =
      p.sizeGroupKey && sizeGroups.some((g) => g.key === p.sizeGroupKey)
        ? p.sizeGroupKey
        : suggestSizeGroupKey(p.category, nextSub);
    setCode(p.code);
    setCategory(p.category);
    setSubType(nextSub);
    setSizeGroupKey(resolvedGroupKey);
    setName(p.name);
    setSize(p.size);
    setColor(p.color);
    setImage(p.image || '');
    setBadge(p.badge);
    setDiscountPercent(p.discountPercent || 10);
    setCost(String(p.cost));
    setPrice(String(p.price));
    setStock(String(p.stock));
    setSyncAccounting(false);

    if (p.variants && p.variants.length > 0) {
      setUseVariants(true);
      const uniqueSz = Array.from(new Set(p.variants.map((v) => v.size)));
      const uniqueCol = Array.from(new Set(p.variants.map((v) => v.color)));
      setPickedSizes(uniqueSz);
      setPickedColors(uniqueCol);
      setVariantRows(
        p.variants.map((v) => ({
          rowKey: `${v.size}__${v.color}`,
          size: v.size,
          color: v.color,
          colorHex: v.colorHex || colorHexByName.get(v.color) || '#64748B',
          priceDelta: String(v.priceDelta ?? 0),
          discountPercent: String(v.discountPercent ?? 0),
          stock: String(v.stock ?? 0),
        }))
      );
    } else {
      setUseVariants(false);
      setPickedSizes([]);
      setPickedColors([]);
      setVariantRows([]);
    }
    resetBulkBar();
    setModalOpen(true);
  }

  function applySuggestedGroup(nextCat: ProductCategory, nextSub: string) {
    const suggested = suggestSizeGroupKey(nextCat, nextSub);
    const match = sizeGroups.find((g) => g.key === suggested);
    if (match) {
      setSizeGroupKey(match.key);
      if (!match.sizes.includes(size) && match.sizes.length > 0) {
        setSize(match.sizes[0]);
      }
    }
  }

  function handleCategoryChange(nextCat: ProductCategory) {
    setCategory(nextCat);
    const nextSub = CATEGORY_SUBTYPES[nextCat][0] || '';
    setSubType(nextSub);
    applySuggestedGroup(nextCat, nextSub);
  }

  function handleSubTypeChange(nextSub: string) {
    setSubType(nextSub);
    applySuggestedGroup(category, nextSub);
  }

  function handleSizeGroupChange(nextKey: string) {
    setSizeGroupKey(nextKey);
    const grp = sizeGroups.find((g) => g.key === nextKey);
    if (grp && grp.sizes.length > 0 && !grp.sizes.includes(size)) {
      setSize(grp.sizes[0]);
    }
  }

  function togglePickedSize(sz: string) {
    setPickedSizes((prev) => (prev.includes(sz) ? prev.filter((x) => x !== sz) : [...prev, sz]));
  }

  function togglePickedColor(colName: string) {
    setPickedColors((prev) =>
      prev.includes(colName) ? prev.filter((x) => x !== colName) : [...prev, colName]
    );
  }

  function handleGenerateVariants() {
    if (pickedSizes.length === 0 || pickedColors.length === 0) {
      showToast('اختر مقاساً واحداً ولوناً واحداً على الأقل لتوليد الخيارات', 'error');
      return;
    }
    const existingMap = new Map(variantRows.map((r) => [r.rowKey, r]));
    const nextRows: EditableVariantRow[] = [];
    for (const sz of pickedSizes) {
      for (const col of pickedColors) {
        const key = `${sz}__${col}`;
        const existing = existingMap.get(key);
        if (existing) {
          nextRows.push(existing);
        } else {
          nextRows.push({
            rowKey: key,
            size: sz,
            color: col,
            colorHex: colorHexByName.get(col) || '#64748B',
            priceDelta: '0',
            discountPercent: '0',
            stock: defaultVariantStock || '3',
          });
        }
      }
    }
    setVariantRows(nextRows);
    showToast(`تم تجهيز ${nextRows.length} خيار (مقاس × لون) بنجاح`, 'success');
  }

  function updateVariantField(
    rowKey: string,
    field: 'priceDelta' | 'discountPercent' | 'stock',
    value: string
  ) {
    setVariantRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? { ...row, [field]: value } : row))
    );
  }

  function removeVariantRow(rowKey: string) {
    setVariantRows((prev) => prev.filter((row) => row.rowKey !== rowKey));
  }

  function handleApplyBulkAdjustment() {
    if (variantRows.length === 0) return;
    if (bulkScope !== 'all' && !bulkTargetValue) {
      showToast('اختر المقاس أو اللون المستهدف أولاً', 'error');
      return;
    }
    if (bulkPriceDelta === '' && bulkDiscount === '' && bulkStock === '') {
      showToast('أدخل فرق السعر أو نسبة الخصم أو المخزون للتطبيق', 'error');
      return;
    }
    let updatedCount = 0;
    setVariantRows((prev) =>
      prev.map((row) => {
        const match =
          bulkScope === 'all' ||
          (bulkScope === 'size' && row.size === bulkTargetValue) ||
          (bulkScope === 'color' && row.color === bulkTargetValue);
        if (!match) return row;
        updatedCount += 1;
        return {
          ...row,
          ...(bulkPriceDelta !== '' ? { priceDelta: bulkPriceDelta } : {}),
          ...(bulkDiscount !== '' ? { discountPercent: bulkDiscount } : {}),
          ...(bulkStock !== '' ? { stock: bulkStock } : {}),
        };
      })
    );
    showToast(`تم تطبيق التعديل على ${updatedCount} خيار بنجاح`, 'success');
  }

  const variantsTotalStock = useMemo(
    () => variantRows.reduce((sum, r) => sum + Math.max(0, parseInt(r.stock, 10) || 0), 0),
    [variantRows]
  );

  const variantUniqueSizes = useMemo(
    () => Array.from(new Set(variantRows.map((r) => r.size))),
    [variantRows]
  );

  const variantUniqueColors = useMemo(
    () => Array.from(new Set(variantRows.map((r) => r.color))),
    [variantRows]
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (useVariants && variantRows.length === 0) {
      showToast('ولّد خياراً واحداً على الأقل أو ألغِ تفعيل وضع الخيارات المتعددة', 'error');
      return;
    }

    setSubmitting(true);
    const cleanedVariants: ProductVariantInput[] = useVariants
      ? variantRows.map((r) => ({
          size: r.size,
          color: r.color,
          colorHex: r.colorHex,
          priceDelta: Number(r.priceDelta) || 0,
          discountPercent: Math.min(99, Math.max(0, Number(r.discountPercent) || 0)),
          stock: Math.max(0, parseInt(r.stock, 10) || 0),
        }))
      : [];

    const effectiveStock = useVariants ? variantsTotalStock : parseInt(stock, 10) || 0;
    const primarySize = useVariants && cleanedVariants[0] ? cleanedVariants[0].size : size;
    const primaryColor = useVariants && cleanedVariants[0] ? cleanedVariants[0].color : color.trim();

    const payload = {
      code: code.trim(),
      name: name.trim(),
      category,
      subType,
      size: primarySize,
      color: primaryColor,
      sizeGroupKey,
      cost: Number(cost) || 0,
      price: Number(price) || 0,
      stock: effectiveStock,
      badge,
      discountPercent: badge === 'عرض' ? Number(discountPercent) || 0 : 0,
      image: image.trim(),
      syncAccounting,
      variants: cleanedVariants,
    };

    try {
      if (editing) {
        await api.updateProduct(editing.id, payload);
        showToast('تم تحديث بيانات القطعة وخياراتها بنجاح', 'success');
      } else {
        await api.createProduct(payload);
        showToast(syncAccounting ? 'تمت إضافة القطعة وترحيل التكلفة للمحاسبة' : 'تمت إضافة القطعة للمخزون', 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المنتج', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(p: Product) {
    try {
      await api.deleteProduct(p.id);
      showToast(`تم حذف "${p.name}" من المخزون`, 'info');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحذف', 'error');
    }
  }

  async function handleModalImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('الحد الأقصى لحجم الصورة هو 5 ميجابايت', 'error');
      e.target.value = '';
      return;
    }
    setUploadingImage(true);
    try {
      const res = await api.uploadProductImage(file);
      setImage(res.url);
      showToast('تم رفع صورة المنتج بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر رفع الصورة', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  }

  async function handleQuickRowImageUpload(p: Product, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('الحد الأقصى لحجم الصورة هو 5 ميجابايت', 'error');
      e.target.value = '';
      return;
    }
    setQuickUploadId(p.id);
    try {
      const res = await api.uploadProductImage(file);
      await api.updateProduct(p.id, {
        code: p.code,
        name: p.name,
        category: p.category,
        subType: p.subType,
        size: p.size,
        color: p.color,
        sizeGroupKey: p.sizeGroupKey || '',
        cost: p.cost,
        price: p.price,
        stock: p.stock,
        badge: p.badge,
        discountPercent: p.discountPercent,
        image: res.url,
        syncAccounting: false,
      });
      showToast(`تم تحديث صورة "${p.name}" وحفظها بنجاح`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الصورة', 'error');
    } finally {
      setQuickUploadId(null);
      e.target.value = '';
    }
  }

  function handleExportCsv() {
    exportToCsv(
      `modana_inventory_${new Date().toISOString().split('T')[0]}.csv`,
      ['الكود', 'اسم القطعة', 'القسم', 'التصنيف', 'المقاس', 'اللون', 'الخيارات', 'التكلفة', 'السعر', 'المخزون', 'المبيعات'],
      filtered.map((p) => [
        p.code,
        p.name,
        p.category,
        p.subType,
        p.variants?.length ? Array.from(new Set(p.variants.map((v) => v.size))).join(' / ') : p.size,
        p.variants?.length ? Array.from(new Set(p.variants.map((v) => v.color))).join(' / ') : p.color,
        p.variants?.length || 1,
        p.cost,
        p.price,
        p.stock,
        p.soldCount,
      ])
    );
    showToast('تم تصدير جدول المخزون بصيغة CSV', 'success');
  }

  const parsedCost = Number(cost) || 0;
  const parsedPrice = Number(price) || 0;
  const parsedStock = useVariants ? variantsTotalStock : parseInt(stock, 10) || 0;
  const qtyToCharge = editing ? Math.max(0, parsedStock - editing.stock) : parsedStock;
  const expensePreview = parsedCost * qtyToCharge;
  const offerFinalPrice = parsedPrice * (1 - (Number(discountPercent) || 0) / 100);

  return (
    <div className="space-y-5">
      {/* Sub-navigation: Products vs Size Groups & Colors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center bg-white border border-slate-200 p-1 rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setActiveSubTab('products')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeSubTab === 'products'
                ? 'bg-[#13111C] text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>المنتجات والمخزون ({products.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('attributes')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeSubTab === 'attributes'
                ? 'bg-[#13111C] text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Ruler className="w-4 h-4" />
            <span>قوائم المقاسات والألوان ({sizeGroups.length} · {colorPalette.length})</span>
          </button>
        </div>

        {activeSubTab === 'attributes' && canManage && (
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('products');
              openCreate();
            }}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة قطعة جديدة</span>
          </button>
        )}
      </div>

      {activeSubTab === 'attributes' ? (
        <AttributeCatalogPanel
          sizeGroups={sizeGroups}
          colors={colorPalette}
          canManage={canManage}
          onSizeGroupsChange={setSizeGroups}
          onColorsChange={setColorPalette}
        />
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="بحث بالكود أو الاسم أو المقاس أو اللون..."
                  className="w-full pr-10 pl-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                <div className="text-xs text-slate-500 tabular-nums">
                  الموديلات: <strong className="font-mono text-slate-900">{products.length}</strong> · إجمالي القطع:{' '}
                  <strong className="font-mono text-brand-700">{totalPieces}</strong>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={openCreate}
                      className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة قطعة جديدة</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: `كل المنتجات (${products.length})` },
                    { id: 'low', label: `مخزون منخفض (${lowStockCount})` },
                    { id: 'out', label: `نفد المخزون (${outOfStockCount})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStockFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                      stockFilter === opt.id
                        ? opt.id === 'all'
                          ? 'bg-[#13111C] text-white'
                          : 'bg-rose-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <span className="text-[11px] text-slate-500 inline-flex items-center gap-1.5 tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>حد تنبيه المخزون: أقل من {settings.lowStockThreshold} قطع</span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 font-semibold">المعاينة</th>
                    <th className="py-3 px-4 font-semibold">الكود</th>
                    <th className="py-3 px-4 font-semibold">اسم القطعة</th>
                    <th className="py-3 px-4 font-semibold">القسم</th>
                    <th className="py-3 px-4 font-semibold">المقاسات والألوان</th>
                    <th className="py-3 px-4 font-semibold">التكلفة</th>
                    <th className="py-3 px-4 font-semibold">سعر البيع</th>
                    <th className="py-3 px-4 font-semibold">المخزون</th>
                    <th className="py-3 px-4 font-semibold text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((p) => {
                    const priceRange = getProductPriceRange(p);
                    const hasOffer = priceRange.maxDiscount > 0;
                    const isBest = isProductBestSeller(p);
                    const variants = p.variants ?? [];
                    const uSizes = Array.from(new Set(variants.map((v) => v.size)));
                    const uColors = Array.from(
                      new Map(variants.map((v) => [v.color, v.colorHex || '#64748B'])).entries()
                    );

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 group/thumb">
                            <ProductVisual
                              image={p.image}
                              name={p.name}
                              category={p.category}
                              subType={p.subType}
                              color={p.color}
                              compact
                            />
                            {canManage && (
                              <label
                                title="تغيير الصورة من الجهاز"
                                className="absolute inset-0 bg-slate-900/60 text-white opacity-0 group-hover/thumb:opacity-100 focus-within:opacity-100 transition-opacity cursor-pointer flex items-center justify-center"
                              >
                                <Camera className={`w-4 h-4 ${quickUploadId === p.id ? 'animate-pulse' : ''}`} />
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={quickUploadId === p.id}
                                  onChange={(e) => handleQuickRowImageUpload(p, e)}
                                  className="hidden"
                                />
                              </label>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-600">{p.code}</td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 text-xs">{p.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {isBest && <span className="text-amber-700 font-semibold">الأكثر مبيعاً ({p.soldCount})</span>}
                            {isBest && (hasOffer || p.badge === 'جديد') && ' · '}
                            {hasOffer && <span className="text-rose-600 font-semibold">خصم حتى {priceRange.maxDiscount}%</span>}
                            {p.badge === 'جديد' && <span className="text-emerald-700 font-semibold">جديد</span>}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          <span className="font-semibold">{p.category}</span>
                          {p.subType && <span className="text-slate-400 block text-[11px]">{p.subType}</span>}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {variants.length > 0 ? (
                            <div className="space-y-1">
                              <div className="font-mono text-[11px] font-bold text-slate-800">
                                {uSizes.length > 3
                                  ? `${uSizes[0]} - ${uSizes[uSizes.length - 1]} (${uSizes.length})`
                                  : uSizes.join(' · ')}
                              </div>
                              <div className="flex items-center gap-1">
                                {uColors.slice(0, 5).map(([colName, hex]) => (
                                  <span
                                    key={colName}
                                    title={colName}
                                    className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                                <span className="text-[10px] text-slate-400 font-semibold mr-1">
                                  {variants.length} خيار
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span>
                              {p.size} · {p.color}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                          {p.cost.toFixed(2)} {settings.currency}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums">
                          <span className="font-bold text-brand-700">
                            {priceRange.hasRange ? `من ${priceRange.minPrice.toFixed(2)}` : priceRange.minPrice.toFixed(2)}{' '}
                            {settings.currency}
                          </span>
                          {priceRange.hasRange ? (
                            <span className="block text-[10px] text-slate-400">
                              حتى {priceRange.maxPrice.toFixed(2)} {settings.currency}
                            </span>
                          ) : hasOffer ? (
                            <span className="block text-[11px] text-slate-400 line-through">
                              {p.price.toFixed(2)} {settings.currency}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-bold tabular-nums">
                          <span
                            className={
                              p.stock === 0
                                ? 'text-rose-600'
                                : p.stock < settings.lowStockThreshold
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }
                          >
                            {p.stock} قطعة
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {canManage ? (
                            <div className="flex items-center justify-center gap-1.5">
                              {p.stock < settings.lowStockThreshold && (
                                <button
                                  type="button"
                                  disabled={restockingId === p.id}
                                  onClick={() => handleQuickRestock(p, 5)}
                                  title="تزويد سريع بـ 5 قطع"
                                  className="h-8 px-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap tabular-nums disabled:opacity-50"
                                >
                                  <PackagePlus className="w-3.5 h-3.5" />
                                  <span>{restockingId === p.id ? '...' : '+5'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                className="w-8 h-8 rounded-lg border border-slate-200 hover:border-brand-500 text-slate-600 hover:text-brand-600 inline-flex items-center justify-center"
                                aria-label="تعديل"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(p)}
                                  className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                                  aria-label="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : canDelete ? (
                            <div className="flex items-center justify-center">
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                                aria-label="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div
            className={`bg-white rounded-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col transition-all ${
              useVariants ? 'max-w-3xl' : 'max-w-xl'
            }`}
          >
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-slate-900 text-base">
                {editing ? 'تعديل بيانات القطعة والمقاسات والألوان' : 'إضافة قطعة جديدة'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الكود (SKU)</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">القسم</label>
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value as ProductCategory)}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  >
                    <option value="نسائي">ملابس نسائي</option>
                    <option value="رجالي">ملابس رجالي</option>
                    <option value="أطفال">ملابس أطفال</option>
                    <option value="أحذية">أحذية</option>
                    <option value="إكسسوارات">إكسسوارات</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">التصنيف الفرعي</label>
                  <select
                    value={subType}
                    onChange={(e) => handleSubTypeChange(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  >
                    {(CATEGORY_SUBTYPES[category] || ['عام']).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم القطعة / الموديل</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>

              {/* Size Group Selector */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5 text-brand-600" />
                    <span>قائمة المقاسات المناسبة لهذا المنتج</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setActiveSubTab('attributes');
                    }}
                    className="text-[11px] font-bold text-brand-700 hover:underline"
                  >
                    إدارة قوائم المقاسات والألوان
                  </button>
                </div>
                <select
                  value={sizeGroupKey}
                  onChange={(e) => handleSizeGroupChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:border-brand-600"
                >
                  {sizeGroups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.name} ({g.sizes.join('، ')})
                    </option>
                  ))}
                </select>
              </div>

              {/* Base Pricing & Stock */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">التكلفة ({settings.currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    السعر الأساسي ({settings.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {useVariants ? 'إجمالي المخزون (تلقائي)' : 'المخزون'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    disabled={useVariants}
                    value={useVariants ? String(variantsTotalStock) : stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600 disabled:bg-slate-100 disabled:text-brand-700 disabled:font-bold"
                  />
                </div>
              </div>

              {/* Mode Switch: Single Size/Color vs Multi-Variants (Size × Color with Price Delta & Discount) */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-brand-600" />
                    <span className="text-xs font-extrabold text-slate-900">
                      المقاسات والألوان والتسعير المتعدد (Variants)
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-brand-700">
                    <input
                      type="checkbox"
                      checked={useVariants}
                      onChange={(e) => setUseVariants(e.target.checked)}
                      className="w-4 h-4 accent-brand-600 rounded"
                    />
                    <span>تفعيل عدة مقاسات وألوان</span>
                  </label>
                </div>

                {!useVariants ? (
                  <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">المقاس</label>
                      <select
                        value={size}
                        onChange={(e) => setSize(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                      >
                        {currentSizesList.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                        {!currentSizesList.includes(size) && size && <option value={size}>{size}</option>}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">اللون</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          required
                          list="modana-colors-datalist"
                          value={color}
                          onChange={(e) => setColor(e.target.value)}
                          placeholder="اختر من القائمة أو اكتب اللون..."
                          className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                        />
                        {colorHexByName.get(color.trim()) && (
                          <span
                            className="w-7 h-7 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: colorHexByName.get(color.trim()) }}
                          />
                        )}
                      </div>
                      <datalist id="modana-colors-datalist">
                        {colorPalette.map((c) => (
                          <option key={c.id} value={c.name} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 space-y-3.5">
                    {/* Step 1: Pick Sizes from active Size Group */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700">1. اختر المقاسات المتوفرة:</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPickedSizes([...currentSizesList])}
                            className="text-[11px] font-bold text-brand-700 hover:underline"
                          >
                            تحديد الكل
                          </button>
                          <button
                            type="button"
                            onClick={() => setPickedSizes([])}
                            className="text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                          >
                            مسح
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {currentSizesList.map((sz) => {
                          const active = pickedSizes.includes(sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => togglePickedSize(sz)}
                              className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold transition-colors ${
                                active
                                  ? 'border-[#13111C] bg-[#13111C] text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-500'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Step 2: Pick Colors from Color Palette */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 inline-flex items-center gap-1">
                          <Palette className="w-3.5 h-3.5 text-brand-600" />
                          <span>2. اختر الألوان المتوفرة:</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setPickedColors([])}
                          className="text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                        >
                          مسح الألوان
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {colorPalette.map((col) => {
                          const active = pickedColors.includes(col.name);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => togglePickedColor(col.name)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-brand-600 bg-brand-50 text-brand-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                              }`}
                            >
                              <span
                                className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                                style={{ backgroundColor: col.hex }}
                              />
                              <span>{col.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Generate Matrix Action */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500 font-semibold">مخزون افتراضي لكل خيار:</span>
                        <input
                          type="number"
                          min={0}
                          value={defaultVariantStock}
                          onChange={(e) => setDefaultVariantStock(e.target.value)}
                          className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-center"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleGenerateVariants}
                        className="px-3.5 py-1.5 rounded-lg bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          توليد جدول الخيارات ({pickedSizes.length} × {pickedColors.length})
                        </span>
                      </button>
                    </div>

                    {/* Bulk Price / Discount Adjustment Tool */}
                    {variantRows.length > 0 && (
                      <div className="bg-brand-50/50 border border-brand-200/80 rounded-xl p-3 space-y-2">
                        <div className="text-[11px] font-extrabold text-brand-900">
                          تعديل جماعي للأسعار أو الحسومات حسب فئة معينة (رفع/خفض السعر أو خصم لمقاس/لون محدد):
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
                          <select
                            value={bulkScope}
                            onChange={(e) => {
                              const next = e.target.value as 'all' | 'size' | 'color';
                              setBulkScope(next);
                              if (next === 'size') setBulkTargetValue(variantUniqueSizes[0] || '');
                              else if (next === 'color') setBulkTargetValue(variantUniqueColors[0] || '');
                              else setBulkTargetValue('');
                            }}
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-bold"
                          >
                            <option value="all">جميع الخيارات</option>
                            <option value="size">مقاس محدد</option>
                            <option value="color">لون محدد</option>
                          </select>

                          {bulkScope !== 'all' && (
                            <select
                              value={bulkTargetValue}
                              onChange={(e) => setBulkTargetValue(e.target.value)}
                              className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-bold"
                            >
                              {(bulkScope === 'size' ? variantUniqueSizes : variantUniqueColors).map((val) => (
                                <option key={val} value={val}>
                                  {val}
                                </option>
                              ))}
                            </select>
                          )}

                          <input
                            type="number"
                            step="0.5"
                            value={bulkPriceDelta}
                            onChange={(e) => setBulkPriceDelta(e.target.value)}
                            placeholder="فرق سعر (+/-)"
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-mono"
                          />
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={bulkDiscount}
                            onChange={(e) => setBulkDiscount(e.target.value)}
                            placeholder="خصم خاص %"
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-mono"
                          />
                          <input
                            type="number"
                            min={0}
                            value={bulkStock}
                            onChange={(e) => setBulkStock(e.target.value)}
                            placeholder="المخزون"
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-mono"
                          />
                          <button
                            type="button"
                            onClick={handleApplyBulkAdjustment}
                            className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold whitespace-nowrap"
                          >
                            تطبيق
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Variants Editable Table */}
                    {variantRows.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                        <table className="w-full text-right text-xs border-collapse">
                          <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                            <tr>
                              <th className="py-2 px-2.5 font-bold">المقاس</th>
                              <th className="py-2 px-2.5 font-bold">اللون</th>
                              <th className="py-2 px-2 font-bold">فرق السعر (+/-)</th>
                              <th className="py-2 px-2 font-bold">خصم خاص %</th>
                              <th className="py-2 px-2 font-bold">السعر النهائي</th>
                              <th className="py-2 px-2 font-bold">المخزون</th>
                              <th className="py-2 px-2 font-bold text-center">حذف</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {variantRows.map((row) => {
                              const livePricing = getVariantPricing(
                                { price: parsedPrice, badge, discountPercent },
                                {
                                  priceDelta: Number(row.priceDelta) || 0,
                                  discountPercent: Number(row.discountPercent) || 0,
                                }
                              );
                              return (
                                <tr key={row.rowKey}>
                                  <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900">{row.size}</td>
                                  <td className="py-1.5 px-2.5">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                                        style={{ backgroundColor: row.colorHex }}
                                      />
                                      <span>{row.color}</span>
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <input
                                      type="number"
                                      step="0.5"
                                      value={row.priceDelta}
                                      onChange={(e) => updateVariantField(row.rowKey, 'priceDelta', e.target.value)}
                                      className="w-20 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <input
                                      type="number"
                                      min={0}
                                      max={99}
                                      value={row.discountPercent}
                                      onChange={(e) => updateVariantField(row.rowKey, 'discountPercent', e.target.value)}
                                      className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2 font-mono font-bold text-brand-700 tabular-nums whitespace-nowrap">
                                    {livePricing.effectivePrice.toFixed(2)} {settings.currency}
                                    {livePricing.discountPercent > 0 && (
                                      <span className="text-[10px] text-rose-600 mr-1">
                                        (-{livePricing.discountPercent}%)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <input
                                      type="number"
                                      min={0}
                                      value={row.stock}
                                      onChange={(e) => updateVariantField(row.rowKey, 'stock', e.target.value)}
                                      className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() => removeVariantRow(row.rowKey)}
                                      className="text-slate-400 hover:text-rose-600 p-1"
                                      aria-label="حذف الخيار"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Device Image Upload + Live Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-brand-600" />
                    <span>صورة المنتج (رفع من الجهاز أو رابط)</span>
                  </span>
                  {image && (
                    <button
                      type="button"
                      onClick={() => setImage('')}
                      className="text-[11px] font-bold text-rose-600 hover:text-rose-700"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
                    <ProductVisual
                      image={image}
                      name={name || 'معاينة المنتج'}
                      category={category}
                      subType={subType}
                      color={color || 'أسود'}
                      compact
                    />
                  </div>

                  <div className="flex-1 space-y-2 min-w-0">
                    <label className="w-full py-2 px-3 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'جاري رفع الصورة...' : 'اختيار صورة من الجهاز'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingImage}
                        onChange={handleModalImageUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={image}
                      onChange={(e) => setImage(e.target.value)}
                      placeholder="أو الصق رابط صورة مباشر https://..."
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-left font-mono focus:outline-none focus:border-brand-600"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">شارة التمييز العامة</label>
                  <select
                    value={badge}
                    onChange={(e) => setBadge(e.target.value as ProductBadge)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                  >
                    <option value="عادي">عادي</option>
                    <option value="جديد">جديد</option>
                    <option value="الأكثر مبيعاً">الأكثر مبيعاً</option>
                    <option value="عرض">عرض خاص عام (خصم %)</option>
                  </select>
                </div>
                {badge === 'عرض' && (
                  <div>
                    <label className="block text-xs font-semibold text-rose-700 mb-1">نسبة الخصم العام (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-rose-200 rounded-lg text-xs font-mono font-bold text-rose-700"
                    />
                  </div>
                )}
                {badge === 'عرض' && (
                  <p className="col-span-2 text-[11px] font-semibold text-rose-700 tabular-nums">
                    السعر الأساسي بعد الخصم العام: {Math.max(0, offerFinalPrice).toFixed(2)} {settings.currency}
                  </p>
                )}
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-900">
                  <input
                    type="checkbox"
                    checked={syncAccounting}
                    onChange={(e) => setSyncAccounting(e.target.checked)}
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  <span>ترحيل تكلفة المخزون الجديد إلى المحاسبة كقيد "صادر"</span>
                </label>
                <p className="text-[11px] text-amber-800 pr-6 tabular-nums">
                  القيمة المرحّلة: <strong className="font-mono">{expensePreview.toFixed(2)} {settings.currency}</strong>
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
