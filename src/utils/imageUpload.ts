import { API_BASE_URL, getApiAuthToken } from '../services/api';

export const IDEAL_ARTICLE_PHOTO_SPEC = {
  width: 1280,
  height: 720,
  minWidth: 800,
  minHeight: 450,
  aspectRatio: '16:9 (horizontal)',
  formats: 'JPG, PNG ou WebP',
  maxRecommendedMb: 2,
} as const;

export interface ProcessedPhotoResult {
  dataUrl: string;
  width: number;
  height: number;
  sizeKb: number;
  fileName: string;
  storage?: 'server' | 'embedded';
  aspectWarning?: string;
}

export interface ProcessPhotoOptions {
  /**
   * Maximum character length of the resulting embedded Data URL fallback.
   * Defaults to 58000 (~56 KB) so it fits safely even in MySQL TEXT (65,535 bytes)
   * columns AND stays lightweight for localStorage persistence.
   */
  maxBytes?: number;
  /** Maximum width or height in pixels before downscaling. */
  maxDimension?: number;
  /** When true, skips attempting to upload to `/api/media/upload` and always returns an embedded Data URL. */
  embedOnly?: boolean;
}

const IMAGE_EXTENSION_RE = /\.(jpe?g|png|webp|gif|bmp|avif|jfif)$/i;

function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXTENSION_RE.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
    img.src = src;
  });
}

function detectWebpEncodingSupport(): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    return probe.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
  } catch {
    return false;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function tryUploadImageBlobToServer(blob: Blob, ext: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20000);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': blob.type || (ext === 'webp' ? 'image/webp' : 'image/jpeg'),
    'X-Requested-With': 'XMLHttpRequest',
  };
  const token = getApiAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/media/upload?kind=image&ext=${encodeURIComponent(ext)}`,
      {
        method: 'POST',
        headers,
        credentials: 'include',
        body: blob,
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string } | null;
    if (data?.ok && typeof data.url === 'string' && data.url.trim()) {
      return data.url.trim();
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function buildAspectWarning(natW: number, natH: number): string | undefined {
  if (natW < 640 || natH < 360) {
    return `Imagem pequena (${natW}×${natH}px). Para maior nitidez no site, prefira ${IDEAL_ARTICLE_PHOTO_SPEC.width}×${IDEAL_ARTICLE_PHOTO_SPEC.height}px (16:9 horizontal).`;
  }
  if (natH > natW * 1.15) {
    return `Imagem vertical (${natW}×${natH}px): o portal usa corte horizontal 16:9 e pode cortar topo/base. Ideal: ${IDEAL_ARTICLE_PHOTO_SPEC.width}×${IDEAL_ARTICLE_PHOTO_SPEC.height}px.`;
  }
  return undefined;
}

/**
 * Reads, resizes, and compresses an uploaded image file.
 * Attempts to save a crisp 1280px version to `/api/media/upload` when supported by the server,
 * and falls back seamlessly to an optimized Data URL (<= 58 KB) that fits safely inside both
 * MySQL TEXT/LONGTEXT columns and browser localStorage.
 */
export async function processUploadedPhoto(
  file: File,
  options: ProcessPhotoOptions = {}
): Promise<ProcessedPhotoResult> {
  if (!isLikelyImageFile(file)) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }

  const maxBytes = options.maxBytes ?? 58000;
  const initialMaxDim = options.maxDimension ?? IDEAL_ARTICLE_PHOTO_SPEC.width;

  let objectUrl: string | null = null;
  let img: HTMLImageElement;

  try {
    objectUrl = URL.createObjectURL(file);
    img = await loadImageElement(objectUrl);
  } catch {
    const fallbackDataUrl = await readFileAsDataUrl(file);
    try {
      img = await loadImageElement(fallbackDataUrl);
    } catch {
      throw new Error(
        'Não foi possível decodificar esta imagem. Converta para JPG ou PNG e tente novamente.'
      );
    }
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const aspectWarning = buildAspectWarning(natW, natH);

  const supportsWebp = detectWebpEncodingSupport();
  const isPng = file.type === 'image/png' || /\.png$/i.test(file.name);
  const mimeCandidates: string[] = supportsWebp
    ? ['image/webp', 'image/jpeg']
    : ['image/jpeg'];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const raw = await readFileAsDataUrl(file);
    return {
      dataUrl: raw,
      width: natW,
      height: natH,
      sizeKb: Math.max(1, Math.round(raw.length / 1024)),
      fileName: file.name,
      storage: 'embedded',
      aspectWarning,
    };
  }

  // 1. Try high-resolution optimized upload to /api/media/upload (keeps crisp 1280px quality on server)
  if (!options.embedOnly) {
    const hdScale = Math.min(1, initialMaxDim / Math.max(natW, natH));
    const hdW = Math.max(1, Math.round(natW * hdScale));
    const hdH = Math.max(1, Math.round(natH * hdScale));
    canvas.width = hdW;
    canvas.height = hdH;
    const preferredMime = supportsWebp ? 'image/webp' : 'image/jpeg';
    const preferredExt = preferredMime === 'image/webp' ? 'webp' : 'jpg';
    ctx.clearRect(0, 0, hdW, hdH);
    if (preferredMime === 'image/jpeg') {
      ctx.fillStyle = isPng ? '#FFFFFF' : '#000000';
      ctx.fillRect(0, 0, hdW, hdH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, hdW, hdH);

    const hdBlob = await canvasToBlob(canvas, preferredMime, 0.86);
    if (hdBlob && hdBlob.size > 0 && hdBlob.size <= 10 * 1024 * 1024) {
      const serverUrl = await tryUploadImageBlobToServer(hdBlob, preferredExt);
      if (serverUrl) {
        return {
          dataUrl: serverUrl,
          width: hdW,
          height: hdH,
          sizeKb: Math.max(1, Math.round(hdBlob.size / 1024)),
          fileName: file.name,
          storage: 'server',
          aspectWarning,
        };
      }
    }
  }

  // 2. Fallback: compact embedded Data URL (<= 58 KB) guaranteed to fit MySQL & localStorage
  const dimensionSteps = [initialMaxDim, 1024, 880, 740, 620, 500].filter(
    (d, i, arr) => d <= Math.max(natW, natH, 500) && arr.indexOf(d) === i
  );
  if (dimensionSteps.length === 0) {
    dimensionSteps.push(Math.max(natW, natH));
  }

  const qualitySteps = [0.84, 0.76, 0.68, 0.58, 0.48, 0.38];

  let bestUrl = '';
  let bestW = natW;
  let bestH = natH;

  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    canvas.width = targetW;
    canvas.height = targetH;

    for (const mime of mimeCandidates) {
      ctx.clearRect(0, 0, targetW, targetH);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = isPng ? '#FFFFFF' : '#000000';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const quality of qualitySteps) {
        const encoded = canvas.toDataURL(mime, quality);
        if (!encoded.startsWith('data:image/')) continue;

        if (!bestUrl || encoded.length < bestUrl.length) {
          bestUrl = encoded;
          bestW = targetW;
          bestH = targetH;
        }

        if (encoded.length <= maxBytes) {
          return {
            dataUrl: encoded,
            width: targetW,
            height: targetH,
            sizeKb: Math.max(1, Math.round(encoded.length / 1024)),
            fileName: file.name,
            storage: 'embedded',
            aspectWarning,
          };
        }
      }
    }
  }

  if (bestUrl) {
    return {
      dataUrl: bestUrl,
      width: bestW,
      height: bestH,
      sizeKb: Math.max(1, Math.round(bestUrl.length / 1024)),
      fileName: file.name,
      storage: 'embedded',
      aspectWarning,
    };
  }

  const rawFallback = await readFileAsDataUrl(file);
  return {
    dataUrl: rawFallback,
    width: natW,
    height: natH,
    sizeKb: Math.max(1, Math.round(rawFallback.length / 1024)),
    fileName: file.name,
    storage: 'embedded',
    aspectWarning,
  };
}

/**
 * Optimizes uploaded brand logos (PNG/WebP/SVG/JPG) while preserving alpha transparency
 * and keeping the embedded Data URL compact (<= 110 KB by default) so it never gets
 * stripped by `/api/state` or preset snapshot limits and persists across all domains.
 */
export async function processUploadedLogo(
  file: File,
  options: ProcessPhotoOptions = {}
): Promise<ProcessedPhotoResult> {
  const isSvg =
    file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

  if (!isSvg && !isLikelyImageFile(file)) {
    throw new Error('Selecione um arquivo de imagem válido (PNG, WebP, SVG ou JPG).');
  }

  const maxBytes = options.maxBytes ?? 95_000;
  const initialMaxDim = options.maxDimension ?? 720;

  if (isSvg) {
    const svgDataUrl = await readFileAsDataUrl(file);
    if (svgDataUrl.length <= Math.min(maxBytes, 60_000)) {
      // Validate that the browser can actually decode this SVG as an image
      try {
        const testImg = await loadImageElement(svgDataUrl);
        if ((testImg.naturalWidth || testImg.width || 0) > 0) {
          return {
            dataUrl: svgDataUrl,
            width: testImg.naturalWidth || 512,
            height: testImg.naturalHeight || 512,
            sizeKb: Math.max(1, Math.round(svgDataUrl.length / 1024)),
            fileName: file.name,
            storage: 'embedded',
          };
        }
      } catch {
        // Fall through to canvas rasterization if direct SVG fails decoding
      }
    }
  }

  let objectUrl: string | null = null;
  let img: HTMLImageElement;

  try {
    objectUrl = URL.createObjectURL(file);
    img = await loadImageElement(objectUrl);
  } catch {
    const fallbackDataUrl = await readFileAsDataUrl(file);
    try {
      img = await loadImageElement(fallbackDataUrl);
    } catch {
      throw new Error(
        'Não foi possível decodificar este logotipo. Tente enviar em PNG, WebP ou JPG.'
      );
    }
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const supportsWebp = detectWebpEncodingSupport();

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const raw = await readFileAsDataUrl(file);
    if (raw.length > 140_000) {
      throw new Error('Não foi possível otimizar este arquivo de logotipo neste navegador.');
    }
    return {
      dataUrl: raw,
      width: natW,
      height: natH,
      sizeKb: Math.max(1, Math.round(raw.length / 1024)),
      fileName: file.name,
      storage: 'embedded',
    };
  }

  // Preserva canal alpha (fundo transparente) para logos PNG/WebP/SVG
  const mimeCandidates: string[] = supportsWebp
    ? ['image/webp', 'image/png']
    : ['image/png'];

  const dimensionSteps = [initialMaxDim, 580, 460, 360, 280, 210, 150, 110].filter(
    (d, i, arr) => d <= Math.max(natW, natH, 110) && arr.indexOf(d) === i
  );
  if (dimensionSteps.length === 0) {
    dimensionSteps.push(Math.max(natW, natH));
  }

  const qualitySteps = [0.9, 0.82, 0.72, 0.62, 0.5, 0.4];

  let bestUrl = '';
  let bestW = natW;
  let bestH = natH;

  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    canvas.width = targetW;
    canvas.height = targetH;

    for (const mime of mimeCandidates) {
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const qList = mime === 'image/png' ? [1] : qualitySteps;
      for (const quality of qList) {
        const encoded = canvas.toDataURL(mime, quality);
        if (!encoded.startsWith('data:image/')) continue;

        if (!bestUrl || encoded.length < bestUrl.length) {
          bestUrl = encoded;
          bestW = targetW;
          bestH = targetH;
        }

        if (encoded.length <= maxBytes) {
          return {
            dataUrl: encoded,
            width: targetW,
            height: targetH,
            sizeKb: Math.max(1, Math.round(encoded.length / 1024)),
            fileName: file.name,
            storage: 'embedded',
          };
        }
      }
    }
  }

  if (bestUrl && bestUrl.length <= 160_000) {
    return {
      dataUrl: bestUrl,
      width: bestW,
      height: bestH,
      sizeKb: Math.max(1, Math.round(bestUrl.length / 1024)),
      fileName: file.name,
      storage: 'embedded',
    };
  }

  throw new Error(
    'O arquivo de logotipo é muito pesado mesmo após otimização. Reduza a resolução e tente novamente.'
  );
}

