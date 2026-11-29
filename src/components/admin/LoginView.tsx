import React, { useEffect, useState } from 'react';
import { ArrowRight, DatabaseZap, Lock, RefreshCw, User, UserPlus, WifiOff } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useNetwork } from '../../context/NetworkContext';
import { useToast } from '../../context/ToastContext';
import { BrandLogo } from '../common/BrandLogo';

interface LoginViewProps {
  onBackToStore: () => void;
  onSuccess: () => void;
}

export function LoginView({ onBackToStore, onSuccess }: LoginViewProps) {
  const { login, setupAdmin } = useAuth();
  const { status, isOfflineMode, checkNow } = useNetwork();
  const { showToast } = useToast();

  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const [fullName, setFullName] = useState('المدير العام');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (needsSetup && password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين');
      return;
    }

    setSubmitting(true);
    try {
      const user = needsSetup
        ? await setupAdmin(fullName, username, password)
        : await login(username, password);
      showToast(`مرحباً بك ${user.fullName}`, 'success');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#13111C] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-2xl border border-slate-200 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            {needsSetup ? (
              <div className="w-12 h-12 rounded-xl bg-[#13111C] text-white flex items-center justify-center">
                <UserPlus className="w-6 h-6 text-brand-400" />
              </div>
            ) : (
              <BrandLogo size="lg" alt="شعار مودانا" />
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {needsSetup ? 'إعداد حساب المدير الأول' : 'بوابة إدارة مودانا'}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {needsSetup
              ? 'أنشئ حساب مدير النظام لأول مرة لتأمين لوحة التحكم وقاعدة بيانات SQLite المحلية.'
              : 'سجل الدخول للوصول إلى نقطة البيع، المخزون، طلبات التوصيل، والمحاسبة.'}
          </p>
        </div>

        {isOfflineMode && (
          <div
            role="alert"
            className={`p-3 rounded-xl border text-xs font-semibold flex items-start justify-between gap-2.5 ${
              status === 'db_unreachable'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {status === 'db_unreachable' ? (
                <DatabaseZap className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <span>
                {status === 'db_unreachable'
                  ? 'تعذر الوصول إلى قاعدة البيانات المحلية حالياً. يتطلب تسجيل الدخول توفر الاتصال بقاعدة البيانات.'
                  : 'الجهاز غير متصل بالشبكة حالياً. تأكد من الاتصال قبل تسجيل الدخول.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void checkNow(false)}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>إعادة الفحص</span>
            </button>
          </div>
        )}

        {checking ? (
          <div className="py-10 text-center text-xs text-slate-500">جاري التحقق من حالة النظام...</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">الاسم الكامل للمدير</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">اسم المستخدم</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  dir="ltr"
                  className="w-full pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-left font-mono focus:outline-none focus:border-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">كلمة المرور</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={needsSetup ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? '6 أحرف على الأقل' : '••••••••'}
                  className="w-full pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">تأكيد كلمة المرور</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
            >
              {submitting
                ? 'جاري المعالجة...'
                : needsSetup
                ? 'إنشاء حساب المدير والدخول'
                : 'تسجيل الدخول للنظام'}
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs font-bold text-slate-500 hover:text-brand-700 transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة إلى واجهة المتجر الإلكتروني</span>
          </button>
        </div>
      </div>
    </div>
  );
}
