import React, {useEffect, useState} from 'react';
import {collection, getDocs, query, where} from 'firebase/firestore';
import {Globe, LogOut, Menu, Moon, Sun, X} from 'lucide-react';
import {CustomerOrderPortal} from './components/CustomerOrderPortal';
import {ErrorBoundary} from './components/ErrorBoundary';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PublicPages, type PublicPageId} from './components/PublicPages';
import {PWAInstallButton} from './components/PWAInstallButton';
import {QRScannerModal} from './components/QRScannerModal';
import {ShopOwnerDashboard} from './components/ShopOwnerDashboard';
import {SuperAdminDashboard} from './components/SuperAdminDashboard';
import {PlatformProvider, usePlatform} from './context/PlatformContext';
import {db} from './lib/firebase';
import type {ShopPublicRecord} from './shared/types';

type AppView =
  | {mode: 'public'; page: PublicPageId}
  | {mode: 'customer_shop'; shop: ShopPublicRecord | null; source: 'qr' | 'directory'; tab: 'order' | 'track'}
  | {mode: 'shop_dashboard'}
  | {mode: 'admin_dashboard'};

const AppShell: React.FC = () => {
  const {
    firebaseUser,
    authReady,
    isSuperAdmin,
    myShop,
    platformSettings,
    approvedShops,
    notifications,
    lang,
    setLang,
    theme,
    setTheme,
    t,
    signInWithGoogle,
    signOut,
  } = usePlatform();

  const [view, setView] = useState<AppView>({mode: 'public', page: 'home'});
  const [scannerOpen, setScannerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [qrLookupError, setQrLookupError] = useState('');

  // Resolve ?shop=ASP-XXXXXX URL parameter from QR scans
  const resolveAndOpenShopCode = async (rawCode: string, source: 'qr' | 'directory' = 'qr') => {
    setQrLookupError('');
    const code = rawCode.trim().toUpperCase();
    const localMatch = approvedShops.find(
      (s) => s.shopCode.toUpperCase() === code || s.shopId.toUpperCase() === code,
    );
    if (localMatch) {
      setView({mode: 'customer_shop', shop: localMatch, source, tab: 'order'});
      return;
    }

    try {
      const q = query(
        collection(db, 'shops_public'),
        where('shopCode', '==', code),
        where('status', '==', 'Approved'),
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const shop = snap.docs[0].data() as ShopPublicRecord;
        setView({mode: 'customer_shop', shop, source, tab: 'order'});
      } else {
        setQrLookupError(`Shop code "${code}" was not found or is not yet approved.`);
        setView({mode: 'public', page: 'shops'});
      }
    } catch {
      setQrLookupError(`Unable to resolve shop code "${code}".`);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shopParam = params.get('shop');
    if (shopParam) {
      void resolveAndOpenShopCode(shopParam, 'qr');
    }
  }, []);

  useEffect(() => {
    document.title = platformSettings.websiteTitle || 'Al Majeed Smart Print';
  }, [platformSettings.websiteTitle]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handlePrimaryAction = async () => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    if (isSuperAdmin) {
      setView({mode: 'admin_dashboard'});
    } else if (myShop) {
      setView({mode: 'shop_dashboard'});
    } else {
      setView({mode: 'public', page: 'register_shop'});
    }
  };

  const primaryActionLabel = !firebaseUser
    ? t('navSignIn')
    : isSuperAdmin
      ? t('superAdminPanel')
      : myShop
        ? t('shopOwnerPanel')
        : t('navRegisterShop');

  // Maintenance gate for non-admins
  if (platformSettings.maintenanceMode && !isSuperAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{platformSettings.appName}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md">
          The platform is currently undergoing scheduled maintenance. Please check back shortly.
        </p>
        {!firebaseUser && (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Admin Sign In
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Promotional Banner (when enabled by Super Admin) */}
      {platformSettings.bannerActive && platformSettings.bannerText && (
        <div className="bg-blue-700 text-white text-xs text-center py-2 px-4 font-medium">
          {platformSettings.bannerText}
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-[1440px] flex items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setView({mode: 'public', page: 'home'})}
            className="text-lg font-bold tracking-tight text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'ur' ? 'المجید اسمارٹ پرنٹ' : platformSettings.appName}
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setView({mode: 'public', page: 'home'})}
              className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('navHome')}
            </button>
            <button
              type="button"
              onClick={() => setView({mode: 'public', page: 'shops'})}
              className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('navShops')}
            </button>
            <button
              type="button"
              onClick={() => setView({mode: 'public', page: 'how_it_works'})}
              className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('navHowItWorks')}
            </button>
            <button
              type="button"
              onClick={() => setView({mode: 'public', page: 'pricing'})}
              className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('navPricing')}
            </button>
            <button
              type="button"
              onClick={() => setView({mode: 'customer_shop', shop: null, source: 'directory', tab: 'track'})}
              className="hover:text-blue-700 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('navTrack')}
            </button>
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu button on small viewports) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryActionLabel}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap gap-3 text-sm">
            <button type="button" onClick={() => {setView({mode: 'public', page: 'home'}); setMobileMenuOpen(false);}}>
              {t('navHome')}
            </button>
            <button type="button" onClick={() => {setView({mode: 'public', page: 'shops'}); setMobileMenuOpen(false);}}>
              {t('navShops')}
            </button>
            <button type="button" onClick={() => {setView({mode: 'public', page: 'how_it_works'}); setMobileMenuOpen(false);}}>
              {t('navHowItWorks')}
            </button>
            <button type="button" onClick={() => {setView({mode: 'public', page: 'pricing'}); setMobileMenuOpen(false);}}>
              {t('navPricing')}
            </button>
            <button
              type="button"
              onClick={() => {
                setView({mode: 'customer_shop', shop: null, source: 'directory', tab: 'track'});
                setMobileMenuOpen(false);
              }}
            >
              {t('navTrack')}
            </button>
          </div>
        )}
      </header>

      {/* Secondary Utility Toolbar (Language LTR/RTL, Light/Dark, PWA Install, Account/Role Switch) */}
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-100/70 dark:bg-slate-900/50">
        <div className="mx-auto max-w-[1440px] px-4 py-2 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              <span>{lang === 'en' ? 'اردو (RTL)' : 'English (LTR)'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              <span>{theme === 'light' ? t('darkMode') : t('lightMode')}</span>
            </button>
            <PWAInstallButton label={t('installApp')} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {authReady && firebaseUser && (
              <>
                <span className="text-slate-600 dark:text-slate-400 hidden sm:inline">
                  {firebaseUser.email}
                  {unreadCount > 0 ? ` · ${unreadCount} alert(s)` : ''}
                </span>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setView({mode: 'admin_dashboard'})}
                    className="font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Super Admin
                  </button>
                )}
                {myShop && (
                  <button
                    type="button"
                    onClick={() => setView({mode: 'shop_dashboard'})}
                    className="font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Shop Dashboard
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void signOut();
                    setView({mode: 'public', page: 'home'});
                  }}
                  className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-red-600 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('signOut')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {qrLookupError && (
        <div className="mx-auto max-w-4xl mt-4 px-4">
          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex justify-between items-center">
            <span>{qrLookupError}</span>
            <button type="button" onClick={() => setQrLookupError('')} className="cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1">
        {view.mode === 'admin_dashboard' && <SuperAdminDashboard />}
        {view.mode === 'shop_dashboard' && <ShopOwnerDashboard />}
        {view.mode === 'customer_shop' && (
          <CustomerOrderPortal
            shop={view.shop}
            source={view.source}
            initialTab={view.tab}
            onBack={() => setView({mode: 'public', page: 'shops'})}
          />
        )}
        {view.mode === 'public' && (
          <PublicPages
            page={view.page}
            onNavigate={(p) => setView({mode: 'public', page: p})}
            onOpenScanner={() => setScannerOpen(true)}
            onSelectShopForOrder={(shop) =>
              setView({mode: 'customer_shop', shop, source: 'directory', tab: 'order'})
            }
            onOpenTracker={() =>
              setView({mode: 'customer_shop', shop: null, source: 'directory', tab: 'track'})
            }
            onGoToDashboard={() => setView({mode: 'shop_dashboard'})}
          />
        )}
      </div>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>
            © {new Date().getFullYear()} {platformSettings.appName} · {platformSettings.businessAddress}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => setView({mode: 'public', page: 'about'})} className="hover:text-blue-700 cursor-pointer">
              {t('about')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'features'})} className="hover:text-blue-700 cursor-pointer">
              {t('features')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'faq'})} className="hover:text-blue-700 cursor-pointer">
              {t('faq')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'contact'})} className="hover:text-blue-700 cursor-pointer">
              {t('contact')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'privacy'})} className="hover:text-blue-700 cursor-pointer">
              {t('privacyPolicy')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'terms'})} className="hover:text-blue-700 cursor-pointer">
              {t('termsConditions')}
            </button>
            <button type="button" onClick={() => setView({mode: 'public', page: 'register_shop'})} className="hover:text-blue-700 cursor-pointer">
              {t('navRegisterShop')}
            </button>
          </div>
        </div>
      </footer>

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetectedShopCode={(code) => void resolveAndOpenShopCode(code, 'qr')}
      />
      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <PlatformProvider>
        <AppShell />
      </PlatformProvider>
    </ErrorBoundary>
  );
}
