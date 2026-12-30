import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  Film,
  Layers,
  Loader2,
  Newspaper,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Square,
  Star,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { NEWS_TERRITORIES, OFFICIAL_BRAND_LOGOS } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { PautaSearchPicker } from './PautaSearchPicker';
import { ImageUploadDropzone } from '../ui/ImageUploadDropzone';
import { FloatingPreviewDock } from '../ui/FloatingPreviewDock';
import {
  captureVideoPosterCanvas,
  exportFramedVideo,
  FramedVideoExportProgress,
  FramedVideoQualityMode,
  FramedVideoServerLayout,
} from '../../utils/videoFrameExporter';

export type VideoFrameTemplate = 'reportagem_vertical' | 'news_horizontal';

const LEGACY_FORTNEWS_VECTOR_LOGO_URL =
  '/assets/aistudio/Logotipo_FortNews_vetorizado__9__b9ef51c4.png';

export const OFFICIAL_FORTNEWS_VECTOR_LOGO_URL =
  '/assets/aistudio/Logo_FortNews_Vetorizado_Nova_Marca__Usar_Esse__26069d61.png';

const VIDEO_FRAME_PRESETS_KEY = 'fortnews_video_frame_presets_v1';
const VIDEO_FRAME_DEFAULT_PRESET_KEY = 'fortnews_video_frame_default_preset_v1';
const MAX_FRAME_VIDEO_MB = 2048; // 2 GB
const MAX_FRAME_VIDEO_LABEL = '2 GB';
const MAX_FRAME_VIDEO_BYTES = MAX_FRAME_VIDEO_MB * 1024 * 1024;

interface VideoFramePreset {
  id: string;
  name: string;
  builtIn?: boolean;
  template: VideoFrameTemplate;
  accentColor: string;
  showLogo?: boolean;
  logoUrl: string;
  logoScale: number;
  reportagemTitle: string;
  reportagemBottomLabel: string;
  reportagemCityTag: string;
  topHeadline: string;
  cityTag: string;
  bottomHeadline: string;
  leadText: string;
  groupLabel: string;
  portalUrl: string;
  socialHandle: string;
  sloganText: string;
  showViewfinder: boolean;
  mediaFit: 'cover' | 'contain';
  mediaZoom: number;
  mediaOffsetY: number;
}

const BUILTIN_VIDEO_FRAME_PRESETS: VideoFramePreset[] = [
  {
    id: 'builtin-fortnews-oficial',
    name: 'FortNews Oficial',
    builtIn: true,
    template: 'reportagem_vertical',
    accentColor: '#fa6607',
    logoUrl: OFFICIAL_FORTNEWS_VECTOR_LOGO_URL,
    logoScale: 105,
    reportagemTitle: 'COBERTURA EXCLUSIVA\nMATÉRIA EM VÍDEO',
    reportagemBottomLabel: 'REPORTAGEM',
    reportagemCityTag: 'CIMBAJU',
    topHeadline: 'MEGAOPERAÇÃO\nDA PM',
    cityTag: 'MAIRIPORÃ',
    bottomHeadline:
      'FORÇA TÁTICA DESARTICULA LABORATÓRIO DO TRÁFICO E APREENDE 1,3 TONELADA DE DROGAS E ARMAS EM MAIRIPORÃ',
    leadText:
      'A Polícia Militar do Estado de São Paulo, por meio da equipe de Força Tática do 26º BPM/M, desmantelou uma refinaria clandestina de entorpecentes na noite do último sábado...',
    groupLabel: 'Grupo FortNews',
    portalUrl: 'www.jornalfortnews.com.br',
    socialHandle: '@grupofortnews',
    sloganText: 'INFORMAÇÃO QUE CONECTA VOCÊ',
    showViewfinder: true,
    mediaFit: 'cover',
    mediaZoom: 100,
    mediaOffsetY: 50,
  },
  {
    id: 'builtin-plantao-urgente',
    name: 'Plantão Urgente',
    builtIn: true,
    template: 'reportagem_vertical',
    accentColor: '#DC2626',
    logoUrl: OFFICIAL_FORTNEWS_VECTOR_LOGO_URL,
    logoScale: 110,
    reportagemTitle: 'PLANTÃO URGENTE\nÚLTIMAS INFORMAÇÕES',
    reportagemBottomLabel: 'PLANTÃO',
    reportagemCityTag: 'CIMBAJU',
    topHeadline: 'PLANTÃO\nURGENTE',
    cityTag: 'CIMBAJU',
    bottomHeadline: 'ATUALIZAÇÃO EM TEMPO REAL DA REDAÇÃO DO PORTAL JORNAL FORTNEWS',
    leadText: 'Acompanhe os detalhes completos em tempo real no Portal Jornal FortNews.',
    groupLabel: 'Grupo FortNews',
    portalUrl: 'www.jornalfortnews.com.br',
    socialHandle: '@grupofortnews',
    sloganText: 'INFORMAÇÃO QUE CONECTA VOCÊ',
    showViewfinder: true,
    mediaFit: 'cover',
    mediaZoom: 100,
    mediaOffsetY: 50,
  },
  {
    id: 'builtin-especial-dourado',
    name: 'Especial CIMBAJU',
    builtIn: true,
    template: 'reportagem_vertical',
    accentColor: '#D4AF37',
    logoUrl: OFFICIAL_FORTNEWS_VECTOR_LOGO_URL,
    logoScale: 105,
    reportagemTitle: 'ENTREVISTA ESPECIAL\nCOBERTURA REGIONAL',
    reportagemBottomLabel: 'EXCLUSIVO',
    reportagemCityTag: 'CIMBAJU',
    topHeadline: 'COBERTURA\nESPECIAL',
    cityTag: 'CIMBAJU',
    bottomHeadline: 'REPORTAGEM ESPECIAL DO GRUPO FORTNEWS PARA TODA A REGIÃO DO CIMBAJU',
    leadText: 'Assista ao conteúdo completo nas plataformas oficiais do Grupo FortNews.',
    groupLabel: 'Grupo FortNews',
    portalUrl: 'www.jornalfortnews.com.br',
    socialHandle: '@grupofortnews',
    sloganText: 'INFORMAÇÃO QUE CONECTA VOCÊ',
    showViewfinder: true,
    mediaFit: 'cover',
    mediaZoom: 100,
    mediaOffsetY: 50,
  },
  {
    id: 'builtin-news-horizontal',
    name: 'News Horizontal',
    builtIn: true,
    template: 'news_horizontal',
    accentColor: '#fa6607',
    logoUrl: OFFICIAL_FORTNEWS_VECTOR_LOGO_URL,
    logoScale: 105,
    reportagemTitle: 'COBERTURA EXCLUSIVA\nMATÉRIA EM VÍDEO',
    reportagemBottomLabel: 'REPORTAGEM',
    reportagemCityTag: 'CIMBAJU',
    topHeadline: 'MEGAOPERAÇÃO\nDA PM',
    cityTag: 'MAIRIPORÃ',
    bottomHeadline:
      'FORÇA TÁTICA DESARTICULA LABORATÓRIO DO TRÁFICO E APREENDE 1,3 TONELADA DE DROGAS E ARMAS EM MAIRIPORÃ',
    leadText:
      'A Polícia Militar do Estado de São Paulo, por meio da equipe de Força Tática do 26º BPM/M, desmantelou uma refinaria clandestina de entorpecentes na noite do último sábado...',
    groupLabel: 'Grupo FortNews',
    portalUrl: 'www.jornalfortnews.com.br',
    socialHandle: '@grupofortnews',
    sloganText: 'INFORMAÇÃO QUE CONECTA VOCÊ',
    showViewfinder: true,
    mediaFit: 'cover',
    mediaZoom: 100,
    mediaOffsetY: 50,
  },
];

function trimTransparentImage(img: HTMLImageElement): HTMLCanvasElement | null {
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    // Scan on a manageable resolution for instant speed, then crop from full-res image
    const maxScan = 512;
    const scanScale = Math.min(1, maxScan / Math.max(w, h));
    const sw = Math.max(1, Math.round(w * scanScale));
    const sh = Math.max(1, Math.round(h * scanScale));

    const scanCanvas = document.createElement('canvas');
    scanCanvas.width = sw;
    scanCanvas.height = sh;
    const sctx = scanCanvas.getContext('2d', { willReadFrequently: true });
    if (!sctx) return null;
    sctx.drawImage(img, 0, 0, sw, sh);
    const data = sctx.getImageData(0, 0, sw, sh).data;

    let minX = sw;
    let minY = sh;
    let maxX = 0;
    let maxY = 0;
    let found = false;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const a = data[(y * sw + x) * 4 + 3];
        if (a > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;
        }
      }
    }

    if (!found || maxX <= minX || maxY <= minY) return null;

    const pad = 4;
    const sx = Math.max(0, Math.floor(minX / scanScale) - pad);
    const sy = Math.max(0, Math.floor(minY / scanScale) - pad);
    const ex = Math.min(w, Math.ceil((maxX + 1) / scanScale) + pad);
    const ey = Math.min(h, Math.ceil((maxY + 1) / scanScale) + pad);
    const cw = Math.max(1, ex - sx);
    const ch = Math.max(1, ey - sy);

    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);
    return out;
  } catch {
    return null;
  }
}

function getVerticalFullScreenMetrics(
  logoScale: number,
  logoAspect: number,
  showLogo: boolean
) {
  const W = CANVAS_W;
  const H = CANVAS_H;
  const safeAspect = Number.isFinite(logoAspect) && logoAspect > 0.4 ? logoAspect : 3.15;
  const drawW = showLogo
    ? Math.min(W - 64, Math.max(220, Math.round(580 * (logoScale / 100))))
    : 0;
  const drawH = showLogo ? Math.min(340, Math.round(drawW / safeAspect)) : 0;
  const logoTopY = showLogo ? 22 : 0;
  const logoBottomY = logoTopY + drawH;
  // Entire logo sits cleanly ON TOP OF the pure white top band (zero overlap into black bar)
  const headerY = showLogo ? logoBottomY + 22 : 0;
  const headlineAreaH = 228;
  const videoY = headerY + headlineAreaH;
  const orangeFooterH = 164;
  const splitFooterH = 82;
  const splitFooterY = H - splitFooterH;
  const orangeFooterY = splitFooterY - orangeFooterH;
  const videoH = Math.max(860, orangeFooterY - videoY);

  return {
    drawW,
    drawH,
    logoTopY,
    logoBottomY,
    headerY,
    headerH: videoY - headerY,
    videoY,
    videoH,
    orangeFooterY,
    orangeFooterH,
    splitFooterY,
    splitFooterH,
  };
}

const CANVAS_W = 1080;
const CANVAS_H = 1920;

const ACCENT_PRESETS = [
  { label: 'Laranja FortNews', color: '#fa6607' },
  { label: 'Vermelho Plantão', color: '#DC2626' },
  { label: 'Dourado Especial', color: '#D4AF37' },
];

const REPORTAGEM_BADGE_PRESETS = [
  'REPORTAGEM',
  'PLANTÃO',
  'URGENTE',
  'AO VIVO',
  'EXCLUSIVO',
  'ENTREVISTA',
];

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: { tl: number; tr: number; br: number; bl: number }
) {
  ctx.beginPath();
  ctx.moveTo(x + r.tl, y);
  ctx.lineTo(x + w - r.tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r.tr);
  ctx.lineTo(x + w, y + h - r.br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r.br, y + h);
  ctx.lineTo(x + r.bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r.bl);
  ctx.lineTo(x, y + r.tl);
  ctx.quadraticCurveTo(x, y, x + r.tl, y);
  ctx.closePath();
}

function drawViewfinderCorners(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  inset: number,
  arm: number,
  lineWidth: number,
  leftColor: string,
  rightColor?: string
) {
  const rColor = rightColor || leftColor;
  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'square';

  const left = x + inset;
  const right = x + w - inset;
  const top = y + inset;
  const bottom = y + h - inset;

  // Left side brackets (Top-left & Bottom-left)
  ctx.strokeStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(left, top + arm);
  ctx.lineTo(left, top);
  ctx.lineTo(left + arm, top);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(left, bottom - arm);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left + arm, bottom);
  ctx.stroke();

  // Right side brackets (Top-right & Bottom-right)
  ctx.strokeStyle = rColor;
  ctx.beginPath();
  ctx.moveTo(right - arm, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + arm);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(right - arm, bottom);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right, bottom - arm);
  ctx.stroke();

  ctx.restore();
}

function drawTopAudioWaveform(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  leftColor: string,
  rightColor: string
) {
  // Symmetric multi-peak audio waveform matching FortNews broadcast reference
  const halfHeights = [
    6, 10, 18, 12, 24, 16, 10, 22, 34, 18, 12, 30, 52, 28, 16, 22, 38, 24, 14, 28, 46, 24, 14,
    22, 32, 18, 12, 20,
  ];
  const barW = 4.2;
  const step = 9.2;
  const totalBars = halfHeights.length * 2 - 1;
  const startX = cx - ((totalBars - 1) * step) / 2;

  ctx.save();
  for (let i = 0; i < totalBars; i++) {
    const mirrorIdx = i < halfHeights.length ? i : totalBars - 1 - i;
    const h = halfHeights[mirrorIdx];
    const x = startX + i * step - barW / 2;
    const y = cy - h / 2;
    ctx.fillStyle = i < halfHeights.length ? leftColor : rightColor;
    drawRoundedRectPath(ctx, x, y, barW, h, { tl: 2, tr: 2, br: 2, bl: 2 });
    ctx.fill();
  }
  ctx.restore();
}

function drawSlantedFortNewsBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  accentColor: string,
  customLogoImg: HTMLImageElement | null,
  useOfficialVector: boolean,
  sloganText: string
) {
  const badgeW = 584;
  const badgeH = 118;
  const slant = 32;
  const leftX = cx - badgeW / 2;
  const midX = cx - 22;
  const rightX = cx + badgeW / 2;
  const botY = topY + badgeH;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;

  if (!useOfficialVector && customLogoImg) {
    // Custom uploaded logo inside clean slanted white plaque
    ctx.beginPath();
    ctx.moveTo(leftX + slant, topY);
    ctx.lineTo(rightX, topY);
    ctx.lineTo(rightX - slant, botY);
    ctx.lineTo(leftX, botY);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    const padX = 48;
    const padY = 14;
    const availW = badgeW - padX * 2;
    const availH = badgeH - padY * 2;
    const scale = Math.min(availW / customLogoImg.width, availH / customLogoImg.height);
    const lw = customLogoImg.width * scale;
    const lh = customLogoImg.height * scale;
    ctx.drawImage(customLogoImg, cx - lw / 2, topY + (badgeH - lh) / 2, lw, lh);
    ctx.restore();
    return;
  }

  // Left Orange Trapezoid ("Fort")
  ctx.beginPath();
  ctx.moveTo(leftX + slant, topY);
  ctx.lineTo(midX + slant * 0.55, topY);
  ctx.lineTo(midX - slant * 0.45, botY);
  ctx.lineTo(leftX, botY);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Right Black Trapezoid ("News")
  ctx.beginPath();
  ctx.moveTo(midX + slant * 0.55, topY);
  ctx.lineTo(rightX, topY);
  ctx.lineTo(rightX - slant, botY);
  ctx.lineTo(midX - slant * 0.45, botY);
  ctx.closePath();
  ctx.fillStyle = '#060608';
  ctx.fill();

  ctx.shadowColor = 'transparent';

  // Crisp "Fort" (Black on Orange) & "News" (Orange on Black)
  ctx.font = '900 72px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#060608';
  ctx.textAlign = 'right';
  ctx.fillText('Fort', midX - 10, topY + 52);

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'left';
  ctx.fillText('News', midX + 18, topY + 52);

  // Subtle bottom tagline split cleanly across both trapezoids
  const upperSlogan = (sloganText || 'INFORMAÇÃO QUE CONECTA VOCÊ').trim().toUpperCase();
  const words = upperSlogan.split(/\s+/);
  const leftTag = words[0] || 'INFORMAÇÃO';
  const rightTag = words.slice(1).join(' ') || 'QUE CONECTA VOCÊ';

  ctx.font = '800 18px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#060608';
  ctx.textAlign = 'right';
  ctx.fillText(leftTag, midX - 16, botY - 16, 215);

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'left';
  ctx.fillText(rightTag, midX + 8, botY - 16, 290);

  ctx.restore();
}

function drawVideoClapperIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';

  const w = size;
  const h = size * 0.72;
  const x = cx - w / 2;
  const y = cy - h / 2 + 4;

  // Clapper body
  ctx.strokeRect(x, y, w, h);

  // Top clapper slate line
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 2);
  ctx.lineTo(x + w - 4, y - 16);
  ctx.stroke();

  // Play triangle inside
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy - 8);
  ctx.lineTo(cx + 14, cy + 4);
  ctx.lineTo(cx - 10, cy + 16);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawMediaIntoWindow(
  ctx: CanvasRenderingContext2D,
  media: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  fitMode: 'cover' | 'contain',
  zoomPct: number,
  offsetYPct: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = '#09090B';
  ctx.fillRect(x, y, w, h);

  if (media) {
    const mw =
      media instanceof HTMLVideoElement
        ? media.videoWidth
        : media instanceof HTMLImageElement
          ? media.naturalWidth || media.width
          : media.width;
    const mh =
      media instanceof HTMLVideoElement
        ? media.videoHeight
        : media instanceof HTMLImageElement
          ? media.naturalHeight || media.height
          : media.height;
    if (mw > 0 && mh > 0) {
      const baseScale =
        fitMode === 'cover' ? Math.max(w / mw, h / mh) : Math.min(w / mw, h / mh);
      const scale = baseScale * (zoomPct / 100);
      const dw = mw * scale;
      const dh = mh * scale;
      const dx = x + (w - dw) / 2;
      const dy = y + (h - dh) / 2 + ((offsetYPct - 50) / 50) * (h * 0.35);
      ctx.drawImage(media, dx, dy, dw, dh);
    }
  } else {
    // Subtle studio placeholder grid when no media loaded yet
    ctx.fillStyle = '#141418';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let gx = x + 90; gx < x + w; gx += 90) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y + 90; gy < y + h; gy += 90) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '700 32px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ÁREA DO VÍDEO / IMAGEM', x + w / 2, y + h / 2 - 18);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '500 22px Inter, sans-serif';
    ctx.fillText('Arraste ou envie um vídeo MP4 ou foto', x + w / 2, y + h / 2 + 24);
  }

  ctx.restore();
}

interface FortNewsVideoFrameStudioProps {
  externalPautaId?: string;
  onSelectExternalPauta?: (pautaId: string) => void;
}

export const FortNewsVideoFrameStudio: React.FC<FortNewsVideoFrameStudioProps> = ({
  externalPautaId,
  onSelectExternalPauta,
}) => {
  const { pautas, siteSettings } = useFortMidia();
  const officialBrandLogos =
    siteSettings.officialBrandLogos && siteSettings.officialBrandLogos.length > 0
      ? siteSettings.officialBrandLogos
      : OFFICIAL_BRAND_LOGOS;
  const lastSyncedExternalPautaRef = useRef<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const logoTrimmedRef = useRef<HTMLCanvasElement | null>(null);
  const photoImgRef = useRef<HTMLImageElement | null>(null);
  const videoPosterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const combinedMediaInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadDragDepthRef = useRef(0);
  const previewDragDepthRef = useRef(0);

  // Abort controller & timers for video loading / silent background MP4 export
  const exportAbortRef = useRef<AbortController | null>(null);
  const videoFileRef = useRef<File | null>(null);
  const overlayCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoLoadTimerRef = useRef<number | null>(null);
  const codecCheckTimerRef = useRef<number | null>(null);
  const warmedVideoUrlRef = useRef<string | null>(null);
  const videoLoadSettledRef = useRef<boolean>(false);

  // Saved Presets State (persisted in localStorage)
  const [customPresets, setCustomPresets] = useState<VideoFramePreset[]>(() => {
    try {
      const raw = window.localStorage.getItem(VIDEO_FRAME_PRESETS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((p: VideoFramePreset) => {
        const nextLogo =
          p?.logoUrl === LEGACY_FORTNEWS_VECTOR_LOGO_URL
            ? OFFICIAL_FORTNEWS_VECTOR_LOGO_URL
            : p?.logoUrl;
        const nextHandle = (p?.socialHandle || '@grupofortnews').replace(
          /@fortnewsfr_|@fortnews_|@jornalfortnews/gi,
          '@grupofortnews'
        );
        return { ...p, logoUrl: nextLogo, socialHandle: nextHandle };
      });
    } catch {
      return [];
    }
  });

  const [defaultPresetId, setDefaultPresetId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(VIDEO_FRAME_DEFAULT_PRESET_KEY) || BUILTIN_VIDEO_FRAME_PRESETS[0].id;
    } catch {
      return BUILTIN_VIDEO_FRAME_PRESETS[0].id;
    }
  });

  const allPresets = [...BUILTIN_VIDEO_FRAME_PRESETS, ...customPresets];
  const initialPreset =
    allPresets.find((p) => p.id === defaultPresetId) || BUILTIN_VIDEO_FRAME_PRESETS[0];

  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [showNewPresetForm, setShowNewPresetForm] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  // Template & Branding (Official FortNews vertical broadcast frame selected by default)
  const [template, setTemplate] = useState<VideoFrameTemplate>(initialPreset.template);
  const [accentColor, setAccentColor] = useState(initialPreset.accentColor);
  const [showLogo, setShowLogo] = useState<boolean>(initialPreset.showLogo ?? true);
  const [logoUrl, setLogoUrl] = useState(
    initialPreset.logoUrl || OFFICIAL_FORTNEWS_VECTOR_LOGO_URL
  );
  const [logoScale, setLogoScale] = useState<number>(initialPreset.logoScale || 105);
  const [selectedPautaId, setSelectedPautaId] = useState('');

  // Editable Text Fields (Template 2 - News Horizontal)
  const [topHeadline, setTopHeadline] = useState(initialPreset.topHeadline);
  const [cityTag, setCityTag] = useState(initialPreset.cityTag);
  const [bottomHeadline, setBottomHeadline] = useState(initialPreset.bottomHeadline);
  const [leadText, setLeadText] = useState(initialPreset.leadText);

  // Official Vertical Reportagem Fields (full-screen 9:16)
  const [reportagemTitle, setReportagemTitle] = useState(initialPreset.reportagemTitle);
  const [reportagemBottomLabel, setReportagemBottomLabel] = useState(
    initialPreset.reportagemBottomLabel
  );
  const [reportagemCityTag, setReportagemCityTag] = useState(initialPreset.reportagemCityTag);

  // Footer & Identity
  const [groupLabel, setGroupLabel] = useState(initialPreset.groupLabel);
  const [portalUrl, setPortalUrl] = useState(initialPreset.portalUrl);
  const [socialHandle, setSocialHandle] = useState(initialPreset.socialHandle);
  const [sloganText, setSloganText] = useState(initialPreset.sloganText);

  // Media Controls
  const [mediaSourceType, setMediaSourceType] = useState<'video' | 'photo'>('photo');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState('');
  const [videoFileSizeBytes, setVideoFileSizeBytes] = useState<number>(0);
  const [photoUrl, setPhotoUrl] = useState('/assets/aistudio/Microfone_dc305011.jpg');
  const [mediaFit, setMediaFit] = useState<'cover' | 'contain'>(initialPreset.mediaFit);
  const [mediaZoom, setMediaZoom] = useState(initialPreset.mediaZoom);
  const [mediaOffsetY, setMediaOffsetY] = useState(initialPreset.mediaOffsetY);
  const [showViewfinder, setShowViewfinder] = useState(initialPreset.showViewfinder);

  // Video Playback & Async Preload State
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [videoLoadingPhase, setVideoLoadingPhase] = useState('');
  const [videoLoadError, setVideoLoadError] = useState<string | null>(null);
  const [isDragOverUpload, setIsDragOverUpload] = useState(false);
  const [isDragOverPreview, setIsDragOverPreview] = useState(false);
  const [isPreviewFloating, setIsPreviewFloating] = useState(true);

  // Background Export State (no watching required, progress tracked)
  const [exportQuality, setExportQuality] = useState<FramedVideoQualityMode>('auto');
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<FramedVideoExportProgress | null>(null);
  const [lastExportDownload, setLastExportDownload] = useState<{
    url: string;
    fileName: string;
    sizeMb: string;
    width: number;
    height: number;
    fps: number;
    hasAudio: boolean;
  } | null>(null);
  const [showExportPreviewPlayer, setShowExportPreviewPlayer] = useState(false);
  const lastExportUrlRef = useRef<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [assetsTick, setAssetsTick] = useState(0);

  useEffect(() => {
    lastExportUrlRef.current = lastExportDownload?.url ?? null;
  }, [lastExportDownload]);

  useEffect(() => {
    return () => {
      if (lastExportUrlRef.current) {
        URL.revokeObjectURL(lastExportUrlRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const persistCustomPresets = (next: VideoFramePreset[]) => {
    setCustomPresets(next);
    try {
      window.localStorage.setItem(VIDEO_FRAME_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const applyVideoPreset = (preset: VideoFramePreset) => {
    setActivePresetId(preset.id);
    setTemplate(preset.template);
    setAccentColor(preset.accentColor);
    setShowLogo(preset.showLogo ?? true);
    setLogoUrl(preset.logoUrl || OFFICIAL_FORTNEWS_VECTOR_LOGO_URL);
    setLogoScale(preset.logoScale || 105);
    setReportagemTitle(preset.reportagemTitle);
    setReportagemBottomLabel(preset.reportagemBottomLabel);
    setReportagemCityTag(preset.reportagemCityTag);
    setTopHeadline(preset.topHeadline);
    setCityTag(preset.cityTag);
    setBottomHeadline(preset.bottomHeadline);
    setLeadText(preset.leadText);
    setGroupLabel(preset.groupLabel);
    setPortalUrl(preset.portalUrl);
    setSocialHandle(preset.socialHandle);
    setSloganText(preset.sloganText);
    setShowViewfinder(preset.showViewfinder);
    setMediaFit(preset.mediaFit);
    setMediaZoom(preset.mediaZoom);
    setMediaOffsetY(preset.mediaOffsetY);
    showToast(`Preset "${preset.name}" aplicado na moldura.`);
  };

  const buildCurrentPresetPayload = (id: string, name: string): VideoFramePreset => ({
    id,
    name,
    builtIn: false,
    template,
    accentColor,
    showLogo,
    logoUrl,
    logoScale,
    reportagemTitle,
    reportagemBottomLabel,
    reportagemCityTag,
    topHeadline,
    cityTag,
    bottomHeadline,
    leadText,
    groupLabel,
    portalUrl,
    socialHandle,
    sloganText,
    showViewfinder,
    mediaFit,
    mediaZoom,
    mediaOffsetY,
  });

  const handleSavePreset = (asNew = false) => {
    const existingCustom = customPresets.find((p) => p.id === activePresetId);
    if (!asNew && existingCustom) {
      const updated = buildCurrentPresetPayload(existingCustom.id, existingCustom.name);
      persistCustomPresets(customPresets.map((p) => (p.id === existingCustom.id ? updated : p)));
      showToast(`Preset "${existingCustom.name}" atualizado (Logo ${logoScale}%).`);
      return;
    }

    const cleanName = newPresetName.trim() || `Moldura Personalizada ${customPresets.length + 1}`;
    const created = buildCurrentPresetPayload(`custom-frame-${Date.now()}`, cleanName);
    persistCustomPresets([...customPresets, created]);
    setActivePresetId(created.id);
    setNewPresetName('');
    setShowNewPresetForm(false);
    showToast(`Preset "${created.name}" salvo com sucesso!`);
  };

  const handleSetDefaultPreset = (id: string) => {
    setDefaultPresetId(id);
    try {
      window.localStorage.setItem(VIDEO_FRAME_DEFAULT_PRESET_KEY, id);
    } catch {
      // Ignore storage error
    }
    const target = allPresets.find((p) => p.id === id);
    showToast(`"${target?.name || 'Preset'}" definido como padrão ao abrir o estúdio.`);
  };

  const handleDeleteCustomPreset = (id: string) => {
    const target = customPresets.find((p) => p.id === id);
    const next = customPresets.filter((p) => p.id !== id);
    persistCustomPresets(next);
    if (activePresetId === id) {
      setActivePresetId(BUILTIN_VIDEO_FRAME_PRESETS[0].id);
    }
    if (defaultPresetId === id) {
      setDefaultPresetId(BUILTIN_VIDEO_FRAME_PRESETS[0].id);
      try {
        window.localStorage.setItem(
          VIDEO_FRAME_DEFAULT_PRESET_KEY,
          BUILTIN_VIDEO_FRAME_PRESETS[0].id
        );
      } catch {
        // Ignore
      }
    }
    if (target) showToast(`Preset "${target.name}" removido.`);
  };

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (videoUrl && videoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  // Preload Logo Image + Auto-trim transparent padding for crisp full-width rendering
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      logoImgRef.current = img;
      logoTrimmedRef.current = trimTransparentImage(img);
      setAssetsTick((t) => t + 1);
    };
    img.onerror = () => {
      if (!active) return;
      logoImgRef.current = null;
      logoTrimmedRef.current = null;
      setAssetsTick((t) => t + 1);
    };
    img.src = logoUrl;
    return () => {
      active = false;
    };
  }, [logoUrl]);

  // Preload Photo Image
  useEffect(() => {
    let active = true;
    if (!photoUrl) {
      photoImgRef.current = null;
      setAssetsTick((t) => t + 1);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      photoImgRef.current = img;
      setAssetsTick((t) => t + 1);
    };
    img.onerror = () => {
      if (!active) return;
      photoImgRef.current = null;
      setAssetsTick((t) => t + 1);
    };
    img.src = photoUrl;
    return () => {
      active = false;
    };
  }, [photoUrl]);

  // Draws ONLY the opaque background + video/photo layer inside the frame's viewport
  const drawMediaLayer = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      mediaEl: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null
    ) => {
      const W = CANVAS_W;
      const H = CANVAS_H;
      if (template === 'news_horizontal') {
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, W, H);
        drawMediaIntoWindow(ctx, mediaEl, 0, 528, W, 620, mediaFit, mediaZoom, mediaOffsetY);
      } else {
        const trimmed = logoTrimmedRef.current;
        const logoAspect = trimmed ? trimmed.width / Math.max(1, trimmed.height) : 3.15;
        const m = getVerticalFullScreenMetrics(logoScale, logoAspect, showLogo);
        ctx.fillStyle = '#050507';
        ctx.fillRect(0, 0, W, H);
        drawMediaIntoWindow(
          ctx,
          mediaEl,
          0,
          m.videoY,
          W,
          m.videoH,
          mediaFit,
          mediaZoom,
          mediaOffsetY
        );
      }
    },
    [template, mediaFit, mediaZoom, mediaOffsetY, showLogo, logoScale, assetsTick]
  );

  // Draws ONLY the moldura graphics (supports transparent video cutout for CapCut & fast offline compositing!)
  const drawOverlayLayer = useCallback(
    (ctx: CanvasRenderingContext2D, transparentCutout = false) => {
      const W = CANVAS_W;
      const H = CANVAS_H;

      if (transparentCutout) {
        ctx.clearRect(0, 0, W, H);
      }

      if (template === 'news_horizontal') {
        /* ==================== PADRÃO 2: NEWS HORIZONTAL (9:16) ==================== */
        const headerH = 528;
        const videoY = headerH;
        const videoH = 620;
        const orangeBarY = videoY + videoH;
        const orangeBarH = 92;
        const whiteCardY = orangeBarY + orangeBarH;
        const footerSplitY = 1790;
        const footerSplitH = 68;
        const bottomStripY = footerSplitY + footerSplitH;
        const bottomStripH = H - bottomStripY;

        // Top Dark Editorial Header Band
        ctx.save();
        const gradTop = ctx.createLinearGradient(0, 0, W, headerH);
        gradTop.addColorStop(0, '#0B0B0F');
        gradTop.addColorStop(0.55, '#13131A');
        gradTop.addColorStop(1, '#09090B');
        ctx.fillStyle = gradTop;
        ctx.fillRect(0, 0, W, headerH);

        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.font = '900 112px "Plus Jakarta Sans", Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FORTNEWS', W * 0.5, 290);
        ctx.fillText('NEWS', W * 0.78, 420);

        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 0, 12, headerH);
        ctx.fillRect(W - 12, 0, 12, headerH);

        if (showLogo) {
          const logoSource = logoTrimmedRef.current || logoImgRef.current;
          const scaleRatio = Math.max(0.4, Math.min(1.8, logoScale / 100));
          const plaqueW = Math.min(W - 48, Math.max(360, Math.round(620 * scaleRatio)));
          const plaqueH = Math.min(230, Math.max(120, Math.round(186 * Math.min(1.24, scaleRatio))));
          const plaqueX = (W - plaqueW) / 2;
          const plaqueY = 0;
          drawRoundedRectPath(ctx, plaqueX, plaqueY, plaqueW, plaqueH, {
            tl: 0,
            tr: 0,
            br: 20,
            bl: 20,
          });
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();

          if (logoSource) {
            const pad = 16;
            const availW = plaqueW - pad * 2;
            const availH = plaqueH - pad * 2;
            const scale = Math.min(availW / logoSource.width, availH / logoSource.height);
            const lw = logoSource.width * scale;
            const lh = logoSource.height * scale;
            ctx.drawImage(
              logoSource,
              plaqueX + (plaqueW - lw) / 2,
              plaqueY + (plaqueH - lh) / 2,
              lw,
              lh
            );
          }
        }

        const plaqueHUsed = showLogo
          ? Math.min(230, Math.max(120, Math.round(186 * Math.min(1.24, Math.max(0.4, Math.min(1.8, logoScale / 100))))))
          : 0;
        const topHeadMaxW = W - 88;
        const topHeadZoneTop = showLogo ? plaqueHUsed + 22 : 42;
        const topHeadZoneH = Math.max(140, headerH - topHeadZoneTop - 22);
        const rawTopHead = (topHeadline || 'PLANTÃO REGIONAL').trim().toUpperCase();
        const topExplicit = rawTopHead
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

        let topFontPx = 66;
        let topFittedLines: string[] = [];
        const wrapTopWithSize = (fontPx: number) => {
          ctx.font = `900 ${fontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
          if (topExplicit.length > 1) {
            return topExplicit.flatMap((para) => wrapCanvasText(ctx, para, topHeadMaxW));
          }
          return wrapCanvasText(ctx, rawTopHead, topHeadMaxW);
        };

        while (topFontPx >= 36) {
          const candidate = wrapTopWithSize(topFontPx);
          const lineH = Math.round(topFontPx * 1.18);
          if (candidate.length <= 3 && candidate.length * lineH <= topHeadZoneH) {
            topFittedLines = candidate;
            break;
          }
          topFontPx -= 2;
        }
        if (topFittedLines.length === 0) {
          topFontPx = 36;
          topFittedLines = wrapTopWithSize(topFontPx).slice(0, 3);
        }

        const topLineH = Math.round(topFontPx * 1.18);
        const topBlockH = topFittedLines.length * topLineH;
        let hy = topHeadZoneTop + Math.max(0, Math.round((topHeadZoneH - topBlockH) / 2));

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 ${topFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        for (const line of topFittedLines) {
          ctx.fillText(line, 44, hy, topHeadMaxW);
          hy += topLineH;
        }
        ctx.restore();

        if (showViewfinder) {
          drawViewfinderCorners(
            ctx,
            0,
            videoY,
            W,
            videoH,
            34,
            72,
            6,
            'rgba(170,176,184,0.9)',
            accentColor
          );
        }

        // Tag Laranja (Cidade / Região) posicionada na moldura, próxima à cantoneira superior direita
        const cleanCity = (cityTag || '').trim().toUpperCase();
        if (cleanCity) {
          ctx.save();
          ctx.font = '900 32px "Plus Jakarta Sans", Inter, sans-serif';
          const measuredCityW = ctx.measureText(cleanCity).width;
          const pillW = Math.min(440, Math.max(176, measuredCityW + 46));
          const pillH = 54;
          const pillX = W - 52 - pillW;
          const pillY = videoY + 52;

          ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 3;
          drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, {
            tl: 12,
            tr: 12,
            br: 12,
            bl: 12,
          });
          ctx.fillStyle = accentColor;
          ctx.fill();

          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = '#050507';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cleanCity, pillX + pillW / 2, pillY + pillH / 2 + 2, pillW - 24);
          ctx.restore();
        }

        ctx.save();
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, orangeBarY, W, orangeBarH);
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.rect(0, orangeBarY, W - 150, orangeBarH);
        ctx.clip();
        for (let sx = -60; sx < W; sx += 38) {
          ctx.beginPath();
          ctx.moveTo(sx, orangeBarY + orangeBarH + 10);
          ctx.lineTo(sx + 54, orangeBarY - 10);
          ctx.stroke();
        }
        ctx.restore();

        const iconBoxW = 148;
        const iconBoxX = W - iconBoxW;
        ctx.fillStyle = '#09090B';
        ctx.fillRect(iconBoxX, orangeBarY, iconBoxW, orangeBarH);
        drawVideoClapperIcon(
          ctx,
          iconBoxX + iconBoxW / 2,
          orangeBarY + orangeBarH / 2 + 2,
          56,
          accentColor
        );

        const whiteCardH = footerSplitY - whiteCardY;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, whiteCardY, W, whiteCardH);

        const textPadX = 42;
        const textMaxW = W - textPadX * 2;
        ctx.fillStyle = '#09090B';
        ctx.font = '900 44px "Plus Jakarta Sans", Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        const mainTitleLines = wrapCanvasText(
          ctx,
          (bottomHeadline || 'MANCHETE PRINCIPAL DO PORTAL FORTNEWS').toUpperCase(),
          textMaxW
        ).slice(0, 4);

        let cy = whiteCardY + 42;
        for (const line of mainTitleLines) {
          ctx.fillText(line, textPadX, cy);
          cy += 54;
        }

        cy += 16;
        ctx.fillStyle = '#18181B';
        ctx.font = '400 34px Inter, system-ui, sans-serif';
        const maxLeadLines = Math.max(2, Math.floor((footerSplitY - 22 - cy) / 44));
        const bodyLines = wrapCanvasText(ctx, leadText, textMaxW).slice(0, maxLeadLines);
        for (const line of bodyLines) {
          ctx.fillText(line, textPadX, cy);
          cy += 44;
        }

        const leftW = 432;
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, footerSplitY, leftW, footerSplitH);
        ctx.fillStyle = '#09090B';
        ctx.fillRect(leftW, footerSplitY, W - leftW, footerSplitH);

        ctx.fillStyle = '#09090B';
        ctx.font = '800 32px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(groupLabel || 'Grupo FortNews', leftW / 2, footerSplitY + footerSplitH / 2 + 1);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 32px Inter, sans-serif';
        ctx.fillText(
          portalUrl || 'www.jornalfortnews.com.br',
          leftW + (W - leftW) / 2,
          footerSplitY + footerSplitH / 2 + 1
        );

        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(0, bottomStripY, W, bottomStripH);
        ctx.fillStyle = '#18181B';
        ctx.font = '600 28px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          sloganText || 'Informação que conecta você',
          W / 2,
          bottomStripY + bottomStripH / 2
        );
      } else {
        /* ==================== PADRÃO OFICIAL FORTNEWS · TELA INTEIRA 9:16 (EDGE-TO-EDGE) ==================== */
        const logoSource = logoTrimmedRef.current || logoImgRef.current;
        const logoAspect = logoSource
          ? logoSource.width / Math.max(1, logoSource.height)
          : 3.15;
        const m = getVerticalFullScreenMetrics(logoScale, logoAspect, showLogo);

        const cardX = 0;
        const cardW = W; // 1080px — Tela inteira sem margens laterais
        const {
          drawW,
          drawH,
          logoTopY,
          headerY,
          headerH,
          videoY,
          videoH,
          orangeFooterY,
          orangeFooterH,
          splitFooterY,
          splitFooterH,
        } = m;

        // 1. Pure White Full-Width Top Area so the real Logo sits 100% cleanly on white without any mask/overlap
        if (showLogo && headerY > 0) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, W, headerY);

          if (logoSource && drawW > 0 && drawH > 0) {
            const lx = Math.round((W - drawW) / 2);
            ctx.drawImage(logoSource, lx, logoTopY, drawW, drawH);
          }

          // Clean thin orange hairline separating white logo bar from black headline block
          ctx.fillStyle = accentColor;
          ctx.fillRect(0, headerY - 6, W, 6);
        }

        // 2. Full-Width Black Editorial Header Block + Left Vertical Accent Stripe
        ctx.fillStyle = '#050507';
        ctx.fillRect(cardX, headerY, cardW, headerH);

        ctx.fillStyle = accentColor;
        ctx.fillRect(cardX, headerY, 16, headerH);

        // 3. Clean Full-Width White Headline inside the Black Header Bar (up to 3 lines, expanded capacity)
        const rawTitle = (reportagemTitle || 'COBERTURA EXCLUSIVA')
          .trim()
          .toUpperCase();
        const vCity = (reportagemCityTag || '').trim().toUpperCase();

        ctx.save();
        const headlineLeftX = 48;
        const headlineRightLimit = W - 44;
        const fullLineMaxW = headlineRightLimit - headlineLeftX;
        const availHeadlineH = headerH - 28;

        const explicitLines = rawTitle
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

        const wrapHeadlineAtSize = (fontPx: number) => {
          ctx.font = `900 ${fontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
          if (explicitLines.length > 1) {
            return explicitLines.flatMap((para) => wrapCanvasText(ctx, para, fullLineMaxW));
          }
          return wrapCanvasText(ctx, rawTitle, fullLineMaxW);
        };

        let titleFontSize = 66;
        let fittedLines: string[] = [];
        while (titleFontSize >= 34) {
          const candidate = wrapHeadlineAtSize(titleFontSize);
          const lineStep = Math.round(titleFontSize * 1.18);
          const widest = candidate.reduce((mW, ln) => Math.max(mW, ctx.measureText(ln).width), 0);
          if (
            candidate.length <= 3 &&
            candidate.length * lineStep <= availHeadlineH &&
            widest <= fullLineMaxW + 4
          ) {
            fittedLines = candidate;
            break;
          }
          titleFontSize -= 2;
        }
        if (fittedLines.length === 0) {
          titleFontSize = 34;
          fittedLines = wrapHeadlineAtSize(titleFontSize).slice(0, 3);
        }

        const lineStep = Math.round(titleFontSize * 1.18);
        const totalBlockH = fittedLines.length * lineStep;
        let lineY = headerY + Math.round((headerH - totalBlockH) / 2) + Math.round(lineStep / 2);

        ctx.font = `900 ${titleFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const line of fittedLines) {
          ctx.fillText(line, headlineLeftX, lineY, fullLineMaxW);
          lineY += lineStep;
        }
        ctx.restore();

        // 5. Two-Tone Camera Viewfinder L-Brackets inside Full-Screen Video Viewport
        if (showViewfinder) {
          drawViewfinderCorners(
            ctx,
            cardX,
            videoY,
            cardW,
            videoH,
            40,
            106,
            10,
            'rgba(150, 155, 163, 0.92)',
            accentColor
          );
        }

        // 5b. Orange City / Region Tag Pill tucked cleanly near the Top-Right Viewfinder Bracket
        if (vCity) {
          ctx.save();
          ctx.font = '900 36px "Plus Jakarta Sans", Inter, sans-serif';
          const pillTextW = ctx.measureText(vCity).width;
          const pillW = Math.min(440, Math.max(190, pillTextW + 52));
          const pillH = 60;
          const pillX = cardW - 62 - pillW;
          const pillY = videoY + 62;

          ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 3;
          drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, {
            tl: 14,
            tr: 14,
            br: 14,
            bl: 14,
          });
          ctx.fillStyle = accentColor;
          ctx.fill();

          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = '#050507';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(vCity, pillX + pillW / 2, pillY + pillH / 2 + 2, pillW - 26);
          ctx.restore();
        }

        // 6. Full-Width Bottom Solid Orange Editorial Banner
        ctx.fillStyle = accentColor;
        ctx.fillRect(cardX, orangeFooterY, cardW, orangeFooterH);

        ctx.fillStyle = '#050507';
        ctx.font = '900 74px "Plus Jakarta Sans", Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          (reportagemBottomLabel || 'REPORTAGEM').toUpperCase(),
          W / 2,
          orangeFooterY + 58,
          cardW - 64
        );

        ctx.font = '800 43px "Plus Jakarta Sans", Inter, sans-serif';
        ctx.fillText(
          (sloganText || 'INFORMAÇÃO QUE CONECTA VOCÊ').toUpperCase(),
          W / 2,
          orangeFooterY + 124,
          cardW - 64
        );

        // 7. Full-Width Bottom Diagonal Split Footer Bar (Black Left + Orange Slash + Cool Grey Right)
        const slashTopX = Math.round(W * 0.64);
        const slashBotX = Math.round(W * 0.605);
        const slashW = 18;

        ctx.beginPath();
        ctx.moveTo(0, splitFooterY);
        ctx.lineTo(slashTopX, splitFooterY);
        ctx.lineTo(slashBotX, H);
        ctx.lineTo(0, H);
        ctx.closePath();
        ctx.fillStyle = '#050507';
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(slashTopX, splitFooterY);
        ctx.lineTo(slashTopX + slashW, splitFooterY);
        ctx.lineTo(slashBotX + slashW, H);
        ctx.lineTo(slashBotX, H);
        ctx.closePath();
        ctx.fillStyle = accentColor;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(slashTopX + slashW, splitFooterY);
        ctx.lineTo(W, splitFooterY);
        ctx.lineTo(W, H);
        ctx.lineTo(slashBotX + slashW, H);
        ctx.closePath();
        ctx.fillStyle = '#9EA3AB';
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';

        ctx.font = '700 37px Inter, sans-serif';
        ctx.fillText(
          portalUrl || 'www.jornalfortnews.com.br',
          slashBotX / 2 + 8,
          splitFooterY + splitFooterH / 2 + 1,
          slashBotX - 44
        );

        ctx.font = '700 38px Inter, sans-serif';
        const rightZoneStart = slashTopX + slashW;
        const rightZoneW = W - rightZoneStart;
        ctx.fillText(
          (socialHandle || '@grupofortnews').replace(
            /@fortnewsfr_|@fortnews_|@jornalfortnews/gi,
            '@grupofortnews'
          ),
          rightZoneStart + rightZoneW / 2 - 4,
          splitFooterY + splitFooterH / 2 + 1,
          rightZoneW - 32
        );
      }
    },
    [
      template,
      accentColor,
      showLogo,
      logoUrl,
      logoScale,
      topHeadline,
      cityTag,
      bottomHeadline,
      leadText,
      reportagemTitle,
      reportagemBottomLabel,
      reportagemCityTag,
      groupLabel,
      portalUrl,
      socialHandle,
      sloganText,
      showViewfinder,
      assetsTick,
    ]
  );

  // Pre-render static moldura overlay into an offscreen cache canvas whenever design changes
  // so 60fps live video preview only performs 2 fast drawImage calls (zero text/gradient lag).
  useEffect(() => {
    let cache = overlayCacheCanvasRef.current;
    if (!cache) {
      cache = document.createElement('canvas');
      cache.width = CANVAS_W;
      cache.height = CANVAS_H;
      overlayCacheCanvasRef.current = cache;
    }
    const cacheCtx = cache.getContext('2d');
    if (cacheCtx) {
      drawOverlayLayer(cacheCtx, true);
    }
  }, [drawOverlayLayer]);

  // Full composite renderer for preview & PNG export (falls back to preloaded first frame so viewport is NEVER black!)
  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, transparentCutout = false) => {
      if (transparentCutout) {
        drawOverlayLayer(ctx, true);
        return;
      }
      let mediaEl: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null =
        photoImgRef.current;
      if (mediaSourceType === 'video' && videoUrl) {
        const liveVid = videoElRef.current;
        if (liveVid && liveVid.readyState >= 2 && liveVid.videoWidth > 0) {
          mediaEl = liveVid;
        } else if (videoPosterCanvasRef.current) {
          mediaEl = videoPosterCanvasRef.current;
        }
      }
      drawMediaLayer(ctx, mediaEl);
      if (overlayCacheCanvasRef.current) {
        ctx.drawImage(overlayCacheCanvasRef.current, 0, 0);
      } else {
        drawOverlayLayer(ctx, false);
      }
    },
    [drawMediaLayer, drawOverlayLayer, mediaSourceType, videoUrl]
  );

  // Smooth preview animation loop (NEVER resizes canvas and NEVER restarts on timeupdate!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const renderOnce = () => {
      drawFrame(ctx, false);
    };

    if (mediaSourceType === 'video' && videoUrl && isPlaying) {
      const tick = () => {
        renderOnce();
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }

    renderOnce();
    return undefined;
  }, [drawFrame, mediaSourceType, videoUrl, isPlaying]);

  const clearVideoLoadTimers = useCallback(() => {
    if (videoLoadTimerRef.current !== null) {
      window.clearTimeout(videoLoadTimerRef.current);
      videoLoadTimerRef.current = null;
    }
    if (codecCheckTimerRef.current !== null) {
      window.clearTimeout(codecCheckTimerRef.current);
      codecCheckTimerRef.current = null;
    }
  }, []);

  // Cancel any timers or export on unmount
  useEffect(() => {
    return () => {
      clearVideoLoadTimers();
      exportAbortRef.current?.abort();
    };
  }, [clearVideoLoadTimers]);

  const markVideoReadyFromElement = useCallback(
    (v: HTMLVideoElement) => {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        setVideoDuration(v.duration);
      }

      if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
        clearVideoLoadTimers();
        const poster = captureVideoPosterCanvas(v);
        if (poster) {
          videoPosterCanvasRef.current = poster;
        }
        setVideoLoadError(null);
        setIsVideoLoading(false);
        setVideoLoadingPhase('');

        if (!videoLoadSettledRef.current) {
          videoLoadSettledRef.current = true;
          setAssetsTick((t) => t + 1);
          showToast(
            `Vídeo "${videoFileName || 'selecionado'}" carregado e pronto! Clique em "Exportar Vídeo Pronto (MP4 com Áudio)".`
          );
        }

        // Nudge frame once from t=0 if still untouched so GPU flushes first visual frame immediately
        if (videoUrl && warmedVideoUrlRef.current !== videoUrl && v.paused && v.currentTime === 0 && v.duration > 0.05) {
          warmedVideoUrlRef.current = videoUrl;
          try {
            v.currentTime = Math.min(0.04, v.duration * 0.01);
          } catch {
            // Ignore seek failure
          }
        }

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) drawFrame(ctx, false);
      }
    },
    [clearVideoLoadTimers, drawFrame, videoFileName, videoUrl]
  );

  const handleCancelVideoLoading = () => {
    clearVideoLoadTimers();
    setIsVideoLoading(false);
    setVideoLoadingPhase('');
    if (videoElRef.current && videoElRef.current.videoWidth > 0) {
      markVideoReadyFromElement(videoElRef.current);
    } else {
      videoFileRef.current = null;
      setMediaSourceType('photo');
      setVideoUrl(null);
      setVideoFileName('');
      setVideoFileSizeBytes(0);
      setVideoDuration(0);
      showToast('Carregamento de vídeo cancelado.');
    }
  };

  const processVideoFile = (file: File) => {
    if (file.size > MAX_FRAME_VIDEO_BYTES) {
      const actualGb = (file.size / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',');
      const msg = `O vídeo selecionado tem ${actualGb} GB e ultrapassa o limite de ${MAX_FRAME_VIDEO_LABEL}. Reduza um pouco o arquivo e tente novamente.`;
      setVideoLoadError(msg);
      showToast(msg);
      return;
    }

    clearVideoLoadTimers();
    const url = URL.createObjectURL(file);
    videoFileRef.current = file;
    videoPosterCanvasRef.current = null;
    warmedVideoUrlRef.current = null;
    videoLoadSettledRef.current = false;
    setShowExportPreviewPlayer(false);
    setLastExportDownload((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });

    const isLargeVideo = file.size > 80 * 1024 * 1024;
    const sizeMbLabel = (file.size / (1024 * 1024)).toFixed(1).replace('.', ',');

    setVideoLoadError(null);
    setIsVideoLoading(true);
    setVideoLoadingPhase(
      isLargeVideo
        ? `Carregando vídeo grande (${sizeMbLabel} MB) e decodificando primeiro quadro...`
        : 'Carregando vídeo e decodificando primeiro quadro...'
    );
    setVideoFileName(file.name);
    setVideoFileSizeBytes(file.size);
    setIsPlaying(false);
    setVideoCurrentTime(0);
    setVideoDuration(0);
    setMediaSourceType('video');
    setVideoUrl(url);

    // Safety timeout scaled for up to 2 GB videos so large 4K/MOV/MP4 files finish indexing
    const loadTimeoutMs = isLargeVideo ? 60000 : 20000;
    videoLoadTimerRef.current = window.setTimeout(() => {
      const vid = videoElRef.current;
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        markVideoReadyFromElement(vid);
        return;
      }

      setIsVideoLoading(false);
      setVideoLoadingPhase('');

      if (vid && vid.videoWidth === 0 && (vid.readyState >= 1 || vid.duration > 0)) {
        const msg =
          'Este vídeo carregou apenas o áudio na prévia (codec como HEVC/H.265). Você ainda pode clicar em Exportar MP4 — o motor do servidor converte automaticamente.';
        setVideoLoadError(msg);
        showToast(msg);
      } else {
        const msg =
          'O vídeo demorou para responder na prévia do navegador. Você ainda pode exportar diretamente em MP4 ou tentar novamente.';
        setVideoLoadError(msg);
        showToast(msg);
      }
    }, loadTimeoutMs);
  };

  const processPhotoFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
        setMediaSourceType('photo');
        showToast(`Imagem "${file.name}" aplicada dentro da moldura.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleMediaFile = (file: File) => {
    if (isExporting) {
      showToast('Aguarde a exportação atual terminar ou cancele antes de trocar a mídia.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|m4v|mkv|avi|ogv)$/i.test(lowerName);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|gif|avif|bmp)$/i.test(lowerName);

    if (isVideo) {
      void processVideoFile(file);
    } else if (isImage) {
      processPhotoFile(file);
    } else {
      showToast('Formato não suportado. Envie ou arraste um vídeo (MP4/MOV/WebM) ou uma foto (JPG/PNG/WebP).');
    }
  };

  const handleUploadVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    processVideoFile(file);
  };

  const handleUploadPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    processPhotoFile(file);
  };

  const handleUploadAnyMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    handleMediaFile(file);
  };

  const hasDraggedFiles = (dt: DataTransfer | null) => {
    if (!dt) return false;
    return Array.from(dt.types || []).includes('Files');
  };

  const handleUploadDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (isExporting || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    uploadDragDepthRef.current += 1;
    setIsDragOverUpload(true);
  };

  const handleUploadDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (isExporting || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleUploadDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    uploadDragDepthRef.current = Math.max(0, uploadDragDepthRef.current - 1);
    if (uploadDragDepthRef.current === 0) {
      setIsDragOverUpload(false);
    }
  };

  const handleUploadDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    uploadDragDepthRef.current = 0;
    setIsDragOverUpload(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleMediaFile(file);
    }
  };

  const handlePreviewDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (isExporting || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    previewDragDepthRef.current += 1;
    setIsDragOverPreview(true);
  };

  const handlePreviewDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (isExporting || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handlePreviewDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    previewDragDepthRef.current = Math.max(0, previewDragDepthRef.current - 1);
    if (previewDragDepthRef.current === 0) {
      setIsDragOverPreview(false);
    }
  };

  const handlePreviewDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    previewDragDepthRef.current = 0;
    setIsDragOverPreview(false);
    if (isExporting) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleMediaFile(file);
    }
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
        showToast('Logo do topo atualizado.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleImportPauta = (pautaId: string) => {
    setSelectedPautaId(pautaId);
    const p = pautas.find((item) => item.id === pautaId);
    if (!p) return;

    const shortTop =
      p.title.length > 96 ? `${p.title.slice(0, 93).trim()}...` : p.title;

    setTopHeadline(shortTop.toUpperCase());
    setCityTag(p.city.replace('Regional ', '').toUpperCase());
    setBottomHeadline(p.title.toUpperCase());
    setLeadText(p.summary);

    const cleanReportagemHeadline =
      p.title.length > 125 ? `${p.title.slice(0, 122).trim()}...` : p.title;
    setReportagemTitle(cleanReportagemHeadline.toUpperCase());
    setReportagemCityTag(p.city.replace('Regional ', '').toUpperCase());

    if (p.imageUrl && mediaSourceType === 'photo') {
      setPhotoUrl(p.imageUrl);
    }
    showToast('Dados da matéria importados para a moldura!');
  };

  useEffect(() => {
    if (externalPautaId === undefined) return;
    if (!externalPautaId) {
      if (lastSyncedExternalPautaRef.current !== '') {
        lastSyncedExternalPautaRef.current = '';
        setSelectedPautaId('');
      }
      return;
    }
    if (externalPautaId !== lastSyncedExternalPautaRef.current) {
      const exists = pautas.some((item) => item.id === externalPautaId);
      if (exists) {
        lastSyncedExternalPautaRef.current = externalPautaId;
        handleImportPauta(externalPautaId);
      }
    }
  }, [externalPautaId, pautas]);

  const handleTogglePlay = async () => {
    const vid = videoElRef.current;
    if (!vid || !videoUrl) return;
    if (vid.paused) {
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const handleRestartVideo = async () => {
    const vid = videoElRef.current;
    if (!vid || !videoUrl) return;
    vid.currentTime = 0;
    setVideoCurrentTime(0);
    try {
      await vid.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleDownloadFullPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) drawFrame(ctx, false);
    const link = document.createElement('a');
    link.download = `fortnews-${template}-capa-1080x1920-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Capa / Post PNG (1080×1920) baixada!');
  };

  const handleDownloadTransparentFramePng = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_W;
    offscreen.height = CANVAS_H;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    drawFrame(ctx, true);

    const link = document.createElement('a');
    link.download = `fortnews-moldura-transparente-${template}-1080x1920-${Date.now()}.png`;
    link.href = offscreen.toDataURL('image/png');
    link.click();
    showToast(
      'Moldura PNG Transparente (1080×1920) baixada! Pronta para sobrepor no CapCut, Premiere ou Canva.'
    );
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setIsExporting(false);
    setExportProgress(null);
    showToast('Exportação de vídeo cancelada.');
  };

  const handleExportFramedVideo = async () => {
    if (!videoUrl || mediaSourceType !== 'video') {
      showToast('Envie um vídeo MP4/MOV primeiro para exportar o vídeo com a moldura.');
      return;
    }

    // Pause live preview so export runs silently in the background without competing for decoder
    const previewVid = videoElRef.current;
    if (previewVid && !previewVid.paused) {
      previewVid.pause();
      setIsPlaying(false);
    }

    // Pre-render the static moldura overlay ONCE on a dedicated transparent offscreen canvas
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = CANVAS_W;
    overlayCanvas.height = CANVAS_H;
    const overlayCtx = overlayCanvas.getContext('2d');
    if (!overlayCtx) {
      showToast('Não foi possível preparar a moldura para exportação.');
      return;
    }
    drawOverlayLayer(overlayCtx, true);

    const trimmedLogo = logoTrimmedRef.current;
    const logoAspect = trimmedLogo ? trimmedLogo.width / Math.max(1, trimmedLogo.height) : 3.15;
    const verticalMetrics = getVerticalFullScreenMetrics(logoScale, logoAspect, showLogo);

    const serverLayout: FramedVideoServerLayout =
      template === 'news_horizontal'
        ? {
            width: CANVAS_W,
            height: CANVAS_H,
            winX: 0,
            winY: 528,
            winW: CANVAS_W,
            winH: 620,
            fitMode: mediaFit,
            zoomPct: mediaZoom,
            offsetYPct: mediaOffsetY,
            bgHex: '09090B',
            quality: exportQuality,
            durationSec: videoDuration > 0 ? videoDuration : undefined,
          }
        : {
            width: CANVAS_W,
            height: CANVAS_H,
            winX: 0,
            winY: Math.round(verticalMetrics.videoY),
            winW: CANVAS_W,
            winH: Math.round(verticalMetrics.videoH),
            fitMode: mediaFit,
            zoomPct: mediaZoom,
            offsetYPct: mediaOffsetY,
            bgHex: '050507',
            quality: exportQuality,
            durationSec: videoDuration > 0 ? videoDuration : undefined,
          };

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    setExportProgress({
      percent: 1,
      phase: 'Iniciando renderização acelerada...',
      currentSec: 0,
      totalSec: videoDuration,
    });

    try {
      const result = await exportFramedVideo({
        videoUrl,
        videoFile: videoFileRef.current,
        fileSizeBytes: videoFileSizeBytes,
        width: CANVAS_W,
        height: CANVAS_H,
        quality: exportQuality,
        serverLayout,
        renderVideoLayer: (ctx, offVideo) => drawMediaLayer(ctx, offVideo),
        overlayCanvas,
        signal: controller.signal,
        onProgress: (p) => setExportProgress(p),
      });

      const dlUrl = URL.createObjectURL(result.blob);
      const fileName = `fortnews-video-moldura-${template}-${Date.now()}.${result.extension}`;
      const sizeMb = (result.blob.size / (1024 * 1024)).toFixed(1).replace('.', ',');

      setShowExportPreviewPlayer(false);
      setLastExportDownload((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          url: dlUrl,
          fileName,
          sizeMb,
          width: result.width,
          height: result.height,
          fps: result.fps,
          hasAudio: result.hasAudio,
        };
      });

      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      showToast(
        `Vídeo MP4 pronto (${result.width}×${result.height} · ${sizeMb} MB${result.hasAudio ? ' · com áudio' : ''})!`
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível renderizar este formato de vídeo no navegador. Tente MP4 (H.264) ou baixe a Moldura PNG Transparente.';
        setVideoLoadError(msg);
        showToast(msg);
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const formatSec = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Preview Video Element (mounted inside viewport with near-zero opacity so Chromium never throttles decoding) */}
      {videoUrl && (
        <video
          key={videoUrl}
          ref={videoElRef}
          src={videoUrl}
          playsInline
          preload="auto"
          muted={isMuted}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              setVideoDuration(v.duration);
            }
            if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
              markVideoReadyFromElement(v);
              return;
            }
            // Detect HEVC / unsupported video codecs where metadata/audio load but videoWidth stays 0
            if (v.videoWidth === 0 && codecCheckTimerRef.current === null) {
              codecCheckTimerRef.current = window.setTimeout(() => {
                codecCheckTimerRef.current = null;
                const current = videoElRef.current;
                if (current && current.videoWidth === 0) {
                  clearVideoLoadTimers();
                  setIsVideoLoading(false);
                  setVideoLoadingPhase('');
                  const msg =
                    'Este vídeo (MP4/MOV) usa um codec sem decodificação de imagem no navegador (provavelmente H.265/HEVC). Exporte em MP4 (H.264) e envie novamente.';
                  setVideoLoadError(msg);
                  showToast(msg);
                }
              }, 6000);
            }
          }}
          onLoadedData={(e) => {
            markVideoReadyFromElement(e.currentTarget);
          }}
          onCanPlay={(e) => {
            markVideoReadyFromElement(e.currentTarget);
          }}
          onSeeked={(e) => {
            markVideoReadyFromElement(e.currentTarget);
          }}
          onError={() => {
            clearVideoLoadTimers();
            setIsVideoLoading(false);
            setVideoLoadingPhase('');
            const msg =
              'Não foi possível abrir este arquivo de vídeo no navegador. Converta/exporte para MP4 (H.264) e tente novamente.';
            setVideoLoadError(msg);
            showToast(msg);
          }}
          onTimeUpdate={(e) => setVideoCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setIsPlaying(false);
          }}
          className="pointer-events-none fixed left-0 top-0 z-[1] h-1 w-1 opacity-[0.01]"
        />
      )}

      {/* Top Info & Template Selector */}
      <div className="rounded-xl border border-white/10 bg-[#111114] p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Molduras Oficiais FortNews para Vídeos (Reels, Shorts & TikTok 9:16)
            </h2>
            <p className="text-xs text-zinc-400">
              Escolha entre os dois padrões oficiais das redes da FortNews, edite os textos, envie seu vídeo e exporte o vídeo pronto ou a moldura PNG transparente.
            </p>
          </div>

          {!onSelectExternalPauta && (
            <div className="w-full lg:w-96">
              <PautaSearchPicker
                pautas={pautas}
                selectedPautaId={selectedPautaId}
                onSelect={(id) => {
                  if (!id) {
                    setSelectedPautaId('');
                  } else {
                    handleImportPauta(id);
                  }
                }}
                placeholder="Importar matéria por nº (ex: 3, FN-0003) ou título..."
                ariaLabel="Importar matéria da redação por número interno ou título"
              />
            </div>
          )}
        </div>

        {/* Presets da Moldura (Salvar, Aplicar, Definir Padrão) */}
        <div className="rounded-lg border border-white/10 bg-[#0B0B0E] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Bookmark className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
              Presets Salvos da Moldura
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {customPresets.some((p) => p.id === activePresetId) && (
                <button
                  type="button"
                  onClick={() => handleSavePreset(false)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/50 bg-[#fa6607]/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#fa6607]/25 cursor-pointer"
                >
                  <Save className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                  Atualizar Preset
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNewPresetForm((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#16161A] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer"
              >
                <Plus className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                Salvar Novo Preset
              </button>
            </div>
          </div>

          {showNewPresetForm && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSavePreset(true);
                  }
                }}
                placeholder="Nome do preset (ex: Reportagem Logo Grande 125%)"
                className="flex-1 min-w-[200px] rounded-lg border border-white/15 bg-[#121216] px-3 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleSavePreset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Salvar Preset
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewPresetForm(false);
                  setNewPresetName('');
                }}
                className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {allPresets.map((preset) => {
              const isActive = preset.id === activePresetId;
              const isDefault = preset.id === defaultPresetId;
              return (
                <div
                  key={preset.id}
                  className={`inline-flex items-center rounded-lg border text-[11px] transition-colors ${
                    isActive
                      ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                      : 'border-white/10 bg-[#16161A] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applyVideoPreset(preset)}
                    className="px-2.5 py-1.5 font-medium cursor-pointer"
                  >
                    {preset.name}
                    <span className="ml-1.5 font-mono text-[10px] text-zinc-400 tabular-nums">
                      {preset.logoScale}%
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetDefaultPreset(preset.id)}
                    title={isDefault ? 'Preset padrão ao abrir' : 'Definir como padrão ao abrir'}
                    aria-label={isDefault ? 'Preset padrão' : `Definir ${preset.name} como padrão`}
                    className={`px-1.5 py-1.5 cursor-pointer ${
                      isDefault ? 'text-amber-400' : 'text-zinc-500 hover:text-amber-300'
                    }`}
                  >
                    <Star className={`h-3 w-3 ${isDefault ? 'fill-current' : ''}`} />
                  </button>
                  {!preset.builtIn && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomPreset(preset.id)}
                      title="Excluir preset"
                      aria-label={`Excluir preset ${preset.name}`}
                      className="pr-2 pl-1 py-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 2 Official Frame Pattern Switcher */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTemplate('reportagem_vertical')}
            className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
              template === 'reportagem_vertical'
                ? 'border-[#fa6607] bg-[#fa6607]/12'
                : 'border-white/10 bg-[#16161A] hover:border-white/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-white">
                <Film className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                Padrão 1 · Oficial FortNews Tela Inteira (9:16)
              </span>
              <span className="font-mono text-[10px] text-zinc-400">1080×1920</span>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-400 leading-relaxed">
              Tela cheia 100%, faixa preta limpa em largura total para manchetes maiores (até 3 linhas), tag laranja da cidade dentro da moldura na cantoneira superior direita, tarja REPORTAGEM e rodapé diagonal.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTemplate('news_horizontal')}
            className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
              template === 'news_horizontal'
                ? 'border-[#fa6607] bg-[#fa6607]/12'
                : 'border-white/10 bg-[#16161A] hover:border-white/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-white">
                <Newspaper className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                Padrão 2 · News / Vídeo Horizontal (9:16)
              </span>
              <span className="font-mono text-[10px] text-zinc-400">1080×1920</span>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-400 leading-relaxed">
              Topo escuro limpo para manchete ampliada (até 3 linhas), tag laranja posicionada na cantoneira superior direita do vídeo horizontal, faixa laranja com ícone de vídeo e card branco inferior.
            </p>
          </button>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      {/* Main 2-Column Workspace: Left Controls + Right Sticky/Floating Live 9:16 Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Controls */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Upload de Vídeo ou Foto (com Drag & Drop) */}
          <div
            onDragEnter={handleUploadDragEnter}
            onDragOver={handleUploadDragOver}
            onDragLeave={handleUploadDragLeave}
            onDrop={handleUploadDrop}
            className={`rounded-xl border p-5 space-y-4 transition-colors duration-150 ${
              isDragOverUpload
                ? 'border-[#fa6607] bg-[#fa6607]/10'
                : 'border-white/10 bg-[#111114]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                1. Vídeo ou Imagem da Moldura
              </h3>
              <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0A0A] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMediaSourceType('video')}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    mediaSourceType === 'video'
                      ? 'bg-[#fa6607] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Vídeo
                </button>
                <button
                  type="button"
                  onClick={() => setMediaSourceType('photo')}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    mediaSourceType === 'photo'
                      ? 'bg-[#fa6607] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Foto / Capa
                </button>
              </div>
            </div>

            {/* Interactive Drag & Drop Upload Zone */}
            <input
              ref={combinedMediaInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*,image/*"
              onChange={handleUploadAnyMedia}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => combinedMediaInputRef.current?.click()}
              disabled={isExporting}
              className={`group w-full rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fa6607] ${
                isDragOverUpload
                  ? 'border-[#fa6607] bg-[#fa6607]/15'
                  : 'border-white/15 bg-[#0B0B0E] hover:border-[#fa6607]/60 hover:bg-[#141418]'
              }`}
            >
              <div className="flex flex-col items-center justify-center gap-2">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                    isDragOverUpload
                      ? 'border-[#fa6607] bg-[#fa6607] text-white'
                      : 'border-white/10 bg-[#16161A] text-[#fa6607] group-hover:border-[#fa6607]/50'
                  }`}
                >
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-white">
                    {isDragOverUpload
                      ? 'Solte o vídeo ou foto aqui para aplicar na moldura'
                      : 'Arraste e solte um vídeo ou foto aqui'}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Vídeos MP4, MOV ou WebM até {MAX_FRAME_VIDEO_LABEL} · Fotos JPG, PNG ou WebP
                  </p>
                </div>
              </div>
            </button>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                ref={videoFileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                onChange={handleUploadVideo}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => videoFileInputRef.current?.click()}
                disabled={isExporting}
                className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#fa6607]/60 bg-[#fa6607]/15 px-3 py-2.5 text-xs font-bold text-white hover:bg-[#fa6607]/25 hover:border-[#fa6607] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-all"
              >
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-[11px] font-bold text-white shadow-md shadow-[#fa6607]/25">
                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                  {videoFileName ? 'Trocar Vídeo (MP4/MOV)' : 'Enviar Vídeo (MP4 / MOV)'}
                </span>
                <span className="text-[10px] font-medium text-zinc-300">
                  até {MAX_FRAME_VIDEO_LABEL} · ou arraste acima
                </span>
              </button>

              <ImageUploadDropzone
                inputRef={photoFileInputRef}
                variant="compact"
                disabled={isExporting}
                label="Enviar Foto de Fundo"
                helperText="ou arraste a imagem aqui"
                onChange={handleUploadPhoto}
              />
            </div>

            {videoLoadError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-[11px] text-red-200 leading-relaxed">
                <strong className="font-bold text-red-300">Aviso ao carregar vídeo: </strong>
                {videoLoadError}
              </div>
            )}

            {videoFileName && (
              <div className="rounded-lg border border-white/10 bg-[#16161A] px-3.5 py-2 text-[11px] text-zinc-300 flex items-center justify-between gap-2">
                <span className="truncate">
                  Vídeo ativo: <strong className="text-white">{videoFileName}</strong>
                </span>
                <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                  {videoFileSizeBytes > 0
                    ? `${(videoFileSizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB · `
                    : ''}
                  {formatSec(videoDuration)}
                </span>
              </div>
            )}

            {/* Framing Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Enquadramento</label>
                <select
                  value={mediaFit}
                  onChange={(e) => setMediaFit(e.target.value as 'cover' | 'contain')}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="cover">Preencher (Cover)</option>
                  <option value="contain">Ajustar Inteiro (Contain)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 flex justify-between text-[11px] text-zinc-400">
                  <span>Zoom</span>
                  <span className="font-mono tabular-nums">{mediaZoom}%</span>
                </label>
                <input
                  type="range"
                  min={80}
                  max={180}
                  value={mediaZoom}
                  onChange={(e) => setMediaZoom(Number(e.target.value))}
                  className="w-full accent-[#fa6607]"
                />
              </div>
              <div>
                <label className="mb-1 flex justify-between text-[11px] text-zinc-400">
                  <span>Posição Vertical</span>
                  <span className="font-mono tabular-nums">{mediaOffsetY}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mediaOffsetY}
                  onChange={(e) => setMediaOffsetY(Number(e.target.value))}
                  className="w-full accent-[#fa6607]"
                />
              </div>
            </div>
          </div>

          {/* 2. Textos da Moldura */}
          <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              2. Textos do {template === 'news_horizontal' ? 'Padrão News Horizontal' : 'Padrão Reportagem Vertical'}
            </h3>

            {template === 'news_horizontal' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="block text-[11px] text-zinc-400">
                        Chamada / Manchete Superior (Largura total · até 3 linhas)
                      </label>
                      <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                        {topHeadline.length} caracteres
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={topHeadline}
                      onChange={(e) => setTopHeadline(e.target.value)}
                      placeholder="Digite a chamada ou manchete completa com ajuste automático de fonte"
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Tag Laranja na Moldura (Cidade / Região · Cantoneira Sup. Dir.)
                    </label>
                    <input
                      type="text"
                      value={cityTag}
                      onChange={(e) => setCityTag(e.target.value)}
                      placeholder="Ex: MAIRIPORÃ ou CIMBAJU (vazio oculta)"
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {NEWS_TERRITORIES.slice(0, 13).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCityTag(c.replace('Regional ', '').toUpperCase())}
                          className="rounded border border-white/10 bg-[#16161A] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-[#fa6607] hover:text-white cursor-pointer"
                        >
                          {c.replace('Regional ', '')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Manchete Principal (Card Branco · Caixa Alta)
                  </label>
                  <textarea
                    rows={3}
                    value={bottomHeadline}
                    onChange={(e) => setBottomHeadline(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Texto / Lide da Matéria (Card Branco)
                  </label>
                  <textarea
                    rows={3}
                    value={leadText}
                    onChange={(e) => setLeadText(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-[11px] text-zinc-400">
                      Chamada / Manchete na Faixa Preta (Largura total · até 3 linhas)
                    </label>
                    <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                      {reportagemTitle.length} caracteres
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={reportagemTitle}
                    onChange={(e) => setReportagemTitle(e.target.value)}
                    placeholder="Digite sua manchete ou chamada completa — o texto se ajusta automaticamente em até 3 linhas limpas"
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Tag Laranja na Moldura (Cidade / Região · Cantoneira Sup. Dir.)
                    </label>
                    <input
                      type="text"
                      value={reportagemCityTag}
                      onChange={(e) => setReportagemCityTag(e.target.value)}
                      placeholder="Ex: CIMBAJU (vazio oculta)"
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {NEWS_TERRITORIES.slice(0, 13).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setReportagemCityTag(c.replace('Regional ', '').toUpperCase())
                          }
                          className="rounded border border-white/10 bg-[#16161A] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-[#fa6607] hover:text-white cursor-pointer"
                        >
                          {c.replace('Regional ', '')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Tarja Laranja Inferior (Título Grande)
                    </label>
                    <input
                      type="text"
                      value={reportagemBottomLabel}
                      onChange={(e) => setReportagemBottomLabel(e.target.value)}
                      placeholder="Ex: REPORTAGEM"
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {REPORTAGEM_BADGE_PRESETS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setReportagemBottomLabel(tag)}
                          className="rounded border border-white/10 bg-[#16161A] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-[#fa6607] hover:text-white cursor-pointer"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Identidade Visual, Cores & Rodapé */}
          <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              3. Cores, Logo & Rodapé
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[11px] text-zinc-400">Cor de Destaque da Moldura</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="h-9 w-12 rounded-lg border border-white/15 bg-[#0A0A0A] p-1 cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {ACCENT_PRESETS.map((p) => (
                      <button
                        key={p.color}
                        type="button"
                        onClick={() => setAccentColor(p.color)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#16161A] px-2 py-1 text-[10px] text-zinc-300 hover:border-white/30 cursor-pointer"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        {p.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] text-zinc-400">
                    Logo em cima da parte branca
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showLogo}
                      onChange={(e) => setShowLogo(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#fa6607] cursor-pointer"
                    />
                    Incluir Logo
                  </label>
                </div>

                {showLogo ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ImageUploadDropzone
                        inputRef={logoFileInputRef}
                        variant="compact"
                        label="Enviar / Trocar Logo"
                        helperText="ou arraste e solte aqui"
                        onChange={handleUploadLogo}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setLogoUrl(OFFICIAL_FORTNEWS_VECTOR_LOGO_URL);
                          setLogoScale(105);
                        }}
                        className="rounded-lg border border-white/10 px-2.5 py-2 text-[11px] text-zinc-300 hover:border-[#fa6607]/50 hover:text-white cursor-pointer"
                      >
                        Logo Oficial FortNews
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {officialBrandLogos.map((item) => (
                        <button
                          key={item.id || item.url}
                          type="button"
                          onClick={() => setLogoUrl(item.url)}
                          className={`rounded border px-2 py-1 text-[10px] cursor-pointer transition-colors ${
                            logoUrl === item.url
                              ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                              : 'border-white/10 bg-[#16161A] text-zinc-400 hover:text-white'
                          }`}
                        >
                          {item.label.replace(' (Oficial)', '').replace(' (Institucional)', '')}
                        </button>
                      ))}
                    </div>

                    {/* Tamanho do Logo */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Tamanho do Logo</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-[#fa6607] tabular-nums">
                            {logoScale}%
                          </span>
                          <button
                            type="button"
                            onClick={() => setLogoScale(105)}
                            className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                          >
                            Padrão
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        aria-label="Tamanho do logo da moldura"
                        min={40}
                        max={180}
                        step={5}
                        value={logoScale}
                        onChange={(e) => setLogoScale(Number(e.target.value))}
                        className="w-full accent-[#fa6607] cursor-pointer"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-[11px] text-zinc-400">
                    Logo desativado. Marque &quot;Incluir Logo&quot; para adicionar o logotipo oficial ou personalizado sobre a faixa branca superior.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Site no Rodapé</label>
                <input
                  type="text"
                  value={portalUrl}
                  onChange={(e) => setPortalUrl(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  {template === 'news_horizontal' ? 'Marca Esquerda' : '@Instagram Direita'}
                </label>
                {template === 'news_horizontal' ? (
                  <input
                    type="text"
                    value={groupLabel}
                    onChange={(e) => setGroupLabel(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                  />
                ) : (
                  <input
                    type="text"
                    value={socialHandle}
                    onChange={(e) => setSocialHandle(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Slogan</label>
                <input
                  type="text"
                  value={sloganText}
                  onChange={(e) => setSloganText(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showViewfinder}
                onChange={(e) => setShowViewfinder(e.target.checked)}
                className="h-4 w-4 accent-[#fa6607] cursor-pointer"
              />
              Exibir cantoneiras de câmera (mira branca nos 4 cantos do vídeo)
            </label>
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky / Floating Live 9:16 Preview + Player + 3 Export Actions */}
        <FloatingPreviewDock
          dockedClassName="lg:col-span-5"
          isFloating={isPreviewFloating}
          onFloatingChange={setIsPreviewFloating}
          defaultSize="md"
          title={
            <>
              <Film className="h-3.5 w-3.5 text-[#fa6607] shrink-0" aria-hidden="true" />
              <span>Prévia Oficial em Tempo Real (9:16)</span>
            </>
          }
          subtitle="1080×1920 px · Acompanha a rolagem"
        >
          {/* 9:16 Live Canvas Preview + Drag & Drop + Visual Preloader Overlay (zero black screen on load/export) */}
          <div
            onDragEnter={handlePreviewDragEnter}
            onDragOver={handlePreviewDragOver}
            onDragLeave={handlePreviewDragLeave}
            onDrop={handlePreviewDrop}
            className={`relative mx-auto w-fit max-w-full overflow-hidden rounded-xl border bg-zinc-950 shadow-xl transition-colors duration-150 ${
              isDragOverPreview ? 'border-[#fa6607] ring-2 ring-[#fa6607]/40' : 'border-white/15'
            }`}
          >
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className={`block w-auto max-w-full h-auto ${
                isPreviewFloating ? 'max-h-[48vh]' : 'max-h-[54vh]'
              }`}
            />

              {isDragOverPreview && !isExporting && (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-sm px-6 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-[#fa6607] bg-[#fa6607]/20 text-[#fa6607]">
                    <Upload className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-xs font-bold uppercase tracking-wider text-white">
                    Solte aqui
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-300">
                    Aplicar vídeo ou foto diretamente na moldura
                  </p>
                </div>
              )}

              {(isVideoLoading || isExporting) && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-sm px-6 text-center"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#fa6607]/40 bg-[#fa6607]/15 shadow-lg">
                    <Loader2
                      className="h-7 w-7 animate-spin text-[#fa6607]"
                      aria-hidden="true"
                    />
                  </div>

                  <p className="mt-4 text-xs font-bold uppercase tracking-wider text-white">
                    {isExporting
                      ? 'Preparando Download MP4'
                      : 'Carregando Vídeo'}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
                    {isExporting
                      ? exportProgress?.phase || 'Decodificando quadros e áudio original...'
                      : videoLoadingPhase || 'Decodificando primeiro quadro...'}
                  </p>

                  {isExporting ? (
                    <div className="mt-4 w-full max-w-[230px] space-y-2">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-[#fa6607] transition-all duration-150"
                          style={{ width: `${Math.max(4, exportProgress?.percent ?? 4)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between font-mono text-[10px] text-zinc-300 tabular-nums">
                        <span>
                          {exportProgress && exportProgress.totalSec > 0
                            ? `${formatSec(exportProgress.currentSec)} / ${formatSec(exportProgress.totalSec)}`
                            : 'MP4 · 1080×1920'}
                        </span>
                        <span className="font-bold text-[#fa6607]">
                          {exportProgress?.percent ?? 0}%
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-400">
                        Mantenha esta aba visível para máxima velocidade.
                      </p>
                      <button
                        type="button"
                        onClick={handleCancelExport}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/20 cursor-pointer"
                      >
                        Cancelar renderização
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCancelVideoLoading}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/20 cursor-pointer"
                    >
                      Cancelar carregamento
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Video Playback Bar (when video is uploaded) */}
            {mediaSourceType === 'video' && videoUrl && (
              <div className="rounded-lg border border-white/10 bg-[#16161A] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fa6607] px-3 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Play
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleRestartVideo}
                      aria-label="Reiniciar vídeo"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-300 hover:bg-white/10 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-300 hover:bg-white/10 cursor-pointer"
                    >
                      {isMuted ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {formatSec(videoCurrentTime)} / {formatSec(videoDuration)}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={videoDuration || 1}
                  step={0.1}
                  value={videoCurrentTime}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (videoElRef.current) videoElRef.current.currentTime = next;
                    setVideoCurrentTime(next);
                  }}
                  className="w-full accent-[#fa6607]"
                />
              </div>
            )}

            {/* 3 Export Actions */}
            <div className="space-y-2.5 pt-1">
              {isExporting ? (
                <div className="rounded-lg border border-[#fa6607]/40 bg-[#16161A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-white">
                      <Loader2 className="h-4 w-4 animate-spin text-[#fa6607]" aria-hidden="true" />
                      {exportProgress?.phase || 'Renderizando vídeo MP4...'}
                    </span>
                    <span className="font-mono font-bold text-[#fa6607] tabular-nums">
                      {exportProgress?.percent ?? 0}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#fa6607] transition-all duration-150"
                      style={{ width: `${Math.max(3, exportProgress?.percent ?? 0)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>
                      {exportProgress && exportProgress.totalSec > 0 && exportProgress.currentSec > 0
                        ? `Tempo processado: ${formatSec(exportProgress.currentSec)} / ${formatSec(exportProgress.totalSec)}`
                        : 'Renderização estável em 30fps — o download inicia automaticamente ao concluir.'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelExport}
                      className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer shrink-0"
                    >
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {mediaSourceType === 'video' && videoUrl && (
                    <div className="rounded-lg border border-white/10 bg-[#141418] p-2">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Qualidade do MP4
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          {exportQuality === 'hd720'
                            ? '720×1280 · Mais rápido (ideal para vídeos longos)'
                            : exportQuality === 'fhd1080'
                              ? '1080×1920 · Máxima nitidez (30fps)'
                              : 'Automático · Equilíbrio velocidade e nitidez'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'auto', label: 'Automático' },
                            { id: 'fhd1080', label: 'Full HD 1080p' },
                            { id: 'hd720', label: 'HD Rápido 720p' },
                          ] as const
                        ).map((opt) => {
                          const active = exportQuality === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setExportQuality(opt.id)}
                              className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#fa6607] text-white'
                                  : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleExportFramedVideo}
                    disabled={!videoUrl || mediaSourceType !== 'video' || isVideoLoading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isVideoLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isVideoLoading
                      ? 'Preparando vídeo...'
                      : 'Exportar Vídeo Pronto com Moldura (MP4 com Áudio)'}
                  </button>

                  {lastExportDownload && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          MP4 validado ({lastExportDownload.sizeMb} MB)
                        </span>
                        <span className="text-[10px] text-emerald-200/80 tabular-nums">
                          {lastExportDownload.width}×{lastExportDownload.height} ·{' '}
                          {lastExportDownload.fps}fps
                          {lastExportDownload.hasAudio ? ' · Áudio' : ''}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <a
                          href={lastExportDownload.url}
                          download={lastExportDownload.fileName}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Baixar MP4
                        </a>
                        <button
                          type="button"
                          onClick={() => setShowExportPreviewPlayer((v) => !v)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          {showExportPreviewPlayer ? 'Ocultar teste' : 'Testar aqui'}
                        </button>
                      </div>
                      {showExportPreviewPlayer && (
                        <video
                          src={lastExportDownload.url}
                          controls
                          playsInline
                          className="w-full max-h-72 rounded-md bg-black border border-white/10"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadTransparentFramePng}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#fa6607]/50 bg-[#fa6607]/12 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#fa6607]/20 cursor-pointer"
              >
                <Layers className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                Baixar Moldura PNG Transparente (CapCut / Premiere)
              </button>

              <button
                type="button"
                onClick={handleDownloadFullPng}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#16161A] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-4 w-4 text-zinc-300" aria-hidden="true" />
                Baixar Capa / Frame PNG (1080×1920)
              </button>
            </div>
        </FloatingPreviewDock>
      </div>
    </div>
  );
};
