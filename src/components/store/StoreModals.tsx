import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Heart, Ruler, ShoppingBag, Trash2, UserCheck, X } from 'lucide-react';
import {
  getProductPriceRange,
  type AppSettings,
  type AttributeSizeGroup,
  type Product,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';

export type SizeGuideTabKey = 'clothing' | 'pants' | 'shoes_kids' | 'shoes_women' | 'shoes_men' | 'custom';

export function WishlistModal({
  open,
  products,
  settings,
  isLoggedIn = false,
  onClose,
  onRemove,
  onClearAll,
  onMoveToCart,
  onOpenProduct,
}: {
  open: boolean;
  products: Product[];
  settings: AppSettings;
  isLoggedIn?: boolean;
  onClose: () => void;
  onRemove: (id: number) => void;
  onClearAll?: () => void;
  onMoveToCart: (product: Product) => void;
  onOpenProduct?: (product: Product) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const estimatedTotal = products.reduce((sum, p) => sum + getProductPriceRange(p).minPrice, 0);

  return (
    <div
      className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs flex justify-end z-50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="قائمة الرغبات"
    >
      <div
        className="bg-white w-full max-w-md h-full shadow-2xl border-r border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Heart className="w-5 h-5 text-rose-600 fill-rose-600" />
            <div>
              <h3 className="font-extrabold text-slate-900 text-base leading-tight">
                قائمة الرغبات
                <span className="font-mono text-xs text-slate-400 font-bold mr-2 tabular-nums">
                  ({products.length})
                </span>
              </h3>
              {products.length > 0 && (
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  القيمة التقديرية:{' '}
                  <strong className="font-mono text-slate-800">
                    {estimatedTotal.toFixed(2)} {settings.currency}
                  </strong>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق قائمة الرغبات"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sync Status Strip */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px] shrink-0">
          {isLoggedIn ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>محفوظة في حسابك وتُزامن تلقائياً بين أجهزتك</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                <span>محفوظة على هذا المتصفح</span>
              </span>
              <Link
                to="/account"
                onClick={onClose}
                className="font-bold text-brand-700 hover:text-brand-800 whitespace-nowrap"
              >
                سجّل الدخول للمزامنة
              </Link>
            </>
          )}
        </div>

        {/* Items List */}
        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {products.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
                <Heart className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900">قائمة الرغبات فارغة حالياً</p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  اضغط على أيقونة القلب على أي قطعة تعجبك لحفظها هنا والعودة إليها بسهولة لاحقاً.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors"
              >
                تصفح المنتجات
              </button>
            </div>
          ) : (
            products.map((p) => {
              const range = getProductPriceRange(p);
              const outOfStock = p.stock <= 0;
              const hasMultiVariants = Boolean(p.variants && p.variants.length > 1);
              return (
                <div
                  key={p.id}
                  className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenProduct) {
                        onClose();
                        onOpenProduct(p);
                      }
                    }}
                    className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0 focus:outline-none"
                    aria-label={`معاينة ${p.name}`}
                  >
                    <ProductVisual
                      image={p.image}
                      name={p.name}
                      category={p.category}
                      subType={p.subType}
                      color={p.color}
                      compact
                    />
                  </button>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 truncate">
                        {p.category}
                        {p.subType ? ` · ${p.subType}` : ''}
                      </span>
                      <span
                        className={`font-bold shrink-0 ${
                          outOfStock ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {outOfStock ? 'نفدت الكمية' : 'متوفر'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenProduct) {
                          onClose();
                          onOpenProduct(p);
                        }
                      }}
                      className="text-xs font-extrabold text-slate-900 hover:text-brand-700 truncate block w-full text-right transition-colors"
                    >
                      {p.name}
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="tabular-nums flex items-baseline gap-1.5">
                        <span className="text-xs font-mono font-extrabold text-brand-700">
                          {range.hasRange ? `من ${range.minPrice.toFixed(2)}` : range.minPrice.toFixed(2)}{' '}
                          {settings.currency}
                        </span>
                        {!hasMultiVariants && range.maxDiscount > 0 && (
                          <span className="text-[10px] font-mono text-slate-400 line-through">
                            {p.price.toFixed(2)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => {
                            onMoveToCart(p);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-40 text-white rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap"
                        >
                          <ShoppingBag className="w-3 h-3" />
                          <span>{hasMultiVariants ? 'اختر المقاس' : 'للسلة'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(p.id)}
                          className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-600 flex items-center justify-center transition-colors"
                          aria-label="إزالة من قائمة الرغبات"
                          title="إزالة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        {products.length > 0 && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-2 shrink-0">
            <Link
              to="/wishlist"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-2"
            >
              <span>فتح صفحة قائمة الرغبات الكاملة</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
            {onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                className="w-full py-2 px-4 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-semibold transition-colors"
              >
                مسح جميع العناصر المحفوظة
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const CLOTHING_ROWS = [
  { size: 'XS', chest: '80 - 85 سم', waist: '60 - 65 سم', weight: '44 - 50 كغ' },
  { size: 'S', chest: '86 - 90 سم', waist: '66 - 70 سم', weight: '50 - 58 كغ' },
  { size: 'M', chest: '91 - 95 سم', waist: '71 - 75 سم', weight: '59 - 67 كغ' },
  { size: 'L', chest: '96 - 101 سم', waist: '76 - 81 سم', weight: '68 - 76 كغ' },
  { size: 'XL', chest: '102 - 108 سم', waist: '82 - 88 سم', weight: '77 - 86 كغ' },
  { size: 'XXL', chest: '109 - 116 سم', waist: '89 - 96 سم', weight: '87 - 98 كغ' },
];

const PANTS_ROWS = [
  { size: '28', waist: '71 - 73 سم', hips: '88 - 91 سم', equiv: 'XS / S' },
  { size: '30', waist: '76 - 78 سم', hips: '92 - 96 سم', equiv: 'S / M' },
  { size: '32', waist: '81 - 83 سم', hips: '97 - 101 سم', equiv: 'M' },
  { size: '34', waist: '86 - 88 سم', hips: '102 - 106 سم', equiv: 'L' },
  { size: '36', waist: '91 - 94 سم', hips: '107 - 111 سم', equiv: 'XL' },
  { size: '38', waist: '96 - 99 سم', hips: '112 - 116 سم', equiv: 'XXL' },
  { size: '40', waist: '101 - 104 سم', hips: '117 - 121 سم', equiv: '2XL / 3XL' },
  { size: '42', waist: '106 - 110 سم', hips: '122 - 126 سم', equiv: '3XL' },
];

const KIDS_SHOES_ROWS = [
  { eu: '24 - 25', cm: '14.5 - 15.5 سم', age: '2 - 3 سنوات' },
  { eu: '26 - 27', cm: '16.0 - 17.0 سم', age: '3.5 - 4.5 سنوات' },
  { eu: '28 - 29', cm: '17.5 - 18.5 سم', age: '5 - 6 سنوات' },
  { eu: '30 - 31', cm: '19.0 - 19.7 سم', age: '6.5 - 7.5 سنوات' },
  { eu: '32 - 33', cm: '20.3 - 21.0 سم', age: '8 - 9 سنوات' },
  { eu: '34 - 36', cm: '21.6 - 23.0 سم', age: '9.5 - 11 سنة' },
];

const WOMEN_SHOES_ROWS = [
  { eu: '37', cm: '23.5 سم', us: '6.5' },
  { eu: '38', cm: '24.2 سم', us: '7.5' },
  { eu: '39', cm: '24.8 سم', us: '8.5' },
  { eu: '40', cm: '25.5 سم', us: '9.0' },
];

const MEN_SHOES_ROWS = [
  { eu: '40', cm: '25.0 سم', us: '7.0' },
  { eu: '41', cm: '25.8 سم', us: '8.0' },
  { eu: '42', cm: '26.5 سم', us: '9.0' },
  { eu: '43', cm: '27.3 سم', us: '10.0' },
  { eu: '44', cm: '28.0 سم', us: '11.0' },
];

export function SizeGuideModal({
  open,
  initialTab = 'clothing',
  sizeGroups = [],
  onClose,
}: {
  open: boolean;
  initialTab?: SizeGuideTabKey;
  sizeGroups?: AttributeSizeGroup[];
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<SizeGuideTabKey>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const builtInKeys = new Set([
    'clothing_adult',
    'clothing_kids',
    'pants_jeans',
    'shoes_kids',
    'shoes_women',
    'shoes_men',
    'accessories',
  ]);
  const customGroups = sizeGroups.filter((g) => !builtInKeys.has(g.key));

  const tabs: { id: SizeGuideTabKey; label: string }[] = [
    { id: 'clothing', label: 'الملابس' },
    { id: 'pants', label: 'البناطيل (28-42)' },
    { id: 'shoes_kids', label: 'أحذية أطفال (24-36)' },
    { id: 'shoes_women', label: 'أحذية نسائي (37-40)' },
    { id: 'shoes_men', label: 'أحذية رجالي (40-44)' },
    ...(customGroups.length > 0 ? [{ id: 'custom' as const, label: 'قوائم إضافية' }] : []),
  ];

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Ruler className="w-4 h-4 text-brand-600" />
            <h3 className="font-bold text-slate-900 text-base">دليل المقاسات المعتمد (ملابس · بناطيل · أحذية)</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-5 pt-4 pb-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#13111C] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {activeTab === 'clothing' && (
            <>
              <div className="overflow-hidden border border-slate-200 rounded-xl">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#13111C] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">المقاس</th>
                      <th className="py-2.5 px-3 font-semibold">محيط الصدر</th>
                      <th className="py-2.5 px-3 font-semibold">محيط الخصر</th>
                      <th className="py-2.5 px-3 font-semibold">الوزن التقريبي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {CLOTHING_ROWS.map((row) => (
                      <tr key={row.size}>
                        <td className="py-2.5 font-mono font-bold text-brand-700">{row.size}</td>
                        <td>{row.chest}</td>
                        <td>{row.waist}</td>
                        <td>{row.weight}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 text-center">
                مقاس <strong className="text-slate-800">Free Size</strong> يناسب الأوزان من 55 إلى 85 كغ براحة تامة.
              </p>
            </>
          )}

          {activeTab === 'pants' && (
            <>
              <div className="overflow-hidden border border-slate-200 rounded-xl">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#13111C] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">مقاس البنطلون</th>
                      <th className="py-2.5 px-3 font-semibold">محيط الخصر</th>
                      <th className="py-2.5 px-3 font-semibold">محيط الورك</th>
                      <th className="py-2.5 px-3 font-semibold">المقاس المكافئ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {PANTS_ROWS.map((row) => (
                      <tr key={row.size}>
                        <td className="py-2.5 font-mono font-bold text-brand-700">{row.size}</td>
                        <td>{row.waist}</td>
                        <td>{row.hips}</td>
                        <td className="font-mono text-slate-600">{row.equiv}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 text-center">
                للجينز الضيّق (Slim Fit) يُنصح باختيار مقاس أكبر بدرجة واحدة في حال كنت بين مقاسين.
              </p>
            </>
          )}

          {activeTab === 'shoes_kids' && (
            <>
              <div className="overflow-hidden border border-slate-200 rounded-xl">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#13111C] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">المقاس (EU)</th>
                      <th className="py-2.5 px-3 font-semibold">طول القدم الداخلي</th>
                      <th className="py-2.5 px-3 font-semibold">العمر التقريبي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {KIDS_SHOES_ROWS.map((row) => (
                      <tr key={row.eu}>
                        <td className="py-2.5 font-mono font-bold text-brand-700">{row.eu}</td>
                        <td>{row.cm}</td>
                        <td>{row.age}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 text-center">
                تتوفر مقاسات أحذية الأطفال من <strong className="font-mono text-slate-800">24</strong> حتى{' '}
                <strong className="font-mono text-slate-800">36</strong>. يُنصح بإضافة 0.5 سم لراحة نمو القدم.
              </p>
            </>
          )}

          {activeTab === 'shoes_women' && (
            <>
              <div className="overflow-hidden border border-slate-200 rounded-xl">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#13111C] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">المقاس الأوروبي (EU)</th>
                      <th className="py-2.5 px-3 font-semibold">طول القدم (سم)</th>
                      <th className="py-2.5 px-3 font-semibold">المقاس الأمريكي (US)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {WOMEN_SHOES_ROWS.map((row) => (
                      <tr key={row.eu}>
                        <td className="py-2.5 font-mono font-bold text-brand-700">{row.eu}</td>
                        <td>{row.cm}</td>
                        <td className="font-mono">{row.us}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 text-center">
                مقاسات الأحذية النسائية القياسية من <strong className="font-mono text-slate-800">37</strong> حتى{' '}
                <strong className="font-mono text-slate-800">40</strong>.
              </p>
            </>
          )}

          {activeTab === 'shoes_men' && (
            <>
              <div className="overflow-hidden border border-slate-200 rounded-xl">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#13111C] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">المقاس الأوروبي (EU)</th>
                      <th className="py-2.5 px-3 font-semibold">طول القدم (سم)</th>
                      <th className="py-2.5 px-3 font-semibold">المقاس الأمريكي (US)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {MEN_SHOES_ROWS.map((row) => (
                      <tr key={row.eu}>
                        <td className="py-2.5 font-mono font-bold text-brand-700">{row.eu}</td>
                        <td>{row.cm}</td>
                        <td className="font-mono">{row.us}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 text-center">
                مقاسات الأحذية الرجالية القياسية من <strong className="font-mono text-slate-800">40</strong> حتى{' '}
                <strong className="font-mono text-slate-800">44</strong>.
              </p>
            </>
          )}

          {activeTab === 'custom' && customGroups.length > 0 && (
            <div className="space-y-3">
              {customGroups.map((group) => (
                <div key={group.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">{group.name}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{group.category}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.sizes.map((sz) => (
                      <span
                        key={sz}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold text-slate-700"
                      >
                        {sz}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
