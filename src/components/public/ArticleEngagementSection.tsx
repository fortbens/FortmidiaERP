import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, Send, ShieldCheck, ThumbsUp } from 'lucide-react';
import { useFortMidia } from '../../context/FortMidiaContext';

interface ArticleEngagementSectionProps {
  articleId: string;
  articleTitle: string;
  theme?: 'light' | 'dark';
}

export const ArticleLikeButton: React.FC<{
  articleId: string;
  theme?: 'light' | 'dark';
  compact?: boolean;
}> = ({ articleId, theme = 'light', compact = false }) => {
  const { articleLikes, likedArticleIds, toggleArticleLike } = useFortMidia();
  const [busy, setBusy] = useState(false);

  const liked = likedArticleIds.includes(articleId);
  const count = articleLikes[articleId] || 0;

  const handleToggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await toggleArticleLike(articleId);
    } finally {
      setBusy(false);
    }
  };

  const baseClass =
    theme === 'light'
      ? liked
        ? 'border-[#fa6607] bg-[#fa6607] text-white shadow-sm'
        : 'border-zinc-300 bg-white text-zinc-800 hover:border-[#fa6607] hover:text-[#fa6607]'
      : liked
        ? 'border-[#fa6607] bg-[#fa6607] text-white shadow-sm'
        : 'border-white/15 bg-white/5 text-zinc-200 hover:border-[#fa6607]/60 hover:text-white';

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={busy}
      aria-pressed={liked}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold transition-all cursor-pointer active:scale-95 disabled:opacity-70 whitespace-nowrap shrink-0 ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
      } ${baseClass}`}
    >
      <ThumbsUp
        className={`h-3.5 w-3.5 transition-transform ${liked ? 'fill-current scale-105' : ''}`}
        aria-hidden="true"
      />
      <span>{liked ? 'Curtiu' : 'Gostei'}</span>
      <span
        className={`font-mono tabular-nums ${
          liked
            ? 'text-white/95'
            : theme === 'light'
              ? 'text-zinc-500'
              : 'text-zinc-400'
        }`}
      >
        ({count})
      </span>
    </button>
  );
};

export const ArticleEngagementSection: React.FC<ArticleEngagementSectionProps> = ({
  articleId,
  articleTitle,
  theme = 'light',
}) => {
  const { articleComments, articleLikes, likedArticleIds, submitArticleComment } = useFortMidia();

  const [authorName, setAuthorName] = useState('');
  const [authorCity, setAuthorCity] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [content, setContent] = useState('');
  const [websiteHp, setWebsiteHp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const approvedComments = useMemo(
    () =>
      articleComments.filter(
        (c) => c.articleId === articleId && c.status === 'Aprovado'
      ),
    [articleComments, articleId]
  );

  const likesCount = articleLikes[articleId] || 0;
  const liked = likedArticleIds.includes(articleId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittedNotice(null);

    if (authorName.trim().length < 2) {
      setErrorMsg('Informe seu nome para enviar o comentário.');
      return;
    }
    if (content.trim().length < 3) {
      setErrorMsg('Escreva seu comentário antes de enviar.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitArticleComment({
        articleId,
        articleTitle,
        authorName: authorName.trim(),
        authorCity: authorCity.trim() || undefined,
        authorEmail: authorEmail.trim() || undefined,
        content: content.trim(),
        websiteHp,
      });

      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível enviar seu comentário.');
        return;
      }

      setContent('');
      setSubmittedNotice(
        'Comentário enviado com sucesso! Ele passará pela moderação da redação FortNews e aparecerá aqui assim que aprovado.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isLight = theme === 'light';

  const borderMain = isLight ? 'border-zinc-200' : 'border-white/10';
  const textHeading = isLight ? 'text-zinc-950' : 'text-white';
  const textBody = isLight ? 'text-zinc-700' : 'text-zinc-300';
  const textMuted = isLight ? 'text-zinc-500' : 'text-zinc-400';
  const surfaceSoft = isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-[#0C0C0F] border-white/10';
  const inputClass = isLight
    ? 'w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#fa6607] focus:outline-none focus:ring-2 focus:ring-[#fa6607]/15'
    : 'w-full rounded-lg border border-white/15 bg-[#0A0A0D] px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-[#fa6607] focus:outline-none focus:ring-2 focus:ring-[#fa6607]/20';

  return (
    <section
      id="comentarios-materia"
      aria-label="Curtidas e Comentários da Matéria"
      className={`mt-8 border-t ${borderMain} pt-6 space-y-6`}
    >
      {/* Reaction & Participation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className={`font-display text-lg font-bold tracking-tight ${textHeading}`}>
            Reação e Comentários dos Leitores
          </h2>
          <div className={`flex flex-wrap items-center gap-2 text-xs ${textMuted}`}>
            <span className="font-mono tabular-nums">
              {likesCount} {likesCount === 1 ? 'curtida' : 'curtidas'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {approvedComments.length}{' '}
              {approvedComments.length === 1 ? 'comentário publicado' : 'comentários publicados'}
            </span>
            {liked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#fa6607]">Você gostou desta matéria</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ArticleLikeButton articleId={articleId} theme={theme} />
          <button
            type="button"
            onClick={() => textareaRef.current?.focus()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isLight
                ? 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            <span>Comentar</span>
          </button>
        </div>
      </div>

      {/* Comment Form */}
      <form
        onSubmit={handleSubmit}
        className={`rounded-xl border p-4 sm:p-5 space-y-4 ${surfaceSoft}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-xs sm:text-sm font-semibold ${textHeading}`}>
            Deixe seu comentário sobre esta matéria
          </span>
          <span className={`inline-flex items-center gap-1 text-[11px] ${textMuted}`}>
            <ShieldCheck className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            Moderação editorial antes da publicação
          </span>
        </div>

        {/* Honeypot invisível anti-bot */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor={`cmt-hp-${articleId}`}>Website</label>
          <input
            id={`cmt-hp-${articleId}`}
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={websiteHp}
            onChange={(e) => setWebsiteHp(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className={`block text-[11px] font-semibold mb-1 ${textBody}`}>
              Seu Nome *
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Ex.: Maria Oliveira"
              className={inputClass}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-semibold mb-1 ${textBody}`}>
              Cidade / Bairro
            </label>
            <input
              type="text"
              maxLength={60}
              value={authorCity}
              onChange={(e) => setAuthorCity(e.target.value)}
              placeholder="Ex.: Franco da Rocha"
              className={inputClass}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-semibold mb-1 ${textBody}`}>
              E-mail (opcional, privado)
            </label>
            <input
              type="email"
              maxLength={120}
              value={authorEmail}
              onChange={(e) => setAuthorEmail(e.target.value)}
              placeholder="nao-sera-exibido@email.com"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className={`text-[11px] font-semibold ${textBody}`}>
              Comentário *
            </label>
            <span className={`font-mono text-[10px] tabular-nums ${textMuted}`}>
              {content.length} / 1000
            </span>
          </div>
          <textarea
            ref={textareaRef}
            required
            rows={3}
            maxLength={1000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Escreva sua opinião, relato ou sugestão com respeito..."
            className={inputClass}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className={`rounded-lg border px-3 py-2 text-xs ${
              isLight
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-red-500/35 bg-red-500/10 text-red-200'
            }`}
          >
            {errorMsg}
          </div>
        )}

        {submittedNotice && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
              isLight
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
            <span>{submittedNotice}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={`text-[11px] ${textMuted}`}>
            Respeite as normas editoriais do Portal Jornal FortNews. Comentários ofensivos ou spam não são aprovados.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting ? 'Enviando...' : 'Enviar Comentário'}
          </button>
        </div>
      </form>

      {/* Approved Comments Feed */}
      <div className="space-y-3">
        {approvedComments.length === 0 ? (
          <div className={`rounded-xl border border-dashed px-4 py-6 text-center text-xs ${borderMain} ${textMuted}`}>
            Nenhum comentário publicado ainda nesta matéria. Seja o primeiro leitor a participar.
          </div>
        ) : (
          <ul className={`divide-y ${isLight ? 'divide-zinc-200 border-zinc-200' : 'divide-white/10 border-white/10'} border-y`}>
            {approvedComments.map((comment) => (
              <li key={comment.id} className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className={`text-sm font-semibold ${textHeading}`}>
                    {comment.authorName}
                  </span>
                  {comment.authorCity && (
                    <>
                      <span className={textMuted} aria-hidden="true">·</span>
                      <span className={`text-xs ${textMuted}`}>{comment.authorCity}</span>
                    </>
                  )}
                  <span className={textMuted} aria-hidden="true">·</span>
                  <time className={`font-mono text-[11px] tabular-nums ${textMuted}`}>
                    {comment.createdAt}
                  </time>
                </div>

                <p className={`text-sm leading-relaxed whitespace-pre-line break-words ${textBody}`}>
                  {comment.content}
                </p>

                {comment.officialReply && (
                  <div
                    className={`mt-2 rounded-lg border px-3.5 py-2.5 space-y-1 ${
                      isLight
                        ? 'border-orange-200 bg-orange-50/60'
                        : 'border-[#fa6607]/30 bg-[#fa6607]/[0.07]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
                      <span className="font-bold text-[#fa6607]">Redação FortNews</span>
                      {comment.repliedBy && (
                        <>
                          <span className={textMuted} aria-hidden="true">·</span>
                          <span className={textMuted}>{comment.repliedBy}</span>
                        </>
                      )}
                      {comment.repliedAt && (
                        <>
                          <span className={textMuted} aria-hidden="true">·</span>
                          <span className={`font-mono tabular-nums ${textMuted}`}>
                            {comment.repliedAt}
                          </span>
                        </>
                      )}
                    </div>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words ${
                        isLight ? 'text-zinc-800' : 'text-zinc-200'
                      }`}
                    >
                      {comment.officialReply}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
