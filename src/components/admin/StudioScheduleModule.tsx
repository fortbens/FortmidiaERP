import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  Edit3,
  FileBarChart2,
  FileText,
  Layers,
  Mic2,
  Minus,
  Plus,
  Radio,
  Repeat,
  Sparkles,
  Square,
  Star,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import { PodcastShow, StudioBooking } from '../../types/fortmidia';
import { MediaFrame } from '../MediaFrame';
import { ImageUploadDropzone } from '../ui/ImageUploadDropzone';
import { FloatingHorizontalScroll } from '../FloatingHorizontalScroll';
import { OFFICIAL_FORTMIDIA_LOGO_URL, OFFICIAL_FORTNEWS_LOGO_URL } from '../FortMidiaLogo';
import { NO_OCCURRENCE_VALUE, StudioPostEventModal } from './StudioPostEventModal';
import { StudioOccurrencesReport } from './StudioOccurrencesReport';
import { StudioImageReleaseModule } from './StudioImageReleaseModule';
import { StudioRealizedProgramsPanel } from './StudioRealizedProgramsPanel';
import {
  MIN_STUDIO_RESERVATION_DAYS,
  StudioSpaceReservationPanel,
  compressStudioImageFile,
  getDaysUntilIso,
} from './StudioSpaceReservationPanel';
import { processUploadedLogo, processUploadedPhoto } from '../../utils/imageUpload';

const DEFAULT_GOAL = 2000;
const DEFAULT_QUOTA_VALUE = 400;

const WEEKDAY_META = [
  { idx: 0, code: 'SEG', short: 'Seg', full: 'Segunda-feira' },
  { idx: 1, code: 'TER', short: 'Ter', full: 'Terça-feira' },
  { idx: 2, code: 'QUA', short: 'Qua', full: 'Quarta-feira' },
  { idx: 3, code: 'QUI', short: 'Qui', full: 'Quinta-feira' },
  { idx: 4, code: 'SEX', short: 'Sex', full: 'Sexta-feira' },
  { idx: 5, code: 'SÁB', short: 'Sáb', full: 'Sábado' },
  { idx: 6, code: 'DOM', short: 'Dom', full: 'Domingo' },
] as const;

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const HOURS = [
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
  '21:30',
  '22:00',
];

const DURATION_OPTIONS = [
  { value: 1, label: '1 hora' },
  { value: 1.5, label: '1h30' },
  { value: 2, label: '2 horas' },
  { value: 2.5, label: '2h30' },
  { value: 3, label: '3 horas' },
  { value: 4, label: '4 horas' },
];

/* ============================================================================
 * Helpers de Data (Timezone-Safe Local YYYY-MM-DD)
 * ============================================================================ */
function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalIsoDate(iso: string): Date {
  const [yStr, mStr, dStr] = iso.split('-');
  const y = parseInt(yStr || '', 10);
  const m = parseInt(mStr || '', 10);
  const d = parseInt(dStr || '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  return new Date(y, m - 1, d, 12, 0, 0);
}

function addDaysIso(iso: string, deltaDays: number): string {
  const dt = parseLocalIsoDate(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalIsoDate(dt);
}

function getMondayOfIso(iso: string): string {
  const dt = parseLocalIsoDate(iso);
  const jsDay = dt.getDay(); // 0=Dom, 1=Seg, ..., 6=Sáb
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  dt.setDate(dt.getDate() + diffToMonday);
  return formatLocalIsoDate(dt);
}

function getTodayIso(): string {
  return formatLocalIsoDate(new Date());
}

function formatIsoToBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatIsoDayMonth(iso: string): string {
  const [, m, d] = iso.split('-');
  if (!m || !d) return iso;
  return `${d}/${m}`;
}

function formatMonthKeyLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = parseInt(mStr || '1', 10) - 1;
  return `${MONTH_NAMES_PT[mIdx] || mStr} ${yStr}`;
}

function formatMonthKeyShort(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = parseInt(mStr || '1', 10) - 1;
  return `${MONTH_SHORT_PT[mIdx] || mStr}/${yStr}`;
}

interface DynamicWeekDay {
  date: string;
  weekdayIdx: number; // 0=Seg .. 6=Dom
  shortDay: string;
  fullDay: string;
  label: string;
  isToday: boolean;
}

function buildWeekDays(mondayIso: string, todayIso: string): DynamicWeekDay[] {
  return WEEKDAY_META.map((meta, idx) => {
    const date = addDaysIso(mondayIso, idx);
    return {
      date,
      weekdayIdx: idx,
      shortDay: meta.short,
      fullDay: meta.full,
      label: `${meta.short} · ${formatIsoDayMonth(date)}`,
      isToday: date === todayIso,
    };
  });
}

function isPrimeTimeHour(hhmm: string): boolean {
  const [hStr, mStr] = hhmm.split(':');
  const dec = parseInt(hStr || '0', 10) + parseInt(mStr || '0', 10) / 60;
  return dec >= 16 && dec < 20;
}

function formatEndTime(startHour: string, durationHours: number): string {
  const [hStr, mStr] = startHour.split(':');
  const totalMinutes =
    parseInt(hStr || '0', 10) * 60 + parseInt(mStr || '0', 10) + Math.round(durationHours * 60);
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

function formatHourHuman(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  return `${h || '16'}h${m || '00'}`;
}

function formatDaySlotBadge(weekdayIdx: number, startHour: string): string {
  const meta = WEEKDAY_META[weekdayIdx] ?? WEEKDAY_META[0];
  const [h, m] = startHour.split(':');
  const minSuffix = m && m !== '00' ? m : '';
  return `${meta.code} · ${h || '16'}H${minSuffix}`;
}

function formatScheduleHuman(weekdayIdx: number, startHour: string, durationHours: number): string {
  const meta = WEEKDAY_META[weekdayIdx] ?? WEEKDAY_META[0];
  const end = formatEndTime(startHour, durationHours);
  return `${meta.full} · ${formatHourHuman(startHour)} às ${formatHourHuman(end)}`;
}

/**
 * Extrai dia da semana (0=Seg .. 6=Dom), horário inicial e duração a partir do
 * daySlot / schedule de um PodcastShow para aplicar no Modelo de Produção.
 */
function parseShowProductionSlot(show: PodcastShow): {
  weekdayIdx: number;
  startHour: string;
  durationHours: number;
} {
  const combined = `${show.daySlot || ''} ${show.schedule || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  let weekdayIdx = 0;
  if (/\bDOM(INGO)?\b/.test(combined)) weekdayIdx = 6;
  else if (/\bSAB(ADO)?\b/.test(combined)) weekdayIdx = 5;
  else if (/\bSEX(TA)?\b/.test(combined)) weekdayIdx = 4;
  else if (/\bQUI(NTA)?\b/.test(combined)) weekdayIdx = 3;
  else if (/\bQUA(RTA)?\b/.test(combined)) weekdayIdx = 2;
  else if (/\bTER(CA)?\b/.test(combined)) weekdayIdx = 1;
  else if (/\bSEG(UNDA)?\b/.test(combined)) weekdayIdx = 0;

  // Procura intervalo explícito tipo "16h00 às 17h30" ou "16:00 - 18:00"
  const rangeMatch = combined.match(
    /(\d{1,2})\s*[H:]\s*(\d{2})?\s*(?:AS|A|-|–)\s*(\d{1,2})\s*[H:]\s*(\d{2})?/
  );
  if (rangeMatch) {
    const sh = Math.min(22, Math.max(8, parseInt(rangeMatch[1], 10)));
    const sm = rangeMatch[2] && parseInt(rangeMatch[2], 10) >= 30 ? '30' : '00';
    const eh = parseInt(rangeMatch[3], 10);
    const em = rangeMatch[4] ? parseInt(rangeMatch[4], 10) : 0;
    const startDec = sh + (sm === '30' ? 0.5 : 0);
    const endDec = eh + em / 60;
    const rawDur = endDec > startDec ? endDec - startDec : 2;
    const snappedDur =
      DURATION_OPTIONS.reduce((best, opt) =>
        Math.abs(opt.value - rawDur) < Math.abs(best.value - rawDur) ? opt : best
      ).value;
    return {
      weekdayIdx,
      startHour: `${String(sh).padStart(2, '0')}:${sm}`,
      durationHours: snappedDur,
    };
  }

  // Fallback: procura horário simples tipo "16H", "18H30", "17:00"
  const singleMatch = combined.match(/(\d{1,2})\s*[H:]\s*(\d{2})?/);
  if (singleMatch) {
    const sh = Math.min(22, Math.max(8, parseInt(singleMatch[1], 10)));
    const sm = singleMatch[2] && parseInt(singleMatch[2], 10) >= 30 ? '30' : '00';
    return {
      weekdayIdx,
      startHour: `${String(sh).padStart(2, '0')}:${sm}`,
      durationHours: 2,
    };
  }

  return { weekdayIdx, startHour: '16:00', durationHours: 2 };
}

export interface SponsorshipStats {
  goal: number;
  quotaValue: number;
  totalQuotas: number;
  soldQuotas: number;
  raised: number;
  remainingQuotas: number;
  pct: number;
  color: string;
  bgTint: string;
  borderTint: string;
  statusLabel: string;
}

function getSponsorshipStats(show?: PodcastShow): SponsorshipStats {
  const goal = Math.max(100, show?.sponsorshipGoal ?? DEFAULT_GOAL);
  const quotaValue = Math.max(50, show?.quotaValue ?? DEFAULT_QUOTA_VALUE);
  const totalQuotas = Math.max(1, Math.round(goal / quotaValue));
  const soldQuotas = Math.max(0, Math.min(totalQuotas, show?.soldQuotas ?? 0));
  const raised = soldQuotas * quotaValue;
  const pct = Math.min(100, Math.round((raised / goal) * 100));
  const remainingQuotas = Math.max(0, totalQuotas - soldQuotas);

  if (pct >= 100) {
    return {
      goal,
      quotaValue,
      totalQuotas,
      soldQuotas,
      raised,
      remainingQuotas,
      pct,
      color: '#10B981',
      bgTint: 'rgba(16, 185, 129, 0.14)',
      borderTint: 'rgba(16, 185, 129, 0.45)',
      statusLabel: 'Meta Batida!',
    };
  }
  if (pct >= 80) {
    return {
      goal,
      quotaValue,
      totalQuotas,
      soldQuotas,
      raised,
      remainingQuotas,
      pct,
      color: '#38BDF8',
      bgTint: 'rgba(56, 189, 248, 0.14)',
      borderTint: 'rgba(56, 189, 248, 0.45)',
      statusLabel: 'Quase Batida',
    };
  }
  if (pct >= 40) {
    return {
      goal,
      quotaValue,
      totalQuotas,
      soldQuotas,
      raised,
      remainingQuotas,
      pct,
      color: '#F59E0B',
      bgTint: 'rgba(245, 158, 11, 0.14)',
      borderTint: 'rgba(245, 158, 11, 0.45)',
      statusLabel: 'Em Andamento',
    };
  }
  if (pct > 0) {
    return {
      goal,
      quotaValue,
      totalQuotas,
      soldQuotas,
      raised,
      remainingQuotas,
      pct,
      color: '#fa6607',
      bgTint: 'rgba(250, 102, 7, 0.16)',
      borderTint: 'rgba(250, 102, 7, 0.45)',
      statusLabel: 'Iniciando',
    };
  }
  return {
    goal,
    quotaValue,
    totalQuotas,
    soldQuotas,
    raised,
    remainingQuotas,
    pct: 0,
    color: '#EF4444',
    bgTint: 'rgba(239, 68, 68, 0.14)',
    borderTint: 'rgba(239, 68, 68, 0.45)',
    statusLabel: 'Sem Cotas',
  };
}

interface ProgramLogoMeterProps {
  logoUrl?: string;
  title: string;
  stats?: SponsorshipStats;
  size?: 'sm' | 'md' | 'lg';
}

const ProgramLogoMeter: React.FC<ProgramLogoMeterProps> = ({
  logoUrl,
  title,
  stats,
  size = 'md',
}) => {
  const dim = size === 'sm' ? 40 : size === 'md' ? 48 : 72;
  const strokeWidth = size === 'sm' ? 3.5 : size === 'md' ? 4 : 5;
  const radius = (dim - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progressPct = stats ? stats.pct : 0;
  const visualPct = stats ? (progressPct === 0 ? 100 : progressPct) : 0;
  const strokeDashoffset = circumference - (visualPct / 100) * circumference;
  const ringColor = stats ? stats.color : '#52525B';
  const ringOpacity = stats && progressPct === 0 ? 0.45 : 1;
  const innerInset = size === 'sm' ? 5 : size === 'md' ? 6 : 8;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: dim, height: dim }}
      title={
        stats
          ? `${title} — Meta: R$ ${stats.raised.toLocaleString('pt-BR')} / R$ ${stats.goal.toLocaleString('pt-BR')} (${stats.soldQuotas}/${stats.totalQuotas} cotas · ${stats.pct}% · ${stats.statusLabel})`
          : title
      }
    >
      <svg
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
        className="-rotate-90 absolute inset-0"
        aria-hidden="true"
      >
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={strokeWidth}
        />
        {stats && (
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeOpacity={ringOpacity}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-300"
          />
        )}
      </svg>

      <div
        className="overflow-hidden rounded-full bg-[#09090B] border border-white/15 flex items-center justify-center"
        style={{
          width: dim - innerInset * 2,
          height: dim - innerInset * 2,
        }}
      >
        {logoUrl ? (
          <MediaFrame
            src={logoUrl}
            alt={`Logo ${title}`}
            className="h-full w-full object-contain p-0.5 bg-[#0A0A0A]"
          />
        ) : (
          <Mic2
            className={size === 'sm' ? 'h-3.5 w-3.5 text-[#fa6607]' : 'h-5 w-5 text-[#fa6607]'}
            aria-hidden="true"
          />
        )}
      </div>

      {stats && (
        <span
          className={`absolute -bottom-1 -right-1 rounded-full font-mono font-bold leading-none text-white shadow-md border border-[#0A0A0A] tabular-nums ${
            size === 'sm'
              ? 'px-1 py-[2px] text-[8px]'
              : size === 'md'
                ? 'px-1.5 py-[2px] text-[9px]'
                : 'px-1.5 py-0.5 text-[10px]'
          }`}
          style={{ backgroundColor: stats.color }}
        >
          {stats.soldQuotas}/{stats.totalQuotas}
        </span>
      )}
    </div>
  );
};

interface StudioScheduleModuleProps {
  isSuperAdmin?: boolean;
}

export const StudioScheduleModule: React.FC<StudioScheduleModuleProps> = ({ isSuperAdmin }) => {
  const {
    studioBookings,
    addStudioBooking,
    addStudioBookingsBulk,
    updateStudioBooking,
    updateStudioBookingStatus,
    deleteStudioBooking,
    deleteStudioBookingsBulk,
    podcastShows,
    updatePodcastShow,
    addPodcastShow,
    deletePodcastShow,
    teamMembers,
    activeAdminUserId,
    siteSettings,
  } = useFortMidia();

  const activeOperator = useMemo(
    () => teamMembers.find((m) => m.id === activeAdminUserId),
    [teamMembers, activeAdminUserId]
  );

  const canSuperAdminDelete =
    typeof isSuperAdmin === 'boolean'
      ? isSuperAdmin
      : Boolean(
          activeOperator &&
            (activeOperator.hierarchyLevel === 1 ||
              activeOperator.role === 'Super Admin / Diretoria')
        );

  const isHostProfile = activeOperator?.role === 'Apresentador';
  const isClientProfile = activeOperator?.role === 'Cliente / Anunciante';
  const isStudioManager =
    canSuperAdminDelete ||
    activeOperator?.role === 'Administrador' ||
    activeOperator?.role === 'Redator-Chefe' ||
    activeOperator?.role === 'Produtor Podcast';
  const canReserveStudioSpace =
    isStudioManager ||
    isHostProfile ||
    isClientProfile ||
    Boolean(activeOperator?.permissions?.canReserveStudio);

  const todayIso = useMemo(() => getTodayIso(), []);

  /* ---------------- Workspace Tabs & Real Calendar State ---------------- */
  const [activeView, setActiveView] = useState<
    'schedule' | 'realized' | 'reserve' | 'lineup' | 'report' | 'release'
  >(() => (isClientProfile ? 'reserve' : 'schedule'));
  const [releaseBookingId, setReleaseBookingId] = useState<string>('');

  useEffect(() => {
    if (isClientProfile && activeView !== 'reserve') {
      setActiveView('reserve');
    } else if (!isStudioManager && activeView === 'lineup') {
      setActiveView('schedule');
    }
  }, [isClientProfile, isStudioManager, activeView]);

  const [weekStartIso, setWeekStartIso] = useState<string>(() => getMondayOfIso(getTodayIso()));
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIso());
  const [tableScope, setTableScope] = useState<'week' | 'month' | 'all'>('week');
  const [statusFilter, setStatusFilter] = useState<'Todos' | StudioBooking['status']>('Todos');
  const [notice, setNotice] = useState<string | null>(null);

  /* ---------------- Inline Confirmations (Zero window.confirm) ---------------- */
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [confirmModalDelete, setConfirmModalDelete] = useState(false);
  const [confirmDeleteShowId, setConfirmDeleteShowId] = useState<string | null>(null);
  const [bulkDeleteMode, setBulkDeleteMode] = useState<'week' | 'month' | 'all' | null>(null);
  const [confirmApplyMonth, setConfirmApplyMonth] = useState(false);

  /* ---------------- New Booking Form State ---------------- */
  const [startHour, setStartHour] = useState('16:00');
  const [durationHours, setDurationHours] = useState(2);
  const [linkedShowId, setLinkedShowId] = useState('');
  const [programOrClient, setProgramOrClient] = useState('');
  const [bookingType, setBookingType] =
    useState<StudioBooking['bookingType']>('Grade Oficial (16h–20h)');
  const [hostOrResponsible, setHostOrResponsible] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhotoUrl, setGuestPhotoUrl] = useState('');
  const [episodeTheme, setEpisodeTheme] = useState('');
  const [episodeDescription, setEpisodeDescription] = useState('');
  const [bookingLogoUrl, setBookingLogoUrl] = useState('');
  const [error, setError] = useState('');

  /* ---------------- Edit & Post-Event Feedback Modal State ---------------- */
  const [editingBooking, setEditingBooking] = useState<StudioBooking | null>(null);
  const [editError, setEditError] = useState('');
  const [feedbackBooking, setFeedbackBooking] = useState<StudioBooking | null>(null);

  /* ---------------- Add New Podcast Show Form State ---------------- */
  const [newShowTitle, setNewShowTitle] = useState('');
  const [newShowHost, setNewShowHost] = useState('');
  const [newShowWeekday, setNewShowWeekday] = useState<number>(5); // Sábado
  const [newShowStartHour, setNewShowStartHour] = useState('16:00');
  const [newShowDuration, setNewShowDuration] = useState<number>(2);
  const [newShowLogoUrl, setNewShowLogoUrl] = useState(OFFICIAL_FORTNEWS_LOGO_URL);

  /* ---------------- Quick Add New Program & Host (Modal + Inline) ---------------- */
  const [showQuickProgramModal, setShowQuickProgramModal] = useState(false);
  const [showInlineNewProgram, setShowInlineNewProgram] = useState(false);
  const [quickProgramTitle, setQuickProgramTitle] = useState('');
  const [quickProgramHost, setQuickProgramHost] = useState('');
  const [quickProgramWeekday, setQuickProgramWeekday] = useState<number>(0);
  const [quickProgramStartHour, setQuickProgramStartHour] = useState('16:00');
  const [quickProgramDuration, setQuickProgramDuration] = useState<number>(2);
  const [quickProgramLogoUrl, setQuickProgramLogoUrl] = useState(OFFICIAL_FORTNEWS_LOGO_URL);
  const [quickProgramAutoLink, setQuickProgramAutoLink] = useState(true);
  const [quickProgramError, setQuickProgramError] = useState('');

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const openImageReleaseForBooking = (bookingId: string) => {
    setReleaseBookingId(bookingId);
    setActiveView('release');
  };

  /* ---------------- Dynamic Week & Month Derivations ---------------- */
  const weekDays = useMemo(() => buildWeekDays(weekStartIso, todayIso), [weekStartIso, todayIso]);
  const weekEndIso = weekDays[6]?.date ?? addDaysIso(weekStartIso, 6);
  const activeMonthKey = useMemo(() => selectedDate.slice(0, 7), [selectedDate]);
  const weekDateSet = useMemo(() => new Set(weekDays.map((d) => d.date)), [weekDays]);

  const jumpToDate = (isoDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return;
    setSelectedDate(isoDate);
    setWeekStartIso(getMondayOfIso(isoDate));
  };

  const jumpToMonth = (monthKey: string) => {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
    // Se for o mês atual, pula para hoje; caso contrário, para o dia 01 do mês escolhido
    const targetIso = todayIso.startsWith(monthKey) ? todayIso : `${monthKey}-01`;
    jumpToDate(targetIso);
  };

  const shiftWeek = (deltaWeeks: number) => {
    const nextMonday = addDaysIso(weekStartIso, deltaWeeks * 7);
    setWeekStartIso(nextMonday);
    setSelectedDate(nextMonday);
  };

  const jumpToToday = () => {
    setSelectedDate(todayIso);
    setWeekStartIso(getMondayOfIso(todayIso));
  };

  /* ---------------- Bookings by Scope & Month Index ---------------- */
  const weekBookings = useMemo(
    () =>
      studioBookings
        .filter((b) => weekDateSet.has(b.date))
        .sort((a, b) =>
          a.date === b.date ? a.startHour.localeCompare(b.startHour) : a.date.localeCompare(b.date)
        ),
    [studioBookings, weekDateSet]
  );

  const monthBookings = useMemo(
    () =>
      studioBookings
        .filter((b) => b.date.startsWith(activeMonthKey))
        .sort((a, b) =>
          a.date === b.date ? a.startHour.localeCompare(b.startHour) : a.date.localeCompare(b.date)
        ),
    [studioBookings, activeMonthKey]
  );

  const monthsWithBookings = useMemo(() => {
    const counts = new Map<string, number>();
    studioBookings.forEach((b) => {
      if (b.date && b.date.length >= 7) {
        const key = b.date.slice(0, 7);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .map(([monthKey, count]) => ({ monthKey, count }))
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [studioBookings]);

  const tableBookings = useMemo(() => {
    const base =
      tableScope === 'week'
        ? weekBookings
        : tableScope === 'month'
          ? monthBookings
          : [...studioBookings].sort((a, b) =>
              a.date === b.date
                ? a.startHour.localeCompare(b.startHour)
                : a.date.localeCompare(b.date)
            );
    if (statusFilter === 'Todos') return base;
    return base.filter((b) => b.status === statusFilter);
  }, [tableScope, weekBookings, monthBookings, studioBookings, statusFilter]);

  /* ---------------- Helpers ---------------- */
  const resolveShowForBooking = (bk: StudioBooking): PodcastShow | undefined => {
    if (bk.podcastShowId) {
      const byId = podcastShows.find((s) => s.id === bk.podcastShowId);
      if (byId) return byId;
    }
    const lower = bk.programOrClient.toLowerCase();
    return podcastShows.find((s) => lower.includes(s.title.toLowerCase()));
  };

  const uploadStudioLogoFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (url: string) => void,
    successNotice?: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await processUploadedLogo(file, {
        maxBytes: 85_000,
        maxDimension: 600,
      });
      onLoaded(result.dataUrl);
      if (successNotice) showTempNotice(successNotice);
    } catch (err) {
      showTempNotice(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar o logotipo selecionado.'
      );
    }
  };

  const uploadStudioPhotoFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (url: string) => void,
    successNotice?: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await processUploadedPhoto(file, {
        maxBytes: 58_000,
        maxDimension: 720,
      });
      onLoaded(result.dataUrl);
      if (successNotice) showTempNotice(successNotice);
    } catch (err) {
      showTempNotice(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar a foto selecionada.'
      );
    }
  };

  const handleLinkShowOnCreate = (showId: string) => {
    setLinkedShowId(showId);
    const show = podcastShows.find((s) => s.id === showId);
    if (show) {
      const parsed = parseShowProductionSlot(show);
      setProgramOrClient(show.title);
      setHostOrResponsible(show.host);
      setBookingType('Grade Oficial (16h–20h)');
      setBookingLogoUrl(show.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL);
      setStartHour(parsed.startHour);
      setDurationHours(parsed.durationHours);
      const targetDay = weekDays[parsed.weekdayIdx]?.date;
      if (targetDay) setSelectedDate(targetDay);
    }
  };

  /* ---------------- Production Model Actions ---------------- */
  const buildOfficialBookingsForWeek = (mondayIso: string): Omit<StudioBooking, 'id'>[] => {
    return podcastShows.map((show) => {
      const slot = parseShowProductionSlot(show);
      return {
        date: addDaysIso(mondayIso, slot.weekdayIdx),
        startHour: slot.startHour,
        durationHours: slot.durationHours,
        programOrClient: show.title,
        bookingType: 'Grade Oficial (16h–20h)',
        hostOrResponsible: show.host,
        hourlyRate: 0,
        status: 'Confirmado',
        podcastShowId: show.id,
        programLogoUrl: show.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
      };
    });
  };

  const handleApplyOfficialToWeek = () => {
    if (podcastShows.length === 0) {
      showTempNotice('Cadastre ao menos um programa na aba Grade Oficial antes de aplicar.');
      return;
    }
    const batch = buildOfficialBookingsForWeek(weekStartIso);
    const res = addStudioBookingsBulk(batch);
    if (res.addedCount === 0) {
      showTempNotice(
        `Todos os ${res.skippedConflicts} horários oficiais desta semana já estão preenchidos.`
      );
    } else {
      showTempNotice(
        `Grade Oficial aplicada: ${res.addedCount} programa(s) agendado(s) na semana de ${formatIsoDayMonth(weekStartIso)} a ${formatIsoDayMonth(weekEndIso)}${
          res.skippedConflicts > 0 ? ` (${res.skippedConflicts} já existentes preservados)` : ''
        }.`
      );
    }
  };

  const handleApplyOfficialToMonth = () => {
    if (podcastShows.length === 0) {
      setConfirmApplyMonth(false);
      showTempNotice('Cadastre ao menos um programa na aba Grade Oficial antes de aplicar.');
      return;
    }
    const [yStr, mStr] = activeMonthKey.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10); // 1..12
    const daysInMonth = new Date(year, month, 0).getDate();
    const batch: Omit<StudioBooking, 'id'>[] = [];

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dt = new Date(year, month - 1, day, 12, 0, 0);
      const jsDay = dt.getDay();
      const weekdayIdx = jsDay === 0 ? 6 : jsDay - 1;
      const iso = formatLocalIsoDate(dt);

      podcastShows.forEach((show) => {
        const slot = parseShowProductionSlot(show);
        if (slot.weekdayIdx === weekdayIdx) {
          batch.push({
            date: iso,
            startHour: slot.startHour,
            durationHours: slot.durationHours,
            programOrClient: show.title,
            bookingType: 'Grade Oficial (16h–20h)',
            hostOrResponsible: show.host,
            hourlyRate: 0,
            status: 'Confirmado',
            podcastShowId: show.id,
            programLogoUrl: show.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
          });
        }
      });
    }

    const res = addStudioBookingsBulk(batch);
    setConfirmApplyMonth(false);
    if (res.addedCount === 0) {
      showTempNotice(
        `A grade de ${formatMonthKeyLabel(activeMonthKey)} já estava preenchida (${res.skippedConflicts} horários preservados).`
      );
    } else {
      showTempNotice(
        `Grade Oficial aplicada em ${formatMonthKeyLabel(activeMonthKey)}: ${res.addedCount} gravações criadas${
          res.skippedConflicts > 0 ? ` (${res.skippedConflicts} já existentes mantidas)` : ''
        }.`
      );
    }
  };

  const handleCopyPreviousWeek = () => {
    const prevMonday = addDaysIso(weekStartIso, -7);
    const prevDateSet = new Set(WEEKDAY_META.map((_, idx) => addDaysIso(prevMonday, idx)));
    const prevWeekItems = studioBookings.filter((b) => prevDateSet.has(b.date));
    if (prevWeekItems.length === 0) {
      showTempNotice('Não há agendamentos na semana anterior para copiar.');
      return;
    }
    const shifted: Omit<StudioBooking, 'id'>[] = prevWeekItems.map((b) => ({
      date: addDaysIso(b.date, 7),
      startHour: b.startHour,
      durationHours: b.durationHours,
      programOrClient: b.programOrClient,
      bookingType: b.bookingType,
      hostOrResponsible: b.hostOrResponsible,
      hourlyRate: b.hourlyRate,
      status: 'Confirmado',
      podcastShowId: b.podcastShowId,
      programLogoUrl: b.programLogoUrl,
    }));
    const res = addStudioBookingsBulk(shifted);
    showTempNotice(
      res.addedCount > 0
        ? `${res.addedCount} agendamento(s) copiado(s) da semana anterior${
            res.skippedConflicts > 0 ? ` (${res.skippedConflicts} conflitos ignorados)` : ''
          }.`
        : 'Todos os horários da semana anterior já constam nesta semana.'
    );
  };

  const handleScheduleSingleShowInWeek = (show: PodcastShow) => {
    const slot = parseShowProductionSlot(show);
    const targetDate = addDaysIso(weekStartIso, slot.weekdayIdx);
    const res = addStudioBooking({
      date: targetDate,
      startHour: slot.startHour,
      durationHours: slot.durationHours,
      programOrClient: show.title,
      bookingType: 'Grade Oficial (16h–20h)',
      hostOrResponsible: show.host,
      hourlyRate: 0,
      status: 'Confirmado',
      podcastShowId: show.id,
      programLogoUrl: show.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
    });
    if (!res.ok) {
      showTempNotice(res.error || 'Horário já ocupado nesta semana.');
      return;
    }
    setActiveView('schedule');
    setSelectedDate(targetDate);
    showTempNotice(
      `"${show.title}" agendado para ${WEEKDAY_META[slot.weekdayIdx].short} · ${formatIsoDayMonth(targetDate)} às ${slot.startHour}.`
    );
  };

  /* ---------------- CRUD Handlers ---------------- */
  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!programOrClient.trim() || !hostOrResponsible.trim()) {
      setError('Informe o cliente/programa e o responsável pela sessão.');
      return;
    }

    if (!isStudioManager) {
      const daysAhead = getDaysUntilIso(selectedDate, todayIso);
      if (daysAhead < MIN_STUDIO_RESERVATION_DAYS) {
        setError(
          `A reserva pelo perfil de ${activeOperator?.role || 'Apresentador'} exige pelo menos ${MIN_STUDIO_RESERVATION_DAYS} dias de antecedência (até ${MIN_STUDIO_RESERVATION_DAYS} dias antes da gravação).`
        );
        return;
      }
    }

    const res = addStudioBooking({
      date: selectedDate,
      startHour,
      durationHours,
      programOrClient: programOrClient.trim(),
      bookingType,
      hostOrResponsible: hostOrResponsible.trim(),
      guestName: guestName.trim() || undefined,
      guestPhotoUrl: guestPhotoUrl.trim() || undefined,
      episodeTheme: episodeTheme.trim() || undefined,
      episodeDescription: episodeDescription.trim() || undefined,
      requesterType: isHostProfile ? 'Apresentador' : isClientProfile ? 'Cliente' : 'Produção',
      requesterName: activeOperator?.name || hostOrResponsible.trim(),
      hourlyRate: bookingType === 'Locação Avulsa' ? 300 : 0,
      status: isStudioManager ? 'Confirmado' : 'Reservado',
      podcastShowId: linkedShowId || undefined,
      programLogoUrl: bookingLogoUrl.trim() || undefined,
    });

    if (!res.ok) {
      setError(res.error || 'Horário indisponível.');
      return;
    }

    setError('');
    setWeekStartIso(getMondayOfIso(selectedDate));
    setLinkedShowId('');
    setProgramOrClient('');
    setHostOrResponsible('');
    setGuestName('');
    setGuestPhotoUrl('');
    setEpisodeTheme('');
    setEpisodeDescription('');
    setBookingLogoUrl('');
    showTempNotice(`Reserva confirmada para ${formatIsoToBr(selectedDate)} às ${startHour}.`);
  };

  const openEditModal = (bk: StudioBooking) => {
    const matchedShow = resolveShowForBooking(bk);
    setEditingBooking({
      ...bk,
      podcastShowId: bk.podcastShowId ?? matchedShow?.id ?? '',
      programLogoUrl: bk.programLogoUrl ?? matchedShow?.programLogoUrl ?? '',
    });
    setEditError('');
    setConfirmModalDelete(false);
  };

  const handleSaveEditBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    if (!editingBooking.programOrClient.trim() || !editingBooking.hostOrResponsible.trim()) {
      setEditError('Informe o programa/cliente e o responsável.');
      return;
    }

    const nextAired = Boolean(editingBooking.aired);
    const res = updateStudioBooking(editingBooking.id, {
      date: editingBooking.date,
      startHour: editingBooking.startHour,
      durationHours: editingBooking.durationHours,
      programOrClient: editingBooking.programOrClient.trim(),
      bookingType: editingBooking.bookingType,
      hostOrResponsible: editingBooking.hostOrResponsible.trim(),
      guestName: editingBooking.guestName?.trim() || undefined,
      guestPhotoUrl: editingBooking.guestPhotoUrl?.trim() || undefined,
      episodeTheme: editingBooking.episodeTheme?.trim() || undefined,
      episodeDescription: editingBooking.episodeDescription?.trim() || undefined,
      hourlyRate: editingBooking.bookingType === 'Locação Avulsa' ? 300 : 0,
      status: nextAired ? 'Gravado' : editingBooking.status,
      podcastShowId: editingBooking.podcastShowId || undefined,
      programLogoUrl: editingBooking.programLogoUrl?.trim() || undefined,
      aired: nextAired,
      airedAt: nextAired ? editingBooking.airedAt || new Date().toISOString() : undefined,
      airedBy: nextAired
        ? editingBooking.airedBy || activeOperator?.name || 'Produção FortNews'
        : undefined,
      airedUrl: editingBooking.airedUrl?.trim() || undefined,
    });

    if (!res.ok) {
      setEditError(res.error || 'Conflito de horário detectado.');
      return;
    }

    setWeekStartIso(getMondayOfIso(editingBooking.date));
    setSelectedDate(editingBooking.date);
    setEditingBooking(null);
    setEditError('');
    setConfirmModalDelete(false);
    showTempNotice('Agendamento atualizado com sucesso.');
  };

  const handleSavePostEventFeedback = (bookingId: string, patch: Partial<StudioBooking>) => {
    updateStudioBooking(bookingId, patch);
    setFeedbackBooking(null);
    showTempNotice(
      patch.postEventReport
        ? `Ocorrências e avaliação (${patch.postEventReport.starRating}★) salvas com sucesso.`
        : 'Avaliação pós-gravação removida do agendamento.'
    );
  };

  const handleConfirmDeleteBooking = (bk: StudioBooking) => {
    if (!canSuperAdminDelete) return;
    deleteStudioBooking(bk.id);
    setConfirmDeleteBookingId(null);
    setConfirmModalDelete(false);
    if (editingBooking?.id === bk.id) {
      setEditingBooking(null);
    }
    showTempNotice(`Agendamento "${bk.programOrClient}" (${formatIsoToBr(bk.date)}) excluído.`);
  };

  const handleConfirmBulkDeleteBookings = () => {
    if (!canSuperAdminDelete || !bulkDeleteMode) return;
    if (bulkDeleteMode === 'all') {
      const count = studioBookings.length;
      deleteStudioBookingsBulk();
      setBulkDeleteMode(null);
      setConfirmDeleteBookingId(null);
      setEditingBooking(null);
      showTempNotice(`Todos os ${count} agendamentos do estúdio foram excluídos.`);
      return;
    }

    const list = bulkDeleteMode === 'week' ? weekBookings : monthBookings;
    if (list.length === 0) {
      setBulkDeleteMode(null);
      return;
    }
    deleteStudioBookingsBulk(list.map((b) => b.id));
    setBulkDeleteMode(null);
    setConfirmDeleteBookingId(null);
    setEditingBooking(null);
    showTempNotice(
      bulkDeleteMode === 'week'
        ? `${list.length} agendamento(s) da semana exibida foram excluídos.`
        : `${list.length} agendamento(s) de ${formatMonthKeyLabel(activeMonthKey)} foram excluídos.`
    );
  };

  const handleAddPodcastShow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShowTitle.trim() || !newShowHost.trim()) return;
    addPodcastShow({
      title: newShowTitle.trim(),
      host: newShowHost.trim(),
      hostAvatarUrl: '/assets/aistudio/Microfone_dc305011.jpg',
      programLogoUrl: newShowLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL,
      schedule: formatScheduleHuman(newShowWeekday, newShowStartHour, newShowDuration),
      daySlot: formatDaySlotBadge(newShowWeekday, newShowStartHour),
      focus: 'Programa oficial do Estúdio FortNews Podcast.',
      episodeTitle: `Estreia — ${newShowTitle.trim()}`,
      durationSec: Math.round(newShowDuration * 3600),
      baseFreqHz: 220,
      accentNote: 'Grade FortNews',
      sponsorshipGoal: DEFAULT_GOAL,
      quotaValue: DEFAULT_QUOTA_VALUE,
      soldQuotas: 0,
      sponsors: [],
    });
    setNewShowTitle('');
    setNewShowHost('');
    setNewShowLogoUrl(OFFICIAL_FORTNEWS_LOGO_URL);
    showTempNotice('Programa adicionado à Grade Oficial de Produção.');
  };

  const handleQuickCreateProgramAndHost = (
    e?: React.FormEvent,
    forceLinkToBooking = false
  ) => {
    if (e) e.preventDefault();
    const cleanTitle = quickProgramTitle.trim();
    const cleanHost = quickProgramHost.trim();
    if (!cleanTitle || !cleanHost) {
      setQuickProgramError('Informe o nome do novo programa e o nome do apresentador.');
      return;
    }

    const createdShow = addPodcastShow({
      title: cleanTitle,
      host: cleanHost,
      hostAvatarUrl: '/assets/aistudio/Microfone_dc305011.jpg',
      programLogoUrl: quickProgramLogoUrl.trim() || OFFICIAL_FORTNEWS_LOGO_URL,
      schedule: formatScheduleHuman(
        quickProgramWeekday,
        quickProgramStartHour,
        quickProgramDuration
      ),
      daySlot: formatDaySlotBadge(quickProgramWeekday, quickProgramStartHour),
      focus: 'Programa oficial do Estúdio FortNews Podcast.',
      episodeTitle: `Estreia — ${cleanTitle}`,
      durationSec: Math.round(quickProgramDuration * 3600),
      baseFreqHz: 220,
      accentNote: 'Grade FortNews',
      sponsorshipGoal: DEFAULT_GOAL,
      quotaValue: DEFAULT_QUOTA_VALUE,
      soldQuotas: 0,
      sponsors: [],
    });

    const shouldLink = forceLinkToBooking || quickProgramAutoLink;
    if (shouldLink) {
      setLinkedShowId(createdShow.id);
      setProgramOrClient(createdShow.title);
      setHostOrResponsible(createdShow.host);
      setBookingLogoUrl(createdShow.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL);
      setStartHour(quickProgramStartHour);
      setDurationHours(quickProgramDuration);
      setBookingType('Grade Oficial (16h–20h)');
    }

    setQuickProgramTitle('');
    setQuickProgramHost('');
    setQuickProgramLogoUrl(OFFICIAL_FORTNEWS_LOGO_URL);
    setQuickProgramError('');
    setShowQuickProgramModal(false);
    setShowInlineNewProgram(false);
    showTempNotice(
      `Programa "${createdShow.title}" (Apres.: ${createdShow.host}) cadastrado${
        shouldLink ? ' e selecionado no agendamento!' : ' na Grade Oficial!'
      }`
    );
  };

  const handleToggleBookingAired = (booking: StudioBooking) => {
    const nextAired = !booking.aired;
    const res = updateStudioBooking(booking.id, {
      aired: nextAired,
      airedAt: nextAired ? new Date().toISOString() : undefined,
      airedBy: nextAired ? activeOperator?.name || 'Produção FortNews' : undefined,
      status: nextAired ? 'Gravado' : booking.status,
    });
    if (!res.ok) {
      showTempNotice(res.error || 'Não foi possível atualizar o status de exibição.');
      return;
    }
    showTempNotice(
      nextAired
        ? `"${booking.programOrClient}" marcado como FOI PARA O AR.`
        : `"${booking.programOrClient}" desmarcado de Foi para o Ar.`
    );
  };

  const handleSaveBookingAiredUrl = (bookingId: string, airedUrl: string) => {
    const cleanUrl = airedUrl.trim();
    const target = studioBookings.find((b) => b.id === bookingId);
    updateStudioBooking(bookingId, {
      airedUrl: cleanUrl || undefined,
      ...(cleanUrl && target && !target.aired
        ? {
            aired: true,
            airedAt: new Date().toISOString(),
            airedBy: activeOperator?.name || 'Produção FortNews',
            status: 'Gravado' as const,
          }
        : {}),
    });
    showTempNotice(
      cleanUrl
        ? 'Link de exibição salvo e programa marcado como Foi para o Ar.'
        : 'Link de exibição removido.'
    );
  };

  const handleUpdateShowProductionSlot = (
    show: PodcastShow,
    patch: { weekdayIdx?: number; startHour?: string; durationHours?: number }
  ) => {
    const current = parseShowProductionSlot(show);
    const nextWeekday = patch.weekdayIdx ?? current.weekdayIdx;
    const nextStart = patch.startHour ?? current.startHour;
    const nextDuration = patch.durationHours ?? current.durationHours;
    updatePodcastShow(show.id, {
      daySlot: formatDaySlotBadge(nextWeekday, nextStart),
      schedule: formatScheduleHuman(nextWeekday, nextStart, nextDuration),
      durationSec: Math.round(nextDuration * 3600),
    });
  };

  /* ---------------- Aggregated KPIs ---------------- */
  const weekRentalRevenue = useMemo(
    () =>
      weekBookings
        .filter((b) => b.bookingType === 'Locação Avulsa')
        .reduce((acc, b) => acc + b.durationHours * b.hourlyRate, 0),
    [weekBookings]
  );

  const monthRentalRevenue = useMemo(
    () =>
      monthBookings
        .filter((b) => b.bookingType === 'Locação Avulsa')
        .reduce((acc, b) => acc + b.durationHours * b.hourlyRate, 0),
    [monthBookings]
  );

  const sponsorshipTotals = useMemo(() => {
    return podcastShows.reduce(
      (acc, show) => {
        const s = getSponsorshipStats(show);
        acc.raised += s.raised;
        acc.goal += s.goal;
        acc.soldQuotas += s.soldQuotas;
        acc.totalQuotas += s.totalQuotas;
        if (s.pct >= 100) acc.completedShows += 1;
        return acc;
      },
      { raised: 0, goal: 0, soldQuotas: 0, totalQuotas: 0, completedShows: 0 }
    );
  }, [podcastShows]);

  const globalPct =
    sponsorshipTotals.goal > 0
      ? Math.min(100, Math.round((sponsorshipTotals.raised / sponsorshipTotals.goal) * 100))
      : 0;

  const evaluatedBookingsCount = useMemo(
    () => studioBookings.filter((b) => Boolean(b.postEventReport)).length,
    [studioBookings]
  );

  const pendingRecordedCount = useMemo(
    () => studioBookings.filter((b) => b.status === 'Gravado' && !b.postEventReport).length,
    [studioBookings]
  );

  const pendingReservedSpacesCount = useMemo(
    () => studioBookings.filter((b) => b.status === 'Reservado').length,
    [studioBookings]
  );

  const savedReleasesCount = useMemo(
    () => studioBookings.filter((b) => Boolean(b.guestAuthorizationSurvey)).length,
    [studioBookings]
  );

  const realizedBookingsCount = useMemo(
    () =>
      studioBookings.filter(
        (b) => b.status === 'Gravado' || Boolean(b.aired) || b.date <= todayIso
      ).length,
    [studioBookings, todayIso]
  );

  const airedBookingsCount = useMemo(
    () => studioBookings.filter((b) => Boolean(b.aired)).length,
    [studioBookings]
  );

  return (
    <div className="space-y-6">
      {/* Header & Production KPIs */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#fa6607]">
            <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Estúdio FortNews Podcast ·{' '}
              {isHostProfile
                ? 'Acesso Apresentador (Reserva até 5 dias antes)'
                : isClientProfile
                  ? 'Reserva de Espaço para Clientes'
                  : 'Operação de Produção'}
            </span>
          </div>
          <h2 className="mt-0.5 font-display text-xl font-bold text-white">
            {isClientProfile
              ? 'Estúdio Podcast — Reserva de Espaço & Envio de Pauta'
              : 'Agendamento de Estúdio — Grade Real & Modelo de Produção'}
          </h2>
          <p className="text-xs text-zinc-400">
            {isClientProfile
              ? 'Reserve o estúdio com até 5 dias de antecedência enviando nome do convidado, foto, tema e descrição do programa.'
              : isHostProfile
                ? 'Perfil Apresentador ativo: consulte a grade semanal, reserve o espaço com até 5 dias de antecedência com convidado, foto, tema e descrição.'
                : 'Navegue livremente por qualquer semana ou mês, gerencie reservas antecipadas de apresentadores/clientes e acompanhe metas e ocorrências.'}
          </p>
        </div>

        {isClientProfile ? (
          <div className="rounded-xl border border-[#fa6607]/35 bg-[#141417] px-4 py-3 text-xs">
            <div className="font-semibold text-[#ff9d5c] flex items-center gap-1.5">
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>Antecedência Mínima: {MIN_STUDIO_RESERVATION_DAYS} dias</span>
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              Envie convidado, foto, tema e descrição para agilizar a produção do seu episódio.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-500/25 bg-[#141417] px-4 py-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <Target className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Patrocínio ({sponsorshipTotals.soldQuotas}/{sponsorshipTotals.totalQuotas})
                </span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {globalPct}%
                </span>
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                R$ {sponsorshipTotals.raised.toLocaleString('pt-BR')}
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#fa6607] via-amber-400 to-emerald-500 transition-all duration-300"
                  style={{ width: `${globalPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#141417] px-4 py-2.5">
              <div className="text-[11px] text-zinc-400">Semana Exibida</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                {weekBookings.length} gravação{weekBookings.length === 1 ? '' : 'ões'}
              </div>
              <div className="text-[10px] text-zinc-500">
                {formatIsoDayMonth(weekStartIso)} a {formatIsoDayMonth(weekEndIso)} · Total:{' '}
                {studioBookings.length}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#141417] px-4 py-2.5">
              <div className="text-[11px] text-zinc-400">Locações Avulsas</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#fa6607] tabular-nums">
                R$ {monthRentalRevenue.toLocaleString('pt-BR')}
              </div>
              <div className="text-[10px] text-zinc-500">
                Mês ({formatMonthKeyShort(activeMonthKey)}) · Semana: R${' '}
                {weekRentalRevenue.toLocaleString('pt-BR')}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Workspace Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="inline-flex flex-wrap rounded-xl border border-white/10 bg-[#111114] p-1 gap-1">
          {!isClientProfile && (
            <button
              type="button"
              onClick={() => setActiveView('schedule')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeView === 'schedule'
                  ? 'bg-[#fa6607] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Agenda Semanal &amp; Reservas ({studioBookings.length})
            </button>
          )}

          {!isClientProfile && (
            <button
              type="button"
              onClick={() => setActiveView('realized')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeView === 'realized'
                  ? 'bg-emerald-600 text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Programas Realizados</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  activeView === 'realized'
                    ? 'bg-black/25 text-white'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
                title={`${airedBookingsCount} de ${realizedBookingsCount} programas realizados já foram para o ar`}
              >
                {airedBookingsCount}/{realizedBookingsCount} no ar
              </span>
            </button>
          )}

          {canReserveStudioSpace && (
            <button
              type="button"
              onClick={() => setActiveView('reserve')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeView === 'reserve'
                  ? 'bg-[#fa6607] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reservar Espaço (5 dias)</span>
              {pendingReservedSpacesCount > 0 && !isClientProfile && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    activeView === 'reserve'
                      ? 'bg-black/25 text-white'
                      : 'bg-[#fa6607]/20 text-[#ff9d5c]'
                  }`}
                >
                  {pendingReservedSpacesCount}
                </span>
              )}
            </button>
          )}

          {isStudioManager && (
            <button
              type="button"
              onClick={() => setActiveView('lineup')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeView === 'lineup'
                  ? 'bg-[#fa6607] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Modelo de Produção &amp; Patrocínios ({podcastShows.length})
            </button>
          )}

          {!isClientProfile && (
            <button
              type="button"
              onClick={() => setActiveView('report')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'report'
                  ? 'bg-[#fa6607] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ocorrências &amp; Relatório ({evaluatedBookingsCount})</span>
              {pendingRecordedCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    activeView === 'report'
                      ? 'bg-black/25 text-white'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                  title={`${pendingRecordedCount} gravação(ões) marcada(s) como Gravado sem avaliação`}
                >
                  {pendingRecordedCount} pend.
                </span>
              )}
            </button>
          )}

          {!isClientProfile && (
            <button
              type="button"
              onClick={() => setActiveView('release')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'release'
                  ? 'bg-[#fa6607] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Termo de Imagem &amp; Pesquisa ({savedReleasesCount})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isClientProfile && (
            <button
              type="button"
              onClick={() => {
                setQuickProgramError('');
                setQuickProgramAutoLink(true);
                setShowQuickProgramModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/15 px-3 py-1.5 text-xs font-semibold text-[#ff9d5c] hover:bg-[#fa6607] hover:text-white transition-colors cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              + Novo Programa &amp; Apresentador
            </button>
          )}

          {/* Super Admin Bulk Clear Trigger */}
          {canSuperAdminDelete && activeView === 'schedule' && studioBookings.length > 0 && (
            <button
              type="button"
              onClick={() => setBulkDeleteMode((prev) => (prev ? null : 'week'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Limpar Agenda (Super Admin)
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200"
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Fechar aviso"
            className="rounded p-1 text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Inline Super Admin Bulk Delete Panel */}
      {canSuperAdminDelete && bulkDeleteMode && studioBookings.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/45 bg-red-950/40 p-4 space-y-3"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs text-red-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-red-200">
                  Exclusão em Massa da Agenda do Estúdio (Exclusivo Super Admin)
                </div>
                <p className="mt-0.5 text-red-100/85">
                  Escolha o período que deseja limpar antes de montar a grade real de produção:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBulkDeleteMode(null)}
              className="self-end sm:self-start rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              Fechar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkDeleteMode('week')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                bulkDeleteMode === 'week'
                  ? 'border-red-400 bg-red-500/25 text-white'
                  : 'border-white/15 bg-black/30 text-zinc-300 hover:bg-white/5'
              }`}
            >
              Semana Exibida ({weekBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setBulkDeleteMode('month')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                bulkDeleteMode === 'month'
                  ? 'border-red-400 bg-red-500/25 text-white'
                  : 'border-white/15 bg-black/30 text-zinc-300 hover:bg-white/5'
              }`}
            >
              Mês {formatMonthKeyShort(activeMonthKey)} ({monthBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setBulkDeleteMode('all')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                bulkDeleteMode === 'all'
                  ? 'border-red-400 bg-red-500/25 text-white'
                  : 'border-white/15 bg-black/30 text-zinc-300 hover:bg-white/5'
              }`}
            >
              Todos os Agendamentos ({studioBookings.length})
            </button>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkDeleteMode(null)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  (bulkDeleteMode === 'week' && weekBookings.length === 0) ||
                  (bulkDeleteMode === 'month' && monthBookings.length === 0)
                }
                onClick={handleConfirmBulkDeleteBookings}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Confirmar Exclusão (
                {bulkDeleteMode === 'all'
                  ? studioBookings.length
                  : bulkDeleteMode === 'week'
                    ? weekBookings.length
                    : monthBookings.length}
                )
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
       * ABA 1: AGENDA SEMANAL REAL & RESERVAS
       * ===================================================================== */}
      {activeView === 'schedule' && (
        <div className="space-y-6">
          {/* Calendar & Production Model Toolbar */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Real Date & Month Navigation */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftWeek(-1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#fa6607] hover:text-white cursor-pointer"
                  title="Semana anterior"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Anterior</span>
                </button>

                <button
                  type="button"
                  onClick={jumpToToday}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/15 px-3 py-1.5 text-xs font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/25 cursor-pointer"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Hoje ({formatIsoDayMonth(todayIso)})
                </button>

                <button
                  type="button"
                  onClick={() => shiftWeek(1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#fa6607] hover:text-white cursor-pointer"
                  title="Próxima semana"
                >
                  <span className="hidden sm:inline">Próxima</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>

                <div className="h-5 w-px bg-white/10 hidden sm:block" />

                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-xs text-zinc-300">
                  <span className="text-[10px] text-zinc-500 uppercase font-semibold">Mês</span>
                  <input
                    type="month"
                    aria-label="Selecionar mês da grade"
                    value={activeMonthKey}
                    onChange={(e) => jumpToMonth(e.target.value)}
                    className="bg-transparent font-mono text-xs text-white focus:outline-none cursor-pointer"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-xs text-zinc-300">
                  <span className="text-[10px] text-zinc-500 uppercase font-semibold">Data</span>
                  <input
                    type="date"
                    aria-label="Ir para data específica"
                    value={selectedDate}
                    onChange={(e) => jumpToDate(e.target.value)}
                    className="bg-transparent font-mono text-xs text-white focus:outline-none cursor-pointer"
                  />
                </label>
              </div>

              {/* Production Model Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {isStudioManager ? (
                  <>
                    <button
                      type="button"
                      onClick={handleApplyOfficialToWeek}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                      title="Preenche automaticamente os dias desta semana com os programas da Grade Oficial"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Aplicar Grade na Semana
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmApplyMonth((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/10 px-3 py-1.5 text-xs font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/20 cursor-pointer"
                      title="Aplica toda a Grade Oficial em todas as semanas do mês selecionado"
                    >
                      <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                      Preencher {formatMonthKeyShort(activeMonthKey)}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyPreviousWeek}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/35 cursor-pointer"
                      title="Duplica os agendamentos da semana anterior para esta semana"
                    >
                      <Copy className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      Copiar Semana Anterior
                    </button>
                  </>
                ) : (
                  canReserveStudioSpace && (
                    <button
                      type="button"
                      onClick={() => setActiveView('reserve')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Reservar Espaço (até 5 dias antes)
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Inline Confirmation for Applying Official Grade to Entire Month */}
            {confirmApplyMonth && (
              <div className="flex flex-col gap-2.5 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/10 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <span className="text-zinc-100">
                  Aplicar todos os <strong className="text-white">{podcastShows.length}</strong>{' '}
                  programas da Grade Oficial em todas as semanas de{' '}
                  <strong className="text-[#ff9d5c]">{formatMonthKeyLabel(activeMonthKey)}</strong>?
                  Horários já ocupados serão mantidos intactos.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmApplyMonth(false)}
                    className="rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyOfficialToMonth}
                    className="rounded bg-[#fa6607] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                  >
                    Confirmar Mês Inteiro
                  </button>
                </div>
              </div>
            )}

            {/* Quick Month Chips when bookings exist in other months (e.g., old Nov demo or future months) */}
            {monthsWithBookings.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5 text-[11px]">
                <span className="text-zinc-400 font-medium">Meses com agendamentos:</span>
                {monthsWithBookings.map(({ monthKey, count }) => {
                  const isCurrent = monthKey === activeMonthKey;
                  return (
                    <button
                      key={monthKey}
                      type="button"
                      onClick={() => jumpToMonth(monthKey)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                        isCurrent
                          ? 'border-[#fa6607] bg-[#fa6607]/20 text-white font-semibold'
                          : 'border-white/15 bg-[#0A0A0A] text-zinc-300 hover:border-[#fa6607]/60 hover:text-white'
                      }`}
                    >
                      <span>{formatMonthKeyShort(monthKey)}</span>
                      <span className="rounded bg-white/10 px-1 text-[9px] tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Weekly Production Matrix (Full Width — 7 Days Seg–Dom) */}
          <div className="rounded-xl border border-white/10 bg-[#111114] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Sparkles className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                  <span>
                    Grade Semanal · {formatIsoDayMonth(weekStartIso)} a{' '}
                    {formatIsoDayMonth(weekEndIso)} ({formatMonthKeyLabel(activeMonthKey)})
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Clique em um dia para pré-preencher o formulário abaixo ou clique em um bloco para
                  ajustar horário, programa e logo.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 rounded border border-[#fa6607]/40 bg-[#fa6607]/15 px-2 py-0.5 font-semibold text-[#fa6607]">
                  ★ Faixa Nobre 16h–20h
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 font-semibold text-[#D4AF37]">
                  Locação Avulsa
                </span>
              </div>
            </div>

            <FloatingHorizontalScroll label="Role os 7 dias da Grade Semanal lateralmente">
              <div className="grid min-w-[980px] grid-cols-7 gap-2.5 pb-1">
                {weekDays.map((day) => {
                  const dayBookings = studioBookings
                    .filter((b) => b.date === day.date)
                    .sort((a, b) => a.startHour.localeCompare(b.startHour));
                  const isActiveDay = selectedDate === day.date;

                  return (
                    <div
                      key={day.date}
                      onClick={() => setSelectedDate(day.date)}
                      className={`rounded-lg border p-2.5 transition-colors cursor-pointer flex flex-col min-h-[220px] ${
                        isActiveDay
                          ? 'border-[#fa6607] bg-[#fa6607]/[0.07]'
                          : day.isToday
                            ? 'border-emerald-500/45 bg-emerald-500/[0.04]'
                            : 'border-white/10 bg-[#16161A] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 border-b border-white/10 pb-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-xs font-semibold text-white tabular-nums truncate">
                            {day.label}
                          </span>
                          {day.isToday && (
                            <span className="rounded bg-emerald-500/20 px-1 py-[1px] text-[8px] font-bold uppercase text-emerald-300">
                              Hoje
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                          {dayBookings.length}
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-2 flex-1">
                        {dayBookings.length === 0 ? (
                          <div className="rounded-md border border-dashed border-white/10 py-6 text-center text-[11px] text-zinc-500">
                            Livre
                          </div>
                        ) : (
                          dayBookings.map((bk) => {
                            const matchedShow = resolveShowForBooking(bk);
                            const stats = matchedShow
                              ? getSponsorshipStats(matchedShow)
                              : undefined;
                            const logo = bk.programLogoUrl || matchedShow?.programLogoUrl;
                            const prime = isPrimeTimeHour(bk.startHour);
                            const isOfficial = bk.bookingType === 'Grade Oficial (16h–20h)';
                            const isConfirming = confirmDeleteBookingId === bk.id;

                            return (
                              <div
                                key={bk.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(bk);
                                }}
                                className={`group relative rounded-lg border p-2 text-[11px] transition-all hover:brightness-110 cursor-pointer ${
                                  prime || isOfficial
                                    ? 'border-[#fa6607]/45 bg-[#fa6607]/12 text-zinc-100'
                                    : 'border-[#D4AF37]/35 bg-[#D4AF37]/10 text-zinc-100'
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  <ProgramLogoMeter
                                    logoUrl={logo}
                                    title={matchedShow?.title || bk.programOrClient}
                                    stats={stats}
                                    size="sm"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-mono font-bold tabular-nums text-[10px] text-white">
                                        {bk.startHour}–{formatEndTime(bk.startHour, bk.durationHours)}
                                      </span>
                                      {canSuperAdminDelete && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmDeleteBookingId((prev) =>
                                              prev === bk.id ? null : bk.id
                                            );
                                          }}
                                          title="Excluir agendamento (Super Admin)"
                                          aria-label={`Excluir agendamento ${bk.programOrClient}`}
                                          className={`inline-flex h-5 w-5 items-center justify-center rounded border transition-colors cursor-pointer ${
                                            isConfirming
                                              ? 'border-red-500/70 bg-red-500/25 text-red-200'
                                              : 'border-white/10 bg-black/30 text-zinc-400 hover:border-red-500/50 hover:bg-red-500/20 hover:text-red-200'
                                          }`}
                                        >
                                          <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
                                    {prime && (
                                      <span className="inline-block mt-0.5 rounded bg-[#fa6607]/25 px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-[#ff9d5c]">
                                        Faixa Nobre
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {canSuperAdminDelete && isConfirming && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="mt-2 flex items-center justify-between gap-1.5 rounded border border-red-500/50 bg-red-950/80 px-2 py-1.5 text-[10px]"
                                  >
                                    <span className="font-medium text-red-200">Excluir?</span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBookingId(null)}
                                        className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                                      >
                                        Não
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmDeleteBooking(bk)}
                                        className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                                      >
                                        Sim
                                      </button>
                                    </div>
                                  </div>
                                )}

                                <div className="mt-1.5 font-semibold leading-snug text-white line-clamp-2">
                                  {bk.programOrClient}
                                </div>
                                <div className="mt-0.5 text-[10px] text-zinc-400 truncate">
                                  {bk.hostOrResponsible}
                                </div>
                                {(bk.postEventReport?.guestName || bk.guestName) && (
                                  <div className="mt-1 flex items-center gap-1.5 text-[9px] text-sky-300">
                                    {bk.guestPhotoUrl ? (
                                      <MediaFrame
                                        src={bk.guestPhotoUrl}
                                        alt={bk.postEventReport?.guestName || bk.guestName || 'Convidado'}
                                        className="h-4 w-4 rounded-full object-cover border border-sky-400/50 shrink-0"
                                      />
                                    ) : (
                                      <UserCheck className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    )}
                                    <span className="truncate font-medium">
                                      {bk.postEventReport?.guestName || bk.guestName}
                                    </span>
                                  </div>
                                )}
                                {bk.episodeTheme && (
                                  <div
                                    className="mt-0.5 text-[9px] text-zinc-300 line-clamp-1"
                                    title={bk.episodeTheme}
                                  >
                                    Tema: {bk.episodeTheme}
                                  </div>
                                )}

                                {bk.postEventReport && (
                                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 rounded border border-amber-400/25 bg-black/40 px-1.5 py-1 text-[9px]">
                                    <span className="inline-flex items-center gap-0.5 font-mono font-bold text-amber-300">
                                      <Star
                                        className="h-2.5 w-2.5"
                                        fill="currentColor"
                                        aria-hidden="true"
                                      />
                                      {bk.postEventReport.starRating}/5
                                    </span>
                                    {bk.postEventReport.occurrences.some(
                                      (o) => o !== NO_OCCURRENCE_VALUE
                                    ) ? (
                                      <span className="text-amber-200 font-semibold">
                                        {
                                          bk.postEventReport.occurrences.filter(
                                            (o) => o !== NO_OCCURRENCE_VALUE
                                          ).length
                                        }{' '}
                                        ocorr.
                                      </span>
                                    ) : (
                                      <span className="text-emerald-300 font-semibold">
                                        100% OK
                                      </span>
                                    )}
                                  </div>
                                )}

                                {stats && (
                                  <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-white/10 pt-1 text-[9px]">
                                    <span
                                      className="font-mono font-semibold"
                                      style={{ color: stats.color }}
                                    >
                                      R$ {stats.raised.toLocaleString('pt-BR')}
                                    </span>
                                    <span className="text-zinc-400 font-mono">
                                      {stats.pct}% meta
                                    </span>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleBookingAired(bk);
                                  }}
                                  title={
                                    bk.aired
                                      ? 'Programa já marcado como Foi para o Ar — clique para desmarcar'
                                      : 'Clique para ticar que este programa foi para o ar'
                                  }
                                  className={`mt-1.5 flex w-full items-center justify-center gap-1.5 rounded border px-1.5 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                                    bk.aired
                                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                      : 'border-white/15 bg-black/45 text-zinc-300 hover:border-emerald-400/50 hover:text-emerald-200'
                                  }`}
                                >
                                  {bk.aired ? (
                                    <CheckSquare className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                  ) : (
                                    <Square className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                                  )}
                                  {bk.aired ? 'Foi para o Ar' : 'Ticar: Foi p/ Ar'}
                                </button>

                                <div className="mt-1 grid grid-cols-3 gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditModal(bk);
                                    }}
                                    className="inline-flex items-center justify-center gap-1 rounded border border-white/15 bg-black/40 px-1 py-1 text-[10px] font-medium text-zinc-200 hover:border-[#fa6607] hover:text-white cursor-pointer"
                                  >
                                    <Edit3 className="h-2.5 w-2.5 text-[#fa6607]" aria-hidden="true" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFeedbackBooking(bk);
                                    }}
                                    title="Registrar ocorrências, convidado recorrente e estrelas"
                                    className={`inline-flex items-center justify-center gap-1 rounded border px-1 py-1 text-[10px] font-medium cursor-pointer ${
                                      bk.postEventReport
                                        ? 'border-amber-400/45 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                                        : 'border-white/15 bg-black/40 text-zinc-200 hover:border-amber-400 hover:text-amber-200'
                                    }`}
                                  >
                                    <Star
                                      className="h-2.5 w-2.5 text-amber-400"
                                      fill={bk.postEventReport ? 'currentColor' : 'none'}
                                      aria-hidden="true"
                                    />
                                    {bk.postEventReport ? `${bk.postEventReport.starRating}★` : 'Avaliar'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openImageReleaseForBooking(bk.id);
                                    }}
                                    title="Autorização de direito de imagem, cortes e pesquisa em PDF"
                                    className={`inline-flex items-center justify-center gap-1 rounded border px-1 py-1 text-[10px] font-medium cursor-pointer ${
                                      bk.guestAuthorizationSurvey
                                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                                        : 'border-white/15 bg-black/40 text-zinc-200 hover:border-emerald-400 hover:text-emerald-200'
                                    }`}
                                  >
                                    <FileText
                                      className="h-2.5 w-2.5 text-emerald-400"
                                      aria-hidden="true"
                                    />
                                    Termo
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </FloatingHorizontalScroll>
          </div>

          {/* Bottom Split: New Booking Form + Filterable Bookings Table */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* New Booking Form */}
            <form
              onSubmit={handleBook}
              className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3.5 self-start"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-white">Novo Agendamento</h3>
                </div>
                <span className="font-mono text-[10px] text-[#ff9d5c]">
                  {formatIsoToBr(selectedDate)}
                </span>
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-zinc-400">
                    Vincular Programa Oficial (preenche dia e hora)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickProgramError('');
                      setShowInlineNewProgram((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/45 bg-[#fa6607]/15 px-2 py-0.5 text-[10px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607] hover:text-white transition-colors cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    {showInlineNewProgram ? 'Fechar' : 'Novo Programa'}
                  </button>
                </div>

                {showInlineNewProgram && (
                  <div className="rounded-lg border border-[#fa6607]/35 bg-[#0A0A0C] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#ff9d5c] flex items-center gap-1.5">
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Cadastrar Novo Programa &amp; Apresentador
                      </span>
                    </div>
                    {quickProgramError && (
                      <p className="text-[11px] text-red-300">{quickProgramError}</p>
                    )}
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={quickProgramTitle}
                        onChange={(e) => {
                          setQuickProgramTitle(e.target.value);
                          setQuickProgramError('');
                        }}
                        placeholder="Nome do novo programa (ex.: Voz Empreendedora)"
                        className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={quickProgramHost}
                        onChange={(e) => {
                          setQuickProgramHost(e.target.value);
                          setQuickProgramError('');
                        }}
                        placeholder="Nome do(a) apresentador(a) *"
                        className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          aria-label="Dia padrão do novo programa"
                          value={quickProgramWeekday}
                          onChange={(e) => setQuickProgramWeekday(Number(e.target.value))}
                          className="rounded-lg border border-white/15 bg-[#121215] px-2 py-1.5 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                        >
                          {WEEKDAY_META.map((d) => (
                            <option key={d.idx} value={d.idx}>
                              {d.short}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Horário padrão do novo programa"
                          value={quickProgramStartHour}
                          onChange={(e) => setQuickProgramStartHour(e.target.value)}
                          className="rounded-lg border border-white/15 bg-[#121215] px-2 py-1.5 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                        >
                          {HOURS.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Duração padrão do novo programa"
                          value={quickProgramDuration}
                          onChange={(e) => setQuickProgramDuration(Number(e.target.value))}
                          className="rounded-lg border border-white/15 bg-[#121215] px-2 py-1.5 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                        >
                          {[1, 2, 3, 4].map((h) => (
                            <option key={h} value={h}>
                              {h}h
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickCreateProgramAndHost(undefined, true)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Salvar Programa e Usar Agora
                      </button>
                    </div>
                  </div>
                )}

                <select
                  value={linkedShowId}
                  onChange={(e) => handleLinkShowOnCreate(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  <option value="">— Sessão Avulsa ou Personalizada —</option>
                  {podcastShows.map((show) => {
                    const st = getSponsorshipStats(show);
                    return (
                      <option key={show.id} value={show.id}>
                        {show.title} — Apres.: {show.host} ({show.daySlot} · {st.soldQuotas}/{st.totalQuotas} cotas)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Dia da Semana Exibida
                  </label>
                  <select
                    value={weekDateSet.has(selectedDate) ? selectedDate : ''}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {weekDays.map((d) => (
                      <option key={d.date} value={d.date}>
                        {d.label}
                      </option>
                    ))}
                    {!weekDateSet.has(selectedDate) && (
                      <option value="">Outra data ({formatIsoDayMonth(selectedDate)})</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Data Exata
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => jumpToDate(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs font-mono text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">Início</label>
                  <select
                    value={startHour}
                    onChange={(e) => setStartHour(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs font-mono text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {h} {isPrimeTimeHour(h) ? '★ Nobre' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Duração
                  </label>
                  <select
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs font-mono text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {DURATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Modalidade
                </label>
                <select
                  value={bookingType}
                  onChange={(e) => setBookingType(e.target.value as StudioBooking['bookingType'])}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  <option value="Grade Oficial (16h–20h)">Grade Oficial FortNews (16h–20h)</option>
                  <option value="Locação Avulsa">Locação Avulsa (R$ 300/h)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Programa ou Cliente *
                </label>
                <input
                  type="text"
                  value={programOrClient}
                  onChange={(e) => setProgramOrClient(e.target.value)}
                  placeholder="Ex: ReVira / Empresa X"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Apresentador ou Responsável *
                </label>
                <input
                  type="text"
                  value={hostOrResponsible}
                  onChange={(e) => setHostOrResponsible(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Convidado(s) Previsto(s) (opcional)
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Ex: Dr. Marcos Oliveira, Ana Paula..."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Foto do Convidado (opcional)
                </label>
                <div className="flex items-center gap-2">
                  {guestPhotoUrl && (
                    <MediaFrame
                      src={guestPhotoUrl}
                      alt={guestName || 'Convidado'}
                      className="h-8 w-8 rounded-lg object-cover border border-white/20 shrink-0"
                    />
                  )}
                  <div className="w-full space-y-2">
                    <input
                      type="text"
                      value={guestPhotoUrl.startsWith('data:') ? '' : guestPhotoUrl}
                      onChange={(e) => setGuestPhotoUrl(e.target.value)}
                      placeholder={
                        guestPhotoUrl.startsWith('data:')
                          ? 'Foto enviada do dispositivo'
                          : 'Ou cole a URL da foto...'
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#fa6607] focus:outline-none"
                    />
                    <ImageUploadDropzone
                      variant="compact"
                      label={guestPhotoUrl ? 'Trocar Foto do Convidado' : 'Enviar Foto do Convidado'}
                      helperText="ou arraste e solte aqui"
                      onFileSelected={async (f) => {
                        if (f.type.startsWith('image/')) {
                          const compressed = await compressStudioImageFile(f, 520);
                          setGuestPhotoUrl(compressed);
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Tema do Episódio (opcional)
                </label>
                <input
                  type="text"
                  value={episodeTheme}
                  onChange={(e) => setEpisodeTheme(e.target.value)}
                  placeholder="Ex: Empreendedorismo e inovação na região"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Descrição / Sinopse (opcional)
                </label>
                <textarea
                  rows={2}
                  value={episodeDescription}
                  onChange={(e) => setEpisodeDescription(e.target.value)}
                  placeholder="Resumo da pauta e tópicos do programa..."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Logo do Programa / Cliente (opcional)
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    value={bookingLogoUrl}
                    onChange={(e) => setBookingLogoUrl(e.target.value)}
                    placeholder="URL da imagem ou faça upload abaixo..."
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#fa6607] focus:outline-none"
                  />
                  <ImageUploadDropzone
                    variant="compact"
                    label={bookingLogoUrl ? 'Trocar Logo' : 'Enviar Logo'}
                    helperText="ou arraste e solte aqui"
                    previewUrl={bookingLogoUrl || undefined}
                    onClear={() => setBookingLogoUrl('')}
                    onChange={(e) => void uploadStudioLogoFile(e, (url) => setBookingLogoUrl(url))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs">
                <span className="text-zinc-400">
                  Horário:{' '}
                  <strong className="font-mono text-zinc-200">
                    {startHour}–{formatEndTime(startHour, durationHours)}
                  </strong>
                </span>
                <span className="font-mono font-bold text-white tabular-nums">
                  {bookingType === 'Locação Avulsa'
                    ? `R$ ${(durationHours * 300).toLocaleString('pt-BR')}`
                    : 'Grade Interna'}
                </span>
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Confirmar Reserva de Estúdio
              </button>
            </form>

            {/* Bookings Management Table */}
            <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#111114] overflow-hidden self-start">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#16161A] px-4 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTableScope('week')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      tableScope === 'week'
                        ? 'bg-[#fa6607] text-white'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    Semana ({weekBookings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableScope('month')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      tableScope === 'month'
                        ? 'bg-[#fa6607] text-white'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    Mês {formatMonthKeyShort(activeMonthKey)} ({monthBookings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableScope('all')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      tableScope === 'all'
                        ? 'bg-[#fa6607] text-white'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    Todos ({studioBookings.length})
                  </button>
                </div>

                <select
                  aria-label="Filtrar agendamentos por status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'Todos' | StudioBooking['status'])
                  }
                  className="rounded-md border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-zinc-200 focus:border-[#fa6607] focus:outline-none"
                >
                  <option value="Todos">Todos os Status</option>
                  <option value="Confirmado">Confirmado</option>
                  <option value="Reservado">Reservado</option>
                  <option value="Gravado">Gravado</option>
                </select>
              </div>

              <FloatingHorizontalScroll label="Deslize a tabela de reservas lateralmente">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-white/10 bg-[#141418] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Data &amp; Horário</th>
                      <th className="px-4 py-3 font-medium">Programa / Logo &amp; Meta</th>
                      <th className="px-4 py-3 font-medium">Tipo</th>
                      <th className="px-4 py-3 font-medium text-right">Valor</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {tableBookings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-zinc-500">
                          Nenhum agendamento encontrado para este período. Use{' '}
                          <strong className="text-zinc-300">Aplicar Grade na Semana</strong> ou
                          adicione uma nova reserva ao lado.
                        </td>
                      </tr>
                    ) : (
                      tableBookings.map((b) => {
                        const matchedShow = resolveShowForBooking(b);
                        const stats = matchedShow ? getSponsorshipStats(matchedShow) : undefined;
                        const logo = b.programLogoUrl || matchedShow?.programLogoUrl;
                        const prime = isPrimeTimeHour(b.startHour);
                        const isConfirming = confirmDeleteBookingId === b.id;

                        return (
                          <tr key={b.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => jumpToDate(b.date)}
                                className="font-mono text-zinc-200 tabular-nums font-medium hover:text-[#fa6607] cursor-pointer"
                                title="Ver esta data na grade semanal"
                              >
                                {formatIsoToBr(b.date)}
                              </button>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                                  {b.startHour}–{formatEndTime(b.startHour, b.durationHours)} (
                                  {b.durationHours}h)
                                </span>
                                {prime && (
                                  <span className="rounded bg-[#fa6607]/20 px-1.5 py-[1px] text-[9px] font-bold text-[#fa6607]">
                                    Nobre
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <ProgramLogoMeter
                                  logoUrl={logo}
                                  title={matchedShow?.title || b.programOrClient}
                                  stats={stats}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-white">{b.programOrClient}</div>
                                  <div className="text-[11px] text-zinc-400">
                                    {b.hostOrResponsible}
                                  </div>
                                  {(b.postEventReport?.guestName || b.guestName) && (
                                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-sky-300">
                                      {b.guestPhotoUrl && (
                                        <MediaFrame
                                          src={b.guestPhotoUrl}
                                          alt={b.postEventReport?.guestName || b.guestName || 'Convidado'}
                                          className="h-5 w-5 rounded-full object-cover border border-sky-400/50 shrink-0"
                                        />
                                      )}
                                      <span>
                                        Convidado: {b.postEventReport?.guestName || b.guestName}
                                      </span>
                                      {b.postEventReport?.guestReturning && (
                                        <span className="rounded bg-sky-500/20 px-1 py-[1px] text-[9px] font-semibold text-sky-200">
                                          Recorrente
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {b.episodeTheme && (
                                    <div className="mt-0.5 text-[10px] text-zinc-300 line-clamp-1">
                                      <span className="text-[#fa6607] font-semibold">Tema:</span>{' '}
                                      {b.episodeTheme}
                                    </div>
                                  )}
                                  {b.episodeDescription && (
                                    <div className="text-[10px] text-zinc-500 line-clamp-1">
                                      {b.episodeDescription}
                                    </div>
                                  )}
                                  {b.postEventReport && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/15 px-1.5 py-[1px] font-mono font-bold text-amber-300">
                                        <Star
                                          className="h-2.5 w-2.5"
                                          fill="currentColor"
                                          aria-hidden="true"
                                        />
                                        {b.postEventReport.starRating}/5
                                      </span>
                                      {b.postEventReport.occurrences.some(
                                        (o) => o !== NO_OCCURRENCE_VALUE
                                      ) ? (
                                        <span className="rounded bg-amber-500/15 px-1.5 py-[1px] text-amber-200">
                                          {
                                            b.postEventReport.occurrences.filter(
                                              (o) => o !== NO_OCCURRENCE_VALUE
                                            ).length
                                          }{' '}
                                          ocorrência(s)
                                        </span>
                                      ) : (
                                        <span className="rounded bg-emerald-500/15 px-1.5 py-[1px] text-emerald-300">
                                          Sem ocorrências
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {stats && (
                                    <div
                                      className="text-[10px] font-mono"
                                      style={{ color: stats.color }}
                                    >
                                      Patrocínio: R$ {stats.raised.toLocaleString('pt-BR')} / R${' '}
                                      {stats.goal.toLocaleString('pt-BR')} ({stats.soldQuotas}/
                                      {stats.totalQuotas} cotas)
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">
                              {b.bookingType}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-white tabular-nums whitespace-nowrap">
                              {b.hourlyRate > 0
                                ? `R$ ${(b.hourlyRate * b.durationHours).toLocaleString('pt-BR')}`
                                : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1.5 items-start">
                                <select
                                  aria-label={`Status de reserva ${b.programOrClient}`}
                                  value={b.status}
                                  onChange={(e) => {
                                    const nextStatus = e.target.value as StudioBooking['status'];
                                    updateStudioBookingStatus(b.id, nextStatus);
                                    if (nextStatus === 'Gravado' && !b.postEventReport) {
                                      setFeedbackBooking({ ...b, status: 'Gravado' });
                                    }
                                  }}
                                  className="rounded-md border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-xs text-zinc-200 focus:border-[#fa6607] focus:outline-none cursor-pointer"
                                >
                                  <option value="Confirmado">Confirmado</option>
                                  <option value="Reservado">Reservado</option>
                                  <option value="Gravado">Gravado</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleToggleBookingAired(b)}
                                  title={
                                    b.aired
                                      ? 'Marcado como Foi para o Ar — clique para desmarcar'
                                      : 'Clique para ticar que este programa foi para o ar'
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                    b.aired
                                      ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                      : 'border-white/15 bg-white/5 text-zinc-300 hover:border-emerald-400/50 hover:text-emerald-200'
                                  }`}
                                >
                                  {b.aired ? (
                                    <CheckSquare className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                  ) : (
                                    <Square className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                                  )}
                                  {b.aired ? 'Foi para o Ar' : 'Ticar: Foi p/ Ar'}
                                </button>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {canSuperAdminDelete && isConfirming ? (
                                <div className="inline-flex items-center gap-1.5 rounded-md border border-red-500/45 bg-red-950/60 px-2 py-1">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBookingId(null)}
                                    className="text-[10px] text-zinc-200 hover:underline cursor-pointer"
                                  >
                                    Não
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDeleteBooking(b)}
                                    className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openImageReleaseForBooking(b.id)}
                                    title="Abrir Autorização de Direito de Imagem, Cortes e Pesquisa PDF"
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                      b.guestAuthorizationSurvey
                                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                        : 'border-white/15 bg-white/5 text-zinc-200 hover:border-emerald-400/50 hover:text-emerald-200'
                                    }`}
                                  >
                                    <FileText className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                                    Termo PDF
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setFeedbackBooking(b)}
                                    title="Registrar ocorrências, convidado recorrente e avaliação em estrelas"
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                      b.postEventReport
                                        ? 'border-amber-400/45 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
                                        : 'border-white/15 bg-white/5 text-zinc-200 hover:border-amber-400/50 hover:text-amber-200'
                                    }`}
                                  >
                                    <Star
                                      className="h-3 w-3 text-amber-400"
                                      fill={b.postEventReport ? 'currentColor' : 'none'}
                                      aria-hidden="true"
                                    />
                                    {b.postEventReport ? `${b.postEventReport.starRating}★` : 'Avaliar'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(b)}
                                    title="Alterar horário e logo"
                                    className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/40 bg-[#fa6607]/10 px-2 py-1 text-[11px] font-medium text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
                                  >
                                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                                    Editar
                                  </button>
                                  {canSuperAdminDelete && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteBookingId(b.id)}
                                      title="Excluir reserva (Super Admin)"
                                      aria-label={`Excluir reserva ${b.programOrClient}`}
                                      className="rounded-md border border-red-500/25 p-1.5 text-red-400 hover:bg-red-500/15 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              )}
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
        </div>
      )}

      {/* =====================================================================
       * ABA: PROGRAMAS REALIZADOS & CHECKLIST "FOI PARA O AR"
       * ===================================================================== */}
      {activeView === 'realized' && !isClientProfile && (
        <StudioRealizedProgramsPanel
          bookings={studioBookings}
          podcastShows={podcastShows}
          onToggleAired={handleToggleBookingAired}
          onSaveAiredUrl={handleSaveBookingAiredUrl}
          onMarkRecorded={(booking) => {
            updateStudioBookingStatus(booking.id, 'Gravado');
            showTempNotice(`"${booking.programOrClient}" marcado como Gravado.`);
          }}
          onOpenEdit={openEditModal}
          onOpenFeedback={(booking) => setFeedbackBooking(booking)}
          onOpenRelease={openImageReleaseForBooking}
          onJumpToDate={(isoDate) => {
            setWeekStartIso(getMondayOfIso(isoDate));
            setSelectedDate(isoDate);
            setActiveView('schedule');
          }}
        />
      )}

      {/* =====================================================================
       * ABA 2: MODELO DE PRODUÇÃO (GRADE OFICIAL) & METAS DE PATROCÍNIO
       * ===================================================================== */}
      {activeView === 'lineup' && (
        <div className="rounded-xl border border-white/10 bg-[#111114] p-5 space-y-5">
          <div className="flex flex-col gap-4 border-b border-white/10 pb-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-start gap-2.5">
                <Mic2 className="h-5 w-5 text-[#fa6607] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Modelo de Produção — Grade Oficial de Podcasts &amp; Patrocínios
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Defina o <strong className="text-white">dia, horário e duração fixos</strong> de
                    cada programa. Use{' '}
                    <strong className="text-[#ff9d5c]">Aplicar Grade na Semana</strong> na aba
                    Agenda para preencher qualquer semana ou mês automaticamente.
                  </p>
                </div>
              </div>

              {/* Add New Show Form */}
              <form onSubmit={handleAddPodcastShow} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newShowTitle}
                  onChange={(e) => setNewShowTitle(e.target.value)}
                  placeholder="Novo programa..."
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white w-36 focus:border-[#fa6607] focus:outline-none"
                />
                <input
                  type="text"
                  value={newShowHost}
                  onChange={(e) => setNewShowHost(e.target.value)}
                  placeholder="Apresentador..."
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-white w-32 focus:border-[#fa6607] focus:outline-none"
                />
                <select
                  aria-label="Dia fixo do novo programa"
                  value={newShowWeekday}
                  onChange={(e) => setNewShowWeekday(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {WEEKDAY_META.map((d) => (
                    <option key={d.idx} value={d.idx}>
                      {d.short}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Horário do novo programa"
                  value={newShowStartHour}
                  onChange={(e) => setNewShowStartHour(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2 py-1.5 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Duração do novo programa"
                  value={newShowDuration}
                  onChange={(e) => setNewShowDuration(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2 py-1.5 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ImageUploadDropzone
                  variant="inline"
                  label={newShowLogoUrl ? 'Logo Carregado' : 'Enviar Logo'}
                  helperText="ou arraste"
                  title="Escolher ou arrastar logo do novo programa"
                  onChange={(e) =>
                    void uploadStudioLogoFile(e, (url) => setNewShowLogoUrl(url), 'Logo selecionado para o novo programa.')
                  }
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Incluir Programa
                </button>
              </form>
            </div>

            {/* Color Meter Legend */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-[11px]">
              <span className="font-semibold text-zinc-300 mr-1">Medidor no Ícone:</span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                0% (0 cotas)
              </span>
              <span className="text-zinc-600">·</span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-[#fa6607]" />
                20% (1 cota · R$ 400)
              </span>
              <span className="text-zinc-600">·</span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                40%–60% (2–3 cotas · R$ 800–1.200)
              </span>
              <span className="text-zinc-600">·</span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" />
                80% (4 cotas · R$ 1.600)
              </span>
              <span className="text-zinc-600">·</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                100% (5/5 cotas · R$ 2.000 Meta Batida!)
              </span>
            </div>
          </div>

          {/* Podcast Show Cards */}
          {podcastShows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0A0A] p-8 text-center text-xs text-zinc-400">
              Nenhum programa cadastrado na Grade Oficial. Use o formulário acima para cadastrar os
              programas de produção do estúdio.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {podcastShows.map((show) => {
                const stats = getSponsorshipStats(show);
                const parsedSlot = parseShowProductionSlot(show);
                const quotaNumbers = Array.from({ length: stats.totalQuotas }, (_, i) => i + 1);
                const isConfirmingShowDelete = confirmDeleteShowId === show.id;

                return (
                  <div
                    key={show.id}
                    className="rounded-xl border border-white/10 bg-[#0A0A0A] p-4 space-y-4 transition-colors hover:border-white/20"
                  >
                    <div className="flex flex-col sm:flex-row items-start gap-4">
                      {/* Visual Column */}
                      <div className="flex sm:flex-col items-center gap-3 shrink-0">
                        <div className="flex flex-col items-center gap-1.5">
                          <ProgramLogoMeter
                            logoUrl={show.programLogoUrl}
                            title={show.title}
                            stats={stats}
                            size="lg"
                          />
                          <ImageUploadDropzone
                            variant="inline"
                            label="Logo Programa"
                            helperText="arraste"
                            onChange={(e) =>
                              void uploadStudioLogoFile(
                                e,
                                (url) => updatePodcastShow(show.id, { programLogoUrl: url }),
                                `Logo de "${show.title}" salvo permanentemente.`
                              )
                            }
                          />
                        </div>

                        <div className="flex flex-col items-center gap-1.5">
                          <div className="relative">
                            <MediaFrame
                              src={show.hostAvatarUrl || '/assets/aistudio/Microfone_dc305011.jpg'}
                              alt={show.host}
                              className="h-11 w-11 rounded-full object-cover border border-white/25 bg-black"
                            />
                            <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-[#121215] border border-white/20 p-0.5">
                              <Camera className="h-2.5 w-2.5 text-[#fa6607]" aria-hidden="true" />
                            </span>
                          </div>
                          <ImageUploadDropzone
                            variant="inline"
                            label="Foto Host"
                            helperText="arraste"
                            onChange={(e) =>
                              void uploadStudioPhotoFile(
                                e,
                                (url) => updatePodcastShow(show.id, { hostAvatarUrl: url }),
                                `Foto de ${show.host || show.title} salva permanentemente.`
                              )
                            }
                          />
                        </div>
                      </div>

                      {/* Editable Program Info & Production Slot */}
                      <div className="flex-1 min-w-0 space-y-2.5 w-full">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={show.daySlot}
                              onChange={(e) =>
                                updatePodcastShow(show.id, { daySlot: e.target.value })
                              }
                              aria-label="Dia e horário resumido"
                              className="w-28 rounded-md border border-[#fa6607]/40 bg-[#fa6607]/10 px-2 py-1 font-mono text-[11px] font-bold text-[#fa6607] focus:border-[#fa6607] focus:outline-none"
                            />
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: stats.bgTint,
                                color: stats.color,
                                border: `1px solid ${stats.borderTint}`,
                              }}
                            >
                              {stats.pct >= 100 && (
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              )}
                              {stats.statusLabel} · {stats.pct}%
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleScheduleSingleShowInWeek(show)}
                              title="Agendar este programa na semana ativa"
                              className="inline-flex items-center gap-1 rounded border border-[#fa6607]/40 bg-[#fa6607]/10 px-2 py-1 text-[10px] font-semibold text-[#ff9d5c] hover:bg-[#fa6607]/20 cursor-pointer"
                            >
                              <CalendarDays className="h-3 w-3" aria-hidden="true" />
                              Agendar na Semana
                            </button>
                            <select
                              aria-label={`Escolher foto de membro cadastrado para ${show.title}`}
                              value=""
                              onChange={(e) => {
                                const member = teamMembers.find((m) => m.id === e.target.value);
                                if (member) {
                                  updatePodcastShow(show.id, {
                                    hostAvatarUrl: member.avatarUrl,
                                  });
                                  showTempNotice(
                                    `Foto de ${member.name} aplicada e fixada no programa.`
                                  );
                                }
                              }}
                              className="rounded border border-white/15 bg-[#121215] px-2 py-1 text-[10px] text-zinc-300"
                            >
                              <option value="" disabled>
                                Foto da Equipe...
                              </option>
                              {teamMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                            {canSuperAdminDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteShowId((prev) =>
                                    prev === show.id ? null : show.id
                                  )
                                }
                                title="Remover programa da Grade Oficial (Super Admin)"
                                aria-label={`Remover programa ${show.title}`}
                                className="rounded border border-red-500/30 p-1 text-red-400 hover:bg-red-500/15 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline Super Admin Confirmation to Delete Show */}
                        {canSuperAdminDelete && isConfirmingShowDelete && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/45 bg-red-950/60 px-3 py-2 text-[11px]">
                            <span className="font-medium text-red-200">
                              Excluir programa "{show.title}" da Grade Oficial?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteShowId(null)}
                                className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  deletePodcastShow(show.id);
                                  setConfirmDeleteShowId(null);
                                  showTempNotice(`Programa "${show.title}" removido da Grade Oficial.`);
                                }}
                                className="rounded bg-red-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                              >
                                Sim, excluir
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="block text-[10px] text-zinc-500 mb-0.5">
                              Nome do Programa
                            </label>
                            <input
                              type="text"
                              value={show.title}
                              onChange={(e) =>
                                updatePodcastShow(show.id, { title: e.target.value })
                              }
                              className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-[#fa6607] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-500 mb-0.5">
                              Apresentador
                            </label>
                            <input
                              type="text"
                              value={show.host}
                              onChange={(e) =>
                                updatePodcastShow(show.id, { host: e.target.value })
                              }
                              className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-[#fa6607] focus:outline-none"
                            />
                          </div>
                        </div>

                        {/* Production Model Slot Selector (Dia, Início, Duração) */}
                        <div className="rounded-lg border border-white/10 bg-[#121215] p-2.5 space-y-2">
                          <div className="text-[10px] font-semibold text-zinc-300 flex items-center gap-1.5">
                            <Clock className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                            Padrão Fixo do Modelo de Produção
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[9px] uppercase text-zinc-500">
                                Dia da Semana
                              </label>
                              <select
                                value={parsedSlot.weekdayIdx}
                                onChange={(e) =>
                                  handleUpdateShowProductionSlot(show, {
                                    weekdayIdx: Number(e.target.value),
                                  })
                                }
                                className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                              >
                                {WEEKDAY_META.map((d) => (
                                  <option key={d.idx} value={d.idx}>
                                    {d.full}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[9px] uppercase text-zinc-500">
                                Início
                              </label>
                              <select
                                value={parsedSlot.startHour}
                                onChange={(e) =>
                                  handleUpdateShowProductionSlot(show, {
                                    startHour: e.target.value,
                                  })
                                }
                                className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                              >
                                {HOURS.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[9px] uppercase text-zinc-500">
                                Duração
                              </label>
                              <select
                                value={parsedSlot.durationHours}
                                onChange={(e) =>
                                  handleUpdateShowProductionSlot(show, {
                                    durationHours: Number(e.target.value),
                                  })
                                }
                                className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                              >
                                {DURATION_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div>
                            <label className="block text-[9px] uppercase text-zinc-500">
                              Texto Exibido no Site &amp; Convites
                            </label>
                            <input
                              type="text"
                              value={show.schedule}
                              onChange={(e) =>
                                updatePodcastShow(show.id, { schedule: e.target.value })
                              }
                              placeholder="Ex: Segunda-feira · 16h00 às 18h00"
                              className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 text-[11px] text-zinc-200 focus:border-[#fa6607] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[10px] text-zinc-500">
                              URL do Logo do Programa
                            </label>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updatePodcastShow(show.id, {
                                    programLogoUrl: OFFICIAL_FORTNEWS_LOGO_URL,
                                  })
                                }
                                className="text-[10px] text-zinc-400 hover:text-[#fa6607] cursor-pointer"
                              >
                                Logo FortNews
                              </button>
                              <span className="text-zinc-700">|</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updatePodcastShow(show.id, {
                                    programLogoUrl: OFFICIAL_FORTMIDIA_LOGO_URL,
                                  })
                                }
                                className="text-[10px] text-zinc-400 hover:text-[#fa6607] cursor-pointer"
                              >
                                Logo FortMídia
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={
                              show.programLogoUrl?.startsWith('data:')
                                ? ''
                                : show.programLogoUrl || ''
                            }
                            onChange={(e) =>
                              updatePodcastShow(show.id, { programLogoUrl: e.target.value })
                            }
                            placeholder={
                              show.programLogoUrl?.startsWith('data:')
                                ? 'Logotipo enviado e fixado (ou cole uma nova URL...)'
                                : 'URL da logo do programa...'
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1 font-mono text-[10px] text-zinc-400 focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Sponsorship Goal Panel */}
                    <div
                      className="rounded-lg border p-3 space-y-2.5"
                      style={{
                        borderColor: stats.borderTint,
                        backgroundColor: 'rgba(18, 18, 21, 0.9)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Target className="h-3.5 w-3.5" style={{ color: stats.color }} />
                          <span className="text-xs font-bold text-white">
                            Meta de Patrocínio: R$ {stats.raised.toLocaleString('pt-BR')}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400">
                            / R$ {stats.goal.toLocaleString('pt-BR')}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-zinc-400">Cotas:</span>
                          <button
                            type="button"
                            onClick={() =>
                              updatePodcastShow(show.id, {
                                soldQuotas: Math.max(0, stats.soldQuotas - 1),
                              })
                            }
                            disabled={stats.soldQuotas <= 0}
                            aria-label={`Reduzir cotas de ${show.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-[#0A0A0A] text-zinc-200 hover:border-[#fa6607] disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span
                            className="min-w-[40px] text-center font-mono text-xs font-bold tabular-nums"
                            style={{ color: stats.color }}
                          >
                            {stats.soldQuotas}/{stats.totalQuotas}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updatePodcastShow(show.id, {
                                soldQuotas: Math.min(stats.totalQuotas, stats.soldQuotas + 1),
                              })
                            }
                            disabled={stats.soldQuotas >= stats.totalQuotas}
                            aria-label={`Adicionar cota em ${show.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-[#0A0A0A] text-zinc-200 hover:border-[#fa6607] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
                        {quotaNumbers.map((num) => {
                          const filled = num <= stats.soldQuotas;
                          return (
                            <button
                              key={num}
                              type="button"
                              onClick={() => {
                                const nextSold = stats.soldQuotas === num ? num - 1 : num;
                                updatePodcastShow(show.id, { soldQuotas: nextSold });
                              }}
                              className="rounded-md border px-1.5 py-1.5 text-center transition-all cursor-pointer"
                              style={{
                                backgroundColor: filled ? stats.bgTint : '#0A0A0A',
                                borderColor: filled ? stats.color : 'rgba(255,255,255,0.12)',
                                color: filled ? '#FFFFFF' : '#71717A',
                              }}
                              title={`Clique para marcar ${num} cota(s) vendida(s) (R$ ${(num * stats.quotaValue).toLocaleString('pt-BR')})`}
                            >
                              <div className="font-mono text-[10px] font-bold leading-none">
                                Cota {num}
                              </div>
                              <div className="mt-0.5 font-mono text-[9px] tabular-nums opacity-90">
                                R$ {stats.quotaValue}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 pt-1">
                        <div className="sm:col-span-3">
                          <label className="block text-[9px] uppercase tracking-wider text-zinc-500">
                            Meta (R$)
                          </label>
                          <input
                            type="number"
                            min={100}
                            step={100}
                            value={show.sponsorshipGoal ?? DEFAULT_GOAL}
                            onChange={(e) =>
                              updatePodcastShow(show.id, {
                                sponsorshipGoal: Math.max(
                                  100,
                                  Number(e.target.value) || DEFAULT_GOAL
                                ),
                              })
                            }
                            className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[9px] uppercase tracking-wider text-zinc-500">
                            Cota (R$)
                          </label>
                          <input
                            type="number"
                            min={50}
                            step={50}
                            value={show.quotaValue ?? DEFAULT_QUOTA_VALUE}
                            onChange={(e) =>
                              updatePodcastShow(show.id, {
                                quotaValue: Math.max(
                                  50,
                                  Number(e.target.value) || DEFAULT_QUOTA_VALUE
                                ),
                              })
                            }
                            className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-6">
                          <label className="block text-[9px] uppercase tracking-wider text-zinc-500">
                            Patrocinadores Ativos (separar por vírgula)
                          </label>
                          <input
                            type="text"
                            value={(show.sponsors ?? []).join(', ')}
                            onChange={(e) =>
                              updatePodcastShow(show.id, {
                                sponsors: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="Ex: Auto Shopping Franco, Ótica Visão..."
                            className="mt-0.5 w-full rounded border border-white/15 bg-[#0A0A0A] px-2 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
       * ABA 2B: RESERVA ANTECIPADA DE ESPAÇO (ATÉ 5 DIAS ANTES · APRESENTADOR / CLIENTE)
       * ===================================================================== */}
      {activeView === 'reserve' && canReserveStudioSpace && (
        <StudioSpaceReservationPanel
          studioBookings={studioBookings}
          podcastShows={podcastShows}
          activeOperator={activeOperator}
          isStudioManager={isStudioManager}
          lockedRequesterType={
            isClientProfile ? 'Cliente' : isHostProfile ? 'Apresentador' : undefined
          }
          onAddBooking={addStudioBooking}
          onUpdateBooking={updateStudioBooking}
          onConfirmStatus={(id, status) => {
            updateStudioBookingStatus(id, status);
            showTempNotice('Reserva confirmada na grade oficial do estúdio.');
          }}
          onJumpToDate={(iso) => {
            jumpToDate(iso);
            setActiveView('schedule');
          }}
          onSuccess={(msg) => showTempNotice(msg)}
        />
      )}

      {/* =====================================================================
       * ABA 3: OCORRÊNCIAS PÓS-GRAVAÇÃO & RELATÓRIO DE DESEMPENHO (★)
       * ===================================================================== */}
      {activeView === 'report' && !isClientProfile && (
        <StudioOccurrencesReport
          bookings={studioBookings}
          weekDateSet={weekDateSet}
          activeMonthKey={activeMonthKey}
          weekLabel={`${formatIsoDayMonth(weekStartIso)} a ${formatIsoDayMonth(weekEndIso)}`}
          monthLabel={formatMonthKeyLabel(activeMonthKey)}
          onOpenFeedback={(bk) => setFeedbackBooking(bk)}
          onJumpToDate={(iso) => {
            jumpToDate(iso);
            setActiveView('schedule');
          }}
        />
      )}

      {/* =====================================================================
       * ABA 4: TERMO DE DIREITO DE IMAGEM, CORTES & PESQUISA INICIAL PDF
       * ===================================================================== */}
      {activeView === 'release' && !isClientProfile && (
        <StudioImageReleaseModule
          bookings={studioBookings}
          siteSettings={siteSettings}
          operatorName={activeOperator?.name || 'Produção FortNews'}
          selectedBookingId={releaseBookingId}
          onSelectBookingId={setReleaseBookingId}
          onSaveToBooking={(bookingId, survey) => {
            updateStudioBooking(bookingId, { guestAuthorizationSurvey: survey });
            showTempNotice(
              `Autorização de imagem e pesquisa de "${survey.guestFullName}" salva no agendamento.`
            );
          }}
        />
      )}

      {/* Edit Studio Booking Modal */}
      {editingBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Alterar horário do agendamento de estúdio"
        >
          <form
            onSubmit={handleSaveEditBooking}
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121215] p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-white">
                  Alterar Horário &amp; Dados da Grade do Estúdio
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingBooking(null);
                  setConfirmModalDelete(false);
                }}
                aria-label="Fechar modal"
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {editError}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Vincular Programa Oficial (atualiza logo e medidor de meta)
              </label>
              <select
                value={editingBooking.podcastShowId || ''}
                onChange={(e) => {
                  const showId = e.target.value;
                  const show = podcastShows.find((s) => s.id === showId);
                  setEditingBooking((prev) =>
                    prev
                      ? {
                          ...prev,
                          podcastShowId: showId,
                          programOrClient: show ? show.title : prev.programOrClient,
                          hostOrResponsible: show ? show.host : prev.hostOrResponsible,
                          programLogoUrl: show
                            ? show.programLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL
                            : prev.programLogoUrl,
                        }
                      : null
                  );
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              >
                <option value="">— Nenhum (Locação ou Evento Avulso) —</option>
                {podcastShows.map((show) => (
                  <option key={show.id} value={show.id}>
                    {show.title} ({show.daySlot})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Dia na Semana Exibida
                </label>
                <select
                  value={weekDateSet.has(editingBooking.date) ? editingBooking.date : ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      setEditingBooking((prev) =>
                        prev ? { ...prev, date: e.target.value } : null
                      );
                    }
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {weekDays.map((d) => (
                    <option key={d.date} value={d.date}>
                      {d.label}
                    </option>
                  ))}
                  {!weekDateSet.has(editingBooking.date) && (
                    <option value="">Data ({formatIsoToBr(editingBooking.date)})</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Data Exata
                </label>
                <input
                  type="date"
                  value={editingBooking.date}
                  onChange={(e) =>
                    setEditingBooking((prev) => (prev ? { ...prev, date: e.target.value } : null))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Novo Horário de Início
                </label>
                <select
                  value={editingBooking.startHour}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, startHour: e.target.value } : null
                    )
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h} {isPrimeTimeHour(h) ? '★ Faixa Nobre' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Duração</label>
                <select
                  value={editingBooking.durationHours}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, durationHours: Number(e.target.value) } : null
                    )
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Modalidade
                </label>
                <select
                  value={editingBooking.bookingType}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev
                        ? {
                            ...prev,
                            bookingType: e.target.value as StudioBooking['bookingType'],
                          }
                        : null
                    )
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  <option value="Grade Oficial (16h–20h)">Grade Oficial (16h–20h)</option>
                  <option value="Locação Avulsa">Locação Avulsa (R$ 300/h)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Status</label>
                <select
                  value={editingBooking.status}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev
                        ? { ...prev, status: e.target.value as StudioBooking['status'] }
                        : null
                    )
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                >
                  <option value="Confirmado">Confirmado</option>
                  <option value="Reservado">Reservado</option>
                  <option value="Gravado">Gravado</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditingBooking((prev) =>
                      prev
                        ? {
                            ...prev,
                            aired: !prev.aired,
                            status: !prev.aired ? 'Gravado' : prev.status,
                          }
                        : null
                    )
                  }
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    editingBooking.aired
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/15 bg-[#0A0A0A] text-zinc-200 hover:border-emerald-400/50'
                  }`}
                >
                  {editingBooking.aired ? (
                    <CheckSquare className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                  )}
                  <span>
                    {editingBooking.aired
                      ? 'Ticado: Este programa FOI PARA O AR'
                      : 'Ticar: Este programa já foi para o ar'}
                  </span>
                </button>
                {editingBooking.airedAt && editingBooking.aired && (
                  <span className="font-mono text-[10px] text-emerald-300/80">
                    Marcado em {new Date(editingBooking.airedAt).toLocaleDateString('pt-BR')}
                  </span>
                )}
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">
                  Link do Episódio no Ar (YouTube / Reels / Portal — opcional)
                </label>
                <input
                  type="url"
                  value={editingBooking.airedUrl || ''}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, airedUrl: e.target.value } : null
                    )
                  }
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-1.5 font-mono text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Programa ou Cliente *
              </label>
              <input
                type="text"
                value={editingBooking.programOrClient}
                onChange={(e) =>
                  setEditingBooking((prev) =>
                    prev ? { ...prev, programOrClient: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Apresentador ou Responsável *
              </label>
              <input
                type="text"
                value={editingBooking.hostOrResponsible}
                onChange={(e) =>
                  setEditingBooking((prev) =>
                    prev ? { ...prev, hostOrResponsible: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Convidado(s) do Episódio (opcional)
                </label>
                <input
                  type="text"
                  value={editingBooking.guestName || ''}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, guestName: e.target.value } : null
                    )
                  }
                  placeholder="Nome do(s) convidado(s)..."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = editingBooking;
                  setEditingBooking(null);
                  setConfirmModalDelete(false);
                  setFeedbackBooking(target);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 cursor-pointer shrink-0"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                {editingBooking.postEventReport
                  ? `Ver Ocorrências (${editingBooking.postEventReport.starRating}★)`
                  : 'Ocorrências & ★'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = editingBooking.id;
                  setEditingBooking(null);
                  setConfirmModalDelete(false);
                  openImageReleaseForBooking(targetId);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer shrink-0"
              >
                <FileText className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                Termo &amp; PDF
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0A0A0A] p-3 space-y-2.5">
              <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                <span>Foto do Convidado, Tema &amp; Descrição do Episódio</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#121215] flex items-center justify-center">
                  {editingBooking.guestPhotoUrl ? (
                    <MediaFrame
                      src={editingBooking.guestPhotoUrl}
                      alt={editingBooking.guestName || 'Convidado'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Camera className="h-5 w-5 text-zinc-600" aria-hidden="true" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5 min-w-0">
                  <input
                    type="text"
                    value={
                      editingBooking.guestPhotoUrl?.startsWith('data:')
                        ? ''
                        : editingBooking.guestPhotoUrl || ''
                    }
                    onChange={(e) =>
                      setEditingBooking((prev) =>
                        prev ? { ...prev, guestPhotoUrl: e.target.value } : null
                      )
                    }
                    placeholder={
                      editingBooking.guestPhotoUrl?.startsWith('data:')
                        ? 'Foto do convidado carregada'
                        : 'URL da foto do convidado...'
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#fa6607] focus:outline-none"
                  />
                  <ImageUploadDropzone
                    variant="compact"
                    label="Enviar Foto do Convidado"
                    helperText="ou arraste e solte aqui"
                    onFileSelected={async (f) => {
                      if (f.type.startsWith('image/')) {
                        const compressed = await compressStudioImageFile(f, 520);
                        setEditingBooking((prev) =>
                          prev ? { ...prev, guestPhotoUrl: compressed } : null
                        );
                      }
                    }}
                    onClear={
                      editingBooking.guestPhotoUrl
                        ? () =>
                            setEditingBooking((prev) =>
                              prev ? { ...prev, guestPhotoUrl: '' } : null
                            )
                        : undefined
                    }
                    previewUrl={editingBooking.guestPhotoUrl || undefined}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">
                  Tema do Episódio / Pauta
                </label>
                <input
                  type="text"
                  value={editingBooking.episodeTheme || ''}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, episodeTheme: e.target.value } : null
                    )
                  }
                  placeholder="Tema principal da gravação..."
                  className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">
                  Descrição / Sinopse do Programa
                </label>
                <textarea
                  rows={2}
                  value={editingBooking.episodeDescription || ''}
                  onChange={(e) =>
                    setEditingBooking((prev) =>
                      prev ? { ...prev, episodeDescription: e.target.value } : null
                    )
                  }
                  placeholder="Descrição, tópicos e observações para produção..."
                  className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none resize-y"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Logo do Programa no Agendamento
              </label>
              <div className="flex items-center gap-3">
                <ProgramLogoMeter
                  logoUrl={editingBooking.programLogoUrl}
                  title={editingBooking.programOrClient}
                  stats={
                    editingBooking.podcastShowId
                      ? getSponsorshipStats(
                          podcastShows.find((s) => s.id === editingBooking.podcastShowId)
                        )
                      : undefined
                  }
                  size="md"
                />
                <div className="flex-1 space-y-1.5">
                  <input
                    type="text"
                    value={editingBooking.programLogoUrl || ''}
                    onChange={(e) =>
                      setEditingBooking((prev) =>
                        prev ? { ...prev, programLogoUrl: e.target.value } : null
                      )
                    }
                    placeholder="URL da logo..."
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#fa6607] focus:outline-none"
                  />
                  <ImageUploadDropzone
                    variant="compact"
                    label="Carregar Nova Logo"
                    helperText="ou arraste e solte aqui"
                    onChange={(e) =>
                      void uploadStudioLogoFile(e, (url) =>
                        setEditingBooking((prev) =>
                          prev ? { ...prev, programLogoUrl: url } : null
                        )
                      )
                    }
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              {canSuperAdminDelete ? (
                confirmModalDelete ? (
                  <div className="flex items-center gap-2 rounded-lg border border-red-500/45 bg-red-950/60 px-2.5 py-1.5">
                    <span className="text-[11px] font-medium text-red-200">Excluir?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmModalDelete(false)}
                      className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      Não
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteBooking(editingBooking)}
                      className="rounded bg-red-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                    >
                      Sim, excluir
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmModalDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-3 py-2 text-xs text-red-300 hover:bg-red-500/15 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Excluir Agendamento
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingBooking(null);
                    setConfirmModalDelete(false);
                  }}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  Salvar Alterações
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Post-Event Occurrences, Returning Guest & Star Rating Modal */}
      {feedbackBooking && (
        <StudioPostEventModal
          booking={feedbackBooking}
          allBookings={studioBookings}
          operatorName={activeOperator?.name || 'Produção FortNews'}
          canSuperAdminDelete={canSuperAdminDelete}
          onClose={() => setFeedbackBooking(null)}
          onSave={(patch) => handleSavePostEventFeedback(feedbackBooking.id, patch)}
        />
      )}

      {/* Quick Add New Program & Host Modal */}
      {showQuickProgramModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setShowQuickProgramModal(false)}
        >
          <form
            onSubmit={(e) => handleQuickCreateProgramAndHost(e, false)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121215] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#fa6607]/40 bg-[#fa6607]/15 text-[#fa6607]">
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Novo Programa &amp; Apresentador
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Cadastre um programa oficial com apresentador para usar na Grade Real e nos
                    Agendamentos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickProgramModal(false)}
                aria-label="Fechar janela de novo programa"
                className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {quickProgramError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {quickProgramError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Nome do Novo Programa *
                </label>
                <input
                  type="text"
                  required
                  value={quickProgramTitle}
                  onChange={(e) => {
                    setQuickProgramTitle(e.target.value);
                    setQuickProgramError('');
                  }}
                  placeholder="Ex.: Podcast Empreende CIMBAJU"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Nome do Apresentador(a) *
                </label>
                <input
                  type="text"
                  required
                  value={quickProgramHost}
                  onChange={(e) => {
                    setQuickProgramHost(e.target.value);
                    setQuickProgramError('');
                  }}
                  placeholder="Ex.: Carlos Henrique / Dra. Fernanda"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Dia Padrão
                  </label>
                  <select
                    value={quickProgramWeekday}
                    onChange={(e) => setQuickProgramWeekday(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {WEEKDAY_META.map((d) => (
                      <option key={d.idx} value={d.idx}>
                        {d.full}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Horário Início
                  </label>
                  <select
                    value={quickProgramStartHour}
                    onChange={(e) => setQuickProgramStartHour(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Duração
                  </label>
                  <select
                    value={quickProgramDuration}
                    onChange={(e) => setQuickProgramDuration(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {[1, 2, 3, 4].map((h) => (
                      <option key={h} value={h}>
                        {h} hora{h > 1 ? 's' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Logo do Programa (opcional)
                </label>
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#0A0A0A] p-1 flex items-center justify-center">
                    <MediaFrame
                      src={quickProgramLogoUrl || OFFICIAL_FORTNEWS_LOGO_URL}
                      alt={quickProgramTitle || 'Logo do programa'}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="text"
                      value={quickProgramLogoUrl}
                      onChange={(e) => setQuickProgramLogoUrl(e.target.value)}
                      placeholder="URL da logo ou envie abaixo..."
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#fa6607] focus:outline-none"
                    />
                    <ImageUploadDropzone
                      variant="compact"
                      label="Enviar Logo do Programa"
                      helperText="PNG/JPG/WebP"
                      onChange={(e) =>
                        void uploadStudioLogoFile(e, (url) => setQuickProgramLogoUrl(url))
                      }
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickProgramAutoLink}
                  onChange={(e) => setQuickProgramAutoLink(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[#fa6607]"
                />
                <span>Já selecionar este programa no formulário de Novo Agendamento</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => setShowQuickProgramModal(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Cadastrar Programa &amp; Apresentador
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
