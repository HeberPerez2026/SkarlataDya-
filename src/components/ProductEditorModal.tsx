import { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Upload, X, Check } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Product, ProductCategory } from '../types';
import {
  FABRIC_COLOR_HEX,
  PRESET_PRODUCT_IMAGES,
} from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface ProductEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  categories: string[];
  nextDisplayOrder?: number;
}

interface ProductFormState {
  id?: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  colors: string[];
  customizable: boolean;
  featured: boolean;
  active: boolean;
  salesCount: number;
  displayOrder: number;
  imagePosX: number;
  imagePosY: number;
}

const ALL_FABRIC_TONES = Object.keys(FABRIC_COLOR_HEX);

async function compressLocalImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen'));
      el.src = objectUrl;
    });

    const maxDim = 840;
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo procesar la imagen');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 260000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 340000) {
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = Math.max(1, Math.round(width * 0.7));
      smallCanvas.height = Math.max(1, Math.round(height * 0.7));
      const smallCtx = smallCanvas.getContext('2d');
      if (smallCtx) {
        smallCtx.drawImage(
          canvas,
          0,
          0,
          smallCanvas.width,
          smallCanvas.height
        );
        dataUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
      }
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProductEditorModal({
  isOpen,
  onClose,
  product,
  categories,
  nextDisplayOrder = 0,
}: ProductEditorModalProps) {
  const defaultCategory = categories[0] || 'Bolsos';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<ProductFormState>({
    name: '',
    category: defaultCategory,
    description: '',
    price: '25000',
    stock: '5',
    imageUrl: PRESET_PRODUCT_IMAGES[0].url,
    colors: ['Lavanda Pastel', 'Ciruela Ahumado'],
    customizable: true,
    featured: false,
    active: true,
    salesCount: 0,
    displayOrder: nextDisplayOrder,
    imagePosX: 50,
    imagePosY: 50,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [localFileLabel, setLocalFileLabel] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setUploadError('');
    setLocalFileLabel('');
    if (product) {
      setForm({
        id: product.id,
        name: product.name,
        category: product.category,
        description: product.description,
        price: String(product.price),
        stock: String(product.stock),
        imageUrl: product.imageUrl,
        colors:
          product.colors.length > 0 ? product.colors : ['Lavanda Pastel'],
        customizable: product.customizable,
        featured: product.featured,
        active: product.active,
        salesCount: product.salesCount || 0,
        displayOrder:
          typeof product.displayOrder === 'number' ? product.displayOrder : 0,
        imagePosX:
          typeof product.imagePosX === 'number' ? product.imagePosX : 50,
        imagePosY:
          typeof product.imagePosY === 'number' ? product.imagePosY : 50,
      });
    } else {
      setForm({
        name: '',
        category: defaultCategory,
        description: '',
        price: '25000',
        stock: '5',
        imageUrl: PRESET_PRODUCT_IMAGES[0].url,
        colors: ['Lavanda Pastel', 'Ciruela Ahumado'],
        customizable: true,
        featured: false,
        active: true,
        salesCount: 0,
        displayOrder: nextDisplayOrder,
        imagePosX: 50,
        imagePosY: 50,
      });
    }
  }, [isOpen, product, defaultCategory, nextDisplayOrder]);

  if (!isOpen) return null;

  const categoryOptions = categories.includes(form.category)
    ? categories
    : [form.category, ...categories];

  const toggleFormColor = (tone: string) => {
    setForm((prev) => {
      const exists = prev.colors.includes(tone);
      if (exists && prev.colors.length === 1) return prev;
      return {
        ...prev,
        colors: exists
          ? prev.colors.filter((c) => c !== tone)
          : [...prev.colors, tone].slice(0, 8),
      };
    });
  };

  const handleLocalFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');

    if (!file.type.startsWith('image/')) {
      setUploadError('Seleccioná un archivo de imagen válido (JPG, PNG o WebP).');
      return;
    }

    setUploadingFile(true);
    try {
      const compressedDataUrl = await compressLocalImageFile(file);
      if (compressedDataUrl.length > 350000) {
        setUploadError(
          'La imagen sigue siendo muy pesada. Probá con una foto más liviana.'
        );
        return;
      }
      setForm((prev) => ({ ...prev, imageUrl: compressedDataUrl }));
      const approxKb = Math.round((compressedDataUrl.length * 0.75) / 1024);
      setLocalFileLabel(`${file.name} (${approxKb} KB)`);
    } catch {
      setUploadError('No pudimos leer esa imagen desde tu dispositivo.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim().slice(0, 100);
    const cleanCategory = form.category.trim().slice(0, 40) || defaultCategory;
    const cleanDesc = form.description.trim().slice(0, 600);
    const parsedPrice = Math.max(1, Number(form.price) || 0);
    const parsedStock = Math.max(0, Math.floor(Number(form.stock) || 0));
    const cleanImage = form.imageUrl.trim().slice(0, 350000);
    const cleanColors =
      form.colors.length > 0 ? form.colors.slice(0, 8) : ['Lavanda Pastel'];

    if (cleanName.length < 2 || cleanDesc.length < 5 || !cleanImage) return;

    setSaving(true);
    try {
      if (form.id) {
        await updateDoc(doc(db, 'products', form.id), {
          name: cleanName,
          category: cleanCategory,
          description: cleanDesc,
          price: parsedPrice,
          stock: parsedStock,
          imageUrl: cleanImage,
          colors: cleanColors,
          customizable: form.customizable,
          featured: form.featured,
          active: form.active,
          displayOrder: form.displayOrder,
          imagePosX: form.imagePosX,
          imagePosY: form.imagePosY,
          updatedAt: serverTimestamp(),
        });
      } else {
        const slugId =
          cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 40) +
          '-' +
          Date.now().toString(36);

        await setDoc(doc(db, 'products', slugId), {
          name: cleanName,
          category: cleanCategory,
          description: cleanDesc,
          price: parsedPrice,
          stock: parsedStock,
          imageUrl: cleanImage,
          colors: cleanColors,
          customizable: form.customizable,
          featured: form.featured,
          active: form.active,
          salesCount: 0,
          displayOrder: form.displayOrder,
          imagePosX: form.imagePosX,
          imagePosY: form.imagePosY,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onClose();
    } catch (err) {
      handleFirestoreError(
        err,
        form.id ? OperationType.UPDATE : OperationType.CREATE,
        'products'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={form.id ? 'Editar producto' : 'Nuevo producto'}
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-xl max-h-[92vh] bg-[var(--sk-surface)] rounded-t-3xl md:rounded-2xl border border-[var(--sk-border)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--sk-border)] flex items-center justify-between bg-[var(--sk-canvas)]">
          <h2 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
            {form.id ? 'Editar producto' : 'Nuevo producto artesanal'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor de producto"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[var(--sk-muted)] hover:bg-[var(--sk-surface)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSaveProduct}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Nombre del producto
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ej: Cartuchera Lavanda Matelaseada"
              className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Categoría
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({
                    ...form,
                    category: e.target.value as ProductCategory,
                  })
                }
                className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Precio (ARS)
              </label>
              <input
                type="number"
                required
                min={1}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm font-mono tabular-nums text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                Stock disponible
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm font-mono tabular-nums text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
              Descripción y materiales
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={600}
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              className="w-full px-3.5 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          {/* Product Photo: Local Upload Button + Preview + Presets + URL */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--sk-text)]">
                Fotografía del producto
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleLocalFileSelected}
                className="hidden"
              />

              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingFile
                    ? 'Optimizando foto...'
                    : 'Subir foto desde archivo local'}
                </span>
              </button>
            </div>

            {localFileLabel && (
              <p className="text-xs font-medium text-[var(--sk-mint)] inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>Cargada: {localFileLabel}</span>
              </p>
            )}

            {uploadError && (
              <p className="text-xs font-medium text-[#9E2A4D]">{uploadError}</p>
            )}

            <div className="flex items-center gap-3">
              <div className="w-20 h-20 rounded-xl overflow-hidden border border-[var(--sk-border)] bg-[var(--sk-canvas)] shrink-0">
                <SafeImage
                  src={form.imageUrl}
                  alt={form.name || 'Vista previa'}
                  className="w-full h-full object-cover"
                  style={{
                    objectPosition: `${form.imagePosX}% ${form.imagePosY}%`,
                  }}
                />
              </div>

              <div className="flex-1 grid grid-cols-3 sm:grid-cols-6 gap-2">
                {PRESET_PRODUCT_IMAGES.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setLocalFileLabel('');
                      setForm({ ...form, imageUrl: preset.url });
                    }}
                    title={preset.label}
                    className={`aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${
                      form.imageUrl === preset.url
                        ? 'border-[var(--sk-primary)]'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <SafeImage
                      src={preset.url}
                      alt={preset.label}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              required
              maxLength={350000}
              value={form.imageUrl.startsWith('data:') ? '' : form.imageUrl}
              onChange={(e) => {
                setLocalFileLabel('');
                setForm({ ...form, imageUrl: e.target.value });
              }}
              placeholder={
                form.imageUrl.startsWith('data:')
                  ? 'Foto local cargada y optimizada (o pegá una URL https://... para reemplazarla)'
                  : 'Pegá una URL https://... o subí una foto local arriba'
              }
              className="w-full px-3.5 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-mono text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--sk-text)] mb-1.5">
              Tonos disponibles
            </label>
            <div className="flex flex-wrap gap-2">
              {ALL_FABRIC_TONES.map((tone) => {
                const selected = form.colors.includes(tone);
                return (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => toggleFormColor(tone)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                      selected
                        ? 'bg-[var(--sk-canvas)] border-[var(--sk-primary)] text-[var(--sk-text)]'
                        : 'bg-[var(--sk-surface)] border-[var(--sk-border)] text-[var(--sk-muted)]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-[var(--sk-border)]"
                      style={{ backgroundColor: FABRIC_COLOR_HEX[tone] }}
                    />
                    <span>{tone}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sk-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.customizable}
                onChange={(e) =>
                  setForm({ ...form, customizable: e.target.checked })
                }
                className="accent-[var(--sk-primary)] w-4 h-4"
              />
              <span>Permite bordado personalizado</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sk-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) =>
                  setForm({ ...form, featured: e.target.checked })
                }
                className="accent-[var(--sk-primary)] w-4 h-4"
              />
              <span>Destacado en portada</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sk-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) =>
                  setForm({ ...form, active: e.target.checked })
                }
                className="accent-[var(--sk-primary)] w-4 h-4"
              />
              <span>Visible en tienda</span>
            </label>
          </div>

          <div className="pt-4 border-t border-[var(--sk-border)] flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[44px] bg-[var(--sk-surface)] border border-[var(--sk-border)] text-sm font-medium text-[var(--sk-muted)] rounded-xl cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar producto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
