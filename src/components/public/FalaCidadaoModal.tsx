import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Megaphone,
  MessageCircle,
  Mic,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { CitizenCategory, CimbajuCity } from '../../types/fortmidia';
import {
  buildFalaCidadaoWhatsAppForwardHref,
  copyTextToClipboard,
  getFalaCidadaoFormUrls,
} from '../../utils/falaCidadaoShare';

interface FalaCidadaoModalProps {
  isOpen: boolean;
  onClose: () => void;
  brand?: 'fortmidia' | 'fortnews';
}

const CATEGORIES: CitizenCategory[] = [
  'Infraestrutura e Vias',
  'Segurança Pública',
  'Saúde e Educação',
  'Transporte e Mobilidade',
  'Pauta Comunitária',
];

export const FalaCidadaoModal: React.FC<FalaCidadaoModalProps> = ({
  isOpen,
  onClose,
  brand = 'fortnews',
}) => {
  const { siteSettings, newsPortalSettings, submitCitizenReport } = useFortMidia();
  const [copiedFormUrl, setCopiedFormUrl] = useState(false);

  const [citizenName, setCitizenName] = useState('');
  const [contact, setContact] = useState('');
  const [city, setCity] = useState<CimbajuCity>('Franco da Rocha');
  const [neighborhood, setNeighborhood] = useState('');
  const [category, setCategory] = useState<CitizenCategory>('Infraestrutura e Vias');
  const [urgency, setUrgency] = useState<'Normal' | 'Alta' | 'Crítica'>('Alta');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [lastProtocol, setLastProtocol] = useState<string | null>(null);

  const shareUrls = getFalaCidadaoFormUrls(
    siteSettings.siteDomain,
    newsPortalSettings.domain
  );
  const currentFormShareUrl = shareUrls.activeUrl;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const whatsappDigits = (siteSettings.whatsappNumber || '5511957792424').replace(/\D/g, '');
  const channelLabel =
    brand === 'fortmidia' ? 'Fala Cidadão · Grupo FortMídia' : 'Fala com a Fort Cidadão · FortNews';

  const buildWhatsAppMediaUrl = (mediaKind: 'foto' | 'audio', protocol?: string | null) => {
    const intro =
      mediaKind === 'audio'
        ? `Olá Redação (${channelLabel})! Quero enviar um ÁUDIO pelo Canal Fala Cidadão.`
        : `Olá Redação (${channelLabel})! Quero enviar FOTOS / VÍDEOS pelo Canal Fala Cidadão.`;

    const details = [
      protocol ? `Protocolo: ${protocol}` : '',
      citizenName.trim() ? `Nome: ${citizenName.trim()}` : '',
      `Cidade: ${city}${neighborhood.trim() ? ` (${neighborhood.trim()})` : ''}`,
      title.trim() ? `Assunto: ${title.trim()}` : '',
      description.trim() ? `Relato: ${description.trim().slice(0, 220)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const fullMsg = details ? `${intro}\n\n${details}` : intro;
    return `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(fullMsg)}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!citizenName.trim() || !contact.trim() || !title.trim() || !description.trim()) {
      setError('Preencha nome, WhatsApp/telefone, título e relato para enviar sua demanda.');
      return;
    }

    const created = submitCitizenReport({
      citizenName: citizenName.trim(),
      contact: contact.trim(),
      city,
      neighborhood: neighborhood.trim() || 'Centro',
      category,
      urgency,
      title: title.trim(),
      description: description.trim(),
    });

    setLastProtocol(created.protocol);
    setError('');
  };

  const handleResetForNew = () => {
    setLastProtocol(null);
    setCitizenName('');
    setContact('');
    setNeighborhood('');
    setTitle('');
    setDescription('');
    setError('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fala-cidadao-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 text-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fa6607] text-white">
              <Megaphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="fala-cidadao-modal-title"
                className="font-display text-lg font-extrabold text-zinc-950"
              >
                {brand === 'fortmidia' ? 'Canal Fala Cidadão' : 'Fala com a Fort Cidadão'}
              </h2>
              <p className="text-xs text-zinc-500">
                Envie sua demanda pelo formulário ou mande foto, vídeo e áudio direto no WhatsApp da redação.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Fala Cidadão"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Compartilhar / Encaminhar Link do Formulário */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px]">
          <span className="font-medium text-zinc-700">
            Quer indicar este formulário para outro morador?
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const ok = await copyTextToClipboard(currentFormShareUrl);
                if (ok) {
                  setCopiedFormUrl(true);
                  window.setTimeout(() => setCopiedFormUrl(false), 2500);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer"
            >
              {copiedFormUrl ? (
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
              )}
              {copiedFormUrl ? 'Link Copiado!' : 'Copiar Link'}
            </button>
            <a
              href={buildFalaCidadaoWhatsAppForwardHref(currentFormShareUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            >
              <Share2 className="h-3 w-3" aria-hidden="true" />
              Encaminhar no WhatsApp
            </a>
          </div>
        </div>

        {/* Destaque WhatsApp: Foto e Áudio */}
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
            <MessageCircle className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Prefere mandar Foto, Vídeo ou Áudio pelo WhatsApp?</span>
          </div>
          <p className="text-[11px] leading-relaxed text-emerald-900/80">
            Fale direto com o plantão da Redação FortNews / FortMídia no WhatsApp{' '}
            <strong className="font-mono">(11) 95779-2424</strong> para anexar imagens ou gravar seu relato por voz.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={buildWhatsAppMediaUrl('foto', lastProtocol)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              Enviar Foto / Vídeo no WhatsApp
            </a>
            <a
              href={buildWhatsAppMediaUrl('audio', lastProtocol)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-600 bg-white px-3.5 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <Mic className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              Enviar Áudio no WhatsApp
            </a>
          </div>
        </div>

        {lastProtocol ? (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-600" aria-hidden="true" />
            <div>
              <div className="font-mono text-xs font-bold text-[#fa6607] tabular-nums">
                Protocolo {lastProtocol}
              </div>
              <h3 className="mt-1 font-display text-xl font-bold text-zinc-950">
                Demanda recebida com sucesso
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 max-w-md mx-auto">
                Seu relato entrou na fila do Canal Fala Cidadão. Se desejar, use os botões de WhatsApp acima para complementar seu protocolo <strong>{lastProtocol}</strong> com fotos, vídeos ou áudio.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleResetForNew}
                className="rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                Enviar Nova Demanda
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-300 px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Seu Nome *
                </label>
                <input
                  type="text"
                  required
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  WhatsApp para Retorno *
                </label>
                <input
                  type="text"
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Cidade
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value as CimbajuCity)}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#fa6607] focus:bg-white focus:outline-none"
                >
                  {NEWS_TERRITORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Bairro / Local
                </label>
                <input
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex: Centro"
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Urgência
                </label>
                <select
                  value={urgency}
                  onChange={(e) =>
                    setUrgency(e.target.value as 'Normal' | 'Alta' | 'Crítica')
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#fa6607] focus:bg-white focus:outline-none"
                >
                  <option value="Normal">Normal</option>
                  <option value="Alta">Alta</option>
                  <option value="Crítica">Crítica</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Tema da Demanda
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CitizenCategory)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#fa6607] focus:bg-white focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Título / Assunto *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Resumo direto da demanda ou problema"
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Descrição Detalhada *
              </label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Conte o endereço aproximado, desde quando ocorre e o impacto para os moradores..."
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3.5">
              <span className="text-[11px] text-zinc-500">
                Sigilo garantido · Protocolo imediato
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Enviar Demanda
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
