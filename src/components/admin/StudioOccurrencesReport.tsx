import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Filter,
  History,
  Printer,
  RotateCcw,
  Search,
  Star,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { StudioBooking, StudioOccurrenceType } from '../../types/fortmidia';
import { FloatingHorizontalScroll } from '../FloatingHorizontalScroll';
import {
  NO_OCCURRENCE_VALUE,
  STUDIO_OCCURRENCE_OPTIONS,
  extractGuestTokens,
  formatIsoToBrShort,
  isDelayOccurrence,
  isTechnicalOccurrence,
  normalizeGuestName,
} from './StudioPostEventModal';

interface StudioOccurrencesReportProps {
  bookings: StudioBooking[];
  weekDateSet: Set<string>;
  activeMonthKey: string;
  weekLabel: string;
  monthLabel: string;
  onOpenFeedback: (booking: StudioBooking) => void;
  onJumpToDate: (isoDate: string) => void;
}

type PeriodFilter = 'all' | 'month' | 'week' | 'custom';
type OccurrenceFilter =
  | 'all'
  | 'with_issues'
  | 'delays'
  | 'technical'
  | 'clean'
  | StudioOccurrenceType;
type ReturningFilter = 'all' | 'returning' | 'first_time';
type RatingFilter = 'all' | '5' | '4plus' | '3orless';

function escapeCsvCell(raw: string | number | undefined | null): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",;\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function renderStarsInline(rating: number): React.ReactNode {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-400" aria-label={`${rating} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className="h-3 w-3"
          fill={i <= rounded ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export const StudioOccurrencesReport: React.FC<StudioOccurrencesReportProps> = ({
  bookings,
  weekDateSet,
  activeMonthKey,
  weekLabel,
  monthLabel,
  onOpenFeedback,
  onJumpToDate,
}) => {
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [programFilter, setProgramFilter] = useState<string>('ALL');
  const [occurrenceFilter, setOccurrenceFilter] = useState<OccurrenceFilter>('all');
  const [returningFilter, setReturningFilter] = useState<ReturningFilter>('all');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [includeUnevaluatedInTable, setIncludeUnevaluatedInTable] = useState<boolean>(false);

  const uniquePrograms = useMemo(() => {
    const set = new Set<string>();
    bookings.forEach((b) => {
      if (b.programOrClient.trim()) set.add(b.programOrClient.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [bookings]);

  const bookingsInPeriod = useMemo(() => {
    return bookings
      .filter((b) => {
        if (periodFilter === 'week') return weekDateSet.has(b.date);
        if (periodFilter === 'month') return b.date.startsWith(activeMonthKey);
        if (periodFilter === 'custom') {
          if (dateFrom && b.date < dateFrom) return false;
          if (dateTo && b.date > dateTo) return false;
        }
        return true;
      })
      .filter((b) => programFilter === 'ALL' || b.programOrClient.trim() === programFilter)
      .sort((a, b) =>
        a.date === b.date ? b.startHour.localeCompare(a.startHour) : b.date.localeCompare(a.date)
      );
  }, [bookings, periodFilter, weekDateSet, activeMonthKey, dateFrom, dateTo, programFilter]);

  const pendingRecordedBookings = useMemo(
    () => bookingsInPeriod.filter((b) => b.status === 'Gravado' && !b.postEventReport),
    [bookingsInPeriod]
  );

  const evaluatedInScope = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookingsInPeriod.filter((b) => {
      const rep = b.postEventReport;
      if (!rep) return false;

      const adverseOccurrences = rep.occurrences.filter((o) => o !== NO_OCCURRENCE_VALUE);
      const hasDelay = adverseOccurrences.some((o) => isDelayOccurrence(o));
      const hasTech = adverseOccurrences.some((o) => isTechnicalOccurrence(o));
      const isClean = adverseOccurrences.length === 0;

      if (occurrenceFilter === 'with_issues' && isClean) return false;
      if (occurrenceFilter === 'delays' && !hasDelay) return false;
      if (occurrenceFilter === 'technical' && !hasTech) return false;
      if (occurrenceFilter === 'clean' && !isClean) return false;
      if (
        occurrenceFilter !== 'all' &&
        occurrenceFilter !== 'with_issues' &&
        occurrenceFilter !== 'delays' &&
        occurrenceFilter !== 'technical' &&
        occurrenceFilter !== 'clean'
      ) {
        if (!rep.occurrences.includes(occurrenceFilter)) return false;
      }

      if (returningFilter === 'returning' && !rep.guestReturning) return false;
      if (returningFilter === 'first_time' && rep.guestReturning) return false;

      if (ratingFilter === '5' && rep.starRating !== 5) return false;
      if (ratingFilter === '4plus' && rep.starRating < 4) return false;
      if (ratingFilter === '3orless' && rep.starRating > 3) return false;

      if (q) {
        const haystack = [
          b.programOrClient,
          b.hostOrResponsible,
          rep.guestName || b.guestName || '',
          rep.feedbackNotes,
          rep.technicalIssueDetail || '',
          rep.actionTaken || '',
          rep.guestPreviousPrograms || '',
          rep.occurrences.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    bookingsInPeriod,
    occurrenceFilter,
    returningFilter,
    ratingFilter,
    searchQuery,
  ]);

  const tableRows = useMemo(() => {
    if (!includeUnevaluatedInTable) return evaluatedInScope;
    const q = searchQuery.trim().toLowerCase();
    const unevaluated = bookingsInPeriod.filter((b) => {
      if (b.postEventReport) return false;
      if (!q) return true;
      return `${b.programOrClient} ${b.hostOrResponsible} ${b.guestName || ''}`
        .toLowerCase()
        .includes(q);
    });
    return [...evaluatedInScope, ...unevaluated].sort((a, b) =>
      a.date === b.date ? b.startHour.localeCompare(a.startHour) : b.date.localeCompare(a.date)
    );
  }, [includeUnevaluatedInTable, evaluatedInScope, bookingsInPeriod, searchQuery]);

  /* ---------------- Executive KPIs ---------------- */
  const kpis = useMemo(() => {
    const total = evaluatedInScope.length;
    if (total === 0) {
      return {
        total: 0,
        avgRating: 0,
        avgPunctuality: 0,
        avgTechnical: 0,
        punctualityRate: 0,
        delayCount: 0,
        avgDelayMinutes: 0,
        technicalCount: 0,
        returningCount: 0,
        cleanCount: 0,
      };
    }

    let ratingSum = 0;
    let punctSum = 0;
    let punctCount = 0;
    let techRatingSum = 0;
    let techRatingCount = 0;
    let delayCount = 0;
    let delayMinSum = 0;
    let delayMinCount = 0;
    let technicalCount = 0;
    let returningCount = 0;
    let cleanCount = 0;

    evaluatedInScope.forEach((b) => {
      const rep = b.postEventReport!;
      ratingSum += rep.starRating;
      if (rep.punctualityRating) {
        punctSum += rep.punctualityRating;
        punctCount += 1;
      }
      if (rep.technicalRating) {
        techRatingSum += rep.technicalRating;
        techRatingCount += 1;
      }

      const adverse = rep.occurrences.filter((o) => o !== NO_OCCURRENCE_VALUE);
      const hasDelay = adverse.some((o) => isDelayOccurrence(o));
      const hasTech = adverse.some((o) => isTechnicalOccurrence(o));
      if (hasDelay) {
        delayCount += 1;
        if (rep.delayMinutes && rep.delayMinutes > 0) {
          delayMinSum += rep.delayMinutes;
          delayMinCount += 1;
        }
      }
      if (hasTech) technicalCount += 1;
      if (rep.guestReturning) returningCount += 1;
      if (adverse.length === 0) cleanCount += 1;
    });

    return {
      total,
      avgRating: ratingSum / total,
      avgPunctuality: punctCount > 0 ? punctSum / punctCount : 0,
      avgTechnical: techRatingCount > 0 ? techRatingSum / techRatingCount : 0,
      punctualityRate: Math.round(((total - delayCount) / total) * 100),
      delayCount,
      avgDelayMinutes: delayMinCount > 0 ? Math.round(delayMinSum / delayMinCount) : 0,
      technicalCount,
      returningCount,
      cleanCount,
    };
  }, [evaluatedInScope]);

  /* ---------------- Occurrence Frequency Ranking ---------------- */
  const occurrenceBreakdown = useMemo(() => {
    const counts = new Map<StudioOccurrenceType, number>();
    evaluatedInScope.forEach((b) => {
      const rep = b.postEventReport!;
      rep.occurrences.forEach((occ) => {
        counts.set(occ, (counts.get(occ) || 0) + 1);
      });
    });

    return STUDIO_OCCURRENCE_OPTIONS.map((opt) => ({
      ...opt,
      count: counts.get(opt.value) || 0,
      pct:
        evaluatedInScope.length > 0
          ? Math.round(((counts.get(opt.value) || 0) / evaluatedInScope.length) * 100)
          : 0,
    }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [evaluatedInScope]);

  /* ---------------- Performance by Program ---------------- */
  const programPerformance = useMemo(() => {
    const map = new Map<
      string,
      {
        program: string;
        count: number;
        ratingSum: number;
        delays: number;
        technical: number;
        returning: number;
        clean: number;
      }
    >();

    evaluatedInScope.forEach((b) => {
      const rep = b.postEventReport!;
      const key = b.programOrClient.trim() || 'Sem nome';
      const entry = map.get(key) || {
        program: key,
        count: 0,
        ratingSum: 0,
        delays: 0,
        technical: 0,
        returning: 0,
        clean: 0,
      };
      const adverse = rep.occurrences.filter((o) => o !== NO_OCCURRENCE_VALUE);
      entry.count += 1;
      entry.ratingSum += rep.starRating;
      if (adverse.some((o) => isDelayOccurrence(o))) entry.delays += 1;
      if (adverse.some((o) => isTechnicalOccurrence(o))) entry.technical += 1;
      if (rep.guestReturning) entry.returning += 1;
      if (adverse.length === 0) entry.clean += 1;
      map.set(key, entry);
    });

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgRating: item.count > 0 ? item.ratingSum / item.count : 0,
      }))
      .sort((a, b) => b.count - a.count || b.avgRating - a.avgRating);
  }, [evaluatedInScope]);

  /* ---------------- Returning Guests Directory ---------------- */
  const returningGuestsSummary = useMemo(() => {
    const guestMap = new Map<
      string,
      {
        displayName: string;
        sessionsInReport: number;
        declaredPreviousMax: number;
        programs: Set<string>;
        dates: string[];
        previousNotes: Set<string>;
        ratingSum: number;
        markedReturning: boolean;
      }
    >();

    evaluatedInScope.forEach((b) => {
      const rep = b.postEventReport!;
      const rawGuest = (rep.guestName || b.guestName || '').trim();
      if (!rawGuest && !rep.guestReturning) return;

      const label = rawGuest || `Convidado (${b.programOrClient})`;
      const tokens = extractGuestTokens(label);
      const normKey = tokens[0] || normalizeGuestName(label) || b.id;

      const existing = guestMap.get(normKey) || {
        displayName: label,
        sessionsInReport: 0,
        declaredPreviousMax: 0,
        programs: new Set<string>(),
        dates: [],
        previousNotes: new Set<string>(),
        ratingSum: 0,
        markedReturning: false,
      };

      existing.sessionsInReport += 1;
      existing.ratingSum += rep.starRating;
      existing.programs.add(b.programOrClient);
      existing.dates.push(b.date);
      if (rep.guestReturning) existing.markedReturning = true;
      if (rep.guestPreviousVisitsCount && rep.guestPreviousVisitsCount > existing.declaredPreviousMax) {
        existing.declaredPreviousMax = rep.guestPreviousVisitsCount;
      }
      if (rep.guestPreviousPrograms) {
        existing.previousNotes.add(rep.guestPreviousPrograms);
      }

      guestMap.set(normKey, existing);
    });

    return Array.from(guestMap.values())
      .filter((g) => g.markedReturning || g.sessionsInReport >= 2)
      .map((g) => ({
        displayName: g.displayName,
        totalEstimatedVisits: Math.max(g.sessionsInReport, g.declaredPreviousMax + 1),
        sessionsInReport: g.sessionsInReport,
        programs: Array.from(g.programs),
        previousNotes: Array.from(g.previousNotes),
        avgRating: g.sessionsInReport > 0 ? g.ratingSum / g.sessionsInReport : 0,
        lastDate: g.dates.sort((a, b) => b.localeCompare(a))[0] || '',
      }))
      .sort((a, b) => b.totalEstimatedVisits - a.totalEstimatedVisits);
  }, [evaluatedInScope]);

  const hasActiveFilters =
    periodFilter !== 'all' ||
    programFilter !== 'ALL' ||
    occurrenceFilter !== 'all' ||
    returningFilter !== 'all' ||
    ratingFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setPeriodFilter('all');
    setDateFrom('');
    setDateTo('');
    setProgramFilter('ALL');
    setOccurrenceFilter('all');
    setReturningFilter('all');
    setRatingFilter('all');
    setSearchQuery('');
  };

  /* ---------------- Safe UTF-8 BOM CSV Export ---------------- */
  const handleExportCsv = () => {
    const headers = [
      'Data',
      'Horário',
      'Duração (h)',
      'Programa / Cliente',
      'Apresentador / Responsável',
      'Convidado(s)',
      'Convidado Recorrente',
      'Visitas Anteriores',
      'Programas Anteriores',
      'Nota Geral (Estrelas)',
      'Pontualidade (★)',
      'Qualidade Técnica (★)',
      'Ocorrências',
      'Atraso (min)',
      'Origem do Atraso',
      'Detalhe Técnico',
      'Feedback da Produção',
      'Ação Corretiva',
      'Registrado Por',
    ];

    const rows = evaluatedInScope.map((b) => {
      const rep = b.postEventReport!;
      return [
        formatIsoToBrShort(b.date),
        b.startHour,
        b.durationHours,
        b.programOrClient,
        b.hostOrResponsible,
        rep.guestName || b.guestName || '',
        rep.guestReturning ? 'Sim' : 'Não',
        rep.guestPreviousVisitsCount ?? '',
        rep.guestPreviousPrograms ?? '',
        rep.starRating,
        rep.punctualityRating ?? '',
        rep.technicalRating ?? '',
        rep.occurrences.join(' | '),
        rep.delayMinutes ?? '',
        rep.delayOrigin ?? '',
        rep.technicalIssueDetail ?? '',
        rep.feedbackNotes,
        rep.actionTaken ?? '',
        rep.recordedBy,
      ];
    });

    const csvLines = [
      headers.map(escapeCsvCell).join(';'),
      ...rows.map((r) => r.map(escapeCsvCell).join(';')),
    ];
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `relatorio-ocorrencias-estudio-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Actions */}
      <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#fa6607]">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inteligência Operacional do Estúdio</span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold text-white">
              Relatório de Ocorrências, Convidados Recorrentes &amp; Avaliações (★)
            </h3>
            <p className="text-xs text-zinc-400">
              Acompanhe atrasos, falhas técnicas, recorrência de convidados e nota em estrelas por
              programa. Exporte em CSV ou imprima em PDF para reuniões de produção.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/30 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Limpar Filtros
              </button>
            )}
            <button
              type="button"
              disabled={evaluatedInScope.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar CSV ({evaluatedInScope.length})
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Multi-Dimensional Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6 border-t border-white/10 pt-3.5">
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Período</label>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as PeriodFilter)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="all">Todos os Períodos</option>
              <option value="month">Mês: {monthLabel}</option>
              <option value="week">Semana: {weekLabel}</option>
              <option value="custom">Intervalo Personalizado</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Programa</label>
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="ALL">Todos os Programas ({uniquePrograms.length})</option>
              {uniquePrograms.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Ocorrência</label>
            <select
              value={occurrenceFilter}
              onChange={(e) => setOccurrenceFilter(e.target.value as OccurrenceFilter)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="all">Todas as Ocorrências</option>
              <option value="with_issues">Apenas Com Ocorrências</option>
              <option value="delays">Apenas Atrasos / Estouro</option>
              <option value="technical">Apenas Problemas Técnicos</option>
              <option value="clean">100% Sem Ocorrências</option>
              <optgroup label="Tipo Específico">
                {STUDIO_OCCURRENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">
              Convidado Recorrente
            </label>
            <select
              value={returningFilter}
              onChange={(e) => setReturningFilter(e.target.value as ReturningFilter)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="all">Todos os Convidados</option>
              <option value="returning">Somente Recorrentes</option>
              <option value="first_time">Somente 1ª Participação</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">
              Avaliação (★)
            </label>
            <select
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              <option value="all">Todas as Notas</option>
              <option value="5">5 Estrelas (Excelente)</option>
              <option value="4plus">4 Estrelas ou mais</option>
              <option value="3orless">Até 3 Estrelas (Atenção)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">
              Buscar texto
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Convidado, nota, falha..."
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {periodFilter === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-xs">
            <Filter className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            <label className="inline-flex items-center gap-1.5 text-zinc-300">
              <span>De:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded border border-white/15 bg-[#121215] px-2 py-1 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-zinc-300">
              <span>Até:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded border border-white/15 bg-[#121215] px-2 py-1 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* Pending Evaluations Banner for 'Gravado' Sessions without Report */}
      {pendingRecordedBookings.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <ClipboardCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>
                {pendingRecordedBookings.length} gravação
                {pendingRecordedBookings.length === 1 ? '' : 'ões'} concluída
                {pendingRecordedBookings.length === 1 ? '' : 's'} (&quot;Gravado&quot;) aguardando
                registro de ocorrências &amp; estrelas:
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {pendingRecordedBookings.slice(0, 6).map((bk) => (
              <div
                key={bk.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-[#111114]/90 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{bk.programOrClient}</div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    {formatIsoToBrShort(bk.date)} · {bk.startHour}
                    {bk.guestName ? ` · ${bk.guestName}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenFeedback(bk)}
                  className="shrink-0 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400 cursor-pointer"
                >
                  Avaliar ★
                </button>
              </div>
            ))}
          </div>
          {pendingRecordedBookings.length > 6 && (
            <div className="text-[11px] text-amber-200/80">
              +{pendingRecordedBookings.length - 6} outra(s) gravação(ões) pendente(s) no período.
            </div>
          )}
        </div>
      )}

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-amber-400/30 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Média Geral (★)</span>
            <Star className="h-3.5 w-3.5 text-amber-400" fill="currentColor" aria-hidden="true" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-white tabular-nums">
              {kpis.total > 0 ? kpis.avgRating.toFixed(1) : '—'}
            </span>
            <span className="text-xs text-zinc-500">/ 5.0</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-400">
            {kpis.total > 0 ? renderStarsInline(kpis.avgRating) : <span>Sem avaliações</span>}
            <span className="font-mono">{kpis.total} avaliada(s)</span>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Pontualidade</span>
            <Clock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
            {kpis.total > 0 ? `${kpis.punctualityRate}%` : '—'}
          </div>
          <div className="mt-1 text-[10px] text-zinc-400">
            {kpis.delayCount > 0
              ? `${kpis.delayCount} atraso(s)${kpis.avgDelayMinutes > 0 ? ` · média ${kpis.avgDelayMinutes} min` : ''}`
              : kpis.total > 0
                ? 'Nenhum atraso registrado'
                : 'Aguardando registros'}
          </div>
        </div>

        <div className="rounded-xl border border-red-500/25 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Ocorrências Técnicas</span>
            <Wrench className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-red-300 tabular-nums">
            {kpis.technicalCount}
          </div>
          <div className="mt-1 text-[10px] text-zinc-400">
            {kpis.total > 0
              ? `${Math.round((kpis.technicalCount / kpis.total) * 100)}% das gravações avaliadas`
              : 'Áudio, vídeo ou internet'}
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/25 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Convidados Recorrentes</span>
            <UserCheck className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-sky-300 tabular-nums">
            {kpis.returningCount}
          </div>
          <div className="mt-1 text-[10px] text-zinc-400">
            {kpis.total > 0
              ? `${Math.round((kpis.returningCount / kpis.total) * 100)}% já participaram antes`
              : 'Retorno de convidados'}
          </div>
        </div>

        <div className="rounded-xl border border-[#fa6607]/30 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Gravações 100% OK</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {kpis.cleanCount}
          </div>
          <div className="mt-1 text-[10px] text-zinc-400">
            {kpis.total > 0
              ? `${Math.round((kpis.cleanCount / kpis.total) * 100)}% sem nenhuma ocorrência`
              : 'Execução sem intercorrências'}
          </div>
        </div>
      </div>

      {/* Visual Breakdown: Occurrence Ranking + Performance by Program */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Occurrence Frequency Ranking */}
        <div className="xl:col-span-5 rounded-xl border border-white/10 bg-[#111114] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <span>Ranking de Ocorrências</span>
            </div>
            <span className="text-[10px] text-zinc-500 font-mono">
              Base: {kpis.total} sessão(ões)
            </span>
          </div>

          {occurrenceBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Nenhuma ocorrência registrada nos filtros atuais. Clique em{' '}
              <strong className="text-zinc-300">Avaliar ★</strong> em qualquer gravação para
              alimentar o painel.
            </div>
          ) : (
            <div className="space-y-2.5">
              {occurrenceBreakdown.map((item) => {
                const barColor =
                  item.category === 'none'
                    ? 'bg-emerald-500'
                    : item.category === 'delay'
                      ? 'bg-amber-400'
                      : item.category === 'technical'
                        ? 'bg-red-500'
                        : 'bg-[#fa6607]';
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() =>
                      setOccurrenceFilter((prev) => (prev === item.value ? 'all' : item.value))
                    }
                    className="w-full text-left group space-y-1 cursor-pointer"
                    title="Clique para filtrar por esta ocorrência"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-200 group-hover:text-white truncate">
                        {item.value}
                      </span>
                      <span className="font-mono text-zinc-300 shrink-0 tabular-nums">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${Math.max(4, item.pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Performance by Program */}
        <div className="xl:col-span-7 rounded-xl border border-white/10 bg-[#111114] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Star className="h-4 w-4 text-amber-400" fill="currentColor" aria-hidden="true" />
              <span>Desempenho por Programa</span>
            </div>
            <span className="text-[10px] text-zinc-500">
              Clique no programa para filtrar
            </span>
          </div>

          {programPerformance.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Sem dados avaliados por programa neste período.
            </div>
          ) : (
            <FloatingHorizontalScroll label="Deslize a tabela de desempenho por programa">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] text-zinc-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Programa</th>
                    <th className="py-2 px-2 font-medium text-center">Aval.</th>
                    <th className="py-2 px-2 font-medium">Nota Média</th>
                    <th className="py-2 px-2 font-medium text-center">Atrasos</th>
                    <th className="py-2 px-2 font-medium text-center">Técnico</th>
                    <th className="py-2 pl-2 font-medium text-center">Recorrentes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {programPerformance.map((row) => (
                    <tr
                      key={row.program}
                      onClick={() =>
                        setProgramFilter((prev) => (prev === row.program ? 'ALL' : row.program))
                      }
                      className={`hover:bg-white/[0.03] cursor-pointer ${
                        programFilter === row.program ? 'bg-[#fa6607]/10' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-semibold text-white">{row.program}</td>
                      <td className="py-2.5 px-2 text-center font-mono text-zinc-300 tabular-nums">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="inline-flex items-center gap-1.5">
                          {renderStarsInline(row.avgRating)}
                          <span className="font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
                            {row.avgRating.toFixed(1)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                        <span
                          className={
                            row.delays > 0 ? 'text-amber-300 font-semibold' : 'text-zinc-500'
                          }
                        >
                          {row.delays}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                        <span
                          className={
                            row.technical > 0 ? 'text-red-300 font-semibold' : 'text-zinc-500'
                          }
                        >
                          {row.technical}
                        </span>
                      </td>
                      <td className="py-2.5 pl-2 text-center font-mono tabular-nums">
                        <span
                          className={
                            row.returning > 0 ? 'text-sky-300 font-semibold' : 'text-zinc-500'
                          }
                        >
                          {row.returning}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </FloatingHorizontalScroll>
          )}
        </div>
      </div>

      {/* Returning Guests History Section */}
      {returningGuestsSummary.length > 0 && (
        <div className="rounded-xl border border-sky-500/25 bg-[#111114] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <History className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Convidados Recorrentes no Estúdio ({returningGuestsSummary.length})</span>
            </div>
            <span className="text-[10px] text-zinc-400">
              Convidados que já participaram de outros programas ou múltiplas edições
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {returningGuestsSummary.map((guest) => (
              <div
                key={guest.displayName}
                className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-xs text-white">{guest.displayName}</div>
                  <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                    {guest.totalEstimatedVisits}x estúdio
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                  {renderStarsInline(guest.avgRating)}
                  <span className="font-mono text-amber-300">{guest.avgRating.toFixed(1)}</span>
                  {guest.lastDate && (
                    <>
                      <span>·</span>
                      <span className="font-mono">Última: {formatIsoToBrShort(guest.lastDate)}</span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-zinc-300">
                  <span className="text-zinc-500">Programas:</span> {guest.programs.join(', ')}
                </div>
                {guest.previousNotes.length > 0 && (
                  <div className="text-[10px] text-sky-200/80">
                    <span className="text-zinc-500">Histórico informado:</span>{' '}
                    {guest.previousNotes.join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detailed Occurrences & Feedback Table */}
      <div className="rounded-xl border border-white/10 bg-[#111114] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#16161A] px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <ClipboardCheck className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
            <span>Registro Detalhado de Ocorrências &amp; Feedbacks ({tableRows.length})</span>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeUnevaluatedInTable}
              onChange={(e) => setIncludeUnevaluatedInTable(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-white/25 bg-[#0A0A0A] accent-[#fa6607] cursor-pointer"
            />
            <span>Mostrar também agendamentos ainda não avaliados do período</span>
          </label>
        </div>

        <FloatingHorizontalScroll label="Deslize a tabela de ocorrências lateralmente">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-white/10 bg-[#141418] text-[11px] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Data &amp; Hora</th>
                <th className="px-4 py-3 font-medium">Programa &amp; Host</th>
                <th className="px-4 py-3 font-medium">Convidado / Recorrência</th>
                <th className="px-4 py-3 font-medium">Ocorrências Registradas</th>
                <th className="px-4 py-3 font-medium">Avaliação (★)</th>
                <th className="px-4 py-3 font-medium">Feedback &amp; Ação</th>
                <th className="px-4 py-3 font-medium text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-zinc-500">
                    Nenhuma avaliação encontrada para os filtros selecionados. Marque a opção acima
                    para listar gravações pendentes ou abra um agendamento na aba{' '}
                    <strong className="text-zinc-300">Agenda Semanal &amp; Reservas</strong> para
                    registrar ocorrências e estrelas.
                  </td>
                </tr>
              ) : (
                tableRows.map((b) => {
                  const rep = b.postEventReport;
                  const guestDisplay = rep?.guestName || b.guestName || '';
                  const adverse = rep
                    ? rep.occurrences.filter((o) => o !== NO_OCCURRENCE_VALUE)
                    : [];

                  return (
                    <tr key={b.id} className="hover:bg-white/[0.02] align-top">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onJumpToDate(b.date)}
                          className="font-mono text-zinc-200 font-medium hover:text-[#fa6607] cursor-pointer"
                          title="Abrir esta data na grade semanal"
                        >
                          {formatIsoToBrShort(b.date)}
                        </button>
                        <div className="font-mono text-[11px] text-zinc-400">
                          {b.startHour} ({b.durationHours}h)
                        </div>
                        <span
                          className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                            b.status === 'Gravado'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-zinc-700/60 text-zinc-300'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{b.programOrClient}</div>
                        <div className="text-[11px] text-zinc-400">{b.hostOrResponsible}</div>
                      </td>

                      <td className="px-4 py-3 max-w-[200px]">
                        {guestDisplay ? (
                          <div className="text-zinc-200 font-medium">{guestDisplay}</div>
                        ) : (
                          <span className="text-zinc-500 italic">Não informado</span>
                        )}
                        {rep?.guestReturning && (
                          <div className="mt-1 space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              <History className="h-2.5 w-2.5" aria-hidden="true" />
                              Recorrente
                              {rep.guestPreviousVisitsCount
                                ? ` (${rep.guestPreviousVisitsCount}x antes)`
                                : ''}
                            </span>
                            {rep.guestPreviousPrograms && (
                              <div className="text-[10px] text-zinc-400 leading-snug">
                                {rep.guestPreviousPrograms}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[240px]">
                        {!rep ? (
                          <span className="text-[11px] text-zinc-500">Ainda não avaliado</span>
                        ) : adverse.length === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Sem ocorrências
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex flex-wrap gap-1">
                              {adverse.map((occ) => (
                                <span
                                  key={occ}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    isTechnicalOccurrence(occ)
                                      ? 'bg-red-500/20 text-red-200 border border-red-500/30'
                                      : isDelayOccurrence(occ)
                                        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/30'
                                        : 'bg-[#fa6607]/20 text-[#ffbe94] border border-[#fa6607]/30'
                                  }`}
                                >
                                  {STUDIO_OCCURRENCE_OPTIONS.find((o) => o.value === occ)
                                    ?.shortLabel ?? occ}
                                </span>
                              ))}
                            </div>
                            {rep.delayMinutes && rep.delayMinutes > 0 && (
                              <div className="text-[10px] text-amber-300 font-mono">
                                Atraso: {rep.delayMinutes} min
                                {rep.delayOrigin ? ` · Origem: ${rep.delayOrigin}` : ''}
                              </div>
                            )}
                            {rep.technicalIssueDetail && (
                              <div className="text-[10px] text-red-300 leading-snug">
                                Téc.: {rep.technicalIssueDetail}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {rep ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              {renderStarsInline(rep.starRating)}
                              <span className="font-mono font-bold text-amber-300">
                                {rep.starRating}/5
                              </span>
                            </div>
                            {(rep.punctualityRating || rep.technicalRating) && (
                              <div className="text-[10px] text-zinc-400 font-mono">
                                {rep.punctualityRating ? `Pont: ${rep.punctualityRating}★` : ''}
                                {rep.punctualityRating && rep.technicalRating ? ' · ' : ''}
                                {rep.technicalRating ? `Téc: ${rep.technicalRating}★` : ''}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[260px]">
                        {rep ? (
                          <div className="space-y-1">
                            {rep.feedbackNotes ? (
                              <p className="text-[11px] text-zinc-200 leading-snug">
                                {rep.feedbackNotes}
                              </p>
                            ) : (
                              <span className="text-[11px] text-zinc-500 italic">
                                Sem observações
                              </span>
                            )}
                            {rep.actionTaken && (
                              <div className="text-[10px] text-[#ff9d5c] leading-snug">
                                Ação: {rep.actionTaken}
                              </div>
                            )}
                            <div className="text-[9px] text-zinc-500">
                              Por {rep.recordedBy}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-500">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenFeedback(b)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            rep
                              ? 'border-amber-400/40 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20'
                              : 'border-[#fa6607]/50 bg-[#fa6607]/15 text-[#ff9d5c] hover:bg-[#fa6607]/25'
                          }`}
                        >
                          <Star
                            className="h-3 w-3"
                            fill={rep ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                          {rep ? 'Editar ★' : 'Avaliar ★'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </FloatingHorizontalScroll>
      </div>
    </div>
  );
};
