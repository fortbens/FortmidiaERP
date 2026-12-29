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
  extension: 'mp4';
  hasAudio: boolean;
  width: number;
  height: number;
  fps: number;
  engine: 'ffmpeg-server' | 'webcodecs-cfr';
}

export interface PreloadedVideoFrame {
  duration: number;
  width: number;
  height: number;
  posterCanvas: HTMLCanvasElement;
}

interface ServerFfmpegCapability {
  available: boolean;
  chunkBytes: number;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

// Strict H.264-only candidates for universal Windows Media Player, iOS, Android & Instagram MP4 playback.
// Intentionally excludes VP9-in-MP4 and realtime latencyMode (which drop frames / fail with 0xC00D36D6).
const H264_CODEC_CANDIDATES: Array<{
  codec: string;
  hardwareAcceleration: HardwareAcceleration;
}> = [
  { codec: 'avc1.4d002a', hardwareAcceleration: 'prefer-hardware' },
  { codec: 'avc1.42e02a', hardwareAcceleration: 'prefer-hardware' },
  { codec: 'avc1.4d002a', hardwareAcceleration: 'no-preference' },
  { codec: 'avc1.42e02a', hardwareAcceleration: 'no-preference' },
  { codec: 'avc1.4d0028', hardwareAcceleration: 'no-preference' },
  { codec: 'avc1.420028', hardwareAcceleration: 'no-preference' },
  { codec: 'avc1.4d002a', hardwareAcceleration: 'prefer-software' },
  { codec: 'avc1.420028', hardwareAcceleration: 'prefer-software' },
];

let cachedServerCap: ServerFfmpegCapability | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function createAbortError(): DOMException {
  return new DOMException('Exportação cancelada pelo usuário.', 'AbortError');
}

/** Verifies the ISO BMFF 'ftyp' box header so a broken/HTML response can never be saved as .mp4 */
function hasValidMp4Signature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new Uint8Array(buffer, 0, 12);
  // Bytes 4..7 must be ASCII "ftyp" (0x66 0x74 0x79 0x70)
  return view[4] === 0x66 && view[5] === 0x74 && view[6] === 0x79 && view[7] === 0x70;
}

async function detectServerFfmpegCapability(): Promise<ServerFfmpegCapability> {
  if (cachedServerCap?.available) return cachedServerCap;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('/api/render-framed-video/capabilities', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { available: false, chunkBytes: 4 * 1024 * 1024 };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { available: false, chunkBytes: 4 * 1024 * 1024 };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      ffmpeg?: boolean;
      chunkBytes?: number;
    };
    const available = Boolean(data?.ok && data?.ffmpeg);
    const chunkBytes =
      typeof data?.chunkBytes === 'number' && data.chunkBytes >= 1024 * 1024
        ? Math.min(6 * 1024 * 1024, data.chunkBytes)
        : 4 * 1024 * 1024;
    if (available) {
      cachedServerCap = { available: true, chunkBytes };
    }
    return { available, chunkBytes };
  } catch {
    return { available: false, chunkBytes: 4 * 1024 * 1024 };
  } finally {
    window.clearTimeout(timer);
  }
}

async function uploadChunkWithRetry(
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

      if (res.status === 409) {
        const conflict = (await res.json().catch(() => ({}))) as { expectedIndex?: number };
        if (typeof conflict.expectedIndex === 'number' && conflict.expectedIndex > chunkIndex) {
          return;
        }
      }

      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      const msg = errData.error || `Falha no envio da parte ${chunkIndex + 1} (HTTP ${res.status}).`;

      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new Error(msg);
      }
      if (attempt === maxAttempts) throw new Error(msg);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt === maxAttempts) {
        throw err instanceof Error
          ? err
          : new Error('Erro de conexão ao enviar o vídeo para renderização.');
      }
    }
    await sleep(600 * attempt);
  }
}

async function downloadChunkWithRetry(
  jobId: string,
  offset: number,
  expectedLength: number,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) throw createAbortError();
    try {
      const res = await fetch(
        `/api/render-framed-video/${jobId}/chunk?offset=${offset}&length=${expectedLength}`,
        {
          method: 'GET',
          cache: 'no-store',
          signal,
        }
      );

      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength === expectedLength) {
          return buf;
        }
        if (attempt === maxAttempts) {
          throw new Error('Download do MP4 ficou incompleto. Tente exportar novamente.');
        }
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        const msg = errData.error || `Falha ao transferir parte do MP4 (HTTP ${res.status}).`;
        if (res.status === 404 || res.status === 400) throw new Error(msg);
        if (attempt === maxAttempts) throw new Error(msg);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt === maxAttempts) {
        throw err instanceof Error
          ? err
          : new Error('Erro de rede ao transferir o arquivo MP4 finalizado.');
      }
    }
    await sleep(600 * attempt);
  }
  throw new Error('Não foi possível transferir o arquivo MP4 completo.');
}

/**
 * Primary Engine: Server-side native FFmpeg with 4 MB chunked upload/download,
 * ffprobe output verification, and client-side ISO BMFF 'ftyp' header check.
 */
async function renderViaServerFfmpeg(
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
    phase: 'Preparando moldura e verificando arquivo...',
    currentSec: 0,
    totalSec: totalHintSec,
  });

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
      cachedServerCap = null;
      return null;
    }
    const errBody = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Não foi possível iniciar a renderização no servidor.');
  }

  const { jobId } = (await initRes.json()) as { ok?: boolean; jobId?: string };
  if (!jobId) {
    throw new Error('Servidor não retornou identificador de renderização.');
  }

  let cleanedUp = false;
  const cleanupServerJob = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    fetch(`/api/render-framed-video/${jobId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const onAbortListener = () => cleanupServerJob();
  signal?.addEventListener('abort', onAbortListener, { once: true });

  try {
    // 1. Chunked upload (4 MB slices — zero proxy 413 issues up to 300 MB)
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
            ? `Enviando vídeo ao servidor (${idx + 1}/${totalChunks})...`
            : 'Enviando vídeo ao servidor...',
        currentSec: 0,
        totalSec: totalHintSec,
      });

      await uploadChunkWithRetry(jobId, idx, slice, signal);
    }

    // 2. Start FFmpeg render
    const startRes = await fetch(`/api/render-framed-video/${jobId}/start`, {
      method: 'POST',
      signal,
    });
    if (!startRes.ok) {
      const errBody = (await startRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Falha ao iniciar o processamento FFmpeg.');
    }

    // 3. Poll real-time progress
    let hasAudio = true;
    let finalDuration = totalHintSec;
    let outputBytes = 0;
    let outWidth = serverLayout.width;
    let outHeight = serverLayout.height;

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
        outWidth?: number;
        outHeight?: number;
        hasAudio?: boolean;
        outputBytes?: number;
        error?: string;
      };

      if (typeof st.totalSec === 'number' && st.totalSec > 0) finalDuration = st.totalSec;
      if (typeof st.hasAudio === 'boolean') hasAudio = st.hasAudio;
      if (typeof st.outputBytes === 'number' && st.outputBytes > 0) outputBytes = st.outputBytes;
      if (typeof st.outWidth === 'number' && st.outWidth > 0) outWidth = st.outWidth;
      if (typeof st.outHeight === 'number' && st.outHeight > 0) outHeight = st.outHeight;

      onProgress?.({
        percent: Math.min(94, Math.max(25, st.percent ?? 28)),
        phase: st.phase || `Renderizando MP4 (${outWidth}×${outHeight} · 30fps)...`,
        currentSec: st.currentSec ?? 0,
        totalSec: finalDuration,
      });

      if (st.status === 'done') break;
      if (st.status === 'error') {
        throw new Error(st.error || 'Falha durante a renderização MP4 no servidor.');
      }
      if (st.status === 'cancelled') throw createAbortError();
    }

    if (outputBytes <= 12) {
      throw new Error('O arquivo MP4 gerado no servidor ficou vazio.');
    }

    // 4. Verified chunked download (4 MB slices + ftyp MP4 header validation + exact byte count)
    const dlChunks: ArrayBuffer[] = [];
    let downloadedBytes = 0;
    const totalDlChunks = Math.max(1, Math.ceil(outputBytes / chunkSize));

    for (let dlIdx = 0; dlIdx < totalDlChunks; dlIdx++) {
      if (signal?.aborted) throw createAbortError();
      const offset = dlIdx * chunkSize;
      const len = Math.min(chunkSize, outputBytes - offset);

      const dlPct = Math.min(99, Math.round(95 + ((dlIdx + 0.5) / totalDlChunks) * 4));
      onProgress?.({
        percent: dlPct,
        phase:
          totalDlChunks > 1
            ? `Baixando MP4 validado (${dlIdx + 1}/${totalDlChunks})...`
            : 'Baixando MP4 validado...',
        currentSec: finalDuration,
        totalSec: finalDuration,
      });

      const part = await downloadChunkWithRetry(jobId, offset, len, signal);
      if (dlIdx === 0 && !hasValidMp4Signature(part)) {
        throw new Error('O arquivo recebido não possui cabeçalho MP4 válido. Tente novamente.');
      }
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
      phase: 'MP4 pronto e validado!',
      currentSec: finalDuration,
      totalSec: finalDuration,
    });

    return {
      blob: mp4Blob,
      extension: 'mp4',
      hasAudio,
      width: outWidth,
      height: outHeight,
      fps: 30,
      engine: 'ffmpeg-server',
    };
  } catch (err) {
    cleanupServerJob();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbortListener);
  }
}

// ============================================================================
// Offline / Static-Host Helpers & Deterministic CFR WebCodecs H.264 Fallback
// ============================================================================

function waitForDecodedVideoPaint(vid: HTMLVideoElement, timeoutMs = 200): Promise<void> {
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
    window.requestAnimationFrame(() => resolve());
  });
}

function seekVideoFrame(
  vid: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 1500
): Promise<void> {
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

async function loadHiddenVideo(
  videoUrl: string,
  signal?: AbortSignal,
  timeoutMs = 30000
): Promise<HTMLVideoElement> {
  const vid = document.createElement('video');
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = 'auto';
  vid.style.position = 'fixed';
  vid.style.top = '0';
  vid.style.left = '0';
  vid.style.width = '2px';
  vid.style.height = '2px';
  vid.style.opacity = '0.001';
  vid.style.pointerEvents = 'none';
  vid.style.zIndex = '1';
  document.body.appendChild(vid);

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        window.clearTimeout(timer);
        vid.removeEventListener('loadeddata', check);
        vid.removeEventListener('canplay', check);
        vid.removeEventListener('error', onErr);
        signal?.removeEventListener('abort', onAbort);
      };
      const doneOk = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };
      const doneErr = (err: Error | DOMException) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const check = () => {
        if (
          vid.readyState >= 2 &&
          vid.videoWidth > 0 &&
          vid.videoHeight > 0 &&
          Number.isFinite(vid.duration) &&
          vid.duration > 0
        ) {
          doneOk();
        }
      };
      const onErr = () => doneErr(new Error('Não foi possível decodificar o vídeo no navegador.'));
      const onAbort = () => doneErr(createAbortError());
      const timer = window.setTimeout(
        () => doneErr(new Error('O vídeo demorou demais para carregar no navegador.')),
        timeoutMs
      );

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      vid.addEventListener('loadeddata', check);
      vid.addEventListener('canplay', check);
      vid.addEventListener('error', onErr);
      vid.src = videoUrl;
      vid.load();
    });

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
  const vid = await loadHiddenVideo(videoUrl, signal, 12000);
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

async function pickH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;

  for (const cand of H264_CODEC_CANDIDATES) {
    const cfg: VideoEncoderConfig = {
      codec: cand.codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: cand.hardwareAcceleration,
      avc: { format: 'avc' },
    };
    try {
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) {
        return support.config || cfg;
      }
    } catch {
      // Try next H.264 profile
    }
  }
  return null;
}

async function decodeAacAudio(
  videoUrl: string,
  signal?: AbortSignal
): Promise<{ config: AudioEncoderConfig; buffer: AudioBuffer } | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
  try {
    const res = await fetch(videoUrl, { signal });
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    if (signal?.aborted) throw createAbortError();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    let decoded: AudioBuffer | null = null;
    try {
      decoded = await ctx.decodeAudioData(ab);
    } finally {
      await ctx.close().catch(() => undefined);
    }

    if (!decoded || decoded.length === 0) return null;
    const channels = Math.min(2, Math.max(1, decoded.numberOfChannels));
    const rate = decoded.sampleRate === 44100 ? 44100 : 48000;

    const candidate: AudioEncoderConfig = {
      codec: 'mp4a.40.2',
      numberOfChannels: channels,
      sampleRate: rate,
      bitrate: 128_000,
    };
    const support = await AudioEncoder.isConfigSupported(candidate);
    if (!support.supported) return null;

    let buffer = decoded;
    if (decoded.sampleRate !== rate || decoded.numberOfChannels !== channels) {
      const length = Math.max(1, Math.ceil(decoded.duration * rate));
      const offlineCtx = new OfflineAudioContext(channels, length, rate);
      const src = offlineCtx.createBufferSource();
      src.buffer = decoded;
      src.connect(offlineCtx.destination);
      src.start(0);
      buffer = await offlineCtx.startRendering();
    }

    return { config: support.config || candidate, buffer };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Deterministic Constant-Frame-Rate (CFR) WebCodecs H.264 MP4 fallback (offline / static hosts only).
 * Never uses realtime playback throttling or fragmented MediaRecorder MP4.
 */
async function renderViaBrowserWebCodecs(
  options: FramedVideoExportOptions
): Promise<FramedVideoExportResult> {
  const { videoUrl, width, height, renderVideoLayer, overlayCanvas, onProgress, signal } = options;

  onProgress?.({
    percent: 2,
    phase: 'Carregando vídeo no navegador...',
    currentSec: 0,
    totalSec: 0,
  });

  const offVideo = await loadHiddenVideo(videoUrl, signal, 40000);
  try {
    const duration = offVideo.duration;
    const use720p =
      options.quality === 'hd720' || (options.quality !== 'fhd1080' && duration > 45);
    const scaleRatio = use720p ? 720 / width : 1;
    const outW = Math.max(2, Math.floor((width * scaleRatio) / 2) * 2);
    const outH = Math.max(2, Math.floor((height * scaleRatio) / 2) * 2);
    const fps = use720p ? 24 : 30;
    const bitrate = use720p ? 3_000_000 : 4_800_000;

    const videoConfig = await pickH264Config(outW, outH, fps, bitrate);
    if (!videoConfig) {
      throw new Error(
        'Este navegador não suporta codificação MP4 H.264 offline. Use a Moldura PNG Transparente no CapCut/Premiere ou atualize o navegador.'
      );
    }

    onProgress?.({
      percent: 6,
      phase: 'Preparando faixa de áudio AAC...',
      currentSec: 0,
      totalSec: duration,
    });

    let audioDataPkg = await decodeAacAudio(videoUrl, signal);
    const hasAudio = Boolean(audioDataPkg);

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width: outW, height: outH, frameRate: fps },
      audio: audioDataPkg
        ? {
            codec: 'aac',
            numberOfChannels: audioDataPkg.config.numberOfChannels,
            sampleRate: audioDataPkg.config.sampleRate,
          }
        : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError: Error | null = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    videoEncoder.configure(videoConfig);

    // Pre-scale overlay once for <1ms per-frame compositing
    const scaledOverlay = document.createElement('canvas');
    scaledOverlay.width = outW;
    scaledOverlay.height = outH;
    scaledOverlay.getContext('2d')?.drawImage(overlayCanvas, 0, 0, outW, outH);

    const workCanvas = document.createElement('canvas');
    workCanvas.width = outW;
    workCanvas.height = outH;
    const workCtx = workCanvas.getContext('2d', { alpha: false });
    if (!workCtx) {
      videoEncoder.close();
      throw new Error('Falha ao inicializar canvas de renderização.');
    }

    try {
      // 1. Encode AAC audio first & immediately free PCM buffer RAM
      if (audioDataPkg) {
        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (err) => {
            encoderError = err instanceof Error ? err : new Error(String(err));
          },
        });
        audioEncoder.configure(audioDataPkg.config);

        const buf = audioDataPkg.buffer;
        const chCount = audioDataPkg.config.numberOfChannels;
        const sr = buf.sampleRate;
        const chunkFrames = 8192;

        for (let off = 0; off < buf.length; off += chunkFrames) {
          if (signal?.aborted) throw createAbortError();
          if (encoderError) throw encoderError;

          const frames = Math.min(chunkFrames, buf.length - off);
          const planar = new Float32Array(frames * chCount);
          for (let ch = 0; ch < chCount; ch++) {
            const srcCh = Math.min(ch, buf.numberOfChannels - 1);
            planar.set(buf.getChannelData(srcCh).subarray(off, off + frames), ch * frames);
          }
          const ad = new AudioData({
            format: 'f32-planar',
            sampleRate: sr,
            numberOfFrames: frames,
            numberOfChannels: chCount,
            timestamp: Math.round((off / sr) * 1_000_000),
            data: planar,
          });
          audioEncoder.encode(ad);
          ad.close();
          while (audioEncoder.encodeQueueSize > 10) await sleep(4);
        }
        await audioEncoder.flush();
        audioEncoder.close();
        audioDataPkg = null;
      }

      // 2. Deterministic CFR frame stepping (zero dropped frames, exact timestamps, flat memory)
      const totalFrames = Math.max(1, Math.round(duration * fps));
      const frameDurationUs = Math.round(1_000_000 / fps);

      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) throw createAbortError();
        if (encoderError) throw encoderError;

        const targetTime = Math.min(Math.max(0, duration - 0.004), i / fps);
        await seekVideoFrame(offVideo, targetTime, 1200);
        await waitForDecodedVideoPaint(offVideo, 100);

        workCtx.save();
        if (scaleRatio !== 1) workCtx.scale(scaleRatio, scaleRatio);
        renderVideoLayer(workCtx, offVideo);
        workCtx.restore();
        workCtx.drawImage(scaledOverlay, 0, 0);

        const vf = new VideoFrame(workCanvas, {
          timestamp: Math.round((i * 1_000_000) / fps),
          duration: frameDurationUs,
        });
        videoEncoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
        vf.close();

        // Flush periodically every 48 frames so GPU/RAM stays flat on long videos
        if (i > 0 && i % 48 === 0) {
          await videoEncoder.flush();
        } else {
          while (videoEncoder.encodeQueueSize > 6) await sleep(4);
        }

        if (i % 4 === 0 || i === totalFrames - 1) {
          const pct = Math.min(97, Math.round(10 + ((i + 1) / totalFrames) * 87));
          onProgress?.({
            percent: pct,
            phase: `Renderizando MP4 CFR (${outW}×${outH} · ${fps}fps)...`,
            currentSec: targetTime,
            totalSec: duration,
          });
        }
      }

      onProgress?.({
        percent: 98,
        phase: 'Finalizando e validando MP4...',
        currentSec: duration,
        totalSec: duration,
      });

      await videoEncoder.flush();
      videoEncoder.close();
      if (encoderError) throw encoderError;

      muxer.finalize();
      if (!hasValidMp4Signature(target.buffer)) {
        throw new Error('Falha na validação do MP4 gerado no navegador.');
      }

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      onProgress?.({
        percent: 100,
        phase: 'MP4 pronto e validado!',
        currentSec: duration,
        totalSec: duration,
      });

      return {
        blob,
        extension: 'mp4',
        hasAudio,
        width: outW,
        height: outH,
        fps,
        engine: 'webcodecs-cfr',
      };
    } catch (err) {
      try {
        if (videoEncoder.state !== 'closed') videoEncoder.close();
      } catch {
        // Ignore
      }
      throw err;
    }
  } finally {
    offVideo.pause();
    offVideo.removeAttribute('src');
    offVideo.load();
    offVideo.remove();
  }
}

export async function exportFramedVideo(
  options: FramedVideoExportOptions
): Promise<FramedVideoExportResult> {
  if (options.serverLayout) {
    const serverResult = await renderViaServerFfmpeg(options);
    if (serverResult) return serverResult;
  }
  return renderViaBrowserWebCodecs(options);
}
