export type BroadcastTemplateId =
  | 'duo_center'
  | 'solo_right'
  | 'duo_split_right'
  | 'classic_cover';

export type BroadcastPhotoStyle = 'cutout' | 'circle';
export type BroadcastProgramBadgeStyle = 'none' | 'white_pill' | 'gold_title';
export type BroadcastMaskStyle =
  | 'vignette'
  | 'bottom_fade'
  | 'top_bottom'
  | 'radial_spotlight'
  | 'solid';
export type BroadcastGuestLogoPosition =
  | 'near_guest'
  | 'top_right'
  | 'bottom_corner'
  | 'center_below';
export type BroadcastGuestLogoBg = 'none' | 'white_pill' | 'dark_pill';
export type BroadcastTextPosV = 'auto' | 'top' | 'center' | 'bottom';
export type BroadcastTextAlign = 'auto' | 'left' | 'center' | 'right';

export interface BroadcastRenderConfig {
  W: number;
  H: number;
  template: Exclude<BroadcastTemplateId, 'classic_cover'>;
  accentColor: string;
  bgColor: string;
  useStudioBgPhoto: boolean;
  bgImg: HTMLImageElement | null;
  photoZoom: number;
  scrimOpacity: number;

  // Masks & Atmosphere
  maskColor?: string;
  maskStyle?: BroadcastMaskStyle;
  maskOpacity?: number;
  portraitFadeOpacity?: number;

  // Header & Brand
  showTopBrandBadge: boolean;
  brandLogoImg: HTMLImageElement | null;
  useCustomTopBrandLogo: boolean;
  sloganText: string;

  // Program Logo / Title
  programName: string;
  programBadgeStyle: BroadcastProgramBadgeStyle;
  programLogoImg: HTMLImageElement | null;
  programLogoScale: number;

  // Typography
  headlineLine1: string;
  headlineLine2: string;
  headlineSize: number;
  namesLine: string;
  roleLine: string;
  showDateTag: boolean;
  dateLine: string;
  channelLine: string;
  showFooterSlogan: boolean;
  textPosV?: BroadcastTextPosV;
  textAlign?: BroadcastTextAlign;
  textOffsetX?: number;
  textOffsetY?: number;

  // Speakers
  personCount: 1 | 2;
  swapSides: boolean;
  photoStyle: BroadcastPhotoStyle;
  hostName: string;
  hostImg: HTMLImageElement | null;
  hostScale: number;
  hostOffsetX: number;
  hostOffsetY: number;
  guestName: string;
  guestRole: string;
  guestImg: HTMLImageElement | null;
  guestScale: number;
  guestOffsetX: number;
  guestOffsetY: number;

  // Guest Company / Brand Logo
  showGuestLogo?: boolean;
  guestLogoImg?: HTMLImageElement | null;
  guestLogoScale?: number;
  guestLogoPosition?: BroadcastGuestLogoPosition;
  guestLogoBg?: BroadcastGuestLogoBg;

  // Broadcast Graphic Accents
  showRings: boolean;
  ringsScale?: number;
  ringsThickness?: number;
  ringsOpacity?: number;
  ringsOffsetY?: number;
  showWaveBars: boolean;
  showCornerBrackets: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#fa6607').replace('#', '').trim();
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

function wrapBroadcastLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const all: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        all.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) all.push(current);
  }
  return all;
}

function drawRoundedRect(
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

export function drawHorizontalAudioWave(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  totalWidth: number,
  maxBarH: number,
  leftColor: string,
  rightColor: string,
  barCount = 47
) {
  const pattern = [
    0.16, 0.28, 0.48, 0.34, 0.68, 0.42, 0.24, 0.56, 0.88, 0.44, 0.3, 0.74, 1.0, 0.54, 0.36, 0.62,
    0.84, 0.46, 0.28, 0.66, 0.92, 0.5, 0.32, 0.58,
  ];
  const step = totalWidth / barCount;
  const barW = Math.max(2, step * 0.48);
  const startX = cx - totalWidth / 2 + step / 2;
  const mid = Math.floor(barCount / 2);

  ctx.save();
  for (let i = 0; i < barCount; i++) {
    const mirror = i <= mid ? i : barCount - 1 - i;
    const norm = pattern[mirror % pattern.length];
    const h = Math.max(barW * 1.4, maxBarH * norm);
    const x = startX + i * step - barW / 2;
    const y = cy - h / 2;
    ctx.fillStyle = i < mid ? leftColor : rightColor;
    drawRoundedRect(ctx, x, y, barW, h, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawFortNewsBroadcastBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  badgeWidth: number,
  accentColor: string,
  sloganText: string,
  customLogoImg: HTMLImageElement | null,
  useCustomLogo: boolean
) {
  if (useCustomLogo && customLogoImg) {
    const maxH = badgeWidth * 0.42;
    const ratio = customLogoImg.width / Math.max(1, customLogoImg.height);
    let drawW = badgeWidth;
    let drawH = drawW / Math.max(0.4, ratio);
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    ctx.save();
    ctx.drawImage(customLogoImg, cx - drawW / 2, topY, drawW, drawH);
    ctx.restore();
    return drawH;
  }

  const waveH = Math.round(badgeWidth * 0.145);
  const waveY = topY + waveH / 2;
  drawHorizontalAudioWave(
    ctx,
    cx,
    waveY,
    badgeWidth * 0.86,
    waveH,
    '#E4E4E7',
    accentColor,
    49
  );

  const plaqueTop = topY + waveH + Math.round(badgeWidth * 0.025);
  const plaqueH = Math.round(badgeWidth * 0.245);
  const slant = Math.round(plaqueH * 0.28);
  const leftX = cx - badgeWidth / 2;
  const rightX = cx + badgeWidth / 2;
  const midX = cx - Math.round(badgeWidth * 0.05);
  const botY = plaqueTop + plaqueH;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;

  // Left Orange Trapezoid
  ctx.beginPath();
  ctx.moveTo(leftX + slant, plaqueTop);
  ctx.lineTo(midX + slant * 0.5, plaqueTop);
  ctx.lineTo(midX - slant * 0.5, botY);
  ctx.lineTo(leftX, botY);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Right Dark Trapezoid
  ctx.beginPath();
  ctx.moveTo(midX + slant * 0.5, plaqueTop);
  ctx.lineTo(rightX, plaqueTop);
  ctx.lineTo(rightX - slant, botY);
  ctx.lineTo(midX - slant * 0.5, botY);
  ctx.closePath();
  ctx.fillStyle = '#070709';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();

  ctx.shadowColor = 'transparent';

  // "Fort" + "News" Typography
  const mainFontPx = Math.round(plaqueH * 0.56);
  ctx.font = `900 ${mainFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#070709';
  ctx.textAlign = 'right';
  ctx.fillText('Fort', midX - Math.round(badgeWidth * 0.02), plaqueTop + plaqueH * 0.44);

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'left';
  ctx.fillText('News', midX + Math.round(badgeWidth * 0.03), plaqueTop + plaqueH * 0.44);

  // Micro tagline along bottom edge
  const upperSlogan = (sloganText || 'INFORMAÇÃO QUE CONECTA VOCÊ').trim().toUpperCase();
  const words = upperSlogan.split(/\s+/);
  const leftTag = words[0] || 'INFORMAÇÃO';
  const rightTag = words.slice(1).join(' ') || 'QUE CONECTA VOCÊ';

  const subFontPx = Math.max(8, Math.round(plaqueH * 0.145));
  ctx.font = `800 ${subFontPx}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#070709';
  ctx.textAlign = 'right';
  ctx.fillText(leftTag, midX - Math.round(badgeWidth * 0.03), botY - Math.round(plaqueH * 0.16), badgeWidth * 0.36);

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'left';
  ctx.fillText(rightTag, midX + Math.round(badgeWidth * 0.015), botY - Math.round(plaqueH * 0.16), badgeWidth * 0.48);

  ctx.restore();
  return waveH + Math.round(badgeWidth * 0.025) + plaqueH;
}

function drawConcentricBroadcastArcs(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radii: number[],
  accentColor: string,
  segments: Array<{ start: number; end: number; color: 'accent' | 'grey'; width: number }>,
  ringsScalePct = 100,
  ringsThicknessPct = 100,
  ringsOpacityPct = 90
) {
  const scaleFactor = Math.max(0.45, Math.min(2.0, ringsScalePct / 100));
  const thickFactor = Math.max(0.45, Math.min(2.0, ringsThicknessPct / 100));
  const alphaFactor = Math.max(0.1, Math.min(1, ringsOpacityPct / 100));

  ctx.save();
  ctx.globalAlpha = alphaFactor;
  ctx.lineCap = 'round';
  radii.forEach((baseR, idx) => {
    const r = baseR * scaleFactor;
    const seg = segments[idx % segments.length];
    const lineW = Math.max(2, seg.width * thickFactor);
    ctx.beginPath();
    ctx.arc(cx, cy, r, seg.start, seg.end);
    ctx.lineWidth = lineW;
    ctx.strokeStyle = seg.color === 'accent' ? accentColor : 'rgba(212, 212, 216, 0.34)';
    ctx.stroke();

    // Secondary opposing echo arc on larger rings
    if (idx % 2 === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, seg.start + Math.PI * 0.95, seg.end + Math.PI * 0.85);
      ctx.lineWidth = Math.max(2, lineW * 0.72);
      ctx.strokeStyle =
        seg.color === 'accent' ? 'rgba(255,255,255,0.18)' : hexToRgba(accentColor, 0.58);
      ctx.stroke();
    }
  });
  ctx.restore();
}

function drawBroadcastBackdropMask(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  maskColor: string,
  maskStyle: BroadcastMaskStyle,
  maskOpacityPct: number
) {
  const alpha = Math.max(0, Math.min(1, maskOpacityPct / 100));
  if (alpha <= 0.01) return;

  ctx.save();
  if (maskStyle === 'solid') {
    ctx.fillStyle = hexToRgba(maskColor, alpha * 0.82);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (maskStyle === 'bottom_fade') {
    const grad = ctx.createLinearGradient(0, H * 0.3, 0, H);
    grad.addColorStop(0, hexToRgba(maskColor, 0));
    grad.addColorStop(0.5, hexToRgba(maskColor, alpha * 0.52));
    grad.addColorStop(1, hexToRgba(maskColor, Math.min(0.98, alpha * 0.96)));
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.3, W, H * 0.7);
    ctx.restore();
    return;
  }

  if (maskStyle === 'top_bottom') {
    const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.36);
    topGrad.addColorStop(0, hexToRgba(maskColor, Math.min(0.94, alpha * 0.9)));
    topGrad.addColorStop(1, hexToRgba(maskColor, 0));
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, H * 0.36);

    const botGrad = ctx.createLinearGradient(0, H * 0.5, 0, H);
    botGrad.addColorStop(0, hexToRgba(maskColor, 0));
    botGrad.addColorStop(0.55, hexToRgba(maskColor, alpha * 0.65));
    botGrad.addColorStop(1, hexToRgba(maskColor, Math.min(0.98, alpha * 0.98)));
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.5, W, H * 0.5);
    ctx.restore();
    return;
  }

  if (maskStyle === 'radial_spotlight') {
    const rad = ctx.createRadialGradient(
      W * 0.5,
      H * 0.45,
      Math.min(W, H) * 0.08,
      W * 0.5,
      H * 0.45,
      Math.max(W, H) * 0.68
    );
    rad.addColorStop(0, hexToRgba(maskColor, alpha * 0.45));
    rad.addColorStop(0.55, hexToRgba(maskColor, alpha * 0.16));
    rad.addColorStop(1, 'rgba(6, 7, 10, 0.72)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  // Default 'vignette': balanced edge vignette + subtle bottom anchoring
  const edgeRad = ctx.createRadialGradient(
    W * 0.5,
    H * 0.46,
    Math.min(W, H) * 0.22,
    W * 0.5,
    H * 0.48,
    Math.max(W, H) * 0.72
  );
  edgeRad.addColorStop(0, hexToRgba(maskColor, alpha * 0.12));
  edgeRad.addColorStop(0.65, hexToRgba(maskColor, alpha * 0.48));
  edgeRad.addColorStop(1, hexToRgba(maskColor, Math.min(0.96, alpha * 0.94)));
  ctx.fillStyle = edgeRad;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawGuestBrandLogo(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  anchor: { x: number; y: number; align: 'left' | 'center' | 'right' },
  maxW: number,
  maxH: number,
  scalePct = 100,
  bgMode: BroadcastGuestLogoBg = 'white_pill',
  accentColor = '#fa6607'
) {
  if (!img) return;
  const scale = Math.max(0.45, Math.min(1.85, scalePct / 100));
  const targetMaxW = maxW * scale;
  const targetMaxH = maxH * scale;
  const ratio = img.width / Math.max(1, img.height);

  let drawW = targetMaxW;
  let drawH = drawW / Math.max(0.25, ratio);
  if (drawH > targetMaxH) {
    drawH = targetMaxH;
    drawW = drawH * ratio;
  }

  const padX = bgMode === 'none' ? 0 : Math.round(Math.max(12, drawW * 0.14));
  const padY = bgMode === 'none' ? 0 : Math.round(Math.max(8, drawH * 0.14));
  const boxW = drawW + padX * 2;
  const boxH = drawH + padY * 2;

  let boxX = anchor.x;
  if (anchor.align === 'center') boxX = anchor.x - boxW / 2;
  else if (anchor.align === 'right') boxX = anchor.x - boxW;
  const boxY = anchor.y - boxH / 2;

  ctx.save();
  if (bgMode !== 'none') {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = bgMode === 'white_pill' ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 16, 21, 0.86)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, Math.min(22, boxH * 0.28));
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle =
      bgMode === 'white_pill' ? 'rgba(0,0,0,0.08)' : hexToRgba(accentColor, 0.55);
    ctx.stroke();
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 14;
  }

  ctx.drawImage(img, boxX + padX, boxY + padY, drawW, drawH);
  ctx.restore();
}

function drawStudioSpeakerPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  fallbackInitial: string,
  box: { x: number; y: number; w: number; h: number },
  options: {
    photoStyle: BroadcastPhotoStyle;
    scalePct: number;
    offsetXPct: number;
    offsetYPct: number;
    accentColor: string;
    fadeBottomStartPct?: number;
    fadeBottomColor?: string;
    fadeBottomAlpha?: number;
    shadowColor?: string;
  }
) {
  const {
    photoStyle,
    scalePct,
    offsetXPct,
    offsetYPct,
    accentColor,
    fadeBottomStartPct = 0.74,
    fadeBottomColor = '#0A0B0E',
    fadeBottomAlpha = 0.98,
  } = options;

  if (photoStyle === 'circle') {
    const radius = Math.min(box.w, box.h) * 0.44 * (scalePct / 100);
    const cx = box.x + box.w / 2 + (offsetXPct / 100) * (box.w * 0.25);
    const cy = box.y + box.h / 2 + (offsetYPct / 100) * (box.h * 0.25);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#18181B';
    ctx.fill();
    ctx.clip();

    if (img) {
      const s = Math.max((radius * 2) / img.width, (radius * 2) / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = '#27272A';
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round(radius * 0.68)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fallbackInitial.slice(0, 2).toUpperCase(), cx, cy);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(5, Math.round(radius * 0.055));
    ctx.strokeStyle = accentColor;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Studio Cutout / Portrait Mode (preserves PNG transparency and frames cleanly without harsh box cuts)
  ctx.save();
  if (img) {
    const aspect = img.width / Math.max(1, img.height);
    const zoom = Math.max(0.55, Math.min(1.85, scalePct / 100));
    let drawH = box.h * zoom;
    let drawW = drawH * aspect;
    if (drawW > box.w * 1.28 * zoom) {
      drawW = box.w * 1.15 * zoom;
      drawH = drawW / Math.max(0.3, aspect);
    }
    const dx = box.x + (box.w - drawW) / 2 + (offsetXPct / 100) * (box.w * 0.32);
    const dy = box.y + (box.h - drawH) + (offsetYPct / 100) * (box.h * 0.25);

    ctx.shadowColor = options.shadowColor || 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.shadowColor = 'transparent';
  } else {
    // Clean studio silhouette placeholder when speaker photo hasn't been uploaded yet
    const cx = box.x + box.w / 2;
    const headR = Math.min(box.w, box.h) * 0.19;
    const headY = box.y + box.h * 0.34;
    ctx.fillStyle = '#1E1F25';
    ctx.beginPath();
    ctx.arc(cx, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, box.y + box.h * 0.85, box.w * 0.38, box.h * 0.34, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(accentColor, 0.55);
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(headR * 0.72)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackInitial.slice(0, 2).toUpperCase(), cx, headY);
  }
  ctx.restore();

  // Smooth bottom blend fade so waist/bottom edge melts seamlessly into the dark broadcast backdrop
  if (fadeBottomStartPct < 0.99 && fadeBottomAlpha > 0.02) {
    const fadeStartY = box.y + box.h * fadeBottomStartPct;
    const fadeEndY = box.y + box.h + 4;
    const grad = ctx.createLinearGradient(0, fadeStartY, 0, fadeEndY);
    grad.addColorStop(0, hexToRgba(fadeBottomColor, 0));
    grad.addColorStop(0.65, hexToRgba(fadeBottomColor, 0.78 * fadeBottomAlpha));
    grad.addColorStop(1, hexToRgba(fadeBottomColor, Math.min(0.99, fadeBottomAlpha)));
    ctx.fillStyle = grad;
    ctx.fillRect(box.x - 40, fadeStartY, box.w + 80, fadeEndY - fadeStartY);
  }
}

function drawProgramBadgeOrGoldTitle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  config: BroadcastRenderConfig
) {
  const { programBadgeStyle, programLogoImg, programLogoScale, programName, hostName, accentColor } =
    config;
  const scale = Math.max(0.55, Math.min(1.65, programLogoScale / 100));

  if (programBadgeStyle === 'none' && !programLogoImg) return;

  if (programLogoImg && programBadgeStyle !== 'gold_title') {
    const ratio = programLogoImg.width / Math.max(1, programLogoImg.height);
    const targetH = Math.min(maxH, maxH * 0.85 * scale);
    let drawW = targetH * ratio;
    let drawH = targetH;
    if (drawW > maxW * scale) {
      drawW = maxW * scale;
      drawH = drawW / Math.max(0.25, ratio);
    }

    if (programBadgeStyle === 'white_pill') {
      const padX = Math.round(drawW * 0.18);
      const padY = Math.round(drawH * 0.16);
      const pillW = drawW + padX * 2;
      const pillH = drawH + padY * 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, Math.min(34, pillH * 0.28));
      ctx.fill();
      ctx.restore();
    }

    ctx.drawImage(programLogoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    return;
  }

  if (programBadgeStyle === 'white_pill') {
    const pillW = Math.min(maxW, Math.round(maxW * 0.84 * scale));
    const pillH = Math.min(maxH, Math.round(maxH * 0.84 * scale));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, Math.min(32, pillH * 0.26));
    ctx.fill();
    ctx.shadowColor = 'transparent';

    const cleanName = (programName || 'FORTNEWS PODCAST').toUpperCase();
    ctx.fillStyle = '#09090B';
    ctx.font = `900 ${Math.round(pillH * 0.26)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapBroadcastLines(ctx, cleanName, pillW - 28).slice(0, 2);
    const lh = Math.round(pillH * 0.29);
    const startY = cy - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, idx) => {
      ctx.fillStyle = idx === 1 ? accentColor : '#09090B';
      ctx.fillText(ln, cx, startY + idx * lh, pillW - 28);
    });
    ctx.restore();
    return;
  }

  // Gold Broadcast Title Style ("PODCAST" + "PROPÓSITO EM AÇÃO" + "com Host")
  ctx.save();
  const titleFontPx = Math.round(maxH * 0.34 * scale);
  const kickerPx = Math.max(12, Math.round(titleFontPx * 0.34));
  const subPx = Math.max(12, Math.round(titleFontPx * 0.32));

  const goldGrad = ctx.createLinearGradient(cx - maxW * 0.35, cy - maxH * 0.3, cx + maxW * 0.35, cy + maxH * 0.3);
  goldGrad.addColorStop(0, '#FDE68A');
  goldGrad.addColorStop(0.4, '#D4AF37');
  goldGrad.addColorStop(0.75, '#FEF08A');
  goldGrad.addColorStop(1, '#B4831D');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#EAB308';
  ctx.font = `700 ${kickerPx}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.fillText('P O D C A S T', cx, cy - maxH * 0.38);

  ctx.font = `900 ${titleFontPx}px "Plus Jakarta Sans", Impact, sans-serif`;
  const lines = wrapBroadcastLines(
    ctx,
    (programName || 'PROPÓSITO EM AÇÃO').toUpperCase(),
    maxW
  ).slice(0, 2);
  const lineStep = Math.round(titleFontPx * 1.02);
  const blockCenterY = cy - (lines.length === 2 ? lineStep * 0.08 : 0);

  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = goldGrad;
  lines.forEach((ln, i) => {
    const ly = blockCenterY + (i - (lines.length - 1) / 2) * lineStep;
    ctx.fillText(ln, cx, ly, maxW);
  });
  ctx.shadowColor = 'transparent';

  if (hostName.trim()) {
    ctx.fillStyle = '#F3E8C8';
    ctx.font = `500 ${subPx}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillText(`com ${hostName.trim()}`, cx, cy + maxH * 0.41, maxW);
  }
  ctx.restore();
}

export function renderFortNewsBroadcastCanvas(
  ctx: CanvasRenderingContext2D,
  config: BroadcastRenderConfig
) {
  const {
    W,
    H,
    template,
    accentColor,
    bgColor,
    useStudioBgPhoto,
    bgImg,
    photoZoom,
    scrimOpacity,
    showTopBrandBadge,
    brandLogoImg,
    useCustomTopBrandLogo,
    sloganText,
    programName,
    headlineLine1,
    headlineLine2,
    headlineSize,
    namesLine,
    roleLine,
    showDateTag,
    dateLine,
    channelLine,
    showFooterSlogan,
    personCount,
    swapSides,
    photoStyle,
    hostName,
    hostImg,
    hostScale,
    hostOffsetX,
    hostOffsetY,
    guestName,
    guestRole,
    guestImg,
    guestScale,
    guestOffsetX,
    guestOffsetY,
    showRings,
    ringsScale = 100,
    ringsThickness = 100,
    ringsOpacity = 90,
    ringsOffsetY = 0,
    showWaveBars,
    showCornerBrackets,
    maskColor = '#0B0C10',
    maskStyle = 'vignette',
    maskOpacity = 78,
    portraitFadeOpacity = 95,
    showGuestLogo = false,
    guestLogoImg = null,
    guestLogoScale = 100,
    guestLogoPosition = 'near_guest',
    guestLogoBg = 'white_pill',
    textPosV = 'auto',
    textAlign = 'auto',
    textOffsetX = 0,
    textOffsetY = 0,
  } = config;

  const isVertical = H > W * 1.05;
  const isTall916 = H / W >= 1.5;
  const baseDark = bgColor && bgColor !== '#FFFFFF' ? bgColor : '#0B0C10';
  const effectiveMaskColor = maskColor || baseDark;
  const portraitFadeAlpha = Math.max(0, Math.min(1, portraitFadeOpacity / 100));
  const ringsShiftY = (ringsOffsetY / 100) * (H * 0.22);
  const unitX = isVertical ? W / 1080 : W / 1280;
  const unitY = isVertical ? H / 1920 : H / 720;

  // ==================== 1. STUDIO BACKDROP & MASKING ====================
  ctx.fillStyle = baseDark;
  ctx.fillRect(0, 0, W, H);

  if (useStudioBgPhoto && bgImg) {
    const scale = Math.max(W / bgImg.width, H / bgImg.height) * (photoZoom / 100);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);

    const photoScrimAlpha = Math.min(0.95, Math.max(0.15, (maskOpacity ?? scrimOpacity) / 100));
    drawBroadcastBackdropMask(ctx, W, H, effectiveMaskColor, maskStyle, photoScrimAlpha * 100);
  } else {
    // Organic studio curves + dark architectural grid matching the reference attachments
    ctx.save();
    ctx.fillStyle = '#121318';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W * 0.55, 0);
    ctx.bezierCurveTo(W * 0.42, H * 0.36, W * 0.25, H * 0.45, 0, H * 0.38);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = Math.max(1, 1.5 * unitX);
    for (let gx = Math.round(W * 0.22); gx < W; gx += Math.round(W * 0.26)) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = Math.round(H * 0.28); gy < H; gy += Math.round(H * 0.36)) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }
    ctx.restore();

    drawBroadcastBackdropMask(ctx, W, H, effectiveMaskColor, maskStyle, maskOpacity);
  }

  // Resolve Speaker Slots (supporting swapSides & personCount = 1 or 2)
  const primaryLeft = swapSides
    ? {
        name: guestName,
        role: guestRole,
        img: guestImg,
        scale: guestScale,
        ox: guestOffsetX,
        oy: guestOffsetY,
      }
    : {
        name: hostName,
        role: '',
        img: hostImg,
        scale: hostScale,
        ox: hostOffsetX,
        oy: hostOffsetY,
      };
  const secondaryRight = swapSides
    ? {
        name: hostName,
        role: '',
        img: hostImg,
        scale: hostScale,
        ox: hostOffsetX,
        oy: hostOffsetY,
      }
    : {
        name: guestName,
        role: guestRole,
        img: guestImg,
        scale: guestScale,
        ox: guestOffsetX,
        oy: guestOffsetY,
      };

  const upperNames =
    namesLine.trim() ||
    (personCount === 1
      ? (guestName || hostName || 'CONVIDADO ESPECIAL').toUpperCase()
      : `${(hostName || 'APRESENTADOR').toUpperCase()} E ${(guestName || 'CONVIDADO').toUpperCase()}`);
  const upperSlogan = (sloganText || 'INFORMAÇÃO QUE CONECTA VOCÊ').trim().toUpperCase();
  const upperLine1 = (headlineLine1 || '').trim().toUpperCase();
  const upperLine2 = (headlineLine2 || '').trim().toUpperCase();
  const upperRole = (roleLine || '').trim().toUpperCase();

  // ==================== 2. GRAPHIC BROADCAST ARCS & WAVEFORMS ====================
  if (showRings) {
    if (isVertical) {
      if (template === 'solo_right') {
        drawConcentricBroadcastArcs(
          ctx,
          W * 0.5,
          H * 0.62 + ringsShiftY,
          [240 * unitX, 315 * unitX, 390 * unitX, 465 * unitX],
          accentColor,
          [
            { start: -Math.PI * 0.9, end: Math.PI * 0.1, color: 'accent', width: 9 * unitX },
            { start: -Math.PI * 0.65, end: Math.PI * 0.35, color: 'grey', width: 11 * unitX },
            { start: -Math.PI * 0.85, end: Math.PI * 0.05, color: 'accent', width: 8 * unitX },
            { start: -Math.PI * 0.55, end: Math.PI * 0.25, color: 'grey', width: 14 * unitX },
          ],
          ringsScale,
          ringsThickness,
          ringsOpacity
        );
      } else {
        // Vertical Duo concentric semi-circular arcs behind speakers
        drawConcentricBroadcastArcs(
          ctx,
          W * 0.5,
          H * 0.64 + ringsShiftY,
          [250 * unitX, 330 * unitX, 410 * unitX, 490 * unitX],
          accentColor,
          [
            { start: Math.PI * 1.02, end: Math.PI * 1.98, color: 'accent', width: 10 * unitX },
            { start: Math.PI * 1.05, end: Math.PI * 1.95, color: 'grey', width: 12 * unitX },
            { start: Math.PI * 1.08, end: Math.PI * 1.92, color: 'accent', width: 9 * unitX },
            { start: Math.PI * 1.12, end: Math.PI * 1.88, color: 'grey', width: 7 * unitX },
          ],
          ringsScale,
          ringsThickness,
          ringsOpacity
        );
      }
    } else {
      // 16:9 Horizontal Broadcast Rings
      if (template === 'solo_right') {
        drawConcentricBroadcastArcs(
          ctx,
          W * 0.77,
          H * 0.54 + ringsShiftY,
          [175 * unitX, 235 * unitX, 295 * unitX, 355 * unitX],
          accentColor,
          [
            { start: -Math.PI * 0.85, end: Math.PI * 0.45, color: 'grey', width: 12 * unitX },
            { start: -Math.PI * 1.15, end: -Math.PI * 0.15, color: 'accent', width: 8 * unitX },
            { start: Math.PI * 0.6, end: Math.PI * 1.85, color: 'grey', width: 14 * unitX },
            { start: -Math.PI * 0.7, end: Math.PI * 0.3, color: 'accent', width: 7 * unitX },
          ],
          ringsScale,
          ringsThickness,
          ringsOpacity
        );
      } else {
        // Left & Right radiating arcs (Attachments #1, #5, #6, #8)
        drawConcentricBroadcastArcs(
          ctx,
          W * 0.15,
          H * 0.68 + ringsShiftY,
          [145 * unitX, 198 * unitX, 250 * unitX, 305 * unitX],
          accentColor,
          [
            { start: -Math.PI * 0.85, end: -Math.PI * 0.05, color: 'accent', width: 11 * unitX },
            { start: -Math.PI * 0.9, end: -Math.PI * 0.1, color: 'grey', width: 12 * unitX },
            { start: -Math.PI * 0.75, end: Math.PI * 0.05, color: 'accent', width: 9 * unitX },
            { start: -Math.PI * 0.8, end: -Math.PI * 0.2, color: 'grey', width: 7 * unitX },
          ],
          ringsScale,
          ringsThickness,
          ringsOpacity
        );
        drawConcentricBroadcastArcs(
          ctx,
          W * 0.84,
          H * 0.48 + ringsShiftY,
          [160 * unitX, 220 * unitX, 280 * unitX, 340 * unitX],
          accentColor,
          [
            { start: Math.PI * 0.5, end: Math.PI * 1.6, color: 'grey', width: 16 * unitX },
            { start: Math.PI * 0.8, end: Math.PI * 1.85, color: 'accent', width: 9 * unitX },
            { start: Math.PI * 0.65, end: Math.PI * 1.55, color: 'grey', width: 18 * unitX },
            { start: -Math.PI * 0.35, end: Math.PI * 0.65, color: 'grey', width: 12 * unitX },
          ],
          ringsScale,
          ringsThickness,
          ringsOpacity
        );
      }
    }
  }

  if (showWaveBars && !isVertical) {
    if (template === 'duo_split_right') {
      drawHorizontalAudioWave(
        ctx,
        W * 0.76,
        H * 0.31,
        W * 0.56,
        H * 0.14,
        'rgba(212,212,216,0.45)',
        'rgba(212,212,216,0.45)',
        39
      );
      drawHorizontalAudioWave(
        ctx,
        W * 0.35,
        H * 0.62,
        W * 0.54,
        H * 0.13,
        accentColor,
        accentColor,
        41
      );
    } else if (template === 'duo_center') {
      drawHorizontalAudioWave(
        ctx,
        W * 0.78,
        H * 0.36,
        W * 0.42,
        H * 0.14,
        accentColor,
        accentColor,
        35
      );
      drawHorizontalAudioWave(
        ctx,
        W * 0.24,
        H * 0.78,
        W * 0.18,
        H * 0.12,
        'rgba(212,212,216,0.42)',
        'rgba(212,212,216,0.42)',
        17
      );
    }
  }

  // Optional Subtle Tech Corner Frame Lines (Attachment #3)
  if (showCornerBrackets) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.5, 2 * unitX);
    const pad = Math.round(W * 0.042);
    const arm = Math.round(W * 0.09);
    // Top-left
    ctx.beginPath();
    ctx.moveTo(pad, pad + arm);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + arm, pad);
    ctx.stroke();
    // Bottom-right
    ctx.beginPath();
    ctx.moveTo(W - pad - arm, H - pad);
    ctx.lineTo(W - pad, H - pad);
    ctx.lineTo(W - pad, H - pad - arm);
    ctx.stroke();
    ctx.restore();
  }

  // ==================== 3. RENDER BY ORIENTATION & ARCHETYPE ====================

  // ------------------------------------------------------------------
  // A) VERTICAL FORMATS (9:16 1080×1920 OR 4:5 1080×1350)
  // ------------------------------------------------------------------
  if (isVertical) {
    let cursorY = Math.round(H * 0.032);
    const shiftX = (textOffsetX / 100) * (W * 0.22);
    const shiftY = (textOffsetY / 100) * (H * 0.22);
    const resolvedVAlign: 'left' | 'center' | 'right' =
      textAlign === 'auto' ? 'center' : textAlign;
    const textAnchorX =
      (resolvedVAlign === 'left'
        ? Math.round(W * 0.065)
        : resolvedVAlign === 'right'
          ? Math.round(W * 0.935)
          : W / 2) + shiftX;
    const maxTextW = W * 0.88;
    const useCustomVerticalFlow = textPosV !== 'auto';

    if (showTopBrandBadge) {
      const badgeW = Math.round(W * 0.42);
      const badgeH = drawFortNewsBroadcastBadge(
        ctx,
        W / 2,
        cursorY,
        badgeW,
        accentColor,
        upperSlogan,
        brandLogoImg,
        useCustomTopBrandLogo
      );
      cursorY += badgeH + Math.round(H * 0.02);
    }

    // Program Logo/Gold Title when duo_center
    if (template === 'duo_center' && config.programBadgeStyle !== 'none') {
      const progBoxH = Math.round(
        H * (useCustomVerticalFlow && textPosV === 'top' ? 0.1 : isTall916 ? 0.135 : 0.145)
      );
      drawProgramBadgeOrGoldTitle(
        ctx,
        W / 2,
        cursorY + progBoxH / 2,
        W * 0.78,
        progBoxH,
        config
      );
      cursorY += progBoxH + Math.round(H * 0.012);
    }

    // Helper to draw full vertical typography stack at any Y
    const headPxV = Math.round(
      Math.max(46, headlineSize * (useCustomVerticalFlow ? 1.25 : 1.48)) *
        unitX *
        (isTall916 ? 1 : 0.85)
    );
    const namesPxV = Math.round((isTall916 ? 50 : 42) * unitX);
    const rolePxV = Math.round((isTall916 ? 33 : 27) * unitX);
    const datePxV = Math.round((isTall916 ? 40 : 34) * unitX);
    const chPxV = Math.round((isTall916 ? 30 : 24) * unitX);

    const measureVerticalStack = () => {
      ctx.save();
      ctx.font = `900 ${headPxV}px "Plus Jakarta Sans", Impact, sans-serif`;
      const l1 = upperLine1 ? wrapBroadcastLines(ctx, upperLine1, maxTextW).slice(0, 2) : [];
      const l2 = upperLine2 ? wrapBroadcastLines(ctx, upperLine2, maxTextW).slice(0, 2) : [];
      ctx.font = `900 ${namesPxV}px "Plus Jakarta Sans", Inter, sans-serif`;
      const nLines = wrapBroadcastLines(ctx, upperNames, maxTextW).slice(0, 2);
      ctx.restore();

      let totalH =
        l1.length * Math.round(headPxV * 1.06) +
        l2.length * Math.round(headPxV * 1.06) +
        (l1.length + l2.length > 0 ? Math.round(H * 0.012) : 0) +
        nLines.length * Math.round(namesPxV * 1.12);
      if (upperRole) totalH += 4 + Math.round(rolePxV * 1.32);
      if (showDateTag && dateLine.trim()) totalH += 8 + Math.round(datePxV * 1.24);
      if (showDateTag && channelLine.trim()) totalH += 4 + Math.round(chPxV * 1.25);
      return { l1, l2, nLines, totalH };
    };

    const drawVerticalStack = (startY: number) => {
      const { l1, l2, nLines, totalH } = measureVerticalStack();
      let y = startY;
      ctx.save();
      ctx.textAlign = resolvedVAlign;
      ctx.textBaseline = 'top';
      ctx.shadowColor = 'rgba(0,0,0,0.72)';
      ctx.shadowBlur = 14;

      if (l1.length > 0) {
        ctx.font = `900 ${headPxV}px "Plus Jakarta Sans", Impact, sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        for (const ln of l1) {
          ctx.fillText(ln, textAnchorX, y, maxTextW);
          y += Math.round(headPxV * 1.06);
        }
      }
      if (l2.length > 0) {
        ctx.font = `900 ${headPxV}px "Plus Jakarta Sans", Impact, sans-serif`;
        ctx.fillStyle = accentColor;
        for (const ln of l2) {
          ctx.fillText(ln, textAnchorX, y, maxTextW);
          y += Math.round(headPxV * 1.06);
        }
      }
      if (l1.length + l2.length > 0) {
        y += Math.round(H * 0.012);
      }

      ctx.font = `900 ${namesPxV}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      for (const ln of nLines) {
        ctx.fillText(ln, textAnchorX, y, maxTextW);
        y += Math.round(namesPxV * 1.12);
      }

      if (upperRole) {
        ctx.fillStyle = template === 'duo_split_right' ? '#D4D4D8' : accentColor;
        ctx.font = `700 ${rolePxV}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillText(upperRole, textAnchorX, y + 4, maxTextW);
        y += Math.round(rolePxV * 1.32);
      }

      if (showDateTag && (dateLine.trim() || channelLine.trim())) {
        if (dateLine.trim()) {
          ctx.fillStyle = template === 'duo_split_right' ? '#FFFFFF' : accentColor;
          ctx.font = `900 ${datePxV}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.fillText(dateLine.trim().toUpperCase(), textAnchorX, y + 8, maxTextW);
          y += Math.round(datePxV * 1.24);
        }
        if (channelLine.trim()) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `800 ${chPxV}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.fillText(channelLine.trim().toUpperCase(), textAnchorX, y + 4, maxTextW);
          y += Math.round(chPxV * 1.25);
        }
      }

      ctx.restore();
      return { endY: y, totalH };
    };

    if (useCustomVerticalFlow) {
      const stackMetrics = measureVerticalStack();
      const footerReserve = showFooterSlogan ? Math.round(H * 0.075) : Math.round(H * 0.035);
      let portraitTop = Math.max(cursorY, Math.round(H * 0.25));
      let portraitBottom = H - Math.round(H * 0.08);
      let topDoneEndY = cursorY;

      if (textPosV === 'top') {
        const topStartY = Math.max(Math.round(H * 0.04), cursorY + shiftY);
        const res = drawVerticalStack(topStartY);
        topDoneEndY = res.endY;
        portraitTop = Math.min(H - 380, Math.max(Math.round(H * 0.34), topDoneEndY + Math.round(H * 0.018)));
      }

      const portraitH = Math.max(340, portraitBottom - portraitTop);
      if (personCount === 1 || template === 'solo_right') {
        const soloSpeaker = secondaryRight.img ? secondaryRight : primaryLeft;
        drawStudioSpeakerPortrait(
          ctx,
          soloSpeaker.img,
          soloSpeaker.name || 'FN',
          {
            x: Math.round(W * 0.1),
            y: portraitTop,
            w: Math.round(W * 0.8),
            h: portraitH,
          },
          {
            photoStyle,
            scalePct: soloSpeaker.scale,
            offsetXPct: soloSpeaker.ox,
            offsetYPct: soloSpeaker.oy,
            accentColor,
            fadeBottomStartPct: textPosV === 'bottom' ? 0.52 : 0.78,
            fadeBottomColor: baseDark,
            fadeBottomAlpha: portraitFadeAlpha,
          }
        );
      } else {
        drawStudioSpeakerPortrait(
          ctx,
          primaryLeft.img,
          primaryLeft.name || 'H1',
          { x: Math.round(-W * 0.02), y: portraitTop, w: Math.round(W * 0.54), h: portraitH },
          {
            photoStyle,
            scalePct: primaryLeft.scale,
            offsetXPct: primaryLeft.ox,
            offsetYPct: primaryLeft.oy,
            accentColor,
            fadeBottomStartPct: textPosV === 'bottom' ? 0.52 : 0.78,
            fadeBottomColor: baseDark,
            fadeBottomAlpha: portraitFadeAlpha,
          }
        );
        drawStudioSpeakerPortrait(
          ctx,
          secondaryRight.img,
          secondaryRight.name || 'G1',
          { x: Math.round(W * 0.48), y: portraitTop, w: Math.round(W * 0.54), h: portraitH },
          {
            photoStyle,
            scalePct: secondaryRight.scale,
            offsetXPct: secondaryRight.ox,
            offsetYPct: secondaryRight.oy,
            accentColor: '#D4AF37',
            fadeBottomStartPct: textPosV === 'bottom' ? 0.52 : 0.78,
            fadeBottomColor: baseDark,
            fadeBottomAlpha: portraitFadeAlpha,
          }
        );
      }

      let ty = topDoneEndY;
      if (textPosV === 'center') {
        const centerStartY = Math.max(
          cursorY,
          Math.min(H - footerReserve - stackMetrics.totalH, Math.round((H - stackMetrics.totalH) * 0.52 + shiftY))
        );
        const scrimPad = Math.round(H * 0.045);
        const midGrad = ctx.createLinearGradient(0, centerStartY - scrimPad, 0, centerStartY + stackMetrics.totalH + scrimPad);
        midGrad.addColorStop(0, hexToRgba(baseDark, 0));
        midGrad.addColorStop(0.25, hexToRgba(baseDark, 0.84));
        midGrad.addColorStop(0.75, hexToRgba(baseDark, 0.84));
        midGrad.addColorStop(1, hexToRgba(baseDark, 0));
        ctx.fillStyle = midGrad;
        ctx.fillRect(0, centerStartY - scrimPad, W, stackMetrics.totalH + scrimPad * 2);
        ty = drawVerticalStack(centerStartY).endY;
      } else if (textPosV === 'bottom') {
        const botStartY = Math.max(
          cursorY,
          Math.min(H - footerReserve - stackMetrics.totalH, Math.round(H - footerReserve - stackMetrics.totalH - Math.round(H * 0.02) + shiftY))
        );
        const scrimStart = Math.max(0, botStartY - Math.round(H * 0.14));
        const botGrad = ctx.createLinearGradient(0, scrimStart, 0, H);
        botGrad.addColorStop(0, hexToRgba(baseDark, 0));
        botGrad.addColorStop(0.38, hexToRgba(baseDark, 0.86));
        botGrad.addColorStop(0.75, hexToRgba(baseDark, 0.96));
        botGrad.addColorStop(1, hexToRgba(baseDark, 0.99));
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, scrimStart, W, H - scrimStart);
        ty = drawVerticalStack(botStartY).endY;
      } else {
        // 'top' already drawn above portraits — ensure footer readability strip
        const botGrad = ctx.createLinearGradient(0, H - Math.round(H * 0.16), 0, H);
        botGrad.addColorStop(0, hexToRgba(baseDark, 0));
        botGrad.addColorStop(0.7, hexToRgba(baseDark, 0.88));
        botGrad.addColorStop(1, hexToRgba(baseDark, 0.96));
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, H - Math.round(H * 0.16), W, Math.round(H * 0.16));
      }

      if (showFooterSlogan) {
        ctx.save();
        const slogPx = Math.round((isTall916 ? 30 : 24) * unitX);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${slogPx}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(upperSlogan, W / 2, H - Math.round(H * 0.025), W * 0.9);
        ctx.restore();
      }

      // Guest Company / Brand Logo in Vertical Mode
      if (showGuestLogo && guestLogoImg) {
        const maxLogoW = Math.round(230 * unitX);
        const maxLogoH = Math.round(92 * unitX);
        let anchor: { x: number; y: number; align: 'left' | 'center' | 'right' } = {
          x: Math.round(W * 0.94),
          y: Math.round(H * 0.65),
          align: 'right',
        };
        if (guestLogoPosition === 'top_right') {
          anchor = { x: Math.round(W * 0.94), y: Math.round(H * 0.075), align: 'right' };
        } else if (guestLogoPosition === 'bottom_corner') {
          anchor = { x: Math.round(W * 0.94), y: Math.round(H * 0.935), align: 'right' };
        } else if (guestLogoPosition === 'center_below') {
          anchor = { x: W / 2, y: Math.min(H * 0.9, ty + Math.round(42 * unitX)), align: 'center' };
        } else {
          anchor =
            personCount === 1 || template === 'solo_right'
              ? { x: Math.round(W * 0.92), y: Math.round(H * 0.64), align: 'right' }
              : swapSides
                ? { x: Math.round(W * 0.06), y: Math.round(H * 0.64), align: 'left' }
                : { x: Math.round(W * 0.94), y: Math.round(H * 0.64), align: 'right' };
        }
        drawGuestBrandLogo(
          ctx,
          guestLogoImg,
          anchor,
          maxLogoW,
          maxLogoH,
          guestLogoScale,
          guestLogoBg,
          accentColor
        );
      }
      return;
    }

    // Default 'auto' Vertical Composition
    if (template !== 'duo_center' && (upperLine1 || upperLine2)) {
      const headPx = Math.round(
        Math.max(52, headlineSize * 1.48) * unitX * (isTall916 ? 1 : 0.85)
      );
      ctx.save();
      ctx.textAlign = resolvedVAlign;
      ctx.textBaseline = 'top';
      ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
      const maxTW = W * 0.88;

      if (upperLine1) {
        const l1Lines = wrapBroadcastLines(ctx, upperLine1, maxTW).slice(0, 2);
        for (const ln of l1Lines) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(ln, textAnchorX, cursorY + shiftY, maxTW);
          cursorY += Math.round(headPx * 1.06);
        }
      }
      if (upperLine2) {
        const l2Lines = wrapBroadcastLines(ctx, upperLine2, maxTW).slice(0, 2);
        for (const ln of l2Lines) {
          ctx.fillStyle = accentColor;
          ctx.fillText(ln, textAnchorX, cursorY + shiftY, maxTW);
          cursorY += Math.round(headPx * 1.06);
        }
      }
      ctx.restore();
      cursorY += Math.round(H * 0.012);
    }

    // Optional Solo Guest Name / Show Name above portrait in solo_right vertical
    if (template === 'solo_right') {
      ctx.save();
      ctx.textAlign = resolvedVAlign;
      ctx.textBaseline = 'top';
      ctx.fillStyle = accentColor;
      ctx.font = `900 ${Math.round(44 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(
        (guestName || hostName || 'CONVIDADO').toUpperCase(),
        textAnchorX,
        cursorY + shiftY,
        W * 0.88
      );
      cursorY += Math.round(52 * unitX);
      ctx.restore();
    }

    // Portraits Area in Middle-Lower Band
    const textFooterReserve = Math.round(H * (isTall916 ? 0.255 : 0.28));
    const portraitTop = Math.max(cursorY, Math.round(H * 0.29));
    const portraitBottom = H - Math.round(H * 0.08);
    const portraitH = Math.max(360, portraitBottom - portraitTop);

    if (personCount === 1 || template === 'solo_right') {
      const soloSpeaker = secondaryRight.img ? secondaryRight : primaryLeft;
      drawStudioSpeakerPortrait(
        ctx,
        soloSpeaker.img,
        soloSpeaker.name || 'FN',
        {
          x: Math.round(W * 0.1),
          y: portraitTop,
          w: Math.round(W * 0.8),
          h: portraitH,
        },
        {
          photoStyle,
          scalePct: soloSpeaker.scale,
          offsetXPct: soloSpeaker.ox,
          offsetYPct: soloSpeaker.oy,
          accentColor,
          fadeBottomStartPct: 0.56,
          fadeBottomColor: baseDark,
          fadeBottomAlpha: portraitFadeAlpha,
        }
      );
    } else {
      // Side-by-side Dual Portraits
      const leftBox = {
        x: Math.round(-W * 0.02),
        y: portraitTop,
        w: Math.round(W * 0.54),
        h: portraitH,
      };
      const rightBox = {
        x: Math.round(W * 0.48),
        y: portraitTop,
        w: Math.round(W * 0.54),
        h: portraitH,
      };
      drawStudioSpeakerPortrait(ctx, primaryLeft.img, primaryLeft.name || 'H1', leftBox, {
        photoStyle,
        scalePct: primaryLeft.scale,
        offsetXPct: primaryLeft.ox,
        offsetYPct: primaryLeft.oy,
        accentColor,
        fadeBottomStartPct: 0.54,
        fadeBottomColor: baseDark,
        fadeBottomAlpha: portraitFadeAlpha,
      });
      drawStudioSpeakerPortrait(ctx, secondaryRight.img, secondaryRight.name || 'G1', rightBox, {
        photoStyle,
        scalePct: secondaryRight.scale,
        offsetXPct: secondaryRight.ox,
        offsetYPct: secondaryRight.oy,
        accentColor: '#D4AF37',
        fadeBottomStartPct: 0.54,
        fadeBottomColor: baseDark,
        fadeBottomAlpha: portraitFadeAlpha,
      });
    }

    // Deep Bottom Dark Scrim over lower third for razor-sharp typography (Attachments #2, #7)
    const scrimStrength = Math.max(0.15, Math.min(1, portraitFadeAlpha));
    const scrimStart = H - textFooterReserve - Math.round(H * 0.14);
    const botGrad = ctx.createLinearGradient(0, scrimStart, 0, H);
    botGrad.addColorStop(0, hexToRgba(baseDark, 0));
    botGrad.addColorStop(0.38, hexToRgba(baseDark, 0.84 * scrimStrength));
    botGrad.addColorStop(0.75, hexToRgba(baseDark, 0.96 * scrimStrength));
    botGrad.addColorStop(1, hexToRgba(baseDark, 0.99 * scrimStrength));
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, scrimStart, W, H - scrimStart);

    // Bottom Typography Stack
    let ty = H - textFooterReserve + shiftY;
    const maxBottomW = W * 0.9;
    ctx.save();
    ctx.textAlign = resolvedVAlign;
    ctx.textBaseline = 'top';

    // If duo_center had headline lines that haven't been shown yet, show concise headline
    if (template === 'duo_center' && (upperLine1 || upperLine2)) {
      const subHead = [upperLine1, upperLine2].filter(Boolean).join(' ');
      const shPx = Math.round(32 * unitX);
      ctx.fillStyle = accentColor;
      ctx.font = `800 ${shPx}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(subHead, textAnchorX, ty, maxBottomW);
      ty += Math.round(shPx * 1.28);
    }

    // Names Line (Wrapped up to 2 bold lines)
    const namesPx = Math.round((isTall916 ? 52 : 44) * unitX);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${namesPx}px "Plus Jakarta Sans", Inter, sans-serif`;
    const nameLines = wrapBroadcastLines(ctx, upperNames, maxBottomW).slice(0, 2);
    for (const ln of nameLines) {
      ctx.fillText(ln, textAnchorX, ty, maxBottomW);
      ty += Math.round(namesPx * 1.12);
    }

    // Role / Guest Credential
    if (upperRole) {
      const rolePx = Math.round((isTall916 ? 34 : 28) * unitX);
      ctx.fillStyle = template === 'duo_split_right' ? '#D4D4D8' : accentColor;
      ctx.font = `700 ${rolePx}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(upperRole, textAnchorX, ty + 4, maxBottomW);
      ty += Math.round(rolePx * 1.32);
    }

    // Date & Time + Live Channel Tag
    if (showDateTag && (dateLine.trim() || channelLine.trim())) {
      const datePx = Math.round((isTall916 ? 44 : 36) * unitX);
      if (dateLine.trim()) {
        ctx.fillStyle = template === 'duo_split_right' ? '#FFFFFF' : accentColor;
        ctx.font = `900 ${datePx}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillText(dateLine.trim().toUpperCase(), textAnchorX, ty + 8, maxBottomW);
        ty += Math.round(datePx * 1.24);
      }
      if (channelLine.trim()) {
        const chPx = Math.round((isTall916 ? 32 : 26) * unitX);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${chPx}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillText(channelLine.trim().toUpperCase(), textAnchorX, ty + 4, maxBottomW);
        ty += Math.round(chPx * 1.25);
      }
    }

    if (showFooterSlogan) {
      const slogPx = Math.round((isTall916 ? 30 : 24) * unitX);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${slogPx}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(upperSlogan, W / 2, H - Math.round(H * 0.025), maxBottomW);
    }
    ctx.restore();

    // Guest Company / Brand Logo in Vertical Mode
    if (showGuestLogo && guestLogoImg) {
      const maxLogoW = Math.round(230 * unitX);
      const maxLogoH = Math.round(92 * unitX);
      let anchor: { x: number; y: number; align: 'left' | 'center' | 'right' } = {
        x: Math.round(W * 0.94),
        y: Math.round(H * 0.65),
        align: 'right',
      };
      if (guestLogoPosition === 'top_right') {
        anchor = { x: Math.round(W * 0.94), y: Math.round(H * 0.075), align: 'right' };
      } else if (guestLogoPosition === 'bottom_corner') {
        anchor = { x: Math.round(W * 0.94), y: Math.round(H * 0.935), align: 'right' };
      } else if (guestLogoPosition === 'center_below') {
        anchor = { x: W / 2, y: Math.min(H * 0.9, ty + Math.round(42 * unitX)), align: 'center' };
      } else {
        // near_guest
        anchor =
          personCount === 1 || template === 'solo_right'
            ? { x: Math.round(W * 0.92), y: Math.round(H * 0.64), align: 'right' }
            : swapSides
              ? { x: Math.round(W * 0.06), y: Math.round(H * 0.64), align: 'left' }
              : { x: Math.round(W * 0.94), y: Math.round(H * 0.64), align: 'right' };
      }
      drawGuestBrandLogo(
        ctx,
        guestLogoImg,
        anchor,
        maxLogoW,
        maxLogoH,
        guestLogoScale,
        guestLogoBg,
        accentColor
      );
    }
    return;
  }

  // ------------------------------------------------------------------
  // B) HORIZONTAL 16:9 FORMATS (1280×720 / 1920×1080)
  // ------------------------------------------------------------------
  const shiftHX = (textOffsetX / 100) * (W * 0.24);
  const shiftHY = (textOffsetY / 100) * (H * 0.26);

  // Top-Left FortNews Slanted Broadcast Badge
  if (showTopBrandBadge) {
    const badgeW = Math.round(W * 0.255);
    const padLeft = Math.round(W * 0.036);
    const padTop = Math.round(H * 0.035);
    drawFortNewsBroadcastBadge(
      ctx,
      padLeft + badgeW / 2,
      padTop,
      badgeW,
      accentColor,
      upperSlogan,
      brandLogoImg,
      useCustomTopBrandLogo
    );
  }

  // ARCHETYPE 1: SOLO RIGHT (Attachment #4 - Capa_Roque)
  if (template === 'solo_right' || personCount === 1) {
    const soloSpeaker = secondaryRight.img ? secondaryRight : primaryLeft;
    drawStudioSpeakerPortrait(
      ctx,
      soloSpeaker.img,
      soloSpeaker.name || 'FN',
      {
        x: Math.round(W * 0.54),
        y: Math.round(H * 0.04),
        w: Math.round(W * 0.44),
        h: Math.round(H * 0.96),
      },
      {
        photoStyle,
        scalePct: soloSpeaker.scale,
        offsetXPct: soloSpeaker.ox,
        offsetYPct: soloSpeaker.oy,
        accentColor,
        fadeBottomStartPct: 0.88,
        fadeBottomColor: baseDark,
        fadeBottomAlpha: portraitFadeAlpha,
      }
    );

    const leftX = Math.round(W * 0.052);
    const maxSoloW = Math.round(W * 0.51);
    const resolvedAlign: 'left' | 'center' | 'right' =
      textAlign === 'auto' ? 'left' : textAlign;
    const anchorX =
      (resolvedAlign === 'left'
        ? leftX
        : resolvedAlign === 'center'
          ? W * 0.5
          : Math.round(W * 0.952)) + shiftHX;

    const headPx = Math.round(Math.min(84, Math.max(38, headlineSize * 1.15)) * unitX);
    const guestPx = Math.round(48 * unitX);
    const progPx = Math.round(34 * unitX);
    ctx.save();
    ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
    const l1 = upperLine1 ? wrapBroadcastLines(ctx, upperLine1, maxSoloW).slice(0, 2) : [];
    const l2 = upperLine2 ? wrapBroadcastLines(ctx, upperLine2, maxSoloW).slice(0, 2) : [];
    ctx.restore();

    let blockH =
      l1.length * Math.round(headPx * 1.08) +
      l2.length * Math.round(headPx * 1.08) +
      Math.round(H * 0.02) +
      Math.round(guestPx * 1.24) +
      Math.round(progPx * 1.35);
    if (upperRole) blockH += Math.round(30 * unitX);
    if (showDateTag && dateLine.trim()) blockH += Math.round(34 * unitX);

    const defaultSoloY = Math.round(H * (showTopBrandBadge ? 0.27 : 0.14));
    let ty =
      textPosV === 'top'
        ? Math.round(H * (showTopBrandBadge && resolvedAlign === 'left' ? 0.24 : 0.065))
        : textPosV === 'center'
          ? Math.round((H - blockH) * 0.5)
          : textPosV === 'bottom'
            ? Math.round(H - Math.round(H * 0.115) - blockH)
            : defaultSoloY;
    ty = Math.max(Math.round(H * 0.04), Math.min(Math.round(H * 0.88 - blockH), ty + shiftHY));

    if (
      textPosV !== 'auto' ||
      resolvedAlign !== 'left' ||
      Math.abs(textOffsetX) > 5 ||
      Math.abs(textOffsetY) > 5
    ) {
      const glowCenterX =
        resolvedAlign === 'left'
          ? anchorX + maxSoloW * 0.42
          : resolvedAlign === 'right'
            ? anchorX - maxSoloW * 0.42
            : anchorX;
      const glowCenterY = ty + blockH * 0.5;
      const glow = ctx.createRadialGradient(
        glowCenterX,
        glowCenterY,
        W * 0.04,
        glowCenterX,
        glowCenterY,
        W * 0.36
      );
      glow.addColorStop(0, hexToRgba(baseDark, 0.85));
      glow.addColorStop(0.65, hexToRgba(baseDark, 0.45));
      glow.addColorStop(1, hexToRgba(baseDark, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.save();
    ctx.textAlign = resolvedAlign;
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;

    ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
    for (const ln of l1) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ln, anchorX, ty, maxSoloW);
      ty += Math.round(headPx * 1.08);
    }
    for (const ln of l2) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ln, anchorX, ty, maxSoloW);
      ty += Math.round(headPx * 1.08);
    }

    ty += Math.round(H * 0.02);

    ctx.fillStyle = accentColor;
    ctx.font = `900 ${guestPx}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillText(
      (guestName || upperNames || 'CONVIDADO ESPECIAL').toUpperCase(),
      anchorX,
      ty,
      maxSoloW
    );
    ty += Math.round(guestPx * 1.24);

    // Program Title ("FORTNEWS" grey + "PODCAST" white)
    const showWords = (programName || 'FORTNEWS PODCAST').toUpperCase().split(/\s+/);
    const showFirst = showWords[0] || 'FORTNEWS';
    const showRest = showWords.slice(1).join(' ');
    ctx.font = `900 ${progPx}px "Plus Jakarta Sans", Inter, sans-serif`;
    if (resolvedAlign === 'left') {
      ctx.fillStyle = '#71717A';
      ctx.fillText(showFirst, anchorX, ty);
      if (showRest) {
        const w1 = ctx.measureText(showFirst + ' ').width;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(showRest, anchorX + w1, ty, maxSoloW - w1);
      }
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText((programName || 'FORTNEWS PODCAST').toUpperCase(), anchorX, ty, maxSoloW);
    }
    ty += Math.round(progPx * 1.35);

    if (upperRole) {
      ctx.fillStyle = '#D4D4D8';
      ctx.font = `600 ${Math.round(24 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(upperRole, anchorX, ty, maxSoloW);
      ty += Math.round(30 * unitX);
    }

    if (showDateTag && dateLine.trim()) {
      ctx.fillStyle = accentColor;
      ctx.font = `800 ${Math.round(26 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(
        [dateLine.trim(), channelLine.trim()].filter(Boolean).join(' · ').toUpperCase(),
        anchorX,
        ty + 4,
        maxSoloW
      );
      ty += Math.round(34 * unitX);
    }

    // Bottom-Left Slogan ("INFORMAÇÃO QUE" white + "CONECTA VOCÊ" orange)
    if (showFooterSlogan) {
      const slogWords = upperSlogan.split(/\s+/);
      const mid = Math.ceil(slogWords.length / 2);
      const p1 = slogWords.slice(0, mid).join(' ') + ' ';
      const p2 = slogWords.slice(mid).join(' ');
      const slogPx = Math.round(28 * unitX);
      ctx.font = `800 ${slogPx}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      const w1 = ctx.measureText(p1).width;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(p1, leftX, H - Math.round(H * 0.055));
      if (p2) {
        ctx.fillStyle = accentColor;
        ctx.fillText(p2, leftX + w1, H - Math.round(H * 0.055), maxSoloW - w1);
      }
    }
    ctx.restore();

    if (showGuestLogo && guestLogoImg) {
      const maxLogoW = Math.round(180 * unitX);
      const maxLogoH = Math.round(80 * unitX);
      let anchor: { x: number; y: number; align: 'left' | 'center' | 'right' } = {
        x: Math.round(W * 0.96),
        y: Math.round(H * 0.87),
        align: 'right',
      };
      if (guestLogoPosition === 'top_right') {
        anchor = { x: Math.round(W * 0.96), y: Math.round(H * 0.11), align: 'right' };
      } else if (guestLogoPosition === 'center_below') {
        anchor = { x: anchorX, y: Math.min(H * 0.83, ty + Math.round(44 * unitX)), align: resolvedAlign };
      } else if (guestLogoPosition === 'bottom_corner') {
        anchor = { x: Math.round(W * 0.96), y: Math.round(H * 0.89), align: 'right' };
      }
      drawGuestBrandLogo(
        ctx,
        guestLogoImg,
        anchor,
        maxLogoW,
        maxLogoH,
        guestLogoScale,
        guestLogoBg,
        accentColor
      );
    }
    return;
  }

  // ARCHETYPE 2: DUO SPLIT RIGHT (Attachment #5 - Thumb_Carlos)
  if (template === 'duo_split_right') {
    // Large Host Left (full height)
    drawStudioSpeakerPortrait(
      ctx,
      primaryLeft.img,
      primaryLeft.name || 'H1',
      {
        x: Math.round(W * 0.04),
        y: Math.round(H * 0.03),
        w: Math.round(W * 0.43),
        h: Math.round(H * 0.97),
      },
      {
        photoStyle,
        scalePct: primaryLeft.scale,
        offsetXPct: primaryLeft.ox,
        offsetYPct: primaryLeft.oy,
        accentColor,
        fadeBottomStartPct: 0.9,
        fadeBottomColor: baseDark,
        fadeBottomAlpha: portraitFadeAlpha,
      }
    );

    // Guest Upper-Right
    drawStudioSpeakerPortrait(
      ctx,
      secondaryRight.img,
      secondaryRight.name || 'G1',
      {
        x: Math.round(W * 0.51),
        y: Math.round(H * 0.04),
        w: Math.round(W * 0.39),
        h: Math.round(H * 0.62),
      },
      {
        photoStyle,
        scalePct: secondaryRight.scale,
        offsetXPct: secondaryRight.ox,
        offsetYPct: secondaryRight.oy,
        accentColor: '#D4AF37',
        fadeBottomStartPct: 0.66,
        fadeBottomColor: baseDark,
        fadeBottomAlpha: portraitFadeAlpha,
      }
    );

    const maxRW = Math.round(W * 0.49);
    const resolvedAlign: 'left' | 'center' | 'right' =
      textAlign === 'auto' ? 'right' : textAlign;
    const rx =
      (resolvedAlign === 'right'
        ? Math.round(W * 0.955)
        : resolvedAlign === 'center'
          ? Math.round(W * 0.5)
          : Math.round(W * 0.045)) + shiftHX;

    const headPx = Math.round(Math.min(76, Math.max(36, headlineSize * 1.1)) * unitX);
    const namesPx = Math.round(36 * unitX);

    ctx.save();
    ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
    const l1 = upperLine1 ? wrapBroadcastLines(ctx, upperLine1, maxRW).slice(0, 2) : [];
    const l2 = upperLine2 ? wrapBroadcastLines(ctx, upperLine2, maxRW).slice(0, 2) : [];
    ctx.restore();

    let blockH =
      l1.length * Math.round(headPx * 1.02) +
      l2.length * Math.round(headPx * 1.08) +
      Math.round(namesPx * 1.18);
    if (upperRole) blockH += Math.round(28 * unitX);
    if (showDateTag && (dateLine.trim() || channelLine.trim())) blockH += Math.round(28 * unitX);

    const defaultSplitY = Math.round(H * 0.53);
    let ty =
      textPosV === 'top'
        ? Math.round(H * (showTopBrandBadge && resolvedAlign === 'left' ? 0.24 : 0.065))
        : textPosV === 'center'
          ? Math.round((H - blockH) * 0.5)
          : textPosV === 'bottom'
            ? Math.round(H - Math.round(H * 0.1) - blockH)
            : defaultSplitY;
    ty = Math.max(Math.round(H * 0.04), Math.min(Math.round(H * 0.89 - blockH), ty + shiftHY));

    // Adaptive readability scrim behind text zone
    if (textPosV === 'auto' && resolvedAlign === 'right' && shiftHX === 0 && shiftHY === 0) {
      const scrimTop = Math.round(H * 0.47);
      const rightGrad = ctx.createLinearGradient(0, scrimTop, 0, H);
      rightGrad.addColorStop(0, hexToRgba(baseDark, 0));
      rightGrad.addColorStop(0.32, hexToRgba(baseDark, 0.88 * Math.max(0.2, portraitFadeAlpha)));
      rightGrad.addColorStop(1, hexToRgba(baseDark, 0.98 * Math.max(0.2, portraitFadeAlpha)));
      ctx.fillStyle = rightGrad;
      ctx.fillRect(Math.round(W * 0.44), scrimTop, Math.round(W * 0.56), H - scrimTop);
    } else {
      const glowCX =
        resolvedAlign === 'right'
          ? rx - maxRW * 0.42
          : resolvedAlign === 'left'
            ? rx + maxRW * 0.42
            : rx;
      const glowCY = ty + blockH * 0.5;
      const glow = ctx.createRadialGradient(glowCX, glowCY, W * 0.05, glowCX, glowCY, W * 0.36);
      glow.addColorStop(0, hexToRgba(baseDark, 0.88));
      glow.addColorStop(0.65, hexToRgba(baseDark, 0.52));
      glow.addColorStop(1, hexToRgba(baseDark, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.save();
    ctx.textAlign = resolvedAlign;
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.68)';
    ctx.shadowBlur = 12;

    ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
    for (const ln of l1) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ln, rx, ty, maxRW);
      ty += Math.round(headPx * 1.02);
    }
    for (const ln of l2) {
      ctx.fillStyle = accentColor;
      ctx.fillText(ln, rx, ty, maxRW);
      ty += Math.round(headPx * 1.08);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${namesPx}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillText(upperNames, rx, ty, maxRW);
    ty += Math.round(namesPx * 1.18);

    if (upperRole) {
      ctx.fillStyle = '#A1A1AA';
      ctx.font = `700 ${Math.round(21 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(upperRole, rx, ty, maxRW);
      ty += Math.round(28 * unitX);
    }

    if (showDateTag && (dateLine.trim() || channelLine.trim())) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(22 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.fillText(
        [dateLine.trim(), channelLine.trim()].filter(Boolean).join(' · ').toUpperCase(),
        rx,
        ty,
        maxRW
      );
      ty += Math.round(28 * unitX);
    }

    if (showFooterSlogan) {
      ctx.fillStyle = accentColor;
      ctx.font = `800 ${Math.round(22 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(upperSlogan, Math.round(W * 0.955), H - Math.round(H * 0.036), maxRW);
    }
    ctx.restore();

    if (showGuestLogo && guestLogoImg) {
      const maxLogoW = Math.round(170 * unitX);
      const maxLogoH = Math.round(74 * unitX);
      let anchor: { x: number; y: number; align: 'left' | 'center' | 'right' } = {
        x: Math.round(W * 0.96),
        y: Math.round(H * 0.41),
        align: 'right',
      };
      if (guestLogoPosition === 'top_right') {
        anchor = { x: Math.round(W * 0.96), y: Math.round(H * 0.11), align: 'right' };
      } else if (guestLogoPosition === 'bottom_corner') {
        anchor = { x: Math.round(W * 0.04), y: Math.round(H * 0.89), align: 'left' };
      } else if (guestLogoPosition === 'center_below') {
        anchor = { x: Math.round(W * 0.5), y: Math.round(H * 0.87), align: 'center' };
      } else if (swapSides) {
        anchor = { x: Math.round(W * 0.04), y: Math.round(H * 0.86), align: 'left' };
      }
      drawGuestBrandLogo(
        ctx,
        guestLogoImg,
        anchor,
        maxLogoW,
        maxLogoH,
        guestLogoScale,
        guestLogoBg,
        accentColor
      );
    }
    return;
  }

  // ARCHETYPE 3: DUO CENTER (Attachments #1, #6, #8 — Propósito em Ação / Estou na Vez)
  // Left Portrait + Right Portrait framing a crisp centered Broadcast column!
  drawStudioSpeakerPortrait(
    ctx,
    primaryLeft.img,
    primaryLeft.name || 'H1',
    {
      x: Math.round(-W * 0.01),
      y: Math.round(H * 0.21),
      w: Math.round(W * 0.38),
      h: Math.round(H * 0.79),
    },
    {
      photoStyle,
      scalePct: primaryLeft.scale,
      offsetXPct: primaryLeft.ox,
      offsetYPct: primaryLeft.oy,
      accentColor,
      fadeBottomStartPct: 0.9,
      fadeBottomColor: baseDark,
      fadeBottomAlpha: portraitFadeAlpha,
    }
  );

  drawStudioSpeakerPortrait(
    ctx,
    secondaryRight.img,
    secondaryRight.name || 'G1',
    {
      x: Math.round(W * 0.63),
      y: Math.round(H * 0.14),
      w: Math.round(W * 0.38),
      h: Math.round(H * 0.86),
    },
    {
      photoStyle,
      scalePct: secondaryRight.scale,
      offsetXPct: secondaryRight.ox,
      offsetYPct: secondaryRight.oy,
      accentColor: '#D4AF37',
      fadeBottomStartPct: 0.9,
      fadeBottomColor: baseDark,
      fadeBottomAlpha: portraitFadeAlpha,
    }
  );

  const maxCenterW = Math.round(W * 0.42);
  const resolvedAlign: 'left' | 'center' | 'right' =
    textAlign === 'auto' ? 'center' : textAlign;
  const centerX =
    (resolvedAlign === 'center'
      ? W * 0.49
      : resolvedAlign === 'left'
        ? Math.round(W * 0.048)
        : Math.round(W * 0.952)) + shiftHX;

  const headPx = Math.round(Math.min(68, Math.max(32, headlineSize * 0.92)) * unitX);
  const namesPx = Math.round(35 * unitX);
  const rolePx = Math.round(32 * unitX);

  ctx.save();
  ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
  const l1 = upperLine1 ? wrapBroadcastLines(ctx, upperLine1, maxCenterW).slice(0, 2) : [];
  const l2 = upperLine2 ? wrapBroadcastLines(ctx, upperLine2, maxCenterW).slice(0, 2) : [];
  ctx.font = `900 ${namesPx}px "Plus Jakarta Sans", Inter, sans-serif`;
  const nLines = wrapBroadcastLines(ctx, upperNames, maxCenterW).slice(0, 2);
  ctx.restore();

  let blockH =
    l1.length * Math.round(headPx * 1.05) +
    l2.length * Math.round(headPx * 1.08) +
    Math.round(H * 0.014) +
    nLines.length * Math.round(namesPx * 1.15);
  if (upperRole) blockH += 4 + Math.round(rolePx * 1.25);
  if (showDateTag && (dateLine.trim() || channelLine.trim())) blockH += Math.round(28 * unitX);

  // Determine where Program Badge & Text Block sit vertically
  const hasProgramBadge = config.programBadgeStyle !== 'none';
  const progH = Math.round(H * (textPosV === 'top' ? 0.2 : 0.28));
  let centerY = Math.round(H * 0.07);

  if (textPosV === 'top') {
    // Text block moves to TOP safe zone so it never collides with chest/shoulders
    centerY = Math.round(H * (showTopBrandBadge && resolvedAlign === 'left' ? 0.24 : 0.06)) + shiftHY;
  } else if (textPosV === 'center') {
    if (hasProgramBadge) {
      drawProgramBadgeOrGoldTitle(
        ctx,
        W * 0.49,
        Math.round(H * 0.05) + progH * 0.42,
        Math.round(W * 0.32),
        Math.round(progH * 0.84),
        config
      );
    }
    centerY = Math.max(
      hasProgramBadge ? Math.round(H * 0.26) : Math.round(H * 0.06),
      Math.round((H - blockH) * 0.54) + shiftHY
    );
  } else if (textPosV === 'bottom') {
    if (hasProgramBadge) {
      drawProgramBadgeOrGoldTitle(
        ctx,
        W * 0.49,
        Math.round(H * 0.07) + progH / 2,
        Math.round(W * 0.34),
        progH,
        config
      );
    }
    const footerRes = showFooterSlogan ? Math.round(H * 0.1) : Math.round(H * 0.05);
    centerY = Math.max(
      Math.round(H * 0.08),
      Math.min(Math.round(H - footerRes - blockH), Math.round(H - footerRes - blockH + shiftHY))
    );
  } else {
    // 'auto' — signature Duo Center layout
    if (hasProgramBadge) {
      drawProgramBadgeOrGoldTitle(
        ctx,
        W * 0.49,
        centerY + progH / 2,
        Math.round(W * 0.34),
        progH,
        config
      );
      centerY += progH + Math.round(H * 0.03);
    } else {
      centerY = Math.round(H * 0.28);
    }
    centerY = Math.max(Math.round(H * 0.05), Math.min(Math.round(H * 0.86 - blockH), centerY + shiftHY));
  }

  // Subtle dark glow behind typography so text never fights shoulders/faces
  const glowCX =
    resolvedAlign === 'center'
      ? centerX
      : resolvedAlign === 'left'
        ? centerX + maxCenterW * 0.42
        : centerX - maxCenterW * 0.42;
  const glowCY = centerY + blockH * 0.5;
  const centerGlow = ctx.createRadialGradient(glowCX, glowCY, W * 0.05, glowCX, glowCY, W * 0.36);
  centerGlow.addColorStop(0, hexToRgba(baseDark, 0.9 * Math.max(0.3, portraitFadeAlpha)));
  centerGlow.addColorStop(0.7, hexToRgba(baseDark, 0.56 * Math.max(0.3, portraitFadeAlpha)));
  centerGlow.addColorStop(1, hexToRgba(baseDark, 0));
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, Math.max(0, centerY - H * 0.14), W, Math.min(H, blockH + H * 0.28));

  // Center Bold Two-Tone Headline + Names + Role + Slogan
  ctx.save();
  ctx.textAlign = resolvedAlign;
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 12;

  ctx.font = `900 ${headPx}px "Plus Jakarta Sans", Impact, sans-serif`;
  for (const ln of l1) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(ln, centerX, centerY, maxCenterW);
    centerY += Math.round(headPx * 1.05);
  }
  for (const ln of l2) {
    ctx.fillStyle = accentColor;
    ctx.fillText(ln, centerX, centerY, maxCenterW);
    centerY += Math.round(headPx * 1.08);
  }

  centerY += Math.round(H * 0.014);

  ctx.font = `900 ${namesPx}px "Plus Jakarta Sans", Inter, sans-serif`;
  nLines.forEach((ln, idx) => {
    ctx.fillStyle = idx === 0 ? '#FFFFFF' : '#A1A1AA';
    ctx.fillText(ln, centerX, centerY, maxCenterW);
    centerY += Math.round(namesPx * 1.15);
  });

  if (upperRole) {
    ctx.fillStyle = accentColor;
    ctx.font = `900 ${rolePx}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillText(upperRole, centerX, centerY + 4, maxCenterW);
    centerY += Math.round(rolePx * 1.25);
  }

  if (showDateTag && (dateLine.trim() || channelLine.trim())) {
    ctx.fillStyle = '#E4E4E7';
    ctx.font = `800 ${Math.round(22 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillText(
      [dateLine.trim(), channelLine.trim()].filter(Boolean).join(' · ').toUpperCase(),
      centerX,
      centerY + 6,
      maxCenterW
    );
    centerY += Math.round(28 * unitX);
  }

  ctx.restore();

  // If textPosV === 'top' and programBadge is enabled, render program badge cleanly below text
  if (textPosV === 'top' && hasProgramBadge) {
    const badgeMidY = Math.min(H - Math.round(H * 0.19), centerY + Math.round(H * 0.04) + progH / 2);
    drawProgramBadgeOrGoldTitle(ctx, W * 0.49, badgeMidY, Math.round(W * 0.32), progH, config);
  }

  if (showFooterSlogan) {
    ctx.save();
    ctx.fillStyle = accentColor;
    ctx.font = `800 ${Math.round(23 * unitX)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(upperSlogan, W * 0.49, H - Math.round(H * 0.04), maxCenterW + 40);
    ctx.restore();
  }

  // Guest Company / Partner Logo in DUO CENTER 16:9
  if (showGuestLogo && guestLogoImg) {
    const maxLogoW = Math.round(170 * unitX);
    const maxLogoH = Math.round(74 * unitX);
    let anchor: { x: number; y: number; align: 'left' | 'center' | 'right' } = swapSides
      ? { x: Math.round(W * 0.035), y: Math.round(H * 0.87), align: 'left' }
      : { x: Math.round(W * 0.965), y: Math.round(H * 0.87), align: 'right' };

    if (guestLogoPosition === 'top_right') {
      anchor = { x: Math.round(W * 0.965), y: Math.round(H * 0.11), align: 'right' };
    } else if (guestLogoPosition === 'bottom_corner') {
      anchor = { x: Math.round(W * 0.965), y: Math.round(H * 0.89), align: 'right' };
    } else if (guestLogoPosition === 'center_below') {
      anchor = {
        x: centerX,
        y: Math.min(H * 0.86, centerY + Math.round(34 * unitX)),
        align: 'center',
      };
    }

    drawGuestBrandLogo(
      ctx,
      guestLogoImg,
      anchor,
      maxLogoW,
      maxLogoH,
      guestLogoScale,
      guestLogoBg,
      accentColor
    );
  }
}
