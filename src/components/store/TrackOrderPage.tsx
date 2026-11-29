import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, User } from 'lucide-react';
import { api } from '../../lib/api';
import { applySeoHead } from '../../lib/seoHead';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import type { AppSettings, OnlineOrder } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { OrderTrackingPanel } from './OrderTrackingPanel';

const DEFAULT_SETTINGS: AppSettings = {
  storeName: 'مودانا',
  currency: '$',
  lowStockThreshold: 4,
  receiptFooter: '',
  deliveryFeeCity: 3,
  deliveryFeeSuburb: 5,
  deliveryFeeProvince: 8,
  freeDeliveryMinOrder: 120,
  loyaltyPointsPerCurrency: 1,
  loyaltyRedeemRate: 0.05,
};

export function TrackOrderPage() {
  const { customer } = useCustomerAuth();
  const [searchParams] = useSearchParams();
  const initialOrderId = searchParams.get('orderId') || '';

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [customerOrders, setCustomerOrders] = useState<OnlineOrder[]>([]);

  useEffect(() => {
    api
      .getStoreSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!customer) {
      setCustomerOrders([]);
      return;
    }
    api
      .customerGetOrders()
      .then((res) => setCustomerOrders(res.onlineOrders))
      .catch(() => setCustomerOrders([]));
  }, [customer?.id]);

  useEffect(() => {
    applySeoHead({
      title: `تتبع طلبك | ${settings.storeName}`,
      description: `تابع حالة توصيل طلبك وموقعه الحالي مباشرة من متجر ${settings.storeName} باستخدام رقم الطلب.`,
      keywords: `تتبع الطلب, شحن, توصيل, ${settings.storeName}`,
      robots: 'index, follow',
    });
  }, [settings.storeName]);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-extrabold text-xl text-slate-900">
            <BrandLogo size="sm" alt={`شعار ${settings.storeName}`} />
            <span>{settings.storeName}</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              to="/account"
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-brand-500 text-xs font-bold text-slate-700 hover:text-brand-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <User className="w-3.5 h-3.5 text-brand-600" />
              <span>{customer ? customer.name.split(' ')[0] : 'حساب العميل'}</span>
            </Link>
            <Link
              to="/"
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للمتجر</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <OrderTrackingPanel
          settings={settings}
          customerOrders={customerOrders}
          initialOrderId={initialOrderId}
        />
      </main>
    </div>
  );
}
