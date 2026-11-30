export const TOP_BANNER_IMAGE_URL =
  '/assets/aistudio/IMG-20261127-WA0108_2804d776.jpg';
export const INSTAGRAM_GALLERY_IMAGE_URL =
  '/assets/aistudio/IMG-20261114-WA0008_8b81c791.jpg';

export const PRESET_BANNER_IMAGES = [
  {
    label: 'Banner Principal Skarlata DyA',
    url: TOP_BANNER_IMAGE_URL,
  },
  {
    label: 'Perfil Instagram Skarlata DyA',
    url: INSTAGRAM_GALLERY_IMAGE_URL,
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
    imageUrl: INSTAGRAM_GALLERY_IMAGE_URL,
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
    imageUrl: TOP_BANNER_IMAGE_URL,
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
    imageUrl: TOP_BANNER_IMAGE_URL,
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
    imageUrl: INSTAGRAM_GALLERY_IMAGE_URL,
  },
];

export const SOCIAL_LINKS = {
  instagramHandle: '@skarlatadya',
  instagramUrl: 'https://www.instagram.com/skarlatadya/',
  facebookName: 'Skarlata Dya',
  facebookUrl: 'https://www.facebook.com/search/top?q=Skarlata%20Dya',
  whatsappBaseUrl: 'https://wa.me/',
};

export function extractLocalWhatsAppDigits(
  whatsappNumber: string | undefined
): string {
  let digits = (whatsappNumber || '').replace(/\D/g, '');
  if (digits.startsWith('549') && digits.length >= 9) {
    digits = digits.slice(3);
  } else if (digits.startsWith('54') && digits.length >= 11) {
    digits = digits.slice(2);
  }
  digits = digits.replace(/^0+/, '');
  return digits.slice(0, 15);
}

export function buildWhatsAppUrl(
  whatsappNumber: string | undefined,
  message: string
): string {
  const localDigits = extractLocalWhatsAppDigits(whatsappNumber);
  const encodedMsg = encodeURIComponent(message);
  if (localDigits.length >= 6) {
    return `https://wa.me/549${localDigits}?text=${encodedMsg}`;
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
