import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AdvertisingCampaign,
  AwardCategory,
  AwardEditionConfig,
  BudgetCatalogItem,
  CommercialQuota,
  MediaPlanBudget,
  OfficialLetterDocument,
  OutdoorPoint,
  SiteSettings,
  StudioGuestAuthorizationSurvey,
} from '../types/fortmidia';

import {
  OFFICIAL_FORTMIDIA_LOGO_URL,
  OFFICIAL_FORTNEWS_LOGO_URL,
  isOfficialFortMidiaLogo,
  isOfficialFortNewsLogo,
} from '../components/FortMidiaLogo';

const OFFICIAL_CONTACT_EMAIL = 'comercial@fortmidia.com.br';

function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBR(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function calcDaysBetween(start: string, end: string): number {
  if (!start || !end) return 1;
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}

async function loadCleanLogoDataUrl(
  src: string
): Promise<{ dataUrl: string; aspect: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = img.naturalWidth || 240;
        const h = img.naturalHeight || 120;
        const canvas = document.createElement('canvas');

        // Trim transparent/white whitespace tightly for the official 2000x2000 FortMídia logo
        if (isOfficialFortMidiaLogo(src) && w >= 1000 && Math.abs(w - h) < 10) {
          const sx = Math.round(w * 0.05);
          const sy = Math.round(h * 0.28);
          const sw = Math.round(w * 0.9);
          const sh = Math.round(h * 0.52);
          canvas.width = sw;
          canvas.height = sh;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, sw, sh);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve({ dataUrl: canvas.toDataURL('image/png'), aspect: sw / Math.max(1, sh) });
          return;
        }

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        // Keep clean transparent/white background (never black!)
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/png'), aspect: w / Math.max(1, h) });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (hex || '#fa6607').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [250, 102, 7];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function resolveOfficialLetterLogoUrl(letter: OfficialLetterDocument): string {
  const isFortNewsLetter =
    letter.type === 'convite_podcast' ||
    isOfficialFortNewsLogo(letter.headerLogoUrl) ||
    /fortnews/i.test(letter.headerLogoUrl || '');
  return isFortNewsLetter ? OFFICIAL_FORTNEWS_LOGO_URL : OFFICIAL_FORTMIDIA_LOGO_URL;
}

async function drawLetterhead(
  doc: jsPDF,
  siteSettings: SiteSettings,
  docLabel: string,
  docCode: string,
  subMeta: string,
  brand: 'fortmidia' | 'fortnews' = 'fortmidia'
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();

  // Top official orange #fa6607 & gold corporate bar
  doc.setFillColor(250, 102, 7);
  doc.rect(0, 0, pageW * 0.72, 3.5, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.72, 0, pageW * 0.28, 3.5, 'F');

  const logoSrc =
    brand === 'fortnews' ? OFFICIAL_FORTNEWS_LOGO_URL : OFFICIAL_FORTMIDIA_LOGO_URL;
  const logoInfo = await loadCleanLogoDataUrl(logoSrc);

  let textStartX = 14;
  if (logoInfo) {
    try {
      const targetH = brand === 'fortnews' ? 14.5 : 16.5;
      const targetW = Math.min(42, Math.max(24, targetH * logoInfo.aspect));
      const logoY = 10 + (17 - targetH) / 2;
      doc.addImage(logoInfo.dataUrl, 'PNG', 14, logoY, targetW, targetH);
      textStartX = 14 + targetW + 4.5;
    } catch {
      textStartX = 14;
    }
  }

  // Brand title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(20, 20, 24);
  doc.text(
    brand === 'fortnews'
      ? 'Jornal FortNews'
      : `${siteSettings.brandName} ${siteSettings.brandHighlight}`,
    textStartX,
    15.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 100);
  doc.text(
    'Holding de Mídia, Jornalismo Multiplataforma & Agência 360°',
    textStartX,
    20.2
  );
  doc.text(
    `${siteSettings.siteDomain} · jornalfortnews.com.br · ${OFFICIAL_CONTACT_EMAIL}`,
    textStartX,
    24.5
  );

  // Right document info box
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(224, 224, 230);
  doc.roundedRect(pageW - 72, 10, 58, 17, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(250, 102, 7);
  doc.text(docLabel, pageW - 17, 14.8, { align: 'right' });

  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text(docCode, pageW - 17, 20.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(95, 95, 105);
  doc.text(subMeta, pageW - 17, 24.5, { align: 'right' });

  // Divider line
  doc.setDrawColor(225, 225, 230);
  doc.line(14, 30, pageW - 14, 30);

  return 35;
}

function drawFooter(doc: jsPDF, siteSettings: SiteSettings) {
  const pageCount = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(230, 230, 235);
    doc.line(14, pageH - 14, pageW - 14, pageH - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 130);
    doc.text(
      `${siteSettings.brandName} ${siteSettings.brandHighlight} · Governança: ${siteSettings.governanceNames} · ${siteSettings.siteDomain} · ${OFFICIAL_CONTACT_EMAIL}`,
      14,
      pageH - 9
    );
    doc.text(`Página ${i} de ${pageCount}`, pageW - 14, pageH - 9, { align: 'right' });
  }
}

export async function downloadBudgetMediaPlanPdf(
  budget: MediaPlanBudget,
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  let y = await drawLetterhead(
    doc,
    siteSettings,
    'ORÇAMENTO & PLANO DE MÍDIA',
    budget.code,
    `Emissão: ${budget.createdAt} · Validade: ${formatDateBR(budget.validUntil)}`
  );

  // Client & Campaign Info Box
  doc.setFillColor(249, 249, 251);
  doc.setDrawColor(226, 226, 232);
  doc.roundedRect(14, y, pageW - 28, 28, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(110, 110, 120);
  doc.text('ANUNCIANTE / CLIENTE', 18, y + 5.5);
  doc.text('ESCOPO & VIGÊNCIA DO PLANO', pageW / 2 + 4, y + 5.5);

  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text(budget.clientName.slice(0, 44), 18, y + 10.5);
  doc.text(budget.title.slice(0, 44), pageW / 2 + 4, y + 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 75, 85);
  const docLine = budget.clientDocument ? `CNPJ/CPF: ${budget.clientDocument} · ` : '';
  doc.text(`${docLine}Praça: ${budget.city}`, 18, y + 15.5);
  doc.text(`Contato: ${budget.clientContact.slice(0, 46)}`, 18, y + 20.5);

  const totalDays = calcDaysBetween(budget.campaignStartDate, budget.campaignEndDate);
  doc.text(
    `Período: ${formatDateBR(budget.campaignStartDate)} até ${formatDateBR(budget.campaignEndDate)} (${totalDays} dias)`,
    pageW / 2 + 4,
    y + 15.5
  );
  doc.text(
    `Executivo: ${budget.accountManager} · Status: ${budget.status}`,
    pageW / 2 + 4,
    y + 20.5
  );

  y += 34;

  // Section 1: Itemized Budget Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('01. Discriminação Orçamentária de Produtos & Serviços', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['#', 'Produto / Canal & Especificação', 'Datas & Prazo', 'Qtd', 'Unitário', 'Subtotal']],
    body: budget.items.map((it, idx) => [
      String(idx + 1).padStart(2, '0'),
      `${it.productName} (${it.category})\n${it.description}`,
      `${formatDateBR(it.startDate)} a ${formatDateBR(it.endDate)}\n${it.periodLabel}`,
      `${it.quantity} ${it.unitLabel}`,
      formatBRL(it.unitValue),
      formatBRL(it.quantity * it.unitValue),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.8, textColor: [39, 39, 42], cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 66 },
      2: { cellWidth: 36 },
      3: { cellWidth: 21, halign: 'center' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  const lastTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  y = lastTableY + 8;

  // Totals math
  const gross = budget.items.reduce((sum, it) => sum + it.quantity * it.unitValue, 0);
  const feeAmount = (gross * Math.max(0, budget.agencyFeePercent ?? 0)) / 100;
  const grossWithFee = gross + feeAmount;
  const discountAmount =
    budget.discountType === 'fixed'
      ? Math.min(grossWithFee, Math.max(0, budget.discountValue ?? 0))
      : (grossWithFee * Math.min(100, Math.max(0, budget.discountPercent || 0))) / 100;
  const net = Math.max(0, grossWithFee - discountAmount);
  const parcels = Math.max(1, budget.installmentsCount ?? 1);

  if (y > 225) {
    doc.addPage();
    y = 18;
  }

  // Section 2: Media Schedule Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('02. Cronograma Detalhado do Plano de Mídia', 14, y);
  y += 3;

  const sortedSchedule = [...budget.items].sort((a, b) => a.startDate.localeCompare(b.startDate));
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Canal / Produto', 'Início', 'Término', 'Duração', 'Prazo Comercial']],
    body: sortedSchedule.map((it) => [
      it.productName,
      formatDateBR(it.startDate),
      formatDateBR(it.endDate),
      `${calcDaysBetween(it.startDate, it.endDate)} dia(s)`,
      it.periodLabel,
    ]),
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.8, textColor: [39, 39, 42], cellPadding: 2.2 },
    alternateRowStyles: { fillColor: [255, 248, 243] },
  });

  const schedEndY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
  y = schedEndY + 8;

  if (y > 220) {
    doc.addPage();
    y = 18;
  }

  // Financial Summary & Terms
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(220, 220, 226);
  doc.roundedRect(14, y, pageW - 28, 38, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 20, 24);
  doc.text('Condições de Pagamento & Observações:', 18, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(80, 80, 90);
  const payLines = doc.splitTextToSize(budget.paymentTerms || 'Conforme negociação.', 96);
  doc.text(payLines, 18, y + 11);
  const noteLines = doc.splitTextToSize(budget.notes || '', 96);
  doc.text(noteLines.slice(0, 3), 18, y + 21);

  // Right Total Box
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(80, 80, 90);
  doc.text(`Subtotal: ${formatBRL(gross)}`, pageW - 18, y + 8, { align: 'right' });
  if (feeAmount > 0) {
    doc.text(
      `Taxa/Comissão (${budget.agencyFeePercent}%): +${formatBRL(feeAmount)}`,
      pageW - 18,
      y + 13,
      { align: 'right' }
    );
  }
  if (discountAmount > 0) {
    doc.setTextColor(22, 163, 74);
    doc.text(`Desconto: -${formatBRL(discountAmount)}`, pageW - 18, y + 18, {
      align: 'right',
    });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(250, 102, 7);
  doc.text(`TOTAL: ${formatBRL(net)}`, pageW - 18, y + 27, { align: 'right' });

  if (parcels > 1) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(60, 60, 70);
    doc.text(
      `Parcelamento: ${parcels}x de ${formatBRL(net / parcels)}`,
      pageW - 18,
      y + 32.5,
      { align: 'right' }
    );
  }

  y += 50;
  if (y > 265) {
    doc.addPage();
    y = 30;
  }

  // Signature lines
  doc.setDrawColor(160, 160, 170);
  doc.line(20, y, 92, y);
  doc.line(pageW - 92, y, pageW - 20, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 30, 35);
  doc.text(budget.accountManager, 56, y + 4.5, { align: 'center' });
  doc.text(budget.clientName.slice(0, 34), pageW - 56, y + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(110, 110, 120);
  doc.text(`Comercial · ${siteSettings.brandName} ${siteSettings.brandHighlight}`, 56, y + 8.5, {
    align: 'center',
  });
  doc.text('Aceite do Anunciante · Data: ___/___/2026', pageW - 56, y + 8.5, {
    align: 'center',
  });

  drawFooter(doc, siteSettings);
  const safeClient = budget.clientName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
  doc.save(`${budget.code}_${safeClient}.pdf`);
}

export async function downloadCheckingReportPdf(
  params: {
    campaign: AdvertisingCampaign;
    checkingDate: string;
    impressions: string;
    evidenceUrl: string;
    notes: string;
  },
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const { campaign, checkingDate, impressions, evidenceUrl, notes } = params;

  let y = await drawLetterhead(
    doc,
    siteSettings,
    'RELATÓRIO DE CHECKING',
    formatDateBR(checkingDate),
    campaign.artworkStatus
  );

  doc.setFillColor(249, 249, 251);
  doc.setDrawColor(225, 225, 232);
  doc.roundedRect(14, y, pageW - 28, 30, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 120);
  doc.text('ANUNCIANTE', 18, y + 6);
  doc.text('CAMPANHA & PERÍODO', pageW / 2 + 4, y + 6);

  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text(campaign.advertiser, 18, y + 12);
  doc.text(campaign.title.slice(0, 42), pageW / 2 + 4, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 75, 85);
  doc.text(`Praça: ${campaign.city}`, 18, y + 18);
  doc.text(`Executivo: ${campaign.accountManager}`, 18, y + 23.5);
  doc.text(`Formato: ${campaign.adType} (${campaign.status})`, pageW / 2 + 4, y + 18);
  doc.text(
    `Veiculação: ${formatDateBR(campaign.startDate)} até ${formatDateBR(campaign.endDate)}`,
    pageW / 2 + 4,
    y + 23.5
  );

  y += 38;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Item de Comprovação', 'Especificação Registrada']],
    body: [
      ['Ponto / Local de Exibição', campaign.placementSpec],
      ['Impacto / Alcance Estimado', impressions],
      ['Status do Material / Arte', campaign.artworkStatus],
      ['Link de Evidência / Clipping', evidenceUrl],
      ['Parecer Técnico FortMídia', notes],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [39, 39, 42], cellPadding: 3.5 },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
    },
  });

  drawFooter(doc, siteSettings);
  const safeAdv = campaign.advertiser.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 25);
  doc.save(`Checking_${safeAdv}_${checkingDate}.pdf`);
}

export async function downloadExecutiveDrePdf(
  params: {
    managerFilter: string;
    totalIncome: number;
    paidIncome: number;
    studioTotal: number;
    totalExpenses: number;
    netResult: number;
    mrrTotal: number;
    expenseByRole: { role: string; amount: number }[];
    campaigns: AdvertisingCampaign[];
  },
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const today = new Date().toLocaleDateString('pt-BR');

  let y = await drawLetterhead(
    doc,
    siteSettings,
    'RELATÓRIO EXECUTIVO DRE',
    today,
    `Executivo: ${params.managerFilter}`
  );

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Indicador Consolidado da Agência', 'Valor (R$)']],
    body: [
      ['Receitas Lançadas + Estúdio Podcast', formatBRL(params.totalIncome + params.studioTotal)],
      ['Caixa Efetivamente Liquidado', formatBRL(params.paidIncome + params.studioTotal)],
      ['MRR Contratos Recorrentes Ativos', formatBRL(params.mrrTotal)],
      ['Despesas Totais (Fornecedores, Prestadores, Repasses)', formatBRL(params.totalExpenses)],
      ['Resultado Operacional Líquido Projetado', formatBRL(params.netResult)],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, cellPadding: 2.8 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Despesas por Natureza Operacional', 'Valor (R$)']],
    body: params.expenseByRole.map((e) => [e.role, formatBRL(e.amount)]),
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 35;
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Anunciante', 'Tipo', 'Praça', 'Status', 'Valor (R$)']],
    body: params.campaigns.map((c) => [
      c.advertiser,
      c.adType,
      c.city,
      c.status,
      formatBRL(c.value),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.8, cellPadding: 2.2 },
    columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
  });

  drawFooter(doc, siteSettings);
  doc.save(`FortMidia_Relatorio_Executivo_${today.replace(/\//g, '-')}.pdf`);
}

export type PriceTableBrandMode = 'fortmidia' | 'ambos' | 'fortnews';

export interface OfficialPriceTablePdfOptions {
  brandMode: PriceTableBrandMode;
  documentTitle?: string;
  protocolCode?: string;
  dateCityLine?: string;
  validityLabel?: string;
  accentColor?: string;
  recipientName?: string;
  recipientCompany?: string;
  recipientRole?: string;
  recipientContact?: string;
  greeting?: string;
  introText?: string;
  commercialNotes?: string[];
  senderName?: string;
  senderRole?: string;
  senderPhone?: string;
  senderEmail?: string;
  includeCatalog: boolean;
  catalog: BudgetCatalogItem[];
  includeQuotas: boolean;
  quotas: CommercialQuota[];
  includeOutdoors: boolean;
  outdoors: OutdoorPoint[];
  onlyAvailableOutdoors?: boolean;
  siteSettings: SiteSettings;
  newsPortalLogoUrl?: string;
}

function formatLongPtDate(date = new Date()): string {
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

async function resolveLogoWithFallback(
  preferredUrl: string | undefined,
  fallbackUrl: string
): Promise<{ dataUrl: string; aspect: number } | null> {
  if (preferredUrl && preferredUrl.trim()) {
    const custom = await loadCleanLogoDataUrl(preferredUrl.trim());
    if (custom) return custom;
  }
  return loadCleanLogoDataUrl(fallbackUrl);
}

export async function buildOfficialPriceTablePdfDoc(
  options: OfficialPriceTablePdfOptions
): Promise<{ doc: jsPDF; filename: string }> {
  const {
    brandMode,
    documentTitle = 'TABELA OFICIAL DE VALORES & MÍDIA KIT',
    protocolCode = `TAB-FM-${new Date().getFullYear()}`,
    dateCityLine = `Franco da Rocha - SP, ${formatLongPtDate()}`,
    validityLabel = 'Validade: 30 dias · Valores sujeitos a disponibilidade',
    accentColor = '#fa6607',
    recipientName = '',
    recipientCompany = '',
    recipientRole = '',
    recipientContact = '',
    greeting = 'Prezado(a) Cliente / Parceiro(a),',
    introText =
      'Apresentamos a Tabela Oficial de Valores do Ecossistema Grupo FortMídia & Jornal FortNews — abrangendo Redes Sociais, Estúdio Podcast, Portal de Notícias, Mídia Exterior (Outdoors OOH), Impressos e Soluções FortTech IA com cobertura estratégica na Região CIMBAJU e Grande São Paulo.',
    commercialNotes = [
      'Condições especiais para contratos trimestrais, semestrais, anuais e combos 360° (Digital + Podcast + Outdoor).',
      'Todos os planos incluem acompanhamento comercial dedicado e relatório de checking/comprovação de entrega.',
      'Valores de Mídia Exterior (Outdoors OOH) consideram ciclo padrão de veiculação; produção/impressão de lona sob consulta.',
      'Reserva de pontos de Outdoor e datas de estúdio mediante aprovação formal de orçamento ou assinatura de contrato.',
    ],
    senderName = 'Emerson Carneiro dos Santos',
    senderRole = 'Diretor Comercial · Grupo FortMídia / FortNews',
    senderPhone = '(11) 95779-2424',
    senderEmail = OFFICIAL_CONTACT_EMAIL,
    includeCatalog,
    catalog,
    includeQuotas,
    quotas,
    includeOutdoors,
    outdoors,
    onlyAvailableOutdoors = false,
    siteSettings,
    newsPortalLogoUrl,
  } = options;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const [r, g, b] = hexToRgbTuple(accentColor || '#fa6607');

  // 1. Top official corporate dual bar (72% orange accent + 28% gold — identical to Cartas & Convites)
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, pageW * 0.72, 3.2, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.72, 0, pageW * 0.28, 3.2, 'F');

  // 2. Official Letterhead Logos (FortMídia / FortNews / Dual)
  const fmLogoSrc = siteSettings.logoUrl?.trim() || OFFICIAL_FORTMIDIA_LOGO_URL;
  const fnLogoSrc = newsPortalLogoUrl?.trim() || OFFICIAL_FORTNEWS_LOGO_URL;

  const headerTopY = 10.5;
  if (brandMode === 'ambos') {
    const [fmLogo, fnLogo] = await Promise.all([
      resolveLogoWithFallback(fmLogoSrc, OFFICIAL_FORTMIDIA_LOGO_URL),
      resolveLogoWithFallback(fnLogoSrc, OFFICIAL_FORTNEWS_LOGO_URL),
    ]);
    let cursorX = 16;
    if (fmLogo) {
      try {
        const targetH = 15.5;
        const targetW = Math.min(36, Math.max(22, targetH * fmLogo.aspect));
        doc.addImage(fmLogo.dataUrl, 'PNG', cursorX, headerTopY + 0.5, targetW, targetH);
        cursorX += targetW + 4;
      } catch {
        // ignore logo draw error
      }
    }
    if (fnLogo) {
      try {
        const targetH = 13;
        const targetW = Math.min(34, Math.max(20, targetH * fnLogo.aspect));
        doc.addImage(fnLogo.dataUrl, 'PNG', cursorX, headerTopY + 1.8, targetW, targetH);
      } catch {
        // ignore logo draw error
      }
    }
  } else if (brandMode === 'fortnews') {
    const fnLogo = await resolveLogoWithFallback(fnLogoSrc, OFFICIAL_FORTNEWS_LOGO_URL);
    if (fnLogo) {
      try {
        const targetH = 16;
        const targetW = Math.min(54, Math.max(26, targetH * fnLogo.aspect));
        doc.addImage(fnLogo.dataUrl, 'PNG', 16, headerTopY, targetW, targetH);
      } catch {
        // ignore logo draw error
      }
    }
  } else {
    const fmLogo = await resolveLogoWithFallback(fmLogoSrc, OFFICIAL_FORTMIDIA_LOGO_URL);
    if (fmLogo) {
      try {
        const targetH = 18.5;
        const targetW = Math.min(54, Math.max(26, targetH * fmLogo.aspect));
        doc.addImage(fmLogo.dataUrl, 'PNG', 16, headerTopY, targetW, targetH);
      } catch {
        // ignore logo draw error
      }
    }
  }

  // Right-aligned corporate header metadata (identical layout to Cartas & Convites)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(r, g, b);
  doc.text(documentTitle.trim().toUpperCase().slice(0, 44), pageW - 16, 15, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(65, 65, 75);
  doc.text(dateCityLine.slice(0, 48), pageW - 16, 20.5, { align: 'right' });

  doc.setFontSize(7.4);
  doc.setTextColor(120, 120, 130);
  doc.text(`Protocolo: ${protocolCode} · ${validityLabel}`.slice(0, 58), pageW - 16, 25, {
    align: 'right',
  });

  // Clean hairline rule under letterhead
  let y = 33;
  doc.setDrawColor(210, 210, 218);
  doc.line(16, y, pageW - 16, y);
  y += 7;

  // 3. Optional Recipient Block (A/C — identical to Cartas & Convites)
  const hasRecipient = Boolean(
    recipientName.trim() ||
      recipientCompany.trim() ||
      recipientRole.trim() ||
      recipientContact.trim()
  );
  if (hasRecipient) {
    doc.setFillColor(248, 248, 250);
    doc.setDrawColor(230, 230, 236);
    doc.roundedRect(16, y, pageW - 32, 22, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(110, 110, 120);
    doc.text('A/C (DESTINATÁRIO):', 20, y + 5.8);
    doc.text('CARGO / CONTATO:', pageW / 2 + 4, y + 5.8);

    doc.setFontSize(9.8);
    doc.setTextColor(20, 20, 24);
    doc.text((recipientName.trim() || 'À Diretoria Comercial').slice(0, 42), 20, y + 11);
    doc.text((recipientRole.trim() || 'Representante').slice(0, 38), pageW / 2 + 4, y + 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(70, 70, 80);
    doc.text(
      `Empresa / Instituição: ${(recipientCompany.trim() || '—').slice(0, 40)}`,
      20,
      y + 17
    );
    doc.text(
      `Contato: ${(recipientContact.trim() || '—').slice(0, 42)}`,
      pageW / 2 + 4,
      y + 17
    );

    y += 28;
  }

  // 4. Subject REF + Presentation Intro
  const sectionsIncludedLabels: string[] = [];
  if (includeCatalog && catalog.length > 0) sectionsIncludedLabels.push('PRODUTOS & SERVIÇOS');
  if (includeQuotas && quotas.length > 0) sectionsIncludedLabels.push('COTAS COMERCIAIS');
  if (includeOutdoors && outdoors.length > 0) sectionsIncludedLabels.push('OUTDOORS OOH');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(r, g, b);
  const subjectLine = `REF.: ${documentTitle.trim().toUpperCase()}${
    sectionsIncludedLabels.length > 0 ? ` — ${sectionsIncludedLabels.join(' · ')}` : ''
  }`;
  const subjectLines = doc.splitTextToSize(subjectLine, pageW - 32);
  doc.text(subjectLines, 16, y);
  y += subjectLines.length * 4.6 + 3.5;

  if (greeting.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 24, 28);
    doc.text(greeting.trim(), 16, y);
    y += 5;
  }

  if (introText.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(55, 55, 65);
    const introLines = doc.splitTextToSize(introText.trim(), pageW - 32);
    doc.text(introLines, 16, y);
    y += introLines.length * 4.3 + 5.5;
  }

  let sectionCounter = 0;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 22) {
      doc.addPage();
      // Subtle top corporate bar on continuation pages
      doc.setFillColor(r, g, b);
      doc.rect(0, 0, pageW * 0.72, 2.0, 'F');
      doc.setFillColor(212, 175, 55);
      doc.rect(pageW * 0.72, 0, pageW * 0.28, 2.0, 'F');
      y = 16;
    }
  };

  // 5. SECTION: Tabela Oficial de Produtos & Serviços (agrupada por categoria)
  if (includeCatalog && catalog.length > 0) {
    sectionCounter += 1;
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(20, 20, 24);
    doc.text(
      `${String(sectionCounter).padStart(2, '0')}. Tabela Oficial de Produtos & Serviços (${catalog.length} itens)`,
      16,
      y
    );
    y += 4;

    // Group items by category while preserving order
    const categoryOrder: string[] = [];
    const grouped = new Map<string, BudgetCatalogItem[]>();
    for (const item of catalog) {
      const cat = item.category || 'Outros Serviços';
      if (!grouped.has(cat)) {
        grouped.set(cat, []);
        categoryOrder.push(cat);
      }
      grouped.get(cat)!.push(item);
    }

    for (const catName of categoryOrder) {
      const items = grouped.get(catName) || [];
      ensureSpace(22);

      // Category accent ribbon
      doc.setFillColor(24, 24, 28);
      doc.roundedRect(16, y, pageW - 32, 6.5, 1, 1, 'F');
      doc.setFillColor(r, g, b);
      doc.rect(16, y, 2.5, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(255, 255, 255);
      doc.text(`${catName.toUpperCase()} (${items.length})`, 21, y + 4.4);
      y += 7.5;

      autoTable(doc, {
        startY: y,
        margin: { left: 16, right: 16, bottom: 20 },
        head: [['Produto / Serviço & Entregáveis', 'Prazo', 'Unidade', 'Valor Tabela']],
        body: items.map((it) => [
          it.defaultDescription
            ? `${it.productName}\n${it.defaultDescription}`
            : it.productName,
          it.defaultPeriodLabel || '—',
          it.defaultUnitLabel || 'unid.',
          formatBRL(it.defaultUnitValue),
        ]),
        headStyles: {
          fillColor: [245, 245, 248],
          textColor: [60, 60, 70],
          fontSize: 7.6,
          fontStyle: 'bold',
          lineWidth: 0.1,
          lineColor: [225, 225, 232],
        },
        bodyStyles: {
          fontSize: 7.8,
          textColor: [35, 35, 42],
          cellPadding: 2.5,
          lineWidth: 0.1,
          lineColor: [235, 235, 240],
        },
        columnStyles: {
          0: { cellWidth: 102 },
          1: { cellWidth: 28 },
          2: { cellWidth: 20, halign: 'center' },
          3: { cellWidth: 28, halign: 'right', fontStyle: 'bold', textColor: [20, 20, 24] },
        },
        alternateRowStyles: { fillColor: [251, 251, 253] },
      });

      y =
        ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) +
        5;
    }
  }

  // 6. SECTION: Cotas Comerciais & Pacotes da Vitrine
  if (includeQuotas && quotas.length > 0) {
    sectionCounter += 1;
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(20, 20, 24);
    doc.text(
      `${String(sectionCounter).padStart(2, '0')}. Cotas Comerciais & Pacotes Oficiais (${quotas.length} cotas)`,
      16,
      y
    );
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: 16, right: 16, bottom: 20 },
      head: [['Cota / Pacote Comercial & Entregas', 'Ciclo', 'Investimento']],
      body: quotas.map((q) => {
        const delivPreview =
          Array.isArray(q.deliverables) && q.deliverables.length > 0
            ? `\n• ${q.deliverables.slice(0, 3).join(' · ')}`
            : q.summary
              ? `\n${q.summary}`
              : '';
        return [
          `${q.title}${q.categoryLabel ? ` (${q.categoryLabel})` : ''}${delivPreview}`,
          q.billingCycle || 'Mensal',
          q.priceLabel || 'Sob consulta',
        ];
      }),
      headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.8, textColor: [35, 35, 42], cellPadding: 2.6 },
      columnStyles: {
        0: { cellWidth: 118 },
        1: { cellWidth: 28, halign: 'center' },
        2: { cellWidth: 32, halign: 'right', fontStyle: 'bold', textColor: [20, 20, 24] },
      },
      alternateRowStyles: { fillColor: [255, 249, 244] },
    });

    y =
      ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 24) + 6;
  }

  // 7. SECTION: Mapa & Tabela de Valores de Outdoors OOH
  const targetOutdoors = onlyAvailableOutdoors
    ? outdoors.filter((o) => o.availability === 'Disponível')
    : outdoors;

  if (includeOutdoors && targetOutdoors.length > 0) {
    sectionCounter += 1;
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(20, 20, 24);
    doc.text(
      `${String(sectionCounter).padStart(2, '0')}. Mídia Exterior — Tabela de Outdoors OOH (${targetOutdoors.length} ${onlyAvailableOutdoors ? 'pontos livres' : 'pontos'})`,
      16,
      y
    );
    y += 4;

    const freeCount = targetOutdoors.filter((o) => o.availability === 'Disponível').length;
    const resCount = targetOutdoors.filter((o) => o.availability === 'Reservado').length;
    const occCount = targetOutdoors.filter((o) => o.availability === 'Ocupado').length;

    doc.setFillColor(248, 248, 250);
    doc.setDrawColor(225, 225, 232);
    doc.roundedRect(16, y, pageW - 32, 9, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(40, 40, 48);
    doc.text(`Total Listado: ${targetOutdoors.length}`, 20, y + 5.7);
    doc.setTextColor(22, 163, 74);
    doc.text(`Livres: ${freeCount}`, 66, y + 5.7);
    doc.setTextColor(202, 138, 4);
    doc.text(`Reservados: ${resCount}`, 102, y + 5.7);
    doc.setTextColor(220, 38, 38);
    doc.text(`Ocupados: ${occCount}`, 144, y + 5.7);
    y += 11.5;

    autoTable(doc, {
      startY: y,
      margin: { left: 16, right: 16, bottom: 20 },
      head: [['Código', 'Ponto & Endereço Completo', 'Cidade', 'Formato', 'Status', 'Valor Ciclo']],
      body: targetOutdoors.map((o) => [
        o.code,
        `${o.title}\n${o.address}${o.notes ? ` · ${o.notes}` : ''}`,
        o.city,
        `${o.dimensions}\n${o.lighting}`,
        o.availability,
        formatBRL(o.bimonthlyPrice),
      ]),
      headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 7.7, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.4, textColor: [35, 35, 42], cellPadding: 2.3 },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold' },
        1: { cellWidth: 68 },
        2: { cellWidth: 24 },
        3: { cellWidth: 24 },
        4: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
      },
      alternateRowStyles: { fillColor: [250, 250, 252] },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.index === 4) {
          const val = String(hookData.cell.raw || '');
          if (val === 'Disponível') hookData.cell.styles.textColor = [22, 163, 74];
          else if (val === 'Reservado') hookData.cell.styles.textColor = [180, 120, 0];
          else if (val === 'Ocupado') hookData.cell.styles.textColor = [220, 38, 38];
        }
      },
    });

    y =
      ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 24) + 6;
  }

  // 8. Commercial Notes / Highlights Box (identical visual box to Cartas & Convites)
  const validNotes = (commercialNotes || []).filter((n) => n.trim().length > 0);
  if (validNotes.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const wrappedNotes = validNotes.map((item) =>
      doc.splitTextToSize(item.trim(), pageW - 46) as string[]
    );
    const totalLines = wrappedNotes.reduce((acc, lines) => acc + lines.length, 0);
    const boxH = 11 + totalLines * 4.2 + validNotes.length * 1.4;
    ensureSpace(boxH + 8);

    doc.setFillColor(248, 248, 250);
    doc.setDrawColor(225, 225, 232);
    doc.roundedRect(16, y, pageW - 32, boxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(r, g, b);
    doc.text('CONDIÇÕES COMERCIAIS & DIFERENCIAIS', 20, y + 5.8);

    let ny = y + 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(40, 40, 48);
    for (const noteLines of wrappedNotes) {
      doc.setFillColor(r, g, b);
      doc.circle(21.5, ny - 1.1, 0.85, 'F');
      doc.text(noteLines, 25, ny);
      ny += noteLines.length * 4.2 + 1.4;
    }
    y += boxH + 7;
  }

  // 9. Executive Signature Block (identical to Cartas & Convites)
  ensureSpace(34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(50, 50, 58);
  doc.text('Colocamo-nos à disposição para montar uma proposta personalizada 360° para sua marca.', 16, y);
  y += 10;

  doc.setDrawColor(160, 160, 170);
  doc.line(16, y + 4, 98, y + 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(20, 20, 24);
  doc.text(senderName || 'Emerson Carneiro dos Santos', 16, y + 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(80, 80, 90);
  doc.text(
    (senderRole || 'Diretor Comercial · Grupo FortMídia / FortNews').replace(
      /super\s*admin(\s*\/\s*diretoria)?/gi,
      'Diretor Comercial'
    ),
    16,
    y + 14
  );
  doc.text(
    `${senderPhone || '(11) 95779-2424'} · ${senderEmail || OFFICIAL_CONTACT_EMAIL}`,
    16,
    y + 18.5
  );

  // 10. Official Corporate Legal Footer on ALL pages (identical to Cartas & Convites)
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(230, 230, 235);
    doc.line(16, pageH - 14, pageW - 16, pageH - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(120, 120, 130);
    doc.text(
      `GRUPO FORT NEWS LTDA · CNPJ 66.550.817/0001-41 · ${siteSettings.siteDomain} · jornalfortnews.com.br`,
      16,
      pageH - 9
    );
    doc.text(`Página ${i} de ${pageCount}`, pageW - 16, pageH - 9, { align: 'right' });
  }

  const safeClient = recipientCompany.trim() || recipientName.trim();
  const clientSlug = safeClient
    ? `_${safeClient.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 26)}`
    : '';
  const filename = `FortMidia_Tabela_Oficial_Valores${clientSlug}.pdf`;

  return { doc, filename };
}

export async function generateOfficialPriceTablePdfFile(
  options: OfficialPriceTablePdfOptions
): Promise<{ file: File; blob: Blob; filename: string }> {
  const { doc, filename } = await buildOfficialPriceTablePdfDoc(options);
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { file, blob, filename };
}

export async function downloadOfficialPriceTablePdf(
  options: OfficialPriceTablePdfOptions
): Promise<string> {
  const { doc, filename } = await buildOfficialPriceTablePdfDoc(options);
  doc.save(filename);
  return filename;
}

export async function downloadPriceTablePdf(
  catalog: BudgetCatalogItem[],
  siteSettings: SiteSettings,
  quotas: CommercialQuota[] = [],
  outdoors: OutdoorPoint[] = [],
  newsPortalLogoUrl?: string
): Promise<void> {
  await downloadOfficialPriceTablePdf({
    brandMode: 'ambos',
    documentTitle: 'TABELA OFICIAL DE VALORES & MÍDIA KIT',
    includeCatalog: true,
    catalog,
    includeQuotas: quotas.length > 0,
    quotas,
    includeOutdoors: outdoors.length > 0,
    outdoors,
    siteSettings,
    newsPortalLogoUrl,
  });
}

export async function downloadOutdoorInventoryPdf(
  outdoors: OutdoorPoint[],
  siteSettings: SiteSettings,
  newsPortalLogoUrl?: string
): Promise<void> {
  await downloadOfficialPriceTablePdf({
    brandMode: 'ambos',
    documentTitle: 'MAPA & TABELA DE VALORES · OUTDOORS OOH',
    protocolCode: `OOH-FM-${new Date().getFullYear()}`,
    introText:
      'Confira o inventário oficial de Mídia Exterior (Outdoors OOH) do Grupo FortMídia com endereços estratégicos, dimensões, iluminação, disponibilidade em tempo real e valores de investimento por ciclo.',
    includeCatalog: false,
    catalog: [],
    includeQuotas: false,
    quotas: [],
    includeOutdoors: true,
    outdoors,
    siteSettings,
    newsPortalLogoUrl,
  });
}

export async function downloadOfficialLetterPdf(
  letter: OfficialLetterDocument,
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const [r, g, b] = hexToRgbTuple(letter.accentColor || '#fa6607');

  // Top accent corporate rule
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, pageW * 0.72, 3.2, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.72, 0, pageW * 0.28, 3.2, 'F');

  const isDualLogo = letter.headerLogoUrl === 'dual_fortmidia_fortnews';
  let y = 10.5;
  if (isDualLogo) {
    const [fmLogo, fnLogo] = await Promise.all([
      loadCleanLogoDataUrl(OFFICIAL_FORTMIDIA_LOGO_URL),
      loadCleanLogoDataUrl(OFFICIAL_FORTNEWS_LOGO_URL),
    ]);
    let cursorX = 16;
    if (fmLogo) {
      try {
        const targetH = 15.5;
        const targetW = Math.min(36, Math.max(22, targetH * fmLogo.aspect));
        doc.addImage(fmLogo.dataUrl, 'PNG', cursorX, y + 0.5, targetW, targetH);
        cursorX += targetW + 4;
      } catch {
        // ignore image error
      }
    }
    if (fnLogo) {
      try {
        const targetH = 13;
        const targetW = Math.min(34, Math.max(20, targetH * fnLogo.aspect));
        doc.addImage(fnLogo.dataUrl, 'PNG', cursorX, y + 1.8, targetW, targetH);
      } catch {
        // ignore image error
      }
    }
  } else {
    const resolvedLogoUrl = resolveOfficialLetterLogoUrl(letter);
    const logoInfo = await loadCleanLogoDataUrl(resolvedLogoUrl);

    if (logoInfo) {
      try {
        const isFortNews = resolvedLogoUrl === OFFICIAL_FORTNEWS_LOGO_URL;
        const targetH = isFortNews ? 16 : 18.5;
        const targetW = Math.min(54, Math.max(26, targetH * logoInfo.aspect));
        doc.addImage(logoInfo.dataUrl, 'PNG', 16, y, targetW, targetH);
      } catch {
        // ignore image error
      }
    }
  }

  // Right aligned doc reference & city/date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(r, g, b);
  const contestHeaderTitle = (letter.contestName || 'CONCURSO & PREMIAÇÃO')
    .trim()
    .toUpperCase()
    .slice(0, 36);
  const typeLabelMap: Record<OfficialLetterDocument['type'], string> = {
    convite_podcast: 'CARTA CONVITE OFICIAL · PODCAST',
    apresentacao_fortmidia: 'CARTA DE APRESENTAÇÃO INSTITUCIONAL',
    convite_patrocinio: 'CARTA CONVITE DE PATROCÍNIO',
    assessoria_mandato: 'PROPOSTA EXECUTIVA DE ASSESSORIA',
    convite_empresarial: 'CONVITE EMPRESARIAL · ECOSSISTEMA FORTMÍDIA',
    convite_melhores_ano: `CONVITE OFICIAL · ${contestHeaderTitle}`,
  };
  doc.text(typeLabelMap[letter.type], pageW - 16, 15, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 65, 75);
  doc.text(letter.dateCityLine, pageW - 16, 20.5, { align: 'right' });
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 130);
  doc.text(`Protocolo: ${letter.code}`, pageW - 16, 25, { align: 'right' });

  // Clean hairline rule under letterhead
  y = 33;
  doc.setDrawColor(210, 210, 218);
  doc.line(16, y, pageW - 16, y);
  y += 8;

  // Recipient block
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(230, 230, 236);
  doc.roundedRect(16, y, pageW - 32, 23, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 120);
  doc.text('A/C (DESTINATÁRIO):', 20, y + 6);
  doc.text('CARGO / FUNÇÃO:', pageW / 2 + 4, y + 6);

  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text((letter.recipientName || 'À Diretoria Executiva').slice(0, 42), 20, y + 11.2);
  doc.text((letter.recipientRole || 'Representante').slice(0, 38), pageW / 2 + 4, y + 11.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(70, 70, 80);
  doc.text(`Instituição / Empresa: ${(letter.recipientCompany || '—').slice(0, 40)}`, 20, y + 17.5);
  doc.text(`Contato: ${(letter.recipientContact || '—').slice(0, 40)}`, pageW / 2 + 4, y + 17.5);

  y += 31;

  // Subject REF
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(r, g, b);
  const subjectLines = doc.splitTextToSize(letter.subjectRef, pageW - 32);
  doc.text(subjectLines, 16, y);
  y += subjectLines.length * 5 + 4;

  // Podcast Session Schedule Box if convite_podcast
  if (letter.type === 'convite_podcast' && letter.podcastShowTitle) {
    doc.setFillColor(255, 248, 243);
    doc.setDrawColor(r, g, b);
    doc.roundedRect(16, y, pageW - 32, 19, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(r, g, b);
    doc.text(`PROGRAMA: ${letter.podcastShowTitle.toUpperCase()}`, 20, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(35, 35, 42);
    doc.text(
      `Data Sugerida: ${letter.podcastEpisodeDate || 'A definir'}   ·   Horário: ${letter.podcastEpisodeTime || '16h00 às 20h00'}`,
      20,
      y + 11.2
    );
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 90);
    doc.text(
      `Local: ${letter.podcastStudioAddress || 'Estúdio Oficial Grupo FortNews · Franco da Rocha - SP'}`,
      20,
      y + 16
    );
    y += 25;
  }

  // Contest / Award Custom Box if convite_melhores_ano
  if (
    letter.type === 'convite_melhores_ano' &&
    (letter.contestName ||
      letter.contestCategory ||
      letter.contestDeadline ||
      letter.contestLocation ||
      letter.contestRegistrationUrl)
  ) {
    const contestHeading = [
      (letter.contestName || 'TROFÉU MELHORES DO ANO').toUpperCase(),
      letter.contestEdition ? `(${letter.contestEdition.toUpperCase()})` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const detailLines: string[] = [];
    if (letter.contestCategory?.trim()) {
      detailLines.push(`Categoria / Modalidade: ${letter.contestCategory.trim()}`);
    }
    if (letter.contestDeadline?.trim()) {
      detailLines.push(`Cronograma / Prazos: ${letter.contestDeadline.trim()}`);
    }
    if (letter.contestLocation?.trim()) {
      detailLines.push(`Local / Abrangência: ${letter.contestLocation.trim()}`);
    }
    if (letter.contestRegistrationUrl?.trim()) {
      detailLines.push(`Link Oficial de Participação: ${letter.contestRegistrationUrl.trim()}`);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const wrappedContestLines = detailLines.flatMap(
      (line) => doc.splitTextToSize(line, pageW - 40) as string[]
    );
    const boxH = 12 + wrappedContestLines.length * 4.4;

    doc.setFillColor(255, 250, 240);
    doc.setDrawColor(r, g, b);
    doc.roundedRect(16, y, pageW - 32, boxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(r, g, b);
    doc.text(contestHeading.slice(0, 74), 20, y + 6.2);

    let cy = y + 11.4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(35, 35, 42);
    for (const line of wrappedContestLines) {
      doc.text(line, 20, cy);
      cy += 4.4;
    }
    y += boxH + 6;
  }

  // Greeting
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 28);
  const greetingLines = doc.splitTextToSize(letter.greeting || 'Prezado(a),', pageW - 32);
  doc.text(greetingLines, 16, y);
  y += greetingLines.length * 4.8 + 3;

  // Body paragraphs
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(42, 42, 48);
  const paragraphs = (letter.bodyText || '').split(/\n\s*\n/).filter(Boolean);
  for (const para of paragraphs) {
    const lines = doc.splitTextToSize(para.trim(), pageW - 32);
    if (y + lines.length * 4.8 > pageH - 48) {
      doc.addPage();
      y = 20;
    }
    doc.text(lines, 16, y);
    y += lines.length * 4.7 + 4.5;
  }

  // Highlights bullets
  const validBullets = (letter.highlights || []).filter((h) => h.trim().length > 0);
  if (validBullets.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    const wrappedBullets = validBullets.map((item) =>
      doc.splitTextToSize(item.trim(), pageW - 46) as string[]
    );
    const totalBulletLines = wrappedBullets.reduce((acc, lines) => acc + lines.length, 0);
    const boxH = 11 + totalBulletLines * 4.5 + validBullets.length * 1.6;
    if (y + boxH + 6 > pageH - 36) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(248, 248, 250);
    doc.setDrawColor(225, 225, 232);
    doc.roundedRect(16, y, pageW - 32, boxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(r, g, b);
    doc.text('DIFERENCIAIS & ENTREGAS OFICIAIS', 20, y + 6);

    let by = y + 11.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(35, 35, 42);
    for (const bulletLines of wrappedBullets) {
      doc.setFillColor(r, g, b);
      doc.circle(21.5, by - 1.1, 0.9, 'F');
      doc.text(bulletLines, 25, by);
      by += bulletLines.length * 4.5 + 1.6;
    }
    y += boxH + 7;
  }

  // Closing & Signature
  if (y > pageH - 52) {
    doc.addPage();
    y = 24;
  }
  if (letter.closingLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(42, 42, 48);
    const closingLines = doc.splitTextToSize(letter.closingLine, pageW - 32);
    doc.text(closingLines, 16, y);
    y += closingLines.length * 4.8 + 10;
  }

  doc.setDrawColor(160, 160, 170);
  doc.line(16, y + 6, 98, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text(letter.senderName || 'Emerson Carneiro dos Santos', 16, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(80, 80, 90);
  doc.text(
    letter.senderRole || 'Editor-Chefe & Diretor Executivo · Grupo FortMídia / FortNews',
    16,
    y + 16
  );
  doc.text(
    `${letter.senderPhone || '(11) 95779-2424'} · ${letter.senderEmail || OFFICIAL_CONTACT_EMAIL}`,
    16,
    y + 20.5
  );

  // Corporate legal footer on all pages
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(230, 230, 235);
    doc.line(16, pageH - 14, pageW - 16, pageH - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(120, 120, 130);
    doc.text(
      `GRUPO FORT NEWS LTDA · CNPJ 66.550.817/0001-41 · ${siteSettings.siteDomain} · jornalfortnews.com.br`,
      16,
      pageH - 9
    );
    doc.text(`Página ${i} de ${pageCount}`, pageW - 16, pageH - 9, { align: 'right' });
  }

  const safeCode = letter.code.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${safeCode}_${letter.type}.pdf`);
}

export async function downloadInstitutionalDossierPdf(
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  let y = await drawLetterhead(
    doc,
    siteSettings,
    'APRESENTAÇÃO INSTITUCIONAL 360°',
    'FORTMÍDIA, FORTNEWS & FORTTECH',
    'CNPJ 66.550.817/0001-41 · CIMBAJU'
  );

  // Intro executive summary block
  doc.setFillColor(249, 249, 251);
  doc.setDrawColor(225, 225, 232);
  doc.roundedRect(14, y, pageW - 28, 35, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(250, 102, 7);
  doc.text('A MAIOR POTÊNCIA DE COMUNICAÇÃO E TECNOLOGIA DO CIMBAJU', 18, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(45, 45, 55);
  const introText = doc.splitTextToSize(
    'O Grupo FortMídia e o Grupo FortNews integram jornalismo digital 24/7, mídia exterior OOH (Outdoors 9x3m), estúdio próprio de Podcasts (16h–20h), divisão impressa (Revista A4 & Tabloide Quinzenal), Agência 360° e soluções FortTech com Inteligência Artificial (FortChat e ERP/CRM AcertGo).',
    pageW - 36
  );
  doc.text(introText, 18, y + 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(24, 24, 28);
  doc.text(
    'Direção Executiva & Editorial: Emerson Carneiro dos Santos (Editor-Chefe & Diretor Executivo) · +22 anos · +R$ 2 Bi VGV',
    18,
    y + 30
  );
  y += 41;

  // Section 1: 6 Verticais
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('01. Ecossistema de Verticais Estratégicas & Soluções FortTech', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Vertical / Canal', 'Alcance & Infraestrutura', 'Diferencial Competitivo']],
    body: [
      [
        'Portal Jornal FortNews & Fala Cidadão',
        'Jornalismo 24/7 em 5 cidades do CIMBAJU + SP/Brasil',
        'Apuração investigativa com Editor-Chefe Emerson Carneiro dos Santos e canal Fala Cidadão',
      ],
      [
        'Rede FortMídia OOH (Outdoors 9x3m)',
        '+420 mil impactos/dia nas 5 cidades do CIMBAJU',
        'Pontos Frontlight iluminados em rodovias e acessos centrais com mapa de disponibilidade ao vivo',
      ],
      [
        'Estúdio FortNews Podcast (16h–20h)',
        '7 programas semanais oficiais + locação R$ 300/h',
        'Captação multicâmera, cortes ágeis em Reels/Shorts e repasse transparente 50/50',
      ],
      [
        'Impresso & Eventos Proprietários',
        'Revista Mensal A4, Tabloide Quinzenal e Melhores do Ano',
        'Troféu corporativo, Trio Elétrico FortNews e Espaço Próprio de Eventos no CIMBAJU',
      ],
      [
        'FortTech · FortChat (Multiatendimento IA)',
        'WhatsApp, Instagram, Messenger e Web com IA 24/7',
        'Plataforma empresarial de multiatendimento com filas inteligentes, funil Kanban e agentes IA',
      ],
      [
        'FortTech · ERP/CRM AcertGo Imobiliárias',
        'ERP + CRM + Site Imobiliário Próprio + IA',
        'Alta performance para imobiliárias com qualificação automática de leads, site SEO e gestão de VGV',
      ],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.6, textColor: [39, 39, 42], cellPadding: 2.3 },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 50;
  y += 7;

  // Section 2: Regional CIMBAJU Coverage & Channels
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('02. Cobertura Regional & Estrutura de Canais CIMBAJU 2026', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Canal / Ativo de Mídia', 'Formato / Frequência', 'Alcance Estimado', 'Diferenciais de Entrega']],
    body: [
      ['Portal Jornal FortNews', 'Digital 24/7 + Selos', '185 mil leitores/mês', 'Publieditorial, Superbanner e integração Fala Cidadão'],
      ['Rede Outdoors CIMBAJU', 'Lona 9x3m / 10x4m', '420 mil impactos/dia', 'Iluminação Frontlight, instalação e checking fotográfico'],
      ['Estúdio FortNews Podcast', 'Grade 16h–20h (7 shows)', '310 mil views/mês', 'Transmissão multicâmera, QR Code ao vivo e cortes Reels'],
      ['Revista A4 & Tabloide', 'Mensal / Quinzenal', 'Distribuição dirigida', 'Acabamento couché em empresas, clínicas e gabinetes'],
    ],
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.6, textColor: [39, 39, 42], cellPadding: 2.2 },
    alternateRowStyles: { fillColor: [255, 248, 243] },
  });

  doc.addPage();
  y = await drawLetterhead(
    doc,
    siteSettings,
    'PLANOS, FORTTECH & REGRAS',
    'MÍDIA KIT 2026',
    'Atendimento: (11) 95779-2424'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('03. Planos Oficiais de Mídia & Produtos FortTech IA', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Plano / Solução', 'Investimento', 'Escopo Incluído', 'Periodicidade']],
    body: [
      ['Editorial & Revista A4', 'R$ 2.950', 'Matéria especial no Portal FortNews + Página dupla Revista A4', 'Edição mensal'],
      ['Cota Master Podcast', 'R$ 3.800', 'Vinheta, QR Code nos 7 programas (16h–20h) + 8 Reels/Shorts', 'Mensal (trimestral)'],
      ['Circuito Outdoor 9x3m', 'R$ 4.600', 'Veiculação contínua 9x3m + lona + instalação + checking', 'Bimestral (60 dias)'],
      ['Agência & Branding 360°', 'R$ 5.400', '12 vídeos verticais + tráfego pago por CEP + assessoria', 'Mensal recorrente'],
      ['FortTech · FortChat IA', 'R$ 497', 'Plataforma de multiatendimento empresarial (WhatsApp/IG/Web) com IA', 'Mensal (SaaS)'],
      ['FortTech · ERP/CRM AcertGo', 'R$ 790', 'ERP/CRM para imobiliárias de alta performance com site próprio e IA', 'Mensal (SaaS)'],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: [39, 39, 42], cellPadding: 2.5 },
    columnStyles: { 1: { fontStyle: 'bold' } },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  y += 9;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text('04. Diretrizes de Governança Comercial & Locação de Estúdio', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Modalidade Operacional', 'Regra de Repasse / Tarifa', 'Benefícios & Escopo']],
    body: [
      [
        'Captação Própria (Apresentadores / Parceiros)',
        'Repasse 50% / 50%',
        'Apresentador ou parceiro capta o patrocinador usando estrutura, mídia e estúdio FortNews',
      ],
      [
        'Captação da Casa (Comercial FortMídia)',
        'Retenção 100% Matriz',
        'Contratos diretos da diretoria comercial aplicados nos pacotes de grade e combos OOH',
      ],
      [
        'Locação Avulsa de Estúdio Podcast',
        'R$ 300,00 / hora',
        'Locatário utiliza cenário, áudio e vídeo multicâmera e retém 100% de seus patrocinadores',
      ],
    ],
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [39, 39, 42], cellPadding: 2.6 },
    columnStyles: { 1: { fontStyle: 'bold' } },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  y += 10;

  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(220, 220, 226);
  doc.roundedRect(14, y, pageW - 28, 30, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(20, 20, 24);
  doc.text('Canais Oficiais de Atendimento & Redes Sociais', 18, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(65, 65, 75);
  doc.text('GRUPO FORT NEWS LTDA · CNPJ: 66.550.817/0001-41 · Franco da Rocha / SP', 18, y + 12.5);
  doc.text(
    `WhatsApp Executivo: (11) 95779-2424 · E-mail Oficial: ${OFFICIAL_CONTACT_EMAIL}`,
    18,
    y + 18
  );
  doc.text(
    'Instagram: @grupofortnews · Facebook: /portalfortnew · YouTube: @FortnewsPodcast',
    18,
    y + 23.5
  );

  drawFooter(doc, siteSettings);
  doc.save('Grupo_FortMidia_Apresentacao_Institucional_360.pdf');
}

export async function downloadAwardsInvitationPdf(
  params: {
    companyName?: string;
    responsibleName?: string;
    categoryName?: string;
    customNote?: string;
    editionConfig: AwardEditionConfig;
    categories: AwardCategory[];
    registrationUrl: string;
    votingUrl?: string;
    senderName?: string;
    senderRole?: string;
    senderPhone?: string;
    senderEmail?: string;
  },
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const { editionConfig, categories } = params;

  // Top orange & gold ceremonial bar
  doc.setFillColor(250, 102, 7);
  doc.rect(0, 0, pageW * 0.68, 3.6, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.68, 0, pageW * 0.32, 3.6, 'F');

  const [fmLogo, fnLogo] = await Promise.all([
    loadCleanLogoDataUrl(OFFICIAL_FORTMIDIA_LOGO_URL),
    loadCleanLogoDataUrl(OFFICIAL_FORTNEWS_LOGO_URL),
  ]);

  let cursorX = 14;
  if (fmLogo) {
    try {
      const h = 15;
      const w = Math.min(36, Math.max(22, h * fmLogo.aspect));
      doc.addImage(fmLogo.dataUrl, 'PNG', cursorX, 9.5, w, h);
      cursorX += w + 4;
    } catch {
      // ignore
    }
  }
  if (fnLogo) {
    try {
      const h = 12.5;
      const w = Math.min(34, Math.max(20, h * fnLogo.aspect));
      doc.addImage(fnLogo.dataUrl, 'PNG', cursorX, 11, w, h);
      cursorX += w + 4;
    } catch {
      // ignore
    }
  }

  // Right document classification
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(250, 102, 7);
  doc.text('CARTA CONVITE OFICIAL', pageW - 14, 13.5, { align: 'right' });

  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text(`TROFÉU MELHORES DO ANO ${editionConfig.editionYear}`, pageW - 14, 18.8, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(95, 95, 105);
  doc.text(
    `Franco da Rocha / CIMBAJU · Emissão: ${new Date().toLocaleDateString('pt-BR')}`,
    pageW - 14,
    23.5,
    { align: 'right' }
  );

  let y = 29;
  doc.setDrawColor(220, 220, 228);
  doc.line(14, y, pageW - 14, y);
  y += 6.5;

  // Destinatário Box
  const recipientCompany = params.companyName?.trim() || 'À Diretoria / Empresário(a) Convidado(a)';
  const recipientPerson = params.responsibleName?.trim() || 'Representante Legal / Marketing';
  const targetCat = params.categoryName?.trim() || 'Categoria Empresarial Correspondente';

  doc.setFillColor(250, 249, 246);
  doc.setDrawColor(212, 175, 55);
  doc.roundedRect(14, y, pageW - 28, 22, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(150, 110, 20);
  doc.text('EMPRESA CONVIDADA:', 18, y + 5.5);
  doc.text('CATEGORIA SUGERIDA:', pageW / 2 + 4, y + 5.5);

  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text(recipientCompany.slice(0, 44), 18, y + 11);
  doc.text(targetCat.slice(0, 40), pageW / 2 + 4, y + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 75, 85);
  doc.text(`A/C: ${recipientPerson.slice(0, 42)}`, 18, y + 17);
  doc.text(
    `Prazo de Inscrição: ${formatDateBR(editionConfig.registrationDeadline)} · Votação até ${formatDateBR(editionConfig.votingDeadline)}`,
    pageW / 2 + 4,
    y + 17
  );

  y += 29;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(250, 102, 7);
  doc.text(
    `CONVITE PARA PARTICIPAR DO ${editionConfig.title.toUpperCase()} (${editionConfig.editionYear})`,
    14,
    y
  );
  y += 6;

  // Intro paragraphs
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  doc.setTextColor(40, 40, 48);
  const paras = [
    `O Grupo FortMídia e o Portal Jornal FortNews (CNPJ 66.550.817/0001-41) têm a honra de convidar a empresa ${recipientCompany} para participar oficialmente da edição ${editionConfig.editionYear} do Troféu Melhores do Ano CIMBAJU, que reconhece as marcas, clínicas, comércios e prestadores de serviço mais admirados pela população de Franco da Rocha, Caieiras, Francisco Morato, Cajamar e Mairiporã.`,
    `A premiação conta com portal integrado de votação popular nos sites oficiais da FortMídia e do Jornal FortNews, com auditoria rigorosa anti-duplicidade (validação individual por WhatsApp + trava por dispositivo, limitando 1 voto por categoria por eleitor) e gráfico de apuração em tempo real aberto ao público.`,
  ];
  if (params.customNote?.trim()) {
    paras.push(`Observação da Diretoria: ${params.customNote.trim()}`);
  }
  for (const p of paras) {
    const lines = doc.splitTextToSize(p, pageW - 28) as string[];
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 3.5;
  }

  // Como Participar Box
  doc.setFillColor(255, 248, 243);
  doc.setDrawColor(250, 102, 7);
  doc.roundedRect(14, y, pageW - 28, 30, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(250, 102, 7);
  doc.text('COMO CADASTRAR SUA EMPRESA E PARTICIPAR:', 18, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(35, 35, 42);
  doc.text(
    `1. Acesse o link oficial de cadastro: ${params.registrationUrl}`,
    18,
    y + 12
  );
  doc.text(
    '2. Selecione a categoria da sua empresa, preencha os dados, descrição e envie sua logomarca oficial.',
    18,
    y + 17.5
  );
  doc.text(
    `3. Após aprovação da Diretoria, compartilhe o link de votação (${params.votingUrl || params.registrationUrl}) com seus clientes.`,
    18,
    y + 23
  );
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Solenidade Prevista: ${formatDateBR(editionConfig.ceremonyDate)} · Local: ${editionConfig.ceremonyLocation}`,
    18,
    y + 28
  );
  y += 35.5;

  // Categories Grid Table
  const activeCats = categories.filter((c) => c.active);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(20, 20, 24);
  doc.text(`Categorias Oficiais em Disputa (${activeCats.length}):`, 14, y);
  y += 2.5;

  const colCount = 3;
  const rows: string[][] = [];
  for (let i = 0; i < activeCats.length; i += colCount) {
    rows.push([
      activeCats[i] ? `• ${activeCats[i].name}` : '',
      activeCats[i + 1] ? `• ${activeCats[i + 1].name}` : '',
      activeCats[i + 2] ? `• ${activeCats[i + 2].name}` : '',
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Segmentos Participantes', 'Segmentos Participantes', 'Segmentos Participantes']],
    body: rows,
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 7.8 },
    bodyStyles: { fontSize: 7.8, textColor: [39, 39, 42], cellPadding: 2 },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 36;
  y += 9;

  if (y > pageH - 42) {
    doc.addPage();
    y = 22;
  }

  doc.setDrawColor(160, 160, 170);
  doc.line(14, y + 6, 98, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 20, 24);
  doc.text(params.senderName || 'Emerson Carneiro dos Santos', 14, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(80, 80, 90);
  doc.text(
    params.senderRole || 'Editor-Chefe & Diretor Executivo · Grupo FortMídia / Jornal FortNews',
    14,
    y + 16
  );
  doc.text(
    `WhatsApp Oficial: ${params.senderPhone || '(11) 95779-2424'} · ${params.senderEmail || OFFICIAL_CONTACT_EMAIL}`,
    14,
    y + 20.5
  );

  drawFooter(doc, siteSettings);
  const safeSlug = (params.companyName || 'Geral')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 24);
  doc.save(`Carta_Convite_Melhores_do_Ano_${editionConfig.editionYear}_${safeSlug}.pdf`);
}

function drawPdfCheckbox(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
  label: string,
  maxWidth = 170
): number {
  doc.setDrawColor(90, 90, 100);
  doc.setFillColor(checked ? 250 : 255, checked ? 102 : 255, checked ? 7 : 255);
  doc.rect(x, y - 3.1, 3.6, 3.6, checked ? 'FD' : 'D');
  if (checked) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('X', x + 1.8, y - 0.3, { align: 'center' });
  }
  doc.setFont('helvetica', checked ? 'bold' : 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(32, 32, 38);
  const lines = doc.splitTextToSize(label, maxWidth) as string[];
  doc.text(lines, x + 5.2, y - 0.3);
  return Math.max(4.8, lines.length * 4.0 + 1.2);
}

export async function downloadStudioImageReleasePdf(
  params: {
    programName: string;
    hostName: string;
    recordingDateIso: string;
    recordingTime: string;
    episodeTheme?: string;
    blankTemplate?: boolean;
    record: StudioGuestAuthorizationSurvey;
  },
  siteSettings: SiteSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const blank = Boolean(params.blankTemplate);
  const r = params.record;

  // Top Orange & Gold Bar
  doc.setFillColor(250, 102, 7);
  doc.rect(0, 0, pageW * 0.72, 3.5, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.72, 0, pageW * 0.28, 3.5, 'F');

  const [fnLogo, fmLogo] = await Promise.all([
    loadCleanLogoDataUrl(OFFICIAL_FORTNEWS_LOGO_URL),
    loadCleanLogoDataUrl(OFFICIAL_FORTMIDIA_LOGO_URL),
  ]);

  let cursorX = 14;
  if (fnLogo) {
    try {
      const h = 13;
      const w = Math.min(34, Math.max(20, h * fnLogo.aspect));
      doc.addImage(fnLogo.dataUrl, 'PNG', cursorX, 9, w, h);
      cursorX += w + 3.5;
    } catch {
      // ignore
    }
  }
  if (fmLogo) {
    try {
      const h = 13.5;
      const w = Math.min(34, Math.max(20, h * fmLogo.aspect));
      doc.addImage(fmLogo.dataUrl, 'PNG', cursorX, 9, w, h);
    } catch {
      // ignore
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(250, 102, 7);
  doc.text('ESTÚDIO PODCAST · DIREITO DE IMAGEM & PESQUISA', pageW - 14, 12.5, {
    align: 'right',
  });
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('AUTORIZAÇÃO DE IMAGEM, CORTES & FICHA INICIAL', pageW - 14, 17.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(95, 95, 105);
  doc.text(
    `Grupo FortMídia / Jornal FortNews · CNPJ 66.550.817/0001-41 · Emissão: ${new Date().toLocaleDateString('pt-BR')}`,
    pageW - 14,
    22,
    { align: 'right' }
  );

  let y = 26.5;
  doc.setDrawColor(224, 224, 232);
  doc.line(14, y, pageW - 14, y);
  y += 4.5;

  // BLOCO 1: PROGRAMA & DADOS DO CONVIDADO (REDES SOCIAIS, TELEFONE, E-MAIL)
  doc.setFillColor(24, 24, 27);
  doc.roundedRect(14, y, pageW - 28, 6.2, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('1. IDENTIFICAÇÃO DO PROGRAMA, DADOS DO CONVIDADO & REDES SOCIAIS', 17, y + 4.3);
  y += 8;

  const drawField = (
    label: string,
    val: string,
    fx: number,
    fy: number,
    fw: number,
    lineFallback = true
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(100, 100, 112);
    doc.text(label.toUpperCase(), fx, fy);
    const displayVal = blank ? '' : (val || '').trim();
    if (displayVal) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(20, 20, 24);
      doc.text(displayVal.slice(0, 68), fx, fy + 4.3, { maxWidth: fw - 2 });
    } else if (lineFallback) {
      doc.setDrawColor(195, 195, 205);
      doc.line(fx, fy + 4.8, fx + fw - 3, fy + 4.8);
    }
  };

  doc.setFillColor(249, 249, 251);
  doc.setDrawColor(225, 225, 232);
  doc.roundedRect(14, y, pageW - 28, 46.5, 1.5, 1.5, 'FD');

  const col1X = 17.5;
  const col2X = 109;
  const halfW = 86;

  drawField('Programa / Podcast', params.programName, col1X, y + 4.2, halfW);
  drawField(
    'Data & Horário da Gravação',
    `${formatDateBR(params.recordingDateIso)}${params.recordingTime ? ` · ${params.recordingTime}` : ''}`,
    col2X,
    y + 4.2,
    halfW
  );

  drawField('Apresentador(es)', params.hostName, col1X, y + 12.2, halfW);
  drawField('Tema / Pauta do Episódio', params.episodeTheme || '', col2X, y + 12.2, halfW);

  drawField('Nome Completo do(a) Convidado(a)', r.guestFullName, col1X, y + 20.2, halfW);
  drawField('CPF / RG (Documento)', r.guestDocument, col2X, y + 20.2, halfW);

  drawField('Empresa / Cargo / Profissão', r.guestCompanyRole, col1X, y + 28.2, halfW);
  drawField('Telefone / WhatsApp', r.phone, col2X, y + 28.2, halfW);

  drawField('E-mail para Envio dos Cortes & Links', r.email, col1X, y + 36.2, halfW);
  drawField(
    'Instagram (@) & Outras Redes (TikTok / YouTube / Site)',
    [r.instagram, r.otherSocials].filter(Boolean).join(' · '),
    col2X,
    y + 36.2,
    halfW
  );

  y += 50.5;

  // BLOCO 2: TERMO DE AUTORIZAÇÃO DE DIREITO DE IMAGEM, CORTES E REDES SOCIAIS
  doc.setFillColor(250, 102, 7);
  doc.roundedRect(14, y, pageW - 28, 6.2, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text(
    '2. TERMO DE AUTORIZAÇÃO DE DIREITO DE IMAGEM, VOZ, CORTES E REDES SOCIAIS',
    17,
    y + 4.3
  );
  y += 8.2;

  const guestDisplayName =
    !blank && r.guestFullName.trim()
      ? r.guestFullName.trim()
      : '__________________________________________________';
  const docDisplay =
    !blank && r.guestDocument.trim() ? r.guestDocument.trim() : '_______________________';
  const progDisplay = params.programName?.trim() || 'FortNews Podcast';

  const legalParagraphs = [
    `Pelo presente instrumento particular, eu, ${guestDisplayName}, portador(a) do documento nº ${docDisplay}, na qualidade de convidado(a)/entrevistado(a) do programa "${progDisplay}", AUTORIZO, a título gratuito, definitivo e sem ônus, o Grupo FortMídia e o Portal Jornal FortNews (CNPJ 66.550.817/0001-41) a captar, gravar, editar e veicular minha imagem, voz, nome e declarações prestadas durante a gravação.`,
    `A presente autorização abrange a transmissão integral do episódio, bem como a criação e edição de CORTES DE VÍDEO (formatos verticais 9:16 e horizontais 16:9), trechos em áudio, fotografias e thumbnails promocionais para vinculação e impulsionamento orgânico ou institucional nas redes sociais oficiais (Instagram Reels, YouTube, YouTube Shorts, TikTok, Facebook, LinkedIn, Spotify), Portal Jornal FortNews (${siteSettings.newsPortalUrl}) e rede de parceiros, em conformidade com a Lei Geral de Proteção de Dados (LGPD - Lei nº 13.709/2018).`,
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(35, 35, 42);
  for (const para of legalParagraphs) {
    const wrapped = doc.splitTextToSize(para, pageW - 28) as string[];
    doc.text(wrapped, 14, y);
    y += wrapped.length * 3.7 + 2;
  }

  y += 1;
  y += drawPdfCheckbox(
    doc,
    14,
    y,
    !blank && r.authorizeImageAndClips,
    'Autorizo a gravação completa, produção de cortes de vídeo e veiculação nas redes sociais e portais do Grupo FortMídia / FortNews.'
  );
  y += drawPdfCheckbox(
    doc,
    14,
    y,
    !blank && r.authorizeCollabAndTagging,
    'Autorizo a marcação do meu perfil / convite de Collab nas postagens do Instagram, YouTube e demais redes sociais informadas.'
  );
  y += drawPdfCheckbox(
    doc,
    14,
    y,
    !blank && r.authorizeCommercialShowcase,
    'Autorizo o uso de trechos como portfólio institucional e chamadas de divulgação do programa/estúdio.'
  );

  y += 2.5;

  // BLOCO 3: PESQUISA INICIAL & AVALIAÇÃO DA ENTREVISTA
  doc.setFillColor(24, 24, 27);
  doc.roundedRect(14, y, pageW - 28, 6.2, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('3. PESQUISA INICIAL & AVALIAÇÃO DA EXPERIÊNCIA NO ESTÚDIO', 17, y + 4.3);
  y += 8.2;

  doc.setFillColor(252, 251, 248);
  doc.setDrawColor(220, 220, 228);
  doc.roundedRect(14, y, pageW - 28, 52, 1.5, 1.5, 'FD');

  let sy = y + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(20, 20, 24);
  doc.text('a) É a sua primeira vez participando do estúdio / programa?', 17.5, sy);
  sy += 4.6;
  drawPdfCheckbox(doc, 19, sy, !blank && r.isFirstTime === 'sim', 'Sim, é minha primeira vez', 52);
  drawPdfCheckbox(
    doc,
    72,
    sy,
    !blank && r.isFirstTime === 'nao',
    `Não, já participei antes${!blank && r.previousVisitsInfo ? ` (${r.previousVisitsInfo})` : ' — Qual/Quantas vezes: __________________'}`,
    118
  );
  sy += 6.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(20, 20, 24);
  doc.text('b) O que achou / Gostou da entrevista e condução?', 17.5, sy);
  const starsText = blank
    ? 'Nota (1 a 5): [  ] 1   [  ] 2   [  ] 3   [  ] 4   [  ] 5'
    : `Nota atribuida: ${r.satisfactionStars} / 5 estrelas`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(180, 120, 10);
  doc.text(starsText, pageW - 18, sy, { align: 'right' });
  sy += 4.6;

  drawPdfCheckbox(doc, 19, sy, !blank && r.likedInterview === 'Excelente', 'Excelente / Amei', 40);
  drawPdfCheckbox(doc, 60, sy, !blank && r.likedInterview === 'Muito Boa', 'Muito Boa', 35);
  drawPdfCheckbox(doc, 96, sy, !blank && r.likedInterview === 'Boa', 'Boa', 30);
  drawPdfCheckbox(
    doc,
    126,
    sy,
    !blank && r.likedInterview === 'Regular',
    'Regular / Pode melhorar',
    62
  );
  sy += 6.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(20, 20, 24);
  doc.text('c) Como avalia a estrutura, recepção e atendimento da equipe?', 17.5, sy);
  sy += 4.6;
  drawPdfCheckbox(
    doc,
    19,
    sy,
    !blank && r.studioSupportRating === 'Excelente',
    'Excelente',
    35
  );
  drawPdfCheckbox(doc, 54, sy, !blank && r.studioSupportRating === 'Bom', 'Bom', 30);
  drawPdfCheckbox(doc, 84, sy, !blank && r.studioSupportRating === 'Regular', 'Regular', 32);
  drawPdfCheckbox(
    doc,
    122,
    sy,
    !blank && r.wouldRecommend,
    'Indicaria o estúdio/podcast a outros convidados',
    72
  );
  sy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(20, 20, 24);
  doc.text('d) Alguma sugestão de tema, pauta futura ou melhoria?', 17.5, sy);
  sy += 4.4;

  if (!blank && r.suggestions.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(40, 40, 48);
    const sugLines = doc.splitTextToSize(r.suggestions.trim(), pageW - 36) as string[];
    doc.text(sugLines.slice(0, 3), 18, sy);
  } else {
    doc.setDrawColor(190, 190, 200);
    doc.line(18, sy + 2.5, pageW - 18, sy + 2.5);
    doc.line(18, sy + 8.5, pageW - 18, sy + 8.5);
  }

  y += 56;

  // BLOCO 4: LOCAL, DATA & ASSINATURAS
  if (y > pageH - 42) {
    doc.addPage();
    y = 22;
  }

  const cityDisplay = !blank && r.cityLocation.trim() ? r.cityLocation.trim() : 'Franco da Rocha / SP';
  const dateDisplay =
    !blank && r.signedDateIso
      ? formatDateBR(r.signedDateIso)
      : '_____ / _____ / _________';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(40, 40, 48);
  doc.text(`${cityDisplay}, ${dateDisplay}`, 14, y);
  y += 14;

  doc.setDrawColor(120, 120, 130);
  doc.line(14, y, 98, y);
  doc.line(112, y, pageW - 14, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 20, 24);
  doc.text(
    !blank && r.guestFullName.trim()
      ? r.guestFullName.trim().slice(0, 42)
      : 'Assinatura do(a) Convidado(a) / Entrevistado(a)',
    56,
    y + 4.5,
    { align: 'center' }
  );
  doc.text('Produção Estúdio FortNews / Grupo FortMídia', 154, y + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(95, 95, 105);
  doc.text(
    !blank && r.guestDocument.trim()
      ? `Convidado(a) · Doc: ${r.guestDocument.trim()}`
      : 'Autorização de Uso de Imagem, Voz e Cortes',
    56,
    y + 8.5,
    { align: 'center' }
  );
  doc.text(
    !blank && r.recordedBy.trim() ? `Recebido por: ${r.recordedBy.trim()}` : 'Conferência de Estúdio',
    154,
    y + 8.5,
    { align: 'center' }
  );

  drawFooter(doc, siteSettings);
  const safeGuest = (blank ? 'Formulario_Em_Branco' : r.guestFullName || params.programName || 'Convidado')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 28);
  doc.save(`Autorizacao_Imagem_e_Pesquisa_${safeGuest}.pdf`);
}

/* ============================================================================
 * DECLARAÇÃO OFICIAL DE JORNALISTA / CHEFE DE REDAÇÃO & CREDENCIAL DE IMPRENSA
 * (Acesso Exclusivo Super Admin — Apresentação em Eventos & Coletivas)
 * ============================================================================ */

export type PressCredentialBrandMode = 'ambos' | 'fortnews' | 'fortmidia';
export type PressCredentialTheme = 'executivo' | 'classico';

export interface PressCredentialPdfData {
  protocolCode: string;
  issueCityDate: string;
  brandMode: PressCredentialBrandMode;
  theme: PressCredentialTheme;
  documentTitle: string;
  documentSubtitle: string;
  journalistName: string;
  journalistRg: string;
  journalistCpf?: string;
  journalistMtb?: string;
  journalistRole: string;
  portalName: string;
  groupName: string;
  companyCnpj: string;
  photoDataUrl?: string;
  recipientHeading: string;
  eventName?: string;
  eventOrganizer?: string;
  eventLocation?: string;
  eventDate?: string;
  validityLabel: string;
  declarationBody: string;
  signerName: string;
  signerRole: string;
  contactPhone: string;
  contactEmail: string;
  portalUrl: string;
  includePressBadgePage: boolean;
}

function buildCredentialAuthHash(protocol: string, rg: string): string {
  const seed = `${protocol}|${rg}|FORTNEWS-PRESS-2026`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `FN-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

async function loadPhotoForPdf(src?: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const sizeW = 360;
          const sizeH = 450; // 4:5 portrait crop
          const canvas = document.createElement('canvas');
          canvas.width = sizeW;
          canvas.height = sizeH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          const iw = img.naturalWidth || sizeW;
          const ih = img.naturalHeight || sizeH;
          const scale = Math.max(sizeW / iw, sizeH / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = (sizeW - dw) / 2;
          const dy = (sizeH - dh) / 3; // slight top-bias for face framing
          ctx.fillStyle = '#18181B';
          ctx.fillRect(0, 0, sizeW, sizeH);
          ctx.drawImage(img, dx, dy, dw, dh);
          resolve(canvas.toDataURL('image/jpeg', 0.92));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  const loaded = await loadCleanLogoDataUrl(src);
  return loaded ? loaded.dataUrl : null;
}

async function buildPressCredentialPdfDoc(
  data: PressCredentialPdfData,
  siteSettings: SiteSettings
): Promise<{ doc: jsPDF; fileName: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const isExecutive = data.theme === 'executivo';
  const authCode = buildCredentialAuthHash(data.protocolCode, data.journalistRg);

  // Subtle architectural outer certificate border
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  doc.setDrawColor(228, 224, 216);
  doc.setLineWidth(0.45);
  doc.rect(7.5, 7.5, pageW - 15, pageH - 15);

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.25);
  doc.rect(9.2, 9.2, pageW - 18.4, pageH - 18.4);

  // Top Dual Corporate Bar (FortNews Orange + Metallic Gold)
  doc.setFillColor(250, 102, 7);
  doc.rect(0, 0, pageW * 0.68, 4.2, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(pageW * 0.68, 0, pageW * 0.32, 4.2, 'F');

  // Load Official Logos & Optional Journalist Portrait
  const [fnLogo, fmLogo, portraitUrl] = await Promise.all([
    data.brandMode === 'fortmidia'
      ? Promise.resolve(null)
      : loadCleanLogoDataUrl(OFFICIAL_FORTNEWS_LOGO_URL),
    data.brandMode === 'fortnews'
      ? Promise.resolve(null)
      : loadCleanLogoDataUrl(OFFICIAL_FORTMIDIA_LOGO_URL),
    loadPhotoForPdf(data.photoDataUrl),
  ]);

  // Header Letterhead
  let logoCursorX = 16;
  const headerY = 14.5;

  if (fnLogo) {
    try {
      const targetH = data.brandMode === 'ambos' ? 14 : 16.5;
      const targetW = Math.min(44, Math.max(24, targetH * fnLogo.aspect));
      doc.addImage(fnLogo.dataUrl, 'PNG', logoCursorX, headerY + 1, targetW, targetH);
      logoCursorX += targetW + 5;
    } catch {
      // ignore image error
    }
  }

  if (fmLogo) {
    try {
      if (fnLogo) {
        doc.setDrawColor(215, 215, 222);
        doc.setLineWidth(0.3);
        doc.line(logoCursorX - 2.5, headerY + 2, logoCursorX - 2.5, headerY + 15);
      }
      const targetH = data.brandMode === 'ambos' ? 14.5 : 17;
      const targetW = Math.min(38, Math.max(22, targetH * fmLogo.aspect));
      doc.addImage(fmLogo.dataUrl, 'PNG', logoCursorX, headerY + 0.6, targetW, targetH);
      logoCursorX += targetW + 4;
    } catch {
      // ignore image error
    }
  }

  // Right Official PRESS Seal Pill + Protocol
  doc.setFillColor(18, 18, 22);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(pageW - 68, headerY + 0.5, 52, 7.6, 1.4, 1.4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  doc.text('IMPRENSA OFICIAL  ·  PRESS', pageW - 42, headerY + 5.4, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(75, 75, 84);
  doc.text(`Protocolo: ${data.protocolCode}`, pageW - 16, headerY + 12.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(115, 115, 125);
  doc.text(data.issueCityDate, pageW - 16, headerY + 16.2, { align: 'right' });

  let y = 35;

  // Hero Title Banner
  if (isExecutive) {
    doc.setFillColor(17, 17, 21);
    doc.roundedRect(15, y, pageW - 30, 23.5, 2, 2, 'F');
    // Left orange accent bar on banner
    doc.setFillColor(250, 102, 7);
    doc.rect(15, y, 2.8, 23.5, 'F');
    // Subtle gold hairline along bottom of banner
    doc.setFillColor(212, 175, 55);
    doc.rect(17.8, y + 22.8, pageW - 32.8, 0.7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(255, 166, 98);
    doc.text(
      `${data.portalName.toUpperCase()}  ·  ${data.groupName.toUpperCase()}`,
      pageW / 2,
      y + 6.4,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.setTextColor(255, 255, 255);
    doc.text(data.documentTitle.toUpperCase(), pageW / 2, y + 13.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(205, 205, 215);
    doc.text(data.documentSubtitle, pageW / 2, y + 19.3, { align: 'center' });
  } else {
    doc.setFillColor(250, 248, 244);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.45);
    doc.roundedRect(15, y, pageW - 30, 23.5, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(250, 102, 7);
    doc.text(
      `${data.portalName.toUpperCase()}  ·  ${data.groupName.toUpperCase()}`,
      pageW / 2,
      y + 6.4,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.setTextColor(22, 22, 26);
    doc.text(data.documentTitle.toUpperCase(), pageW / 2, y + 13.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(90, 90, 100);
    doc.text(data.documentSubtitle, pageW / 2, y + 19.3, { align: 'center' });
  }

  y += 29.5;

  // Ficha Funcional do Profissional Credenciado
  const hasPortrait = Boolean(portraitUrl);
  const cardH = 44;
  doc.setFillColor(250, 249, 246);
  doc.setDrawColor(225, 222, 215);
  doc.setLineWidth(0.35);
  doc.roundedRect(15, y, pageW - 30, cardH, 2, 2, 'FD');

  // Vertical orange highlight strip on left
  doc.setFillColor(250, 102, 7);
  doc.roundedRect(15, y, 2.4, cardH, 0.8, 0.8, 'F');

  let infoX = 21.5;
  if (hasPortrait && portraitUrl) {
    const pX = 20.5;
    const pY = y + 4.5;
    const pW = 28;
    const pH = 35;
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.6);
    doc.roundedRect(pX - 0.6, pY - 0.6, pW + 1.2, pH + 1.2, 1.5, 1.5, 'S');
    try {
      doc.addImage(portraitUrl, 'JPEG', pX, pY, pW, pH);
    } catch {
      // ignore
    }
    infoX = pX + pW + 6;
  }

  const colRightX = hasPortrait ? 132 : 124;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(130, 125, 118);
  doc.text('IDENTIFICAÇÃO DO PROFISSIONAL CREDENCIADO', infoX, y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(18, 18, 22);
  doc.text((data.journalistName || 'Emerson Carneiro dos Santos').toUpperCase(), infoX, y + 12.6);

  // Role highlight pill
  const roleLabel = (data.journalistRole || 'Jornalista · Chefe de Redação').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  const roleW = Math.min(pageW - 20 - infoX, doc.getTextWidth(roleLabel) + 7);
  doc.setFillColor(250, 102, 7);
  doc.roundedRect(infoX, y + 14.8, roleW, 5.6, 1, 1, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(roleLabel, infoX + 3.5, y + 18.6);

  // Credentials metadata row 1
  const row1Y = y + 26.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(125, 125, 134);
  doc.text('DOCUMENTO DE IDENTIDADE (RG)', infoX, row1Y);
  doc.text(
    data.journalistMtb?.trim()
      ? 'REGISTRO PROFISSIONAL (MTB)'
      : data.journalistCpf?.trim()
        ? 'CPF'
        : 'CNPJ DO VEÍCULO',
    colRightX,
    row1Y
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 24);
  doc.text(`RG ${data.journalistRg || '30.534.964-8'}`, infoX, row1Y + 4.4);

  const rightVal1 = data.journalistMtb?.trim()
    ? data.journalistMtb.trim()
    : data.journalistCpf?.trim()
      ? data.journalistCpf.trim()
      : data.companyCnpj || '66.550.817/0001-41';
  doc.text(rightVal1, colRightX, row1Y + 4.4);

  // Credentials metadata row 2
  const row2Y = y + 36.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(125, 125, 134);
  doc.text('VEÍCULO / PORTAL OFICIAL', infoX, row2Y);
  doc.text('VALIDADE DA CREDENCIAL', colRightX, row2Y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(38, 38, 44);
  doc.text(
    `${data.portalName} (${data.portalUrl})`.slice(0, hasPortrait ? 46 : 54),
    infoX,
    row2Y + 4
  );
  doc.text((data.validityLabel || 'Válida em Território Nacional').slice(0, 36), colRightX, row2Y + 4);

  y += cardH + 6.5;

  // Optional Event / Assessoria Box
  const hasEventInfo = Boolean(
    data.eventName?.trim() ||
      data.eventOrganizer?.trim() ||
      data.eventLocation?.trim() ||
      data.eventDate?.trim()
  );
  if (hasEventInfo) {
    const eventLines: string[] = [];
    if (data.eventName?.trim()) eventLines.push(`Evento / Pauta: ${data.eventName.trim()}`);
    if (data.eventOrganizer?.trim())
      eventLines.push(`Organização / Assessoria: ${data.eventOrganizer.trim()}`);
    const dateLoc = [
      data.eventDate?.trim() ? `Data: ${data.eventDate.trim()}` : '',
      data.eventLocation?.trim() ? `Local: ${data.eventLocation.trim()}` : '',
    ]
      .filter(Boolean)
      .join('   ·   ');
    if (dateLoc) eventLines.push(dateLoc);

    const boxH = 10 + eventLines.length * 4.5;
    doc.setFillColor(255, 248, 243);
    doc.setDrawColor(250, 102, 7);
    doc.setLineWidth(0.35);
    doc.roundedRect(15, y, pageW - 30, boxH, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(250, 102, 7);
    doc.text('DESTINAÇÃO · APRESENTAÇÃO EM EVENTO / CREDENCIAMENTO', 19.5, y + 5.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(32, 32, 38);
    let ey = y + 10.6;
    for (const line of eventLines) {
      doc.text(line.slice(0, 92), 19.5, ey);
      ey += 4.5;
    }
    y += boxH + 7;
  }

  // Recipient Heading ("A QUEM POSSA INTERESSAR" etc.)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(22, 22, 26);
  doc.text((data.recipientHeading || 'A QUEM POSSA INTERESSAR,').toUpperCase(), 16, y);

  // Thin short accent underline below heading
  doc.setFillColor(250, 102, 7);
  doc.rect(16, y + 1.8, 26, 0.7, 'F');
  y += 8.5;

  // Declaration Body Paragraphs
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.1);
  doc.setTextColor(38, 38, 45);
  const paragraphs = (data.declarationBody || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    const wrapped = doc.splitTextToSize(para, pageW - 32) as string[];
    doc.text(wrapped, 16, y, { align: 'left', lineHeightFactor: 1.38 });
    y += wrapped.length * 5.05 + 3.6;
  }

  // Scope of Editorial Powers (3 Executive Chips)
  y = Math.max(y + 1, 198);
  if (y < 216) {
    const pillars = [
      { title: 'COBERTURA & ENTREVISTAS', desc: 'Autorizado a realizar pautas e entrevistas' },
      { title: 'IMAGEM & AUDIOVISUAL', desc: 'Captação fotográfica, vídeo e lives oficiais' },
      { title: 'ACESSO DE IMPRENSA', desc: 'Credenciamento em eventos e coletivas' },
    ];
    const gap = 3.5;
    const chipW = (pageW - 30 - gap * 2) / 3;
    pillars.forEach((p, idx) => {
      const cx = 15 + idx * (chipW + gap);
      doc.setFillColor(248, 248, 250);
      doc.setDrawColor(226, 226, 232);
      doc.setLineWidth(0.3);
      doc.roundedRect(cx, y, chipW, 14.5, 1.5, 1.5, 'FD');

      doc.setFillColor(idx === 1 ? 212 : 250, idx === 1 ? 175 : 102, idx === 1 ? 55 : 7);
      doc.rect(cx, y, chipW, 1.2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(24, 24, 28);
      doc.text(p.title, cx + chipW / 2, y + 6.3, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(95, 95, 105);
      doc.text(p.desc, cx + chipW / 2, y + 11, { align: 'center' });
    });
    y += 20.5;
  }

  // City/Date + Signature + Official Vector Stamp Seal
  const sigTopY = Math.max(y + 4, 230);

  // Left: Institutional Verification & Confirmation Box
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(222, 222, 230);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, sigTopY, 86, 33, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(250, 102, 7);
  doc.text('CONFIRMAÇÃO PARA ASSESSORIAS & EVENTOS', 19, sigTopY + 5.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(45, 45, 52);
  doc.text(`CNPJ: ${data.companyCnpj || '66.550.817/0001-41'}`, 19, sigTopY + 10.6);
  doc.text(`WhatsApp / Redação: ${data.contactPhone}`, 19, sigTopY + 15.2);
  doc.text(`E-mail: ${data.contactEmail}`, 19, sigTopY + 19.8);
  doc.text(`Portais: ${data.portalUrl} · ${siteSettings.siteDomain}`, 19, sigTopY + 24.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(90, 90, 100);
  doc.text(`Código de Autenticidade: ${authCode}`, 19, sigTopY + 29.6);

  // Right: Official Signature & Circular Press Verification Stamp
  const sigCenterX = 152;
  const sigLineY = sigTopY + 18;

  // Subtle vector official circular seal behind/beside signature
  const sealX = 182;
  const sealY = sigTopY + 13;
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.55);
  doc.circle(sealX, sealY, 10.5, 'S');
  doc.setDrawColor(250, 102, 7);
  doc.setLineWidth(0.25);
  doc.circle(sealX, sealY, 8.8, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(250, 102, 7);
  doc.text('IMPRENSA', sealX, sealY - 2.6, { align: 'center' });
  doc.setFontSize(6.6);
  doc.setTextColor(24, 24, 28);
  doc.text('FORTNEWS', sealX, sealY + 1.1, { align: 'center' });
  doc.setFontSize(4.9);
  doc.setTextColor(160, 130, 35);
  doc.text('OFICIAL', sealX, sealY + 4.4, { align: 'center' });

  doc.setDrawColor(90, 90, 100);
  doc.setLineWidth(0.4);
  doc.line(112, sigLineY, 186, sigLineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(18, 18, 22);
  doc.text(data.signerName || 'Emerson Carneiro dos Santos', sigCenterX - 3, sigLineY + 5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(80, 80, 90);
  doc.text(
    data.signerRole || 'Diretoria Executiva · Grupo FortMídia / Portal FortNews',
    sigCenterX - 3,
    sigLineY + 9.4,
    { align: 'center' }
  );

  doc.setFontSize(7.2);
  doc.setTextColor(125, 125, 135);
  doc.text(data.issueCityDate, sigCenterX - 3, sigLineY + 13.5, { align: 'center' });

  // Bottom institutional hairline footer (Page 1)
  doc.setDrawColor(225, 225, 232);
  doc.setLineWidth(0.3);
  doc.line(15, pageH - 16, pageW - 15, pageH - 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(115, 115, 125);
  doc.text(
    `${data.portalName} · ${data.groupName} · CNPJ ${data.companyCnpj} · Documento Oficial de Credenciamento de Imprensa`,
    pageW / 2,
    pageH - 11.8,
    { align: 'center' }
  );

  /* ==========================================================================
   * PAGE 2 (OPTIONAL): CRACHÁ / CREDENCIAL DE IMPRENSA RECORTÁVEL (FRENTE & VERSO)
   * ========================================================================== */
  if (data.includePressBadgePage) {
    doc.addPage('a4', 'portrait');
    doc.setFillColor(246, 246, 248);
    doc.rect(0, 0, pageW, pageH, 'F');

    // Top bar
    doc.setFillColor(250, 102, 7);
    doc.rect(0, 0, pageW * 0.68, 3.8, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(pageW * 0.68, 0, pageW * 0.32, 3.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(22, 22, 26);
    doc.text('CREDENCIAL DE IMPRENSA RECORTÁVEL · FRENTE E VERSO', pageW / 2, 18, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(95, 95, 105);
    doc.text(
      'Formato padrão crachá de eventos (88 × 126 mm) · Imprima em papel couché 250g/300g ou plastifique para uso com cordão.',
      pageW / 2,
      23.5,
      { align: 'center' }
    );

    const badgeW = 86;
    const badgeH = 126;
    const badgeY = 42;
    const frontX = 14;
    const backX = pageW - 14 - badgeW;

    const drawCropMarks = (bx: number, by: number, bw: number, bh: number) => {
      doc.setDrawColor(150, 150, 160);
      doc.setLineWidth(0.25);
      const len = 4;
      const gap = 2;
      // Top-left
      doc.line(bx - gap - len, by, bx - gap, by);
      doc.line(bx, by - gap - len, bx, by - gap);
      // Top-right
      doc.line(bx + bw + gap, by, bx + bw + gap + len, by);
      doc.line(bx + bw, by - gap - len, bx + bw, by - gap);
      // Bottom-left
      doc.line(bx - gap - len, by + bh, bx - gap, by + bh);
      doc.line(bx, by + bh + gap, bx, by + bh + gap + len);
      // Bottom-right
      doc.line(bx + bw + gap, by + bh, bx + bw + gap + len, by + bh);
      doc.line(bx + bw, by + bh + gap, bx + bw, by + bh + gap + len);
    };

    // ----- FRENTE DO CRACHÁ -----
    drawCropMarks(frontX, badgeY, badgeW, badgeH);
    doc.setFillColor(14, 14, 18);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.5);
    doc.roundedRect(frontX, badgeY, badgeW, badgeH, 3, 3, 'FD');

    // Lanyard slot guide
    doc.setFillColor(246, 246, 248);
    doc.roundedRect(frontX + badgeW / 2 - 8, badgeY + 4.5, 16, 3.2, 1.5, 1.5, 'F');

    // Top orange PRESS band
    doc.setFillColor(250, 102, 7);
    doc.rect(frontX, badgeY + 11.5, badgeW, 13.5, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(frontX, badgeY + 25, badgeW, 1.1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(255, 255, 255);
    doc.text('IMPRENSA', frontX + badgeW / 2, badgeY + 19.6, { align: 'center' });
    doc.setFontSize(6.8);
    doc.setTextColor(255, 242, 232);
    doc.text('PRESS  ·  CREDENCIAL OFICIAL', frontX + badgeW / 2, badgeY + 23.6, { align: 'center' });

    // Portal Logo box on white pill for crystal legibility
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(frontX + 12, badgeY + 30, badgeW - 24, 15.5, 2, 2, 'F');
    const badgeLogo = fnLogo || fmLogo;
    if (badgeLogo) {
      try {
        const lh = 11.5;
        const lw = Math.min(badgeW - 32, Math.max(24, lh * badgeLogo.aspect));
        doc.addImage(
          badgeLogo.dataUrl,
          'PNG',
          frontX + (badgeW - lw) / 2,
          badgeY + 32,
          lw,
          lh
        );
      } catch {
        // ignore
      }
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(20, 20, 24);
      doc.text('PORTAL FORTNEWS', frontX + badgeW / 2, badgeY + 39.5, { align: 'center' });
    }

    // Photo or Editorial Monogram Shield
    const photoCenterY = badgeY + 51;
    if (portraitUrl) {
      const bw = 28;
      const bh = 35;
      const bx = frontX + (badgeW - bw) / 2;
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(0.7);
      doc.roundedRect(bx - 0.8, photoCenterY - 0.8, bw + 1.6, bh + 1.6, 2, 2, 'S');
      try {
        doc.addImage(portraitUrl, 'JPEG', bx, photoCenterY, bw, bh);
      } catch {
        // ignore
      }
    } else {
      doc.setFillColor(26, 26, 32);
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(0.55);
      doc.roundedRect(frontX + 16, photoCenterY + 3, badgeW - 32, 27, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(250, 102, 7);
      doc.text('JORNALISMO OFICIAL', frontX + badgeW / 2, photoCenterY + 13.5, { align: 'center' });
      doc.setFontSize(7.2);
      doc.setTextColor(212, 175, 55);
      doc.text('ACESSO IMPRENSA / EVENTOS', frontX + badgeW / 2, photoCenterY + 20.5, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(180, 180, 190);
      doc.text(data.portalUrl, frontX + badgeW / 2, photoCenterY + 26, { align: 'center' });
    }

    // Journalist Name & Role
    const nameY = badgeY + 93;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    const wrappedBadgeName = doc.splitTextToSize(
      (data.journalistName || 'Emerson Carneiro dos Santos').toUpperCase(),
      badgeW - 12
    ) as string[];
    doc.text(wrappedBadgeName.slice(0, 2), frontX + badgeW / 2, nameY, { align: 'center' });

    const rolePillY = nameY + (wrappedBadgeName.length > 1 ? 8.5 : 5);
    doc.setFillColor(250, 102, 7);
    doc.roundedRect(frontX + 8, rolePillY, badgeW - 16, 6.2, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text(
      (data.journalistRole || 'CHEFE DE REDAÇÃO').toUpperCase().slice(0, 34),
      frontX + badgeW / 2,
      rolePillY + 4.3,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(235, 235, 240);
    doc.text(`RG: ${data.journalistRg || '30.534.964-8'}`, frontX + badgeW / 2, badgeY + 115.5, {
      align: 'center',
    });

    // Bottom Gold Strip
    doc.setFillColor(212, 175, 55);
    doc.rect(frontX, badgeY + badgeH - 6.5, badgeW, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(18, 18, 22);
    doc.text(
      `${data.portalName.toUpperCase()}  ·  ${authCode}`,
      frontX + badgeW / 2,
      badgeY + badgeH - 2.3,
      { align: 'center' }
    );

    // ----- VERSO DO CRACHÁ -----
    drawCropMarks(backX, badgeY, badgeW, badgeH);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.5);
    doc.roundedRect(backX, badgeY, badgeW, badgeH, 3, 3, 'FD');

    // Lanyard slot guide
    doc.setFillColor(232, 232, 238);
    doc.roundedRect(backX + badgeW / 2 - 8, badgeY + 4.5, 16, 3.2, 1.5, 1.5, 'F');

    doc.setFillColor(18, 18, 22);
    doc.rect(backX, badgeY + 11.5, badgeW, 10, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('INFORMAÇÕES DE CREDENCIAMENTO', backX + badgeW / 2, badgeY + 17.8, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(45, 45, 54);
    const backNote = doc.splitTextToSize(
      `Esta credencial identifica o(a) portador(a) como profissional oficial de imprensa do ${data.portalName} (${data.groupName}), autorizado(a) a realizar cobertura jornalística, entrevistas, captação fotográfica e gravações audiovisuais em eventos, solenidades e coletivas.`,
      badgeW - 14
    ) as string[];
    doc.text(backNote, backX + 7, badgeY + 29, { lineHeightFactor: 1.4 });

    // Structured Data Box on Back
    doc.setFillColor(248, 248, 250);
    doc.setDrawColor(225, 225, 232);
    doc.setLineWidth(0.3);
    doc.roundedRect(backX + 7, badgeY + 62, badgeW - 14, 38, 1.6, 1.6, 'FD');

    const bRows = [
      ['TITULAR:', data.journalistName],
      ['CARGO:', data.journalistRole],
      ['RG:', data.journalistRg],
      ['CNPJ:', data.companyCnpj],
      ['CONTATO:', data.contactPhone],
      ['PORTAL:', data.portalUrl],
      ['AUTENTICAÇÃO:', authCode],
    ];
    let by = badgeY + 67.2;
    for (const [label, val] of bRows) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(120, 120, 130);
      doc.text(label, backX + 10, by);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(24, 24, 30);
      doc.text(String(val || '—').slice(0, 32), backX + 29, by);
      by += 4.9;
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(110, 110, 120);
    doc.text('Uso pessoal e intransferível. Apresente junto com documento com foto.', backX + badgeW / 2, badgeY + 108, {
      align: 'center',
      maxWidth: badgeW - 14,
    });

    doc.setFillColor(250, 102, 7);
    doc.rect(backX, badgeY + badgeH - 6.5, badgeW, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    doc.setTextColor(255, 255, 255);
    doc.text(`${data.contactEmail}  ·  ${data.contactPhone}`, backX + badgeW / 2, badgeY + badgeH - 2.3, {
      align: 'center',
    });

    // Labels under badges
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(80, 80, 90);
    doc.text('FRENTE DO CRACHÁ (86 × 126 mm)', frontX + badgeW / 2, badgeY + badgeH + 10, {
      align: 'center',
    });
    doc.text('VERSO DO CRACHÁ (86 × 126 mm)', backX + badgeW / 2, badgeY + badgeH + 10, {
      align: 'center',
    });
  }

  const safeName = (data.journalistName || 'Emerson_Carneiro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const fileName = `Credencial_Imprensa_${safeName}_${data.protocolCode.replace(/[^a-zA-Z0-9-]+/g, '')}.pdf`;

  return { doc, fileName };
}

export async function downloadPressCredentialPdf(
  data: PressCredentialPdfData,
  siteSettings: SiteSettings
): Promise<string> {
  const { doc, fileName } = await buildPressCredentialPdfDoc(data, siteSettings);
  doc.save(fileName);
  return fileName;
}

export async function generatePressCredentialPdfFile(
  data: PressCredentialPdfData,
  siteSettings: SiteSettings
): Promise<{ file: File; fileName: string }> {
  const { doc, fileName } = await buildPressCredentialPdfDoc(data, siteSettings);
  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  return { file, fileName };
}

export interface SystemOverviewMetrics {
  totalModules?: number;
  totalArticles?: number;
  totalOutdoorPoints?: number;
  totalPodcastShows?: number;
  totalLikes?: number;
  totalComments?: number;
}

/**
 * Gera um PDF executivo completo (4 páginas A4) resumindo todos os sites,
 * portais, módulos do CRM, novidades recentes, inovações de IA e arquitetura
 * do ecossistema Grupo FortMídia / Jornal FortNews.
 */
export async function downloadSystemOverviewPdf(
  siteSettings: SiteSettings,
  metrics?: SystemOverviewMetrics
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const todayLabel = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const totalModules = metrics?.totalModules ?? 26;
  const totalOutdoors = metrics?.totalOutdoorPoints ?? 12;
  const totalShows = metrics?.totalPodcastShows ?? 7;

  // =========================================================================
  // PÁGINA 1 — VISÃO EXECUTIVA & OS SITES / PORTAIS DO ECOSSISTEMA
  // =========================================================================
  let y = await drawLetterhead(
    doc,
    siteSettings,
    'RESUMO EXECUTIVO DO SISTEMA',
    'PORTAIS, CRM & INOVAÇÕES',
    `Emissão: ${todayLabel} · CIMBAJU`
  );

  // Executive Banner
  doc.setFillColor(20, 20, 24);
  doc.roundedRect(14, y, pageW - 28, 36, 2, 2, 'F');

  doc.setFillColor(250, 102, 7);
  doc.rect(14, y, pageW - 28, 2.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(212, 175, 55);
  doc.text('ECOSSISTEMA DIGITAL PROPRIETÁRIO · HOLDING DE COMUNICAÇÃO & TECNOLOGIA', 19, y + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('Plataforma Integrada Grupo FortMídia & Jornal FortNews', 19, y + 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(220, 220, 228);
  const heroDesc = doc.splitTextToSize(
    'Um único ecossistema multi-domínio que reúne portais públicos de alta conversão, redação jornalística assistida por Inteligência Artificial, estúdio de marketing para redes sociais, gestão de Estúdio Podcast, mapa OOH de outdoors, CRM comercial/financeiro completo e emissão automatizada de documentos oficiais em PDF.',
    pageW - 38
  );
  doc.text(heroDesc, 19, y + 22.5);
  y += 42;

  // 4-Column Executive KPI Strip
  const kpiGap = 3.5;
  const kpiW = (pageW - 28 - kpiGap * 3) / 4;
  const kpis = [
    { value: '5 Portais', label: 'Sites & Canais Públicos', accent: [250, 102, 7] as [number, number, number] },
    { value: `${totalModules} Módulos`, label: 'CRM & Redação Integrados', accent: [24, 24, 27] as [number, number, number] },
    { value: '10 Modelos', label: 'PDFs Oficiais Automáticos', accent: [180, 134, 11] as [number, number, number] },
    { value: `${totalOutdoors} OOH · ${totalShows} Shows`, label: 'Ativos Mapeados Ao Vivo', accent: [24, 24, 27] as [number, number, number] },
  ];

  kpis.forEach((k, idx) => {
    const x = 14 + idx * (kpiW + kpiGap);
    doc.setFillColor(249, 249, 251);
    doc.setDrawColor(226, 226, 232);
    doc.roundedRect(x, y, kpiW, 18.5, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.text(k.value, x + 3.5, y + 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(90, 90, 100);
    doc.text(k.label, x + 3.5, y + 14.5);
  });
  y += 25;

  // Section 01: Sites e Portais
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('01. Sites, Portais & Canais Públicos Integrados', 14, y);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(95, 95, 105);
  doc.text(
    'Arquitetura inteligente que detecta automaticamente o domínio acessado e adapta marca, favicon, cores e conteúdo em tempo real.',
    14,
    y + 3.5
  );
  y += 7;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Site / Portal', 'Endereço / Rota', 'Principais Recursos & Entregas ao Público']],
    body: [
      [
        'Portal Agência FortMídia',
        'fortmidia.com.br',
        'Vitrine institucional 360°, alternância Tema Claro/Escuro, portfólio comercial, mapa interativo de Outdoors 9x3m com disponibilidade ao vivo, grade de Podcasts, últimos vídeos do YouTube, galeria de mídia, solicitação de propostas e WhatsApp executivo.',
      ],
      [
        'Portal Jornal FortNews',
        'fortnews.com.br\njornalfortnews.com.br',
        'Jornalismo regional 24/7 nas 5 cidades do CIMBAJU + SP/Brasil com selos editoriais, leitura com fotos e vídeos padronizados, banners publicitários gerenciáveis, pop-ups CMS, botão "Gostei" com contador ao vivo e Comentários dos Leitores moderados.',
      ],
      [
        'Feira do Rolo & Classificados',
        'Integrado ao\nPortal FortNews',
        'Marketplace regional para anúncios da comunidade com envio online pelo público, verificação editorial e sistema de Quarentena Anti-Golpe gerenciado direto no CRM.',
      ],
      [
        'Troféu Melhores do Ano &\nFala Cidadão',
        '?canal=melhores-do-ano\n?canal=fala-cidadao',
        'Hotsite de votação popular, cadastro de indicados e regulamento oficial do Troféu Melhores do Ano + canal participativo Fala Cidadão para denúncias, fotos e sugestões de pauta com protocolo.',
      ],
      [
        'Portal do Cliente &\nApresentação Executiva',
        '/cliente\n/apresentacao',
        'Painel dedicado para clientes/anunciantes acompanharem aprovação de artes e entregas em Kanban + Mídia Kit digital interativo com soluções FortTech (FortChat IA e ERP/CRM AcertGo).',
      ],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8, cellPadding: 2.8 },
    bodyStyles: { fontSize: 7.7, textColor: [39, 39, 42], cellPadding: 2.6, valign: 'top' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 42 },
      1: { cellWidth: 36, textColor: [250, 102, 7], fontStyle: 'bold' },
    },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  // =========================================================================
  // PÁGINA 2 — INOVAÇÕES, INTELIGÊNCIA ARTIFICIAL & NOVIDADES RECENTES
  // =========================================================================
  doc.addPage();
  y = await drawLetterhead(
    doc,
    siteSettings,
    'INOVAÇÕES & NOVIDADES',
    'IA, MÍDIA & ENGAJAMENTO',
    `Atualização: ${todayLabel}`
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('02. Principais Inovações, Automação com IA & Novidades Implementadas', 14, y);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(95, 95, 105);
  doc.text(
    'Ferramentas exclusivas construídas para multiplicar a velocidade da redação, elevar a qualidade visual e aumentar o engajamento da audiência.',
    14,
    y + 3.5
  );
  y += 7;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Inovação / Recurso', 'Área', 'Como Funciona & Benefício Direto']],
    body: [
      [
        'Curtidas ("Gostei") &\nComentários Moderados',
        'FortNews +\nCRM',
        'Leitores podem curtir matérias (contador ao vivo) e enviar comentários direto no portal. Todo comentário passa por fila de moderação no CRM (Aprovar, Rejeitar, Spam, Resposta Oficial da Redação) e ranking de curtidas por matéria, com proteção antispam e privacidade de e-mail.',
      ],
      [
        'Extrator Jornalístico IA +\nTranscrição de Áudio',
        'Redação &\nPortal',
        'Extração inteligente de matérias a partir de fontes e links, apoio de redação com IA, transcrição automática de áudios de entrevistas para texto e upload de fotos/vídeos padronizados com suporte a arrastar e soltar (Drag & Drop).',
      ],
      [
        'Estúdio de Marketing &\nVídeos na Moldura (300 MB)',
        'Marketing &\nRedes',
        'Criação de artes, capas e convites em tempo real + aplicação de moldura oficial FortNews em vídeos de até 300 MB, com prévia instantânea, exportação pronta e publicação direta no Instagram integrada e estabilizada.',
      ],
      [
        'Gerador de Legendas &\nHashtags (#) Inteligente',
        'Marketing &\nSocial Media',
        'Gera legendas estratégicas e hashtags para redes sociais com botão dedicado para importar automaticamente o texto oficial da legenda da matéria publicada no portal, eliminando retrabalho.',
      ],
      [
        'Estúdio Podcast: Novos\nProgramas & Check "No Ar"',
        'Estúdio &\nProdução',
        'Grade completa 16h–20h com cadastro dinâmico de novos programas e apresentadores, lista de Programas Realizados para ticar (check) os episódios que foram ao ar, locação avulsa (R$ 300/h), relatório de ocorrências e termo de uso de imagem em PDF.',
      ],
      [
        'Credencial Oficial de\nImprensa em PDF',
        'Super Admin\n(Exclusivo)',
        'Emissão instantânea de declaração oficial e crachá de imprensa em PDF de alto padrão (Jornalista Chefe de Redação do Portal FortNews, RG e assinatura) para apresentação e credenciamento em eventos — acesso restrito ao Super Admin.',
      ],
      [
        'Tabela de Preços & OOH\ncom Assinatura Comercial',
        'Comercial &\nOutdoors',
        'Geração automática da Tabela Oficial de Preços e Inventário de Outdoors em PDF com assinatura corporativa atualizada para Diretor Comercial (Emerson Carneiro dos Santos · Grupo FortMídia / FortNews).',
      ],
      [
        'CMS Unificado, Favicons\n& Integração YouTube',
        'CMS &\nBranding',
        'Controle centralizado de logotipos, favicons independentes para FortMídia e FortNews, cores, pop-ups promocionais, banners de publicidade por posição e vitrine automática dos últimos vídeos do canal no YouTube.',
      ],
    ],
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 8, cellPadding: 2.6 },
    bodyStyles: { fontSize: 7.5, textColor: [39, 39, 42], cellPadding: 2.5, valign: 'top' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 44 },
      1: { cellWidth: 25, fontStyle: 'bold', textColor: [80, 80, 92] },
    },
    alternateRowStyles: { fillColor: [255, 249, 245] },
  });

  // =========================================================================
  // PÁGINA 3 — MAPA COMPLETO DOS 26 MÓDULOS DO CRM FORTMÍDIA
  // =========================================================================
  doc.addPage();
  y = await drawLetterhead(
    doc,
    siteSettings,
    'ARQUITETURA DO CRM 360°',
    `${totalModules} MÓDULOS INTEGRADOS`,
    'Controle Editorial, Comercial & Financeiro'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('03. Mapa Completo das Funções do CRM Administrativo', 14, y);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(95, 95, 105);
  doc.text(
    'Todos os departamentos do grupo operam em um único painel protegido por login, com controle granular de acesso por cargo e hierarquia.',
    14,
    y + 3.5
  );
  y += 7;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Pilar Operacional', 'Módulos Incluídos', 'Resumo das Capacidades']],
    body: [
      [
        'Editorial &\nJornalismo\n(6 módulos)',
        '• Portal · Matérias\n• Comentários & Curtidas\n• Redação & Fala Cidadão\n• Credencial Imprensa PDF\n• Repórteres & Distribuição\n• Fontes Jornalísticas',
        'Fluxo completo da apuração à publicação: extrator IA, transcrição de áudio, upload Drag & Drop, aprovação do Redator-Chefe, triagem do Fala Cidadão, moderação de comentários e ranking de "Gostei", gestão de repórteres/fontes e credencial de imprensa exclusiva.',
      ],
      [
        'Produção,\nMarketing &\nComunidade\n(4 módulos)',
        '• Marketing & Artes\n• Estúdio Podcast\n• Classificados & Feira do Rolo\n• Troféu Melhores do Ano',
        'Estúdio criativo com capas, convites, moldura de vídeos até 300 MB, gerador de legendas/# com importação da matéria e publicação no Instagram; grade do Estúdio Podcast com novos programas, check de realizados, ocorrências e termo de imagem; moderação anti-golpe de classificados; gestão de votação e convites do Troféu.',
      ],
      [
        'Comercial,\nOOH &\nFinanceiro\n(9 módulos)',
        '• Cockpit Executivo\n• Leads Comerciais\n• Contratos Comerciais\n• Pipeline de Clientes\n• Publicidade & Anúncios\n• Preços & Outdoors 9x3m\n• Orçamentos & Mídia\n• Financeiro & Fluxo\n• Cartas & Convites PDF',
        'Visão executiva consolidada, CRM de leads e propostas, contratos com regras de repasse (50/50 ou 100% matriz), Kanban de entregas para clientes, gerenciamento de banners nos sites, mapa/inventário OOH com tabela oficial PDF, orçamentos de planos de mídia, fluxo de caixa com DRE em PDF e cartas oficiais timbradas.',
      ],
      [
        'Governança,\nCMS &\nSegurança\n(7 módulos)',
        '• CMS Portais & Deploy\n• Presets & Layout Global\n• Equipe & Permissões\n• Agenda Corporativa\n• Central de Notificações\n• Relatórios & Checking\n• Log de Auditoria\n• Apresentação Empresa',
        'Edição total de identidade visual, logos, favicons, YouTube e pop-ups dos portais; gestão de equipe com 10 perfis hierárquicos (RBAC por módulo); agenda de prazos; alertas automáticos por departamento; checking fotográfico em PDF; auditoria de ações críticas e Mídia Kit institucional.',
      ],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8, cellPadding: 2.8 },
    bodyStyles: { fontSize: 7.5, textColor: [39, 39, 42], cellPadding: 2.6, valign: 'top' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 32, textColor: [250, 102, 7] },
      1: { fontStyle: 'bold', cellWidth: 50 },
    },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  // =========================================================================
  // PÁGINA 4 — CENTRAL DE PDFs, ARQUITETURA TÉCNICA & ASSINATURA EXECUTIVA
  // =========================================================================
  doc.addPage();
  y = await drawLetterhead(
    doc,
    siteSettings,
    'DOCUMENTOS & SEGURANÇA',
    'PADRÃO CORPORATIVO',
    'Pronto para Apresentação Executiva'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('04. Central de Documentos Oficiais Gerados Automaticamente em PDF', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Documento PDF', 'Módulo de Origem', 'Finalidade Comercial / Institucional']],
    body: [
      ['Orçamento & Plano de Mídia', 'Orçamentos & Mídia', 'Propostas detalhadas com itens, valores, prazos e assinatura comercial'],
      ['Tabela Oficial de Preços & OOH', 'Preços & Outdoors', 'Tabela padronizada e inventário de pontos 9x3m assinada pelo Diretor Comercial'],
      ['Relatório de Checking Fotográfico', 'Relatórios & Checking', 'Comprovação visual de veiculação de outdoors, portal e podcast para clientes'],
      ['DRE Executivo & Fluxo de Caixa', 'Financeiro & Fluxo', 'Demonstrativo gerencial de receitas, despesas, repasses e resultado líquido'],
      ['Cartas, Ofícios & Convites Timbrados', 'Cartas & Convites PDF', 'Comunicações formais, convites de podcast e ofícios com identidade FortMídia/FortNews'],
      ['Convite Troféu Melhores do Ano', 'Troféu Melhores do Ano', 'Convite personalizado para homenageados, autoridades e patrocinadores'],
      ['Termo de Autorização de Imagem', 'Estúdio Podcast', 'Autorização jurídica de uso de imagem e voz para convidados do estúdio'],
      ['Credencial Oficial de Imprensa', 'Credencial Imprensa PDF', 'Declaração e crachá oficial do Chefe de Redação para eventos (exclusivo Super Admin)'],
      ['Dossiê Institucional 360° & FortTech', 'Apresentação Empresa', 'Mídia Kit completo com verticais de mídia, FortChat IA e ERP/CRM AcertGo'],
      ['Resumo do Sistema, Inovações & Sites', 'Apresentação Empresa', 'Este documento executivo com visão geral da tecnologia e entregas da plataforma'],
    ],
    headStyles: { fillColor: [250, 102, 7], textColor: 255, fontSize: 7.9, cellPadding: 2.3 },
    bodyStyles: { fontSize: 7.4, textColor: [39, 39, 42], cellPadding: 2.1 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 56 },
      1: { cellWidth: 42, textColor: [80, 80, 92] },
    },
    alternateRowStyles: { fillColor: [255, 249, 245] },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 70;
  y += 8;

  // Section 05: Architecture & Security
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 24);
  doc.text('05. Infraestrutura, Segurança & Governança Tecnológica', 14, y);
  y += 4;

  const pillars = [
    [
      'Operação Multi-Domínio Unificada',
      'Um único sistema responsivo atende simultaneamente fortmidia.com.br, fortnews.com.br e o CRM (/sistema), com rotas seguras, tema claro/escuro e favicons independentes.',
    ],
    [
      'Banco MySQL & API REST Segura',
      'Persistência em MySQL com consultas parametrizadas, autenticação por sessão segura (cookie HttpOnly), proteção contra spam e backup consistente.',
    ],
    [
      'Hierarquia, RBAC & Auditoria',
      '10 níveis de perfil de equipe com liberação individual por módulo, bloqueio exclusivo de recursos sensíveis ao Super Admin e log contínuo de ações críticas.',
    ],
    [
      'Divisão FortTech Integrada',
      'Vitrine comercial preparada para expandir a receita recorrente com soluções SaaS de IA: FortChat (Multiatendimento IA) e ERP/CRM AcertGo (Imobiliárias).',
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Diferencial Técnico', 'Descrição & Garantia Operacional']],
    body: pillars,
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 7.9, cellPadding: 2.3 },
    bodyStyles: { fontSize: 7.4, textColor: [39, 39, 42], cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 54 } },
    alternateRowStyles: { fillColor: [250, 250, 252] },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 48;
  y += 10;

  // Executive Signature Card
  if (y > 246) {
    doc.addPage();
    y = 26;
  }

  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(220, 220, 228);
  doc.roundedRect(14, y, pageW - 28, 30, 1.8, 1.8, 'FD');

  doc.setFillColor(250, 102, 7);
  doc.rect(14, y, pageW - 28, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 20, 24);
  doc.text('Emerson Carneiro dos Santos', 19, y + 9.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(250, 102, 7);
  doc.text('Diretor Comercial & Editor-Chefe · Grupo FortMídia / Jornal FortNews', 19, y + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(75, 75, 85);
  doc.text(
    `GRUPO FORT NEWS LTDA · CNPJ 66.550.817/0001-41 · Franco da Rocha / SP (Região CIMBAJU)`,
    19,
    y + 20
  );
  doc.text(
    `WhatsApp: (11) 95779-2424 · E-mail: ${OFFICIAL_CONTACT_EMAIL} · fortmidia.com.br · jornalfortnews.com.br`,
    19,
    y + 25.2
  );

  drawFooter(doc, siteSettings);

  const fileName = 'Grupo_FortMidia_Resumo_Sistema_Inovacoes_e_Sites.pdf';
  doc.save(fileName);
  return fileName;
}





