import {
  BodyFontOption,
  DisplayFontOption,
  SiteConfig,
  SiteTheme,
  SocialReelItem,
} from '../types';
import { SOCIAL_LINKS, TOP_BANNER_IMAGE_URL } from './starterCatalog';
import { parseAndBuildSocialReelEmbed } from '../utils/socialReels';

export const DEFAULT_CATEGORIES: string[] = [
  'Bolsos',
  'Cartucheras',
  'Estuches',
  'Organizadores',
  'Accesorios',
];

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  brandName: 'Skarlata DyA',
  displayFont: 'Caveat',
  bodyFont: 'Plus Jakarta Sans',
  heroTitleSize: 'normal',
  theme: {
    primaryColor: '#7852B2',
    primaryHoverColor: '#603D96',
    canvasColor: '#FCFAFE',
    surfaceColor: '#FFFFFF',
    borderColor: '#E7DCF5',
    textColor: '#1E1B24',
    mutedTextColor: '#5A506B',
    accentPinkColor: '#D9689A',
    mintColor: '#2E7D6B',
  },
  media: {
    bannerUrl: TOP_BANNER_IMAGE_URL,
    bannerHeight: 'natural',
    bannerCustomHeight: 0,
    bannerPosX: 50,
    bannerPosY: 50,
    bannerFit: 'cover',
    productAspect: '4/3',
    productPhotoHeight: 0,
    gridColumns: 3,
    socialImageHeight: 'medium',
  },
  texts: {
    announcementText: '',
    navCatalogLabel: 'Catálogo',
    navCommunityLabel: 'Comunidad',
    navOrdersLabel: 'Mis Pedidos',
    heroKicker: 'Organización creativa · Costura útil',
    heroTitle: 'Piezas hechas a mano que simplifican tu rutina diaria',
    heroSubtitle:
      'Bolsos acolchados, cartucheras estructuradas y estuches con diseño personalizado en telas lavanda, rosa pastel y menta.',
    heroPrimaryCta: 'Explorar catálogo',
    heroSecondaryCta: 'Personalizar diseño',
    trust1Title: 'Costura artesanal',
    trust1Desc:
      'Confección por lotes pequeños con costuras reforzadas y telas lavables.',
    trust2Title: 'Diseños a tu medida',
    trust2Desc:
      'Elegí paleta lavanda, rosa o menta y sumá bordado con iniciales.',
    trust3Title: 'Pago protegido',
    trust3Desc:
      'Aceptamos Mercado Pago, tarjeta, transferencia y pago contra entrega.',
    trust4Title: 'Seguimiento en línea',
    trust4Desc:
      'Consultá el avance de confección y despacho desde tu cuenta.',
    catalogKicker: 'Catálogo interactivo',
    catalogTitle: 'Colección hecha a mano',
    catalogSubtitle:
      'Piezas únicas confeccionadas por encargo o listas para despachar.',
    searchPlaceholder: 'Buscar bolsos, estuches...',
    socialKicker: 'Comunidad & Redes Sociales',
    socialTitle: 'Seguí el taller día a día en @skarlatadya',
    socialDescription:
      'Conocé nuestras telas nuevas, pedidos personalizados y novedades semanales.',
    instagramHandle: SOCIAL_LINKS.instagramHandle,
    instagramUrl: SOCIAL_LINKS.instagramUrl,
    facebookName: SOCIAL_LINKS.facebookName,
    facebookUrl: SOCIAL_LINKS.facebookUrl,
    whatsappNumber: '',
    whatsappGreeting:
      'Hola Skarlata DyA! Quiero consultar por un diseño personalizado.',
    footerSubtitle: 'Diseño artesanal · www.skarlatadya.com.ar',
    footerNote: 'Hecho con dedicación en Argentina',
  },
  categories: DEFAULT_CATEGORIES,
  socialReels: [],
  shippingCost: 4500,
  freeShippingThreshold: 45000,
  enabledPaymentMethods: {
    mercadopago: true,
    card: true,
    transfer: true,
    cod: true,
  },
  bankTransferAlias: 'SKARLATA.DYA.COSTURA',
  bankTransferCbu: '',
  bankTransferHolder: 'Skarlata DyA',
  workshopMembershipEnabled: true,
  workshopMembershipTitle: 'Membresía Taller Creativo Completo',
  workshopMembershipDescription:
    'Accedé a todos los videotutoriales de costura creativa para armar tu propio taller desde cero, con guía de moldes, materiales y técnicas de confección.',
  workshopMembershipPrice: 24900,
  workshopMembershipDays: 30,
  mpConnected: false,
  mpNickname: '',
  mpSellerId: '',
};

export const THEME_PRESETS: { name: string; theme: SiteTheme }[] = [
  {
    name: 'Skarlata Original',
    theme: DEFAULT_SITE_CONFIG.theme,
  },
  {
    name: 'Rosa & Menta Pastel',
    theme: {
      primaryColor: '#C44D83',
      primaryHoverColor: '#A33969',
      canvasColor: '#FFFBFD',
      surfaceColor: '#FFFFFF',
      borderColor: '#F3D8E6',
      textColor: '#251821',
      mutedTextColor: '#694F5E',
      accentPinkColor: '#E87BA9',
      mintColor: '#2B8A78',
    },
  },
  {
    name: 'Menta Botánica',
    theme: {
      primaryColor: '#2E7D6B',
      primaryHoverColor: '#226152',
      canvasColor: '#F7FCFB',
      surfaceColor: '#FFFFFF',
      borderColor: '#D4EAE5',
      textColor: '#162421',
      mutedTextColor: '#4B635D',
      accentPinkColor: '#D9689A',
      mintColor: '#2E7D6B',
    },
  },
  {
    name: 'Ciruela Minimal',
    theme: {
      primaryColor: '#5B3E82',
      primaryHoverColor: '#452C66',
      canvasColor: '#FAF9FC',
      surfaceColor: '#FFFFFF',
      borderColor: '#E2DAE9',
      textColor: '#1D1824',
      mutedTextColor: '#5B5266',
      accentPinkColor: '#B96B96',
      mintColor: '#2E6F4E',
    },
  },
];

export const DISPLAY_FONT_OPTIONS: {
  id: DisplayFontOption;
  label: string;
  tag: string;
  stack: string;
}[] = [
  {
    id: 'Caveat',
    label: 'Caveat',
    tag: 'Manuscrita del banner',
    stack: '"Caveat", cursive',
  },
  {
    id: 'Pacifico',
    label: 'Pacifico',
    tag: 'Cursiva artesanal suave',
    stack: '"Pacifico", cursive',
  },
  {
    id: 'Cormorant Garamond',
    label: 'Cormorant Garamond',
    tag: 'Editorial elegante',
    stack: '"Cormorant Garamond", Georgia, serif',
  },
  {
    id: 'Playfair Display',
    label: 'Playfair Display',
    tag: 'Clásica de alto contraste',
    stack: '"Playfair Display", Georgia, serif',
  },
  {
    id: 'Lora',
    label: 'Lora',
    tag: 'Serif cálida y legible',
    stack: '"Lora", Georgia, serif',
  },
  {
    id: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    tag: 'Moderna minimalista',
    stack: '"Plus Jakarta Sans", sans-serif',
  },
  {
    id: 'Montserrat',
    label: 'Montserrat',
    tag: 'Geométrica limpia',
    stack: '"Montserrat", sans-serif',
  },
];

export const BODY_FONT_OPTIONS: {
  id: BodyFontOption;
  label: string;
  tag: string;
  stack: string;
}[] = [
  {
    id: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    tag: 'Limpia y actual',
    stack: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'Montserrat',
    label: 'Montserrat',
    tag: 'Clara y geométrica',
    stack: '"Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'Lora',
    label: 'Lora',
    tag: 'Editorial suave',
    stack: '"Lora", Georgia, serif',
  },
];

export const DISPLAY_FONT_STACKS: Record<DisplayFontOption, string> = {
  Caveat: '"Caveat", cursive',
  Pacifico: '"Pacifico", cursive',
  'Cormorant Garamond': '"Cormorant Garamond", Georgia, serif',
  'Playfair Display': '"Playfair Display", Georgia, serif',
  Lora: '"Lora", Georgia, serif',
  'Plus Jakarta Sans': '"Plus Jakarta Sans", sans-serif',
  Montserrat: '"Montserrat", sans-serif',
};

export const BODY_FONT_STACKS: Record<BodyFontOption, string> = {
  'Plus Jakarta Sans':
    '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  Lora: '"Lora", Georgia, serif',
  Montserrat:
    '"Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

export function mergeWithDefaultSiteConfig(
  partial?: Partial<SiteConfig> | null
): SiteConfig {
  if (!partial) return DEFAULT_SITE_CONFIG;
  const displayFont =
    partial.displayFont && partial.displayFont in DISPLAY_FONT_STACKS
      ? partial.displayFont
      : DEFAULT_SITE_CONFIG.displayFont;
  const bodyFont =
    partial.bodyFont && partial.bodyFont in BODY_FONT_STACKS
      ? partial.bodyFont
      : DEFAULT_SITE_CONFIG.bodyFont;
  const heroTitleSize =
    partial.heroTitleSize === 'compact' ||
    partial.heroTitleSize === 'normal' ||
    partial.heroTitleSize === 'large'
      ? partial.heroTitleSize
      : DEFAULT_SITE_CONFIG.heroTitleSize;

  return {
    brandName: partial.brandName || DEFAULT_SITE_CONFIG.brandName,
    displayFont,
    bodyFont,
    heroTitleSize,
    theme: {
      ...DEFAULT_SITE_CONFIG.theme,
      ...(partial.theme || {}),
    },
    media: {
      ...DEFAULT_SITE_CONFIG.media,
      ...(partial.media || {}),
    },
    texts: {
      ...DEFAULT_SITE_CONFIG.texts,
      ...(partial.texts || {}),
    },
    categories:
      Array.isArray(partial.categories) && partial.categories.length > 0
        ? partial.categories
        : DEFAULT_CATEGORIES,
    socialReels: Array.isArray(partial.socialReels)
      ? partial.socialReels
          .map((item, idx): SocialReelItem | null => {
            if (!item || typeof item !== 'object') return null;
            const parsed = parseAndBuildSocialReelEmbed(String(item.url || ''));
            if (!parsed) return null;
            return {
              id:
                typeof item.id === 'string' && item.id.trim()
                  ? item.id.trim().slice(0, 60)
                  : `reel-${idx + 1}`,
              title:
                typeof item.title === 'string' && item.title.trim()
                  ? item.title.trim().slice(0, 80)
                  : `Reel #${idx + 1}`,
              platform: parsed.platform,
              url: parsed.canonicalUrl,
              caption:
                typeof item.caption === 'string'
                  ? item.caption.trim().slice(0, 140)
                  : '',
            };
          })
          .filter((item): item is SocialReelItem => item !== null)
          .slice(0, 12)
      : [],
    shippingCost:
      typeof partial.shippingCost === 'number'
        ? Math.max(0, partial.shippingCost)
        : DEFAULT_SITE_CONFIG.shippingCost,
    freeShippingThreshold:
      typeof partial.freeShippingThreshold === 'number'
        ? Math.max(0, partial.freeShippingThreshold)
        : DEFAULT_SITE_CONFIG.freeShippingThreshold,
    enabledPaymentMethods: {
      ...DEFAULT_SITE_CONFIG.enabledPaymentMethods,
      ...(partial.enabledPaymentMethods || {}),
    },
    bankTransferAlias:
      typeof partial.bankTransferAlias === 'string' &&
      partial.bankTransferAlias.trim().length > 0
        ? partial.bankTransferAlias
        : DEFAULT_SITE_CONFIG.bankTransferAlias,
    bankTransferCbu:
      typeof partial.bankTransferCbu === 'string'
        ? partial.bankTransferCbu
        : DEFAULT_SITE_CONFIG.bankTransferCbu,
    bankTransferHolder:
      typeof partial.bankTransferHolder === 'string'
        ? partial.bankTransferHolder
        : DEFAULT_SITE_CONFIG.bankTransferHolder,
    workshopMembershipEnabled:
      typeof partial.workshopMembershipEnabled === 'boolean'
        ? partial.workshopMembershipEnabled
        : DEFAULT_SITE_CONFIG.workshopMembershipEnabled,
    workshopMembershipTitle:
      typeof partial.workshopMembershipTitle === 'string' &&
      partial.workshopMembershipTitle.trim().length > 0
        ? partial.workshopMembershipTitle
        : DEFAULT_SITE_CONFIG.workshopMembershipTitle,
    workshopMembershipDescription:
      typeof partial.workshopMembershipDescription === 'string'
        ? partial.workshopMembershipDescription
        : DEFAULT_SITE_CONFIG.workshopMembershipDescription,
    workshopMembershipPrice:
      typeof partial.workshopMembershipPrice === 'number'
        ? Math.max(0, partial.workshopMembershipPrice)
        : DEFAULT_SITE_CONFIG.workshopMembershipPrice,
    workshopMembershipDays:
      typeof partial.workshopMembershipDays === 'number' &&
      partial.workshopMembershipDays >= 1
        ? Math.round(partial.workshopMembershipDays)
        : DEFAULT_SITE_CONFIG.workshopMembershipDays,
    mpConnected: Boolean(partial.mpConnected),
    mpNickname: partial.mpNickname || '',
    mpSellerId: partial.mpSellerId || '',
    updatedBy: partial.updatedBy,
    updatedAt: partial.updatedAt,
  };
}
