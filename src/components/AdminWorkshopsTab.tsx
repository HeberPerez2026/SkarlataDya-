import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  PlayCircle,
  Plus,
  Pencil,
  Trash2,
  Crown,
  CheckCircle2,
  X,
  Upload,
  Eye,
  EyeOff,
  Receipt,
  FileImage,
  RotateCcw,
  AlertTriangle,
  ExternalLink,
  Save,
  Youtube,
  ShieldCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MercadoPagoPaymentDetail,
  SiteConfig,
  Workshop,
  WorkshopEnrollment,
  WorkshopLevel,
  WorkshopMembership,
  WorkshopOrder,
} from '../types';
import { formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
} from '../utils/youtube';
import {
  compressReceiptImageFile,
  fetchMercadoPagoPaymentDetails,
  requestWorkshopOrderMpRefund,
} from '../utils/orderActions';

interface AdminWorkshopsTabProps {
  user: User;
  draftConfig: SiteConfig;
  onChangeDraft: (cfg: SiteConfig) => void;
  onSaveSiteConfig: () => Promise<void>;
  savingSiteConfig: boolean;
}

export function AdminWorkshopsTab({
  user,
  draftConfig,
  onChangeDraft,
  onSaveSiteConfig,
  savingSiteConfig,
}: AdminWorkshopsTabProps) {
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [workshopOrders, setWorkshopOrders] = useState<WorkshopOrder[]>([]);
  const [memberships, setMemberships] = useState<WorkshopMembership[]>([]);
  const [enrollments, setEnrollments] = useState<WorkshopEnrollment[]>([]);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Workshop Create/Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingWorkshop, setEditingWorkshop] = useState<Workshop | null>(null);
  const [wTitle, setWTitle] = useState('');
  const [wSubtitle, setWSubtitle] = useState('');
  const [wDescription, setWDescription] = useState('');
  const [wLevel, setWLevel] = useState<WorkshopLevel>('Inicial');
  const [wDuration, setWDuration] = useState('45 min');
  const [wMaterials, setWMaterials] = useState('');
  const [wPrice, setWPrice] = useState('6500');
  const [wYoutubeUrl, setWYoutubeUrl] = useState('');
  const [wThumbnailUrl, setWThumbnailUrl] = useState('');
  const [wIncludedInMembership, setWIncludedInMembership] = useState(true);
  const [wActive, setWActive] = useState(true);
  const [savingWorkshop, setSavingWorkshop] = useState(false);
  const [editorError, setEditorError] = useState('');

  // Confirmation & Receipt Modals
  const [confirmDeleteWorkshop, setConfirmDeleteWorkshop] =
    useState<Workshop | null>(null);
  const [confirmApproveOrder, setConfirmApproveOrder] =
    useState<WorkshopOrder | null>(null);
  const [confirmCancelOrder, setConfirmCancelOrder] =
    useState<WorkshopOrder | null>(null);
  const [confirmDeleteOrder, setConfirmDeleteOrder] =
    useState<WorkshopOrder | null>(null);
  const [processingAction, setProcessingAction] = useState(false);
  const [transferPreviewUrl, setTransferPreviewUrl] = useState<string | null>(
    null
  );
  const [mpReceiptModal, setMpReceiptModal] = useState<{
    order: WorkshopOrder;
    loading: boolean;
    detail: MercadoPagoPaymentDetail | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    const unsubWorkshops = onSnapshot(
      collection(db, 'workshops'),
      (snap) => {
        setWorkshops(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Workshop, 'id'>) }))
            .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workshops')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'workshop_orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        setWorkshopOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkshopOrder, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workshop_orders')
    );

    const unsubMemberships = onSnapshot(
      collection(db, 'workshop_memberships'),
      (snap) => {
        setMemberships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkshopMembership, 'id'>),
          }))
        );
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, 'workshop_memberships')
    );

    const unsubEnrollments = onSnapshot(
      collection(db, 'workshop_enrollments'),
      (snap) => {
        setEnrollments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkshopEnrollment, 'id'>),
          }))
        );
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, 'workshop_enrollments')
    );

    return () => {
      unsubWorkshops();
      unsubOrders();
      unsubMemberships();
      unsubEnrollments();
    };
  }, []);

  const openNewWorkshopModal = () => {
    setEditingWorkshop(null);
    setWTitle('');
    setWSubtitle('');
    setWDescription('');
    setWLevel('Inicial');
    setWDuration('45 min');
    setWMaterials('');
    setWPrice('6500');
    setWYoutubeUrl('');
    setWThumbnailUrl('');
    setWIncludedInMembership(true);
    setWActive(true);
    setEditorError('');
    setEditorOpen(true);
  };

  const openEditWorkshopModal = async (w: Workshop) => {
    setEditingWorkshop(w);
    setWTitle(w.title);
    setWSubtitle(w.subtitle || '');
    setWDescription(w.description);
    setWLevel(w.level);
    setWDuration(w.durationLabel);
    setWMaterials(w.materialsNote || '');
    setWPrice(String(w.price));
    setWThumbnailUrl(w.thumbnailUrl);
    setWIncludedInMembership(w.includedInMembership);
    setWActive(w.active);
    setWYoutubeUrl('');
    setEditorError('');
    setEditorOpen(true);

    try {
      const secretSnap = await getDoc(doc(db, 'workshop_secrets', w.id));
      if (secretSnap.exists()) {
        const data = secretSnap.data();
        setWYoutubeUrl(String(data.youtubeUrl || data.youtubeVideoId || ''));
      }
    } catch {
      // Non-fatal if missing
    }
  };

  const handleYoutubeInputChange = (val: string) => {
    setWYoutubeUrl(val);
    const extracted = extractYouTubeVideoId(val);
    if (extracted && (!wThumbnailUrl || wThumbnailUrl.includes('i.ytimg.com'))) {
      setWThumbnailUrl(getYouTubeThumbnailUrl(extracted));
    }
  };

  const handleThumbnailUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditorError('');
    if (!file.type.startsWith('image/')) {
      setEditorError('Seleccioná un archivo JPG, PNG o WebP.');
      return;
    }
    try {
      const dataUrl = await compressReceiptImageFile(file);
      setWThumbnailUrl(dataUrl);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'No pudimos cargar la portada.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditorError('');

    const cleanTitle = wTitle.trim().slice(0, 120);
    const cleanSubtitle = wSubtitle.trim().slice(0, 220);
    const cleanDesc = wDescription.trim().slice(0, 1500);
    const cleanDuration = wDuration.trim().slice(0, 40) || '45 min';
    const cleanMaterials = wMaterials.trim().slice(0, 400);
    const numericPrice = Math.max(1, Number(wPrice) || 0);
    const videoId = extractYouTubeVideoId(wYoutubeUrl);

    if (cleanTitle.length < 2) {
      setEditorError('Ingresá un título válido (mínimo 2 caracteres).');
      return;
    }
    if (cleanDesc.length < 5) {
      setEditorError('Describí qué aprenderán en la capacitación (mínimo 5 caracteres).');
      return;
    }
    if (!videoId) {
      setEditorError(
        'Pegá un enlace o ID válido de tu video oculto de YouTube (ej: https://youtu.be/...).'
      );
      return;
    }

    const finalThumb =
      wThumbnailUrl.trim().slice(0, 350000) || getYouTubeThumbnailUrl(videoId);
    const safeYoutubeUrl = wYoutubeUrl.trim().startsWith('http')
      ? wYoutubeUrl.trim().slice(0, 300)
      : `https://youtu.be/${videoId}`;

    setSavingWorkshop(true);
    try {
      const targetRef = editingWorkshop
        ? doc(db, 'workshops', editingWorkshop.id)
        : doc(collection(db, 'workshops'));
      const secretRef = doc(db, 'workshop_secrets', targetRef.id);

      const batch = writeBatch(db);
      if (editingWorkshop) {
        batch.update(targetRef, {
          title: cleanTitle,
          subtitle: cleanSubtitle,
          description: cleanDesc,
          level: wLevel,
          durationLabel: cleanDuration,
          materialsNote: cleanMaterials,
          thumbnailUrl: finalThumb,
          price: numericPrice,
          includedInMembership: wIncludedInMembership,
          active: wActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(targetRef, {
          title: cleanTitle,
          subtitle: cleanSubtitle,
          description: cleanDesc,
          level: wLevel,
          durationLabel: cleanDuration,
          materialsNote: cleanMaterials,
          thumbnailUrl: finalThumb,
          price: numericPrice,
          includedInMembership: wIncludedInMembership,
          active: wActive,
          displayOrder: workshops.length,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(secretRef, {
        workshopId: targetRef.id,
        youtubeVideoId: videoId,
        youtubeUrl: safeYoutubeUrl,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setEditorOpen(false);
      setFeedback({
        type: 'success',
        message: editingWorkshop
          ? `Capacitación "${cleanTitle}" actualizada.`
          : `Capacitación "${cleanTitle}" publicada con video oculto protegido.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'workshops');
    } finally {
      setSavingWorkshop(false);
    }
  };

  const handleToggleWorkshopActive = async (w: Workshop) => {
    try {
      await updateDoc(doc(db, 'workshops', w.id), {
        active: !w.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `workshops/${w.id}`);
    }
  };

  const handleDeleteWorkshop = async () => {
    if (!confirmDeleteWorkshop) return;
    setProcessingAction(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'workshops', confirmDeleteWorkshop.id));
      batch.delete(doc(db, 'workshop_secrets', confirmDeleteWorkshop.id));
      await batch.commit();
      setFeedback({
        type: 'success',
        message: `Capacitación "${confirmDeleteWorkshop.title}" eliminada.`,
      });
      setConfirmDeleteWorkshop(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `workshops/${confirmDeleteWorkshop.id}`
      );
    } finally {
      setProcessingAction(false);
    }
  };

  const handleConfirmApproveWorkshopOrder = async () => {
    if (!confirmApproveOrder) return;
    const target = confirmApproveOrder;
    setProcessingAction(true);
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'workshop_orders', target.id), {
        paymentStatus: 'paid',
        status: 'habilitado',
        updatedAt: serverTimestamp(),
      });

      if (target.kind === 'single' && target.workshopId) {
        const enrollId = `${target.userId}__${target.workshopId}`;
        batch.set(doc(db, 'workshop_enrollments', enrollId), {
          userId: target.userId,
          userEmail: target.customerEmail,
          userName: target.customerName,
          workshopId: target.workshopId,
          workshopTitle: target.workshopTitle,
          workshopOrderId: target.id,
          source: 'transfer',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const days = Math.max(1, draftConfig.workshopMembershipDays || 30);
        const expiresDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        batch.set(doc(db, 'workshop_memberships', target.userId), {
          userId: target.userId,
          userEmail: target.customerEmail,
          userName: target.customerName,
          workshopOrderId: target.id,
          source: 'transfer',
          status: 'active',
          durationDays: days,
          expiresAt: Timestamp.fromDate(expiresDate),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setConfirmApproveOrder(null);
      setFeedback({
        type: 'success',
        message: `Transferencia confirmada para #${target.orderNumber}. El acceso al video ya está habilitado para ${target.customerName}.`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `workshop_orders/${target.id}`
      );
    } finally {
      setProcessingAction(false);
    }
  };

  const handleConfirmCancelWorkshopOrder = async () => {
    if (!confirmCancelOrder) return;
    const target = confirmCancelOrder;
    setProcessingAction(true);
    setFeedback(null);
    try {
      let refundId = '';
      let refundStatus = '';
      let mpPaymentId = target.mpPaymentId || '';
      let refundedMp = false;

      if (target.paymentMethod === 'mercadopago' && target.paymentStatus === 'paid') {
        const res = await requestWorkshopOrderMpRefund({
          orderId: target.id,
          mpPaymentId: target.mpPaymentId,
          user,
        });
        refundId = res.refundId;
        refundStatus = res.refundStatus;
        mpPaymentId = res.mpPaymentId;
        refundedMp = true;
      }

      const batch = writeBatch(db);
      const orderUpdate: Record<string, unknown> = {
        status: 'cancelado',
        updatedAt: serverTimestamp(),
      };
      if (refundedMp) {
        orderUpdate.paymentStatus = 'refunded';
        orderUpdate.refundId = refundId.slice(0, 64);
        orderUpdate.refundStatus = refundStatus.slice(0, 40);
        orderUpdate.refundedAt = serverTimestamp();
        if (mpPaymentId) {
          orderUpdate.mpPaymentId = mpPaymentId.slice(0, 64);
        }
      }
      batch.update(doc(db, 'workshop_orders', target.id), orderUpdate);

      // Revoke associated access if active
      if (target.kind === 'single' && target.workshopId) {
        const enrollId = `${target.userId}__${target.workshopId}`;
        if (enrollments.some((e) => e.id === enrollId)) {
          batch.update(doc(db, 'workshop_enrollments', enrollId), {
            status: 'revoked',
            updatedAt: serverTimestamp(),
          });
        }
      } else if (
        target.kind === 'membership' &&
        memberships.some((m) => m.id === target.userId)
      ) {
        batch.update(doc(db, 'workshop_memberships', target.userId), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setConfirmCancelOrder(null);
      setFeedback({
        type: 'success',
        message: refundedMp
          ? `Orden #${target.orderNumber} cancelada, dinero devuelto por Mercado Pago y acceso revocado.`
          : `Orden #${target.orderNumber} cancelada y acceso revocado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo cancelar ni procesar la devolución.',
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleDeleteWorkshopOrder = async () => {
    if (!confirmDeleteOrder) return;
    setProcessingAction(true);
    try {
      await deleteDoc(doc(db, 'workshop_orders', confirmDeleteOrder.id));
      setFeedback({
        type: 'success',
        message: `Orden #${confirmDeleteOrder.orderNumber} eliminada.`,
      });
      setConfirmDeleteOrder(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `workshop_orders/${confirmDeleteOrder.id}`
      );
    } finally {
      setProcessingAction(false);
    }
  };

  const handleOpenMpReceipt = async (order: WorkshopOrder) => {
    setMpReceiptModal({
      order,
      loading: true,
      detail: null,
      error: '',
    });
    try {
      const detail = await fetchMercadoPagoPaymentDetails(
        user,
        order.id,
        order.mpPaymentId || '',
        'workshop_orders'
      );
      setMpReceiptModal({ order, loading: false, detail, error: '' });
    } catch (err) {
      setMpReceiptModal({
        order,
        loading: false,
        detail: null,
        error:
          err instanceof Error
            ? err.message
            : 'No pudimos consultar el comprobante en Mercado Pago.',
      });
    }
  };

  const handleRevokeMembership = async (memberId: string) => {
    try {
      await updateDoc(doc(db, 'workshop_memberships', memberId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `workshop_memberships/${memberId}`
      );
    }
  };

  const handleRevokeEnrollment = async (enrollId: string) => {
    try {
      await updateDoc(doc(db, 'workshop_enrollments', enrollId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `workshop_enrollments/${enrollId}`
      );
    }
  };

  const activeMemberships = memberships.filter((m) => m.status === 'active');
  const activeEnrollments = enrollments.filter((e) => e.status === 'active');

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
              : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Membership Plan Config */}
      <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] flex items-center gap-1.5">
              <Crown className="w-4 h-4" />
              <span>Membresía Taller Completo (en Comunidad)</span>
            </p>
            <p className="text-xs text-[var(--sk-muted)] mt-0.5">
              Configurá el precio y duración del pase mensual para acceder a todas las capacitaciones incluidas.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeDraft({
                ...draftConfig,
                workshopMembershipEnabled:
                  !draftConfig.workshopMembershipEnabled,
              })
            }
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              draftConfig.workshopMembershipEnabled
                ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
            }`}
          >
            {draftConfig.workshopMembershipEnabled
              ? 'Membresía Activa'
              : 'Membresía Oculta'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Título de la membresía
            </label>
            <input
              type="text"
              maxLength={100}
              value={draftConfig.workshopMembershipTitle}
              onChange={(e) =>
                onChangeDraft({
                  ...draftConfig,
                  workshopMembershipTitle: e.target.value,
                })
              }
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Precio membresía (ARS)
            </label>
            <input
              type="number"
              min={1}
              max={50000000}
              value={draftConfig.workshopMembershipPrice}
              onChange={(e) =>
                onChangeDraft({
                  ...draftConfig,
                  workshopMembershipPrice: Math.max(
                    0,
                    Number(e.target.value) || 0
                  ),
                })
              }
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Duración del acceso (días)
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={draftConfig.workshopMembershipDays}
              onChange={(e) =>
                onChangeDraft({
                  ...draftConfig,
                  workshopMembershipDays: Math.max(
                    1,
                    Math.round(Number(e.target.value) || 30)
                  ),
                })
              }
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Descripción de la membresía
            </label>
            <input
              type="text"
              maxLength={400}
              value={draftConfig.workshopMembershipDescription}
              onChange={(e) =>
                onChangeDraft({
                  ...draftConfig,
                  workshopMembershipDescription: e.target.value,
                })
              }
              className="w-full px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)]"
            />
          </div>

          <button
            type="button"
            disabled={savingSiteConfig}
            onClick={() => onSaveSiteConfig()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-60 shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {savingSiteConfig ? 'Guardando...' : 'Guardar membresía'}
            </span>
          </button>
        </div>
      </div>

      {/* 2. YouTube Unlisted Workshops Catalog */}
      <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] flex items-center gap-1.5">
              <Youtube className="w-4 h-4" />
              <span>Videotutoriales ocultos de YouTube ({workshops.length})</span>
            </p>
            <p className="text-xs text-[var(--sk-muted)] mt-0.5">
              El enlace oculto de YouTube se guarda cifrado en la bóveda privada y solo se entrega al alumno tras pagar.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewWorkshopModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva capacitación</span>
          </button>
        </div>

        {workshops.length === 0 ? (
          <div className="p-8 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-center">
            <PlayCircle className="w-8 h-8 text-[var(--sk-primary)] mx-auto mb-2 opacity-75" />
            <p className="text-sm font-medium text-[var(--sk-text)]">
              Todavía no cargaste videotutoriales de taller
            </p>
            <p className="text-xs text-[var(--sk-muted)] mt-1">
              Creá el primero pegando el link oculto de tu cuenta de YouTube.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workshops.map((w) => (
              <div
                key={w.id}
                className="flex gap-3.5 p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl"
              >
                <div className="w-28 h-20 rounded-lg overflow-hidden bg-black shrink-0 border border-[var(--sk-border)]">
                  <SafeImage
                    src={w.thumbnailUrl}
                    alt={w.title}
                    fallbackTitle={w.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--sk-text)] truncate">
                        {w.title}
                      </p>
                      <span className="font-mono text-xs font-bold text-[var(--sk-primary)] shrink-0">
                        {formatCurrency(w.price)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--sk-muted)]">
                      {w.level} · {w.durationLabel} ·{' '}
                      {w.includedInMembership
                        ? 'Incluida en membresía'
                        : 'Solo compra individual'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => openEditWorkshopModal(w)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[11px] font-medium text-[var(--sk-text)] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleWorkshopActive(w)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                        w.active
                          ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                          : 'bg-[var(--sk-surface)] border-[var(--sk-border)] text-[var(--sk-muted)]'
                      }`}
                    >
                      {w.active ? (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>Oculto</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWorkshop(w)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF1F4] border border-[#EBC7D3] text-[11px] font-medium text-[#9E2A4D] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Workshop Orders (Transfers + MP Receipts + Refunds) */}
      <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)]">
            Pagos de capacitaciones y membresías ({workshopOrders.length})
          </p>
          <p className="text-xs text-[var(--sk-muted)] mt-0.5">
            Confirmá transferencias recibidas para habilitar videos o consultá comprobantes y devoluciones de Mercado Pago.
          </p>
        </div>

        {workshopOrders.length === 0 ? (
          <p className="text-xs text-[var(--sk-muted)] py-4 text-center bg-[var(--sk-canvas)] rounded-xl border border-[var(--sk-border)]">
            Aún no hay inscripciones o suscripciones registradas.
          </p>
        ) : (
          <div className="space-y-3">
            {workshopOrders.map((wo) => (
              <div
                key={wo.id}
                className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--sk-text)]">
                      #{wo.orderNumber}
                    </span>
                    <span className="text-xs font-semibold text-[var(--sk-primary)]">
                      {wo.kind === 'membership' ? 'Membresía' : 'Clase individual'}
                    </span>
                    <span className="text-xs font-medium text-[var(--sk-text)]">
                      {wo.workshopTitle}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium ${
                        wo.paymentStatus === 'paid'
                          ? 'bg-[#EBF7F0] text-[#2E7D6B]'
                          : wo.paymentStatus === 'refunded'
                            ? 'bg-[#FDF1F4] text-[#9E2A4D]'
                            : 'bg-[#FFF6EB] text-[#9A5B13]'
                      }`}
                    >
                      {wo.paymentStatus === 'paid'
                        ? 'Acreditado'
                        : wo.paymentStatus === 'refunded'
                          ? 'Reembolsado'
                          : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--sk-muted)]">
                    {wo.customerName} ({wo.customerEmail}) ·{' '}
                    <strong className="font-mono text-[var(--sk-text)]">
                      {formatCurrency(wo.amount)}
                    </strong>{' '}
                    ·{' '}
                    {wo.paymentMethod === 'mercadopago'
                      ? 'Mercado Pago'
                      : 'Transferencia'}
                    {wo.paymentReference ? ` · Ref: ${wo.paymentReference}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {wo.paymentMethod === 'transfer' &&
                    wo.paymentStatus === 'pending' &&
                    wo.status !== 'cancelado' && (
                      <button
                        type="button"
                        onClick={() => setConfirmApproveOrder(wo)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2E7D6B] hover:opacity-90 text-white text-xs font-medium cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmar pago y habilitar acceso</span>
                      </button>
                    )}

                  {wo.transferReceiptUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setTransferPreviewUrl(wo.transferReceiptUrl || null)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[var(--sk-text)] cursor-pointer"
                    >
                      <FileImage className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                      <span>Ver comprobante</span>
                    </button>
                  )}

                  {wo.paymentMethod === 'mercadopago' && (
                    <button
                      type="button"
                      onClick={() => handleOpenMpReceipt(wo)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[var(--sk-text)] cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                      <span>Comprobante MP</span>
                    </button>
                  )}

                  {wo.status !== 'cancelado' && (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelOrder(wo)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FDF1F4] border border-[#EBC7D3] text-xs font-medium text-[#9E2A4D] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        {wo.paymentMethod === 'mercadopago' &&
                        wo.paymentStatus === 'paid'
                          ? 'Cancelar y devolver'
                          : 'Cancelar'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOrder(wo)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs text-[#9E2A4D] cursor-pointer"
                    aria-label="Eliminar orden"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Active Students & Memberships Summary */}
      {(activeMemberships.length > 0 || activeEnrollments.length > 0) && (
        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>
              Alumnas con acceso activo ({activeMemberships.length} membresías ·{' '}
              {activeEnrollments.length} clases sueltas)
            </span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {activeMemberships.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 p-3 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--sk-text)] truncate">
                    Membresía · {m.userName}
                  </p>
                  <p className="text-[11px] text-[var(--sk-muted)] truncate">
                    {m.userEmail} · {m.durationDays} días
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeMembership(m.id)}
                  className="px-2.5 py-1 rounded-lg bg-[#FDF1F4] text-[#9E2A4D] font-medium shrink-0 cursor-pointer"
                >
                  Revocar
                </button>
              </div>
            ))}
            {activeEnrollments.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between gap-2 p-3 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--sk-text)] truncate">
                    {e.workshopTitle}
                  </p>
                  <p className="text-[11px] text-[var(--sk-muted)] truncate">
                    {e.userName} ({e.userEmail})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeEnrollment(e.id)}
                  className="px-2.5 py-1 rounded-lg bg-[#FDF1F4] text-[#9E2A4D] font-medium shrink-0 cursor-pointer"
                >
                  Revocar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workshop Editor Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl border border-[var(--sk-border)] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--sk-border)] flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                {editingWorkshop
                  ? 'Editar capacitación'
                  : 'Nueva capacitación (YouTube oculto)'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--sk-muted)] hover:bg-[var(--sk-canvas)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveWorkshop}
              className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Enlace o ID de tu video oculto en YouTube *
                </label>
                <input
                  type="text"
                  required
                  value={wYoutubeUrl}
                  onChange={(e) => handleYoutubeInputChange(e.target.value)}
                  placeholder="https://youtu.be/xxxxxxxxxxx o https://www.youtube.com/watch?v=..."
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
                <p className="text-[11px] text-[var(--sk-muted)] mt-1">
                  Subí el video en YouTube como <strong>Oculto / No listado</strong>. Nunca se muestra en el código público; solo lo ven quienes pagan.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Título del videotutorial *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={wTitle}
                    onChange={(e) => setWTitle(e.target.value)}
                    placeholder="Ej: Armá tu primer taller y bolso matero"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Subtítulo breve
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    value={wSubtitle}
                    onChange={(e) => setWSubtitle(e.target.value)}
                    placeholder="Ej: Incluye moldería imprimible y cálculo de costos"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Descripción detallada *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={1500}
                  value={wDescription}
                  onChange={(e) => setWDescription(e.target.value)}
                  placeholder="Qué técnicas, máquinas y paso a paso se ven en esta capacitación..."
                  className="w-full px-3.5 py-2.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Nivel
                  </label>
                  <select
                    value={wLevel}
                    onChange={(e) => setWLevel(e.target.value as WorkshopLevel)}
                    className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                  >
                    <option value="Inicial">Inicial</option>
                    <option value="Intermedio">Intermedio</option>
                    <option value="Avanzado">Avanzado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Duración
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={wDuration}
                    onChange={(e) => setWDuration(e.target.value)}
                    placeholder="45 min"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Precio individual (ARS) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={50000000}
                    value={wPrice}
                    onChange={(e) => setWPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm font-mono text-[var(--sk-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Lista de materiales y herramientas
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={wMaterials}
                  onChange={(e) => setWMaterials(e.target.value)}
                  placeholder="Ej: Gabardina 50cm, guata, cierre N°5, aguja 90/14"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)]"
                />
              </div>

              <div className="p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--sk-text)]">
                    Portada del videotutorial
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[var(--sk-primary)] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Subir imagen</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleThumbnailUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {wThumbnailUrl && (
                  <img
                    src={wThumbnailUrl}
                    alt="Vista previa portada"
                    className="w-full max-h-40 object-cover rounded-lg border border-[var(--sk-border)]"
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--sk-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wIncludedInMembership}
                    onChange={(e) => setWIncludedInMembership(e.target.checked)}
                    className="w-4 h-4 accent-[var(--sk-primary)]"
                  />
                  <span>Incluido en la Membresía Taller</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--sk-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wActive}
                    onChange={(e) => setWActive(e.target.checked)}
                    className="w-4 h-4 accent-[var(--sk-primary)]"
                  />
                  <span>Visible en Comunidad</span>
                </label>
              </div>

              {editorError && (
                <p className="p-3 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs text-[#9E2A4D]">
                  {editorError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingWorkshop}
                  className="px-5 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {savingWorkshop
                    ? 'Guardando...'
                    : editingWorkshop
                      ? 'Guardar cambios'
                      : 'Publicar capacitación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation: Delete Workshop */}
      {confirmDeleteWorkshop && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
              ¿Eliminar capacitación?
            </h3>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              Se eliminará <strong>{confirmDeleteWorkshop.title}</strong> y su enlace oculto de YouTube del catálogo de Comunidad.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteWorkshop(null)}
                className="px-4 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={processingAction}
                onClick={handleDeleteWorkshop}
                className="px-4 py-2 bg-[#9E2A4D] text-white rounded-xl text-xs font-medium cursor-pointer"
              >
                {processingAction ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation: Approve Bank Transfer & Grant Video/Membership Access */}
      {confirmApproveOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
              Confirmar transferencia #{confirmApproveOrder.orderNumber}
            </h3>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              ¿Confirmás que ingresó la transferencia de{' '}
              <strong className="text-[var(--sk-text)]">
                {formatCurrency(confirmApproveOrder.amount)}
              </strong>{' '}
              para habilitar a{' '}
              <strong className="text-[var(--sk-text)]">
                {confirmApproveOrder.customerName}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmApproveOrder(null)}
                className="px-4 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={processingAction}
                onClick={handleConfirmApproveWorkshopOrder}
                className="px-4 py-2 bg-[#2E7D6B] text-white rounded-xl text-xs font-medium cursor-pointer"
              >
                {processingAction
                  ? 'Habilitando...'
                  : 'Confirmar y habilitar video'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation: Cancel & Auto Refund Workshop Order */}
      {confirmCancelOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FDF1F4] text-[#9E2A4D] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                  Cancelar orden #{confirmCancelOrder.orderNumber}
                </h3>
                <p className="text-xs text-[var(--sk-muted)] mt-1 leading-relaxed">
                  {confirmCancelOrder.paymentMethod === 'mercadopago' &&
                  confirmCancelOrder.paymentStatus === 'paid'
                    ? `Se devolverán automáticamente ${formatCurrency(confirmCancelOrder.amount)} en Mercado Pago y se revocará el acceso al video.`
                    : 'Se cancelará la orden y se revocará el acceso asociado.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCancelOrder(null)}
                className="px-4 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={processingAction}
                onClick={handleConfirmCancelWorkshopOrder}
                className="px-4 py-2 bg-[#9E2A4D] text-white rounded-xl text-xs font-medium cursor-pointer"
              >
                {processingAction ? 'Procesando...' : 'Sí, confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation: Delete Workshop Order */}
      {confirmDeleteOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
              ¿Eliminar orden #{confirmDeleteOrder.orderNumber}?
            </h3>
            <p className="text-xs text-[var(--sk-muted)]">
              Se borrará este registro de compra del historial.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteOrder(null)}
                className="px-4 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={processingAction}
                onClick={handleDeleteWorkshopOrder}
                className="px-4 py-2 bg-[#9E2A4D] text-white rounded-xl text-xs font-medium cursor-pointer"
              >
                {processingAction ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Receipt Image Lightbox */}
      {transferPreviewUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--sk-border)] flex items-center justify-between">
              <p className="text-sm font-semibold text-[var(--sk-text)]">
                Comprobante de transferencia
              </p>
              <button
                type="button"
                onClick={() => setTransferPreviewUrl(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--sk-canvas)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[var(--sk-canvas)] flex justify-center">
              <img
                src={transferPreviewUrl}
                alt="Comprobante"
                className="max-h-[75vh] rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Mercado Pago Receipt Modal */}
      {mpReceiptModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sk-border)] flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                Comprobante Mercado Pago · #{mpReceiptModal.order.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setMpReceiptModal(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--sk-canvas)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {mpReceiptModal.loading ? (
                <p className="text-[var(--sk-muted)]">
                  Consultando detalles en Mercado Pago...
                </p>
              ) : mpReceiptModal.error ? (
                <p className="p-3 bg-[#FDF1F4] text-[#9E2A4D] rounded-xl">
                  {mpReceiptModal.error}
                </p>
              ) : (
                <div className="space-y-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl p-4">
                  <div className="flex justify-between">
                    <span className="text-[var(--sk-muted)]">ID Pago MP:</span>
                    <span className="font-mono font-semibold">
                      {mpReceiptModal.detail?.paymentId ||
                        mpReceiptModal.order.mpPaymentId ||
                        'Pendiente'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--sk-muted)]">Estado:</span>
                    <span className="font-semibold">
                      {mpReceiptModal.detail?.status ||
                        mpReceiptModal.order.paymentStatus}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--sk-muted)]">Importe:</span>
                    <span className="font-mono font-semibold">
                      {formatCurrency(
                        mpReceiptModal.detail?.transactionAmount ||
                          mpReceiptModal.order.amount
                      )}
                    </span>
                  </div>
                  {(mpReceiptModal.detail?.receiptUrl ||
                    mpReceiptModal.order.mpReceiptUrl) && (
                    <a
                      href={
                        mpReceiptModal.detail?.receiptUrl ||
                        mpReceiptModal.order.mpReceiptUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--sk-primary)] text-white rounded-xl font-medium"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir comprobante oficial MP</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
