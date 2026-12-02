import React, {useEffect, useMemo, useState} from 'react';
import {doc, serverTimestamp, setDoc, writeBatch} from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  LocateFixed,
  MapPin,
  Printer,
  QrCode,
  Search,
  Upload,
} from 'lucide-react';
import {usePlatform} from '../context/PlatformContext';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {PAKISTAN_GEOGRAPHY} from '../shared/pakistanData';
import type {ShopPublicRecord} from '../shared/types';

export type PublicPageId =
  | 'home'
  | 'shops'
  | 'how_it_works'
  | 'pricing'
  | 'features'
  | 'about'
  | 'faq'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'register_shop';

interface Props {
  page: PublicPageId;
  onNavigate: (page: PublicPageId) => void;
  onOpenScanner: () => void;
  onSelectShopForOrder: (shop: ShopPublicRecord) => void;
  onOpenTracker: () => void;
  onGoToDashboard: () => void;
}

export const PublicPages: React.FC<Props> = ({
  page,
  onNavigate,
  onOpenScanner,
  onSelectShopForOrder,
  onOpenTracker,
  onGoToDashboard,
}) => {
  const {
    t,
    approvedShops,
    plans,
    platformSettings,
    firebaseUser,
    myShop,
    signInWithGoogle,
    registerWithEmail,
    signInWithEmail,
    resendVerificationEmail,
    reloadCurrentUser,
    refreshProfile,
  } = usePlatform();

  // Directory filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterProvince, setFilterProvince] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterService, setFilterService] = useState('');
  const [billingMode, setBillingMode] = useState<'monthly' | 'annual'>('monthly');

  // Separate Email/Password Auth for shop registration
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');

  // Shop registration form
  const [regForm, setRegForm] = useState({
    shopName: '',
    ownerName: firebaseUser?.displayName || '',
    mobile: '',
    email: firebaseUser?.email || '',
    province: 'Punjab',
    district: 'Lahore',
    tehsil: 'Lahore City',
    city: 'Lahore',
    area: '',
    address: '',
    openingHours: '9:00 AM - 10:00 PM',
    businessDocNote: '',
    logoUrl: '',
    gpsLat: 0,
    gpsLng: 0,
  });
  const [logoUploading, setLogoUploading] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState(false);

  useEffect(() => {
    if (firebaseUser) {
      setRegForm((prev) => ({
        ...prev,
        ownerName: prev.ownerName || firebaseUser.displayName || '',
        email: prev.email || firebaseUser.email || '',
      }));
    }
  }, [firebaseUser?.uid, firebaseUser?.email, firebaseUser?.displayName]);

  // Complaint / Contact form
  const [contactName, setContactName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [contactOrderNum, setContactOrderNum] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const selectedProvinceObj = useMemo(
    () => PAKISTAN_GEOGRAPHY.find((p) => p.name === regForm.province) || PAKISTAN_GEOGRAPHY[0],
    [regForm.province],
  );
  const availableDistricts = Object.keys(selectedProvinceObj.districts);
  const selectedDistrictObj =
    selectedProvinceObj.districts[regForm.district] ||
    selectedProvinceObj.districts[availableDistricts[0]];

  const filteredShops = useMemo(() => {
    return approvedShops.filter((s) => {
      if (filterProvince && s.province !== filterProvince) return false;
      if (filterDistrict && s.district !== filterDistrict) return false;
      if (filterCity && s.city !== filterCity) return false;
      if (filterService && !s.availableServices.includes(filterService)) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hay = `${s.shopName} ${s.shopCode} ${s.city} ${s.area || ''} ${s.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [approvedShops, filterProvince, filterDistrict, filterCity, filterService, searchTerm]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRegForm((prev) => ({
          ...prev,
          gpsLat: Number(pos.coords.latitude.toFixed(6)),
          gpsLng: Number(pos.coords.longitude.toFixed(6)),
        }));
      },
      () => {},
    );
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRegError('');
    setLogoUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read logo file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/logos/upload', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/png',
          dataBase64,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Logo upload failed.');
        setRegForm((prev) => ({...prev, logoUrl: json.logoUrl}));
      } else {
        setRegForm((prev) => ({...prev, logoUrl: dataBase64}));
      }
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setLogoUploading(false);
      e.target.value = '';
    }
  };

  const handleRegisterShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    if (!firebaseUser.emailVerified) {
      setRegError('Please verify your email address first before submitting shop registration.');
      return;
    }
    if (regForm.shopName.trim().length < 2 || regForm.address.trim().length < 4) {
      setRegError('Please provide complete shop name and address.');
      return;
    }

    setRegBusy(true);
    try {
      const shopId = `shop_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`;
      const batch = writeBatch(db);
      batch.set(doc(db, 'shops', shopId), {
        shopId,
        shopCode: 'PENDING',
        ownerUid: firebaseUser.uid,
        ownerName: regForm.ownerName.trim() || firebaseUser.displayName || 'Shop Owner',
        shopName: regForm.shopName.trim(),
        mobile: regForm.mobile.trim(),
        email: regForm.email.trim() || firebaseUser.email || '',
        province: regForm.province,
        district: regForm.district,
        tehsil: regForm.tehsil,
        city: regForm.city,
        area: regForm.area.trim(),
        address: regForm.address.trim(),
        gpsLat: regForm.gpsLat,
        gpsLng: regForm.gpsLng,
        openingHours: regForm.openingHours,
        logoUrl: regForm.logoUrl || '',
        businessDocNote: regForm.businessDocNote.trim(),
        status: 'Pending Approval',
        subscriptionPlanId: 'free_trial',
        subscriptionStatus: 'Pending',
        staffUids: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'users', firebaseUser.uid), {
        role: 'shop_owner',
        shopId,
        displayName: regForm.ownerName.trim() || firebaseUser.displayName || 'Shop Owner',
        phone: regForm.mobile.trim(),
        updatedAt: serverTimestamp(),
      });

      const notifId = `notif_reg_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: 'super_admin',
        targetRole: 'super_admin',
        shopId,
        title: `New Shop Registration: ${regForm.shopName.trim()}`,
        body: `${regForm.city}, ${regForm.province} — awaiting Super Admin review and fee assignment.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      await refreshProfile();
      setRegSuccess(true);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'shops');
      }
      setRegError(err instanceof Error ? err.message : 'Shop registration failed.');
    } finally {
      setRegBusy(false);
    }
  };

  if (page === 'shops') {
    return (
      <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('ctaFindShop')}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Browse Super Admin approved printing shops across Pakistan. Scan a shop QR or select a location below.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
            <span>{t('ctaScanQr')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('searchShopPlaceholder')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={filterProvince}
            onChange={(e) => {
              setFilterProvince(e.target.value);
              setFilterDistrict('');
              setFilterCity('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">{t('allProvinces')}</option>
            {PAKISTAN_GEOGRAPHY.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={filterCity}
            onChange={(e) => setFilterCity(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">All Cities</option>
            {Array.from(new Set(approvedShops.map((s) => s.city))).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={filterService}
            onChange={(e) => setFilterService(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">{t('allServices')}</option>
            <option value="document_printing">{t('docPrinting')}</option>
            <option value="photocopy">{t('photocopy')}</option>
            <option value="cnic_services">{t('cnicServices')}</option>
            <option value="passport_photo">{t('passportPhoto')}</option>
            <option value="scanning">{t('scanning')}</option>
          </select>
        </div>

        {filteredShops.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
            <Building2 className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{t('noApprovedShops')}</p>
            <button
              type="button"
              onClick={() => onNavigate('register_shop')}
              className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {t('ctaRegisterShop')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredShops.map((shop) => (
              <div
                key={shop.shopId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start gap-3">
                    {shop.logoUrl ? (
                      <img
                        src={shop.logoUrl}
                        alt={shop.shopName}
                        className="h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                        {shop.shopCode} · {shop.city}, {shop.province}
                      </div>
                      <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white truncate">{shop.shopName}</h3>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{shop.address}</span>
                  </p>
                  <div className="mt-3 text-xs text-slate-500">
                    {shop.openingHours || 'Open Daily'} · {shop.contactPhone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectShopForOrder(shop)}
                  className="mt-4 w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  {t('openShopPortal')}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (page === 'register_shop') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t('regTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('regSubtitle')}
          </p>

          {myShop || regSuccess ? (
            <div className="mt-6 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold">
                <CheckCircle2 className="h-5 w-5" />
                <span>{t('regSuccessTitle')}</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t('regSuccessBody')} ({myShop?.status || 'Pending Approval'})
              </p>
              <button
                type="button"
                onClick={onGoToDashboard}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {t('openShopDashboardBtn')}
              </button>
            </div>
          ) : !firebaseUser ? (
            <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-6 space-y-5">
              <div className="text-center space-y-3">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  {t('continueWithGmail')}
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  {t('continueWithGmail')}
                </button>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('orEmailAccount')}
                  </div>
                  <div className="flex gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {setAuthMode('signup'); setAuthErr('');}}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${authMode === 'signup' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
                    >
                      {t('createAccountBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {setAuthMode('signin'); setAuthErr('');}}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${authMode === 'signin' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
                    >
                      {t('signInEmailBtn')}
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setAuthErr('');
                    setAuthMsg('');
                    setAuthBusy(true);
                    try {
                      if (authMode === 'signup') {
                        await registerWithEmail(authEmail, authPassword, authName);
                        setAuthMsg(t('verifyEmailNotice'));
                      } else {
                        await signInWithEmail(authEmail, authPassword);
                      }
                    } catch (err) {
                      setAuthErr(err instanceof Error ? err.message : 'Authentication failed.');
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm"
                >
                  {authMode === 'signup' && (
                    <input
                      type="text"
                      required
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder={t('ownerNameLabel')}
                      className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    />
                  )}
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder={t('emailLabel')}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder={t('passwordLabel')}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                  {authErr && (
                    <div className="sm:col-span-2 text-xs text-red-600 dark:text-red-400">{authErr}</div>
                  )}
                  {authMsg && (
                    <div className="sm:col-span-2 text-xs text-emerald-700 dark:text-emerald-400">{authMsg}</div>
                  )}
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="sm:col-span-2 rounded-lg border border-blue-700 px-4 py-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                  >
                    {authBusy ? '...' : authMode === 'signup' ? t('createAccountBtn') : t('signInEmailBtn')}
                  </button>
                </form>
              </div>
            </div>
          ) : !firebaseUser.emailVerified ? (
            <div className="mt-6 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-6 space-y-4 text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                {t('verifyEmailNotice')} ({firebaseUser.email})
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    const verified = await reloadCurrentUser();
                    if (!verified) setRegError('Email is still unverified. Click the verification link in your inbox first.');
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  {t('refreshVerificationBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => void resendVerificationEmail()}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Resend Verification Email
                </button>
              </div>
              {regError && <p className="text-xs text-red-600">{regError}</p>}
            </div>
          ) : (
            <form onSubmit={handleRegisterShop} className="mt-6 space-y-4 text-sm">
              {/* Shop Logo Upload */}
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 flex flex-wrap items-center gap-4 bg-slate-50/70 dark:bg-slate-950">
                {regForm.logoUrl ? (
                  <img
                    src={regForm.logoUrl}
                    alt="Shop logo preview"
                    className="h-16 w-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center">
                    <ImageIcon className="h-6 w-6 text-slate-400" />
                  </div>
                )}
                <div className="flex-1 min-w-[200px]">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('shopLogoLabel')}</div>
                  <label className="mt-2 inline-flex items-center gap-2 rounded-lg border border-blue-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/30">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{logoUploading ? '...' : t('uploadLogoBtn')}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  {regForm.logoUrl && (
                    <span className="ml-3 text-xs text-emerald-700 dark:text-emerald-400">{t('logoUploadedMsg')}</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{t('shopNameLabel')} *</label>
                  <input
                    type="text"
                    required
                    value={regForm.shopName}
                    onChange={(e) => setRegForm({...regForm, shopName: e.target.value})}
                    placeholder="Al Majeed Digital Printers"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t('ownerNameLabel')} *</label>
                  <input
                    type="text"
                    required
                    value={regForm.ownerName}
                    onChange={(e) => setRegForm({...regForm, ownerName: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t('mobileLabel')} *</label>
                  <input
                    type="tel"
                    required
                    value={regForm.mobile}
                    onChange={(e) => setRegForm({...regForm, mobile: e.target.value})}
                    placeholder="0300-1234567"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t('emailLabel')} *</label>
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({...regForm, email: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Province *</label>
                  <select
                    value={regForm.province}
                    onChange={(e) => {
                      const prov = PAKISTAN_GEOGRAPHY.find((p) => p.name === e.target.value) || PAKISTAN_GEOGRAPHY[0];
                      const firstDist = Object.keys(prov.districts)[0];
                      const distObj = prov.districts[firstDist];
                      setRegForm({
                        ...regForm,
                        province: prov.name,
                        district: firstDist,
                        tehsil: distObj.tehsils[0] || '',
                        city: distObj.cities[0] || firstDist,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {PAKISTAN_GEOGRAPHY.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">District *</label>
                  <select
                    value={regForm.district}
                    onChange={(e) => {
                      const distObj = selectedProvinceObj.districts[e.target.value];
                      setRegForm({
                        ...regForm,
                        district: e.target.value,
                        tehsil: distObj?.tehsils[0] || '',
                        city: distObj?.cities[0] || e.target.value,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {availableDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tehsil</label>
                  <select
                    value={regForm.tehsil}
                    onChange={(e) => setRegForm({...regForm, tehsil: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {selectedDistrictObj?.tehsils.map((th) => (
                      <option key={th} value={th}>
                        {th}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={regForm.city}
                    onChange={(e) => setRegForm({...regForm, city: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Area / Market</label>
                  <input
                    type="text"
                    value={regForm.area}
                    onChange={(e) => setRegForm({...regForm, area: e.target.value})}
                    placeholder="Urdu Bazar / Gulberg III"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Opening Hours</label>
                  <input
                    type="text"
                    value={regForm.openingHours}
                    onChange={(e) => setRegForm({...regForm, openingHours: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">{t('addressLabel')} *</label>
                <input
                  type="text"
                  required
                  value={regForm.address}
                  onChange={(e) => setRegForm({...regForm, address: e.target.value})}
                  placeholder="Shop #14, Ground Floor, Main Market..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer"
                >
                  <LocateFixed className="h-4 w-4 text-blue-700" />
                  <span>Capture Shop GPS Coordinates</span>
                </button>
                {regForm.gpsLat !== 0 && (
                  <span className="text-xs font-mono text-slate-500">
                    GPS: {regForm.gpsLat}, {regForm.gpsLng}
                  </span>
                )}
              </div>

              {regError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{regError}</div>
              )}

              <button
                type="submit"
                disabled={regBusy || logoUploading}
                className="w-full rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
              >
                {regBusy ? '...' : t('submitRegBtn')}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  if (page === 'pricing') {
    return (
      <section className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Shop Subscription Plans (PKR)
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Configurable packages managed by Super Admin. Every shop starts with a 14-day Free Trial upon registration.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setBillingMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                billingMode === 'monthly' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingMode('annual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                billingMode === 'annual' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Annual
            </button>
          </div>
        </div>

        {plans.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
            Subscription packages will appear once Super Admin completes initial platform setup.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {plans.map((p) => {
              const price = billingMode === 'annual' ? p.annualPricePkr : p.monthlyPricePkr;
              return (
                <div
                  key={p.planId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                    <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      PKR {price.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500">/{billingMode === 'annual' ? 'year' : 'month'}</div>
                    <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <li>• {p.maxMonthlyOrders.toLocaleString()} orders/mo</li>
                      <li>• {p.maxStaff} staff accounts</li>
                      <li>• {p.maxPrinters} connected printers</li>
                      {(p.features || []).map((f, i) => (
                        <li key={i}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('register_shop')}
                    className="mt-5 w-full rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Start With {p.name}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (page === 'contact') {
    return (
      <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
          <h1 className="text-2xl font-bold">Contact & Complaint Support</h1>
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div>Phone: {platformSettings.contactPhone}</div>
            <div>Email: {platformSettings.contactEmail}</div>
            <div>Office: {platformSettings.businessAddress}</div>
          </div>
          {contactSent ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              Your message/complaint has been logged for Super Admin review.
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const complaintId = `cmp_${Date.now()}`;
                await setDoc(doc(db, 'complaints', complaintId), {
                  complaintId,
                  orderNumber: contactOrderNum.trim(),
                  reporterName: contactName.trim(),
                  reporterContact: contactInfo.trim(),
                  subject: contactSubject.trim(),
                  message: contactMessage.trim(),
                  status: 'Open',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                setContactSent(true);
              }}
              className="space-y-3 text-sm"
            >
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Your Full Name"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="text"
                required
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="Mobile Number or Email"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="text"
                value={contactOrderNum}
                onChange={(e) => setContactOrderNum(e.target.value)}
                placeholder="Order Number (Optional)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <input
                type="text"
                required
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <textarea
                rows={4}
                required
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Describe your inquiry or issue..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer">
                Submit Ticket
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  if (page === 'privacy' || page === 'terms' || page === 'about' || page === 'faq' || page === 'how_it_works' || page === 'features') {
    return (
      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {page === 'privacy' && t('privacyPolicy')}
            {page === 'terms' && t('termsConditions')}
            {page === 'about' && `About ${platformSettings.appName}`}
            {page === 'faq' && 'Frequently Asked Questions'}
            {page === 'how_it_works' && 'How QR Smart Printing Works'}
            {page === 'features' && 'Platform Capabilities & Hardware Integration'}
          </h1>

          {page === 'privacy' && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {platformSettings.privacyText}
            </p>
          )}
          {page === 'terms' && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {platformSettings.termsText}
            </p>
          )}
          {page === 'about' && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {platformSettings.appName} connects printing shops across all provinces, districts, and tehsils of Pakistan to a unified QR-code ordering, automatic PKR pricing, secure document handling, and Windows Print Agent automation network.
            </p>
          )}
          {page === 'faq' && (
            <div className="space-y-4 text-sm">
              <div>
                <h3 className="font-semibold">Do customers need an account to print?</h3>
                <p className="text-slate-600 dark:text-slate-400">No. Customers simply scan the shop QR code, upload files, pay, and track their order number with the last 4 digits of their phone.</p>
              </div>
              <div>
                <h3 className="font-semibold">Are uploaded CNICs and PDFs kept private?</h3>
                <p className="text-slate-600 dark:text-slate-400">Yes. Files are saved in confined private server storage, never served publicly, accessible only via HMAC-signed tokens, and automatically purged after the retention period.</p>
              </div>
              <div>
                <h3 className="font-semibold">How does automatic Windows printing work?</h3>
                <p className="text-slate-600 dark:text-slate-400">Each shop runs the included TypeScript Windows Print Agent (<span className="font-mono">print-agent/</span>) paired with their Shop Code and Secret to spool verified jobs to USB or networked Epson, HP, and Canon printers.</p>
              </div>
            </div>
          )}
          {(page === 'how_it_works' || page === 'features') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold">{t('howStep1')}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{t('howStep1Desc')}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold">{t('howStep2')}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{t('howStep2Desc')}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold">{t('howStep3')}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{t('howStep3Desc')}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold">{t('howStep4')}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{t('howStep4Desc')}</p>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // HOME LANDING PAGE
  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="mx-auto max-w-[1200px] px-4 pt-10 sm:px-6 lg:pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
              {platformSettings.tagline} · PAKISTAN MULTI-SHOP PRINT NETWORK
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              {t('heroTitle')}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {t('heroSubtitle')}
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenScanner}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <QrCode className="h-4 w-4" />
                <span>{t('ctaScanQr')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('shops')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="h-4 w-4" />
                <span>{t('ctaFindShop')}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-4 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <button type="button" onClick={onOpenTracker} className="hover:text-blue-700 underline cursor-pointer">
                {t('ctaTrackOrder')}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => onNavigate('register_shop')} className="hover:text-blue-700 underline cursor-pointer">
                {t('ctaRegisterShop')}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src="./src/assets/images/hero_print_studio_1796112398644.jpg"
                alt="Al Majeed Smart Print commercial studio"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover min-h-[280px] lg:min-h-[380px]"
              />
            </div>
          </div>
        </div>

        {/* Full-width 4-column summary bar below hero */}
        <div className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-4 border-t border-b border-slate-200 dark:border-slate-800 py-5">
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
              {approvedShops.length}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">Verified Printing Shops Live</div>
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">PKR</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">Automatic Shop-Specific Pricing</div>
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">4 Channels</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">Cash · JazzCash · Easypaisa · Bank</div>
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">LTR / RTL</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">Bilingual English & Urdu Support</div>
          </div>
        </div>
      </section>

      {/* Workflow & Visual Showcase */}
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <img
              src="./src/assets/images/qr_counter_scan_1796112399545.jpg"
              alt="Customer scanning shop QR standee"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              From Counter QR Scan to Printed Pickup in 4 Steps
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-white">{t('howStep1')}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t('howStep1Desc')}</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-white">{t('howStep2')}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t('howStep2Desc')}</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-white">{t('howStep3')}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t('howStep3Desc')}</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-white">{t('howStep4')}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t('howStep4Desc')}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Specialized Services & Windows Print Agent Bento */}
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 space-y-6">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">{t('servicesTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <img
              src="./src/assets/images/passport_cnic_desk_1796112399233.jpg"
              alt="Passport photo sheets and CNIC layout"
              referrerPolicy="no-referrer"
              className="h-56 w-full object-cover"
            />
            <div className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-blue-700" />
                <span>CNIC Single-Page Layout & Passport Photo Studio</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Customers upload front/back CNIC images or portraits directly from Android camera/gallery to compose A4 CNIC pages and 4/6/8/12-up passport photo sheets before checkout.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <img
              src="./src/assets/images/print_agent_workstation_1796112399672.jpg"
              alt="Windows automatic print agent workstation"
              referrerPolicy="no-referrer"
              className="h-56 w-full object-cover"
            />
            <div className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Printer className="h-4 w-4 text-blue-700" />
                <span>Windows Print Agent & Multi-Role Shop SaaS</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Each approved shop gets an isolated private dashboard, granular staff permissions, P&L expense ledgers, Excel/PDF exports, and a Windows Print Agent for USB/Epson/HP/Canon spooling.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
