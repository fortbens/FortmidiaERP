import { API_BASE_URL, getApiAuthToken } from '../services/api';

const IDB_DB_NAME = 'fortmidia_local_media_v1';
const IDB_STORE_NAME = 'videos';
const IDB_PREFIX = 'idb://video/';
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i;

const resolvedObjectUrlCache = new Map<string, string>();

export interface UploadedVideoResult {
  videoUrl: string;
  posterDataUrl?: string;
  fileName: string;
  sizeMb: number;
  storage: 'server' | 'local';
  serverError?: string;
}

function openVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir banco local de vídeos.'));
  });
}

export async function saveLocalVideoBlob(blob: Blob): Promise<string> {
  const id = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const db = await openVideoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
    tx.objectStore(IDB_STORE_NAME).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Falha ao salvar vídeo localmente.'));
  });
  const uri = `${IDB_PREFIX}${id}`;
  // Pre-warm object URL cache so immediate preview plays with zero delay
  try {
    const objUrl = URL.createObjectURL(blob);
    resolvedObjectUrlCache.set(uri, objUrl);
  } catch {
    // Ignore object URL errors
  }
  return uri;
}

export async function getLocalVideoBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openVideoDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function isLocalVideoUri(rawUrl?: string | null): boolean {
  return Boolean(rawUrl && rawUrl.trim().startsWith(IDB_PREFIX));
}

export async function resolveVideoUrl(rawUrl?: string | null): Promise<string | null> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith(IDB_PREFIX)) return trimmed;

  const cached = resolvedObjectUrlCache.get(trimmed);
  if (cached) return cached;

  const id = trimmed.slice(IDB_PREFIX.length);
  const blob = await getLocalVideoBlob(id);
  if (!blob) return null;

  const objUrl = URL.createObjectURL(blob);
  resolvedObjectUrlCache.set(trimmed, objUrl);
  return objUrl;
}

function getSafeVideoExtension(file: File): string {
  const nameMatch = file.name.match(/\.([a-z0-9]+)$/i);
  const ext = nameMatch ? nameMatch[1].toLowerCase() : '';
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg'].includes(ext)) {
    return ext === 'ogv' ? 'ogg' : ext;
  }
  if (file.type.includes('webm')) return 'webm';
  if (file.type.includes('quicktime')) return 'mov';
  if (file.type.includes('ogg')) return 'ogg';
  return 'mp4';
}

function isLikelyVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name);
}

/**
 * Extracts a lightweight JPEG/WebP cover frame from a local video file (<= 48 KB)
 * so video news cards automatically receive a clean poster thumbnail.
 */
export function captureVideoPosterDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    let objUrl: string | null = null;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const finish = (result?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (objUrl) URL.revokeObjectURL(objUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(undefined), 3500);

    video.onerror = () => finish(undefined);
    video.onloadeddata = () => {
      try {
        const seekTime =
          Number.isFinite(video.duration) && video.duration > 0.6
            ? Math.min(0.8, video.duration * 0.15)
            : 0;
        if (seekTime > 0 && video.currentTime < seekTime) {
          video.currentTime = seekTime;
        } else {
          drawFrame();
        }
      } catch {
        drawFrame();
      }
    };
    video.onseeked = () => drawFrame();

    const drawFrame = () => {
      try {
        const vw = video.videoWidth || 0;
        const vh = video.videoHeight || 0;
        if (vw <= 0 || vh <= 0) {
          finish(undefined);
          return;
        }
        const scale = Math.min(1, 960 / Math.max(vw, vh));
        const w = Math.max(1, Math.round(vw * scale));
        const h = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(undefined);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        for (const q of [0.76, 0.64, 0.52]) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.startsWith('data:image/') && dataUrl.length <= 54000) {
            finish(dataUrl);
            return;
          }
        }
        finish(canvas.toDataURL('image/jpeg', 0.45));
      } catch {
        finish(undefined);
      }
    };

    try {
      objUrl = URL.createObjectURL(file);
      video.src = objUrl;
    } catch {
      finish(undefined);
    }
  });
}

const VIDEO_CHUNK_BYTES = 1.5 * 1024 * 1024; // 1.5 MB por bloco (compatível com limites PHP/cPanel)

async function postVideoPayload(
  url: string,
  body: Blob,
  contentType: string,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: { ok?: boolean; partial?: boolean; url?: string; error?: string } | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': contentType || 'application/octet-stream',
    'X-Requested-With': 'XMLHttpRequest',
  };
  const token = getApiAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      credentials: 'include',
      body,
      signal: controller.signal,
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json')
      ? ((await res.json().catch(() => null)) as { ok?: boolean; partial?: boolean; url?: string; error?: string } | null)
      : null;
    return { ok: res.ok, status: res.status, data };
  } finally {
    window.clearTimeout(timer);
  }
}

function formatUploadHttpError(status: number, serverError?: string): string {
  if (status === 413) {
    return (
      serverError ||
      'O servidor rejeitou o tamanho do vídeo (HTTP 413). Reduza o arquivo ou use link do YouTube/Vimeo.'
    );
  }
  if (status === 401 || status === 403) {
    return 'Sessão não autenticada na API para subir vídeo no servidor. Faça login novamente no CRM.';
  }
  return (
    serverError ||
    `Servidor não aceitou o upload de vídeo (HTTP ${status}). Verifique /api/media/upload ou use YouTube/Vimeo.`
  );
}

async function tryUploadVideoToServer(
  file: Blob,
  ext: string,
  onProgress?: (percent: number) => void
): Promise<{ url: string | null; error?: string }> {
  const mime = file.type && file.type.startsWith('video/') ? file.type : 'video/mp4';

  // Arquivos pequenos (<= 1.5 MB): envio direto único
  if (file.size <= VIDEO_CHUNK_BYTES) {
    try {
      onProgress?.(20);
      const result = await postVideoPayload(
        `${API_BASE_URL}/media/upload?kind=video&ext=${encodeURIComponent(ext)}`,
        file,
        mime,
        60000
      );
      if (!result.ok) {
        return { url: null, error: formatUploadHttpError(result.status, result.data?.error) };
      }
      if (result.data?.ok && typeof result.data.url === 'string' && result.data.url.trim()) {
        onProgress?.(100);
        return { url: result.data.url.trim() };
      }
      return { url: null, error: 'O servidor não retornou uma URL pública para o vídeo.' };
    } catch {
      return {
        url: null,
        error: 'Não foi possível enviar o vídeo para o servidor (rede ou limite do PHP/hospedagem).',
      };
    }
  }

  // Arquivos maiores (> 1.5 MB): envio em blocos de 1.5 MB para nunca bater em post_max_size do cPanel
  const totalChunks = Math.ceil(file.size / VIDEO_CHUNK_BYTES);
  const uploadId = `v${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const start = chunkIndex * VIDEO_CHUNK_BYTES;
    const end = Math.min(file.size, start + VIDEO_CHUNK_BYTES);
    const slice = file.slice(start, end);
    const chunkUrl =
      `${API_BASE_URL}/media/upload?kind=video&ext=${encodeURIComponent(ext)}` +
      `&uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${chunkIndex}&totalChunks=${totalChunks}`;

    let lastResult: Awaited<ReturnType<typeof postVideoPayload>> | null = null;
    let lastThrown = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      lastThrown = false;
      try {
        lastResult = await postVideoPayload(chunkUrl, slice, 'application/octet-stream', 60000);
        if (lastResult.ok) break;
        if (lastResult.status === 400 || lastResult.status === 401 || lastResult.status === 403 || lastResult.status === 413) {
          break;
        }
      } catch {
        lastThrown = true;
      }
    }

    if (lastThrown || !lastResult) {
      return {
        url: null,
        error: `Falha de conexão ao enviar bloco ${chunkIndex + 1}/${totalChunks} do vídeo ao servidor.`,
      };
    }
    if (!lastResult.ok) {
      return {
        url: null,
        error: formatUploadHttpError(lastResult.status, lastResult.data?.error),
      };
    }

    onProgress?.(Math.min(99, Math.round(((chunkIndex + 1) / totalChunks) * 100)));

    if (chunkIndex === totalChunks - 1) {
      if (lastResult.data?.ok && typeof lastResult.data.url === 'string' && lastResult.data.url.trim()) {
        onProgress?.(100);
        return { url: lastResult.data.url.trim() };
      }
      return {
        url: null,
        error: 'O servidor concluiu o upload mas não retornou a URL pública do vídeo.',
      };
    }
  }

  return { url: null, error: 'Falha inesperada ao finalizar upload do vídeo.' };
}

/**
 * Re-uploads an existing local IndexedDB video (`idb://video/...`) to `/api/media/upload`
 * so it becomes publicly playable on fortnews.com.br across all devices.
 */
export async function reuploadLocalVideoToServer(
  localUri: string,
  onProgress?: (percent: number) => void
): Promise<{ url: string | null; error?: string }> {
  if (!isLocalVideoUri(localUri)) {
    return { url: localUri };
  }
  const id = localUri.trim().slice(IDB_PREFIX.length);
  const blob = await getLocalVideoBlob(id);
  if (!blob) {
    return {
      url: null,
      error: 'O arquivo original não está mais armazenado neste navegador. Selecione o vídeo novamente.',
    };
  }
  const ext = blob.type.includes('webm')
    ? 'webm'
    : blob.type.includes('quicktime')
      ? 'mov'
      : 'mp4';
  return tryUploadVideoToServer(blob, ext, onProgress);
}

/**
 * Uploads a video file to `/api/media/upload` (using 1.5 MB chunks for files > 1.5 MB),
 * or persists it safely in IndexedDB (`idb://video/...`) as a local fallback.
 */
export async function uploadVideoFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedVideoResult> {
  if (!isLikelyVideoFile(file)) {
    throw new Error('Selecione um arquivo de vídeo válido (MP4, WebM ou MOV).');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(
      'O vídeo ultrapassa 100 MB. Comprima o arquivo ou cole um link do YouTube, Vimeo ou MP4.'
    );
  }

  const sizeMb = Math.max(0.1, Math.round((file.size / (1024 * 1024)) * 10) / 10);
  const ext = getSafeVideoExtension(file);

  const [posterDataUrl, serverUpload] = await Promise.all([
    captureVideoPosterDataUrl(file),
    tryUploadVideoToServer(file, ext, onProgress),
  ]);

  if (serverUpload.url) {
    return {
      videoUrl: serverUpload.url,
      posterDataUrl,
      fileName: file.name,
      sizeMb,
      storage: 'server',
    };
  }

  const localUri = await saveLocalVideoBlob(file);
  return {
    videoUrl: localUri,
    posterDataUrl,
    fileName: file.name,
    sizeMb,
    storage: 'local',
    serverError: serverUpload.error,
  };
}
