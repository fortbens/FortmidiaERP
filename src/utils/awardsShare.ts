import { copyTextToClipboard } from './falaCidadaoShare';

export interface AwardsPortalUrls {
  activeVotingUrl: string;
  activeRegistrationUrl: string;
  fortmidiaVotingUrl: string;
  fortnewsVotingUrl: string;
  fortmidiaRegistrationUrl: string;
  fortnewsRegistrationUrl: string;
}

const AWARDS_DEVICE_KEY = 'fortmidia_awards_device_id_v1';
const AWARDS_LOCAL_VOTED_KEY = 'fortmidia_awards_voted_categories_v1';

function normalizeDomain(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return cleaned || fallback;
}

export function getAwardsPortalUrls(
  siteDomain?: string,
  newsDomain?: string
): AwardsPortalUrls {
  const cleanSite = normalizeDomain(siteDomain, 'fortmidia.com.br');
  const cleanNews = normalizeDomain(newsDomain, 'jornalfortnews.com.br');

  const fortmidiaVotingUrl = `https://${cleanSite}/#/melhores-do-ano`;
  const fortnewsVotingUrl = `https://${cleanNews}/#/melhores-do-ano`;
  const fortmidiaRegistrationUrl = `https://${cleanSite}/#/melhores-do-ano?aba=cadastro`;
  const fortnewsRegistrationUrl = `https://${cleanNews}/#/melhores-do-ano?aba=cadastro`;

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : `https://${cleanSite}`;

  return {
    activeVotingUrl: `${origin}/#/melhores-do-ano`,
    activeRegistrationUrl: `${origin}/#/melhores-do-ano?aba=cadastro`,
    fortmidiaVotingUrl,
    fortnewsVotingUrl,
    fortmidiaRegistrationUrl,
    fortnewsRegistrationUrl,
  };
}

export function buildAwardsCompanyInviteMessage(
  registrationUrl: string,
  editionTitle = 'Troféu Melhores do Ano CIMBAJU'
): string {
  return [
    `${editionTitle} · Grupo FortMídia & Jornal FortNews`,
    '',
    'Sua empresa foi convidada para participar da edição oficial do Troféu Melhores do Ano!',
    'Cadastre sua marca gratuitamente na categoria correspondente e mobilize seus clientes na votação auditada com gráfico em tempo real:',
    '',
    registrationUrl,
  ].join('\n');
}

export function buildAwardsVoterInviteMessage(
  votingUrl: string,
  editionTitle = 'Troféu Melhores do Ano CIMBAJU'
): string {
  return [
    `${editionTitle} · Votação Popular Auditada`,
    '',
    'Participe escolhendo as melhores empresas e profissionais da região com validação segura por WhatsApp e acompanhamento em tempo real:',
    '',
    votingUrl,
  ].join('\n');
}

export function buildAwardsWhatsAppHref(
  message: string,
  phoneDigits?: string
): string {
  const digits = (phoneDigits || '').replace(/\D/g, '');
  const normalizedPhone =
    digits.length >= 10 ? (digits.startsWith('55') ? digits : `55${digits}`) : '';
  const encoded = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export interface NormalizedBrazilianWhatsapp {
  valid: boolean;
  digits: string;
  formatted: string;
  masked: string;
  error?: string;
}

export function normalizeBrazilianWhatsapp(raw: string): NormalizedBrazilianWhatsapp {
  let digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.length < 10 || digits.length > 11) {
    return {
      valid: false,
      digits,
      formatted: raw,
      masked: '',
      error: 'Informe um WhatsApp válido com DDD + número (10 ou 11 dígitos).',
    };
  }
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) {
    return {
      valid: false,
      digits,
      formatted: raw,
      masked: '',
      error: 'DDD inválido. Informe o DDD brasileiro correto (ex: 11).',
    };
  }
  if (/^(\d)\1+$/.test(digits) || /^(\d)\1+$/.test(digits.slice(2))) {
    return {
      valid: false,
      digits,
      formatted: raw,
      masked: '',
      error: 'Número de WhatsApp inválido.',
    };
  }
  if (digits.length === 11 && digits[2] !== '9') {
    return {
      valid: false,
      digits,
      formatted: raw,
      masked: '',
      error: 'Para celular com 11 dígitos, o número após o DDD deve iniciar com 9.',
    };
  }

  const formatted =
    digits.length === 11
      ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
      : `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  const masked = `(${digits.slice(0, 2)}) *****-${digits.slice(-4)}`;

  return {
    valid: true,
    digits,
    formatted,
    masked,
  };
}

export function formatWhatsAppInput(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('55') && d.length > 11) {
    d = d.slice(2);
  }
  d = d.slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function getOrCreateAwardsDeviceId(): string {
  if (typeof window === 'undefined') return 'server-env-device';
  try {
    const existing = window.localStorage.getItem(AWARDS_DEVICE_KEY);
    if (existing && existing.length >= 12) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'BR';
    const fp = `dev-${randomPart}-${window.screen?.width || 0}x${window.screen?.height || 0}-${tz.slice(0, 12)}`;
    window.localStorage.setItem(AWARDS_DEVICE_KEY, fp);
    return fp;
  } catch {
    return `ephemeral-${navigator?.language || 'pt'}-${window.screen?.width || 0}`;
  }
}

export interface LocalCategoryVoteReceipt {
  categoryId: string;
  nomineeId: string;
  nomineeName: string;
  whatsappMasked: string;
  votedAt: string;
  voteId: string;
}

export function readLocalVotedCategories(): Record<string, LocalCategoryVoteReceipt> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(AWARDS_LOCAL_VOTED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LocalCategoryVoteReceipt>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalVotedCategoryReceipt(receipt: LocalCategoryVoteReceipt): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readLocalVotedCategories();
    current[receipt.categoryId] = receipt;
    window.localStorage.setItem(AWARDS_LOCAL_VOTED_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage restrictions
  }
}

export function clearLocalVotedCategoryReceipt(categoryId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readLocalVotedCategories();
    if (current[categoryId]) {
      delete current[categoryId];
      window.localStorage.setItem(AWARDS_LOCAL_VOTED_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore
  }
}

export { copyTextToClipboard };
