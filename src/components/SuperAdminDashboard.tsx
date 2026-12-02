import React, {useEffect, useMemo, useState} from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Database,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  Layers,
  Lock,
  MessageSquare,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  ShoppingBag,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {usePlatform} from '../context/PlatformContext';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {computeOrderPrice, createDefaultShopPricing} from '../shared/pricing';
import type {
  AuditLogRecord,
  ComplaintRecord,
  OrderRecord,
  PaymentRecord,
  PlatformSettings,
  ServiceCategory,
  ShopPaymentRecord,
  ShopRecord,
  StaffMember,
  SubscriptionPlan,
  SubscriptionRecord,
  UserProfile,
} from '../shared/types';
import {exportFinancialReportPdf, exportRowsToExcel} from '../utils/pdfAndExport';

type AdminTab =
  | 'dashboard'
  | 'requests'
  | 'shop_payments'
  | 'shops'
  | 'users'
  | 'staff'
  | 'orders'
  | 'payments'
  | 'subscriptions'
  | 'plans'
  | 'services'
  | 'complaints'
  | 'notifications'
  | 'settings'
  | 'security_logs'
  | 'backup_tests';

export const SuperAdminDashboard: React.FC = () => {
  const {
    firebaseUser,
    isSuperAdmin,
    platformSettings,
    initializeSuperAdminPlatform,
    t,
  } = usePlatform();

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [shopPayments, setShopPayments] = useState<ShopPaymentRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [bannerMsg, setBannerMsg] = useState('');
  const [busyActionId, setBusyActionId] = useState('');
  const [requestFormByShop, setRequestFormByShop] = useState<
    Record<string, {planId: string; feePkr: string; note: string}>
  >({});
  const [paymentNoteById, setPaymentNoteById] = useState<Record<string, string>>({});

  // Settings form
  const [settingsForm, setSettingsForm] = useState<PlatformSettings>(platformSettings);
  useEffect(() => {
    setSettingsForm(platformSettings);
  }, [platformSettings]);

  // First-time init state
  const [initAppName, setInitAppName] = useState('Al Majeed Smart Print');
  const [initPhone, setInitPhone] = useState('+92 300 0000000');
  const [initEmail, setInitEmail] = useState(firebaseUser?.email || 'support@almajeedsmartprint.pk');
  const [initAddress, setInitAddress] = useState('Lahore, Punjab, Pakistan');
  const [initBusy, setInitBusy] = useState(false);

  // Plan editor
  const [planForm, setPlanForm] = useState<Partial<SubscriptionPlan>>({
    planId: '',
    name: '',
    nameUr: '',
    monthlyPricePkr: 1500,
    annualPricePkr: 15000,
    trialDays: 0,
    maxMonthlyOrders: 500,
    maxStorageMb: 1024,
    maxStaff: 2,
    maxPrinters: 2,
    active: true,
  });

  // Category editor
  const [catName, setCatName] = useState('');
  const [catNameUr, setCatNameUr] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Notification broadcast
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  // Built-in diagnostics test results
  const [diagResults, setDiagResults] = useState<
    Array<{name: string; status: 'PASS' | 'FAIL' | 'UNTESTED'; detail: string}>
  >([]);

  useEffect(() => {
    if (!isSuperAdmin || !firebaseUser) return;
    const unsubs = [
      onSnapshot(
        collection(db, 'shops'),
        (s) => setShops(s.docs.map((d) => d.data() as ShopRecord)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'shops'),
      ),
      onSnapshot(
        collection(db, 'shop_payments'),
        (s) => {
          const list = s.docs.map((d) => d.data() as ShopPaymentRecord);
          list.sort((a, b) => (b.shopPaymentId > a.shopPaymentId ? 1 : -1));
          setShopPayments(list);
        },
        (e) => handleFirestoreError(e, OperationType.LIST, 'shop_payments'),
      ),
      onSnapshot(
        collection(db, 'users'),
        (s) => setUsers(s.docs.map((d) => d.data() as UserProfile)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'users'),
      ),
      onSnapshot(
        collection(db, 'staff'),
        (s) => setStaff(s.docs.map((d) => d.data() as StaffMember)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'staff'),
      ),
      onSnapshot(
        collection(db, 'orders'),
        (s) => setOrders(s.docs.map((d) => d.data() as OrderRecord)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'orders'),
      ),
      onSnapshot(
        collection(db, 'payments'),
        (s) => setPayments(s.docs.map((d) => d.data() as PaymentRecord)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'payments'),
      ),
      onSnapshot(
        collection(db, 'subscriptions'),
        (s) => setSubscriptions(s.docs.map((d) => d.data() as SubscriptionRecord)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'subscriptions'),
      ),
      onSnapshot(
        collection(db, 'subscription_plans'),
        (s) => setPlans(s.docs.map((d) => d.data() as SubscriptionPlan)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'subscription_plans'),
      ),
      onSnapshot(
        collection(db, 'service_categories'),
        (s) => setCategories(s.docs.map((d) => d.data() as ServiceCategory)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'service_categories'),
      ),
      onSnapshot(
        collection(db, 'complaints'),
        (s) => setComplaints(s.docs.map((d) => d.data() as ComplaintRecord)),
        (e) => handleFirestoreError(e, OperationType.LIST, 'complaints'),
      ),
      onSnapshot(
        collection(db, 'audit_logs'),
        (s) => {
          const list = s.docs.map((d) => d.data() as AuditLogRecord);
          list.sort((a, b) => (b.logId > a.logId ? 1 : -1));
          setAuditLogs(list);
        },
        (e) => handleFirestoreError(e, OperationType.LIST, 'audit_logs'),
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [isSuperAdmin, firebaseUser?.uid]);

  const stats = useMemo(() => {
    const approved = shops.filter((s) => s.status === 'Approved').length;
    const pending = shops.filter(
      (s) =>
        s.status === 'Pending Approval' ||
        s.status === 'Awaiting Payment' ||
        s.status === 'Payment Verification',
    ).length;
    const pendingRequests = shops.filter((s) => s.status === 'Pending Approval').length;
    const pendingShopPayments = shopPayments.filter((p) => p.status === 'Pending Verification').length;
    const suspended = shops.filter((s) => s.status === 'Suspended').length;
    const completedOrders = orders.filter((o) => o.orderStatus === 'Completed').length;
    const pendingOrders = orders.filter((o) =>
      ['Pending', 'Awaiting Payment', 'Payment Verification', 'Accepted', 'Queued', 'Printing'].includes(
        o.orderStatus,
      ),
    ).length;
    const cancelledOrders = orders.filter(
      (o) => o.orderStatus === 'Cancelled' || o.orderStatus === 'Rejected',
    ).length;
    const subRevenue = subscriptions
      .filter((s) => s.status === 'Active')
      .reduce((sum, s) => sum + (s.amountPkr || 0), 0);
    const activeSubs = subscriptions.filter((s) => s.status === 'Active' || s.status === 'Trial').length;
    const expiredSubs = subscriptions.filter((s) => s.status === 'Expired').length;

    const serviceCounts: Record<string, number> = {};
    for (const o of orders) {
      for (const it of o.items) {
        serviceCounts[it.serviceCategory] = (serviceCounts[it.serviceCategory] || 0) + 1;
      }
    }

    return {
      totalShops: shops.length,
      approved,
      pending,
      pendingRequests,
      pendingShopPayments,
      suspended,
      totalCustomers: users.filter((u) => u.role === 'customer').length,
      totalOrders: orders.length,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      subRevenue,
      activeSubs,
      expiredSubs,
      pendingPayments: payments.filter((p) => p.status === 'Pending').length,
      serviceCounts,
    };
  }, [shops, shopPayments, users, orders, subscriptions, payments]);

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <Lock className="h-10 w-10 text-red-600 mx-auto" />
        <h2 className="mt-3 text-xl font-bold">Super Admin Authorization Required</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          This area is strictly restricted to verified platform Super Admin accounts.
        </p>
      </div>
    );
  }

  // First-Time Initialization Gate
  if (!platformSettings.initialized) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
            <Shield className="h-6 w-6" />
            <h2 className="text-xl font-bold">First-Time Super Admin Initialization</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Verify your platform branding, contact info, default subscription packages, and service categories to initialize Firestore securely for <strong>{firebaseUser?.email}</strong>.
          </p>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium mb-1">Application Name</label>
              <input
                type="text"
                value={initAppName}
                onChange={(e) => setInitAppName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Official Contact Phone</label>
              <input
                type="text"
                value={initPhone}
                onChange={(e) => setInitPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Support Email</label>
              <input
                type="email"
                value={initEmail}
                onChange={(e) => setInitEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Headquarters Address</label>
              <input
                type="text"
                value={initAddress}
                onChange={(e) => setInitAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={initBusy}
            onClick={async () => {
              setInitBusy(true);
              try {
                await initializeSuperAdminPlatform({
                  appName: initAppName,
                  contactPhone: initPhone,
                  contactEmail: initEmail,
                  businessAddress: initAddress,
                });
                setBannerMsg('Platform initialized with default plans and service categories.');
              } finally {
                setInitBusy(false);
              }
            }}
            className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            {initBusy ? 'Initializing Platform...' : 'Initialize Super Admin & Seed Defaults'}
          </button>
        </div>
      </div>
    );
  }

  const logAudit = async (action: string, targetType: string, targetId: string, details: string) => {
    const logId = `log_${Date.now()}`;
    await setDoc(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: firebaseUser?.uid || '',
      actorEmail: firebaseUser?.email || '',
      action,
      targetType,
      targetId,
      details,
      createdAt: serverTimestamp(),
    });
  };

  const getRequestDraft = (shop: ShopRecord) => {
    const existingDraft = requestFormByShop[shop.shopId];
    if (existingDraft) return existingDraft;
    const defaultPlan = plans.find((p) => p.planId === shop.assignedPlanId) || plans[0];
    return {
      planId: shop.assignedPlanId || defaultPlan?.planId || 'starter',
      feePkr: String(shop.assignedFeePkr ?? defaultPlan?.monthlyPricePkr ?? 1500),
      note: shop.adminNote || '',
    };
  };

  const getNextAspCode = (shop: ShopRecord) => {
    if (shop.shopCode && shop.shopCode.startsWith('ASP-')) return shop.shopCode;
    const maxNum = shops.reduce((max, s) => {
      const m = /^ASP-(\d+)$/.exec(s.shopCode || '');
      if (!m) return max;
      const num = Number(m[1]);
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
    return `ASP-${String(maxNum + 1).padStart(6, '0')}`;
  };

  const handleAssignFeeAndMoveToPayment = async (shop: ShopRecord) => {
    const draft = getRequestDraft(shop);
    const feeNum = Number(draft.feePkr);
    if (!Number.isFinite(feeNum) || feeNum <= 0) {
      setBannerMsg('Please enter a valid positive fee in PKR.');
      return;
    }
    const matchedPlan = plans.find((p) => p.planId === draft.planId);
    const planName = matchedPlan?.name || draft.planId || 'Standard Package';
    const note = draft.note.trim().slice(0, 500);

    setBusyActionId(shop.shopId);
    try {
      const now = Date.now();
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', shop.shopId), {
        status: 'Awaiting Payment',
        assignedPlanId: draft.planId,
        assignedPlanName: planName,
        assignedFeePkr: feeNum,
        subscriptionPlanId: draft.planId,
        subscriptionStatus: 'Pending',
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', `notif_${now}`), {
        notificationId: `notif_${now}`,
        targetUid: shop.ownerUid,
        targetRole: 'shop_owner',
        shopId: shop.shopId,
        title: `Fee Assigned: PKR ${feeNum} (${planName})`.slice(0, 140),
        body: `Your registration for "${shop.shopName}" moved to Awaiting Payment. Submit JazzCash, Easypaisa, or Bank Transfer proof from your dashboard.`.slice(
          0,
          400,
        ),
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(
        'SHOP_FEE_ASSIGNED',
        'shops',
        shop.shopId,
        `Assigned plan ${planName} (PKR ${feeNum}) to ${shop.shopName}`,
      );
      setBannerMsg(`${shop.shopName} moved to Awaiting Payment (PKR ${feeNum} — ${planName}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.shopId}`);
    } finally {
      setBusyActionId('');
    }
  };

  const handleRejectShopRequest = async (shop: ShopRecord) => {
    const draft = getRequestDraft(shop);
    const note = (draft.note.trim() || 'Shop registration rejected by Super Admin.').slice(0, 500);
    setBusyActionId(shop.shopId);
    try {
      const now = Date.now();
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', shop.shopId), {
        status: 'Rejected',
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      if (shop.status === 'Approved') {
        batch.update(doc(db, 'shops_public', shop.shopId), {
          status: 'Suspended',
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'notifications', `notif_${now}`), {
        notificationId: `notif_${now}`,
        targetUid: shop.ownerUid,
        targetRole: 'shop_owner',
        shopId: shop.shopId,
        title: `Shop Request Rejected: ${shop.shopName}`.slice(0, 140),
        body: note.slice(0, 400),
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('SHOP_REQUEST_REJECTED', 'shops', shop.shopId, `Rejected ${shop.shopName}: ${note}`);
      setBannerMsg(`${shop.shopName} marked Rejected.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.shopId}`);
    } finally {
      setBusyActionId('');
    }
  };

  const handleApproveShopPaymentAndActivate = async (sp: ShopPaymentRecord) => {
    if (!firebaseUser || sp.status !== 'Pending Verification') return;
    setBusyActionId(sp.shopPaymentId);
    try {
      let shop = shops.find((s) => s.shopId === sp.shopId);
      if (!shop) {
        const snap = await getDoc(doc(db, 'shops', sp.shopId));
        if (snap.exists()) {
          shop = snap.data() as ShopRecord;
        }
      }
      if (!shop) {
        setBannerMsg(`Shop record "${sp.shopId}" was not found.`);
        return;
      }

      const nextCode = getNextAspCode(shop);
      const qrToken = shop.qrToken || `qr_${Math.random().toString(36).slice(2, 12)}`;
      const note = (
        paymentNoteById[sp.shopPaymentId]?.trim() || 'Payment verified and shop activated by Super Admin.'
      ).slice(0, 500);
      const now = Date.now();
      const expiresAt = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const batch = writeBatch(db);
      batch.update(doc(db, 'shop_payments', sp.shopPaymentId), {
        status: 'Verified',
        verifiedByUid: firebaseUser.uid,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'shops', shop.shopId), {
        status: 'Approved',
        shopCode: nextCode,
        qrToken,
        subscriptionPlanId: sp.planId,
        subscriptionStatus: 'Active',
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'shops_public', shop.shopId), {
        shopId: shop.shopId,
        shopCode: nextCode,
        ownerUid: shop.ownerUid,
        shopName: shop.shopName,
        province: shop.province,
        district: shop.district,
        tehsil: shop.tehsil || '',
        city: shop.city,
        area: shop.area || '',
        address: shop.address,
        gpsLat: shop.gpsLat || 0,
        gpsLng: shop.gpsLng || 0,
        openingHours: shop.openingHours || '9:00 AM - 9:00 PM',
        contactPhone: shop.mobile,
        logoUrl: shop.logoUrl || '',
        status: 'Approved',
        qrToken,
        availableServices: ['document_printing', 'photocopy', 'cnic_services', 'passport_photo', 'scanning'],
        jazzcashNumber: shop.jazzcashNumber || '',
        jazzcashTitle: shop.jazzcashTitle || '',
        easypaisaNumber: shop.easypaisaNumber || '',
        easypaisaTitle: shop.easypaisaTitle || '',
        bankName: shop.bankName || '',
        bankAccount: shop.bankAccount || '',
        bankTitle: shop.bankTitle || '',
        staffUids: shop.staffUids || [],
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'shop_pricing', shop.shopId),
        {
          ...createDefaultShopPricing(shop.shopId, shop.ownerUid),
          updatedAt: serverTimestamp(),
        },
        {merge: true},
      );
      batch.set(doc(db, 'subscriptions', `sub_${now}`), {
        subscriptionId: `sub_${now}`,
        shopId: shop.shopId,
        shopOwnerUid: shop.ownerUid,
        planId: sp.planId,
        planName: sp.planName,
        billingCycle: 'monthly',
        amountPkr: sp.amountPkr,
        status: 'Active',
        expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'invoices', `inv_${now}`), {
        invoiceId: `inv_${now}`,
        invoiceNumber: `INV-${now}`,
        invoiceType: 'subscription',
        shopId: shop.shopId,
        shopOwnerUid: shop.ownerUid,
        staffUids: shop.staffUids || [],
        amount: sp.amountPkr,
        status: 'Paid',
        summary: `Shop activation fee (${sp.planName}) via ${sp.method} Tx ${sp.transactionId}`.slice(0, 300),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', `notif_${now}`), {
        notificationId: `notif_${now}`,
        targetUid: shop.ownerUid,
        targetRole: 'shop_owner',
        shopId: shop.shopId,
        title: `Shop Activated: ${nextCode}`.slice(0, 140),
        body: `Payment verified! "${shop.shopName}" is now live with individual QR code ${nextCode}.`.slice(0, 400),
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(
        'SHOP_PAYMENT_APPROVED_ACTIVATED',
        'shop_payments',
        sp.shopPaymentId,
        `Verified PKR ${sp.amountPkr} (${sp.method} ${sp.transactionId}) and activated ${shop.shopName} (${nextCode})`,
      );
      setBannerMsg(`Payment verified and ${shop.shopName} activated with QR code ${nextCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shop_payments/${sp.shopPaymentId}`);
    } finally {
      setBusyActionId('');
    }
  };

  const handleRejectShopPayment = async (sp: ShopPaymentRecord) => {
    if (!firebaseUser || sp.status !== 'Pending Verification') return;
    setBusyActionId(sp.shopPaymentId);
    try {
      const note = (
        paymentNoteById[sp.shopPaymentId]?.trim() ||
        'Payment proof rejected by Super Admin. Please verify details and submit a valid screenshot.'
      ).slice(0, 500);
      const now = Date.now();
      const batch = writeBatch(db);
      batch.update(doc(db, 'shop_payments', sp.shopPaymentId), {
        status: 'Rejected',
        verifiedByUid: firebaseUser.uid,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'shops', sp.shopId), {
        status: 'Awaiting Payment',
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', `notif_${now}`), {
        notificationId: `notif_${now}`,
        targetUid: sp.shopOwnerUid,
        targetRole: 'shop_owner',
        shopId: sp.shopId,
        title: `Payment Rejected: ${sp.shopName}`.slice(0, 140),
        body: note.slice(0, 400),
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('SHOP_PAYMENT_REJECTED', 'shop_payments', sp.shopPaymentId, note);
      setBannerMsg(`Payment rejected for ${sp.shopName}; shop returned to Awaiting Payment.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shop_payments/${sp.shopPaymentId}`);
    } finally {
      setBusyActionId('');
    }
  };

  const handleSetShopStatus = async (shop: ShopRecord, nextStatus: 'Suspended' | 'Rejected' | 'Approved') => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', shop.shopId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'Suspended' || nextStatus === 'Rejected' || nextStatus === 'Approved') {
        batch.update(doc(db, 'shops_public', shop.shopId), {
          status: nextStatus === 'Approved' ? 'Approved' : 'Suspended',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(`SHOP_${nextStatus.toUpperCase()}`, 'shops', shop.shopId, `Set status to ${nextStatus}`);
      setBannerMsg(`${shop.shopName} marked ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.shopId}`);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.name?.trim()) return;
    const planId =
      planForm.planId?.trim() ||
      planForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    try {
      await setDoc(doc(db, 'subscription_plans', planId), {
        planId,
        name: planForm.name.trim(),
        nameUr: planForm.nameUr || '',
        monthlyPricePkr: Number(planForm.monthlyPricePkr) || 0,
        annualPricePkr: Number(planForm.annualPricePkr) || 0,
        trialDays: Number(planForm.trialDays) || 0,
        maxMonthlyOrders: Number(planForm.maxMonthlyOrders) || 100,
        maxStorageMb: Number(planForm.maxStorageMb) || 500,
        maxStaff: Number(planForm.maxStaff) || 1,
        maxPrinters: Number(planForm.maxPrinters) || 1,
        features: ['QR Code Ordering', 'Multi-Tenant Dashboard', 'PKR Accounting'],
        active: planForm.active ?? true,
        updatedAt: serverTimestamp(),
      });
      await logAudit('PLAN_SAVED', 'subscription_plans', planId, `Saved plan ${planForm.name}`);
      setBannerMsg(`Subscription plan "${planForm.name}" saved.`);
      setPlanForm({...planForm, planId: '', name: ''});
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `subscription_plans/${planId}`);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const categoryId = catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    try {
      await setDoc(doc(db, 'service_categories', categoryId), {
        categoryId,
        name: catName.trim(),
        nameUr: catNameUr.trim(),
        description: catDesc.trim(),
        enabled: true,
        sortOrder: categories.length + 1,
        updatedAt: serverTimestamp(),
      });
      setCatName('');
      setCatNameUr('');
      setCatDesc('');
      setBannerMsg('Global service category saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `service_categories/${categoryId}`);
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'platform_settings', 'global'), {
        ...settingsForm,
        initialized: true,
        updatedAt: serverTimestamp(),
      });
      await logAudit('SETTINGS_UPDATED', 'platform_settings', 'global', 'Updated white-label platform settings');
      setBannerMsg('Global platform settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'platform_settings/global');
    }
  };

  const runLiveSystemDiagnostics = async () => {
    const results: Array<{name: string; status: 'PASS' | 'FAIL' | 'UNTESTED'; detail: string}> = [];

    // 1. Price calculator test
    const testPricing = createDefaultShopPricing('shop_test', 'owner_test');
    const calc = computeOrderPrice(
      [
        {
          itemId: 't1',
          serviceCategory: 'document_printing',
          pageCount: 5,
          copies: 2,
          paperSize: 'A4',
          colorMode: 'bw',
          sides: 'single',
          paperQuality: '70g Standard',
        },
      ],
      testPricing,
      0,
    );
    results.push({
      name: 'Automatic PKR Price Calculator',
      status: calc.totalAmount === 100 ? 'PASS' : 'FAIL',
      detail: `5 pages × 2 copies × 10 PKR = PKR ${calc.totalAmount}`,
    });

    // 2. Backend Health & File Signing Check
    try {
      const res = await fetch('/api/health');
      const json = await res.json();
      results.push({
        name: 'Express Backend API & Private Upload Storage',
        status: res.ok && json.status === 'ok' ? 'PASS' : 'FAIL',
        detail: res.ok ? `API online (${json.uploadsCount} active private files)` : 'Health endpoint failed',
      });
    } catch {
      results.push({name: 'Express Backend API', status: 'FAIL', detail: 'Unreachable'});
    }

    // 3. Backend Pricing Endpoint Verification
    try {
      const pRes = await fetch('/api/pricing/calculate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          items: [
            {
              itemId: 't2',
              serviceCategory: 'cnic_services',
              pageCount: 1,
              copies: 2,
              paperSize: 'A4',
              colorMode: 'bw',
              sides: 'single',
              paperQuality: '70g Standard',
            },
          ],
          pricing: testPricing,
        }),
      });
      const pJson = await pRes.json();
      results.push({
        name: 'Server-Side Price Validation Endpoint',
        status: pRes.ok && pJson.totalAmount === 80 ? 'PASS' : 'FAIL',
        detail: `CNIC 2 copies = PKR ${pJson.totalAmount}`,
      });
    } catch {
      results.push({name: 'Server-Side Price Validation Endpoint', status: 'FAIL', detail: 'Failed request'});
    }

    // 4. Super Admin & Firestore Connectivity
    results.push({
      name: 'Firestore Real-Time Sync & Admin RBAC',
      status: platformSettings.initialized ? 'PASS' : 'FAIL',
      detail: `${shops.length} shops, ${orders.length} orders, ${plans.length} plans loaded`,
    });

    // 5. Honest status on external hardware/gateway dependencies
    results.push({
      name: 'Windows Print Agent Physical Printer Driver Execution',
      status: 'UNTESTED',
      detail: 'Requires running print-agent/ on a Windows PC with USB/Epson/HP/Canon drivers.',
    });
    results.push({
      name: 'Live JazzCash/Easypaisa Merchant Callback Gateway',
      status: 'UNTESTED',
      detail: 'Manual Transaction ID + proof verification active; merchant API keys not configured.',
    });

    setDiagResults(results);
  };

  const navItems: Array<{id: AdminTab; label: string; icon: React.ReactNode}> = [
    {id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />},
    {
      id: 'requests',
      label: `${t('adminRequestsTab')} (${stats.pendingRequests})`,
      icon: <ClipboardList className="h-4 w-4" />,
    },
    {
      id: 'shop_payments',
      label: `${t('adminShopPaymentsTab')} (${stats.pendingShopPayments})`,
      icon: <Receipt className="h-4 w-4" />,
    },
    {id: 'shops', label: `All Shops (${shops.length})`, icon: <Building2 className="h-4 w-4" />},
    {id: 'users', label: 'Users & Customers', icon: <Users className="h-4 w-4" />},
    {id: 'staff', label: 'All Staff', icon: <Users className="h-4 w-4" />},
    {id: 'orders', label: 'All Orders', icon: <ShoppingBag className="h-4 w-4" />},
    {id: 'payments', label: 'Customer Payments', icon: <CreditCard className="h-4 w-4" />},
    {id: 'subscriptions', label: 'Subscriptions', icon: <Layers className="h-4 w-4" />},
    {id: 'plans', label: 'Plans', icon: <Layers className="h-4 w-4" />},
    {id: 'services', label: 'Service Categories', icon: <Settings className="h-4 w-4" />},
    {id: 'complaints', label: 'Complaints', icon: <MessageSquare className="h-4 w-4" />},
    {id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" />},
    {id: 'settings', label: 'Website & Payment Settings', icon: <Settings className="h-4 w-4" />},
    {id: 'security_logs', label: 'Security Logs', icon: <Shield className="h-4 w-4" />},
    {id: 'backup_tests', label: 'Backup & Diagnostics', icon: <Database className="h-4 w-4" />},
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {bannerMsg && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-sm text-blue-900 dark:text-blue-200">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg('')} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6">
        <aside className="lg:w-64 shrink-0">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="text-xs font-mono text-blue-700 dark:text-blue-400">SUPER ADMIN</div>
              <div className="font-bold text-slate-900 dark:text-white truncate">Platform Governance</div>
              <div className="text-xs text-slate-500 truncate">{firebaseUser?.email}</div>
            </div>
            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    tab === item.id
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Registered Shops</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{stats.totalShops}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {stats.approved} Approved · {stats.pending} Pending · {stats.suspended} Suspended
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Platform Orders</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{stats.totalOrders}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {stats.pendingOrders} Active · {stats.completedOrders} Done · {stats.cancelledOrders} Cancelled
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Subscription Revenue</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                    PKR {stats.subRevenue.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {stats.activeSubs} Active · {stats.expiredSubs} Expired
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Payment Verifications</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{stats.pendingPayments}</div>
                  <div className="text-xs text-slate-500 mt-1">Customers: {stats.totalCustomers}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="text-sm font-bold mb-4">Service Usage Breakdown</h3>
                  <div className="space-y-3 text-xs">
                    {Object.entries(stats.serviceCounts).length === 0 ? (
                      <p className="text-slate-500">Service usage metrics populate as orders arrive.</p>
                    ) : (
                      Object.entries(stats.serviceCounts).map(([svc, count]) => {
                        const pct = Math.min(100, Math.round((count / Math.max(1, stats.totalOrders)) * 100));
                        return (
                          <div key={svc}>
                            <div className="flex justify-between mb-1">
                              <span className="font-medium">{svc}</span>
                              <span className="font-mono">{count} ({pct}%)</span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full bg-blue-700" style={{width: `${pct}%`}} />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold mb-2">Platform Exports</h3>
                    <p className="text-xs text-slate-500 mb-4">
                      Download platform-wide shops, orders, and subscription revenue reports.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportRowsToExcel(
                          shops.map((s) => ({
                            Code: s.shopCode,
                            Name: s.shopName,
                            City: s.city,
                            Province: s.province,
                            Mobile: s.mobile,
                            Status: s.status,
                          })),
                          'Shops',
                          'AlMajeed_All_Shops',
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <FileSpreadsheet className="h-4 w-4" /> Export Shops Excel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportFinancialReportPdf(
                          'Al Majeed Smart Print — Platform Summary',
                          [
                            `Total Shops: ${stats.totalShops} (${stats.approved} Approved)`,
                            `Total Orders: ${stats.totalOrders}`,
                            `Subscription Revenue: PKR ${stats.subRevenue.toLocaleString()}`,
                          ],
                          shops.map((s) => [s.shopCode, s.shopName, s.city, s.status]),
                          'AlMajeed_Platform_Report',
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      Export Summary PDF
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'requests' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{t('adminRequestsTab')}</h2>
                  <p className="text-xs text-slate-500">
                    Review shop registration applications, inspect shop logo & address, assign package & fee (PKR), or reject.
                  </p>
                </div>
                <span className="text-xs font-mono text-blue-700 dark:text-blue-400">
                  {stats.pendingRequests} Pending Approval
                </span>
              </div>

              {shops.filter((s) => s.status !== 'Approved' && s.status !== 'Suspended').length === 0 ? (
                <p className="text-sm text-slate-500">No pending or onboarding shop registration requests right now.</p>
              ) : (
                <div className="space-y-4">
                  {[...shops]
                    .filter((s) => s.status !== 'Approved' && s.status !== 'Suspended')
                    .sort((a, b) => {
                      const rank = (st: string) =>
                        st === 'Pending Approval'
                          ? 0
                          : st === 'Payment Verification'
                            ? 1
                            : st === 'Awaiting Payment'
                              ? 2
                              : 3;
                      return rank(a.status) - rank(b.status);
                    })
                    .map((shop) => {
                      const draft = getRequestDraft(shop);
                      const isBusy = busyActionId === shop.shopId;
                      return (
                        <div
                          key={shop.shopId}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-start gap-3">
                              {shop.logoUrl ? (
                                <img
                                  src={shop.logoUrl}
                                  alt={shop.shopName}
                                  className="h-14 w-14 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
                                />
                              ) : (
                                <div className="h-14 w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
                                  LOGO
                                </div>
                              )}
                              <div>
                                <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                                  {shop.shopCode} · {shop.status}
                                </div>
                                <div className="font-bold text-slate-900 dark:text-white text-base">
                                  {shop.shopName}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                  Owner: {shop.ownerName} · Mobile: {shop.mobile} · Gmail: {shop.email}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {shop.address} — {shop.city}, {shop.district}, {shop.province}
                                  {shop.gpsLat && shop.gpsLng ? ` (GPS: ${shop.gpsLat}, ${shop.gpsLng})` : ''}
                                </div>
                                {shop.assignedPlanName && (
                                  <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                                    Current Assignment: {shop.assignedPlanName} · PKR {shop.assignedFeePkr ?? 0}
                                  </div>
                                )}
                              </div>
                            </div>

                            {shop.status === 'Payment Verification' && (
                              <button
                                type="button"
                                onClick={() => setTab('shop_payments')}
                                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Verify Payment Proof
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                            <div>
                              <label className="block font-medium mb-1">{t('assignFeePackageTitle')}</label>
                              <select
                                value={draft.planId}
                                onChange={(e) => {
                                  const nextPlanId = e.target.value;
                                  const matched = plans.find((p) => p.planId === nextPlanId);
                                  setRequestFormByShop((prev) => ({
                                    ...prev,
                                    [shop.shopId]: {
                                      ...draft,
                                      planId: nextPlanId,
                                      feePkr: matched ? String(matched.monthlyPricePkr) : draft.feePkr,
                                    },
                                  }));
                                }}
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                              >
                                {plans.length === 0 ? (
                                  <option value="starter">Starter Print Shop (PKR 1,500)</option>
                                ) : (
                                  plans.map((p) => (
                                    <option key={p.planId} value={p.planId}>
                                      {p.name} (PKR {p.monthlyPricePkr}/mo)
                                    </option>
                                  ))
                                )}
                              </select>
                            </div>
                            <div>
                              <label className="block font-medium mb-1">{t('customFeePkrLabel')}</label>
                              <input
                                type="number"
                                min={1}
                                value={draft.feePkr}
                                onChange={(e) =>
                                  setRequestFormByShop((prev) => ({
                                    ...prev,
                                    [shop.shopId]: {...draft, feePkr: e.target.value},
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="block font-medium mb-1">{t('adminNoteLabel')}</label>
                              <input
                                type="text"
                                value={draft.note}
                                onChange={(e) =>
                                  setRequestFormByShop((prev) => ({
                                    ...prev,
                                    [shop.shopId]: {...draft, note: e.target.value},
                                  }))
                                }
                                placeholder="Optional instructions or rejection reason"
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAssignFeeAndMoveToPayment(shop)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t('approveRequestAssignBtn')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRejectShopRequest(shop)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{t('rejectRequestBtn')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {tab === 'shop_payments' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{t('adminShopPaymentsTab')}</h2>
                  <p className="text-xs text-slate-500">
                    Manually verify shop owner JazzCash, Easypaisa, and Bank Transfer screenshots before activating shop accounts and issuing QR codes.
                  </p>
                </div>
                <span className="text-xs font-mono text-blue-700 dark:text-blue-400">
                  {stats.pendingShopPayments} Pending Verification
                </span>
              </div>

              {shopPayments.length === 0 ? (
                <p className="text-sm text-slate-500">No shop activation payment proofs submitted yet.</p>
              ) : (
                <div className="space-y-4">
                  {[...shopPayments]
                    .sort((a, b) => {
                      if (a.status === 'Pending Verification' && b.status !== 'Pending Verification') return -1;
                      if (a.status !== 'Pending Verification' && b.status === 'Pending Verification') return 1;
                      return b.shopPaymentId > a.shopPaymentId ? 1 : -1;
                    })
                    .map((sp) => {
                      const shopMatch = shops.find((s) => s.shopId === sp.shopId);
                      const isBusy = busyActionId === sp.shopPaymentId;
                      const screenshotUrl = `/api/files/${encodeURIComponent(
                        sp.screenshotFileId,
                      )}?token=${encodeURIComponent(sp.screenshotToken)}&shopId=${encodeURIComponent(
                        sp.shopId,
                      )}&mode=inline`;

                      return (
                        <div
                          key={sp.shopPaymentId}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                                {sp.shopCode} · {sp.status}
                              </div>
                              <div className="font-bold text-slate-900 dark:text-white text-base">
                                {sp.shopName}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 space-y-0.5">
                                <div>
                                  Package: <strong>{sp.planName}</strong> · Paid:{' '}
                                  <strong className="font-mono">PKR {sp.amountPkr.toLocaleString()}</strong>
                                  {shopMatch?.assignedFeePkr !== undefined && (
                                    <span className="text-slate-500">
                                      {' '}
                                      (Assigned Fee: PKR {shopMatch.assignedFeePkr.toLocaleString()})
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono">
                                  Method: {sp.method.toUpperCase()} · Tx ID: {sp.transactionId} · Date: {sp.paymentDate}
                                </div>
                              </div>
                              {sp.adminNote && sp.status !== 'Pending Verification' && (
                                <div className="text-xs text-slate-500 mt-1">Note: {sp.adminNote}</div>
                              )}
                            </div>

                            <a
                              href={screenshotUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-800 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>{t('viewScreenshotBtn')}</span>
                            </a>
                          </div>

                          {sp.status === 'Pending Verification' && (
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                              <input
                                type="text"
                                value={paymentNoteById[sp.shopPaymentId] || ''}
                                onChange={(e) =>
                                  setPaymentNoteById((prev) => ({
                                    ...prev,
                                    [sp.shopPaymentId]: e.target.value,
                                  }))
                                }
                                placeholder={t('adminNoteLabel')}
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleApproveShopPaymentAndActivate(sp)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>{t('approvePaymentActivateBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRejectShopPayment(sp)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>{t('rejectPaymentBtn')}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {tab === 'shops' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">All Registered Shops ({shops.length})</h2>
              {shops.length === 0 ? (
                <p className="text-sm text-slate-500">No printing shops registered yet.</p>
              ) : (
                <div className="space-y-3">
                  {shops.map((shop) => (
                    <div key={shop.shopId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        {shop.logoUrl && (
                          <img
                            src={shop.logoUrl}
                            alt={shop.shopName}
                            className="h-11 w-11 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
                          />
                        )}
                        <div>
                          <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                            {shop.shopCode} · {shop.status}
                            {shop.assignedPlanName ? ` · ${shop.assignedPlanName} (PKR ${shop.assignedFeePkr ?? 0})` : ''}
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white">{shop.shopName}</div>
                          <div className="text-xs text-slate-500">
                            Owner: {shop.ownerName} · {shop.mobile} · {shop.city}, {shop.district}, {shop.province}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {shop.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => handleSetShopStatus(shop, 'Suspended')}
                            className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                          >
                            Suspend
                          </button>
                        )}
                        {shop.status === 'Suspended' && shop.shopCode.startsWith('ASP-') && (
                          <button
                            type="button"
                            onClick={() => handleSetShopStatus(shop, 'Approved')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Re-activate
                          </button>
                        )}
                        {shop.status === 'Pending Approval' && (
                          <button
                            type="button"
                            onClick={() => setTab('requests')}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Review & Assign Fee
                          </button>
                        )}
                        {(shop.status === 'Awaiting Payment' || shop.status === 'Payment Verification') && (
                          <button
                            type="button"
                            onClick={() => setTab('shop_payments')}
                            className="rounded-lg border border-blue-300 dark:border-blue-800 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer"
                          >
                            View Shop Payments
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Registered Users & Customers ({users.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <tr>
                      <th className="py-2">Name</th>
                      <th className="py-2">Email</th>
                      <th className="py-2">Role</th>
                      <th className="py-2">Shop ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {users.map((u) => (
                      <tr key={u.uid} className="h-10">
                        <td className="font-medium">{u.displayName}</td>
                        <td>{u.email}</td>
                        <td className="font-mono">{u.role}</td>
                        <td className="font-mono">{u.shopId || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'staff' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">All Shop Staff ({staff.length})</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {staff.map((s) => (
                  <div key={s.staffId} className="py-2.5 flex justify-between">
                    <span>{s.name} ({s.email}) — {s.roleTitle}</span>
                    <span className="font-mono text-xs">{s.shopId} · {s.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'orders' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">All Platform Orders ({orders.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <tr>
                      <th className="py-2">Order #</th>
                      <th className="py-2">Shop</th>
                      <th className="py-2">Customer</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {orders.map((o) => (
                      <tr key={o.orderId} className="h-10">
                        <td className="font-mono">{o.orderNumber}</td>
                        <td>{o.shopName}</td>
                        <td>{o.customerName}</td>
                        <td>{o.orderStatus}</td>
                        <td className="text-right font-mono tabular-nums">PKR {o.totalAmount.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">All Platform Transactions ({payments.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <tr>
                      <th className="py-2">Order #</th>
                      <th className="py-2">Method</th>
                      <th className="py-2">Tx ID</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {payments.map((p) => (
                      <tr key={p.paymentId} className="h-10">
                        <td className="font-mono">{p.orderNumber}</td>
                        <td className="uppercase">{p.method}</td>
                        <td className="font-mono">{p.transactionId || '—'}</td>
                        <td>{p.status}</td>
                        <td className="text-right font-mono tabular-nums">PKR {p.amount.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'subscriptions' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Shop Subscriptions ({subscriptions.length})</h2>
              <div className="space-y-3">
                {subscriptions.map((sub) => (
                  <div key={sub.subscriptionId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="font-semibold">{sub.planName} ({sub.billingCycle}) — Shop {sub.shopId}</div>
                      <div className="text-xs text-slate-500">PKR {sub.amountPkr} · Expires {sub.expiresAt} · Status: {sub.status}</div>
                    </div>
                    {sub.status !== 'Active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'subscriptions', sub.subscriptionId), {
                            status: 'Active',
                            updatedAt: serverTimestamp(),
                          });
                          await updateDoc(doc(db, 'shops', sub.shopId), {
                            subscriptionPlanId: sub.planId,
                            subscriptionStatus: 'Active',
                            updatedAt: serverTimestamp(),
                          });
                          setBannerMsg('Subscription activated.');
                        }}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Activate Subscription
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'plans' && (
            <div className="space-y-6">
              <form onSubmit={handleSavePlan} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-lg font-bold">Create / Edit Subscription Plan</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block mb-1 font-medium">Plan Name</label>
                    <input
                      type="text"
                      required
                      value={planForm.name || ''}
                      onChange={(e) => setPlanForm({...planForm, name: e.target.value})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Monthly Price (PKR)</label>
                    <input
                      type="number"
                      value={planForm.monthlyPricePkr || 0}
                      onChange={(e) => setPlanForm({...planForm, monthlyPricePkr: Number(e.target.value)})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Annual Price (PKR)</label>
                    <input
                      type="number"
                      value={planForm.annualPricePkr || 0}
                      onChange={(e) => setPlanForm({...planForm, annualPricePkr: Number(e.target.value)})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Max Monthly Orders</label>
                    <input
                      type="number"
                      value={planForm.maxMonthlyOrders || 100}
                      onChange={(e) => setPlanForm({...planForm, maxMonthlyOrders: Number(e.target.value)})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Max Staff</label>
                    <input
                      type="number"
                      value={planForm.maxStaff || 1}
                      onChange={(e) => setPlanForm({...planForm, maxStaff: Number(e.target.value)})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Max Printers</label>
                    <input
                      type="number"
                      value={planForm.maxPrinters || 1}
                      onChange={(e) => setPlanForm({...planForm, maxPrinters: Number(e.target.value)})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                  Save Plan
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-base font-bold mb-3">Configured Plans ({plans.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {plans.map((p) => (
                    <div key={p.planId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                      <div className="font-bold text-sm">{p.name}</div>
                      <div className="font-mono">PKR {p.monthlyPricePkr}/mo · PKR {p.annualPricePkr}/yr</div>
                      <div>Orders: {p.maxMonthlyOrders} · Staff: {p.maxStaff} · Printers: {p.maxPrinters}</div>
                      <button
                        type="button"
                        onClick={() => setPlanForm(p)}
                        className="mt-2 text-blue-700 dark:text-blue-400 font-semibold cursor-pointer"
                      >
                        Edit Plan
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'services' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveCategory} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-lg font-bold">Add Global Printing Service Category</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Category Name (English)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={catNameUr}
                    onChange={(e) => setCatNameUr(e.target.value)}
                    placeholder="Category Name (Urdu)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="Description"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                  Save Category
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-base font-bold mb-3">Global Service Categories ({categories.length})</h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {categories.map((c) => (
                    <div key={c.categoryId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{c.name} {c.nameUr ? `(${c.nameUr})` : ''}</div>
                        <div className="text-xs text-slate-500">{c.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDoc(doc(db, 'service_categories', c.categoryId), {
                            enabled: !c.enabled,
                            updatedAt: serverTimestamp(),
                          })
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs cursor-pointer"
                      >
                        {c.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'complaints' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Customer & Shop Complaints ({complaints.length})</h2>
              {complaints.length === 0 ? (
                <p className="text-sm text-slate-500">No complaints submitted.</p>
              ) : (
                <div className="space-y-3">
                  {complaints.map((c) => (
                    <div key={c.complaintId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-sm space-y-2">
                      <div className="flex justify-between">
                        <strong>{c.subject}</strong>
                        <span className="text-xs font-semibold">{c.status}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{c.message}</p>
                      <div className="text-xs text-slate-500">
                        From: {c.reporterName} ({c.reporterContact}) {c.orderNumber ? `· Order ${c.orderNumber}` : ''}
                      </div>
                      {c.status !== 'Resolved' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc(doc(db, 'complaints', c.complaintId), {
                              status: 'Resolved',
                              updatedAt: serverTimestamp(),
                            })
                          }
                          className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!notifTitle.trim() || !notifBody.trim()) return;
                const notificationId = `notif_${Date.now()}`;
                await setDoc(doc(db, 'notifications', notificationId), {
                  notificationId,
                  targetUid: 'all',
                  targetRole: 'all',
                  title: notifTitle.trim(),
                  body: notifBody.trim(),
                  read: false,
                  createdAt: serverTimestamp(),
                });
                setNotifTitle('');
                setNotifBody('');
                setBannerMsg('Platform-wide broadcast notification sent.');
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <h2 className="text-lg font-bold">Send Platform Notification</h2>
              <input
                type="text"
                required
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Notification Title"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                required
                value={notifBody}
                onChange={(e) => setNotifBody(e.target.value)}
                placeholder="Announcement message for all shops and users..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                Broadcast Notification
              </button>
            </form>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSavePlatformSettings} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="text-lg font-bold">Website, White-Label & Policy Settings</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-medium mb-1">Application Name</label>
                  <input
                    type="text"
                    value={settingsForm.appName}
                    onChange={(e) => setSettingsForm({...settingsForm, appName: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Website Title</label>
                  <input
                    type="text"
                    value={settingsForm.websiteTitle}
                    onChange={(e) => setSettingsForm({...settingsForm, websiteTitle: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={settingsForm.contactPhone}
                    onChange={(e) => setSettingsForm({...settingsForm, contactPhone: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Support Email</label>
                  <input
                    type="email"
                    value={settingsForm.contactEmail}
                    onChange={(e) => setSettingsForm({...settingsForm, contactEmail: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Business Address</label>
                  <input
                    type="text"
                    value={settingsForm.businessAddress}
                    onChange={(e) => setSettingsForm({...settingsForm, businessAddress: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Platform Commission (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settingsForm.commissionPercent}
                    onChange={(e) => setSettingsForm({...settingsForm, commissionPercent: Number(e.target.value)})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">File Retention Window (Hours)</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={settingsForm.fileRetentionHours}
                    onChange={(e) => setSettingsForm({...settingsForm, fileRetentionHours: Number(e.target.value)})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Promotional Banner Text</label>
                  <input
                    type="text"
                    value={settingsForm.bannerText}
                    onChange={(e) => setSettingsForm({...settingsForm, bannerText: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-6 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.bannerActive}
                    onChange={(e) => setSettingsForm({...settingsForm, bannerActive: e.target.checked})}
                  />
                  <span>Show Promotional Banner</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-red-600 dark:text-red-400">
                  <input
                    type="checkbox"
                    checked={settingsForm.maintenanceMode}
                    onChange={(e) => setSettingsForm({...settingsForm, maintenanceMode: e.target.checked})}
                  />
                  <span>Enable Maintenance Mode</span>
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Terms and Conditions</label>
                <textarea
                  rows={3}
                  value={settingsForm.termsText}
                  onChange={(e) => setSettingsForm({...settingsForm, termsText: e.target.value})}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Privacy Policy</label>
                <textarea
                  rows={3}
                  value={settingsForm.privacyText}
                  onChange={(e) => setSettingsForm({...settingsForm, privacyText: e.target.value})}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Platform Receiving Accounts (For Shop Registration Payments)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-medium mb-1">JazzCash Number</label>
                    <input
                      type="text"
                      value={settingsForm.platformJazzcashNumber || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformJazzcashNumber: e.target.value})
                      }
                      placeholder="0300-XXXXXXX"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">JazzCash Account Title</label>
                    <input
                      type="text"
                      value={settingsForm.platformJazzcashTitle || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformJazzcashTitle: e.target.value})
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Easypaisa Number</label>
                    <input
                      type="text"
                      value={settingsForm.platformEasypaisaNumber || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformEasypaisaNumber: e.target.value})
                      }
                      placeholder="0345-XXXXXXX"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Easypaisa Account Title</label>
                    <input
                      type="text"
                      value={settingsForm.platformEasypaisaTitle || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformEasypaisaTitle: e.target.value})
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={settingsForm.platformBankName || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformBankName: e.target.value})
                      }
                      placeholder="Meezan Bank / HBL"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Bank Account / IBAN</label>
                    <input
                      type="text"
                      value={settingsForm.platformBankAccount || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformBankAccount: e.target.value})
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Bank Account Title</label>
                    <input
                      type="text"
                      value={settingsForm.platformBankTitle || ''}
                      onChange={(e) =>
                        setSettingsForm({...settingsForm, platformBankTitle: e.target.value})
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                </div>
              </div>
              <button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer">
                Save Global Settings
              </button>
            </form>
          )}

          {tab === 'security_logs' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Security & Operational Audit Logs ({auditLogs.length})</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {auditLogs.map((l) => (
                  <div key={l.logId} className="py-2.5 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{l.action}</span>
                      <span className="text-slate-500"> · {l.targetType}/{l.targetId}</span>
                      <div className="text-slate-600 dark:text-slate-300">{l.details}</div>
                    </div>
                    <div className="text-slate-500 font-mono">{l.actorEmail || l.actorUid}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'backup_tests' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-lg font-bold">Full Platform Backup & Recovery Export</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Exports all shops, plans, service categories, orders, payments, subscriptions, and audit logs to a portable JSON archive without overwriting live production records.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const snapshot = {
                      exportedAt: new Date().toISOString(),
                      platformSettings,
                      plans,
                      categories,
                      shops,
                      users,
                      staff,
                      orders,
                      payments,
                      subscriptions,
                      complaints,
                      auditLogs,
                    };
                    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {type: 'application/json'});
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `AlMajeed_FullBackup_${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Download Full Platform JSON Backup
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold">System Integration & Security Diagnostics</h2>
                    <p className="text-xs text-slate-500">
                      Runs live verification checks and reports honest PASS / FAIL / UNTESTED status.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={runLiveSystemDiagnostics}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Run Live Tests
                  </button>
                </div>

                {diagResults.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {diagResults.map((r) => (
                      <div key={r.name} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{r.name}</div>
                          <div className="text-slate-500">{r.detail}</div>
                        </div>
                        <span
                          className={`font-mono font-bold ${
                            r.status === 'PASS'
                              ? 'text-emerald-600'
                              : r.status === 'FAIL'
                                ? 'text-red-600'
                                : 'text-amber-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
