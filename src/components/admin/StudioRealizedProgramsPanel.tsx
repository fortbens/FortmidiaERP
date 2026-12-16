import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckSquare,
  Edit3,
  ExternalLink,
  FileText,
  Link2,
  Mic2,
  Radio,
  Save,
  Search,
  Square,
  Star,
  UserCheck,
} from 'lucide-react';
import { PodcastShow, StudioBooking } from '../../types/fortmidia';
import { MediaFrame } from '../MediaFrame';

type RealizedFilterMode = 'realized_all' | 'pending_air' | 'aired' | 'all_schedule';

interface StudioRealizedProgramsPanelProps {
  bookings: StudioBooking[];
  podcastShows: PodcastShow[];
  onToggleAired: (booking: StudioBooking) => void;
  onSaveAiredUrl: (bookingId: string, airedUrl: string) => void;
  onMarkRecorded: (booking: StudioBooking) => void;
  onOpenEdit: (booking: StudioBooking) => void;
  onOpenFeedback: (booking: StudioBooking) => void;
  onOpenRelease: (bookingId: string) => void;
  onJumpToDate: (isoDate: string) => void;
}

function formatIsoToBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatEndTime(startHour: string, durationHours: number): string {
  const [hh, mm] = startHour.split(':').map((n) => Number(n) || 0);
  const totalMin = hh * 60 + mm + Math.round(durationHours * 60);
  const endH = Math.floor(totalMin / 60) % 24;
  const endM = totalMin % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

export const StudioRealizedProgramsPanel: React.FC<StudioRealizedProgramsPanelProps> = ({
  bookings,
  podcastShows,
  onToggleAired,
  onSaveAiredUrl,
  onMarkRecorded,
  onOpenEdit,
  onOpenFeedback,
  onOpenRelease,
  onJumpToDate,
}) => {
  const [filterMode, setFilterMode] = useState<RealizedFilterMode>('realized_all');
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState<string>('Todos');
  const [linkDrafts, setLinkDrafts] = useState<Record<string, string>>({});
  const [savedLinkId, setSavedLinkId] = useState<string | null>(null);

  const resolveShow = (bk: StudioBooking): PodcastShow | undefined => {
    if (bk.podcastShowId) {
      const byId = podcastShows.find((s) => s.id === bk.podcastShowId);
      if (byId) return byId;
    }
    const lower = bk.programOrClient.toLowerCase();
    return podcastShows.find((s) => lower.includes(s.title.toLowerCase()));
  };

  const realizedList = useMemo(
    () => bookings.filter((b) => b.status === 'Gravado' || Boolean(b.aired)),
    [bookings]
  );

  const airedCount = useMemo(
    () => bookings.filter((b) => Boolean(b.aired)).length,
    [bookings]
  );

  const pendingAirCount = useMemo(
    () => bookings.filter((b) => b.status === 'Gravado' && !b.aired).length,
    [bookings]
  );

  const scheduledNotYetRecordedCount = useMemo(
    () => bookings.filter((b) => b.status !== 'Gravado' && !b.aired).length,
    [bookings]
  );

  const airedPct =
    realizedList.length > 0 ? Math.round((airedCount / realizedList.length) * 100) : 0;

  const programNames = useMemo(() => {
    const names = new Set<string>();
    podcastShows.forEach((s) => {
      if (s.title.trim()) names.add(s.title.trim());
    });
    bookings.forEach((b) => {
      if (b.programOrClient.trim()) names.add(b.programOrClient.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [podcastShows, bookings]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      filterMode === 'realized_all'
        ? realizedList
        : filterMode === 'pending_air'
          ? bookings.filter((b) => b.status === 'Gravado' && !b.aired)
          : filterMode === 'aired'
            ? bookings.filter((b) => Boolean(b.aired))
            : bookings;

    return base
      .filter((b) => {
        if (programFilter !== 'Todos' && b.programOrClient.trim() !== programFilter) {
          return false;
        }
        if (!q) return true;
        return (
          b.programOrClient.toLowerCase().includes(q) ||
          b.hostOrResponsible.toLowerCase().includes(q) ||
          (b.guestName ?? '').toLowerCase().includes(q) ||
          (b.episodeTheme ?? '').toLowerCase().includes(q) ||
          formatIsoToBr(b.date).includes(q)
        );
      })
      .sort((a, b) =>
        a.date === b.date ? b.startHour.localeCompare(a.startHour) : b.date.localeCompare(a.date)
      );
  }, [bookings, realizedList, filterMode, programFilter, search]);

  const handleSaveLink = (bk: StudioBooking) => {
    const draftValue = (linkDrafts[bk.id] ?? bk.airedUrl ?? '').trim();
    onSaveAiredUrl(bk.id, draftValue);
    setSavedLinkId(bk.id);
    window.setTimeout(() => {
      setSavedLinkId((curr) => (curr === bk.id ? null : curr));
    }, 2400);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Programas Realizados</span>
            <Mic2 className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {realizedList.length}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">
            Episódios gravados ou confirmados no ar
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-emerald-300">
            <span className="font-semibold">Já Foram para o Ar</span>
            <Radio className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {airedCount}
            </span>
            <span className="font-mono text-xs font-semibold text-emerald-300/80">
              ({airedPct}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${airedPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-amber-300">
            <span className="font-semibold">Aguardando ir para o Ar</span>
            <CheckSquare className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-300 tabular-nums">
            {pendingAirCount}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">
            Gravados ainda sem tique de exibição
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Agendados / Confirmados</span>
            <CalendarDays className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-sky-300 tabular-nums">
            {scheduledNotYetRecordedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">
            Use &ldquo;Toda a Agenda&rdquo; para ticar ao vivo
          </div>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Programas Realizados &amp; Controle &ldquo;Foi para o Ar&rdquo;
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Tique a caixa <strong className="text-emerald-300">Foi para o Ar</strong> assim que o
              programa for exibido ao vivo ou publicado no YouTube/redes. Você também pode salvar o
              link do episódio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'realized_all', label: `Realizados (${realizedList.length})` },
                { id: 'pending_air', label: `Aguardando Ar (${pendingAirCount})` },
                { id: 'aired', label: `Foram para o Ar (${airedCount})` },
                { id: 'all_schedule', label: `Toda a Agenda (${bookings.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-[#fa6607] text-white'
                    : 'border border-white/10 bg-[#0A0A0A] text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por programa, apresentador, convidado, tema ou data..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por programa"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none sm:w-64"
          >
            <option value="Todos">Todos os Programas</option>
            {programNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Realized Programs Checklist Cards */}
      {filteredBookings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#121215] p-8 text-center space-y-2.5">
          <p className="text-xs text-zinc-400">
            {filterMode === 'realized_all'
              ? 'Ainda não há programas marcados como Gravado ou Foi para o Ar com este filtro.'
              : 'Nenhum programa encontrado para este filtro.'}
          </p>
          {filterMode !== 'all_schedule' && bookings.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterMode('all_schedule')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/15 px-3.5 py-2 text-xs font-semibold text-orange-200 hover:bg-[#fa6607]/25 cursor-pointer"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Mostrar Toda a Agenda ({bookings.length}) para marcar os realizados
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((bk) => {
            const matchedShow = resolveShow(bk);
            const logo = bk.programLogoUrl || matchedShow?.programLogoUrl;
            const isAired = Boolean(bk.aired);
            const isRecorded = bk.status === 'Gravado';
            const linkVal = linkDrafts[bk.id] ?? bk.airedUrl ?? '';
            const linkDirty = linkVal.trim() !== (bk.airedUrl ?? '').trim();

            return (
              <div
                key={bk.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isAired
                    ? 'border-emerald-500/45 bg-emerald-950/15'
                    : isRecorded
                      ? 'border-amber-500/30 bg-[#121215]'
                      : 'border-white/10 bg-[#121215]'
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  {/* Left: Checkbox + Logo + Details */}
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    {/* Prominent "Foi para o Ar" Tick Button */}
                    <button
                      type="button"
                      onClick={() => onToggleAired(bk)}
                      aria-pressed={isAired}
                      title={
                        isAired
                          ? 'Clique para desmarcar "Foi para o Ar"'
                          : 'Clique para ticar que este programa foi para o ar'
                      }
                      className={`mt-0.5 inline-flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-[11px] font-bold transition-all cursor-pointer shrink-0 min-w-[116px] ${
                        isAired
                          ? 'border-emerald-400 bg-emerald-600 text-white shadow-[0_0_16px_rgba(16,185,129,0.3)] hover:bg-emerald-500'
                          : 'border-white/20 bg-[#0A0A0A] text-zinc-200 hover:border-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-200'
                      }`}
                    >
                      {isAired ? (
                        <CheckSquare className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Square className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                      )}
                      <span>{isAired ? 'Foi para o Ar' : 'Marcar No Ar'}</span>
                    </button>

                    {/* Logo */}
                    {logo ? (
                      <MediaFrame
                        src={logo}
                        alt={bk.programOrClient}
                        className="h-12 w-12 rounded-xl object-contain border border-white/15 bg-black p-1 shrink-0"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/70 text-[#fa6607]">
                        <Mic2 className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}

                    {/* Info */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#ff9d5c] tabular-nums">
                          {formatIsoToBr(bk.date)} · {bk.startHour}–
                          {formatEndTime(bk.startHour, bk.durationHours)}
                        </span>
                        {isAired ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            <Radio className="h-2.5 w-2.5" aria-hidden="true" />
                            NO AR
                            {bk.airedAt ? ` · ${bk.airedAt}` : ''}
                            {bk.airedBy ? ` · por ${bk.airedBy}` : ''}
                          </span>
                        ) : isRecorded ? (
                          <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            Gravado · Aguardando ir para o Ar
                          </span>
                        ) : (
                          <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                            {bk.status}
                          </span>
                        )}
                      </div>

                      <div className="font-display text-sm font-bold text-white">
                        {bk.programOrClient}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                        <span>
                          Apresentador:{' '}
                          <strong className="font-medium text-zinc-200">
                            {bk.hostOrResponsible}
                          </strong>
                        </span>
                        {(bk.postEventReport?.guestName || bk.guestName) && (
                          <span className="inline-flex items-center gap-1 text-sky-300">
                            <UserCheck className="h-3 w-3" aria-hidden="true" />
                            Convidado: {bk.postEventReport?.guestName || bk.guestName}
                          </span>
                        )}
                      </div>

                      {bk.episodeTheme && (
                        <div className="text-[11px] text-zinc-300">
                          <span className="font-semibold text-[#fa6607]">Tema:</span>{' '}
                          {bk.episodeTheme}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!isRecorded && !isAired && (
                      <button
                        type="button"
                        onClick={() => onMarkRecorded(bk)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Marcar Gravado
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFeedback(bk)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                        bk.postEventReport
                          ? 'border-amber-400/45 bg-amber-400/15 text-amber-200'
                          : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-amber-400/50'
                      }`}
                    >
                      <Star
                        className="h-3 w-3 text-amber-400"
                        fill={bk.postEventReport ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                      {bk.postEventReport ? `${bk.postEventReport.starRating}★` : 'Avaliar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenRelease(bk.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                        bk.guestAuthorizationSurvey
                          ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-emerald-400/50'
                      }`}
                    >
                      <FileText className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      Termo PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEdit(bk)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#fa6607]/40 bg-[#fa6607]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToDate(bk.date)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <CalendarDays className="h-3 w-3" aria-hidden="true" />
                      Ver na Grade
                    </button>
                  </div>
                </div>

                {/* Optional Link when Aired / Recorded */}
                <div className="mt-3 pt-3 border-t border-white/10 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Link2
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                      aria-hidden="true"
                    />
                    <input
                      type="url"
                      value={linkVal}
                      onChange={(e) =>
                        setLinkDrafts((prev) => ({ ...prev, [bk.id]: e.target.value }))
                      }
                      placeholder="Link do episódio no ar (YouTube, Instagram Reels, Facebook... opcional)"
                      className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] pl-8 pr-3 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSaveLink(bk)}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                        linkDirty
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'border border-white/15 bg-[#0A0A0A] text-zinc-300 hover:bg-white/5'
                      }`}
                    >
                      {savedLinkId === bk.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                          Link Salvo
                        </>
                      ) : (
                        <>
                          <Save className="h-3 w-3" aria-hidden="true" />
                          Salvar Link
                        </>
                      )}
                    </button>
                    {bk.airedUrl && (
                      <a
                        href={bk.airedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        Abrir Vídeo
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
