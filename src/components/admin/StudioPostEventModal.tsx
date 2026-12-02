import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  StudioBooking,
  StudioDelayOrigin,
  StudioOccurrenceType,
  StudioPostEventReport,
} from '../../types/fortmidia';

export const NO_OCCURRENCE_VALUE: StudioOccurrenceType =
  'Sem ocorrências (100% conforme previsto)';

export interface StudioOccurrenceOptionMeta {
  value: StudioOccurrenceType;
  shortLabel: string;
  category: 'none' | 'delay' | 'technical' | 'guest' | 'editorial';
}

export const STUDIO_OCCURRENCE_OPTIONS: StudioOccurrenceOptionMeta[] = [
  {
    value: 'Sem ocorrências (100% conforme previsto)',
    shortLabel: 'Sem ocorrências (100% OK)',
    category: 'none',
  },
  {
    value: 'Atraso no início do programa',
    shortLabel: 'Atraso no programa',
    category: 'delay',
  },
  {
    value: 'Atraso do convidado',
    shortLabel: 'Atraso do convidado',
    category: 'delay',
  },
  {
    value: 'Atraso do apresentador',
    shortLabel: 'Atraso do apresentador',
    category: 'delay',
  },
  {
    value: 'Problema técnico (Áudio/Microfone)',
    shortLabel: 'Técnico: Áudio/Mic',
    category: 'technical',
  },
  {
    value: 'Problema técnico (Vídeo/Câmera/Iluminação)',
    shortLabel: 'Técnico: Vídeo/Luz',
    category: 'technical',
  },
  {
    value: 'Problema técnico (Internet/Transmissão)',
    shortLabel: 'Técnico: Internet/Live',
    category: 'technical',
  },
  {
    value: 'Ausência / No-show de convidado',
    shortLabel: 'No-show de convidado',
    category: 'guest',
  },
  {
    value: 'Troca de pauta / convidado de última hora',
    shortLabel: 'Troca de última hora',
    category: 'editorial',
  },
  {
    value: 'Estouro de tempo de estúdio',
    shortLabel: 'Estouro de tempo',
    category: 'delay',
  },
];

export const STUDIO_DELAY_ORIGINS: StudioDelayOrigin[] = [
  'Nenhum',
  'Convidado',
  'Apresentador',
  'Equipe Técnica',
  'Programa Anterior',
];

const RATING_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Crítico',
  2: 'Regular',
  3: 'Bom',
  4: 'Muito Bom',
  5: 'Excelente',
};

const QUICK_DELAY_PRESETS = [10, 15, 20, 30, 45, 60];

export function isDelayOccurrence(occ: StudioOccurrenceType): boolean {
  return (
    occ === 'Atraso no início do programa' ||
    occ === 'Atraso do convidado' ||
    occ === 'Atraso do apresentador' ||
    occ === 'Estouro de tempo de estúdio'
  );
}

export function isTechnicalOccurrence(occ: StudioOccurrenceType): boolean {
  return (
    occ === 'Problema técnico (Áudio/Microfone)' ||
    occ === 'Problema técnico (Vídeo/Câmera/Iluminação)' ||
    occ === 'Problema técnico (Internet/Transmissão)'
  );
}

export function normalizeGuestName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractGuestTokens(raw: string): string[] {
  return raw
    .split(/[,;/|&]+|\s+e\s+/i)
    .map((part) => normalizeGuestName(part))
    .filter((token) => token.length >= 3);
}

export function formatIsoToBrShort(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function findPreviousGuestAppearances(
  guestInput: string,
  allBookings: StudioBooking[],
  excludeBookingId?: string
): StudioBooking[] {
  const inputTokens = extractGuestTokens(guestInput);
  if (inputTokens.length === 0) return [];

  return allBookings
    .filter((b) => {
      if (excludeBookingId && b.id === excludeBookingId) return false;
      const candidateRaw = b.postEventReport?.guestName || b.guestName || '';
      if (!candidateRaw.trim()) return false;
      const candidateTokens = extractGuestTokens(candidateRaw);
      if (candidateTokens.length === 0) return false;

      return inputTokens.some((tok) =>
        candidateTokens.some(
          (cand) =>
            cand === tok ||
            (tok.length >= 4 && cand.includes(tok)) ||
            (cand.length >= 4 && tok.includes(cand))
        )
      );
    })
    .sort((a, b) =>
      a.date === b.date ? b.startHour.localeCompare(a.startHour) : b.date.localeCompare(a.date)
    );
}

interface StarPickerProps {
  label: string;
  value: 1 | 2 | 3 | 4 | 5 | undefined;
  onChange: (val: 1 | 2 | 3 | 4 | 5 | undefined) => void;
  required?: boolean;
  size?: 'md' | 'sm';
}

const StarPicker: React.FC<StarPickerProps> = ({
  label,
  value,
  onChange,
  required = false,
  size = 'md',
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const displayVal = hovered ?? value ?? 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-zinc-300">
          {label}
          {required && <span className="text-[#fa6607]"> *</span>}
        </span>
        <div className="flex items-center gap-1.5">
          {value ? (
            <span className="font-mono text-[10px] font-semibold text-amber-300">
              {value}/5 · {RATING_LABELS[value]}
            </span>
          ) : (
            <span className="text-[10px] text-zinc-500">Opcional</span>
          )}
          {!required && value !== undefined && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1">
        {([1, 2, 3, 4, 5] as const).map((star) => {
          const active = star <= displayVal;
          return (
            <button
              key={star}
              type="button"
              onMouseEnter={() => setHovered(star)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onChange(star)}
              aria-label={`${label}: ${star} estrela${star > 1 ? 's' : ''}`}
              className={`rounded-md border p-1 transition-all cursor-pointer ${
                active
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-400'
                  : 'border-white/10 bg-[#0A0A0A] text-zinc-600 hover:border-amber-400/35 hover:text-amber-300'
              }`}
            >
              <Star
                className={size === 'md' ? 'h-5 w-5' : 'h-4 w-4'}
                fill={active ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface StudioPostEventModalProps {
  booking: StudioBooking;
  allBookings: StudioBooking[];
  operatorName: string;
  canSuperAdminDelete: boolean;
  onClose: () => void;
  onSave: (patch: Partial<StudioBooking>) => void;
}

export const StudioPostEventModal: React.FC<StudioPostEventModalProps> = ({
  booking,
  allBookings,
  operatorName,
  canSuperAdminDelete,
  onClose,
  onSave,
}) => {
  const existing = booking.postEventReport;

  const [guestName, setGuestName] = useState<string>(
    existing?.guestName ?? booking.guestName ?? ''
  );
  const [occurrences, setOccurrences] = useState<StudioOccurrenceType[]>(
    existing?.occurrences && existing.occurrences.length > 0
      ? existing.occurrences
      : [NO_OCCURRENCE_VALUE]
  );
  const [delayMinutes, setDelayMinutes] = useState<string>(
    existing?.delayMinutes !== undefined && existing.delayMinutes > 0
      ? String(existing.delayMinutes)
      : ''
  );
  const [delayOrigin, setDelayOrigin] = useState<StudioDelayOrigin>(
    existing?.delayOrigin ?? 'Nenhum'
  );
  const [technicalIssueDetail, setTechnicalIssueDetail] = useState<string>(
    existing?.technicalIssueDetail ?? ''
  );
  const [guestReturning, setGuestReturning] = useState<boolean>(
    existing?.guestReturning ?? false
  );
  const [guestPreviousVisitsCount, setGuestPreviousVisitsCount] = useState<string>(
    existing?.guestPreviousVisitsCount !== undefined
      ? String(existing.guestPreviousVisitsCount)
      : ''
  );
  const [guestPreviousPrograms, setGuestPreviousPrograms] = useState<string>(
    existing?.guestPreviousPrograms ?? ''
  );
  const [starRating, setStarRating] = useState<1 | 2 | 3 | 4 | 5>(existing?.starRating ?? 5);
  const [punctualityRating, setPunctualityRating] = useState<1 | 2 | 3 | 4 | 5 | undefined>(
    existing?.punctualityRating
  );
  const [technicalRating, setTechnicalRating] = useState<1 | 2 | 3 | 4 | 5 | undefined>(
    existing?.technicalRating
  );
  const [feedbackNotes, setFeedbackNotes] = useState<string>(existing?.feedbackNotes ?? '');
  const [actionTaken, setActionTaken] = useState<string>(existing?.actionTaken ?? '');
  const [markAsRecorded, setMarkAsRecorded] = useState<boolean>(booking.status !== 'Gravado');
  const [confirmClearReport, setConfirmClearReport] = useState<boolean>(false);

  const hasDelaySelected = useMemo(
    () => occurrences.some((o) => isDelayOccurrence(o)),
    [occurrences]
  );
  const hasTechnicalSelected = useMemo(
    () => occurrences.some((o) => isTechnicalOccurrence(o)),
    [occurrences]
  );

  const detectedPreviousVisits = useMemo(
    () => findPreviousGuestAppearances(guestName, allBookings, booking.id),
    [guestName, allBookings, booking.id]
  );

  const toggleOccurrence = (opt: StudioOccurrenceType) => {
    setOccurrences((prev) => {
      if (opt === NO_OCCURRENCE_VALUE) {
        return [NO_OCCURRENCE_VALUE];
      }

      const withoutNone = prev.filter((item) => item !== NO_OCCURRENCE_VALUE);
      const exists = withoutNone.includes(opt);
      const next = exists
        ? withoutNone.filter((item) => item !== opt)
        : [...withoutNone, opt];

      if (next.length === 0) {
        return [NO_OCCURRENCE_VALUE];
      }

      // Auto-suggest delay origin when user picks a specific delay chip
      if (!exists && delayOrigin === 'Nenhum') {
        if (opt === 'Atraso do convidado') setDelayOrigin('Convidado');
        else if (opt === 'Atraso do apresentador') setDelayOrigin('Apresentador');
      }

      return next;
    });
  };

  const handleApplyDetectedHistory = () => {
    if (detectedPreviousVisits.length === 0) return;
    setGuestReturning(true);
    setGuestPreviousVisitsCount(String(detectedPreviousVisits.length));
    const summary = detectedPreviousVisits
      .slice(0, 6)
      .map((b) => `${b.programOrClient} (${formatIsoToBrShort(b.date)})`)
      .join(' · ');
    setGuestPreviousPrograms(summary);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOccurrences: StudioOccurrenceType[] =
      occurrences.length > 0 ? occurrences : [NO_OCCURRENCE_VALUE];
    const parsedDelay = hasDelaySelected ? Math.max(0, Number(delayMinutes) || 0) : undefined;
    const parsedVisits = guestReturning
      ? Math.max(1, Number(guestPreviousVisitsCount) || detectedPreviousVisits.length || 1)
      : undefined;

    const trimmedGuest = guestName.trim();

    const report: StudioPostEventReport = {
      guestName: trimmedGuest || undefined,
      occurrences: cleanedOccurrences,
      delayMinutes: parsedDelay && parsedDelay > 0 ? parsedDelay : undefined,
      delayOrigin:
        hasDelaySelected && delayOrigin !== 'Nenhum' ? delayOrigin : undefined,
      technicalIssueDetail:
        hasTechnicalSelected && technicalIssueDetail.trim()
          ? technicalIssueDetail.trim()
          : undefined,
      guestReturning,
      guestPreviousVisitsCount: parsedVisits,
      guestPreviousPrograms:
        guestReturning && guestPreviousPrograms.trim()
          ? guestPreviousPrograms.trim()
          : undefined,
      starRating,
      punctualityRating,
      technicalRating,
      feedbackNotes: feedbackNotes.trim(),
      actionTaken: actionTaken.trim() || undefined,
      recordedBy: operatorName || 'Produção FortNews',
      recordedAt: new Date().toISOString(),
    };

    onSave({
      guestName: trimmedGuest || booking.guestName,
      status: markAsRecorded ? 'Gravado' : booking.status,
      postEventReport: report,
    });
  };

  const handleRemoveReport = () => {
    if (!canSuperAdminDelete) return;
    onSave({ postEventReport: undefined });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Registrar ocorrências e avaliação pós-gravação"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#121215] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-[#16161B] px-5 py-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#fa6607]">
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gestão Pós-Gravação · Ocorrências &amp; Avaliação</span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold text-white truncate">
              {booking.programOrClient}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              <span className="font-mono text-zinc-200">{formatIsoToBrShort(booking.date)}</span>
              <span>·</span>
              <span className="font-mono">
                {booking.startHour} ({booking.durationHours}h)
              </span>
              <span>·</span>
              <span>Apresentador: {booking.hostOrResponsible}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  booking.status === 'Gravado'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {booking.status}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de ocorrências"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. Convidado(s) & Recorrência */}
          <section className="rounded-xl border border-white/10 bg-[#0D0D10] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <UserCheck className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <span>Convidado(s) &amp; Histórico no Estúdio</span>
              </div>
              {guestReturning && (
                <span className="inline-flex items-center gap-1 rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                  <History className="h-3 w-3" aria-hidden="true" />
                  Convidado Recorrente
                </span>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Nome do(s) Convidado(s) deste Episódio
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Ex: Dr. Marcos Oliveira, Ana Paula Lima..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            {/* Automatic live detection of previous appearances */}
            {detectedPreviousVisits.length > 0 && (
              <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200">
                    <Sparkles className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    <span>
                      Detectamos {detectedPreviousVisits.length} participação
                      {detectedPreviousVisits.length === 1 ? '' : 'ões'} anterior
                      {detectedPreviousVisits.length === 1 ? '' : 'es'} no histórico do estúdio!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyDetectedHistory}
                    className="rounded-md bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    Aplicar histórico detectado
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {detectedPreviousVisits.slice(0, 5).map((prev) => (
                    <span
                      key={prev.id}
                      className="rounded border border-sky-400/30 bg-black/30 px-2 py-0.5 text-[10px] text-sky-100"
                    >
                      {prev.programOrClient} · {formatIsoToBrShort(prev.date)}
                      {prev.postEventReport?.guestName || prev.guestName
                        ? ` (${prev.postEventReport?.guestName || prev.guestName})`
                        : ''}
                    </span>
                  ))}
                  {detectedPreviousVisits.length > 5 && (
                    <span className="text-[10px] text-sky-300 self-center">
                      +{detectedPreviousVisits.length - 5} outra(s)
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={guestReturning}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setGuestReturning(checked);
                    if (checked && !guestPreviousVisitsCount) {
                      setGuestPreviousVisitsCount(
                        String(Math.max(1, detectedPreviousVisits.length))
                      );
                    }
                  }}
                  className="h-4 w-4 rounded border-white/25 bg-[#0A0A0A] accent-[#fa6607] cursor-pointer"
                />
                <span>
                  Este convidado já veio em outro programa ou em outras gravações?
                </span>
              </label>
            </div>

            {guestReturning && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 pt-1">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Nº de visitas anteriores
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={guestPreviousVisitsCount}
                    onChange={(e) => setGuestPreviousVisitsCount(e.target.value)}
                    placeholder="Ex: 2"
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-8">
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Programas / datas anteriores
                  </label>
                  <input
                    type="text"
                    value={guestPreviousPrograms}
                    onChange={(e) => setGuestPreviousPrograms(e.target.value)}
                    placeholder="Ex: FortNews Cast (12/03), Papo Empresarial (05/02)"
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </section>

          {/* 2. Ocorrências do Evento */}
          <section className="rounded-xl border border-white/10 bg-[#0D0D10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <AlertTriangle className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <span>Ocorrências do Evento</span>
              </div>
              <span className="text-[10px] text-zinc-400">
                Selecione uma ou mais ocorrências registradas durante a produção
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STUDIO_OCCURRENCE_OPTIONS.map((opt) => {
                const selected = occurrences.includes(opt.value);
                const selectedStyle =
                  opt.category === 'none'
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : opt.category === 'delay'
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                      : opt.category === 'technical'
                        ? 'border-red-500/60 bg-red-500/15 text-red-200'
                        : 'border-[#fa6607]/60 bg-[#fa6607]/15 text-[#ffbe94]';

                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleOccurrence(opt.value)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                      selected
                        ? selectedStyle
                        : 'border-white/10 bg-[#0A0A0A] text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                        selected
                          ? 'border-current bg-current/20 font-bold'
                          : 'border-white/20 bg-transparent'
                      }`}
                    >
                      {selected && '✓'}
                    </span>
                    <span className="leading-snug">{opt.value}</span>
                  </button>
                );
              })}
            </div>

            {/* Conditional Delay Details */}
            {hasDelaySelected && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                  <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Detalhamento de Atraso</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-medium text-amber-100/80 mb-1">
                      Tempo de Atraso (minutos)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={delayMinutes}
                      onChange={(e) => setDelayMinutes(e.target.value)}
                      placeholder="Ex: 15"
                      className="w-full rounded-lg border border-amber-400/30 bg-[#0A0A0A] px-3 py-1.5 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {QUICK_DELAY_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setDelayMinutes(String(mins))}
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] cursor-pointer ${
                            delayMinutes === String(mins)
                              ? 'border-amber-400 bg-amber-500/25 text-amber-100 font-semibold'
                              : 'border-white/15 bg-black/30 text-zinc-300 hover:border-amber-400/50'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-amber-100/80 mb-1">
                      Origem Principal do Atraso
                    </label>
                    <select
                      value={delayOrigin}
                      onChange={(e) => setDelayOrigin(e.target.value as StudioDelayOrigin)}
                      className="w-full rounded-lg border border-amber-400/30 bg-[#0A0A0A] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      {STUDIO_DELAY_ORIGINS.map((orig) => (
                        <option key={orig} value={orig}>
                          {orig}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Conditional Technical Issue Details */}
            {hasTechnicalSelected && (
              <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-200">
                  <Wrench className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                  <span>Detalhamento do Problema Técnico</span>
                </div>
                <input
                  type="text"
                  value={technicalIssueDetail}
                  onChange={(e) => setTechnicalIssueDetail(e.target.value)}
                  placeholder="Ex: Microfone 2 com ruído intermitente, queda de link 4G, ajuste de foco na câmera B..."
                  className="w-full rounded-lg border border-red-400/30 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-red-400 focus:outline-none"
                />
              </div>
            )}
          </section>

          {/* 3. Avaliação em Estrelas */}
          <section className="rounded-xl border border-white/10 bg-[#0D0D10] p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Star className="h-4 w-4 text-amber-400" fill="currentColor" aria-hidden="true" />
              <span>Avaliação do Programa em Estrelas</span>
            </div>

            <StarPicker
              label="Avaliação Geral do Programa"
              value={starRating}
              onChange={(v) => {
                if (v) setStarRating(v);
              }}
              required
              size="md"
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-white/10 pt-3">
              <StarPicker
                label="Pontualidade"
                value={punctualityRating}
                onChange={setPunctualityRating}
                size="sm"
              />
              <StarPicker
                label="Qualidade Técnica (Áudio/Vídeo)"
                value={technicalRating}
                onChange={setTechnicalRating}
                size="sm"
              />
            </div>
          </section>

          {/* 4. Feedback Qualitativo & Ação Corretiva */}
          <section className="rounded-xl border border-white/10 bg-[#0D0D10] p-4 space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                Feedback da Produção / Observações Pós-Evento
              </label>
              <textarea
                rows={3}
                value={feedbackNotes}
                onChange={(e) => setFeedbackNotes(e.target.value)}
                placeholder="Como foi a condução, engajamento do convidado, clima no estúdio, pontos positivos ou de melhoria..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none resize-y"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Ação Corretiva / Próximos Passos (opcional)
              </label>
              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder="Ex: Confirmar convidado com 24h de antecedência; revisar cabo XLR canal 2..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            {existing && (
              <div className="text-[10px] text-zinc-500 pt-1">
                Último registro por <strong className="text-zinc-300">{existing.recordedBy}</strong>{' '}
                em{' '}
                {new Date(existing.recordedAt).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 bg-[#16161B] px-5 py-3.5 space-y-3">
          {booking.status !== 'Gravado' && (
            <label className="inline-flex items-center gap-2 text-xs text-emerald-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={markAsRecorded}
                onChange={(e) => setMarkAsRecorded(e.target.checked)}
                className="h-4 w-4 rounded border-emerald-400/40 bg-[#0A0A0A] accent-emerald-500 cursor-pointer"
              />
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Marcar este agendamento automaticamente como &quot;Gravado&quot; ao salvar</span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {existing && canSuperAdminDelete ? (
              confirmClearReport ? (
                <div className="flex items-center gap-2 rounded-lg border border-red-500/45 bg-red-950/60 px-2.5 py-1.5">
                  <span className="text-[11px] font-medium text-red-200">
                    Remover esta avaliação?
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmClearReport(false)}
                    className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveReport}
                    className="rounded bg-red-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                  >
                    Sim, remover
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearReport(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-3 py-2 text-xs text-red-300 hover:bg-red-500/15 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remover Avaliação
                </button>
              )
            ) : (
              <span className="text-[11px] text-zinc-500">
                Responsável pelo registro: <strong className="text-zinc-300">{operatorName}</strong>
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Salvar Ocorrências &amp; Avaliação
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
