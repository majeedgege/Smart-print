import React, {useEffect, useMemo, useState} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Check,
  CreditCard,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Lock,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {usePlatform} from '../context/PlatformContext';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {createDefaultShopPricing} from '../shared/pricing';
import type {
  ExpenseRecord,
  InvoiceRecord,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  PrintJobRecord,
  PrinterRecord,
  ShopPaymentRecord,
  ShopPricing,
  StaffMember,
  SubscriptionRecord,
} from '../shared/types';
import {
  downloadCustomerReceiptPdf,
  downloadInvoicePdf,
  downloadJobTicketPdf,
  downloadShopQrPng,
  downloadShopQrPosterPdf,
  exportFinancialReportPdf,
  exportRowsToExcel,
  generateShopQrPng,
} from '../utils/pdfAndExport';

type ShopTab =
  | 'overview'
  | 'new_orders'
  | 'all_orders'
  | 'customers'
  | 'pricing'
  | 'qr_code'
  | 'staff'
  | 'printers'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'invoices'
  | 'subscription'
  | 'profile';

export const ShopOwnerDashboard: React.FC = () => {
  const {myShop, myStaffRecord, firebaseUser, plans, platformSettings, t} = usePlatform();
  const isStaffMode = Boolean(myStaffRecord && myShop && myShop.ownerUid !== firebaseUser?.uid);

  const canViewOrders = !isStaffMode || Boolean(myStaffRecord?.canViewOrders);
  const canAcceptOrders = !isStaffMode || Boolean(myStaffRecord?.canAcceptOrders);
  const canPrintOrders = !isStaffMode || Boolean(myStaffRecord?.canPrintOrders);
  const canUpdateStatus = !isStaffMode || Boolean(myStaffRecord?.canUpdateStatus);
  const canConfirmCash = !isStaffMode || Boolean(myStaffRecord?.canConfirmCash);
  const canViewSales = !isStaffMode || Boolean(myStaffRecord?.canViewSales);
  const canViewReports = !isStaffMode || Boolean(myStaffRecord?.canViewReports);

  const [tab, setTab] = useState<ShopTab>('overview');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [shopPayments, setShopPayments] = useState<ShopPaymentRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [printers, setPrinters] = useState<PrinterRecord[]>([]);
  const [printJobs, setPrintJobs] = useState<PrintJobRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [pricing, setPricing] = useState<ShopPricing | null>(null);
  const [qrPreview, setQrPreview] = useState('');
  const [qrScansCount, setQrScansCount] = useState(0);
  const [agentLogs, setAgentLogs] = useState<Array<{timestamp: string; level: string; message: string}>>([]);
  const [agentHeartbeat, setAgentHeartbeat] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState('');

  // Shop onboarding / fee payment submission state
  const [feePayMethod, setFeePayMethod] = useState<'jazzcash' | 'easypaisa' | 'bank_transfer'>('jazzcash');
  const [feePayAmount, setFeePayAmount] = useState('');
  const [feePayTxId, setFeePayTxId] = useState('');
  const [feePayDate, setFeePayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [feeScreenshotFileId, setFeeScreenshotFileId] = useState('');
  const [feeScreenshotToken, setFeeScreenshotToken] = useState('');
  const [feeScreenshotName, setFeeScreenshotName] = useState('');
  const [feeUploading, setFeeUploading] = useState(false);
  const [feeSubmitting, setFeeSubmitting] = useState(false);
  const [feeError, setFeeError] = useState('');
  const [profileLogoUploading, setProfileLogoUploading] = useState(false);

  // Forms
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('Print Operator');
  const [newStaffPerms, setNewStaffPerms] = useState({
    canViewOrders: true,
    canAcceptOrders: true,
    canPrintOrders: true,
    canUpdateStatus: true,
    canConfirmCash: false,
    canViewSales: false,
    canViewReports: false,
  });

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Paper & Toner');
  const [expAmount, setExpAmount] = useState('');

  const [agentSecretInput, setAgentSecretInput] = useState('');
  const [profileForm, setProfileForm] = useState({
    shopName: '',
    mobile: '',
    openingHours: '',
    address: '',
    logoUrl: '',
    jazzcashNumber: '',
    jazzcashTitle: '',
    easypaisaNumber: '',
    easypaisaTitle: '',
    bankName: '',
    bankAccount: '',
    bankTitle: '',
  });

  const [customSvcName, setCustomSvcName] = useState('');
  const [customSvcPrice, setCustomSvcPrice] = useState('100');
  const [customSvcUnit, setCustomSvcUnit] = useState('per job');
  const [orderSearch, setOrderSearch] = useState('');

  useEffect(() => {
    if (!myShop) return;
    setProfileForm({
      shopName: myShop.shopName || '',
      mobile: myShop.mobile || '',
      openingHours: myShop.openingHours || '9:00 AM - 9:00 PM',
      address: myShop.address || '',
      logoUrl: myShop.logoUrl || '',
      jazzcashNumber: myShop.jazzcashNumber || '',
      jazzcashTitle: myShop.jazzcashTitle || '',
      easypaisaNumber: myShop.easypaisaNumber || '',
      easypaisaTitle: myShop.easypaisaTitle || '',
      bankName: myShop.bankName || '',
      bankAccount: myShop.bankAccount || '',
      bankTitle: myShop.bankTitle || '',
    });
    if (myShop.assignedFeePkr !== undefined && myShop.assignedFeePkr > 0) {
      setFeePayAmount(String(myShop.assignedFeePkr));
    }
    setAgentSecretInput(myShop.agentSecret || `agent_${myShop.shopId.slice(-8)}`);
  }, [myShop?.shopId, myShop?.assignedFeePkr]);

  useEffect(() => {
    if (!myShop || !firebaseUser) return;
    const shopId = myShop.shopId;

    const u1 = onSnapshot(
      query(collection(db, 'orders'), where('shopId', '==', shopId)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as OrderRecord);
        list.sort((a, b) => (b.orderId > a.orderId ? 1 : -1));
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );

    const u2 = onSnapshot(
      query(collection(db, 'payments'), where('shopId', '==', shopId)),
      (snap) => setPayments(snap.docs.map((d) => d.data() as PaymentRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'payments'),
    );

    const u3 = onSnapshot(
      doc(db, 'shop_pricing', shopId),
      (snap) => {
        if (snap.exists()) setPricing(snap.data() as ShopPricing);
        else setPricing(createDefaultShopPricing(shopId, myShop.ownerUid));
      },
      (err) => handleFirestoreError(err, OperationType.GET, `shop_pricing/${shopId}`),
    );

    const u4 = onSnapshot(
      query(collection(db, 'printers'), where('shopId', '==', shopId)),
      (snap) => setPrinters(snap.docs.map((d) => d.data() as PrinterRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'printers'),
    );

    const u5 = onSnapshot(
      query(collection(db, 'print_jobs'), where('shopId', '==', shopId)),
      (snap) => setPrintJobs(snap.docs.map((d) => d.data() as PrintJobRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'print_jobs'),
    );

    const u6 = onSnapshot(
      query(collection(db, 'expenses'), where('shopId', '==', shopId)),
      (snap) => setExpenses(snap.docs.map((d) => d.data() as ExpenseRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'expenses'),
    );

    const u7 = onSnapshot(
      query(collection(db, 'invoices'), where('shopId', '==', shopId)),
      (snap) => setInvoices(snap.docs.map((d) => d.data() as InvoiceRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices'),
    );

    let u8: (() => void) | undefined;
    let u9: (() => void) | undefined;
    let u10: (() => void) | undefined;
    if (!isStaffMode) {
      u8 = onSnapshot(
        query(collection(db, 'staff'), where('shopId', '==', shopId)),
        (snap) => setStaffList(snap.docs.map((d) => d.data() as StaffMember)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'staff'),
      );
      u9 = onSnapshot(
        query(collection(db, 'subscriptions'), where('shopId', '==', shopId)),
        (snap) => setSubscriptions(snap.docs.map((d) => d.data() as SubscriptionRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'subscriptions'),
      );
      u10 = onSnapshot(
        query(collection(db, 'shop_payments'), where('shopOwnerUid', '==', firebaseUser.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as ShopPaymentRecord)
            .filter((p) => p.shopId === shopId);
          list.sort((a, b) => (b.shopPaymentId > a.shopPaymentId ? 1 : -1));
          setShopPayments(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'shop_payments'),
      );
    }

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u7();
      if (u8) u8();
      if (u9) u9();
      if (u10) u10();
    };
  }, [myShop?.shopId, firebaseUser?.uid, isStaffMode]);

  // Automatically sync active staff UIDs onto shops and shops_public
  useEffect(() => {
    if (!myShop || isStaffMode) return;
    const activeUids = staffList
      .filter((s) => s.status === 'Active' && s.staffUid)
      .map((s) => s.staffUid as string)
      .slice(0, 25);
    const currentUids = myShop.staffUids || [];
    if (JSON.stringify(activeUids) === JSON.stringify(currentUids)) return;

    const batch = writeBatch(db);
    batch.update(doc(db, 'shops', myShop.shopId), {
      staffUids: activeUids,
      updatedAt: serverTimestamp(),
    });
    if (myShop.status === 'Approved') {
      batch.update(doc(db, 'shops_public', myShop.shopId), {
        staffUids: activeUids,
        updatedAt: serverTimestamp(),
      });
    }
    void batch.commit().catch((err) => {
      console.warn('Staff UID sync notice:', err);
    });
  }, [staffList, myShop?.shopId, myShop?.status, isStaffMode]);

  const shopOrderUrl = myShop
    ? `${window.location.origin}${window.location.pathname}?shop=${encodeURIComponent(myShop.shopCode)}`
    : '';

  useEffect(() => {
    if (!myShop || myShop.status !== 'Approved') return;
    void generateShopQrPng(shopOrderUrl).then(setQrPreview);
    fetch(`/api/qr/analytics/${encodeURIComponent(myShop.shopCode)}`)
      .then((r) => r.json())
      .then((d) => setQrScansCount(Number(d.totalScans) || 0))
      .catch(() => {});
  }, [myShop?.shopCode, myShop?.status, shopOrderUrl]);

  // Financials & KPIs
  const metrics = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    let todaySales = 0;
    let todayOrders = 0;
    let monthlyRevenue = 0;
    let cashTotal = 0;
    let onlineTotal = 0;
    let pendingOrders = 0;
    let completedOrders = 0;
    const customerMap = new Map<string, {name: string; mobile: string; orders: number; spent: number}>();

    for (const o of orders) {
      if (['Pending', 'Awaiting Payment', 'Payment Verification', 'Accepted', 'Queued', 'Printing'].includes(o.orderStatus)) {
        pendingOrders++;
      }
      if (o.orderStatus === 'Completed') {
        completedOrders++;
      }
      if (o.orderStatus !== 'Rejected' && o.orderStatus !== 'Cancelled') {
        monthlyRevenue += o.totalAmount || 0;
        if (o.paymentMethod === 'cash') cashTotal += o.totalAmount || 0;
        else onlineTotal += o.totalAmount || 0;
        if (o.orderId.includes(String(new Date().getFullYear())) || true) {
          // Approximate today using orderId timestamp
          const tsMatch = o.orderId.match(/ord_(\d+)/);
          if (tsMatch && new Date(Number(tsMatch[1])).toISOString().slice(0, 10) === todayStr) {
            todayOrders++;
            todaySales += o.totalAmount || 0;
          }
        }
      }
      const prev = customerMap.get(o.customerMobile) || {
        name: o.customerName,
        mobile: o.customerMobile,
        orders: 0,
        spent: 0,
      };
      prev.orders += 1;
      prev.spent += o.totalAmount || 0;
      customerMap.set(o.customerMobile, prev);
    }

    const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    return {
      todayOrders,
      todaySales,
      pendingOrders,
      completedOrders,
      monthlyRevenue,
      cashTotal,
      onlineTotal,
      totalExpenses,
      estimatedProfit: monthlyRevenue - totalExpenses,
      customers: Array.from(customerMap.values()),
    };
  }, [orders, expenses]);

  if (!myShop) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">No Shop Assigned Yet</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Register your printing shop to obtain a Super Admin approval and permanent Shop QR Code.
        </p>
      </div>
    );
  }

  const updateOrderStatus = async (order: OrderRecord, nextStatus: OrderStatus) => {
    if (!canUpdateStatus && !(nextStatus === 'Accepted' && canAcceptOrders)) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.orderId), {
        orderStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'order_tracking', order.trackingKey), {
        orderStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'Queued' && canPrintOrders) {
        const jobId = `job_${Date.now()}`;
        const defaultPrinter = printers.find((p) => p.isDefault)?.name || printers[0]?.name || 'Default Windows Printer';
        const firstItem = order.items[0];
        batch.set(doc(db, 'print_jobs', jobId), {
          jobId,
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          shopId: myShop.shopId,
          shopOwnerUid: myShop.ownerUid,
          staffUids: myShop.staffUids || [],
          printerName: defaultPrinter,
          status: 'Queued',
          copies: firstItem?.copies || 1,
          settingsSummary: firstItem
            ? `${firstItem.paperSize} · ${firstItem.colorMode} · ${firstItem.sides}`
            : 'Standard Print',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (nextStatus === 'Completed') {
        const invId = `inv_${Date.now()}`;
        batch.set(doc(db, 'invoices', invId), {
          invoiceId: invId,
          invoiceNumber: `INV-${order.orderNumber}`,
          invoiceType: 'order',
          shopId: myShop.shopId,
          shopOwnerUid: myShop.ownerUid,
          staffUids: myShop.staffUids || [],
          amount: order.totalAmount,
          status: order.paymentStatus === 'Verified' ? 'Paid' : 'Pending',
          summary: `Print order for ${order.customerName} (${order.items.length} file(s))`,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setStatusBanner(`Order ${order.orderNumber} updated to ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    }
  };

  const verifyPayment = async (order: OrderRecord, decision: 'Verified' | 'Rejected') => {
    if (order.paymentMethod === 'cash' && !canConfirmCash) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.orderId), {
        paymentStatus: decision,
        orderStatus: decision === 'Verified' ? 'Accepted' : order.orderStatus,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'order_tracking', order.trackingKey), {
        paymentStatus: decision,
        orderStatus: decision === 'Verified' ? 'Accepted' : order.orderStatus,
        updatedAt: serverTimestamp(),
      });
      const payMatch = payments.find((p) => p.orderId === order.orderId);
      if (payMatch) {
        batch.update(doc(db, 'payments', payMatch.paymentId), {
          status: decision,
          verifiedByUid: firebaseUser?.uid || '',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setStatusBanner(`Payment for ${order.orderNumber} marked ${decision}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pricing) return;
    try {
      await setDoc(doc(db, 'shop_pricing', myShop.shopId), {
        ...pricing,
        shopId: myShop.shopId,
        shopOwnerUid: myShop.ownerUid,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner('Shop printing rates saved and published to your QR ordering portal.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shop_pricing/${myShop.shopId}`);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim() || !newStaffEmail.trim()) return;
    const staffId = `stf_${Date.now()}`;
    try {
      await setDoc(doc(db, 'staff', staffId), {
        staffId,
        shopId: myShop.shopId,
        shopOwnerUid: myShop.ownerUid,
        staffUid: '',
        name: newStaffName.trim(),
        email: newStaffEmail.trim().toLowerCase(),
        phone: newStaffPhone.trim(),
        roleTitle: newStaffRole,
        status: 'Active',
        ...newStaffPerms,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPhone('');
      setStatusBanner('Staff member added. When they sign in with Google using this email, their workspace links automatically.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staff/${staffId}`);
    }
  };

  const handleSyncPrintAgentBridge = async () => {
    try {
      const queuedForBridge = orders
        .filter((o) => o.orderStatus === 'Queued' && o.items[0]?.fileId)
        .map((o) => ({
          jobId: `job_${o.orderId}`,
          orderId: o.orderId,
          orderNumber: o.orderNumber,
          printerName: printers.find((p) => p.isDefault)?.name || 'Default',
          copies: o.items[0].copies,
          paperSize: o.items[0].paperSize,
          colorMode: o.items[0].colorMode,
          sides: o.items[0].sides,
          fileId: o.items[0].fileId,
          fileToken: o.items[0].fileToken || '',
          fileName: o.items[0].fileName,
          status: 'Queued',
          updatedAt: new Date().toISOString(),
        }));

      const res = await fetch('/api/agent/sync-bridge', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          shopId: myShop.shopId,
          shopCode: myShop.shopCode,
          agentSecret: agentSecretInput,
          jobs: queuedForBridge,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Sync failed');
      setAgentLogs(json.logs || []);
      setAgentHeartbeat(json.lastHeartbeatAt || null);
      if (agentSecretInput !== myShop.agentSecret) {
        await updateDoc(doc(db, 'shops', myShop.shopId), {
          agentSecret: agentSecretInput,
          updatedAt: serverTimestamp(),
        });
      }
      setStatusBanner(`Print Agent bridge synced (${json.queuedJobs} queued job(s)).`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to sync Print Agent.');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const expenseId = `exp_${Date.now()}`;
    try {
      await setDoc(doc(db, 'expenses', expenseId), {
        expenseId,
        shopId: myShop.shopId,
        shopOwnerUid: myShop.ownerUid,
        staffUids: myShop.staffUids || [],
        category: expCategory,
        title: expTitle.trim(),
        amount: amt,
        dateStr: new Date().toISOString().slice(0, 10),
        createdByUid: firebaseUser?.uid || myShop.ownerUid,
        createdAt: serverTimestamp(),
      });
      setExpTitle('');
      setExpAmount('');
      setStatusBanner('Expense recorded.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenses/${expenseId}`);
    }
  };

  const handleFeeScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeeError('');
    setFeeUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read screenshot file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/png',
          dataBase64,
          shopId: myShop.shopId,
          retentionHours: 720,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Screenshot upload failed.');
      setFeeScreenshotFileId(json.fileId);
      setFeeScreenshotToken(json.signedToken || '');
      setFeeScreenshotName(file.name);
    } catch (err) {
      setFeeError(err instanceof Error ? err.message : 'Screenshot upload failed.');
    } finally {
      setFeeUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitShopFeePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFeeError('');
    const amt = Number(feePayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeeError('Please enter a valid payment amount in PKR.');
      return;
    }
    if (feePayTxId.trim().length < 3) {
      setFeeError('Please enter a valid Transaction ID.');
      return;
    }
    if (!feePayDate) {
      setFeeError('Please select the payment date.');
      return;
    }
    if (!feeScreenshotFileId || !feeScreenshotToken) {
      setFeeError('Payment screenshot upload is required for manual Admin verification.');
      return;
    }

    setFeeSubmitting(true);
    try {
      const shopPaymentId = `spay_${Date.now()}`;
      const batch = writeBatch(db);
      batch.set(doc(db, 'shop_payments', shopPaymentId), {
        shopPaymentId,
        shopId: myShop.shopId,
        shopCode: myShop.shopCode,
        shopName: myShop.shopName,
        shopOwnerUid: myShop.ownerUid,
        planId: myShop.assignedPlanId || myShop.subscriptionPlanId || 'starter',
        planName: myShop.assignedPlanName || 'Starter Plan',
        amountPkr: amt,
        method: feePayMethod,
        transactionId: feePayTxId.trim(),
        paymentDate: feePayDate,
        screenshotFileId: feeScreenshotFileId,
        screenshotToken: feeScreenshotToken,
        status: 'Pending Verification',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (myShop.status === 'Awaiting Payment') {
        batch.update(doc(db, 'shops', myShop.shopId), {
          status: 'Payment Verification',
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = `notif_spay_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: 'super_admin',
        targetRole: 'super_admin',
        shopId: myShop.shopId,
        title: `Shop Payment Proof: ${myShop.shopName}`,
        body: `PKR ${amt} via ${feePayMethod.toUpperCase()} (Tx: ${feePayTxId.trim()}) — Pending Verification.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setFeePayTxId('');
      setFeeScreenshotFileId('');
      setFeeScreenshotToken('');
      setFeeScreenshotName('');
      setStatusBanner(t('shopPaymentVerificationTitle'));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'shop_payments');
    } finally {
      setFeeSubmitting(false);
    }
  };

  const handleProfileLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileLogoUploading(true);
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
        setProfileForm((prev) => ({...prev, logoUrl: json.logoUrl}));
      } else {
        setProfileForm((prev) => ({...prev, logoUrl: dataBase64}));
      }
      setStatusBanner(t('logoUploadedMsg'));
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setProfileLogoUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveShopProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', myShop.shopId), {
        ...profileForm,
        updatedAt: serverTimestamp(),
      });
      if (myShop.status === 'Approved') {
        batch.update(doc(db, 'shops_public', myShop.shopId), {
          shopName: profileForm.shopName,
          contactPhone: profileForm.mobile,
          openingHours: profileForm.openingHours,
          address: profileForm.address,
          logoUrl: profileForm.logoUrl,
          jazzcashNumber: profileForm.jazzcashNumber,
          jazzcashTitle: profileForm.jazzcashTitle,
          easypaisaNumber: profileForm.easypaisaNumber,
          easypaisaTitle: profileForm.easypaisaTitle,
          bankName: profileForm.bankName,
          bankAccount: profileForm.bankAccount,
          bankTitle: profileForm.bankTitle,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setStatusBanner('Shop profile and payment accounts updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${myShop.shopId}`);
    }
  };

  const handleRequestPlanChange = async (planId: string, planName: string, amountPkr: number, cycle: 'monthly' | 'annual') => {
    const subId = `sub_${Date.now()}`;
    const expiry = new Date();
    expiry.setMonth(expiry.getMonth() + (cycle === 'annual' ? 12 : 1));
    try {
      await setDoc(doc(db, 'subscriptions', subId), {
        subscriptionId: subId,
        shopId: myShop.shopId,
        shopOwnerUid: myShop.ownerUid,
        planId,
        planName,
        billingCycle: cycle,
        amountPkr,
        status: amountPkr === 0 ? 'Trial' : 'Pending',
        expiresAt: expiry.toISOString().slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStatusBanner(`Subscription request for ${planName} (${cycle}) submitted.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `subscriptions/${subId}`);
    }
  };

  const navItems: Array<{id: ShopTab; label: string; icon: React.ReactNode; visible: boolean}> = [
    {id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, visible: true},
    {id: 'new_orders', label: `New Orders (${metrics.pendingOrders})`, icon: <ShoppingBag className="h-4 w-4" />, visible: canViewOrders},
    {id: 'all_orders', label: 'All Orders', icon: <ShoppingBag className="h-4 w-4" />, visible: canViewOrders},
    {id: 'customers', label: 'Customers', icon: <Users className="h-4 w-4" />, visible: canViewOrders},
    {id: 'pricing', label: 'Services & Pricing', icon: <Settings className="h-4 w-4" />, visible: !isStaffMode},
    {id: 'qr_code', label: 'Shop QR Code', icon: <QrCode className="h-4 w-4" />, visible: !isStaffMode},
    {id: 'staff', label: 'Staff', icon: <Users className="h-4 w-4" />, visible: !isStaffMode},
    {id: 'printers', label: 'Printers & Agent', icon: <Printer className="h-4 w-4" />, visible: canPrintOrders},
    {id: 'payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" />, visible: canViewSales || canConfirmCash},
    {id: 'expenses', label: 'Expenses', icon: <Wallet className="h-4 w-4" />, visible: !isStaffMode},
    {id: 'reports', label: 'Reports & P&L', icon: <FileSpreadsheet className="h-4 w-4" />, visible: canViewReports},
    {id: 'invoices', label: 'Invoices', icon: <Download className="h-4 w-4" />, visible: canViewSales},
    {id: 'subscription', label: 'Subscription', icon: <KeyRound className="h-4 w-4" />, visible: !isStaffMode},
    {id: 'profile', label: 'Shop Profile', icon: <Settings className="h-4 w-4" />, visible: !isStaffMode},
  ];

  const filteredOrders = orders.filter((o) => {
    const matchesSearch =
      !orderSearch ||
      o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customerName.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customerMobile.includes(orderSearch);
    if (!matchesSearch) return false;
    if (tab === 'new_orders') {
      return ['Pending', 'Awaiting Payment', 'Payment Verification', 'Accepted', 'Queued', 'Printing'].includes(o.orderStatus);
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {myShop.status !== 'Approved' && !isStaffMode && (
        <div className="mb-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-mono font-semibold text-amber-800 dark:text-amber-300">
                STATUS: {myShop.status}
              </div>
              <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                {myShop.status === 'Pending Approval' && t('shopPendingApprovalTitle')}
                {myShop.status === 'Awaiting Payment' && t('shopAwaitingPaymentTitle')}
                {myShop.status === 'Payment Verification' && t('shopPaymentVerificationTitle')}
                {myShop.status === 'Rejected' && t('shopRejectedTitle')}
                {myShop.status === 'Suspended' && `Shop Suspended`}
              </h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                {myShop.status === 'Pending Approval' && t('shopPendingApprovalDesc')}
                {myShop.status === 'Payment Verification' && t('shopPaymentVerificationDesc')}
                {myShop.adminNote ? ` Note: ${myShop.adminNote}` : ''}
              </p>
            </div>
            {myShop.assignedPlanName && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs">
                <div className="text-slate-500">{t('assignedPackageLabel')}: <strong>{myShop.assignedPlanName}</strong></div>
                <div className="font-mono font-bold text-blue-700 dark:text-blue-400">
                  {t('assignedFeeLabel')}: PKR {(myShop.assignedFeePkr ?? 0).toLocaleString()}
                </div>
              </div>
            )}
          </div>

          {myShop.status === 'Awaiting Payment' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-amber-200 dark:border-amber-900 pt-4">
              {/* Platform Receiving Accounts */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 text-xs">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('platformPayAccountsTitle')}</h3>
                <div className="space-y-1.5 font-mono text-slate-700 dark:text-slate-300">
                  <div>
                    <strong>JazzCash:</strong> {platformSettings.platformJazzcashNumber || platformSettings.contactPhone} ({platformSettings.platformJazzcashTitle || platformSettings.appName})
                  </div>
                  <div>
                    <strong>Easypaisa:</strong> {platformSettings.platformEasypaisaNumber || platformSettings.contactPhone} ({platformSettings.platformEasypaisaTitle || platformSettings.appName})
                  </div>
                  <div>
                    <strong>Bank:</strong> {platformSettings.platformBankName || 'Contact Admin'} · {platformSettings.platformBankAccount || '—'} ({platformSettings.platformBankTitle || platformSettings.appName})
                  </div>
                </div>
              </div>

              {/* Payment Proof Form */}
              <form onSubmit={handleSubmitShopFeePayment} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('submitShopPaymentTitle')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">{t('paymentMethod')}</label>
                    <select
                      value={feePayMethod}
                      onChange={(e) => setFeePayMethod(e.target.value as typeof feePayMethod)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
                    >
                      <option value="jazzcash">{t('jazzcash')}</option>
                      <option value="easypaisa">{t('easypaisa')}</option>
                      <option value="bank_transfer">{t('bankTransfer')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">{t('paymentAmountLabel')} *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={feePayAmount}
                      onChange={(e) => setFeePayAmount(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">{t('transactionId')} *</label>
                    <input
                      type="text"
                      required
                      value={feePayTxId}
                      onChange={(e) => setFeePayTxId(e.target.value)}
                      placeholder="TID-123456789"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">{t('paymentDateLabel')} *</label>
                    <input
                      type="date"
                      required
                      value={feePayDate}
                      onChange={(e) => setFeePayDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-blue-400 dark:border-blue-800 px-3 py-2.5 cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-950/30">
                  <Upload className="h-4 w-4 text-blue-700" />
                  <span className="truncate font-medium">
                    {feeUploading ? '...' : feeScreenshotName || t('paymentScreenshotReq')}
                  </span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFeeScreenshotUpload} className="hidden" />
                </label>
                {feeError && <div className="text-red-600 dark:text-red-400">{feeError}</div>}
                <button
                  type="submit"
                  disabled={feeSubmitting || feeUploading}
                  className="w-full rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
                >
                  {feeSubmitting ? '...' : t('submitPaymentProofBtn')}
                </button>
              </form>
            </div>
          )}

          {shopPayments.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs space-y-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200">{t('paymentHistoryTitle')}</div>
              {shopPayments.map((sp) => (
                <div key={sp.shopPaymentId} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                  <div>
                    <span className="font-mono font-semibold uppercase">{sp.method}</span> · PKR {sp.amountPkr.toLocaleString()} · Tx: <span className="font-mono">{sp.transactionId}</span> · {sp.paymentDate}
                    {sp.adminNote ? ` — ${sp.adminNote}` : ''}
                  </div>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{sp.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {statusBanner && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-sm text-blue-900 dark:text-blue-200">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner('')} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <aside className="lg:w-64 shrink-0">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="text-xs font-mono text-blue-700 dark:text-blue-400">{myShop.shopCode}</div>
              <div className="font-bold text-slate-900 dark:text-white truncate">{myShop.shopName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isStaffMode ? `Staff · ${myStaffRecord?.roleTitle || 'Operator'}` : 'Shop Owner Panel'}
              </div>
            </div>

            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
              {navItems
                .filter((i) => i.visible)
                .map((item) => (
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

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 space-y-6">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Today's Orders</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {metrics.todayOrders}
                  </div>
                </div>
                {canViewSales && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-xs text-slate-500">Today's Sales</div>
                    <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      PKR {metrics.todaySales.toLocaleString()}
                    </div>
                  </div>
                )}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Pending / Active Orders</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
                    {metrics.pendingOrders}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Completed Orders</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600">
                    {metrics.completedOrders}
                  </div>
                </div>
                {canViewSales && (
                  <>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="text-xs text-slate-500">Total Revenue</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums">
                        PKR {metrics.monthlyRevenue.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="text-xs text-slate-500">Cash vs Online</div>
                      <div className="mt-1 text-sm font-mono tabular-nums">
                        Cash: {metrics.cashTotal.toLocaleString()} · Online: {metrics.onlineTotal.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="text-xs text-slate-500">Expenses</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums text-red-600">
                        PKR {metrics.totalExpenses.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="text-xs text-slate-500">Estimated Profit</div>
                      <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600">
                        PKR {metrics.estimatedProfit.toLocaleString()}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Printing Queue</div>
                  <div className="mt-1 text-lg font-semibold font-mono">{printJobs.filter((j) => j.status === 'Queued').length} Queued Jobs</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Connected Printers</div>
                  <div className="mt-1 text-lg font-semibold font-mono">{printers.length} Registered</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">Subscription</div>
                  <div className="mt-1 text-lg font-semibold">{myShop.subscriptionPlanId || 'free_trial'} ({myShop.subscriptionStatus || 'Trial'})</div>
                </div>
              </div>
            </>
          )}

          {(tab === 'new_orders' || tab === 'all_orders') && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {tab === 'new_orders' ? 'Active & Pending Orders' : 'All Shop Orders'}
                </h2>
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order #, name, mobile..."
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No orders in this view yet. Share your Shop QR poster with customers to receive orders.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.orderId}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                            {order.orderNumber} · {order.source.toUpperCase()} · {order.orderStatus}
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {order.customerName} ({order.customerMobile})
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            PKR {order.totalAmount.toLocaleString()}
                          </div>
                          <div className="text-xs text-slate-500">
                            {order.paymentMethod.toUpperCase()} — {order.paymentStatus}
                            {order.transactionId ? ` · Tx: ${order.transactionId}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {order.items.map((item) => (
                          <div key={item.itemId} className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded">
                            <span>
                              {item.fileName} — {item.pageCount}pg × {item.copies} ({item.paperSize}, {item.colorMode}, {item.sides}, {item.paperQuality})
                            </span>
                            {item.fileToken && (
                              <a
                                href={`/api/files/${encodeURIComponent(item.fileId)}?token=${encodeURIComponent(item.fileToken)}&shopId=${encodeURIComponent(myShop.shopId)}&mode=download`}
                                className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
                              >
                                Download File
                              </a>
                            )}
                          </div>
                        ))}
                        {order.paymentProofFileId && order.paymentProofToken && (
                          <div className="flex items-center justify-between bg-blue-50/60 dark:bg-blue-950/30 px-3 py-1.5 rounded">
                            <span>Payment Proof Screenshot</span>
                            <a
                              href={`/api/files/${encodeURIComponent(order.paymentProofFileId)}?token=${encodeURIComponent(order.paymentProofToken)}&shopId=${encodeURIComponent(myShop.shopId)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
                            >
                              View Proof
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {order.paymentStatus !== 'Verified' && (order.paymentMethod !== 'cash' || canConfirmCash) && (
                          <button
                            type="button"
                            onClick={() => verifyPayment(order, 'Verified')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Confirm Payment</span>
                          </button>
                        )}
                        {canAcceptOrders && order.orderStatus === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order, 'Accepted')}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                          >
                            Accept Order
                          </button>
                        )}
                        {canPrintOrders && ['Accepted', 'Pending', 'Payment Verification'].includes(order.orderStatus) && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order, 'Queued')}
                            className="rounded-lg bg-slate-900 dark:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Send to Print Queue
                          </button>
                        )}
                        {canUpdateStatus && order.orderStatus === 'Queued' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order, 'Printing')}
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Mark Printing
                          </button>
                        )}
                        {canUpdateStatus && !['Completed', 'Rejected', 'Cancelled'].includes(order.orderStatus) && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order, 'Completed')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        )}
                        {canAcceptOrders && !['Completed', 'Rejected', 'Cancelled'].includes(order.orderStatus) && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order, 'Rejected')}
                            className="rounded-lg border border-red-300 dark:border-red-800 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadJobTicketPdf(order)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          Job Ticket PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadCustomerReceiptPdf(order)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          Receipt PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'customers' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Shop Customers ({metrics.customers.length})</h2>
              {metrics.customers.length === 0 ? (
                <p className="text-sm text-slate-500">Customer records appear automatically once orders are placed at your shop.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <tr>
                        <th className="py-2">Customer Name</th>
                        <th className="py-2">Mobile</th>
                        <th className="py-2 text-right">Orders</th>
                        <th className="py-2 text-right">Total Spend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {metrics.customers.map((c) => (
                        <tr key={c.mobile} className="h-10">
                          <td className="font-medium">{c.name}</td>
                          <td className="font-mono text-xs">{c.mobile}</td>
                          <td className="text-right font-mono tabular-nums">{c.orders}</td>
                          <td className="text-right font-mono tabular-nums">PKR {c.spent.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'pricing' && pricing && (
            <form onSubmit={handleSavePricing} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <h2 className="text-lg font-bold">Shop Printing Rates & Services (PKR)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                {(
                  [
                    ['a4BwSingle', 'A4 B&W Single (PKR)'],
                    ['a4BwDouble', 'A4 B&W Double (PKR)'],
                    ['a4ColorSingle', 'A4 Colour Single (PKR)'],
                    ['a4ColorDouble', 'A4 Colour Double (PKR)'],
                    ['a3BwSingle', 'A3 B&W Single (PKR)'],
                    ['a3ColorSingle', 'A3 Colour Single (PKR)'],
                    ['photocopyBwRate', 'Photocopy B&W (PKR)'],
                    ['photocopyColorRate', 'Photocopy Colour (PKR)'],
                    ['cnicFrontBackRate', 'CNIC Front+Back (PKR)'],
                    ['passportPhotoSheetRate', 'Passport Photo Sheet (PKR)'],
                    ['scanningPerPageRate', 'Scanning Per Page (PKR)'],
                    ['pdfToolsRate', 'PDF / Conversion Tool (PKR)'],
                    ['minOrderCharge', 'Minimum Order Charge (PKR)'],
                    ['taxPercent', 'Shop Tax (%)'],
                  ] as Array<[keyof ShopPricing, string]>
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={Number(pricing[field] ?? 0)}
                      onChange={(e) =>
                        setPricing({...pricing, [field]: Math.max(0, Number(e.target.value) || 0)})
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <h3 className="text-sm font-semibold mb-2">Shop-Defined Custom Services</h3>
                <div className="flex flex-wrap gap-2 mb-3">
                  <input
                    type="text"
                    value={customSvcName}
                    onChange={(e) => setCustomSvcName(e.target.value)}
                    placeholder="Service name (e.g. Spiral Binding)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={customSvcPrice}
                    onChange={(e) => setCustomSvcPrice(e.target.value)}
                    placeholder="PKR"
                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={customSvcUnit}
                    onChange={(e) => setCustomSvcUnit(e.target.value)}
                    placeholder="per book"
                    className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!customSvcName.trim()) return;
                      const next = [
                        ...(pricing.customServices || []),
                        {
                          id: `cs_${Date.now()}`,
                          name: customSvcName.trim(),
                          pricePkr: Number(customSvcPrice) || 50,
                          unitLabel: customSvcUnit || 'per job',
                        },
                      ];
                      setPricing({...pricing, customServices: next});
                      setCustomSvcName('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Service
                  </button>
                </div>
                {pricing.customServices && pricing.customServices.length > 0 && (
                  <div className="space-y-1">
                    {pricing.customServices.map((cs) => (
                      <div key={cs.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded">
                        <span>{cs.name} — PKR {cs.pricePkr} ({cs.unitLabel})</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPricing({
                              ...pricing,
                              customServices: pricing.customServices?.filter((x) => x.id !== cs.id),
                            })
                          }
                          className="text-red-600 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                Save Shop Rates
              </button>
            </form>
          )}

          {tab === 'qr_code' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <h2 className="text-lg font-bold mb-2">Permanent Shop QR Code & Counter Poster</h2>
              {myShop.status !== 'Approved' ? (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-5 flex items-start gap-3 text-sm text-amber-800 dark:text-amber-200">
                  <Lock className="h-5 w-5 shrink-0 mt-0.5" />
                  <span>{t('qrLockedNotice')}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <div className="flex flex-col items-center rounded-xl border border-slate-200 dark:border-slate-800 p-6 bg-slate-50 dark:bg-slate-950">
                    {myShop.logoUrl && (
                      <img
                        src={myShop.logoUrl}
                        alt={myShop.shopName}
                        className="h-14 w-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white mb-3"
                      />
                    )}
                    {qrPreview && (
                      <img src={qrPreview} alt={`QR Code for ${myShop.shopName}`} className="h-56 w-56 rounded-lg bg-white p-2" />
                    )}
                    <div className="mt-3 text-sm font-mono font-bold text-blue-700 dark:text-blue-400">
                      {myShop.shopCode}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 break-all text-center">{shopOrderUrl}</div>
                  </div>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <div className="text-xs text-slate-500">Total QR Scans</div>
                        <div className="text-2xl font-bold font-mono tabular-nums">{qrScansCount}</div>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <div className="text-xs text-slate-500">Orders via QR</div>
                        <div className="text-2xl font-bold font-mono tabular-nums">
                          {orders.filter((o) => o.source === 'qr').length}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      This QR code stays valid permanently even when you update your printing prices or services.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => downloadShopQrPng(shopOrderUrl, myShop.shopCode)}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                      >
                        <Download className="h-4 w-4" /> {t('downloadQrPng')}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadShopQrPosterPdf(myShop, shopOrderUrl)}
                        className="inline-flex items-center gap-2 rounded-lg border border-blue-700 px-4 py-2 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer"
                      >
                        <Download className="h-4 w-4" /> {t('printQrPoster')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'staff' && (
            <div className="space-y-6">
              <form onSubmit={handleAddStaff} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-lg font-bold">Add Shop Staff Account</h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    value={newStaffName}
                    onChange={(e) => setNewStaffName(e.target.value)}
                    placeholder="Staff Name"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    required
                    value={newStaffEmail}
                    onChange={(e) => setNewStaffEmail(e.target.value)}
                    placeholder="Google Email"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="tel"
                    value={newStaffPhone}
                    onChange={(e) => setNewStaffPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value)}
                    placeholder="Role Title"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-xs">
                  {(
                    [
                      ['canViewOrders', 'View Orders'],
                      ['canAcceptOrders', 'Accept Orders'],
                      ['canPrintOrders', 'Print Orders'],
                      ['canUpdateStatus', 'Update Status'],
                      ['canConfirmCash', 'Confirm Cash'],
                      ['canViewSales', 'View Sales'],
                      ['canViewReports', 'View Reports'],
                    ] as Array<[keyof typeof newStaffPerms, string]>
                  ).map(([k, label]) => (
                    <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newStaffPerms[k]}
                        onChange={(e) => setNewStaffPerms({...newStaffPerms, [k]: e.target.checked})}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Add Staff Member
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-base font-bold mb-3">Shop Staff Members ({staffList.length})</h3>
                {staffList.length === 0 ? (
                  <p className="text-sm text-slate-500">No staff added yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {staffList.map((s) => (
                      <div key={s.staffId} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div>
                          <div className="font-semibold">{s.name} — {s.roleTitle} ({s.status})</div>
                          <div className="text-xs text-slate-500">{s.email} · {s.staffUid ? 'Linked Account' : 'Pending Sign-In'}</div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateDoc(doc(db, 'staff', s.staffId), {
                                status: s.status === 'Active' ? 'Suspended' : 'Active',
                                updatedAt: serverTimestamp(),
                              })
                            }
                            className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs cursor-pointer"
                          >
                            {s.status === 'Active' ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteDoc(doc(db, 'staff', s.staffId))}
                            className="rounded border border-red-300 px-2.5 py-1 text-xs text-red-600 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'printers' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">Windows Automatic Print Agent Bridge</h2>
                    <p className="text-xs text-slate-500">
                      Connect the Node.js TypeScript Print Agent (<span className="font-mono">print-agent/</span>) on your Windows shop PC to detect USB/Epson/HP/Canon printers and auto-print queued jobs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSyncPrintAgentBridge}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Sync Queue & Check Agent
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold mb-1">Agent Credentials (.env)</div>
                    <div className="font-mono space-y-1 text-slate-600 dark:text-slate-300 break-all">
                      <div>SMART_PRINT_SERVER_URL={window.location.origin}</div>
                      <div>SHOP_CODE={myShop.shopCode}</div>
                      <div>SHOP_ID={myShop.shopId}</div>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                    <label className="block font-semibold mb-1">AGENT_SECRET (min 8 chars)</label>
                    <input
                      type="text"
                      value={agentSecretInput}
                      onChange={(e) => setAgentSecretInput(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs"
                    />
                    <div className="mt-2 text-slate-500">
                      Last Agent Heartbeat: {agentHeartbeat ? new Date(agentHeartbeat).toLocaleString() : 'Not connected yet'}
                    </div>
                  </div>
                </div>

                {agentLogs.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs font-mono space-y-1 max-h-40 overflow-y-auto bg-slate-950 text-slate-200">
                    {agentLogs.map((l, idx) => (
                      <div key={idx}>
                        [{l.timestamp}] [{l.level}] {l.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-base font-bold mb-3">Print Queue ({printJobs.length})</h3>
                {printJobs.length === 0 ? (
                  <p className="text-sm text-slate-500">No print jobs queued yet. Click "Send to Print Queue" on any accepted order.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {printJobs.map((j) => (
                      <div key={j.jobId} className="py-2.5 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-semibold">{j.orderNumber} · {j.printerName}</div>
                          <div className="text-xs text-slate-500">{j.settingsSummary} · {j.copies} copies</div>
                        </div>
                        <span className="text-xs font-semibold">{j.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Payment Records & Manual Verification ({payments.length})</h2>
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500">No payments recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <tr>
                        <th className="py-2">Order #</th>
                        <th className="py-2">Method</th>
                        <th className="py-2">Tx ID</th>
                        <th className="py-2 text-right">Amount</th>
                        <th className="py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {payments.map((p) => (
                        <tr key={p.paymentId} className="h-10">
                          <td className="font-mono text-xs">{p.orderNumber}</td>
                          <td className="uppercase text-xs">{p.method}</td>
                          <td className="font-mono text-xs">
                            {p.transactionId || '—'}
                            {p.proofFileId && p.proofToken && (
                              <a
                                href={`/api/files/${encodeURIComponent(p.proofFileId)}?token=${encodeURIComponent(p.proofToken)}&shopId=${encodeURIComponent(myShop.shopId)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-2 text-blue-700 dark:text-blue-400 underline"
                              >
                                Proof
                              </a>
                            )}
                          </td>
                          <td className="text-right font-mono tabular-nums">PKR {p.amount.toLocaleString()}</td>
                          <td className="text-right text-xs font-semibold">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'expenses' && (
            <div className="space-y-6">
              <form onSubmit={handleAddExpense} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-lg font-bold">Record Shop Expense</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="Expense description (e.g. 5 Reams A4 80g)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Paper & Toner</option>
                    <option>Electricity & Rent</option>
                    <option>Printer Maintenance</option>
                    <option>Staff Salaries</option>
                    <option>Other</option>
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Save Expense
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-base font-bold mb-3">Expense Ledger ({expenses.length})</h3>
                {expenses.length === 0 ? (
                  <p className="text-sm text-slate-500">No expenses logged yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {expenses.map((ex) => (
                      <div key={ex.expenseId} className="py-2.5 flex items-center justify-between">
                        <div>
                          <div className="font-medium">{ex.title}</div>
                          <div className="text-xs text-slate-500">{ex.category} · {ex.dateStr}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums text-red-600">PKR {ex.amount.toLocaleString()}</span>
                          <button
                            type="button"
                            onClick={() => deleteDoc(doc(db, 'expenses', ex.expenseId))}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'reports' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Financial & Profit/Loss Reports</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportRowsToExcel(
                        orders.map((o) => ({
                          OrderNumber: o.orderNumber,
                          Customer: o.customerName,
                          Mobile: o.customerMobile,
                          Method: o.paymentMethod,
                          PaymentStatus: o.paymentStatus,
                          OrderStatus: o.orderStatus,
                          TotalPKR: o.totalAmount,
                        })),
                        'ShopOrders',
                        `${myShop.shopCode}_Orders_Report`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <FileSpreadsheet className="h-4 w-4" /> Export Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportFinancialReportPdf(
                        `${myShop.shopName} (${myShop.shopCode}) — P&L Report`,
                        [
                          `Gross Revenue: PKR ${metrics.monthlyRevenue.toLocaleString()}`,
                          `Cash Collected: PKR ${metrics.cashTotal.toLocaleString()}`,
                          `Online Payments: PKR ${metrics.onlineTotal.toLocaleString()}`,
                          `Operating Expenses: PKR ${metrics.totalExpenses.toLocaleString()}`,
                          `Estimated Net Profit: PKR ${metrics.estimatedProfit.toLocaleString()}`,
                        ],
                        orders.map((o) => [o.orderNumber, o.customerName, o.paymentMethod, `PKR ${o.totalAmount}`, o.orderStatus]),
                        `${myShop.shopCode}_Financial_Report`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Download className="h-4 w-4" /> Export PDF Report
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                  <div className="text-xs text-slate-500">Gross Revenue</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">PKR {metrics.monthlyRevenue.toLocaleString()}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                  <div className="text-xs text-slate-500">Total Expenses</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1 text-red-600">PKR {metrics.totalExpenses.toLocaleString()}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                  <div className="text-xs text-slate-500">Net Estimated Profit</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1 text-emerald-600">PKR {metrics.estimatedProfit.toLocaleString()}</div>
                </div>
              </div>
            </div>
          )}

          {tab === 'invoices' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-lg font-bold mb-4">Invoices ({invoices.length})</h2>
              {invoices.length === 0 ? (
                <p className="text-sm text-slate-500">Invoices are generated automatically when orders complete or subscriptions renew.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {invoices.map((inv) => (
                    <div key={inv.invoiceId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-mono font-semibold">{inv.invoiceNumber} ({inv.invoiceType})</div>
                        <div className="text-xs text-slate-500">{inv.summary}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums">PKR {inv.amount.toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(inv, myShop.shopName)}
                          className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs font-medium cursor-pointer"
                        >
                          Download PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'subscription' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h2 className="text-lg font-bold mb-2">Subscription Plans</h2>
                <p className="text-xs text-slate-500 mb-4">
                  Current Plan: <strong>{myShop.subscriptionPlanId || 'free_trial'}</strong> ({myShop.subscriptionStatus || 'Trial'})
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {plans.map((p) => (
                    <div key={p.planId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                        <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                          PKR {p.monthlyPricePkr.toLocaleString()} / mo
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {p.maxMonthlyOrders} orders/mo · {p.maxStaff} staff · {p.maxPrinters} printers
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRequestPlanChange(p.planId, p.name, p.monthlyPricePkr, 'monthly')}
                        className="mt-4 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                      >
                        Select {p.name}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {subscriptions.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="text-base font-bold mb-2">Subscription History</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {subscriptions.map((s) => (
                      <div key={s.subscriptionId} className="py-2 flex justify-between">
                        <span>{s.planName} ({s.billingCycle}) — Expires {s.expiresAt}</span>
                        <span className="font-mono font-semibold">PKR {s.amountPkr} · {s.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleSaveShopProfile} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="text-lg font-bold">Shop Profile & Payment Receiving Accounts</h2>
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 flex flex-wrap items-center gap-4 bg-slate-50/70 dark:bg-slate-950">
                {profileForm.logoUrl ? (
                  <img
                    src={profileForm.logoUrl}
                    alt="Shop logo"
                    className="h-16 w-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center">
                    <ImageIcon className="h-6 w-6 text-slate-400" />
                  </div>
                )}
                <div>
                  <div className="text-xs font-semibold">{t('shopLogoLabel')}</div>
                  <label className="mt-2 inline-flex items-center gap-2 rounded-lg border border-blue-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{profileLogoUploading ? '...' : t('uploadLogoBtn')}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleProfileLogoUpload} className="hidden" />
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-medium mb-1">Shop Name</label>
                  <input
                    type="text"
                    value={profileForm.shopName}
                    onChange={(e) => setProfileForm({...profileForm, shopName: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Contact Mobile</label>
                  <input
                    type="text"
                    value={profileForm.mobile}
                    onChange={(e) => setProfileForm({...profileForm, mobile: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Opening Hours</label>
                  <input
                    type="text"
                    value={profileForm.openingHours}
                    onChange={(e) => setProfileForm({...profileForm, openingHours: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Complete Address</label>
                  <input
                    type="text"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({...profileForm, address: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">JazzCash Number</label>
                  <input
                    type="text"
                    value={profileForm.jazzcashNumber}
                    onChange={(e) => setProfileForm({...profileForm, jazzcashNumber: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">JazzCash Account Title</label>
                  <input
                    type="text"
                    value={profileForm.jazzcashTitle}
                    onChange={(e) => setProfileForm({...profileForm, jazzcashTitle: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Easypaisa Number</label>
                  <input
                    type="text"
                    value={profileForm.easypaisaNumber}
                    onChange={(e) => setProfileForm({...profileForm, easypaisaNumber: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Easypaisa Account Title</label>
                  <input
                    type="text"
                    value={profileForm.easypaisaTitle}
                    onChange={(e) => setProfileForm({...profileForm, easypaisaTitle: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={profileForm.bankName}
                    onChange={(e) => setProfileForm({...profileForm, bankName: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bank IBAN / Account Number</label>
                  <input
                    type="text"
                    value={profileForm.bankAccount}
                    onChange={(e) => setProfileForm({...profileForm, bankAccount: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Save Shop Profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify({shop: myShop, orders, expenses, invoices}, null, 2)], {
                      type: 'application/json',
                    });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `${myShop.shopCode}_FullBackup.json`;
                    a.click();
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium cursor-pointer"
                >
                  Export Shop JSON Data
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};
