import React, {useEffect, useRef, useState} from 'react';
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  MapPin,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {usePlatform} from '../context/PlatformContext';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {computeOrderPrice, createDefaultShopPricing} from '../shared/pricing';
import type {
  OrderItemSpec,
  OrderRecord,
  OrderTrackingRecord,
  PaymentMethod,
  ServiceCategoryKey,
  ShopPricing,
  ShopPublicRecord,
} from '../shared/types';
import {
  composeCnicSinglePagePdfFile,
  composePassportPhotoSheetFile,
  convertImagesToSinglePdf,
  detectPdfPageCountClient,
  downloadCustomerReceiptPdf,
  renderPdfFirstPagePreview,
} from '../utils/pdfAndExport';

interface Props {
  shop: ShopPublicRecord | null;
  source: 'qr' | 'directory';
  onBack: () => void;
  initialTab?: 'order' | 'track';
  initialOrderNumber?: string;
}

export const CustomerOrderPortal: React.FC<Props> = ({
  shop,
  source,
  onBack,
  initialTab = 'order',
  initialOrderNumber = '',
}) => {
  const {t, firebaseUser} = usePlatform();
  const [activeTab, setActiveTab] = useState<'order' | 'track'>(initialTab);
  const [pricing, setPricing] = useState<ShopPricing | null>(null);
  const [loadingPricing, setLoadingPricing] = useState(false);

  // Studio / Service state
  const [selectedService, setSelectedService] = useState<ServiceCategoryKey>('document_printing');
  const [customServiceName, setCustomServiceName] = useState('');
  const [items, setItems] = useState<OrderItemSpec[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // CNIC & Passport studio helpers
  const [cnicFront, setCnicFront] = useState<File | null>(null);
  const [cnicBack, setCnicBack] = useState<File | null>(null);
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [passportCount, setPassportCount] = useState<4 | 6 | 8 | 12>(6);
  const [passportBg, setPassportBg] = useState('#FFFFFF');
  const [scanImages, setScanImages] = useState<File[]>([]);

  // Print Settings for newly added items
  const [paperSize, setPaperSize] = useState<'A4' | 'A3' | 'Legal' | 'Letter' | 'Custom'>('A4');
  const [colorMode, setColorMode] = useState<'bw' | 'color'>('bw');
  const [sides, setSides] = useState<'single' | 'double'>('single');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [copies, setCopies] = useState(1);
  const [pageRange, setPageRange] = useState('All');
  const [paperQuality, setPaperQuality] = useState<
    '70g Standard' | '80g Premium' | '100g Glossy' | 'Photo Paper'
  >('70g Standard');

  // Customer & Payment details
  const [customerName, setCustomerName] = useState(firebaseUser?.displayName || '');
  const [customerMobile, setCustomerMobile] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [transactionId, setTransactionId] = useState('');
  const [paymentProofFileId, setPaymentProofFileId] = useState('');
  const [paymentProofToken, setPaymentProofToken] = useState('');
  const [paymentProofName, setPaymentProofName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  // Order Tracker state
  const [trackOrderNum, setTrackOrderNum] = useState(initialOrderNumber);
  const [trackMobileLast4, setTrackMobileLast4] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackedResult, setTrackedResult] = useState<OrderTrackingRecord | null>(null);

  // Load shop pricing & record QR scan if entered via QR
  useEffect(() => {
    if (!shop) return;
    let mounted = true;
    const load = async () => {
      setLoadingPricing(true);
      try {
        const snap = await getDoc(doc(db, 'shop_pricing', shop.shopId));
        if (!mounted) return;
        if (snap.exists()) {
          setPricing(snap.data() as ShopPricing);
        } else {
          setPricing(createDefaultShopPricing(shop.shopId, shop.ownerUid));
        }
      } catch (err) {
        console.warn('Could not load shop_pricing, using shop defaults:', err);
        setPricing(createDefaultShopPricing(shop.shopId, shop.ownerUid));
      } finally {
        if (mounted) setLoadingPricing(false);
      }

      if (source === 'qr') {
        fetch('/api/qr/scan', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({shopCode: shop.shopCode}),
        }).catch(() => {});
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [shop?.shopId, source]);

  const effectivePricing = pricing || (shop ? createDefaultShopPricing(shop.shopId, shop.ownerUid) : null);

  // Recalculate item prices whenever settings or items change
  const calculated = effectivePricing
    ? computeOrderPrice(items, effectivePricing, 0)
    : {items: [], subtotal: 0, serviceCharges: 0, minChargeAdjustment: 0, discountAmount: 0, taxAmount: 0, totalAmount: 0};

  const uploadSingleFileToServer = async (
    file: File,
    overrideService?: ServiceCategoryKey,
  ): Promise<OrderItemSpec | null> => {
    if (!shop) return null;
    setUploadError('');
    setUploading(true);
    setUploadProgress(15);

    try {
      let detectedPages = 1;
      let detectedOrientation: 'portrait' | 'landscape' = orientation;
      if (file.type === 'application/pdf') {
        detectedPages = await detectPdfPageCountClient(file);
        if (pdfCanvasRef.current) {
          const info = await renderPdfFirstPagePreview(file, pdfCanvasRef.current);
          detectedPages = info.numPages;
          detectedOrientation = info.orientation;
          setPreviewUrl(null);
        }
      } else if (file.type.startsWith('image/')) {
        setPreviewUrl(URL.createObjectURL(file));
      }

      setUploadProgress(45);
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      setUploadProgress(75);
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataBase64,
          shopId: shop.shopId,
          clientPageCount: detectedPages,
          orientation: detectedOrientation,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Upload rejected by security validation.');
      }

      setUploadProgress(100);
      const cat = overrideService || selectedService;
      const newItem: OrderItemSpec = {
        itemId: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        serviceCategory: cat,
        ...(cat === 'other_services' && customServiceName.trim()
          ? {customServiceName: customServiceName.trim()}
          : {}),
        fileId: json.fileId,
        fileToken: json.signedToken,
        fileName: json.fileName,
        mimeType: json.mimeType,
        pageCount: json.pageCount || detectedPages,
        copies,
        paperSize,
        colorMode,
        sides,
        orientation: detectedOrientation,
        pageRange,
        paperQuality,
        unitRate: 0,
        itemTotal: 0,
      };
      return newItem;
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
      return null;
    } finally {
      setUploading(false);
    }
  };

  const handleStandardFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const item = await uploadSingleFileToServer(file);
      if (item) {
        setItems((prev) => [...prev, item]);
      }
    }
    e.target.value = '';
  };

  const handleComposeCnic = async () => {
    if (!cnicFront || !cnicBack) {
      setUploadError('Please upload both CNIC front and back photos.');
      return;
    }
    const composedPdf = await composeCnicSinglePagePdfFile(cnicFront, cnicBack);
    const item = await uploadSingleFileToServer(composedPdf, 'cnic_services');
    if (item) {
      setItems((prev) => [...prev, item]);
      setCnicFront(null);
      setCnicBack(null);
    }
  };

  const handleComposePassport = async () => {
    if (!passportFile) {
      setUploadError('Please select a portrait photo first.');
      return;
    }
    const sheetPdf = await composePassportPhotoSheetFile(passportFile, passportCount, passportBg);
    const item = await uploadSingleFileToServer(sheetPdf, 'passport_photo');
    if (item) {
      setItems((prev) => [...prev, item]);
      setPassportFile(null);
    }
  };

  const handleMergeScannedImages = async () => {
    if (scanImages.length === 0) {
      setUploadError('Select at least one scanned image to convert into a PDF.');
      return;
    }
    const mergedPdf = await convertImagesToSinglePdf(scanImages);
    const item = await uploadSingleFileToServer(mergedPdf, 'scanning');
    if (item) {
      setItems((prev) => [...prev, item]);
      setScanImages([]);
    }
  };

  const handleRemoveItem = async (item: OrderItemSpec) => {
    setItems((prev) => prev.filter((x) => x.itemId !== item.itemId));
    if (shop && item.fileId && item.fileToken) {
      fetch(
        `/api/files/${encodeURIComponent(item.fileId)}?token=${encodeURIComponent(item.fileToken)}&shopId=${encodeURIComponent(shop.shopId)}`,
        {method: 'DELETE'},
      ).catch(() => {});
    }
  };

  const handlePaymentProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !shop) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await fetch('/api/files/upload', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'image/png',
            dataBase64: String(reader.result || ''),
            shopId: shop.shopId,
          }),
        });
        const json = await res.json();
        if (res.ok) {
          setPaymentProofFileId(json.fileId);
          setPaymentProofToken(json.signedToken || '');
          setPaymentProofName(file.name);
        } else {
          setSubmitError(json.error || 'Payment screenshot upload failed.');
        }
      } catch {
        setSubmitError('Network error uploading payment screenshot.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !effectivePricing) return;
    setSubmitError('');

    const cleanName = customerName.trim();
    const digitsOnly = customerMobile.replace(/\D/g, '');
    if (cleanName.length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (digitsOnly.length < 10) {
      setSubmitError('Please enter a valid Pakistan mobile number (e.g. 03001234567).');
      return;
    }
    if (items.length === 0) {
      setSubmitError('Please upload at least one document or photo before submitting.');
      return;
    }
    if (paymentMethod !== 'cash' && !transactionId.trim()) {
      setSubmitError('Please enter your JazzCash / Easypaisa / Bank Transaction ID.');
      return;
    }

    setSubmitting(true);
    try {
      // Server-side authoritative price calculation check (with static-host fallback for GitHub Pages)
      let verifiedPrice = computeOrderPrice(items, effectivePricing, 0);
      try {
        const priceRes = await fetch('/api/pricing/calculate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({items, pricing: effectivePricing, discountAmount: 0}),
        });
        const contentType = priceRes.headers.get('content-type') || '';
        if (priceRes.ok && contentType.includes('application/json')) {
          verifiedPrice = await priceRes.json();
        }
      } catch {
        // Static deployment (GitHub Pages) uses client-side pricing engine directly
      }

      const finalItems: OrderItemSpec[] = items.map((item) => {
        const matched = verifiedPrice.items.find((x: {itemId: string}) => x.itemId === item.itemId);
        const cleanItem: OrderItemSpec = {
          itemId: item.itemId,
          serviceCategory: item.serviceCategory,
          fileId: item.fileId,
          fileToken: item.fileToken || '',
          fileName: item.fileName,
          mimeType: item.mimeType,
          pageCount: item.pageCount,
          copies: item.copies,
          paperSize: item.paperSize,
          colorMode: item.colorMode,
          sides: item.sides,
          orientation: item.orientation,
          pageRange: item.pageRange,
          paperQuality: item.paperQuality,
          unitRate: matched ? matched.unitRate : item.unitRate,
          itemTotal: matched ? matched.itemTotal : item.itemTotal,
        };
        if (item.customServiceName) {
          cleanItem.customServiceName = item.customServiceName;
        }
        return cleanItem;
      });

      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const rand4 = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `ORD-${shop.shopCode.replace(/[^A-Z0-9]/g, '')}-${rand4}`;
      const mobileLast4 = digitsOnly.slice(-4);
      const trackingKey = `${orderNumber}_${mobileLast4}`;

      const orderStatus = paymentMethod === 'cash' ? 'Pending' : 'Payment Verification';
      const paymentStatus = paymentMethod === 'cash' ? 'Unpaid' : 'Awaiting Verification';
      const shopStaffUids = shop.staffUids || [];

      const orderPayload: OrderRecord = {
        orderId,
        orderNumber,
        trackingKey,
        shopId: shop.shopId,
        shopCode: shop.shopCode,
        shopName: shop.shopName,
        shopOwnerUid: shop.ownerUid,
        staffUids: shopStaffUids,
        customerUid: firebaseUser?.uid || '',
        customerName: cleanName,
        customerMobile: customerMobile.trim(),
        customerMobileLast4: mobileLast4,
        source,
        items: finalItems,
        subtotal: verifiedPrice.subtotal,
        serviceCharges: verifiedPrice.serviceCharges + verifiedPrice.minChargeAdjustment,
        discountAmount: verifiedPrice.discountAmount,
        taxAmount: verifiedPrice.taxAmount,
        totalAmount: verifiedPrice.totalAmount,
        paymentMethod,
        paymentStatus,
        transactionId: transactionId.trim(),
        paymentProofFileId,
        paymentProofToken,
        orderStatus,
        notes: notes.trim(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', orderId), {
        ...orderPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'order_tracking', trackingKey), {
        trackingKey,
        orderId,
        orderNumber,
        shopId: shop.shopId,
        shopOwnerUid: shop.ownerUid,
        staffUids: shopStaffUids,
        shopName: shop.shopName,
        orderStatus,
        paymentStatus,
        totalAmount: verifiedPrice.totalAmount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const paymentId = `pay_${Date.now()}`;
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        orderId,
        orderNumber,
        shopId: shop.shopId,
        shopOwnerUid: shop.ownerUid,
        staffUids: shopStaffUids,
        amount: verifiedPrice.totalAmount,
        method: paymentMethod,
        transactionId: transactionId.trim(),
        proofFileId: paymentProofFileId,
        proofToken: paymentProofToken,
        status: 'Pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifId = `notif_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: shop.ownerUid,
        targetRole: 'shop_owner',
        shopId: shop.shopId,
        title: `New Print Order ${orderNumber}`,
        body: `${cleanName} submitted ${finalItems.length} document(s) — PKR ${verifiedPrice.totalAmount} (${paymentMethod})`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      // Store local order reference for quick customer receipt history
      const savedHistory = JSON.parse(localStorage.getItem('amsp_customer_orders') || '[]') as Array<{
        orderNumber: string;
        mobileLast4: string;
        shopName: string;
        totalAmount: number;
      }>;
      savedHistory.unshift({
        orderNumber,
        mobileLast4,
        shopName: shop.shopName,
        totalAmount: verifiedPrice.totalAmount,
      });
      localStorage.setItem('amsp_customer_orders', JSON.stringify(savedHistory.slice(0, 15)));

      setConfirmedOrder(orderPayload);
      setTrackOrderNum(orderNumber);
      setTrackMobileLast4(mobileLast4);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'orders');
      }
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedResult(null);
    const num = trackOrderNum.trim().toUpperCase();
    const last4 = trackMobileLast4.replace(/\D/g, '').slice(-4);
    if (!num || last4.length !== 4) {
      setTrackError('Enter both your Order Number and the last 4 digits of your mobile number.');
      return;
    }
    setTrackLoading(true);
    try {
      const key = `${num}_${last4}`;
      const snap = await getDoc(doc(db, 'order_tracking', key));
      if (!snap.exists()) {
        setTrackError('No matching order found. Verify your Order Number and mobile digits.');
      } else {
        setTrackedResult(snap.data() as OrderTrackingRecord);
      }
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to fetch order status.');
    } finally {
      setTrackLoading(false);
    }
  };

  const localHistory = JSON.parse(localStorage.getItem('amsp_customer_orders') || '[]') as Array<{
    orderNumber: string;
    mobileLast4: string;
    shopName: string;
    totalAmount: number;
  }>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Shops</span>
        </button>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {shop && (
            <button
              type="button"
              onClick={() => setActiveTab('order')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'order'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Print Order Studio
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('track')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'track'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t('trackOrderTitle')}
          </button>
        </div>
      </div>

      {shop && shop.status !== 'Approved' ? (
        <div className="mx-auto max-w-xl rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-6 text-center space-y-2">
          <h2 className="text-lg font-bold text-amber-900 dark:text-amber-200">
            {shop.shopName} — Inactive / Unapproved
          </h2>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            This printing shop is not approved or is currently suspended, so QR ordering is disabled.
          </p>
        </div>
      ) : activeTab === 'track' || !shop ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t('trackOrderTitle')}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Private status verification requires your Order Number and the last 4 digits of the mobile number used at checkout.
            </p>

            <form onSubmit={handleTrackOrder} className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('orderNumberLabel')}
                </label>
                <input
                  type="text"
                  value={trackOrderNum}
                  onChange={(e) => setTrackOrderNum(e.target.value)}
                  placeholder="ORD-ASP000001-1042"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('mobileLast4Label')}
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={trackMobileLast4}
                  onChange={(e) => setTrackMobileLast4(e.target.value)}
                  placeholder="4567"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                  <span>{trackLoading ? 'Checking...' : t('trackNow')}</span>
                </button>
              </div>
            </form>

            {trackError && (
              <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-700 dark:text-red-300">
                {trackError}
              </div>
            )}

            {trackedResult && (
              <div className="mt-6 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {trackedResult.orderNumber}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      {trackedResult.shopName}
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      PKR {trackedResult.totalAmount.toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 text-sm">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Order Status: </span>
                    <strong className="text-slate-900 dark:text-white">{trackedResult.orderStatus}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Payment Status: </span>
                    <strong className="text-slate-900 dark:text-white">{trackedResult.paymentStatus}</strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Recent Device Orders</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Quick lookup from orders placed on this browser.
            </p>
            {localHistory.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No orders placed from this device yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {localHistory.map((h) => (
                  <button
                    key={h.orderNumber}
                    type="button"
                    onClick={() => {
                      setTrackOrderNum(h.orderNumber);
                      setTrackMobileLast4(h.mobileLast4);
                    }}
                    className="w-full py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-2 transition cursor-pointer"
                  >
                    <div className="flex justify-between text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                      <span>{h.orderNumber}</span>
                      <span>PKR {h.totalAmount}</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{h.shopName}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : confirmedOrder ? (
        <div className="mx-auto max-w-2xl rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-8">
          <div className="flex items-center gap-3 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-7 w-7 shrink-0" />
            <div>
              <h2 className="text-xl font-bold">{t('orderConfirmed')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Save your Order Number to track printing progress and collect from {confirmedOrder.shopName}.
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Order Number</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white">{confirmedOrder.orderNumber}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total Amount</div>
              <div className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                PKR {confirmedOrder.totalAmount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Order Status</div>
              <div className="font-semibold text-slate-900 dark:text-white">{confirmedOrder.orderStatus}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Payment Status</div>
              <div className="font-semibold text-slate-900 dark:text-white">{confirmedOrder.paymentStatus}</div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => downloadCustomerReceiptPdf(confirmedOrder)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{t('downloadReceipt')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('track')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Search className="h-4 w-4" />
              <span>Track Order Live</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmedOrder(null);
                setItems([]);
                setTransactionId('');
                setPaymentProofFileId('');
                setPaymentProofToken('');
                setPaymentProofName('');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Place Another Order
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 cols: Shop banner, service selector, upload & print settings */}
          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {shop.logoUrl && (
                    <img
                      src={shop.logoUrl}
                      alt={shop.shopName}
                      className="h-14 w-14 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
                    />
                  )}
                  <div>
                    <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                      {shop.shopCode} · {shop.city}, {shop.province}
                    </div>
                    <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                      {shop.shopName}
                    </h1>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span>{shop.address}</span>
                    </p>
                  </div>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 text-right">
                  <div>Phone: {shop.contactPhone}</div>
                  {shop.openingHours && <div>Hours: {shop.openingHours}</div>}
                </div>
              </div>

              {effectivePricing && (
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  <span>A4 B&W: PKR {effectivePricing.a4BwSingle}</span>
                  <span>A4 Color: PKR {effectivePricing.a4ColorSingle}</span>
                  <span>CNIC 2-Side: PKR {effectivePricing.cnicFrontBackRate}</span>
                  <span>Passport Sheet: PKR {effectivePricing.passportPhotoSheetRate}</span>
                  <span>Scan/pg: PKR {effectivePricing.scanningPerPageRate}</span>
                </div>
              )}
            </div>

            {/* Service Tabs */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
                1. Select Printing or Document Service
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ['document_printing', t('docPrinting')],
                    ['photocopy', t('photocopy')],
                    ['cnic_services', t('cnicServices')],
                    ['passport_photo', t('passportPhoto')],
                    ['scanning', t('scanning')],
                    ['other_services', t('otherServices')],
                  ] as Array<[ServiceCategoryKey, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedService(key)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      selectedService === key
                        ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Print Settings */}
              <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('paperSize')}
                  </label>
                  <select
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as typeof paperSize)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                    <option value="Legal">Legal</option>
                    <option value="Letter">Letter</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('colorMode')}
                  </label>
                  <select
                    value={colorMode}
                    onChange={(e) => setColorMode(e.target.value as 'bw' | 'color')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="bw">{t('blackAndWhite')}</option>
                    <option value="color">{t('colour')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('sides')}
                  </label>
                  <select
                    value={sides}
                    onChange={(e) => setSides(e.target.value as 'single' | 'double')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="single">{t('singleSided')}</option>
                    <option value="double">{t('doubleSided')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('orientation')}
                  </label>
                  <select
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="portrait">{t('portrait')}</option>
                    <option value="landscape">{t('landscape')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('copies')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={copies}
                    onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('paperQuality')}
                  </label>
                  <select
                    value={paperQuality}
                    onChange={(e) => setPaperQuality(e.target.value as typeof paperQuality)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="70g Standard">70g Standard</option>
                    <option value="80g Premium">80g Premium (+2 PKR)</option>
                    <option value="100g Glossy">100g Glossy (+10 PKR)</option>
                    <option value="Photo Paper">Photo Paper (+25 PKR)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('pageRange')}
                  </label>
                  <input
                    type="text"
                    value={pageRange}
                    onChange={(e) => setPageRange(e.target.value)}
                    placeholder="All or 1-5"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {selectedService === 'other_services' && effectivePricing?.customServices && effectivePricing.customServices.length > 0 && (
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Shop Custom Service
                    </label>
                    <select
                      value={customServiceName}
                      onChange={(e) => setCustomServiceName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="">Standard PDF / Binding Tool</option>
                      {effectivePricing.customServices.map((cs) => (
                        <option key={cs.id} value={cs.name}>
                          {cs.name} (PKR {cs.pricePkr} / {cs.unitLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Service-Specific Upload & Studio Tools */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
                2. {t('uploadDocuments')}
              </h2>

              {selectedService === 'cnic_services' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Upload front and back CNIC photos — the studio automatically composes both sides onto a single A4 print-ready PDF page.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <ImageIcon className="h-5 w-5 text-blue-600 mb-1" />
                      <span className="font-medium">{cnicFront ? cnicFront.name : 'Select CNIC Front'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setCnicFront(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <ImageIcon className="h-5 w-5 text-blue-600 mb-1" />
                      <span className="font-medium">{cnicBack ? cnicBack.name : 'Select CNIC Back'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setCnicBack(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={handleComposeCnic}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Generate Single-Page CNIC PDF & Add to Order
                  </button>
                </div>
              ) : selectedService === 'passport_photo' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Automatically crop to 35×45mm passport ratio, choose sheet count & background tone, and add a print-ready sheet.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Upload className="h-4 w-4 text-blue-600" />
                      <span className="truncate">{passportFile ? passportFile.name : 'Choose Portrait'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setPassportFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    <select
                      value={passportCount}
                      onChange={(e) => setPassportCount(Number(e.target.value) as 4 | 6 | 8 | 12)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value={4}>4 Photos on Sheet</option>
                      <option value={6}>6 Photos on Sheet</option>
                      <option value={8}>8 Photos on Sheet</option>
                      <option value={12}>12 Photos on Sheet</option>
                    </select>
                    <select
                      value={passportBg}
                      onChange={(e) => setPassportBg(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="#FFFFFF">White Background</option>
                      <option value="#DCEEFF">Light Blue Background</option>
                      <option value="#1D4ED8">Royal Blue Background</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={handleComposePassport}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Create Passport Photo Sheet & Add
                  </button>
                </div>
              ) : selectedService === 'scanning' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Convert multiple mobile camera photos or scanned pages into one merged multi-page PDF.
                  </p>
                  <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Layers className="h-6 w-6 text-blue-600 mb-1" />
                    <span>
                      {scanImages.length > 0
                        ? `${scanImages.length} image(s) selected`
                        : 'Select 1 or more images (Camera or Gallery)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => setScanImages(Array.from(e.target.files || []))}
                      className="hidden"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={handleMergeScannedImages}
                      className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      Merge Images to PDF & Add
                    </button>
                    <label className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      Or Upload Existing PDF
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={handleStandardFileInput}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-8 text-center hover:border-blue-600 transition cursor-pointer">
                  <Upload className="h-8 w-8 text-blue-700 dark:text-blue-400 mb-2" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Tap to upload PDF, DOC, DOCX, JPG, or PNG (Max 25 MB)
                  </span>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Supports mobile camera, Android gallery, and computer files. Automatic PDF page count detection.
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    multiple
                    onChange={handleStandardFileInput}
                    className="hidden"
                  />
                </label>
              )}

              {uploading && (
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                    <span>Validating & encrypting upload...</span>
                    <span className="font-mono">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all"
                      style={{width: `${uploadProgress}%`}}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                  {uploadError}
                </div>
              )}

              {/* Document Preview Canvas */}
              <div className="mt-4 flex flex-wrap gap-4 items-start">
                <canvas
                  ref={pdfCanvasRef}
                  className="max-w-[220px] rounded-lg border border-slate-200 dark:border-slate-800 empty:hidden"
                />
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Uploaded document preview"
                    className="max-h-48 rounded-lg border border-slate-200 dark:border-slate-800 object-contain"
                  />
                )}
              </div>

              {/* Added Items Queue */}
              {items.length > 0 && (
                <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                    Order Files ({items.length})
                  </h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {items.map((item, idx) => {
                      const calc = calculated.items.find((c) => c.itemId === item.itemId);
                      return (
                        <div key={item.itemId} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-white truncate">
                                {idx + 1}. {item.fileName}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {item.serviceCategory} · {item.pageCount} pg × {item.copies} copies · {item.paperSize} · {item.colorMode.toUpperCase()} · {item.sides}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                              PKR {calc ? calc.itemTotal : 0}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item)}
                              className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                              aria-label="Remove file"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right 4 cols: Price Breakdown, Customer Details & Payment */}
          <div className="lg:col-span-4 space-y-6">
            <form
              onSubmit={handleSubmitOrder}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                3. {t('priceBreakdown')} & Checkout
              </h2>

              {loadingPricing ? (
                <div className="text-xs text-slate-500">Loading shop pricing...</div>
              ) : (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{t('subtotal')}</span>
                    <span className="font-mono tabular-nums font-medium">PKR {calculated.subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{t('serviceCharges')}</span>
                    <span className="font-mono tabular-nums font-medium">PKR {calculated.serviceCharges}</span>
                  </div>
                  {calculated.minChargeAdjustment > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">{t('minChargeAdj')}</span>
                      <span className="font-mono tabular-nums font-medium">PKR {calculated.minChargeAdjustment}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{t('tax')}</span>
                    <span className="font-mono tabular-nums font-medium">PKR {calculated.taxAmount}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-sm font-bold text-slate-900 dark:text-white">
                    <span>{t('totalPayable')}</span>
                    <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      PKR {calculated.totalAmount.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('customerName')} *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Muhammad Ali"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('customerMobile')} *
                </label>
                <input
                  type="tel"
                  required
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('paymentMethod')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['cash', t('cashAtShop')],
                      ['jazzcash', t('jazzcash')],
                      ['easypaisa', t('easypaisa')],
                      ['bank_transfer', t('bankTransfer')],
                    ] as Array<[PaymentMethod, string]>
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold text-left cursor-pointer ${
                        paymentMethod === m
                          ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod !== 'cash' && (
                <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-3 text-xs space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-300">
                    <CreditCard className="h-4 w-4" />
                    <span>Shop Account Details (Manual Verification)</span>
                  </div>
                  {paymentMethod === 'jazzcash' && (
                    <p className="text-slate-700 dark:text-slate-300 font-mono">
                      JazzCash: {shop.jazzcashNumber || 'Not configured by shop'} ({shop.jazzcashTitle || shop.shopName})
                    </p>
                  )}
                  {paymentMethod === 'easypaisa' && (
                    <p className="text-slate-700 dark:text-slate-300 font-mono">
                      Easypaisa: {shop.easypaisaNumber || 'Not configured by shop'} ({shop.easypaisaTitle || shop.shopName})
                    </p>
                  )}
                  {paymentMethod === 'bank_transfer' && (
                    <p className="text-slate-700 dark:text-slate-300 font-mono">
                      Bank: {shop.bankName || 'N/A'} · Acc: {shop.bankAccount || 'Ask Shop'} ({shop.bankTitle || shop.shopName})
                    </p>
                  )}
                  <input
                    type="text"
                    required
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder={t('transactionId')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <label className="flex items-center gap-2 rounded border border-dashed border-blue-300 dark:border-blue-800 px-2.5 py-1.5 text-xs cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span className="truncate">{paymentProofName || t('paymentProof')}</span>
                    <input type="file" accept="image/*" onChange={handlePaymentProofUpload} className="hidden" />
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Special Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Spiral binding, staple top-left, urgent pickup..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              {submitError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>{submitting ? 'Submitting Order...' : t('submitOrder')}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
