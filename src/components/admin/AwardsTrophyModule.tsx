import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Trophy,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import { AwardCategory, AwardNominee, AwardNomineeStatus, CimbajuCity } from '../../types/fortmidia';
import {
  buildAwardsCompanyInviteMessage,
  buildAwardsVoterInviteMessage,
  buildAwardsWhatsAppHref,
  copyTextToClipboard,
  formatWhatsAppInput,
  getAwardsPortalUrls,
} from '../../utils/awardsShare';
import { processUploadedLogo } from '../../utils/imageUpload';
import { downloadAwardsInvitationPdf } from '../../utils/pdfGenerator';
import { MediaFrame } from '../MediaFrame';

interface AwardsTrophyModuleProps {
  isSuperAdmin: boolean;
}

const CITIES: CimbajuCity[] = [
  'Franco da Rocha',
  'Caieiras',
  'Francisco Morato',
  'Cajamar',
  'Mairiporã',
  'Regional CIMBAJU',
];

export const AwardsTrophyModule: React.FC<AwardsTrophyModuleProps> = ({ isSuperAdmin }) => {
  const {
    awardConfig,
    awardCategories,
    awardNominees,
    awardVotes,
    siteSettings,
    newsPortalSettings,
    apiSyncLoading,
    refreshFromMysql,
    updateAwardConfig,
    addAwardCategory,
    updateAwardCategory,
    deleteAwardCategory,
    registerAwardNominee,
    updateAwardNominee,
    moderateAwardNominee,
    deleteAwardNominee,
    deleteAwardVote,
  } = useFortMidia();

  const [subTab, setSubTab] = useState<
    'painel' | 'empresas' | 'categorias' | 'auditoria' | 'convite'
  >('painel');

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const flash = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 3800);
  };

  const sortedCategories = useMemo(
    () => [...awardCategories].sort((a, b) => a.displayOrder - b.displayOrder),
    [awardCategories]
  );

  // Live Chart state
  const [chartCategoryId, setChartCategoryId] = useState<string>(
    () => sortedCategories[0]?.id || ''
  );

  // Companies Filter & CRUD Modal state
  const [companyStatusFilter, setCompanyStatusFilter] = useState<'Todas' | AwardNomineeStatus>('Todas');
  const [companyCatFilter, setCompanyCatFilter] = useState<string>('Todas');
  const [companySearch, setCompanySearch] = useState('');
  const [nomineeModalOpen, setNomineeModalOpen] = useState(false);
  const [editingNominee, setEditingNominee] = useState<AwardNominee | null>(null);
  const [nomFormCat, setNomFormCat] = useState<string>(sortedCategories[0]?.id || '');
  const [nomFormCompany, setNomFormCompany] = useState('');
  const [nomFormCity, setNomFormCity] = useState<CimbajuCity>('Franco da Rocha');
  const [nomFormNeighborhood, setNomFormNeighborhood] = useState('');
  const [nomFormResponsible, setNomFormResponsible] = useState('');
  const [nomFormWhatsapp, setNomFormWhatsapp] = useState('');
  const [nomFormEmail, setNomFormEmail] = useState('');
  const [nomFormInstagram, setNomFormInstagram] = useState('');
  const [nomFormCnpj, setNomFormCnpj] = useState('');
  const [nomFormDescription, setNomFormDescription] = useState('');
  const [nomFormLogoUrl, setNomFormLogoUrl] = useState('');
  const [nomFormStatus, setNomFormStatus] = useState<AwardNomineeStatus>('Aprovada');
  const [nomFormBusy, setNomFormBusy] = useState(false);
  const [confirmDeleteNomId, setConfirmDeleteNomId] = useState<string | null>(null);

  // Edition Config Draft
  const [cfgDraft, setCfgDraft] = useState(awardConfig);
  const [cfgSaving, setCfgSaving] = useState(false);

  // Category creation / edit
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [editingCat, setEditingCat] = useState<AwardCategory | null>(null);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);

  // Vote audit filters & inline confirmation
  const [voteCatFilter, setVoteCatFilter] = useState<string>('Todas');
  const [voteSearch, setVoteSearch] = useState('');
  const [confirmRevokeVoteId, setConfirmRevokeVoteId] = useState<string | null>(null);

  // PDF Carta Convite Draft
  const [pdfCompany, setPdfCompany] = useState('');
  const [pdfResponsible, setPdfResponsible] = useState('');
  const [pdfCategory, setPdfCategory] = useState('');
  const [pdfNote, setPdfNote] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  const portalUrls = useMemo(
    () => getAwardsPortalUrls(siteSettings.siteDomain, newsPortalSettings.domain),
    [siteSettings.siteDomain, newsPortalSettings.domain]
  );

  // KPI Metrics
  const approvedCount = useMemo(
    () => awardNominees.filter((n) => n.status === 'Aprovada').length,
    [awardNominees]
  );
  const pendingCount = useMemo(
    () => awardNominees.filter((n) => n.status === 'Pendente').length,
    [awardNominees]
  );
  const totalVotes = useMemo(
    () => awardNominees.reduce((sum, n) => sum + (n.votesCount || 0), 0),
    [awardNominees]
  );

  // Live Chart data for selected category
  const activeChartCategory =
    sortedCategories.find((c) => c.id === chartCategoryId) ?? sortedCategories[0];
  const chartNominees = useMemo(() => {
    if (!activeChartCategory) return [];
    return awardNominees
      .filter((n) => n.categoryId === activeChartCategory.id && n.status === 'Aprovada')
      .sort((a, b) => (b.votesCount || 0) - (a.votesCount || 0));
  }, [awardNominees, activeChartCategory]);
  const chartCategoryTotalVotes = useMemo(
    () => chartNominees.reduce((sum, n) => sum + (n.votesCount || 0), 0),
    [chartNominees]
  );

  const categoryLeadersSummary = useMemo(
    () =>
      sortedCategories
        .filter((c) => c.active)
        .map((cat) => {
          const contenders = awardNominees
            .filter((n) => n.categoryId === cat.id && n.status === 'Aprovada')
            .sort((a, b) => (b.votesCount || 0) - (a.votesCount || 0));
          const catVotes = contenders.reduce((s, n) => s + (n.votesCount || 0), 0);
          const leader = contenders[0];
          return {
            category: cat,
            contendersCount: contenders.length,
            totalVotes: catVotes,
            leader,
          };
        }),
    [sortedCategories, awardNominees]
  );

  const filteredNominees = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    return awardNominees.filter((n) => {
      if (companyStatusFilter !== 'Todas' && n.status !== companyStatusFilter) return false;
      if (companyCatFilter !== 'Todas' && n.categoryId !== companyCatFilter) return false;
      if (
        q &&
        !n.companyName.toLowerCase().includes(q) &&
        !n.responsibleName.toLowerCase().includes(q) &&
        !n.city.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [awardNominees, companyStatusFilter, companyCatFilter, companySearch]);

  const filteredVotes = useMemo(() => {
    const q = voteSearch.trim().toLowerCase();
    return awardVotes.filter((v) => {
      if (voteCatFilter !== 'Todas' && v.categoryId !== voteCatFilter) return false;
      if (q) {
        const nomName =
          awardNominees.find((n) => n.id === v.nomineeId)?.companyName.toLowerCase() || '';
        const match =
          v.voterName.toLowerCase().includes(q) ||
          v.whatsappMasked.toLowerCase().includes(q) ||
          (isSuperAdmin && (v.whatsappNormalized || '').includes(q.replace(/\D/g, ''))) ||
          v.deviceFingerprint.toLowerCase().includes(q) ||
          nomName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [awardVotes, voteCatFilter, voteSearch, awardNominees, isSuperAdmin]);

  const openCreateNomineeModal = () => {
    setEditingNominee(null);
    setNomFormCat(sortedCategories[0]?.id || '');
    setNomFormCompany('');
    setNomFormCity('Franco da Rocha');
    setNomFormNeighborhood('');
    setNomFormResponsible('');
    setNomFormWhatsapp('');
    setNomFormEmail('');
    setNomFormInstagram('');
    setNomFormCnpj('');
    setNomFormDescription('');
    setNomFormLogoUrl('');
    setNomFormStatus('Aprovada');
    setNomineeModalOpen(true);
  };

  const openEditNomineeModal = (nom: AwardNominee) => {
    setEditingNominee(nom);
    setNomFormCat(nom.categoryId);
    setNomFormCompany(nom.companyName);
    setNomFormCity(nom.city);
    setNomFormNeighborhood(nom.neighborhood || '');
    setNomFormResponsible(nom.responsibleName);
    setNomFormWhatsapp(nom.whatsapp);
    setNomFormEmail(nom.email || '');
    setNomFormInstagram(nom.instagram || '');
    setNomFormCnpj(nom.cnpj || '');
    setNomFormDescription(nom.description);
    setNomFormLogoUrl(nom.logoUrl || '');
    setNomFormStatus(nom.status);
    setNomineeModalOpen(true);
  };

  const handleNomineeLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await processUploadedLogo(file);
      setNomFormLogoUrl(processed.dataUrl);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erro ao processar imagem.', 'err');
    }
  };

  const handleSaveNomineeModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setNomFormBusy(true);
    try {
      if (editingNominee) {
        const res = await updateAwardNominee(editingNominee.id, {
          categoryId: nomFormCat,
          companyName: nomFormCompany.trim(),
          city: nomFormCity,
          neighborhood: nomFormNeighborhood.trim() || undefined,
          responsibleName: nomFormResponsible.trim(),
          whatsapp: nomFormWhatsapp.trim(),
          email: nomFormEmail.trim() || undefined,
          instagram: nomFormInstagram.trim() || undefined,
          cnpj: nomFormCnpj.trim() || undefined,
          description: nomFormDescription.trim(),
          logoUrl: nomFormLogoUrl.trim() || undefined,
          status: nomFormStatus,
        });
        if (!res.ok) {
          flash(res.error || 'Erro ao atualizar empresa.', 'err');
          return;
        }
        flash(`Empresa "${nomFormCompany}" atualizada.`);
      } else {
        const res = await registerAwardNominee({
          categoryId: nomFormCat,
          companyName: nomFormCompany,
          city: nomFormCity,
          neighborhood: nomFormNeighborhood,
          responsibleName: nomFormResponsible,
          whatsapp: nomFormWhatsapp,
          email: nomFormEmail,
          instagram: nomFormInstagram,
          cnpj: nomFormCnpj,
          description: nomFormDescription || 'Empresa participante da edição oficial.',
          logoUrl: nomFormLogoUrl,
          adminCreate: true,
          status: nomFormStatus,
        });
        if (!res.ok) {
          flash(res.error || 'Erro ao cadastrar empresa.', 'err');
          return;
        }
        flash(`Empresa "${nomFormCompany}" cadastrada com sucesso.`);
      }
      setNomineeModalOpen(false);
    } finally {
      setNomFormBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setCfgSaving(true);
    try {
      const res = await updateAwardConfig(cfgDraft);
      if (!res.ok) {
        flash(res.error || 'Erro ao salvar configuração.', 'err');
        return;
      }
      flash('Configurações da edição Troféu Melhores do Ano salvas.');
    } finally {
      setCfgSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await addAwardCategory({
      name: newCatName,
      slug: '',
      description: newCatDesc,
      active: true,
      displayOrder: sortedCategories.length + 1,
    });
    if (!res.ok) {
      flash(res.error || 'Erro ao criar categoria.', 'err');
      return;
    }
    setNewCatName('');
    setNewCatDesc('');
    flash('Nova categoria adicionada ao prêmio.');
  };

  const handleSaveEditCategory = async () => {
    if (!editingCat) return;
    const res = await updateAwardCategory(editingCat.id, {
      name: editingCat.name.trim(),
      description: editingCat.description?.trim() || undefined,
      displayOrder: editingCat.displayOrder,
      active: editingCat.active,
    });
    if (!res.ok) {
      flash(res.error || 'Erro ao atualizar categoria.', 'err');
      return;
    }
    setEditingCat(null);
    flash('Categoria atualizada.');
  };

  const handleDownloadAdminPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadAwardsInvitationPdf(
        {
          companyName: pdfCompany,
          responsibleName: pdfResponsible,
          categoryName: pdfCategory,
          customNote: pdfNote,
          editionConfig: awardConfig,
          categories: awardCategories,
          registrationUrl: portalUrls.fortmidiaRegistrationUrl,
          votingUrl: portalUrls.fortmidiaVotingUrl,
          senderPhone: '(11) 95779-2424',
          senderEmail: siteSettings.contactEmail || 'comercial@fortmidia.com.br',
        },
        siteSettings
      );
      flash('Carta Convite oficial em PDF gerada.');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
            <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sistema Oficial de Premiação &amp; Votação Auditada</span>
            {isSuperAdmin && (
              <span className="text-emerald-400">· Super Admin Acesso Total</span>
            )}
          </div>
          <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white">
            {awardConfig.title} ({awardConfig.editionYear})
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Gerencie categorias, aprove empresas participantes, acompanhe o gráfico ao vivo, audite votos via WhatsApp e gere a Carta Convite em PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={apiSyncLoading}
            onClick={() => void refreshFromMysql()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#121215] px-3 py-2 text-xs font-medium text-zinc-200 hover:border-[#fa6607]/60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${apiSyncLoading ? 'animate-spin' : ''}`} />
            Atualizar Placar
          </button>
          <button
            type="button"
            onClick={openCreateNomineeModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Nova Empresa
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void handleDownloadAdminPdf()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {pdfBusy ? 'Gerando PDF...' : 'Carta Convite PDF'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            notice.kind === 'err'
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {notice.kind === 'err' ? (
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          ) : (
            <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#111114] p-4">
          <div className="text-[11px] font-medium text-zinc-400">Votos Auditados Totais</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#fa6607] tabular-nums">
            {totalVotes.toLocaleString('pt-BR')}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 tabular-nums">
            {awardVotes.length} logs registrados nesta sessão/banco
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#111114] p-4">
          <div className="text-[11px] font-medium text-zinc-400">Empresas Aprovadas</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {approvedCount}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">Visíveis nos portais FortMídia/FortNews</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#111114] p-4">
          <div className="text-[11px] font-medium text-zinc-400">Pendentes de Moderação</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#D4AF37] tabular-nums">
            {pendingCount}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">Aguardando aprovação da Diretoria</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#111114] p-4">
          <div className="text-[11px] font-medium text-zinc-400">Categorias Oficiais</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {awardCategories.filter((c) => c.active).length}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Status: {awardConfig.votingOpen ? 'Votação Aberta' : 'Encerrada'}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {(
          [
            ['painel', 'Painel & Gráfico ao Vivo', BarChart3],
            ['empresas', `Empresas Inscritas (${awardNominees.length})`, Building2],
            ['categorias', 'Categorias & Edição', Sliders],
            ['auditoria', `Auditoria de Votos (${awardVotes.length})`, ShieldCheck],
            ['convite', 'Carta Convite PDF & Links', FileText],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === id
                ? 'bg-[#fa6607] text-white'
                : 'border border-white/10 bg-[#111114] text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* ================= SUBTAB 1: PAINEL & GRÁFICO AO VIVO ================= */}
      {subTab === 'painel' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#fa6607]">
                  Gráfico de Apuração ao Vivo
                </div>
                <h2 className="font-display text-base font-bold text-white">
                  {activeChartCategory?.name || 'Selecione uma categoria'}
                </h2>
              </div>
              <select
                aria-label="Selecionar categoria para gráfico"
                value={activeChartCategory?.id || ''}
                onChange={(e) => setChartCategoryId(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
              >
                {sortedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {chartNominees.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                Nenhuma empresa aprovada nesta categoria ainda.
              </p>
            ) : (
              <div className="space-y-3.5">
                {chartNominees.map((nom, idx) => {
                  const pct =
                    chartCategoryTotalVotes > 0
                      ? Math.round((nom.votesCount / chartCategoryTotalVotes) * 1000) / 10
                      : 0;
                  return (
                    <div key={nom.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-white">
                          <span className="font-mono text-[#D4AF37] mr-1.5 tabular-nums">
                            #{idx + 1}
                          </span>
                          {nom.companyName}{' '}
                          <span className="text-zinc-500">({nom.city})</span>
                        </span>
                        <span className="font-mono text-xs font-bold text-[#fa6607] tabular-nums shrink-0">
                          {nom.votesCount} ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            idx === 0 && nom.votesCount > 0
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
          </div>

          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                Líderes por Categoria
              </div>
              <h2 className="font-display text-base font-bold text-white">
                Consolidado Geral da Edição
              </h2>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-white/10 pr-1">
              {categoryLeadersSummary.map(({ category, contendersCount, totalVotes: catVotes, leader }) => (
                <div
                  key={category.id}
                  onClick={() => setChartCategoryId(category.id)}
                  className="flex items-center justify-between gap-3 py-2.5 px-2 rounded-lg hover:bg-white/[0.03] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {category.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {leader
                        ? `1º: ${leader.companyName} (${leader.votesCount} votos)`
                        : 'Sem empresas aprovadas ainda'}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                    <div className="font-bold text-[#fa6607]">{catVotes} votos</div>
                    <div className="text-zinc-500">{contendersCount} empresas</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUBTAB 2: EMPRESAS INSCRITAS ================= */}
      {subTab === 'empresas' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-white/10 bg-[#111114] p-4">
            <div className="flex flex-wrap items-center gap-2">
              {(['Todas', 'Pendente', 'Aprovada', 'Rejeitada'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCompanyStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    companyStatusFilter === st
                      ? 'bg-[#fa6607] text-white'
                      : 'bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por categoria"
                value={companyCatFilter}
                onChange={(e) => setCompanyCatFilter(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
              >
                <option value="Todas">Todas as Categorias</option>
                {sortedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="search"
                  value={companySearch}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  placeholder="Buscar empresa..."
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] pl-8 pr-3 py-1.5 text-xs text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredNominees.map((nom) => {
              const catName =
                sortedCategories.find((c) => c.id === nom.categoryId)?.name || nom.categoryId;
              return (
                <div
                  key={nom.id}
                  className="rounded-xl border border-white/10 bg-[#111114] p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    {nom.logoUrl ? (
                      <MediaFrame
                        src={nom.logoUrl}
                        alt={nom.companyName}
                        className="h-12 w-12 shrink-0 rounded-lg border border-white/15 bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0A0A0A] font-display text-sm font-bold text-[#fa6607]">
                        {nom.companyName.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#fa6607]">
                          {catName} ·{' '}
                          <span
                            className={
                              nom.status === 'Aprovada'
                                ? 'text-emerald-400'
                                : nom.status === 'Pendente'
                                  ? 'text-[#D4AF37]'
                                  : 'text-red-400'
                            }
                          >
                            {nom.status}
                          </span>
                        </span>
                        <span className="font-mono text-xs font-bold text-white tabular-nums">
                          {nom.votesCount} votos
                        </span>
                      </div>
                      <h3 className="mt-0.5 font-display text-sm font-bold text-white">
                        {nom.companyName}
                      </h3>
                      <div className="text-[11px] text-zinc-400">
                        {nom.city} · Resp: {nom.responsibleName} · {nom.whatsapp}
                      </div>
                      <p className="mt-2 text-xs text-zinc-400 line-clamp-2">{nom.description}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {nom.status !== 'Aprovada' && (
                        <button
                          type="button"
                          onClick={() => void moderateAwardNominee(nom.id, 'Aprovada')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aprovar
                        </button>
                      )}
                      {nom.status !== 'Rejeitada' && (
                        <button
                          type="button"
                          onClick={() => void moderateAwardNominee(nom.id, 'Rejeitada')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reprovar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditNomineeModal(nom)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                    </div>

                    {isSuperAdmin && (
                      <div className="flex items-center gap-1.5">
                        {confirmDeleteNomId === nom.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void deleteAwardNominee(nom.id).then((r) => {
                                  setConfirmDeleteNomId(null);
                                  flash(
                                    r.ok ? 'Empresa excluída.' : r.error || 'Falha.',
                                    r.ok ? 'ok' : 'err'
                                  );
                                });
                              }}
                              className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNomId(null)}
                              className="rounded border border-white/15 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNomId(nom.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= SUBTAB 3: CATEGORIAS & EDIÇÃO ================= */}
      {subTab === 'categorias' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Edition Config Form */}
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4"
          >
            <div className="border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-bold text-white">
                Configurações da Edição &amp; Segurança
              </h2>
              <p className="text-xs text-zinc-400">
                Controle abertura/encerramento das votações e inscrições simultaneamente nos dois portais.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">Título Oficial</label>
                <input
                  type="text"
                  value={cfgDraft.title}
                  onChange={(e) => setCfgDraft((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Ano Edição</label>
                <input
                  type="number"
                  value={cfgDraft.editionYear}
                  onChange={(e) =>
                    setCfgDraft((p) => ({ ...p, editionYear: Number(e.target.value) || 2026 }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Subtítulo Público</label>
              <textarea
                rows={2}
                value={cfgDraft.subtitle}
                onChange={(e) => setCfgDraft((p) => ({ ...p, subtitle: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Prazo Inscrição</label>
                <input
                  type="date"
                  value={cfgDraft.registrationDeadline}
                  onChange={(e) =>
                    setCfgDraft((p) => ({ ...p, registrationDeadline: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Prazo Votação</label>
                <input
                  type="date"
                  value={cfgDraft.votingDeadline}
                  onChange={(e) => setCfgDraft((p) => ({ ...p, votingDeadline: e.target.value }))}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Data Solenidade</label>
                <input
                  type="date"
                  value={cfgDraft.ceremonyDate}
                  onChange={(e) => setCfgDraft((p) => ({ ...p, ceremonyDate: e.target.value }))}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Local da Cerimônia</label>
              <input
                type="text"
                value={cfgDraft.ceremonyLocation}
                onChange={(e) => setCfgDraft((p) => ({ ...p, ceremonyLocation: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
              {(
                [
                  ['votingOpen', 'Votação Aberta ao Público'],
                  ['registrationOpen', 'Cadastro de Empresas Aberto'],
                  ['autoApproveRegistrations', 'Aprovar Empresas Automaticamente'],
                  ['requireEmailVerification', 'Exigir E-mail além do WhatsApp'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-xs text-zinc-200 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(cfgDraft[key])}
                    onChange={(e) => setCfgDraft((p) => ({ ...p, [key]: e.target.checked }))}
                    className="accent-[#fa6607]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Resumo do Regulamento</label>
              <textarea
                rows={3}
                value={cfgDraft.rulesSummary}
                onChange={(e) => setCfgDraft((p) => ({ ...p, rulesSummary: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              disabled={cfgSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {cfgSaving ? 'Salvando...' : 'Salvar Configurações da Premiação'}
            </button>
          </form>

          {/* Categories Manager */}
          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <div className="border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-bold text-white">
                Categorias Participantes ({sortedCategories.length})
              </h2>
              <p className="text-xs text-zinc-400">
                Adicione novos segmentos empresariais ou ative/desative categorias.
              </p>
            </div>

            <form onSubmit={handleCreateCategory} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nova categoria (ex: Autoescola)"
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Descrição breve (opcional)"
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#fa6607] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            <div className="max-h-96 overflow-y-auto divide-y divide-white/10 pr-1">
              {sortedCategories.map((cat) => {
                const isEditing = editingCat?.id === cat.id;
                return (
                  <div key={cat.id} className="py-2.5 flex items-center justify-between gap-2">
                    {isEditing && editingCat ? (
                      <div className="flex-1 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editingCat.name}
                          onChange={(e) =>
                            setEditingCat({ ...editingCat, name: e.target.value })
                          }
                          className="rounded border border-white/20 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={editingCat.description || ''}
                          onChange={(e) =>
                            setEditingCat({ ...editingCat, description: e.target.value })
                          }
                          className="flex-1 rounded border border-white/20 bg-[#0A0A0A] px-2 py-1 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEditCategory()}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCat(null)}
                          className="rounded border border-white/15 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-semibold text-white">
                            <span className="truncate">{cat.name}</span>
                            <span
                              className={`text-[10px] ${
                                cat.active ? 'text-emerald-400' : 'text-zinc-500'
                              }`}
                            >
                              {cat.active ? 'Ativa' : 'Oculta'}
                            </span>
                          </div>
                          {cat.description && (
                            <p className="text-[11px] text-zinc-500 truncate">{cat.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void updateAwardCategory(cat.id, { active: !cat.active })
                            }
                            className="rounded border border-white/15 px-2 py-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                          >
                            {cat.active ? 'Desativar' : 'Ativar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCat(cat)}
                            aria-label={`Editar categoria ${cat.name}`}
                            className="rounded border border-white/15 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          {isSuperAdmin &&
                            (confirmDeleteCatId === cat.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteAwardCategory(cat.id).then((r) => {
                                    setConfirmDeleteCatId(null);
                                    flash(
                                      r.ok ? 'Categoria removida.' : r.error || 'Erro.',
                                      r.ok ? 'ok' : 'err'
                                    );
                                  });
                                }}
                                className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCatId(cat.id)}
                                aria-label={`Excluir categoria ${cat.name}`}
                                className="rounded border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUBTAB 4: AUDITORIA DE VOTOS ================= */}
      {subTab === 'auditoria' && (
        <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#fa6607]">
                <Lock className="h-3.5 w-3.5" />
                <span>Log Auditado Anti-Duplicidade (WhatsApp + Dispositivo)</span>
              </div>
              <p className="text-xs text-zinc-400">
                {isSuperAdmin
                  ? 'Modo Super Admin: visualização completa de WhatsApp e opção de invalidar voto suspeito.'
                  : 'Modo Auditoria: números de WhatsApp mascarados por LGPD.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={voteCatFilter}
                onChange={(e) => setVoteCatFilter(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
              >
                <option value="Todas">Todas as Categorias</option>
                {sortedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="search"
                value={voteSearch}
                onChange={(e) => setVoteSearch(e.target.value)}
                placeholder="Buscar eleitor, empresa ou WhatsApp..."
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          {filteredVotes.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-400">
              Nenhum voto detalhado registrado no filtro atual.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-400">
                    <th className="py-2 pr-3">Eleitor</th>
                    <th className="py-2 pr-3">WhatsApp</th>
                    <th className="py-2 pr-3">Categoria</th>
                    <th className="py-2 pr-3">Empresa Votada</th>
                    <th className="py-2 pr-3">Dispositivo</th>
                    <th className="py-2 pr-3">Data/Hora</th>
                    {isSuperAdmin && <th className="py-2 text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredVotes.map((v) => {
                    const catName =
                      sortedCategories.find((c) => c.id === v.categoryId)?.name || v.categoryId;
                    const nomName =
                      awardNominees.find((n) => n.id === v.nomineeId)?.companyName || v.nomineeId;
                    return (
                      <tr key={v.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3 text-white font-medium">
                          {v.voterName}
                          {v.city && (
                            <span className="block text-[10px] text-zinc-500">{v.city}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-zinc-300 tabular-nums">
                          {isSuperAdmin && v.whatsappNormalized
                            ? v.whatsappNormalized
                            : v.whatsappMasked}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-300">{catName}</td>
                        <td className="py-2.5 pr-3 font-medium text-[#fa6607]">{nomName}</td>
                        <td className="py-2.5 pr-3 font-mono text-[10px] text-zinc-500">
                          {v.deviceFingerprint.slice(0, 18)}...
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-400 tabular-nums">
                          {v.createdAt}
                        </td>
                        {isSuperAdmin && (
                          <td className="py-2.5 text-right">
                            {confirmRevokeVoteId === v.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void deleteAwardVote(v.id).then((r) => {
                                      setConfirmRevokeVoteId(null);
                                      flash(
                                        r.ok
                                          ? 'Voto invalidado e descontado do placar.'
                                          : r.error || 'Erro.',
                                        r.ok ? 'ok' : 'err'
                                      );
                                    });
                                  }}
                                  className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                                >
                                  Invalidar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevokeVoteId(null)}
                                  className="rounded border border-white/15 px-2 py-1 text-[10px] text-zinc-300 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeVoteId(v.id)}
                                className="rounded border border-red-500/30 px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                Invalidar
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= SUBTAB 5: CARTA CONVITE PDF & LINKS ================= */}
      {subTab === 'convite' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              Gerar Carta Convite Oficial em PDF para Empresas
            </h2>
            <p className="text-xs text-zinc-400">
              Preencha os dados da empresa convidada (ou deixe em branco para convite geral) e gere a Carta Convite A4 timbrada pronta para enviar por WhatsApp ou e-mail.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Nome da Empresa Convidada
                </label>
                <input
                  type="text"
                  value={pdfCompany}
                  onChange={(e) => setPdfCompany(e.target.value)}
                  placeholder="Ex: Clínica Sorriso CIMBAJU"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Responsável</label>
                  <input
                    type="text"
                    value={pdfResponsible}
                    onChange={(e) => setPdfResponsible(e.target.value)}
                    placeholder="Nome do diretor / proprietário"
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Categoria Sugerida
                  </label>
                  <select
                    value={pdfCategory}
                    onChange={(e) => setPdfCategory(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                  >
                    <option value="">Geral / Todas as Categorias</option>
                    {sortedCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Observação Comercial Personalizada
                </label>
                <textarea
                  rows={2}
                  value={pdfNote}
                  onChange={(e) => setPdfNote(e.target.value)}
                  placeholder="Ex: Condição especial de cota patrocinadora para finalistas."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>

              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleDownloadAdminPdf()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {pdfBusy ? 'Gerando PDF...' : 'Baixar Carta Convite em PDF'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              Links Diretos FortMídia &amp; FortNews
            </h2>
            <p className="text-xs text-zinc-400">
              Copie ou encaminhe diretamente pelo WhatsApp o link de votação popular ou o link de inscrição para empresas.
            </p>

            {[
              {
                label: 'Cadastro de Empresas (FortMídia)',
                url: portalUrls.fortmidiaRegistrationUrl,
                waHref: buildAwardsWhatsAppHref(
                  buildAwardsCompanyInviteMessage(
                    portalUrls.fortmidiaRegistrationUrl,
                    awardConfig.title
                  )
                ),
              },
              {
                label: 'Cadastro de Empresas (Jornal FortNews)',
                url: portalUrls.fortnewsRegistrationUrl,
                waHref: buildAwardsWhatsAppHref(
                  buildAwardsCompanyInviteMessage(
                    portalUrls.fortnewsRegistrationUrl,
                    awardConfig.title
                  )
                ),
              },
              {
                label: 'Votação Popular & Gráfico ao Vivo (FortMídia)',
                url: portalUrls.fortmidiaVotingUrl,
                waHref: buildAwardsWhatsAppHref(
                  buildAwardsVoterInviteMessage(portalUrls.fortmidiaVotingUrl, awardConfig.title)
                ),
              },
              {
                label: 'Votação Popular & Gráfico ao Vivo (FortNews)',
                url: portalUrls.fortnewsVotingUrl,
                waHref: buildAwardsWhatsAppHref(
                  buildAwardsVoterInviteMessage(portalUrls.fortnewsVotingUrl, awardConfig.title)
                ),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-2"
              >
                <div className="text-xs font-semibold text-white">{item.label}</div>
                <div className="truncate font-mono text-[11px] text-zinc-400">{item.url}</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(item.url).then((ok) =>
                        flash(ok ? `Link "${item.label}" copiado.` : 'Copie manualmente.')
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 hover:border-[#fa6607] cursor-pointer"
                  >
                    <Copy className="h-3 w-3 text-[#fa6607]" />
                    Copiar Link
                  </button>
                  <a
                    href={item.waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    <MessageSquare className="h-3 w-3" />
                    Encaminhar WhatsApp
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= MODAL CREATE / EDIT NOMINEE ================= */}
      {nomineeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveNomineeModal}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#111115] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-lg font-bold text-white">
                {editingNominee ? 'Editar Empresa Participante' : 'Cadastrar Empresa no Prêmio'}
              </h3>
              <button
                type="button"
                onClick={() => setNomineeModalOpen(false)}
                className="rounded-lg border border-white/15 p-1.5 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Categoria *</label>
                <select
                  required
                  value={nomFormCat}
                  onChange={(e) => setNomFormCat(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                >
                  {sortedCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Status</label>
                <select
                  value={nomFormStatus}
                  onChange={(e) => setNomFormStatus(e.target.value as AwardNomineeStatus)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                >
                  <option value="Aprovada">Aprovada</option>
                  <option value="Pendente">Pendente</option>
                  <option value="Rejeitada">Rejeitada</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Empresa / Marca *</label>
                <input
                  type="text"
                  required
                  value={nomFormCompany}
                  onChange={(e) => setNomFormCompany(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Responsável *</label>
                <input
                  type="text"
                  required
                  value={nomFormResponsible}
                  onChange={(e) => setNomFormResponsible(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Cidade</label>
                <select
                  value={nomFormCity}
                  onChange={(e) => setNomFormCity(e.target.value as CimbajuCity)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Bairro</label>
                <input
                  type="text"
                  value={nomFormNeighborhood}
                  onChange={(e) => setNomFormNeighborhood(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={nomFormWhatsapp}
                  onChange={(e) => setNomFormWhatsapp(formatWhatsAppInput(e.target.value))}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">E-mail</label>
                <input
                  type="email"
                  value={nomFormEmail}
                  onChange={(e) => setNomFormEmail(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Instagram</label>
                <input
                  type="text"
                  value={nomFormInstagram}
                  onChange={(e) => setNomFormInstagram(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">CNPJ</label>
                <input
                  type="text"
                  value={nomFormCnpj}
                  onChange={(e) => setNomFormCnpj(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Descrição</label>
              <textarea
                rows={3}
                value={nomFormDescription}
                onChange={(e) => setNomFormDescription(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0A0A0A] p-3">
              <div className="flex items-center gap-3">
                {nomFormLogoUrl && (
                  <MediaFrame
                    src={nomFormLogoUrl}
                    alt="Logo"
                    className="h-10 w-10 rounded bg-white object-contain p-0.5"
                  />
                )}
                <span className="text-xs text-zinc-300">Logomarca da Empresa</span>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:border-[#fa6607] cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-[#fa6607]" />
                Enviar Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleNomineeLogoUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNomineeModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={nomFormBusy}
                className="rounded-lg bg-[#fa6607] px-5 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
              >
                {nomFormBusy ? 'Salvando...' : 'Salvar Empresa'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
