export const TOP_BANNER_IMAGE_URL =
  '/assets/aistudio/IMG-20261127-WA0108_2804d776.jpg';
export const HERO_IMAGE_URL =
  '/src/assets/images/hero_workshop_lavender_1795649478549.jpg';

export const PRESET_PRODUCT_IMAGES = [
  {
    label: 'Bolso Tote Lavanda',
    url: '/src/assets/images/product_tote_lilac_1795649478725.jpg',
  },
  {
    label: 'Cartuchera Bicolor Lila & Rosa',
    url: '/src/assets/images/product_pouch_organizer_1795649478532.jpg',
  },
  {
    label: 'Estuche Acolchado Botánico',
    url: '/src/assets/images/product_case_floral_1795649479318.jpg',
  },
  {
    label: 'Set Scrunchies & Monedero',
    url: '/src/assets/images/product_scrunchie_set_1795649478986.jpg',
  },
  {
    label: 'Kit Organizador 3 Piezas',
    url: '/src/assets/images/product_travel_kit_1795649479872.jpg',
  },
  {
    label: 'Taller Costura Creativa',
    url: '/src/assets/images/hero_workshop_lavender_1795649478549.jpg',
  },
];

export const FABRIC_COLOR_HEX: Record<string, string> = {
  'Lavanda Pastel': '#B594DE',
  'Ciruela Ahumado': '#7852B2',
  'Rosa Polvo': '#F08BB6',
  'Menta Suave': '#9AD7CA',
  'Lino Crema': '#F3ECE4',
  'Lila Floral': '#9E78CA',
  'Malva Suave': '#C4A7E7',
};

export interface SocialHighlight {
  id: string;
  label: string;
  title: string;
  summary: string;
  details: string[];
  imageUrl: string;
}

export const SOCIAL_HIGHLIGHTS: SocialHighlight[] = [
  {
    id: 'novedades',
    label: 'Novedades',
    title: 'Cápsula Lavanda & Ciruela',
    summary:
      'Nuevas telas de algodón matelaseado y combinaciones bicolores pensadas para organizar tu escritorio y cartera.',
    details: [
      'Lotes confeccionados por semana en nuestro taller artesanal.',
      'Posibilidad de combinar tela exterior, forro y color de cierre.',
      'Novedades publicadas en Instagram @skarlatadya.',
    ],
    imageUrl: '/src/assets/images/hero_workshop_lavender_1795649478549.jpg',
  },
  {
    id: 'ustedes',
    label: 'Diseños',
    title: 'Piezas pensadas para tu rutina',
    summary:
      'Cada bolso, cartuchera y estuche nace para acompañarte en el estudio, el trabajo o tus viajes.',
    details: [
      'Costuras reforzadas y telas fáciles de limpiar.',
      'Opciones personalizadas con tus iniciales bordadas.',
      'Etiquetanos en @skarlatadya o Facebook Skarlata Dya.',
    ],
    imageUrl: '/src/assets/images/product_pouch_organizer_1795649478532.jpg',
  },
  {
    id: 'envios',
    label: 'Envíos',
    title: 'Despachos seguros a todo el país',
    summary:
      'Empacamos cada pedido con cuidado y seguimiento en línea desde tu cuenta.',
    details: [
      'Consultá los costos y opciones de envío vigentes al finalizar tu compra.',
      'Piezas disponibles en taller listas para despachar.',
      'Diseños con bordado personalizado confeccionados a pedido.',
    ],
    imageUrl: '/src/assets/images/product_travel_kit_1795649479872.jpg',
  },
  {
    id: 'como-comprar',
    label: 'Cómo Comprar',
    title: 'Elegí, personalizá y pagá en 3 pasos',
    summary:
      'Explorá el catálogo interactivo, elegí tono de tela o iniciales bordadas y aboná de forma protegida.',
    details: [
      '1. Seleccioná tu pieza y personalizá color o bordado.',
      '2. Completá tus datos y elegí Mercado Pago, tarjeta, transferencia o contra entrega.',
      '3. Seguí el estado de confección y envío desde “Mis Pedidos”.',
    ],
    imageUrl: '/src/assets/images/product_case_floral_1795649479318.jpg',
  },
];

export const SOCIAL_LINKS = {
  instagramHandle: '@skarlatadya',
  instagramUrl: 'https://www.instagram.com/skarlatadya/',
  facebookName: 'Skarlata Dya',
  facebookUrl: 'https://www.facebook.com/search/top?q=Skarlata%20Dya',
  whatsappBaseUrl: 'https://wa.me/',
};

export function buildWhatsAppUrl(
  whatsappNumber: string | undefined,
  message: string
): string {
  const digits = (whatsappNumber || '').replace(/\D/g, '');
  const encodedMsg = encodeURIComponent(message);
  if (digits.length >= 6) {
    return `https://wa.me/${digits}?text=${encodedMsg}`;
  }
  return `https://wa.me/?text=${encodedMsg}`;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}
