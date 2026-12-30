import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Express, Request, Response } from 'express';
import { isAllowedRequestOrigin } from './oauthHelpers';

const RENDER_BASE_DIR = path.resolve(os.tmpdir(), 'fortnews-video-render');
const MAX_VIDEO_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB (jornalismo / entrevistas longas / 4K)
const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks (safe under Cloud Run 32 MB limit)
const MAX_SINGLE_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_OVERLAY_PNG_BYTES = 15 * 1024 * 1024;
const JOB_TTL_MS = 60 * 60 * 1000; // 60 minutes
const MAX_CONCURRENT_RENDERS = 3;
const JOB_ID_REGEX = /^[a-f0-9]{32}$/;
const HEX_COLOR_REGEX = /^#?([0-9a-fA-F]{6})$/;

export interface FramedVideoLayoutPayload {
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
  quality?: 'auto' | 'fhd1080' | 'hd720';
  durationSec?: number;
}

interface MediaProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  rotationDeg: number;
  hasVideo: boolean;
  hasAudio: boolean;
  audioCodec: string;
}

interface RenderJob {
  id: string;
  dir: string;
  inputPath: string;
  overlayPath: string;
  outputPath: string;
  layout: FramedVideoLayoutPayload;
  status: 'awaiting_upload' | 'uploading' | 'rendering' | 'done' | 'error' | 'cancelled';
  percent: number;
  phase: string;
  currentSec: number;
  totalSec: number;
  outWidth: number;
  outHeight: number;
  hasAudio: boolean;
  uploadedBytes: number;
  nextChunkIndex: number;
  outputBytes: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
  child?: ChildProcess;
}

const jobs = new Map<string, RenderJob>();

let cachedFfmpegAvailable: boolean | null = null;

function checkFfmpegAvailable(): boolean {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    const res = spawnSync('ffmpeg', ['-version'], {
      stdio: 'ignore',
      timeout: 3000,
      shell: false,
    });
    cachedFfmpegAvailable = res.status === 0;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

function ensureRenderBaseDir(): void {
  fs.mkdirSync(RENDER_BASE_DIR, { recursive: true });
}

function resolveInsideBaseDir(...segments: string[]): string | null {
  const resolved = path.resolve(RENDER_BASE_DIR, ...segments);
  if (!resolved.startsWith(RENDER_BASE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function cleanupJobFiles(job: RenderJob): void {
  try {
    if (job.child && !job.child.killed) {
      job.child.kill('SIGTERM');
    }
  } catch {
    // Ignore kill failure
  }
  job.child = undefined;
  try {
    if (job.dir.startsWith(RENDER_BASE_DIR + path.sep)) {
      fs.rmSync(job.dir, { recursive: true, force: true });
    }
  } catch {
    // Ignore fs cleanup failure
  }
}

function sweepExpiredJobs(): void {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.updatedAt > JOB_TTL_MS) {
      cleanupJobFiles(job);
      jobs.delete(id);
    }
  }
}

function clampEven(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, Math.round(val)));
  return Math.max(2, Math.floor(clamped / 2) * 2);
}

function isJobCancelled(job: RenderJob): boolean {
  return job.status === 'cancelled';
}

function isSameOrAllowedOrigin(req: Request): boolean {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'same-origin') return true;

  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  if (isAllowedRequestOrigin(originHeader)) return true;

  try {
    const incomingUrl = new URL(originHeader);
    const incomingHost = incomingUrl.host;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    if (reqHost && incomingHost === reqHost) return true;

    if (
      secFetchSite === 'same-site' ||
      (incomingUrl.protocol === 'https:' &&
        incomingHost.endsWith('.run.app') &&
        (reqHost.startsWith('localhost:') ||
          reqHost.startsWith('127.0.0.1:') ||
          reqHost.endsWith('.run.app')))
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

function sanitizeLayout(raw: unknown): FramedVideoLayoutPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const baseW = Number(obj.width);
  const baseH = Number(obj.height);
  const winX = Number(obj.winX);
  const winY = Number(obj.winY);
  const winW = Number(obj.winW);
  const winH = Number(obj.winH);
  const zoomPct = Number(obj.zoomPct ?? 100);
  const offsetYPct = Number(obj.offsetYPct ?? 50);
  const durationSec = Number(obj.durationSec ?? 0);

  if (
    !Number.isFinite(baseW) ||
    !Number.isFinite(baseH) ||
    !Number.isFinite(winX) ||
    !Number.isFinite(winY) ||
    !Number.isFinite(winW) ||
    !Number.isFinite(winH)
  ) {
    return null;
  }

  const width = clampEven(baseW, 360, 1080);
  const height = clampEven(baseH, 640, 1920);
  const safeWinX = Math.max(0, Math.min(width - 2, Math.round(winX)));
  const safeWinY = Math.max(0, Math.min(height - 2, Math.round(winY)));
  const safeWinW = clampEven(winW, 64, width - safeWinX);
  const safeWinH = clampEven(winH, 64, height - safeWinY);

  const fitMode: 'cover' | 'contain' = obj.fitMode === 'contain' ? 'contain' : 'cover';
  const quality: 'auto' | 'fhd1080' | 'hd720' =
    obj.quality === 'fhd1080' || obj.quality === 'hd720' ? obj.quality : 'auto';

  const hexMatch = HEX_COLOR_REGEX.exec(String(obj.bgHex || '050507').trim());
  const bgHex = hexMatch ? hexMatch[1].toUpperCase() : '050507';

  return {
    width,
    height,
    winX: safeWinX,
    winY: safeWinY,
    winW: safeWinW,
    winH: safeWinH,
    fitMode,
    zoomPct: Number.isFinite(zoomPct) ? Math.max(50, Math.min(250, zoomPct)) : 100,
    offsetYPct: Number.isFinite(offsetYPct) ? Math.max(0, Math.min(100, offsetYPct)) : 50,
    bgHex,
    quality,
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.min(7200, durationSec) : 0,
  };
}

async function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  return new Promise((resolve) => {
    const child = spawn(
      'ffprobe',
      ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath],
      { shell: false, stdio: ['ignore', 'pipe', 'ignore'] }
    );

    let out = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
    });
    child.on('error', () => {
      resolve({
        durationSec: 0,
        width: 0,
        height: 0,
        rotationDeg: 0,
        hasVideo: false,
        hasAudio: false,
        audioCodec: '',
      });
    });
    child.on('close', () => {
      try {
        const parsed = JSON.parse(out) as {
          format?: { duration?: string };
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
            tags?: { rotate?: string };
            side_data_list?: Array<{ rotation?: number | string }>;
          }>;
        };
        const dur = Number(parsed?.format?.duration || 0);
        const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
        const vStream = streams.find((s) => s.codec_type === 'video');
        const aStream = streams.find((s) => s.codec_type === 'audio');

        let rotationDeg = 0;
        if (vStream?.tags?.rotate) {
          rotationDeg = Number(vStream.tags.rotate) || 0;
        } else if (Array.isArray(vStream?.side_data_list)) {
          const rotEntry = vStream.side_data_list.find((sd) => sd.rotation !== undefined);
          if (rotEntry) rotationDeg = Number(rotEntry.rotation) || 0;
        }

        const rawW = Number(vStream?.width || 0);
        const rawH = Number(vStream?.height || 0);
        const normalizedRot = ((Math.round(rotationDeg) % 360) + 360) % 360;
        const swapped = normalizedRot === 90 || normalizedRot === 270;

        resolve({
          durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
          width: swapped ? rawH : rawW,
          height: swapped ? rawW : rawH,
          rotationDeg: normalizedRot,
          hasVideo: Boolean(vStream && rawW > 0 && rawH > 0),
          hasAudio: Boolean(aStream),
          audioCodec: String(aStream?.codec_name || '').toLowerCase(),
        });
      } catch {
        resolve({
          durationSec: 0,
          width: 0,
          height: 0,
          rotationDeg: 0,
          hasVideo: false,
          hasAudio: false,
          audioCodec: '',
        });
      }
    });
  });
}

/**
 * Builds a single-overlay, zero-color-generator FFmpeg filter_complex that matches the studio canvas
 * pixel-for-pixel while running 2x-3x faster on CPU (pure YUV scale + crop + pad, 1 overlay pass).
 */
function buildFastSingleOverlayFilter(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  wX: number;
  wY: number;
  wW: number;
  wH: number;
  fitMode: 'cover' | 'contain';
  zoomPct: number;
  offsetYPct: number;
  bgHex: string;
}): string {
  const { srcW, srcH, outW, outH, wX, wY, wW, wH, fitMode, zoomPct, offsetYPct, bgHex } = params;

  const baseScale =
    fitMode === 'contain' ? Math.min(wW / srcW, wH / srcH) : Math.max(wW / srcW, wH / srcH);
  const totalScale = baseScale * (zoomPct / 100);

  const scaledW = clampEven(srcW * totalScale, 2, 4096);
  const scaledH = clampEven(srcH * totalScale, 2, 4096);

  const dxInWin = (wW - scaledW) / 2;
  const dyInWin = (wH - scaledH) / 2 + ((offsetYPct - 50) / 50) * (wH * 0.35);

  let visX0 = Math.max(0, Math.round(dxInWin));
  let visX1 = Math.min(wW, Math.round(dxInWin + scaledW));
  if (visX1 - visX0 < 2) {
    visX0 = Math.max(0, Math.min(wW - 2, visX0));
    visX1 = visX0 + 2;
  }

  let visY0 = Math.max(0, Math.round(dyInWin));
  let visY1 = Math.min(wH, Math.round(dyInWin + scaledH));
  if (visY1 - visY0 < 2) {
    visY0 = Math.max(0, Math.min(wH - 2, visY0));
    visY1 = visY0 + 2;
  }

  const cropW = Math.min(scaledW, Math.max(2, visX1 - visX0));
  const cropH = Math.min(scaledH, Math.max(2, visY1 - visY0));
  const cropX = Math.max(0, Math.min(scaledW - cropW, Math.round(visX0 - dxInWin)));
  const cropY = Math.max(0, Math.min(scaledH - cropH, Math.round(visY0 - dyInWin)));

  const padX = Math.max(0, Math.min(outW - cropW, wX + visX0));
  const padY = Math.max(0, Math.min(outH - cropH, wY + visY0));

  return [
    `[0:v]fps=30,scale=${scaledW}:${scaledH}:flags=fast_bilinear,crop=${cropW}:${cropH}:${cropX}:${cropY},pad=${outW}:${outH}:${padX}:${padY}:color=0x${bgHex},setsar=1[base]`,
    `[1:v]scale=${outW}:${outH}:flags=lanczos,format=rgba,setsar=1[ov]`,
    `[base][ov]overlay=0:0:eof_action=repeat:format=auto,format=yuv420p[outv]`,
  ].join(';');
}

async function startFfmpegRender(job: RenderJob): Promise<void> {
  if (isJobCancelled(job)) return;

  job.status = 'rendering';
  job.phase = 'Analisando vídeo original...';
  job.percent = 26;
  job.updatedAt = Date.now();

  const probe = await probeMedia(job.inputPath);
  if (isJobCancelled(job)) return;

  if (!probe.hasVideo || probe.width <= 0 || probe.height <= 0) {
    job.status = 'error';
    job.error = 'O arquivo enviado não possui uma faixa de vídeo válida.';
    job.updatedAt = Date.now();
    cleanupJobFiles(job);
    return;
  }

  const totalSec = probe.durationSec > 0 ? probe.durationSec : job.layout.durationSec || 0;
  job.totalSec = totalSec;
  job.hasAudio = probe.hasAudio;

  // Smart quality selection:
  // 'auto' renders HD 720x1280 for videos > 60s (2.7x faster than realtime, crisp social video)
  // and Full HD 1080x1920 for shorter clips. User can override anytime with Full HD 1080p or HD 720p.
  const use720p =
    job.layout.quality === 'hd720' || (job.layout.quality === 'auto' && totalSec > 60);

  const scaleFactor = use720p ? 720 / job.layout.width : 1;
  const outW = clampEven(job.layout.width * scaleFactor, 360, 1080);
  const outH = clampEven(job.layout.height * scaleFactor, 640, 1920);
  const wX = Math.max(0, Math.round(job.layout.winX * scaleFactor));
  const wY = Math.max(0, Math.round(job.layout.winY * scaleFactor));
  const wW = clampEven(job.layout.winW * scaleFactor, 64, outW - wX);
  const wH = clampEven(job.layout.winH * scaleFactor, 64, outH - wY);

  job.outWidth = outW;
  job.outHeight = outH;

  const filterComplex = buildFastSingleOverlayFilter({
    srcW: probe.width,
    srcH: probe.height,
    outW,
    outH,
    wX,
    wY,
    wW,
    wH,
    fitMode: job.layout.fitMode,
    zoomPct: job.layout.zoomPct,
    offsetYPct: job.layout.offsetYPct,
    bgHex: job.layout.bgHex,
  });

  // Universal Windows Media Player / iOS / Android / Instagram / WhatsApp MP4 profile:
  // H.264 Main L4.1, zero B-frames (-bf 0 -> zero decode stutter), 2s GOP, CFR 30fps, mp42 + faststart.
  const maxrate = use720p ? '3000k' : '5000k';
  const bufsize = use720p ? '6000k' : '10000k';

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-threads',
    '0',
    '-i',
    job.inputPath,
    '-i',
    job.overlayPath,
    '-filter_complex',
    filterComplex,
    '-map',
    '[outv]',
    '-map',
    '0:a:0?',
    '-c:v',
    'libx264',
    '-preset',
    'superfast',
    '-crf',
    '23',
    '-maxrate',
    maxrate,
    '-bufsize',
    bufsize,
    '-profile:v',
    'main',
    '-level',
    '4.1',
    '-bf',
    '0',
    '-g',
    '60',
    '-keyint_min',
    '60',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-vsync',
    'cfr',
    '-max_muxing_queue_size',
    '4096',
    '-brand',
    'mp42',
    '-movflags',
    '+faststart',
  ];

  if (probe.hasAudio) {
    if (probe.audioCodec === 'aac') {
      // Stream-copy native AAC audio: 0% CPU cost, zero sync drift, original fidelity
      args.push('-c:a', 'copy', '-shortest');
    } else {
      args.push(
        '-c:a',
        'aac',
        '-profile:a',
        'aac_low',
        '-b:a',
        '128k',
        '-ac',
        '2',
        '-ar',
        '48000',
        '-af',
        'aresample=async=1:first_pts=0',
        '-shortest'
      );
    }
  } else {
    args.push('-an');
  }

  args.push('-progress', 'pipe:1', '-nostats', job.outputPath);

  job.phase = `Renderizando MP4 (${outW}×${outH} · 30fps)...`;
  job.percent = 28;
  job.updatedAt = Date.now();

  const child = spawn('ffmpeg', args, {
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  job.child = child;

  let stderrTail = '';
  let stdoutBuf = '';

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf += chunk.toString('utf8');
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('out_time_us=')) {
        const us = Number(trimmed.slice('out_time_us='.length));
        if (Number.isFinite(us) && us >= 0) {
          const sec = us / 1_000_000;
          job.currentSec = sec;
          if (job.totalSec > 0) {
            const renderRatio = Math.min(1, sec / job.totalSec);
            job.percent = Math.min(93, Math.round(28 + renderRatio * 65));
          } else {
            job.percent = Math.min(92, job.percent + 1);
          }
          job.updatedAt = Date.now();
        }
      } else if (trimmed === 'progress=end') {
        job.percent = 94;
        job.phase = 'Verificando integridade do arquivo MP4...';
        job.updatedAt = Date.now();
      }
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-600);
  });

  child.on('error', (err) => {
    if (isJobCancelled(job)) return;
    job.status = 'error';
    job.error = `Falha ao iniciar o motor FFmpeg: ${err.message}`;
    job.updatedAt = Date.now();
    cleanupJobFiles(job);
  });

  child.on('close', (code) => {
    job.child = undefined;
    if (isJobCancelled(job)) {
      cleanupJobFiles(job);
      return;
    }

    if (code !== 0 || !fs.existsSync(job.outputPath)) {
      job.status = 'error';
      job.error = stderrTail
        ? `Erro na renderização MP4: ${stderrTail.split('\n')[0].slice(0, 180)}`
        : 'Não foi possível renderizar este arquivo de vídeo no servidor.';
      job.updatedAt = Date.now();
      cleanupJobFiles(job);
      return;
    }

    // Verify rendered MP4 integrity with ffprobe before marking done
    void (async () => {
      try {
        const outStat = await fs.promises.stat(job.outputPath);
        const verified = await probeMedia(job.outputPath);
        if (isJobCancelled(job)) {
          cleanupJobFiles(job);
          return;
        }
        if (outStat.size <= 0 || !verified.hasVideo) {
          job.status = 'error';
          job.error = 'O arquivo MP4 gerado não passou na verificação de integridade.';
          job.updatedAt = Date.now();
          cleanupJobFiles(job);
          return;
        }

        job.outputBytes = outStat.size;
        job.hasAudio = verified.hasAudio;
        job.status = 'done';
        job.percent = 95;
        job.currentSec = verified.durationSec || job.totalSec || job.currentSec;
        job.totalSec = verified.durationSec || job.totalSec;
        job.phase = 'MP4 validado! Transferindo arquivo...';
        job.updatedAt = Date.now();

        // Free input disk space right away while keeping verified output.mp4 ready for download
        await Promise.allSettled([
          fs.promises.rm(job.inputPath, { force: true }),
          fs.promises.rm(job.overlayPath, { force: true }),
        ]);
      } catch {
        job.status = 'error';
        job.error = 'Falha ao validar o arquivo MP4 finalizado.';
        job.updatedAt = Date.now();
        cleanupJobFiles(job);
      }
    })();
  });
}

export function registerVideoRenderRoutes(app: Express): void {
  const sweepTimer = setInterval(sweepExpiredJobs, 5 * 60 * 1000);
  sweepTimer.unref?.();

  // Capability probe
  app.get('/api/render-framed-video/capabilities', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ffmpeg: checkFfmpegAvailable(),
      chunked: true,
      chunkBytes: DEFAULT_CHUNK_BYTES,
      maxMb: 2048,
    });
  });

  // Step 1: Initialize job with validated layout + PNG overlay
  app.post('/api/render-framed-video/init', async (req: Request, res: Response) => {
    if (!isSameOrAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      return;
    }
    if (!checkFfmpegAvailable()) {
      res.status(503).json({ error: 'Renderizador FFmpeg indisponível neste servidor.' });
      return;
    }

    sweepExpiredJobs();
    const activeCount = Array.from(jobs.values()).filter(
      (j) => j.status === 'uploading' || j.status === 'rendering'
    ).length;
    if (activeCount >= MAX_CONCURRENT_RENDERS) {
      res.status(429).json({
        error:
          'Há outras renderizações em andamento no momento. Aguarde alguns segundos e tente novamente.',
      });
      return;
    }

    const body = (req.body || {}) as {
      overlayPngDataUrl?: unknown;
      layout?: unknown;
    };

    const layout = sanitizeLayout(body.layout);
    if (!layout) {
      res.status(400).json({ error: 'Parâmetros de layout da moldura inválidos.' });
      return;
    }

    if (typeof body.overlayPngDataUrl !== 'string') {
      res.status(400).json({ error: 'Moldura PNG inválida.' });
      return;
    }

    const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      body.overlayPngDataUrl.trim()
    );
    if (!match) {
      res.status(400).json({ error: 'Formato da moldura deve ser PNG válido.' });
      return;
    }

    const overlayBuffer = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
    const isPngMagic =
      overlayBuffer.length >= 8 &&
      overlayBuffer[0] === 0x89 &&
      overlayBuffer[1] === 0x50 &&
      overlayBuffer[2] === 0x4e &&
      overlayBuffer[3] === 0x47 &&
      overlayBuffer[4] === 0x0d &&
      overlayBuffer[5] === 0x0a &&
      overlayBuffer[6] === 0x1a &&
      overlayBuffer[7] === 0x0a;
    if (!isPngMagic || overlayBuffer.length > MAX_OVERLAY_PNG_BYTES) {
      res
        .status(400)
        .json({ error: 'Arquivo de moldura PNG inválido ou acima do limite (15 MB).' });
      return;
    }

    ensureRenderBaseDir();
    const jobId = crypto.randomBytes(16).toString('hex');
    const jobDir = resolveInsideBaseDir(jobId);
    const inputPath = resolveInsideBaseDir(jobId, 'input.video');
    const overlayPath = resolveInsideBaseDir(jobId, 'overlay.png');
    const outputPath = resolveInsideBaseDir(jobId, 'output.mp4');
    if (!jobDir || !inputPath || !overlayPath || !outputPath) {
      res.status(500).json({ error: 'Falha ao alocar arquivos temporários.' });
      return;
    }

    try {
      await fs.promises.mkdir(jobDir, { recursive: true });
      await fs.promises.writeFile(overlayPath, overlayBuffer);
    } catch {
      res.status(500).json({ error: 'Não foi possível salvar a moldura temporária.' });
      return;
    }

    const now = Date.now();
    const job: RenderJob = {
      id: jobId,
      dir: jobDir,
      inputPath,
      overlayPath,
      outputPath,
      layout,
      status: 'awaiting_upload',
      percent: 2,
      phase: 'Aguardando envio do vídeo...',
      currentSec: 0,
      totalSec: layout.durationSec || 0,
      outWidth: layout.width,
      outHeight: layout.height,
      hasAudio: false,
      uploadedBytes: 0,
      nextChunkIndex: 0,
      outputBytes: 0,
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(jobId, job);

    res.json({ ok: true, jobId });
  });

  // Step 2A: Non-blocking chunked upload (4 MB chunks -> bypasses Cloud Run 32 MB request limit)
  app.post('/api/render-framed-video/:jobId/chunk', (req: Request, res: Response) => {
    if (!isSameOrAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      return;
    }

    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador de renderização inválido.' });
      return;
    }

    const job = jobs.get(jobId);
    if (!job || (job.status !== 'awaiting_upload' && job.status !== 'uploading')) {
      res.status(404).json({ error: 'Sessão de envio não encontrada ou já encerrada.' });
      return;
    }

    const chunkIndex = Number(req.query.index);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      res.status(400).json({ error: 'Índice de bloco inválido.' });
      return;
    }

    if (chunkIndex !== job.nextChunkIndex) {
      res.status(409).json({
        error: 'Bloco fora de ordem.',
        expectedIndex: job.nextChunkIndex,
      });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);
    job.status = 'uploading';
    job.updatedAt = Date.now();

    const chunks: Buffer[] = [];
    let chunkBytes = 0;
    let aborted = false;

    const failChunk = (statusCode: number, message: string) => {
      if (aborted) return;
      aborted = true;
      if (!res.headersSent) {
        res.status(statusCode).json({ error: message });
      }
    };

    req.on('data', (buf: Buffer) => {
      if (aborted) return;
      chunkBytes += buf.length;
      if (chunkBytes > MAX_SINGLE_CHUNK_BYTES) {
        req.pause();
        failChunk(413, 'Bloco de envio excede o limite permitido.');
        return;
      }
      if (job.uploadedBytes + chunkBytes > MAX_VIDEO_UPLOAD_BYTES) {
        req.pause();
        failChunk(413, 'O vídeo excede o limite máximo permitido de 2 GB.');
        return;
      }
      chunks.push(buf);
    });

    req.on('aborted', () => {
      failChunk(499, 'Envio do bloco interrompido.');
    });

    req.on('error', () => {
      failChunk(500, 'Erro de conexão durante o envio do bloco.');
    });

    req.on('end', () => {
      if (aborted) return;
      if (chunkBytes === 0) {
        failChunk(400, 'Bloco de vídeo vazio.');
        return;
      }
      const combined = Buffer.concat(chunks, chunkBytes);
      fs.promises
        .appendFile(job.inputPath, combined)
        .then(() => {
          job.uploadedBytes += chunkBytes;
          job.nextChunkIndex += 1;
          job.updatedAt = Date.now();
          res.json({
            ok: true,
            chunkIndex,
            uploadedBytes: job.uploadedBytes,
          });
        })
        .catch(() => {
          failChunk(500, 'Erro ao gravar bloco temporário no servidor.');
        });
    });
  });

  // Step 2B: Start FFmpeg processing once all chunks are uploaded
  app.post('/api/render-framed-video/:jobId/start', (req: Request, res: Response) => {
    if (!isSameOrAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      return;
    }

    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }

    const job = jobs.get(jobId);
    if (!job || (job.status !== 'uploading' && job.status !== 'awaiting_upload')) {
      res.status(404).json({ error: 'Sessão de renderização não encontrada.' });
      return;
    }

    if (job.uploadedBytes <= 0 || !fs.existsSync(job.inputPath)) {
      res.status(400).json({ error: 'Nenhum dado de vídeo foi recebido.' });
      return;
    }

    job.percent = 25;
    job.phase = 'Iniciando renderização MP4 acelerada...';
    job.updatedAt = Date.now();
    void startFfmpegRender(job);
    res.json({ ok: true, jobId: job.id, bytes: job.uploadedBytes });
  });

  // Step 3: Poll real-time progress
  app.get('/api/render-framed-video/:jobId/status', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Tarefa de renderização não encontrada.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: job.status,
      percent: job.percent,
      phase: job.phase,
      currentSec: job.currentSec,
      totalSec: job.totalSec,
      outWidth: job.outWidth,
      outHeight: job.outHeight,
      hasAudio: job.hasAudio,
      outputBytes: job.outputBytes,
      error: job.error,
    });
  });

  // Step 4A: Verified chunked download (4 MB chunks -> bypasses Cloud Run 32 MB response limit)
  app.get('/api/render-framed-video/:jobId/chunk', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job || job.status !== 'done' || !fs.existsSync(job.outputPath)) {
      res.status(404).json({ error: 'Arquivo MP4 ainda não está pronto ou expirou.' });
      return;
    }

    const totalSize = job.outputBytes || fs.statSync(job.outputPath).size;
    const offset = Number(req.query.offset ?? 0);
    const requestedLen = Number(req.query.length ?? DEFAULT_CHUNK_BYTES);

    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset >= totalSize ||
      !Number.isInteger(requestedLen) ||
      requestedLen <= 0
    ) {
      res.status(400).json({ error: 'Faixa de bytes inválida.' });
      return;
    }

    const safeLen = Math.min(MAX_SINGLE_CHUNK_BYTES, requestedLen, totalSize - offset);
    const end = offset + safeLen - 1;
    job.updatedAt = Date.now();

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(safeLen));
    res.setHeader('X-Total-Bytes', String(totalSize));
    res.setHeader('Cache-Control', 'no-store');

    const stream = fs.createReadStream(job.outputPath, { start: offset, end });
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      }
    });
    stream.pipe(res);
  });

  // Step 4B: Direct Range-capable download (for small files <= 20 MB or direct retry)
  app.get('/api/render-framed-video/:jobId/download', (req: Request, res: Response) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job || job.status !== 'done' || !fs.existsSync(job.outputPath)) {
      res.status(404).json({ error: 'Arquivo MP4 ainda não está pronto ou expirou.' });
      return;
    }

    const stat = fs.statSync(job.outputPath);
    const totalSize = stat.size;
    job.updatedAt = Date.now();

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="fortnews-video-moldura-${jobId.slice(0, 8)}.mp4"`
    );

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim());
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(totalSize - 1, Number(m[2])) : totalSize - 1;
        if (start >= 0 && start <= end && start < totalSize) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(end - start + 1));
          const rangeStream = fs.createReadStream(job.outputPath, { start, end });
          rangeStream.pipe(res);
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(totalSize));
    const stream = fs.createReadStream(job.outputPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      }
    });
    stream.pipe(res);
  });

  // Cancel active job or clean up completed job files immediately
  app.delete('/api/render-framed-video/:jobId', (req: Request, res: Response) => {
    if (!isSameOrAllowedOrigin(req)) {
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      return;
    }
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (job) {
      if (job.status !== 'done') {
        job.status = 'cancelled';
      }
      cleanupJobFiles(job);
      jobs.delete(jobId);
    }
    res.json({ ok: true });
  });
}
