import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CustomerAuthProvider } from './context/CustomerAuthContext';
import { NetworkProvider } from './context/NetworkContext';
import { ToastProvider } from './context/ToastContext';
import { applySeoHead } from './lib/seoHead';
import { StorefrontView } from './components/store/StorefrontView';
import { CustomerAccountView } from './components/store/CustomerAccountView';
import { TrackOrderPage } from './components/store/TrackOrderPage';
import { WishlistPage } from './components/store/WishlistPage';
import { LoginView } from './components/admin/LoginView';
import { AdminLayout } from './components/admin/AdminLayout';

function AdminRoute() {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    applySeoHead({
      title: user ? 'لوحة التحكم | مودانا للأزياء' : 'تسجيل الدخول | لوحة تحكم مودانا',
      description: 'بوابة إدارة المبيعات والمخزون وتحسين محركات البحث لمتجر مودانا.',
      robots: 'noindex, nofollow',
    });
  }, [user]);

  if (!user) {
    return (
      <LoginView
        onBackToStore={() => navigate('/')}
        onSuccess={() => navigate('/admin/dashboard', { replace: true })}
      />
    );
  }

  return <AdminLayout onOpenStorefront={() => navigate('/')} />;
}

export default function App() {
  return (
    <ToastProvider>
      <NetworkProvider>
        <AuthProvider>
          <BrowserRouter>
            <CustomerAuthProvider>
              <Routes>
                <Route path="/" element={<StorefrontView />} />
                <Route path="/section/:slug" element={<StorefrontView />} />
                <Route path="/product/:code" element={<StorefrontView />} />
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="/track-order" element={<TrackOrderPage />} />
                <Route path="/account" element={<CustomerAccountView />} />
                <Route path="/account/:section" element={<CustomerAccountView />} />
                <Route path="/admin" element={<AdminRoute />} />
                <Route path="/admin/:tab" element={<AdminRoute />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </CustomerAuthProvider>
          </BrowserRouter>
        </AuthProvider>
      </NetworkProvider>
    </ToastProvider>
  );
}
