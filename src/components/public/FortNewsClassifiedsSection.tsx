import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bath,
  BedDouble,
  Building2,
  Car,
  Check,
  CheckCircle2,
  Flag,
  Home,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MessageCircle,
  Plus,
  Repeat2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { CLASSIFIED_CATEGORIES, NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import {
  CimbajuCity,
  ClassifiedCategory,
  ClassifiedListing,
  ClassifiedNegotiationType,
  ClassifiedPropertyType,
  ClassifiedSellerType,
} from '../../types/fortmidia';
import {
  ANTI_SCAM_GOLDEN_RULES,
  analyzeClassifiedSafety,
  CLASSIFIED_REPORT_REASONS,
  formatBrazilianPhone,
  formatCurrencyBrl,
  maskPhonePreview,
  toWhatsAppDigits,
  validateBrazilianDocument,
} from '../../utils/classifiedSafety';
import { processUploadedPhoto } from '../../utils/imageUpload';
import { MediaFrame } from '../MediaFrame';

interface FortNewsClassifiedsSectionProps {
  /** Modo 'full' mostra a central completa de Feira do Rolo & Classificados; modo 'highlight' mostra a vitrine compacta de Imóveis na capa */
  mode?: 'full' | 'highlight';
  initialCategory?: 'Todos' | ClassifiedCategory;
  onOpenFullHub?: (category?: 'Todos' | ClassifiedCategory) => void;
  onBackToNews?: () => void;
}

const PROPERTY_TYPES: ClassifiedPropertyType[] = [
  'Casa',
  'Apartamento',
  'Terreno / Lote',
  'Sala / Galpão Comercial',
  'Chácara / Sítio',
];

const NEGOTIATION_TYPES: ClassifiedNegotiationType[] = [
  'Venda',
  'Aluguel',
  'Troca / Rolo',
  'Venda ou Troca',
  'Vaga / Serviço',
];

export const FortNewsClassifiedsSection: React.FC<FortNewsClassifiedsSectionProps> = ({
  mode = 'full',
  initialCategory = 'Todos',
  onOpenFullHub,
  onBackToNews,
}) => {
  const { classifiedListings, submitPublicClassified, reportClassified } = useFortMidia();

  const publishedListings = useMemo(
    () => classifiedListings.filter((item) => item.status === 'Publicado'),
    [classifiedListings]
  );

  // Filtros do hub completo
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | ClassifiedCategory>(
    initialCategory
  );
  const [realEstateFilter, setRealEstateFilter] = useState<'Todos' | 'Venda' | 'Aluguel' | 'Terreno'>(
    'Todos'
  );
  const [selectedCity, setSelectedCity] = useState<'Todas' | CimbajuCity>('Todas');
  const [onlyTrade, setOnlyTrade] = useState(false);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Modal de detalhes + gate anti-golpe + denúncia
  const [activeListing, setActiveListing] = useState<ClassifiedListing | null>(null);
  const [safetyAcceptedForId, setSafetyAcceptedForId] = useState<string | null>(null);
  const [safetyCheckbox, setSafetyCheckbox] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(CLASSIFIED_REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportResult, setReportResult] = useState<string | null>(null);

  // Modal de envio público (entra em moderação obrigatória)
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccessCode, setSubmitSuccessCode] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Campos do formulário de anúncio
  const [formCategory, setFormCategory] = useState<ClassifiedCategory>('Imóveis');
  const [formNegotiation, setFormNegotiation] = useState<ClassifiedNegotiationType>('Venda');
  const [formTitle, setFormTitle] = useState('');
  const [formCity, setFormCity] = useState<CimbajuCity>('Franco da Rocha');
  const [formNeighborhood, setFormNeighborhood] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCondition, setFormCondition] = useState<'Novo' | 'Seminovo' | 'Usado' | 'Na Planta'>(
    'Seminovo'
  );
  const [formAcceptsTrade, setFormAcceptsTrade] = useState(false);
  const [formTradeInterest, setFormTradeInterest] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  // Imóveis específicos
  const [propType, setPropType] = useState<ClassifiedPropertyType>('Casa');
  const [propTransaction, setPropTransaction] = useState<'Venda' | 'Aluguel' | 'Temporada'>('Venda');
  const [propArea, setPropArea] = useState('');
  const [propBedrooms, setPropBedrooms] = useState('');
  const [propBathrooms, setPropBathrooms] = useState('');
  const [propParking, setPropParking] = useState('');
  const [propCondo, setPropCondo] = useState('');
  const [propFinancing, setPropFinancing] = useState(true);
  const [propCreci, setPropCreci] = useState('');
  // Dados do anunciante (CPF/CNPJ validado e sigiloso)
  const [sellerName, setSellerName] = useState('');
  const [sellerType, setSellerType] = useState<ClassifiedSellerType>('Particular');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerDocument, setSellerDocument] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [websiteHp, setWebsiteHp] = useState(''); // Honeypot anti-bot

  const realEstateListings = useMemo(() => {
    const items = publishedListings.filter((item) => item.category === 'Imóveis');
    return items.filter((item) => {
      if (realEstateFilter === 'Venda') {
        return item.realEstate?.transaction === 'Venda' || item.negotiationType === 'Venda';
      }
      if (realEstateFilter === 'Aluguel') {
        return item.realEstate?.transaction === 'Aluguel' || item.negotiationType === 'Aluguel';
      }
      if (realEstateFilter === 'Terreno') {
        return item.realEstate?.propertyType === 'Terreno / Lote';
      }
      return true;
    });
  }, [publishedListings, realEstateFilter]);

  const featuredRealEstate = useMemo(() => {
    const sorted = [...realEstateListings].sort((a, b) => Number(b.featured) - Number(a.featured));
    return sorted.slice(0, 3);
  }, [realEstateListings]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publishedListings.filter((item) => {
      if (selectedCategory !== 'Todos' && item.category !== selectedCategory) return false;
      if (selectedCity !== 'Todas' && item.city !== selectedCity) return false;
      if (
        onlyTrade &&
        !item.acceptsTrade &&
        item.negotiationType !== 'Troca / Rolo' &&
        item.negotiationType !== 'Venda ou Troca'
      ) {
        return false;
      }
      if (onlyVerified && item.trustLevel === 'Moderado') return false;
      if (q) {
        const hay = `${item.title} ${item.description} ${item.city} ${item.neighborhood} ${item.category} ${item.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publishedListings, selectedCategory, selectedCity, onlyTrade, onlyVerified, searchQuery]);

  const docLiveCheck = useMemo(() => validateBrazilianDocument(sellerDocument), [sellerDocument]);
  const liveSafetyPreview = useMemo(
    () =>
      analyzeClassifiedSafety({
        title: formTitle,
        description: formDescription,
        category: formCategory,
        negotiationType: formNegotiation,
        price: formPrice ? Number(formPrice.replace(/\D/g, '')) : null,
        sellerDocument,
        sellerType,
        sellerPhone,
        realEstate:
          formCategory === 'Imóveis'
            ? {
                propertyType: propType,
                transaction: propTransaction,
                creci: propCreci || undefined,
              }
            : undefined,
      }),
    [
      formTitle,
      formDescription,
      formCategory,
      formNegotiation,
      formPrice,
      sellerDocument,
      sellerType,
      sellerPhone,
      propType,
      propTransaction,
      propCreci,
    ]
  );

  const openListingModal = (item: ClassifiedListing) => {
    setActiveListing(item);
    setSafetyCheckbox(false);
    setReportOpen(false);
    setReportResult(null);
    setReportDetails('');
  };

  const resetSubmitForm = () => {
    setFormTitle('');
    setFormNeighborhood('');
    setFormPrice('');
    setFormAcceptsTrade(false);
    setFormTradeInterest('');
    setFormDescription('');
    setFormImageUrl('');
    setPropArea('');
    setPropBedrooms('');
    setPropBathrooms('');
    setPropParking('');
    setPropCondo('');
    setPropCreci('');
    setSellerName('');
    setSellerPhone('');
    setSellerDocument('');
    setTermsAccepted(false);
    setWebsiteHp('');
    setSubmitError(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoUploading(true);
    setSubmitError(null);
    try {
      const processed = await processUploadedPhoto(file);
      setFormImageUrl(processed.dataUrl);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem selecionada.'
      );
    } finally {
      setPhotoUploading(false);
    }
  };

  const handlePublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!formTitle.trim() || formDescription.trim().length < 15) {
      setSubmitError('Informe um título claro e uma descrição com pelo menos 15 caracteres.');
      return;
    }
    if (!formNeighborhood.trim()) {
      setSubmitError('Informe o bairro ou região do anúncio para maior transparência.');
      return;
    }
    if (!sellerName.trim() || !sellerPhone.trim()) {
      setSubmitError('Informe seu nome e WhatsApp para contato.');
      return;
    }
    if (!docLiveCheck.valid) {
      setSubmitError(
        'Informe um CPF ou CNPJ válido. Ele fica em sigilo absoluto na moderação FortNews para proteger compradores contra golpes.'
      );
      return;
    }
    if (!termsAccepted) {
      setSubmitError('Confirme o compromisso anti-golpe antes de enviar o anúncio.');
      return;
    }

    const parsedPrice = formPrice.trim()
      ? Number(formPrice.replace(/[^\d,]/g, '').replace(',', '.'))
      : null;

    setSubmitting(true);
    try {
      const res = await submitPublicClassified({
        title: formTitle.trim(),
        category: formCategory,
        negotiationType: formCategory === 'Imóveis' ? propTransaction === 'Aluguel' ? 'Aluguel' : 'Venda' : formNegotiation,
        price: parsedPrice && Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
        priceLabel:
          formCategory === 'Imóveis' && propTransaction === 'Aluguel'
            ? '/mês'
            : formCategory === 'Emprego'
              ? '/mês'
              : undefined,
        acceptsTrade: formAcceptsTrade || formNegotiation === 'Troca / Rolo' || formNegotiation === 'Venda ou Troca',
        tradeInterest: formTradeInterest.trim() || undefined,
        itemCondition: formCondition,
        city: formCity,
        neighborhood: formNeighborhood.trim(),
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
                condoFee: propCondo ? Number(propCondo) : undefined,
                acceptsFinancing: propFinancing,
                creci: propCreci.trim() || undefined,
              }
            : undefined,
        sellerName: sellerName.trim(),
        sellerPhone: formatBrazilianPhone(sellerPhone),
        sellerDocument,
        sellerType,
        websiteHp,
      });

      if (!res.ok) {
        setSubmitError(res.error || 'Não foi possível enviar o anúncio. Verifique os dados.');
        return;
      }

      setSubmitSuccessCode(res.item?.code || 'CL-MOD');
      resetSubmitForm();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeListing) return;
    setReportSubmitting(true);
    try {
      const res = await reportClassified(activeListing.id, reportReason, reportDetails);
      if (res.quarantined) {
        setReportResult(
          'Denúncia registrada. Este anúncio atingiu o limite de segurança e foi retirado do ar imediatamente para auditoria.'
        );
      } else {
        setReportResult(
          'Denúncia enviada para a equipe de moderação FortNews. Obrigado por ajudar a manter a comunidade protegida.'
        );
      }
      setReportDetails('');
    } finally {
      setReportSubmitting(false);
    }
  };

  const renderListingCard = (item: ClassifiedListing, isRealEstateHero = false) => {
    const isRealEstate = item.category === 'Imóveis' && item.realEstate;
    return (
      <article
        key={item.id}
        onClick={() => openListingModal(item)}
        className="group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-transform duration-150 hover:-translate-y-0.5 hover:border-zinc-300 cursor-pointer"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100">
          {item.imageUrl ? (
            <MediaFrame
              src={item.imageUrl}
              alt={item.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-zinc-900 p-6 text-center text-white">
              <Building2 className="h-7 w-7 text-[#fa6607]" aria-hidden="true" />
              <span className="font-display text-sm font-bold leading-snug line-clamp-2">
                {item.category} · {item.city}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 via-black/25 to-transparent" />
          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-medium text-white">
            <span className="truncate">
              {item.neighborhood ? `${item.neighborhood} · ` : ''}
              {item.city}
            </span>
            <span className="font-mono text-[10px] text-white/85 shrink-0">{item.code}</span>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-zinc-500">
              <span className="font-semibold text-[#fa6607]">{item.category}</span>
              <span aria-hidden="true">·</span>
              <span>{isRealEstate ? item.realEstate?.transaction : item.negotiationType}</span>
              {item.trustLevel !== 'Moderado' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {item.trustLevel === 'CRECI / Imobiliária Verificada'
                      ? 'CRECI Verificado'
                      : 'Verificado'}
                  </span>
                </>
              )}
            </div>

            <h3
              className={`mt-1.5 font-display font-bold leading-snug text-zinc-950 group-hover:text-[#fa6607] line-clamp-2 ${
                isRealEstateHero ? 'text-base sm:text-lg' : 'text-[15px]'
              }`}
            >
              {item.title}
            </h3>

            {isRealEstate && item.realEstate && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 tabular-nums">
                {item.realEstate.areaM2 ? (
                  <span className="inline-flex items-center gap-1">
                    <Maximize2 className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                    {item.realEstate.areaM2} m²
                  </span>
                ) : null}
                {item.realEstate.bedrooms ? (
                  <span className="inline-flex items-center gap-1">
                    <BedDouble className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                    {item.realEstate.bedrooms} dorm
                  </span>
                ) : null}
                {item.realEstate.bathrooms ? (
                  <span className="inline-flex items-center gap-1">
                    <Bath className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                    {item.realEstate.bathrooms} banh
                  </span>
                ) : null}
                {item.realEstate.parkingSpaces ? (
                  <span className="inline-flex items-center gap-1">
                    <Car className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                    {item.realEstate.parkingSpaces} vaga(s)
                  </span>
                ) : null}
              </div>
            )}

            {!isRealEstate && item.acceptsTrade && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-600 line-clamp-1">
                <Repeat2 className="h-3.5 w-3.5 shrink-0 text-[#fa6607]" aria-hidden="true" />
                <span>{item.tradeInterest || 'Aceita troca / rolo presencial'}</span>
              </p>
            )}
          </div>

          <div className="mt-4 flex items-end justify-between border-t border-zinc-100 pt-3">
            <div>
              <div className="font-display text-lg font-extrabold text-zinc-950 tabular-nums leading-none">
                {formatCurrencyBrl(item.price)}
                {item.priceLabel ? (
                  <span className="ml-1 text-xs font-medium text-zinc-500">{item.priceLabel}</span>
                ) : null}
              </div>
              {isRealEstate && item.realEstate?.creci && (
                <div className="mt-1 text-[11px] text-zinc-500">{item.realEstate.creci}</div>
              )}
            </div>
            <span className="text-xs font-semibold text-[#fa6607] group-hover:underline whitespace-nowrap">
              Ver detalhes
            </span>
          </div>
        </div>
      </article>
    );
  };

  /* --------------------------------------------------------------------------
   * MODO VITRINE COMPACTA NA CAPA DO FORTNEWS (Destaque Imóveis + Feira do Rolo)
   * -------------------------------------------------------------------------- */
  if (mode === 'highlight') {
    return (
      <section
        aria-label="Classificados Imóveis e Feira do Rolo FortNews"
        className="rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-zinc-200 pb-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-500">
              <span className="text-[#fa6607]">Classificados &amp; Feira do Rolo FortNews</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Moderação Anti-Golpe
              </span>
            </div>
            <h2 className="mt-1 font-display text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-950 [text-wrap:balance]">
              Imóveis em Destaque &amp; Oportunidades Verificadas no CIMBAJU
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSubmitSuccessCode(null);
                setSubmitModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
              Anunciar Grátis
            </button>
            <button
              type="button"
              onClick={() => onOpenFullHub?.('Todos')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
            >
              Abrir Feira do Rolo &amp; Classificados ({publishedListings.length})
            </button>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {featuredRealEstate.map((item) => renderListingCard(item, true))}
        </div>

        {/* Modais compartilhados no modo highlight */}
        {renderDetailModal()}
        {renderSubmitModal()}
      </section>
    );
  }

  /* --------------------------------------------------------------------------
   * RENDERIZAÇÃO DOS MODAIS (DETALHE ANTI-GOLPE + ENVIO DE ANÚNCIO)
   * -------------------------------------------------------------------------- */
  function renderDetailModal() {
    if (!activeListing) return null;
    const isUnlocked = safetyAcceptedForId === activeListing.id;
    const waDigits = toWhatsAppDigits(activeListing.sellerPhone);
    const waMessage = encodeURIComponent(
      `Olá ${activeListing.sellerName}! Vi seu anúncio verificado [${activeListing.code}] "${activeListing.title}" na Feira do Rolo & Classificados do Portal FortNews. Podemos agendar uma visita/conferência presencial?`
    );

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={activeListing.title}
      >
        <div className="relative my-6 w-full max-w-4xl overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <div className="flex items-center gap-2 text-xs text-zinc-500 min-w-0">
              <span className="font-bold text-[#fa6607]">{activeListing.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{activeListing.code}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{activeListing.city}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveListing(null)}
              aria-label="Fechar detalhes do anúncio"
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid max-h-[82vh] overflow-y-auto lg:grid-cols-12">
            {/* Coluna Esquerda: Foto + Descrição + Especificações */}
            <div className="lg:col-span-7 p-5 sm:p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-zinc-200">
              {activeListing.imageUrl && (
                <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-zinc-100">
                  <MediaFrame
                    src={activeListing.imageUrl}
                    alt={activeListing.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <span>{activeListing.negotiationType}</span>
                  {activeListing.itemCondition && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Condição: {activeListing.itemCondition}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Publicado em {activeListing.createdAt}</span>
                </div>
                <h3 className="mt-1.5 font-display text-xl sm:text-2xl font-extrabold text-zinc-950 leading-tight [text-wrap:balance]">
                  {activeListing.title}
                </h3>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-600">
                  <MapPin className="h-3.5 w-3.5 text-[#fa6607] shrink-0" aria-hidden="true" />
                  <span>
                    {activeListing.neighborhood ? `${activeListing.neighborhood}, ` : ''}
                    {activeListing.city}
                  </span>
                </div>
              </div>

              {activeListing.category === 'Imóveis' && activeListing.realEstate && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs tabular-nums">
                  <div>
                    <div className="text-zinc-500">Tipo</div>
                    <div className="font-semibold text-zinc-950">
                      {activeListing.realEstate.propertyType}
                    </div>
                  </div>
                  {activeListing.realEstate.areaM2 ? (
                    <div>
                      <div className="text-zinc-500">Área</div>
                      <div className="font-semibold text-zinc-950">
                        {activeListing.realEstate.areaM2} m²
                      </div>
                    </div>
                  ) : null}
                  {activeListing.realEstate.bedrooms ? (
                    <div>
                      <div className="text-zinc-500">Dormitórios</div>
                      <div className="font-semibold text-zinc-950">
                        {activeListing.realEstate.bedrooms}
                      </div>
                    </div>
                  ) : null}
                  {activeListing.realEstate.parkingSpaces ? (
                    <div>
                      <div className="text-zinc-500">Vagas</div>
                      <div className="font-semibold text-zinc-950">
                        {activeListing.realEstate.parkingSpaces}
                      </div>
                    </div>
                  ) : null}
                  {activeListing.realEstate.condoFee ? (
                    <div>
                      <div className="text-zinc-500">Condomínio</div>
                      <div className="font-semibold text-zinc-950">
                        {formatCurrencyBrl(activeListing.realEstate.condoFee)}
                      </div>
                    </div>
                  ) : null}
                  {activeListing.realEstate.acceptsFinancing !== undefined && (
                    <div>
                      <div className="text-zinc-500">Financiamento</div>
                      <div className="font-semibold text-zinc-950">
                        {activeListing.realEstate.acceptsFinancing ? 'Aceita / FGTS' : 'À vista / Direto'}
                      </div>
                    </div>
                  )}
                  {activeListing.realEstate.creci && (
                    <div className="col-span-2">
                      <div className="text-zinc-500">Registro Profissional</div>
                      <div className="font-semibold text-emerald-700">
                        {activeListing.realEstate.creci}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeListing.acceptsTrade && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs">
                  <div className="font-semibold text-zinc-900">Feira do Rolo · Aceita Troca</div>
                  <p className="mt-1 text-zinc-600">
                    {activeListing.tradeInterest ||
                      'Anunciante aberto a propostas de troca presencial.'}
                  </p>
                </div>
              )}

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                  Descrição Completa
                </h4>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                  {activeListing.description}
                </p>
              </div>
            </div>

            {/* Coluna Direita: Preço + Trust + Gate Anti-Golpe + Denúncia */}
            <div className="lg:col-span-5 p-5 sm:p-6 space-y-5 bg-zinc-50/70">
              <div>
                <div className="text-xs text-zinc-500">Valor anunciado</div>
                <div className="mt-1 font-display text-3xl font-extrabold text-zinc-950 tabular-nums">
                  {formatCurrencyBrl(activeListing.price)}
                  {activeListing.priceLabel ? (
                    <span className="ml-1 text-sm font-medium text-zinc-500">
                      {activeListing.priceLabel}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Bloco de Confiança do Anunciante */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  {activeListing.trustLevel}
                </div>
                <div className="text-xs text-emerald-950">
                  <strong>{activeListing.sellerName}</strong> · {activeListing.sellerType}
                </div>
                <div className="text-[11px] text-emerald-800">
                  Documento conferido pela moderação FortNews ({activeListing.sellerDocumentMasked || 'Validado'}) · Nunca exibido publicamente.
                </div>
              </div>

              {/* Proteção Anti-Golpe Obrigatória antes do WhatsApp */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-950">
                  <Lock className="h-4 w-4 text-[#fa6607] shrink-0" aria-hidden="true" />
                  Contato Protegido · Regras Anti-Golpe
                </div>

                {!isUnlocked ? (
                  <>
                    <ul className="space-y-2 text-[11px] leading-relaxed text-zinc-600">
                      {ANTI_SCAM_GOLDEN_RULES.map((rule, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono font-bold text-[#fa6607]">{idx + 1}.</span>
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ul>

                    <label className="flex items-start gap-2 pt-1 text-xs text-zinc-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={safetyCheckbox}
                        onChange={(e) => setSafetyCheckbox(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#fa6607]"
                      />
                      <span>
                        Li as regras anti-golpe e entendo que <strong>não devo enviar Pix ou sinal adiantado</strong>.
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={!safetyCheckbox}
                      onClick={() => setSafetyAcceptedForId(activeListing.id)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-45 cursor-pointer"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      Liberar WhatsApp ({maskPhonePreview(activeListing.sellerPhone)})
                    </button>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      Contato liberado · Protocolo de segurança{' '}
                      <strong className="font-mono">{activeListing.code}</strong>
                    </div>
                    <div className="font-mono text-base font-bold text-zinc-950 tabular-nums">
                      {formatBrazilianPhone(activeListing.sellerPhone)}
                    </div>
                    {waDigits && (
                      <a
                        href={`https://wa.me/${waDigits}?text=${waMessage}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        Chamar no WhatsApp com Código {activeListing.code}
                      </a>
                    )}
                    <p className="text-[11px] text-zinc-500">
                      Dica: mantenha a negociação transparente e nunca informe códigos de SMS ou senhas.
                    </p>
                  </div>
                )}
              </div>

              {/* Botão Denunciar Suspeita de Golpe */}
              <div className="border-t border-zinc-200 pt-4">
                {!reportOpen ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReportOpen(true);
                      setReportResult(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    Suspeitou de golpe? Denunciar este anúncio
                  </button>
                ) : (
                  <form onSubmit={handleConfirmReport} className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                    <div className="flex items-center justify-between text-xs font-bold text-red-900">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-red-600" aria-hidden="true" />
                        Denúncia Anti-Golpe
                      </span>
                      <button
                        type="button"
                        onClick={() => setReportOpen(false)}
                        className="text-red-700 hover:text-red-950 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                    {reportResult ? (
                      <div className="rounded-lg bg-white p-2.5 text-xs text-emerald-800 border border-emerald-200">
                        {reportResult}
                      </div>
                    ) : (
                      <>
                        <select
                          aria-label="Motivo da denúncia"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
                        >
                          {CLASSIFIED_REPORT_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <textarea
                          rows={2}
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder="Descreva rapidamente o que aconteceu (opcional)..."
                          className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900"
                        />
                        <button
                          type="submit"
                          disabled={reportSubmitting}
                          className="w-full rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {reportSubmitting ? 'Enviando denúncia...' : 'Enviar Denúncia Imediata'}
                        </button>
                      </>
                    )}
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderSubmitModal() {
    if (!submitModalOpen) return null;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Anunciar na Feira do Rolo e Classificados FortNews"
      >
        <div className="relative my-6 w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-950 px-5 py-4 text-white">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold">
                Publicar Anúncio · Feira do Rolo &amp; Classificados
              </h3>
              <p className="text-[11px] text-zinc-300">
                Todo anúncio passa por validação anti-golpe e moderação humana antes de ir ao ar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubmitModalOpen(false)}
              aria-label="Fechar formulário"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="max-h-[80vh] overflow-y-auto p-5 sm:p-6">
            {submitSuccessCode ? (
              <div className="space-y-4 py-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h4 className="font-display text-xl font-bold text-zinc-950">
                  Anúncio recebido para moderação anti-golpe!
                </h4>
                <p className="mx-auto max-w-md text-sm text-zinc-600">
                  Protocolo <strong className="font-mono text-zinc-950">{submitSuccessCode}</strong>.
                  Nossa equipe conferirá os dados e liberará o anúncio no Portal FortNews assim que validado.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmitSuccessCode(null)}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    Enviar Outro Anúncio
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmitModalOpen(false)}
                    className="rounded-lg bg-[#fa6607] px-5 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                  >
                    Voltar aos Classificados
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePublicSubmit} className="space-y-4">
                {/* Honeypot anti-bot invisível */}
                <input
                  type="text"
                  name="websiteHp"
                  tabIndex={-1}
                  autoComplete="off"
                  value={websiteHp}
                  onChange={(e) => setWebsiteHp(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Categoria *
                    </label>
                    <select
                      value={formCategory}
                      onChange={(e) => {
                        const nextCat = e.target.value as ClassifiedCategory;
                        setFormCategory(nextCat);
                        if (nextCat === 'Feira do Rolo') {
                          setFormNegotiation('Venda ou Troca');
                          setFormAcceptsTrade(true);
                        } else if (nextCat === 'Emprego') {
                          setFormNegotiation('Vaga / Serviço');
                        } else if (nextCat === 'Imóveis') {
                          setFormNegotiation('Venda');
                        }
                      }}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900"
                    >
                      {CLASSIFIED_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Tipo de Negociação *
                    </label>
                    <select
                      value={formNegotiation}
                      onChange={(e) =>
                        setFormNegotiation(e.target.value as ClassifiedNegotiationType)
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900"
                    >
                      {NEGOTIATION_TYPES.map((nt) => (
                        <option key={nt} value={nt}>
                          {nt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Título do Anúncio *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={
                      formCategory === 'Imóveis'
                        ? 'Ex.: Casa 2 dormitórios com garagem no Jd. Vera Tereza'
                        : 'Ex.: Bicicleta Aro 29 seminova — Vendo ou troco por celular'
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">Cidade *</label>
                    <select
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value as CimbajuCity)}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900"
                    >
                      {NEWS_TERRITORIES.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">Bairro *</label>
                    <input
                      type="text"
                      required
                      value={formNeighborhood}
                      onChange={(e) => setFormNeighborhood(e.target.value)}
                      placeholder="Ex.: Centro, Polvilho..."
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Valor (R$) — opcional
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      placeholder="Ex.: 320000 ou vazio"
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 tabular-nums"
                    />
                  </div>
                </div>

                {/* Campos Específicos para Imóveis */}
                {formCategory === 'Imóveis' && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                    <div className="text-xs font-bold text-zinc-900">
                      Detalhes do Imóvel (Destaque Imobiliário FortNews)
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                          Tipo de Imóvel
                        </label>
                        <select
                          value={propType}
                          onChange={(e) => setPropType(e.target.value as ClassifiedPropertyType)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {PROPERTY_TYPES.map((pt) => (
                            <option key={pt} value={pt}>
                              {pt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                          Finalidade
                        </label>
                        <select
                          value={propTransaction}
                          onChange={(e) =>
                            setPropTransaction(e.target.value as 'Venda' | 'Aluguel' | 'Temporada')
                          }
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="Venda">Venda</option>
                          <option value="Aluguel">Aluguel</option>
                          <option value="Temporada">Temporada</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                          Área (m²)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={propArea}
                          onChange={(e) => setPropArea(e.target.value)}
                          placeholder="Ex.: 120"
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-zinc-600 mb-1">Dormitórios</label>
                        <input
                          type="number"
                          min={0}
                          value={propBedrooms}
                          onChange={(e) => setPropBedrooms(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 mb-1">Banheiros</label>
                        <input
                          type="number"
                          min={0}
                          value={propBathrooms}
                          onChange={(e) => setPropBathrooms(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 mb-1">Vagas</label>
                        <input
                          type="number"
                          min={0}
                          value={propParking}
                          onChange={(e) => setPropParking(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 mb-1">Condomínio (R$)</label>
                        <input
                          type="number"
                          min={0}
                          value={propCondo}
                          onChange={(e) => setPropCondo(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 items-center">
                      <div>
                        <label className="block text-[11px] text-zinc-600 mb-1">
                          CRECI (se for Corretor ou Imobiliária)
                        </label>
                        <input
                          type="text"
                          value={propCreci}
                          onChange={(e) => setPropCreci(e.target.value)}
                          placeholder="Ex.: CRECI 123456-F"
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-zinc-700 pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={propFinancing}
                          onChange={(e) => setPropFinancing(e.target.checked)}
                          className="h-4 w-4 accent-[#fa6607]"
                        />
                        Aceita financiamento bancário / FGTS
                      </label>
                    </div>
                  </div>
                )}

                {/* Condição & Troca (Feira do Rolo) */}
                {formCategory !== 'Emprego' && (
                  <div className="grid gap-3 sm:grid-cols-2 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Estado / Condição
                      </label>
                      <select
                        value={formCondition}
                        onChange={(e) =>
                          setFormCondition(
                            e.target.value as 'Novo' | 'Seminovo' | 'Usado' | 'Na Planta'
                          )
                        }
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900"
                      >
                        <option value="Novo">Novo</option>
                        <option value="Seminovo">Seminovo</option>
                        <option value="Usado">Usado</option>
                        <option value="Na Planta">Na Planta</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 pb-2 text-xs text-zinc-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formAcceptsTrade}
                        onChange={(e) => setFormAcceptsTrade(e.target.checked)}
                        className="h-4 w-4 accent-[#fa6607]"
                      />
                      Aceita Troca / Rolo presencial
                    </label>
                  </div>
                )}

                {formAcceptsTrade && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      O que aceita na troca / rolo?
                    </label>
                    <input
                      type="text"
                      value={formTradeInterest}
                      onChange={(e) => setFormTradeInterest(e.target.value)}
                      placeholder="Ex.: Aceita moto, celular com nota fiscal ou terreno..."
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Descrição Detalhada *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Descreva características reais, localização aproximada e condições de entrega/visita. Nunca peça Pix adiantado."
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                  />
                </div>

                {/* Upload de Foto Real */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Foto Real do Item ou Imóvel (recomendado 4:3 · 1200×900 px)
                  </label>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={photoUploading}
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer"
                    >
                      {photoUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#fa6607]" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 text-[#fa6607]" />
                      )}
                      {photoUploading ? 'Otimizando foto...' : 'Enviar Foto Real'}
                    </button>
                    {formImageUrl && (
                      <div className="flex items-center gap-2">
                        <img
                          src={formImageUrl}
                          alt="Prévia da foto"
                          className="h-11 w-14 rounded-md object-cover border border-zinc-200"
                        />
                        <button
                          type="button"
                          onClick={() => setFormImageUrl('')}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Verificação de Identidade Anti-Golpe */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                    <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    Identificação Segura do Anunciante (Blindagem Anti-Golpe)
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                        Seu Nome ou Empresa *
                      </label>
                      <input
                        type="text"
                        required
                        value={sellerName}
                        onChange={(e) => setSellerName(e.target.value)}
                        placeholder="Nome completo ou Imobiliária"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                        Perfil do Anunciante *
                      </label>
                      <select
                        value={sellerType}
                        onChange={(e) => setSellerType(e.target.value as ClassifiedSellerType)}
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="Particular">Particular</option>
                        <option value="Corretor / Imobiliária">Corretor / Imobiliária</option>
                        <option value="Loja / Empresa">Loja / Empresa</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                        WhatsApp com DDD *
                      </label>
                      <input
                        type="tel"
                        required
                        value={sellerPhone}
                        onChange={(e) => setSellerPhone(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                        CPF ou CNPJ * (sigiloso na moderação)
                      </label>
                      <input
                        type="text"
                        required
                        value={sellerDocument}
                        onChange={(e) => setSellerDocument(e.target.value)}
                        placeholder="000.000.000-00"
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs tabular-nums"
                      />
                      {sellerDocument.trim().length >= 11 && (
                        <div
                          className={`mt-1 text-[11px] font-medium ${
                            docLiveCheck.valid ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {docLiveCheck.valid
                            ? `${docLiveCheck.type} válido · será mantido oculto ao público (${docLiveCheck.masked})`
                            : 'CPF/CNPJ inválido — confira os dígitos'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {liveSafetyPreview.riskFlags.length > 0 && (formTitle.trim() || formDescription.trim()) && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      Verificação automática anti-golpe:
                    </div>
                    <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                      {liveSafetyPreview.riskFlags.map((flag, i) => (
                        <li key={i}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#fa6607]"
                  />
                  <span>
                    Declaro que o anúncio é verdadeiro, não envolve cobrança de Pix/sinal adiantado e autorizo a moderação anti-golpe do Portal FortNews.
                  </span>
                </label>

                {submitError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {submitError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 border-t border-zinc-200 pt-4">
                  <button
                    type="button"
                    onClick={() => setSubmitModalOpen(false)}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || photoUploading}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {submitting ? 'Validando e Enviando...' : 'Enviar para Moderação Segura'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------------------
   * MODO HUB COMPLETO — FEIRA DO ROLO & CLASSIFICADOS FORTNEWS
   * -------------------------------------------------------------------------- */
  return (
    <div className="space-y-8">
      {/* Cabeçalho Institucional da Central */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2">
            {onBackToNews && (
              <button
                type="button"
                onClick={onBackToNews}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-[#fa6607] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Voltar para a Capa de Notícias
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500">
              <span className="font-semibold text-[#fa6607]">Portal Jornal FortNews</span>
              <span aria-hidden="true">·</span>
              <span>Região do CIMBAJU</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                100% Moderado Anti-Golpe
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-950 leading-tight [text-wrap:balance]">
              Feira do Rolo &amp; Classificados FortNews
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
              Imóveis verificados em destaque, oportunidades regionais, veículos, vagas de emprego e trocas presenciais seguras nas cidades do CIMBAJU.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormCategory('Imóveis');
                setSubmitSuccessCode(null);
                setSubmitModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 cursor-pointer whitespace-nowrap"
            >
              <Home className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              Anunciar Imóvel
            </button>
            <button
              type="button"
              onClick={() => {
                setFormCategory('Feira do Rolo');
                setSubmitSuccessCode(null);
                setSubmitModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Publicar Anúncio Seguro
            </button>
          </div>
        </div>

        {/* Faixa de Confiança Anti-Golpe */}
        <div className="mt-6 grid gap-4 border-t border-zinc-200 pt-5 sm:grid-cols-3 text-xs">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold text-zinc-950">CPF/CNPJ &amp; Moderação Humana</div>
              <p className="mt-0.5 text-zinc-600">
                Nenhum anúncio entra automaticamente. Todo cadastro passa por conferência documental sigilosa.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="h-4 w-4 text-[#fa6607] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold text-zinc-950">Contato Protegido + Protocolo</div>
              <p className="mt-0.5 text-zinc-600">
                Checklist anti-golpe obrigatório antes de liberar WhatsApp, com código único contra intermediários.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold text-zinc-950">Quarentena Automática</div>
              <p className="mt-0.5 text-zinc-600">
                Anúncios denunciados pela comunidade são suspensos automaticamente para auditoria imediata.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO 1 — DESTAQUE IMÓVEIS NO CIMBAJU */}
      <section aria-label="Imóveis em Destaque" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950">
              Imóveis em Destaque · Venda, Aluguel &amp; Terrenos
            </h2>
            <p className="text-xs text-zinc-600">
              Casas, apartamentos, terrenos e pontos comerciais com CRECI e documentação verificada.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-1 text-xs">
            {(['Todos', 'Venda', 'Aluguel', 'Terreno'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRealEstateFilter(tab)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  realEstateFilter === tab
                    ? 'bg-zinc-950 text-white'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab === 'Todos' ? 'Todos Imóveis' : tab}
              </button>
            ))}
          </div>
        </div>

        {realEstateListings.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {realEstateListings.slice(0, 6).map((item) => renderListingCard(item, true))}
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
            Nenhum imóvel encontrado com esse filtro no momento.
          </div>
        )}
      </section>

      {/* SEÇÃO 2 — CATÁLOGO COMPLETO (FEIRA DO ROLO, VEÍCULOS, EMPREGO, OPORTUNIDADES) */}
      <section aria-label="Todos os Classificados e Feira do Rolo" className="space-y-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <h2 className="font-display text-lg font-extrabold text-zinc-950">
              Explorar Feira do Rolo &amp; Classificados ({filteredCatalog.length})
            </h2>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
              <div className="relative sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar imóvel, bairro, carro, rolo..."
                  className="w-full rounded-lg border border-zinc-300 bg-white pl-8 pr-3 py-2 text-xs text-zinc-900"
                />
              </div>

              <select
                aria-label="Filtrar classificados por cidade"
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value as 'Todas' | CimbajuCity)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900"
              >
                <option value="Todas">Todas as Cidades</option>
                {NEWS_TERRITORIES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOnlyTrade((v) => !v)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  onlyTrade
                    ? 'border-[#fa6607] bg-[#fa6607]/10 text-[#fa6607]'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                Aceita Troca / Rolo
              </button>

              <button
                type="button"
                onClick={() => setOnlyVerified((v) => !v)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  onlyVerified
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Somente Verificados
              </button>
            </div>
          </div>

          {/* Filtros de Categoria (botões funcionais em linha única) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('Todos')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'Todos'
                  ? 'bg-[#fa6607] text-white'
                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
              }`}
            >
              Todos ({publishedListings.length})
            </button>
            {CLASSIFIED_CATEGORIES.map((cat) => {
              const count = publishedListings.filter((c) => c.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#fa6607] text-white'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filteredCatalog.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCatalog.map((item) => renderListingCard(item, false))}
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-700">
              Nenhum anúncio publicado corresponde aos filtros selecionados.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Todos');
                setSelectedCity('Todas');
                setOnlyTrade(false);
                setOnlyVerified(false);
                setSearchQuery('');
              }}
              className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        )}
      </section>

      {renderDetailModal()}
      {renderSubmitModal()}
    </div>
  );
};
