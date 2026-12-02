export type UserRole = 'super_admin' | 'shop_owner' | 'shop_staff' | 'customer';

export type LanguageCode = 'en' | 'ur';
export type ThemeMode = 'light' | 'dark';

export type ShopStatus =
  | 'Pending Approval'
  | 'Awaiting Payment'
  | 'Payment Verification'
  | 'Approved'
  | 'Suspended'
  | 'Rejected';
export type OrderStatus =
  | 'Pending'
  | 'Awaiting Payment'
  | 'Payment Verification'
  | 'Accepted'
  | 'Queued'
  | 'Printing'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled';

export type PaymentMethod = 'cash' | 'jazzcash' | 'easypaisa' | 'bank_transfer';
export type PaymentStatus = 'Unpaid' | 'Awaiting Verification' | 'Verified' | 'Rejected' | 'Refunded';

export type ServiceCategoryKey =
  | 'document_printing'
  | 'photocopy'
  | 'cnic_services'
  | 'passport_photo'
  | 'scanning'
  | 'other_services';

export interface PlatformSettings {
  appName: string;
  websiteTitle: string;
  tagline: string;
  logoUrl: string;
  contactPhone: string;
  contactEmail: string;
  businessAddress: string;
  primaryColor: string;
  termsText: string;
  privacyText: string;
  socialFacebook: string;
  socialInstagram: string;
  socialWhatsapp: string;
  maintenanceMode: boolean;
  commissionPercent: number;
  fileRetentionHours: number;
  bannerText: string;
  bannerActive: boolean;
  initialized: boolean;
  platformJazzcashNumber?: string;
  platformJazzcashTitle?: string;
  platformEasypaisaNumber?: string;
  platformEasypaisaTitle?: string;
  platformBankName?: string;
  platformBankAccount?: string;
  platformBankTitle?: string;
  updatedAt?: unknown;
}

export interface SubscriptionPlan {
  planId: string;
  name: string;
  nameUr?: string;
  monthlyPricePkr: number;
  annualPricePkr: number;
  trialDays?: number;
  maxMonthlyOrders: number;
  maxStorageMb?: number;
  maxStaff: number;
  maxPrinters: number;
  features?: string[];
  active: boolean;
  updatedAt?: unknown;
}

export interface ServiceCategory {
  categoryId: string;
  name: string;
  nameUr?: string;
  description?: string;
  enabled: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId?: string;
  phone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopRecord {
  shopId: string;
  shopCode: string;
  ownerUid: string;
  ownerName: string;
  shopName: string;
  mobile: string;
  email: string;
  province: string;
  district: string;
  tehsil?: string;
  city: string;
  area?: string;
  address: string;
  gpsLat?: number;
  gpsLng?: number;
  openingHours?: string;
  logoUrl?: string;
  businessDocNote?: string;
  status: ShopStatus;
  qrToken?: string;
  qrScans?: number;
  qrOrders?: number;
  subscriptionPlanId?: string;
  subscriptionStatus?: 'Trial' | 'Active' | 'Expired' | 'Pending';
  assignedPlanId?: string;
  assignedPlanName?: string;
  assignedFeePkr?: number;
  adminNote?: string;
  jazzcashNumber?: string;
  jazzcashTitle?: string;
  easypaisaNumber?: string;
  easypaisaTitle?: string;
  bankName?: string;
  bankAccount?: string;
  bankTitle?: string;
  agentSecret?: string;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopPaymentRecord {
  shopPaymentId: string;
  shopId: string;
  shopCode: string;
  shopName: string;
  shopOwnerUid: string;
  planId: string;
  planName: string;
  amountPkr: number;
  method: 'jazzcash' | 'easypaisa' | 'bank_transfer';
  transactionId: string;
  paymentDate: string;
  screenshotFileId: string;
  screenshotToken: string;
  status: 'Pending Verification' | 'Verified' | 'Rejected';
  adminNote?: string;
  verifiedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopPublicRecord {
  shopId: string;
  shopCode: string;
  ownerUid: string;
  shopName: string;
  province: string;
  district: string;
  tehsil?: string;
  city: string;
  area?: string;
  address: string;
  gpsLat?: number;
  gpsLng?: number;
  openingHours?: string;
  contactPhone: string;
  logoUrl?: string;
  status: 'Approved' | 'Suspended';
  qrToken?: string;
  availableServices: string[];
  jazzcashNumber?: string;
  jazzcashTitle?: string;
  easypaisaNumber?: string;
  easypaisaTitle?: string;
  bankName?: string;
  bankAccount?: string;
  bankTitle?: string;
  staffUids?: string[];
  updatedAt?: unknown;
}

export interface CustomShopService {
  id: string;
  name: string;
  nameUr?: string;
  pricePkr: number;
  unitLabel: string;
}

export interface ShopPricing {
  shopId: string;
  shopOwnerUid: string;
  a4BwSingle: number;
  a4BwDouble: number;
  a4ColorSingle: number;
  a4ColorDouble: number;
  a3BwSingle: number;
  a3ColorSingle: number;
  legalMultiplier: number;
  letterMultiplier: number;
  photocopyBwRate: number;
  photocopyColorRate: number;
  cnicFrontBackRate: number;
  passportPhotoSheetRate: number;
  scanningPerPageRate: number;
  pdfToolsRate: number;
  minOrderCharge: number;
  taxPercent: number;
  enabledServices: string[];
  customServices?: CustomShopService[];
  updatedAt?: unknown;
}

export interface StaffMember {
  staffId: string;
  shopId: string;
  shopOwnerUid: string;
  staffUid?: string;
  name: string;
  email: string;
  phone?: string;
  roleTitle?: string;
  status: 'Active' | 'Suspended';
  canViewOrders: boolean;
  canAcceptOrders: boolean;
  canPrintOrders: boolean;
  canUpdateStatus: boolean;
  canConfirmCash: boolean;
  canViewSales: boolean;
  canViewReports: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemSpec {
  itemId: string;
  serviceCategory: ServiceCategoryKey;
  customServiceName?: string;
  fileId: string;
  fileToken?: string;
  fileName: string;
  mimeType: string;
  pageCount: number;
  copies: number;
  paperSize: 'A4' | 'A3' | 'Legal' | 'Letter' | 'Custom';
  colorMode: 'bw' | 'color';
  sides: 'single' | 'double';
  orientation: 'portrait' | 'landscape';
  pageRange: string;
  paperQuality: '70g Standard' | '80g Premium' | '100g Glossy' | 'Photo Paper';
  unitRate: number;
  itemTotal: number;
}

export interface OrderRecord {
  orderId: string;
  orderNumber: string;
  trackingKey: string;
  shopId: string;
  shopCode: string;
  shopName: string;
  shopOwnerUid: string;
  staffUids: string[];
  customerUid?: string;
  customerName: string;
  customerMobile: string;
  customerMobileLast4: string;
  source: 'qr' | 'directory' | 'walk_in';
  items: OrderItemSpec[];
  subtotal: number;
  serviceCharges: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  transactionId?: string;
  paymentProofFileId?: string;
  paymentProofToken?: string;
  orderStatus: OrderStatus;
  assignedStaffUid?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTrackingRecord {
  trackingKey: string;
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  shopName: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  amount: number;
  method: PaymentMethod;
  transactionId?: string;
  proofFileId?: string;
  proofToken?: string;
  status: 'Pending' | 'Verified' | 'Rejected' | 'Refunded';
  verifiedByUid?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrinterRecord {
  printerId: string;
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  name: string;
  driverBrand: 'Epson' | 'HP' | 'Canon' | 'Brother' | 'Generic';
  connectionType: 'USB' | 'Network' | 'Windows Spooler';
  isDefault: boolean;
  supportsColor: boolean;
  supportsDuplex: boolean;
  status: 'Online' | 'Offline' | 'Error' | 'Driver Unverified';
  updatedAt?: unknown;
}

export interface PrintJobRecord {
  jobId: string;
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  printerName: string;
  status: 'Queued' | 'Downloading' | 'Printing' | 'Completed' | 'Failed';
  copies: number;
  settingsSummary?: string;
  lastError?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  expenseId: string;
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  category: string;
  title: string;
  amount: number;
  dateStr: string;
  notes?: string;
  createdByUid: string;
  createdAt?: unknown;
}

export interface InvoiceRecord {
  invoiceId: string;
  invoiceNumber: string;
  invoiceType: 'subscription' | 'order';
  shopId: string;
  shopOwnerUid: string;
  staffUids: string[];
  amount: number;
  status: 'Paid' | 'Pending' | 'Void';
  summary?: string;
  createdAt?: unknown;
}

export interface SubscriptionRecord {
  subscriptionId: string;
  shopId: string;
  shopOwnerUid: string;
  planId: string;
  planName: string;
  billingCycle: 'trial' | 'monthly' | 'annual';
  amountPkr: number;
  status: 'Trial' | 'Active' | 'Expired' | 'Pending';
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComplaintRecord {
  complaintId: string;
  shopId?: string;
  orderNumber?: string;
  reporterName: string;
  reporterContact: string;
  subject: string;
  message: string;
  status: 'Open' | 'In Review' | 'Resolved';
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  notificationId: string;
  targetUid: string;
  targetRole: 'super_admin' | 'shop_owner' | 'shop_staff' | 'all';
  shopId?: string;
  title: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLogRecord {
  logId: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt?: unknown;
}
