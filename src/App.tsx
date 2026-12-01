/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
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
import { Instagram, Facebook, MessageCircle } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  resolveUserRoleAndClaimInvite,
  testConnection,
} from './firebase';
import { buildWhatsAppUrl } from './data/starterCatalog';
import {
  BODY_FONT_STACKS,
  DEFAULT_CATEGORIES,
  DEFAULT_SITE_CONFIG,
  DISPLAY_FONT_STACKS,
  mergeWithDefaultSiteConfig,
} from './data/defaultSiteConfig';
import {
  AdminTab,
  AppView,
  CartItem,
  MercadoPagoStatus,
  Product,
  SiteConfig,
  SiteMediaConfig,
  SocialReelItem,
  UserRole,
} from './types';
import { parseAndBuildSocialReelEmbed } from './utils/socialReels';
import {
  trackAddToCartEvent,
  trackProductViewOncePerSession,
  trackStorePageViewOnce,
} from './utils/analytics';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { CatalogSection } from './components/CatalogSection';
import { SocialCommunitySection } from './components/SocialCommunitySection';
import { ProductModal } from './components/ProductModal';
import { ProductEditorModal } from './components/ProductEditorModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { OrderLookupModal } from './components/OrderLookupModal';
import { OrdersView } from './components/OrdersView';
import { AdminDashboard } from './components/AdminDashboard';
import {
  EditorSectionTab,
  LiveSiteEditor,
} from './components/LiveSiteEditor';

const CART_STORAGE_KEY = 'skarlata_dya_cart_v1';

function StorefrontApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>('customer');
  const [roleReady, setRoleReady] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('store');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [publishedConfig, setPublishedConfig] =
    useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [draftConfig, setDraftConfig] =
    useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [editMode, setEditMode] = useState(false);
  const [isEditorDrawerOpen, setIsEditorDrawerOpen] = useState(true);
  const [editorTab, setEditorTab] = useState<EditorSectionTab>('texts');
  const [requestedAdminTab, setRequestedAdminTab] = useState<{
    tab: AdminTab;
    nonce: number;
  } | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');

  // Shared Mercado Pago OAuth state (editable by regular Admins only; read-only for Superadmin)
  const [mpStatus, setMpStatus] = useState<MercadoPagoStatus | null>(null);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpFeedback, setMpFeedback] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editingProductModal, setEditingProductModal] = useState<{
    open: boolean;
    product: Product | null;
  }>({ open: false, product: null });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [orderLookupState, setOrderLookupState] = useState<{
    open: boolean;
    initialCode: string;
  }>({ open: false, initialCode: '' });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const canEdit = userRole === 'admin' || userRole === 'superadmin';
  const prevAuthUidRef = useRef<string | null>(null);
  const publishedConfigRef = useRef<SiteConfig>(publishedConfig);
  useEffect(() => {
    publishedConfigRef.current = publishedConfig;
  }, [publishedConfig]);

  // Persist cart locally
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  // Verify Firestore connection and auth + role listener
  useEffect(() => {
    testConnection();
    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      const prevUid = prevAuthUidRef.current;
      const nextUid = currentUser?.uid || null;

      if (prevUid !== nextUid) {
        prevAuthUidRef.current = nextUid;
        setEditMode(false);
        setSelectedProduct(null);
        setEditingProductModal({ open: false, product: null });
        setIsCheckoutOpen(false);
        setOrderLookupState({ open: false, initialCode: '' });
        setSaveFeedback('');
        setMpStatus(null);
        setMpFeedback('');
        if (prevUid !== null && nextUid !== null) {
          setCart([]);
        }
      }

      setUser(currentUser);
      setAuthReady(true);
      setRoleReady(false);
      const role = await resolveUserRoleAndClaimInvite(currentUser);
      setUserRole(role);
      setRoleReady(true);
      if (role === 'customer') {
        setEditMode(false);
      }
    });
    return () => unsubAuth();
  }, []);

  // Track unique storefront visitor sessions (customers & unauthenticated guests)
  useEffect(() => {
    if (!roleReady || userRole !== 'customer' || activeView !== 'store') return;
    trackStorePageViewOnce();
  }, [roleReady, userRole, activeView]);

  const refreshMpStatus = async () => {
    try {
      const headers: Record<string, string> = {};
      if (user) {
        const idToken = await user.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }
      const resp = await fetch('/api/mercadopago/status', { headers });
      if (resp.ok) {
        const data = (await resp.json()) as MercadoPagoStatus;
        setMpStatus(data);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    if (!canEdit) return;
    refreshMpStatus();

    const onMessage = async (ev: MessageEvent) => {
      if (ev.data?.type === 'MP_OAUTH_SUCCESS') {
        if (userRole !== 'admin') {
          setMpFeedback(
            'La cuenta Superadmin no puede modificar la cuenta de cobro de los administradores.'
          );
          return;
        }
        const sellerId = String(ev.data.sellerId || '').slice(0, 60);
        const nickname = String(ev.data.nickname || 'Mercado Pago').slice(0, 120);
        const expiresAt = Number(ev.data.expiresAt) || Date.now() + 86400000;
        const sealedToken =
          typeof ev.data.sealedToken === 'string' ? ev.data.sealedToken : '';

        if (user && sealedToken) {
          try {
            await setDoc(doc(db, 'integrations', 'mercadopago'), {
              sellerId,
              nickname,
              expiresAt,
              sealedToken,
              updatedBy: user.uid,
              updatedAt: serverTimestamp(),
            });
            await setDoc(
              doc(db, 'site_config', 'main'),
              {
                ...publishedConfigRef.current,
                mpConnected: true,
                mpNickname: nickname,
                mpSellerId: sellerId,
                updatedBy: user.uid,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch (err) {
            handleFirestoreError(
              err,
              OperationType.WRITE,
              'integrations/mercadopago'
            );
          }
        }

        setMpFeedback(`Cuenta conectada: ${nickname || sellerId || 'Mercado Pago'}`);
        refreshMpStatus();
      } else if (ev.data?.type === 'MP_OAUTH_ERROR') {
        setMpFeedback(ev.data.error || 'No se pudo completar la autorización.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [canEdit, user, userRole]);

  const handleConnectMercadoPago = async () => {
    if (!user) return;
    if (userRole !== 'admin') {
      setMpFeedback(
        'La cuenta Superadmin no puede modificar ni vincular datos de cobro de los administradores.'
      );
      return;
    }
    setMpLoading(true);
    setMpFeedback('');
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/mercadopago/oauth/url', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setMpFeedback(
          data.error ||
            'Configurá MERCADOPAGO_CLIENT_ID y MERCADOPAGO_CLIENT_SECRET y redeployá.'
        );
        return;
      }
      const popup = window.open(
        data.url,
        'mp_oauth',
        'width=600,height=720'
      );
      if (!popup) {
        setMpFeedback(
          'Tu navegador bloqueó la ventana emergente. Habilitá las ventanas emergentes para conectar Mercado Pago.'
        );
      }
    } catch {
      setMpFeedback('Error al iniciar conexión OAuth con Mercado Pago.');
    } finally {
      setMpLoading(false);
    }
  };

  const handleDisconnectMercadoPago = async () => {
    if (!user) return;
    if (userRole !== 'admin') {
      setMpFeedback(
        'La cuenta Superadmin no puede desvincular ni modificar la cuenta Mercado Pago de los administradores.'
      );
      return;
    }
    setMpLoading(true);
    setMpFeedback('');
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/mercadopago/oauth/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      try {
        await deleteDoc(doc(db, 'integrations', 'mercadopago'));
        await setDoc(
          doc(db, 'site_config', 'main'),
          {
            ...publishedConfigRef.current,
            mpConnected: false,
            mpNickname: '',
            mpSellerId: '',
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // Ignore if doc did not exist yet
      }
      if (resp.ok) {
        setMpFeedback('Cuenta de Mercado Pago desvinculada.');
        await refreshMpStatus();
      }
    } catch {
      setMpFeedback('No se pudo desvincular la cuenta.');
    } finally {
      setMpLoading(false);
    }
  };

  // Keep draftConfig synchronized with publishedConfig whenever not actively editing
  useEffect(() => {
    if (!editMode) {
      setDraftConfig(publishedConfig);
    }
  }, [editMode, publishedConfig]);

  // Real-time live storefront configuration subscription (/site_config/main)
  useEffect(() => {
    const configRef = doc(db, 'site_config', 'main');
    const unsubConfig = onSnapshot(
      configRef,
      (snap) => {
        const merged = snap.exists()
          ? mergeWithDefaultSiteConfig(snap.data() as Partial<SiteConfig>)
          : DEFAULT_SITE_CONFIG;
        setPublishedConfig(merged);
        setDraftConfig((prev) => (editMode ? prev : merged));
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'site_config/main');
      }
    );
    return () => unsubConfig();
  }, [editMode]);

  // Real-time storefront catalog subscription (starts completely empty until admin adds products)
  useEffect(() => {
    const q = canEdit
      ? collection(db, 'products')
      : query(collection(db, 'products'), where('active', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        setProducts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Product, 'id'>),
          }))
        );
        setLoadingProducts(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );

    return () => unsub();
  }, [canEdit]);

  const isSiteDirty = useMemo(() => {
    const clean = (cfg: SiteConfig) =>
      JSON.stringify({
        brandName: cfg.brandName,
        displayFont: cfg.displayFont,
        bodyFont: cfg.bodyFont,
        heroTitleSize: cfg.heroTitleSize,
        theme: cfg.theme,
        media: cfg.media,
        texts: cfg.texts,
        categories: cfg.categories,
        socialReels: cfg.socialReels || [],
        shippingCost: cfg.shippingCost,
        freeShippingThreshold: cfg.freeShippingThreshold,
        enabledPaymentMethods: cfg.enabledPaymentMethods,
        bankTransferAlias: cfg.bankTransferAlias,
        bankTransferCbu: cfg.bankTransferCbu,
        bankTransferHolder: cfg.bankTransferHolder,
        workshopMembershipEnabled: cfg.workshopMembershipEnabled,
        workshopMembershipTitle: cfg.workshopMembershipTitle,
        workshopMembershipDescription: cfg.workshopMembershipDescription,
        workshopMembershipPrice: cfg.workshopMembershipPrice,
        workshopMembershipDays: cfg.workshopMembershipDays,
      });
    return clean(draftConfig) !== clean(publishedConfig);
  }, [draftConfig, publishedConfig]);

  const activeSiteConfig =
    canEdit && (editMode || activeView === 'admin')
      ? draftConfig
      : publishedConfig;

  const themeCssVars = useMemo(
    () =>
      ({
        '--sk-primary': activeSiteConfig.theme.primaryColor,
        '--sk-primary-hover': activeSiteConfig.theme.primaryHoverColor,
        '--sk-canvas': activeSiteConfig.theme.canvasColor,
        '--sk-surface': activeSiteConfig.theme.surfaceColor,
        '--sk-border': activeSiteConfig.theme.borderColor,
        '--sk-text': activeSiteConfig.theme.textColor,
        '--sk-muted': activeSiteConfig.theme.mutedTextColor,
        '--sk-pink': activeSiteConfig.theme.accentPinkColor,
        '--sk-mint': activeSiteConfig.theme.mintColor,
        '--sk-display-font': DISPLAY_FONT_STACKS[activeSiteConfig.displayFont],
        '--font-display': DISPLAY_FONT_STACKS[activeSiteConfig.displayFont],
        '--sk-body-font': BODY_FONT_STACKS[activeSiteConfig.bodyFont],
        '--font-sans': BODY_FONT_STACKS[activeSiteConfig.bodyFont],
        fontFamily: BODY_FONT_STACKS[activeSiteConfig.bodyFont],
      }) as CSSProperties,
    [activeSiteConfig]
  );

  const handleSaveSiteConfig = async () => {
    if (!user || !canEdit) return;
    setSavingConfig(true);
    setSaveFeedback('');

    const sanitizedCategories = draftConfig.categories
      .map((c) => c.trim().slice(0, 40))
      .filter((c) => c.length >= 2)
      .slice(0, 20);

    const safeCategories =
      sanitizedCategories.length > 0 ? sanitizedCategories : DEFAULT_CATEGORIES;

    const sanitizedReels: SocialReelItem[] = (draftConfig.socialReels || [])
      .map((reel, idx): SocialReelItem | null => {
        const parsed = parseAndBuildSocialReelEmbed(reel.url || '');
        if (!parsed) return null;
        return {
          id: reel.id?.trim().slice(0, 60) || `reel-${idx + 1}`,
          title: reel.title?.trim().slice(0, 80) || `Reel #${idx + 1}`,
          platform: parsed.platform,
          url: parsed.canonicalUrl,
          caption: (reel.caption || '').trim().slice(0, 140),
        };
      })
      .filter((reel): reel is SocialReelItem => reel !== null)
      .slice(0, 12);

    const cleanBrand =
      draftConfig.brandName.trim().slice(0, 80) || 'Skarlata DyA';

    const preserveAdminBilling = userRole === 'superadmin';
    const safePaymentMethods = preserveAdminBilling
      ? publishedConfig.enabledPaymentMethods
      : {
          mercadopago: Boolean(draftConfig.enabledPaymentMethods?.mercadopago),
          card: Boolean(draftConfig.enabledPaymentMethods?.card),
          transfer: Boolean(draftConfig.enabledPaymentMethods?.transfer),
          cod: Boolean(draftConfig.enabledPaymentMethods?.cod),
        };
    const safeAlias = preserveAdminBilling
      ? publishedConfig.bankTransferAlias
      : draftConfig.bankTransferAlias.trim().slice(0, 80) ||
        'SKARLATA.DYA.COSTURA';
    const safeCbu = preserveAdminBilling
      ? publishedConfig.bankTransferCbu
      : draftConfig.bankTransferCbu.trim().slice(0, 40);
    const safeHolder = preserveAdminBilling
      ? publishedConfig.bankTransferHolder
      : draftConfig.bankTransferHolder.trim().slice(0, 100);

    const payload = {
      brandName: cleanBrand,
      displayFont: draftConfig.displayFont,
      bodyFont: draftConfig.bodyFont,
      heroTitleSize: draftConfig.heroTitleSize,
      theme: draftConfig.theme,
      media: {
        ...draftConfig.media,
        bannerUrl:
          draftConfig.media.bannerUrl.trim().slice(0, 350000) ||
          DEFAULT_SITE_CONFIG.media.bannerUrl,
      },
      texts: draftConfig.texts,
      categories: safeCategories,
      socialReels: sanitizedReels,
      shippingCost: Math.max(0, Number(draftConfig.shippingCost) || 0),
      freeShippingThreshold: Math.max(
        0,
        Number(draftConfig.freeShippingThreshold) || 0
      ),
      enabledPaymentMethods: safePaymentMethods,
      bankTransferAlias: safeAlias,
      bankTransferCbu: safeCbu,
      bankTransferHolder: safeHolder,
      workshopMembershipEnabled: Boolean(draftConfig.workshopMembershipEnabled),
      workshopMembershipTitle:
        draftConfig.workshopMembershipTitle.trim().slice(0, 100) ||
        DEFAULT_SITE_CONFIG.workshopMembershipTitle,
      workshopMembershipDescription:
        draftConfig.workshopMembershipDescription.trim().slice(0, 400) ||
        DEFAULT_SITE_CONFIG.workshopMembershipDescription,
      workshopMembershipPrice: Math.max(
        0,
        Number(draftConfig.workshopMembershipPrice) || 0
      ),
      workshopMembershipDays: Math.max(
        1,
        Math.min(3650, Math.round(Number(draftConfig.workshopMembershipDays) || 30))
      ),
      mpConnected: Boolean(publishedConfig.mpConnected),
      mpNickname: publishedConfig.mpNickname || '',
      mpSellerId: publishedConfig.mpSellerId || '',
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'site_config', 'main'), payload);
      setDraftConfig({
        ...draftConfig,
        brandName: cleanBrand,
        categories: safeCategories,
        socialReels: sanitizedReels,
        shippingCost: payload.shippingCost,
        freeShippingThreshold: payload.freeShippingThreshold,
        enabledPaymentMethods: payload.enabledPaymentMethods,
        bankTransferAlias: payload.bankTransferAlias,
        bankTransferCbu: payload.bankTransferCbu,
        bankTransferHolder: payload.bankTransferHolder,
        workshopMembershipEnabled: payload.workshopMembershipEnabled,
        workshopMembershipTitle: payload.workshopMembershipTitle,
        workshopMembershipDescription: payload.workshopMembershipDescription,
        workshopMembershipPrice: payload.workshopMembershipPrice,
        workshopMembershipDays: payload.workshopMembershipDays,
      });
      setSaveFeedback('Cambios publicados');
      window.setTimeout(() => setSaveFeedback(''), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_config/main');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetDraftToDefaults = () => {
    if (userRole === 'superadmin') {
      setDraftConfig({
        ...DEFAULT_SITE_CONFIG,
        enabledPaymentMethods: publishedConfig.enabledPaymentMethods,
        bankTransferAlias: publishedConfig.bankTransferAlias,
        bankTransferCbu: publishedConfig.bankTransferCbu,
        bankTransferHolder: publishedConfig.bankTransferHolder,
        mpConnected: publishedConfig.mpConnected,
        mpNickname: publishedConfig.mpNickname,
        mpSellerId: publishedConfig.mpSellerId,
      });
      return;
    }
    setDraftConfig(DEFAULT_SITE_CONFIG);
  };

  const handleToggleEditMode = async () => {
    if (!canEdit) return;
    if (editMode) {
      // Rapid switch from "Modo Edición" -> "Modo Listo"
      if (isSiteDirty) {
        await handleSaveSiteConfig();
      }
      setEditMode(false);
    } else {
      setDraftConfig(publishedConfig);
      setActiveView('store');
      setEditMode(true);
      setIsEditorDrawerOpen(true);
    }
  };

  const handleEnterLiveEditMode = (tab: EditorSectionTab = 'texts') => {
    if (!canEdit) return;
    setEditorTab(tab);
    setActiveView('store');
    setEditMode(true);
    setIsEditorDrawerOpen(true);
  };

  const handleEditSection = (tab: EditorSectionTab) => {
    setEditorTab(tab);
    setIsEditorDrawerOpen(true);
  };

  const handleUpdateMedia = (patch: Partial<SiteMediaConfig>) => {
    setDraftConfig((prev) => ({
      ...prev,
      media: {
        ...prev.media,
        ...patch,
      },
    }));
  };

  const handleReorderProducts = async (
    draggedId: string,
    targetId: string
  ) => {
    if (!canEdit || draggedId === targetId) return;

    const sorted = [...products].sort((a, b) => {
      const orderA =
        typeof a.displayOrder === 'number' ? a.displayOrder : 999999;
      const orderB =
        typeof b.displayOrder === 'number' ? b.displayOrder : 999999;
      if (orderA !== orderB) return orderA - orderB;
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return (b.salesCount || 0) - (a.salesCount || 0);
    });

    const fromIndex = sorted.findIndex((p) => p.id === draggedId);
    const toIndex = sorted.findIndex((p) => p.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;

    const [moved] = sorted.splice(fromIndex, 1);
    sorted.splice(toIndex, 0, moved);

    try {
      const batch = writeBatch(db);
      sorted.forEach((prod, index) => {
        batch.update(doc(db, 'products', prod.id), {
          displayOrder: index,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'products');
    }
  };

  const handleUpdateProductImagePosition = async (
    productId: string,
    posX: number,
    posY: number
  ) => {
    if (!canEdit) return;
    try {
      await updateDoc(doc(db, 'products', productId), {
        imagePosX: Math.max(0, Math.min(100, posX)),
        imagePosY: Math.max(0, Math.min(100, posY)),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
    }
  };

  const handleQuickStockDelta = async (product: Product, delta: number) => {
    if (!canEdit) return;
    const nextStock = Math.max(0, product.stock + delta);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleNavigate = (view: AppView, sectionId?: string) => {
    setActiveView(view);
    if (view === 'store' && sectionId) {
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddToCart = ({
    product,
    selectedColor,
    customText,
    customNote,
    quantity,
  }: {
    product: Product;
    selectedColor: string;
    customText: string;
    customNote: string;
    quantity: number;
  }) => {
    if (userRole === 'customer') {
      trackAddToCartEvent(product);
    }
    const cartKey = `${product.id}__${selectedColor}__${customText}__${customNote}`;
    setCart((prev) => {
      const existingIndex = prev.findIndex((i) => i.cartKey === cartKey);
      if (existingIndex >= 0) {
        const updated = [...prev];
        const current = updated[existingIndex];
        updated[existingIndex] = {
          ...current,
          quantity: Math.min(product.stock, current.quantity + quantity),
          maxStock: product.stock,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartKey,
          productId: product.id,
          productName: product.name,
          category: product.category,
          unitPrice: product.price,
          quantity: Math.min(product.stock, quantity),
          selectedColor,
          customText,
          customNote,
          imageUrl: product.imageUrl,
          maxStock: product.stock,
        },
      ];
    });
  };

  const handleQuickAdd = (product: Product) => {
    handleAddToCart({
      product,
      selectedColor: product.colors[0] || 'Lavanda Pastel',
      customText: '',
      customNote: '',
      quantity: 1,
    });
  };

  const handleUpdateCartQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartKey !== cartKey) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: Math.min(item.maxStock, nextQty),
          };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveCartItem = (cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div
      style={themeCssVars}
      className="min-h-screen flex flex-col bg-[var(--sk-canvas)] text-[var(--sk-text)] pb-16 md:pb-0"
    >
      <Navbar
        brandName={activeSiteConfig.brandName}
        announcementText={activeSiteConfig.texts.announcementText}
        navCatalogLabel={activeSiteConfig.texts.navCatalogLabel}
        navCommunityLabel={activeSiteConfig.texts.navCommunityLabel}
        navOrdersLabel={activeSiteConfig.texts.navOrdersLabel}
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={totalCartCount}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenOrderLookup={() =>
          setOrderLookupState({ open: true, initialCode: '' })
        }
        canEdit={canEdit}
        editMode={editMode}
        onToggleEditMode={handleToggleEditMode}
      />

      <main className="flex-1">
        {activeView === 'store' && (
          <>
            <HeroSection
              siteConfig={activeSiteConfig}
              editMode={canEdit && editMode}
              onEditSection={handleEditSection}
              onUpdateMedia={handleUpdateMedia}
              onExploreCatalog={() => handleNavigate('store', 'catalogo')}
              onOpenCustomGuide={() => {
                const firstCustomizable =
                  products.find((p) => p.customizable && p.stock > 0) ||
                  products[0];
                if (firstCustomizable) {
                  if (userRole === 'customer') {
                    trackProductViewOncePerSession(firstCustomizable);
                  }
                  setSelectedProduct(firstCustomizable);
                } else {
                  handleNavigate('store', 'catalogo');
                }
              }}
            />

            <CatalogSection
              products={products}
              loading={loadingProducts}
              siteConfig={activeSiteConfig}
              canEdit={canEdit}
              editMode={canEdit && editMode}
              onEditSection={handleEditSection}
              onUpdateMedia={handleUpdateMedia}
              onReorderProducts={handleReorderProducts}
              onUpdateProductImagePosition={handleUpdateProductImagePosition}
              onEditProduct={(prod) =>
                setEditingProductModal({ open: true, product: prod })
              }
              onNewProduct={() =>
                setEditingProductModal({ open: true, product: null })
              }
              onQuickStockDelta={handleQuickStockDelta}
              onSelectProduct={(prod) => {
                if (userRole === 'customer') {
                  trackProductViewOncePerSession(prod);
                }
                setSelectedProduct(prod);
              }}
              onQuickAdd={handleQuickAdd}
            />

            <SocialCommunitySection
              siteConfig={activeSiteConfig}
              user={user}
              canEdit={canEdit}
              editMode={canEdit && editMode}
              onEditSection={handleEditSection}
              onManageWorkshops={() => {
                setRequestedAdminTab({ tab: 'workshops', nonce: Date.now() });
                handleNavigate('admin');
              }}
            />
          </>
        )}

        {activeView === 'orders' && (
          <OrdersView
            user={user}
            authReady={authReady}
            onGoToCatalog={() => handleNavigate('store', 'catalogo')}
            onOpenOrderLookup={(initialCode) =>
              setOrderLookupState({ open: true, initialCode: initialCode || '' })
            }
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            user={user}
            authReady={authReady}
            userRole={userRole}
            roleReady={roleReady}
            products={products}
            draftConfig={draftConfig}
            onChangeDraft={setDraftConfig}
            onSaveSiteConfig={handleSaveSiteConfig}
            onResetSiteConfig={handleResetDraftToDefaults}
            savingSiteConfig={savingConfig}
            isSiteDirty={isSiteDirty}
            siteSaveFeedback={saveFeedback}
            editMode={editMode}
            onEnterLiveEditMode={handleEnterLiveEditMode}
            onToggleEditMode={handleToggleEditMode}
            onOpenNewProduct={() =>
              setEditingProductModal({ open: true, product: null })
            }
            onOpenEditProduct={(prod) =>
              setEditingProductModal({ open: true, product: prod })
            }
            onGoToStore={() => handleNavigate('store')}
            requestedTab={requestedAdminTab}
            mpStatus={mpStatus}
            mpLoading={mpLoading}
            mpFeedback={mpFeedback}
            onConnectMercadoPago={handleConnectMercadoPago}
            onDisconnectMercadoPago={handleDisconnectMercadoPago}
            onRefreshMpStatus={refreshMpStatus}
          />
        )}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-[var(--sk-border)] bg-[var(--sk-surface)] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-2xl font-bold text-[var(--sk-text)]">
              {activeSiteConfig.brandName}
            </p>
            <p className="text-xs text-[var(--sk-muted)] mt-0.5">
              {activeSiteConfig.texts.footerSubtitle}
            </p>
            {activeSiteConfig.texts.footerNote?.trim() && (
              <p className="text-[11px] text-[var(--sk-muted)] mt-1">
                {activeSiteConfig.texts.footerNote}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[var(--sk-muted)]">
            <a
              href={activeSiteConfig.texts.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[var(--sk-primary)] transition-colors"
            >
              <Instagram className="w-4 h-4" />
              <span>{activeSiteConfig.texts.instagramHandle}</span>
            </a>
            <a
              href={activeSiteConfig.texts.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[var(--sk-primary)] transition-colors"
            >
              <Facebook className="w-4 h-4" />
              <span>{activeSiteConfig.texts.facebookName}</span>
            </a>
            <a
              href={buildWhatsAppUrl(
                activeSiteConfig.texts.whatsappNumber,
                activeSiteConfig.texts.whatsappGreeting
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[var(--sk-primary)] transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Floating Live Editor Dock (when Modo Edición is active on storefront) */}
      {canEdit && editMode && activeView === 'store' && (
        <LiveSiteEditor
          draftConfig={draftConfig}
          onChangeDraft={setDraftConfig}
          activeTab={editorTab}
          onTabChange={setEditorTab}
          isDrawerOpen={isEditorDrawerOpen}
          onToggleDrawer={() => setIsEditorDrawerOpen((o) => !o)}
          onSave={handleSaveSiteConfig}
          onFinishToReadyMode={handleToggleEditMode}
          onDiscardDraft={() => setDraftConfig(publishedConfig)}
          onResetDefaults={handleResetDraftToDefaults}
          saving={savingConfig}
          isDirty={isSiteDirty}
          saveFeedback={saveFeedback}
          userRole={userRole}
          mpStatus={mpStatus}
          mpLoading={mpLoading}
          mpFeedback={mpFeedback}
          onConnectMercadoPago={handleConnectMercadoPago}
          onDisconnectMercadoPago={handleDisconnectMercadoPago}
        />
      )}

      {/* Modals & Drawers */}
      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={(payload) => {
          handleAddToCart(payload);
          setIsCartOpen(true);
        }}
      />

      <ProductEditorModal
        isOpen={editingProductModal.open}
        onClose={() => setEditingProductModal({ open: false, product: null })}
        product={editingProductModal.product}
        categories={activeSiteConfig.categories}
        nextDisplayOrder={products.length}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        shippingCost={activeSiteConfig.shippingCost}
        freeShippingThreshold={activeSiteConfig.freeShippingThreshold}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        items={cart}
        user={user}
        shippingCost={activeSiteConfig.shippingCost}
        freeShippingThreshold={activeSiteConfig.freeShippingThreshold}
        enabledPaymentMethods={activeSiteConfig.enabledPaymentMethods}
        bankTransferAlias={activeSiteConfig.bankTransferAlias}
        bankTransferCbu={activeSiteConfig.bankTransferCbu}
        bankTransferHolder={activeSiteConfig.bankTransferHolder}
        whatsappNumber={activeSiteConfig.texts.whatsappNumber}
        brandName={activeSiteConfig.brandName}
        onOrderCompleted={() => setCart([])}
        onViewOrders={() => handleNavigate('orders')}
        onLookupOrder={(orderCode) =>
          setOrderLookupState({ open: true, initialCode: orderCode })
        }
      />

      <OrderLookupModal
        isOpen={orderLookupState.open}
        onClose={() => setOrderLookupState({ open: false, initialCode: '' })}
        initialCode={orderLookupState.initialCode}
        user={user}
        whatsappNumber={activeSiteConfig.texts.whatsappNumber}
        brandName={activeSiteConfig.brandName}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StorefrontApp />
    </ErrorBoundary>
  );
}
