import { Product } from '../types';

export const TOP_BANNER_IMAGE_URL = '/assets/aistudio/IMG-20261127-WA0108_2804d776.jpg';
export const HERO_IMAGE_URL = '/src/assets/images/hero_workshop_lavender_1795649478549.jpg';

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

export const STARTER_PRODUCTS: Omit<Product, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'bolso-tote-lavanda',
    name: 'Bolso Tote Acolchado Lavanda',
    category: 'Bolsos',
    description:
      'Tote bag artesanal confeccionado en gabardina de algodón acolchada con guata suave, bolsillo frontal reforzado y correas ciruela de alta resistencia. Ideal para notebook de 14" y rutina diaria.',
    price: 38500,
    stock: 8,
    imageUrl: '/src/assets/images/product_tote_lilac_1795649478725.jpg',
    colors: ['Lavanda Pastel', 'Ciruela Ahumado', 'Lino Crema'],
    customizable: true,
    featured: true,
    active: true,
    salesCount: 24,
  },
  {
    id: 'cartuchera-bicolor-piping',
    name: 'Cartuchera Estructurada Bicolor',
    category: 'Cartucheras',
    description:
      'Cartuchera y neceser con vivo estructurado en crudo, cierre metálico dorado y doble compartimento interior impermeable para lápices, brochas o esenciales de cartera.',
    price: 16900,
    stock: 14,
    imageUrl: '/src/assets/images/product_pouch_organizer_1795649478532.jpg',
    colors: ['Rosa Polvo', 'Lavanda Pastel', 'Malva Suave'],
    customizable: true,
    featured: true,
    active: true,
    salesCount: 41,
  },
  {
    id: 'estuche-tablet-botanico',
    name: 'Estuche Acolchado Botánico',
    category: 'Estuches',
    description:
      'Funda protectora matelaseada para tablet, e-reader o libros. Interior de lienzo suave antirayaduras con tirador artesanal a tono para proteger tus lecturas y dispositivos.',
    price: 22400,
    stock: 6,
    imageUrl: '/src/assets/images/product_case_floral_1795649479318.jpg',
    colors: ['Lila Floral', 'Ciruela Ahumado', 'Lino Crema'],
    customizable: true,
    featured: true,
    active: true,
    salesCount: 19,
  },
  {
    id: 'kit-organizador-viaje-3p',
    name: 'Set Organizador de Viaje (3 Piezas)',
    category: 'Organizadores',
    description:
      'Trío coordinado de costura útil: neceser amplio con manija superior, estuche medio para cables o cosmética y sobre plano para documentos. Confeccionado en lona lavable.',
    price: 46000,
    stock: 4,
    imageUrl: '/src/assets/images/product_travel_kit_1795649479872.jpg',
    colors: ['Lavanda Pastel', 'Ciruela Ahumado'],
    customizable: true,
    featured: true,
    active: true,
    salesCount: 15,
  },
  {
    id: 'set-scrunchies-monedero',
    name: 'Dúo Scrunchies & Mini Monedero',
    category: 'Accesorios',
    description:
      'Trío de scrunchies suaves en satén rosa, lino lavanda y algodón crudo acompañado por un mini monedero con botón de madera natural y argolla para llaves.',
    price: 12500,
    stock: 18,
    imageUrl: '/src/assets/images/product_scrunchie_set_1795649478986.jpg',
    colors: ['Rosa Polvo', 'Lavanda Pastel', 'Lino Crema'],
    customizable: false,
    featured: false,
    active: true,
    salesCount: 53,
  },
  {
    id: 'organizador-cartera-taller',
    name: 'Organizador Modular de Cartera',
    category: 'Organizadores',
    description:
      'Inserto liviano con 6 bolsillos internos y estuche desmontable con cierre para cambiar de bolso en segundos manteniendo llaves, agenda y maquillaje siempre ordenados.',
    price: 25800,
    stock: 3,
    imageUrl: '/src/assets/images/hero_workshop_lavender_1795649478549.jpg',
    colors: ['Ciruela Ahumado', 'Lavanda Pastel', 'Rosa Polvo'],
    customizable: true,
    featured: false,
    active: true,
    salesCount: 12,
  },
];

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
      'Lotes limitados confeccionados por semana en nuestro taller.',
      'Posibilidad de combinar tela exterior, forro y color de cierre.',
      'Estrenos semanales primero en Instagram @skarlatadya.',
    ],
    imageUrl: '/src/assets/images/hero_workshop_lavender_1795649478549.jpg',
  },
  {
    id: 'ustedes',
    label: 'Ustedes',
    title: 'Más de 3.3 mil seguidoras organizadas',
    summary:
      'Cada bolso y estuche nace a partir de rutinas reales: docentes, estudiantes, emprendedoras y viajeras.',
    details: [
      '“Mi bolso lavanda entra perfecto con la notebook y no pierde la forma.” — Sofía R.',
      '“Pedí tres cartucheras con iniciales bordadas para regalo y llegaron impecables.” — Camila M.',
      'Etiquetanos en @skarlatadya o Facebook Skarlata Dya para aparecer en nuestras historias.',
    ],
    imageUrl: '/src/assets/images/product_pouch_organizer_1795649478532.jpg',
  },
  {
    id: 'envios',
    label: 'Envíos',
    title: 'Despachos seguros a todo el país',
    summary:
      'Empacamos cada pedido en bolsa reutilizable de lienzo con seguimiento en línea desde tu cuenta.',
    details: [
      'Envío bonificado en compras superiores a $45.000.',
      'Piezas en stock se despachan dentro de las 48 horas hábiles.',
      'Diseños con bordado personalizado tienen 3 a 5 días de confección.',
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
      '2. Completá tus datos y elegí tarjeta, transferencia o contra entrega.',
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

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}
