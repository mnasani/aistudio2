import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Eye,
  PackagePlus,
  RefreshCw,
  Search,
  SearchX,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, exportToCsv } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AppSettings, DemandAnalyticsReport, InventoryDemandSignal } from '../../types';
import { ProductVisual } from '../common/ProductVisual';

interface DemandReportSectionProps {
  settings: AppSettings;
  onViewLowStock?: () => void;
}

const PERIOD_OPTIONS: { days: number; label: string }[] = [
  { days: 7, label: 'آخر 7 أيام' },
  { days: 30, label: 'آخر 30 يوماً' },
  { days: 90, label: 'آخر 90 يوماً' },
  { days: 0, label: 'الكل' },
];

function getSignalStyle(signal: InventoryDemandSignal): string {
  switch (signal) {
    case 'تزويد عاجل':
      return 'text-rose-600';
    case 'طلب مرتفع':
      return 'text-amber-700';
    case 'فرصة ترويج':
      return 'text-brand-700';
    default:
      return 'text-emerald-700';
  }
}

export function DemandReportSection({ settings, onViewLowStock }: DemandReportSectionProps) {
  const { showToast } = useToast();
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [report, setReport] = useState<DemandAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(
    async (days: number) => {
      setLoading(true);
      try {
        const res = await api.getDemandAnalytics(days);
        setReport(res.report);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر تحميل تقرير المشاهدات والبحث', 'error');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadReport(periodDays);
  }, [periodDays, loadReport]);

  function handleExportCsv() {
    if (!report) return;
    exportToCsv(
      `modana_inventory_demand_${new Date().toISOString().split('T')[0]}.csv`,
      [
        'الكود',
        'اسم المنتج',
        'القسم',
        'المقاس',
        'المشاهدات',
        'مرات الظهور بالبحث',
        'إضافات للسلة',
        'المخزون الحالي',
        'المبيعات',
        'توصية المخزون',
        'كمية التزويد المقترحة',
      ],
      report.mostViewedProducts.map((p) => [
        p.code,
        p.name,
        p.category,
        p.size,
        p.viewsCount,
        p.searchHitsCount,
        p.cartInterestCount,
        p.stock,
        p.soldCount,
        p.signal,
        p.suggestedRestock,
      ])
    );
    showToast('تم تصدير تقرير المشاهدات والطلب بصيغة CSV', 'success');
  }

  if (loading && !report) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-400">
        جاري تحليل بيانات المشاهدات والبحث في المتجر الإلكتروني...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
        <p className="text-sm text-slate-500">تعذر تحميل التقرير التحليلي حالياً.</p>
        <button
          type="button"
          onClick={() => void loadReport(periodDays)}
          className="px-4 py-2 rounded-xl bg-[#13111C] text-white text-xs font-bold"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const viewsVsStockChartData = report.mostViewedProducts.slice(0, 8).map((p) => ({
    label: p.name.length > 16 ? `${p.name.slice(0, 16)}…` : p.name,
    views: p.viewsCount,
    stock: p.stock,
    searches: p.searchHitsCount,
  }));

  return (
    <div className="space-y-6">
      {/* Period & export bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">تحليل اهتمام العملاء في المتجر الإلكتروني لدعم قرارات المخزون</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            يرصد التقرير تلقائياً المنتجات الأكثر مشاهدةً والكلمات الأكثر بحثاً لتحديد أولويات التزويد والفرص المفقودة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setPeriodDays(opt.days)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  periodDays === opt.days
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadReport(periodDays)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي مشاهدات المنتجات</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{report.summary.totalViews}</p>
            <p className="text-[11px] text-slate-400 mt-1">معاينة وتفاعل في المتجر</p>
          </div>
          <Eye className="w-6 h-6 text-brand-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">عمليات البحث المسجلة</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{report.summary.totalSearches}</p>
            <p className="text-[11px] text-slate-400 mt-1">
              {report.topSearchTerms.length} كلمة مفتاحية رائجة
            </p>
          </div>
          <Search className="w-6 h-6 text-slate-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">بحث بلا نتائج (فرص توريد)</p>
            <p className="text-2xl font-extrabold font-mono text-amber-700 mt-1">
              {report.summary.zeroResultSearches}
            </p>
            <p className="text-[11px] text-amber-700 font-semibold mt-1">منتجات يبحث عنها العملاء وغير متوفرة</p>
          </div>
          <SearchX className="w-6 h-6 text-amber-600" />
        </div>

        <button
          type="button"
          onClick={onViewLowStock}
          className={`text-right bg-white border rounded-2xl p-5 flex items-center justify-between transition-colors ${
            report.summary.highDemandLowStockCount > 0
              ? 'border-rose-200 hover:border-rose-400'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-slate-500">طلب مرتفع ومخزون منخفض</p>
            <p className="text-2xl font-extrabold font-mono text-rose-600 mt-1">
              {report.summary.highDemandLowStockCount}
            </p>
            <p className="text-[11px] text-rose-600 font-semibold mt-1">أولوية تزويد فورية</p>
          </div>
          <AlertTriangle
            className={`w-6 h-6 ${report.summary.highDemandLowStockCount > 0 ? 'text-rose-600' : 'text-slate-400'}`}
          />
        </button>
      </div>

      {/* Urgent Restock Recommendations Card */}
      {report.restockRecommendations.length > 0 && (
        <div className="bg-white border border-rose-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-rose-600" />
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  توصيات تزويد المخزون ذات الأولوية القصوى
                </h4>
                <p className="text-xs text-slate-500">
                  منتجات تشهد إقبالاً عالياً في المشاهدات والبحث بينما مخزونها الحالي منخفض عن الحد الآمن ({settings.lowStockThreshold} قطع)
                </p>
              </div>
            </div>
            {onViewLowStock && (
              <button
                type="button"
                onClick={onViewLowStock}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                فتح المخزون للتزويد
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {report.restockRecommendations.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-rose-50/40 border border-rose-100 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                    <ProductVisual
                      image={item.image}
                      name={item.name}
                      category={item.category}
                      subType={item.subType}
                      color={item.color}
                      compact
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 truncate">{item.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums truncate">
                      <span className="font-mono">{item.code}</span> · {item.size} · {item.viewsCount} مشاهدة
                      {item.searchHitsCount > 0 ? ` · ${item.searchHitsCount} بحث` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-left shrink-0 tabular-nums">
                  <div className={`text-xs font-extrabold font-mono ${item.stock === 0 ? 'text-rose-600' : 'text-amber-700'}`}>
                    المتبقي: {item.stock}
                  </div>
                  {item.suggestedRestock > 0 && (
                    <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                      مقترح: +{item.suggestedRestock} قطعة
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Views vs Remaining Stock Chart */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">المشاهدات مقابل المخزون المتبقي (أعلى 8 منتجات)</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                يساعد في اكتشاف الفجوة بين اهتمام العملاء والكمية المتوفرة بالمخزن
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-brand-600 shrink-0" />
          </div>

          {viewsVsStockChartData.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">لا توجد بيانات مشاهدات في هذه الفترة بعد</p>
          ) : (
            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={viewsVsStockChartData} margin={{ top: 10, right: 12, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: '#475569' }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={52}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                      direction: 'rtl',
                      textAlign: 'right',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Bar dataKey="views" name="عدد المشاهدات" fill="#DB2777" radius={[6, 6, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="stock" name="المخزون المتبقي" fill="#13111C" radius={[6, 6, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Category Interest Chart */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h4 className="font-bold text-slate-900 text-sm">اهتمام العملاء (المشاهدات) حسب القسم</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              مقارنة تصفح العملاء لكل قسم مع إجمالي القطع المتوفرة حالياً
            </p>
          </div>

          {report.categoryInterest.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">لا توجد بيانات أقسام بعد</p>
          ) : (
            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={report.categoryInterest}
                  layout="vertical"
                  margin={{ top: 6, right: 16, left: 10, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis dataKey="category" type="category" width={76} tick={{ fontSize: 11, fill: '#1E293B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                      direction: 'rtl',
                      textAlign: 'right',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Bar dataKey="views" name="المشاهدات" fill="#DB2777" radius={[0, 6, 6, 0]} maxBarSize={22} />
                  <Bar dataKey="totalStock" name="المخزون المتاح" fill="#10B981" radius={[0, 6, 6, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Tables Row: Most Viewed Products + Top Searched Keywords */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Most Viewed Products Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">أكثر المنتجات مشاهدةً وتفاعلاً</h4>
              <p className="text-xs text-slate-500 mt-0.5">مرتبة حسب حجم الاهتمام (المشاهدات + نتائج البحث)</p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
              {report.mostViewedProducts.length} منتج
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-semibold">المنتج</th>
                  <th className="py-2.5 px-3 font-semibold text-center">المشاهدات</th>
                  <th className="py-2.5 px-3 font-semibold text-center">البحث</th>
                  <th className="py-2.5 px-3 font-semibold text-center">المخزون</th>
                  <th className="py-2.5 px-3 font-semibold text-center">المبيعات</th>
                  <th className="py-2.5 px-4 font-semibold">توصية المخزون</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {report.mostViewedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      لا توجد مشاهدات مسجلة في هذه الفترة بعد
                    </td>
                  </tr>
                ) : (
                  report.mostViewedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                            <ProductVisual
                              image={p.image}
                              name={p.name}
                              category={p.category}
                              subType={p.subType}
                              color={p.color}
                              compact
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate max-w-[190px]">{p.name}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              <span className="font-mono">{p.code}</span> · {p.category} · {p.size}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-brand-700 tabular-nums">
                        {p.viewsCount}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums">
                        {p.searchHitsCount}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-center font-mono font-bold tabular-nums ${
                          p.stock === 0
                            ? 'text-rose-600'
                            : p.stock < settings.lowStockThreshold
                              ? 'text-amber-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums">{p.soldCount}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className={`font-bold ${getSignalStyle(p.signal)}`}>{p.signal}</span>
                        {p.suggestedRestock > 0 && (
                          <span className="block text-[10px] font-mono text-slate-500 tabular-nums">
                            مقترح +{p.suggestedRestock}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Searched Terms Table */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">أكثر الكلمات بحثاً في المتجر</h4>
              <p className="text-xs text-slate-500 mt-0.5">يكشف المنتجات المطلوبة والطلبات غير المتوفرة</p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
              {report.topSearchTerms.length} كلمة
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-semibold">عبارة البحث</th>
                  <th className="py-2.5 px-3 font-semibold text-center">مرات البحث</th>
                  <th className="py-2.5 px-3 font-semibold text-center">النتائج</th>
                  <th className="py-2.5 px-4 font-semibold">الحالة بالمخزن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {report.topSearchTerms.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      لا توجد عمليات بحث مسجلة في هذه الفترة بعد
                    </td>
                  </tr>
                ) : (
                  report.topSearchTerms.map((term) => {
                    const isGap = term.availability === 'غير متوفر (فرصة توريد)';
                    const isLimited = term.availability === 'مخزون محدود';
                    return (
                      <tr key={term.normalizedQuery} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-slate-900">{term.query}</div>
                          <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                            آخر بحث: {term.lastSearchedDate}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900 tabular-nums">
                          {term.searchCount}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums">
                          {term.avgResults}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              isGap ? 'text-rose-600' : isLimited ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {term.availability}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
