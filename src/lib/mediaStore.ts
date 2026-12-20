import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import { generateDocId } from '@/src/lib/format';
import { LIMITS, type MediaCategory } from '@/src/types/pamdes';

const DB_NAME = 'pamdes_media_cache_v2';
const STORE_NAME = 'photos';
const DB_VERSION = 1;
const memoryCache = new Map<string, string>();

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function cacheLocalPhoto(key: string, dataUrl: string): Promise<void> {
  memoryCache.set(key, dataUrl);
  try {
    const database = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    database.close();
  } catch {
    // Graceful fallback
  }
}

export async function getLocalPhoto(key: string): Promise<string | null> {
  if (!key) return null;
  const inMem = memoryCache.get(key);
  if (inMem) return inMem;
  try {
    const database = await openMediaDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    database.close();
    if (result) memoryCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

export async function uploadRealTimePhoto(
  ownerId: string,
  category: MediaCategory,
  dataUrl: string
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    throw new Error('Format foto tidak valid.');
  }
  if (dataUrl.length > LIMITS.MEDIA_DATA_URL_MAX) {
    throw new Error('Ukuran foto terlalu besar. Silakan ambil ulang foto.');
  }

  const mediaId = generateDocId('MED');
  try {
    await setDoc(doc(db, 'media', mediaId), {
      ownerId,
      category,
      dataUrl,
      capturedAt: new Date().toISOString().slice(0, 19),
      createdAt: serverTimestamp(),
    });
    await cacheLocalPhoto(mediaId, dataUrl);
    return mediaId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `media/${mediaId}`);
  }
}

export async function fetchRealTimePhoto(mediaId: string): Promise<string | null> {
  if (!mediaId) return null;
  const cached = await getLocalPhoto(mediaId);
  if (cached) return cached;

  try {
    const snap = await getDoc(doc(db, 'media', mediaId));
    if (!snap.exists()) return null;
    const dataUrl = String(snap.data()?.dataUrl || '');
    if (dataUrl) {
      await cacheLocalPhoto(mediaId, dataUrl);
      return dataUrl;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `media/${mediaId}`);
  }
}

export function compressDataUrlToLimit(
  sourceCanvas: HTMLCanvasElement,
  maxBytes = 110000
): string {
  const qualities = [0.68, 0.56, 0.46, 0.36];
  for (const q of qualities) {
    const url = sourceCanvas.toDataURL('image/jpeg', q);
    if (url.length <= maxBytes) return url;
  }
  return sourceCanvas.toDataURL('image/jpeg', 0.28);
}

export function compressImageFile(
  file: File,
  maxDim = 520,
  watermarkText?: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        if (watermarkText) {
          drawTimestampWatermark(ctx, w, h, watermarkText);
        }
        resolve(compressDataUrlToLimit(canvas));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function drawTimestampWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  label: string
): void {
  const barHeight = Math.max(36, Math.round(height * 0.11));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, height - barHeight, width, barHeight);

  const fontSize = Math.max(11, Math.round(width * 0.028));
  ctx.font = `600 ${fontSize}px sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';

  const timeStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const text = `${label} · ${timeStr}`;
  ctx.fillText(text, 10, height - barHeight / 2, width - 20);
}
