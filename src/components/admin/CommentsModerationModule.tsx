import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ThumbsUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';
import { ArticleComment, ArticleCommentStatus } from '../../types/fortmidia';

type ModerationFilterStatus = 'Todos' | ArticleCommentStatus;
type ModerationViewTab = 'comentarios' | 'curtidas';

export const CommentsModerationModule: React.FC = () => {
  const {
    pautas,
    articleComments,
    articleLikes,
    refreshArticleEngagement,
    moderateArticleComment,
    deleteArticleComment,
    apiMode,
  } = useFortMidia();

  const [viewTab, setViewTab] = useState<ModerationViewTab>('comentarios');
  const [statusFilter, setStatusFilter] = useState<ModerationFilterStatus>('Pendente');
  const [articleFilter, setArticleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (apiMode === 'online') {
      void refreshArticleEngagement(true);
    }
  }, [apiMode, refreshArticleEngagement]);

  const flash = (kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let spam = 0;
    for (const c of articleComments) {
      if (c.status === 'Pendente') pending += 1;
      else if (c.status === 'Aprovado') approved += 1;
      else if (c.status === 'Rejeitado') rejected += 1;
      else if (c.status === 'Spam') spam += 1;
    }
    const totalLikes = Object.values(articleLikes).reduce(
      (sum, val) => sum + (Number.isFinite(val) ? val : 0),
      0
    );
    return {
      total: articleComments.length,
      pending,
      approved,
      rejected,
      spam,
      totalLikes,
    };
  }, [articleComments, articleLikes]);

  // If no pending comments exist on initial view, show 'Todos' automatically when user clicks or keep filter switch easy
  const articleMap = useMemo(() => {
    const map = new Map<string, { title: string; code?: string; city?: string; seal?: string }>();
    for (const p of pautas) {
      map.set(p.id, {
        title: p.title,
        code: p.internalCode,
        city: p.city,
        seal: p.seal,
      });
    }
    return map;
  }, [pautas]);

  const articleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of articleComments) {
      if (!seen.has(c.articleId)) {
        const meta = articleMap.get(c.articleId);
        seen.set(c.articleId, meta?.title || c.articleTitle || c.articleId);
      }
    }
    return Array.from(seen.entries()).map(([id, title]) => ({ id, title }));
  }, [articleComments, articleMap]);

  const filteredComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articleComments.filter((c) => {
      if (statusFilter !== 'Todos' && c.status !== statusFilter) return false;
      if (articleFilter !== 'all' && c.articleId !== articleFilter) return false;
      if (!q) return true;
      const articleTitle = articleMap.get(c.articleId)?.title || c.articleTitle || '';
      return (
        c.authorName.toLowerCase().includes(q) ||
        (c.authorCity || '').toLowerCase().includes(q) ||
        (c.authorEmail || '').toLowerCase().includes(q) ||
        c.content.toLowerCase().includes(q) ||
        articleTitle.toLowerCase().includes(q)
      );
    });
  }, [articleComments, statusFilter, articleFilter, searchQuery, articleMap]);

  const articleEngagementRows = useMemo(() => {
    const commentStats = new Map<string, { approved: number; pending: number; total: number }>();
    for (const c of articleComments) {
      const cur = commentStats.get(c.articleId) ?? { approved: 0, pending: 0, total: 0 };
      cur.total += 1;
      if (c.status === 'Aprovado') cur.approved += 1;
      if (c.status === 'Pendente') cur.pending += 1;
      commentStats.set(c.articleId, cur);
    }

    const publishedPautas = pautas.filter(
      (p) =>
        p.status === 'Publicado' ||
        p.approvalStatus === 'Publicada no Site' ||
        (articleLikes[p.id] || 0) > 0 ||
        commentStats.has(p.id)
    );

    return publishedPautas
      .map((p) => {
        const st = commentStats.get(p.id) ?? { approved: 0, pending: 0, total: 0 };
        return {
          id: p.id,
          code: p.internalCode || '',
          title: p.title,
          seal: p.seal,
          city: p.city,
          publishedAt: p.publishedAt || p.deadline,
          likes: articleLikes[p.id] || 0,
          approvedComments: st.approved,
          pendingComments: st.pending,
          totalComments: st.total,
        };
      })
      .sort((a, b) => b.likes - a.likes || b.totalComments - a.totalComments);
  }, [pautas, articleComments, articleLikes]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshArticleEngagement(true);
      flash('success', 'Fila de comentários e curtidas atualizada.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSetStatus = async (comment: ArticleComment, status: ArticleCommentStatus) => {
    setBusyId(comment.id);
    try {
      const res = await moderateArticleComment(comment.id, { status });
      if (!res.ok) {
        flash('error', res.error || 'Não foi possível atualizar o status do comentário.');
        return;
      }
      const labelByStatus: Record<ArticleCommentStatus, string> = {
        Aprovado: 'Comentário aprovado e publicado imediatamente no Portal FortNews!',
        Rejeitado: 'Comentário rejeitado e ocultado do Portal FortNews.',
        Spam: 'Comentário marcado como spam e bloqueado.',
        Pendente: 'Comentário movido novamente para a fila de pendentes.',
      };
      flash('success', labelByStatus[status]);
    } finally {
      setBusyId(null);
    }
  };

  const openReplyBox = (comment: ArticleComment) => {
    if (replyOpenId === comment.id) {
      setReplyOpenId(null);
      return;
    }
    setReplyOpenId(comment.id);
    setReplyDraft(comment.officialReply || '');
    setNotesDraft(comment.moderationNotes || '');
  };

  const handleSaveReply = async (comment: ArticleComment, approveToo: boolean) => {
    setBusyId(comment.id);
    try {
      const res = await moderateArticleComment(comment.id, {
        status: approveToo ? 'Aprovado' : comment.status,
        officialReply: replyDraft.trim(),
        moderationNotes: notesDraft.trim(),
      });
      if (!res.ok) {
        flash('error', res.error || 'Não foi possível salvar a resposta da redação.');
        return;
      }
      setReplyOpenId(null);
      flash(
        'success',
        approveToo
          ? 'Resposta oficial salva e comentário aprovado no Portal FortNews!'
          : 'Resposta oficial e observações internas atualizadas.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await deleteArticleComment(id);
      if (!res.ok) {
        flash('error', res.error || 'Não foi possível excluir o comentário.');
        return;
      }
      setConfirmDeleteId(null);
      flash('success', 'Comentário removido definitivamente.');
    } finally {
      setBusyId(null);
    }
  };

  const renderStatusLabel = (status: ArticleCommentStatus) => {
    if (status === 'Aprovado') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Aprovado no Portal
        </span>
      );
    }
    if (status === 'Pendente') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Aguardando Moderação
        </span>
      );
    }
    if (status === 'Spam') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-400">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Spam
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Rejeitado / Oculto
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
            Moderação de Comentários &amp; Curtidas · FortNews
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Aprove, responda como Redação FortNews ou oculte comentários enviados pelos leitores e acompanhe os &ldquo;Gostei&rdquo; de cada matéria.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#121215] px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar Fila
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-xs text-zinc-400">Aguardando Moderação</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              counts.pending > 0 ? 'text-amber-400' : 'text-white'
            }`}
          >
            {counts.pending}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Novos comentários ocultos até aprovação
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-xs text-zinc-400">Publicados no Portal</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {counts.approved}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Visíveis para os leitores em fortnews.com.br
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-xs text-zinc-400">Rejeitados / Spam</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-zinc-200 tabular-nums">
            {counts.rejected + counts.spam}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Bloqueados pela moderação editorial
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
          <div className="text-xs text-zinc-400">Total de &ldquo;Gostei&rdquo;</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#fa6607] tabular-nums">
            {counts.totalLikes}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Curtidas acumuladas nas matérias
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs ${
            feedback.kind === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/35 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Workspace View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="inline-flex rounded-lg border border-white/10 bg-[#121215] p-1">
          <button
            type="button"
            onClick={() => setViewTab('comentarios')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewTab === 'comentarios'
                ? 'bg-[#fa6607] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Fila de Comentários ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('curtidas')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewTab === 'curtidas'
                ? 'bg-[#fa6607] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
            Ranking de &ldquo;Gostei&rdquo; por Matéria
          </button>
        </div>
      </div>

      {viewTab === 'comentarios' ? (
        <div className="space-y-4">
          {/* Filters Toolbar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#121215] p-1">
              {(
                [
                  { id: 'Pendente', label: `Pendentes (${counts.pending})` },
                  { id: 'Aprovado', label: `Aprovados (${counts.approved})` },
                  { id: 'Rejeitado', label: `Rejeitados (${counts.rejected})` },
                  { id: 'Spam', label: `Spam (${counts.spam})` },
                  { id: 'Todos', label: `Todos (${counts.total})` },
                ] as { id: ModerationFilterStatus; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:max-w-xl">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por leitor, texto, e-mail ou matéria..."
                  className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none"
                />
              </div>

              <select
                value={articleFilter}
                onChange={(e) => setArticleFilter(e.target.value)}
                aria-label="Filtrar por matéria"
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-zinc-200 focus:border-[#fa6607] focus:outline-none sm:max-w-[230px]"
              >
                <option value="all">Todas as matérias</option>
                {articleOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.title.slice(0, 65)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Comment Queue List */}
          {filteredComments.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#121215] px-6 py-12 text-center space-y-2">
              <MessageSquare className="mx-auto h-8 w-8 text-zinc-600" aria-hidden="true" />
              <div className="text-sm font-semibold text-white">
                {statusFilter === 'Pendente'
                  ? 'Nenhum comentário aguardando moderação'
                  : 'Nenhum comentário encontrado neste filtro'}
              </div>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                {statusFilter === 'Pendente' && counts.total > 0
                  ? 'Todos os comentários recentes já foram revisados pela redação. Alterne para "Todos" ou "Aprovados" para consultar o histórico.'
                  : 'Quando os leitores comentarem nas matérias do Portal FortNews, os envios aparecerão aqui para aprovação antes da publicação.'}
              </p>
              {statusFilter !== 'Todos' && counts.total > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('Todos');
                    setArticleFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  Ver todos os {counts.total} comentários
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#121215] divide-y divide-white/10">
              {filteredComments.map((comment) => {
                const artMeta = articleMap.get(comment.articleId);
                const resolvedArticleTitle = artMeta?.title || comment.articleTitle || 'Matéria do Portal FortNews';
                const isBusy = busyId === comment.id;
                const isReplyOpen = replyOpenId === comment.id;
                const isConfirmDelete = confirmDeleteId === comment.id;

                return (
                  <div key={comment.id} className="p-4 sm:p-5 space-y-3">
                    {/* Top Metadata Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        {renderStatusLabel(comment.status)}
                        <span className="text-zinc-600" aria-hidden="true">·</span>
                        <span className="font-semibold text-white">{comment.authorName}</span>
                        {comment.authorCity && (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="text-zinc-400">{comment.authorCity}</span>
                          </>
                        )}
                        {comment.authorEmail && (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {comment.authorEmail}
                            </span>
                          </>
                        )}
                      </div>
                      <time className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        {comment.createdAt}
                      </time>
                    </div>

                    {/* Article Context */}
                    <div className="text-[11px] text-zinc-400">
                      Matéria:{' '}
                      <span className="font-medium text-zinc-200">
                        {artMeta?.code ? `${artMeta.code} · ` : ''}
                        {resolvedArticleTitle}
                      </span>
                    </div>

                    {/* Comment Body */}
                    <p className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3.5 py-3 text-sm leading-relaxed text-zinc-200 whitespace-pre-line break-words">
                      {comment.content}
                    </p>

                    {/* Existing Official Reply */}
                    {comment.officialReply && !isReplyOpen && (
                      <div className="rounded-lg border border-[#fa6607]/30 bg-[#fa6607]/[0.06] px-3.5 py-2.5 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
                          <span className="font-bold text-[#fa6607]">Resposta Oficial da Redação</span>
                          {comment.repliedBy && (
                            <>
                              <span className="text-zinc-600" aria-hidden="true">·</span>
                              <span className="text-zinc-400">{comment.repliedBy}</span>
                            </>
                          )}
                          {comment.repliedAt && (
                            <>
                              <span className="text-zinc-600" aria-hidden="true">·</span>
                              <span className="font-mono text-zinc-500 tabular-nums">
                                {comment.repliedAt}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-200 whitespace-pre-line break-words">
                          {comment.officialReply}
                        </p>
                      </div>
                    )}

                    {/* Moderation Audit Trail */}
                    {(comment.moderatedBy || comment.moderationNotes) && !isReplyOpen && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500">
                        {comment.moderatedBy && (
                          <span>
                            Moderado por <strong className="text-zinc-300">{comment.moderatedBy}</strong>
                            {comment.moderatedAt ? ` em ${comment.moderatedAt}` : ''}
                          </span>
                        )}
                        {comment.moderationNotes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Obs. interna: {comment.moderationNotes}</span>
                          </>
                        )}
                      </div>
                    )}

                    {/* Inline Reply & Moderation Notes Editor */}
                    {isReplyOpen && (
                      <div className="rounded-lg border border-white/15 bg-[#0A0A0A] p-3.5 space-y-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                            Resposta Pública da Redação FortNews (exibida abaixo do comentário aprovado)
                          </label>
                          <textarea
                            rows={3}
                            maxLength={1000}
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Escreva uma resposta oficial da redação ao leitor (ou deixe vazio para remover a resposta)..."
                            className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                            Observação Interna de Moderação (privada · apenas CRM)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={notesDraft}
                            onChange={(e) => setNotesDraft(e.target.value)}
                            placeholder="Motivo da aprovação, rejeição ou referência editorial..."
                            className="w-full rounded-lg border border-white/15 bg-[#121215] px-3 py-2 text-xs text-white focus:border-[#fa6607] focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReplyOpenId(null)}
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveReply(comment, false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer disabled:opacity-60"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            Salvar Resposta
                          </button>
                          {comment.status !== 'Aprovado' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveReply(comment, true)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Salvar &amp; Aprovar no Portal
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {comment.status !== 'Aprovado' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetStatus(comment, 'Aprovado')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Aprovar &amp; Publicar
                          </button>
                        )}
                        {comment.status !== 'Rejeitado' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetStatus(comment, 'Rejeitado')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <XCircle className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                            Rejeitar / Ocultar
                          </button>
                        )}
                        {comment.status !== 'Spam' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetStatus(comment, 'Spam')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            Marcar Spam
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openReplyBox(comment)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/40 bg-[#fa6607]/10 px-3 py-1.5 text-xs font-semibold text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer whitespace-nowrap"
                        >
                          <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                          {comment.officialReply ? 'Editar Resposta' : 'Responder como Redação'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConfirmDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(comment.id)}
                              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer disabled:opacity-60"
                            >
                              Confirmar Exclusão
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(comment.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Excluir
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Ranking de Curtidas ("Gostei") por Matéria */
        <div className="rounded-xl border border-white/10 bg-[#121215] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#0D0D10] text-[11px] font-semibold text-zinc-400">
                  <th className="px-4 py-3">Matéria no Portal FortNews</th>
                  <th className="px-4 py-3 text-right">Gostei</th>
                  <th className="px-4 py-3 text-right">Aprovados</th>
                  <th className="px-4 py-3 text-right">Pendentes</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {articleEngagementRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-zinc-400">
                      Nenhuma matéria publicada registrada ainda.
                    </td>
                  </tr>
                ) : (
                  articleEngagementRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3 max-w-md">
                        <div className="font-semibold text-white truncate">{row.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                          {row.code && <span className="font-mono text-zinc-400">{row.code}</span>}
                          {row.code && <span aria-hidden="true">·</span>}
                          <span>{row.seal}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.city}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{row.publishedAt}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#fa6607] tabular-nums">
                        {row.likes}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                        {row.approvedComments}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className={row.pendingComments > 0 ? 'font-bold text-amber-400' : 'text-zinc-500'}>
                          {row.pendingComments}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setArticleFilter(row.id);
                            setStatusFilter(row.pendingComments > 0 ? 'Pendente' : 'Todos');
                            setViewTab('comentarios');
                          }}
                          className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          Ver comentários
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
