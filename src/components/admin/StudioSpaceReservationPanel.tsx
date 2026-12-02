import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarCheck2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Mic2,
  Phone,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import {
  PodcastShow,
  StudioBooking,
  StudioBookingRequesterType,
  TeamMember,
} from '../../types/fortmidia';
import { MediaFrame } from '../MediaFrame';
import { OFFICIAL_FORTNEWS_LOGO_URL } from '../FortMidiaLogo';

export const MIN_STUDIO_RESERVATION_DAYS = 5;

const RESERVATION_HOURS = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
];

const RESERVATION_DURATIONS = [
  { value: 1, label: '1 hora' },
  { value: 1.5, label: '1h30' },
  { value: 2, label: '2 horas' },
  { value: 2.5, label: '2h30' },
  { value: 3, label: '3 horas' },
  { value: 4, label: '4 horas' },
];

function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayLocalIso(): string {
  return formatLocalIso(new Date());
}

export function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return formatLocalIso(dt);
}

export function getDaysUntilIso(isoDate: string, fromIso = getTodayLocalIso()): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = isoDate.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86400000);
}

export function formatIsoToBrDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatEndHour(startHour: string, durationHours: number): string {
  const [h, m] = startHour.split(':').map(Number);
  const totalMin = (h || 0) * 60 + (m || 0) + Math.round(durationHours * 60);
  const endH = Math.floor(totalMin / 60) % 24;
  const endM = totalMin % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

/**
 * Comprime fotos de convidados no navegador (máx 520px, JPEG 0.78)
 * para manter o snapshot /api/state leve e rápido em produção.
 */
export function compressStudioImageFile(file: File, maxDimension = 520): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Imagem vazia.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          let targetW = img.naturalWidth || img.width;
          let targetH = img.naturalHeight || img.height;
          if (targetW > maxDimension || targetH > maxDimension) {
            const scale = Math.min(maxDimension / targetW, maxDimension / targetH);
            targetW = Math.max(1, Math.round(targetW * scale));
            targetH = Math.max(1, Math.round(targetH * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          resolve(compressed);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

interface StudioSpaceReservationPanelProps {
  studioBookings: StudioBooking[];
  podcastShows: PodcastShow[];
  activeOperator?: TeamMember;
  isStudioManager?: boolean;
  lockedRequesterType?: 'Apresentador' | 'Cliente';
  publicMode?: boolean;
  onAddBooking: (booking: Omit<StudioBooking, 'id'>) => { ok: boolean; error?: string };
  onUpdateBooking?: (
    id: string,
    patch: Partial<Omit<StudioBooking, 'id'>>
  ) => { ok: boolean; error?: string };
  onConfirmStatus?: (id: string, status: StudioBooking['status']) => void;
  onJumpToDate?: (isoDate: string) => void;
  onSuccess?: (message: string) => void;
}

export const StudioSpaceReservationPanel: React.FC<StudioSpaceReservationPanelProps> = ({
  studioBookings,
  podcastShows,
  activeOperator,
  isStudioManager = false,
  lockedRequesterType,
  publicMode = false,
  onAddBooking,
  onUpdateBooking,
  onConfirmStatus,
  onJumpToDate,
  onSuccess,
}) => {
  const todayIso = useMemo(() => getTodayLocalIso(), []);
  const minAllowedIso = useMemo(
    () => addDaysToIso(todayIso, MIN_STUDIO_RESERVATION_DAYS),
    [todayIso]
  );

  const isHostOperator = activeOperator?.role === 'Apresentador';
  const isClientOperator = activeOperator?.role === 'Cliente / Anunciante';

  const matchedHostShow = useMemo(() => {
    if (!activeOperator) return undefined;
    const opName = activeOperator.name.toLowerCase();
    const firstWord = opName.split(/\s+/)[0] || '';
    return podcastShows.find(
      (s) =>
        s.host.toLowerCase().includes(opName) ||
        opName.includes(s.host.toLowerCase()) ||
        (firstWord.length >= 4 && s.host.toLowerCase().includes(firstWord))
    );
  }, [activeOperator, podcastShows]);

  const initialRequesterType: 'Apresentador' | 'Cliente' =
    lockedRequesterType ??
    (isClientOperator ? 'Cliente' : isHostOperator ? 'Apresentador' : 'Apresentador');

  const [requesterType, setRequesterType] = useState<'Apresentador' | 'Cliente'>(
    initialRequesterType
  );
  const [selectedShowId, setSelectedShowId] = useState<string>(
    initialRequesterType === 'Apresentador' && matchedHostShow ? matchedHostShow.id : ''
  );
  const [date, setDate] = useState<string>(minAllowedIso);
  const [startHour, setStartHour] = useState<string>(
    initialRequesterType === 'Apresentador' ? '16:00' : '14:00'
  );
  const [durationHours, setDurationHours] = useState<number>(2);
  const [programOrClient, setProgramOrClient] = useState<string>(
    initialRequesterType === 'Apresentador' && matchedHostShow
      ? matchedHostShow.title
      : isClientOperator
        ? activeOperator?.linkedClientName || activeOperator?.name || ''
        : ''
  );
  const [hostOrResponsible, setHostOrResponsible] = useState<string>(
    activeOperator?.name || ''
  );
  const [requesterContact, setRequesterContact] = useState<string>(
    activeOperator?.phone || ''
  );
  const [guestName, setGuestName] = useState<string>('');
  const [guestPhotoUrl, setGuestPhotoUrl] = useState<string>('');
  const [episodeTheme, setEpisodeTheme] = useState<string>('');
  const [episodeDescription, setEpisodeDescription] = useState<string>('');
  const [bypassAdvanceLimit, setBypassAdvanceLimit] = useState<boolean>(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [formSuccess, setFormSuccess] = useState<string>('');
  const [editingReservationId, setEditingReservationId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<'mine' | 'all'>(
    isHostOperator || isClientOperator ? 'mine' : 'all'
  );

  const daysAhead = useMemo(() => getDaysUntilIso(date, todayIso), [date, todayIso]);
  const violatesAdvanceRule = daysAhead < MIN_STUDIO_RESERVATION_DAYS && !(isStudioManager && bypassAdvanceLimit);

  const occupiedSlotsOnDate = useMemo(
    () =>
      studioBookings
        .filter((b) => b.date === date && b.id !== editingReservationId)
        .sort((a, b) => a.startHour.localeCompare(b.startHour)),
    [studioBookings, date, editingReservationId]
  );

  const handleSelectShow = (showId: string) => {
    setSelectedShowId(showId);
    const show = podcastShows.find((s) => s.id === showId);
    if (show) {
      setProgramOrClient(show.title);
      setHostOrResponsible(show.host);
    }
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      setFormError('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
      return;
    }
    setUploadingPhoto(true);
    setFormError('');
    try {
      const compressed = await compressStudioImageFile(file, 520);
      setGuestPhotoUrl(compressed);
    } catch {
      setFormError('Não foi possível processar a foto do convidado. Tente outra imagem.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const resetForm = () => {
    setEditingReservationId(null);
    setDate(minAllowedIso);
    setGuestName('');
    setGuestPhotoUrl('');
    setEpisodeTheme('');
    setEpisodeDescription('');
    setFormError('');
    if (!lockedRequesterType && !isHostOperator && !isClientOperator) {
      setSelectedShowId('');
      setProgramOrClient('');
    }
  };

  const handleStartEditReservation = (bk: StudioBooking) => {
    setEditingReservationId(bk.id);
    setRequesterType(bk.requesterType === 'Cliente' ? 'Cliente' : 'Apresentador');
    setSelectedShowId(bk.podcastShowId || '');
    setDate(bk.date);
    setStartHour(bk.startHour);
    setDurationHours(bk.durationHours);
    setProgramOrClient(bk.programOrClient);
    setHostOrResponsible(bk.hostOrResponsible);
    setRequesterContact(bk.requesterContact || activeOperator?.phone || '');
    setGuestName(bk.guestName || bk.postEventReport?.guestName || '');
    setGuestPhotoUrl(bk.guestPhotoUrl || '');
    setEpisodeTheme(bk.episodeTheme || '');
    setEpisodeDescription(bk.episodeDescription || '');
    setFormError('');
    setFormSuccess('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!date) {
      setFormError('Selecione a data desejada para a gravação.');
      return;
    }

    if (violatesAdvanceRule) {
      setFormError(
        `A reserva do espaço deve ser feita com pelo menos ${MIN_STUDIO_RESERVATION_DAYS} dias de antecedência (até ${MIN_STUDIO_RESERVATION_DAYS} dias antes da gravação). Escolha uma data a partir de ${formatIsoToBrDate(minAllowedIso)}.`
      );
      return;
    }

    if (!programOrClient.trim()) {
      setFormError(
        requesterType === 'Apresentador'
          ? 'Informe o nome do programa.'
          : 'Informe o nome da empresa ou cliente.'
      );
      return;
    }

    if (!hostOrResponsible.trim()) {
      setFormError('Informe o nome do apresentador ou responsável.');
      return;
    }

    if (!guestName.trim()) {
      setFormError('Informe o nome do convidado do episódio.');
      return;
    }

    if (!episodeTheme.trim()) {
      setFormError('Informe o tema / pauta do episódio.');
      return;
    }

    if (!episodeDescription.trim()) {
      setFormError('Informe a descrição / sinopse do episódio.');
      return;
    }

    const matchedShow = selectedShowId
      ? podcastShows.find((s) => s.id === selectedShowId)
      : undefined;
    const isOfficial = requesterType === 'Apresentador' && Boolean(matchedShow || !isClientOperator);
    const effectiveBookingType: StudioBooking['bookingType'] =
      requesterType === 'Cliente' ? 'Locação Avulsa' : isOfficial ? 'Grade Oficial (16h–20h)' : 'Locação Avulsa';
    const effectiveRequesterType: StudioBookingRequesterType = requesterType;

    if (editingReservationId && onUpdateBooking) {
      const res = onUpdateBooking(editingReservationId, {
        date,
        startHour,
        durationHours,
        programOrClient: programOrClient.trim(),
        bookingType: effectiveBookingType,
        hostOrResponsible: hostOrResponsible.trim(),
        guestName: guestName.trim(),
        guestPhotoUrl: guestPhotoUrl.trim() || undefined,
        episodeTheme: episodeTheme.trim(),
        episodeDescription: episodeDescription.trim(),
        requesterType: effectiveRequesterType,
        requesterName: activeOperator?.name || hostOrResponsible.trim(),
        requesterContact: requesterContact.trim() || undefined,
        hourlyRate: effectiveBookingType === 'Locação Avulsa' ? 300 : 0,
        podcastShowId: matchedShow?.id || undefined,
        programLogoUrl: matchedShow?.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
      });

      if (!res.ok) {
        setFormError(res.error || 'Conflito de horário detectado para esta data.');
        return;
      }

      const msg = `Reserva de "${programOrClient.trim()}" (${formatIsoToBrDate(date)} às ${startHour}) atualizada com convidado, foto, tema e descrição.`;
      setFormSuccess(msg);
      resetForm();
      onSuccess?.(msg);
      return;
    }

    const res = onAddBooking({
      date,
      startHour,
      durationHours,
      programOrClient: programOrClient.trim(),
      bookingType: effectiveBookingType,
      hostOrResponsible: hostOrResponsible.trim(),
      guestName: guestName.trim(),
      guestPhotoUrl: guestPhotoUrl.trim() || undefined,
      episodeTheme: episodeTheme.trim(),
      episodeDescription: episodeDescription.trim(),
      requesterType: effectiveRequesterType,
      requesterName: activeOperator?.name || hostOrResponsible.trim(),
      requesterContact: requesterContact.trim() || undefined,
      requestedAt: new Date().toISOString(),
      hourlyRate: effectiveBookingType === 'Locação Avulsa' ? 300 : 0,
      status: isStudioManager ? 'Confirmado' : 'Reservado',
      podcastShowId: matchedShow?.id || undefined,
      programLogoUrl: matchedShow?.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
    });

    if (!res.ok) {
      setFormError(res.error || 'Horário indisponível nesta data.');
      return;
    }

    const msg = `Espaço reservado para ${formatIsoToBrDate(date)} às ${startHour} · Convidado: ${guestName.trim()} (${episodeTheme.trim()}).`;
    setFormSuccess(msg);
    resetForm();
    onSuccess?.(msg);
  };

  /* ---------------- Reservations Feed (Admin / Host / Client) ---------------- */
  const visibleReservations = useMemo(() => {
    const opName = (activeOperator?.name || '').trim().toLowerCase();
    const opClient = (activeOperator?.linkedClientName || '').trim().toLowerCase();

    const base = studioBookings.filter((b) => {
      const hasRichReservationInfo = Boolean(
        b.requesterType || b.guestName || b.guestPhotoUrl || b.episodeTheme || b.episodeDescription
      );
      if (isClientOperator) {
        const matchesClient =
          (opClient &&
            (b.programOrClient.toLowerCase().includes(opClient) ||
              (b.requesterName || '').toLowerCase().includes(opClient))) ||
          (opName &&
            (b.hostOrResponsible.toLowerCase().includes(opName) ||
              (b.requesterName || '').toLowerCase().includes(opName) ||
              b.programOrClient.toLowerCase().includes(opName)));
        return matchesClient;
      }
      if (listFilter === 'mine' && opName) {
        return (
          b.hostOrResponsible.toLowerCase().includes(opName) ||
          (b.requesterName || '').toLowerCase().includes(opName) ||
          (matchedHostShow && b.podcastShowId === matchedHostShow.id)
        );
      }
      return hasRichReservationInfo || b.status === 'Reservado';
    });

    return [...base].sort((a, b) =>
      a.date === b.date ? a.startHour.localeCompare(b.startHour) : b.date.localeCompare(a.date)
    );
  }, [studioBookings, activeOperator, isClientOperator, listFilter, matchedHostShow]);

  return (
    <div className={publicMode ? 'space-y-4' : 'grid grid-cols-1 gap-6 xl:grid-cols-12'}>
      {/* Left: Reservation Form */}
      <form
        onSubmit={handleSubmit}
        className={`${
          publicMode ? 'w-full' : 'xl:col-span-6'
        } rounded-xl border border-white/10 bg-[#121215] p-5 space-y-4 self-start`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#fa6607]">
              <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {editingReservationId
                  ? 'Atualizar Dados da Reserva de Estúdio'
                  : 'Reserva Antecipada de Espaço · Estúdio Podcast'}
              </span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold text-white">
              {editingReservationId
                ? 'Editar Convidado, Foto, Tema & Descrição'
                : 'Agendar Espaço com Convidado, Foto, Tema & Descrição'}
            </h3>
          </div>
          {editingReservationId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/5 cursor-pointer"
            >
              <X className="h-3 w-3" />
              Cancelar Edição
            </button>
          )}
        </div>

        {/* 5-Day Advance Notice Policy Banner */}
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
            violatesAdvanceRule
              ? 'border-red-500/45 bg-red-950/40 text-red-200'
              : 'border-[#fa6607]/35 bg-[#fa6607]/10 text-zinc-100'
          }`}
        >
          <Clock
            className={`h-4 w-4 shrink-0 mt-0.5 ${
              violatesAdvanceRule ? 'text-red-400' : 'text-[#fa6607]'
            }`}
            aria-hidden="true"
          />
          <div className="space-y-1 flex-1">
            <div className="font-semibold">
              Regra de Antecedência: reserve até {MIN_STUDIO_RESERVATION_DAYS} dias antes da
              gravação
            </div>
            <p className="text-[11px] opacity-90">
              Para garantir produção, artes de divulgação e check-in do convidado, selecione uma
              data a partir de{' '}
              <strong className="font-mono text-white">{formatIsoToBrDate(minAllowedIso)}</strong>{' '}
              ({daysAhead >= 0 ? `${daysAhead} dia(s) de antecedência` : 'data no passado'}).
            </p>
            {isStudioManager && (
              <label className="inline-flex items-center gap-1.5 pt-1 text-[11px] text-amber-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bypassAdvanceLimit}
                  onChange={(e) => setBypassAdvanceLimit(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#fa6607] cursor-pointer"
                />
                <span>Liberar exceção com menos de 5 dias (Diretoria / Produção)</span>
              </label>
            )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/45 bg-red-500/10 px-3 py-2.5 text-xs text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {formSuccess && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
            <span>{formSuccess}</span>
          </div>
        )}

        {/* Requester Profile Selector (Apresentador vs Cliente) */}
        {!lockedRequesterType && !isHostOperator && !isClientOperator ? (
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Perfil do Solicitante
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRequesterType('Apresentador');
                  setStartHour('16:00');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  requesterType === 'Apresentador'
                    ? 'border-[#fa6607] bg-[#fa6607]/20 text-white'
                    : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                }`}
              >
                <Mic2 className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                Apresentador
              </button>
              <button
                type="button"
                onClick={() => {
                  setRequesterType('Cliente');
                  setSelectedShowId('');
                  setStartHour('14:00');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  requesterType === 'Cliente'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-white'
                    : 'border-white/15 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                }`}
              >
                <User className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Cliente (Locação)
              </button>
            </div>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-1.5 text-[11px] text-zinc-300">
            <UserCheck className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            <span>
              Reservando como{' '}
              <strong className="text-white">
                {requesterType === 'Apresentador' ? 'Apresentador' : 'Cliente / Anunciante'}
              </strong>
              {activeOperator?.name ? ` (${activeOperator.name})` : ''}
            </span>
          </div>
        )}

        {/* Official Show quick-fill for Apresentador */}
        {requesterType === 'Apresentador' && podcastShows.length > 0 && (
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Vincular Programa da Grade Oficial (opcional)
            </label>
            <select
              value={selectedShowId}
              onChange={(e) => handleSelectShow(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="">— Programa personalizado ou especial —</option>
              {podcastShows.map((show) => (
                <option key={show.id} value={show.id}>
                  {show.title} · {show.daySlot} ({show.host})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Date, Start Hour & Duration */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Data da Gravação *
            </label>
            <input
              type="date"
              min={isStudioManager && bypassAdvanceLimit ? undefined : minAllowedIso}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Horário de Início *
            </label>
            <select
              value={startHour}
              onChange={(e) => setStartHour(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              {RESERVATION_HOURS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">Duração *</label>
            <select
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              {RESERVATION_DURATIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Availability Strip for Chosen Date */}
        <div className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
              <Calendar className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
              Ocupação em {formatIsoToBrDate(date)}:
            </span>
            <span className="font-mono text-[10px] text-zinc-400">
              Seu bloco: {startHour}–{formatEndHour(startHour, durationHours)}
            </span>
          </div>
          {occupiedSlotsOnDate.length === 0 ? (
            <div className="mt-1 text-emerald-400 font-medium">
              Dia totalmente livre no estúdio até o momento.
            </div>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {occupiedSlotsOnDate.map((bk) => (
                <span
                  key={bk.id}
                  className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200"
                >
                  Ocupado: {bk.startHour}–{formatEndHour(bk.startHour, bk.durationHours)}
                  {!publicMode && !isClientOperator ? ` (${bk.programOrClient})` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Program / Client + Responsible + Contact */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              {requesterType === 'Apresentador' ? 'Nome do Programa *' : 'Empresa / Cliente *'}
            </label>
            <input
              type="text"
              value={programOrClient}
              onChange={(e) => setProgramOrClient(e.target.value)}
              placeholder={
                requesterType === 'Apresentador'
                  ? 'Ex: A Regra do Jogo / Podcast Especial'
                  : 'Ex: Clínica Vida / Auto Shopping Franco'
              }
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Apresentador / Responsável *
            </label>
            <input
              type="text"
              value={hostOrResponsible}
              onChange={(e) => setHostOrResponsible(e.target.value)}
              placeholder="Nome completo"
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
            WhatsApp / Telefone para Confirmação {requesterType === 'Cliente' ? '*' : '(opcional)'}
          </label>
          <div className="relative">
            <Phone
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={requesterContact}
              onChange={(e) => setRequesterContact(e.target.value)}
              placeholder="(11) 99999-0000"
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
          </div>
        </div>

        {/* Guest Details: Name, Photo, Theme, Description */}
        <div className="rounded-xl border border-[#fa6607]/30 bg-[#0D0D10] p-4 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <Sparkles className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            <span>Dados do Convidado &amp; Pauta do Episódio</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-start">
            {/* Guest Photo Upload & Preview */}
            <div className="sm:col-span-4 flex flex-col items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] p-3 text-center">
              <div className="relative h-24 w-24 overflow-hidden rounded-xl border border-white/15 bg-[#16161A] flex items-center justify-center">
                {guestPhotoUrl ? (
                  <MediaFrame
                    src={guestPhotoUrl}
                    alt={guestName || 'Foto do convidado'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Camera className="h-7 w-7 text-zinc-600" aria-hidden="true" />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <label className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/50 bg-[#fa6607]/15 px-2.5 py-1 text-[10px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/25 cursor-pointer">
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Processando...' : guestPhotoUrl ? 'Trocar Foto' : 'Enviar Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoFileChange(e)}
                    className="hidden"
                  />
                </label>
                {guestPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setGuestPhotoUrl('')}
                    title="Remover foto do convidado"
                    className="rounded-md border border-red-500/30 p-1 text-red-400 hover:bg-red-500/15 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <span className="text-[9px] text-zinc-500 leading-tight">
                Foto do convidado para arte &amp; divulgação
              </span>
            </div>

            {/* Guest Name, Photo URL & Episode Theme */}
            <div className="sm:col-span-8 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Nome do Convidado *
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Ex: Dr. Marcos Oliveira (Cardiologista)"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Ou cole a URL da Foto do Convidado (opcional)
                </label>
                <input
                  type="text"
                  value={guestPhotoUrl.startsWith('data:') ? '' : guestPhotoUrl}
                  onChange={(e) => setGuestPhotoUrl(e.target.value)}
                  placeholder={
                    guestPhotoUrl.startsWith('data:')
                      ? 'Foto enviada do dispositivo (pronta para salvar)'
                      : 'https://...'
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 font-mono text-[11px] text-zinc-300 placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Tema do Episódio / Pauta *
                </label>
                <input
                  type="text"
                  value={episodeTheme}
                  onChange={(e) => setEpisodeTheme(e.target.value)}
                  placeholder="Ex: Empreendedorismo no CIMBAJU e novas oportunidades em 2026"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Descrição / Sinopse do Programa *
            </label>
            <textarea
              rows={3}
              value={episodeDescription}
              onChange={(e) => setEpisodeDescription(e.target.value)}
              placeholder="Descreva os principais tópicos, perguntas-chave, objetivo da entrevista, Instagram do convidado e observações para a equipe técnica..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none resize-y"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
          <span className="text-zinc-400">
            {requesterType === 'Cliente' ? (
              <>
                Locação estimada:{' '}
                <strong className="font-mono text-white">
                  R$ {(durationHours * 300).toLocaleString('pt-BR')}
                </strong>
              </>
            ) : (
              <span>Reserva vinculada ao perfil de Apresentador</span>
            )}
          </span>
          <button
            type="submit"
            disabled={uploadingPhoto}
            className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-50 cursor-pointer"
          >
            <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
            {editingReservationId ? 'Salvar Alterações da Reserva' : 'Confirmar Reserva de Espaço'}
          </button>
        </div>
      </form>

      {/* Right: Upcoming & Submitted Space Reservations with Guest Photo, Theme & Description */}
      {!publicMode && (
        <div className="xl:col-span-6 rounded-xl border border-white/10 bg-[#111114] p-5 space-y-4 self-start">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <FileText className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <span>
                  {isClientOperator
                    ? `Minhas Reservas de Estúdio (${visibleReservations.length})`
                    : `Reservas com Convidado, Foto & Pauta (${visibleReservations.length})`}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Acompanhe o material enviado por apresentadores e clientes para produção e artes.
              </p>
            </div>

            {!isClientOperator && (
              <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0A0A] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setListFilter('mine')}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    listFilter === 'mine'
                      ? 'bg-[#fa6607] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Minhas
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('all')}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    listFilter === 'all'
                      ? 'bg-[#fa6607] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Todas
                </button>
              </div>
            )}
          </div>

          {visibleReservations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0A0A] py-10 px-4 text-center space-y-2">
              <Camera className="mx-auto h-7 w-7 text-zinc-600" aria-hidden="true" />
              <p className="text-xs text-zinc-400">
                Nenhuma reserva com pauta/convidado cadastrada neste filtro ainda.
              </p>
              <p className="text-[11px] text-zinc-500">
                Use o formulário ao lado para reservar o espaço com pelo menos 5 dias de
                antecedência.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
              {visibleReservations.map((bk) => {
                const daysLeft = getDaysUntilIso(bk.date, todayIso);
                const canEditThisBooking =
                  Boolean(onUpdateBooking) &&
                  (isStudioManager ||
                    (daysLeft >= MIN_STUDIO_RESERVATION_DAYS &&
                      (isHostOperator ||
                        isClientOperator ||
                        Boolean(activeOperator?.permissions?.canReserveStudio))));

                return (
                  <div
                    key={bk.id}
                    className="rounded-xl border border-white/10 bg-[#0A0A0A] p-3.5 space-y-3 hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      {/* Guest Photo */}
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#16161A] flex items-center justify-center">
                        {bk.guestPhotoUrl ? (
                          <MediaFrame
                            src={bk.guestPhotoUrl}
                            alt={bk.guestName || bk.programOrClient}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-6 w-6 text-zinc-600" aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-[#ff9d5c]">
                              {formatIsoToBrDate(bk.date)} · {bk.startHour}–
                              {formatEndHour(bk.startHour, bk.durationHours)}
                            </span>
                            {bk.requesterType && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                  bk.requesterType === 'Cliente'
                                    ? 'bg-[#D4AF37]/20 text-[#E6C868]'
                                    : 'bg-[#fa6607]/20 text-[#ff9d5c]'
                                }`}
                              >
                                {bk.requesterType}
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                                bk.status === 'Confirmado'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : bk.status === 'Gravado'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {bk.status}
                            </span>
                          </div>
                          {daysLeft >= 0 && (
                            <span className="font-mono text-[10px] text-zinc-400">
                              {daysLeft === 0 ? 'Hoje' : `em ${daysLeft}d`}
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-bold text-white">{bk.programOrClient}</div>
                        <div className="text-[11px] text-zinc-400">
                          Resp.: <span className="text-zinc-200">{bk.hostOrResponsible}</span>
                          {bk.guestName && (
                            <>
                              {' '}
                              · Convidado:{' '}
                              <strong className="text-sky-300">{bk.guestName}</strong>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {(bk.episodeTheme || bk.episodeDescription) && (
                      <div className="rounded-lg border border-white/10 bg-[#121215] p-2.5 space-y-1 text-[11px]">
                        {bk.episodeTheme && (
                          <div className="font-semibold text-white">
                            <span className="text-[#fa6607]">Tema:</span> {bk.episodeTheme}
                          </div>
                        )}
                        {bk.episodeDescription && (
                          <p className="text-zinc-300 leading-relaxed whitespace-pre-line">
                            {bk.episodeDescription}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                      <div className="text-zinc-500">
                        {bk.requesterContact ? `Contato: ${bk.requesterContact}` : bk.bookingType}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isStudioManager && bk.status === 'Reservado' && onConfirmStatus && (
                          <button
                            type="button"
                            onClick={() => onConfirmStatus(bk.id, 'Confirmado')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Confirmar Reserva
                          </button>
                        )}
                        {canEditThisBooking && (
                          <button
                            type="button"
                            onClick={() => handleStartEditReservation(bk)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/40 bg-[#fa6607]/10 px-2.5 py-1 text-[10px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/20 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            Editar Pauta
                          </button>
                        )}
                        {onJumpToDate && !isClientOperator && (
                          <button
                            type="button"
                            onClick={() => onJumpToDate(bk.date)}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/5 cursor-pointer"
                          >
                            Ver na Grade
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
