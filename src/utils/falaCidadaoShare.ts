export type FalaCidadaoLinkTarget = 'active' | 'fortmidia' | 'fortnews';

export interface FalaCidadaoFormUrls {
  activeUrl: string;
  fortmidiaUrl: string;
  fortnewsUrl: string;
}

function normalizeDomain(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return cleaned || fallback;
}

export function getFalaCidadaoFormUrls(
  siteDomain?: string,
  newsDomain?: string
): FalaCidadaoFormUrls {
  const cleanSite = normalizeDomain(siteDomain, 'fortmidia.com.br');
  const cleanNews = normalizeDomain(newsDomain, 'jornalfortnews.com.br');

  const fortmidiaUrl = `https://${cleanSite}/#/fala-cidadao`;
  const fortnewsUrl = `https://${cleanNews}/#/fala-cidadao`;
  const activeUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/#/fala-cidadao`
      : fortmidiaUrl;

  return {
    activeUrl,
    fortmidiaUrl,
    fortnewsUrl,
  };
}

export function buildFalaCidadaoInviteMessage(formUrl: string): string {
  return [
    'Canal Fala Cidadão · Jornal FortNews & Grupo FortMídia',
    '',
    'Tem uma reclamação do seu bairro, denúncia, pedido de melhoria ou sugestão de reportagem? Envie sua demanda pelo formulário oficial e receba seu protocolo na hora:',
    '',
    formUrl,
  ].join('\n');
}

export function buildFalaCidadaoWhatsAppForwardHref(
  formUrl: string,
  phoneDigits?: string,
  customMessage?: string
): string {
  const message = (customMessage && customMessage.trim()) || buildFalaCidadaoInviteMessage(formUrl);
  const digits = (phoneDigits || '').replace(/\D/g, '');
  const normalizedPhone =
    digits.length >= 10 ? (digits.startsWith('55') ? digits : `55${digits}`) : '';
  const encoded = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below when Clipboard API is blocked in embedded iframes
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
  } catch {
    return false;
  }

  return false;
}
