import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import { AwardVoteRequestCodeResponse } from '../../services/api';
import { AwardNominee, CimbajuCity } from '../../types/fortmidia';
import {
  LocalCategoryVoteReceipt,
  buildAwardsCompanyInviteMessage,
  buildAwardsVoterInviteMessage,
  buildAwardsWhatsAppHref,
  copyTextToClipboard,
  formatWhatsAppInput,
  getAwardsPortalUrls,
  getOrCreateAwardsDeviceId,
  readLocalVotedCategories,
  saveLocalVotedCategoryReceipt,
} from '../../utils/awardsShare';
import { processUploadedLogo } from '../../utils/imageUpload';
import { downloadAwardsInvitationPdf } from '../../utils/pdfGenerator';
import { MediaFrame } from '../MediaFrame';

const CITIES: CimbajuCity[] = [
  'Franco da Rocha',
  'Caieiras',
  'Francisco Morato',
  'Cajamar',
  'Mairiporã',
  'Regional CIMBAJU',
];

function formatDateBR(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate || 'A definir';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export interface AwardsTrophyPortalProps {
  variant?: 'dark' | 'light';
  initialTab?: 'votacao' | 'cadastro' | 'regulamento';
  onClose?: () => void;
}

export const AwardsTrophyPortal: React.FC<AwardsTrophyPortalProps> = ({
  variant = 'dark',
  initialTab = 'votacao',
  onClose,
}) => {
  const {
    awardConfig,
    awardCategories,
    awardNominees,
    siteSettings,
    newsPortalSettings,
    apiMode,
    refreshAwardsPublic,
    registerAwardNominee,
    requestAwardVoteCode,
    confirmAwardVote,
  } = useFortMidia();

  const isDark = variant === 'dark';

  const [activeTab, setActiveTab] = useState<'votacao' | 'cadastro' | 'regulamento'>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const activeCategories = useMemo(
    () =>
      awardCategories
        .filter((c) => c.active)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [awardCategories]
  );

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    () => activeCategories[0]?.id || ''
  );
  const [categorySearch, setCategorySearch] = useState('');
  const [nomineeSearch, setNomineeSearch] = useState('');

  useEffect(() => {
    if (
      activeCategories.length > 0 &&
      !activeCategories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId(activeCategories[0].id);
    }
  }, [activeCategories, selectedCategoryId]);

  const [localReceipts, setLocalReceipts] = useState<Record<string, LocalCategoryVoteReceipt>>(
    () => readLocalVotedCategories()
  );
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [refreshingChart, setRefreshingChart] = useState(false);

  // Voting modal state
  const [votingNominee, setVotingNominee] = useState<AwardNominee | null>(null);
  const [voteStep, setVoteStep] = useState<'identify' | 'verify' | 'receipt'>('identify');
  const [voterName, setVoterName] = useState('');
  const [voterWhatsapp, setVoterWhatsapp] = useState('');
  const [voterEmail, setVoterEmail] = useState('');
  const [voterCity, setVoterCity] = useState<CimbajuCity>('Franco da Rocha');
  const [voteHoneypot, setVoteHoneypot] = useState('');
  const [voteError, setVoteError] = useState<string | null>(null);
  const [voteBusy, setVoteBusy] = useState(false);
  const [challengeData, setChallengeData] = useState<AwardVoteRequestCodeResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [confirmedReceipt, setConfirmedReceipt] = useState<LocalCategoryVoteReceipt | null>(null);

  // Live 8-second polling when viewing voting/chart (paused while verification modal is open)
  const votingModalOpenRef = useRef(false);
  votingModalOpenRef.current = Boolean(votingNominee);

  useEffect(() => {
    if (apiMode !== 'online') return;
    const interval = window.setInterval(() => {
      if (votingModalOpenRef.current) return;
      void refreshAwardsPublic().then(() => {
        setLastUpdatedLabel(
          new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      });
    }, 8000);
    return () => window.clearInterval(interval);
  }, [apiMode, refreshAwardsPublic]);

  const handleManualRefresh = async () => {
    setRefreshingChart(true);
    try {
      await refreshAwardsPublic();
      setLastUpdatedLabel(
        new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } finally {
      setRefreshingChart(false);
    }
  };

  // Registration form state
  const [regCategoryId, setRegCategoryId] = useState<string>(
    () => activeCategories[0]?.id || ''
  );
  useEffect(() => {
    if (activeCategories.length > 0 && !activeCategories.some((c) => c.id === regCategoryId)) {
      setRegCategoryId(activeCategories[0].id);
    }
  }, [activeCategories, regCategoryId]);

  const [regCompany, setRegCompany] = useState('');
  const [regCity, setRegCity] = useState<CimbajuCity>('Franco da Rocha');
  const [regNeighborhood, setRegNeighborhood] = useState('');
  const [regResponsible, setRegResponsible] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regInstagram, setRegInstagram] = useState('');
  const [regCnpj, setRegCnpj] = useState('');
  const [regDescription, setRegDescription] = useState('');
  const [regLogoUrl, setRegLogoUrl] = useState('');
  const [regHoneypot, setRegHoneypot] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regUploadingLogo, setRegUploadingLogo] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<AwardNominee | null>(null);

  // PDF invite customization state
  const [pdfCompany, setPdfCompany] = useState('');
  const [pdfResponsible, setPdfResponsible] = useState('');
  const [pdfCategory, setPdfCategory] = useState('');
  const [pdfCustomNote, setPdfCustomNote] = useState('');
  const [pdfGenerating, setPdfGenerating] = useState(false);

  // Share feedback
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const flashShare = (msg: string) => {
    setShareFeedback(msg);
    window.setTimeout(() => setShareFeedback(null), 3200);
  };

  const portalUrls = useMemo(
    () => getAwardsPortalUrls(siteSettings.siteDomain, newsPortalSettings.domain),
    [siteSettings.siteDomain, newsPortalSettings.domain]
  );

  const approvedNominees = useMemo(
    () => awardNominees.filter((n) => n.status === 'Aprovada'),
    [awardNominees]
  );

  const totalEditionVotes = useMemo(
    () => approvedNominees.reduce((sum, n) => sum + (n.votesCount || 0), 0),
    [approvedNominees]
  );

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return activeCategories;
    return activeCategories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }, [activeCategories, categorySearch]);

  const currentCategory =
    activeCategories.find((c) => c.id === selectedCategoryId) ?? activeCategories[0];

  const categoryNomineesRanked = useMemo(() => {
    if (!currentCategory) return [];
    const list = approvedNominees.filter((n) => n.categoryId === currentCategory.id);
    return [...list].sort(
      (a, b) => (b.votesCount || 0) - (a.votesCount || 0) || a.companyName.localeCompare(b.companyName)
    );
  }, [approvedNominees, currentCategory]);

  const categoryTotalVotes = useMemo(
    () => categoryNomineesRanked.reduce((sum, n) => sum + (n.votesCount || 0), 0),
    [categoryNomineesRanked]
  );

  const visibleCategoryNominees = useMemo(() => {
    const q = nomineeSearch.trim().toLowerCase();
    if (!q) return categoryNomineesRanked;
    return categoryNomineesRanked.filter(
      (n) =>
        n.companyName.toLowerCase().includes(q) ||
        n.city.toLowerCase().includes(q) ||
        (n.neighborhood && n.neighborhood.toLowerCase().includes(q))
    );
  }, [categoryNomineesRanked, nomineeSearch]);

  const currentCategoryReceipt = currentCategory ? localReceipts[currentCategory.id] : undefined;

  const openVotingModal = (nominee: AwardNominee) => {
    setVotingNominee(nominee);
    setVoteStep('identify');
    setVoteError(null);
    setChallengeData(null);
    setOtpCode('');
    setConfirmedReceipt(null);
  };

  const closeVotingModal = () => {
    setVotingNominee(null);
    setVoteError(null);
    setChallengeData(null);
    setOtpCode('');
  };

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!votingNominee || !currentCategory) return;
    setVoteError(null);
    setVoteBusy(true);
    try {
      const deviceFp = getOrCreateAwardsDeviceId();
      const res = await requestAwardVoteCode({
        categoryId: currentCategory.id,
        nomineeId: votingNominee.id,
        voterName,
        whatsapp: voterWhatsapp,
        email: voterEmail,
        city: voterCity,
        deviceFingerprint: deviceFp,
        websiteHp: voteHoneypot,
      });
      if (!res.ok || !res.data) {
        setVoteError(res.error || 'Não foi possível validar seus dados.');
        return;
      }
      setChallengeData(res.data);
      setVoteStep('verify');
    } finally {
      setVoteBusy(false);
    }
  };

  const handleConfirmVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!votingNominee || !currentCategory || !challengeData) return;
    setVoteError(null);
    setVoteBusy(true);
    try {
      const res = await confirmAwardVote({
        challengeId: challengeData.challengeId,
        code: otpCode,
      });
      if (!res.ok) {
        setVoteError(res.error || 'Código inválido. Verifique e tente novamente.');
        return;
      }
      const receipt: LocalCategoryVoteReceipt = {
        categoryId: currentCategory.id,
        nomineeId: votingNominee.id,
        nomineeName: votingNominee.companyName,
        whatsappMasked: challengeData.whatsappMasked,
        votedAt: res.createdAt || new Date().toLocaleString('pt-BR'),
        voteId: res.voteId || `VOT-${Date.now()}`,
      };
      saveLocalVotedCategoryReceipt(receipt);
      setLocalReceipts(readLocalVotedCategories());
      setConfirmedReceipt(receipt);
      setVoteStep('receipt');
      setLastUpdatedLabel(
        new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } finally {
      setVoteBusy(false);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRegError(null);
    setRegUploadingLogo(true);
    try {
      const result = await processUploadedLogo(file);
      setRegLogoUrl(result.dataUrl);
    } catch (err) {
      setRegError(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem da logomarca.'
      );
    } finally {
      setRegUploadingLogo(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);
    if (!regCategoryId) {
      setRegError('Selecione a categoria da empresa.');
      return;
    }
    if (regDescription.trim().length < 15) {
      setRegError('Descreva os diferenciais da empresa em pelo menos 15 caracteres.');
      return;
    }
    setRegBusy(true);
    try {
      const res = await registerAwardNominee({
        categoryId: regCategoryId,
        companyName: regCompany,
        city: regCity,
        neighborhood: regNeighborhood,
        responsibleName: regResponsible,
        whatsapp: regWhatsapp,
        email: regEmail,
        instagram: regInstagram,
        cnpj: regCnpj,
        description: regDescription,
        logoUrl: regLogoUrl,
        websiteHp: regHoneypot,
      });
      if (!res.ok || !res.item) {
        setRegError(res.error || 'Erro ao enviar inscrição.');
        return;
      }
      setRegSuccess(res.item);
      setSelectedCategoryId(res.item.categoryId);
      setRegCompany('');
      setRegNeighborhood('');
      setRegResponsible('');
      setRegWhatsapp('');
      setRegEmail('');
      setRegInstagram('');
      setRegCnpj('');
      setRegDescription('');
      setRegLogoUrl('');
    } finally {
      setRegBusy(false);
    }
  };

  const handleDownloadPdfInvite = async (
    overrides?: { companyName?: string; responsibleName?: string; categoryName?: string }
  ) => {
    setPdfGenerating(true);
    try {
      await downloadAwardsInvitationPdf(
        {
          companyName: overrides?.companyName ?? pdfCompany,
          responsibleName: overrides?.responsibleName ?? pdfResponsible,
          categoryName: overrides?.categoryName ?? pdfCategory,
          customNote: pdfCustomNote,
          editionConfig: awardConfig,
          categories: awardCategories,
          registrationUrl: portalUrls.activeRegistrationUrl,
          votingUrl: portalUrls.activeVotingUrl,
          senderPhone: '(11) 95779-2424',
          senderEmail: siteSettings.contactEmail || 'comercial@fortmidia.com.br',
        },
        siteSettings
      );
      flashShare('Carta Convite oficial em PDF gerada com sucesso.');
    } finally {
      setPdfGenerating(false);
    }
  };

  const handleCopyVotingLink = async () => {
    const ok = await copyTextToClipboard(portalUrls.activeVotingUrl);
    if (ok) flashShare('Link da votação ao vivo copiado para encaminhar.');
  };

  const handleCopyRegistrationLink = async () => {
    const ok = await copyTextToClipboard(portalUrls.activeRegistrationUrl);
    if (ok) flashShare('Link de cadastro de empresas copiado.');
  };

  // Surface styling tokens aligned cleanly with FortMídia dark & FortNews light
  const shellBg = isDark
    ? 'bg-[#0C0C0F] text-zinc-100 border-white/10'
    : 'bg-white text-zinc-900 border-zinc-200';
  const cardBg = isDark
    ? 'bg-[#121216] border-white/10 text-zinc-100'
    : 'bg-[#F8F9FB] border-zinc-200 text-zinc-900';
  const innerCardBg = isDark
    ? 'bg-[#09090B] border-white/10 text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const mutedText = isDark ? 'text-zinc-400' : 'text-zinc-600';
  const subtleText = isDark ? 'text-zinc-500' : 'text-zinc-500';
  const inputClass = isDark
    ? 'w-full rounded-lg border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none'
    : 'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:outline-none';

  const interactiveConfirmHref = useMemo(() => {
    if (!challengeData?.verificationCode || !votingNominee || !currentCategory) return '#';
    const waDigits = (siteSettings.whatsappNumber || '5511957792424').replace(/\D/g, '');
    const msg = `Confirmação de voto Troféu Melhores do Ano (${awardConfig.editionYear})\nCategoria: ${currentCategory.name}\nEmpresa: ${votingNominee.companyName}\nCódigo de Auditoria: ${challengeData.verificationCode}`;
    return buildAwardsWhatsAppHref(msg, waDigits);
  }, [
    challengeData,
    votingNominee,
    currentCategory,
    siteSettings.whatsappNumber,
    awardConfig.editionYear,
  ]);

  return (
    <div className={`rounded-2xl border shadow-xl overflow-hidden ${shellBg}`}>
      {/* Ceremonial Header */}
      <div
        className={`border-b px-5 py-6 sm:px-8 ${
          isDark
            ? 'border-white/10 bg-gradient-to-br from-[#14110D] via-[#0E0E12] to-[#0A0A0C]'
            : 'border-zinc-200 bg-gradient-to-br from-[#FFF9F3] via-white to-[#F7F8FA]'
        }`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#fa6607]">
              <Trophy className="h-4 w-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
              <span>Edição Oficial {awardConfig.editionYear}</span>
              <span className={subtleText}>·</span>
              <span>FortMídia &amp; Jornal FortNews</span>
              <span className={subtleText}>·</span>
              <span className={awardConfig.votingOpen ? 'text-emerald-500' : 'text-red-500'}>
                {awardConfig.votingOpen ? 'Votação Aberta' : 'Votação Encerrada'}
              </span>
            </div>

            <h2
              className={`mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-900'
              }`}
            >
              {awardConfig.title}
            </h2>
            <p className={`mt-2 text-sm leading-relaxed ${mutedText}`}>{awardConfig.subtitle}</p>

            <div className={`mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs ${mutedText}`}>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                <span>Validação via WhatsApp + trava anti-duplicidade por categoria</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                <span>Solenidade: {formatDateBR(awardConfig.ceremonyDate)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#fa6607] shrink-0" aria-hidden="true" />
                <span>{awardConfig.ceremonyLocation}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-3 shrink-0">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex items-center justify-center gap-1.5 self-end rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Voltar ao Portal
              </button>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className={`rounded-xl border px-3.5 py-2.5 text-center ${innerCardBg}`}>
                <div className="font-mono text-lg sm:text-xl font-bold text-[#fa6607] tabular-nums">
                  {totalEditionVotes.toLocaleString('pt-BR')}
                </div>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${subtleText}`}>
                  Votos Auditados
                </div>
              </div>
              <div className={`rounded-xl border px-3.5 py-2.5 text-center ${innerCardBg}`}>
                <div className="font-mono text-lg sm:text-xl font-bold text-[#D4AF37] tabular-nums">
                  {approvedNominees.length}
                </div>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${subtleText}`}>
                  Empresas
                </div>
              </div>
              <div className={`rounded-xl border px-3.5 py-2.5 text-center ${innerCardBg}`}>
                <div
                  className={`font-mono text-lg sm:text-xl font-bold tabular-nums ${
                    isDark ? 'text-white' : 'text-zinc-900'
                  }`}
                >
                  {activeCategories.length}
                </div>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${subtleText}`}>
                  Categorias
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs & Quick Share Links */}
        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t pt-4 border-current/10">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('votacao')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'votacao'
                  ? 'bg-[#fa6607] text-white'
                  : isDark
                    ? 'border border-white/15 bg-[#121216] text-zinc-300 hover:text-white'
                    : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              Votação &amp; Gráfico ao Vivo
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('cadastro')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'cadastro'
                  ? 'bg-[#fa6607] text-white'
                  : isDark
                    ? 'border border-white/15 bg-[#121216] text-zinc-300 hover:text-white'
                    : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Cadastrar Minha Empresa
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('regulamento')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'regulamento'
                  ? 'bg-[#fa6607] text-white'
                  : isDark
                    ? 'border border-white/15 bg-[#121216] text-zinc-300 hover:text-white'
                    : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Regulamento &amp; Carta Convite PDF
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyVotingLink}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? 'border-white/15 bg-[#121216] text-zinc-200 hover:border-[#fa6607]/60'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#fa6607]'
              }`}
            >
              <Copy className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
              Copiar Link Votação
            </button>
            <button
              type="button"
              onClick={handleCopyRegistrationLink}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? 'border-white/15 bg-[#121216] text-zinc-200 hover:border-[#D4AF37]/60'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#D4AF37]'
              }`}
            >
              <Send className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
              Copiar Link Cadastro
            </button>
            <button
              type="button"
              disabled={pdfGenerating}
              onClick={() => void handleDownloadPdfInvite()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                isDark
                  ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37] hover:bg-[#D4AF37]/20'
                  : 'border-[#D4AF37] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
              }`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {pdfGenerating ? 'Gerando PDF...' : 'Carta Convite PDF'}
            </button>
          </div>
        </div>

        {shareFeedback && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-400"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{shareFeedback}</span>
          </div>
        )}
      </div>

      {/* BODY */}
      <div className="p-5 sm:p-8 space-y-8">
        {/* ================= TAB 1: VOTAÇÃO & GRÁFICO AO VIVO ================= */}
        {activeTab === 'votacao' && (
          <div className="space-y-6">
            {/* Category Selector */}
            <div className={`rounded-xl border p-4 sm:p-5 space-y-3.5 ${cardBg}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3
                    className={`font-display text-sm sm:text-base font-bold ${
                      isDark ? 'text-white' : 'text-zinc-900'
                    }`}
                  >
                    1. Escolha a Categoria para Votar &amp; Acompanhar o Placar
                  </h3>
                  <p className={`text-xs ${mutedText}`}>
                    Selecione qualquer segmento participante abaixo. Você pode votar uma vez em cada categoria.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Buscar categoria (ex: Odonto)..."
                    className={`${inputClass} pl-8 text-xs`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {filteredCategories.map((cat) => {
                  const isSelected = currentCategory?.id === cat.id;
                  const countNoms = approvedNominees.filter((n) => n.categoryId === cat.id).length;
                  const hasVotedHere = Boolean(localReceipts[cat.id]);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#fa6607] bg-[#fa6607] text-white'
                          : isDark
                            ? 'border-white/10 bg-[#09090B] text-zinc-200 hover:border-[#fa6607]/60'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-[#fa6607]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-semibold truncate">{cat.name}</span>
                        {hasVotedHere && (
                          <CheckCircle2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected ? 'text-white' : 'text-emerald-500'
                            }`}
                            aria-label="Você já votou nesta categoria"
                          />
                        )}
                      </div>
                      <span
                        className={`mt-0.5 text-[10px] tabular-nums ${
                          isSelected ? 'text-white/90' : subtleText
                        }`}
                      >
                        {countNoms} {countNoms === 1 ? 'empresa' : 'empresas'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {currentCategory && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                {/* REAL-TIME LIVE CHART (Left / Top) */}
                <div className={`lg:col-span-5 rounded-xl border p-5 space-y-4 ${cardBg}`}>
                  <div className="flex items-start justify-between gap-3 border-b pb-3.5 border-current/10">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#fa6607]">
                        <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Gráfico de Apuração em Tempo Real</span>
                      </div>
                      <h3
                        className={`mt-1 font-display text-lg font-bold truncate ${
                          isDark ? 'text-white' : 'text-zinc-900'
                        }`}
                      >
                        {currentCategory.name}
                      </h3>
                      <p className={`text-[11px] tabular-nums ${mutedText}`}>
                        Total na categoria: {categoryTotalVotes.toLocaleString('pt-BR')} votos ·
                        Atualizado às {lastUpdatedLabel}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={refreshingChart}
                      onClick={() => void handleManualRefresh()}
                      title="Atualizar placar ao vivo"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        isDark
                          ? 'border-white/15 bg-[#09090B] text-zinc-200 hover:border-[#fa6607]/60'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#fa6607]'
                      }`}
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${refreshingChart ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      Atualizar
                    </button>
                  </div>

                  {categoryNomineesRanked.length === 0 ? (
                    <div className={`rounded-lg border border-dashed p-5 text-center ${innerCardBg}`}>
                      <p className={`text-xs ${mutedText}`}>
                        Ainda não há empresas aprovadas nesta categoria.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setRegCategoryId(currentCategory.id);
                          setActiveTab('cadastro');
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Inscrever Primeira Empresa
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3.5" aria-live="polite">
                      {categoryNomineesRanked.map((nominee, idx) => {
                        const pct =
                          categoryTotalVotes > 0
                            ? Math.round((nominee.votesCount / categoryTotalVotes) * 1000) / 10
                            : 0;
                        const isLeader = idx === 0 && nominee.votesCount > 0;
                        return (
                          <div key={nominee.id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                                    isLeader ? 'text-[#D4AF37]' : 'text-[#fa6607]'
                                  }`}
                                >
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`font-semibold truncate ${
                                    isDark ? 'text-white' : 'text-zinc-900'
                                  }`}
                                >
                                  {nominee.companyName}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                                <span className={mutedText}>{nominee.votesCount} votos</span>
                                <span
                                  className={`font-bold ${
                                    isLeader
                                      ? 'text-[#D4AF37]'
                                      : isDark
                                        ? 'text-zinc-200'
                                        : 'text-zinc-800'
                                  }`}
                                >
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                            </div>

                            <div
                              className={`h-2.5 w-full overflow-hidden rounded-full ${
                                isDark ? 'bg-white/10' : 'bg-zinc-200'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isLeader
                                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#fa6607]'
                                    : 'bg-[#fa6607]'
                                }`}
                                style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div
                    className={`rounded-lg border p-3 text-[11px] leading-relaxed ${innerCardBg} ${mutedText}`}
                  >
                    <strong className={isDark ? 'text-zinc-200' : 'text-zinc-800'}>
                      Auditoria em Tempo Real:
                    </strong>{' '}
                    Os votos são contabilizados imediatamente após a confirmação do código único de
                    6 dígitos via WhatsApp e trava anti-duplicidade.
                  </div>
                </div>

                {/* NOMINEES GRID & VOTING CARDS (Right) */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3
                        className={`font-display text-base sm:text-lg font-bold ${
                          isDark ? 'text-white' : 'text-zinc-900'
                        }`}
                      >
                        2. Empresas Participantes — {currentCategory.name}
                      </h3>
                      <p className={`text-xs ${mutedText}`}>
                        {currentCategory.description ||
                          'Escolha sua empresa preferida e valide seu voto com segurança.'}
                      </p>
                    </div>
                    <input
                      type="search"
                      value={nomineeSearch}
                      onChange={(e) => setNomineeSearch(e.target.value)}
                      placeholder="Filtrar empresa ou cidade..."
                      className={`${inputClass} sm:w-56 text-xs`}
                    />
                  </div>

                  {currentCategoryReceipt && (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <CheckCircle2
                          className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-emerald-500">
                            Voto auditado registrado nesta categoria!
                          </div>
                          <p className={isDark ? 'text-emerald-100/90' : 'text-emerald-900'}>
                            Você votou em{' '}
                            <strong>{currentCategoryReceipt.nomineeName}</strong> · WhatsApp{' '}
                            {currentCategoryReceipt.whatsappMasked} · Protocolo{' '}
                            <span className="font-mono">{currentCategoryReceipt.voteId}</span>
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-500 whitespace-nowrap shrink-0">
                        1 voto por categoria ativo
                      </span>
                    </div>
                  )}

                  {visibleCategoryNominees.length === 0 ? (
                    <div className={`rounded-xl border p-8 text-center ${cardBg}`}>
                      <Building2
                        className="mx-auto h-9 w-9 text-[#fa6607]/70"
                        aria-hidden="true"
                      />
                      <h4
                        className={`mt-3 font-display text-base font-bold ${
                          isDark ? 'text-white' : 'text-zinc-900'
                        }`}
                      >
                        Nenhuma empresa listada com esse filtro
                      </h4>
                      <p className={`mt-1 text-xs ${mutedText}`}>
                        Sua empresa atua em {currentCategory.name}? Cadastre gratuitamente para concorrer ao troféu.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setRegCategoryId(currentCategory.id);
                          setActiveTab('cadastro');
                        }}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Cadastrar Empresa em {currentCategory.name}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      {visibleCategoryNominees.map((nominee) => {
                        const rankIndex =
                          categoryNomineesRanked.findIndex((n) => n.id === nominee.id) + 1;
                        const votedForThis =
                          currentCategoryReceipt?.nomineeId === nominee.id;
                        const lockedByCategoryVote = Boolean(currentCategoryReceipt);
                        return (
                          <article
                            key={nominee.id}
                            className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                              votedForThis
                                ? 'border-emerald-500/60 bg-emerald-500/[0.06]'
                                : cardBg
                            }`}
                          >
                            <div>
                              <div className="flex items-start gap-3">
                                {nominee.logoUrl ? (
                                  <MediaFrame
                                    src={nominee.logoUrl}
                                    alt={nominee.companyName}
                                    className={`h-14 w-14 shrink-0 rounded-lg border object-contain p-1 ${
                                      isDark
                                        ? 'border-white/15 bg-white'
                                        : 'border-zinc-200 bg-white'
                                    }`}
                                  />
                                ) : (
                                  <div
                                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border font-display text-lg font-bold ${
                                      isDark
                                        ? 'border-white/15 bg-[#09090B] text-[#fa6607]'
                                        : 'border-zinc-200 bg-white text-[#fa6607]'
                                    }`}
                                  >
                                    {nominee.companyName.slice(0, 2).toUpperCase()}
                                  </div>
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[11px] font-bold text-[#D4AF37] tabular-nums">
                                      #{rankIndex}º lugar
                                    </span>
                                    <span className="font-mono text-xs font-bold text-[#fa6607] tabular-nums">
                                      {nominee.votesCount} votos
                                    </span>
                                  </div>
                                  <h4
                                    className={`mt-0.5 font-display text-sm font-bold leading-snug ${
                                      isDark ? 'text-white' : 'text-zinc-900'
                                    }`}
                                  >
                                    {nominee.companyName}
                                  </h4>
                                  <p className={`mt-0.5 text-[11px] ${subtleText}`}>
                                    {nominee.city}
                                    {nominee.neighborhood ? ` · ${nominee.neighborhood}` : ''}
                                    {nominee.instagram ? ` · ${nominee.instagram}` : ''}
                                  </p>
                                </div>
                              </div>

                              <p className={`mt-3 text-xs leading-relaxed line-clamp-3 ${mutedText}`}>
                                {nominee.description}
                              </p>
                            </div>

                            <div className="mt-4 pt-3 border-t border-current/10 flex items-center justify-between gap-2">
                              <span className={`text-[11px] ${subtleText}`}>
                                {votedForThis
                                  ? 'Seu voto confirmado'
                                  : lockedByCategoryVote
                                    ? 'Categoria já votada'
                                    : 'Validação via WhatsApp'}
                              </span>

                              <button
                                type="button"
                                disabled={!awardConfig.votingOpen || lockedByCategoryVote}
                                onClick={() => openVotingModal(nominee)}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                  votedForThis
                                    ? 'bg-emerald-600 text-white cursor-default'
                                    : !awardConfig.votingOpen || lockedByCategoryVote
                                      ? isDark
                                        ? 'bg-white/10 text-zinc-400 cursor-not-allowed'
                                        : 'bg-zinc-200 text-zinc-500 cursor-not-allowed'
                                      : 'bg-[#fa6607] text-white hover:bg-[#e55a00] cursor-pointer'
                                }`}
                              >
                                {votedForThis ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Votado
                                  </>
                                ) : lockedByCategoryVote ? (
                                  <>
                                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                    Voto Encerrado Aqui
                                  </>
                                ) : (
                                  <>
                                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                                    Votar nesta Empresa
                                  </>
                                )}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: CADASTRAR MINHA EMPRESA ================= */}
        {activeTab === 'cadastro' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className={`lg:col-span-8 rounded-xl border p-5 sm:p-6 space-y-5 ${cardBg}`}>
              <div className="border-b pb-4 border-current/10">
                <h3
                  className={`font-display text-lg font-bold ${
                    isDark ? 'text-white' : 'text-zinc-900'
                  }`}
                >
                  Cadastro Oficial de Empresa Concorrente ({awardConfig.editionYear})
                </h3>
                <p className={`mt-1 text-xs ${mutedText}`}>
                  Inscreva sua marca na categoria correspondente para participar nos portais FortMídia e FortNews. Prazo de inscrições: {formatDateBR(awardConfig.registrationDeadline)}.
                </p>
              </div>

              {!awardConfig.registrationOpen ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm text-amber-500">
                  As novas inscrições de empresas para esta edição estão temporariamente encerradas pela Diretoria.
                </div>
              ) : (
                <form onSubmit={handleSubmitRegistration} className="space-y-4">
                  {/* Honeypot anti-bot invisível */}
                  <div className="hidden" aria-hidden="true">
                    <label>
                      Website
                      <input
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={regHoneypot}
                        onChange={(e) => setRegHoneypot(e.target.value)}
                      />
                    </label>
                  </div>

                  {regError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-400"
                    >
                      {regError}
                    </div>
                  )}

                  {regSuccess && (
                    <div
                      role="status"
                      className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2.5"
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-500">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Inscrição registrada para {regSuccess.companyName}!
                        </span>
                      </div>
                      <p className={`text-xs ${isDark ? 'text-emerald-100' : 'text-emerald-900'}`}>
                        {regSuccess.status === 'Aprovada'
                          ? 'Sua empresa já foi publicada automaticamente na categoria escolhida e está pronta para receber votos.'
                          : 'Sua inscrição foi enviada para validação da Diretoria FortMídia/FortNews e aparecerá na lista de votação assim que aprovada.'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(regSuccess.categoryId);
                            setActiveTab('votacao');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
                        >
                          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Ver Categoria e Placar ao Vivo
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadPdfInvite({
                              companyName: regSuccess.companyName,
                              responsibleName: regSuccess.responsibleName,
                              categoryName:
                                activeCategories.find((c) => c.id === regSuccess.categoryId)?.name ||
                                '',
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/10 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Baixar Carta Convite PDF Personalizada
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Categoria de Premiação *
                      </label>
                      <select
                        required
                        value={regCategoryId}
                        onChange={(e) => setRegCategoryId(e.target.value)}
                        className={inputClass}
                      >
                        {activeCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Nome Fantasia da Empresa / Marca *
                      </label>
                      <input
                        type="text"
                        required
                        value={regCompany}
                        onChange={(e) => setRegCompany(e.target.value)}
                        placeholder="Ex: OdontoPrime Sorriso CIMBAJU"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">Cidade *</label>
                      <select
                        value={regCity}
                        onChange={(e) => setRegCity(e.target.value as CimbajuCity)}
                        className={inputClass}
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">Bairro</label>
                      <input
                        type="text"
                        value={regNeighborhood}
                        onChange={(e) => setRegNeighborhood(e.target.value)}
                        placeholder="Ex: Centro"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        CNPJ (Opcional)
                      </label>
                      <input
                        type="text"
                        value={regCnpj}
                        onChange={(e) => setRegCnpj(e.target.value)}
                        placeholder="00.000.000/0001-00"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Responsável pela Inscrição *
                      </label>
                      <input
                        type="text"
                        required
                        value={regResponsible}
                        onChange={(e) => setRegResponsible(e.target.value)}
                        placeholder="Nome do proprietário ou gestor"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        WhatsApp Comercial (com DDD) *
                      </label>
                      <input
                        type="tel"
                        required
                        value={regWhatsapp}
                        onChange={(e) => setRegWhatsapp(formatWhatsAppInput(e.target.value))}
                        placeholder="(11) 99999-0000"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        E-mail Corporativo
                      </label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="contato@suaempresa.com.br"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">Instagram</label>
                      <input
                        type="text"
                        value={regInstagram}
                        onChange={(e) => setRegInstagram(e.target.value)}
                        placeholder="@suaempresa"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Apresentação e Diferenciais da Empresa *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={regDescription}
                      onChange={(e) => setRegDescription(e.target.value)}
                      placeholder="Conte brevemente por que sua empresa merece o Troféu Melhores do Ano..."
                      className={inputClass}
                    />
                  </div>

                  {/* Logo Upload */}
                  <div className={`rounded-lg border p-3.5 ${innerCardBg}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="text-xs font-semibold">
                          Logomarca Oficial da Empresa (PNG/JPG)
                        </div>
                        <p className={`text-[11px] ${mutedText}`}>
                          Exibida nos cards de votação do FortMídia e Jornal FortNews.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/50 bg-[#fa6607]/10 px-3 py-2 text-xs font-semibold text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer whitespace-nowrap shrink-0">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {regUploadingLogo ? 'Processando...' : 'Enviar Logomarca'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoFileChange}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {regLogoUrl && (
                      <div className="mt-3 flex items-center gap-3">
                        <MediaFrame
                          src={regLogoUrl}
                          alt="Prévia da logomarca"
                          className="h-14 w-14 rounded-lg border border-zinc-300 bg-white object-contain p-1"
                        />
                        <button
                          type="button"
                          onClick={() => setRegLogoUrl('')}
                          className="text-xs text-red-500 hover:underline cursor-pointer"
                        >
                          Remover logomarca
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={regBusy}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      {regBusy ? 'Registrando Inscrição...' : 'Confirmar Inscrição da Empresa'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Side Info Box */}
            <aside className={`lg:col-span-4 rounded-xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Vantagens de Participar</span>
              </div>
              <ul className={`space-y-2.5 text-xs leading-relaxed ${mutedText}`}>
                <li>
                  <strong className={isDark ? 'text-white' : 'text-zinc-900'}>
                    • Vitrine Dupla CIMBAJU:
                  </strong>{' '}
                  Exposição simultânea nos portais oficiais FortMídia e Jornal FortNews.
                </li>
                <li>
                  <strong className={isDark ? 'text-white' : 'text-zinc-900'}>
                    • Votação Anti-Fraude:
                  </strong>{' '}
                  Cada cliente valida o voto via WhatsApp e trava por dispositivo — resultado
                  transparente e auditado.
                </li>
                <li>
                  <strong className={isDark ? 'text-white' : 'text-zinc-900'}>
                    • Carta Convite em PDF:
                  </strong>{' '}
                  Gere o convite timbrado para divulgar entre sócios, clientes e associações comerciais.
                </li>
              </ul>

              <div className={`rounded-lg border p-3.5 space-y-2.5 ${innerCardBg}`}>
                <div className="text-xs font-bold">Encaminhar Convite para Outra Empresa</div>
                <a
                  href={buildAwardsWhatsAppHref(
                    buildAwardsCompanyInviteMessage(
                      portalUrls.activeRegistrationUrl,
                      awardConfig.title
                    )
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Enviar Convite via WhatsApp
                </a>
                <button
                  type="button"
                  disabled={pdfGenerating}
                  onClick={() => void handleDownloadPdfInvite()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Baixar Carta Convite em PDF
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* ================= TAB 3: REGULAMENTO & CARTA CONVITE PDF ================= */}
        {activeTab === 'regulamento' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className={`lg:col-span-7 rounded-xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#fa6607]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Regulamento &amp; Segurança Anti-Duplicidade</span>
              </div>
              <h3
                className={`font-display text-lg font-bold ${
                  isDark ? 'text-white' : 'text-zinc-900'
                }`}
              >
                Transparência Total na Votação Popular
              </h3>
              <p className={`text-sm leading-relaxed ${mutedText}`}>{awardConfig.rulesSummary}</p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2">
                <div className={`rounded-lg border p-3.5 ${innerCardBg}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#fa6607]">
                    Trava por WhatsApp
                  </div>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Cada número de WhatsApp válido (DDD + dígitos) recebe um código de 6 dígitos e só pode confirmar 1 voto por categoria.
                  </p>
                </div>
                <div className={`rounded-lg border p-3.5 ${innerCardBg}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    Trava por Dispositivo &amp; Banco
                  </div>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Chave única composta (categoria + hash do WhatsApp e dispositivo) impede votos repetidos mesmo em tentativas simultâneas.
                  </p>
                </div>
                <div className={`rounded-lg border p-3.5 ${innerCardBg}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                    Calendário Oficial
                  </div>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Inscrições até {formatDateBR(awardConfig.registrationDeadline)} · Votação até{' '}
                    {formatDateBR(awardConfig.votingDeadline)} · Cerimônia em{' '}
                    {formatDateBR(awardConfig.ceremonyDate)}.
                  </p>
                </div>
                <div className={`rounded-lg border p-3.5 ${innerCardBg}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-sky-500">
                    Compartilhamento Oficial
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a
                      href={buildAwardsWhatsAppHref(
                        buildAwardsVoterInviteMessage(portalUrls.activeVotingUrl, awardConfig.title)
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <MessageSquare className="h-3 w-3" aria-hidden="true" />
                      Divulgar Votação
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className={`lg:col-span-5 rounded-xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Carta Convite Oficial em PDF</span>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                Personalize opcionalmente com os dados de uma empresa específica para baixar a Carta Convite timbrada em PDF (A4) com todas as categorias e link de cadastro.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Nome da Empresa Convidada (Opcional)
                  </label>
                  <input
                    type="text"
                    value={pdfCompany}
                    onChange={(e) => setPdfCompany(e.target.value)}
                    placeholder="Ex: Supermercado Central Juquery"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Nome do Responsável (Opcional)
                  </label>
                  <input
                    type="text"
                    value={pdfResponsible}
                    onChange={(e) => setPdfResponsible(e.target.value)}
                    placeholder="Ex: Diretoria / Carlos Eduardo"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Categoria Sugerida (Opcional)
                  </label>
                  <select
                    value={pdfCategory}
                    onChange={(e) => setPdfCategory(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Todas as Categorias / Geral</option>
                    {activeCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Observação Especial (Opcional)
                  </label>
                  <input
                    type="text"
                    value={pdfCustomNote}
                    onChange={(e) => setPdfCustomNote(e.target.value)}
                    placeholder="Mensagem adicional da equipe FortMídia"
                    className={inputClass}
                  />
                </div>

                <button
                  type="button"
                  disabled={pdfGenerating}
                  onClick={() => void handleDownloadPdfInvite()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {pdfGenerating ? 'Gerando PDF...' : 'Gerar & Baixar Carta Convite (PDF)'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================= MODAL DE VALIDAÇÃO ANTI-DUPLICIDADE WHATSAPP ================= */}
      {votingNominee && currentCategory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="awards-vote-modal-title"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl space-y-5 ${
              isDark
                ? 'border-white/15 bg-[#111115] text-zinc-100'
                : 'border-zinc-200 bg-white text-zinc-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3 border-b pb-3.5 border-current/10">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#fa6607]">
                  Votação Auditada · {currentCategory.name}
                </div>
                <h3 id="awards-vote-modal-title" className="mt-1 font-display text-lg font-bold">
                  Votar em {votingNominee.companyName}
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  {votingNominee.city} · Apenas 1 voto por WhatsApp e dispositivo nesta categoria
                </p>
              </div>
              <button
                type="button"
                onClick={closeVotingModal}
                aria-label="Fechar janela de votação"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                  isDark
                    ? 'border-white/15 text-zinc-300 hover:bg-white/10'
                    : 'border-zinc-300 text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {voteError && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400"
              >
                {voteError}
              </div>
            )}

            {voteStep === 'identify' && (
              <form onSubmit={handleRequestCode} className="space-y-3.5">
                <div className="hidden" aria-hidden="true">
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={voteHoneypot}
                    onChange={(e) => setVoteHoneypot(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Seu Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={voterName}
                    onChange={(e) => setVoterName(e.target.value)}
                    placeholder="Nome completo do eleitor"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Seu WhatsApp (com DDD) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={voterWhatsapp}
                      onChange={(e) => setVoterWhatsapp(formatWhatsAppInput(e.target.value))}
                      placeholder="(11) 99999-0000"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Cidade</label>
                    <select
                      value={voterCity}
                      onChange={(e) => setVoterCity(e.target.value as CimbajuCity)}
                      className={inputClass}
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    E-mail {awardConfig.requireEmailVerification ? '*' : '(Opcional)'}
                  </label>
                  <input
                    type="email"
                    required={awardConfig.requireEmailVerification}
                    value={voterEmail}
                    onChange={(e) => setVoterEmail(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className={inputClass}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeVotingModal}
                    className={`rounded-lg border px-4 py-2 text-xs font-medium cursor-pointer ${
                      isDark ? 'border-white/15 text-zinc-300' : 'border-zinc-300 text-zinc-700'
                    }`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={voteBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {voteBusy ? 'Validando...' : 'Gerar Código WhatsApp'}
                  </button>
                </div>
              </form>
            )}

            {voteStep === 'verify' && challengeData && (
              <form onSubmit={handleConfirmVote} className="space-y-4">
                <div className={`rounded-xl border p-4 space-y-2 ${innerCardBg}`}>
                  <div className="text-xs font-semibold">
                    Validação para WhatsApp{' '}
                    <span className="font-mono text-[#fa6607]">
                      {challengeData.whatsappMasked}
                    </span>
                  </div>
                  {challengeData.deliveryMode === 'whatsapp_webhook' ? (
                    <p className={`text-xs ${mutedText}`}>
                      Enviamos um código numérico de 6 dígitos para o seu WhatsApp. Digite-o abaixo
                      para confirmar seu voto em definitivo.
                    </p>
                  ) : (
                    <>
                      <p className={`text-xs ${mutedText}`}>
                        Código de validação única emitido para este voto (válido por 10 minutos):
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2.5">
                        <span className="font-mono text-xl font-bold tracking-[0.25em] text-[#D4AF37] tabular-nums">
                          {challengeData.verificationCode}
                        </span>
                        <a
                          href={interactiveConfirmHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          Registrar no WhatsApp
                        </a>
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Digite o Código de 6 Dígitos *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className={`${inputClass} text-center font-mono text-lg tracking-[0.35em]`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVoteStep('identify');
                      setVoteError(null);
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      isDark ? 'border-white/15 text-zinc-300' : 'border-zinc-300 text-zinc-700'
                    }`}
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={voteBusy || otpCode.length !== 6}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {voteBusy ? 'Confirmando Voto...' : 'Confirmar Voto Auditado'}
                  </button>
                </div>
              </form>
            )}

            {voteStep === 'receipt' && confirmedReceipt && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="font-display text-lg font-bold text-emerald-500">
                    Voto Confirmado no Placar ao Vivo!
                  </h4>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    Obrigado por participar do {awardConfig.title}. Seu voto em{' '}
                    <strong>{confirmedReceipt.nomineeName}</strong> já foi somado no gráfico em
                    tempo real.
                  </p>
                </div>

                <div className={`rounded-xl border p-3.5 text-left text-xs space-y-1 ${innerCardBg}`}>
                  <div>
                    <span className={subtleText}>Protocolo de Auditoria:</span>{' '}
                    <span className="font-mono font-bold">{confirmedReceipt.voteId}</span>
                  </div>
                  <div>
                    <span className={subtleText}>WhatsApp Validado:</span>{' '}
                    <span className="font-mono">{confirmedReceipt.whatsappMasked}</span>
                  </div>
                  <div>
                    <span className={subtleText}>Data/Hora:</span> {confirmedReceipt.votedAt}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeVotingModal}
                  className="w-full rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  Acompanhar Gráfico em Tempo Real
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
