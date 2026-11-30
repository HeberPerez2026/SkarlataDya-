import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Instagram,
  Facebook,
  MessageCircle,
  Share2,
  Check,
  ExternalLink,
  Pencil,
  PlayCircle,
  Lock,
  Crown,
  Clock,
  Sparkles,
  CheckCircle2,
  X,
  Scissors,
  Loader2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Film,
} from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import {
  SOCIAL_HIGHLIGHTS,
  buildWhatsAppUrl,
  formatCurrency,
} from '../data/starterCatalog';
import {
  SiteConfig,
  Workshop,
  WorkshopEnrollment,
  WorkshopMembership,
  WorkshopOrder,
} from '../types';
import { SafeImage } from './SafeImage';
import { EditorSectionTab } from './LiveSiteEditor';
import {
  WorkshopCheckoutModal,
  WorkshopCheckoutTarget,
} from './WorkshopCheckoutModal';
import { getYouTubeEmbedUrl } from '../utils/youtube';
import { parseAndBuildSocialReelEmbed } from '../utils/socialReels';

interface SocialCommunitySectionProps {
  siteConfig: SiteConfig;
  user: User | null;
  canEdit: boolean;
  editMode: boolean;
  onEditSection: (tab: EditorSectionTab) => void;
  onManageWorkshops?: () => void;
}

function getMembershipExpiryMs(expiresAt: unknown): number {
  if (!expiresAt) return 0;
  if (
    typeof expiresAt === 'object' &&
    expiresAt !== null &&
    'toMillis' in expiresAt &&
    typeof (expiresAt as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (expiresAt as { toMillis: () => number }).toMillis();
  }
  if (
    typeof expiresAt === 'object' &&
    expiresAt !== null &&
    'seconds' in expiresAt
  ) {
    return Number((expiresAt as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

function formatDateShort(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function SocialCommunitySection({
  siteConfig,
  user,
  canEdit,
  editMode,
  onEditSection,
  onManageWorkshops,
}: SocialCommunitySectionProps) {
  const [activeHighlightId, setActiveHighlightId] = useState(
    SOCIAL_HIGHLIGHTS[0].id
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [activeReelIndex, setActiveReelIndex] = useState(0);

  // Workshops & Student Entitlements
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [enrollments, setEnrollments] = useState<WorkshopEnrollment[]>([]);
  const [membership, setMembership] = useState<WorkshopMembership | null>(null);
  const [workshopOrders, setWorkshopOrders] = useState<WorkshopOrder[]>([]);

  // Checkout & Video Player Modal states
  const [checkoutTarget, setCheckoutTarget] =
    useState<WorkshopCheckoutTarget | null>(null);
  const [playerState, setPlayerState] = useState<{
    workshop: Workshop;
    loading: boolean;
    videoId: string;
    error: string;
  } | null>(null);

  // Public active workshops listener
  useEffect(() => {
    const q = canEdit
      ? collection(db, 'workshops')
      : query(collection(db, 'workshops'), where('active', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Workshop, 'id'>),
          }))
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
        setWorkshops(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'workshops');
      }
    );

    return () => unsub();
  }, [canEdit]);

  // Authenticated student entitlements listeners
  useEffect(() => {
    if (!user) {
      setEnrollments([]);
      setMembership(null);
      setWorkshopOrders([]);
      return;
    }

    const unsubEnroll = onSnapshot(
      query(
        collection(db, 'workshop_enrollments'),
        where('userId', '==', user.uid)
      ),
      (snap) => {
        setEnrollments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkshopEnrollment, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'workshop_enrollments');
      }
    );

    const unsubMem = onSnapshot(
      doc(db, 'workshop_memberships', user.uid),
      (snap) => {
        if (snap.exists()) {
          setMembership({
            id: snap.id,
            ...(snap.data() as Omit<WorkshopMembership, 'id'>),
          });
        } else {
          setMembership(null);
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          `workshop_memberships/${user.uid}`
        );
      }
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'workshop_orders'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc')
      ),
      (snap) => {
        setWorkshopOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkshopOrder, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'workshop_orders');
      }
    );

    return () => {
      unsubEnroll();
      unsubMem();
      unsubOrders();
    };
  }, [user]);

  const membershipExpiryMs = useMemo(
    () => getMembershipExpiryMs(membership?.expiresAt),
    [membership]
  );

  const hasActiveMembership =
    membership?.status === 'active' && membershipExpiryMs > Date.now();

  const enrolledWorkshopIds = useMemo(() => {
    return new Set(
      enrollments
        .filter((e) => e.status === 'active')
        .map((e) => e.workshopId)
    );
  }, [enrollments]);

  const pendingMembershipOrder = useMemo(
    () =>
      workshopOrders.find(
        (o) =>
          o.kind === 'membership' &&
          o.paymentStatus === 'pending' &&
          o.status !== 'cancelado'
      ),
    [workshopOrders]
  );

  const hasAccessToWorkshop = (w: Workshop) =>
    canEdit ||
    enrolledWorkshopIds.has(w.id) ||
    (hasActiveMembership && w.includedInMembership);

  const handleWatchWorkshop = async (workshop: Workshop) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }

    setPlayerState({
      workshop,
      loading: true,
      videoId: '',
      error: '',
    });

    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(
        `/api/workshops/${encodeURIComponent(workshop.id)}/watch`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      const data = (await resp.json()) as {
        youtubeVideoId?: string;
        error?: string;
      };
      if (!resp.ok || !data.youtubeVideoId) {
        throw new Error(
          data.error ||
            'No pudimos validar tu acceso al video oculto de esta capacitación.'
        );
      }
      setPlayerState({
        workshop,
        loading: false,
        videoId: data.youtubeVideoId,
        error: '',
      });
    } catch (err) {
      setPlayerState({
        workshop,
        loading: false,
        videoId: '',
        error:
          err instanceof Error
            ? err.message
            : 'Error cargando el reproductor del taller.',
      });
    }
  };

  const activeHighlight =
    SOCIAL_HIGHLIGHTS.find((h) => h.id === activeHighlightId) ||
    SOCIAL_HIGHLIGHTS[0];

  const handleCopyStoreLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setCopiedUrl(true);
    }
  };

  const whatsappInquiryUrl = buildWhatsAppUrl(
    siteConfig.texts.whatsappNumber,
    siteConfig.texts.whatsappGreeting
  );

  const reelCards = useMemo(() => {
    return (siteConfig.socialReels || [])
      .map((reel) => {
        const parsed = parseAndBuildSocialReelEmbed(reel.url);
        if (!parsed) return null;
        return {
          ...reel,
          platform: parsed.platform,
          canonicalUrl: parsed.canonicalUrl,
          embedUrl: parsed.embedUrl,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [siteConfig.socialReels]);

  useEffect(() => {
    if (activeReelIndex >= reelCards.length && reelCards.length > 0) {
      setActiveReelIndex(0);
    }
  }, [activeReelIndex, reelCards.length]);

  const currentReel = reelCards[activeReelIndex] || null;

  const reelFrameHeightClass =
    siteConfig.media.socialImageHeight === 'compact'
      ? 'h-[360px]'
      : siteConfig.media.socialImageHeight === 'tall'
        ? 'h-[500px]'
        : 'h-[430px]';

  const visibleWorkshops = workshops.filter((w) => w.active || canEdit);
  const includedCount = visibleWorkshops.filter(
    (w) => w.includedInMembership && w.active
  ).length;

  return (
    <section
      id="comunidad"
      className="py-12 md:py-16 border-t border-[var(--sk-border)] bg-[var(--sk-surface)]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Part 1: Social Community Header & Brand Highlights */}
        <div>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-medium tracking-wider uppercase text-[var(--sk-primary)] mb-1.5">
                {siteConfig.texts.socialKicker}
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--sk-text)] [text-wrap:balance]">
                {siteConfig.texts.socialTitle}
              </h2>
              {siteConfig.texts.socialDescription?.trim() && (
                <p className="text-sm text-[var(--sk-muted)] mt-1 max-w-xl">
                  {siteConfig.texts.socialDescription}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {editMode && (
                <button
                  type="button"
                  onClick={() => onEditSection('texts')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-primary)] rounded-xl text-xs font-semibold text-[var(--sk-primary)] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar redes y textos</span>
                </button>
              )}

              <a
                href={siteConfig.texts.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Instagram className="w-4 h-4" />
                <span>Instagram</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
              <a
                href={siteConfig.texts.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] hover:opacity-90 text-[var(--sk-text)] border border-[var(--sk-border)] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Facebook className="w-4 h-4 text-[var(--sk-primary)]" />
                <span>{siteConfig.texts.facebookName}</span>
              </a>
              <a
                href={whatsappInquiryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] hover:opacity-90 text-[var(--sk-text)] border border-[var(--sk-border)] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-[var(--sk-primary)]" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5">
                  {SOCIAL_HIGHLIGHTS.map((highlight) => {
                    const isActive = highlight.id === activeHighlight.id;
                    return (
                      <button
                        key={highlight.id}
                        type="button"
                        onClick={() => setActiveHighlightId(highlight.id)}
                        className={`px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--sk-primary)] text-white'
                            : 'bg-[var(--sk-surface)] text-[var(--sk-muted)] border border-[var(--sk-border)] hover:text-[var(--sk-text)]'
                        }`}
                      >
                        {highlight.label}
                      </button>
                    );
                  })}
                </div>

                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--sk-text)] mb-2">
                  {activeHighlight.title}
                </h3>
                <p className="text-sm text-[var(--sk-muted)] leading-relaxed mb-5">
                  {activeHighlight.summary}
                </p>

                <ul className="space-y-2.5 mb-6">
                  {activeHighlight.details.map((item, idx) => (
                    <li
                      key={idx}
                      className="text-sm text-[var(--sk-text)] pl-4 border-l border-[var(--sk-border)] leading-relaxed"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-[var(--sk-border)] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--sk-muted)]">
                  Compartí la tienda en tus redes y etiquetá a{' '}
                  <span className="font-medium text-[var(--sk-text)]">
                    {siteConfig.texts.instagramHandle}
                  </span>
                </p>

                <button
                  type="button"
                  onClick={handleCopyStoreLink}
                  className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-[var(--sk-surface)] hover:bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[var(--sk-mint)]" />
                      <span>Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                      <span>Copiar enlace de tienda</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full rounded-2xl border border-[var(--sk-border)] bg-[var(--sk-canvas)] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sk-primary)] flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 shrink-0" />
                      <span>Reels del Taller</span>
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)] truncate">
                      {currentReel
                        ? currentReel.title
                        : `Novedades en ${siteConfig.texts.instagramHandle}`}
                    </h3>
                  </div>

                  {reelCards.length > 1 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Reel anterior"
                        onClick={() =>
                          setActiveReelIndex((prev) =>
                            prev === 0 ? reelCards.length - 1 : prev - 1
                          )
                        }
                        className="w-9 h-9 rounded-xl bg-[var(--sk-surface)] border border-[var(--sk-border)] flex items-center justify-center text-[var(--sk-text)] hover:border-[var(--sk-primary)] cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Reel siguiente"
                        onClick={() =>
                          setActiveReelIndex(
                            (prev) => (prev + 1) % reelCards.length
                          )
                        }
                        className="w-9 h-9 rounded-xl bg-[var(--sk-surface)] border border-[var(--sk-border)] flex items-center justify-center text-[var(--sk-text)] hover:border-[var(--sk-primary)] cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {currentReel ? (
                  <>
                    <div className="flex justify-center">
                      <div
                        className={`w-full max-w-[310px] ${reelFrameHeightClass} rounded-2xl overflow-hidden border border-[var(--sk-border)] bg-[var(--sk-surface)]`}
                      >
                        <iframe
                          key={currentReel.id}
                          src={currentReel.embedUrl}
                          title={currentReel.title}
                          className="w-full h-full border-0"
                          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                          allowFullScreen
                          loading="lazy"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[var(--sk-border)]">
                      {currentReel.caption && (
                        <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
                          {currentReel.caption}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[11px] font-medium text-[var(--sk-primary)] capitalize">
                            {currentReel.platform}
                          </span>
                          {reelCards.length > 1 && (
                            <div className="flex items-center gap-1.5">
                              {reelCards.map((item, idx) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  aria-label={`Ver reel ${idx + 1}: ${item.title}`}
                                  onClick={() => setActiveReelIndex(idx)}
                                  className={`h-2 rounded-full transition-all cursor-pointer ${
                                    idx === activeReelIndex
                                      ? 'w-5 bg-[var(--sk-primary)]'
                                      : 'w-2 bg-[var(--sk-border)] hover:bg-[var(--sk-muted)]'
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <a
                          href={currentReel.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sk-primary)] hover:underline"
                        >
                          <span>Abrir en {currentReel.platform}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 min-h-[280px] rounded-xl border border-dashed border-[var(--sk-border)] bg-[var(--sk-surface)] p-6 flex flex-col items-center justify-center text-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-[var(--sk-canvas)] border border-[var(--sk-border)] flex items-center justify-center text-[var(--sk-primary)]">
                      <Film className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-xs">
                      <p className="text-sm font-semibold text-[var(--sk-text)]">
                        Carrusel de Reels listo para vincular
                      </p>
                      <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
                        Pegá enlaces públicos de Reels de Instagram o Facebook para mostrarlos directamente aquí sin costo.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onEditSection('texts')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Agregar Reels ahora</span>
                        </button>
                      ) : (
                        <a
                          href={siteConfig.texts.instagramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl"
                        >
                          <Instagram className="w-3.5 h-3.5" />
                          <span>Ver Reels en {siteConfig.texts.instagramHandle}</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Part 2: Capacitaciones & Armá tu Propio Taller (YouTube Unlisted Videos + Membership) */}
        <div className="pt-8 border-t border-[var(--sk-border)] space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wider uppercase text-[var(--sk-primary)] mb-1 flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5" />
                <span>Academia Skarlata · Armá tu propio taller</span>
              </p>
              <h3 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--sk-text)] [text-wrap:balance]">
                Capacitaciones y videotutoriales exclusivos
              </h3>
              <p className="text-sm text-[var(--sk-muted)] mt-1 max-w-2xl">
                Aprendé paso a paso con clases en video ocultas en YouTube. Podés desbloquear un tutorial puntual o sumarte a la membresía completa para acceder a todo el contenido incluido.
              </p>
            </div>

            {canEdit && onManageWorkshops && (
              <button
                type="button"
                onClick={onManageWorkshops}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-primary)] rounded-xl text-xs font-semibold text-[var(--sk-primary)] hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Administrar capacitaciones y membresía</span>
              </button>
            )}
          </div>

          {/* Membership Featured Card */}
          {siteConfig.workshopMembershipEnabled && (
            <div className="bg-[var(--sk-canvas)] border border-[var(--sk-primary)]/40 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                  <Crown className="w-4 h-4" />
                  <span>
                    Membresía Taller · {siteConfig.workshopMembershipDays} días
                    {includedCount > 0
                      ? ` · ${includedCount} capacitaciones incluidas`
                      : ''}
                  </span>
                </div>
                <h4 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--sk-text)]">
                  {siteConfig.workshopMembershipTitle}
                </h4>
                <p className="text-sm text-[var(--sk-muted)] leading-relaxed">
                  {siteConfig.workshopMembershipDescription}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
                <div className="text-left lg:text-right">
                  <p className="text-xs text-[var(--sk-muted)]">
                    Acceso por {siteConfig.workshopMembershipDays} días
                  </p>
                  <p className="text-2xl font-mono font-bold text-[var(--sk-text)] tabular-nums">
                    {formatCurrency(siteConfig.workshopMembershipPrice)}
                  </p>
                </div>

                {hasActiveMembership ? (
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#EBF7F0] border border-[#C6E6D4] text-[#2E7D6B] rounded-xl text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Membresía activa hasta{' '}
                      {formatDateShort(membershipExpiryMs)}
                    </span>
                  </div>
                ) : pendingMembershipOrder ? (
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFF6EB] border border-[#F2D5B0] text-[#9A5B13] rounded-xl text-xs font-semibold">
                    <Clock className="w-4 h-4" />
                    <span>Transferencia en verificación</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setCheckoutTarget({
                        kind: 'membership',
                        title: siteConfig.workshopMembershipTitle,
                        amount: siteConfig.workshopMembershipPrice,
                        durationDays: siteConfig.workshopMembershipDays,
                      })
                    }
                    className="inline-flex items-center gap-2 px-5 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Suscribirme a la membresía</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Workshops Video Catalog Grid */}
          {visibleWorkshops.length === 0 ? (
            <div className="bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl p-8 text-center">
              <PlayCircle className="w-8 h-8 text-[var(--sk-primary)] mx-auto mb-2 opacity-80" />
              <p className="text-sm font-medium text-[var(--sk-text)]">
                Próximamente publicaremos nuevos videotutoriales para armar tu propio taller.
              </p>
              {canEdit && onManageWorkshops && (
                <button
                  type="button"
                  onClick={onManageWorkshops}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--sk-primary)] text-white text-xs font-medium rounded-xl cursor-pointer"
                >
                  <span>Agregar primer videotutorial oculto</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleWorkshops.map((w) => {
                const unlocked = hasAccessToWorkshop(w);
                const pendingSingleOrder = workshopOrders.find(
                  (o) =>
                    o.kind === 'single' &&
                    o.workshopId === w.id &&
                    o.paymentStatus === 'pending' &&
                    o.status !== 'cancelado'
                );

                return (
                  <article
                    key={w.id}
                    className={`bg-[var(--sk-canvas)] border rounded-2xl overflow-hidden flex flex-col justify-between ${
                      unlocked
                        ? 'border-[var(--sk-mint)]/60'
                        : 'border-[var(--sk-border)]'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-video bg-[#1E1B24] overflow-hidden">
                        <SafeImage
                          src={w.thumbnailUrl}
                          alt={w.title}
                          fallbackTitle={w.title}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex flex-col justify-between p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-sm text-white text-[11px] font-medium">
                              {w.level} · {w.durationLabel}
                            </span>
                            {w.includedInMembership && (
                              <span className="px-2.5 py-1 rounded-lg bg-[var(--sk-primary)] text-white text-[11px] font-medium">
                                Incluido en membresía
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between">
                            {unlocked ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2E7D6B] text-white text-[11px] font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Desbloqueado</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-medium">
                                <Lock className="w-3.5 h-3.5" />
                                <span>Video exclusivo</span>
                              </span>
                            )}
                            {!w.active && (
                              <span className="px-2 py-0.5 rounded bg-amber-500 text-white text-[10px] font-semibold">
                                Borrador
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 sm:p-5 space-y-2">
                        <h4 className="font-display text-2xl font-semibold text-[var(--sk-text)] leading-tight">
                          {w.title}
                        </h4>
                        {w.subtitle && (
                          <p className="text-xs font-medium text-[var(--sk-primary)]">
                            {w.subtitle}
                          </p>
                        )}
                        <p className="text-xs text-[var(--sk-muted)] leading-relaxed line-clamp-3">
                          {w.description}
                        </p>
                        {w.materialsNote && (
                          <p className="text-[11px] text-[var(--sk-text)] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg px-3 py-2">
                            <strong>Materiales:</strong> {w.materialsNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-[var(--sk-border)] flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-[var(--sk-muted)]">
                          Pago único
                        </p>
                        <p className="text-lg font-mono font-bold text-[var(--sk-text)] tabular-nums">
                          {formatCurrency(w.price)}
                        </p>
                      </div>

                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => handleWatchWorkshop(w)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#2E7D6B] hover:opacity-90 text-white text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer"
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>Ver capacitación</span>
                        </button>
                      ) : pendingSingleOrder ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FFF6EB] border border-[#F2D5B0] text-[#9A5B13] rounded-xl text-xs font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          <span>En verificación</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutTarget({
                              kind: 'single',
                              workshop: w,
                            })
                          }
                          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Desbloquear clase</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Student Recent Workshop Payments Summary */}
          {user && workshopOrders.length > 0 && (
            <div className="bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                Tus compras de capacitaciones y membresías
              </p>
              <div className="divide-y divide-[var(--sk-border)]">
                {workshopOrders.slice(0, 5).map((wo) => (
                  <div
                    key={wo.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[var(--sk-text)] mr-2">
                        #{wo.orderNumber}
                      </span>
                      <span className="text-[var(--sk-text)]">
                        {wo.workshopTitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[var(--sk-text)]">
                        {formatCurrency(wo.amount)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg font-medium ${
                          wo.paymentStatus === 'paid'
                            ? 'bg-[#EBF7F0] text-[#2E7D6B]'
                            : wo.paymentStatus === 'refunded'
                              ? 'bg-[#FDF1F4] text-[#9E2A4D]'
                              : 'bg-[#FFF6EB] text-[#9A5B13]'
                        }`}
                      >
                        {wo.paymentStatus === 'paid'
                          ? 'Habilitado'
                          : wo.paymentStatus === 'refunded'
                            ? 'Reembolsado'
                            : 'Transferencia pendiente'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Workshop Purchase / Membership Checkout Modal */}
      <WorkshopCheckoutModal
        isOpen={Boolean(checkoutTarget)}
        onClose={() => setCheckoutTarget(null)}
        target={checkoutTarget}
        user={user}
        enabledPaymentMethods={siteConfig.enabledPaymentMethods}
        bankTransferAlias={siteConfig.bankTransferAlias}
        bankTransferCbu={siteConfig.bankTransferCbu}
        bankTransferHolder={siteConfig.bankTransferHolder}
        whatsappNumber={siteConfig.texts.whatsappNumber}
        onUnlocked={(kind, workshopId) => {
          if (kind === 'single' && workshopId) {
            const found = workshops.find((item) => item.id === workshopId);
            if (found) handleWatchWorkshop(found);
          }
        }}
      />

      {/* Authenticated Unlisted YouTube Video Player Modal */}
      {playerState && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={playerState.workshop.title}
        >
          <div className="bg-[var(--sk-surface)] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-2xl border border-[var(--sk-border)] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--sk-border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
                  Capacitación exclusiva · {playerState.workshop.level} ·{' '}
                  {playerState.workshop.durationLabel}
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--sk-text)] truncate">
                  {playerState.workshop.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlayerState(null)}
                aria-label="Cerrar reproductor"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--sk-muted)] hover:bg-[var(--sk-canvas)] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {playerState.loading ? (
                <div className="aspect-video rounded-xl bg-[var(--sk-canvas)] border border-[var(--sk-border)] flex flex-col items-center justify-center gap-2 text-xs text-[var(--sk-muted)]">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--sk-primary)]" />
                  <span>Verificando acceso seguro al video oculto...</span>
                </div>
              ) : playerState.error ? (
                <div className="p-6 rounded-xl bg-[#FDF1F4] border border-[#EBC7D3] text-center space-y-2">
                  <AlertCircle className="w-7 h-7 text-[#9E2A4D] mx-auto" />
                  <p className="text-sm font-medium text-[#9E2A4D]">
                    {playerState.error}
                  </p>
                </div>
              ) : (
                <div className="aspect-video rounded-xl overflow-hidden bg-black border border-[var(--sk-border)]">
                  <iframe
                    src={getYouTubeEmbedUrl(playerState.videoId)}
                    title={playerState.workshop.title}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-1">
                    Sobre esta clase
                  </p>
                  <p className="text-xs text-[var(--sk-text)] leading-relaxed whitespace-pre-line">
                    {playerState.workshop.description}
                  </p>
                </div>

                <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-1">
                    Materiales y herramientas del taller
                  </p>
                  <p className="text-xs text-[var(--sk-text)] leading-relaxed whitespace-pre-line">
                    {playerState.workshop.materialsNote ||
                      'Tela principal, forro, hilo al tono, tijera de tela y máquina de coser familiar o industrial.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
