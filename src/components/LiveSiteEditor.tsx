import { useRef, useState } from 'react';
import {
  Type,
  Palette,
  Image as ImageIcon,
  FolderTree,
  Truck,
  Check,
  RotateCcw,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Eye,
  Save,
  X,
  Upload,
  Film,
  ExternalLink,
  Wallet,
  Link2Off,
  Lock,
} from 'lucide-react';
import {
  BannerFitOption,
  BannerHeightOption,
  BodyFontOption,
  DisplayFontOption,
  GridColumnsOption,
  HeroTitleSizeOption,
  MercadoPagoStatus,
  PaymentMethod,
  ProductAspectOption,
  SiteConfig,
  SiteTexts,
  SiteTheme,
  SocialHeightOption,
  SocialReelItem,
  UserRole,
} from '../types';
import {
  BODY_FONT_OPTIONS,
  DISPLAY_FONT_OPTIONS,
  THEME_PRESETS,
} from '../data/defaultSiteConfig';
import {
  PRESET_BANNER_IMAGES,
  buildWhatsAppUrl,
  extractLocalWhatsAppDigits,
  formatCurrency,
} from '../data/starterCatalog';
import { parseAndBuildSocialReelEmbed } from '../utils/socialReels';
import { SafeImage } from './SafeImage';

export type EditorSectionTab =
  | 'texts'
  | 'theme'
  | 'media'
  | 'categories'
  | 'shipping';

interface SiteConfigEditorContentProps {
  draftConfig: SiteConfig;
  onChangeDraft: (next: SiteConfig) => void;
  activeTab: EditorSectionTab;
  onTabChange: (tab: EditorSectionTab) => void;
  onSave: () => Promise<void>;
  onResetDefaults: () => void;
  saving: boolean;
  isDirty: boolean;
  saveFeedback?: string;
  userRole?: UserRole;
  mpStatus?: MercadoPagoStatus | null;
  mpLoading?: boolean;
  mpFeedback?: string;
  onConnectMercadoPago?: () => void;
  onDisconnectMercadoPago?: () => void;
}

const THEME_COLOR_FIELDS: { key: keyof SiteTheme; label: string }[] = [
  { key: 'primaryColor', label: 'Color principal (botones y acentos)' },
  { key: 'primaryHoverColor', label: 'Color principal activo / hover' },
  { key: 'canvasColor', label: 'Fondo general de la página' },
  { key: 'surfaceColor', label: 'Fondo de tarjetas y modales' },
  { key: 'borderColor', label: 'Líneas y bordes sutiles' },
  { key: 'textColor', label: 'Texto principal (títulos)' },
  { key: 'mutedTextColor', label: 'Texto secundario (descripciones)' },
  { key: 'accentPinkColor', label: 'Acento rosa pastel' },
  { key: 'mintColor', label: 'Acento menta / éxito' },
];

async function compressBannerImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen'));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Error procesando imagen');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 260000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SiteConfigEditorContent({
  draftConfig,
  onChangeDraft,
  activeTab,
  onTabChange,
  onSave,
  onResetDefaults,
  saving,
  isDirty,
  saveFeedback,
  userRole = 'admin',
  mpStatus = null,
  mpLoading = false,
  mpFeedback = '',
  onConnectMercadoPago,
  onDisconnectMercadoPago,
}: SiteConfigEditorContentProps) {
  const isSuperAdmin = userRole === 'superadmin';
  const [newCategoryName, setNewCategoryName] = useState('');
  const [bannerUploadError, setBannerUploadError] = useState('');
  const [newReelUrl, setNewReelUrl] = useState('');
  const [newReelTitle, setNewReelTitle] = useState('');
  const [newReelCaption, setNewReelCaption] = useState('');
  const [reelFormError, setReelFormError] = useState('');
  const bannerFileRef = useRef<HTMLInputElement | null>(null);

  const handleAddSocialReel = () => {
    setReelFormError('');
    const current = draftConfig.socialReels || [];
    if (current.length >= 12) {
      setReelFormError('Podés agregar hasta 12 Reels en el carrusel.');
      return;
    }
    const parsed = parseAndBuildSocialReelEmbed(newReelUrl);
    if (!parsed) {
      setReelFormError(
        'Pegá un enlace público válido de Reel o video de Instagram (instagram.com/reel/...) o Facebook (facebook.com/reel/... o fb.watch/...).'
      );
      return;
    }
    const cleanTitle =
      newReelTitle.trim().slice(0, 80) ||
      `Reel ${parsed.platform === 'instagram' ? 'Instagram' : 'Facebook'} #${current.length + 1}`;
    const item: SocialReelItem = {
      id: `reel-${Date.now().toString(36)}`,
      title: cleanTitle,
      platform: parsed.platform,
      url: parsed.canonicalUrl,
      caption: newReelCaption.trim().slice(0, 140),
    };
    onChangeDraft({
      ...draftConfig,
      socialReels: [...current, item],
    });
    setNewReelUrl('');
    setNewReelTitle('');
    setNewReelCaption('');
  };

  const handleMoveSocialReel = (index: number, direction: -1 | 1) => {
    const current = draftConfig.socialReels || [];
    const target = index + direction;
    if (target < 0 || target >= current.length) return;
    const updated = [...current];
    const [moved] = updated.splice(index, 1);
    updated.splice(target, 0, moved);
    onChangeDraft({
      ...draftConfig,
      socialReels: updated,
    });
  };

  const handleDeleteSocialReel = (index: number) => {
    const current = draftConfig.socialReels || [];
    onChangeDraft({
      ...draftConfig,
      socialReels: current.filter((_, idx) => idx !== index),
    });
  };

  const updateText = (key: keyof SiteTexts, value: string) => {
    onChangeDraft({
      ...draftConfig,
      texts: {
        ...draftConfig.texts,
        [key]: value,
      },
    });
  };

  const updateTheme = (key: keyof SiteTheme, value: string) => {
    onChangeDraft({
      ...draftConfig,
      theme: {
        ...draftConfig.theme,
        [key]: value,
      },
    });
  };

  const handleBannerFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBannerUploadError('');
    if (!file.type.startsWith('image/')) {
      setBannerUploadError('Seleccioná un archivo JPG, PNG o WebP.');
      return;
    }
    try {
      const dataUrl = await compressBannerImageFile(file);
      if (dataUrl.length > 350000) {
        setBannerUploadError(
          'La imagen supera el límite recomendado. Probá una foto más liviana.'
        );
        return;
      }
      onChangeDraft({
        ...draftConfig,
        media: { ...draftConfig.media, bannerUrl: dataUrl },
      });
    } catch {
      setBannerUploadError('No pudimos cargar esa foto desde tu dispositivo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCategory = () => {
    const clean = newCategoryName.trim().slice(0, 40);
    if (clean.length < 2) return;
    if (
      draftConfig.categories.some(
        (c) => c.toLowerCase() === clean.toLowerCase()
      )
    ) {
      setNewCategoryName('');
      return;
    }
    if (draftConfig.categories.length >= 20) return;
    onChangeDraft({
      ...draftConfig,
      categories: [...draftConfig.categories, clean],
    });
    setNewCategoryName('');
  };

  const handleRenameCategory = (index: number, value: string) => {
    const updated = [...draftConfig.categories];
    updated[index] = value.slice(0, 40);
    onChangeDraft({
      ...draftConfig,
      categories: updated,
    });
  };

  const handleMoveCategory = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draftConfig.categories.length) return;
    const updated = [...draftConfig.categories];
    const [item] = updated.splice(index, 1);
    updated.splice(target, 0, item);
    onChangeDraft({
      ...draftConfig,
      categories: updated,
    });
  };

  const handleDeleteCategory = (index: number) => {
    if (draftConfig.categories.length <= 1) return;
    onChangeDraft({
      ...draftConfig,
      categories: draftConfig.categories.filter((_, idx) => idx !== index),
    });
  };

  const tabBtnClass = (tab: EditorSectionTab) =>
    `inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      activeTab === tab
        ? 'bg-[var(--sk-primary)] text-white'
        : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
    }`;

  return (
    <div className="space-y-4">
      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onTabChange('texts')}
          className={tabBtnClass('texts')}
        >
          <Type className="w-3.5 h-3.5" />
          <span>Textos</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('shipping')}
          className={tabBtnClass('shipping')}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Envío, Pagos y WhatsApp</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('theme')}
          className={tabBtnClass('theme')}
        >
          <Palette className="w-3.5 h-3.5" />
          <span>Colores y Fuente</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('media')}
          className={tabBtnClass('media')}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Fotos y Tamaños</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('categories')}
          className={tabBtnClass('categories')}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Categorías ({draftConfig.categories.length})</span>
        </button>
      </div>

      {/* PANEL 1: TEXTS */}
      {activeTab === 'texts' && (
        <div className="space-y-4">
          <div className="p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
              Barra superior y menú de navegación
            </p>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Cinta de aviso superior (opcional, dejá vacío para ocultarla)
              </label>
              <input
                type="text"
                maxLength={140}
                value={draftConfig.texts.announcementText}
                onChange={(e) => updateText('announcementText', e.target.value)}
                placeholder="Ej: Envíos a todo el país · Pedidos personalizados"
                className="w-full px-3 py-2 min-h-[38px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[var(--sk-muted)] mb-1">
                  Enlace Catálogo
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={draftConfig.texts.navCatalogLabel}
                  onChange={(e) => updateText('navCatalogLabel', e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs text-[var(--sk-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--sk-muted)] mb-1">
                  Enlace Comunidad
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={draftConfig.texts.navCommunityLabel}
                  onChange={(e) =>
                    updateText('navCommunityLabel', e.target.value)
                  }
                  className="w-full px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs text-[var(--sk-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--sk-muted)] mb-1">
                  Enlace Pedidos
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={draftConfig.texts.navOrdersLabel}
                  onChange={(e) => updateText('navOrdersLabel', e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs text-[var(--sk-text)]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Nombre de marca (barra superior y pie)
              </label>
              <input
                type="text"
                maxLength={80}
                value={draftConfig.brandName}
                onChange={(e) =>
                  onChangeDraft({ ...draftConfig, brandName: e.target.value })
                }
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Epígrafe superior (Kicker portada)
              </label>
              <input
                type="text"
                maxLength={100}
                value={draftConfig.texts.heroKicker}
                onChange={(e) => updateText('heroKicker', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Título principal de portada
            </label>
            <input
              type="text"
              maxLength={160}
              value={draftConfig.texts.heroTitle}
              onChange={(e) => updateText('heroTitle', e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Tipografía del título de página
              </label>
              <select
                value={draftConfig.displayFont}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    displayFont: e.target.value as DisplayFontOption,
                  })
                }
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] cursor-pointer"
              >
                {DISPLAY_FONT_OPTIONS.map((fontOpt) => (
                  <option key={fontOpt.id} value={fontOpt.id}>
                    {fontOpt.label} — {fontOpt.tag}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Tamaño del título principal
              </label>
              <select
                value={draftConfig.heroTitleSize}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    heroTitleSize: e.target.value as HeroTitleSizeOption,
                  })
                }
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] cursor-pointer"
              >
                <option value="compact">Compacto</option>
                <option value="normal">Normal (equilibrado)</option>
                <option value="large">Grande (protagonista)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Subtítulo descriptivo de portada
            </label>
            <textarea
              rows={2}
              maxLength={320}
              value={draftConfig.texts.heroSubtitle}
              onChange={(e) => updateText('heroSubtitle', e.target.value)}
              className="w-full px-3 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Botón primario portada
              </label>
              <input
                type="text"
                maxLength={60}
                value={draftConfig.texts.heroPrimaryCta}
                onChange={(e) => updateText('heroPrimaryCta', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Botón secundario portada
              </label>
              <input
                type="text"
                maxLength={60}
                value={draftConfig.texts.heroSecondaryCta}
                onChange={(e) => updateText('heroSecondaryCta', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
          </div>

          {/* 4 Trust Pillars */}
          <div className="pt-3 border-t border-[var(--sk-border)]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2.5">
              4 Bloques de confianza en portada
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([1, 2, 3, 4] as const).map((idx) => {
                const titleKey = `trust${idx}Title` as keyof SiteTexts;
                const descKey = `trust${idx}Desc` as keyof SiteTexts;
                return (
                  <div
                    key={idx}
                    className="p-3 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl space-y-2"
                  >
                    <input
                      type="text"
                      maxLength={60}
                      value={draftConfig.texts[titleKey]}
                      onChange={(e) => updateText(titleKey, e.target.value)}
                      placeholder={`Título bloque ${idx}`}
                      className="w-full px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs font-semibold text-[var(--sk-text)]"
                    />
                    <textarea
                      rows={2}
                      maxLength={160}
                      value={draftConfig.texts[descKey]}
                      onChange={(e) => updateText(descKey, e.target.value)}
                      placeholder={`Descripción bloque ${idx}`}
                      className="w-full px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs text-[var(--sk-muted)] resize-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Catalog & Social Texts */}
          <div className="pt-3 border-t border-[var(--sk-border)] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Epígrafe del catálogo
              </label>
              <input
                type="text"
                maxLength={80}
                value={draftConfig.texts.catalogKicker}
                onChange={(e) => updateText('catalogKicker', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Título del catálogo
              </label>
              <input
                type="text"
                maxLength={120}
                value={draftConfig.texts.catalogTitle}
                onChange={(e) => updateText('catalogTitle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Subtítulo del catálogo
              </label>
              <input
                type="text"
                maxLength={180}
                value={draftConfig.texts.catalogSubtitle}
                onChange={(e) => updateText('catalogSubtitle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Texto del buscador del catálogo
              </label>
              <input
                type="text"
                maxLength={80}
                value={draftConfig.texts.searchPlaceholder}
                onChange={(e) =>
                  updateText('searchPlaceholder', e.target.value)
                }
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Epígrafe comunidad / redes
              </label>
              <input
                type="text"
                maxLength={80}
                value={draftConfig.texts.socialKicker}
                onChange={(e) => updateText('socialKicker', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Título sección redes
              </label>
              <input
                type="text"
                maxLength={120}
                value={draftConfig.texts.socialTitle}
                onChange={(e) => updateText('socialTitle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Descripción sección comunidad / redes
              </label>
              <input
                type="text"
                maxLength={220}
                value={draftConfig.texts.socialDescription}
                onChange={(e) =>
                  updateText('socialDescription', e.target.value)
                }
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Usuario Instagram
              </label>
              <input
                type="text"
                maxLength={60}
                value={draftConfig.texts.instagramHandle}
                onChange={(e) => updateText('instagramHandle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                URL Instagram
              </label>
              <input
                type="url"
                maxLength={200}
                value={draftConfig.texts.instagramUrl}
                onChange={(e) => updateText('instagramUrl', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Nombre Facebook
              </label>
              <input
                type="text"
                maxLength={60}
                value={draftConfig.texts.facebookName}
                onChange={(e) => updateText('facebookName', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                URL Facebook
              </label>
              <input
                type="url"
                maxLength={200}
                value={draftConfig.texts.facebookUrl}
                onChange={(e) => updateText('facebookUrl', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Texto del pie de página (Footer)
              </label>
              <input
                type="text"
                maxLength={140}
                value={draftConfig.texts.footerSubtitle}
                onChange={(e) => updateText('footerSubtitle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Nota adicional del pie (Footer)
              </label>
              <input
                type="text"
                maxLength={140}
                value={draftConfig.texts.footerNote}
                onChange={(e) => updateText('footerNote', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              />
            </div>
          </div>

          {/* Reels Carousel Manager (100% free official Instagram & Facebook embeds) */}
          <div className="pt-4 border-t border-[var(--sk-border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5" />
                  <span>Carrusel de Reels (Instagram o Facebook · 100% gratis)</span>
                </p>
                <p className="text-[11px] text-[var(--sk-muted)] mt-0.5">
                  En Instagram o Facebook tocá <strong>Compartir → Copiar enlace</strong> en un Reel público y pegalo aquí (máximo 12). No requiere apps ni servicios pagos.
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--sk-muted)]">
                {(draftConfig.socialReels || []).length}/12
              </span>
            </div>

            <div className="p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--sk-text)] mb-1">
                    Enlace del Reel público (Instagram o Facebook)
                  </label>
                  <input
                    type="url"
                    maxLength={400}
                    value={newReelUrl}
                    onChange={(e) => setNewReelUrl(e.target.value)}
                    placeholder="https://www.instagram.com/reel/... o https://www.facebook.com/reel/..."
                    className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--sk-text)] mb-1">
                    Título corto del Reel
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={newReelTitle}
                    onChange={(e) => setNewReelTitle(e.target.value)}
                    placeholder="Ej: Nueva cartuchera lavanda"
                    className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--sk-text)] mb-1">
                    Descripción breve (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={newReelCaption}
                    onChange={(e) => setNewReelCaption(e.target.value)}
                    placeholder="Ej: Mirá el paso a paso en nuestro taller"
                    className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)]"
                  />
                </div>
              </div>

              {reelFormError && (
                <p className="text-xs text-[#9E2A4D]">{reelFormError}</p>
              )}

              <button
                type="button"
                onClick={handleAddSocialReel}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Reel al carrusel</span>
              </button>
            </div>

            {(draftConfig.socialReels || []).length > 0 && (
              <div className="space-y-2">
                {(draftConfig.socialReels || []).map((reel, idx) => (
                  <div
                    key={reel.id}
                    className="p-2.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[10px] font-semibold uppercase text-[var(--sk-primary)]">
                          {reel.platform}
                        </span>
                        <p className="text-xs font-semibold text-[var(--sk-text)] truncate">
                          {reel.title}
                        </p>
                      </div>
                      <p className="text-[11px] font-mono text-[var(--sk-muted)] truncate mt-0.5">
                        {reel.url}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={reel.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir enlace"
                        className="w-8 h-8 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] flex items-center justify-center text-[var(--sk-muted)] hover:text-[var(--sk-primary)]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleMoveSocialReel(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Subir reel"
                        className="w-8 h-8 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] flex items-center justify-center text-[var(--sk-muted)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSocialReel(idx, 1)}
                        disabled={idx === (draftConfig.socialReels || []).length - 1}
                        aria-label="Bajar reel"
                        className="w-8 h-8 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] flex items-center justify-center text-[var(--sk-muted)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSocialReel(idx)}
                        aria-label="Quitar reel"
                        className="w-8 h-8 rounded-lg border border-[#EBC7D3] bg-[#FDF1F4] flex items-center justify-center text-[#9E2A4D] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL: SHIPPING & WHATSAPP */}
      {activeTab === 'shipping' && (
        <div className="space-y-5">
          <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                Configuración de envíos
              </p>
              <p className="text-xs text-[var(--sk-muted)] mt-0.5">
                Definí el importe del envío aplicado en la bolsa de compras y en el checkout.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Importe del envío (ARS)
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step={100}
                  value={draftConfig.shippingCost}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      shippingCost: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm font-mono tabular-nums text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
                <p className="text-[11px] text-[var(--sk-muted)] mt-1">
                  Ingresá <strong>0</strong> si querés ofrecer envío gratis en toda la tienda.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Envío gratis a partir de (ARS)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000000}
                  step={500}
                  value={draftConfig.freeShippingThreshold}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      freeShippingThreshold: Math.max(
                        0,
                        Number(e.target.value) || 0
                      ),
                    })
                  }
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm font-mono tabular-nums text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
                <p className="text-[11px] text-[var(--sk-muted)] mt-1">
                  Poné <strong>0</strong> para cobrar siempre el importe fijo de envío sin mínimo bonificado.
                </p>
              </div>
            </div>

            <div className="text-xs text-[var(--sk-text)] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl px-3.5 py-2.5">
              Vista previa:{' '}
              {draftConfig.shippingCost === 0 ? (
                <strong className="text-[var(--sk-mint)]">
                  Envío gratis en todos los pedidos.
                </strong>
              ) : draftConfig.freeShippingThreshold > 0 ? (
                <span>
                  Envío{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(draftConfig.shippingCost)}
                  </strong>{' '}
                  · Gratis superando{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(draftConfig.freeShippingThreshold)}
                  </strong>
                  .
                </span>
              ) : (
                <span>
                  Envío fijo{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(draftConfig.shippingCost)}
                  </strong>
                  .
                </span>
              )}
            </div>
          </div>

          <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                WhatsApp de contacto directo
              </p>
              <p className="text-xs text-[var(--sk-muted)] mt-0.5">
                Los botones de WhatsApp en portada, comunidad, pie de página y confirmación de compra abrirán un chat directo con este número.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Número de WhatsApp (código de área + número)
                </label>
                <div className="flex items-stretch rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface)] overflow-hidden focus-within:border-[var(--sk-primary)]">
                  <span
                    className="inline-flex items-center px-3 bg-[var(--sk-canvas)] border-r border-[var(--sk-border)] text-xs font-mono font-semibold text-[var(--sk-primary)] select-none shrink-0"
                    title="Prefijo internacional fijo para Argentina WhatsApp"
                  >
                    +54 9
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    value={extractLocalWhatsAppDigits(
                      draftConfig.texts.whatsappNumber
                    )}
                    onChange={(e) => {
                      const localOnly = e.target.value
                        .replace(/\D/g, '')
                        .replace(/^0+/, '')
                        .slice(0, 15);
                      updateText('whatsappNumber', localOnly);
                    }}
                    placeholder="1155550192 (sin 0 ni 15)"
                    className="w-full px-3 py-2.5 min-h-[42px] bg-transparent text-sm font-mono text-[var(--sk-text)] focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-[var(--sk-muted)] mt-1">
                  El código de país <strong className="font-mono">549</strong> ya está fijo automáticamente. Escribí solo código de área + número (ej: <span className="font-mono">1155550192</span> o <span className="font-mono">3514123456</span>).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Mensaje inicial predeterminado
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={draftConfig.texts.whatsappGreeting}
                  onChange={(e) =>
                    updateText('whatsappGreeting', e.target.value)
                  }
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
              </div>
            </div>

            <div className="text-xs text-[var(--sk-muted)] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl px-3.5 py-2.5 truncate">
              Enlace activo:{' '}
              <span className="font-mono text-[var(--sk-text)]">
                {buildWhatsAppUrl(
                  draftConfig.texts.whatsappNumber,
                  draftConfig.texts.whatsappGreeting
                )}
              </span>
            </div>
          </div>

          {/* Mercado Pago OAuth (moved inside Envío, Pagos y WhatsApp; Redirect URI intentionally hidden) */}
          <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E8F4FD] text-[#009EE3] flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                    Mercado Pago OAuth (Cobro automático)
                  </p>
                  <p className="text-xs text-[var(--sk-muted)] mt-0.5">
                    {mpStatus?.connected
                      ? `Conectado a ${mpStatus.nickname || 'Mercado Pago'}${mpStatus.sellerId ? ` (ID ${mpStatus.sellerId})` : ''}`
                      : mpStatus?.configured
                        ? 'Credenciales activas. Vinculá la cuenta de vendedor para automatizar cobros y devoluciones.'
                        : mpStatus === null
                          ? 'Consultando estado de Mercado Pago...'
                          : 'Agregá MERCADOPAGO_CLIENT_ID y MERCADOPAGO_CLIENT_SECRET en tu servidor para habilitar OAuth.'}
                  </p>
                </div>
              </div>

              {isSuperAdmin ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[11px] font-medium text-[var(--sk-muted)]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Administrado por Admin</span>
                </span>
              ) : mpStatus?.connected ? (
                <button
                  type="button"
                  disabled={mpLoading || !onDisconnectMercadoPago}
                  onClick={onDisconnectMercadoPago}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#FDF1F4] border border-[#EBC7D3] text-[#9E2A4D] text-xs font-medium rounded-xl cursor-pointer disabled:opacity-60"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  <span>Desconectar</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={mpLoading || !onConnectMercadoPago}
                  onClick={onConnectMercadoPago}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#009EE3] hover:bg-[#0086C3] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {mpLoading ? 'Conectando...' : 'Conectar con Mercado Pago'}
                  </span>
                </button>
              )}
            </div>

            {isSuperAdmin && (
              <p className="text-[11px] text-[var(--sk-muted)] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl px-3 py-2">
                La cuenta Superadmin no puede vincular, desvincular ni modificar datos de cobro de los administradores.
              </p>
            )}

            {mpFeedback && (
              <p className="text-xs font-medium text-[var(--sk-primary)]">
                {mpFeedback}
              </p>
            )}
          </div>

          <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                  Control de métodos de pago en tienda
                </p>
                <p className="text-xs text-[var(--sk-muted)] mt-0.5">
                  {isSuperAdmin
                    ? 'Solo lectura para Superadmin. Cada administrador habilita o bloquea sus medios de cobro.'
                    : 'Habilitá o bloqueá cada medio de pago disponible al finalizar la compra.'}
                </p>
              </div>
              {isSuperAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sk-muted)]">
                  <Lock className="w-3 h-3" />
                  <span>Solo Admin</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    key: 'mercadopago',
                    label: 'Mercado Pago (OAuth)',
                    desc: 'Cobro automático y devoluciones en línea',
                  },
                  {
                    key: 'transfer',
                    label: 'Transferencia (CBU / Alias)',
                    desc: 'Con envío de comprobante y confirmación admin',
                  },
                  {
                    key: 'card',
                    label: 'Tarjeta de débito / crédito',
                    desc: 'Ingreso manual de tarjeta en checkout',
                  },
                  {
                    key: 'cod',
                    label: 'Pago contra entrega',
                    desc: 'Efectivo o transferencia al recibir',
                  },
                ] as { key: PaymentMethod; label: string; desc: string }[]
              ).map((pm) => {
                const enabled = Boolean(
                  draftConfig.enabledPaymentMethods?.[pm.key]
                );
                return (
                  <div
                    key={pm.key}
                    className="flex items-center justify-between gap-3 p-3 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--sk-text)] truncate">
                        {pm.label}
                      </p>
                      <p className="text-[11px] text-[var(--sk-muted)] truncate">
                        {pm.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isSuperAdmin}
                      onClick={() => {
                        if (isSuperAdmin) return;
                        onChangeDraft({
                          ...draftConfig,
                          enabledPaymentMethods: {
                            ...draftConfig.enabledPaymentMethods,
                            [pm.key]: !enabled,
                          },
                        });
                      }}
                      className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                        isSuperAdmin
                          ? 'opacity-65 cursor-not-allowed'
                          : 'cursor-pointer'
                      } ${
                        enabled
                          ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                          : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
                      }`}
                    >
                      {enabled ? 'Habilitado' : 'Bloqueado'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                  Cuenta para Transferencia (CBU / Alias)
                </p>
                <p className="text-xs text-[var(--sk-muted)] mt-0.5">
                  {isSuperAdmin
                    ? 'Los datos bancarios de cobro pertenecen a los administradores y no pueden editarse desde Superadmin.'
                    : 'Estos datos se muestran al cliente cuando elige pagar por transferencia bancaria.'}
                </p>
              </div>
              {isSuperAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sk-muted)]">
                  <Lock className="w-3 h-3" />
                  <span>Protegido</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Alias bancario / Billetera
                </label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={isSuperAdmin}
                  value={draftConfig.bankTransferAlias}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      bankTransferAlias: e.target.value,
                    })
                  }
                  placeholder="SKARLATA.DYA.COSTURA"
                  className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] disabled:opacity-65 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  CBU / CVU (22 dígitos)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={isSuperAdmin}
                  value={draftConfig.bankTransferCbu}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      bankTransferCbu: e.target.value,
                    })
                  }
                  placeholder="00000031000..."
                  className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] disabled:opacity-65 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Titular / Banco
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={isSuperAdmin}
                  value={draftConfig.bankTransferHolder}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      bankTransferHolder: e.target.value,
                    })
                  }
                  placeholder="Skarlata DyA · Banco / MP"
                  className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] disabled:opacity-65 disabled:cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 2: THEME COLORS & DISPLAY FONT */}
      {activeTab === 'theme' && (
        <div className="space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2">
              Tipografía principal de títulos (7 estilos)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {DISPLAY_FONT_OPTIONS.map((fontOpt) => {
                const selected = draftConfig.displayFont === fontOpt.id;
                return (
                  <button
                    key={fontOpt.id}
                    type="button"
                    onClick={() =>
                      onChangeDraft({ ...draftConfig, displayFont: fontOpt.id })
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--sk-primary)] bg-[var(--sk-canvas)] ring-1 ring-[var(--sk-primary)]'
                        : 'border-[var(--sk-border)] bg-[var(--sk-surface)]'
                    }`}
                  >
                    <p
                      className="text-xl font-bold text-[var(--sk-text)] leading-tight"
                      style={{ fontFamily: fontOpt.stack }}
                    >
                      {draftConfig.brandName || 'Skarlata DyA'}
                    </p>
                    <p className="text-[11px] font-medium text-[var(--sk-text)] mt-1">
                      {fontOpt.label}
                    </p>
                    <p className="text-[11px] text-[var(--sk-muted)]">
                      {fontOpt.tag}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2">
                Tamaño del título principal
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'compact', label: 'Compacto' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'large', label: 'Grande' },
                  ] as { id: HeroTitleSizeOption; label: string }[]
                ).map((sizeOpt) => {
                  const active = draftConfig.heroTitleSize === sizeOpt.id;
                  return (
                    <button
                      key={sizeOpt.id}
                      type="button"
                      onClick={() =>
                        onChangeDraft({
                          ...draftConfig,
                          heroTitleSize: sizeOpt.id,
                        })
                      }
                      className={`py-2 px-2.5 rounded-xl border text-xs font-medium cursor-pointer ${
                        active
                          ? 'bg-[var(--sk-primary)] border-[var(--sk-primary)] text-white'
                          : 'bg-[var(--sk-surface)] border-[var(--sk-border)] text-[var(--sk-text)]'
                      }`}
                    >
                      {sizeOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2">
                Tipografía de textos y descripciones
              </label>
              <div className="grid grid-cols-3 gap-2">
                {BODY_FONT_OPTIONS.map((bodyOpt) => {
                  const active = draftConfig.bodyFont === bodyOpt.id;
                  return (
                    <button
                      key={bodyOpt.id}
                      type="button"
                      onClick={() =>
                        onChangeDraft({
                          ...draftConfig,
                          bodyFont: bodyOpt.id as BodyFontOption,
                        })
                      }
                      style={{ fontFamily: bodyOpt.stack }}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-medium cursor-pointer truncate ${
                        active
                          ? 'bg-[var(--sk-primary)] border-[var(--sk-primary)] text-white'
                          : 'bg-[var(--sk-surface)] border-[var(--sk-border)] text-[var(--sk-text)]'
                      }`}
                    >
                      {bodyOpt.label.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2">
              Paletas listas en 1 clic
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() =>
                    onChangeDraft({ ...draftConfig, theme: preset.theme })
                  }
                  className="p-2.5 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface)] hover:border-[var(--sk-primary)] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <span
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.theme.primaryColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.theme.accentPinkColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.theme.mintColor }}
                    />
                  </div>
                  <p className="text-xs font-medium text-[var(--sk-text)] truncate">
                    {preset.name}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2.5">
              Personalizar cada color del sitio
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_COLOR_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="flex items-center justify-between gap-3 p-2.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--sk-text)] truncate">
                      {field.label}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--sk-muted)] uppercase">
                      {draftConfig.theme[field.key]}
                    </p>
                  </div>
                  <input
                    type="color"
                    value={draftConfig.theme[field.key]}
                    onChange={(e) => updateTheme(field.key, e.target.value)}
                    className="w-9 h-9 rounded-lg border border-[var(--sk-border)] bg-transparent cursor-pointer shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PANEL 3: MEDIA & PHOTO SIZES */}
      {activeTab === 'media' && (
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                Imagen del banner superior
              </label>
              <input
                ref={bannerFileRef}
                type="file"
                accept="image/*"
                onChange={handleBannerFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => bannerFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Subir banner desde archivo local</span>
              </button>
            </div>
            {bannerUploadError && (
              <p className="text-xs text-[#9E2A4D] mb-2">{bannerUploadError}</p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-2.5">
              {PRESET_BANNER_IMAGES.map((img) => (
                <button
                  key={img.url}
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      ...draftConfig,
                      media: { ...draftConfig.media, bannerUrl: img.url },
                    })
                  }
                  title={img.label}
                  className={`aspect-[16/10] rounded-xl overflow-hidden border-2 cursor-pointer ${
                    draftConfig.media.bannerUrl === img.url
                      ? 'border-[var(--sk-primary)]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={img.url}
                    alt={img.label}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={350000}
              value={
                draftConfig.media.bannerUrl.startsWith('data:')
                  ? ''
                  : draftConfig.media.bannerUrl
              }
              onChange={(e) =>
                onChangeDraft({
                  ...draftConfig,
                  media: { ...draftConfig.media, bannerUrl: e.target.value },
                })
              }
              placeholder={
                draftConfig.media.bannerUrl.startsWith('data:')
                  ? 'Foto local cargada (o pegá una URL https://... para reemplazarla)'
                  : '/assets/aistudio/... o https://...'
              }
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Tamaño / altura del banner superior
              </label>
              <select
                value={draftConfig.media.bannerHeight}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    media: {
                      ...draftConfig.media,
                      bannerHeight: e.target.value as BannerHeightOption,
                      bannerCustomHeight: 0,
                    },
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              >
                <option value="natural">Proporción original completa</option>
                <option value="compact">Compacto (hasta 240 px)</option>
                <option value="medium">Mediano (hasta 380 px)</option>
                <option value="tall">Grande (hasta 520 px)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Altura exacta del banner (o arrastrá el borde con el mouse)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={160}
                  max={680}
                  value={draftConfig.media.bannerCustomHeight || 320}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      media: {
                        ...draftConfig.media,
                        bannerCustomHeight: Number(e.target.value),
                      },
                    })
                  }
                  className="flex-1 accent-[var(--sk-primary)]"
                />
                <span className="text-xs font-mono tabular-nums text-[var(--sk-text)] w-14 text-right">
                  {draftConfig.media.bannerCustomHeight > 0
                    ? `${draftConfig.media.bannerCustomHeight}px`
                    : 'Auto'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Encuadre de foto del banner
              </label>
              <select
                value={draftConfig.media.bannerFit}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    media: {
                      ...draftConfig.media,
                      bannerFit: e.target.value as BannerFitOption,
                    },
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              >
                <option value="cover">Llenar ancho (recorte suave)</option>
                <option value="contain">Mostrar imagen entera sin recortar</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Proporción de fotos del catálogo
              </label>
              <select
                value={draftConfig.media.productAspect}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    media: {
                      ...draftConfig.media,
                      productAspect: e.target.value as ProductAspectOption,
                      productPhotoHeight: 0,
                    },
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              >
                <option value="4/3">Horizontal clásico (4:3)</option>
                <option value="1/1">Cuadrado (1:1)</option>
                <option value="3/4">Vertical alto (3:4)</option>
                <option value="16/9">Panorámico compacto (16:9)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Altura exacta fotos de productos (o arrastrá en tienda)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={150}
                  max={480}
                  value={draftConfig.media.productPhotoHeight || 240}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draftConfig,
                      media: {
                        ...draftConfig.media,
                        productPhotoHeight: Number(e.target.value),
                      },
                    })
                  }
                  className="flex-1 accent-[var(--sk-primary)]"
                />
                <span className="text-xs font-mono tabular-nums text-[var(--sk-text)] w-14 text-right">
                  {draftConfig.media.productPhotoHeight > 0
                    ? `${draftConfig.media.productPhotoHeight}px`
                    : 'Auto'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Columnas de catálogo en escritorio
              </label>
              <select
                value={draftConfig.media.gridColumns}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    media: {
                      ...draftConfig.media,
                      gridColumns: Number(e.target.value) as GridColumnsOption,
                    },
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              >
                <option value={2}>2 columnas (fotos grandes)</option>
                <option value={3}>3 columnas (equilibrado)</option>
                <option value={4}>4 columnas (vista compacta)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
                Altura del carrusel de Reels en Comunidad / Redes
              </label>
              <select
                value={draftConfig.media.socialImageHeight}
                onChange={(e) =>
                  onChangeDraft({
                    ...draftConfig,
                    media: {
                      ...draftConfig.media,
                      socialImageHeight: e.target.value as SocialHeightOption,
                    },
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
              >
                <option value="compact">Compacta (360 px)</option>
                <option value="medium">Mediana (430 px)</option>
                <option value="tall">Alta (500 px)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 4: CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={40}
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCategory();
                }
              }}
              placeholder="Nueva categoría (ej: Materos, Mochilas...)"
              className="flex-1 px-3.5 py-2 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
            <button
              type="button"
              onClick={handleAddCategory}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar</span>
            </button>
          </div>

          <div className="space-y-2">
            {draftConfig.categories.map((cat, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 p-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl"
              >
                <input
                  type="text"
                  maxLength={40}
                  value={cat}
                  onChange={(e) => handleRenameCategory(idx, e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMoveCategory(idx, -1)}
                  aria-label="Subir categoría"
                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] text-[var(--sk-muted)] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === draftConfig.categories.length - 1}
                  onClick={() => handleMoveCategory(idx, 1)}
                  aria-label="Bajar categoría"
                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] text-[var(--sk-muted)] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={draftConfig.categories.length <= 1}
                  onClick={() => handleDeleteCategory(idx)}
                  aria-label="Eliminar categoría"
                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] text-[#9E2A4D] disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--sk-muted)]">
            Mínimo 1 categoría. Los cambios en categorías actualizan al instante los filtros de la tienda y el selector de productos.
          </p>
        </div>
      )}

      {/* Save & Reset Bar */}
      <div className="pt-4 border-t border-[var(--sk-border)] flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[var(--sk-muted)] hover:text-[var(--sk-text)] rounded-xl cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restaurar valores iniciales</span>
        </button>

        <div className="flex items-center gap-3">
          {saveFeedback && (
            <span className="text-xs font-medium text-[var(--sk-mint)] inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              {saveFeedback}
            </span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Publicando...'
                : isDirty
                  ? 'Guardar y publicar'
                  : 'Publicado al día'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface LiveSiteEditorProps {
  draftConfig: SiteConfig;
  onChangeDraft: (next: SiteConfig) => void;
  activeTab: EditorSectionTab;
  onTabChange: (tab: EditorSectionTab) => void;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  onSave: () => Promise<void>;
  onFinishToReadyMode: () => Promise<void>;
  onDiscardDraft: () => void;
  onResetDefaults: () => void;
  saving: boolean;
  isDirty: boolean;
  saveFeedback: string;
  userRole?: UserRole;
  mpStatus?: MercadoPagoStatus | null;
  mpLoading?: boolean;
  mpFeedback?: string;
  onConnectMercadoPago?: () => void;
  onDisconnectMercadoPago?: () => void;
}

export function LiveSiteEditor({
  draftConfig,
  onChangeDraft,
  activeTab,
  onTabChange,
  isDrawerOpen,
  onToggleDrawer,
  onSave,
  onFinishToReadyMode,
  onDiscardDraft,
  onResetDefaults,
  saving,
  isDirty,
  saveFeedback,
  userRole = 'admin',
  mpStatus = null,
  mpLoading = false,
  mpFeedback = '',
  onConnectMercadoPago,
  onDisconnectMercadoPago,
}: LiveSiteEditorProps) {
  return (
    <div className="fixed bottom-16 md:bottom-4 right-3 left-3 md:left-auto md:w-[560px] z-40">
      {/* Collapsible Full Editor Panel */}
      {isDrawerOpen && (
        <div className="mb-2.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[72vh]">
          <div className="px-4 py-3 border-b border-[var(--sk-border)] bg-[var(--sk-canvas)] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                Editor visual en vivo
              </p>
              <p className="text-xs text-[var(--sk-muted)]">
                Arrastrá fotos o bordes con el mouse sobre la tienda o editá aquí
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {isDirty && (
                <button
                  type="button"
                  onClick={onDiscardDraft}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-lg cursor-pointer"
                >
                  Descartar
                </button>
              )}
              <button
                type="button"
                onClick={onToggleDrawer}
                aria-label="Minimizar panel de edición"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--sk-muted)] hover:bg-[var(--sk-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 overflow-y-auto">
            <SiteConfigEditorContent
              draftConfig={draftConfig}
              onChangeDraft={onChangeDraft}
              activeTab={activeTab}
              onTabChange={onTabChange}
              onSave={onSave}
              onResetDefaults={onResetDefaults}
              saving={saving}
              isDirty={isDirty}
              saveFeedback={saveFeedback}
              userRole={userRole}
              mpStatus={mpStatus}
              mpLoading={mpLoading}
              mpFeedback={mpFeedback}
              onConnectMercadoPago={onConnectMercadoPago}
              onDisconnectMercadoPago={onDisconnectMercadoPago}
            />
          </div>
        </div>
      )}

      {/* Rapid Floating Dock: Edit Mode <-> Ready Mode */}
      <div className="bg-[var(--sk-surface)]/95 backdrop-blur-md border-2 border-[var(--sk-primary)] rounded-2xl px-3.5 py-2.5 shadow-lg flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleDrawer}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--sk-text)] cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--sk-primary)] animate-pulse" />
          <span>Modo Edición</span>
          {isDrawerOpen ? (
            <ChevronDown className="w-4 h-4 text-[var(--sk-muted)]" />
          ) : (
            <ChevronUp className="w-4 h-4 text-[var(--sk-muted)]" />
          )}
        </button>

        <div className="flex items-center gap-2">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-xs font-medium text-[var(--sk-text)] rounded-xl cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
              <span>{saving ? 'Guardando...' : 'Guardar'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onFinishToReadyMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] bg-[var(--sk-mint)] hover:opacity-90 text-white text-xs font-semibold rounded-xl transition-opacity cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>
              {saving
                ? 'Publicando...'
                : isDirty
                  ? 'Guardar y Modo Listo'
                  : 'Pasar a Modo Listo'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
