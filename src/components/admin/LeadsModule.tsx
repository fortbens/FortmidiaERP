import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { CimbajuCity, CommercialLead } from '../../types/fortmidia';
import { FloatingHorizontalScroll } from '../FloatingHorizontalScroll';

interface LeadsModuleProps {
  isSuperAdmin?: boolean;
  onNavigateContracts?: () => void;
}

const LEAD_STATUS_OPTIONS: CommercialLead['status'][] = [
  'Novo Lead',
  'Em Negociação',
  'Proposta Enviada',
  'Fechado',
];

export const LeadsModule: React.FC<LeadsModuleProps> = ({
  isSuperAdmin: isSuperAdminProp,
  onNavigateContracts,
}) => {
  const {
    leads,
    submitCommercialLead,
    updateLead,
    updateLeadStatus,
    deleteLead,
    deleteLeadsBulk,
    addContract,
    teamMembers,
    activeAdminUserId,
  } = useFortMidia();

  const activeOperator = teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0];
  const isSuperAdmin =
    isSuperAdminProp ??
    (!activeOperator ||
      activeOperator.role === 'Super Admin / Diretoria' ||
      activeOperator.hierarchyLevel === 1);

  const canEdit =
    isSuperAdmin ||
    activeOperator?.role === 'Administrador' ||
    activeOperator?.hierarchyLevel === 2 ||
    Boolean(activeOperator?.permissions?.canEdit);

  const canDelete =
    isSuperAdmin || Boolean(activeOperator?.permissions?.canDelete);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | CommercialLead['status']>('Todos');
  const [showNewForm, setShowNewForm] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editingLead, setEditingLead] = useState<CommercialLead | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Manual lead creation state
  const [companyOrName, setCompanyOrName] = useState('');
  const [contact, setContact] = useState('');
  const [city, setCity] = useState<CimbajuCity>('Franco da Rocha');
  const [quotaTitle, setQuotaTitle] = useState('Cota Mídia Exterior OOH / Digital');
  const [notes, setNotes] = useState('');

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesStatus = statusFilter === 'Todos' || lead.status === statusFilter;
      const matchesQuery =
        !q ||
        lead.companyOrName.toLowerCase().includes(q) ||
        lead.contact.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        lead.quotaTitle.toLowerCase().includes(q) ||
        lead.notes.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [leads, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: leads.length,
      novos: leads.filter((l) => l.status === 'Novo Lead').length,
      negociacao: leads.filter(
        (l) => l.status === 'Em Negociação' || l.status === 'Proposta Enviada'
      ).length,
      fechados: leads.filter((l) => l.status === 'Fechado').length,
    }),
    [leads]
  );

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyOrName.trim()) return;

    submitCommercialLead({
      companyOrName: companyOrName.trim(),
      contact: contact.trim() || 'Contato interno CRM',
      city,
      quotaTitle: quotaTitle.trim() || 'Consulta Comercial',
      notes: notes.trim(),
    });

    setCompanyOrName('');
    setContact('');
    setNotes('');
    setShowNewForm(false);
    flash('Novo lead comercial registrado no MySQL.');
  };

  const handleSaveLeadEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead || !editingLead.companyOrName.trim()) return;
    updateLead(editingLead.id, {
      companyOrName: editingLead.companyOrName.trim(),
      contact: editingLead.contact.trim(),
      city: editingLead.city,
      quotaTitle: editingLead.quotaTitle.trim(),
      notes: editingLead.notes.trim(),
      status: editingLead.status,
    });
    flash(`Lead "${editingLead.companyOrName}" atualizado.`);
    setEditingLead(null);
  };

  const handleConvertToContract = (lead: CommercialLead) => {
    addContract({
      clientName: lead.companyOrName,
      segment: 'Anunciante Convertido via Lead',
      pillar: 'Mídia Exterior OOH',
      city: lead.city,
      planName: lead.quotaTitle || 'Plano Comercial FortMídia',
      monthlyValue: 0,
      origin: 'Captação da Casa (100%)',
      oohPoint: lead.notes ? lead.notes.slice(0, 120) : undefined,
      status: 'Em Instalação',
      startDate: new Date().toLocaleDateString('pt-BR'),
      endDate: '31/12/2026',
      impressionsEstimate: 'A definir',
    });
    updateLeadStatus(lead.id, 'Fechado');
    flash(`Lead "${lead.companyOrName}" convertido em contrato com sucesso.`);
  };

  const handleDeleteLead = (lead: CommercialLead) => {
    deleteLead(lead.id);
    setConfirmDeleteId(null);
    flash(`Lead "${lead.companyOrName}" excluído permanentemente.`);
  };

  const handleClearAllLeads = () => {
    deleteLeadsBulk();
    setConfirmClearAll(false);
    flash('Todos os leads foram excluídos do banco de dados.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-[#fa6607]" aria-hidden="true" />
            Leads Comerciais
          </h2>
          <p className="text-xs text-zinc-400">
            Funil de prospecção sincronizado com a Vitrine de Cotas do portal e cadastros comerciais diretos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {isSuperAdmin && leads.length > 0 && (
            confirmClearAll ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/45 bg-red-950/60 px-2.5 py-1.5 text-xs">
                <span className="text-red-200 font-medium">
                  Excluir todos ({leads.length})?
                </span>
                <button
                  type="button"
                  onClick={handleClearAllLeads}
                  className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="rounded border border-white/15 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Limpar Todos ({leads.length})
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => setShowNewForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {showNewForm ? 'Fechar Cadastro' : 'Novo Lead'}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-[11px] text-zinc-400">Total de Leads</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="rounded-xl border border-[#fa6607]/30 bg-[#141110] p-4">
          <div className="text-[11px] text-[#fa6607]">Novos Leads</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {counts.novos}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-[11px] text-zinc-400">Em Negociação / Proposta</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
            {counts.negociacao}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-[11px] text-zinc-400">Convertidos / Fechados</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {counts.fechados}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </span>
          {onNavigateContracts && feedback.includes('convertido em contrato') && (
            <button
              type="button"
              onClick={onNavigateContracts}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap"
            >
              Ver em Contratos
              <ArrowRightCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Inline New Lead Form */}
      {showNewForm && (
        <form
          onSubmit={handleCreateLead}
          className="rounded-xl border border-white/15 bg-[#141417] p-5 space-y-4"
        >
          <div className="text-sm font-semibold text-white">Registrar Novo Lead Comercial</div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              value={companyOrName}
              onChange={(e) => setCompanyOrName(e.target.value)}
              placeholder="Empresa ou Nome do Interessado *"
              className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
            <input
              type="text"
              required
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="WhatsApp / Telefone / E-mail *"
              className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
            <select
              value={city}
              onChange={(e) => setCity(e.target.value as CimbajuCity)}
              className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
            >
              {NEWS_TERRITORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={quotaTitle}
              onChange={(e) => setQuotaTitle(e.target.value)}
              placeholder="Cota / Produto de Interesse"
              className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
            />
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observações comerciais, briefing ou origem da prospecção..."
            className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
            >
              Salvar Lead
            </button>
          </div>
        </form>
      )}

      {/* Search & Funnel Filter */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empresa, contato, cidade ou cota..."
            className="w-full rounded-lg border border-white/10 bg-[#121215] pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#121215] p-1">
          {(['Todos', ...LEAD_STATUS_OPTIONS] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st ? 'bg-[#fa6607] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Leads Table */}
      <FloatingHorizontalScroll
        label="Rolagem lateral — Leads Comerciais"
        scrollClassName="rounded-xl border border-white/10 bg-[#111114]"
      >
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="border-b border-white/10 bg-[#16161A] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">Empresa / Contato</th>
              <th className="px-4 py-3 font-medium">Cota Solicitada &amp; Observações</th>
              <th className="px-4 py-3 font-medium">Cidade</th>
              <th className="px-4 py-3 font-medium">Recebido em</th>
              <th className="px-4 py-3 font-medium">Funil</th>
              {(canEdit || canDelete) && (
                <th className="px-4 py-3 font-medium text-right">Ações</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {filteredLeads.length === 0 ? (
              <tr>
                <td
                  colSpan={canEdit || canDelete ? 6 : 5}
                  className="px-4 py-10 text-center text-zinc-400"
                >
                  {leads.length === 0
                    ? 'Nenhum lead cadastrado no momento.'
                    : 'Nenhum lead localizado com os filtros atuais.'}
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-white">{lead.companyOrName}</div>
                    <div className="text-[11px] text-zinc-400">{lead.contact}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="text-zinc-200">{lead.quotaTitle}</div>
                    {lead.notes && (
                      <div className="text-[11px] text-zinc-500 truncate max-w-xs">
                        {lead.notes}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-zinc-300 whitespace-nowrap">{lead.city}</td>
                  <td className="px-4 py-3.5 font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                    {lead.createdAt}
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      aria-label={`Status do lead ${lead.companyOrName}`}
                      value={lead.status}
                      onChange={(e) =>
                        updateLeadStatus(lead.id, e.target.value as CommercialLead['status'])
                      }
                      className={`rounded-md border bg-[#0A0A0A] px-2.5 py-1 text-xs font-medium focus:border-[#fa6607] focus:outline-none cursor-pointer ${
                        lead.status === 'Novo Lead'
                          ? 'border-[#fa6607]/45 text-[#fa6607]'
                          : lead.status === 'Fechado'
                            ? 'border-emerald-500/45 text-emerald-400'
                            : 'border-white/15 text-zinc-200'
                      }`}
                    >
                      {LEAD_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </td>
                  {(canEdit || canDelete) && (
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canEdit && lead.status !== 'Fechado' && (
                          <button
                            type="button"
                            onClick={() => handleConvertToContract(lead)}
                            title="Converter lead em contrato comercial"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Contrato
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setEditingLead({ ...lead })}
                            title="Editar lead"
                            className="inline-flex items-center gap-1 rounded-md border border-[#fa6607]/40 bg-[#fa6607]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Editar
                          </button>
                        )}
                        {canDelete && (
                          confirmDeleteId === lead.id ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-950/60 px-2 py-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteLead(lead)}
                                className="text-[11px] font-semibold text-red-300 hover:text-white cursor-pointer"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                              >
                                Não
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(lead.id)}
                              title="Excluir lead"
                              aria-label={`Excluir lead ${lead.companyOrName}`}
                              className="rounded-md border border-red-500/25 p-1.5 text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </FloatingHorizontalScroll>

      {/* Edit Lead Modal */}
      {editingLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSaveLeadEdit}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-white/15 bg-[#121215] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#fa6607]">
                  Edição Administrativa de Lead
                </div>
                <h3
                  id="edit-lead-title"
                  className="mt-0.5 font-display text-lg font-bold text-white"
                >
                  {editingLead.companyOrName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                aria-label="Fechar edição de lead"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Empresa / Nome *</label>
                <input
                  type="text"
                  required
                  value={editingLead.companyOrName}
                  onChange={(e) =>
                    setEditingLead({ ...editingLead, companyOrName: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Contato / WhatsApp / E-mail
                  </label>
                  <input
                    type="text"
                    value={editingLead.contact}
                    onChange={(e) => setEditingLead({ ...editingLead, contact: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Cidade</label>
                  <select
                    value={editingLead.city}
                    onChange={(e) =>
                      setEditingLead({ ...editingLead, city: e.target.value as CimbajuCity })
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {NEWS_TERRITORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Cota Solicitada</label>
                  <input
                    type="text"
                    value={editingLead.quotaTitle}
                    onChange={(e) =>
                      setEditingLead({ ...editingLead, quotaTitle: e.target.value })
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Status no Funil</label>
                  <select
                    value={editingLead.status}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        status: e.target.value as CommercialLead['status'],
                      })
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                  >
                    {LEAD_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Observações Comerciais
                </label>
                <textarea
                  rows={3}
                  value={editingLead.notes}
                  onChange={(e) => setEditingLead({ ...editingLead, notes: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Salvar Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
