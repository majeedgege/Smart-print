export interface PakistanProvinceData {
  name: string;
  nameUr: string;
  districts: Record<
    string,
    {
      tehsils: string[];
      cities: string[];
    }
  >;
}

export const PAKISTAN_GEOGRAPHY: PakistanProvinceData[] = [
  {
    name: 'Punjab',
    nameUr: 'پنجاب',
    districts: {
      Lahore: {
        tehsils: ['Lahore City', 'Model Town', 'Cantt', 'Shalimar', 'Raiwind'],
        cities: ['Lahore'],
      },
      Rawalpindi: {
        tehsils: ['Rawalpindi', 'Taxila', 'Gujar Khan', 'Kahuta', 'Murree'],
        cities: ['Rawalpindi', 'Taxila', 'Gujar Khan', 'Murree'],
      },
      Faisalabad: {
        tehsils: ['Faisalabad City', 'Jaranwala', 'Samundri', 'Chak Jhumra'],
        cities: ['Faisalabad', 'Jaranwala', 'Samundri'],
      },
      Multan: {
        tehsils: ['Multan City', 'Multan Saddar', 'Shujabad', 'Jalalpur Pirwala'],
        cities: ['Multan', 'Shujabad'],
      },
      Gujranwala: {
        tehsils: ['Gujranwala City', 'Wazirabad', 'Kamoke', 'Nowshera Virkan'],
        cities: ['Gujranwala', 'Wazirabad', 'Kamoke'],
      },
      Sialkot: {
        tehsils: ['Sialkot', 'Daska', 'Pasrur', 'Sambrial'],
        cities: ['Sialkot', 'Daska', 'Sambrial'],
      },
      Bahawalpur: {
        tehsils: ['Bahawalpur City', 'Ahmadpur East', 'Hasilpur', 'Yazman'],
        cities: ['Bahawalpur', 'Hasilpur'],
      },
      Sargodha: {
        tehsils: ['Sargodha', 'Bhalwal', 'Shahpur', 'Sillanwali'],
        cities: ['Sargodha', 'Bhalwal'],
      },
    },
  },
  {
    name: 'Sindh',
    nameUr: 'سندھ',
    districts: {
      'Karachi Central': {
        tehsils: ['Gulberg', 'Liaquatabad', 'Nazimabad', 'North Nazimabad'],
        cities: ['Karachi'],
      },
      'Karachi South': {
        tehsils: ['Saddar', 'Clifton', 'Lyari', 'Civil Lines'],
        cities: ['Karachi'],
      },
      'Karachi East': {
        tehsils: ['Gulshan-e-Iqbal', 'Jamshed Quarters', 'Ferozabad'],
        cities: ['Karachi'],
      },
      Hyderabad: {
        tehsils: ['Hyderabad City', 'Latifabad', 'Qasimabad'],
        cities: ['Hyderabad'],
      },
      Sukkur: {
        tehsils: ['Sukkur City', 'Rohri', 'Pano Akil'],
        cities: ['Sukkur', 'Rohri'],
      },
      Larkana: {
        tehsils: ['Larkana', 'Ratodero', 'Dokri'],
        cities: ['Larkana'],
      },
    },
  },
  {
    name: 'Khyber Pakhtunkhwa',
    nameUr: 'خیبر پختونخوا',
    districts: {
      Peshawar: {
        tehsils: ['Peshawar City', 'Hayatabad', 'University Town', 'Chamkani'],
        cities: ['Peshawar'],
      },
      Abbottabad: {
        tehsils: ['Abbottabad', 'Havelian', 'Lora'],
        cities: ['Abbottabad', 'Havelian'],
      },
      Mardan: {
        tehsils: ['Mardan', 'Takht Bhai', 'Katlang'],
        cities: ['Mardan', 'Takht Bhai'],
      },
      Swat: {
        tehsils: ['Mingora', 'Babozai', 'Matta', 'Kabal'],
        cities: ['Mingora', 'Swat'],
      },
    },
  },
  {
    name: 'Islamabad Capital Territory',
    nameUr: 'اسلام آباد',
    districts: {
      Islamabad: {
        tehsils: ['Blue Area', 'G-9 / F-10', 'I-8 / I-10', 'G-11 / F-11', 'Bara Kahu'],
        cities: ['Islamabad'],
      },
    },
  },
  {
    name: 'Balochistan',
    nameUr: 'بلوچستان',
    districts: {
      Quetta: {
        tehsils: ['Quetta City', 'Sariab', 'Jinnah Town'],
        cities: ['Quetta'],
      },
      Gwadar: {
        tehsils: ['Gwadar', 'Pasni', 'Ormara'],
        cities: ['Gwadar', 'Pasni'],
      },
      Khuzdar: {
        tehsils: ['Khuzdar', 'Wadh', 'Zehri'],
        cities: ['Khuzdar'],
      },
    },
  },
  {
    name: 'Azad Jammu & Kashmir',
    nameUr: 'آزاد کشمیر',
    districts: {
      Muzaffarabad: {
        tehsils: ['Muzaffarabad', 'Pattika'],
        cities: ['Muzaffarabad'],
      },
      Mirpur: {
        tehsils: ['Mirpur', 'Dadyal'],
        cities: ['Mirpur'],
      },
    },
  },
  {
    name: 'Gilgit-Baltistan',
    nameUr: 'گلگت بلتستان',
    districts: {
      Gilgit: {
        tehsils: ['Gilgit', 'Danyor'],
        cities: ['Gilgit'],
      },
      Skardu: {
        tehsils: ['Skardu', 'Shigar'],
        cities: ['Skardu'],
      },
    },
  },
];

export const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    planId: 'free_trial',
    name: 'Free Trial',
    nameUr: 'مفت ٹرائل',
    monthlyPricePkr: 0,
    annualPricePkr: 0,
    trialDays: 14,
    maxMonthlyOrders: 150,
    maxStorageMb: 250,
    maxStaff: 1,
    maxPrinters: 1,
    features: ['14-day full trial', 'Permanent Shop QR Code', 'Up to 150 orders/month', '1 Printer connection'],
    active: true,
  },
  {
    planId: 'basic',
    name: 'Basic',
    nameUr: 'بنیادی پلان',
    monthlyPricePkr: 1500,
    annualPricePkr: 15000,
    trialDays: 0,
    maxMonthlyOrders: 600,
    maxStorageMb: 1024,
    maxStaff: 2,
    maxPrinters: 2,
    features: ['Shop QR Poster & PDF', 'Customer portal & receipts', '2 Staff accounts', '2 Printers via Print Agent'],
    active: true,
  },
  {
    planId: 'standard',
    name: 'Standard',
    nameUr: 'اسٹینڈرڈ پلان',
    monthlyPricePkr: 3000,
    annualPricePkr: 30000,
    trialDays: 0,
    maxMonthlyOrders: 2000,
    maxStorageMb: 4096,
    maxStaff: 5,
    maxPrinters: 4,
    features: ['All Document, CNIC & Passport tools', 'Sales & P&L accounting', '5 Staff accounts', '4 Printers'],
    active: true,
  },
  {
    planId: 'business',
    name: 'Business',
    nameUr: 'بزنس پلان',
    monthlyPricePkr: 5500,
    annualPricePkr: 55000,
    trialDays: 0,
    maxMonthlyOrders: 6000,
    maxStorageMb: 10240,
    maxStaff: 12,
    maxPrinters: 8,
    features: ['Excel & PDF financial exports', 'Windows Print Agent auto-queue', '12 Staff accounts', '8 Printers'],
    active: true,
  },
  {
    planId: 'premium',
    name: 'Premium',
    nameUr: 'پریمیم پلان',
    monthlyPricePkr: 9500,
    annualPricePkr: 95000,
    trialDays: 0,
    maxMonthlyOrders: 25000,
    maxStorageMb: 25600,
    maxStaff: 25,
    maxPrinters: 15,
    features: ['High-volume commercial printing', '25 Staff accounts', '15 Printers', 'Priority onboarding support'],
    active: true,
  },
];

export const DEFAULT_SERVICE_CATEGORIES = [
  {
    categoryId: 'document_printing',
    name: 'Document Printing',
    nameUr: 'دستاویز پرنٹنگ',
    description: 'PDF, DOC, DOCX, and image printing across A4, A3, Legal, and Letter sizes.',
    enabled: true,
    sortOrder: 1,
  },
  {
    categoryId: 'photocopy',
    name: 'Photocopy',
    nameUr: 'فوٹو کاپی',
    description: 'Black & white or colour photocopy, single or double-sided.',
    enabled: true,
    sortOrder: 2,
  },
  {
    categoryId: 'cnic_services',
    name: 'CNIC Services',
    nameUr: 'شناختی کارڈ سروسز',
    description: 'Front & back CNIC layout on a single page with customer preview.',
    enabled: true,
    sortOrder: 3,
  },
  {
    categoryId: 'passport_photo',
    name: 'Passport Photo',
    nameUr: 'پاسپورٹ فوٹو',
    description: 'Printable multi-photo sheets with background editing and crop sizing.',
    enabled: true,
    sortOrder: 4,
  },
  {
    categoryId: 'scanning',
    name: 'Scanning & PDF',
    nameUr: 'اسکیننگ اور پی ڈی ایف',
    description: 'Document scanning, image to PDF, multi-page PDF merge & split.',
    enabled: true,
    sortOrder: 5,
  },
  {
    categoryId: 'other_services',
    name: 'Other & Custom Services',
    nameUr: 'دیگر سروسز',
    description: 'PDF compression, binding, lamination, and shop-defined custom printing.',
    enabled: true,
    sortOrder: 6,
  },
];
