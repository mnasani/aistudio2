import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, setCustomerToken } from '../lib/api';
import type { CustomerAccount } from '../types';

interface CustomerAuthContextValue {
  customer: CustomerAccount | null;
  wishlistIds: number[];
  login: (email: string, password: string) => Promise<CustomerAccount>;
  register: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    deliveryZone?: 'city' | 'suburb' | 'province';
    address?: string;
    emailOptIn?: boolean;
  }) => Promise<CustomerAccount>;
  logout: () => Promise<void>;
  refreshCustomer: () => Promise<void>;
  updateProfile: (payload: {
    name: string;
    phone: string;
    city: string;
    deliveryZone: 'city' | 'suburb' | 'province';
    address: string;
    shippingNotes: string;
    emailOptIn: boolean;
  }) => Promise<CustomerAccount>;
  toggleWishlist: (productId: number) => Promise<boolean>;
  clearWishlist: () => Promise<void>;
}

const GUEST_WISHLIST_KEY = 'modana_wishlist';

function readGuestWishlist(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_WISHLIST_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((n) => typeof n === 'number' && Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | null>(null);

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [customer, setCustomer] = useState<CustomerAccount | null>(null);
  const [wishlistIds, setWishlistIds] = useState<number[]>(() => readGuestWishlist());
  const visitKeyRef = useRef<string | null>(null);
  const lastPathRef = useRef<string>(location.pathname);

  const refreshCustomer = useCallback(async () => {
    try {
      const res = await api.customerMe();
      setCustomer(res.customer);
      setWishlistIds(res.wishlistIds);
    } catch {
      // Keep current state if transient error
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const guestWishlist = readGuestWishlist();
    const res = await api.customerLogin({ email, password, guestWishlist });
    setCustomerToken(res.token);
    visitKeyRef.current = res.visitKey;
    setCustomer(res.customer);
    setWishlistIds(res.wishlistIds);
    return res.customer;
  }, []);

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      phone: string;
      password: string;
      city?: string;
      deliveryZone?: 'city' | 'suburb' | 'province';
      address?: string;
      emailOptIn?: boolean;
    }) => {
      const guestWishlist = readGuestWishlist();
      const res = await api.customerRegister({ ...payload, guestWishlist });
      setCustomerToken(res.token);
      visitKeyRef.current = res.visitKey;
      setCustomer(res.customer);
      setWishlistIds(res.wishlistIds);
      return res.customer;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await api.customerLogout();
    } catch {
      // ignore network errors on logout
    }
    setCustomerToken(null);
    visitKeyRef.current = null;
    setCustomer(null);
    setWishlistIds(readGuestWishlist());
  }, []);

  const updateProfile = useCallback(
    async (payload: {
      name: string;
      phone: string;
      city: string;
      deliveryZone: 'city' | 'suburb' | 'province';
      address: string;
      shippingNotes: string;
      emailOptIn: boolean;
    }) => {
      const res = await api.customerUpdateProfile(payload);
      setCustomer(res.customer);
      return res.customer;
    },
    []
  );

  // Returns true if product is now wishlisted, false if removed
  const toggleWishlist = useCallback(
    async (productId: number): Promise<boolean> => {
      const exists = wishlistIds.includes(productId);
      if (customer) {
        try {
          const res = exists
            ? await api.customerRemoveWishlist(productId)
            : await api.customerAddWishlist(productId);
          setWishlistIds(res.wishlistIds);
          if (!exists) {
            void api.trackProductView(productId, 'wishlist');
          }
          return !exists;
        } catch {
          return exists;
        }
      }

      const next = exists ? wishlistIds.filter((id) => id !== productId) : [productId, ...wishlistIds];
      setWishlistIds(next);
      try {
        localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      if (!exists) {
        void api.trackProductView(productId, 'wishlist');
      }
      return !exists;
    },
    [customer, wishlistIds]
  );

  const clearWishlist = useCallback(async () => {
    if (customer) {
      try {
        await api.customerClearWishlist();
      } catch {
        // Continue clearing local state if transient error
      }
    }
    setWishlistIds([]);
    try {
      localStorage.setItem(GUEST_WISHLIST_KEY, '[]');
    } catch {
      // ignore storage quota errors
    }
  }, [customer]);

  // Track active visit duration on storefront/account every 20 seconds when logged in
  useEffect(() => {
    if (!customer || !visitKeyRef.current) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !visitKeyRef.current) return;
      api
        .customerHeartbeat({
          visitKey: visitKeyRef.current,
          deltaSeconds: 20,
          path: lastPathRef.current,
          pageChanged: false,
        })
        .then((res) => {
          setCustomer((prev) =>
            prev
              ? {
                  ...prev,
                  totalVisitSeconds: res.totalVisitSeconds,
                  visitCount: res.visitCount,
                  lastVisitAt: res.lastVisitAt,
                }
              : prev
          );
        })
        .catch(() => undefined);
    }, 20_000);

    return () => window.clearInterval(timer);
  }, [customer?.id]);

  // Record page transitions for logged-in customers
  useEffect(() => {
    if (lastPathRef.current === location.pathname) return;
    lastPathRef.current = location.pathname;
    if (!customer || !visitKeyRef.current) return;

    api
      .customerHeartbeat({
        visitKey: visitKeyRef.current,
        deltaSeconds: 0,
        path: location.pathname,
        pageChanged: true,
      })
      .catch(() => undefined);
  }, [location.pathname, customer?.id]);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        wishlistIds,
        login,
        register,
        logout,
        refreshCustomer,
        updateProfile,
        toggleWishlist,
        clearWishlist,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth(): CustomerAuthContextValue {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  }
  return ctx;
}
