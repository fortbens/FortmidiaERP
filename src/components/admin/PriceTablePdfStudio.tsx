import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Mail,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import { BudgetItemCategory } from '../../types/fortmidia';
import {
  OfficialPriceTablePdfOptions,
  PriceTableBrandMode,
  downloadOfficialPriceTablePdf,
  generateOfficialPriceTablePdfFile,
} from '../../utils/pdfGenerator';
import { FortMidiaLogo, FortNewsLogo } from '../FortMidiaLogo';
import { FloatingPreviewDock } from '../ui/FloatingPreviewDock';

const OFFICIAL_EMAIL = 'comercial@fortmidia.com.br';

const DEFAULT_NOTES_TEXT = [
  'Condições especiais para contratos trimestrais, semestrais, anuais e combos 360° (Digital + Podcast + Outdoor).',
  'Todos os planos incluem acompanhamento comercial dedicado e relatório de checking/comprovação de entrega.',
  'Valores de Mídia Exterior (Outdoors OOH) consideram ciclo padrão de veiculação; produção/impressão de lona sob consulta.',
  'Reserva de pontos de Outdoor e datas de estúdio mediante aprovação formal de orçamento ou assinatura de contrato.',
].join('\n');

const ALL_CATEGORIES: BudgetItemCategory[] = [
  'Redes Sociais & Story',
  'Podcast & Estúdio',
  'Mídia Exterior (Outdoors 9x3m)',
  'Portal & Impressos',
  'FortTech & Soluções IA',
  'Eventos & Outros',
];

function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatLongDate(): string {
  return new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function normalizeWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

function triggerExternalLink(href: string, newTab = true) {
  const anchor = document.createElement('a');
  anchor.href = href;
  if (newTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

interface PriceTablePdfStudioProps {
  initialPreset?: 'completo' | 'produtos' | 'outdoors';
  onNotify?: (msg: string) => void;
}

export const PriceTablePdfStudio: React.FC<PriceTablePdfStudioProps> = ({
  initialPreset = 'completo',
  onNotify,
}) => {
  const {
    budgetCatalog,
    quotas,
    outdoorPoints,
    siteSettings,
    newsPortalSettings,
    teamMembers,
    activeAdminUserId,
  } = useFortMidia();

  const activeOperator = useMemo(
    () => teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0],
    [teamMembers, activeAdminUserId]
  );

  // Brand & Document Config
  const [brandMode, setBrandMode] = useState<PriceTableBrandMode>('ambos');
  const [accentColor, setAccentColor] = useState('#fa6607');
  const [documentTitle, setDocumentTitle] = useState(() =>
    initialPreset === 'outdoors'
      ? 'MAPA & TABELA DE VALORES · OUTDOORS OOH'
      : 'TABELA OFICIAL DE VALORES & MÍDIA KIT'
  );
  const [protocolCode, setProtocolCode] = useState(
    () => `TAB-FM-${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  );
  const [dateCityLine, setDateCityLine] = useState(
    () => `Franco da Rocha - SP, ${formatLongDate()}`
  );
  const [validityLabel, setValidityLabel] = useState('Validade: 30 dias');

  // Sections to include
  const [includeCatalog, setIncludeCatalog] = useState(initialPreset !== 'outdoors');
  const [selectedCategories, setSelectedCategories] = useState<BudgetItemCategory[]>(ALL_CATEGORIES);
  const [includeQuotas, setIncludeQuotas] = useState(initialPreset === 'completo');
  const [includeOutdoors, setIncludeOutdoors] = useState(
    initialPreset === 'completo' || initialPreset === 'outdoors'
  );
  const [onlyAvailableOutdoors, setOnlyAvailableOutdoors] = useState(false);

  // Recipient (A/C — identical to Cartas & Convites)
  const [recipientName, setRecipientName] = useState('');
  const [recipientCompany, setRecipientCompany] = useState('');
  const [recipientRole, setRecipientRole] = useState('');
  const [recipientWhatsapp, setRecipientWhatsapp] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');

  // Texts & Signature
  const [greeting, setGreeting] = useState('Prezado(a) Cliente / Parceiro(a),');
  const [introText, setIntroText] = useState(
    'Apresentamos a Tabela Oficial de Valores do Ecossistema Grupo FortMídia & Jornal FortNews — abrangendo Redes Sociais, Estúdio Podcast, Portal de Notícias, Mídia Exterior (Outdoors OOH), Impressos e Soluções FortTech IA com cobertura estratégica na Região CIMBAJU e Grande São Paulo.'
  );
  const [notesText, setNotesText] = useState(DEFAULT_NOTES_TEXT);
  const [senderName, setSenderName] = useState(
    () => activeOperator?.name || 'Emerson Carneiro dos Santos'
  );
  const [senderRole, setSenderRole] = useState(() => {
    const rawRole = activeOperator?.role?.trim() ?? '';
    if (!rawRole || /super\s*admin/i.test(rawRole)) {
      return 'Diretor Comercial · Grupo FortMídia / FortNews';
    }
    return `${rawRole} · Grupo FortMídia / FortNews`;
  });
  const [senderPhone, setSenderPhone] = useState(
    () => activeOperator?.phone || '(11) 95779-2424'
  );
  const [senderEmail, setSenderEmail] = useState(
    () => activeOperator?.email || OFFICIAL_EMAIL
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);

  const notify = (msg: string) => {
    setLocalFeedback(msg);
    onNotify?.(msg);
    window.setTimeout(() => setLocalFeedback(null), 4500);
  };

  const filteredCatalog = useMemo(
    () => budgetCatalog.filter((it) => selectedCategories.includes(it.category)),
    [budgetCatalog, selectedCategories]
  );

  const groupedCatalog = useMemo(() => {
    const map = new Map<string, typeof filteredCatalog>();
    for (const item of filteredCatalog) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [filteredCatalog]);

  const filteredOutdoors = useMemo(
    () =>
      onlyAvailableOutdoors
        ? outdoorPoints.filter((o) => o.availability === 'Disponível')
        : outdoorPoints,
    [outdoorPoints, onlyAvailableOutdoors]
  );

  const parsedNotes = useMemo(
    () =>
      notesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    [notesText]
  );

  const recipientContactLine = useMemo(() => {
    return [recipientWhatsapp.trim(), recipientEmail.trim()].filter(Boolean).join(' · ');
  }, [recipientWhatsapp, recipientEmail]);

  const hasAnySection =
    (includeCatalog && filteredCatalog.length > 0) ||
    (includeQuotas && quotas.length > 0) ||
    (includeOutdoors && filteredOutdoors.length > 0);

  const buildPdfOptions = (): OfficialPriceTablePdfOptions => ({
    brandMode,
    documentTitle,
    protocolCode,
    dateCityLine,
    validityLabel,
    accentColor,
    recipientName,
    recipientCompany,
    recipientRole,
    recipientContact: recipientContactLine,
    greeting,
    introText,
    commercialNotes: parsedNotes,
    senderName,
    senderRole,
    senderPhone,
    senderEmail,
    includeCatalog,
    catalog: filteredCatalog,
    includeQuotas,
    quotas,
    includeOutdoors,
    outdoors: filteredOutdoors,
    onlyAvailableOutdoors,
    siteSettings,
    newsPortalLogoUrl: newsPortalSettings.logoUrl,
  });

  const buildShareMessage = () => {
    const parts: string[] = [];
    const targetName = recipientName.trim() || recipientCompany.trim();
    parts.push(targetName ? `Olá ${targetName}, tudo bem?` : 'Olá, tudo bem?');
    parts.push(
      `Segue em anexo a *${documentTitle.trim()}* oficial do *Grupo FortMídia / Jornal FortNews* (${protocolCode}).`
    );

    const includedSummary: string[] = [];
    if (includeCatalog && filteredCatalog.length > 0) {
      includedSummary.push(`• Produtos & Serviços (${filteredCatalog.length} itens)`);
    }
    if (includeQuotas && quotas.length > 0) {
      includedSummary.push(`• Cotas Comerciais & Pacotes (${quotas.length} opções)`);
    }
    if (includeOutdoors && filteredOutdoors.length > 0) {
      includedSummary.push(
        `• Mapa & Valores de Outdoors OOH (${filteredOutdoors.length} ${onlyAvailableOutdoors ? 'pontos livres' : 'pontos'})`
      );
    }
    if (includedSummary.length > 0) {
      parts.push(`Conteúdo do documento:\n${includedSummary.join('\n')}`);
    }

    parts.push(
      `Fico à disposição para montar uma proposta personalizada 360°!\n\n*${senderName}*\n${senderRole}\n${senderPhone} · ${senderEmail}`
    );
    return parts.join('\n\n');
  };

  const applyQuickPreset = (preset: 'completo' | 'produtos' | 'outdoors_livres' | 'outdoors_todos') => {
    if (preset === 'completo') {
      setDocumentTitle('TABELA OFICIAL DE VALORES & MÍDIA KIT');
      setIncludeCatalog(true);
      setSelectedCategories(ALL_CATEGORIES);
      setIncludeQuotas(true);
      setIncludeOutdoors(true);
      setOnlyAvailableOutdoors(false);
    } else if (preset === 'produtos') {
      setDocumentTitle('TABELA OFICIAL DE PRODUTOS & SERVIÇOS');
      setIncludeCatalog(true);
      setSelectedCategories(ALL_CATEGORIES);
      setIncludeQuotas(true);
      setIncludeOutdoors(false);
    } else if (preset === 'outdoors_livres') {
      setDocumentTitle('DISPONIBILIDADE & VALORES · OUTDOORS OOH');
      setIncludeCatalog(false);
      setIncludeQuotas(false);
      setIncludeOutdoors(true);
      setOnlyAvailableOutdoors(true);
    } else {
      setDocumentTitle('MAPA COMPLETO & VALORES · OUTDOORS OOH');
      setIncludeCatalog(false);
      setIncludeQuotas(false);
      setIncludeOutdoors(true);
      setOnlyAvailableOutdoors(false);
    }
  };

  const toggleCategory = (cat: BudgetItemCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleDownloadPdf = async () => {
    if (!hasAnySection) {
      notify('Selecione ao menos uma tabela (Produtos, Cotas ou Outdoors) para gerar o PDF.');
      return;
    }
    setBusyAction('download');
    try {
      const filename = await downloadOfficialPriceTablePdf(buildPdfOptions());
      notify(`PDF oficial "${filename}" baixado com papel timbrado FortMídia!`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleNativeSharePdf = async () => {
    if (!hasAnySection) {
      notify('Selecione ao menos uma tabela para compartilhar o PDF.');
      return;
    }
    setBusyAction('share');
    try {
      const { file, filename } = await generateOfficialPriceTablePdfFile(buildPdfOptions());
      const shareData: ShareData = {
        title: documentTitle,
        text: buildShareMessage(),
        files: [file],
      };
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share(shareData);
        notify('PDF oficial compartilhado com sucesso!');
      } else {
        await downloadOfficialPriceTablePdf(buildPdfOptions());
        notify(
          `PDF "${filename}" baixado! Seu navegador não suporta envio direto de arquivo — anexe o PDF salvo no WhatsApp ou E-mail.`
        );
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify('Não foi possível abrir o compartilhamento nativo. Use Baixar PDF ou Enviar no WhatsApp.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!hasAnySection) {
      notify('Selecione ao menos uma tabela antes de enviar pelo WhatsApp.');
      return;
    }
    setBusyAction('whatsapp');
    try {
      const filename = await downloadOfficialPriceTablePdf(buildPdfOptions());
      const phone = normalizeWhatsAppDigits(recipientWhatsapp);
      const encodedText = encodeURIComponent(buildShareMessage());
      const waUrl = phone
        ? `https://wa.me/${phone}?text=${encodedText}`
        : `https://wa.me/?text=${encodedText}`;
      triggerExternalLink(waUrl, true);
      notify(
        `PDF "${filename}" baixado e WhatsApp aberto com a mensagem comercial pronta — basta anexar o PDF!`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendEmail = async () => {
    if (!hasAnySection) {
      notify('Selecione ao menos uma tabela antes de enviar por E-mail.');
      return;
    }
    setBusyAction('email');
    try {
      const filename = await downloadOfficialPriceTablePdf(buildPdfOptions());
      const subject = encodeURIComponent(
        `${documentTitle} — Grupo FortMídia / FortNews (${protocolCode})`
      );
      const body = encodeURIComponent(buildShareMessage().replace(/\*/g, ''));
      const mailtoUrl = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${subject}&body=${body}`;
      triggerExternalLink(mailtoUrl, false);
      notify(
        `PDF "${filename}" baixado e janela de e-mail aberta — anexe o arquivo baixado para enviar.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCommercialText = async () => {
    try {
      await navigator.clipboard.writeText(buildShareMessage());
      notify('Mensagem comercial copiada para a área de transferência!');
    } catch {
      notify('Não foi possível copiar automaticamente.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Presets Banner */}
      <div className="rounded-xl border border-[#fa6607]/35 bg-[#121215] p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <FileText className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
            <span>Envio Profissional de Tabela de Valores em PDF (Padrão Papel Timbrado)</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Personalize o cabeçalho com as logos oficiais da FortMídia &amp; FortNews, escolha quais tabelas incluir e envie em PDF direto pelo WhatsApp ou E-mail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyQuickPreset('completo')}
            className="rounded-lg border border-[#fa6607]/50 bg-[#fa6607]/15 px-3 py-1.5 text-[11px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/25 cursor-pointer"
          >
            Mídia Kit Completo
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('produtos')}
            className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
          >
            Só Produtos &amp; Cotas
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('outdoors_livres')}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
          >
            Só Outdoors Livres
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('outdoors_todos')}
            className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
          >
            Todos os Outdoors
          </button>
        </div>
      </div>

      {localFeedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{localFeedback}</span>
        </div>
      )}

      {/* Main 2-Column Workspace (Left Controls + Right Floating A4 Letterhead Preview) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Configuration Form */}
        <div className="lg:col-span-6 space-y-5">
          {/* 1. Identidade & Logos */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="font-display text-sm font-bold text-white">
                1. Papel Timbrado &amp; Logos Oficiais
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-400">Cor de destaque:</span>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  aria-label="Cor de destaque do PDF"
                  className="h-6 w-8 rounded border border-white/20 bg-transparent cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'ambos', label: 'FortMídia + FortNews', sub: 'Duas logos oficiais' },
                  { id: 'fortmidia', label: 'Grupo FortMídia', sub: 'Logo corporativa' },
                  { id: 'fortnews', label: 'Jornal FortNews', sub: 'Logo editorial' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBrandMode(opt.id)}
                  className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                    brandMode === opt.id
                      ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                      : 'border-white/10 bg-[#0A0A0A] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Título Oficial do Documento
                </label>
                <input
                  type="text"
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Cidade &amp; Data</label>
                <input
                  type="text"
                  value={dateCityLine}
                  onChange={(e) => setDateCityLine(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Protocolo</label>
                  <input
                    type="text"
                    value={protocolCode}
                    onChange={(e) => setProtocolCode(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Validade</label>
                  <input
                    type="text"
                    value={validityLabel}
                    onChange={(e) => setValidityLabel(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Tabelas Incluídas no PDF */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-white border-b border-white/10 pb-2.5">
              2. Quais Tabelas Incluir no PDF
            </h2>

            <div className="space-y-3">
              <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCatalog}
                  onChange={(e) => setIncludeCatalog(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#fa6607] cursor-pointer"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-white">
                    Tabela de Produtos &amp; Serviços ({filteredCatalog.length} de {budgetCatalog.length} itens)
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Organizada automaticamente em blocos por categoria comercial.
                  </div>
                </div>
              </label>

              {includeCatalog && (
                <div className="pl-3 flex flex-wrap gap-1.5">
                  {ALL_CATEGORIES.map((cat) => {
                    const active = selectedCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-[#fa6607]/60 bg-[#fa6607]/20 text-white'
                            : 'border-white/10 bg-[#0A0A0A] text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}

              <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeQuotas}
                  onChange={(e) => setIncludeQuotas(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#fa6607] cursor-pointer"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-white">
                    Cotas Comerciais &amp; Pacotes da Vitrine ({quotas.length} cotas)
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Pacotes fechados de patrocínio e planos exibidos no portal.
                  </div>
                </div>
              </label>

              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeOutdoors}
                    onChange={(e) => setIncludeOutdoors(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#fa6607] cursor-pointer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white">
                      Tabela &amp; Inventário de Outdoors OOH ({filteredOutdoors.length} pontos)
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Códigos, endereços completos, cidades, tamanhos, status e valores por ciclo.
                    </div>
                  </div>
                </label>

                {includeOutdoors && (
                  <label className="ml-6 flex items-center gap-2 text-[11px] text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyAvailableOutdoors}
                      onChange={(e) => setOnlyAvailableOutdoors(e.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-500 cursor-pointer"
                    />
                    Incluir somente pontos livres / disponíveis para venda
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* 3. Destinatário / Cliente (Opcional — Padrão Cartas & Convites) */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3.5">
            <div className="border-b border-white/10 pb-2.5">
              <h2 className="font-display text-sm font-bold text-white">
                3. Destinatário / Cliente (Opcional — para envio personalizado)
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Se preenchido, aparece no quadro A/C do PDF e pré-preenche o envio direto por WhatsApp ou E-mail.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Nome do Cliente (A/C)</label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Ex.: Carlos Eduardo Silva"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Empresa / Instituição</label>
                <input
                  type="text"
                  value={recipientCompany}
                  onChange={(e) => setRecipientCompany(e.target.value)}
                  placeholder="Ex.: Rede Supermercados Exemplo"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Cargo / Setor</label>
                <input
                  type="text"
                  value={recipientRole}
                  onChange={(e) => setRecipientRole(e.target.value)}
                  placeholder="Ex.: Diretor de Marketing"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-emerald-300 mb-1">
                  WhatsApp do Cliente (com DDD)
                </label>
                <input
                  type="text"
                  value={recipientWhatsapp}
                  onChange={(e) => setRecipientWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">E-mail do Cliente</label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="marketing@empresa.com.br"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 4. Apresentação, Condições & Assinatura */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3.5">
            <h2 className="font-display text-sm font-bold text-white border-b border-white/10 pb-2.5">
              4. Texto de Apresentação, Condições &amp; Assinatura
            </h2>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Saudação</label>
              <input
                type="text"
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Parágrafo de Apresentação
              </label>
              <textarea
                rows={3}
                value={introText}
                onChange={(e) => setIntroText(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Condições Comerciais &amp; Diferenciais (1 item por linha)
              </label>
              <textarea
                rows={4}
                value={notesText}
                onChange={(e) => setNotesText(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white leading-relaxed"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-white/10">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Nome na Assinatura</label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Cargo / Assinatura</label>
                <input
                  type="text"
                  value={senderRole}
                  onChange={(e) => setSenderRole(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">WhatsApp / Telefone</label>
                <input
                  type="text"
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">E-mail Comercial</label>
                <input
                  type="email"
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Bottom Send / Download Action Bar */}
            <div className="pt-3 border-t border-white/10 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleDownloadPdf}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#e55a00] disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === 'download' ? 'Gerando PDF...' : 'Baixar PDF Oficial'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleSendWhatsApp}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === 'whatsapp' ? 'Preparando...' : 'Enviar PDF via WhatsApp'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleSendEmail}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                Enviar por E-mail
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleNativeSharePdf}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-3.5 py-2.5 text-xs font-semibold text-[#f3d677] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Compartilhar Arquivo
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Floating Live A4 Letterhead Preview (identical pattern to Cartas & Convites) */}
        <FloatingPreviewDock
          dockedClassName="lg:col-span-6"
          defaultFloating
          defaultSize="lg"
          title={
            <>
              <Sparkles className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
              <span>
                Prévia A4 Papel Timbrado (
                {brandMode === 'ambos'
                  ? 'FortMídia + FortNews'
                  : brandMode === 'fortnews'
                    ? 'FortNews'
                    : 'FortMídia'}
                )
              </span>
            </>
          }
          subtitle="Padrão oficial Cartas & Convites · Atualiza em tempo real"
          headerActions={
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyCommercialText}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/5 cursor-pointer whitespace-nowrap"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                Copiar Texto
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleSendWhatsApp}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Send className="h-3 w-3" aria-hidden="true" />
                WhatsApp + PDF
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !hasAnySection}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1 rounded-lg bg-[#fa6607] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e55a00] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                {busyAction === 'download' ? 'Gerando...' : 'Baixar PDF'}
              </button>
            </div>
          }
        >
          {/* A4 White Corporate Paper Simulation */}
          <div className="overflow-hidden rounded-xl border border-white/15 bg-white text-zinc-900 shadow-2xl">
            {/* Top 72% Accent + 28% Gold Corporate Bar */}
            <div className="flex h-1.5 w-full">
              <div className="w-[72%]" style={{ backgroundColor: accentColor || '#fa6607' }} />
              <div className="w-[28%] bg-[#D4AF37]" />
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {/* Official Letterhead */}
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200 pb-3.5">
                <div className="flex items-center gap-2.5">
                  {brandMode === 'ambos' ? (
                    <>
                      <FortMidiaLogo
                        onLightSurface
                        className="h-9 sm:h-10"
                        alt="Grupo FortMídia — Logo Oficial"
                      />
                      <FortNewsLogo
                        onLightSurface
                        className="h-8 sm:h-9"
                        alt="Jornal FortNews — Logo Oficial"
                      />
                    </>
                  ) : brandMode === 'fortnews' ? (
                    <FortNewsLogo
                      onLightSurface
                      className="h-10 sm:h-11"
                      alt="Jornal FortNews — Logo Oficial"
                    />
                  ) : (
                    <FortMidiaLogo
                      onLightSurface
                      className="h-10 sm:h-12"
                      alt="Grupo FortMídia — Logo Oficial"
                    />
                  )}
                </div>
                <div className="text-right">
                  <div
                    className="text-[9px] font-bold uppercase tracking-wider"
                    style={{ color: accentColor || '#fa6607' }}
                  >
                    {documentTitle || 'TABELA OFICIAL DE VALORES'}
                  </div>
                  <div className="text-[11px] text-zinc-600">{dateCityLine}</div>
                  <div className="font-mono text-[9px] text-zinc-400">
                    {protocolCode} · {validityLabel}
                  </div>
                </div>
              </div>

              {/* Recipient Card (when filled) */}
              {(recipientName.trim() ||
                recipientCompany.trim() ||
                recipientRole.trim() ||
                recipientContactLine) && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <div className="text-[9px] font-bold text-zinc-400 uppercase">
                      A/C (Destinatário)
                    </div>
                    <div className="font-bold text-zinc-900">
                      {recipientName.trim() || 'À Diretoria Comercial'}
                    </div>
                    <div className="text-zinc-600">{recipientCompany.trim() || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold text-zinc-400 uppercase">
                      Cargo &amp; Contato
                    </div>
                    <div className="font-semibold text-zinc-800">
                      {recipientRole.trim() || 'Representante'}
                    </div>
                    <div className="text-zinc-600 break-all">{recipientContactLine || '—'}</div>
                  </div>
                </div>
              )}

              {/* Subject + Intro */}
              <div className="space-y-1.5">
                <div
                  className="text-[11px] font-bold uppercase"
                  style={{ color: accentColor || '#fa6607' }}
                >
                  REF.: {documentTitle || 'TABELA OFICIAL DE VALORES'}
                </div>
                {greeting.trim() && (
                  <div className="text-xs font-bold text-zinc-900">{greeting}</div>
                )}
                {introText.trim() && (
                  <p className="text-[11px] leading-relaxed text-zinc-600">{introText}</p>
                )}
              </div>

              {/* Preview Section: Catalog grouped by category */}
              {includeCatalog && groupedCatalog.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold text-zinc-900">
                    Tabela Oficial de Produtos &amp; Serviços ({filteredCatalog.length})
                  </div>
                  {groupedCatalog.map(([catName, items]) => (
                    <div
                      key={catName}
                      className="rounded-lg border border-zinc-200 overflow-hidden"
                    >
                      <div className="flex items-center gap-2 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                        <span
                          className="h-2.5 w-1 rounded-sm"
                          style={{ backgroundColor: accentColor || '#fa6607' }}
                        />
                        {catName} ({items.length})
                      </div>
                      <div className="divide-y divide-zinc-100">
                        {items.slice(0, 6).map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px]"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-900 truncate">
                                {it.productName}
                              </div>
                              <div className="text-[9px] text-zinc-500 truncate">
                                {it.defaultPeriodLabel} · {it.defaultUnitLabel}
                              </div>
                            </div>
                            <div className="font-mono font-bold text-zinc-900 shrink-0 tabular-nums">
                              {formatBRL(it.defaultUnitValue)}
                            </div>
                          </div>
                        ))}
                        {items.length > 6 && (
                          <div className="px-2.5 py-1 text-[9px] text-zinc-500 bg-zinc-50">
                            + {items.length - 6} item(ns) incluído(s) no PDF completo
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Preview Section: Quotas */}
              {includeQuotas && quotas.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-zinc-900">
                    Cotas Comerciais &amp; Pacotes ({quotas.length})
                  </div>
                  <div className="rounded-lg border border-orange-200 overflow-hidden divide-y divide-orange-100">
                    {quotas.slice(0, 5).map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] bg-orange-50/40"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-zinc-900 truncate">{q.title}</div>
                          <div className="text-[9px] text-zinc-500">{q.billingCycle}</div>
                        </div>
                        <div className="font-mono font-bold text-zinc-900 shrink-0">
                          {q.priceLabel}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Preview Section: Outdoors OOH */}
              {includeOutdoors && filteredOutdoors.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-zinc-900">
                    Mídia Exterior — Outdoors OOH ({filteredOutdoors.length} pontos)
                  </div>
                  <div className="rounded-lg border border-zinc-200 overflow-hidden divide-y divide-zinc-100">
                    {filteredOutdoors.slice(0, 6).map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-zinc-900 truncate">
                            <span className="font-mono text-[#fa6607] mr-1">{o.code}</span>
                            {o.title}
                          </div>
                          <div className="text-[9px] text-zinc-500 truncate">
                            {o.city} · {o.dimensions} · {o.availability}
                          </div>
                        </div>
                        <div className="font-mono font-bold text-zinc-900 shrink-0 tabular-nums">
                          {formatBRL(o.bimonthlyPrice)}
                        </div>
                      </div>
                    ))}
                    {filteredOutdoors.length > 6 && (
                      <div className="px-2.5 py-1 text-[9px] text-zinc-500 bg-zinc-50">
                        + {filteredOutdoors.length - 6} ponto(s) de Outdoor incluído(s) no PDF completo
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!hasAnySection && (
                <div className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-[11px] text-zinc-500">
                  Selecione ao menos uma tabela à esquerda para visualizar o documento.
                </div>
              )}

              {/* Commercial Notes Box */}
              {parsedNotes.length > 0 && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-1">
                  <div
                    className="text-[9px] font-bold uppercase tracking-wider"
                    style={{ color: accentColor || '#fa6607' }}
                  >
                    Condições Comerciais &amp; Diferenciais
                  </div>
                  <ul className="space-y-1 text-[10px] text-zinc-700">
                    {parsedNotes.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span
                          className="mt-1.5 h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: accentColor || '#fa6607' }}
                        />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Executive Signature */}
              <div className="pt-2 space-y-2 text-[11px] text-zinc-700">
                <div className="pt-2 border-t border-zinc-300 max-w-xs">
                  <div className="font-bold text-xs text-zinc-900">{senderName}</div>
                  <div className="text-[10px] text-zinc-600">{senderRole}</div>
                  <div className="text-[10px] text-zinc-500">
                    {senderPhone} · {senderEmail}
                  </div>
                </div>
              </div>

              {/* Legal Corporate Footer */}
              <div className="border-t border-zinc-200 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[9px] text-zinc-400">
                <span>GRUPO FORT NEWS LTDA · CNPJ 66.550.817/0001-41</span>
                <span>
                  {siteSettings.siteDomain} · jornalfortnews.com.br
                </span>
              </div>
            </div>
          </div>
        </FloatingPreviewDock>
      </div>
    </div>
  );
};
