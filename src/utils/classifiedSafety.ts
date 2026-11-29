import {
  ClassifiedCategory,
  ClassifiedNegotiationType,
  ClassifiedRealEstateDetails,
  ClassifiedRiskLevel,
  ClassifiedSellerType,
} from '../types/fortmidia';

export const ANTI_SCAM_GOLDEN_RULES = [
  'Nunca faça Pix, transferência ou pagamento de sinal adiantado para "segurar" imóvel, veículo ou produto.',
  'Em Imóveis, visite o local pessoalmente, confirme matrícula/IPTU e consulte o CRECI do corretor no site do CRECI-SP.',
  'Na Feira do Rolo, combine a entrega em local público movimentado durante o dia e teste o item antes de pagar.',
  'Desconfie do "golpe do intermediário": confirme se quem mostra o bem é realmente o titular que receberá o pagamento.',
] as const;

export const CLASSIFIED_REPORT_REASONS = [
  'Pedido de Pix ou sinal adiantado',
  'Imóvel ou produto inexistente / fotos clonadas',
  'Suspeita de golpe do intermediário',
  'Preço muito abaixo do mercado (anúncio isca)',
  'Link suspeito ou tentativa de phishing',
  'Anúncio duplicado ou fora das regras',
] as const;

export function onlyDigits(raw?: string | null): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export function isValidCpf(raw?: string | null): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === Number(digits[10]);
}

export function isValidCnpj(raw?: string | null): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const calc = (base: string, weights: number[]) => {
    const total = base
      .split('')
      .reduce((acc, ch, idx) => acc + Number(ch) * weights[idx], 0);
    const mod = total % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  const d1 = calc(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(digits[12])) return false;
  const d2 = calc(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(digits[13]);
}

export function validateBrazilianDocument(raw?: string | null): {
  valid: boolean;
  type: 'CPF' | 'CNPJ' | 'Inválido';
  digits: string;
  masked: string;
} {
  const digits = onlyDigits(raw);
  if (digits.length === 11) {
    const valid = isValidCpf(digits);
    return {
      valid,
      type: valid ? 'CPF' : 'Inválido',
      digits,
      masked: `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`,
    };
  }
  if (digits.length === 14) {
    const valid = isValidCnpj(digits);
    return {
      valid,
      type: valid ? 'CNPJ' : 'Inválido',
      digits,
      masked: `${digits.slice(0, 2)}.***.***/${digits.slice(8, 12)}-**`,
    };
  }
  return {
    valid: false,
    type: 'Inválido',
    digits,
    masked: 'Não validado',
  };
}

export function formatBrazilianPhone(raw?: string | null): string {
  const d = onlyDigits(raw).replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return raw?.trim() || '';
}

export function maskPhonePreview(raw?: string | null): string {
  const d = onlyDigits(raw).replace(/^55(?=\d{10,11}$)/, '');
  if (d.length >= 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 4)}***-**${d.slice(-2)}`;
  }
  return '(**) *****-****';
}

export function toWhatsAppDigits(raw?: string | null): string {
  const d = onlyDigits(raw);
  if (!d) return '';
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

export function isValidCreci(raw?: string | null): boolean {
  const trimmed = String(raw ?? '').trim().toUpperCase();
  if (!trimmed) return false;
  // Ex.: 123456-F, CRECI 123456-F, 45890-J, SP 123456
  return /^(CRECI[\s:-]*)?(SP[\s:-]*)?\d{4,7}([\s/-]?[FJ])?$/i.test(trimmed);
}

export function isSafeClassifiedImageUrl(url?: string | null): boolean {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface SafetyAnalysisInput {
  title: string;
  description: string;
  category: ClassifiedCategory;
  negotiationType: ClassifiedNegotiationType;
  price: number | null;
  sellerDocument?: string;
  sellerType?: ClassifiedSellerType;
  sellerPhone?: string;
  realEstate?: ClassifiedRealEstateDetails;
}

export interface SafetyAnalysisResult {
  riskLevel: ClassifiedRiskLevel;
  riskFlags: string[];
  riskScore: number;
  documentValid: boolean;
  documentMasked: string;
  creciValid: boolean;
}

const SCAM_PATTERNS: Array<{ re: RegExp; flag: string; weight: number }> = [
  {
    re: /(sinal\s+(via\s+)?pix|pix\s+adiantad|dep[oó]sito\s+antecipad|adiantar\s+sinal|pix\s+para\s+segurar|pagar\s+reserva\s+antes)/i,
    flag: 'Menção a Pix ou sinal adiantado na descrição (alto índice de golpe)',
    weight: 45,
  },
  {
    re: /(c[oó]digo\s+(de\s+)?(sms|whatsapp|confirma[cç][aã]o)|me\s+passa\s+o\s+c[oó]digo)/i,
    flag: 'Pedido suspeito de código SMS/WhatsApp detectado',
    weight: 50,
  },
  {
    re: /(bit\.ly|tinyurl\.com|cutt\.ly|t\.me\/|wa\.me\/\d|linktr\.ee|encurtador)/i,
    flag: 'Link encurtado ou redirecionamento externo na descrição',
    weight: 30,
  },
  {
    re: /(meu\s+(primo|cunhado|s[oó]cio)\s+vai\s+mostrar|n[aã]o\s+fale\s+de\s+valor|diga\s+que\s+[eé]\s+parente)/i,
    flag: 'Padrão compatível com golpe do intermediário',
    weight: 45,
  },
  {
    re: /(chave\s+pix|cnpj\s+do\s+pix|transfer[eê]ncia\s+antes\s+da\s+visita|libero\s+ap[oó]s\s+pix)/i,
    flag: 'Cobrança via Pix antes da visita ou conferência presencial',
    weight: 40,
  },
  {
    re: /(ganhe\s+dinheiro\s+f[aá]cil|renda\s+extra\s+garantida|pix\s+multiplicad|urubu\s+do\s+pix|rob[oô]\s+do\s+pix)/i,
    flag: 'Promessa financeira fraudulenta bloqueada',
    weight: 60,
  },
];

export function analyzeClassifiedSafety(input: SafetyAnalysisInput): SafetyAnalysisResult {
  const combinedText = `${input.title || ''} ${input.description || ''}`;
  const riskFlags: string[] = [];
  let riskScore = 0;

  const docCheck = validateBrazilianDocument(input.sellerDocument);
  if (!docCheck.valid) {
    riskFlags.push('CPF/CNPJ não informado ou com dígitos verificadores inválidos');
    riskScore += 30;
  }

  const phoneDigits = onlyDigits(input.sellerPhone);
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    riskFlags.push('Telefone/WhatsApp fora do padrão brasileiro (DDD + número)');
    riskScore += 20;
  }

  const creciProvided = Boolean(input.realEstate?.creci?.trim());
  const creciValid = creciProvided ? isValidCreci(input.realEstate?.creci) : false;
  if (
    input.category === 'Imóveis' &&
    input.sellerType === 'Corretor / Imobiliária' &&
    !creciValid
  ) {
    riskFlags.push('Anunciante se declarou Corretor/Imobiliária sem CRECI válido');
    riskScore += 25;
  }

  for (const rule of SCAM_PATTERNS) {
    if (rule.re.test(combinedText)) {
      riskFlags.push(rule.flag);
      riskScore += rule.weight;
    }
  }

  // Detecção de preço isca (muito abaixo do mercado)
  if (typeof input.price === 'number' && input.price > 0) {
    if (
      input.category === 'Imóveis' &&
      input.negotiationType === 'Venda' &&
      input.price < 25000
    ) {
      riskFlags.push('Valor de venda de imóvel muito abaixo do mercado (possível anúncio isca)');
      riskScore += 35;
    } else if (
      input.category === 'Imóveis' &&
      input.negotiationType === 'Aluguel' &&
      input.price < 350
    ) {
      riskFlags.push('Valor de aluguel muito abaixo do padrão regional (verificar veracidade)');
      riskScore += 25;
    } else if (
      input.category === 'Veículos' &&
      input.negotiationType === 'Venda' &&
      input.price < 3000
    ) {
      riskFlags.push('Valor de veículo suspeitamente baixo (verificar documentação e procedência)');
      riskScore += 30;
    }
  }

  // Links externos soltos no corpo do anúncio
  if (/https?:\/\/[^\s]+/i.test(input.description || '')) {
    riskFlags.push('URL externa inserida no texto do anúncio (conferir destino antes de aprovar)');
    riskScore += 15;
  }

  const riskLevel: ClassifiedRiskLevel =
    riskScore >= 45 ? 'Alto Risco' : riskScore >= 20 ? 'Atenção' : 'Baixo';

  return {
    riskLevel,
    riskFlags,
    riskScore: Math.min(100, riskScore),
    documentValid: docCheck.valid,
    documentMasked: docCheck.masked,
    creciValid,
  };
}

export function formatCurrencyBrl(value?: number | null, fallback = 'A combinar'): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });
}
