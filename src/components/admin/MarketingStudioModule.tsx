import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeftRight,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Instagram,
  Layers,
  Loader2,
  Lock,
  Mic2,
  Newspaper,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  User,
  Users,
  Video,
} from 'lucide-react';
import { OFFICIAL_BRAND_LOGOS } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { aiApi } from '../../services/api';
import { MarketingArtPreset } from '../../types/fortmidia';
import {
  BroadcastGuestLogoBg,
  BroadcastGuestLogoPosition,
  BroadcastMaskStyle,
  BroadcastPhotoStyle,
  BroadcastProgramBadgeStyle,
  BroadcastTemplateId,
  BroadcastTextAlign,
  BroadcastTextPosV,
  renderFortNewsBroadcastCanvas,
} from '../../utils/broadcastCanvasRenderer';
import { ImageUploadDropzone } from '../ui/ImageUploadDropzone';
import { FloatingPreviewDock } from '../ui/FloatingPreviewDock';
import { FortNewsVideoFrameStudio } from './FortNewsVideoFrameStudio';
import { InstagramDirectPublishPanel } from './InstagramDirectPublishPanel';
import { PautaSearchPicker } from './PautaSearchPicker';
import {
  SocialCaptionStudio,
  buildEditorialSocialCopy,
  copyTextSafe,
  normalizeHashtagsString,
  stripEmojisClean,
  stripEmojisLive,
} from './SocialCaptionStudio';

interface MarketingStudioModuleProps {
  initialPautaId?: string | null;
}

type StudioMode = 'artes' | 'capas' | 'molduras' | 'convite' | 'legendas' | 'instagram';
type FormatId =
  | 'feed_4_5'
  | 'portal_fortnews_16_9'
  | 'portal_16_9'
  | 'square_1_1'
  | 'story_9_16'
  | 'youtube_16_9'
  | 'youtube_hd_16_9'
  | 'reels_9_16'
  | 'shorts_9_16';

type WatermarkPos =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'tiled';

type MaskMode = 'dark' | 'light' | 'custom';
type ArtFrameTemplate = 'classic' | 'fortnews_editorial' | 'broadcast';

const LEGACY_FORTNEWS_VECTOR_LOGO =
  '/assets/aistudio/Logotipo_FortNews_vetorizado__9__b9ef51c4.png';
const OFFICIAL_FORTNEWS_VECTOR_LOGO =
  '/assets/aistudio/Logo_FortNews_Vetorizado_Nova_Marca__Usar_Esse__26069d61.png';

const ALL_FORMAT_SPECS: Record<FormatId, { label: string; w: number; h: number }> = {
  feed_4_5: { label: 'Instagram Feed (1080×1350)', w: 1080, h: 1350 },
  portal_fortnews_16_9: {
    label: 'Portal FortNews — Capa de Matéria 16:9 (1280×720 · Indicado)',
    w: 1280,
    h: 720,
  },
  portal_16_9: { label: 'Portal FortNews — Link / WhatsApp OG (1200×630)', w: 1200, h: 630 },
  square_1_1: { label: 'Feed Quadrado (1080×1080)', w: 1080, h: 1080 },
  story_9_16: { label: 'Stories / Vertical 9:16 (1080×1920)', w: 1080, h: 1920 },
  youtube_16_9: { label: 'Thumbnail YouTube / Live 16:9 (1280×720)', w: 1280, h: 720 },
  youtube_hd_16_9: { label: 'Thumbnail YouTube Full HD 16:9 (1920×1080)', w: 1920, h: 1080 },
  reels_9_16: { label: 'Capa Instagram Reels 9:16 (1080×1920)', w: 1080, h: 1920 },
  shorts_9_16: { label: 'Thumbnail YouTube Shorts 9:16 (1080×1920)', w: 1080, h: 1920 },
};

const MODE_FORMATS: Record<StudioMode, FormatId[]> = {
  artes: ['feed_4_5', 'portal_fortnews_16_9', 'portal_16_9', 'square_1_1', 'story_9_16'],
  capas: ['youtube_16_9', 'shorts_9_16', 'reels_9_16', 'youtube_hd_16_9'],
  molduras: ['reels_9_16'],
  convite: ['youtube_16_9', 'shorts_9_16', 'story_9_16', 'feed_4_5'],
  legendas: ['feed_4_5'],
  instagram: ['feed_4_5'],
};

const BG_PRESETS = [
  { label: 'Estúdio Podcast', url: '/assets/aistudio/Microfone_dc305011.jpg' },
  { label: 'Outdoor Rodovia', url: '/assets/aistudio/outdoor_6fc8fbe7.jpg' },
  { label: 'Revista FortNews', url: '/assets/aistudio/Mockup_Revista_4c06e73a.jpg' },
  { label: 'Troféu Eventos', url: '/assets/aistudio/Mockup_Trofeu_fec05b30.jpg' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 175;
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function trimTransparentLogo(img: HTMLImageElement): HTMLCanvasElement | null {
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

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

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const allLines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && line) {
        allLines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) allLines.push(line);
  }
  return allLines;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCircularPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  radius: number,
  borderColor: string,
  fallbackInitial: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#18181B';
  ctx.fill();
  ctx.clip();

  if (img) {
    const scale = Math.max((radius * 2) / img.width, (radius * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#27272A';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(radius * 0.7)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackInitial.slice(0, 2).toUpperCase(), cx, cy);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
  ctx.restore();
}

export const MarketingStudioModule: React.FC<MarketingStudioModuleProps> = ({
  initialPautaId,
}) => {
  const {
    pautas,
    newsPortalSettings,
    siteSettings,
    marketingPresets,
    marketingPresetsLocked,
    saveMarketingPreset,
    deleteMarketingPreset,
    setMarketingPresetsLocked,
    teamMembers,
    activeAdminUserId,
    podcastShows,
  } = useFortMidia();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeOperator = teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0];
  const isSuperAdmin =
    !activeOperator ||
    activeOperator.role === 'Super Admin / Diretoria' ||
    activeOperator.hierarchyLevel === 1;

  const [studioMode, setStudioMode] = useState<StudioMode>('artes');
  const [isPreviewFloating, setIsPreviewFloating] = useState<boolean>(true);
  const [selectedPautaId, setSelectedPautaId] = useState<string>(initialPautaId || '');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    marketingPresets[0]?.id || 'preset-fortnews'
  );
  const [brandPreset, setBrandPreset] = useState<'fortnews' | 'fortmidia' | 'podcast' | 'custom'>(
    'fortnews'
  );
  const [formatId, setFormatId] = useState<FormatId>('feed_4_5');
  const [artFrameTemplate, setArtFrameTemplate] = useState<ArtFrameTemplate>('fortnews_editorial');
  const [showEditorialLogo, setShowEditorialLogo] = useState<boolean>(true);
  const [showPhotoOrangeGradient, setShowPhotoOrangeGradient] = useState<boolean>(true);
  const [editorialLogoUrl, setEditorialLogoUrl] = useState<string>(OFFICIAL_FORTNEWS_VECTOR_LOGO);
  const [editorialLogoScale, setEditorialLogoScale] = useState<number>(100);
  const [editorialLogoAlign, setEditorialLogoAlign] = useState<'center' | 'left'>('center');
  const [editorialFooterSlogan, setEditorialFooterSlogan] = useState<string>(
    'Informação que conecta você'
  );
  const [newPresetName, setNewPresetName] = useState('');
  const [showNewPresetInput, setShowNewPresetInput] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const officialBrandLogos =
    siteSettings.officialBrandLogos && siteSettings.officialBrandLogos.length > 0
      ? siteSettings.officialBrandLogos
      : OFFICIAL_BRAND_LOGOS;

  const activePresetObj = marketingPresets.find((p) => p.id === selectedPresetId);
  const presetLockedForOperator =
    (marketingPresetsLocked || Boolean(activePresetObj?.lockedBySuperAdmin)) && !isSuperAdmin;

  // Background, Photo & Contrast Mask (Escura, Máscara Branca, Personalizada)
  const [bgImageUrl, setBgImageUrl] = useState('/assets/aistudio/Microfone_dc305011.jpg');
  const [bgColor, setBgColor] = useState('#0D0D10');
  const [maskMode, setMaskMode] = useState<MaskMode>('dark');
  const [maskCustomColor, setMaskCustomColor] = useState('#FFFFFF');
  const [maskStyle, setMaskStyle] = useState<'gradient' | 'solid'>('gradient');
  const [scrimOpacity, setScrimOpacity] = useState(74);
  const [photoZoom, setPhotoZoom] = useState(105);

  // Badge, Location & Headline
  const [showBadge, setShowBadge] = useState(true);
  const [badgeText, setBadgeText] = useState('PLANTÃO REGIONAL');
  const [badgeBgColor, setBadgeBgColor] = useState('#fa6607');
  const [badgeTextColor, setBadgeTextColor] = useState('#FFFFFF');

  const [showCity, setShowCity] = useState(true);
  const [cityText, setCityText] = useState('CIMBAJU · SÃO PAULO');

  const [headlineText, setHeadlineText] = useState(
    'Obras de mobilidade e novo corredor econômico transformam o fluxo no CIMBAJU'
  );
  const [headlineSize, setHeadlineSize] = useState(56);
  const [headlineColor, setHeadlineColor] = useState('#FFFFFF');
  const [textAlign, setTextAlign] = useState<'left' | 'center'>('left');

  // Subtitle / Supporting Text
  const [showSubtitle, setShowSubtitle] = useState(true);
  const [subtitleText, setSubtitleText] = useState(
    'Acompanhe a cobertura completa em tempo real nas redes oficiais e no Portal Jornal FortNews.'
  );
  const [subtitleSize, setSubtitleSize] = useState(30);
  const [subtitleColor, setSubtitleColor] = useState('#E4E4E7');

  // Graphic Lines & Borders
  const [showTopBar, setShowTopBar] = useState(true);
  const [topBarColor, setTopBarColor] = useState('#fa6607');
  const [topBarThickness, setTopBarThickness] = useState(14);

  const [showDividerLine, setShowDividerLine] = useState(true);
  const [dividerColor, setDividerColor] = useState('#FF6600');
  const [dividerThickness, setDividerThickness] = useState(5);
  const [dividerWidthPct, setDividerWidthPct] = useState(28);

  const [showFooterBar, setShowFooterBar] = useState(true);
  const [footerBarColor, setFooterBarColor] = useState('#141418');
  const [footerAccentColor, setFooterAccentColor] = useState('#FF6600');
  const [footerText, setFooterText] = useState('Leia mais em jornalfortnews.com.br');

  const [showOuterBorder, setShowOuterBorder] = useState(false);
  const [outerBorderColor, setOuterBorderColor] = useState('#D4AF37');
  const [outerBorderThickness, setOuterBorderThickness] = useState(8);

  // Watermark 100% Editable
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);
  const [watermarkType, setWatermarkType] = useState<'text' | 'logo'>('logo');
  const [watermarkText, setWatermarkText] = useState('@grupofortnews');
  const [watermarkLogoUrl, setWatermarkLogoUrl] = useState(
    newsPortalSettings.logoUrl || officialBrandLogos[2]?.url || officialBrandLogos[0]?.url || ''
  );
  const [watermarkPos, setWatermarkPos] = useState<WatermarkPos>('top-right');
  const [watermarkOpacity, setWatermarkOpacity] = useState(85);
  const [watermarkScale, setWatermarkScale] = useState(100);

  // Video Cover Controls (Capas Reels, Shorts & YouTube)
  const [showPlayIcon, setShowPlayIcon] = useState(true);
  const [videoDurationTag, setVideoDurationTag] = useState('AO VIVO · 4K');
  const [coverEpisodeTag, setCoverEpisodeTag] = useState('EPISÓDIO COMPLETO NO AR');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [uploadedVideoName, setUploadedVideoName] = useState<string>('');
  const [uploadedVideoDuration, setUploadedVideoDuration] = useState<string>('');
  const [capasPreviewView, setCapasPreviewView] = useState<'canvas' | 'video'>('canvas');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      if (uploadedVideoUrl && uploadedVideoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(uploadedVideoUrl);
      }
    };
  }, [uploadedVideoUrl]);

  const handleVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 * 1024) {
      const actualGb = (file.size / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',');
      setPresetNotice(`O vídeo tem ${actualGb} GB e excede o limite de 2 GB.`);
      window.setTimeout(() => setPresetNotice(null), 4500);
      e.target.value = '';
      return;
    }
    if (uploadedVideoUrl && uploadedVideoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(uploadedVideoUrl);
    }
    const objectUrl = URL.createObjectURL(file);
    setUploadedVideoUrl(objectUrl);
    setUploadedVideoName(file.name);
    setUploadedVideoDuration('');
    setCapasPreviewView('video');
    setPresetNotice(`Vídeo "${file.name}" carregado! Avance até o melhor frame e clique em "Usar Frame na Capa".`);
    window.setTimeout(() => setPresetNotice(null), 4500);
    e.target.value = '';
  };

  const handleVideoLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const totalSec = Math.floor(vid.duration);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    setUploadedVideoDuration(formatted);
    setVideoDurationTag(`${formatted} · HD`);
  };

  const handleCaptureVideoFrame = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0 || vid.videoHeight === 0) {
      setPresetNotice('Aguarde o vídeo carregar ou dê play por 1 segundo antes de capturar o frame.');
      window.setTimeout(() => setPresetNotice(null), 3500);
      return;
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = vid.videoWidth;
    offscreen.height = vid.videoHeight;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, offscreen.width, offscreen.height);
    try {
      const dataUrl = offscreen.toDataURL('image/jpeg', 0.92);
      setBgImageUrl(dataUrl);
      setCapasPreviewView('canvas');
      setPresetNotice('Frame do vídeo capturado e aplicado como imagem de fundo da capa!');
      window.setTimeout(() => setPresetNotice(null), 3500);
    } catch {
      setPresetNotice('Não foi possível capturar o frame deste formato de vídeo.');
      window.setTimeout(() => setPresetNotice(null), 3500);
    }
  };

  const handleClearUploadedVideo = () => {
    if (uploadedVideoUrl && uploadedVideoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(uploadedVideoUrl);
    }
    setUploadedVideoUrl(null);
    setUploadedVideoName('');
    setUploadedVideoDuration('');
    setCapasPreviewView('canvas');
  };

  // Podcast Invite Controls (Convites Podcast & IA Thumbnail)
  const [selectedPodcastId, setSelectedPodcastId] = useState(podcastShows[0]?.id || 'pod-01');
  const [programName, setProgramName] = useState(podcastShows[0]?.title || 'Podcast FortNews');
  const [programLogoUrl, setProgramLogoUrl] = useState(
    podcastShows[0]?.programLogoUrl || OFFICIAL_BRAND_LOGOS[0].url
  );
  const [guestName, setGuestName] = useState('Dr. Henrique Tavares');
  const [guestRole, setGuestRole] = useState('Empresário & Liderança Regional');
  const [guestPhotoUrl, setGuestPhotoUrl] = useState(
    '/assets/aistudio/Mockup_Revista_4c06e73a.jpg'
  );
  const [hostName, setHostName] = useState(podcastShows[0]?.host || 'Emerson Carneiro');
  const [hostPhotoUrl, setHostPhotoUrl] = useState(
    podcastShows[0]?.hostAvatarUrl ||
      '/assets/aistudio/Log_tipo_3D_Fortmidia_em_destaque_6b2bcf98.png'
  );
  const [inviteDate, setInviteDate] = useState('QUINTA · 21 NOV');
  const [inviteTime, setInviteTime] = useState('17H00 AO VIVO');
  const [inviteChannel, setInviteChannel] = useState('YouTube FortNews & @grupofortnews');
  const [guestPhotoScale, setGuestPhotoScale] = useState(100);
  const [hostPhotoScale, setHostPhotoScale] = useState(100);
  const [programLogoScale, setProgramLogoScale] = useState(100);
  const [hostPhotoOffsetX, setHostPhotoOffsetX] = useState(0);
  const [hostPhotoOffsetY, setHostPhotoOffsetY] = useState(0);
  const [guestPhotoOffsetX, setGuestPhotoOffsetX] = useState(0);
  const [guestPhotoOffsetY, setGuestPhotoOffsetY] = useState(0);

  // FortNews Broadcast Padrão (YouTube 16:9 & 9:16 + Podcast Covers)
  const [broadcastTemplate, setBroadcastTemplate] = useState<BroadcastTemplateId>('duo_center');
  const [broadcastPersonCount, setBroadcastPersonCount] = useState<1 | 2>(2);
  const [broadcastPhotoStyle, setBroadcastPhotoStyle] = useState<BroadcastPhotoStyle>('cutout');
  const [broadcastSwapSides, setBroadcastSwapSides] = useState(false);
  const [broadcastShowRings, setBroadcastShowRings] = useState(true);
  const [broadcastShowWaveBars, setBroadcastShowWaveBars] = useState(true);
  const [broadcastUseStudioBgPhoto, setBroadcastUseStudioBgPhoto] = useState(false);
  const [broadcastShowDateTag, setBroadcastShowDateTag] = useState(true);
  const [broadcastShowTopBrandBadge, setBroadcastShowTopBrandBadge] = useState(true);
  const [broadcastUseCustomTopBrandLogo, setBroadcastUseCustomTopBrandLogo] = useState(false);
  const [broadcastShowFooterSlogan, setBroadcastShowFooterSlogan] = useState(true);
  const [broadcastProgramBadgeStyle, setBroadcastProgramBadgeStyle] =
    useState<BroadcastProgramBadgeStyle>('gold_title');
  const [broadcastHeadlineLine1, setBroadcastHeadlineLine1] = useState('O ANO AINDA');
  const [broadcastHeadlineLine2, setBroadcastHeadlineLine2] = useState('NÃO ACABOU!');
  const [broadcastCustomNamesLine, setBroadcastCustomNamesLine] = useState('');
  const [broadcastRingsScale, setBroadcastRingsScale] = useState(100);
  const [broadcastRingsThickness, setBroadcastRingsThickness] = useState(100);
  const [broadcastRingsOpacity, setBroadcastRingsOpacity] = useState(90);
  const [broadcastRingsOffsetY, setBroadcastRingsOffsetY] = useState(0);
  const [broadcastMaskPreset, setBroadcastMaskPreset] = useState<
    'dark' | 'orange_glow' | 'gold_glow' | 'light_contrast' | 'custom'
  >('dark');
  const [broadcastMaskColor, setBroadcastMaskColor] = useState('#0B0C10');
  const [broadcastMaskStyle, setBroadcastMaskStyle] = useState<BroadcastMaskStyle>('vignette');
  const [broadcastMaskOpacity, setBroadcastMaskOpacity] = useState(78);
  const [broadcastPortraitFadeOpacity, setBroadcastPortraitFadeOpacity] = useState(95);
  const [broadcastShowGuestLogo, setBroadcastShowGuestLogo] = useState(false);
  const [guestLogoUrl, setGuestLogoUrl] = useState('');
  const [broadcastGuestLogoScale, setBroadcastGuestLogoScale] = useState(100);
  const [broadcastGuestLogoPosition, setBroadcastGuestLogoPosition] =
    useState<BroadcastGuestLogoPosition>('near_guest');
  const [broadcastGuestLogoBg, setBroadcastGuestLogoBg] =
    useState<BroadcastGuestLogoBg>('white_pill');
  const [broadcastTextPosV, setBroadcastTextPosV] = useState<BroadcastTextPosV>('auto');
  const [broadcastTextAlign, setBroadcastTextAlign] = useState<BroadcastTextAlign>('auto');
  const [broadcastTextOffsetX, setBroadcastTextOffsetX] = useState(0);
  const [broadcastTextOffsetY, setBroadcastTextOffsetY] = useState(0);

  // AI Thumbnail Generation State
  const [aiThumbPrompt, setAiThumbPrompt] = useState(
    'Estúdio moderno de podcast jornalístico com iluminação laranja e dourada, microfones profissionais e profundidade cinematográfica'
  );
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<{
    message: string;
    code?: string;
    billingUrl?: string;
  } | null>(null);

  // Social Post Caption (Sempre Sem Emojis)
  const [socialCaption, setSocialCaption] = useState(
    'Acompanhe todos os detalhes da reportagem regional no Portal Jornal FortNews.'
  );
  const [hashtags, setHashtags] = useState(
    '#JornalFortNews #GrupoFortMidia #CIMBAJU #FrancoDaRocha #Caieiras'
  );
  const [copiedType, setCopiedType] = useState<'all' | 'caption' | 'hashtags' | null>(null);
  const [quickCaptionGenerating, setQuickCaptionGenerating] = useState(false);
  const [quickCaptionError, setQuickCaptionError] = useState<string | null>(null);
  const [captionSyncTick, setCaptionSyncTick] = useState(0);
  const [lastVisualMode, setLastVisualMode] = useState<Exclude<StudioMode, 'legendas'>>('artes');
  const [editorTab, setEditorTab] = useState<'textos' | 'linhas' | 'marca'>('textos');

  const applyBroadcastQuickTemplate = (
    presetKind:
      | 'proposito_dupla'
      | 'estou_na_vez'
      | 'entrevista_solo'
      | 'politica_dupla'
      | 'classic_cover'
  ) => {
    setTopBarColor('#fa6607');
    setBgColor('#0B0C10');
    if (studioMode === 'artes') {
      setArtFrameTemplate(presetKind === 'classic_cover' ? 'classic' : 'broadcast');
    }
    if (presetKind === 'classic_cover') {
      setBroadcastTemplate('classic_cover');
      return;
    }
    if (presetKind === 'estou_na_vez') {
      setBroadcastTemplate('duo_center');
      setBroadcastPersonCount(2);
      setBroadcastPhotoStyle('cutout');
      setBroadcastProgramBadgeStyle('white_pill');
      setBroadcastShowRings(true);
      setBroadcastShowWaveBars(true);
      setBroadcastUseStudioBgPhoto(false);
      setBroadcastShowDateTag(false);
      setBroadcastShowTopBrandBadge(true);
      setBroadcastShowFooterSlogan(true);
      return;
    }
    if (presetKind === 'proposito_dupla') {
      setBroadcastTemplate('duo_center');
      setBroadcastPersonCount(2);
      setBroadcastPhotoStyle('cutout');
      setBroadcastProgramBadgeStyle('gold_title');
      setBroadcastShowRings(true);
      setBroadcastShowWaveBars(false);
      setBroadcastUseStudioBgPhoto(false);
      setBroadcastShowDateTag(true);
      setBroadcastShowTopBrandBadge(true);
      setBroadcastShowFooterSlogan(true);
      return;
    }
    if (presetKind === 'entrevista_solo') {
      setBroadcastTemplate('solo_right');
      setBroadcastPersonCount(1);
      setBroadcastPhotoStyle('cutout');
      setBroadcastProgramBadgeStyle('none');
      setBroadcastShowRings(true);
      setBroadcastShowWaveBars(false);
      setBroadcastUseStudioBgPhoto(false);
      setBroadcastShowDateTag(false);
      setBroadcastShowTopBrandBadge(true);
      setBroadcastShowFooterSlogan(true);
      return;
    }
    // politica_dupla
    const vertical = ALL_FORMAT_SPECS[formatId].h > ALL_FORMAT_SPECS[formatId].w;
    setBroadcastTemplate('duo_split_right');
    setBroadcastPersonCount(2);
    setBroadcastPhotoStyle('cutout');
    setBroadcastProgramBadgeStyle('none');
    setBroadcastShowRings(true);
    setBroadcastShowWaveBars(true);
    setBroadcastUseStudioBgPhoto(vertical);
    setBroadcastShowDateTag(vertical);
    setBroadcastShowTopBrandBadge(true);
    setBroadcastShowFooterSlogan(true);
  };

  const [igDraftImageUrl, setIgDraftImageUrl] = useState<string | null>(null);
  const [igDraftTarget, setIgDraftTarget] = useState<'feed' | 'story' | 'both'>('feed');

  const handleSendCurrentArtToInstagram = (forcedTarget?: 'feed' | 'story' | 'both') => {
    if (studioMode !== 'legendas' && studioMode !== 'instagram') {
      setLastVisualMode(studioMode);
    }
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
        setIgDraftImageUrl(dataUrl);
      } catch {
        // Ignore tainted canvas fallback
      }
    }
    const isVertical =
      formatId === 'story_9_16' || formatId === 'reels_9_16' || formatId === 'shorts_9_16';
    setIgDraftTarget(forcedTarget || (isVertical ? 'story' : 'feed'));
    setStudioMode('instagram');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSwitchStudioMode = (mode: StudioMode) => {
    if (mode !== 'legendas' && mode !== 'instagram') {
      setLastVisualMode(mode);
    }
    setStudioMode(mode);
    const validFormats = MODE_FORMATS[mode];
    if (mode !== 'legendas' && mode !== 'instagram' && !validFormats.includes(formatId)) {
      setFormatId(validFormats[0]);
    }
    if (mode === 'capas') {
      setBadgeText('REELS & YOUTUBE');
      setShowPlayIcon(true);
      if (broadcastTemplate === 'classic_cover') {
        setBroadcastTemplate('duo_center');
      }
    } else if (mode === 'convite') {
      setBgImageUrl('/assets/aistudio/Microfone_dc305011.jpg');
      setBadgeText('CONVITE OFICIAL · PODCAST');
      if (broadcastTemplate === 'classic_cover') {
        setBroadcastTemplate('duo_center');
      }
    }
  };

  const handleOpenCaptionStudioFromArt = () => {
    if (studioMode !== 'legendas') {
      setLastVisualMode(studioMode);
    }
    setCaptionSyncTick((n) => n + 1);
    setStudioMode('legendas');
  };

  const applyMaskPreset = (mode: MaskMode) => {
    setMaskMode(mode);
    if (mode === 'light') {
      setHeadlineColor('#111114');
      setSubtitleColor('#27272A');
      setScrimOpacity(78);
    } else if (mode === 'dark') {
      setHeadlineColor('#FFFFFF');
      setSubtitleColor('#E4E4E7');
      setScrimOpacity(74);
    }
  };

  const handleGenerateAiThumbnail = async () => {
    setAiGenerating(true);
    setAiError(null);
    try {
      const spec = ALL_FORMAT_SPECS[formatId];
      const aspectRatio =
        spec.w > spec.h ? '16:9' : spec.w === spec.h ? '1:1' : '9:16';

      const res = await aiApi.generateThumbnail<{
        imageUrl?: string;
        error?: string;
        code?: string;
        billingUrl?: string;
      }>({
        prompt: aiThumbPrompt,
        programName: studioMode === 'convite' ? programName : headlineText,
        guestName: studioMode === 'convite' ? guestName : undefined,
        hostName: studioMode === 'convite' ? hostName : undefined,
        aspectRatio,
      });
      if (!res.ok || !res.data?.imageUrl) {
        setAiError({
          message: res.error || 'Não foi possível gerar a thumbnail por IA.',
          code: res.code,
          billingUrl: res.billingUrl,
        });
        return;
      }
      setBgImageUrl(res.data.imageUrl);
      setBroadcastUseStudioBgPhoto(true);
      setPhotoZoom(102);
    } catch {
      setAiError({
        message: 'Erro de conexão com o servidor de geração de imagem IA.',
      });
    } finally {
      setAiGenerating(false);
    }
  };

  const splitHeadlineTwoTone = (rawTitle: string): [string, string] => {
    const clean = (rawTitle || '').replace(/\s+/g, ' ').trim();
    if (!clean) return ['', ''];
    const words = clean.split(' ');
    if (words.length <= 2) return [clean.toUpperCase(), ''];
    const splitIdx = Math.ceil(words.length / 2);
    return [
      words.slice(0, splitIdx).join(' ').toUpperCase(),
      words.slice(splitIdx).join(' ').toUpperCase(),
    ];
  };

  const applyArticleToArt = (pautaId: string) => {
    setSelectedPautaId(pautaId);
    const art = pautas.find((p) => p.id === pautaId);
    if (!art) return;
    const headline = art.socialCreative?.headlineOverlay || art.title;
    const [line1, line2] = splitHeadlineTwoTone(headline);
    setBadgeText(art.seal.toUpperCase());
    setCityText(art.city.toUpperCase());
    setHeadlineText(headline);
    setBroadcastHeadlineLine1(line1);
    setBroadcastHeadlineLine2(line2);
    setSubtitleText(art.summary);
    if (art.imageUrl) setBgImageUrl(art.imageUrl);
    setFooterText(
      art.socialCreative?.storyCta || `Leia completo em ${newsPortalSettings.domain}`
    );
    setSocialCaption(
      stripEmojisClean(
        art.socialCreative?.instagramCaption ||
          `${art.title}\n\n${art.summary}\n\nLeia completo: ${siteSettings.newsPortalUrl}`
      )
    );
    if (art.socialCreative?.hashtags) {
      setHashtags(normalizeHashtagsString(art.socialCreative.hashtags));
    }
  };

  useEffect(() => {
    if (initialPautaId) {
      applyArticleToArt(initialPautaId);
    }
  }, [initialPautaId]);

  const flashPresetNotice = (msg: string) => {
    setPresetNotice(msg);
    window.setTimeout(() => setPresetNotice(null), 3500);
  };

  const applySavedPreset = (preset: MarketingArtPreset) => {
    setSelectedPresetId(preset.id);
    if (preset.id === 'preset-fortnews') setBrandPreset('fortnews');
    else if (preset.id === 'preset-fortmidia') setBrandPreset('fortmidia');
    else if (preset.id === 'preset-podcast') setBrandPreset('podcast');
    else setBrandPreset('custom');

    setBadgeBgColor(preset.badgeBgColor);
    setBadgeTextColor(preset.badgeTextColor);
    if (preset.badgeText) setBadgeText(preset.badgeText);
    setTopBarColor(preset.topBarColor);
    setTopBarThickness(preset.topBarThickness);
    setShowTopBar(preset.showTopBar);
    setDividerColor(preset.dividerColor);
    setDividerThickness(preset.dividerThickness);
    setDividerWidthPct(preset.dividerWidthPct);
    setShowDividerLine(preset.showDividerLine);
    setFooterBarColor(preset.footerBarColor);
    setFooterAccentColor(preset.footerAccentColor);
    setFooterText(preset.footerText);
    setShowFooterBar(preset.showFooterBar);
    setShowOuterBorder(preset.showOuterBorder);
    setOuterBorderColor(preset.outerBorderColor);
    setOuterBorderThickness(preset.outerBorderThickness);
    setWatermarkEnabled(preset.watermarkEnabled);
    setWatermarkType(preset.watermarkType);
    setWatermarkText(
      (preset.watermarkText || '@grupofortnews').replace(
        /@fortnewsfr_|@fortnews_|@jornalfortnews/gi,
        '@grupofortnews'
      )
    );
    setWatermarkLogoUrl(preset.watermarkLogoUrl);
    setWatermarkPos(preset.watermarkPos);
    setWatermarkOpacity(preset.watermarkOpacity);
    setWatermarkScale(preset.watermarkScale);
    setMaskMode(preset.maskMode);
    setMaskCustomColor(preset.maskCustomColor);
    setMaskStyle(preset.maskStyle);
    setScrimOpacity(preset.scrimOpacity);
    setHeadlineSize(preset.headlineSize);
    setHeadlineColor(preset.headlineColor);
    setSubtitleSize(preset.subtitleSize);
    setSubtitleColor(preset.subtitleColor);
    setTextAlign(preset.textAlign);
    setGuestPhotoScale(preset.guestPhotoScale || 100);
    setHostPhotoScale(preset.hostPhotoScale || 100);
    if (preset.programLogoUrl) setProgramLogoUrl(preset.programLogoUrl);
    if (preset.bgImageUrl) setBgImageUrl(preset.bgImageUrl);
    if (preset.artFrameTemplate) setArtFrameTemplate(preset.artFrameTemplate);
    if (typeof preset.showEditorialLogo === 'boolean') {
      setShowEditorialLogo(preset.showEditorialLogo);
    }
    if (typeof preset.showPhotoOrangeGradient === 'boolean') {
      setShowPhotoOrangeGradient(preset.showPhotoOrangeGradient);
    }
    if (preset.editorialLogoUrl) {
      setEditorialLogoUrl(
        preset.editorialLogoUrl === LEGACY_FORTNEWS_VECTOR_LOGO
          ? OFFICIAL_FORTNEWS_VECTOR_LOGO
          : preset.editorialLogoUrl
      );
    }
    if (preset.editorialLogoScale) setEditorialLogoScale(preset.editorialLogoScale);
    if (preset.editorialLogoAlign) setEditorialLogoAlign(preset.editorialLogoAlign);
    if (preset.editorialFooterSlogan) setEditorialFooterSlogan(preset.editorialFooterSlogan);
    if (preset.broadcastTemplate) setBroadcastTemplate(preset.broadcastTemplate);
    if (preset.broadcastPersonCount) setBroadcastPersonCount(preset.broadcastPersonCount);
    if (preset.broadcastPhotoStyle) setBroadcastPhotoStyle(preset.broadcastPhotoStyle);
    if (typeof preset.broadcastSwapSides === 'boolean') {
      setBroadcastSwapSides(preset.broadcastSwapSides);
    }
    if (typeof preset.broadcastShowRings === 'boolean') {
      setBroadcastShowRings(preset.broadcastShowRings);
    }
    if (typeof preset.broadcastShowWaveBars === 'boolean') {
      setBroadcastShowWaveBars(preset.broadcastShowWaveBars);
    }
    if (typeof preset.broadcastUseStudioBgPhoto === 'boolean') {
      setBroadcastUseStudioBgPhoto(preset.broadcastUseStudioBgPhoto);
    }
    if (typeof preset.broadcastShowDateTag === 'boolean') {
      setBroadcastShowDateTag(preset.broadcastShowDateTag);
    }
    if (typeof preset.broadcastHeadlineLine1 === 'string') {
      setBroadcastHeadlineLine1(preset.broadcastHeadlineLine1);
    }
    if (typeof preset.broadcastHeadlineLine2 === 'string') {
      setBroadcastHeadlineLine2(preset.broadcastHeadlineLine2);
    }
    if (preset.broadcastProgramBadgeStyle) {
      setBroadcastProgramBadgeStyle(preset.broadcastProgramBadgeStyle);
    }
    if (typeof preset.broadcastRingsScale === 'number') {
      setBroadcastRingsScale(preset.broadcastRingsScale);
    }
    if (typeof preset.broadcastRingsThickness === 'number') {
      setBroadcastRingsThickness(preset.broadcastRingsThickness);
    }
    if (typeof preset.broadcastRingsOpacity === 'number') {
      setBroadcastRingsOpacity(preset.broadcastRingsOpacity);
    }
    if (typeof preset.broadcastRingsOffsetY === 'number') {
      setBroadcastRingsOffsetY(preset.broadcastRingsOffsetY);
    }
    if (preset.broadcastMaskPreset) {
      setBroadcastMaskPreset(preset.broadcastMaskPreset);
    }
    if (preset.broadcastMaskColor) {
      setBroadcastMaskColor(preset.broadcastMaskColor);
    }
    if (preset.broadcastMaskStyle) {
      setBroadcastMaskStyle(preset.broadcastMaskStyle);
    }
    if (typeof preset.broadcastMaskOpacity === 'number') {
      setBroadcastMaskOpacity(preset.broadcastMaskOpacity);
    }
    if (typeof preset.broadcastPortraitFadeOpacity === 'number') {
      setBroadcastPortraitFadeOpacity(preset.broadcastPortraitFadeOpacity);
    }
    if (typeof preset.broadcastShowGuestLogo === 'boolean') {
      setBroadcastShowGuestLogo(preset.broadcastShowGuestLogo);
    }
    if (typeof preset.guestLogoUrl === 'string') {
      setGuestLogoUrl(preset.guestLogoUrl);
    }
    if (typeof preset.broadcastGuestLogoScale === 'number') {
      setBroadcastGuestLogoScale(preset.broadcastGuestLogoScale);
    }
    if (preset.broadcastGuestLogoPosition) {
      setBroadcastGuestLogoPosition(preset.broadcastGuestLogoPosition);
    }
    if (preset.broadcastGuestLogoBg) {
      setBroadcastGuestLogoBg(preset.broadcastGuestLogoBg);
    }
    if (preset.broadcastTextPosV) {
      setBroadcastTextPosV(preset.broadcastTextPosV);
    }
    if (preset.broadcastTextAlign) {
      setBroadcastTextAlign(preset.broadcastTextAlign);
    }
    if (typeof preset.broadcastTextOffsetX === 'number') {
      setBroadcastTextOffsetX(preset.broadcastTextOffsetX);
    }
    if (typeof preset.broadcastTextOffsetY === 'number') {
      setBroadcastTextOffsetY(preset.broadcastTextOffsetY);
    }
    flashPresetNotice(`Preset "${preset.name}" aplicado.`);
  };

  const handleSavePreset = (asNew = false) => {
    if (!isSuperAdmin) return;
    const existing = marketingPresets.find((p) => p.id === selectedPresetId);
    const name = asNew
      ? newPresetName.trim() || `Preset Personalizado ${marketingPresets.length + 1}`
      : existing?.name || 'Padrão Oficial FortMídia';
    const id = asNew || !existing ? `preset-${Date.now()}` : existing.id;

    const payload: MarketingArtPreset = {
      id,
      name,
      accentColor: topBarColor,
      badgeText,
      badgeBgColor,
      badgeTextColor,
      topBarColor,
      topBarThickness,
      showTopBar,
      dividerColor,
      dividerThickness,
      dividerWidthPct,
      showDividerLine,
      footerBarColor,
      footerAccentColor,
      footerText,
      showFooterBar,
      showOuterBorder,
      outerBorderColor,
      outerBorderThickness,
      watermarkEnabled,
      watermarkType,
      watermarkText,
      watermarkLogoUrl,
      watermarkPos,
      watermarkOpacity,
      watermarkScale,
      maskMode,
      maskCustomColor,
      maskStyle,
      scrimOpacity,
      headlineSize,
      headlineColor,
      subtitleSize,
      subtitleColor,
      textAlign,
      guestPhotoScale,
      hostPhotoScale,
      programLogoUrl,
      bgImageUrl: studioMode === 'convite' ? bgImageUrl : existing?.bgImageUrl,
      artFrameTemplate,
      showEditorialLogo,
      showPhotoOrangeGradient,
      editorialLogoUrl,
      editorialLogoScale,
      editorialLogoAlign,
      editorialFooterSlogan,
      broadcastTemplate,
      broadcastPersonCount,
      broadcastPhotoStyle,
      broadcastSwapSides,
      broadcastShowRings,
      broadcastShowWaveBars,
      broadcastUseStudioBgPhoto,
      broadcastShowDateTag,
      broadcastHeadlineLine1,
      broadcastHeadlineLine2,
      broadcastProgramBadgeStyle,
      broadcastRingsScale,
      broadcastRingsThickness,
      broadcastRingsOpacity,
      broadcastRingsOffsetY,
      broadcastMaskPreset,
      broadcastMaskColor,
      broadcastMaskStyle,
      broadcastMaskOpacity,
      broadcastPortraitFadeOpacity,
      broadcastShowGuestLogo,
      guestLogoUrl,
      broadcastGuestLogoScale,
      broadcastGuestLogoPosition,
      broadcastGuestLogoBg,
      broadcastTextPosV,
      broadcastTextAlign,
      broadcastTextOffsetX,
      broadcastTextOffsetY,
      lockedBySuperAdmin: marketingPresetsLocked,
      updatedBy: activeOperator?.name || 'Super Admin',
      updatedAt: `${new Date().toLocaleDateString('pt-BR')} · ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
    };

    if (saveMarketingPreset(payload)) {
      setSelectedPresetId(payload.id);
      setNewPresetName('');
      setShowNewPresetInput(false);
      flashPresetNotice(`Preset "${payload.name}" salvo pelo Super Admin.`);
    }
  };

  const applyPodcastShow = (podId: string) => {
    setSelectedPodcastId(podId);
    const show = podcastShows.find((s) => s.id === podId);
    if (!show) return;
    const [line1, line2] = splitHeadlineTwoTone(show.episodeTitle);
    setProgramName(show.title);
    setHostName(show.host);
    if (show.hostAvatarUrl) {
      setHostPhotoUrl(show.hostAvatarUrl);
    }
    if (show.programLogoUrl) {
      setProgramLogoUrl(show.programLogoUrl);
    }
    setInviteDate(show.daySlot.split('·')[0]?.trim() || 'SEMANAL');
    setInviteTime(show.daySlot.split('·')[1]?.trim() || '16H00 AO VIVO');
    setHeadlineText(show.episodeTitle);
    setBroadcastHeadlineLine1(line1);
    setBroadcastHeadlineLine2(line2);
    setBroadcastCustomNamesLine('');
  };

  // Real-time 1:1 WYSIWYG Canvas Render across all 3 studio tabs
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const spec = ALL_FORMAT_SPECS[formatId];
      canvas.width = spec.w;
      canvas.height = spec.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = spec.w;
      const H = spec.h;
      const isCompactH = H < 800;
      const padX = Math.round(W * 0.068);

      const useBroadcastCanvas =
        ((studioMode === 'capas' || studioMode === 'convite') &&
          broadcastTemplate !== 'classic_cover') ||
        (studioMode === 'artes' && artFrameTemplate === 'broadcast');

      // ==================== PADRÃO BROADCAST FORTNEWS (16:9 YOUTUBE & 9:16 SHORTS/REELS) ====================
      if (useBroadcastCanvas) {
        const activeTemplate =
          broadcastTemplate === 'classic_cover' ? 'duo_center' : broadcastTemplate;
        const [bgImg, hostImg, guestImg, progLogoImg, customTopBrandImg, guestBrandImg] =
          await Promise.all([
            broadcastUseStudioBgPhoto && bgImageUrl ? loadImg(bgImageUrl) : Promise.resolve(null),
            loadImg(hostPhotoUrl),
            loadImg(guestPhotoUrl),
            programLogoUrl ? loadImg(programLogoUrl) : Promise.resolve(null),
            broadcastUseCustomTopBrandLogo && watermarkLogoUrl
              ? loadImg(watermarkLogoUrl)
              : Promise.resolve(null),
            broadcastShowGuestLogo && guestLogoUrl ? loadImg(guestLogoUrl) : Promise.resolve(null),
          ]);
        if (cancelled) return;

        renderFortNewsBroadcastCanvas(ctx, {
          W,
          H,
          template: activeTemplate,
          accentColor: topBarColor || '#fa6607',
          bgColor,
          useStudioBgPhoto: broadcastUseStudioBgPhoto,
          bgImg,
          photoZoom,
          scrimOpacity,
          maskColor: broadcastMaskColor,
          maskStyle: broadcastMaskStyle,
          maskOpacity: broadcastMaskOpacity,
          portraitFadeOpacity: broadcastPortraitFadeOpacity,
          showTopBrandBadge: broadcastShowTopBrandBadge,
          brandLogoImg: customTopBrandImg,
          useCustomTopBrandLogo: broadcastUseCustomTopBrandLogo,
          sloganText: editorialFooterSlogan || 'Informação que conecta você',
          programName,
          programBadgeStyle: broadcastProgramBadgeStyle,
          programLogoImg: progLogoImg,
          programLogoScale,
          headlineLine1: broadcastHeadlineLine1 || headlineText,
          headlineLine2: broadcastHeadlineLine2,
          headlineSize,
          namesLine: broadcastCustomNamesLine,
          roleLine: guestRole,
          showDateTag: broadcastShowDateTag,
          dateLine: [inviteDate, inviteTime].filter(Boolean).join(' · '),
          channelLine: inviteChannel,
          showFooterSlogan: broadcastShowFooterSlogan,
          personCount: broadcastPersonCount,
          swapSides: broadcastSwapSides,
          photoStyle: broadcastPhotoStyle,
          hostName,
          hostImg,
          hostScale: hostPhotoScale,
          hostOffsetX: hostPhotoOffsetX,
          hostOffsetY: hostPhotoOffsetY,
          guestName,
          guestRole,
          guestImg,
          guestScale: guestPhotoScale,
          guestOffsetX: guestPhotoOffsetX,
          guestOffsetY: guestPhotoOffsetY,
          showGuestLogo: broadcastShowGuestLogo,
          guestLogoImg: guestBrandImg,
          guestLogoScale: broadcastGuestLogoScale,
          guestLogoPosition: broadcastGuestLogoPosition,
          guestLogoBg: broadcastGuestLogoBg,
          showRings: broadcastShowRings,
          ringsScale: broadcastRingsScale,
          ringsThickness: broadcastRingsThickness,
          ringsOpacity: broadcastRingsOpacity,
          ringsOffsetY: broadcastRingsOffsetY,
          showWaveBars: broadcastShowWaveBars,
          showCornerBrackets: H > W && activeTemplate === 'duo_center',
          textPosV: broadcastTextPosV,
          textAlign: broadcastTextAlign,
          textOffsetX: broadcastTextOffsetX,
          textOffsetY: broadcastTextOffsetY,
        });

        // Optional Play button overlay in Capas mode when requested
        if (studioMode === 'capas' && showPlayIcon) {
          const px = W * 0.5;
          const py = H * (H > W ? 0.48 : 0.85);
          const pr = Math.round((H > W ? 48 : 34) * (W / 1280));
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fillStyle = hexToRgba(topBarColor || '#fa6607', 0.9);
          ctx.fill();
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(px - pr * 0.24, py - pr * 0.36);
          ctx.lineTo(px + pr * 0.44, py);
          ctx.lineTo(px - pr * 0.24, py + pr * 0.36);
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.restore();
        }

        return;
      }

      // ==================== MOLDURA EDITORIAL FORTNEWS (NOTÍCIA ESTÁTICA) ====================
      if (studioMode === 'artes' && artFrameTemplate === 'fortnews_editorial') {
        const [bgImg, rawEditorialLogo] = await Promise.all([
          loadImg(bgImageUrl),
          showEditorialLogo && editorialLogoUrl ? loadImg(editorialLogoUrl) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const accent = topBarColor || '#fa6607';
        const topAccentH = showTopBar ? Math.max(14, Math.round(H * 0.017)) : 0;
        const footerBarH = showFooterBar ? Math.round(H * (isCompactH ? 0.092 : 0.062)) : 0;
        const photoH = Math.round(H * (isCompactH ? 0.45 : H >= 1600 ? 0.49 : 0.525));
        const photoY = topAccentH;
        const photoBottomY = photoY + photoH;

        // 1. Pure Clean White Card Background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);

        // 2. Top Solid Accent Bar
        if (topAccentH > 0) {
          ctx.fillStyle = accent;
          ctx.fillRect(0, 0, W, topAccentH);
        }

        // 3. Top Full-Bleed Photo Viewport with Zoom + Bottom Orange Gradient into White Seam
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, photoY, W, photoH);
        ctx.clip();

        ctx.fillStyle = '#18181B';
        ctx.fillRect(0, photoY, W, photoH);

        if (bgImg) {
          const scale = Math.max(W / bgImg.width, photoH / bgImg.height) * (photoZoom / 100);
          const dw = bgImg.width * scale;
          const dh = bgImg.height * scale;
          const dx = (W - dw) / 2;
          const dy = photoY + (photoH - dh) / 2;
          ctx.drawImage(bgImg, dx, dy, dw, dh);
        }

        // Smooth orange gradient along the bottom edge of the photo (toggleable by user)
        if (showPhotoOrangeGradient) {
          const orangeGradH = Math.round(photoH * 0.25);
          const orangeGrad = ctx.createLinearGradient(0, photoBottomY - orangeGradH, 0, photoBottomY);
          orangeGrad.addColorStop(0, hexToRgba(accent, 0));
          orangeGrad.addColorStop(0.55, hexToRgba(accent, 0.52));
          orangeGrad.addColorStop(0.85, hexToRgba(accent, 0.88));
          orangeGrad.addColorStop(1, hexToRgba(accent, 0.96));
          ctx.fillStyle = orangeGrad;
          ctx.fillRect(0, photoBottomY - orangeGradH, W, orangeGradH);
        }
        ctx.restore();

        // 4. Official Logo Straddling BETWEEN the Photo and the White Card (never buried inside the white card)
        const edPadX = Math.round(W * 0.056);
        const maxTextW = W - edPadX * 2;
        let cursorY = photoBottomY + Math.round(H * (isCompactH ? 0.032 : 0.03));
        const contentMaxY = H - footerBarH - Math.round(H * 0.022);

        if (showEditorialLogo && rawEditorialLogo) {
          const logoSource = trimTransparentLogo(rawEditorialLogo) || rawEditorialLogo;
          const aspect = logoSource.width / Math.max(1, logoSource.height);
          const baseW = Math.round((isCompactH ? W * 0.34 : W * 0.52) * (editorialLogoScale / 100));
          const maxLogoW = maxTextW;
          const maxLogoH = Math.round(H * (isCompactH ? 0.21 : 0.18));
          let drawW = Math.min(maxLogoW, Math.max(150, baseW));
          let drawH = Math.round(drawW / Math.max(0.25, aspect));
          if (drawH > maxLogoH) {
            drawH = maxLogoH;
            drawW = Math.round(drawH * aspect);
          }

          // ~76% of the logo sits over the bottom orange gradient of the photo, ~24% dips cleanly into the white area
          const overlapIntoWhite = Math.round(drawH * 0.24);
          const logoX =
            editorialLogoAlign === 'left' ? edPadX : Math.round((W - drawW) / 2);
          const logoY = Math.max(photoY + 8, photoBottomY - (drawH - overlapIntoWhite));

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 3;
          ctx.drawImage(logoSource, logoX, logoY, drawW, drawH);
          ctx.restore();

          cursorY = photoBottomY + overlapIntoWhite + Math.round(H * (isCompactH ? 0.024 : 0.028));
        }

        // 5. White Card Editorial Content (City + Category Pill + Bold Uppercase Headline + Lead)

        // City + Orange Category Pill Row
        if (showCity || showBadge) {
          const metaFontPx = Math.round((isCompactH ? 24 : 33) * (W / 1080));
          const pillH = Math.round(metaFontPx * 1.72);
          let rowX = edPadX;

          if (showCity && cityText.trim()) {
            const cleanCity = cityText.trim().split('·')[0].trim().toUpperCase();
            ctx.fillStyle = '#09090B';
            ctx.font = `900 ${metaFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(cleanCity, rowX, cursorY + pillH / 2);
            rowX += ctx.measureText(cleanCity).width + Math.round(24 * (W / 1080));
          }

          if (showBadge && badgeText.trim()) {
            const catLabel = badgeText.trim().toUpperCase();
            ctx.font = `900 ${Math.round(metaFontPx * 0.96)}px "Plus Jakarta Sans", Inter, sans-serif`;
            const pillTextW = ctx.measureText(catLabel).width;
            const pillW = Math.min(W - edPadX - rowX, pillTextW + Math.round(44 * (W / 1080)));
            const pillRadius = Math.round(pillH * 0.34);

            ctx.fillStyle = badgeBgColor || accent;
            drawRoundedPill(ctx, rowX, cursorY, pillW, pillH, pillRadius);
            ctx.fill();

            ctx.fillStyle = badgeTextColor || '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(catLabel, rowX + pillW / 2, cursorY + pillH / 2 + 1, pillW - 24);
          }

          cursorY += pillH + Math.round(H * (isCompactH ? 0.022 : 0.028));
        }

        // Bold Uppercase Editorial Headline (auto-contrasted dark ink on white card)
        const headInk = isLightHexColor(headlineColor) ? '#09090B' : headlineColor;
        const headPx = Math.round(
          (isCompactH ? headlineSize * 0.62 : headlineSize * 0.92) * (W / 1080)
        );
        ctx.fillStyle = headInk;
        ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = textAlign;
        ctx.textBaseline = 'top';
        const anchorX = textAlign === 'center' ? W / 2 : edPadX;

        const headLines = wrapLines(
          ctx,
          (headlineText || 'MANCHETE FORTNEWS').toUpperCase(),
          maxTextW
        ).slice(0, isCompactH ? 2 : 4);
        const headLineH = Math.round(headPx * 1.13);
        for (const line of headLines) {
          if (cursorY + headLineH > contentMaxY) break;
          ctx.fillText(line, anchorX, cursorY);
          cursorY += headLineH;
        }

        // Clean Regular Editorial Lead / Summary
        if (showSubtitle && subtitleText.trim() && cursorY + 28 < contentMaxY) {
          cursorY += Math.round(H * (isCompactH ? 0.016 : 0.018));
          const subInk = isLightHexColor(subtitleColor) ? '#18181B' : subtitleColor;
          const subPx = Math.round(
            (isCompactH ? subtitleSize * 0.72 : Math.max(30, subtitleSize * 1.12)) * (W / 1080)
          );
          ctx.fillStyle = subInk;
          ctx.font = `500 ${subPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
          ctx.textAlign = textAlign;
          ctx.textBaseline = 'top';
          const subLineH = Math.round(subPx * 1.32);
          const remainingH = contentMaxY - cursorY;
          const maxSubLines = Math.max(1, Math.floor(remainingH / subLineH));
          const subLines = wrapLines(ctx, subtitleText, maxTextW).slice(0, maxSubLines);
          for (const line of subLines) {
            ctx.fillText(line, anchorX, cursorY);
            cursorY += subLineH;
          }
        }

        // 6. Official Diagonal Split Footer Bar (Orange Slanted URL Left + White Slogan Right)
        if (showFooterBar && footerBarH > 0) {
          const fy = H - footerBarH;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, fy, W, footerBarH);

          // Thin orange top & bottom rules on the white right side
          ctx.fillStyle = accent;
          ctx.fillRect(0, fy, W, 3);
          ctx.fillRect(0, H - 5, W, 5);

          // Slanted orange left trapezoid
          const topSplitX = Math.round(W * 0.465);
          const botSplitX = Math.round(W * 0.51);
          ctx.beginPath();
          ctx.moveTo(0, fy);
          ctx.lineTo(topSplitX, fy);
          ctx.quadraticCurveTo(topSplitX + 16, fy, topSplitX + 26, fy + 24);
          ctx.lineTo(botSplitX, H);
          ctx.lineTo(0, H);
          ctx.closePath();
          ctx.fillStyle = accent;
          ctx.fill();

          // Portal URL inside orange trapezoid
          const cleanPortal = (footerText || newsPortalSettings.domain || 'www.jornalfortnews.com.br')
            .replace(/^leia\s+(mais|completo)\s+em\s+/i, '')
            .trim();
          const displayDomain = cleanPortal.startsWith('www.') || cleanPortal.includes(' ')
            ? cleanPortal
            : `www.${cleanPortal}`;
          const footerFontPx = Math.round((isCompactH ? 22 : 30) * (W / 1080));
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `600 ${footerFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayDomain, topSplitX / 2 + 8, fy + footerBarH / 2 + 1, topSplitX - 36);

          // Two-tone slogan on right white area ("Informação que" black + "conecta você" grey)
          const rawSlogan = (editorialFooterSlogan || 'Informação que conecta você').trim();
          const sWords = rawSlogan.split(/\s+/);
          const splitAt = sWords.length >= 3 ? Math.ceil(sWords.length / 2) : 1;
          const part1 = sWords.slice(0, splitAt).join(' ') + (sWords.length > 1 ? ' ' : '');
          const part2 = sWords.slice(splitAt).join(' ');

          ctx.font = `500 ${footerFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
          const w1 = ctx.measureText(part1).width;
          const w2 = ctx.measureText(part2).width;
          const totalW = w1 + w2;
          const rightCenter = botSplitX + (W - botSplitX) / 2 - 4;
          const startX = Math.max(botSplitX + 14, rightCenter - totalW / 2);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#09090B';
          ctx.fillText(part1, startX, fy + footerBarH / 2 + 1);
          if (part2) {
            ctx.fillStyle = '#9CA3AF';
            ctx.fillText(part2, startX + w1, fy + footerBarH / 2 + 1);
          }
        }

        // Optional Outer Border
        if (showOuterBorder && outerBorderThickness > 0) {
          ctx.strokeStyle = outerBorderColor;
          ctx.lineWidth = outerBorderThickness;
          ctx.strokeRect(
            outerBorderThickness / 2,
            outerBorderThickness / 2,
            W - outerBorderThickness,
            H - outerBorderThickness
          );
        }

        return;
      }

      // 1. Base Fill
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, W, H);

      // 2. Background Image with Zoom
      const bgImg = await loadImg(bgImageUrl);
      if (cancelled) return;
      if (bgImg) {
        const scale = Math.max(W / bgImg.width, H / bgImg.height) * (photoZoom / 100);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        const dx = (W - dw) / 2;
        const dy = (H - dh) / 2;
        ctx.drawImage(bgImg, dx, dy, dw, dh);
      }

      // 3. Contrast Mask (Escura, Máscara Branca ou Personalizada)
      const maskHex =
        maskMode === 'light'
          ? '#FFFFFF'
          : maskMode === 'custom'
            ? maskCustomColor
            : '#0A0A0C';
      const alphaStrong = Math.min(0.95, Math.max(0.1, scrimOpacity / 100));

      if (maskStyle === 'solid') {
        ctx.fillStyle = hexToRgba(maskHex, alphaStrong);
        ctx.fillRect(0, 0, W, H);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, hexToRgba(maskHex, alphaStrong * 0.35));
        grad.addColorStop(0.45, hexToRgba(maskHex, alphaStrong * 0.72));
        grad.addColorStop(1, hexToRgba(maskHex, Math.min(0.96, alphaStrong + 0.16)));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      // 4. Top Accent Bar
      if (showTopBar && topBarThickness > 0) {
        ctx.fillStyle = topBarColor;
        ctx.fillRect(0, 0, W, topBarThickness);
      }

      // 5. Outer Border
      if (showOuterBorder && outerBorderThickness > 0) {
        ctx.strokeStyle = outerBorderColor;
        ctx.lineWidth = outerBorderThickness;
        ctx.strokeRect(
          outerBorderThickness / 2,
          outerBorderThickness / 2,
          W - outerBorderThickness,
          H - outerBorderThickness
        );
      }

      const footerH = showFooterBar ? (isCompactH ? 84 : 112) : 0;

      // ==================== MODE: CONVITE PODCAST ====================
      if (studioMode === 'convite') {
        const [guestImg, hostImg, progLogo] = await Promise.all([
          loadImg(guestPhotoUrl),
          loadImg(hostPhotoUrl),
          loadImg(programLogoUrl),
        ]);
        if (cancelled) return;

        const isLightText = maskMode === 'light';
        const titleInk = isLightText ? '#111114' : headlineColor;
        const subInk = isLightText ? '#27272A' : subtitleColor;

        // Top Program Logo + Invite Tag
        let topY = (showTopBar ? topBarThickness : 0) + (isCompactH ? 34 : 58);
        if (progLogo) {
          const logoH = Math.round((isCompactH ? 74 : 96) * (programLogoScale / 100));
          const ratio = progLogo.width / Math.max(1, progLogo.height);
          const logoW = Math.round(logoH * Math.min(2.6, Math.max(0.85, ratio)));
          ctx.drawImage(progLogo, padX, topY, logoW, logoH);
        }

        // Badge on top right
        ctx.fillStyle = badgeBgColor;
        const invLabel = 'CONVITE OFICIAL PODCAST';
        ctx.font = `800 ${isCompactH ? 18 : 22}px Inter, sans-serif`;
        const bw = ctx.measureText(invLabel).width + 36;
        ctx.fillRect(W - padX - bw, topY + 12, bw, isCompactH ? 40 : 48);
        ctx.fillStyle = badgeTextColor;
        ctx.textAlign = 'left';
        ctx.fillText(invLabel, W - padX - bw + 18, topY + (isCompactH ? 38 : 43));

        // Program Name
        const progY = topY + (isCompactH ? 105 : 138);
        ctx.fillStyle = '#FF6600';
        ctx.font = `800 ${isCompactH ? 24 : 32}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(programName.toUpperCase(), W / 2, progY);

        // Portraits: Guest & Host with editable sizes & collision-safe spacing
        const baseGuestR = isCompactH ? 115 : 168;
        const baseHostR = isCompactH ? 88 : 122;
        let guestR = Math.round(baseGuestR * (guestPhotoScale / 100));
        let hostR = Math.round(baseHostR * (hostPhotoScale / 100));

        const maxCombinedDiameter = W - padX * 2 - 44;
        if (2 * (guestR + hostR) > maxCombinedDiameter) {
          const shrink = maxCombinedDiameter / (2 * (guestR + hostR));
          guestR = Math.round(guestR * shrink);
          hostR = Math.round(hostR * shrink);
        }

        const centerY = isCompactH
          ? Math.max(progY + guestR + 18, H * 0.46)
          : Math.max(progY + guestR + 28, H * 0.38);

        const minGuestCx = padX + guestR + 6;
        const maxHostCx = W - padX - hostR - 6;
        const guestCx = Math.max(minGuestCx, Math.min(W * 0.34, W / 2 - guestR - 18));
        const hostCx = Math.min(maxHostCx, Math.max(W * 0.69, guestCx + guestR + hostR + 26));

        drawCircularPortrait(ctx, guestImg, guestCx, centerY, guestR, '#FF6600', guestName);
        drawCircularPortrait(ctx, hostImg, hostCx, centerY + 14, hostR, '#D4AF37', hostName);

        // Nameplates below portraits
        ctx.textAlign = 'center';
        ctx.fillStyle = titleInk;
        ctx.font = `800 ${isCompactH ? 26 : 34}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillText(guestName, guestCx, centerY + guestR + (isCompactH ? 34 : 46));
        ctx.fillStyle = subInk;
        ctx.font = `500 ${isCompactH ? 18 : 24}px Inter, sans-serif`;
        ctx.fillText(guestRole, guestCx, centerY + guestR + (isCompactH ? 60 : 78));

        ctx.fillStyle = '#D4AF37';
        ctx.font = `700 ${isCompactH ? 20 : 26}px Inter, sans-serif`;
        ctx.fillText(`Host: ${hostName}`, hostCx, centerY + 14 + hostR + (isCompactH ? 32 : 42));

        // Topic Headline & Date/Time Box
        const infoY = isCompactH ? H - footerH - 125 : H - footerH - 280;
        if (!isCompactH) {
          ctx.fillStyle = titleInk;
          ctx.font = `800 ${Math.min(44, headlineSize)}px "Plus Jakarta Sans", Inter, sans-serif`;
          const topicLines = wrapLines(ctx, headlineText, W - padX * 2).slice(0, 2);
          let ty = infoY;
          for (const line of topicLines) {
            ctx.fillText(line, W / 2, ty);
            ty += 52;
          }
        }

        // Date & Time Pill Box
        const boxW = W - padX * 2;
        const boxH = isCompactH ? 82 : 112;
        const boxY = H - footerH - boxH - (isCompactH ? 20 : 42);
        ctx.fillStyle = isLightText ? 'rgba(17,17,20,0.92)' : 'rgba(18,18,24,0.9)';
        ctx.fillRect(padX, boxY, boxW, boxH);
        ctx.fillStyle = '#FF6600';
        ctx.fillRect(padX, boxY, 10, boxH);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#D4AF37';
        ctx.font = `800 ${isCompactH ? 24 : 32}px Inter, sans-serif`;
        ctx.fillText(`${inviteDate}  •  ${inviteTime}`, padX + 34, boxY + (isCompactH ? 36 : 48));

        ctx.fillStyle = '#E4E4E7';
        ctx.font = `500 ${isCompactH ? 18 : 23}px Inter, sans-serif`;
        ctx.fillText(inviteChannel, padX + 34, boxY + (isCompactH ? 64 : 84));
      } else {
        // ==================== MODE: ARTES OU CAPAS DE VÍDEO ====================
        const bottomMargin = footerH + (isCompactH ? 42 : 76);

        // For Capas (Reels/Shorts/YouTube), draw top episode badge & optional Play Button
        if (studioMode === 'capas') {
          const topBadgeY = (showTopBar ? topBarThickness : 0) + (isCompactH ? 34 : 68);
          ctx.fillStyle = '#D4AF37';
          ctx.font = `800 ${isCompactH ? 22 : 28}px Inter, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(coverEpisodeTag.toUpperCase(), padX, topBadgeY + 24);

          if (videoDurationTag.trim()) {
            ctx.font = `800 ${isCompactH ? 20 : 24}px monospace`;
            const durW = ctx.measureText(videoDurationTag).width + 32;
            ctx.fillStyle = 'rgba(0,0,0,0.78)';
            ctx.fillRect(padX, topBadgeY + 42, durW, isCompactH ? 36 : 42);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(videoDurationTag, padX + 16, topBadgeY + (isCompactH ? 66 : 70));
          }

          if (showPlayIcon) {
            const px = W / 2;
            const py = isCompactH ? H * 0.34 : H * 0.32;
            const pr = isCompactH ? 52 : 72;
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 102, 0, 0.92)';
            ctx.fill();
            ctx.lineWidth = 5;
            ctx.strokeStyle = '#FFFFFF';
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(px - pr * 0.25, py - pr * 0.38);
            ctx.lineTo(px + pr * 0.45, py);
            ctx.lineTo(px - pr * 0.25, py + pr * 0.38);
            ctx.closePath();
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.restore();
          }
        }

        ctx.textAlign = textAlign;
        const anchorX = textAlign === 'center' ? W / 2 : padX;
        const maxTextW = W - padX * 2;

        const subFontPx = isCompactH ? Math.round(subtitleSize * 0.78) : subtitleSize;
        ctx.font = `500 ${subFontPx}px Inter, system-ui, sans-serif`;
        const subLines =
          showSubtitle && subtitleText.trim() ? wrapLines(ctx, subtitleText, maxTextW) : [];
        const subLineH = Math.round(subFontPx * 1.35);
        const subBlockH = subLines.length * subLineH;

        const headFontPx = isCompactH ? Math.round(headlineSize * 0.78) : headlineSize;
        ctx.font = `800 ${headFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
        const headLines = wrapLines(ctx, headlineText || 'Manchete FortNews', maxTextW);
        const headLineH = Math.round(headFontPx * 1.15);
        const headBlockH = headLines.length * headLineH;

        const dividerGap = showDividerLine ? dividerThickness + 34 : 18;
        const badgeGap = showBadge || showCity ? (isCompactH ? 52 : 66) : 0;

        const totalBlockH = badgeGap + headBlockH + dividerGap + subBlockH;
        let cursorY = Math.max(
          (showTopBar ? topBarThickness : 0) + (isCompactH ? 64 : 110),
          H - bottomMargin - totalBlockH
        );

        if (showBadge || showCity) {
          ctx.font = `800 ${isCompactH ? 20 : 24}px Inter, system-ui, sans-serif`;
          const tagLabel = badgeText.trim() || 'DESTAQUE';
          const tagW = showBadge ? ctx.measureText(tagLabel).width + 38 : 0;
          const tagH = isCompactH ? 40 : 48;

          let rowX = textAlign === 'center' ? W / 2 - tagW / 2 : padX;
          if (showBadge) {
            ctx.fillStyle = badgeBgColor;
            ctx.fillRect(rowX, cursorY, tagW, tagH);
            ctx.fillStyle = badgeTextColor;
            ctx.textAlign = 'left';
            ctx.fillText(tagLabel, rowX + 19, cursorY + (isCompactH ? 27 : 32));
            rowX += tagW + 20;
          }

          if (showCity && cityText.trim()) {
            ctx.fillStyle = maskMode === 'light' ? '#B45309' : '#D4AF37';
            ctx.font = `700 ${isCompactH ? 20 : 24}px Inter, system-ui, sans-serif`;
            ctx.textAlign = textAlign === 'center' && !showBadge ? 'center' : 'left';
            ctx.fillText(
              cityText.trim(),
              textAlign === 'center' && !showBadge ? W / 2 : rowX,
              cursorY + (isCompactH ? 27 : 32)
            );
          }

          cursorY += tagH + (isCompactH ? 24 : 34);
        }

        ctx.textAlign = textAlign;
        ctx.fillStyle = headlineColor;
        ctx.font = `800 ${headFontPx}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
        for (const line of headLines) {
          cursorY += headLineH * 0.86;
          ctx.fillText(line, anchorX, cursorY);
          cursorY += headLineH * 0.14;
        }

        if (showDividerLine && dividerThickness > 0) {
          cursorY += 16;
          const lineW = Math.round(((W - padX * 2) * dividerWidthPct) / 100);
          const lineX = textAlign === 'center' ? (W - lineW) / 2 : padX;
          ctx.fillStyle = dividerColor;
          ctx.fillRect(lineX, cursorY, lineW, dividerThickness);
          cursorY += dividerThickness + 20;
        } else {
          cursorY += 18;
        }

        if (subLines.length > 0) {
          ctx.textAlign = textAlign;
          ctx.fillStyle = subtitleColor;
          ctx.font = `500 ${subFontPx}px Inter, system-ui, sans-serif`;
          for (const line of subLines) {
            cursorY += subLineH * 0.85;
            ctx.fillText(line, anchorX, cursorY);
            cursorY += subLineH * 0.15;
          }
        }
      }

      // 7. Footer Bar
      if (showFooterBar) {
        const fy = H - footerH;
        ctx.fillStyle = footerBarColor;
        ctx.fillRect(0, fy, W, footerH);
        ctx.fillStyle = footerAccentColor;
        ctx.fillRect(0, fy, W, 5);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${isCompactH ? 22 : 28}px Inter, system-ui, sans-serif`;
        ctx.fillText(
          footerText || `Leia mais em ${newsPortalSettings.domain}`,
          padX,
          fy + Math.round(footerH * 0.58)
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = footerAccentColor;
        ctx.font = `800 ${isCompactH ? 20 : 24}px Inter, system-ui, sans-serif`;
        ctx.fillText(
          brandPreset === 'fortmidia' ? 'FORTMÍDIA' : 'FORTNEWS',
          W - padX,
          fy + Math.round(footerH * 0.58)
        );
      }

      // 8. Watermark
      if (watermarkEnabled && studioMode !== 'convite') {
        const logoImg = watermarkType === 'logo' ? await loadImg(watermarkLogoUrl) : null;
        if (cancelled) return;

        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0.08, watermarkOpacity / 100));
        const scaleFactor = watermarkScale / 100;

        if (watermarkPos === 'tiled') {
          ctx.translate(W / 2, H / 2);
          ctx.rotate((-24 * Math.PI) / 180);
          ctx.fillStyle = maskMode === 'light' ? '#000000' : '#FFFFFF';
          ctx.font = `800 ${Math.round(42 * scaleFactor)}px Inter, sans-serif`;
          ctx.textAlign = 'center';
          const stamp = watermarkText.trim() || 'FORTMÍDIA';
          for (let y = -H; y <= H; y += 260) {
            for (let x = -W; x <= W; x += 420) {
              ctx.fillText(stamp, x, y);
            }
          }
        } else if (watermarkType === 'logo' && logoImg) {
          const baseSize = Math.round((isCompactH ? 90 : 120) * scaleFactor);
          const ratio = logoImg.width / Math.max(1, logoImg.height);
          const drawW = Math.round(baseSize * Math.min(2.6, Math.max(0.8, ratio)));
          const drawH = baseSize;
          let wx = padX;
          let wy = (showTopBar ? topBarThickness : 0) + 34;

          if (watermarkPos === 'top-right') {
            wx = W - padX - drawW;
          } else if (watermarkPos === 'bottom-left') {
            wy = H - footerH - drawH - 28;
          } else if (watermarkPos === 'bottom-right') {
            wx = W - padX - drawW;
            wy = H - footerH - drawH - 28;
          } else if (watermarkPos === 'center') {
            wx = (W - drawW) / 2;
            wy = (H - drawH) / 2;
          }
          ctx.drawImage(logoImg, wx, wy, drawW, drawH);
        } else {
          const fontPx = Math.round((isCompactH ? 26 : 32) * scaleFactor);
          ctx.font = `800 ${fontPx}px Inter, sans-serif`;
          ctx.fillStyle = maskMode === 'light' ? '#111114' : '#FFFFFF';
          const txt = (watermarkText.trim() || '@grupofortnews').replace(
            /@fortnewsfr_|@fortnews_|@jornalfortnews/gi,
            '@grupofortnews'
          );
          let wx = padX;
          let wy = (showTopBar ? topBarThickness : 0) + 56;
          ctx.textAlign = 'left';

          if (watermarkPos === 'top-right') {
            wx = W - padX;
            ctx.textAlign = 'right';
          } else if (watermarkPos === 'bottom-left') {
            wy = H - footerH - 30;
          } else if (watermarkPos === 'bottom-right') {
            wx = W - padX;
            wy = H - footerH - 30;
            ctx.textAlign = 'right';
          } else if (watermarkPos === 'center') {
            wx = W / 2;
            wy = H / 2;
            ctx.textAlign = 'center';
          }
          ctx.fillText(txt, wx, wy);
        }

        ctx.restore();
      }
    };

    render();
    return () => {
      cancelled = true;
    };
  }, [
    studioMode,
    formatId,
    brandPreset,
    bgImageUrl,
    bgColor,
    maskMode,
    maskCustomColor,
    maskStyle,
    scrimOpacity,
    photoZoom,
    showBadge,
    badgeText,
    badgeBgColor,
    badgeTextColor,
    showCity,
    cityText,
    headlineText,
    headlineSize,
    headlineColor,
    textAlign,
    showSubtitle,
    subtitleText,
    subtitleSize,
    subtitleColor,
    showTopBar,
    topBarColor,
    topBarThickness,
    showDividerLine,
    dividerColor,
    dividerThickness,
    dividerWidthPct,
    showFooterBar,
    footerBarColor,
    footerAccentColor,
    footerText,
    showOuterBorder,
    outerBorderColor,
    outerBorderThickness,
    watermarkEnabled,
    watermarkType,
    watermarkText,
    watermarkLogoUrl,
    watermarkPos,
    watermarkOpacity,
    watermarkScale,
    showPlayIcon,
    videoDurationTag,
    coverEpisodeTag,
    programName,
    programLogoUrl,
    guestName,
    guestRole,
    guestPhotoUrl,
    hostName,
    hostPhotoUrl,
    inviteDate,
    inviteTime,
    inviteChannel,
    guestPhotoScale,
    hostPhotoScale,
    programLogoScale,
    artFrameTemplate,
    showEditorialLogo,
    showPhotoOrangeGradient,
    editorialLogoUrl,
    editorialLogoScale,
    editorialLogoAlign,
    editorialFooterSlogan,
    broadcastTemplate,
    broadcastPersonCount,
    broadcastPhotoStyle,
    broadcastSwapSides,
    broadcastShowRings,
    broadcastShowWaveBars,
    broadcastUseStudioBgPhoto,
    broadcastShowDateTag,
    broadcastShowTopBrandBadge,
    broadcastUseCustomTopBrandLogo,
    broadcastShowFooterSlogan,
    broadcastProgramBadgeStyle,
    broadcastHeadlineLine1,
    broadcastHeadlineLine2,
    broadcastCustomNamesLine,
    broadcastRingsScale,
    broadcastRingsThickness,
    broadcastRingsOpacity,
    broadcastRingsOffsetY,
    broadcastMaskPreset,
    broadcastMaskColor,
    broadcastMaskStyle,
    broadcastMaskOpacity,
    broadcastPortraitFadeOpacity,
    broadcastShowGuestLogo,
    guestLogoUrl,
    broadcastGuestLogoScale,
    broadcastGuestLogoPosition,
    broadcastGuestLogoBg,
    hostPhotoOffsetX,
    hostPhotoOffsetY,
    guestPhotoOffsetX,
    guestPhotoOffsetY,
    broadcastTextPosV,
    broadcastTextAlign,
    broadcastTextOffsetX,
    broadcastTextOffsetY,
    newsPortalSettings.domain,
  ]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spec = ALL_FORMAT_SPECS[formatId];
    const link = document.createElement('a');
    link.download = `fortnews-${studioMode}-${spec.w}x${spec.h}-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleDownloadJpg = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spec = ALL_FORMAT_SPECS[formatId];
    const link = document.createElement('a');
    link.download = `fortnews-portal-${spec.w}x${spec.h}-${Date.now()}.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.92);
    link.click();
  };

  const handleCopySocial = async (kind: 'all' | 'caption' | 'hashtags') => {
    const cleanCaption = stripEmojisClean(socialCaption);
    const cleanTags = normalizeHashtagsString(hashtags);
    const payload =
      kind === 'all'
        ? [cleanCaption, cleanTags].filter(Boolean).join('\n\n')
        : kind === 'caption'
          ? cleanCaption
          : cleanTags;
    const ok = await copyTextSafe(payload);
    if (ok) {
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2400);
    }
  };

  const buildCurrentArtCaptionPayload = () => {
    const isInvite = studioMode === 'convite';
    return {
      platform:
        formatId === 'story_9_16' || formatId === 'reels_9_16' || formatId === 'shorts_9_16'
          ? 'Reels / Stories'
          : formatId === 'youtube_16_9'
            ? 'YouTube'
            : 'Instagram Feed',
      tone: isInvite ? 'Convite Podcast / Entrevista' : 'Jornalístico / Direto',
      brand:
        isInvite || brandPreset === 'podcast'
          ? 'Podcast FortNews'
          : brandPreset === 'fortmidia'
            ? 'Grupo FortMídia'
            : 'Jornal FortNews',
      headline: isInvite ? `${programName} recebe ${guestName}` : headlineText,
      subtitle: isInvite
        ? `${guestName} (${guestRole}) conversa com ${hostName}. ${headlineText}`
        : subtitleText,
      city: isInvite ? 'Regional CIMBAJU' : cityText || 'Regional CIMBAJU',
      category: isInvite ? 'Podcast' : badgeText || 'Notícias',
      details: isInvite
        ? `Data: ${inviteDate} | Horário: ${inviteTime} | Transmissão: ${inviteChannel}`
        : '',
      ctaLink: isInvite ? inviteChannel : newsPortalSettings.domain,
      hashtagCount: 8,
    };
  };

  const handleQuickGenerateEditorialCaption = () => {
    setQuickCaptionError(null);
    const result = buildEditorialSocialCopy(buildCurrentArtCaptionPayload());
    setSocialCaption(result.caption);
    setHashtags(result.hashtags);
  };

  const handleQuickGenerateAiCaption = async () => {
    setQuickCaptionGenerating(true);
    setQuickCaptionError(null);
    try {
      const payload = buildCurrentArtCaptionPayload();
      const res = await aiApi.generateSocialCaption(payload);
      if (!res.ok || !res.data?.caption) {
        setQuickCaptionError(
          res.error ||
            'Não foi possível gerar com IA. Use o botão "Modelo Rápido" ou abra o Gerador Completo.'
        );
        return;
      }
      setSocialCaption(stripEmojisClean(res.data.caption));
      setHashtags(
        normalizeHashtagsString(
          res.data.hashtagList?.length ? res.data.hashtagList : res.data.hashtags || '',
          payload.hashtagCount
        )
      );
    } catch {
      setQuickCaptionError('Erro de conexão com a IA. Use o botão "Modelo Rápido".');
    } finally {
      setQuickCaptionGenerating(false);
    }
  };

  const readFileAsUrl = (
    e: React.ChangeEvent<HTMLInputElement>,
    cb: (url: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') cb(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
            Estúdio de Marketing · Artes, Capas, Convites & Legendas
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Crie artes de feed, capas de Reels/Shorts/YouTube, convites de Podcast e gere legendas e hashtags (#) para redes sociais sempre sem emojis.
          </p>
        </div>

        {studioMode === 'legendas' ? (
          <button
            type="button"
            onClick={() => handleCopySocial('all')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
          >
            {copiedType === 'all' ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedType === 'all' ? 'Legenda + # Copiadas!' : 'Copiar Legenda + #'}
          </button>
        ) : (
          studioMode !== 'molduras' && studioMode !== 'instagram' && (
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Baixar Arte PNG ({ALL_FORMAT_SPECS[formatId].w}×{ALL_FORMAT_SPECS[formatId].h})
            </button>
          )
        )}
      </div>

      {/* 5 STUDIO MODE TABS */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-white/10 bg-[#121215] p-1.5">
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('artes')}
          className={`flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'artes' ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Newspaper className="h-4 w-4" />
          Artes Feed & Portal
        </button>
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('molduras')}
          className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'molduras' ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Video className="h-4 w-4" />
          Molduras de Vídeo
        </button>
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('capas')}
          className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'capas' ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Film className="h-4 w-4" />
          Capas Reels & YouTube
        </button>
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('convite')}
          className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'convite' ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Mic2 className="h-4 w-4" />
          Convites Podcast & IA
        </button>
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('legendas')}
          className={`flex-1 min-w-[155px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'legendas' ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Hash className="h-4 w-4" />
          Legendas & # (Redes)
        </button>
        <button
          type="button"
          onClick={() => handleSwitchStudioMode('instagram')}
          className={`flex-1 min-w-[175px] inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
            studioMode === 'instagram'
              ? 'bg-gradient-to-r from-[#ee2a7b] to-[#fa6607] text-white'
              : 'text-pink-300 hover:text-white hover:bg-pink-500/10'
          }`}
        >
          <Instagram className="h-4 w-4" />
          Instagram Direto (Feed/Stories)
        </button>
      </div>

      {/* Destaque Fixo em Todas as Abas: Importar Matéria do Portal FortNews */}
      <div className="rounded-2xl border-2 border-[#fa6607]/60 bg-gradient-to-r from-[#fa6607]/15 via-[#151519] to-[#121215] p-4 sm:p-5 shadow-lg shadow-black/30 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fa6607] text-white shadow-md shadow-[#fa6607]/25">
              <Newspaper className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-sm sm:text-base font-extrabold text-white tracking-tight">
                Importar Matéria do Portal FortNews (Nº Interno ou Busca)
              </h2>
              <p className="text-xs text-zinc-300">
                Digite o nº interno (ex: 3 ou FN-0003), manchete ou cidade — preenche automaticamente esta aba (Artes, Molduras de Vídeo, Capas, Convites ou Legendas).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-semibold text-zinc-200 tabular-nums">
              {pautas.length} matéria{pautas.length === 1 ? '' : 's'} no Portal
            </span>
          </div>
        </div>

        <PautaSearchPicker
          size="lg"
          pautas={pautas}
          selectedPautaId={selectedPautaId}
          onSelect={(id) => {
            if (!id) {
              setSelectedPautaId('');
            } else {
              applyArticleToArt(id);
            }
          }}
          placeholder="Buscar matéria do Portal por nº interno (ex: 3, FN-0003), título ou cidade..."
          ariaLabel="Importar matéria do Portal FortNews por número interno, título ou cidade"
        />
      </div>

      {/* Guia de Tamanho e Formato Indicado — Portal FortNews */}
      <div className="rounded-xl border border-[#fa6607]/30 bg-[#121215] px-4 py-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-white">
              Tamanho e Formato Indicado para o Portal FortNews
            </div>
            <p className="text-[11px] text-zinc-400">
              Matérias do Portal: <strong className="text-zinc-100 font-mono tabular-nums">1280×720 px</strong> (16:9 horizontal · JPG ou PNG) · Link/WhatsApp: <strong className="text-zinc-100 font-mono tabular-nums">1200×630 px</strong> · Feed Redes: <strong className="text-zinc-100 font-mono tabular-nums">1080×1350 px</strong> (4:5) · Vídeos: <strong className="text-zinc-100 font-mono tabular-nums">1080×1920 px</strong> (9:16 · MP4).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStudioMode('artes');
                setFormatId('portal_fortnews_16_9');
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                studioMode === 'artes' && formatId === 'portal_fortnews_16_9'
                  ? 'border-[#fa6607] bg-[#fa6607] text-white'
                  : 'border-[#fa6607]/45 bg-[#fa6607]/12 text-white hover:bg-[#fa6607]/25'
              }`}
            >
              Portal 16:9 (1280×720)
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode('artes');
                setFormatId('portal_16_9');
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                studioMode === 'artes' && formatId === 'portal_16_9'
                  ? 'border-[#fa6607] bg-[#fa6607] text-white'
                  : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-white/30 hover:text-white'
              }`}
            >
              Link OG (1200×630)
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode('artes');
                setFormatId('feed_4_5');
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                studioMode === 'artes' && formatId === 'feed_4_5'
                  ? 'border-[#fa6607] bg-[#fa6607] text-white'
                  : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-white/30 hover:text-white'
              }`}
            >
              Feed 4:5 (1080×1350)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStudioMode('molduras')}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                studioMode === 'molduras'
                  ? 'border-[#fa6607] bg-[#fa6607] text-white'
                  : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-white/30 hover:text-white'
              }`}
            >
              Vídeo MP4 (1080×1920)
            </button>
          </div>
        </div>
      </div>

      {studioMode === 'molduras' ? (
        <FortNewsVideoFrameStudio
          externalPautaId={selectedPautaId}
          onSelectExternalPauta={(id) => {
            if (!id) {
              setSelectedPautaId('');
            } else {
              applyArticleToArt(id);
            }
          }}
        />
      ) : studioMode === 'legendas' ? (
        <SocialCaptionStudio
          pautas={pautas}
          selectedPautaId={selectedPautaId}
          onSelectPauta={(id) => {
            if (!id) {
              setSelectedPautaId('');
            } else {
              applyArticleToArt(id);
            }
          }}
          socialCaption={socialCaption}
          setSocialCaption={setSocialCaption}
          hashtags={hashtags}
          setHashtags={setHashtags}
          defaultPortalDomain={newsPortalSettings.domain}
          autoSyncTick={captionSyncTick}
          currentArtContext={{
            mode: lastVisualMode,
            headline: headlineText,
            subtitle: subtitleText,
            city: cityText,
            badge: badgeText,
            ctaLink: footerText || newsPortalSettings.domain,
            programName,
            guestName,
            guestRole,
            hostName,
            inviteDate,
            inviteTime,
            inviteChannel,
          }}
        />
      ) : studioMode === 'instagram' ? (
        <InstagramDirectPublishPanel
          initialImageDataUrl={igDraftImageUrl}
          initialTarget={igDraftTarget}
          initialCaption={
            socialCaption.trim() ||
            [headlineText.trim(), subtitleText.trim()].filter(Boolean).join('\n\n')
          }
          initialHashtags={hashtags}
          onBackToStudio={() => handleSwitchStudioMode(lastVisualMode)}
        />
      ) : (
      <>
      {/* Saved Presets Bar (Super Admin Save + Lock) & Format/Importer */}
      <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-4">
        <div className="flex flex-col gap-3 border-b border-white/10 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              {marketingPresetsLocked ? (
                <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
              ) : (
                <Unlock className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Padrões Visuais Salvos (Presets da Empresa)
            </div>
            <p className="text-[11px] text-zinc-400">
              {presetLockedForOperator
                ? 'Presets travados pelo Super Admin. Você pode selecionar um preset e editar os textos/fotos do post, mas não alterar os padrões salvos.'
                : 'Super Admin: ajuste cores, linhas, marca d’água e tamanhos das fotos e clique em Salvar Preset. Trave para impedir alterações por outros perfis.'}
            </p>
          </div>

          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSavePreset(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6600] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#FF5500] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Preset
              </button>
              <button
                type="button"
                onClick={() => setShowNewPresetInput((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Preset
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !marketingPresetsLocked;
                  setMarketingPresetsLocked(next);
                  flashPresetNotice(
                    next
                      ? 'Presets travados pelo Super Admin! Ninguém mais pode alterá-los.'
                      : 'Presets destravados pelo Super Admin.'
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  marketingPresetsLocked
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#D4AF37]'
                    : 'border-white/15 text-zinc-300 hover:bg-white/5'
                }`}
              >
                {marketingPresetsLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                {marketingPresetsLocked ? 'Travado (Só Super Admin)' : 'Travar Presets'}
              </button>
            </div>
          )}
        </div>

        {isSuperAdmin && showNewPresetInput && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] p-2.5">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="Nome do novo preset (ex: Convite Podcast Padrão 2026)"
              className="flex-1 min-w-[220px] rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => handleSavePreset(true)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Salvar Novo Preset
            </button>
          </div>
        )}

        {presetNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{presetNotice}</span>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-12 items-end">
          <div className={studioMode === 'convite' ? 'md:col-span-5' : 'md:col-span-8'}>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Selecionar Preset Oficial
            </label>
            <div className="flex flex-wrap gap-1.5">
              {marketingPresets.map((preset) => {
                const isActive = selectedPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      isActive
                        ? 'text-white border-transparent'
                        : 'border-white/10 text-zinc-300 hover:bg-white/5'
                    }`}
                    style={isActive ? { backgroundColor: preset.accentColor || '#FF6600' } : undefined}
                  >
                    <button
                      type="button"
                      onClick={() => applySavedPreset(preset)}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {(marketingPresetsLocked || preset.lockedBySuperAdmin) && (
                        <Lock className="h-3 w-3 opacity-85" />
                      )}
                      <span>{preset.name}</span>
                    </button>
                    {isSuperAdmin && marketingPresets.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remover preset ${preset.name}`}
                        onClick={() => {
                          deleteMarketingPreset(preset.id);
                          flashPresetNotice(`Preset "${preset.name}" excluído.`);
                        }}
                        className="ml-1 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className={studioMode === 'convite' ? 'md:col-span-3' : 'md:col-span-4'}>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Formato / Dimensão
            </label>
            <select
              value={formatId}
              onChange={(e) => setFormatId(e.target.value as FormatId)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            >
              {MODE_FORMATS[studioMode].map((id) => (
                <option key={id} value={id}>
                  {ALL_FORMAT_SPECS[id].label}
                </option>
              ))}
            </select>
          </div>

          {studioMode === 'convite' && (
            <div className="md:col-span-4">
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 mb-1.5">
                <Mic2 className="h-3.5 w-3.5 text-[#FF6600]" />
                Selecionar Programa Oficial (Grade 16h–20h)
              </label>
              <select
                value={selectedPodcastId}
                onChange={(e) => applyPodcastShow(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {podcastShows.map((show) => (
                  <option key={show.id} value={show.id}>
                    {show.title} ({show.daySlot})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Main Editor + Sticky / Floating Canvas Preview */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121215] overflow-hidden">
          <div className="flex border-b border-white/10 bg-[#0D0D10] p-1.5 gap-1">
            <button
              type="button"
              onClick={() => setEditorTab('textos')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium cursor-pointer ${
                editorTab === 'textos' ? 'bg-[#FF6600] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              {studioMode === 'convite' ? 'Convidado, Host & IA' : 'Textos, Máscara & Fundo'}
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('linhas')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium cursor-pointer ${
                editorTab === 'linhas' ? 'bg-[#FF6600] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Linhas & Rodapé
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('marca')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium cursor-pointer ${
                editorTab === 'marca' ? 'bg-[#FF6600] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Marca d&apos;Água & Copy
            </button>
          </div>

          <div className="p-5 space-y-4">
            {editorTab === 'textos' && (
              <>
                {/* ARTES MODE TEMPLATE SELECTOR (3 MODES) */}
                {studioMode === 'artes' && (
                  <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-zinc-200">
                        Estilo / Moldura da Arte Estática
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {ALL_FORMAT_SPECS[formatId].w}×{ALL_FORMAT_SPECS[formatId].h}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setArtFrameTemplate('fortnews_editorial')}
                        className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                          artFrameTemplate === 'fortnews_editorial'
                            ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                            : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-[11px] font-bold">Notícia FortNews</div>
                        <p className="mt-0.5 text-[10px] text-zinc-400">
                          Foto topo, degradê, card branco e rodapé diagonal.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setArtFrameTemplate('broadcast');
                          if (broadcastTemplate === 'classic_cover') {
                            setBroadcastTemplate('duo_center');
                          }
                        }}
                        className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                          artFrameTemplate === 'broadcast'
                            ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                            : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-[11px] font-bold">Broadcast Podcast</div>
                        <p className="mt-0.5 text-[10px] text-zinc-400">
                          Padrão escuro com ondas sonoras, arcos e retratos.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setArtFrameTemplate('classic')}
                        className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                          artFrameTemplate === 'classic'
                            ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                            : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-[11px] font-bold">Padrão Clássico</div>
                        <p className="mt-0.5 text-[10px] text-zinc-400">
                          Foto em tela cheia com máscara de contraste.
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* CAPAS VIDEO UPLOAD & FRAME CAPTURE */}
                {studioMode === 'capas' && (
                  <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A0A0A] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#D4AF37]">
                        <Video className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                        Capturar Frame de Vídeo (Opcional · MP4 / MOV / WebM até 2 GB)
                      </div>
                      {uploadedVideoDuration && (
                        <span className="rounded bg-[#fa6607]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#fa6607]">
                          {uploadedVideoDuration}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {uploadedVideoUrl ? 'Trocar Vídeo' : 'Subir Vídeo para Capturar Frame'}
                        <input
                          type="file"
                          accept="video/*"
                          className="hidden"
                          onChange={handleVideoFileUpload}
                        />
                      </label>

                      {uploadedVideoUrl && (
                        <>
                          <button
                            type="button"
                            onClick={handleCaptureVideoFrame}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                          >
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            Capturar Frame no Fundo
                          </button>
                          <button
                            type="button"
                            onClick={handleClearUploadedVideo}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1.5 text-[11px] text-zinc-400 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remover
                          </button>
                        </>
                      )}

                      <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showPlayIcon}
                          onChange={(e) => setShowPlayIcon(e.target.checked)}
                          className="accent-[#fa6607]"
                        />
                        Botão Play na Capa
                      </label>
                    </div>
                  </div>
                )}

                {/* PADRÃO BROADCAST FORTNEWS (16:9 YOUTUBE & 9:16 SHORTS/REELS + CONVITES PODCAST) */}
                {(studioMode === 'capas' ||
                  studioMode === 'convite' ||
                  (studioMode === 'artes' && artFrameTemplate === 'broadcast')) && (
                  <div className="space-y-4">
                    {/* 4 Modelos Visuais dos Anexos + Proporção 16:9 / 9:16 */}
                    <div className="rounded-lg border border-[#fa6607]/40 bg-[#0A0A0A] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-white">
                          Padrão Oficial FortNews Broadcast (Modelos das Capas)
                        </span>
                        <div className="inline-flex rounded-lg border border-white/15 bg-[#121215] p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() =>
                              setFormatId(
                                studioMode === 'artes' ? 'portal_fortnews_16_9' : 'youtube_16_9'
                              )
                            }
                            className={`rounded px-2.5 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                              ALL_FORMAT_SPECS[formatId].w > ALL_FORMAT_SPECS[formatId].h
                                ? 'bg-[#fa6607] text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            16:9 YouTube
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormatId(
                                studioMode === 'artes' ? 'story_9_16' : 'shorts_9_16'
                              )
                            }
                            className={`rounded px-2.5 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                              ALL_FORMAT_SPECS[formatId].h > ALL_FORMAT_SPECS[formatId].w &&
                              formatId !== 'feed_4_5'
                                ? 'bg-[#fa6607] text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            9:16 Shorts / Reels
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => applyBroadcastQuickTemplate('proposito_dupla')}
                          className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                            broadcastTemplate === 'duo_center' &&
                            broadcastProgramBadgeStyle === 'gold_title'
                              ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                              : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-[11px] font-bold">Dupla + Título Dourado</div>
                          <p className="mt-0.5 text-[10px] text-zinc-400">
                            Estilo Propósito em Ação (arcos + dupla centralizada)
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => applyBroadcastQuickTemplate('estou_na_vez')}
                          className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                            broadcastTemplate === 'duo_center' &&
                            broadcastProgramBadgeStyle === 'white_pill'
                              ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                              : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-[11px] font-bold">Dupla + Selo Programa</div>
                          <p className="mt-0.5 text-[10px] text-zinc-400">
                            Estilo Estou na Vez (logo no centro + barras de áudio)
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => applyBroadcastQuickTemplate('entrevista_solo')}
                          className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                            broadcastTemplate === 'solo_right'
                              ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                              : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-[11px] font-bold">Solo Entrevistado</div>
                          <p className="mt-0.5 text-[10px] text-zinc-400">
                            Estilo Conversas que Importam (1 foto à direita + texto à esq.)
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => applyBroadcastQuickTemplate('politica_dupla')}
                          className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                            broadcastTemplate === 'duo_split_right'
                              ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                              : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-[11px] font-bold">Dupla + Chamada Direita</div>
                          <p className="mt-0.5 text-[10px] text-zinc-400">
                            Estilo Política &amp; História (ondas horizontais + título lateral)
                          </p>
                        </button>

                        {studioMode !== 'artes' && (
                          <button
                            type="button"
                            onClick={() => applyBroadcastQuickTemplate('classic_cover')}
                            className={`rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                              broadcastTemplate === 'classic_cover'
                                ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                                : 'border-white/10 bg-[#121215] text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[11px] font-bold">Clássico Foto Cheia</div>
                            <p className="mt-0.5 text-[10px] text-zinc-400">
                              Foto única de fundo com máscara escura ou medalhões
                            </p>
                          </button>
                        )}
                      </div>
                    </div>

                    {broadcastTemplate !== 'classic_cover' && (
                      <>
                        {/* Composição de Pessoas & Recorte */}
                        <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex rounded-lg border border-white/15 bg-[#121215] p-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => setBroadcastPersonCount(2)}
                                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold cursor-pointer ${
                                  broadcastPersonCount === 2
                                    ? 'bg-[#fa6607] text-white'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                <Users className="h-3 w-3" />
                                2 Pessoas (Dupla)
                              </button>
                              <button
                                type="button"
                                onClick={() => setBroadcastPersonCount(1)}
                                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold cursor-pointer ${
                                  broadcastPersonCount === 1
                                    ? 'bg-[#fa6607] text-white'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                <User className="h-3 w-3" />
                                1 Pessoa (Solo)
                              </button>
                            </div>

                            <div className="inline-flex rounded-lg border border-white/15 bg-[#121215] p-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => setBroadcastPhotoStyle('cutout')}
                                className={`rounded px-2 py-1 font-semibold cursor-pointer ${
                                  broadcastPhotoStyle === 'cutout'
                                    ? 'bg-[#fa6607] text-white'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                Recorte Estúdio (PNG)
                              </button>
                              <button
                                type="button"
                                onClick={() => setBroadcastPhotoStyle('circle')}
                                className={`rounded px-2 py-1 font-semibold cursor-pointer ${
                                  broadcastPhotoStyle === 'circle'
                                    ? 'bg-[#fa6607] text-white'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                Medalhão Circular
                              </button>
                            </div>

                            {broadcastPersonCount === 2 && (
                              <button
                                type="button"
                                onClick={() => setBroadcastSwapSides((v) => !v)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                                  broadcastSwapSides
                                    ? 'border-[#fa6607] bg-[#fa6607]/15 text-[#fa6607]'
                                    : 'border-white/15 text-zinc-300 hover:text-white'
                                }`}
                              >
                                <ArrowLeftRight className="h-3 w-3" />
                                Inverter Lados
                              </button>
                            )}
                          </div>

                          <div
                            className={`grid gap-3 ${
                              broadcastPersonCount === 2 ? 'sm:grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {broadcastPersonCount === 2 && (
                              <div className="rounded-lg border border-white/10 bg-[#121215] p-3 space-y-2">
                                <div className="text-[11px] font-bold text-[#D4AF37]">
                                  Pessoa 1 · Apresentador(a)
                                </div>
                                <input
                                  type="text"
                                  value={hostName}
                                  onChange={(e) => setHostName(e.target.value)}
                                  placeholder="Nome do Apresentador"
                                  className="w-full rounded border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                                />
                                <ImageUploadDropzone
                                  variant="compact"
                                  accentColor="gold"
                                  label="Enviar Foto (PNG ou Retrato)"
                                  helperText="ou arraste e solte aqui"
                                  onChange={(e) => readFileAsUrl(e, setHostPhotoUrl)}
                                />
                                <div className="space-y-1 pt-1 text-[10px] text-zinc-400">
                                  <div className="flex justify-between">
                                    <span>Zoom Foto 1</span>
                                    <span className="font-mono text-[#D4AF37]">
                                      {hostPhotoScale}%
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    aria-label="Zoom da foto 1"
                                    min={60}
                                    max={175}
                                    step={5}
                                    value={hostPhotoScale}
                                    onChange={(e) => setHostPhotoScale(Number(e.target.value))}
                                    className="w-full accent-[#D4AF37] cursor-pointer"
                                  />
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <span>Pos. X ({hostPhotoOffsetX})</span>
                                      <input
                                        type="range"
                                        min={-100}
                                        max={100}
                                        step={5}
                                        value={hostPhotoOffsetX}
                                        onChange={(e) =>
                                          setHostPhotoOffsetX(Number(e.target.value))
                                        }
                                        className="w-full accent-[#D4AF37] cursor-pointer"
                                      />
                                    </div>
                                    <div>
                                      <span>Pos. Y ({hostPhotoOffsetY})</span>
                                      <input
                                        type="range"
                                        min={-100}
                                        max={100}
                                        step={5}
                                        value={hostPhotoOffsetY}
                                        onChange={(e) =>
                                          setHostPhotoOffsetY(Number(e.target.value))
                                        }
                                        className="w-full accent-[#D4AF37] cursor-pointer"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div className="rounded-lg border border-white/10 bg-[#121215] p-3 space-y-2">
                              <div className="text-[11px] font-bold text-[#fa6607]">
                                {broadcastPersonCount === 1
                                  ? 'Pessoa em Destaque (Convidado / Apresentador)'
                                  : 'Pessoa 2 · Convidado(a)'}
                              </div>
                              <input
                                type="text"
                                value={guestName}
                                onChange={(e) => setGuestName(e.target.value)}
                                placeholder="Nome do Convidado"
                                className="w-full rounded border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                              />
                              <input
                                type="text"
                                value={guestRole}
                                onChange={(e) => setGuestRole(e.target.value)}
                                placeholder="Cargo / Cidade (ex: EMPREENDEDOR · FRANCO DA ROCHA)"
                                className="w-full rounded border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-zinc-300"
                              />
                              <ImageUploadDropzone
                                variant="compact"
                                accentColor="orange"
                                label="Enviar Foto (PNG ou Retrato)"
                                helperText="ou arraste e solte aqui"
                                onChange={(e) => readFileAsUrl(e, setGuestPhotoUrl)}
                              />
                              <div className="space-y-1 pt-1 text-[10px] text-zinc-400">
                                <div className="flex justify-between">
                                  <span>Zoom Foto</span>
                                  <span className="font-mono text-[#fa6607]">
                                    {guestPhotoScale}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  aria-label="Zoom da foto 2"
                                  min={60}
                                  max={175}
                                  step={5}
                                  value={guestPhotoScale}
                                  onChange={(e) => setGuestPhotoScale(Number(e.target.value))}
                                  className="w-full accent-[#fa6607] cursor-pointer"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <span>Pos. X ({guestPhotoOffsetX})</span>
                                    <input
                                      type="range"
                                      min={-100}
                                      max={100}
                                      step={5}
                                      value={guestPhotoOffsetX}
                                      onChange={(e) =>
                                        setGuestPhotoOffsetX(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                  <div>
                                    <span>Pos. Y ({guestPhotoOffsetY})</span>
                                    <input
                                      type="range"
                                      min={-100}
                                      max={100}
                                      step={5}
                                      value={guestPhotoOffsetY}
                                      onChange={(e) =>
                                        setGuestPhotoOffsetY(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Textos Dois Tons (Branco + Laranja) & Logo do Programa */}
                        <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-3">
                          <div className="text-[11px] font-bold text-white">
                            Manchete em Dois Tons &amp; Identidade do Programa
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">
                                Chamada Linha 1 (Branco)
                              </label>
                              <input
                                type="text"
                                value={broadcastHeadlineLine1}
                                onChange={(e) => setBroadcastHeadlineLine1(e.target.value)}
                                placeholder="Ex: O ANO AINDA / POLÍTICAS"
                                className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs font-semibold text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#fa6607] mb-1">
                                Chamada Linha 2 (Laranja Destaque)
                              </label>
                              <input
                                type="text"
                                value={broadcastHeadlineLine2}
                                onChange={(e) => setBroadcastHeadlineLine2(e.target.value)}
                                placeholder="Ex: NÃO ACABOU! / E HISTÓRIA"
                                className="w-full rounded border border-[#fa6607]/40 bg-[#121215] px-2.5 py-1.5 text-xs font-semibold text-[#fa6607]"
                              />
                            </div>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">
                                Nomes na Capa (opcional — deixe vazio para usar automático)
                              </label>
                              <input
                                type="text"
                                value={broadcastCustomNamesLine}
                                onChange={(e) => setBroadcastCustomNamesLine(e.target.value)}
                                placeholder={`${hostName} e ${guestName}`}
                                className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">
                                Nome do Programa
                              </label>
                              <input
                                type="text"
                                value={programName}
                                onChange={(e) => setProgramName(e.target.value)}
                                placeholder="Ex: Propósito em Ação / FortNews Podcast"
                                className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                              />
                            </div>
                          </div>

                          {/* Ajuste de Posição & Alinhamento dos Textos (para não sobrepor a foto) */}
                          <div className="rounded-lg border border-[#fa6607]/35 bg-[#121215] p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#fa6607]">
                                Posição &amp; Alinhamento dos Textos (Evitar Sobrepor Foto)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setBroadcastTextPosV('auto');
                                  setBroadcastTextAlign('auto');
                                  setBroadcastTextOffsetX(0);
                                  setBroadcastTextOffsetY(0);
                                  setHeadlineSize(56);
                                }}
                                className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                              >
                                Resetar Posição
                              </button>
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <div>
                                <span className="block text-[10px] text-zinc-400 mb-1">
                                  Posição Vertical do Bloco de Texto
                                </span>
                                <div className="grid grid-cols-4 gap-1 rounded-md border border-white/10 bg-[#0A0A0A] p-0.5 text-[10px]">
                                  {(
                                    [
                                      { id: 'auto', label: 'Padrão' },
                                      { id: 'top', label: 'Superior' },
                                      { id: 'center', label: 'Centro' },
                                      { id: 'bottom', label: 'Inferior' },
                                    ] as const
                                  ).map((pos) => (
                                    <button
                                      key={pos.id}
                                      type="button"
                                      onClick={() => setBroadcastTextPosV(pos.id)}
                                      className={`rounded px-1.5 py-1 font-semibold cursor-pointer transition-colors ${
                                        broadcastTextPosV === pos.id
                                          ? 'bg-[#fa6607] text-white'
                                          : 'text-zinc-400 hover:text-white'
                                      }`}
                                    >
                                      {pos.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <span className="block text-[10px] text-zinc-400 mb-1">
                                  Alinhamento Horizontal
                                </span>
                                <div className="grid grid-cols-4 gap-1 rounded-md border border-white/10 bg-[#0A0A0A] p-0.5 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => setBroadcastTextAlign('auto')}
                                    className={`rounded px-1.5 py-1 font-semibold cursor-pointer ${
                                      broadcastTextAlign === 'auto'
                                        ? 'bg-[#fa6607] text-white'
                                        : 'text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    Auto
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBroadcastTextAlign('left')}
                                    className={`inline-flex items-center justify-center gap-0.5 rounded px-1.5 py-1 font-semibold cursor-pointer ${
                                      broadcastTextAlign === 'left'
                                        ? 'bg-[#fa6607] text-white'
                                        : 'text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    <AlignLeft className="h-3 w-3" />
                                    Esq
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBroadcastTextAlign('center')}
                                    className={`inline-flex items-center justify-center gap-0.5 rounded px-1.5 py-1 font-semibold cursor-pointer ${
                                      broadcastTextAlign === 'center'
                                        ? 'bg-[#fa6607] text-white'
                                        : 'text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    <AlignCenter className="h-3 w-3" />
                                    Centro
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBroadcastTextAlign('right')}
                                    className={`inline-flex items-center justify-center gap-0.5 rounded px-1.5 py-1 font-semibold cursor-pointer ${
                                      broadcastTextAlign === 'right'
                                        ? 'bg-[#fa6607] text-white'
                                        : 'text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    <AlignRight className="h-3 w-3" />
                                    Dir
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3 text-[10px] text-zinc-300">
                              <div>
                                <div className="flex justify-between mb-1">
                                  <span>Tamanho Manchete</span>
                                  <span className="font-mono text-[#fa6607]">{headlineSize}px</span>
                                </div>
                                <input
                                  type="range"
                                  aria-label="Tamanho da manchete broadcast"
                                  min={28}
                                  max={90}
                                  step={2}
                                  value={headlineSize}
                                  onChange={(e) => setHeadlineSize(Number(e.target.value))}
                                  className="w-full accent-[#fa6607] cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between mb-1">
                                  <span>Deslocar Vertical (Y)</span>
                                  <span className="font-mono text-zinc-200">
                                    {broadcastTextOffsetY > 0
                                      ? `+${broadcastTextOffsetY}`
                                      : broadcastTextOffsetY}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  aria-label="Deslocamento vertical dos textos"
                                  min={-100}
                                  max={100}
                                  step={5}
                                  value={broadcastTextOffsetY}
                                  onChange={(e) => setBroadcastTextOffsetY(Number(e.target.value))}
                                  className="w-full accent-[#fa6607] cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between mb-1">
                                  <span>Deslocar Horizontal (X)</span>
                                  <span className="font-mono text-zinc-200">
                                    {broadcastTextOffsetX > 0
                                      ? `+${broadcastTextOffsetX}`
                                      : broadcastTextOffsetX}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  aria-label="Deslocamento horizontal dos textos"
                                  min={-100}
                                  max={100}
                                  step={5}
                                  value={broadcastTextOffsetX}
                                  onChange={(e) => setBroadcastTextOffsetX(Number(e.target.value))}
                                  className="w-full accent-[#fa6607] cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Estilo do Logo do Programa + Upload */}
                          <div className="space-y-2 border-t border-white/10 pt-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-semibold text-zinc-300">
                                Logo / Título do Programa no Centro:
                              </span>
                              <div className="inline-flex rounded border border-white/15 bg-[#121215] p-0.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => setBroadcastProgramBadgeStyle('gold_title')}
                                  className={`rounded px-2 py-0.5 cursor-pointer ${
                                    broadcastProgramBadgeStyle === 'gold_title'
                                      ? 'bg-[#D4AF37] text-black font-bold'
                                      : 'text-zinc-400'
                                  }`}
                                >
                                  Título Dourado
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBroadcastProgramBadgeStyle('white_pill')}
                                  className={`rounded px-2 py-0.5 cursor-pointer ${
                                    broadcastProgramBadgeStyle === 'white_pill'
                                      ? 'bg-white text-black font-bold'
                                      : 'text-zinc-400'
                                  }`}
                                >
                                  Selo Branco (Logo)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBroadcastProgramBadgeStyle('none')}
                                  className={`rounded px-2 py-0.5 cursor-pointer ${
                                    broadcastProgramBadgeStyle === 'none'
                                      ? 'bg-[#fa6607] text-white'
                                      : 'text-zinc-400'
                                  }`}
                                >
                                  Oculto
                                </button>
                              </div>
                            </div>

                            {broadcastProgramBadgeStyle === 'white_pill' && (
                              <div className="space-y-2">
                                <ImageUploadDropzone
                                  variant="compact"
                                  label="Enviar Logo do Programa (ex: Estou na Vez)"
                                  helperText="ou arraste e solte aqui"
                                  onChange={(e) => readFileAsUrl(e, setProgramLogoUrl)}
                                />
                                <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                  <span>Escala ({programLogoScale}%)</span>
                                  <input
                                    type="range"
                                    min={60}
                                    max={165}
                                    step={5}
                                    value={programLogoScale}
                                    onChange={(e) =>
                                      setProgramLogoScale(Number(e.target.value))
                                    }
                                    className="flex-1 accent-[#fa6607] cursor-pointer"
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Data, Horário, Transmissão + Elementos Gráficos */}
                          <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastShowDateTag}
                                  onChange={(e) => setBroadcastShowDateTag(e.target.checked)}
                                  className="accent-[#fa6607]"
                                />
                                Exibir Data, Horário &amp; Canal (desmarque para Thumb YouTube atemporal)
                              </label>
                            </div>

                            {broadcastShowDateTag && (
                              <div className="grid gap-2 sm:grid-cols-3">
                                <input
                                  type="text"
                                  value={inviteDate}
                                  onChange={(e) => setInviteDate(e.target.value)}
                                  placeholder="Ex: SEG. 07/12"
                                  className="rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                                />
                                <input
                                  type="text"
                                  value={inviteTime}
                                  onChange={(e) => setInviteTime(e.target.value)}
                                  placeholder="Ex: ÀS 19:00"
                                  className="rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                                />
                                <input
                                  type="text"
                                  value={inviteChannel}
                                  onChange={(e) => setInviteChannel(e.target.value)}
                                  placeholder="Ex: LIVE NO YOUTUBE"
                                  className="rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-[11px] text-zinc-300">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastShowRings}
                                  onChange={(e) => setBroadcastShowRings(e.target.checked)}
                                  className="accent-[#fa6607]"
                                />
                                Arcos / Ondas Circulares
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastShowWaveBars}
                                  onChange={(e) => setBroadcastShowWaveBars(e.target.checked)}
                                  className="accent-[#fa6607]"
                                />
                                Equalizador Horizontal
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastUseStudioBgPhoto}
                                  onChange={(e) =>
                                    setBroadcastUseStudioBgPhoto(e.target.checked)
                                  }
                                  className="accent-[#fa6607]"
                                />
                                Foto de Estúdio no Fundo
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastShowTopBrandBadge}
                                  onChange={(e) =>
                                    setBroadcastShowTopBrandBadge(e.target.checked)
                                  }
                                  className="accent-[#fa6607]"
                                />
                                Selo FortNews Topo
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={broadcastShowFooterSlogan}
                                  onChange={(e) =>
                                    setBroadcastShowFooterSlogan(e.target.checked)
                                  }
                                  className="accent-[#fa6607]"
                                />
                                Slogan Rodapé
                              </label>
                            </div>

                            {/* Controle Fino dos Anéis / Arcos Broadcast */}
                            {broadcastShowRings && (
                              <div className="rounded-lg border border-[#fa6607]/30 bg-[#121215] p-3 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#fa6607]">
                                    Personalização dos Anéis / Arcos Broadcast
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBroadcastRingsScale(100);
                                      setBroadcastRingsThickness(100);
                                      setBroadcastRingsOpacity(90);
                                      setBroadcastRingsOffsetY(0);
                                    }}
                                    className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                                  >
                                    Resetar Anéis
                                  </button>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2 text-[10px] text-zinc-300">
                                  <div>
                                    <div className="flex justify-between mb-1">
                                      <span>Tamanho dos Anéis</span>
                                      <span className="font-mono text-[#fa6607]">
                                        {broadcastRingsScale}%
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      aria-label="Tamanho dos anéis broadcast"
                                      min={50}
                                      max={180}
                                      step={5}
                                      value={broadcastRingsScale}
                                      onChange={(e) =>
                                        setBroadcastRingsScale(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                  <div>
                                    <div className="flex justify-between mb-1">
                                      <span>Espessura das Linhas</span>
                                      <span className="font-mono text-[#fa6607]">
                                        {broadcastRingsThickness}%
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      aria-label="Espessura dos anéis broadcast"
                                      min={50}
                                      max={180}
                                      step={5}
                                      value={broadcastRingsThickness}
                                      onChange={(e) =>
                                        setBroadcastRingsThickness(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                  <div>
                                    <div className="flex justify-between mb-1">
                                      <span>Opacidade dos Anéis</span>
                                      <span className="font-mono text-zinc-200">
                                        {broadcastRingsOpacity}%
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      aria-label="Opacidade dos anéis broadcast"
                                      min={15}
                                      max={100}
                                      step={5}
                                      value={broadcastRingsOpacity}
                                      onChange={(e) =>
                                        setBroadcastRingsOpacity(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                  <div>
                                    <div className="flex justify-between mb-1">
                                      <span>Posição Vertical (Y)</span>
                                      <span className="font-mono text-zinc-200">
                                        {broadcastRingsOffsetY > 0
                                          ? `+${broadcastRingsOffsetY}`
                                          : broadcastRingsOffsetY}
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      aria-label="Posição vertical dos anéis broadcast"
                                      min={-100}
                                      max={100}
                                      step={5}
                                      value={broadcastRingsOffsetY}
                                      onChange={(e) =>
                                        setBroadcastRingsOffsetY(Number(e.target.value))
                                      }
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Máscaras, Iluminação & Foto de Estúdio */}
                            <div className="rounded-lg border border-white/10 bg-[#121215] p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-[#D4AF37] flex items-center gap-1.5">
                                  <Sun className="h-3.5 w-3.5" />
                                  Máscaras de Fundo &amp; Suavização
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {(
                                    [
                                      { id: 'dark', label: 'Estúdio Escuro', color: '#0B0C10' },
                                      { id: 'orange_glow', label: 'Brilho Laranja', color: '#fa6607' },
                                      { id: 'gold_glow', label: 'Brilho Dourado', color: '#D4AF37' },
                                      { id: 'light_contrast', label: 'Azul Noturno', color: '#0F172A' },
                                    ] as const
                                  ).map((mp) => (
                                    <button
                                      key={mp.id}
                                      type="button"
                                      onClick={() => {
                                        setBroadcastMaskPreset(mp.id);
                                        setBroadcastMaskColor(mp.color);
                                        if (mp.id === 'orange_glow' || mp.id === 'gold_glow') {
                                          setBroadcastMaskStyle('radial_spotlight');
                                        }
                                      }}
                                      className={`rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                        broadcastMaskPreset === mp.id
                                          ? 'bg-[#fa6607] text-white'
                                          : 'border border-white/10 bg-[#0A0A0A] text-zinc-300 hover:border-white/25'
                                      }`}
                                    >
                                      {mp.label}
                                    </button>
                                  ))}
                                  <label className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#0A0A0A] px-1.5 py-0.5 text-[10px] text-zinc-300 cursor-pointer">
                                    Cor
                                    <input
                                      type="color"
                                      aria-label="Cor da máscara broadcast"
                                      value={broadcastMaskColor}
                                      onChange={(e) => {
                                        setBroadcastMaskPreset('custom');
                                        setBroadcastMaskColor(e.target.value);
                                      }}
                                      className="h-4 w-5 rounded border-0 bg-transparent cursor-pointer"
                                    />
                                  </label>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {(
                                  [
                                    { id: 'vignette', label: 'Vinheta Estúdio' },
                                    { id: 'bottom_fade', label: 'Degradê Base' },
                                    { id: 'top_bottom', label: 'Topo & Base' },
                                    { id: 'radial_spotlight', label: 'Spotlight Central' },
                                    { id: 'solid', label: 'Uniforme' },
                                  ] as const
                                ).map((ms) => (
                                  <button
                                    key={ms.id}
                                    type="button"
                                    onClick={() => setBroadcastMaskStyle(ms.id)}
                                    className={`rounded border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                                      broadcastMaskStyle === ms.id
                                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                                        : 'border-white/10 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    {ms.label}
                                  </button>
                                ))}
                              </div>

                              <div className="grid gap-3 sm:grid-cols-2 text-[10px] text-zinc-300">
                                <div>
                                  <div className="flex justify-between mb-1">
                                    <span>Intensidade da Máscara</span>
                                    <span className="font-mono text-[#D4AF37]">
                                      {broadcastMaskOpacity}%
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    aria-label="Intensidade da máscara broadcast"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={broadcastMaskOpacity}
                                    onChange={(e) =>
                                      setBroadcastMaskOpacity(Number(e.target.value))
                                    }
                                    className="w-full accent-[#D4AF37] cursor-pointer"
                                  />
                                </div>
                                <div>
                                  <div className="flex justify-between mb-1">
                                    <span>Degradê na Base dos Retratos</span>
                                    <span className="font-mono text-[#D4AF37]">
                                      {broadcastPortraitFadeOpacity}%
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    aria-label="Suavização na base dos retratos"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={broadcastPortraitFadeOpacity}
                                    onChange={(e) =>
                                      setBroadcastPortraitFadeOpacity(Number(e.target.value))
                                    }
                                    className="w-full accent-[#D4AF37] cursor-pointer"
                                  />
                                </div>
                              </div>

                              {broadcastUseStudioBgPhoto && (
                                <div className="space-y-2 border-t border-white/10 pt-2">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="text-[10px] font-semibold text-zinc-300">
                                      Foto de Fundo do Estúdio:
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                      {BG_PRESETS.map((bg) => (
                                        <button
                                          key={bg.url}
                                          type="button"
                                          onClick={() => setBgImageUrl(bg.url)}
                                          className="rounded border border-white/10 bg-[#0A0A0A] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-[#fa6607] cursor-pointer"
                                        >
                                          {bg.label}
                                        </button>
                                      ))}
                                      <div className="w-full pt-1">
                                        <ImageUploadDropzone
                                          variant="inline"
                                          label="Subir Foto de Fundo"
                                          helperText="ou arraste e solte aqui"
                                          onChange={(e) => readFileAsUrl(e, setBgImageUrl)}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                    <span>Zoom Fundo ({photoZoom}%)</span>
                                    <input
                                      type="range"
                                      min={100}
                                      max={160}
                                      value={photoZoom}
                                      onChange={(e) => setPhotoZoom(Number(e.target.value))}
                                      className="flex-1 accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Logo do(a) Convidado(a) / Empresa Parceira */}
                            <div className="rounded-lg border border-white/10 bg-[#121215] p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 text-[11px] font-bold text-white cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={broadcastShowGuestLogo}
                                    onChange={(e) =>
                                      setBroadcastShowGuestLogo(e.target.checked)
                                    }
                                    className="accent-[#fa6607]"
                                  />
                                  Incluir Logo do Convidado / Empresa
                                </label>
                              </div>
                              <ImageUploadDropzone
                                variant="compact"
                                label={guestLogoUrl ? 'Trocar Logo do Convidado' : 'Enviar Logo do Convidado / Empresa'}
                                helperText="ou arraste e solte aqui"
                                previewUrl={guestLogoUrl || undefined}
                                previewAlt="Prévia logo convidado"
                                onClear={
                                  guestLogoUrl
                                    ? () => {
                                        setGuestLogoUrl('');
                                        setBroadcastShowGuestLogo(false);
                                      }
                                    : undefined
                                }
                                onChange={(e) => {
                                  readFileAsUrl(e, (url) => {
                                    setGuestLogoUrl(url);
                                    setBroadcastShowGuestLogo(true);
                                  });
                                }}
                              />

                              {(broadcastShowGuestLogo || guestLogoUrl) && (
                                <div className="space-y-2 pt-1 border-t border-white/10">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={guestLogoUrl}
                                      onChange={(e) => {
                                        setGuestLogoUrl(e.target.value);
                                        if (e.target.value.trim()) setBroadcastShowGuestLogo(true);
                                      }}
                                      placeholder="Ou cole a URL da logo do convidado / empresa..."
                                      className="flex-1 rounded border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-white"
                                    />
                                    {guestLogoUrl && (
                                      <img
                                        src={guestLogoUrl}
                                        alt="Prévia logo convidado"
                                        className="h-7 w-12 rounded border border-white/15 bg-white/90 object-contain p-0.5 shrink-0"
                                      />
                                    )}
                                  </div>

                                  <div className="grid gap-2 sm:grid-cols-2 text-[10px]">
                                    <div>
                                      <span className="block text-zinc-400 mb-1">
                                        Posição da Logo
                                      </span>
                                      <select
                                        aria-label="Posição da logo do convidado"
                                        value={broadcastGuestLogoPosition}
                                        onChange={(e) =>
                                          setBroadcastGuestLogoPosition(
                                            e.target.value as BroadcastGuestLogoPosition
                                          )
                                        }
                                        className="w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 text-[11px] text-white"
                                      >
                                        <option value="near_guest">Perto do Convidado</option>
                                        <option value="top_right">Canto Superior Direito</option>
                                        <option value="bottom_corner">Canto Inferior</option>
                                        <option value="center_below">Abaixo dos Textos</option>
                                      </select>
                                    </div>
                                    <div>
                                      <span className="block text-zinc-400 mb-1">
                                        Fundo / Selo da Logo
                                      </span>
                                      <select
                                        aria-label="Fundo da logo do convidado"
                                        value={broadcastGuestLogoBg}
                                        onChange={(e) =>
                                          setBroadcastGuestLogoBg(
                                            e.target.value as BroadcastGuestLogoBg
                                          )
                                        }
                                        className="w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 text-[11px] text-white"
                                      >
                                        <option value="white_pill">Selo Branco (Destaque)</option>
                                        <option value="dark_pill">Selo Escuro (Borda Laranja)</option>
                                        <option value="none">Sem Fundo (PNG Transparente)</option>
                                      </select>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                    <span>Tamanho da Logo ({broadcastGuestLogoScale}%)</span>
                                    <input
                                      type="range"
                                      aria-label="Tamanho da logo do convidado"
                                      min={50}
                                      max={180}
                                      step={5}
                                      value={broadcastGuestLogoScale}
                                      onChange={(e) =>
                                        setBroadcastGuestLogoScale(Number(e.target.value))
                                      }
                                      className="flex-1 accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* CONVITE CLÁSSICO FALLBACK (QUANDO SELECIONADO "CLÁSSICO FOTO CHEIA") */}
                {studioMode === 'convite' && broadcastTemplate === 'classic_cover' ? (
                  <div className="space-y-4">
                    {/* Guest & Host Photos + Names */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2">
                        <div className="text-[11px] font-bold text-[#FF6600]">Convidado(a)</div>
                        <input
                          type="text"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          placeholder="Nome do Convidado"
                          className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={guestRole}
                          onChange={(e) => setGuestRole(e.target.value)}
                          placeholder="Cargo / Empresa"
                          className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-zinc-300"
                        />
                        <ImageUploadDropzone
                          variant="compact"
                          label="Enviar Foto Convidado"
                          helperText="ou arraste e solte aqui"
                          onChange={(e) => readFileAsUrl(e, setGuestPhotoUrl)}
                        />
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                            <span>Tamanho Foto Convidado</span>
                            <span className="font-mono text-[#FF6600]">{guestPhotoScale}%</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Tamanho da foto do convidado"
                            min={55}
                            max={165}
                            step={5}
                            value={guestPhotoScale}
                            onChange={(e) => setGuestPhotoScale(Number(e.target.value))}
                            className="w-full accent-[#FF6600] cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2">
                        <div className="text-[11px] font-bold text-[#D4AF37]">Apresentador(es)</div>
                        <input
                          type="text"
                          value={hostName}
                          onChange={(e) => setHostName(e.target.value)}
                          placeholder="Nome do Apresentador"
                          className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={programName}
                          onChange={(e) => setProgramName(e.target.value)}
                          placeholder="Nome do Programa"
                          className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-zinc-300"
                        />
                        <ImageUploadDropzone
                          variant="compact"
                          accentColor="gold"
                          label="Enviar Foto Apresentador"
                          helperText="ou arraste e solte aqui"
                          onChange={(e) => readFileAsUrl(e, setHostPhotoUrl)}
                        />
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                            <span>Tamanho Foto Apresentador</span>
                            <span className="font-mono text-[#D4AF37]">{hostPhotoScale}%</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Tamanho da foto do apresentador"
                            min={55}
                            max={165}
                            step={5}
                            value={hostPhotoScale}
                            onChange={(e) => setHostPhotoScale(Number(e.target.value))}
                            className="w-full accent-[#D4AF37] cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Program Logo Selector & Size */}
                    <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-zinc-300">
                        <span>Logo do Programa / Canal</span>
                      </div>
                      <ImageUploadDropzone
                        variant="compact"
                        label="Enviar Logo do Programa"
                        helperText="ou arraste e solte aqui"
                        onChange={(e) => readFileAsUrl(e, setProgramLogoUrl)}
                      />
                      <div className="flex items-center gap-3 text-[10px] text-zinc-400">
                        <span>Tamanho do Logo ({programLogoScale}%)</span>
                        <input
                          type="range"
                          aria-label="Tamanho do logo do programa no convite"
                          min={60}
                          max={170}
                          step={5}
                          value={programLogoScale}
                          onChange={(e) => setProgramLogoScale(Number(e.target.value))}
                          className="flex-1 accent-[#FF6600] cursor-pointer"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {officialBrandLogos.map((l) => (
                          <button
                            key={l.url}
                            type="button"
                            onClick={() => setProgramLogoUrl(l.url)}
                            className={`rounded border px-2 py-1 text-[10px] cursor-pointer ${
                              programLogoUrl === l.url
                                ? 'border-[#FF6600] text-[#FF6600]'
                                : 'border-white/10 text-zinc-400'
                            }`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Date, Time, Channel, Topic */}
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Data / Dia</label>
                        <input
                          type="text"
                          value={inviteDate}
                          onChange={(e) => setInviteDate(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Horário</label>
                        <input
                          type="text"
                          value={inviteTime}
                          onChange={(e) => setInviteTime(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Transmissão</label>
                        <input
                          type="text"
                          value={inviteChannel}
                          onChange={(e) => setInviteChannel(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Tema do Episódio / Chamada
                      </label>
                      <input
                        type="text"
                        value={headlineText}
                        onChange={(e) => setHeadlineText(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                ) : (studioMode === 'artes' && artFrameTemplate !== 'broadcast') ||
                  (studioMode === 'capas' && broadcastTemplate === 'classic_cover') ? (
                  <>
                    {/* CAPAS CLÁSSICO EXTRA TAGS */}
                    {studioMode === 'capas' && (
                      <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2.5">
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <input
                            type="text"
                            value={coverEpisodeTag}
                            onChange={(e) => setCoverEpisodeTag(e.target.value)}
                            placeholder="Tag Episódio (ex: NOVO REELS)"
                            className="rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={videoDurationTag}
                            onChange={(e) => setVideoDurationTag(e.target.value)}
                            placeholder="Duração / Selo (ex: 08:45 · HD)"
                            className="rounded border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white font-mono"
                          />
                        </div>
                      </div>
                    )}

                    {/* MOLDURA NOTÍCIA ESTÁTICA CONTROLS (QUANDO FORTNEWS_EDITORIAL SELECIONADO) */}
                    {studioMode === 'artes' && artFrameTemplate === 'fortnews_editorial' && (
                      <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-3">

                        {artFrameTemplate === 'fortnews_editorial' && (
                          <div className="space-y-3 pt-2 border-t border-white/10">
                            {/* Toggle do degradê laranja na base da foto */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#121215] px-3 py-2">
                              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-zinc-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={showPhotoOrangeGradient}
                                  onChange={(e) => setShowPhotoOrangeGradient(e.target.checked)}
                                  className="h-3.5 w-3.5 accent-[#fa6607] cursor-pointer"
                                />
                                Exibir degradê laranja na base da foto
                              </label>
                              <span className="text-[10px] text-zinc-400">
                                {showPhotoOrangeGradient ? 'Ativo' : 'Removido (foto limpa)'}
                              </span>
                            </div>

                            {/* Logo Controls between Photo and White Area */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-zinc-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={showEditorialLogo}
                                  onChange={(e) => setShowEditorialLogo(e.target.checked)}
                                  className="h-3.5 w-3.5 accent-[#fa6607] cursor-pointer"
                                />
                                Exibir Logo entre a foto e a parte branca
                              </label>

                              {showEditorialLogo && (
                                <div className="flex items-center gap-1.5">
                                  <ImageUploadDropzone
                                    variant="inline"
                                    label="Enviar Logo"
                                    helperText="ou arraste"
                                    onChange={(e) => readFileAsUrl(e, setEditorialLogoUrl)}
                                  />
                                  <div className="inline-flex rounded-md border border-white/15 bg-[#121215] p-0.5 text-[10px]">
                                    <button
                                      type="button"
                                      onClick={() => setEditorialLogoAlign('center')}
                                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                        editorialLogoAlign === 'center'
                                          ? 'bg-[#fa6607] text-white'
                                          : 'text-zinc-400 hover:text-white'
                                      }`}
                                    >
                                      Centro
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditorialLogoAlign('left')}
                                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                        editorialLogoAlign === 'left'
                                          ? 'bg-[#fa6607] text-white'
                                          : 'text-zinc-400 hover:text-white'
                                      }`}
                                    >
                                      Esquerda
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>

                            {showEditorialLogo && (
                              <div className="space-y-2">
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditorialLogoUrl(OFFICIAL_FORTNEWS_VECTOR_LOGO)}
                                    className={`rounded border px-2 py-1 text-[10px] cursor-pointer ${
                                      editorialLogoUrl === OFFICIAL_FORTNEWS_VECTOR_LOGO
                                        ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                                        : 'border-white/10 bg-[#121215] text-zinc-400 hover:text-white'
                                    }`}
                                  >
                                    Logo FortNews (Padrão Oficial)
                                  </button>
                                  {officialBrandLogos.map((l) => (
                                    <button
                                      key={l.url}
                                      type="button"
                                      onClick={() => setEditorialLogoUrl(l.url)}
                                      className={`rounded border px-2 py-1 text-[10px] cursor-pointer ${
                                        editorialLogoUrl === l.url
                                          ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                                          : 'border-white/10 bg-[#121215] text-zinc-400 hover:text-white'
                                      }`}
                                    >
                                      {l.label.replace(' (Oficial)', '').replace(' (Institucional)', '')}
                                    </button>
                                  ))}
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <div>
                                    <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                                      <span>Tamanho do Logo</span>
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono font-semibold text-[#fa6607] tabular-nums">
                                          {editorialLogoScale}%
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => setEditorialLogoScale(100)}
                                          className="rounded border border-white/10 px-1 py-0.5 text-[9px] text-zinc-400 hover:text-white cursor-pointer"
                                        >
                                          Padrão
                                        </button>
                                      </div>
                                    </div>
                                    <input
                                      type="range"
                                      aria-label="Tamanho do logo entre a foto e a parte branca"
                                      min={40}
                                      max={180}
                                      step={5}
                                      value={editorialLogoScale}
                                      onChange={(e) => setEditorialLogoScale(Number(e.target.value))}
                                      className="w-full accent-[#fa6607] cursor-pointer"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] text-zinc-400 mb-1">
                                      Slogan no Rodapé Direito
                                    </label>
                                    <input
                                      type="text"
                                      value={editorialFooterSlogan}
                                      onChange={(e) => setEditorialFooterSlogan(e.target.value)}
                                      placeholder="Informação que conecta você"
                                      className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1 text-[11px] text-white"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {!showEditorialLogo && (
                              <div>
                                <label className="block text-[10px] text-zinc-400 mb-1">
                                  Slogan no Rodapé Direito
                                </label>
                                <input
                                  type="text"
                                  value={editorialFooterSlogan}
                                  onChange={(e) => setEditorialFooterSlogan(e.target.value)}
                                  placeholder="Informação que conecta você"
                                  className="w-full rounded border border-white/15 bg-[#121215] px-2.5 py-1 text-[11px] text-white"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Headline */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-zinc-300">
                          Título / Manchete da Capa
                        </label>
                        <span className="font-mono text-[11px] text-[#FF6600]">{headlineSize}px</span>
                      </div>
                      <textarea
                        rows={3}
                        value={headlineText}
                        onChange={(e) => setHeadlineText(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs font-semibold text-white"
                      />
                      <div className="mt-2 grid grid-cols-3 gap-2 items-center">
                        <input
                          type="range"
                          aria-label="Tamanho da manchete"
                          min={32}
                          max={84}
                          value={headlineSize}
                          onChange={(e) => setHeadlineSize(Number(e.target.value))}
                          className="col-span-2 accent-[#FF6600]"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="color"
                            aria-label="Cor da manchete"
                            value={headlineColor}
                            onChange={(e) => setHeadlineColor(e.target.value)}
                            className="h-7 w-8 rounded border-0 bg-transparent cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => setTextAlign(textAlign === 'left' ? 'center' : 'left')}
                            className="rounded border border-white/15 px-2 py-1 text-[10px] text-zinc-200 cursor-pointer"
                          >
                            {textAlign === 'left' ? 'Esq' : 'Centro'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Subtitle */}
                    <div className="border-t border-white/10 pt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showSubtitle}
                            onChange={(e) => setShowSubtitle(e.target.checked)}
                            className="accent-[#FF6600]"
                          />
                          Subtítulo / Legenda de Apoio
                        </label>
                        <span className="font-mono text-[11px] text-zinc-400">{subtitleSize}px</span>
                      </div>
                      {showSubtitle && (
                        <>
                          <textarea
                            rows={2}
                            value={subtitleText}
                            onChange={(e) => setSubtitleText(e.target.value)}
                            className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                          />
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              aria-label="Tamanho do subtítulo"
                              min={20}
                              max={44}
                              value={subtitleSize}
                              onChange={(e) => setSubtitleSize(Number(e.target.value))}
                              className="flex-1 accent-[#FF6600]"
                            />
                            <input
                              type="color"
                              aria-label="Cor do subtítulo"
                              value={subtitleColor}
                              onChange={(e) => setSubtitleColor(e.target.value)}
                              className="h-7 w-8 rounded border-0 bg-transparent cursor-pointer"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Badge & City */}
                    <div className="grid gap-3 sm:grid-cols-2 border-t border-white/10 pt-3">
                      <div>
                        <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 mb-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showBadge}
                            onChange={(e) => setShowBadge(e.target.checked)}
                            className="accent-[#FF6600]"
                          />
                          Etiqueta / Selo Topo
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={badgeText}
                            onChange={(e) => setBadgeText(e.target.value)}
                            className="flex-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="color"
                            aria-label="Cor fundo selo"
                            value={badgeBgColor}
                            onChange={(e) => setBadgeBgColor(e.target.value)}
                            className="h-8 w-8 rounded bg-transparent cursor-pointer"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 mb-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showCity}
                            onChange={(e) => setShowCity(e.target.checked)}
                            className="accent-[#FF6600]"
                          />
                          Cidade / Editoria
                        </label>
                        <input
                          type="text"
                          value={cityText}
                          onChange={(e) => setCityText(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                    </div>
                {/* CLOSE CONDITIONAL BLOCK FOR NON-BROADCAST ARTES/CLASSIC */}
                  </>
                ) : null}

                {/* AI THUMBNAIL GENERATOR (Always handy for Convites & Capas) */}
                {(studioMode === 'convite' || studioMode === 'capas') && (
                  <div className="rounded-lg border border-[#FF6600]/35 bg-[#161210] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#FF6600]">
                      <Sparkles className="h-4 w-4" />
                      Gerar Fundo / Thumbnail por IA (Nano Banana / Gemini)
                    </div>
                    <textarea
                      rows={2}
                      value={aiThumbPrompt}
                      onChange={(e) => setAiThumbPrompt(e.target.value)}
                      placeholder="Descreva o cenário de fundo para a thumbnail..."
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                    />
                    {aiError && (
                      <div className="rounded-lg border border-red-500/35 bg-red-950/30 p-3 space-y-2 text-[11px] text-red-200">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="font-semibold text-red-300">{aiError.message}</p>
                            {(aiError.code === 'CREDITS_DEPLETED' || aiError.code === 'QUOTA_EXHAUSTED') && (
                              <p className="text-zinc-300">
                                Para gerar imagens com os modelos Nano Banana / Gemini Image, o projeto vinculado à chave precisa de créditos pré-pagos ativos. Enquanto recarrega, você pode aplicar um fundo do acervo abaixo ou enviar sua própria foto.
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {aiError.billingUrl && (
                            <a
                              href={aiError.billingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-red-500/20 border border-red-400/40 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-500/30"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Gerenciar Créditos no AI Studio
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setBgImageUrl('/assets/aistudio/Microfone_dc305011.jpg');
                              setAiError(null);
                            }}
                            className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                          >
                            Aplicar Fundo Estúdio
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBgImageUrl('/assets/aistudio/outdoor_6fc8fbe7.jpg');
                              setAiError(null);
                            }}
                            className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                          >
                            Aplicar Fundo Outdoor
                          </button>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={aiGenerating}
                      onClick={handleGenerateAiThumbnail}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#FF6600] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF5500] disabled:opacity-60 cursor-pointer"
                    >
                      {aiGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiGenerating ? 'Gerando Thumbnail IA...' : 'Gerar Fundo / Thumbnail com IA'}
                    </button>
                  </div>
                )}

                {((studioMode === 'artes' && artFrameTemplate !== 'broadcast') ||
                  ((studioMode === 'capas' || studioMode === 'convite') &&
                    broadcastTemplate === 'classic_cover')) && (
                  <>
                    {/* CONTRAST MASK (ESCURA, MÁSCARA BRANCA PARA FOTOS CLARAS, PERSONALIZADA) */}
                    <div className="border-t border-white/10 pt-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Sun className="h-3.5 w-3.5 text-[#D4AF37]" />
                          Máscara de Contraste (Fotos Claras / Leitura)
                        </span>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => applyMaskPreset('dark')}
                            className={`rounded px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                              maskMode === 'dark'
                                ? 'bg-zinc-950 text-white border border-[#FF6600]'
                                : 'border border-white/10 text-zinc-400'
                            }`}
                          >
                            Máscara Escura
                          </button>
                          <button
                            type="button"
                            onClick={() => applyMaskPreset('light')}
                            className={`rounded px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                              maskMode === 'light'
                                ? 'bg-white text-black border border-[#FF6600]'
                                : 'border border-white/10 text-zinc-300'
                            }`}
                          >
                            Máscara Branca (Fotos Claras)
                          </button>
                          <button
                            type="button"
                            onClick={() => applyMaskPreset('custom')}
                            className={`rounded px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                              maskMode === 'custom'
                                ? 'bg-[#FF6600] text-white'
                                : 'border border-white/10 text-zinc-400'
                            }`}
                          >
                            Personalizada
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                        {maskMode === 'custom' && (
                          <label className="inline-flex items-center gap-1.5">
                            Cor:
                            <input
                              type="color"
                              value={maskCustomColor}
                              onChange={(e) => setMaskCustomColor(e.target.value)}
                              className="h-7 w-8 rounded bg-transparent cursor-pointer"
                            />
                          </label>
                        )}
                        <div className="inline-flex rounded border border-white/15 p-0.5">
                          <button
                            type="button"
                            onClick={() => setMaskStyle('gradient')}
                            className={`rounded px-2 py-0.5 text-[10px] cursor-pointer ${
                              maskStyle === 'gradient' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                            }`}
                          >
                            Degradê
                          </button>
                          <button
                            type="button"
                            onClick={() => setMaskStyle('solid')}
                            className={`rounded px-2 py-0.5 text-[10px] cursor-pointer ${
                              maskStyle === 'solid' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                            }`}
                          >
                            Sólida Uniforme
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Background Image & Zoom/Scrim */}
                    <div className="border-t border-white/10 pt-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                          <ImageIcon className="h-3.5 w-3.5 text-[#FF6600]" />
                          Imagem de Fundo
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {BG_PRESETS.map((bg) => (
                            <button
                              key={bg.url}
                              type="button"
                              onClick={() => setBgImageUrl(bg.url)}
                              className="rounded border border-white/10 bg-[#0A0A0A] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-[#FF6600] cursor-pointer"
                            >
                              {bg.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <input
                          type="text"
                          value={bgImageUrl}
                          onChange={(e) => setBgImageUrl(e.target.value)}
                          placeholder="URL da imagem de fundo..."
                          className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
                        />
                        <ImageUploadDropzone
                          variant="compact"
                          label="Enviar Imagem de Fundo"
                          helperText="ou arraste e solte a foto aqui"
                          onChange={(e) => readFileAsUrl(e, setBgImageUrl)}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-[11px] text-zinc-400">
                        <div>
                          <div className="flex justify-between mb-1">
                            <span>Intensidade da Máscara</span>
                            <span className="font-mono">{scrimOpacity}%</span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={95}
                            value={scrimOpacity}
                            onChange={(e) => setScrimOpacity(Number(e.target.value))}
                            className="w-full accent-[#FF6600]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between mb-1">
                            <span>Zoom da Foto</span>
                            <span className="font-mono">{photoZoom}%</span>
                          </div>
                          <input
                            type="range"
                            min={100}
                            max={160}
                            value={photoZoom}
                            onChange={(e) => setPhotoZoom(Number(e.target.value))}
                            className="w-full accent-[#FF6600]"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {editorTab === 'linhas' && (
              <fieldset disabled={presetLockedForOperator} className="space-y-4 disabled:opacity-65">
                {presetLockedForOperator && (
                  <div className="flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-[11px] text-[#D4AF37]">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Linhas, bordas e rodapé do preset travados pelo Super Admin.</span>
                  </div>
                )}
                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showTopBar}
                        onChange={(e) => setShowTopBar(e.target.checked)}
                        className="accent-[#FF6600]"
                      />
                      Faixa / Linha Superior
                    </label>
                    <input
                      type="color"
                      value={topBarColor}
                      onChange={(e) => setTopBarColor(e.target.value)}
                      className="h-7 w-8 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                    <span>Espessura ({topBarThickness}px)</span>
                    <input
                      type="range"
                      min={2}
                      max={40}
                      value={topBarThickness}
                      onChange={(e) => setTopBarThickness(Number(e.target.value))}
                      className="flex-1 accent-[#FF6600]"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showDividerLine}
                        onChange={(e) => setShowDividerLine(e.target.checked)}
                        className="accent-[#FF6600]"
                      />
                      Linha Divisória (Abaixo da Manchete)
                    </label>
                    <input
                      type="color"
                      value={dividerColor}
                      onChange={(e) => setDividerColor(e.target.value)}
                      className="h-7 w-8 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-[11px] text-zinc-400">
                    <div>
                      <div>Espessura ({dividerThickness}px)</div>
                      <input
                        type="range"
                        min={2}
                        max={20}
                        value={dividerThickness}
                        onChange={(e) => setDividerThickness(Number(e.target.value))}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                    <div>
                      <div>Largura ({dividerWidthPct}%)</div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={dividerWidthPct}
                        onChange={(e) => setDividerWidthPct(Number(e.target.value))}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showFooterBar}
                        onChange={(e) => setShowFooterBar(e.target.checked)}
                        className="accent-[#FF6600]"
                      />
                      Barra & Legenda de Rodapé
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Fundo rodapé"
                        value={footerBarColor}
                        onChange={(e) => setFooterBarColor(e.target.value)}
                        className="h-7 w-8 rounded bg-transparent cursor-pointer"
                      />
                      <input
                        type="color"
                        aria-label="Destaque rodapé"
                        value={footerAccentColor}
                        onChange={(e) => setFooterAccentColor(e.target.value)}
                        className="h-7 w-8 rounded bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    placeholder="Texto institucional / CTA de rodapé..."
                    className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showOuterBorder}
                        onChange={(e) => setShowOuterBorder(e.target.checked)}
                        className="accent-[#FF6600]"
                      />
                      Moldura / Borda Externa Completa
                    </label>
                    <input
                      type="color"
                      value={outerBorderColor}
                      onChange={(e) => setOuterBorderColor(e.target.value)}
                      className="h-7 w-8 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  {showOuterBorder && (
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                      <span>Espessura ({outerBorderThickness}px)</span>
                      <input
                        type="range"
                        min={2}
                        max={24}
                        value={outerBorderThickness}
                        onChange={(e) => setOuterBorderThickness(Number(e.target.value))}
                        className="flex-1 accent-[#FF6600]"
                      />
                    </div>
                  )}
                </div>
              </fieldset>
            )}

            {editorTab === 'marca' && (
              <>
                <fieldset
                  disabled={presetLockedForOperator}
                  className="rounded-lg border border-[#FF6600]/30 bg-[#0A0A0A] p-4 space-y-3 disabled:opacity-65"
                >
                  {presetLockedForOperator && (
                    <div className="flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] text-[#D4AF37]">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>Marca d&apos;água oficial travada pelo Super Admin.</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={watermarkEnabled}
                        onChange={(e) => setWatermarkEnabled(e.target.checked)}
                        className="accent-[#FF6600]"
                      />
                      Marca d&apos;Água 100% Editável
                    </label>
                    <div className="inline-flex rounded border border-white/15 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setWatermarkType('logo')}
                        className={`rounded px-2.5 py-1 cursor-pointer ${
                          watermarkType === 'logo' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                        }`}
                      >
                        Logotipo
                      </button>
                      <button
                        type="button"
                        onClick={() => setWatermarkType('text')}
                        className={`rounded px-2.5 py-1 cursor-pointer ${
                          watermarkType === 'text' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                        }`}
                      >
                        Texto
                      </button>
                    </div>
                  </div>

                  {watermarkType === 'logo' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {officialBrandLogos.map((l) => (
                          <button
                            key={l.url}
                            type="button"
                            onClick={() => setWatermarkLogoUrl(l.url)}
                            className={`rounded border px-2 py-1 text-[10px] cursor-pointer ${
                              watermarkLogoUrl === l.url
                                ? 'border-[#FF6600] text-[#FF6600]'
                                : 'border-white/10 text-zinc-400'
                            }`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                      <ImageUploadDropzone
                        variant="compact"
                        label="Enviar PNG / Logo Próprio"
                        helperText="ou arraste e solte aqui"
                        onChange={(e) =>
                          readFileAsUrl(e, (url) => {
                            setWatermarkLogoUrl(url);
                            setWatermarkType('logo');
                            setWatermarkEnabled(true);
                          })
                        }
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={watermarkText}
                      onChange={(e) => setWatermarkText(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white"
                    />
                  )}

                  <select
                    value={watermarkPos}
                    onChange={(e) => setWatermarkPos(e.target.value as WatermarkPos)}
                    className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white"
                  >
                    <option value="top-right">Canto Superior Direito</option>
                    <option value="top-left">Canto Superior Esquerdo</option>
                    <option value="bottom-right">Canto Inferior Direito</option>
                    <option value="bottom-left">Canto Inferior Esquerdo</option>
                    <option value="center">Centralizada</option>
                    <option value="tiled">Marca d&apos;Água Diagonal Repetida</option>
                  </select>

                  <div className="grid grid-cols-2 gap-3 text-[11px] text-zinc-400">
                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Opacidade</span>
                        <span className="font-mono">{watermarkOpacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={watermarkOpacity}
                        onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Tamanho / Escala</span>
                        <span className="font-mono">{watermarkScale}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={180}
                        value={watermarkScale}
                        onChange={(e) => setWatermarkScale(Number(e.target.value))}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                  </div>
                </fieldset>

                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">
                        Legenda & Hashtags (#) — Sem Emojis
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenCaptionStudioFromArt}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#fa6607] hover:underline cursor-pointer"
                    >
                      <Hash className="h-3 w-3" />
                      Abrir Gerador Completo
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleQuickGenerateAiCaption}
                      disabled={quickCaptionGenerating}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
                    >
                      {quickCaptionGenerating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      {quickCaptionGenerating ? 'Gerando...' : 'Gerar com IA'}
                    </button>
                    <button
                      type="button"
                      onClick={handleQuickGenerateEditorialCaption}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/5 cursor-pointer"
                    >
                      <FileText className="h-3 w-3 text-[#D4AF37]" />
                      Modelo Rápido
                    </button>
                  </div>

                  {quickCaptionError && (
                    <p className="rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
                      {quickCaptionError}
                    </p>
                  )}

                  <textarea
                    rows={4}
                    value={socialCaption}
                    onChange={(e) => setSocialCaption(stripEmojisLive(e.target.value))}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(stripEmojisLive(e.target.value))}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-[#D4AF37]"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopySocial('all')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/15 cursor-pointer"
                    >
                      {copiedType === 'all' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedType === 'all' ? 'Tudo Copiado!' : 'Copiar Tudo (Legenda + #)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopySocial('caption')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/5 cursor-pointer"
                    >
                      {copiedType === 'caption' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedType === 'caption' ? 'Legenda Copiada!' : 'Copiar Legenda'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopySocial('hashtags')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 px-2.5 py-1.5 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer"
                    >
                      {copiedType === 'hashtags' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Hash className="h-3.5 w-3.5" />
                      )}
                      {copiedType === 'hashtags' ? '# Copiadas!' : 'Copiar #'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Sticky / Floating Live WYSIWYG Canvas Preview */}
        <FloatingPreviewDock
          dockedClassName="lg:col-span-6"
          isFloating={isPreviewFloating}
          onFloatingChange={setIsPreviewFloating}
          defaultSize="lg"
          title={
            <>
              <Palette className="h-4 w-4 text-[#fa6607] shrink-0" aria-hidden="true" />
              <span>Prévia Oficial em Tempo Real</span>
            </>
          }
          subtitle={`${ALL_FORMAT_SPECS[formatId].label} · ${ALL_FORMAT_SPECS[formatId].w}×${ALL_FORMAT_SPECS[formatId].h} px`}
          headerActions={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(studioMode === 'capas' || studioMode === 'convite') && (
                  <div
                    className="inline-flex rounded-lg border border-white/15 bg-[#0A0A0A] p-0.5 text-[11px]"
                    role="group"
                    aria-label="Alternar proporção YouTube 16:9 ou 9:16"
                  >
                    <button
                      type="button"
                      onClick={() => setFormatId('youtube_16_9')}
                      className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                        formatId === 'youtube_16_9' || formatId === 'youtube_hd_16_9'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      16:9 YouTube
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatId('shorts_9_16')}
                      className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                        formatId === 'shorts_9_16' ||
                        formatId === 'reels_9_16' ||
                        formatId === 'story_9_16'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      9:16 Shorts / Reels
                    </button>
                  </div>
                )}
                {studioMode === 'artes' && (
                  <div
                    className="inline-flex rounded-lg border border-white/15 bg-[#0A0A0A] p-0.5 text-[11px]"
                    role="group"
                    aria-label="Modelo de moldura para notícia estática"
                  >
                    <button
                      type="button"
                      onClick={() => setArtFrameTemplate('fortnews_editorial')}
                      className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                        artFrameTemplate === 'fortnews_editorial'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Moldura Notícia FortNews
                    </button>
                    <button
                      type="button"
                      onClick={() => setArtFrameTemplate('broadcast')}
                      className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                        artFrameTemplate === 'broadcast'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Broadcast Podcast
                    </button>
                    <button
                      type="button"
                      onClick={() => setArtFrameTemplate('classic')}
                      className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                        artFrameTemplate === 'classic'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Clássico
                    </button>
                  </div>
                )}
                {studioMode === 'artes' && artFrameTemplate === 'fortnews_editorial' && (
                  <button
                    type="button"
                    onClick={() => setShowPhotoOrangeGradient((prev) => !prev)}
                    title="Ativar ou remover o degradê laranja na base da foto"
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      showPhotoOrangeGradient
                        ? 'border-[#fa6607]/60 bg-[#fa6607]/15 text-[#fa6607] hover:bg-[#fa6607]/25'
                        : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    <Sun className="h-3 w-3" aria-hidden="true" />
                    {showPhotoOrangeGradient ? 'Degradê: Ativo' : 'Degradê: Oculto'}
                  </button>
                )}
                {studioMode === 'capas' && uploadedVideoUrl && (
                  <div className="inline-flex rounded-lg border border-white/15 bg-[#0A0A0A] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCapasPreviewView('canvas')}
                      className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                        capasPreviewView === 'canvas'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Capa PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => setCapasPreviewView('video')}
                      className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                        capasPreviewView === 'video'
                          ? 'bg-[#fa6607] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Vídeo Carregado
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSendCurrentArtToInstagram()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ee2a7b] to-[#fa6607] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95 cursor-pointer"
                >
                  <Instagram className="h-3 w-3" />
                  Publicar no Instagram
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJpg}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#16161A] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer"
                >
                  <Download className="h-3 w-3 text-[#fa6607]" />
                  JPG (Portal)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  Download PNG
                </button>
              </div>
            </div>
          }
        >
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#08080A] p-2.5 gap-3">
            <canvas
              ref={canvasRef}
              className={`${
                isPreviewFloating ? 'max-h-[46vh]' : 'max-h-[58vh]'
              } w-auto max-w-full rounded-lg shadow-2xl border border-white/10 ${
                studioMode === 'capas' && uploadedVideoUrl && capasPreviewView === 'video'
                  ? 'hidden'
                  : 'block'
              }`}
            />

            {studioMode === 'capas' && uploadedVideoUrl && (
              <div
                className={`w-full flex flex-col items-center gap-3 ${
                  capasPreviewView === 'video' ? 'flex' : 'hidden'
                }`}
              >
                <video
                  ref={videoRef}
                  src={uploadedVideoUrl}
                  controls
                  playsInline
                  onLoadedMetadata={handleVideoLoadedMetadata}
                  className={`${
                    isPreviewFloating ? 'max-h-[42vh]' : 'max-h-[52vh]'
                  } w-auto max-w-full rounded-lg border border-white/15 bg-black shadow-2xl`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-lg border border-white/10 bg-[#121215] px-3 py-2 text-xs">
                  <span className="text-zinc-300 truncate max-w-[60%]">
                    <strong className="text-white">{uploadedVideoName}</strong>
                    {uploadedVideoDuration ? ` · ${uploadedVideoDuration}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={handleCaptureVideoFrame}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Usar Frame Atual na Capa
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
              Exportação idêntica à prévia em PNG
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleOpenCaptionStudioFromArt}
                className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/40 bg-[#fa6607]/10 px-2.5 py-1 font-semibold text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
              >
                <Hash className="h-3 w-3" />
                Gerar Legenda & # desta Arte
              </button>
              <button
                type="button"
                onClick={() => {
                  applyMaskPreset('dark');
                  const target =
                    marketingPresets.find((p) => p.id === selectedPresetId) ?? marketingPresets[0];
                  if (target) applySavedPreset(target);
                }}
                className="inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Restaurar Padrão Visual
              </button>
            </div>
          </div>
        </FloatingPreviewDock>
      </div>
      </>
      )}
    </div>
  );
};
