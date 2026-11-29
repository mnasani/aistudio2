import React, { useState } from 'react';
import { Palette, Pencil, Plus, Ruler, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AttributeColor, AttributeSizeGroup } from '../../types';

interface AttributeCatalogPanelProps {
  sizeGroups: AttributeSizeGroup[];
  colors: AttributeColor[];
  canManage: boolean;
  onSizeGroupsChange: (groups: AttributeSizeGroup[]) => void;
  onColorsChange: (colors: AttributeColor[]) => void;
}

const SIZE_GROUP_CATEGORIES = ['أحذية', 'ملابس', 'بنطلون', 'أطفال', 'إكسسوارات', 'عام'] as const;

export function AttributeCatalogPanel({
  sizeGroups,
  colors,
  canManage,
  onSizeGroupsChange,
  onColorsChange,
}: AttributeCatalogPanelProps) {
  const { showToast } = useToast();

  // Size group form state
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupCategory, setGroupCategory] = useState<string>('أحذية');
  const [groupSizesInput, setGroupSizesInput] = useState('');
  const [rangeStart, setRangeStart] = useState('24');
  const [rangeEnd, setRangeEnd] = useState('36');
  const [rangeStep, setRangeStep] = useState('1');
  const [savingGroup, setSavingGroup] = useState(false);

  // Color form state
  const [editingColorId, setEditingColorId] = useState<number | null>(null);
  const [colorName, setColorName] = useState('');
  const [colorHex, setColorHex] = useState('#111827');
  const [savingColor, setSavingColor] = useState(false);

  function resetGroupForm() {
    setEditingGroupId(null);
    setGroupName('');
    setGroupCategory('أحذية');
    setGroupSizesInput('');
  }

  function startEditGroup(g: AttributeSizeGroup) {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupCategory(g.category || 'عام');
    setGroupSizesInput(g.sizes.join(', '));
  }

  function handleGenerateRange() {
    const start = parseInt(rangeStart, 10);
    const end = parseInt(rangeEnd, 10);
    const step = Math.max(1, parseInt(rangeStep, 10) || 1);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      showToast('تأكد من إدخال نطاق رقمي صحيح (من الأصغر إلى الأكبر)', 'error');
      return;
    }
    if ((end - start) / step > 40) {
      showToast('الحد الأقصى 40 مقاساً في المجموعة الواحدة', 'error');
      return;
    }
    const generated: string[] = [];
    for (let n = start; n <= end; n += step) {
      generated.push(String(n));
    }
    setGroupSizesInput(generated.join(', '));
  }

  async function handleSaveGroup(e: React.FormEvent) {
    e.preventDefault();
    const sizes = groupSizesInput
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sizes.length === 0) {
      showToast('أدخل مقاساً واحداً على الأقل مفصولاً بفاصلة', 'error');
      return;
    }
    setSavingGroup(true);
    try {
      if (editingGroupId) {
        const res = await api.updateSizeGroup(editingGroupId, {
          name: groupName.trim(),
          category: groupCategory,
          sizes,
        });
        onSizeGroupsChange(res.sizeGroups);
        showToast('تم تحديث قائمة المقاسات بنجاح', 'success');
      } else {
        const res = await api.createSizeGroup({
          name: groupName.trim(),
          category: groupCategory,
          sizes,
        });
        onSizeGroupsChange(res.sizeGroups);
        showToast('تمت إضافة قائمة المقاسات الجديدة', 'success');
      }
      resetGroupForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ قائمة المقاسات', 'error');
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleDeleteGroup(g: AttributeSizeGroup) {
    try {
      const res = await api.deleteSizeGroup(g.id);
      onSizeGroupsChange(res.sizeGroups);
      if (editingGroupId === g.id) resetGroupForm();
      showToast(`تم حذف قائمة "${g.name}"`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف القائمة', 'error');
    }
  }

  function resetColorForm() {
    setEditingColorId(null);
    setColorName('');
    setColorHex('#111827');
  }

  function startEditColor(c: AttributeColor) {
    setEditingColorId(c.id);
    setColorName(c.name);
    setColorHex(c.hex);
  }

  async function handleSaveColor(e: React.FormEvent) {
    e.preventDefault();
    if (!colorName.trim()) return;
    setSavingColor(true);
    try {
      if (editingColorId) {
        const res = await api.updateAttributeColor(editingColorId, {
          name: colorName.trim(),
          hex: colorHex,
        });
        onColorsChange(res.colors);
        showToast('تم تحديث اللون بنجاح', 'success');
      } else {
        const res = await api.createAttributeColor({
          name: colorName.trim(),
          hex: colorHex,
        });
        onColorsChange(res.colors);
        showToast('تمت إضافة اللون إلى القائمة', 'success');
      }
      resetColorForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ اللون', 'error');
    } finally {
      setSavingColor(false);
    }
  }

  async function handleDeleteColor(c: AttributeColor) {
    try {
      const res = await api.deleteAttributeColor(c.id);
      onColorsChange(res.colors);
      if (editingColorId === c.id) resetColorForm();
      showToast(`تم حذف اللون "${c.name}"`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف اللون', 'error');
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Size Groups Manager */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ruler className="w-5 h-5 text-brand-600" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">قوائم المقاسات حسب نوع المنتج</h3>
              <p className="text-xs text-slate-500">
                أضف وعدّل قوائم مقاسات الملابس، البناطيل، وأحذية الأطفال والنساء والرجال لاستخدامها عند إضافة المنتجات.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500 shrink-0 tabular-nums">
            {sizeGroups.length} قوائم
          </span>
        </div>

        {canManage && (
          <form onSubmit={handleSaveGroup} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                {editingGroupId ? 'تعديل قائمة المقاسات' : 'إضافة قائمة مقاسات جديدة'}
              </span>
              {editingGroupId && (
                <button
                  type="button"
                  onClick={resetGroupForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>إلغاء التعديل</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم قائمة المقاسات</label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="مثال: أحذية رياضية أطفال (24 - 36)"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">الفئة المرتبطة</label>
                <select
                  value={groupCategory}
                  onChange={(e) => setGroupCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-brand-600"
                >
                  {SIZE_GROUP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Numeric Range Generator */}
            <div className="p-2.5 rounded-lg bg-white border border-slate-200/90 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-slate-700 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                <span>توليد نطاق رقمي:</span>
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 text-[11px]">من</span>
                <input
                  type="number"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                />
                <span className="text-slate-500 text-[11px]">إلى</span>
                <input
                  type="number"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                />
                <span className="text-slate-500 text-[11px]">الخطوة</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={rangeStep}
                  onChange={(e) => setRangeStep(e.target.value)}
                  className="w-12 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-center"
                />
                <button
                  type="button"
                  onClick={handleGenerateRange}
                  className="px-2.5 py-1 rounded-md bg-[#13111C] hover:bg-brand-600 text-white text-[11px] font-bold whitespace-nowrap transition-colors"
                >
                  توليد
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                المقاسات (مفصولة بفاصلة مثل: 37, 38, 39, 40 أو S, M, L, XL)
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={groupSizesInput}
                onChange={(e) => setGroupSizesInput(e.target.value)}
                placeholder="24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-left focus:outline-none focus:border-brand-600"
              />
            </div>

            <button
              type="submit"
              disabled={savingGroup}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{savingGroup ? 'جاري الحفظ...' : editingGroupId ? 'حفظ التعديلات' : 'إضافة القائمة'}</span>
            </button>
          </form>
        )}

        <div className="space-y-2.5">
          {sizeGroups.map((g) => (
            <div
              key={g.id}
              className={`p-3.5 rounded-xl border transition-colors space-y-2 ${
                editingGroupId === g.id
                  ? 'border-brand-500 bg-brand-50/30'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-extrabold text-slate-900">{g.name}</span>
                  <span className="text-[11px] text-slate-500 mr-2">· {g.category}</span>
                  <span className="text-[11px] font-mono text-slate-400 mr-2">({g.sizes.length})</span>
                </div>
                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditGroup(g)}
                      className="w-7 h-7 rounded-lg border border-slate-200 hover:border-brand-500 text-slate-600 hover:text-brand-600 inline-flex items-center justify-center"
                      aria-label="تعديل قائمة المقاسات"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(g)}
                      className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                      aria-label="حذف قائمة المقاسات"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.sizes.map((sz) => (
                  <span
                    key={sz}
                    className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px] font-mono font-bold text-slate-700"
                  >
                    {sz}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Color Palette Manager */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-brand-600" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">قائمة الألوان المعتمدة</h3>
              <p className="text-xs text-slate-500">
                أضف ألوان متجرك مع درجة اللون لتظهر كدوائر اختيار أنيقة في بطاقة المنتج.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500 shrink-0 tabular-nums">
            {colors.length} لون
          </span>
        </div>

        {canManage && (
          <form onSubmit={handleSaveColor} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                {editingColorId ? 'تعديل اللون' : 'إضافة لون جديد'}
              </span>
              {editingColorId && (
                <button
                  type="button"
                  onClick={resetColorForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>إلغاء</span>
                </button>
              )}
            </div>

            <div className="flex items-end gap-2.5">
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم اللون</label>
                <input
                  type="text"
                  required
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  placeholder="مثال: كحلي، زيتوني، نبيتي..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">الدرجة</label>
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                  <input
                    type="color"
                    value={colorHex}
                    onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                    aria-label="اختيار درجة اللون"
                  />
                  <span className="text-[11px] font-mono font-bold text-slate-600 w-16 text-left" dir="ltr">
                    {colorHex}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingColor}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{savingColor ? 'جاري الحفظ...' : editingColorId ? 'حفظ تعديل اللون' : 'إضافة اللون'}</span>
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {colors.map((c) => (
            <div
              key={c.id}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
                editingColorId === c.id
                  ? 'border-brand-500 bg-brand-50/30'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-full border border-slate-300 shrink-0 shadow-xs"
                  style={{ backgroundColor: c.hex }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{c.name}</div>
                  <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                    {c.hex}
                  </div>
                </div>
              </div>
              {canManage && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditColor(c)}
                    className="w-6 h-6 rounded-md border border-slate-200 hover:border-brand-500 text-slate-500 hover:text-brand-600 inline-flex items-center justify-center"
                    aria-label="تعديل اللون"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteColor(c)}
                    className="w-6 h-6 rounded-md border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                    aria-label="حذف اللون"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
