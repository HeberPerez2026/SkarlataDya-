import { DisplayFontOption, SiteConfig, SiteTheme } from '../types';
import { SOCIAL_LINKS, TOP_BANNER_IMAGE_URL } from './starterCatalog';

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
    socialKicker: 'Comunidad & Redes Sociales',
    socialTitle: 'Seguí el taller día a día en @skarlatadya',
    instagramHandle: SOCIAL_LINKS.instagramHandle,
    instagramUrl: SOCIAL_LINKS.instagramUrl,
    facebookName: SOCIAL_LINKS.facebookName,
    facebookUrl: SOCIAL_LINKS.facebookUrl,
    whatsappNumber: '',
    whatsappGreeting:
      'Hola Skarlata DyA! Quiero consultar por un diseño personalizado.',
    footerSubtitle: 'Diseño artesanal · www.skarlatadya.com.ar',
  },
  categories: DEFAULT_CATEGORIES,
  shippingCost: 4500,
  freeShippingThreshold: 45000,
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

export const DISPLAY_FONT_STACKS: Record<DisplayFontOption, string> = {
  Caveat: '"Caveat", cursive',
  'Cormorant Garamond': '"Cormorant Garamond", Georgia, serif',
  'Plus Jakarta Sans': '"Plus Jakarta Sans", sans-serif',
};

export function mergeWithDefaultSiteConfig(
  partial?: Partial<SiteConfig> | null
): SiteConfig {
  if (!partial) return DEFAULT_SITE_CONFIG;
  return {
    brandName: partial.brandName || DEFAULT_SITE_CONFIG.brandName,
    displayFont: partial.displayFont || DEFAULT_SITE_CONFIG.displayFont,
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
    shippingCost:
      typeof partial.shippingCost === 'number'
        ? Math.max(0, partial.shippingCost)
        : DEFAULT_SITE_CONFIG.shippingCost,
    freeShippingThreshold:
      typeof partial.freeShippingThreshold === 'number'
        ? Math.max(0, partial.freeShippingThreshold)
        : DEFAULT_SITE_CONFIG.freeShippingThreshold,
    updatedBy: partial.updatedBy,
    updatedAt: partial.updatedAt,
  };
}
