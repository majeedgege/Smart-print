import React, {createContext, useContext, useEffect, useState} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_SERVICE_CATEGORIES,
  DEFAULT_SUBSCRIPTION_PLANS,
} from '../shared/pakistanData';
import type {
  LanguageCode,
  NotificationRecord,
  PlatformSettings,
  ServiceCategory,
  ShopPublicRecord,
  ShopRecord,
  StaffMember,
  SubscriptionPlan,
  ThemeMode,
  UserProfile,
} from '../shared/types';
import {TRANSLATIONS} from '../i18n/translations';

const DEFAULT_SETTINGS: PlatformSettings = {
  appName: 'Al Majeed Smart Print',
  websiteTitle: 'Al Majeed Smart Print — SCAN • UPLOAD • PAY • PRINT',
  tagline: 'SCAN • UPLOAD • PAY • PRINT',
  logoUrl: './icon.svg',
  contactPhone: '+92 300 0000000',
  contactEmail: 'support@almajeedsmartprint.pk',
  businessAddress: 'Lahore, Punjab, Pakistan',
  primaryColor: '#1D4ED8',
  termsText:
    'All printed documents remain private to the ordering customer and fulfilling shop. Shops must adhere to Pakistan copyright and document privacy laws. Online payments are verified by the fulfilling shop before automated printing begins.',
  privacyText:
    'Uploaded files (PDF, CNIC, Passport Photos) are stored privately using signed access tokens and automatically purged after the configured retention window. Unauthenticated order tracking exposes only status and total without personal contact details.',
  socialFacebook: '',
  socialInstagram: '',
  socialWhatsapp: '',
  maintenanceMode: false,
  commissionPercent: 5,
  fileRetentionHours: 72,
  bannerText: '',
  bannerActive: false,
  initialized: false,
  platformJazzcashNumber: '',
  platformJazzcashTitle: 'Al Majeed Smart Print',
  platformEasypaisaNumber: '',
  platformEasypaisaTitle: 'Al Majeed Smart Print',
  platformBankName: '',
  platformBankAccount: '',
  platformBankTitle: 'Al Majeed Smart Print',
};

interface PlatformContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  isSuperAdmin: boolean;
  myShop: ShopRecord | null;
  myStaffRecord: StaffMember | null;
  platformSettings: PlatformSettings;
  plans: SubscriptionPlan[];
  categories: ServiceCategory[];
  approvedShops: ShopPublicRecord[];
  notifications: NotificationRecord[];
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  t: (key: string) => string;
  signInWithGoogle: () => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadCurrentUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  initializeSuperAdminPlatform: (overrides: Partial<PlatformSettings>) => Promise<void>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [myShop, setMyShop] = useState<ShopRecord | null>(null);
  const [myStaffRecord, setMyStaffRecord] = useState<StaffMember | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [approvedShops, setApprovedShops] = useState<ShopPublicRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const [lang, setLangState] = useState<LanguageCode>(() => {
    return (localStorage.getItem('amsp_lang') as LanguageCode) || 'en';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    return (localStorage.getItem('amsp_theme') as ThemeMode) || 'light';
  });

  const setLang = (next: LanguageCode) => {
    setLangState(next);
    localStorage.setItem('amsp_lang', next);
  };

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    localStorage.setItem('amsp_theme', next);
  };

  useEffect(() => {
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const t = (key: string): string => {
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;
  };

  // Public listeners: platform_settings, plans, service_categories, approved shops
  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'platform_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setPlatformSettings({...DEFAULT_SETTINGS, ...(snap.data() as PlatformSettings)});
        }
      },
      (err) => {
        console.warn('Settings read notice:', err.message);
      },
    );

    const unsubPlans = onSnapshot(
      query(collection(db, 'subscription_plans'), where('active', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SubscriptionPlan);
        list.sort((a, b) => a.monthlyPricePkr - b.monthlyPricePkr);
        setPlans(list);
      },
      (err) => {
        console.warn('Plans read notice:', err.message);
      },
    );

    const unsubCats = onSnapshot(
      query(collection(db, 'service_categories'), where('enabled', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ServiceCategory);
        list.sort((a, b) => a.sortOrder - b.sortOrder);
        setCategories(list);
      },
      (err) => {
        console.warn('Categories read notice:', err.message);
      },
    );

    const unsubShops = onSnapshot(
      query(collection(db, 'shops_public'), where('status', '==', 'Approved')),
      (snap) => {
        setApprovedShops(snap.docs.map((d) => d.data() as ShopPublicRecord));
      },
      (err) => {
        console.warn('Approved shops read notice:', err.message);
      },
    );

    return () => {
      unsubSettings();
      unsubPlans();
      unsubCats();
      unsubShops();
    };
  }, []);

  const syncUserAndRole = async (fbUser: FirebaseUser | null) => {
    if (!fbUser) {
      setUserProfile(null);
      setIsSuperAdmin(false);
      setMyShop(null);
      setMyStaffRecord(null);
      setNotifications([]);
      return;
    }

    const userRef = doc(db, 'users', fbUser.uid);
    let profile: UserProfile | null = null;

    try {
      const snap = await getDoc(userRef);
      const isBootstrapEmail =
        fbUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        fbUser.emailVerified;

      if (!snap.exists()) {
        if (!fbUser.emailVerified && !isBootstrapEmail) {
          setUserProfile(null);
          setIsSuperAdmin(false);
          return;
        }
        const newProfile: UserProfile = {
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
          role: isBootstrapEmail ? 'super_admin' : 'customer',
          shopId: '',
          phone: '',
        };
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        profile = newProfile;
      } else {
        profile = snap.data() as UserProfile;
      }

      // Check admin registry
      let adminFlag = isBootstrapEmail || profile.role === 'super_admin';
      if (!adminFlag) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminSnap.exists()) adminFlag = true;
        } catch {
          // Not an admin
        }
      }
      setIsSuperAdmin(adminFlag);

      // Check if invited as shop staff by email
      if (!adminFlag && fbUser.email) {
        try {
          const staffQ = query(collection(db, 'staff'), where('email', '==', fbUser.email));
          const staffDocs = await getDocs(staffQ);
          if (!staffDocs.empty) {
            const staffDoc = staffDocs.docs[0];
            const staffData = staffDoc.data() as StaffMember;
            if (!staffData.staffUid) {
              await updateDoc(doc(db, 'staff', staffData.staffId), {
                staffUid: fbUser.uid,
                updatedAt: serverTimestamp(),
              });
            }
            setMyStaffRecord({...staffData, staffUid: fbUser.uid});
            if (profile.role === 'customer') {
              await updateDoc(userRef, {
                role: 'shop_staff',
                shopId: staffData.shopId,
                updatedAt: serverTimestamp(),
              });
              profile = {...profile, role: 'shop_staff', shopId: staffData.shopId};
            }
          }
        } catch {
          // Non-staff user
        }
      }

      setUserProfile(profile);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      await syncUserAndRole(fbUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Real-time shop listener for signed-in Shop Owner or Staff
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setMyShop(null);
      return;
    }

    const qOwner = query(collection(db, 'shops'), where('ownerUid', '==', firebaseUser.uid));
    const unsubOwner = onSnapshot(
      qOwner,
      (snap) => {
        if (!snap.empty) {
          setMyShop(snap.docs[0].data() as ShopRecord);
        } else if (myStaffRecord?.shopId) {
          // Fallback handled below
        } else {
          setMyShop(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shops'),
    );

    let unsubStaffShop: (() => void) | undefined;
    if (myStaffRecord?.shopId) {
      unsubStaffShop = onSnapshot(
        doc(db, 'shops', myStaffRecord.shopId),
        (snap) => {
          if (snap.exists()) setMyShop(snap.data() as ShopRecord);
        },
        async () => {
          // Staff member signed in before owner synced staffUids onto shops/{shopId}; fall back to shops_public
          try {
            const pubSnap = await getDoc(doc(db, 'shops_public', myStaffRecord.shopId));
            if (pubSnap.exists()) {
              const pub = pubSnap.data() as ShopPublicRecord;
              setMyShop({
                shopId: pub.shopId,
                shopCode: pub.shopCode,
                ownerUid: pub.ownerUid,
                ownerName: '',
                shopName: pub.shopName,
                mobile: pub.contactPhone,
                email: '',
                province: pub.province,
                district: pub.district,
                tehsil: pub.tehsil,
                city: pub.city,
                area: pub.area,
                address: pub.address,
                openingHours: pub.openingHours,
                status: pub.status,
                staffUids: pub.staffUids || [],
              });
            }
          } catch {
            // Ignore fallback error
          }
        },
      );
    }

    const qNotif = query(
      collection(db, 'notifications'),
      where('targetUid', '==', firebaseUser.uid),
    );
    const unsubNotif = onSnapshot(
      qNotif,
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as NotificationRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
    );

    return () => {
      unsubOwner();
      if (unsubStaffShop) unsubStaffShop();
      unsubNotif();
    };
  }, [authReady, firebaseUser?.uid, myStaffRecord?.shopId]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const registerWithEmail = async (email: string, password: string, displayName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName.trim()) {
      await updateProfile(cred.user, {displayName: displayName.trim()});
    }
    await sendEmailVerification(cred.user);
    setFirebaseUser(cred.user);
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await syncUserAndRole(cred.user);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const reloadCurrentUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    setFirebaseUser({...refreshed} as FirebaseUser);
    await syncUserAndRole(refreshed);
    return Boolean(refreshed.emailVerified);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const refreshProfile = async () => {
    await syncUserAndRole(auth.currentUser);
  };

  const initializeSuperAdminPlatform = async (overrides: Partial<PlatformSettings>) => {
    const user = auth.currentUser;
    if (!user) throw new Error('Must be signed in as Super Admin.');

    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', user.uid), {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || 'Super Admin',
      createdAt: serverTimestamp(),
    });

    const mergedSettings: PlatformSettings = {
      ...DEFAULT_SETTINGS,
      ...overrides,
      initialized: true,
    };
    batch.set(doc(db, 'platform_settings', 'global'), {
      ...mergedSettings,
      updatedAt: serverTimestamp(),
    });

    for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
      batch.set(doc(db, 'subscription_plans', plan.planId), {
        ...plan,
        updatedAt: serverTimestamp(),
      });
    }

    for (const cat of DEFAULT_SERVICE_CATEGORIES) {
      batch.set(doc(db, 'service_categories', cat.categoryId), {
        ...cat,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'audit_logs', `log_init_${Date.now()}`), {
      logId: `log_init_${Date.now()}`,
      actorUid: user.uid,
      actorEmail: user.email || '',
      action: 'PLATFORM_INITIALIZED',
      targetType: 'platform_settings',
      targetId: 'global',
      details: 'First-time Super Admin setup completed with default plans and service categories.',
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setIsSuperAdmin(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_initialization');
    }
  };

  return (
    <PlatformContext.Provider
      value={{
        firebaseUser,
        authReady,
        userProfile,
        isSuperAdmin,
        myShop,
        myStaffRecord,
        platformSettings,
        plans,
        categories,
        approvedShops,
        notifications,
        lang,
        setLang,
        theme,
        setTheme,
        t,
        signInWithGoogle,
        registerWithEmail,
        signInWithEmail,
        resendVerificationEmail,
        reloadCurrentUser,
        signOut,
        refreshProfile,
        initializeSuperAdminPlatform,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used inside PlatformProvider');
  return ctx;
}
