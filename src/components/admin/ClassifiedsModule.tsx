import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Flag,
  Globe,
  Home,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { CLASSIFIED_CATEGORIES, NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import {
  CimbajuCity,
  ClassifiedCategory,
  ClassifiedListing,
  ClassifiedModerationStatus,
  ClassifiedNegotiationType,
  ClassifiedPropertyType,
  ClassifiedRiskLevel,
  ClassifiedSellerType,
  ClassifiedTrustLevel,
} from '../../types/fortmidia';
import { formatBrazilianPhone, formatCurrencyBrl } from '../../utils/classifiedSafety';
import { processUploadedPhoto } from '../../utils/imageUpload';
import { MediaFrame } from '../MediaFrame';

interface ClassifiedsModuleProps {
  onOpenFortNewsPortal?: () => void;
}

const PROPERTY_TYPES: ClassifiedPropertyType[] = [
  'Casa',
  'Apartamento',
  'Terreno / Lote',
  'Sala / Galpão Comercial',
  'Chácara / Sítio',
];

export const ClassifiedsModule: React.FC<ClassifiedsModuleProps> = ({
  onOpenFortNewsPortal,
}) => {
  const {
    classifiedListings,
    teamMembers,
    activeAdminUserId,
    addAdminClassified,
    moderateClassified,
    updateClassified,
    deleteClassified,
  } = useFortMidia();

  const activeUser =
    teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0];
  const isSuperAdmin =
    activeUser?.role === 'Super Admin / Diretoria' || activeUser?.hierarchyLevel === 1;
  const canDelete = isSuperAdmin || activeUser?.permissions?.canDelete === true;

  const [viewMode, setViewMode] = useState<'queue' | 'create'>('queue');
  const [statusFilter, setStatusFilter] = useState<'Todos' | ClassifiedModerationStatus>('Todos');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ClassifiedCategory>('Todas');
  const [riskFilter, setRiskFilter] = useState<'Todos' | ClassifiedRiskLevel>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Formulário de cadastro direto pelo CRM (Imobiliárias parceiras / Anunciantes verificados)
  const [formCategory, setFormCategory] = useState<ClassifiedCategory>('Imóveis');
  const [formNegotiation, setFormNegotiation] = useState<ClassifiedNegotiationType>('Venda');
  const [formTitle, setFormTitle] = useState('');
  const [formCity, setFormCity] = useState<CimbajuCity>('Caieiras');
  const [formNeighborhood, setFormNeighborhood] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formPriceLabel, setFormPriceLabel] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formAcceptsTrade, setFormAcceptsTrade] = useState(false);
  const [formTradeInterest, setFormTradeInterest] = useState('');
  const [propType, setPropType] = useState<ClassifiedPropertyType>('Casa');
  const [propTransaction, setPropTransaction] = useState<'Venda' | 'Aluguel' | 'Temporada'>('Venda');
  const [propArea, setPropArea] = useState('');
  const [propBedrooms, setPropBedrooms] = useState('');
  const [propBathrooms, setPropBathrooms] = useState('');
  const [propParking, setPropParking] = useState('');
  const [propCreci, setPropCreci] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerDocument, setSellerDocument] = useState('');
  const [sellerType, setSellerType] = useState<ClassifiedSellerType>('Corretor / Imobiliária');
  const [trustLevel, setTrustLevel] = useState<ClassifiedTrustLevel>('CRECI / Imobiliária Verificada');
  const [featured, setFeatured] = useState(true);
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const kpis = useMemo(() => {
    const published = classifiedListings.filter((c) => c.status === 'Publicado').length;
    const pending = classifiedListings.filter((c) => c.status === 'Aguardando Moderação').length;
    const realEstateFeatured = classifiedListings.filter(
      (c) => c.category === 'Imóveis' && c.status === 'Publicado' && c.featured
    ).length;
    const quarantineOrFlagged = classifiedListings.filter(
      (c) =>
        c.status === 'Quarentena Anti-Golpe' ||
        c.riskLevel === 'Alto Risco' ||
        c.reportCount > 0
    ).length;
    return { published, pending, realEstateFeatured, quarantineOrFlagged };
  }, [classifiedListings]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classifiedListings.filter((item) => {
      if (statusFilter !== 'Todos' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'Todas' && item.category !== categoryFilter) return false;
      if (riskFilter !== 'Todos' && item.riskLevel !== riskFilter) return false;
      if (q) {
        const hay = `${item.code} ${item.title} ${item.city} ${item.neighborhood} ${item.sellerName} ${item.sellerPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classifiedListings, statusFilter, categoryFilter, riskFilter, searchQuery]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoUploading(true);
    setFormError(null);
    try {
      const processed = await processUploadedPhoto(file);
      setFormImageUrl(processed.dataUrl);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Erro ao processar foto do anúncio.'
      );
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleCreateDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formTitle.trim() || !formDescription.trim() || !sellerName.trim() || !sellerPhone.trim()) {
      setFormError('Preencha título, descrição, anunciante e WhatsApp.');
      return;
    }
    const parsedPrice = formPrice.trim()
      ? Number(formPrice.replace(/[^\d,]/g, '').replace(',', '.'))
      : null;

    setSaving(true);
    try {
      const res = await addAdminClassified({
        title: formTitle.trim(),
        category: formCategory,
        negotiationType:
          formCategory === 'Imóveis'
            ? propTransaction === 'Aluguel'
              ? 'Aluguel'
              : 'Venda'
            : formNegotiation,
        price: parsedPrice && Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
        priceLabel:
          formPriceLabel.trim() ||
          (formCategory === 'Imóveis' && propTransaction === 'Aluguel' ? '/mês' : undefined),
        acceptsTrade: formAcceptsTrade,
        tradeInterest: formTradeInterest.trim() || undefined,
        itemCondition: 'Novo',
        city: formCity,
        neighborhood: formNeighborhood.trim() || 'Centro',
        description: formDescription.trim(),
        imageUrl: formImageUrl || undefined,
        realEstate:
          formCategory === 'Imóveis'
            ? {
                propertyType: propType,
                transaction: propTransaction,
                areaM2: propArea ? Number(propArea) : undefined,
                bedrooms: propBedrooms ? Number(propBedrooms) : undefined,
                bathrooms: propBathrooms ? Number(propBathrooms) : undefined,
                parkingSpaces: propParking ? Number(propParking) : undefined,
                acceptsFinancing: true,
                creci: propCreci.trim() || undefined,
              }
            : undefined,
        sellerName: sellerName.trim(),
        sellerPhone: formatBrazilianPhone(sellerPhone),
        sellerDocument: sellerDocument.trim() || undefined,
        sellerType,
        trustLevel,
        featured,
        status: 'Publicado',
      });
      if (!res.ok) {
        setFormError(res.error || 'Erro ao publicar classificado.');
        return;
      }
      flash(`Anúncio "${formTitle.trim()}" publicado com sucesso no Portal FortNews!`);
      setFormTitle('');
      setFormNeighborhood('');
      setFormPrice('');
      setFormPriceLabel('');
      setFormDescription('');
      setFormImageUrl('');
      setPropArea('');
      setPropBedrooms('');
      setPropBathrooms('');
      setPropParking('');
      setPropCreci('');
      setSellerName('');
      setSellerPhone('');
      setSellerDocument('');
      setViewMode('queue');
    } finally {
      setSaving(false);
    }
  };

  const statusTone = (status: ClassifiedModerationStatus) => {
    if (status === 'Publicado') return 'text-emerald-400';
    if (status === 'Aguardando Moderação') return 'text-amber-300';
    if (status === 'Quarentena Anti-Golpe' || status === 'Reprovado') return 'text-red-400';
    return 'text-zinc-400';
  };

  const riskTone = (risk: ClassifiedRiskLevel) => {
    if (risk === 'Alto Risco') return 'border-red-500/40 bg-red-500/10 text-red-300';
    if (risk === 'Atenção') return 'border-amber-500/40 bg-amber-500/10 text-amber-200';
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  };

  const handleToggleFeatured = (item: ClassifiedListing) => {
    updateClassified(item.id, { featured: !item.featured });
    flash(
      !item.featured
        ? `"${item.code}" promovido para Destaque no Portal FortNews!`
        : `"${item.code}" removido do destaque.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Store className="h-5 w-5 text-[#FF6600]" aria-hidden="true" />
            Feira do Rolo &amp; Classificados (Moderação Anti-Golpe)
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Audite documentos (CPF/CNPJ/CRECI), gerencie imóveis em destaque e controle a quarentena anti-golpe integrada ao Portal FortNews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'queue' ? 'create' : 'queue')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6600] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {viewMode === 'queue' ? 'Novo Anúncio / Imóvel Parceiro' : 'Voltar à Fila de Moderação'}
          </button>
          {onOpenFortNewsPortal && (
            <button
              type="button"
              onClick={onOpenFortNewsPortal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#121215] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/5 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-[#FF6600]" aria-hidden="true" />
              Ver no Portal FortNews
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-[11px] text-zinc-400">Publicados no FortNews</div>
          <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
            {kpis.published}
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-[#121215] p-4">
          <div className="text-[11px] text-amber-300">Aguardando Moderação</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-200 tabular-nums">
            {kpis.pending}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-[11px] text-zinc-400">Imóveis em Destaque</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#FF6600] tabular-nums">
            {kpis.realEstateFeatured}
          </div>
        </div>
        <div className="rounded-xl border border-red-500/30 bg-[#121215] p-4">
          <div className="text-[11px] text-red-300">Quarentena / Alertas Anti-Golpe</div>
          <div className="mt-1 font-display text-2xl font-bold text-red-300 tabular-nums">
            {kpis.quarantineOrFlagged}
          </div>
        </div>
      </div>

      {viewMode === 'create' ? (
        <form
          onSubmit={handleCreateDirect}
          className="rounded-xl border border-white/10 bg-[#121215] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Home className="h-4 w-4 text-[#FF6600]" aria-hidden="true" />
              Cadastrar Anúncio Verificado Direto no Portal FortNews
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Categoria *</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as ClassifiedCategory)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {CLASSIFIED_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Negociação</label>
              <select
                value={formNegotiation}
                onChange={(e) => setFormNegotiation(e.target.value as ClassifiedNegotiationType)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                <option value="Venda">Venda</option>
                <option value="Aluguel">Aluguel</option>
                <option value="Troca / Rolo">Troca / Rolo</option>
                <option value="Venda ou Troca">Venda ou Troca</option>
                <option value="Vaga / Serviço">Vaga / Serviço</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Selo de Confiança</label>
              <select
                value={trustLevel}
                onChange={(e) => setTrustLevel(e.target.value as ClassifiedTrustLevel)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                <option value="CRECI / Imobiliária Verificada">CRECI / Imobiliária Verificada</option>
                <option value="Verificado FortNews">Verificado FortNews</option>
                <option value="Moderado">Moderado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Título do Anúncio *</label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Ex.: Casa Térrea 3 Dormitórios com Quintal — Centro de Caieiras"
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Cidade *</label>
              <select
                value={formCity}
                onChange={(e) => setFormCity(e.target.value as CimbajuCity)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {NEWS_TERRITORIES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Bairro *</label>
              <input
                type="text"
                value={formNeighborhood}
                onChange={(e) => setFormNeighborhood(e.target.value)}
                placeholder="Ex.: Jd. Marcelino"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Valor (R$)</label>
              <input
                type="text"
                value={formPrice}
                onChange={(e) => setFormPrice(e.target.value)}
                placeholder="450000"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Sufixo (opcional)</label>
              <input
                type="text"
                value={formPriceLabel}
                onChange={(e) => setFormPriceLabel(e.target.value)}
                placeholder="/mês ou CLT"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          {formCategory === 'Imóveis' && (
            <div className="grid gap-3 sm:grid-cols-6 rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Tipo</label>
                <select
                  value={propType}
                  onChange={(e) => setPropType(e.target.value as ClassifiedPropertyType)}
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white"
                >
                  {PROPERTY_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Finalidade</label>
                <select
                  value={propTransaction}
                  onChange={(e) =>
                    setPropTransaction(e.target.value as 'Venda' | 'Aluguel' | 'Temporada')
                  }
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white"
                >
                  <option value="Venda">Venda</option>
                  <option value="Aluguel">Aluguel</option>
                  <option value="Temporada">Temporada</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Área m²</label>
                <input
                  type="number"
                  value={propArea}
                  onChange={(e) => setPropArea(e.target.value)}
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Dormitórios</label>
                <input
                  type="number"
                  value={propBedrooms}
                  onChange={(e) => setPropBedrooms(e.target.value)}
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Vagas</label>
                <input
                  type="number"
                  value={propParking}
                  onChange={(e) => setPropParking(e.target.value)}
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">CRECI</label>
                <input
                  type="text"
                  value={propCreci}
                  onChange={(e) => setPropCreci(e.target.value)}
                  placeholder="241980-F"
                  className="w-full rounded border border-white/15 bg-[#121215] px-2 py-1.5 text-xs text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Descrição Completa *</label>
            <textarea
              rows={3}
              required
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Anunciante / Imobiliária *</label>
              <input
                type="text"
                required
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Perfil</label>
              <select
                value={sellerType}
                onChange={(e) => setSellerType(e.target.value as ClassifiedSellerType)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                <option value="Corretor / Imobiliária">Corretor / Imobiliária</option>
                <option value="Loja / Empresa">Loja / Empresa</option>
                <option value="Particular">Particular</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">WhatsApp *</label>
              <input
                type="tel"
                required
                value={sellerPhone}
                onChange={(e) => setSellerPhone(e.target.value)}
                placeholder="(11) 95779-2424"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">CPF / CNPJ (auditoria)</label>
              <input
                type="text"
                value={sellerDocument}
                onChange={(e) => setSellerDocument(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoSelect}
              />
              <button
                type="button"
                disabled={photoUploading}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 px-3 py-2 text-xs font-semibold text-[#FF6600] hover:bg-[#FF6600]/20 cursor-pointer"
              >
                {photoUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {photoUploading ? 'Processando...' : 'Subir Foto'}
              </button>
              {formImageUrl && (
                <img
                  src={formImageUrl}
                  alt="Prévia"
                  className="h-10 w-14 rounded object-cover border border-white/15"
                />
              )}
              <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="h-4 w-4 accent-[#FF6600]"
                />
                Destacar na capa do FortNews
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAcceptsTrade}
                  onChange={(e) => setFormAcceptsTrade(e.target.checked)}
                  className="h-4 w-4 accent-[#FF6600]"
                />
                Aceita troca / rolo
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || photoUploading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FF6600] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Publicar no Portal FortNews
            </button>
          </div>

          {formAcceptsTrade && (
            <input
              type="text"
              value={formTradeInterest}
              onChange={(e) => setFormTradeInterest(e.target.value)}
              placeholder="Interesse na troca / rolo..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          )}

          {formError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {formError}
            </div>
          )}
        </form>
      ) : (
        /* FILA DE MODERAÇÃO ANTI-GOLPE & CATÁLOGO */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between rounded-xl border border-white/10 bg-[#121215] p-4">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por código CL-, título, anunciante ou bairro..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-8 pr-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filtrar por status de moderação"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'Todos' | ClassifiedModerationStatus)
                }
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white"
              >
                <option value="Todos">Todos Status</option>
                <option value="Aguardando Moderação">Aguardando Moderação</option>
                <option value="Publicado">Publicado</option>
                <option value="Quarentena Anti-Golpe">Quarentena Anti-Golpe</option>
                <option value="Reprovado">Reprovado</option>
                <option value="Vendido / Encerrado">Vendido / Encerrado</option>
              </select>

              <select
                aria-label="Filtrar por categoria"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'Todas' | ClassifiedCategory)
                }
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white"
              >
                <option value="Todas">Todas Categorias</option>
                {CLASSIFIED_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por nível de risco"
                value={riskFilter}
                onChange={(e) =>
                  setRiskFilter(e.target.value as 'Todos' | ClassifiedRiskLevel)
                }
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white"
              >
                <option value="Todos">Todos Riscos</option>
                <option value="Alto Risco">Alto Risco</option>
                <option value="Atenção">Atenção</option>
                <option value="Baixo">Risco Baixo</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {filteredListings.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#121215] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col gap-4 md:flex-row">
                  {item.imageUrl && (
                    <div className="h-28 w-full md:w-40 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-black">
                      <MediaFrame
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#FF6600]">{item.code}</span>
                        <span className="text-zinc-500">·</span>
                        <span className="font-semibold text-white">{item.category}</span>
                        <span className="text-zinc-500">·</span>
                        <span className={`font-semibold ${statusTone(item.status)}`}>
                          {item.status}
                        </span>
                        {item.featured && (
                          <>
                            <span className="text-zinc-500">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#D4AF37]">
                              <Star className="h-3 w-3 fill-[#D4AF37]" />
                              Destaque
                            </span>
                          </>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${riskTone(
                          item.riskLevel
                        )}`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Risco: {item.riskLevel}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-white leading-snug">
                      {item.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 tabular-nums">
                      <span className="font-semibold text-white">
                        {formatCurrencyBrl(item.price)}
                        {item.priceLabel || ''}
                      </span>
                      <span>
                        {item.neighborhood ? `${item.neighborhood}, ` : ''}
                        {item.city}
                      </span>
                      <span>Anunciante: {item.sellerName} ({item.sellerType})</span>
                      <span>WhatsApp: {item.sellerPhone}</span>
                      <span>
                        Doc:{' '}
                        <strong className={item.sellerDocumentValid ? 'text-emerald-300' : 'text-red-300'}>
                          {item.sellerDocument || item.sellerDocumentMasked || 'Não informado'}
                        </strong>
                      </span>
                      {item.realEstate?.creci && (
                        <span className="text-emerald-300 font-medium">{item.realEstate.creci}</span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-400 line-clamp-2">{item.description}</p>

                    {item.riskFlags.length > 0 && (
                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                          Alertas do Motor Anti-Golpe:
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5">
                          {item.riskFlags.map((flag, i) => (
                            <li key={i}>{flag}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.reportCount > 0 && (
                      <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-200 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Flag className="h-3.5 w-3.5 text-red-400" />
                          {item.reportCount} denúncia(s) recebida(s) da comunidade:
                        </div>
                        {item.reports && item.reports.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5">
                            {item.reports.map((rep) => (
                              <li key={rep.id}>
                                <strong>{rep.reason}</strong>
                                {rep.details ? ` — ${rep.details}` : ''} ({rep.createdAt})
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Barra de Ações do Moderador */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span>Selo: <strong className="text-zinc-200">{item.trustLevel}</strong></span>
                    {item.moderatedBy && <span>· Moderado por {item.moderatedBy}</span>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status !== 'Publicado' && (
                      <button
                        type="button"
                        onClick={() => {
                          moderateClassified(item.id, 'Publicado', {
                            trustLevel:
                              item.category === 'Imóveis' && item.realEstate?.creci
                                ? 'CRECI / Imobiliária Verificada'
                                : 'Verificado FortNews',
                            resetReports: item.status === 'Quarentena Anti-Golpe',
                          });
                          flash(`Anúncio ${item.code} aprovado e publicado no Portal FortNews!`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        Aprovar &amp; Publicar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(item)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                        item.featured
                          ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#D4AF37]'
                          : 'border-white/15 text-zinc-300 hover:bg-white/5'
                      }`}
                    >
                      <Star className="h-3 w-3" />
                      {item.featured ? 'Remover Destaque' : 'Destacar'}
                    </button>

                    {item.status !== 'Quarentena Anti-Golpe' && (
                      <button
                        type="button"
                        onClick={() => {
                          moderateClassified(item.id, 'Quarentena Anti-Golpe');
                          flash(`Anúncio ${item.code} movido para Quarentena Anti-Golpe.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        Quarentena
                      </button>
                    )}

                    {item.status !== 'Reprovado' && (
                      <button
                        type="button"
                        onClick={() => {
                          moderateClassified(item.id, 'Reprovado');
                          flash(`Anúncio ${item.code} reprovado e retirado do portal.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                      >
                        <XCircle className="h-3 w-3" />
                        Reprovar
                      </button>
                    )}

                    {item.status === 'Publicado' && (
                      <button
                        type="button"
                        onClick={() => {
                          moderateClassified(item.id, 'Vendido / Encerrado');
                          flash(`Anúncio ${item.code} marcado como Vendido / Encerrado.`);
                        }}
                        className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/5 cursor-pointer"
                      >
                        Marcar Vendido
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          deleteClassified(item.id);
                          flash(`Anúncio ${item.code} excluído.`);
                        }}
                        aria-label={`Excluir anúncio ${item.code}`}
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:border-red-500/40 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {filteredListings.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-[#121215] p-10 text-center text-xs text-zinc-400">
                Nenhum anúncio encontrado com os filtros atuais.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
