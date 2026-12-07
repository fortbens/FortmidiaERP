import React, { useState } from 'react';
import { Camera, Check, CheckCircle2, Copy, Megaphone, MessageCircle, Mic, Send, Share2 } from 'lucide-react';
import { NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { CitizenCategory, CimbajuCity } from '../../types/fortmidia';
import {
  buildFalaCidadaoWhatsAppForwardHref,
  copyTextToClipboard,
  getFalaCidadaoFormUrls,
} from '../../utils/falaCidadaoShare';

interface FalaCidadaoSectionProps {
  onOpenModal?: () => void;
}

const CATEGORIES: CitizenCategory[] = [
  'Infraestrutura e Vias',
  'Segurança Pública',
  'Saúde e Educação',
  'Transporte e Mobilidade',
  'Pauta Comunitária',
];

export const FalaCidadaoSection: React.FC<FalaCidadaoSectionProps> = ({ onOpenModal }) => {
  const { siteSettings, newsPortalSettings, submitCitizenReport } = useFortMidia();
  const whatsappDigits = (siteSettings.whatsappNumber || '5511957792424').replace(/\D/g, '');
  const [copiedFormUrl, setCopiedFormUrl] = useState(false);
  const currentFormShareUrl = getFalaCidadaoFormUrls(
    siteSettings.siteDomain,
    newsPortalSettings.domain
  ).activeUrl;

  const buildWhatsAppMediaUrl = (mediaKind: 'foto' | 'audio', protocol?: string | null) => {
    const intro =
      mediaKind === 'audio'
        ? 'Olá Redação (Fala Cidadão · Grupo FortMídia)! Quero enviar um ÁUDIO pelo Canal Fala Cidadão.'
        : 'Olá Redação (Fala Cidadão · Grupo FortMídia)! Quero enviar FOTOS / VÍDEOS pelo Canal Fala Cidadão.';
    const details = [
      protocol ? `Protocolo: ${protocol}` : '',
      citizenName.trim() ? `Nome: ${citizenName.trim()}` : '',
      `Cidade: ${city}${neighborhood.trim() ? ` (${neighborhood.trim()})` : ''}`,
      title.trim() ? `Assunto: ${title.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
      details ? `${intro}\n\n${details}` : intro
    )}`;
  };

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!citizenName.trim() || !contact.trim() || !title.trim() || !description.trim()) {
      setError('Preencha nome, contato, título e relato para enviar à redação.');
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
    setCitizenName('');
    setContact('');
    setNeighborhood('');
    setTitle('');
    setDescription('');
  };

  return (
    <section id="fala-cidadao" className="bg-[#0A0A0A] py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Context & Editorial Commitment */}
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#FF6600]">Jornalismo Participativo · CIMBAJU</p>
            <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Canal Fala Cidadão
            </h2>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-zinc-300">
              Viu um problema no seu bairro, uma demanda urgente de saúde, transporte ou segurança, ou quer sugerir uma pauta local? Envie diretamente para nossa mesa de apuração 24/7.
            </p>

            <div className="mt-5 flex flex-wrap gap-2.5">
              {onOpenModal && (
                <button
                  type="button"
                  onClick={onOpenModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  <Megaphone className="h-4 w-4" aria-hidden="true" />
                  Abrir Janela Fala Cidadão
                </button>
              )}
              <a
                href={buildWhatsAppMediaUrl('foto', lastProtocol)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                Foto / Vídeo no WhatsApp
              </a>
              <a
                href={buildWhatsAppMediaUrl('audio', lastProtocol)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                Áudio no WhatsApp
              </a>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(currentFormShareUrl);
                  if (ok) {
                    setCopiedFormUrl(true);
                    window.setTimeout(() => setCopiedFormUrl(false), 2500);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                {copiedFormUrl ? (
                  <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
                )}
                {copiedFormUrl ? 'Link Copiado!' : 'Copiar Link do Formulário'}
              </button>
              <a
                href={buildFalaCidadaoWhatsAppForwardHref(currentFormShareUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-[#fa6607]/40 bg-[#fa6607]/10 px-3.5 py-2.5 text-xs font-semibold text-[#fa6607] hover:bg-[#fa6607]/20"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Encaminhar Formulário
              </a>
            </div>

            <div className="mt-8 space-y-5 border-t border-white/10 pt-6 text-sm text-zinc-300">
              <div>
                <div className="font-display font-semibold text-white">
                  01. Triagem Automatizada na Redação
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Todos os envios recebem protocolo imediato e entram na fila de prioridade do editor-chefe para verificação em campo.
                </p>
              </div>
              <div>
                <div className="font-display font-semibold text-white">
                  02. Conexão Direta com Câmaras e Prefeituras
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Casos confirmados alimentam as reportagens do Portal FortNews e as sabatinas ao vivo do programa De Frente com o Prefeito.
                </p>
              </div>
              <div>
                <div className="font-display font-semibold text-white">
                  03. Sigilo da Fonte Garantido
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Seus dados de contato são restritos ao painel editorial interno para checagem jornalística.
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Submission Form */}
          <div className="lg:col-span-7 min-w-0">
            <div className="glass-surface rounded-xl border border-white/10 p-4 sm:p-8">
              {lastProtocol ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                  <p className="mt-4 font-mono text-xs text-[#D4AF37] tabular-nums">
                    Protocolo {lastProtocol}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">
                    Relato recebido pela Redação FortNews
                  </h3>
                  <p className="mt-2 max-w-md mx-auto text-sm text-zinc-300">
                    Sua sugestão de pauta já está disponível no Painel Administrativo (Módulo de Pautas & Jornalismo) para triagem do editor-chefe.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <a
                      href={buildWhatsAppMediaUrl('foto', lastProtocol)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      Enviar Foto no WhatsApp
                    </a>
                    <a
                      href={buildWhatsAppMediaUrl('audio', lastProtocol)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      Enviar Áudio no WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => setLastProtocol(null)}
                      className="rounded-lg bg-[#FF6600] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#FF5500] cursor-pointer"
                    >
                      Enviar Novo Relato
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        Enviar denúncia ou sugestão de pauta
                      </h3>
                      <p className="text-xs text-zinc-400">
                        Atendimento editorial integrado para as 5 cidades da região.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={buildWhatsAppMediaUrl('foto', null)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Foto via WhatsApp
                      </a>
                      <a
                        href={buildWhatsAppMediaUrl('audio', null)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        Áudio via WhatsApp
                      </a>
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                      {error}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Seu Nome *
                      </label>
                      <input
                        type="text"
                        value={citizenName}
                        onChange={(e) => setCitizenName(e.target.value)}
                        placeholder="Nome completo"
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF6600] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        WhatsApp ou E-mail *
                      </label>
                      <input
                        type="text"
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="(11) 99999-0000"
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF6600] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Cidade
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value as CimbajuCity)}
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white focus:border-[#FF6600] focus:outline-none"
                      >
                        {NEWS_TERRITORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Bairro / Região
                      </label>
                      <input
                        type="text"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        placeholder="Ex: Vila Lanfranchi"
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF6600] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Urgência
                      </label>
                      <select
                        value={urgency}
                        onChange={(e) =>
                          setUrgency(e.target.value as 'Normal' | 'Alta' | 'Crítica')
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white focus:border-[#FF6600] focus:outline-none"
                      >
                        <option value="Normal">Normal</option>
                        <option value="Alta">Alta</option>
                        <option value="Crítica">Crítica</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Área Temática
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as CitizenCategory)}
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white focus:border-[#FF6600] focus:outline-none"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Título da Ocorrência ou Pauta *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Resumo claro do ocorrido"
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF6600] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Relato Detalhado *
                    </label>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Descreva local exato, horário, impacto na comunidade e se há registro oficial..."
                      className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF6600] focus:outline-none"
                    />
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <span className="text-xs text-zinc-400 break-words">
                      Direto para a mesa de apuração · comercial@fortmidia.com.br
                    </span>
                    <button
                      type="submit"
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#e55a00] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Enviar ao Fala Cidadão
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
