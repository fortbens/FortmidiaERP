import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  FileText,
  Instagram,
  Mail,
  MessageSquareText,
  Phone,
  Printer,
  Save,
  ShieldCheck,
  Star,
  User,
} from 'lucide-react';
import {
  SiteSettings,
  StudioBooking,
  StudioGuestAuthorizationSurvey,
} from '../../types/fortmidia';
import { downloadStudioImageReleasePdf } from '../../utils/pdfGenerator';

interface StudioImageReleaseModuleProps {
  bookings: StudioBooking[];
  siteSettings: SiteSettings;
  operatorName: string;
  selectedBookingId: string;
  onSelectBookingId: (id: string) => void;
  onSaveToBooking: (bookingId: string, survey: StudioGuestAuthorizationSurvey) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateBr(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function buildInitialSurvey(
  booking: StudioBooking | undefined,
  operatorName: string
): StudioGuestAuthorizationSurvey {
  if (booking?.guestAuthorizationSurvey) {
    return { ...booking.guestAuthorizationSurvey };
  }
  const today = getTodayIso();
  const rawContact = (booking?.requesterContact || '').trim();
  const looksLikeEmail = rawContact.includes('@') && rawContact.includes('.');
  const looksLikeInstagram = rawContact.startsWith('@');
  const looksLikePhone = !looksLikeEmail && !looksLikeInstagram && /\d{4,}/.test(rawContact);

  return {
    guestFullName: booking?.guestName || '',
    guestDocument: '',
    guestCompanyRole: '',
    phone: looksLikePhone ? rawContact : '',
    email: looksLikeEmail ? rawContact : '',
    instagram: looksLikeInstagram ? rawContact : '',
    otherSocials: '',
    authorizeImageAndClips: true,
    authorizeCollabAndTagging: true,
    authorizeCommercialShowcase: true,
    isFirstTime: 'sim',
    previousVisitsInfo: '',
    likedInterview: 'Excelente',
    satisfactionStars: 5,
    studioSupportRating: 'Excelente',
    wouldRecommend: true,
    suggestions: '',
    cityLocation: 'Franco da Rocha / SP',
    signedDateIso: booking?.date || today,
    updatedAt: new Date().toISOString(),
    recordedBy: operatorName || 'Produção FortNews',
  };
}

export const StudioImageReleaseModule: React.FC<StudioImageReleaseModuleProps> = ({
  bookings,
  siteSettings,
  operatorName,
  selectedBookingId,
  onSelectBookingId,
  onSaveToBooking,
}) => {
  const sortedBookings = useMemo(
    () =>
      [...bookings].sort((a, b) =>
        a.date === b.date
          ? b.startHour.localeCompare(a.startHour)
          : b.date.localeCompare(a.date)
      ),
    [bookings]
  );

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === selectedBookingId),
    [bookings, selectedBookingId]
  );

  const [programName, setProgramName] = useState(
    () => selectedBooking?.programOrClient || 'FortNews Podcast'
  );
  const [hostName, setHostName] = useState(
    () => selectedBooking?.hostOrResponsible || ''
  );
  const [recordingDateIso, setRecordingDateIso] = useState(
    () => selectedBooking?.date || getTodayIso()
  );
  const [recordingTime, setRecordingTime] = useState(
    () => selectedBooking?.startHour || '19:00'
  );
  const [episodeTheme, setEpisodeTheme] = useState(
    () => selectedBooking?.episodeTheme || ''
  );
  const [form, setForm] = useState<StudioGuestAuthorizationSurvey>(() =>
    buildInitialSurvey(selectedBooking, operatorName)
  );

  const [generatingMode, setGeneratingMode] = useState<'filled' | 'blank' | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const bk = bookings.find((b) => b.id === selectedBookingId);
    if (bk) {
      setProgramName(bk.programOrClient || 'FortNews Podcast');
      setHostName(bk.hostOrResponsible || '');
      setRecordingDateIso(bk.date || getTodayIso());
      setRecordingTime(bk.startHour || '19:00');
      setEpisodeTheme(bk.episodeTheme || '');
      setForm(buildInitialSurvey(bk, operatorName));
    } else if (!selectedBookingId) {
      setProgramName('FortNews Podcast');
      setHostName('');
      setRecordingDateIso(getTodayIso());
      setRecordingTime('19:00');
      setEpisodeTheme('');
      setForm(buildInitialSurvey(undefined, operatorName));
    }
    setFormError('');
  }, [selectedBookingId, bookings, operatorName]);

  const savedSurveysList = useMemo(
    () =>
      sortedBookings.filter((b) => Boolean(b.guestAuthorizationSurvey)),
    [sortedBookings]
  );

  const showNotice = (msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => setStatusFeedback(null), 4500);
  };

  const buildPayloadRecord = (): StudioGuestAuthorizationSurvey => ({
    ...form,
    updatedAt: new Date().toISOString(),
    recordedBy: form.recordedBy.trim() || operatorName || 'Produção FortNews',
  });

  const handleSaveBookingRecord = () => {
    if (!selectedBooking) {
      setFormError('Selecione um agendamento na lista acima para salvar a ficha vinculada.');
      return;
    }
    if (!form.guestFullName.trim()) {
      setFormError('Informe o nome completo do(a) convidado(a) antes de salvar.');
      return;
    }
    setFormError('');
    const record = buildPayloadRecord();
    onSaveToBooking(selectedBooking.id, record);
    showNotice(`Termo e pesquisa de "${record.guestFullName}" salvos no agendamento.`);
  };

  const handleDownloadPdf = async (blankTemplate: boolean) => {
    if (!blankTemplate && !form.guestFullName.trim()) {
      setFormError('Informe o nome do(a) convidado(a) para gerar o PDF preenchido, ou gere o modelo em branco.');
      return;
    }
    setFormError('');
    setGeneratingMode(blankTemplate ? 'blank' : 'filled');
    try {
      const record = buildPayloadRecord();
      if (!blankTemplate && selectedBooking) {
        onSaveToBooking(selectedBooking.id, record);
      }
      await downloadStudioImageReleasePdf(
        {
          programName: programName.trim() || 'FortNews Podcast',
          hostName: hostName.trim(),
          recordingDateIso,
          recordingTime,
          episodeTheme: episodeTheme.trim(),
          blankTemplate,
          record,
        },
        siteSettings
      );
      showNotice(
        blankTemplate
          ? 'PDF em branco gerado para impressão no estúdio.'
          : 'PDF de Autorização de Imagem & Pesquisa gerado e baixado.'
      );
    } finally {
      setGeneratingMode(null);
    }
  };

  const handleQuickPdfFromRow = async (bk: StudioBooking) => {
    if (!bk.guestAuthorizationSurvey) return;
    setGeneratingMode('filled');
    try {
      await downloadStudioImageReleasePdf(
        {
          programName: bk.programOrClient,
          hostName: bk.hostOrResponsible,
          recordingDateIso: bk.date,
          recordingTime: bk.startHour,
          episodeTheme: bk.episodeTheme,
          blankTemplate: false,
          record: bk.guestAuthorizationSurvey,
        },
        siteSettings
      );
      showNotice(`PDF baixado para ${bk.guestAuthorizationSurvey.guestFullName}.`);
    } finally {
      setGeneratingMode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick PDF Actions */}
      <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-5">
        <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#fa6607]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Conformidade LGPD · Cortes 9:16 &amp; 16:9 · Redes Sociais</span>
            </div>
            <h3 className="mt-0.5 font-display text-lg font-bold text-white">
              Autorização de Direito de Imagem &amp; Pesquisa Inicial do Convidado
            </h3>
            <p className="text-xs text-zinc-400">
              Colete contato, redes sociais e autorização de cortes do programa, registre a primeira
              impressão sobre a entrevista e gere o PDF assinado ou em branco para impressão.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={generatingMode !== null}
              onClick={() => handleDownloadPdf(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#18181C] px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-white/30 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
              {generatingMode === 'blank' ? 'Gerando...' : 'PDF em Branco (Imprimir)'}
            </button>

            {selectedBooking && (
              <button
                type="button"
                onClick={handleSaveBookingRecord}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Salvar no Agendamento
              </button>
            )}

            <button
              type="button"
              disabled={generatingMode !== null}
              onClick={() => handleDownloadPdf(false)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {generatingMode === 'filled' ? 'Gerando PDF...' : 'Gerar PDF Preenchido'}
            </button>
          </div>
        </div>

        {statusFeedback && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusFeedback}</span>
          </div>
        )}

        {formError && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {formError}
          </div>
        )}

        {/* Booking Selector & Episode Metadata */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Vincular a um Agendamento da Grade (opcional)
            </label>
            <select
              value={selectedBookingId}
              onChange={(e) => onSelectBookingId(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="">Preenchimento Avulso (sem vínculo com a grade)</option>
              {sortedBookings.map((bk) => (
                <option key={bk.id} value={bk.id}>
                  {formatDateBr(bk.date)} · {bk.startHour} — {bk.programOrClient}
                  {bk.guestName ? ` (${bk.guestName})` : ''}
                  {bk.guestAuthorizationSurvey ? ' [Termo salvo]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Programa / Podcast
            </label>
            <input
              type="text"
              value={programName}
              onChange={(e) => setProgramName(e.target.value)}
              placeholder="Nome do programa..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Data da Gravação
            </label>
            <input
              type="date"
              value={recordingDateIso}
              onChange={(e) => setRecordingDateIso(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono tabular-nums focus:border-[#fa6607] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Horário
            </label>
            <input
              type="text"
              value={recordingTime}
              onChange={(e) => setRecordingTime(e.target.value)}
              placeholder="19:00"
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono tabular-nums focus:border-[#fa6607] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-5">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Apresentador(es)
            </label>
            <input
              type="text"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="Nome do apresentador..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-7">
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Tema / Pauta da Entrevista
            </label>
            <input
              type="text"
              value={episodeTheme}
              onChange={(e) => setEpisodeTheme(e.target.value)}
              placeholder="Ex: Empreendedorismo local e mercado imobiliário no CIMBAJU"
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace: Left = Guest Data + Legal Release | Right = Initial Survey */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-stretch">
        {/* Column 1: Coleta de Dados & Autorização de Imagem */}
        <div className="xl:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <User className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
            <h4 className="font-display text-sm font-bold text-white">
              01. Dados do Convidado, Contato &amp; Redes Sociais
            </h4>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Nome Completo do(a) Convidado(a) / Entrevistado(a) *
              </label>
              <input
                type="text"
                value={form.guestFullName}
                onChange={(e) => setForm((prev) => ({ ...prev, guestFullName: e.target.value }))}
                placeholder="Nome completo conforme documento"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                CPF ou RG (Documento)
              </label>
              <input
                type="text"
                value={form.guestDocument}
                onChange={(e) => setForm((prev) => ({ ...prev, guestDocument: e.target.value }))}
                placeholder="000.000.000-00"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono tabular-nums placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Empresa / Cargo / Profissão
              </label>
              <input
                type="text"
                value={form.guestCompanyRole}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, guestCompanyRole: e.target.value }))
                }
                placeholder="Ex: Diretor · Empresa XPTO"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 mb-1">
                <Phone className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                <span>Telefone / WhatsApp</span>
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="(11) 99999-9999"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono tabular-nums placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 mb-1">
                <Mail className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                <span>E-mail (para envio dos cortes)</span>
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="convidado@empresa.com.br"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 mb-1">
                <Instagram className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                <span>Instagram (@perfil)</span>
              </label>
              <input
                type="text"
                value={form.instagram}
                onChange={(e) => setForm((prev) => ({ ...prev, instagram: e.target.value }))}
                placeholder="@perfil_convidado"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Outras Redes (TikTok, YouTube, Site)
              </label>
              <input
                type="text"
                value={form.otherSocials}
                onChange={(e) => setForm((prev) => ({ ...prev, otherSocials: e.target.value }))}
                placeholder="TikTok / YouTube / LinkedIn"
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
              />
            </div>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-white">
                02. Autorização de Direito de Imagem, Cortes &amp; Redes Sociais
              </h4>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 text-[11px] leading-relaxed text-zinc-400">
              Termo jurídico em conformidade com a <strong className="text-zinc-200">LGPD (Lei nº 13.709/2018)</strong>{' '}
              autorizando o <strong className="text-zinc-200">Grupo FortMídia / Jornal FortNews (CNPJ 66.550.817/0001-41)</strong>{' '}
              a captar, editar cortes verticais e horizontais (Reels, Shorts, TikTok) e veicular imagem, voz e
              nome nos canais oficiais e portais parceiros.
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2.5 text-xs text-zinc-200 cursor-pointer hover:border-[#fa6607]/50">
              <input
                type="checkbox"
                checked={form.authorizeImageAndClips}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, authorizeImageAndClips: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 accent-[#fa6607] rounded cursor-pointer"
              />
              <span>
                Autorizo a gravação integral, edição de <strong>cortes de vídeo</strong> e veiculação nas
                redes sociais e portais do Grupo FortMídia / FortNews.
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2.5 text-xs text-zinc-200 cursor-pointer hover:border-[#fa6607]/50">
              <input
                type="checkbox"
                checked={form.authorizeCollabAndTagging}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, authorizeCollabAndTagging: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 accent-[#fa6607] rounded cursor-pointer"
              />
              <span>
                Autorizo a marcação do meu perfil e convite de <strong>Collab</strong> no Instagram, YouTube e
                demais redes informadas acima.
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2.5 text-xs text-zinc-200 cursor-pointer hover:border-[#fa6607]/50">
              <input
                type="checkbox"
                checked={form.authorizeCommercialShowcase}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, authorizeCommercialShowcase: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 accent-[#fa6607] rounded cursor-pointer"
              />
              <span>
                Autorizo o uso de trechos em chamadas institucionais e divulgação do programa/estúdio.
              </span>
            </label>
          </div>
        </div>

        {/* Column 2: Pesquisa Inicial & Avaliação */}
        <div className="xl:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <ClipboardCheck className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-white">
                03. Pesquisa Inicial &amp; Experiência da Entrevista
              </h4>
            </div>

            {/* Question 1: First time? */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-200">
                a) É a sua primeira vez participando do estúdio / programa?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, isFirstTime: 'sim' }))}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    form.isFirstTime === 'sim'
                      ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                      : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  Sim, é a primeira vez
                </button>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, isFirstTime: 'nao' }))}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    form.isFirstTime === 'nao'
                      ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                      : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  Não, já participei antes
                </button>
              </div>
              {form.isFirstTime === 'nao' && (
                <input
                  type="text"
                  value={form.previousVisitsInfo}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, previousVisitsInfo: e.target.value }))
                  }
                  placeholder="Quantas vezes ou em qual programa participou anteriormente?"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              )}
            </div>

            {/* Question 2: Liked interview + Star rating */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-200">
                  b) Gostou da entrevista? O que achou da experiência?
                </label>
                <div className="flex items-center gap-1" aria-label="Nota em estrelas de 1 a 5">
                  {([1, 2, 3, 4, 5] as const).map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, satisfactionStars: star }))}
                      aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                      className="p-0.5 transition-transform hover:scale-110 cursor-pointer"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          star <= form.satisfactionStars ? 'text-amber-400' : 'text-zinc-600'
                        }`}
                        fill={star <= form.satisfactionStars ? 'currentColor' : 'none'}
                      />
                    </button>
                  ))}
                  <span className="ml-1 font-mono text-xs font-bold text-amber-300 tabular-nums">
                    {form.satisfactionStars}/5
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['Excelente', 'Muito Boa', 'Boa', 'Regular'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, likedInterview: opt }))}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      form.likedInterview === opt
                        ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                        : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Question 3: Support & Recommend */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-200">
                  c) Atendimento &amp; estrutura do estúdio
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Excelente', 'Bom', 'Regular'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, studioSupportRating: opt }))}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        form.studioSupportRating === opt
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-200">
                  Indicaria o estúdio / podcast?
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, wouldRecommend: true }))}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      form.wouldRecommend
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    Sim, indicaria
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, wouldRecommend: false }))}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      !form.wouldRecommend
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                        : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    Não no momento
                  </button>
                </div>
              </div>
            </div>

            {/* Question 4: Suggestions */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                <span>d) Sugestões de temas futuros, comentários ou melhorias</span>
              </label>
              <textarea
                rows={3}
                value={form.suggestions}
                onChange={(e) => setForm((prev) => ({ ...prev, suggestions: e.target.value }))}
                placeholder="Sugestões do convidado, indicação de novos entrevistados ou observações..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none resize-y"
              />
            </div>
          </div>

          {/* Local, Date & Studio Receiver */}
          <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Cidade / Local da Assinatura
              </label>
              <input
                type="text"
                value={form.cityLocation}
                onChange={(e) => setForm((prev) => ({ ...prev, cityLocation: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Data do Termo
              </label>
              <input
                type="date"
                value={form.signedDateIso}
                onChange={(e) => setForm((prev) => ({ ...prev, signedDateIso: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white font-mono tabular-nums focus:border-[#fa6607] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Recebido na Produção por
              </label>
              <input
                type="text"
                value={form.recordedBy}
                onChange={(e) => setForm((prev) => ({ ...prev, recordedBy: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Saved Guest Authorizations & Surveys Table */}
      <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
            <h4 className="font-display text-sm font-bold text-white">
              Fichas de Autorização &amp; Pesquisa Salvas na Grade ({savedSurveysList.length})
            </h4>
          </div>
          <span className="text-[11px] text-zinc-400">
            Clique em Carregar para editar ou baixe diretamente o PDF do convidado.
          </span>
        </div>

        {savedSurveysList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/15 bg-[#0A0A0A] px-4 py-6 text-center text-xs text-zinc-500">
            Nenhuma ficha salva nos agendamentos ainda. Selecione um agendamento acima, preencha os dados
            do convidado e clique em <strong className="text-zinc-300">Salvar no Agendamento</strong> ou{' '}
            <strong className="text-zinc-300">Gerar PDF Preenchido</strong>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] text-zinc-400">
                  <th className="pb-2.5 pr-4 font-semibold">Data · Programa</th>
                  <th className="pb-2.5 pr-4 font-semibold">Convidado &amp; Contato</th>
                  <th className="pb-2.5 pr-4 font-semibold">Redes Sociais</th>
                  <th className="pb-2.5 pr-4 font-semibold">Pesquisa Inicial</th>
                  <th className="pb-2.5 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {savedSurveysList.map((bk) => {
                  const s = bk.guestAuthorizationSurvey!;
                  return (
                    <tr key={bk.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <div className="font-mono text-white font-semibold tabular-nums">
                          {formatDateBr(bk.date)} · {bk.startHour}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate max-w-[200px]">
                          {bk.programOrClient}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-white">{s.guestFullName}</div>
                        <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                          {[s.phone, s.email].filter(Boolean).join(' · ') || 'Sem telefone/e-mail'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-[11px] text-zinc-300">
                        {[s.instagram, s.otherSocials].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 pr-4 text-[11px] text-zinc-300 whitespace-nowrap">
                        <div className="font-semibold text-amber-300 font-mono tabular-nums">
                          {s.likedInterview} · {s.satisfactionStars}/5★
                        </div>
                        <div className="text-zinc-400">
                          {s.isFirstTime === 'sim' ? '1ª vez no estúdio' : 'Já participou antes'}
                          {' · '}
                          {s.authorizeImageAndClips ? 'Cortes autorizados' : 'Sem autorização de cortes'}
                        </div>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectBookingId(bk.id)}
                            className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#fa6607] hover:text-white cursor-pointer"
                          >
                            Carregar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickPdfFromRow(bk)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/45 bg-[#fa6607]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/25 cursor-pointer"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
