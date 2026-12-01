export type ProductCategory = string;

export type OrderStatus =
  | 'pendiente'
  | 'en_confeccion'
  | 'enviado'
  | 'entregado'
  | 'cancelado';

export type PaymentMethod = 'card' | 'transfer' | 'cod' | 'mercadopago';
export type PaymentStatus = 'paid' | 'pending' | 'refunded';
export type RefundVerificationStatus =
  | 'none'
  | 'pending_verification'
  | 'approved'
  | 'rejected';

export type AdminRole = 'superadmin' | 'admin';
export type UserRole = 'superadmin' | 'admin' | 'customer';

export type DisplayFontOption =
  | 'Caveat'
  | 'Pacifico'
  | 'Cormorant Garamond'
  | 'Playfair Display'
  | 'Lora'
  | 'Plus Jakarta Sans'
  | 'Montserrat';

export type BodyFontOption = 'Plus Jakarta Sans' | 'Lora' | 'Montserrat';
export type HeroTitleSizeOption = 'compact' | 'normal' | 'large';

export type BannerHeightOption = 'natural' | 'compact' | 'medium' | 'tall';
export type BannerFitOption = 'contain' | 'cover';
export type ProductAspectOption = '4/3' | '1/1' | '3/4' | '16/9';
export type GridColumnsOption = 2 | 3 | 4;
export type SocialHeightOption = 'compact' | 'medium' | 'tall';

export interface SiteTheme {
  primaryColor: string;
  primaryHoverColor: string;
  canvasColor: string;
  surfaceColor: string;
  borderColor: string;
  textColor: string;
  mutedTextColor: string;
  accentPinkColor: string;
  mintColor: string;
}

export interface SiteMediaConfig {
  bannerUrl: string;
  bannerHeight: BannerHeightOption;
  bannerCustomHeight: number; // 0 = preset height, >0 = custom px dragged in edit mode
  bannerPosX: number; // 0..100%
  bannerPosY: number; // 0..100%
  bannerFit: BannerFitOption;
  productAspect: ProductAspectOption;
  productPhotoHeight: number; // 0 = preset aspect, >0 = custom px dragged in edit mode
  gridColumns: GridColumnsOption;
  socialImageHeight: SocialHeightOption;
}

export interface TrustPillar {
  title: string;
  description: string;
}

export interface SiteTexts {
  announcementText: string;
  navCatalogLabel: string;
  navCommunityLabel: string;
  navOrdersLabel: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  trust1Title: string;
  trust1Desc: string;
  trust2Title: string;
  trust2Desc: string;
  trust3Title: string;
  trust3Desc: string;
  trust4Title: string;
  trust4Desc: string;
  catalogKicker: string;
  catalogTitle: string;
  catalogSubtitle: string;
  searchPlaceholder: string;
  socialKicker: string;
  socialTitle: string;
  socialDescription: string;
  instagramHandle: string;
  instagramUrl: string;
  facebookName: string;
  facebookUrl: string;
  whatsappNumber: string;
  whatsappGreeting: string;
  footerSubtitle: string;
  footerNote: string;
}

export type EnabledPaymentMethods = Record<PaymentMethod, boolean>;

export interface SocialReelItem {
  id: string;
  title: string;
  platform: 'instagram' | 'facebook';
  url: string;
  caption?: string;
}

export interface SiteConfig {
  brandName: string;
  displayFont: DisplayFontOption;
  bodyFont: BodyFontOption;
  heroTitleSize: HeroTitleSizeOption;
  theme: SiteTheme;
  media: SiteMediaConfig;
  texts: SiteTexts;
  categories: string[];
  socialReels: SocialReelItem[];
  shippingCost: number;
  freeShippingThreshold: number;
  enabledPaymentMethods: EnabledPaymentMethods;
  bankTransferAlias: string;
  bankTransferCbu: string;
  bankTransferHolder: string;
  workshopMembershipEnabled: boolean;
  workshopMembershipTitle: string;
  workshopMembershipDescription: string;
  workshopMembershipPrice: number;
  workshopMembershipDays: number;
  mpConnected?: boolean;
  mpNickname?: string;
  mpSellerId?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface AdminUserRecord {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  inviteId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminInviteRecord {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: number;
  stock: number;
  imageUrl: string;
  colors: string[];
  customizable: boolean;
  featured: boolean;
  active: boolean;
  salesCount: number;
  displayOrder?: number;
  imagePosX?: number;
  imagePosY?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unitPrice: number;
  quantity: number;
  selectedColor: string;
  customText: string;
  customNote: string;
  imageUrl: string;
  maxStock: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  selectedColor: string;
  customText: string;
  customNote: string;
  imageUrl: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  isGuest?: boolean;
  guestAccessKey?: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentLast4: string;
  paymentReference: string;
  transferReceiptUrl?: string;
  mpPaymentId?: string;
  mpReceiptUrl?: string;
  mpPaymentMethodType?: string;
  refundId?: string;
  refundStatus?: string;
  refundVerificationStatus?: RefundVerificationStatus;
  refundProofUrl?: string;
  refundBankInfo?: string;
  refundAdminNote?: string;
  adminRefundReceiptUrl?: string;
  refundRequestedAt?: unknown;
  refundedAt?: unknown;
  status: OrderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTracking {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  isGuest?: boolean;
  guestVerifyHash?: string;
  customerFirstName: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentLast4: string;
  paymentReference: string;
  hasTransferReceipt?: boolean;
  mpPaymentId?: string;
  mpReceiptUrl?: string;
  mpPaymentMethodType?: string;
  refundId?: string;
  refundStatus?: string;
  refundVerificationStatus?: RefundVerificationStatus;
  refundAdminNote?: string;
  refundedAt?: unknown;
  status: OrderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  ordersCount: number;
  totalSpent: number;
  notes: string;
  lastOrderAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MercadoPagoStatus {
  configured: boolean;
  connected: boolean;
  sellerId?: string;
  nickname?: string;
  callbackUrl: string;
  expiresAt?: number;
}

export interface MercadoPagoPaymentDetail {
  found: boolean;
  approved?: boolean;
  status?: string;
  statusDetail?: string;
  paymentId?: string;
  receiptUrl?: string;
  paymentMethodType?: string;
  last4?: string;
  transactionAmount?: number;
  dateApproved?: string;
  payerEmail?: string;
  refunds?: {
    id?: number | string;
    status?: string;
    amount?: number;
    date_created?: string;
  }[];
}

export type WorkshopLevel = 'Inicial' | 'Intermedio' | 'Avanzado';

export interface Workshop {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  level: WorkshopLevel;
  durationLabel: string;
  materialsNote: string;
  thumbnailUrl: string;
  price: number;
  includedInMembership: boolean;
  active: boolean;
  displayOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkshopSecret {
  workshopId: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type WorkshopOrderKind = 'single' | 'membership';
export type WorkshopOrderStatus = 'pendiente' | 'habilitado' | 'cancelado';

export interface WorkshopOrder {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  kind: WorkshopOrderKind;
  workshopId: string;
  workshopTitle: string;
  amount: number;
  paymentMethod: 'mercadopago' | 'transfer';
  paymentStatus: PaymentStatus;
  paymentReference: string;
  transferReceiptUrl?: string;
  mpPaymentId?: string;
  mpReceiptUrl?: string;
  mpPaymentMethodType?: string;
  refundId?: string;
  refundStatus?: string;
  refundedAt?: unknown;
  status: WorkshopOrderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkshopEnrollment {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  workshopId: string;
  workshopTitle: string;
  workshopOrderId: string;
  source: 'mercadopago' | 'transfer' | 'admin';
  mpPaymentId?: string;
  status: 'active' | 'revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkshopMembership {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  workshopOrderId: string;
  source: 'mercadopago' | 'transfer' | 'admin';
  mpPaymentId?: string;
  status: 'active' | 'revoked';
  durationDays: number;
  expiresAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AnalyticsEventType = 'page_view' | 'product_view' | 'add_to_cart';

export interface AnalyticsEvent {
  id: string;
  sessionId: string;
  eventType: AnalyticsEventType;
  productId: string;
  productName: string;
  category: string;
  hourOfDay: number;
  dayOfWeek: number;
  createdAt?: unknown;
}

export type AppView = 'store' | 'orders' | 'admin';
export type AdminTab =
  | 'analytics'
  | 'products'
  | 'orders'
  | 'workshops'
  | 'customers'
  | 'site'
  | 'team';
