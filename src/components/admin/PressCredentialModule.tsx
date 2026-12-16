import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Camera,
  Check,
  Copy,
  Download,
  FileCheck2,
  IdCard,
  Lock,
  Newspaper,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import {
  PressCredentialBrandMode,
  PressCredentialPdfData,
  PressCredentialTheme,
  downloadPressCredentialPdf,
  generatePressCredentialPdfFile,
} from '../../utils/pdfGenerator';
import {
  FortMidiaLogo,
  FortNewsLogo,
  OFFICIAL_FORTMIDIA_LOGO_URL,
  OFFICIAL_FORTNEWS_LOGO_URL,
} from '../FortMidiaLogo';
import { FloatingPreviewDock } from '../ui/FloatingPreviewDock';
import { ImageUploadDropzone } from '../ui/ImageUploadDropzone';
import { compressStudioImageFile } from './StudioSpaceReservationPanel';

interface PressCredentialModuleProps {
  isSuperAdmin: boolean;
}

const STORAGE_KEY = 'fortnews_superadmin_press_credential_v1';

type PresetMode = 'geral_eventos' | 'evento_especifico' | 'coletiva_imprensa';

function formatTodayLongPt(): string {
  return new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function generateProtocol(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `CRED-FN-${yyyy}${mm}${dd}`;
}

function buildDefaultDeclarationBody(
  preset: PresetMode,
  name: string,
  rg: string,
  role: string,
  portalName: string,
  groupName: string,
  cnpj: string,
  eventName?: string
): string {
  const cleanName = name.trim() || 'Emerson Carneiro dos Santos';
  const cleanRg = rg.trim() || '30.534.964-8';
  const cleanRole = role.trim() || 'Jornalista e Chefe de Redação';
  const cleanPortal = portalName.trim() || 'Portal FortNews de Notícias';
  const cleanGroup = groupName.trim() || 'Grupo FortNews / Grupo FortMídia';
  const cleanCnpj = cnpj.trim() || '66.550.817/0001-41';

  if (preset === 'evento_especifico') {
    const ev = eventName?.trim()
      ? `no evento "${eventName.trim()}"`
      : 'no referido evento';
    return [
      `Declaramos, para os devidos fins de credenciamento de imprensa e acesso profissional ${ev}, que o Sr. ${cleanName}, portador da Cédula de Identidade RG nº ${cleanRg}, atua oficialmente como ${cleanRole} do ${cleanPortal} (${cleanGroup}, CNPJ ${cleanCnpj}).`,
      `No exercício de suas atribuições editoriais, o profissional acima identificado representa oficialmente o veículo, estando plenamente autorizado a realizar cobertura jornalística, entrevistas, registros fotográficos, captação audiovisual e transmissões ao vivo em áreas destinadas à imprensa.`,
      `Solicitamos às assessorias de comunicação, coordenações e equipes de recepção o apoio necessário ao desempenho de sua atividade jornalística. Por ser expressão da verdade, firmamos a presente Declaração Oficial.`,
    ].join('\n\n');
  }

  if (preset === 'coletiva_imprensa') {
    return [
      `Declaramos, para os devidos fins junto às assessorias de imprensa, órgãos públicos, entidades de classe e organizações privadas, que o Sr. ${cleanName}, portador do RG nº ${cleanRg}, exerce o cargo de ${cleanRole} do ${cleanPortal}, integrante do ${cleanGroup} (CNPJ ${cleanCnpj}).`,
      `O titular desta declaração responde pela linha editorial, apuração jornalística e direção de redação do portal, encontrando-se formalmente credenciado para participar de coletivas de imprensa, solenidades oficiais, entrevistas exclusivas e coberturas multiplataforma (portal, redes sociais e estúdio podcast).`,
      `Esta declaração tem fé institucional e pode ser confirmada diretamente pelos canais oficiais da redação e diretoria abaixo discriminados.`,
    ].join('\n\n');
  }

  return [
    `Declaramos, para os devidos fins de apresentação em eventos, credenciamento de imprensa e identificação funcional, que o Sr. ${cleanName}, portador da Cédula de Identidade RG nº ${cleanRg}, é ${cleanRole} do ${cleanPortal} e do ${cleanGroup} (CNPJ ${cleanCnpj}).`,
    `No exercício pleno de suas funções editoriais, o referido profissional está oficialmente autorizado a representar o Portal FortNews de Notícias e o Grupo FortNews em eventos públicos, corporativos, culturais, institucionais e esportivos, bem como realizar entrevistas, captação fotográfica, gravação audiovisual e transmissões ao vivo.`,
    `Por ser expressão da verdade e para que produza todos os efeitos necessários junto às assessorias de comunicação e coordenações de eventos, firmamos a presente Declaração Oficial.`,
  ].join('\n\n');
}

function computePreviewAuthCode(protocol: string, rg: string): string {
  const seed = `${protocol}|${rg}|FORTNEWS-PRESS-2026`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `FN-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

export const PressCredentialModule: React.FC<PressCredentialModuleProps> = ({ isSuperAdmin }) => {
  const { siteSettings, newsPortalSettings, teamMembers, activeAdminUserId } = useFortMidia();

  const activeOperator = useMemo(
    () => teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0],
    [teamMembers, activeAdminUserId]
  );

  // Strict double verification of Super Admin privilege
  const verifiedSuperAdmin =
    isSuperAdmin &&
    (!activeOperator ||
      activeOperator.role === 'Super Admin / Diretoria' ||
      activeOperator.hierarchyLevel === 1);

  const loadSavedDraft = (): Partial<PressCredentialPdfData> => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      return JSON.parse(raw) as Partial<PressCredentialPdfData>;
    } catch {
      return {};
    }
  };

  const saved = useMemo(() => loadSavedDraft(), []);

  const [presetMode, setPresetMode] = useState<PresetMode>('geral_eventos');
  const [previewTab, setPreviewTab] = useState<'declaracao' | 'cracha'>('declaracao');

  const [protocolCode, setProtocolCode] = useState(() => generateProtocol());
  const [issueCityDate, setIssueCityDate] = useState(
    () => `Franco da Rocha - SP, ${formatTodayLongPt()}`
  );
  const [brandMode, setBrandMode] = useState<PressCredentialBrandMode>(
    saved.brandMode || 'ambos'
  );
  const [theme, setTheme] = useState<PressCredentialTheme>(saved.theme || 'executivo');
  const [documentTitle, setDocumentTitle] = useState(
    saved.documentTitle || 'DECLARAÇÃO OFICIAL DE CREDENCIAMENTO DE IMPRENSA'
  );
  const [documentSubtitle, setDocumentSubtitle] = useState(
    saved.documentSubtitle ||
      'Identificação Funcional para Cobertura Jornalística em Eventos, Solenidades e Coletivas'
  );

  const [journalistName, setJournalistName] = useState(
    saved.journalistName || 'Emerson Carneiro dos Santos'
  );
  const [journalistRg, setJournalistRg] = useState(saved.journalistRg || '30.534.964-8');
  const [journalistCpf, setJournalistCpf] = useState(saved.journalistCpf || '');
  const [journalistMtb, setJournalistMtb] = useState(saved.journalistMtb || '');
  const [journalistRole, setJournalistRole] = useState(
    saved.journalistRole || 'Jornalista · Chefe de Redação'
  );
  const [portalName, setPortalName] = useState(
    saved.portalName || 'Portal FortNews de Notícias'
  );
  const [groupName, setGroupName] = useState(
    saved.groupName || 'Grupo FortNews / Grupo FortMídia'
  );
  const [companyCnpj, setCompanyCnpj] = useState(saved.companyCnpj || '66.550.817/0001-41');
  const [photoDataUrl, setPhotoDataUrl] = useState(saved.photoDataUrl || '');

  const [recipientHeading, setRecipientHeading] = useState(
    saved.recipientHeading || 'A QUEM POSSA INTERESSAR,'
  );
  const [eventName, setEventName] = useState('');
  const [eventOrganizer, setEventOrganizer] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [validityLabel, setValidityLabel] = useState(
    saved.validityLabel || 'Válida em Território Nacional (Vínculo Ativo)'
  );

  const [declarationBody, setDeclarationBody] = useState(
    saved.declarationBody ||
      buildDefaultDeclarationBody(
        'geral_eventos',
        saved.journalistName || 'Emerson Carneiro dos Santos',
        saved.journalistRg || '30.534.964-8',
        saved.journalistRole || 'Jornalista e Chefe de Redação',
        saved.portalName || 'Portal FortNews de Notícias',
        saved.groupName || 'Grupo FortNews / Grupo FortMídia',
        saved.companyCnpj || '66.550.817/0001-41'
      )
  );

  const [signerName, setSignerName] = useState(
    saved.signerName || 'Emerson Carneiro dos Santos'
  );
  const [signerRole, setSignerRole] = useState(
    saved.signerRole || 'Diretoria Executiva & Chefe de Redação · Grupo FortNews'
  );
  const [contactPhone, setContactPhone] = useState(saved.contactPhone || '(11) 95779-2424');
  const [contactEmail, setContactEmail] = useState(
    saved.contactEmail || 'diretoria@fortmidia.com.br'
  );
  const [portalUrl, setPortalUrl] = useState(
    saved.portalUrl || newsPortalSettings.domain || 'jornalfortnews.com.br'
  );
  const [includePressBadgePage, setIncludePressBadgePage] = useState(
    saved.includePressBadgePage ?? true
  );

  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 4000);
  };

  // Persist Super Admin defaults locally (photo, RG, custom text, theme)
  useEffect(() => {
    if (!verifiedSuperAdmin || typeof window === 'undefined') return;
    try {
      const payload: Partial<PressCredentialPdfData> = {
        brandMode,
        theme,
        documentTitle,
        documentSubtitle,
        journalistName,
        journalistRg,
        journalistCpf,
        journalistMtb,
        journalistRole,
        portalName,
        groupName,
        companyCnpj,
        photoDataUrl,
        recipientHeading,
        validityLabel,
        declarationBody,
        signerName,
        signerRole,
        contactPhone,
        contactEmail,
        portalUrl,
        includePressBadgePage,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
  }, [
    verifiedSuperAdmin,
    brandMode,
    theme,
    documentTitle,
    documentSubtitle,
    journalistName,
    journalistRg,
    journalistCpf,
    journalistMtb,
    journalistRole,
    portalName,
    groupName,
    companyCnpj,
    photoDataUrl,
    recipientHeading,
    validityLabel,
    declarationBody,
    signerName,
    signerRole,
    contactPhone,
    contactEmail,
    portalUrl,
    includePressBadgePage,
  ]);

  const pdfPayload: PressCredentialPdfData = useMemo(
    () => ({
      protocolCode,
      issueCityDate,
      brandMode,
      theme,
      documentTitle,
      documentSubtitle,
      journalistName,
      journalistRg,
      journalistCpf,
      journalistMtb,
      journalistRole,
      portalName,
      groupName,
      companyCnpj,
      photoDataUrl,
      recipientHeading,
      eventName,
      eventOrganizer,
      eventLocation,
      eventDate,
      validityLabel,
      declarationBody,
      signerName,
      signerRole,
      contactPhone,
      contactEmail,
      portalUrl,
      includePressBadgePage,
    }),
    [
      protocolCode,
      issueCityDate,
      brandMode,
      theme,
      documentTitle,
      documentSubtitle,
      journalistName,
      journalistRg,
      journalistCpf,
      journalistMtb,
      journalistRole,
      portalName,
      groupName,
      companyCnpj,
      photoDataUrl,
      recipientHeading,
      eventName,
      eventOrganizer,
      eventLocation,
      eventDate,
      validityLabel,
      declarationBody,
      signerName,
      signerRole,
      contactPhone,
      contactEmail,
      portalUrl,
      includePressBadgePage,
    ]
  );

  const authCode = useMemo(
    () => computePreviewAuthCode(protocolCode, journalistRg),
    [protocolCode, journalistRg]
  );

  if (!verifiedSuperAdmin) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-[#111114] p-8 text-center max-w-xl mx-auto my-8 space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-500/40 bg-red-500/15 text-red-400">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-display text-lg font-bold text-white">
          Acesso Exclusivo do Super Admin
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          A emissão da Declaração Oficial e Credencial de Imprensa do Chefe de Redação é restrita
          exclusivamente ao perfil Super Admin / Diretoria.
        </p>
      </div>
    );
  }

  const applyPreset = (mode: PresetMode) => {
    setPresetMode(mode);
    if (mode === 'geral_eventos') {
      setDocumentTitle('DECLARAÇÃO OFICIAL DE CREDENCIAMENTO DE IMPRENSA');
      setDocumentSubtitle(
        'Identificação Funcional para Cobertura Jornalística em Eventos, Solenidades e Coletivas'
      );
      setRecipientHeading('A QUEM POSSA INTERESSAR,');
    } else if (mode === 'evento_especifico') {
      setDocumentTitle('CREDENCIAMENTO OFICIAL DE IMPRENSA · EVENTO');
      setDocumentSubtitle(
        'Apresentação Oficial do Chefe de Redação para Cobertura Jornalística Credenciada'
      );
      setRecipientHeading(
        eventOrganizer.trim()
          ? `À ASSESSORIA DE IMPRENSA — ${eventOrganizer.trim().toUpperCase()},`
          : 'À COORDENAÇÃO E ASSESSORIA DE IMPRENSA DO EVENTO,'
      );
    } else {
      setDocumentTitle('DECLARAÇÃO FUNCIONAL · CHEFE DE REDAÇÃO');
      setDocumentSubtitle(
        'Comprovação de Vínculo Editorial para Coletivas, Entrevistas e Eventos Oficiais'
      );
      setRecipientHeading('ÀS ASSESSORIAS DE COMUNICAÇÃO E AUTORIDADES,');
    }

    setDeclarationBody(
      buildDefaultDeclarationBody(
        mode,
        journalistName,
        journalistRg,
        journalistRole,
        portalName,
        groupName,
        companyCnpj,
        eventName
      )
    );
    flashNotice('Modelo de declaração atualizado.');
  };

  const handleRestoreOfficialDefaults = () => {
    setProtocolCode(generateProtocol());
    setIssueCityDate(`Franco da Rocha - SP, ${formatTodayLongPt()}`);
    setBrandMode('ambos');
    setTheme('executivo');
    setDocumentTitle('DECLARAÇÃO OFICIAL DE CREDENCIAMENTO DE IMPRENSA');
    setDocumentSubtitle(
      'Identificação Funcional para Cobertura Jornalística em Eventos, Solenidades e Coletivas'
    );
    setJournalistName('Emerson Carneiro dos Santos');
    setJournalistRg('30.534.964-8');
    setJournalistCpf('');
    setJournalistMtb('');
    setJournalistRole('Jornalista · Chefe de Redação');
    setPortalName('Portal FortNews de Notícias');
    setGroupName('Grupo FortNews / Grupo FortMídia');
    setCompanyCnpj('66.550.817/0001-41');
    setRecipientHeading('A QUEM POSSA INTERESSAR,');
    setEventName('');
    setEventOrganizer('');
    setEventLocation('');
    setEventDate('');
    setValidityLabel('Válida em Território Nacional (Vínculo Ativo)');
    setDeclarationBody(
      buildDefaultDeclarationBody(
        'geral_eventos',
        'Emerson Carneiro dos Santos',
        '30.534.964-8',
        'Jornalista e Chefe de Redação',
        'Portal FortNews de Notícias',
        'Grupo FortNews / Grupo FortMídia',
        '66.550.817/0001-41'
      )
    );
    setSignerName('Emerson Carneiro dos Santos');
    setSignerRole('Diretoria Executiva & Chefe de Redação · Grupo FortNews');
    setContactPhone('(11) 95779-2424');
    setContactEmail('diretoria@fortmidia.com.br');
    setPortalUrl(newsPortalSettings.domain || 'jornalfortnews.com.br');
    setIncludePressBadgePage(true);
    setPresetMode('geral_eventos');
    flashNotice('Dados oficiais de Emerson Carneiro dos Santos restaurados.');
  };

  const handleDownloadPdf = async (forceWithBadge?: boolean) => {
    setExporting(true);
    try {
      const payload =
        forceWithBadge === undefined
          ? pdfPayload
          : { ...pdfPayload, includePressBadgePage: forceWithBadge };
      const fileName = await downloadPressCredentialPdf(payload, siteSettings);
      flashNotice(`PDF gerado com sucesso: ${fileName}`);
    } catch {
      flashNotice('Não foi possível gerar o PDF agora. Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const handleSharePdf = async () => {
    setExporting(true);
    try {
      const { file, fileName } = await generatePressCredentialPdfFile(pdfPayload, siteSettings);
      const shareText = `Credencial Oficial de Imprensa — ${journalistName} (RG ${journalistRg}), ${journalistRole} do ${portalName}.`;

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Credencial de Imprensa — ${journalistName}`,
          text: shareText,
          files: [file],
        });
        flashNotice('PDF compartilhado com sucesso.');
      } else {
        await downloadPressCredentialPdf(pdfPayload, siteSettings);
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(shareText);
        }
        flashNotice(
          `PDF salvo (${fileName}) e mensagem de apresentação copiada para envio no WhatsApp/E-mail.`
        );
      }
    } catch {
      flashNotice('Compartilhamento cancelado ou indisponível neste navegador.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyDeclarationText = async () => {
    const fullText = [
      documentTitle,
      `${portalName} · ${groupName} (CNPJ ${companyCnpj})`,
      '',
      recipientHeading,
      '',
      declarationBody,
      '',
      `${journalistName} — RG ${journalistRg}`,
      `${journalistRole}`,
      `${issueCityDate} · Protocolo ${protocolCode} · Autenticação ${authCode}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(fullText);
      flashNotice('Texto completo da declaração copiado para a área de transferência.');
    } catch {
      flashNotice('Não foi possível copiar o texto.');
    }
  };

  const paragraphs = declarationBody
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between rounded-2xl border border-[#fa6607]/30 bg-gradient-to-r from-[#141110] via-[#121215] to-[#111114] p-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#fa6607]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Exclusivo Super Admin · Credenciamento de Imprensa</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
            Declaração &amp; Credencial Oficial de Jornalista (PDF)
          </h1>
          <p className="text-xs text-zinc-400 max-w-2xl">
            Gere em 1 clique a Declaração Oficial de Chefe de Redação do{' '}
            <strong className="text-zinc-200">Portal FortNews de Notícias</strong> para apresentar
            em eventos, solenidades e assessorias de imprensa — com opção de Crachá de Imprensa
            Frente &amp; Verso pronto para impressão.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#fa6607] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#fa6607]/20 hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting
              ? 'Gerando PDF...'
              : includePressBadgePage
                ? 'Baixar PDF Completo (Declaração + Crachá)'
                : 'Baixar Declaração Oficial (PDF A4)'}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleSharePdf()}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Enviar / Compartilhar PDF
          </button>

          <button
            type="button"
            onClick={() => void handleCopyDeclarationText()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copiar Texto
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-100"
        >
          <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Main Split: Left Configuration Form + Right Floating Live Preview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left Editor Panel */}
        <div className="xl:col-span-6 space-y-5">
          {/* Quick Presets + Visual Style */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-white">
                  1. Modelo de Apresentação &amp; Padrão Visual
                </h2>
              </div>
              <button
                type="button"
                onClick={handleRestoreOfficialDefaults}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Restaurar Padrão Emerson
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'geral_eventos' as PresetMode,
                  title: 'Geral para Eventos',
                  desc: 'A quem possa interessar',
                },
                {
                  id: 'evento_especifico' as PresetMode,
                  title: 'Evento Específico',
                  desc: 'Com nome, data e local',
                },
                {
                  id: 'coletiva_imprensa' as PresetMode,
                  title: 'Coletiva & Assessoria',
                  desc: 'Órgãos e assessorias',
                },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    presetMode === p.id
                      ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                      : 'border-white/10 bg-[#0A0A0C] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-bold">{p.title}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">{p.desc}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Timbre / Logotipos no Cabeçalho
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['ambos', 'FortNews + FortMídia'],
                      ['fortnews', 'Só FortNews'],
                      ['fortmidia', 'Só FortMídia'],
                    ] as Array<[PressCredentialBrandMode, string]>
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setBrandMode(val)}
                      className={`rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                        brandMode === val
                          ? 'border-[#fa6607] bg-[#fa6607] text-white'
                          : 'border-white/10 bg-[#0A0A0C] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Estilo Editorial do PDF
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTheme('executivo')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      theme === 'executivo'
                        ? 'border-[#fa6607] bg-[#fa6607] text-white'
                        : 'border-white/10 bg-[#0A0A0C] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    Executivo (Preto &amp; Ouro)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('classico')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      theme === 'classico'
                        ? 'border-[#fa6607] bg-[#fa6607] text-white'
                        : 'border-white/10 bg-[#0A0A0C] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    Clássico (Claro &amp; Ouro)
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-400/5 px-3.5 py-2.5 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <IdCard className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-semibold text-white">
                    Incluir Página 2: Crachá de Imprensa Recortável (Frente &amp; Verso)
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Tamanho oficial de eventos (86 × 126 mm) com marcas de corte e selo IMPRENSA / PRESS.
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={includePressBadgePage}
                onChange={(e) => setIncludePressBadgePage(e.target.checked)}
                className="h-4 w-4 accent-[#fa6607]"
              />
            </label>
          </div>

          {/* Journalist Official Data */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <BadgeCheck className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-white">
                2. Dados do Jornalista &amp; Chefe de Redação
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Nome Completo do Profissional *
                </label>
                <input
                  type="text"
                  value={journalistName}
                  onChange={(e) => setJournalistName(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  RG (Documento de Identidade) *
                </label>
                <input
                  type="text"
                  value={journalistRg}
                  onChange={(e) => setJournalistRg(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Cargo / Função Oficial *
                </label>
                <input
                  type="text"
                  value={journalistRole}
                  onChange={(e) => setJournalistRole(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  MTB / Registro Profissional (opcional)
                </label>
                <input
                  type="text"
                  value={journalistMtb}
                  onChange={(e) => setJournalistMtb(e.target.value)}
                  placeholder="Ex.: MTB 00000/SP"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  CPF (opcional)
                </label>
                <input
                  type="text"
                  value={journalistCpf}
                  onChange={(e) => setJournalistCpf(e.target.value)}
                  placeholder="Opcional"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Portal / Veículo de Imprensa
                </label>
                <input
                  type="text"
                  value={portalName}
                  onChange={(e) => setPortalName(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Grupo / Holding &amp; CNPJ
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0A0A0C] px-2.5 py-2 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={companyCnpj}
                    onChange={(e) => setCompanyCnpj(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0A0A0C] px-2.5 py-2 font-mono text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Optional 3x4 Photo Upload */}
            <div className="rounded-xl border border-white/10 bg-[#0A0A0C] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <Camera className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                  <span>Foto 3×4 do Jornalista (opcional — aparece na Declaração e no Crachá)</span>
                </div>
                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl('')}
                    className="text-[11px] text-red-400 hover:underline cursor-pointer"
                  >
                    Remover foto
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-amber-400/40 bg-[#141418] flex items-center justify-center">
                  {photoDataUrl ? (
                    <img
                      src={photoDataUrl}
                      alt={journalistName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Camera className="h-5 w-5 text-zinc-600" aria-hidden="true" />
                  )}
                </div>
                <div className="flex-1">
                  <ImageUploadDropzone
                    variant="compact"
                    label="Enviar Foto 3×4 / Retrato Profissional"
                    helperText="Arraste ou clique (JPG, PNG ou WebP)"
                    previewUrl={photoDataUrl || undefined}
                    onClear={photoDataUrl ? () => setPhotoDataUrl('') : undefined}
                    onFileSelected={async (file) => {
                      if (!file.type.startsWith('image/')) return;
                      const compressed = await compressStudioImageFile(file, 640);
                      setPhotoDataUrl(compressed);
                      flashNotice('Foto 3×4 aplicada na Declaração e no Crachá de Imprensa.');
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Optional Event / Assessoria Destination */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Newspaper className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-white">
                  3. Dados do Evento (Opcional) &amp; Texto da Declaração
                </h2>
              </div>
              <span className="text-[10px] text-zinc-500">
                Deixe em branco para declaração geral
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Nome do Evento / Solenidade (opcional)
                </label>
                <input
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Ex.: Feira de Negócios / Coletiva Prefeitura"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Organização / Assessoria de Imprensa (opcional)
                </label>
                <input
                  type="text"
                  value={eventOrganizer}
                  onChange={(e) => setEventOrganizer(e.target.value)}
                  placeholder="Ex.: Secretaria de Comunicação / Produtora"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Data do Evento (opcional)
                </label>
                <input
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="Ex.: 20/05/2026"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Local do Evento (opcional)
                </label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Ex.: Centro de Convenções · São Paulo - SP"
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Saudação / Cabeçalho
                </label>
                <input
                  type="text"
                  value={recipientHeading}
                  onChange={(e) => setRecipientHeading(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Validade da Credencial
                </label>
                <input
                  type="text"
                  value={validityLabel}
                  onChange={(e) => setValidityLabel(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Texto Oficial da Declaração (separe parágrafos com linha em branco)
              </label>
              <textarea
                rows={7}
                value={declarationBody}
                onChange={(e) => setDeclarationBody(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2.5 text-xs leading-relaxed text-zinc-100 focus:border-[#fa6607] focus:outline-none resize-y"
              />
            </div>
          </div>

          {/* Signature, Protocol & Verification Contacts */}
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3.5">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <FileCheck2 className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-white">
                4. Assinatura, Protocolo &amp; Canais de Confirmação
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Cidade e Data de Emissão
                </label>
                <input
                  type="text"
                  value={issueCityDate}
                  onChange={(e) => setIssueCityDate(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Código de Protocolo
                </label>
                <input
                  type="text"
                  value={protocolCode}
                  onChange={(e) => setProtocolCode(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 font-mono text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Nome na Assinatura
                </label>
                <input
                  type="text"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Cargo / Departamento na Assinatura
                </label>
                <input
                  type="text"
                  value={signerRole}
                  onChange={(e) => setSignerRole(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Telefone / WhatsApp de Confirmação
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0C] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  E-mail Oficial &amp; Domínio do Portal
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0A0A0C] px-2.5 py-2 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={portalUrl}
                    onChange={(e) => setPortalUrl(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#0A0A0C] px-2.5 py-2 text-[11px] text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Floating Live Preview Dock */}
        <div className="xl:col-span-6">
          <FloatingPreviewDock
            title="Prévia Oficial em Alta Resolução (PDF A4 · Imprensa)"
            subtitle={`Super Admin · Protocolo ${protocolCode} · Autenticação ${authCode}`}
            defaultFloating
            defaultSize="lg"
            headerActions={
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewTab('declaracao')}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                    previewTab === 'declaracao'
                      ? 'bg-[#fa6607] text-white'
                      : 'border border-white/15 bg-white/5 text-zinc-300 hover:text-white'
                  }`}
                >
                  Pág. 1 · Declaração A4
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('cracha')}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                    previewTab === 'cracha'
                      ? 'bg-[#fa6607] text-white'
                      : 'border border-white/15 bg-white/5 text-zinc-300 hover:text-white'
                  }`}
                >
                  Pág. 2 · Crachá Imprensa
                </button>
              </div>
            }
          >
            {previewTab === 'declaracao' ? (
              /* LIVE A4 DECLARATION PREVIEW */
              <div className="relative mx-auto w-full max-w-[660px] rounded-md bg-white text-zinc-900 shadow-2xl overflow-hidden border border-zinc-300">
                {/* Top Dual Bar */}
                <div className="flex h-2 w-full">
                  <div className="w-[68%] bg-[#fa6607]" />
                  <div className="w-[32%] bg-[#D4AF37]" />
                </div>

                {/* Inner Gold + Warm Border */}
                <div className="m-3 border border-zinc-300 p-1">
                  <div className="border border-[#D4AF37]/70 px-5 py-5 sm:px-7 sm:py-6 space-y-4">
                    {/* Letterhead */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {brandMode !== 'fortmidia' && (
                          <FortNewsLogo
                            src={OFFICIAL_FORTNEWS_LOGO_URL}
                            className="h-9 sm:h-10"
                          />
                        )}
                        {brandMode === 'ambos' && (
                          <div className="h-8 w-px bg-zinc-200" aria-hidden="true" />
                        )}
                        {brandMode !== 'fortnews' && (
                          <FortMidiaLogo
                            src={OFFICIAL_FORTMIDIA_LOGO_URL}
                            className="h-9 sm:h-10"
                          />
                        )}
                      </div>

                      <div className="text-right space-y-1">
                        <div className="inline-block rounded bg-[#121216] border border-[#D4AF37] px-3 py-1 text-[10px] font-extrabold tracking-widest text-white">
                          IMPRENSA OFICIAL · PRESS
                        </div>
                        <div className="font-mono text-[10px] font-bold text-zinc-600">
                          Protocolo: {protocolCode}
                        </div>
                        <div className="text-[10px] text-zinc-500">{issueCityDate}</div>
                      </div>
                    </div>

                    {/* Hero Banner */}
                    <div
                      className={`relative rounded-md px-4 py-3.5 text-center overflow-hidden ${
                        theme === 'executivo'
                          ? 'bg-[#111115] text-white border-b-2 border-[#D4AF37]'
                          : 'bg-[#FAF8F4] text-zinc-900 border border-[#D4AF37]'
                      }`}
                    >
                      {theme === 'executivo' && (
                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#fa6607]" />
                      )}
                      <div
                        className={`text-[9px] font-bold tracking-[0.16em] uppercase ${
                          theme === 'executivo' ? 'text-[#ffa662]' : 'text-[#fa6607]'
                        }`}
                      >
                        {portalName} · {groupName}
                      </div>
                      <div className="mt-1 font-display text-sm sm:text-base font-extrabold tracking-tight uppercase">
                        {documentTitle}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] ${
                          theme === 'executivo' ? 'text-zinc-300' : 'text-zinc-600'
                        }`}
                      >
                        {documentSubtitle}
                      </div>
                    </div>

                    {/* Identification Card */}
                    <div className="relative flex flex-col sm:flex-row gap-4 rounded-md border border-zinc-200 bg-[#FAF9F6] p-3.5 pl-4 overflow-hidden">
                      <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#fa6607]" />
                      {photoDataUrl && (
                        <div className="h-24 w-20 shrink-0 overflow-hidden rounded border-2 border-[#D4AF37] bg-zinc-900 self-center sm:self-start">
                          <img
                            src={photoDataUrl}
                            alt={journalistName}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div>
                          <div className="text-[8.5px] font-bold uppercase tracking-wider text-zinc-500">
                            Identificação do Profissional Credenciado
                          </div>
                          <div className="text-sm sm:text-base font-extrabold text-zinc-950 uppercase leading-tight">
                            {journalistName || 'EMERSON CARNEIRO DOS SANTOS'}
                          </div>
                          <span className="mt-1 inline-block rounded bg-[#fa6607] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            {journalistRole || 'JORNALISTA · CHEFE DE REDAÇÃO'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1 text-[10px]">
                          <div>
                            <div className="text-[8px] font-bold uppercase text-zinc-500">
                              Documento de Identidade (RG)
                            </div>
                            <div className="font-mono font-bold text-zinc-900">
                              RG {journalistRg || '30.534.964-8'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] font-bold uppercase text-zinc-500">
                              {journalistMtb.trim()
                                ? 'Registro Profissional (MTB)'
                                : journalistCpf.trim()
                                  ? 'CPF'
                                  : 'CNPJ do Veículo'}
                            </div>
                            <div className="font-mono font-bold text-zinc-900">
                              {journalistMtb.trim() || journalistCpf.trim() || companyCnpj}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] font-bold uppercase text-zinc-500">
                              Veículo / Portal Oficial
                            </div>
                            <div className="text-zinc-800 truncate">
                              {portalName} ({portalUrl})
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] font-bold uppercase text-zinc-500">
                              Validade da Credencial
                            </div>
                            <div className="text-zinc-800 truncate">{validityLabel}</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Optional Event Box */}
                    {(eventName.trim() ||
                      eventOrganizer.trim() ||
                      eventLocation.trim() ||
                      eventDate.trim()) && (
                      <div className="rounded-md border border-[#fa6607]/60 bg-[#FFF8F3] px-3.5 py-2.5 text-[10px] space-y-0.5">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-[#fa6607]">
                          Destinação · Apresentação em Evento / Credenciamento
                        </div>
                        {eventName.trim() && (
                          <div className="text-zinc-800">
                            <strong>Evento:</strong> {eventName}
                          </div>
                        )}
                        {eventOrganizer.trim() && (
                          <div className="text-zinc-800">
                            <strong>Organização / Assessoria:</strong> {eventOrganizer}
                          </div>
                        )}
                        {(eventDate.trim() || eventLocation.trim()) && (
                          <div className="text-zinc-700">
                            {[
                              eventDate.trim() ? `Data: ${eventDate.trim()}` : '',
                              eventLocation.trim() ? `Local: ${eventLocation.trim()}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Formal Body */}
                    <div className="space-y-2.5 pt-1">
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-900">
                          {recipientHeading}
                        </div>
                        <div className="mt-1 h-0.5 w-12 bg-[#fa6607]" />
                      </div>
                      <div className="space-y-2.5 text-[11px] leading-relaxed text-zinc-800">
                        {paragraphs.map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}
                      </div>
                    </div>

                    {/* 3 Editorial Authority Pillars */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        {
                          title: 'COBERTURA & ENTREVISTAS',
                          desc: 'Pautas e entrevistas oficiais',
                          bar: 'bg-[#fa6607]',
                        },
                        {
                          title: 'IMAGEM & AUDIOVISUAL',
                          desc: 'Foto, vídeo e lives oficiais',
                          bar: 'bg-[#D4AF37]',
                        },
                        {
                          title: 'ACESSO DE IMPRENSA',
                          desc: 'Eventos e coletivas oficiais',
                          bar: 'bg-[#fa6607]',
                        },
                      ].map((chip) => (
                        <div
                          key={chip.title}
                          className="rounded border border-zinc-200 bg-zinc-50 overflow-hidden text-center"
                        >
                          <div className={`h-1 w-full ${chip.bar}`} />
                          <div className="px-1.5 py-2">
                            <div className="text-[8px] font-extrabold text-zinc-900">
                              {chip.title}
                            </div>
                            <div className="text-[8px] text-zinc-500 mt-0.5">{chip.desc}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Signature + Confirmation Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 items-end">
                      <div className="rounded border border-zinc-200 bg-zinc-50 p-2.5 text-[9.5px] space-y-0.5">
                        <div className="text-[8.5px] font-extrabold uppercase text-[#fa6607]">
                          Confirmação para Assessorias &amp; Eventos
                        </div>
                        <div className="text-zinc-700">CNPJ: {companyCnpj}</div>
                        <div className="text-zinc-700">WhatsApp / Redação: {contactPhone}</div>
                        <div className="text-zinc-700">E-mail: {contactEmail}</div>
                        <div className="text-zinc-700">
                          Portais: {portalUrl} · {siteSettings.siteDomain}
                        </div>
                        <div className="pt-0.5 font-mono text-[9px] font-bold text-zinc-600">
                          Autenticidade: {authCode}
                        </div>
                      </div>

                      <div className="relative text-center pt-5">
                        {/* Circular Press Stamp */}
                        <div className="absolute right-1 -top-1 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-[#D4AF37] bg-white/80 text-center shadow-xs">
                          <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border border-[#fa6607]/80">
                            <span className="text-[6px] font-extrabold tracking-wider text-[#fa6607]">
                              IMPRENSA
                            </span>
                            <span className="text-[7px] font-black text-zinc-900">FORTNEWS</span>
                            <span className="text-[5.5px] font-bold text-[#9c7b16]">OFICIAL</span>
                          </div>
                        </div>
                        <div className="mx-auto w-4/5 border-t border-zinc-500 pt-1.5">
                          <div className="text-[11px] font-bold text-zinc-900">{signerName}</div>
                          <div className="text-[9px] text-zinc-600">{signerRole}</div>
                          <div className="text-[8.5px] text-zinc-400 mt-0.5">{issueCityDate}</div>
                        </div>
                      </div>
                    </div>

                    {/* Footer Line */}
                    <div className="border-t border-zinc-200 pt-2 text-center text-[8.5px] text-zinc-500">
                      {portalName} · {groupName} · CNPJ {companyCnpj} · Documento Oficial de
                      Credenciamento de Imprensa
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* LIVE PRESS BADGE PREVIEW (FRONT & BACK) */
              <div className="mx-auto max-w-[660px] rounded-xl bg-zinc-100 p-5 text-zinc-900 space-y-4">
                <div className="text-center">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-zinc-900">
                    Crachá / Credencial de Imprensa Recortável (Frente &amp; Verso)
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {includePressBadgePage
                      ? 'Incluído automaticamente na Página 2 do PDF (86 × 126 mm com marcas de corte)'
                      : 'Ative "Incluir Página 2: Crachá de Imprensa" ao lado para exportar no PDF'}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 justify-items-center">
                  {/* Badge Front */}
                  <div className="w-[235px] rounded-xl border-2 border-[#D4AF37] bg-[#0E0E12] text-white shadow-xl overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="flex justify-center pt-2.5 pb-2">
                        <div className="h-2 w-10 rounded-full bg-zinc-200" />
                      </div>
                      <div className="bg-[#fa6607] border-b-2 border-[#D4AF37] py-2 text-center">
                        <div className="font-display text-lg font-black tracking-widest leading-none">
                          IMPRENSA
                        </div>
                        <div className="text-[8px] font-bold tracking-[0.2em] text-orange-100 mt-0.5">
                          PRESS · CREDENCIAL OFICIAL
                        </div>
                      </div>
                      <div className="px-4 pt-3.5">
                        <div className="rounded-lg bg-white px-3 py-2 flex items-center justify-center">
                          <FortNewsLogo
                            src={OFFICIAL_FORTNEWS_LOGO_URL}
                            className="h-7"
                          />
                        </div>
                      </div>

                      <div className="px-4 pt-3.5 flex justify-center">
                        {photoDataUrl ? (
                          <div className="h-24 w-20 overflow-hidden rounded-lg border-2 border-[#D4AF37]">
                            <img
                              src={photoDataUrl}
                              alt={journalistName}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-full rounded-lg border border-[#D4AF37]/70 bg-[#18181f] py-4 px-2 text-center space-y-1">
                            <div className="text-[10px] font-extrabold text-[#fa6607]">
                              JORNALISMO OFICIAL
                            </div>
                            <div className="text-[9px] font-bold text-[#D4AF37]">
                              ACESSO IMPRENSA / EVENTOS
                            </div>
                            <div className="text-[8.5px] text-zinc-400">{portalUrl}</div>
                          </div>
                        )}
                      </div>

                      <div className="px-3.5 pt-3.5 pb-3 text-center space-y-1.5">
                        <div className="font-display text-xs font-extrabold uppercase leading-tight">
                          {journalistName}
                        </div>
                        <div className="rounded bg-[#fa6607] px-2 py-1 text-[9px] font-bold uppercase tracking-wide">
                          {journalistRole}
                        </div>
                        <div className="font-mono text-[10px] font-bold text-zinc-200 pt-0.5">
                          RG: {journalistRg}
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#D4AF37] py-1.5 text-center text-[8px] font-black text-zinc-950 tracking-wide">
                      {portalName.toUpperCase()} · {authCode}
                    </div>
                  </div>

                  {/* Badge Back */}
                  <div className="w-[235px] rounded-xl border-2 border-[#D4AF37] bg-white text-zinc-900 shadow-xl overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="flex justify-center pt-2.5 pb-2">
                        <div className="h-2 w-10 rounded-full bg-zinc-200" />
                      </div>
                      <div className="bg-[#121216] py-2 text-center text-[9.5px] font-bold uppercase tracking-wider text-white">
                        Informações de Credenciamento
                      </div>
                      <div className="p-3.5 space-y-3">
                        <p className="text-[9px] leading-relaxed text-zinc-700">
                          Esta credencial identifica o(a) portador(a) como profissional oficial de
                          imprensa do <strong>{portalName}</strong> ({groupName}), autorizado(a) à
                          cobertura jornalística, entrevistas, foto e filmagem em eventos.
                        </p>

                        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 space-y-1 text-[8.5px]">
                          <div>
                            <span className="font-bold text-zinc-500">TITULAR:</span>{' '}
                            <strong className="text-zinc-900">{journalistName}</strong>
                          </div>
                          <div>
                            <span className="font-bold text-zinc-500">CARGO:</span>{' '}
                            <strong className="text-zinc-900">{journalistRole}</strong>
                          </div>
                          <div>
                            <span className="font-bold text-zinc-500">RG:</span>{' '}
                            <strong className="font-mono text-zinc-900">{journalistRg}</strong>
                          </div>
                          <div>
                            <span className="font-bold text-zinc-500">CNPJ:</span>{' '}
                            <strong className="font-mono text-zinc-900">{companyCnpj}</strong>
                          </div>
                          <div>
                            <span className="font-bold text-zinc-500">CONTATO:</span>{' '}
                            <strong className="text-zinc-900">{contactPhone}</strong>
                          </div>
                          <div>
                            <span className="font-bold text-zinc-500">AUTENTICAÇÃO:</span>{' '}
                            <strong className="font-mono text-zinc-900">{authCode}</strong>
                          </div>
                        </div>

                        <p className="text-center italic text-[8px] text-zinc-500">
                          Uso pessoal e intransferível. Apresente junto com documento com foto.
                        </p>
                      </div>
                    </div>

                    <div className="bg-[#fa6607] py-1.5 text-center text-[8px] font-bold text-white">
                      {contactEmail} · {contactPhone}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Quick PDF Action Footer inside Floating Preview Dock */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleDownloadPdf(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                Baixar Só Declaração (1 pág.)
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleDownloadPdf(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3.5 py-2 text-[11px] font-bold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <IdCard className="h-3.5 w-3.5" aria-hidden="true" />
                Baixar Declaração + Crachá (2 págs.)
              </button>
            </div>
          </FloatingPreviewDock>
        </div>
      </div>
    </div>
  );
};
