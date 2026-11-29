import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  const prefixed = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : undefined;
}

const PORT = Number(readCliArg('--port') || process.env.PORT || 3000);
const HOST = readCliArg('--host') || process.env.HOST || '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

const VALID_SEALS = [
  'Break News',
  'Urgente',
  'Cidades',
  'Política',
  'Cotidiano',
  'Religião',
  'Curiosidades',
  'Tempo',
  'Esporte',
  'Entretenimento',
  'Lazer',
  'Fofoca',
  'Horóscopo',
  'Humor',
  'Economia',
  'Negócios',
  'Emprego',
  'Oportunidades',
  'Feira do Rolo',
  'Segurança',
  'Saúde',
  'Educação',
  'Geral',
];

const VALID_CITIES = [
  'Franco da Rocha',
  'Caieiras',
  'Francisco Morato',
  'Cajamar',
  'Mairiporã',
  'Regional CIMBAJU',
  'São Paulo (Capital & RMSP)',
  'Brasil',
  'Mundo',
  'Outras Cidades',
];

interface ScanRequestBody {
  territory?: string;
  region?: string;
  topics?: string;
  topic?: string;
  sourceHint?: string;
  count?: number;
}

interface TickerRequestBody {
  territory?: string;
  region?: string;
  existingHeadlines?: string[];
  count?: number;
}

interface ThumbnailRequestBody {
  prompt?: string;
  programName?: string;
  guestName?: string;
  hostName?: string;
  themeColor?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1' | '3:4' | '4:3';
}

interface SocialCaptionRequestBody {
  platform?: string;
  tone?: string;
  brand?: string;
  headline?: string;
  subtitle?: string;
  city?: string;
  category?: string;
  details?: string;
  ctaLink?: string;
  hashtagCount?: number;
}

interface TranscribeAudioRequestBody {
  audioBase64?: string;
  mimeType?: string;
  formatAsArticle?: boolean;
  city?: string;
}

function stripEmojisClean(input: string): string {
  return input
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0E\uFE0F\u200D\u20E3\u{1F1E6}-\u{1F1FF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeHashtagList(rawTags: string[], maxCount: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawTags) {
    const cleaned = stripEmojisClean(String(raw || ''))
      .replace(/^#+/, '')
      .replace(/[^0-9A-Za-zÀ-ÖØ-öø-ÿ_]/g, '')
      .trim();
    if (!cleaned || cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(`#${cleaned}`);
    if (result.length >= maxCount) break;
  }

  return result;
}

interface RawAiArticle {
  title?: string;
  summary?: string;
  body?: string;
  suggestedSeal?: string;
  city?: string;
  socialCreative?: {
    instagramCaption?: string;
    headlineOverlay?: string;
    storyCta?: string;
    hashtags?: string;
    visualDirection?: string;
  };
}

function formatGeminiError(
  err: unknown,
  contextLabel: string
): { status: number; code: string; error: string; billingUrl?: string; details?: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Erro interno ao consultar IA');

  let parsedCode: number | undefined;
  let parsedMessage = raw;
  let parsedStatus = '';

  const errObj = err as { status?: number; code?: number } | undefined;
  if (typeof errObj?.status === 'number') parsedCode = errObj.status;
  if (typeof errObj?.code === 'number') parsedCode = errObj.code;

  const jsonStart = raw.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') parsedCode = parsed.error.code;
        if (parsed.error.message) parsedMessage = parsed.error.message;
        if (parsed.error.status) parsedStatus = parsed.error.status;
      }
    } catch {
      // Keep raw message if not valid JSON
    }
  }

  const lower = `${parsedMessage} ${parsedStatus}`.toLowerCase();

  if (parsedCode === 402 || lower.includes('prepayment credits are depleted')) {
    return {
      status: 402,
      code: 'CREDITS_DEPLETED',
      error: `${contextLabel}: créditos pré-pagos esgotados na chave Gemini (Erro 402). Recarregue os créditos em https://ai.studio/projects ou selecione outra chave com faturamento ativo em Settings > Secrets.`,
      billingUrl: 'https://ai.studio/projects',
      details: parsedMessage,
    };
  }

  if (parsedCode === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      error: `${contextLabel}: cota ou limite de requisições atingido (Erro 429). Aguarde alguns instantes ou verifique o faturamento da chave em Settings > Secrets.`,
      billingUrl: 'https://ai.studio/projects',
      details: parsedMessage,
    };
  }

  if (
    parsedCode === 403 ||
    parsedCode === 400 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid')
  ) {
    return {
      status: parsedCode === 400 ? 400 : 403,
      code: 'INVALID_API_KEY',
      error: `${contextLabel}: chave da API Gemini inválida ou sem permissão. Verifique a chave configurada em Settings > Secrets.`,
      details: parsedMessage,
    };
  }

  if (parsedCode === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      error: `${contextLabel}: modelo Gemini indisponível no momento.`,
      details: parsedMessage,
    };
  }

  return {
    status: 500,
    code: 'AI_INTERNAL_ERROR',
    error: `${contextLabel}: ${parsedMessage}`,
    details: parsedMessage,
  };
}

function extractJsonArray(text: string): RawAiArticle[] {
  const cleaned = text.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : cleaned;

  try {
    const parsed = JSON.parse(candidate);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.articles)) return parsed.articles;
  } catch {
    const startIdx = candidate.indexOf('[');
    const endIdx = candidate.lastIndexOf(']');
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        const sliced = JSON.parse(candidate.slice(startIdx, endIdx + 1));
        if (Array.isArray(sliced)) return sliced;
      } catch {
        return [];
      }
    }
  }
  return [];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFingerprint(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanEditorialTitle(rawTitle: string, sourceName = '', host = ''): string {
  let t = stripEmojisClean(decodeXmlEntities(rawTitle)).replace(/\s+/g, ' ').trim();
  if (!t) return '';

  const candidates: string[] = [];
  if (sourceName.trim()) candidates.push(sourceName.trim());
  if (host.trim()) {
    const bare = host.replace(/^www\./i, '').trim();
    candidates.push(bare);
    const root = bare.split('.')[0] || '';
    if (root.length >= 4) candidates.push(root);
  }

  for (const portal of candidates) {
    const re = new RegExp(`(?:\\s*[-–—|•:/»]+\\s*|\\s+)${escapeRegExp(portal)}\\s*$`, 'i');
    t = t.replace(re, '').trim();
  }

  const sepMatch = t.match(/^(.{22,}?)\s+(?:[-–—|•»]+)\s+([^-–—|•»]{2,45})$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (right.split(/\s+/).length <= 5 && !/[!?]$/.test(right)) {
      t = left;
    }
  }

  t = t.replace(/^[\s\-|•–—:]+|[\s\-|•–—:]+$/g, '').trim();
  if (t.length > 120) {
    const cut = t.slice(0, 117);
    const sp = cut.lastIndexOf(' ');
    t = `${sp > 60 ? cut.slice(0, sp) : cut}...`;
  }
  return t;
}

function inferEditorialSeal(text: string): string {
  const lower = text.toLowerCase();
  if (/(urgente|alerta|emergência|acidente|interditad|incêndio|desabamento|enchente)/.test(lower))
    return 'Urgente';
  if (/(polícia|segurança|roubo|furto|delegacia|gcm|guarda civil|homicídio|crime|operação policial|prisão)/.test(lower))
    return 'Segurança';
  if (/(saúde|hospital|ubs|vacina|vacinação|sus|médico|upa|dengue|atendimento médico)/.test(lower))
    return 'Saúde';
  if (/(educação|escola|creche|fatec|etec|universidade|faculdade|enem|aluno|professor|matrícula)/.test(lower))
    return 'Educação';
  if (/(igreja|missa|culto|religião|paróquia|pastor|padre|evangélic|católic)/.test(lower))
    return 'Religião';
  if (/(curiosidade|descoberta|mistério|recorde|você sabia|inédito)/.test(lower))
    return 'Curiosidades';
  if (/(feira do rolo|troca|rolo|classificados|desapego|usados)/.test(lower))
    return 'Feira do Rolo';
  if (/(emprego|vaga|vagas|contratação|processo seletivo|currículo|estágio|clt)/.test(lower))
    return 'Emprego';
  if (/(oportunidade|oportunidades|concurso|bolsa de estudo|curso gratuito|edital|inscrições abertas|imóvel|imóveis)/.test(lower))
    return 'Oportunidades';
  if (/(negócio|startup|franquia|empreendedor|comércio local|lojista)/.test(lower))
    return 'Negócios';
  if (/(economia|investimento|indústria|fábrica|fabricará|agronegócio|fungicida|imposto|pib|dólar|inflação|mercado|empresa|exportação|produção)/.test(lower))
    return 'Economia';
  if (/(futebol|esporte|campeonato|copa|atleta|corrida|torneio|estádio)/.test(lower))
    return 'Esporte';
  if (/(chuva|tempo|clima|previsão|temperatura|frente fria|defesa civil|temporal)/.test(lower))
    return 'Tempo';
  if (/(show|festival|cultura|teatro|cinema|aniversário da cidade|turnê|música)/.test(lower))
    return 'Entretenimento';
  if (/(parque|lazer|turismo|passeio|feira livre|gastronomia|feriado)/.test(lower))
    return 'Lazer';
  if (/(câmara|vereador|prefeito|deputado|eleição|eleições|partido|senado|congresso|política|governador|projeto de lei)/.test(lower))
    return 'Política';
  if (/(cptm|linha 7|trem|trens|estação|ferroviári|prefeitura|obra|asfalto|rodovia|trânsito|ônibus|mobilidade|bairro|município|cidade)/.test(lower))
    return 'Cidades';
  if (/(cotidiano|dia a dia|comunidade|morador|serviço|consumidor|poupatempo)/.test(lower))
    return 'Cotidiano';
  return 'Cidades';
}

function inferCityFromText(text: string, fallbackCity: string): string {
  const lower = text.toLowerCase();
  const cityRules: Array<[string, string[]]> = [
    ['Franco da Rocha', ['franco da rocha', 'juquery']],
    ['Caieiras', ['caieiras']],
    ['Francisco Morato', ['francisco morato', 'morato']],
    ['Cajamar', ['cajamar', 'jordanésia', 'jordanesia', 'polvilho']],
    ['Mairiporã', ['mairiporã', 'mairipora', 'terra preta']],
    ['Regional CIMBAJU', ['cimbaju', 'bacia do juquery']],
    ['São Paulo (Capital & RMSP)', ['são paulo', 'sao paulo', 'estado de sp', 'em sp', 'capital paulista', 'rmsp', 'grande sp']],
    ['Brasil', ['brasília', 'brasilia', 'governo federal', 'no brasil']],
  ];
  for (const [canonical, needles] of cityRules) {
    if (needles.some((n) => lower.includes(n))) return canonical;
  }
  return fallbackCity;
}

function buildEditorialHashtags(city: string, seal: string): string {
  const slugify = (val: string) =>
    val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join('');
  const tags = ['#JornalFortNews', '#GrupoFortMidia'];
  const cityTag = slugify(city);
  if (cityTag && cityTag.length <= 24) tags.push(`#${cityTag}`);
  if (['Franco da Rocha', 'Caieiras', 'Francisco Morato', 'Cajamar', 'Mairiporã', 'Regional CIMBAJU'].includes(city)) {
    tags.push('#CIMBAJU');
  }
  const sealTag = slugify(seal);
  if (sealTag && !tags.includes(`#${sealTag}`)) tags.push(`#${sealTag}`);
  tags.push('#Noticias');
  return Array.from(new Set(tags)).join(' ');
}

interface ExtractedReferenceArticle {
  title: string;
  summary: string;
  paragraphs: string[];
  imageUrl: string;
  dateLabel: string;
  sourceTitle: string;
  sourceUri: string;
}

async function fetchReferenceArticleFromUrl(urlStr: string): Promise<ExtractedReferenceArticle | null> {
  try {
    const parsed = new URL(urlStr);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    const host = parsed.hostname.toLowerCase();
    if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host) || host.endsWith('.local')) {
      return null;
    }

    const resp = await fetch(urlStr, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FortNewsEditorialBot/1.0; +https://fortnews.com.br)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const html = await resp.text();

    const siteName =
      html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i)?.[1] ||
      '';
    const rawH1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
    const h1Clean = decodeXmlEntities(rawH1);
    const rawOgTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
      html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
      '';
    const title = cleanEditorialTitle(
      h1Clean.length >= 18 ? h1Clean : rawOgTitle,
      decodeXmlEntities(siteName),
      host
    );

    const rawDesc =
      html.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:description|description)["']/i)?.[1] ||
      '';
    const description = stripEmojisClean(decodeXmlEntities(rawDesc));

    const ogImg =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
      '';
    const imageUrl = /^https?:\/\//i.test(ogImg) ? ogImg : '';

    const pubMeta =
      html.match(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      '';
    const parsedDate = pubMeta ? new Date(pubMeta) : null;
    const dateLabel =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleDateString('pt-BR')
        : new Date().toLocaleDateString('pt-BR');

    const stripped = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    const articleScope =
      stripped.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
      stripped.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
      stripped;
    const noiseRe = /^(leia também|veja também|compartilhe|siga nossas|receba as notícias|todos os direitos|copyright|publicidade|clique aqui|assine|utilizamos cookies|política de privacidade|participe do nosso grupo|entre no grupo|foto:|crédito:)/i;
    const paragraphs: string[] = [];
    const seen = new Set<string>();
    const pMatches = articleScope.match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
    for (const rawP of pMatches) {
      const cleanP = stripEmojisClean(decodeXmlEntities(rawP));
      if (cleanP.length < 48 || noiseRe.test(cleanP)) continue;
      const key = cleanP.slice(0, 60).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      paragraphs.push(cleanP);
      if (paragraphs.length >= 6) break;
    }

    if (!title && paragraphs.length === 0) return null;
    const sourceTitle = decodeXmlEntities(siteName) || host.replace(/^www\./i, '');
    return {
      title: title || `Atualização de ${sourceTitle}`,
      summary: description || paragraphs[0] || title,
      paragraphs,
      imageUrl,
      dateLabel,
      sourceTitle,
      sourceUri: urlStr,
    };
  } catch {
    return null;
  }
}

interface GoogleNewsRssItem {
  title: string;
  link: string;
  pubDate: string;
  sourceName: string;
  description: string;
}

async function fetchGoogleNewsRss(query: string, limit: number): Promise<GoogleNewsRssItem[]> {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;

  const response = await fetch(rssUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; FortNewsEditorialBot/1.0)',
      Accept: 'application/rss+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Google Notícias RSS respondeu HTTP ${response.status}`);
  }

  const xml = await response.text();
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const items: GoogleNewsRssItem[] = [];

  for (const rawItem of itemMatches.slice(0, limit * 3)) {
    const rawTitle = rawItem.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
    const rawLink = rawItem.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
    const rawDate = rawItem.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
    const rawSource = rawItem.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
    const rawDesc = rawItem.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '';

    const sourceName = decodeXmlEntities(rawSource) || 'Google Notícias';
    const cleanTitle = cleanEditorialTitle(rawTitle, sourceName);
    const link = decodeXmlEntities(rawLink);
    let description = decodeXmlEntities(rawDesc);
    if (sourceName) {
      description = description
        .replace(new RegExp(`(?:\\s*[-–—|•:]\\s*|\\s+)${escapeRegExp(sourceName)}\\s*$`, 'i'), '')
        .trim();
    }

    if (cleanTitle && link) {
      items.push({
        title: cleanTitle,
        link,
        pubDate: decodeXmlEntities(rawDate),
        sourceName,
        description,
      });
    }
    if (items.length >= limit) break;
  }

  return items;
}

function buildStructuredFallbackArticle(params: {
  title: string;
  rawSummary: string;
  paragraphs: string[];
  sourceTitle: string;
  sourceUri: string;
  dateLabel: string;
  defaultCity: string;
  imageUrl?: string;
}) {
  const { title, rawSummary, paragraphs, sourceTitle, sourceUri, dateLabel, defaultCity, imageUrl } = params;
  const fullContext = `${title} ${rawSummary} ${paragraphs.join(' ')}`;
  const seal = inferEditorialSeal(fullContext);
  const city = inferCityFromText(fullContext, defaultCity);
  const titleFp = normalizeFingerprint(title);
  const summaryFp = normalizeFingerprint(rawSummary);
  const isSummaryDup =
    !summaryFp ||
    summaryFp === titleFp ||
    summaryFp.startsWith(titleFp) ||
    titleFp.startsWith(summaryFp);

  let summary = '';
  if (!isSummaryDup && rawSummary.length >= 38) {
    summary = rawSummary;
  } else if (paragraphs.length > 0 && normalizeFingerprint(paragraphs[0]) !== titleFp) {
    summary = paragraphs[0].split(/(?<=[.!?])\s+/)[0] || paragraphs[0];
  } else {
    summary = `Confira os principais detalhes sobre ${title}, em cobertura de ${seal} com repercussão em ${city}, segundo apuração publicada em ${dateLabel}.`;
  }
  if (summary.length > 200) {
    const cut = summary.slice(0, 197);
    const sp = cut.lastIndexOf(' ');
    summary = `${sp > 90 ? cut.slice(0, sp) : cut}...`;
  }

  const bodyParts: string[] = [];
  if (paragraphs.length >= 2) {
    for (const p of paragraphs) {
      const cleanP = stripEmojisClean(p);
      if (cleanP && normalizeFingerprint(cleanP) !== titleFp) {
        bodyParts.push(cleanP);
      }
    }
    bodyParts.push(
      `As informações acima foram consolidadas a partir da publicação original de ${sourceTitle} (${dateLabel}) pela redação do Portal Jornal FortNews. Revise os detalhes locais e inclua eventuais posicionamentos oficiais antes da publicação final.`
    );
  } else if (paragraphs.length === 1 && paragraphs[0].length >= 80) {
    bodyParts.push(stripEmojisClean(paragraphs[0]));
    bodyParts.push(
      `O tema envolve diretamente a pauta de ${seal} em ${city} e ganha destaque no monitoramento regional do Jornal FortNews em ${dateLabel}.`
    );
    bodyParts.push(
      `A redação recomenda validar informações complementares junto aos órgãos ou assessorias citadas antes da liberação definitiva no portal. Fonte de referência: ${sourceTitle}.`
    );
  } else {
    const lead = `${title.replace(/[.!?]+$/, '')}. ${
      !isSummaryDup && rawSummary.length >= 38
        ? `${rawSummary.replace(/[.!?]+$/, '')}.`
        : `O assunto ganhou destaque na editoria de ${seal} com impacto direto para ${city}, conforme registro divulgado por ${sourceTitle} em ${dateLabel}.`
    }`;
    bodyParts.push(lead);
    bodyParts.push(
      'O acompanhamento foi captado em tempo real pelo sistema de monitoramento editorial do Portal Jornal FortNews para subsidiar a cobertura local e regional, reunindo os principais fatos publicados sobre o tema.'
    );
    bodyParts.push(
      `Antes da publicação definitiva no site e nas redes sociais, a equipe editorial pode complementar a reportagem com dados locais, horários atualizados ou nota oficial dos envolvidos. Crédito de apuração inicial: ${sourceTitle} (${dateLabel}).`
    );
  }

  const words = title.split(/\s+/);
  const headlineOverlay =
    words.length > 8 ? `${words.slice(0, 8).join(' ')}...` : words.join(' ');
  const hashtags = buildEditorialHashtags(city, seal);
  const instagramCaption = stripEmojisClean(
    `${title.toLocaleUpperCase('pt-BR')}\n\n${summary}\n\nAcompanhe a cobertura completa e atualizada no Portal Jornal FortNews (jornalfortnews.com.br).`
  );
  const visualDirection = imageUrl
    ? `Card editorial FortNews (${seal}) utilizando a foto capturada da matéria original, manchete em caixa alta e selo regional de ${city}.`
    : `Card editorial FortNews (${seal}) com imagem de destaque relacionada a ${city}, manchete em caixa alta e identidade laranja oficial (#fa6607).`;

  return {
    title,
    summary,
    body: bodyParts.join('\n\n'),
    suggestedSeal: seal,
    city,
    ...(imageUrl ? { imageUrl } : {}),
    sources: [{ title: sourceTitle, uri: sourceUri }],
    socialCreative: {
      headlineOverlay,
      instagramCaption,
      storyCta: 'Leia a matéria completa em jornalfortnews.com.br',
      hashtags,
      visualDirection,
    },
  };
}

function buildArticlesFromRss(
  rssItems: GoogleNewsRssItem[],
  territory: string,
  refArticle?: ExtractedReferenceArticle | null,
  maxCount = 3
) {
  const defaultCity = VALID_CITIES.includes(territory) ? territory : 'Regional CIMBAJU';
  const seen = new Set<string>();
  const results: ReturnType<typeof buildStructuredFallbackArticle>[] = [];

  if (refArticle) {
    const fp = normalizeFingerprint(refArticle.title);
    if (fp) seen.add(fp);
    results.push(
      buildStructuredFallbackArticle({
        title: refArticle.title,
        rawSummary: refArticle.summary,
        paragraphs: refArticle.paragraphs,
        sourceTitle: refArticle.sourceTitle,
        sourceUri: refArticle.sourceUri,
        dateLabel: refArticle.dateLabel,
        defaultCity,
        imageUrl: refArticle.imageUrl,
      })
    );
  }

  for (const item of rssItems) {
    if (results.length >= maxCount) break;
    const fp = normalizeFingerprint(item.title);
    if (!fp) continue;
    let isDup = false;
    for (const existing of seen) {
      if (existing === fp || existing.includes(fp) || fp.includes(existing)) {
        isDup = true;
        break;
      }
    }
    if (isDup) continue;
    seen.add(fp);

    const parsedDate = item.pubDate ? new Date(item.pubDate) : null;
    const dateLabel =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleDateString('pt-BR')
        : new Date().toLocaleDateString('pt-BR');

    results.push(
      buildStructuredFallbackArticle({
        title: item.title,
        rawSummary: item.description,
        paragraphs: [],
        sourceTitle: item.sourceName,
        sourceUri: item.link,
        dateLabel,
        defaultCity,
      })
    );
  }

  return results;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      database: false,
      service: 'fortmidia-fortnews-erp-preview',
      timestamp: new Date().toISOString(),
    });
  });

  // Serve uploaded media files safely (photos and videos uploaded from Portal News Editor)
  const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
  const uploadedVideosDir = path.join(uploadsRoot, 'videos');
  const uploadedImagesDir = path.join(uploadsRoot, 'images');
  fs.mkdirSync(uploadedVideosDir, { recursive: true });
  fs.mkdirSync(uploadedImagesDir, { recursive: true });
  app.use(
    '/uploads',
    express.static(uploadsRoot, {
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  const ALLOWED_VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogg']);
  const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);
  const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
  const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

  app.post('/api/media/upload', (req, res) => {
    const rawKind = String(req.query.kind || '').toLowerCase();
    const rawExt = String(req.query.ext || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isImage =
      rawKind === 'image' ||
      contentType.startsWith('image/') ||
      ALLOWED_IMAGE_EXTS.has(rawExt);

    if (isImage) {
      if (contentType && !contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
        res.status(415).json({ error: 'Tipo de imagem inválido. Envie JPG, PNG ou WebP.' });
        return;
      }
      const ext = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : 'webp';
      const randomHex = Math.random().toString(16).slice(2, 10);
      const fileName = `img-${Date.now()}-${randomHex}.${ext}`;
      const targetPath = path.join(uploadedImagesDir, fileName);

      let totalBytes = 0;
      let aborted = false;
      const writeStream = fs.createWriteStream(targetPath);

      const failUpload = (status: number, error: string) => {
        if (aborted) return;
        aborted = true;
        writeStream.destroy();
        fs.unlink(targetPath, () => {});
        if (!res.headersSent) {
          res.status(status).json({ error });
        }
      };

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_IMAGE_UPLOAD_BYTES) {
          failUpload(413, 'A imagem excede o limite de 15 MB.');
          req.resume();
          return;
        }
        if (!writeStream.write(chunk)) {
          req.pause();
          writeStream.once('drain', () => {
            if (!aborted) req.resume();
          });
        }
      });

      req.on('end', () => {
        if (aborted) return;
        writeStream.end(() => {
          if (aborted) return;
          if (totalBytes === 0) {
            fs.unlink(targetPath, () => {});
            res.status(400).json({ error: 'Arquivo de imagem vazio.' });
            return;
          }
          res.status(201).json({
            ok: true,
            url: `/uploads/images/${fileName}`,
            sizeBytes: totalBytes,
          });
        });
      });

      req.on('error', () => failUpload(500, 'Erro ao receber a imagem.'));
      writeStream.on('error', () => failUpload(500, 'Erro ao gravar a imagem no servidor.'));
      return;
    }

    const ext = ALLOWED_VIDEO_EXTS.has(rawExt) ? rawExt : 'mp4';
    if (contentType && !contentType.startsWith('video/') && contentType !== 'application/octet-stream') {
      res.status(415).json({ error: 'Tipo de mídia inválido. Envie um vídeo MP4, WebM ou MOV.' });
      return;
    }

    const rawUploadId = String(req.query.uploadId || '').trim();
    const chunkIndex = req.query.chunkIndex !== undefined ? Number(req.query.chunkIndex) : -1;
    const totalChunks = req.query.totalChunks !== undefined ? Number(req.query.totalChunks) : 0;
    const isChunked =
      rawUploadId !== '' &&
      Number.isInteger(chunkIndex) &&
      Number.isInteger(totalChunks) &&
      totalChunks > 1 &&
      chunkIndex >= 0 &&
      chunkIndex < totalChunks;

    if (isChunked) {
      if (!/^[a-zA-Z0-9_-]{8,48}$/.test(rawUploadId) || totalChunks > 120) {
        res.status(400).json({ error: 'Parâmetros de upload em blocos inválidos.' });
        return;
      }
      const tmpPath = path.join(uploadedVideosDir, `.tmp-${rawUploadId}.${ext}`);
      if (chunkIndex > 0 && !fs.existsSync(tmpPath)) {
        res.status(400).json({ error: 'Sessão de upload em blocos incompleta. Reenvie o vídeo.' });
        return;
      }

      const writeStream = fs.createWriteStream(tmpPath, { flags: chunkIndex === 0 ? 'w' : 'a' });
      let chunkBytes = 0;
      let aborted = false;

      const failChunk = (status: number, error: string) => {
        if (aborted) return;
        aborted = true;
        writeStream.destroy();
        fs.unlink(tmpPath, () => {});
        if (!res.headersSent) res.status(status).json({ error });
      };

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        chunkBytes += chunk.length;
        if (!writeStream.write(chunk)) {
          req.pause();
          writeStream.once('drain', () => {
            if (!aborted) req.resume();
          });
        }
      });

      req.on('end', () => {
        if (aborted) return;
        writeStream.end(() => {
          if (aborted) return;
          if (chunkBytes <= 0) {
            failChunk(400, 'Bloco de vídeo vazio.');
            return;
          }
          const statSize = fs.existsSync(tmpPath) ? fs.statSync(tmpPath).size : 0;
          if (statSize > MAX_VIDEO_UPLOAD_BYTES) {
            failChunk(413, 'O vídeo excede o limite de 100 MB.');
            return;
          }
          if (chunkIndex < totalChunks - 1) {
            res.status(200).json({
              ok: true,
              partial: true,
              chunkIndex,
              totalChunks,
              receivedBytes: statSize,
            });
            return;
          }
          const randomHex = Math.random().toString(16).slice(2, 10);
          const fileName = `vid-${Date.now()}-${randomHex}.${ext}`;
          const finalPath = path.join(uploadedVideosDir, fileName);
          fs.rename(tmpPath, finalPath, (renameErr) => {
            if (renameErr) {
              failChunk(500, 'Erro ao finalizar vídeo no servidor.');
              return;
            }
            res.status(201).json({
              ok: true,
              url: `/uploads/videos/${fileName}`,
              sizeBytes: statSize,
            });
          });
        });
      });

      req.on('error', () => failChunk(500, 'Erro ao receber bloco do vídeo.'));
      writeStream.on('error', () => failChunk(500, 'Erro ao gravar bloco do vídeo.'));
      return;
    }

    const randomHex = Math.random().toString(16).slice(2, 10);
    const fileName = `vid-${Date.now()}-${randomHex}.${ext}`;
    const targetPath = path.join(uploadedVideosDir, fileName);

    let totalBytes = 0;
    let aborted = false;
    const writeStream = fs.createWriteStream(targetPath);

    const failUpload = (status: number, error: string) => {
      if (aborted) return;
      aborted = true;
      writeStream.destroy();
      fs.unlink(targetPath, () => {});
      if (!res.headersSent) {
        res.status(status).json({ error });
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_VIDEO_UPLOAD_BYTES) {
        failUpload(413, 'O vídeo excede o limite de 100 MB.');
        req.resume();
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!aborted) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (aborted) return;
      writeStream.end(() => {
        if (aborted) return;
        if (totalBytes === 0) {
          fs.unlink(targetPath, () => {});
          res.status(400).json({ error: 'Arquivo de vídeo vazio.' });
          return;
        }
        res.status(201).json({
          ok: true,
          url: `/uploads/videos/${fileName}`,
          sizeBytes: totalBytes,
        });
      });
    });

    req.on('error', () => failUpload(500, 'Erro ao receber o arquivo de vídeo.'));
    writeStream.on('error', () => failUpload(500, 'Erro ao gravar o vídeo no servidor.'));
  });

  app.get('/api/public-config', (_req, res) => {
    const mapsApiKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({
      mapsApiKey,
      aiScannerReady: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Unified AI proxy endpoint matching the PHP cPanel backend (/api/ai)
  app.post('/api/ai', (req, res, next) => {
    const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
    if (action === 'scan-news') {
      req.url = '/api/ai/scan-news';
      next();
      return;
    }
    if (action === 'generate-ticker') {
      req.url = '/api/ai/generate-ticker';
      next();
      return;
    }
    if (action === 'generate-thumbnail') {
      req.url = '/api/ai/generate-thumbnail';
      next();
      return;
    }
    if (action === 'generate-social-caption') {
      req.url = '/api/ai/generate-social-caption';
      next();
      return;
    }
    if (action === 'transcribe-audio') {
      req.url = '/api/ai/transcribe-audio';
      next();
      return;
    }
    res.status(400).json({
      error:
        'Ação IA inválida. Utilize action: "scan-news", "generate-ticker", "generate-thumbnail", "generate-social-caption" ou "transcribe-audio".',
    });
  });

  app.post('/api/ai/scan-news', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const body = (req.body || {}) as ScanRequestBody;
    const territory = (body.territory || body.region || 'Regional CIMBAJU').trim();
    const topics = (
      body.topics ||
      body.topic ||
      'infraestrutura, mobilidade, saúde pública, segurança, economia local e eventos'
    ).trim();
    const sourceHint = (body.sourceHint || '').trim();
    const count = Math.max(1, Math.min(4, Number(body.count) || 2));

    const runLiveGoogleNewsFallback = async (fallbackReason?: string) => {
      const refArticle =
        sourceHint && /^https?:\/\//i.test(sourceHint)
          ? await fetchReferenceArticleFromUrl(sourceHint)
          : null;

      const geoTerms =
        territory === 'Regional CIMBAJU'
          ? '"Franco da Rocha" OR Caieiras OR "Francisco Morato" OR Cajamar OR Mairiporã'
          : `"${territory}"`;
      const shortTopics = topics
        .split(/[,;]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(' OR ');
      const hintQuery = sourceHint && !/^https?:\/\//i.test(sourceHint) ? sourceHint : '';
      const primaryQuery = [geoTerms, shortTopics ? `(${shortTopics})` : '', hintQuery]
        .filter(Boolean)
        .join(' ');

      const fetchLimit = count + 5;
      let rssItems = await fetchGoogleNewsRss(primaryQuery, fetchLimit);
      if (rssItems.length < count) {
        rssItems = [...rssItems, ...(await fetchGoogleNewsRss(`${territory} notícias`, fetchLimit))];
      }
      if (rssItems.length < count) {
        rssItems = [
          ...rssItems,
          ...(await fetchGoogleNewsRss('Franco da Rocha Caieiras Cajamar notícias', fetchLimit)),
        ];
      }

      const articles = buildArticlesFromRss(rssItems, territory, refArticle, count);
      const sources = articles.flatMap((a) => a.sources).slice(0, 6);

      res.json({
        articles,
        sources,
        searchQueries: [primaryQuery],
        scannedAt: new Date().toLocaleString('pt-BR'),
        engine: 'google-news-live',
        notice: fallbackReason
          ? `Extração realizada ao vivo via portal/Google Notícias (modo de contingência ativo).`
          : undefined,
        aiError:
          fallbackReason && fallbackReason !== 'no-key' ? fallbackReason : undefined,
      });
    };

    if (!apiKey) {
      try {
        await runLiveGoogleNewsFallback('no-key');
      } catch (rssErr) {
        res.status(503).json({
          error: rssErr instanceof Error ? rssErr.message : 'Falha ao consultar Google Notícias ao vivo.',
        });
      }
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = `Você é o editor-chefe de apuração digital do portal Jornal FortNews (Grupo FortMídia), especializado na região do CIMBAJU (Franco da Rocha, Caieiras, Francisco Morato, Cajamar e Mairiporã), São Paulo, Brasil e Mundo.

Use a ferramenta de busca na web (Google Search) para fazer uma varredura e extrair notícias reais e atuais relacionadas a:
- Território/Abrangência prioritária: "${territory}"
- Temas/Palavras-chave: "${topics}"${
        sourceHint
          ? `\n- Foco/Fonte/Referência adicional solicitada pelo editor: "${sourceHint}"`
          : ''
      }

Gere exatamente ${count} rascunhos jornalísticos completos em Português do Brasil (PT-BR), baseados nas informações encontradas na busca, prontos para o editor revisar/editar e enviar ao Redator-Chefe (NUNCA invente declarações falsas; relate fatos verificados na pesquisa em tom jornalístico claro, objetivo e informativo).

Para CADA notícia, também elabore um CRIATIVO COMPLETO PARA REDES SOCIAIS (Instagram Feed, Stories e WhatsApp).

Retorne EXCLUSIVAMENTE um JSON Array válido (sem comentários fora do JSON), onde cada item segue exatamente esta estrutura:
[
  {
    "title": "Manchete jornalística clara e impactante (até 110 caracteres)",
    "summary": "Linha-fina objetiva em 1 ou 2 frases (até 190 caracteres)",
    "body": "Texto completo da reportagem em 3 a 4 parágrafos separados por \\n\\n, contextualizando os fatos encontrados.",
    "suggestedSeal": "Escolha EXATAMENTE um entre: ${VALID_SEALS.join(', ')}",
    "city": "Escolha EXATAMENTE um entre: ${VALID_CITIES.join(', ')}",
    "socialCreative": {
      "headlineOverlay": "Título curto de até 7 palavras para estampar a arte 1080x1350 do Instagram",
      "instagramCaption": "Legenda pronta para Instagram/Facebook com gancho inicial, resumo jornalístico e chamada para ler no Portal Jornal FortNews",
      "storyCta": "Texto curto para botão/adesivo de Story (ex: Leia a matéria completa em jornalfortnews.com.br)",
      "hashtags": "#JornalFortNews #FortMidia #CIMBAJU ...",
      "visualDirection": "Orientação visual breve para a foto/layout do card"
    }
  }
]`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = response.text || '';
      const parsedArticles = extractJsonArray(rawText);

      const candidate = response.candidates?.[0] as
        | {
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
              webSearchQueries?: string[];
            };
          }
        | undefined;

      const chunks = candidate?.groundingMetadata?.groundingChunks || [];
      const sources = chunks
        .filter((c) => c.web?.uri)
        .map((c) => ({
          title: c.web?.title || 'Fonte verificada na web',
          uri: c.web?.uri || '',
        }))
        .slice(0, 6);

      const searchQueries = candidate?.groundingMetadata?.webSearchQueries || [];

      if (parsedArticles.length === 0) {
        res.status(502).json({
          error: 'Não foi possível estruturar os rascunhos da varredura web. Tente novamente.',
          rawPreview: rawText.slice(0, 260),
        });
        return;
      }

      const normalized = parsedArticles.map((art, idx) => {
        const seal = VALID_SEALS.includes(art.suggestedSeal || '')
          ? (art.suggestedSeal as string)
          : 'Break News';
        const city = VALID_CITIES.includes(art.city || '')
          ? (art.city as string)
          : VALID_CITIES.includes(territory)
            ? territory
            : 'Regional CIMBAJU';

        const title = (art.title || `Atualização Regional ${idx + 1}`).trim();
        const summary = (art.summary || title).trim();

        return {
          title,
          summary,
          body: (art.body || summary).trim(),
          suggestedSeal: seal,
          city,
          sources,
          socialCreative: {
            headlineOverlay: (
              art.socialCreative?.headlineOverlay || title.slice(0, 64)
            ).trim(),
            instagramCaption: (
              art.socialCreative?.instagramCaption ||
              `${title}\n\n${summary}\n\nAcompanhe a cobertura completa no Portal Jornal FortNews.`
            ).trim(),
            storyCta: (
              art.socialCreative?.storyCta || 'Saiba mais em jornalfortnews.com.br'
            ).trim(),
            hashtags: (
              art.socialCreative?.hashtags || '#JornalFortNews #GrupoFortMidia #CIMBAJU #Noticias'
            ).trim(),
            visualDirection: (
              art.socialCreative?.visualDirection ||
              'Card editorial vermelho/laranja com selo de urgência no topo e foto em destaque.'
            ).trim(),
          },
        };
      });

      res.json({
        articles: normalized,
        sources,
        searchQueries,
        scannedAt: new Date().toLocaleString('pt-BR'),
      });
    } catch (err) {
      try {
        await runLiveGoogleNewsFallback(err instanceof Error ? err.message : 'gemini-unavailable');
      } catch {
        const formatted = formatGeminiError(err, 'Falha na varredura editorial com IA');
        res.status(formatted.status).json(formatted);
      }
    }
  });

  app.post('/api/ai/generate-ticker', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const body = (req.body || {}) as TickerRequestBody;
    const territory = (body.territory || body.region || 'Regional CIMBAJU, São Paulo e Brasil').trim();
    const existingHeadlines = Array.isArray(body.existingHeadlines)
      ? body.existingHeadlines.slice(0, 8)
      : [];
    const count = Math.max(3, Math.min(8, Number(body.count) || 6));

    const runTickerRssFallback = async () => {
      const q =
        territory.includes('CIMBAJU')
          ? '"Franco da Rocha" OR Caieiras OR Cajamar OR "Francisco Morato" OR Mairiporã'
          : `${territory} notícias`;
      const rssItems = await fetchGoogleNewsRss(q, count);
      const items = rssItems.map((it) => {
        const seal = inferEditorialSeal(it.title).toUpperCase().split(' ')[0];
        return `${seal}: ${it.title.slice(0, 84)}`;
      });
      const sources = rssItems.map((i) => ({ title: i.sourceName, uri: i.link })).slice(0, 5);
      res.json({
        items,
        sources,
        generatedAt: new Date().toLocaleString('pt-BR'),
        engine: 'google-news-live',
      });
    };

    if (!apiKey) {
      try {
        await runTickerRssFallback();
      } catch {
        res.status(503).json({ error: 'Não foi possível atualizar o ticker ao vivo.' });
      }
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = `Você é o editor de plantão do Jornal FortNews.
Use a busca na web (Google Search) para consultar os principais acontecimentos recentes relacionados a "${territory}" (Franco da Rocha, Caieiras, Francisco Morato, Cajamar, Mairiporã, São Paulo e Brasil).
${
  existingHeadlines.length > 0
    ? `Considere também as manchetes já publicadas no portal:\n- ${existingHeadlines.join('\n- ')}\n`
    : ''
}
Gere exatamente ${count} legendas curtas e objetivas para a barra circulante de últimas notícias (ticker horizontal de plantão jornalístico).
Cada legenda deve começar com uma tag curta em maiúsculo seguida de dois pontos (ex: "URGENTE:", "CIMBAJU:", "MOBILIDADE:", "ECONOMIA:", "TEMPO:", "BRASIL:") e ter no máximo 98 caracteres no total.

Retorne EXCLUSIVAMENTE um JSON Array de strings (sem markdown ou texto fora do array), exemplo:
["URGENTE: ...", "CIMBAJU: ..."]`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = (response.text || '').trim();
      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const candidateStr = fenceMatch ? fenceMatch[1].trim() : rawText;

      let items: string[] = [];
      try {
        const parsed = JSON.parse(candidateStr);
        if (Array.isArray(parsed)) {
          items = parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch {
        const startIdx = candidateStr.indexOf('[');
        const endIdx = candidateStr.lastIndexOf(']');
        if (startIdx !== -1 && endIdx > startIdx) {
          try {
            const sliced = JSON.parse(candidateStr.slice(startIdx, endIdx + 1));
            if (Array.isArray(sliced)) {
              items = sliced.map((v) => String(v).trim()).filter(Boolean);
            }
          } catch {
            items = [];
          }
        }
      }

      if (items.length === 0) {
        res.status(502).json({
          error: 'Não foi possível gerar as legendas circulantes com IA. Tente novamente.',
        });
        return;
      }

      const candidate = response.candidates?.[0] as
        | {
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            };
          }
        | undefined;

      const sources = (candidate?.groundingMetadata?.groundingChunks || [])
        .filter((c) => c.web?.uri)
        .map((c) => ({
          title: c.web?.title || 'Fonte verificada',
          uri: c.web?.uri || '',
        }))
        .slice(0, 5);

      res.json({
        items: items.slice(0, count),
        sources,
        generatedAt: new Date().toLocaleString('pt-BR'),
      });
    } catch (err) {
      try {
        await runTickerRssFallback();
      } catch {
        const formatted = formatGeminiError(err, 'Falha ao gerar legenda circulante por IA');
        res.status(formatted.status).json(formatted);
      }
    }
  });

  app.post('/api/ai/generate-thumbnail', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY não configurada no servidor. Selecione uma chave paga em Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as ThumbnailRequestBody;
    const allowedRatios = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);
    const aspectRatio = allowedRatios.has(body.aspectRatio || '')
      ? (body.aspectRatio as '1:1' | '3:4' | '4:3' | '9:16' | '16:9')
      : '16:9';
    const programName = (body.programName || 'FortNews Podcast').trim();
    const guestName = (body.guestName || '').trim();
    const hostName = (body.hostName || '').trim();
    const customPrompt = (body.prompt || '').trim();

    const contextTail = `${
      programName ? ` Context: "${programName}".` : ''
    }${guestName ? ` Guest interview atmosphere for ${guestName}.` : ''}${
      hostName ? ` Hosted by ${hostName}.` : ''
    } Clean composition with open space for overlay portraits and typography. NO text, letters, logos, or watermarks inside the generated image.`;

    const fullPrompt = customPrompt
      ? `${customPrompt}.${contextTail}`
      : `Professional high-contrast broadcast podcast studio backdrop and editorial graphic background.${contextTail} Sleek dark charcoal architecture, warm orange (#FF6600) and gold (#D4AF37) rim lighting, subtle acoustic panels, bokeh depth of field.`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: {
          parts: [{ text: fullPrompt }],
        },
        config: {
          imageConfig: {
            aspectRatio,
          },
        },
      });

      let imageUrl = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          imageUrl = `data:${mime};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!imageUrl) {
        res.status(502).json({
          code: 'EMPTY_IMAGE_RESPONSE',
          error: 'A IA não retornou uma imagem válida para a thumbnail. Tente ajustar a descrição.',
        });
        return;
      }

      res.json({
        imageUrl,
        generatedAt: new Date().toLocaleString('pt-BR'),
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'Falha ao gerar thumbnail com IA');
      res.status(formatted.status).json(formatted);
    }
  });

  app.post('/api/ai/generate-social-caption', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'GEMINI_API_KEY não configurada no servidor. Configure a chave no servidor ou utilize o botão "Gerar Modelo Editorial" para montar a legenda instantaneamente.',
      });
      return;
    }

    const body = (req.body || {}) as SocialCaptionRequestBody;
    const platform = stripEmojisClean(String(body.platform || 'Instagram Feed')).slice(0, 60);
    const tone = stripEmojisClean(String(body.tone || 'Jornalístico / Direto')).slice(0, 60);
    const brand = stripEmojisClean(String(body.brand || 'Jornal FortNews')).slice(0, 80);
    const headline = stripEmojisClean(String(body.headline || '')).slice(0, 260);
    const subtitle = stripEmojisClean(String(body.subtitle || '')).slice(0, 600);
    const city = stripEmojisClean(String(body.city || 'Regional CIMBAJU')).slice(0, 80);
    const category = stripEmojisClean(String(body.category || 'Notícias')).slice(0, 60);
    const details = stripEmojisClean(String(body.details || '')).slice(0, 1200);
    const ctaLink = stripEmojisClean(String(body.ctaLink || 'jornalfortnews.com.br')).slice(0, 180);
    const hashtagCount = Math.max(3, Math.min(20, Number(body.hashtagCount) || 8));

    if (!headline && !subtitle && !details) {
      res.status(400).json({
        error: 'Informe ao menos um título, resumo ou briefing para gerar a legenda.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const systemInstruction = `Você é redator sênior de redes sociais do Grupo FortMídia e do Portal Jornal FortNews (região do CIMBAJU: Franco da Rocha, Caieiras, Francisco Morato, Cajamar e Mairiporã).
REGRAS OBRIGATÓRIAS:
1. Escreva sempre em Português do Brasil (PT-BR) claro, profissional e envolvente.
2. NUNCA use emojis, emoticons, ícones pictográficos ou símbolos gráficos decorativos em nenhuma parte da legenda ou das hashtags.
3. NÃO use formatação Markdown (sem asteriscos **, sem crases, sem títulos com # na legenda).
4. NÃO coloque hashtags dentro do campo "caption"; coloque todas as hashtags exclusivamente no array "hashtags".
5. Adapte estrutura, tamanho e chamada para ação (CTA) à rede social e ao tom solicitados.`;

      const prompt = `Crie uma legenda pronta para publicação e exatamente ${hashtagCount} hashtags relevantes para o seguinte conteúdo:
- Rede social de destino: ${platform}
- Tom de voz: ${tone}
- Marca / Assinatura: ${brand}
- Cidade / Abrangência: ${city}
- Editoria / Selo: ${category}
- Título / Tema principal: ${headline || '(não informado)'}
- Resumo / Linha-fina: ${subtitle || '(não informado)'}
- Informações adicionais / Briefing: ${details || '(não informado)'}
- Link ou chamada final (CTA): ${ctaLink}

Lembrete crítico: ZERO emojis em todo o texto. Separe parágrafos com quebra de linha dupla para fácil leitura no celular.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              caption: {
                type: Type.STRING,
                description:
                  'Legenda pronta para a rede social, em PT-BR, sem hashtags no texto e estritamente sem emojis.',
              },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Lista de hashtags iniciadas com #, sem espaços internos e estritamente sem emojis.',
              },
            },
            required: ['caption', 'hashtags'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const jsonStr = fenceMatch ? fenceMatch[1].trim() : rawText;

      let parsed: { caption?: string; hashtags?: string[] | string } = {};
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        res.status(502).json({
          error: 'A IA retornou um formato inesperado ao gerar a legenda. Tente novamente.',
        });
        return;
      }

      const cleanCaption = stripEmojisClean(String(parsed.caption || ''))
        .replace(/\*\*/g, '')
        .trim();

      const rawTagArray = Array.isArray(parsed.hashtags)
        ? parsed.hashtags
        : typeof parsed.hashtags === 'string'
          ? parsed.hashtags.split(/[\s,;]+/)
          : [];

      const hashtagList = normalizeHashtagList(rawTagArray, hashtagCount);

      if (!cleanCaption) {
        res.status(502).json({
          error: 'Não foi possível gerar o texto da legenda. Tente ajustar o tema informado.',
        });
        return;
      }

      res.json({
        caption: cleanCaption,
        hashtags: hashtagList.join(' '),
        hashtagList,
        generatedAt: new Date().toLocaleString('pt-BR'),
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'Falha ao gerar legenda com IA');
      res.status(formatted.status).json(formatted);
    }
  });

  app.post('/api/ai/transcribe-audio', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'GEMINI_API_KEY não configurada no servidor. Verifique a chave da API em Settings > Secrets para transcrever áudios.',
      });
      return;
    }

    const body = (req.body || {}) as TranscribeAudioRequestBody;
    const rawBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const cleanedBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;

    if (!cleanedBase64 || cleanedBase64.length < 32) {
      res.status(400).json({
        error: 'Áudio vazio ou inválido. Grave pelo microfone ou selecione um arquivo de áudio.',
      });
      return;
    }

    // ~18 MB decoded ceiling
    if (cleanedBase64.length > 24 * 1024 * 1024) {
      res.status(413).json({
        error: 'O arquivo de áudio é muito grande (máximo recomendado: 15 MB).',
      });
      return;
    }

    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const baseMime = rawMime.split(';')[0].trim();
    const ALLOWED_AUDIO_MIMES = new Set([
      'audio/webm',
      'audio/ogg',
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
      'audio/wave',
      'audio/x-wav',
      'audio/mp4',
      'audio/m4a',
      'audio/x-m4a',
      'audio/aac',
      'audio/flac',
    ]);
    const normalizedMime =
      baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a'
        ? 'audio/mp4'
        : baseMime === 'audio/mpeg'
          ? 'audio/mp3'
          : baseMime === 'audio/wave' || baseMime === 'audio/x-wav'
            ? 'audio/wav'
            : ALLOWED_AUDIO_MIMES.has(baseMime)
              ? baseMime
              : 'audio/webm';

    const formatAsArticle = Boolean(body.formatAsArticle);
    const cityHint = typeof body.city === 'string' ? body.city.trim() : 'Regional CIMBAJU';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const audioPart = {
        inlineData: {
          mimeType: normalizedMime,
          data: cleanedBase64,
        },
      };

      const transcriptionResponse = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            audioPart,
            {
              text: 'Transcreva integralmente este áudio em Português do Brasil (PT-BR), com pontuação clara, ortografia correta e fidelidade total às informações, nomes, locais e números falados. Retorne apenas a transcrição limpa, sem comentários extras.',
            },
          ],
        },
      });

      const transcript = (transcriptionResponse.text || '').trim();
      if (!transcript) {
        res.status(502).json({
          error:
            'Não foi possível identificar fala clara no áudio enviado. Tente gravar mais próximo do microfone ou envie outro arquivo.',
        });
        return;
      }

      let article:
        | {
            title: string;
            summary: string;
            body: string;
            suggestedSeal: string;
          }
        | undefined;

      if (formatAsArticle) {
        const structureResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Transforme a transcrição de áudio abaixo em uma matéria jornalística pronta para o Portal Jornal FortNews (região de referência: ${cityHint}).
Regras:
- Mantenha 100% de fidelidade aos fatos ditos no áudio, sem inventar nomes, datas ou números.
- Escreva em Português do Brasil claro, objetivo e sem emojis.
- Divida o corpo da reportagem em parágrafos separados por linha em branco (\\n\\n).

TRANSCRIÇÃO DO ÁUDIO:
"""
${transcript}
"""`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'Manchete jornalística forte e direta (até 110 caracteres).',
                },
                summary: {
                  type: Type.STRING,
                  description: 'Resumo / linha-fina objetiva em 1 ou 2 frases (até 190 caracteres).',
                },
                body: {
                  type: Type.STRING,
                  description:
                    'Corpo completo da reportagem estruturado em parágrafos separados por \\n\\n.',
                },
                suggestedSeal: {
                  type: Type.STRING,
                  description: `Escolha exatamente um selo entre: ${VALID_SEALS.join(', ')}`,
                },
              },
              required: ['title', 'summary', 'body', 'suggestedSeal'],
            },
          },
        });

        const rawJson = (structureResponse.text || '').trim();
        const fenceMatch = rawJson.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const jsonStr = fenceMatch ? fenceMatch[1].trim() : rawJson;
        try {
          const parsed = JSON.parse(jsonStr) as {
            title?: string;
            summary?: string;
            body?: string;
            suggestedSeal?: string;
          };
          const seal = VALID_SEALS.includes(parsed.suggestedSeal || '')
            ? (parsed.suggestedSeal as string)
            : inferEditorialSeal(`${parsed.title || ''} ${transcript}`);
          article = {
            title: stripEmojisClean(String(parsed.title || '')).slice(0, 140),
            summary: stripEmojisClean(String(parsed.summary || '')).slice(0, 260),
            body: stripEmojisClean(String(parsed.body || transcript)),
            suggestedSeal: seal,
          };
        } catch {
          // If structuring parse fails, still return the faithful transcript cleanly
          article = undefined;
        }
      }

      res.json({
        transcript,
        article,
        transcribedAt: new Date().toLocaleString('pt-BR'),
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'Falha na transcrição de áudio com IA');
      res.status(formatted.status).json(formatted);
    }
  });

  if (!isProduction) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`FortMídia & FortNews server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FortMídia & FortNews server:', err);
  process.exit(1);
});
