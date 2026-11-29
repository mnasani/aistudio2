import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CalendarRange,
  DollarSign,
  Eye,
  Lock,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppSettings, DashboardAnalytics, Product } from '../../types';
import { ProductVisual } from '../common/ProductVisual';
import { DemandReportSection } from './DemandReportSection';

interface DashboardTabProps {
  analytics: DashboardAnalytics | null;
  products: Product[];
  settings: AppSettings;
  canViewFinancial: boolean;
  canViewDemand: boolean;
  onViewLowStock?: () => void;
}

interface ChartTooltipEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: { fullLabel?: string; label?: string; period?: string };
}

function SalesTooltip({
  active,
  payload,
  label,
  currency,
  mode,
}: {
  active?: boolean;
  payload?: ChartTooltipEntry[];
  label?: string;
  currency: string;
  mode: 'financial' | 'volume';
}) {
  if (!active || !payload || payload.length === 0) return null;
  const heading = payload[0]?.payload?.fullLabel || label || '';

  return (
    <div
      dir="rtl"
      className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl shadow-lg px-3.5 py-2.5 text-right min-w-[170px] space-y-1.5"
    >
      <p className="text-xs font-extrabold text-slate-900 border-b border-slate-100 pb-1.5">{heading}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const formatted =
            mode === 'financial' ? `${val.toFixed(2)} ${currency}` : `${Math.round(val)}`;
          return (
            <div key={`${entry.dataKey}-${idx}`} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-semibold">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || '#DB2777' }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono font-extrabold text-slate-900 tabular-nums">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatDeltaText(current: number, previous: number, periodLabel: string): {
  text: string;
  tone: string;
} {
  if (previous <= 0 && current <= 0) {
    return { text: `لا توجد مبيعات ${periodLabel}`, tone: 'text-slate-400' };
  }
  if (previous <= 0 && current > 0) {
    return { text: `نشاط جديد مقارنة بـ${periodLabel}`, tone: 'text-emerald-700' };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) {
    return { text: `+${pct}% مقارنة بـ${periodLabel}`, tone: 'text-emerald-700' };
  }
  if (pct < 0) {
    return { text: `${pct}% مقارنة بـ${periodLabel}`, tone: 'text-rose-600' };
  }
  return { text: `مطابق لـ${periodLabel}`, tone: 'text-slate-500' };
}

export function DashboardTab({
  analytics,
  products,
  settings,
  canViewFinancial,
  canViewDemand,
  onViewLowStock,
}: DashboardTabProps) {
  const [dashboardView, setDashboardView] = useState<'sales' | 'demand'>(
    canViewFinancial ? 'sales' : 'demand'
  );
  const [chartMetric, setChartMetric] = useState<'financial' | 'volume'>('financial');
  const [dailyRange, setDailyRange] = useState<7 | 14>(7);

  useEffect(() => {
    if (dashboardView === 'sales' && !canViewFinancial && canViewDemand) {
      setDashboardView('demand');
    } else if (dashboardView === 'demand' && !canViewDemand && canViewFinancial) {
      setDashboardView('sales');
    }
  }, [canViewFinancial, canViewDemand, dashboardView]);

  const allDailySales = analytics?.dailySales ?? [];
  const visibleDailySales = useMemo(
    () => (dailyRange === 7 ? allDailySales.slice(-7) : allDailySales),
    [allDailySales, dailyRange]
  );

  if (!canViewFinancial && !canViewDemand) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
        <Lock className="w-7 h-7 text-amber-600 mx-auto" />
        <p className="text-sm font-bold text-slate-900">الوصول إلى التقارير مقيّد لهذا الحساب</p>
        <p className="text-xs text-slate-500">تواصل مع مدير النظام لتفعيل صلاحية التقارير عند الحاجة.</p>
      </div>
    );
  }

  const effectiveView =
    dashboardView === 'demand' && canViewDemand
      ? 'demand'
      : canViewFinancial
        ? 'sales'
        : 'demand';

  const lowStockProducts = products.filter((p) => p.stock < settings.lowStockThreshold);
  const profitMargin =
    analytics && analytics.totalRevenue > 0
      ? Math.round((analytics.grossProfit / analytics.totalRevenue) * 100)
      : 0;

  const dailyTotalRev = visibleDailySales.reduce((s, d) => s + d.revenue, 0);
  const dailyAvgRev = visibleDailySales.length > 0 ? dailyTotalRev / visibleDailySales.length : 0;
  const weeklyTotalRev = analytics ? analytics.weeklySales.reduce((s, w) => s + w.revenue, 0) : 0;
  const weeklyAvgRev =
    analytics && analytics.weeklySales.length > 0
      ? weeklyTotalRev / analytics.weeklySales.length
      : 0;
  const monthlyTotalRev = analytics ? analytics.monthlySales.reduce((s, m) => s + m.revenue, 0) : 0;

  const todayRevenue = analytics?.todayRevenue ?? allDailySales[allDailySales.length - 1]?.revenue ?? 0;
  const yesterdayRevenue =
    analytics?.yesterdayRevenue ?? allDailySales[allDailySales.length - 2]?.revenue ?? 0;
  const todayOrders = analytics?.todayOrders ?? allDailySales[allDailySales.length - 1]?.orders ?? 0;

  const thisWeekRevenue =
    analytics?.thisWeekRevenue ?? analytics?.weeklySales[analytics.weeklySales.length - 1]?.revenue ?? 0;
  const lastWeekRevenue =
    analytics?.lastWeekRevenue ?? analytics?.weeklySales[analytics.weeklySales.length - 2]?.revenue ?? 0;
  const thisWeekOrders =
    analytics?.thisWeekOrders ?? analytics?.weeklySales[analytics.weeklySales.length - 1]?.orders ?? 0;

  const todayDelta = formatDeltaText(todayRevenue, yesterdayRevenue, 'الأمس');
  const weekDelta = formatDeltaText(thisWeekRevenue, lastWeekRevenue, 'الأسبوع الماضي');

  return (
    <div className="space-y-6">
      {/* Top Report Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {canViewFinancial && (
            <button
              type="button"
              onClick={() => setDashboardView('sales')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                effectiveView === 'sales'
                  ? 'bg-[#13111C] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>لوحة المبيعات والأرباح</span>
            </button>
          )}
          {canViewDemand && (
            <button
              type="button"
              onClick={() => setDashboardView('demand')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                effectiveView === 'demand'
                  ? 'bg-brand-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Eye className="w-4 h-4" />
              <span>تقرير المشاهدات والبحث (إدارة المخزون)</span>
            </button>
          )}
        </div>

        {!canViewFinancial && (
          <div className="px-3 py-1.5 text-[11px] text-slate-500 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>التقارير المالية والأرباح مقيّدة لحسابك</span>
          </div>
        )}
      </div>

      {effectiveView === 'demand' ? (
        <DemandReportSection settings={settings} onViewLowStock={onViewLowStock} />
      ) : !analytics ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-400">
          جاري تحميل الإحصائيات المالية...
        </div>
      ) : (
        <>
          {/* Top KPI Row: Today + This Week + Overall Revenue/Profit + Stock Alerts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">مبيعات اليوم</p>
                <p className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                  {todayRevenue.toFixed(2)} {settings.currency}
                </p>
                <p className={`text-[11px] font-semibold mt-1 ${todayDelta.tone}`}>
                  {todayOrders} فاتورة · {todayDelta.text}
                </p>
              </div>
              <CalendarDays className="w-6 h-6 text-brand-600 shrink-0" />
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">مبيعات هذا الأسبوع</p>
                <p className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                  {thisWeekRevenue.toFixed(2)} {settings.currency}
                </p>
                <p className={`text-[11px] font-semibold mt-1 ${weekDelta.tone}`}>
                  {thisWeekOrders} فاتورة · {weekDelta.text}
                </p>
              </div>
              <CalendarRange className="w-6 h-6 text-indigo-600 shrink-0" />
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">إجمالي المبيعات والأرباح</p>
                <p className="text-xl font-extrabold font-mono text-emerald-700 mt-1">
                  {analytics.totalRevenue.toFixed(2)} {settings.currency}
                </p>
                <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                  صافي الربح: {analytics.grossProfit.toFixed(2)} {settings.currency} ({profitMargin}%)
                </p>
              </div>
              <TrendingUp className="w-6 h-6 text-emerald-600 shrink-0" />
            </div>

            <button
              type="button"
              onClick={onViewLowStock}
              className={`text-right bg-white border rounded-2xl p-5 flex items-start justify-between gap-3 transition-colors ${
                lowStockProducts.length > 0
                  ? 'border-rose-200 hover:border-rose-400'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <p className="text-xs font-semibold text-slate-500">تنبيهات المخزون</p>
                <p className="text-xl font-extrabold font-mono text-rose-600 mt-1">
                  {lowStockProducts.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {analytics.totalOrders} فاتورة مكتملة · {analytics.itemsSold} قطعة مباعة
                </p>
              </div>
              <AlertTriangle
                className={`w-6 h-6 shrink-0 ${
                  lowStockProducts.length > 0 ? 'text-rose-600' : 'text-slate-400'
                }`}
              />
            </button>
          </div>

          {/* Metric Mode Control */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-brand-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">رسوم المبيعات اليومية والأسبوعية</h3>
                <p className="text-[11px] text-slate-500">
                  تحديث فوري من سجل الفواتير والطلبات المكتملة بعد احتساب المرتجعات
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setChartMetric('financial')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  chartMetric === 'financial'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                المبيعات والأرباح ({settings.currency})
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('volume')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  chartMetric === 'volume'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الفواتير والقطع المباعة
              </button>
            </div>
          </div>

          {/* Primary Charts Row: Daily Sales & Weekly Sales (Recharts) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Daily Sales Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">
                    المبيعات اليومية (آخر {dailyRange === 7 ? '7 أيام' : '14 يوماً'})
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    الإجمالي:{' '}
                    <strong className="font-mono text-brand-700">
                      {dailyTotalRev.toFixed(2)} {settings.currency}
                    </strong>{' '}
                    · المعدل اليومي:{' '}
                    <strong className="font-mono text-slate-700">
                      {dailyAvgRev.toFixed(2)} {settings.currency}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setDailyRange(7)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      dailyRange === 7
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    7 أيام
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyRange(14)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      dailyRange === 14
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    14 يوماً
                  </button>
                </div>
              </div>

              <div className="h-72 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={visibleDailySales} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <defs>
                      <linearGradient id="dailyRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#DB2777" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#DB2777" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="dailyProfGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={<SalesTooltip currency={settings.currency} mode={chartMetric} />}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    {chartMetric === 'financial' ? (
                      <>
                        <Area
                          type="monotone"
                          dataKey="revenue"
                          name={`المبيعات اليومية (${settings.currency})`}
                          stroke="#DB2777"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#DB2777', strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                          fillOpacity={1}
                          fill="url(#dailyRevGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="profit"
                          name={`صافي الربح (${settings.currency})`}
                          stroke="#10B981"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                          fillOpacity={1}
                          fill="url(#dailyProfGrad)"
                        />
                      </>
                    ) : (
                      <>
                        <Area
                          type="monotone"
                          dataKey="units"
                          name="القطع المباعة"
                          stroke="#13111C"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#13111C', strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                          fillOpacity={0.14}
                          fill="#13111C"
                        />
                        <Area
                          type="monotone"
                          dataKey="orders"
                          name="عدد الفواتير"
                          stroke="#DB2777"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#DB2777', strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                          fillOpacity={1}
                          fill="url(#dailyRevGrad)"
                        />
                      </>
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Weekly Sales Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">المبيعات الأسبوعية (آخر 8 أسابيع)</h4>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    الإجمالي:{' '}
                    <strong className="font-mono text-brand-700">
                      {weeklyTotalRev.toFixed(2)} {settings.currency}
                    </strong>{' '}
                    · المعدل الأسبوعي:{' '}
                    <strong className="font-mono text-slate-700">
                      {weeklyAvgRev.toFixed(2)} {settings.currency}
                    </strong>
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg tabular-nums">
                  {analytics.weeklySales.reduce((s, w) => s + w.orders, 0)} فاتورة
                </span>
              </div>

              <div className="h-72 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.weeklySales} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={<SalesTooltip currency={settings.currency} mode={chartMetric} />}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    {chartMetric === 'financial' ? (
                      <>
                        <Bar
                          dataKey="revenue"
                          name={`المبيعات (${settings.currency})`}
                          fill="#DB2777"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                        <Bar
                          dataKey="profit"
                          name={`صافي الربح (${settings.currency})`}
                          fill="#10B981"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                      </>
                    ) : (
                      <>
                        <Bar
                          dataKey="units"
                          name="القطع المباعة"
                          fill="#13111C"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                        <Bar
                          dataKey="orders"
                          name="عدد الفواتير"
                          fill="#DB2777"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={28}
                        />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Secondary Charts Row: Monthly Growth + Category Breakdown */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Monthly Sales Trend */}
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">اتجاه المبيعات الشهرية (آخر 6 أشهر)</h4>
                  <p className="text-xs text-slate-500 mt-0.5">متابعة النمو الشهري للإيرادات والأرباح</p>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
                  {monthlyTotalRev.toFixed(2)} {settings.currency}
                </span>
              </div>

              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.monthlySales} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#DB2777" stopOpacity={0.26} />
                        <stop offset="95%" stopColor="#DB2777" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.26} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={<SalesTooltip currency={settings.currency} mode={chartMetric} />}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    {chartMetric === 'financial' ? (
                      <>
                        <Area
                          type="monotone"
                          dataKey="revenue"
                          name={`المبيعات الشهرية (${settings.currency})`}
                          stroke="#DB2777"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill="url(#revGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="profit"
                          name={`الأرباح الشهرية (${settings.currency})`}
                          stroke="#10B981"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill="url(#profGrad)"
                        />
                      </>
                    ) : (
                      <>
                        <Area
                          type="monotone"
                          dataKey="units"
                          name="القطع المباعة"
                          stroke="#13111C"
                          strokeWidth={2.5}
                          fillOpacity={0.14}
                          fill="#13111C"
                        />
                        <Area
                          type="monotone"
                          dataKey="orders"
                          name="عدد الفواتير"
                          stroke="#DB2777"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill="url(#revGrad)"
                        />
                      </>
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category Revenue Chart */}
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">المبيعات حسب القسم</h4>
                <p className="text-xs text-slate-500 mt-0.5">توزيع الإيرادات بين أقسام المتجر</p>
              </div>
              {analytics.categorySales.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">لا توجد مبيعات مسجلة بعد</p>
              ) : (
                <div className="h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.categorySales}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis dataKey="category" type="category" width={72} tick={{ fontSize: 11, fill: '#1E293B' }} />
                      <Tooltip
                        content={<SalesTooltip currency={settings.currency} mode="financial" />}
                      />
                      <Bar
                        dataKey="revenue"
                        name={`الإيرادات (${settings.currency})`}
                        fill="#13111C"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={24}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Operational Row: Top Selling & Low Stock */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Products */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h4 className="font-bold text-slate-900 text-sm">الأصناف الأعلى مبيعاً</h4>
              <div className="divide-y divide-slate-100">
                {analytics.topProducts.map((tp) => (
                  <div key={tp.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{tp.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{tp.code}</p>
                    </div>
                    <div className="text-left shrink-0 tabular-nums">
                      <p className="font-mono font-bold text-brand-700">{tp.soldCount} قطعة</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {tp.revenue.toFixed(0)} {settings.currency}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Low Stock Alerts */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">تنبيهات انخفاض المخزون</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      الحد المعتمد: أقل من {settings.lowStockThreshold} قطع
                    </p>
                  </div>
                  {lowStockProducts.length > 0 && (
                    <span className="font-mono text-xs font-extrabold text-rose-600 tabular-nums">
                      {lowStockProducts.length} منتج
                    </span>
                  )}
                </div>

                {lowStockProducts.length === 0 ? (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                    جميع الموديلات متوفرة بكميات آمنة في المخزن.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {[...lowStockProducts]
                      .sort((a, b) => a.stock - b.stock)
                      .map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-2.5 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-50">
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
                              <p className="font-bold text-slate-900 truncate">
                                {p.name} ({p.size})
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                <span className="font-mono">{p.code}</span> · {p.color}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              p.stock === 0 ? 'text-rose-600' : 'text-amber-700'
                            }`}
                          >
                            {p.stock === 0 ? 'نفد' : `متبقي ${p.stock}`}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {lowStockProducts.length > 0 && onViewLowStock && (
                <button
                  type="button"
                  onClick={onViewLowStock}
                  className="w-full py-2 px-3 rounded-xl border border-slate-200 hover:border-brand-500 hover:text-brand-700 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap"
                >
                  مراجعة وتزويد المخزون
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
