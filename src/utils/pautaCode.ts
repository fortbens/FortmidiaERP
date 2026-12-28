import { EditorialPauta, NewsSeal } from '../types/fortmidia';
import { NEWS_SEALS } from '../data/initialData';

const CODE_PREFIX = 'FN-';

const VALID_NEWS_SEALS = new Set<string>(NEWS_SEALS);

const LEGACY_SEAL_MAP: Record<string, NewsSeal> = {
  'Cidade & Política': 'Política',
  'Economia & Negócios': 'Economia',
  'Saúde & Educação': 'Saúde',
  'Feria do Rolo': 'Feira do Rolo',
  Catastrofe: 'Catástrofe',
  Denuncia: 'Denúncia',
  Servicos: 'Serviços',
  'Utilidade Publica': 'Utilidade Pública',
};

const LEGACY_SEAL_EXPANSION: Record<string, NewsSeal[]> = {
  'Cidade & Política': ['Cidades', 'Política'],
  'Economia & Negócios': ['Economia', 'Negócios'],
  'Saúde & Educação': ['Saúde', 'Educação'],
};

const NEW_STANDARD_SEALS: NewsSeal[] = [
  'Religião',
  'Cotidiano',
  'Curiosidades',
  'Negócios',
  'Emprego',
  'Oportunidades',
  'Feira do Rolo',
];

const CLASSIFIED_OPPORTUNITY_SEALS: NewsSeal[] = [
  'Negócios',
  'Emprego',
  'Oportunidades',
  'Feira do Rolo',
];

const NEW_EDITORIAL_EXPANSION_SEALS: NewsSeal[] = [
  'Acidente',
  'Transporte',
  'Viagens',
  'Catástrofe',
  'Denúncia',
  'Serviços',
  'Utilidade Pública',
  'Desaparecido',
  'Lazer',
];

const PUBLIC_UTILITY_SEALS: NewsSeal[] = ['Utilidade Pública', 'Desaparecido'];

export function normalizeNewsSeal(rawSeal?: string | null): NewsSeal {
  const cleaned = String(rawSeal ?? '').trim();
  if (VALID_NEWS_SEALS.has(cleaned)) {
    return cleaned as NewsSeal;
  }
  if (cleaned in LEGACY_SEAL_MAP) {
    return LEGACY_SEAL_MAP[cleaned];
  }
  return 'Geral';
}

export function migrateEnabledSeals(rawSeals?: readonly string[] | null): NewsSeal[] {
  if (!Array.isArray(rawSeals) || rawSeals.length === 0) {
    return [...NEWS_SEALS];
  }
  const hasLegacy = rawSeals.some((s) => s in LEGACY_SEAL_EXPANSION);
  const nextSet = new Set<NewsSeal>();
  for (const item of rawSeals) {
    const cleaned = String(item ?? '').trim();
    if (cleaned in LEGACY_SEAL_EXPANSION) {
      LEGACY_SEAL_EXPANSION[cleaned].forEach((mapped) => nextSet.add(mapped));
    } else if (cleaned in LEGACY_SEAL_MAP) {
      nextSet.add(LEGACY_SEAL_MAP[cleaned]);
    } else if (VALID_NEWS_SEALS.has(cleaned)) {
      nextSet.add(cleaned as NewsSeal);
    }
  }
  if (hasLegacy) {
    NEW_STANDARD_SEALS.forEach((s) => nextSet.add(s));
  }
  // Auto-enable newly introduced Emprego / Oportunidades / Feira do Rolo on older persisted configs
  const hasAnyOpportunitySeal =
    nextSet.has('Emprego') || nextSet.has('Oportunidades') || nextSet.has('Feira do Rolo');
  if (!hasAnyOpportunitySeal) {
    CLASSIFIED_OPPORTUNITY_SEALS.forEach((s) => nextSet.add(s));
  }
  // Auto-enable newly introduced editorial seals (Acidente, Transporte, Viagens, Catástrofe, Denúncia, Serviços, Lazer)
  const hasAnyExpansionSeal =
    nextSet.has('Acidente') ||
    nextSet.has('Transporte') ||
    nextSet.has('Viagens') ||
    nextSet.has('Catástrofe') ||
    nextSet.has('Denúncia') ||
    nextSet.has('Serviços');
  if (!hasAnyExpansionSeal) {
    NEW_EDITORIAL_EXPANSION_SEALS.forEach((s) => nextSet.add(s));
  }
  const hasAnyPublicUtilitySeal =
    nextSet.has('Utilidade Pública') || nextSet.has('Desaparecido');
  if (!hasAnyPublicUtilitySeal) {
    PUBLIC_UTILITY_SEALS.forEach((s) => nextSet.add(s));
  }
  if (nextSet.size === 0) {
    return [...NEWS_SEALS];
  }
  return NEWS_SEALS.filter((seal) => nextSet.has(seal));
}

export function formatPautaCode(seq: number): string {
  const safe = Math.max(1, Math.floor(seq));
  return `${CODE_PREFIX}${String(safe).padStart(4, '0')}`;
}

export function parsePautaCodeNumber(code?: string | null): number {
  if (!code) return 0;
  const match = code.match(/(\d+)/);
  if (!match) return 0;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) ? num : 0;
}

export function normalizeHeadlineUppercase(value?: string | null): string {
  return String(value ?? '').toLocaleUpperCase('pt-BR');
}

/**
 * Ensures every article has a persistent, sequential internal control code (e.g. FN-0001),
 * a valid separated editorial seal, and a standardized uppercase headline across the entire platform.
 * Internal codes are never displayed on public websites — strictly for internal newsroom & marketing workflows.
 */
export function hydratePautasWithInternalCodes(pautas: EditorialPauta[]): EditorialPauta[] {
  if (!Array.isArray(pautas) || pautas.length === 0) return [];

  let maxNum = pautas.reduce((max, p) => Math.max(max, parsePautaCodeNumber(p.internalCode)), 0);

  // Assign codes from oldest (bottom of array) to newest (top of array) for items missing a code
  // and normalize every headline to uppercase (pt-BR) and every legacy combined seal.
  const result = pautas.map((item) => ({
    ...item,
    title: normalizeHeadlineUppercase(item.title),
    seal: normalizeNewsSeal(item.seal),
  }));
  for (let i = result.length - 1; i >= 0; i--) {
    if (!result[i].internalCode || !result[i].internalCode?.trim()) {
      maxNum += 1;
      result[i] = {
        ...result[i],
        internalCode: formatPautaCode(maxNum),
      };
    }
  }
  return result;
}

export function getNextPautaInternalCode(existing: EditorialPauta[]): string {
  const maxNum = existing.reduce((max, p) => Math.max(max, parsePautaCodeNumber(p.internalCode)), 0);
  return formatPautaCode(maxNum + 1);
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Matches an article flexibly against internal number (e.g., "3", "03", "0003", "FN-0003", "#3"),
 * title, summary, city, editorial seal, reporter name, or citizen source protocol.
 */
export function matchesPautaQuery(pauta: EditorialPauta, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;

  const code = normalizeSearchText(pauta.internalCode || '');
  const codeNum = parsePautaCodeNumber(pauta.internalCode);

  // Direct numeric or code-like search ("3", "003", "#3", "fn-3", "fn0003")
  const cleanCodeQuery = q.replace(/^#/, '').replace(/^fn[-_\s]?/, '');
  if (/^\d+$/.test(cleanCodeQuery) && codeNum > 0) {
    const queryNum = parseInt(cleanCodeQuery, 10);
    if (
      codeNum === queryNum ||
      String(codeNum).includes(cleanCodeQuery) ||
      String(codeNum).padStart(4, '0').includes(cleanCodeQuery)
    ) {
      return true;
    }
  }

  if (code && code.includes(q)) return true;

  const haystack = normalizeSearchText(
    [
      pauta.title,
      pauta.city,
      pauta.seal,
      pauta.reporter,
      pauta.summary,
      pauta.sourceProtocol || '',
    ].join(' ')
  );

  return haystack.includes(q);
}
