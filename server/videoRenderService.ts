import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Express, Request, Response } from 'express';
import { isAllowedRequestOrigin } from './oauthHelpers';

const RENDER_BASE_DIR = path.resolve(os.tmpdir(), 'fortnews-video-render');
const MAX_VIDEO_UPLOAD_BYTES = 310 * 1024 * 1024; // 300 MB + container margin
const MAX_OVERLAY_PNG_BYTES = 15 * 1024 * 1024;
const JOB_TTL_MS = 20 * 60 * 1000; // 20 minutes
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
  hasAudio: boolean;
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

async function probeInputMedia(
  inputPath: string
): Promise<{ durationSec: number; hasAudio: boolean; hasVideo: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type',
        '-of',
        'json',
        inputPath,
      ],
      { shell: false, stdio: ['ignore', 'pipe', 'ignore'] }
    );

    let out = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
    });
    child.on('error', () => {
      resolve({ durationSec: 0, hasAudio: false, hasVideo: true });
    });
    child.on('close', () => {
      try {
        const parsed = JSON.parse(out) as {
          format?: { duration?: string };
          streams?: Array<{ codec_type?: string }>;
        };
        const dur = Number(parsed?.format?.duration || 0);
        const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
        const hasAudio = streams.some((s) => s.codec_type === 'audio');
        const hasVideo = streams.some((s) => s.codec_type === 'video');
        resolve({
          durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
          hasAudio,
          hasVideo,
        });
      } catch {
        resolve({ durationSec: 0, hasAudio: false, hasVideo: true });
      }
    });
  });
}

function isJobCancelled(job: RenderJob): boolean {
  return job.status === 'cancelled';
}

function isSameOrAllowedOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  if (isAllowedRequestOrigin(originHeader)) return true;
  try {
    const incomingHost = new URL(originHeader).host;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    return Boolean(reqHost) && incomingHost === reqHost;
  } catch {
    return false;
  }
}

async function startFfmpegRender(job: RenderJob): Promise<void> {
  if (isJobCancelled(job)) return;

  job.status = 'rendering';
  job.phase = 'Analisando vídeo original...';
  job.percent = 26;
  job.updatedAt = Date.now();

  const probe = await probeInputMedia(job.inputPath);
  if (isJobCancelled(job)) return;

  if (!probe.hasVideo) {
    job.status = 'error';
    job.error = 'O arquivo enviado não possui faixa de vídeo válida.';
    job.updatedAt = Date.now();
    cleanupJobFiles(job);
    return;
  }

  const totalSec = probe.durationSec > 0 ? probe.durationSec : job.layout.durationSec || 0;
  job.totalSec = totalSec;
  job.hasAudio = probe.hasAudio;

  // Choose output resolution cleanly:
  // 'auto' uses crisp 720x1280 for very long videos (> 3 min) for blazing speed, and Full HD 1080x1920 otherwise.
  const use720p =
    job.layout.quality === 'hd720' ||
    (job.layout.quality === 'auto' && totalSec > 180);

  const scaleFactor = use720p ? 720 / job.layout.width : 1;
  const outW = clampEven(job.layout.width * scaleFactor, 360, 1080);
  const outH = clampEven(job.layout.height * scaleFactor, 640, 1920);
  const wX = Math.max(0, Math.round(job.layout.winX * scaleFactor));
  const wY = Math.max(0, Math.round(job.layout.winY * scaleFactor));
  const wW = clampEven(job.layout.winW * scaleFactor, 64, outW - wX);
  const wH = clampEven(job.layout.winH * scaleFactor, 64, outH - wY);

  const z = Number((job.layout.zoomPct / 100).toFixed(4));
  const offsetPx = Math.round(((job.layout.offsetYPct - 50) / 50) * (wH * 0.35));
  const fitFn = job.layout.fitMode === 'contain' ? 'min' : 'max';
  const fitExpr = `${fitFn}(${wW}/iw,${wH}/ih)`;

  const filterComplex = [
    `color=c=0x${job.layout.bgHex}:s=${wW}x${wH}:r=30[winbg]`,
    `[0:v]fps=30,scale=w='max(2,trunc(iw*${fitExpr}*${z}/2)*2)':h='max(2,trunc(ih*${fitExpr}*${z}/2)*2)':flags=bilinear,setsar=1[vscaled]`,
    `[winbg][vscaled]overlay=x='(W-w)/2':y='(H-h)/2+(${offsetPx})':shortest=1[vwin]`,
    `color=c=0x${job.layout.bgHex}:s=${outW}x${outH}:r=30[base]`,
    `[base][vwin]overlay=x=${wX}:y=${wY}:shortest=1[withvid]`,
    `[1:v]scale=${outW}:${outH}:flags=lanczos,setsar=1[ov]`,
    `[withvid][ov]overlay=x=0:y=0:eof_action=repeat,format=yuv420p[outv]`,
  ].join(';');

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    job.inputPath,
    '-i',
    job.overlayPath,
    '-filter_complex',
    filterComplex,
    '-map',
    '[outv]',
    '-map',
    '0:a?',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-profile:v',
    'main',
    '-level',
    '4.1',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-vsync',
    'cfr',
    '-movflags',
    '+faststart',
  ];

  if (probe.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000');
  } else {
    args.push('-an');
  }

  args.push('-progress', 'pipe:1', '-nostats', job.outputPath);

  job.phase = `Renderizando MP4 (${outW}×${outH} · 30fps CFR)...`;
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
            job.percent = Math.min(97, Math.round(28 + renderRatio * 69));
          } else {
            job.percent = Math.min(95, job.percent + 1);
          }
          job.updatedAt = Date.now();
        }
      } else if (trimmed === 'progress=end') {
        job.percent = 98;
        job.phase = 'Finalizando arquivo MP4...';
        job.updatedAt = Date.now();
      }
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-600);
  });

  child.on('error', (err) => {
    if (job.status === 'cancelled') return;
    job.status = 'error';
    job.error = `Falha ao iniciar o motor FFmpeg: ${err.message}`;
    job.updatedAt = Date.now();
    cleanupJobFiles(job);
  });

  child.on('close', (code) => {
    job.child = undefined;
    if (job.status === 'cancelled') {
      cleanupJobFiles(job);
      return;
    }
    if (code === 0 && fs.existsSync(job.outputPath)) {
      job.status = 'done';
      job.percent = 100;
      job.currentSec = job.totalSec || job.currentSec;
      job.phase = 'MP4 pronto! Iniciando download...';
      job.updatedAt = Date.now();
      // Remove raw uploaded source video right away to free disk space
      try {
        fs.rmSync(job.inputPath, { force: true });
        fs.rmSync(job.overlayPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    } else {
      job.status = 'error';
      job.error = stderrTail
        ? `Erro na renderização MP4: ${stderrTail.split('\n')[0].slice(0, 180)}`
        : 'Não foi possível renderizar este arquivo de vídeo no servidor.';
      job.updatedAt = Date.now();
      cleanupJobFiles(job);
    }
  });
}

export function registerVideoRenderRoutes(app: Express): void {
  // Periodic background sweep of stale temp render folders
  const sweepTimer = setInterval(sweepExpiredJobs, 5 * 60 * 1000);
  sweepTimer.unref?.();

  // Capability probe (used by browser studio to detect native FFmpeg availability)
  app.get('/api/render-framed-video/capabilities', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ffmpeg: checkFfmpegAvailable(),
      maxMb: 300,
    });
  });

  // Step 1: Initialize render job with layout + transparent PNG overlay
  app.post('/api/render-framed-video/init', (req: Request, res: Response) => {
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
        error: 'Há outras renderizações em andamento no momento. Aguarde alguns segundos e tente novamente.',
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
      res.status(400).json({ error: 'Arquivo de moldura PNG inválido ou acima do limite (15 MB).' });
      return;
    }

    ensureRenderBaseDir();
    const jobId = crypto.randomBytes(16).toString('hex');
    const jobDir = resolveInsideBaseDir(jobId);
    if (!jobDir) {
      res.status(500).json({ error: 'Falha ao alocar diretório temporário.' });
      return;
    }

    const inputPath = resolveInsideBaseDir(jobId, 'input.video');
    const overlayPath = resolveInsideBaseDir(jobId, 'overlay.png');
    const outputPath = resolveInsideBaseDir(jobId, 'output.mp4');
    if (!inputPath || !overlayPath || !outputPath) {
      res.status(500).json({ error: 'Falha ao preparar arquivos temporários.' });
      return;
    }

    try {
      fs.mkdirSync(jobDir, { recursive: true });
      fs.writeFileSync(overlayPath, overlayBuffer);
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
      hasAudio: false,
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(jobId, job);

    res.json({ ok: true, jobId });
  });

  // Step 2: Stream raw video bytes directly to disk (0 MB RAM buffering) and trigger FFmpeg
  app.post('/api/render-framed-video/:jobId/upload', (req: Request, res: Response) => {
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
    if (!job || job.status !== 'awaiting_upload') {
      res.status(404).json({ error: 'Sessão de renderização não encontrada ou já iniciada.' });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);

    job.status = 'uploading';
    job.phase = 'Recebendo vídeo original...';
    job.percent = 5;
    job.updatedAt = Date.now();

    const writeStream = fs.createWriteStream(job.inputPath);
    let receivedBytes = 0;
    let aborted = false;

    const abortUpload = (statusCode: number, message: string) => {
      if (aborted) return;
      aborted = true;
      writeStream.destroy();
      job.status = 'error';
      job.error = message;
      job.updatedAt = Date.now();
      cleanupJobFiles(job);
      if (!res.headersSent) {
        res.status(statusCode).json({ error: message });
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_VIDEO_UPLOAD_BYTES) {
        req.pause();
        abortUpload(413, 'O vídeo excede o limite máximo permitido de 300 MB.');
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!aborted) req.resume();
        });
      }
    });

    req.on('aborted', () => {
      abortUpload(499, 'Envio do vídeo cancelado pelo navegador.');
    });

    req.on('error', () => {
      abortUpload(500, 'Erro de conexão durante o envio do vídeo.');
    });

    writeStream.on('error', () => {
      abortUpload(500, 'Erro ao gravar vídeo temporário para renderização.');
    });

    req.on('end', () => {
      if (aborted) return;
      if (receivedBytes === 0) {
        abortUpload(400, 'Nenhum dado de vídeo foi enviado.');
        return;
      }
      writeStream.end(() => {
        if (aborted) return;
        job.percent = 25;
        job.phase = 'Iniciando renderização MP4 acelerada...';
        job.updatedAt = Date.now();
        void startFfmpegRender(job);
        res.json({ ok: true, jobId: job.id, bytes: receivedBytes });
      });
    });
  });

  // Step 3: Poll real-time FFmpeg render progress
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
      hasAudio: job.hasAudio,
      error: job.error,
    });
  });

  // Step 4: Download completed MP4 and schedule temp cleanup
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
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="fortnews-video-moldura-${jobId.slice(0, 8)}.mp4"`);

    const stream = fs.createReadStream(job.outputPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      }
    });
    res.on('finish', () => {
      cleanupJobFiles(job);
      jobs.delete(jobId);
    });
    stream.pipe(res);
  });

  // Cancel active job and immediately terminate FFmpeg + delete temp files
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
      job.status = 'cancelled';
      cleanupJobFiles(job);
      jobs.delete(jobId);
    }
    res.json({ ok: true });
  });
}
