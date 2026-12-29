import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export type FramedVideoQualityMode = 'auto' | 'fhd1080' | 'hd720';

export interface FramedVideoServerLayout {
  width: number;
  height: number;
  winX: number;
  winY: number;
  winW: number;
  winH: number;
  fitMode: 'cover' | 'contain';
  zoomPct: number;
  offsetYPct: number;
  bgHex: string;
  quality?: FramedVideoQualityMode;
  durationSec?: number;
}

export interface FramedVideoExportProgress {
  percent: number;
  phase: string;
  currentSec: number;
  totalSec: number;
}

export interface FramedVideoExportOptions {
  videoUrl: string;
  videoFile?: File | null;
  fileSizeBytes?: number;
  width: number;
  height: number;
  quality?: FramedVideoQualityMode;
  serverLayout?: FramedVideoServerLayout;
  renderVideoLayer: (
    ctx: CanvasRenderingContext2D,
    media: HTMLVideoElement | HTMLCanvasElement
  ) => void;
  overlayCanvas: HTMLCanvasElement;
  onProgress?: (progress: FramedVideoExportProgress) => void;
  signal?: AbortSignal;
}

export interface FramedVideoExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  hasAudio: boolean;
  engine: 'ffmpeg-server' | 'webcodecs-mp4' | 'silent-recorder';
}

export interface PreloadedVideoFrame {
  duration: number;
  width: number;
  height: number;
  posterCanvas: HTMLCanvasElement;
}

interface SupportedVideoCodecChoice {
  muxerCodec: 'avc' | 'vp9';
  config: VideoEncoderConfig;
}

interface SupportedAudioCodecChoice {
  muxerCodec: 'aac' | 'opus';
  config: AudioEncoderConfig;
  buffer: AudioBuffer;
}

type VideoFrameCallbackMetadataLike = {
  mediaTime?: number;
  presentedFrames?: number;
};

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadataLike) => void
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

// Ordered by hardware-accelerated speed & universal mobile MP4 compatibility
// (Instagram Reels, WhatsApp, iOS, Android, CapCut, Premiere).
const MP4_VIDEO_CANDIDATES: Array<{
  muxerCodec: 'avc' | 'vp9';
  codec: string;
  hardwareAcceleration: HardwareAcceleration;
}> = [
  // Priority 1: Hardware-accelerated H.264 (3x-5x faster, zero B-frame stutter)
  { muxerCodec: 'avc', codec: 'avc1.4d002a', hardwareAcceleration: 'prefer-hardware' },
  { muxerCodec: 'avc', codec: 'avc1.42e02a', hardwareAcceleration: 'prefer-hardware' },
  { muxerCodec: 'avc', codec: 'avc1.64002a', hardwareAcceleration: 'prefer-hardware' },
  { muxerCodec: 'avc', codec: 'avc1.4d0032', hardwareAcceleration: 'prefer-hardware' },
  { muxerCodec: 'avc', codec: 'avc1.42e032', hardwareAcceleration: 'prefer-hardware' },
  { muxerCodec: 'avc', codec: 'avc1.640032', hardwareAcceleration: 'prefer-hardware' },
  // Priority 2: System default selection
  { muxerCodec: 'avc', codec: 'avc1.4d002a', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.42e02a', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.64002a', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.4d0032', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.640032', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.4d0028', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'avc', codec: 'avc1.420028', hardwareAcceleration: 'no-preference' },
  // Priority 3: Software H.264 fallback
  { muxerCodec: 'avc', codec: 'avc1.4d002a', hardwareAcceleration: 'prefer-software' },
  { muxerCodec: 'avc', codec: 'avc1.42e02a', hardwareAcceleration: 'prefer-software' },
  { muxerCodec: 'avc', codec: 'avc1.64002a', hardwareAcceleration: 'prefer-software' },
  { muxerCodec: 'avc', codec: 'avc1.420028', hardwareAcceleration: 'prefer-software' },
  // Priority 4: VP9 inside MP4 fallback
  { muxerCodec: 'vp9', codec: 'vp09.00.41.08', hardwareAcceleration: 'no-preference' },
  { muxerCodec: 'vp9', codec: 'vp09.00.50.08', hardwareAcceleration: 'no-preference' },
];

interface ServerFfmpegCapability {
  available: boolean;
  chunkBytes: number;
}

let cachedServerFfmpegCap: ServerFfmpegCapability | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function createAbortError(): DOMException {
  return new DOMException('Exportação cancelada pelo usuário.', 'AbortError');
}

async function detectServerFfmpegCapability(): Promise<ServerFfmpegCapability> {
  if (cachedServerFfmpegCap?.available) return cachedServerFfmpegCap;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('/api/render-framed-video/capabilities', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { available: false, chunkBytes: 6 * 1024 * 1024 };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      ffmpeg?: boolean;
      chunkBytes?: number;
    };
    const available = Boolean(data?.ok && data?.ffmpeg);
    const chunkBytes =
      typeof data?.chunkBytes === 'number' && data.chunkBytes >= 1024 * 1024
        ? Math.min(8 * 1024 * 1024, data.chunkBytes)
        : 6 * 1024 * 1024;
    if (available) {
      cachedServerFfmpegCap = { available: true, chunkBytes };
    }
    return { available, chunkBytes };
  } catch {
    return { available: false, chunkBytes: 6 * 1024 * 1024 };
  } finally {
    window.clearTimeout(timer);
  }
}

async function uploadSingleChunkWithRetry(
  jobId: string,
  chunkIndex: number,
  slice: Blob,
  signal?: AbortSignal
): Promise<void> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) throw createAbortError();
    try {
      const res = await fetch(`/api/render-framed-video/${jobId}/chunk?index=${chunkIndex}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice,
        signal,
      });

      if (res.ok) return;

      // Idempotent retry: server already persisted this chunk index
      if (res.status === 409) {
        const conflict = (await res.json().catch(() => ({}))) as { expectedIndex?: number };
        if (typeof conflict.expectedIndex === 'number' && conflict.expectedIndex > chunkIndex) {
          return;
        }
      }

      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      const msg = errData.error || `Falha no envio do bloco ${chunkIndex + 1} (HTTP ${res.status}).`;

      // Do not retry client validation errors (400/403/404/413)
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new Error(msg);
      }
      if (attempt === maxAttempts) {
        throw new Error(msg);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt === maxAttempts) {
        throw err instanceof Error
          ? err
          : new Error('Erro de conexão ao enviar partes do vídeo para renderização.');
      }
    }
    await sleep(500 * attempt);
  }
}

async function downloadSingleChunkWithRetry(
  jobId: string,
  offset: number,
  length: number,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) throw createAbortError();
    try {
      const res = await fetch(
        `/api/render-framed-video/${jobId}/chunk?offset=${offset}&length=${length}`,
        {
          method: 'GET',
          cache: 'no-store',
          signal,
        }
      );

      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength === length) {
          return buf;
        }
        if (attempt === maxAttempts) {
          throw new Error('Transferência do MP4 ficou incompleta. Tente exportar novamente.');
        }
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        const msg = errData.error || `Falha ao baixar parte do MP4 (HTTP ${res.status}).`;
        if (res.status === 404 || res.status === 400) {
          throw new Error(msg);
        }
        if (attempt === maxAttempts) {
          throw new Error(msg);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt === maxAttempts) {
        throw err instanceof Error
          ? err
          : new Error('Erro de rede ao baixar o arquivo MP4 finalizado.');
      }
    }
    await sleep(500 * attempt);
  }
  throw new Error('Não foi possível baixar o arquivo MP4 completo.');
}

/**
 * Primary zero-stutter engine: uploads the video in safe 6 MB chunks to the server's native FFmpeg
 * renderer (H.264 Main L4.1 zero-B-frame 30fps CFR + AAC-LC 48kHz + mp42 + faststart) and downloads
 * the completed MP4 in verified 6 MB chunks — bypassing Cloud Run's 32 MB HTTP limit and guaranteeing
 * 100% intact playback in Windows Media Player, WhatsApp, Instagram, iOS, and Android.
 */
async function exportWithServerFfmpeg(
  options: FramedVideoExportOptions
): Promise<FramedVideoExportResult | null> {
  if (!options.serverLayout) return null;
  const cap = await detectServerFfmpegCapability();
  if (!cap.available) return null;

  const { videoUrl, videoFile, overlayCanvas, serverLayout, onProgress, signal } = options;
  if (signal?.aborted) throw createAbortError();

  const totalHintSec = serverLayout.durationSec || 0;
  const chunkSize = cap.chunkBytes;

  onProgress?.({
    percent: 2,
    phase: 'Preparando moldura para motor MP4 acelerado...',
    currentSec: 0,
    totalSec: totalHintSec,
  });

  // 1. Obtain raw video blob without copying into JS typed arrays
  let sourceBlob: Blob;
  if (videoFile instanceof Blob) {
    sourceBlob = videoFile;
  } else {
    const res = await fetch(videoUrl, { signal });
    if (!res.ok) {
      throw new Error('Não foi possível ler o arquivo de vídeo selecionado.');
    }
    sourceBlob = await res.blob();
  }
  if (signal?.aborted) throw createAbortError();

  // 2. Initialize server render job with overlay PNG + exact window layout
  const overlayPngDataUrl = overlayCanvas.toDataURL('image/png');
  const initRes = await fetch('/api/render-framed-video/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      overlayPngDataUrl,
      layout: {
        ...serverLayout,
        quality: options.quality || serverLayout.quality || 'auto',
      },
    }),
    signal,
  });

  if (!initRes.ok) {
    if (initRes.status === 503 || initRes.status === 404) {
      cachedServerFfmpegCap = null;
      return null;
    }
    const errBody = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Não foi possível iniciar a renderização acelerada.');
  }

  const { jobId } = (await initRes.json()) as { ok?: boolean; jobId?: string };
  if (!jobId) {
    throw new Error('Servidor não retornou identificador de renderização.');
  }

  let jobCleanedUp = false;
  const cleanupServerJob = () => {
    if (jobCleanedUp) return;
    jobCleanedUp = true;
    fetch(`/api/render-framed-video/${jobId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const onAbortListener = () => cleanupServerJob();
  signal?.addEventListener('abort', onAbortListener, { once: true });

  try {
    // 3. Upload raw video in safe 6 MB chunks (never hits 32 MB Cloud Run HTTP limit)
    const totalBytes = sourceBlob.size;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize));

    for (let idx = 0; idx < totalChunks; idx++) {
      if (signal?.aborted) throw createAbortError();
      const start = idx * chunkSize;
      const end = Math.min(totalBytes, start + chunkSize);
      const slice = sourceBlob.slice(start, end);

      const pct = Math.min(24, Math.max(4, Math.round(4 + (idx / totalChunks) * 20)));
      onProgress?.({
        percent: pct,
        phase:
          totalChunks > 1
            ? `Enviando vídeo em partes (${idx + 1}/${totalChunks})...`
            : 'Enviando vídeo para renderização acelerada...',
        currentSec: 0,
        totalSec: totalHintSec,
      });

      await uploadSingleChunkWithRetry(jobId, idx, slice, signal);
    }

    // 4. Trigger FFmpeg render on server
    const startRes = await fetch(`/api/render-framed-video/${jobId}/start`, {
      method: 'POST',
      signal,
    });
    if (!startRes.ok) {
      const errBody = (await startRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Falha ao iniciar o processamento FFmpeg no servidor.');
    }

    // 5. Poll real-time FFmpeg progress until completed
    let hasAudio = true;
    let finalDuration = totalHintSec;
    let outputBytes = 0;

    while (true) {
      if (signal?.aborted) throw createAbortError();
      await sleep(450);
      if (signal?.aborted) throw createAbortError();

      const statusRes = await fetch(`/api/render-framed-video/${jobId}/status`, {
        cache: 'no-store',
        signal,
      });
      if (!statusRes.ok) {
        throw new Error('Conexão perdida ao acompanhar a renderização MP4.');
      }
      const st = (await statusRes.json()) as {
        status: string;
        percent?: number;
        phase?: string;
        currentSec?: number;
        totalSec?: number;
        hasAudio?: boolean;
        outputBytes?: number;
        error?: string;
      };

      if (typeof st.totalSec === 'number' && st.totalSec > 0) {
        finalDuration = st.totalSec;
      }
      if (typeof st.hasAudio === 'boolean') {
        hasAudio = st.hasAudio;
      }
      if (typeof st.outputBytes === 'number' && st.outputBytes > 0) {
        outputBytes = st.outputBytes;
      }

      onProgress?.({
        percent: Math.min(96, Math.max(25, st.percent ?? 28)),
        phase: st.phase || 'Renderizando MP4 com moldura (30fps constante)...',
        currentSec: st.currentSec ?? 0,
        totalSec: finalDuration,
      });

      if (st.status === 'done') {
        break;
      }
      if (st.status === 'error') {
        throw new Error(st.error || 'Falha durante a renderização MP4 no servidor.');
      }
      if (st.status === 'cancelled') {
        throw createAbortError();
      }
    }

    if (outputBytes <= 0) {
      throw new Error('O arquivo MP4 gerado não possui dados válidos.');
    }

    // 6. Download finished MP4 in verified 6 MB chunks (never truncated by 32 MB Cloud Run response limit)
    const dlChunks: ArrayBuffer[] = [];
    let downloadedBytes = 0;
    const totalDlChunks = Math.max(1, Math.ceil(outputBytes / chunkSize));

    for (let dlIdx = 0; dlIdx < totalDlChunks; dlIdx++) {
      if (signal?.aborted) throw createAbortError();
      const offset = dlIdx * chunkSize;
      const len = Math.min(chunkSize, outputBytes - offset);

      const dlPct = Math.min(99, Math.round(96 + ((dlIdx + 0.5) / totalDlChunks) * 3));
      onProgress?.({
        percent: dlPct,
        phase:
          totalDlChunks > 1
            ? `Baixando MP4 pronto (${dlIdx + 1}/${totalDlChunks})...`
            : 'Baixando arquivo MP4 pronto...',
        currentSec: finalDuration,
        totalSec: finalDuration,
      });

      const part = await downloadSingleChunkWithRetry(jobId, offset, len, signal);
      dlChunks.push(part);
      downloadedBytes += part.byteLength;
    }

    if (downloadedBytes !== outputBytes) {
      throw new Error('O arquivo MP4 baixado ficou incompleto. Tente exportar novamente.');
    }

    const mp4Blob = new Blob(dlChunks, { type: 'video/mp4' });
    cleanupServerJob();

    onProgress?.({
      percent: 100,
      phase: 'MP4 pronto! Salvando no seu dispositivo...',
      currentSec: finalDuration,
      totalSec: finalDuration,
    });

    return {
      blob: mp4Blob,
      extension: 'mp4',
      hasAudio,
      engine: 'ffmpeg-server',
    };
  } catch (err) {
    cleanupServerJob();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbortListener);
  }
}

function waitForDecodedVideoPaint(vid: HTMLVideoElement, timeoutMs = 250): Promise<void> {
  return new Promise((resolve) => {
    const anyVid = vid as VideoWithRVFC;
    if (typeof anyVid.requestVideoFrameCallback === 'function') {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, timeoutMs);
      anyVid.requestVideoFrameCallback(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      });
      return;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

function seekVideoFrame(vid: HTMLVideoElement, targetTime: number, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve) => {
    const safeTarget = Math.max(0, Math.min(targetTime, Math.max(0, (vid.duration || 0) - 0.004)));
    if (Math.abs(vid.currentTime - safeTarget) < 0.002 && vid.readyState >= 2) {
      resolve();
      return;
    }

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      vid.removeEventListener('seeked', finish);
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(finish, timeoutMs);
    vid.addEventListener('seeked', finish, { once: true });
    try {
      vid.currentTime = safeTarget;
    } catch {
      finish();
    }
  });
}

export function captureVideoPosterCanvas(vid: HTMLVideoElement): HTMLCanvasElement | null {
  if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) {
    return null;
  }
  try {
    const posterCanvas = document.createElement('canvas');
    posterCanvas.width = Math.max(2, vid.videoWidth);
    posterCanvas.height = Math.max(2, vid.videoHeight);
    const pCtx = posterCanvas.getContext('2d', { alpha: false });
    if (!pCtx) return null;
    pCtx.drawImage(vid, 0, 0, posterCanvas.width, posterCanvas.height);
    return posterCanvas;
  } catch {
    return null;
  }
}

/**
 * Mounts an offscreen <video> element in the top-most non-occluded layer (2x2px @ 1% opacity)
 * so Chromium/Safari compositors NEVER cull or freeze frame texture updates during export.
 */
async function loadAndWarmupOffscreenVideo(
  videoUrl: string,
  signal?: AbortSignal,
  timeoutMs = 45000
): Promise<HTMLVideoElement> {
  if (signal?.aborted) throw createAbortError();

  const vid = document.createElement('video');
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = 'auto';
  if (!/^(blob:|data:)/i.test(videoUrl)) {
    vid.crossOrigin = 'anonymous';
  }
  vid.style.position = 'fixed';
  vid.style.left = '0';
  vid.style.top = '0';
  vid.style.width = '2px';
  vid.style.height = '2px';
  vid.style.opacity = '0.01';
  vid.style.zIndex = '2147483647';
  vid.style.pointerEvents = 'none';
  document.body.appendChild(vid);

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let loadTimeout = 0;
      let zeroTrackTimer = 0;

      const cleanup = () => {
        window.clearTimeout(loadTimeout);
        window.clearTimeout(zeroTrackTimer);
        vid.removeEventListener('loadedmetadata', onCheck);
        vid.removeEventListener('loadeddata', onCheck);
        vid.removeEventListener('canplay', onCheck);
        vid.removeEventListener('canplaythrough', onCheck);
        vid.removeEventListener('durationchange', onCheck);
        vid.removeEventListener('error', onError);
        signal?.removeEventListener('abort', onAbort);
      };

      const fail = (err: Error | DOMException) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onCheck = () => {
        if (settled) return;
        const hasDims = vid.videoWidth > 0 && vid.videoHeight > 0;
        const hasDuration = Number.isFinite(vid.duration) && vid.duration > 0;

        if (vid.readyState >= 2 && hasDims && hasDuration) {
          settled = true;
          cleanup();
          resolve();
          return;
        }

        if (!hasDims && (vid.readyState >= 1 || hasDuration) && !zeroTrackTimer) {
          zeroTrackTimer = window.setTimeout(() => {
            if (!settled && (vid.videoWidth === 0 || vid.videoHeight === 0)) {
              fail(
                new Error(
                  'Codec de vídeo sem suporte neste navegador (ex: H.265/HEVC). Exporte o vídeo em MP4 (H.264) e tente novamente.'
                )
              );
            }
          }, 6000);
        }
      };

      const onError = () => {
        fail(new Error('Não foi possível decodificar este arquivo de vídeo no navegador.'));
      };

      const onAbort = () => {
        fail(createAbortError());
      };

      loadTimeout = window.setTimeout(() => {
        if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          settled = true;
          cleanup();
          resolve();
        } else {
          fail(new Error('Tempo limite excedido ao carregar o vídeo. Tente converter para MP4 (H.264).'));
        }
      }, timeoutMs);

      signal?.addEventListener('abort', onAbort, { once: true });
      vid.addEventListener('loadedmetadata', onCheck);
      vid.addEventListener('loadeddata', onCheck);
      vid.addEventListener('canplay', onCheck);
      vid.addEventListener('canplaythrough', onCheck);
      vid.addEventListener('durationchange', onCheck);
      vid.addEventListener('error', onError);
      vid.src = videoUrl;
      vid.load();
    });

    if (signal?.aborted) throw createAbortError();

    await seekVideoFrame(vid, 0, 900);
    await waitForDecodedVideoPaint(vid, 180);

    return vid;
  } catch (err) {
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
    vid.remove();
    throw err;
  }
}

export async function preloadVideoFirstFrame(
  videoUrl: string,
  signal?: AbortSignal
): Promise<PreloadedVideoFrame> {
  const vid = await loadAndWarmupOffscreenVideo(videoUrl, signal, 12000);
  try {
    const posterTime = Math.min(0.08, Math.max(0, vid.duration * 0.02));
    if (posterTime > 0.005) {
      await seekVideoFrame(vid, posterTime, 900);
      await waitForDecodedVideoPaint(vid, 180);
    }

    const posterCanvas =
      captureVideoPosterCanvas(vid) ||
      (() => {
        const c = document.createElement('canvas');
        c.width = Math.max(2, vid.videoWidth);
        c.height = Math.max(2, vid.videoHeight);
        return c;
      })();

    return {
      duration: vid.duration,
      width: vid.videoWidth,
      height: vid.videoHeight,
      posterCanvas,
    };
  } finally {
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
    vid.remove();
  }
}

async function pickSupportedMp4VideoCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<SupportedVideoCodecChoice | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  for (const cand of MP4_VIDEO_CANDIDATES) {
    const realtimeConfig: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: cand.hardwareAcceleration,
      latencyMode: 'realtime',
      ...(cand.muxerCodec === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    };
    try {
      const support = await VideoEncoder.isConfigSupported(realtimeConfig);
      if (support.supported) {
        return {
          muxerCodec: cand.muxerCodec,
          config: support.config || realtimeConfig,
        };
      }
    } catch {
      // Try without latencyMode
    }

    const standardConfig: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: cand.hardwareAcceleration,
      ...(cand.muxerCodec === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    };
    try {
      const support = await VideoEncoder.isConfigSupported(standardConfig);
      if (support.supported) {
        return {
          muxerCodec: cand.muxerCodec,
          config: support.config || standardConfig,
        };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function resampleAudioBuffer(
  source: AudioBuffer,
  targetSampleRate: number,
  targetChannels: number
): Promise<AudioBuffer> {
  if (
    source.sampleRate === targetSampleRate &&
    source.numberOfChannels === targetChannels
  ) {
    return source;
  }
  const length = Math.max(1, Math.ceil(source.duration * targetSampleRate));
  const offlineCtx = new OfflineAudioContext(targetChannels, length, targetSampleRate);
  const srcNode = offlineCtx.createBufferSource();
  srcNode.buffer = source;
  srcNode.connect(offlineCtx.destination);
  srcNode.start(0);
  return offlineCtx.startRendering();
}

async function decodeAndPickMp4AudioCodec(
  videoUrl: string,
  signal?: AbortSignal
): Promise<SupportedAudioCodecChoice | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }

  try {
    if (signal?.aborted) throw createAbortError();
    const response = await fetch(videoUrl, { signal });
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    if (signal?.aborted) throw createAbortError();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    let decoded: AudioBuffer | null = null;
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      await ctx.close().catch(() => undefined);
    }

    if (signal?.aborted) throw createAbortError();
    if (!decoded || decoded.length === 0) return null;
    const outChannels = Math.min(2, Math.max(1, decoded.numberOfChannels));

    const aacRates = Array.from(new Set([decoded.sampleRate, 48000, 44100]));
    for (const rate of aacRates) {
      const candidate: AudioEncoderConfig = {
        codec: 'mp4a.40.2',
        numberOfChannels: outChannels,
        sampleRate: rate,
        bitrate: 128_000,
      };
      try {
        const support = await AudioEncoder.isConfigSupported(candidate);
        if (support.supported) {
          const buffer = await resampleAudioBuffer(decoded, rate, outChannels);
          return {
            muxerCodec: 'aac',
            config: support.config || candidate,
            buffer,
          };
        }
      } catch {
        // Try next rate
      }
    }

    const opusConfig: AudioEncoderConfig = {
      codec: 'opus',
      numberOfChannels: outChannels,
      sampleRate: 48000,
      bitrate: 128_000,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(opusConfig);
      if (support.supported) {
        const buffer = await resampleAudioBuffer(decoded, 48000, outChannels);
        return {
          muxerCodec: 'opus',
          config: support.config || opusConfig,
          buffer,
        };
      }
    } catch {
      // No audio encoder supported
    }

    return null;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

/**
 * Browser fallback sequential encoder with smooth adaptive playbackRate (NO pause/play thrashing!)
 * so long videos never skip frames or stutter when the encoder queue grows.
 */
async function encodeFramesSequentiallyWithRVFC(params: {
  offVideo: VideoWithRVFC;
  duration: number;
  targetFps: number;
  scaleRatio: number;
  workCanvas: HTMLCanvasElement;
  workCtx: CanvasRenderingContext2D;
  scaledOverlayCanvas: HTMLCanvasElement;
  renderVideoLayer: FramedVideoExportOptions['renderVideoLayer'];
  videoEncoder: VideoEncoder;
  getEncoderError: () => Error | null;
  onProgress?: (progress: FramedVideoExportProgress) => void;
  signal?: AbortSignal;
}): Promise<number> {
  const {
    offVideo,
    duration,
    targetFps,
    scaleRatio,
    workCanvas,
    workCtx,
    scaledOverlayCanvas,
    renderVideoLayer,
    videoEncoder,
    getEncoderError,
    onProgress,
    signal,
  } = params;

  const minFrameIntervalSec = 1 / (targetFps + 1.5);
  const defaultFrameDurUs = Math.round(1_000_000 / targetFps);

  await seekVideoFrame(offVideo, 0, 1200);
  await waitForDecodedVideoPaint(offVideo, 200);

  let encodedCount = 0;
  let lastEncodedMediaTime = -1;
  let lastTsUs = -1;
  let lastKeyFrameSec = -10;
  let lastProgressUpdateMs = 0;

  const drawFrameToWorkCanvas = () => {
    workCtx.save();
    if (scaleRatio !== 1) {
      workCtx.scale(scaleRatio, scaleRatio);
    }
    renderVideoLayer(workCtx, offVideo);
    workCtx.restore();
    workCtx.drawImage(scaledOverlayCanvas, 0, 0);
  };

  const emitFrame = (mediaTime: number, forceKeyFrame = false) => {
    if (offVideo.readyState < 2 || offVideo.videoWidth <= 0) return;
    drawFrameToWorkCanvas();

    const safeMediaTime = Math.max(0, Math.min(duration, mediaTime));
    const rawTsUs = Math.round(safeMediaTime * 1_000_000);
    const tsUs = encodedCount === 0 ? 0 : Math.max(lastTsUs + 16_000, rawTsUs);
    const frameDurUs =
      encodedCount === 0
        ? defaultFrameDurUs
        : Math.min(120_000, Math.max(16_000, tsUs - lastTsUs));

    const isKey = forceKeyFrame || encodedCount === 0 || safeMediaTime - lastKeyFrameSec >= 2.0;

    const frame = new VideoFrame(workCanvas, {
      timestamp: tsUs,
      duration: frameDurUs,
    });
    videoEncoder.encode(frame, { keyFrame: isKey });
    frame.close();

    encodedCount += 1;
    lastEncodedMediaTime = safeMediaTime;
    lastTsUs = tsUs;
    if (isKey) {
      lastKeyFrameSec = safeMediaTime;
    }

    const nowMs = performance.now();
    if (nowMs - lastProgressUpdateMs >= 140 || safeMediaTime >= duration - 0.08) {
      lastProgressUpdateMs = nowMs;
      const pct = Math.min(97, Math.round(10 + (safeMediaTime / Math.max(0.1, duration)) * 87));
      onProgress?.({
        percent: pct,
        phase: `Renderizando MP4 (${workCanvas.width}×${workCanvas.height})...`,
        currentSec: safeMediaTime,
        totalSec: duration,
      });
    }
  };

  emitFrame(0, true);

  return new Promise<number>((resolve, reject) => {
    let settled = false;
    let rvfcHandle = 0;
    let lastObservedMediaTime = 0;
    let lastActivityMs = performance.now();

    const cleanup = () => {
      if (rvfcHandle && typeof offVideo.cancelVideoFrameCallback === 'function') {
        try {
          offVideo.cancelVideoFrameCallback(rvfcHandle);
        } catch {
          // Ignore
        }
      }
      window.clearInterval(watchdogTimer);
      offVideo.removeEventListener('ended', onEnded);
      offVideo.removeEventListener('error', onVideoError);
      signal?.removeEventListener('abort', onAbort);
      offVideo.playbackRate = 1.0;
      offVideo.pause();
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(encodedCount);
    };

    const finishErr = (err: Error | DOMException) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => finishErr(createAbortError());

    const onVideoError = () => {
      finishErr(new Error('Erro durante a leitura sequencial do vídeo no navegador.'));
    };

    const onEnded = () => {
      if (settled) return;
      const encErr = getEncoderError();
      if (encErr) {
        finishErr(encErr);
        return;
      }
      if (duration - lastEncodedMediaTime > 0.04) {
        try {
          emitFrame(duration, false);
        } catch {
          // Ignore tail error
        }
      }
      finishOk();
    };

    const onVideoFrame = (_now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadataLike) => {
      if (settled) return;
      if (signal?.aborted) {
        finishErr(createAbortError());
        return;
      }
      const encErr = getEncoderError();
      if (encErr) {
        finishErr(encErr);
        return;
      }

      const mediaTime =
        typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)
          ? metadata.mediaTime
          : offVideo.currentTime;

      lastActivityMs = performance.now();
      lastObservedMediaTime = Math.max(lastObservedMediaTime, mediaTime);

      if (mediaTime > lastEncodedMediaTime + minFrameIntervalSec) {
        try {
          emitFrame(mediaTime, false);
        } catch (err) {
          finishErr(err instanceof Error ? err : new Error(String(err)));
          return;
        }
      }

      if (offVideo.ended || mediaTime >= duration - 0.015) {
        onEnded();
        return;
      }

      // Smooth adaptive playbackRate pacing (NO pause/play interrupts that cause frame-skip stutter!)
      const q = videoEncoder.encodeQueueSize;
      if (q >= 6 && offVideo.playbackRate !== 0.4) {
        offVideo.playbackRate = 0.4;
      } else if (q >= 3 && offVideo.playbackRate > 0.65) {
        offVideo.playbackRate = 0.65;
      } else if (q <= 1 && offVideo.playbackRate !== 1.0) {
        offVideo.playbackRate = 1.0;
      }

      rvfcHandle = offVideo.requestVideoFrameCallback!(onVideoFrame);
    };

    const watchdogTimer = window.setInterval(() => {
      if (settled) return;
      if (signal?.aborted) {
        finishErr(createAbortError());
        return;
      }
      const encErr = getEncoderError();
      if (encErr) {
        finishErr(encErr);
        return;
      }

      const idleMs = performance.now() - lastActivityMs;
      if (offVideo.ended || (idleMs > 3500 && offVideo.currentTime >= duration - 0.25)) {
        onEnded();
        return;
      }
      if (idleMs > 7000) {
        if (encodedCount >= 10 && lastObservedMediaTime >= duration * 0.85) {
          onEnded();
        } else {
          finishErr(new Error('Decodificação sequencial interrompida — alternando motor de exportação.'));
        }
      }
    }, 800);

    signal?.addEventListener('abort', onAbort, { once: true });
    offVideo.addEventListener('ended', onEnded, { once: true });
    offVideo.addEventListener('error', onVideoError, { once: true });

    offVideo.muted = true;
    // Start slightly gentle (0.85x) on long videos so encoder queue never saturates on frame 1
    offVideo.playbackRate = duration > 90 ? 0.85 : 1.0;
    rvfcHandle = offVideo.requestVideoFrameCallback!(onVideoFrame);
    offVideo.play().catch((err) => {
      finishErr(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

async function exportWithWebCodecsMp4(
  options: FramedVideoExportOptions,
  offVideo: HTMLVideoElement
): Promise<FramedVideoExportResult | null> {
  const { videoUrl, width, height, renderVideoLayer, overlayCanvas, onProgress, signal } = options;
  const duration = offVideo.duration;
  const fileBytes = options.fileSizeBytes || 0;

  // In browser-only mode, auto-switch long/large videos (> 60s or > 50 MB) to crisp HD 720x1280 @ 24fps
  // (2.8x lighter on browser CPU/GPU/RAM -> zero stutter/GC pauses!).
  const use720p =
    options.quality === 'hd720' ||
    (options.quality !== 'fhd1080' && (duration > 60 || fileBytes > 50 * 1024 * 1024));

  const scaleRatio = use720p ? 720 / width : 1;
  const outW = Math.max(2, Math.floor((width * scaleRatio) / 2) * 2);
  const outH = Math.max(2, Math.floor((height * scaleRatio) / 2) * 2);
  const targetFps = use720p || duration > 60 ? 24 : 30;
  const bitrate = use720p ? 3_200_000 : 4_800_000;

  const videoChoice = await pickSupportedMp4VideoCodec(outW, outH, targetFps, bitrate);
  if (!videoChoice) return null;

  if (signal?.aborted) throw createAbortError();

  onProgress?.({
    percent: 5,
    phase: 'Preparando áudio original para MP4...',
    currentSec: 0,
    totalSec: duration,
  });

  let audioChoice = await decodeAndPickMp4AudioCodec(videoUrl, signal);
  const hasAudio = Boolean(audioChoice);
  if (signal?.aborted) throw createAbortError();

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: videoChoice.muxerCodec,
      width: outW,
      height: outH,
      frameRate: targetFps,
    },
    audio: audioChoice
      ? {
          codec: audioChoice.muxerCodec,
          numberOfChannels: audioChoice.config.numberOfChannels,
          sampleRate: audioChoice.config.sampleRate,
        }
      : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoChoice.config);

  let audioEncoder: AudioEncoder | null = null;
  if (audioChoice) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(audioChoice.config);
  }

  // Pre-scale overlay ONCE so every frame composites at exact output resolution
  const scaledOverlayCanvas = document.createElement('canvas');
  scaledOverlayCanvas.width = outW;
  scaledOverlayCanvas.height = outH;
  const scaledOvCtx = scaledOverlayCanvas.getContext('2d');
  if (scaledOvCtx) {
    scaledOvCtx.drawImage(overlayCanvas, 0, 0, outW, outH);
  }

  const workCanvas = document.createElement('canvas');
  workCanvas.width = outW;
  workCanvas.height = outH;
  const workCtx = workCanvas.getContext('2d', { alpha: false });
  if (!workCtx) {
    videoEncoder.close();
    audioEncoder?.close();
    return null;
  }

  try {
    // 1. Encode audio offline & IMMEDIATELY release uncompressed PCM AudioBuffer RAM!
    if (audioChoice && audioEncoder) {
      const audioBuffer = audioChoice.buffer;
      const outChannels = audioChoice.config.numberOfChannels;
      const sampleRate = audioBuffer.sampleRate;
      const totalSamples = audioBuffer.length;
      const chunkFrames = 8192;

      onProgress?.({
        percent: 9,
        phase: 'Codificando áudio original em MP4...',
        currentSec: 0,
        totalSec: duration,
      });

      let chunkIdx = 0;
      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (signal?.aborted) throw createAbortError();
        if (encoderError) throw encoderError;

        const frames = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(frames * outChannels);
        for (let ch = 0; ch < outChannels; ch++) {
          const srcCh = Math.min(ch, audioBuffer.numberOfChannels - 1);
          const chData = audioBuffer.getChannelData(srcCh);
          planar.set(chData.subarray(offset, offset + frames), ch * frames);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: frames,
          numberOfChannels: outChannels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        while (audioEncoder.encodeQueueSize > 12) {
          await sleep(4);
        }
        chunkIdx += 1;
        if (chunkIdx % 20 === 0) {
          await sleep(0);
        }
      }
      await audioEncoder.flush();
      audioEncoder.close();
      audioEncoder = null;
      // Release uncompressed PCM AudioBuffer from RAM before starting video frame capture!
      audioChoice = null;
    }

    // 2. Render & encode video frames sequentially without pause/play stuttering
    const rvfcVideo = offVideo as VideoWithRVFC;
    if (typeof rvfcVideo.requestVideoFrameCallback === 'function') {
      const encodedFrames = await encodeFramesSequentiallyWithRVFC({
        offVideo: rvfcVideo,
        duration,
        targetFps,
        scaleRatio,
        workCanvas,
        workCtx,
        scaledOverlayCanvas,
        renderVideoLayer,
        videoEncoder,
        getEncoderError: () => encoderError,
        onProgress,
        signal,
      });

      if (duration >= 1.5 && encodedFrames < 4) {
        throw new Error('Poucos quadros capturados — alternando para gravação de contingência.');
      }
    } else {
      const fallbackFps = 24;
      const totalFrames = Math.max(1, Math.floor(duration * fallbackFps));
      const frameDurationUs = Math.round(1_000_000 / fallbackFps);

      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) throw createAbortError();
        if (encoderError) throw encoderError;

        const targetTime = Math.min(Math.max(0, duration - 0.004), i / fallbackFps);
        await seekVideoFrame(offVideo, targetTime);
        await waitForDecodedVideoPaint(offVideo, 120);

        workCtx.save();
        if (scaleRatio !== 1) workCtx.scale(scaleRatio, scaleRatio);
        renderVideoLayer(workCtx, offVideo);
        workCtx.restore();
        workCtx.drawImage(scaledOverlayCanvas, 0, 0);

        const frame = new VideoFrame(workCanvas, {
          timestamp: Math.round((i * 1_000_000) / fallbackFps),
          duration: frameDurationUs,
        });
        videoEncoder.encode(frame, { keyFrame: i % (fallbackFps * 2) === 0 });
        frame.close();

        while (videoEncoder.encodeQueueSize > 5) {
          await sleep(6);
        }

        if (i % 3 === 0 || i === totalFrames - 1) {
          const pct = Math.min(97, Math.round(10 + ((i + 1) / totalFrames) * 87));
          onProgress?.({
            percent: pct,
            phase: `Renderizando MP4 (${outW}×${outH})...`,
            currentSec: targetTime,
            totalSec: duration,
          });
          await sleep(0);
        }
      }
    }

    onProgress?.({
      percent: 98,
      phase: 'Finalizando arquivo MP4...',
      currentSec: duration,
      totalSec: duration,
    });

    await videoEncoder.flush();
    videoEncoder.close();
    if (encoderError) throw encoderError;

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });

    onProgress?.({
      percent: 100,
      phase: 'MP4 pronto! Iniciando download...',
      currentSec: duration,
      totalSec: duration,
    });

    return {
      blob,
      extension: 'mp4',
      hasAudio,
      engine: 'webcodecs-mp4',
    };
  } catch (err) {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // Ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // Ignore
    }
    throw err;
  }
}

async function exportWithSilentMediaRecorder(
  options: FramedVideoExportOptions,
  offVideo: HTMLVideoElement
): Promise<FramedVideoExportResult> {
  const { width, height, renderVideoLayer, overlayCanvas, onProgress, signal } = options;
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Navegador sem suporte à exportação de vídeo.');
  }

  const duration = offVideo.duration;
  const use720p = options.quality === 'hd720' || (options.quality !== 'fhd1080' && duration > 60);
  const scaleRatio = use720p ? 720 / width : 1;
  const outW = Math.max(2, Math.floor((width * scaleRatio) / 2) * 2);
  const outH = Math.max(2, Math.floor((height * scaleRatio) / 2) * 2);

  const scaledOverlayCanvas = document.createElement('canvas');
  scaledOverlayCanvas.width = outW;
  scaledOverlayCanvas.height = outH;
  const scaledOvCtx = scaledOverlayCanvas.getContext('2d');
  if (scaledOvCtx) {
    scaledOvCtx.drawImage(overlayCanvas, 0, 0, outW, outH);
  }

  const workCanvas = document.createElement('canvas');
  workCanvas.width = outW;
  workCanvas.height = outH;
  const workCtx = workCanvas.getContext('2d', { alpha: false });
  if (!workCtx) {
    throw new Error('Não foi possível inicializar o canvas de exportação.');
  }

  const drawFrame = () => {
    workCtx.save();
    if (scaleRatio !== 1) workCtx.scale(scaleRatio, scaleRatio);
    renderVideoLayer(workCtx, offVideo);
    workCtx.restore();
    workCtx.drawImage(scaledOverlayCanvas, 0, 0);
  };

  await seekVideoFrame(offVideo, 0);
  await waitForDecodedVideoPaint(offVideo, 200);
  drawFrame();

  const canvasStream = workCanvas.captureStream(use720p ? 24 : 30);
  const videoTrack = canvasStream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let hasAudio = false;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      offVideo.muted = false;
      const source = audioCtx.createMediaElementSource(offVideo);
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(dest);
      const audioTracks = dest.stream.getAudioTracks();
      if (audioTracks.length > 0) {
        tracks.push(...audioTracks);
        hasAudio = true;
      }
    }
  } catch {
    offVideo.muted = true;
    hasAudio = false;
  }

  const combinedStream = new MediaStream(tracks);
  // Avoid Chrome's fragmented MediaRecorder MP4 (causes Windows Media Player error 0xC00D36D6)
  const mimeCandidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const isMp4 = false;
  const recorder = chosenMime
    ? new MediaRecorder(combinedStream, {
        mimeType: chosenMime,
        videoBitsPerSecond: use720p ? 3_500_000 : 5_000_000,
      })
    : new MediaRecorder(combinedStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise<FramedVideoExportResult>((resolve, reject) => {
    const rvfcVideo = offVideo as VideoWithRVFC;
    const useRvfc = typeof rvfcVideo.requestVideoFrameCallback === 'function';
    let rafId = 0;
    let rvfcId = 0;
    let finished = false;
    let lastProgressMs = 0;

    const cleanup = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (rvfcId && typeof rvfcVideo.cancelVideoFrameCallback === 'function') {
        try {
          rvfcVideo.cancelVideoFrameCallback(rvfcId);
        } catch {
          // Ignore
        }
      }
      offVideo.pause();
      tracks.forEach((t) => t.stop());
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanup();
      reject(createAbortError());
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Falha durante a gravação do vídeo.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const blob = new Blob(chunks, {
        type: chosenMime || (isMp4 ? 'video/mp4' : 'video/webm'),
      });
      onProgress?.({
        percent: 100,
        phase: 'Concluído! Iniciando download...',
        currentSec: duration,
        totalSec: duration,
      });
      resolve({
        blob,
        extension: isMp4 ? 'mp4' : 'webm',
        hasAudio,
        engine: 'silent-recorder',
      });
    };

    const paintCurrentFrame = () => {
      if (offVideo.readyState >= 2 && offVideo.videoWidth > 0) {
        drawFrame();
        if (videoTrack && typeof videoTrack.requestFrame === 'function') {
          try {
            videoTrack.requestFrame();
          } catch {
            // Ignore when stream is fixed-fps
          }
        }
      }
      const nowMs = performance.now();
      if (nowMs - lastProgressMs >= 140) {
        lastProgressMs = nowMs;
        const pct = Math.min(98, Math.round((offVideo.currentTime / Math.max(0.1, duration)) * 98));
        onProgress?.({
          percent: pct,
          phase: isMp4
            ? `Exportando MP4 (${outW}×${outH})...`
            : `Exportando vídeo (${outW}×${outH})...`,
          currentSec: offVideo.currentTime,
          totalSec: duration,
        });
      }
    };

    const onRvfcTick = () => {
      if (finished) return;
      paintCurrentFrame();
      if (!offVideo.ended) {
        rvfcId = rvfcVideo.requestVideoFrameCallback!(onRvfcTick);
      }
    };

    const onRafTick = () => {
      if (finished) return;
      paintCurrentFrame();
      if (!offVideo.ended) {
        rafId = window.requestAnimationFrame(onRafTick);
      }
    };

    offVideo.addEventListener(
      'ended',
      () => {
        paintCurrentFrame();
        if (!finished && recorder.state !== 'inactive') {
          recorder.stop();
        }
      },
      { once: true }
    );

    recorder.start(250);
    offVideo.playbackRate = 1.0;
    offVideo
      .play()
      .then(() => {
        if (useRvfc) {
          rvfcId = rvfcVideo.requestVideoFrameCallback!(onRvfcTick);
        } else {
          rafId = window.requestAnimationFrame(onRafTick);
        }
      })
      .catch((err) => {
        if (!finished) {
          finished = true;
          cleanup();
          reject(err);
        }
      });
  });
}

export async function exportFramedVideo(
  options: FramedVideoExportOptions
): Promise<FramedVideoExportResult> {
  // 1. Primary Engine: Native Server FFmpeg via chunked upload/download (zero stutter, Windows-safe MP4).
  // Only falls back to browser encoding when the server genuinely has no FFmpeg renderer (e.g. static host).
  if (options.serverLayout) {
    const serverResult = await exportWithServerFfmpeg(options);
    if (serverResult) return serverResult;
  }

  options.onProgress?.({
    percent: 2,
    phase: 'Carregando vídeo e decodificando primeiro quadro...',
    currentSec: 0,
    totalSec: 0,
  });

  const offVideo = await loadAndWarmupOffscreenVideo(options.videoUrl, options.signal, 45000);
  try {
    const isVeryLargeFile = Boolean(
      options.fileSizeBytes && options.fileSizeBytes > 120 * 1024 * 1024
    );
    if (!isVeryLargeFile) {
      try {
        const mp4Result = await exportWithWebCodecsMp4(options, offVideo);
        if (mp4Result) return mp4Result;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        offVideo.pause();
        try {
          offVideo.currentTime = 0;
        } catch {
          // Ignore
        }
      }
    }

    return await exportWithSilentMediaRecorder(options, offVideo);
  } finally {
    offVideo.pause();
    offVideo.removeAttribute('src');
    offVideo.load();
    offVideo.remove();
  }
}
