import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Instagram,
  Layers,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { ImageUploadDropzone } from '../ui/ImageUploadDropzone';
import { FloatingPreviewDock } from '../ui/FloatingPreviewDock';

export interface InstagramAccountInfo {
  igUserId: string;
  username: string;
  name: string;
  profilePictureUrl?: string;
  pageName: string;
}

interface InstagramAuthStatus {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  accounts: InstagramAccountInfo[];
  callbackUrl: string;
  appUrl: string;
}

interface InstagramDirectPublishPanelProps {
  initialImageDataUrl?: string | null;
  initialTarget?: 'feed' | 'story' | 'both';
  initialCaption?: string;
  initialHashtags?: string;
  onBackToStudio?: () => void;
}

export const InstagramDirectPublishPanel: React.FC<InstagramDirectPublishPanelProps> = ({
  initialImageDataUrl,
  initialTarget = 'feed',
  initialCaption = '',
  initialHashtags = '',
  onBackToStudio,
}) => {
  const [status, setStatus] = useState<InstagramAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [target, setTarget] = useState<'feed' | 'story' | 'both'>(initialTarget);
  const [feedImageDataUrl, setFeedImageDataUrl] = useState<string>(initialImageDataUrl || '');
  const [storyImageDataUrl, setStoryImageDataUrl] = useState<string>(
    initialTarget === 'story' ? initialImageDataUrl || '' : ''
  );
  const [caption, setCaption] = useState<string>(() => {
    const parts = [initialCaption.trim(), initialHashtags.trim()].filter(Boolean);
    return parts.join('\n\n');
  });

  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const popupRef = useRef<Window | null>(null);

  const buildFallbackStatus = useCallback((): InstagramAuthStatus => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return {
      configured: false,
      connected: false,
      connectedAt: null,
      accounts: [],
      callbackUrl: origin ? `${origin}/auth/callback` : '/auth/callback',
      appUrl: origin,
    };
  }, []);

  useEffect(() => {
    if (initialImageDataUrl) {
      if (initialTarget === 'story') {
        setStoryImageDataUrl(initialImageDataUrl);
        if (!feedImageDataUrl) setFeedImageDataUrl(initialImageDataUrl);
      } else {
        setFeedImageDataUrl(initialImageDataUrl);
      }
      setTarget(initialTarget);
    }
  }, [initialImageDataUrl, initialTarget]);

  useEffect(() => {
    const parts = [initialCaption.trim(), initialHashtags.trim()].filter(Boolean);
    if (parts.length > 0 && !caption.trim()) {
      setCaption(parts.join('\n\n'));
    }
  }, [initialCaption, initialHashtags]);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/auth/instagram/status', { credentials: 'include' });
      const raw = (await res.json().catch(() => null)) as
        | (Partial<InstagramAuthStatus> & { error?: string })
        | null;

      if (!res.ok || !raw || typeof raw.configured !== 'boolean') {
        setStatus(buildFallbackStatus());
        setNotice({
          kind: 'info',
          text: 'Integração direta com a API do Instagram ainda não ativada neste servidor. Você já pode baixar a arte pronta e copiar a legenda abaixo para publicar no Instagram.',
        });
        return;
      }

      const safeAccounts = Array.isArray(raw.accounts)
        ? raw.accounts.filter((a): a is InstagramAccountInfo => Boolean(a && a.igUserId))
        : [];
      const fallback = buildFallbackStatus();
      const normalized: InstagramAuthStatus = {
        configured: Boolean(raw.configured),
        connected: Boolean(raw.connected && safeAccounts.length > 0),
        connectedAt: typeof raw.connectedAt === 'string' ? raw.connectedAt : null,
        accounts: safeAccounts,
        callbackUrl:
          typeof raw.callbackUrl === 'string' && raw.callbackUrl.trim()
            ? raw.callbackUrl
            : fallback.callbackUrl,
        appUrl:
          typeof raw.appUrl === 'string' && raw.appUrl.trim() ? raw.appUrl : fallback.appUrl,
      };

      setStatus(normalized);
      if (safeAccounts.length > 0) {
        setSelectedAccountId((prev) =>
          prev && safeAccounts.some((a) => a.igUserId === prev)
            ? prev
            : safeAccounts[0].igUserId
        );
      }
    } catch {
      setStatus(buildFallbackStatus());
      setNotice({
        kind: 'info',
        text: 'Não foi possível verificar a conexão automática com o Instagram agora. Você ainda pode baixar a arte e copiar a legenda abaixo.',
      });
    } finally {
      setLoadingStatus(false);
    }
  }, [buildFallbackStatus]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as
        | { type?: string; provider?: string; error?: string; accountsCount?: number }
        | undefined;
      if (!data || data.provider !== 'instagram') return;

      setConnecting(false);
      popupRef.current = null;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        setNotice({
          kind: 'success',
          text: `Instagram conectado com sucesso! ${data.accountsCount || 1} conta(s) profissional(is) disponível(is) para publicação direta.`,
        });
        void fetchStatus();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setNotice({
          kind: 'error',
          text: data.error || 'Não foi possível conectar a conta do Instagram.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fetchStatus]);

  const handleConnectInstagram = async () => {
    setConnecting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/instagram/url', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setConnecting(false);
        setNotice({
          kind: 'error',
          text: data.error || 'Configure META_APP_ID e META_APP_SECRET antes de conectar.',
        });
        return;
      }

      const popup = window.open(
        data.url,
        'fortmidia_instagram_oauth',
        'width=620,height=740,menubar=no,toolbar=no,status=no'
      );

      if (!popup) {
        setConnecting(false);
        setNotice({
          kind: 'error',
          text: 'O navegador bloqueou a janela de login da Meta. Permita pop-ups para este site e tente novamente.',
        });
        return;
      }

      popupRef.current = popup;
      const pollTimer = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          window.clearInterval(pollTimer);
          setConnecting(false);
          popupRef.current = null;
        }
      }, 500);
    } catch {
      setConnecting(false);
      setNotice({
        kind: 'error',
        text: 'Erro ao iniciar a autenticação com o Instagram.',
      });
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setNotice(null);
    try {
      await fetch('/api/auth/instagram/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setSelectedAccountId('');
      setNotice({ kind: 'info', text: 'Conta do Instagram desconectada desta sessão.' });
      await fetchStatus();
    } catch {
      setNotice({ kind: 'error', text: 'Não foi possível desconectar agora.' });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleUploadImage = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotice({ kind: 'error', text: 'Envie uma imagem JPG ou PNG.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        // Convert to JPEG via canvas for maximum Meta Graph API compatibility
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxDim = 1920;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            setter(canvas.toDataURL('image/jpeg', 0.93));
          } else {
            setter(reader.result as string);
          }
        };
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublish = async () => {
    setNotice(null);
    if (!status?.connected) {
      setNotice({
        kind: 'error',
        text: 'Conecte sua conta Profissional do Instagram antes de publicar.',
      });
      return;
    }

    const activeFeedImg = feedImageDataUrl.trim();
    const activeStoryImg = storyImageDataUrl.trim() || activeFeedImg;

    if (target === 'feed' && !activeFeedImg) {
      setNotice({ kind: 'error', text: 'Selecione ou gere uma arte para publicar no Feed.' });
      return;
    }
    if (target === 'story' && !activeStoryImg) {
      setNotice({
        kind: 'error',
        text: 'Selecione ou gere uma arte vertical (9:16) para publicar nos Stories.',
      });
      return;
    }
    if (target === 'both' && !activeFeedImg) {
      setNotice({
        kind: 'error',
        text: 'Envie ou importe pelo menos a arte principal para publicar no Feed e nos Stories.',
      });
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch('/api/instagram/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          igUserId: selectedAccountId,
          target,
          caption,
          imageDataUrl: target === 'story' ? activeStoryImg : activeFeedImg,
          storyImageDataUrl: activeStoryImg,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        partial?: boolean;
        accountUsername?: string;
        error?: string;
        results?: {
          feed?: { ok: boolean; mediaId?: string; error?: string };
          story?: { ok: boolean; mediaId?: string; error?: string };
        };
      };

      if (!res.ok || (!data.ok && !data.partial)) {
        setNotice({
          kind: 'error',
          text: data.error || 'A publicação não pôde ser concluída na API do Instagram.',
        });
        return;
      }

      const parts: string[] = [];
      if (data.results?.feed?.ok) {
        parts.push(`Feed publicado (ID ${data.results.feed.mediaId})`);
      } else if (data.results?.feed?.error) {
        parts.push(`Feed falhou: ${data.results.feed.error}`);
      }
      if (data.results?.story?.ok) {
        parts.push(`Stories publicado (ID ${data.results.story.mediaId})`);
      } else if (data.results?.story?.error) {
        parts.push(`Stories falhou: ${data.results.story.error}`);
      }

      setNotice({
        kind: data.partial ? 'info' : 'success',
        text: `@${data.accountUsername || 'instagram'}: ${parts.join(' · ')}`,
      });
    } catch {
      setNotice({
        kind: 'error',
        text: 'Erro de comunicação ao enviar a publicação para o Instagram.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyCallback = async () => {
    if (!status?.callbackUrl) return;
    try {
      await navigator.clipboard.writeText(status.callbackUrl);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyCaption = async () => {
    if (!caption.trim()) return;
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadActiveArt = () => {
    const activeImg = target === 'story' ? storyImageDataUrl || feedImageDataUrl : feedImageDataUrl;
    if (!activeImg) return;
    const link = document.createElement('a');
    link.href = activeImg;
    link.download = `fortnews-instagram-${target}-${Date.now()}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const accounts = Array.isArray(status?.accounts) ? status.accounts : [];
  const selectedAccount =
    accounts.find((a) => a.igUserId === selectedAccountId) ?? accounts[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header / Connection Card */}
      <div className="rounded-2xl border border-pink-500/30 bg-gradient-to-br from-[#1A1018] via-[#121216] to-[#121215] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] text-white shadow-lg">
              <Instagram className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Publicação Direta no Instagram · Feed &amp; Stories
              </h2>
              <p className="mt-0.5 text-xs text-zinc-300 leading-relaxed">
                Conecte suas contas Profissionais (Comercial ou Criador) da FortNews e FortMídia via Meta Graph API oficial para subir artes direto no Feed e nos Stories.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchStatus()}
              disabled={loadingStatus}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
              Atualizar
            </button>

            {status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleConnectInstagram()}
                  disabled={connecting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-500/40 bg-pink-500/15 px-3.5 py-2 text-xs font-semibold text-pink-200 hover:bg-pink-500/25 cursor-pointer"
                >
                  {connecting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Instagram className="h-3.5 w-3.5" />
                  )}
                  Reconectar / Trocar Contas
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  disabled={disconnecting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-red-500/15 hover:text-red-200 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Desconectar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnectInstagram()}
                disabled={connecting || loadingStatus}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#ee2a7b] to-[#fa6607] px-4 py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95 cursor-pointer disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Instagram className="h-4 w-4" />
                )}
                {connecting ? 'Aguardando Login Meta...' : 'Conectar Conta do Instagram'}
              </button>
            )}
          </div>
        </div>

        {/* Connected Accounts Selector */}
        {status?.connected && accounts.length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                {accounts.length} conta(s) Instagram conectada(s)
              </span>
              {status.connectedAt && (
                <span className="text-[11px] text-zinc-400">
                  Sessão iniciada em {status.connectedAt}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {accounts.map((acc) => {
                const isSelected = acc.igUserId === selectedAccount?.igUserId;
                return (
                  <button
                    key={acc.igUserId}
                    type="button"
                    onClick={() => setSelectedAccountId(acc.igUserId)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-pink-400 bg-pink-500/20 text-white'
                        : 'border-white/10 bg-[#0A0A0A] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {acc.profilePictureUrl ? (
                      <img
                        src={acc.profilePictureUrl}
                        alt={acc.username}
                        className="h-8 w-8 rounded-full object-cover border border-white/15"
                      />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pink-500/20 text-pink-300">
                        <Instagram className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">@{acc.username}</div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        Página: {acc.pageName}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Setup Guide when Meta credentials are not configured yet */}
        {status && !status.configured && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.07] p-4 space-y-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Configuração necessária para ativar a publicação automática na Meta
            </div>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] text-zinc-200 leading-relaxed">
              <li>
                No{' '}
                <a
                  href="https://developers.facebook.com/apps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-amber-300 underline"
                >
                  Meta for Developers
                  <ExternalLink className="h-3 w-3" />
                </a>
                , crie ou abra seu app com <strong>Facebook Login for Business</strong> e{' '}
                <strong>Instagram Graph API</strong>.
              </li>
              <li>
                Garanta que as contas do Instagram (@grupofortnews / @fortmidia) sejam{' '}
                <strong>Profissionais (Comercial ou Criador)</strong> e estejam vinculadas a uma Página do Facebook.
              </li>
              <li>
                Cadastre as credenciais <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-amber-200">META_APP_ID</code> e{' '}
                <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-amber-200">META_APP_SECRET</code> em <strong>Settings &gt; Secrets</strong>.
              </li>
              <li>
                Adicione esta <strong>URL de Redirecionamento OAuth Válida</strong> no painel da Meta:
              </li>
            </ol>
            {status.callbackUrl && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-2">
                <code className="flex-1 truncate font-mono text-[11px] text-emerald-300">
                  {status.callbackUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyCallback()}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer shrink-0"
                >
                  {copiedCallback ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                  {copiedCallback ? 'Copiado' : 'Copiar URL'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            notice.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : notice.kind === 'error'
                ? 'border-red-500/40 bg-red-500/10 text-red-200'
                : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
          }`}
        >
          {notice.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{notice.text}</span>
        </div>
      )}

      {/* Composer Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Target + Media + Caption */}
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#121215] p-5 space-y-5">
          {/* Destination selector */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-white">
              1. Onde deseja publicar no Instagram?
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTarget('feed')}
                className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-xs font-semibold cursor-pointer transition-colors ${
                  target === 'feed'
                    ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                    : 'border-white/10 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                }`}
              >
                <Square className="h-4 w-4 text-[#fa6607]" />
                <span>Feed</span>
                <span className="text-[10px] font-normal text-zinc-400">4:5 ou 1:1 + legenda</span>
              </button>
              <button
                type="button"
                onClick={() => setTarget('story')}
                className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-xs font-semibold cursor-pointer transition-colors ${
                  target === 'story'
                    ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                    : 'border-white/10 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                }`}
              >
                <Smartphone className="h-4 w-4 text-pink-400" />
                <span>Stories</span>
                <span className="text-[10px] font-normal text-zinc-400">9:16 vertical 24h</span>
              </button>
              <button
                type="button"
                onClick={() => setTarget('both')}
                className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-xs font-semibold cursor-pointer transition-colors ${
                  target === 'both'
                    ? 'border-[#fa6607] bg-[#fa6607]/15 text-white'
                    : 'border-white/10 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                }`}
              >
                <Layers className="h-4 w-4 text-amber-400" />
                <span>Feed + Stories</span>
                <span className="text-[10px] font-normal text-zinc-400">Publicação simultânea</span>
              </button>
            </div>
          </div>

          {/* Media Uploaders */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white">
                2. Arte(s) para Publicação
              </label>
              {onBackToStudio && (
                <button
                  type="button"
                  onClick={onBackToStudio}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#fa6607] hover:underline cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Voltar ao Estúdio de Artes
                </button>
              )}
            </div>

            {(target === 'feed' || target === 'both') && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#0A0A0A] p-3.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-200">
                    Arte do Feed (Ideal: 1080×1350 · 4:5 ou 1080×1080)
                  </span>
                  {feedImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setFeedImageDataUrl('')}
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Limpar
                    </button>
                  )}
                </div>
                <ImageUploadDropzone
                  variant="compact"
                  label={feedImageDataUrl ? 'Trocar Arte do Feed' : 'Enviar Arte do Feed (JPG/PNG)'}
                  helperText="ou arraste e solte aqui — ou use 'Publicar no Instagram' direto da prévia"
                  onChange={(e) => handleUploadImage(e, setFeedImageDataUrl)}
                />
              </div>
            )}

            {(target === 'story' || target === 'both') && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#0A0A0A] p-3.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-200">
                    Arte dos Stories (Ideal: 1080×1920 · 9:16 Vertical)
                    {target === 'both' && !storyImageDataUrl && (
                      <span className="ml-1 font-normal text-zinc-400">
                        (opcional: se vazio, reutiliza a arte do Feed)
                      </span>
                    )}
                  </span>
                  {storyImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setStoryImageDataUrl('')}
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Limpar
                    </button>
                  )}
                </div>
                <ImageUploadDropzone
                  variant="compact"
                  label={
                    storyImageDataUrl
                      ? 'Trocar Arte dos Stories (9:16)'
                      : 'Enviar Arte Vertical 9:16 para Stories'
                  }
                  helperText="ou arraste e solte aqui"
                  onChange={(e) => handleUploadImage(e, setStoryImageDataUrl)}
                />
              </div>
            )}
          </div>

          {/* Caption (Feed & Both) */}
          {(target === 'feed' || target === 'both') && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-white">
                  3. Legenda &amp; Hashtags do Feed
                </label>
                <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                  {caption.length} / 2200 caracteres
                </span>
              </div>
              <textarea
                rows={6}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={2200}
                placeholder="Escreva a legenda e as hashtags do post (padrão editorial FortNews / FortMídia)..."
                className="w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-xs text-white leading-relaxed focus:border-[#fa6607] focus:outline-none"
              />
            </div>
          )}

          {/* Publish Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="text-[11px] text-zinc-400">
              {selectedAccount ? (
                <>
                  Destino:{' '}
                  <strong className="text-white">@{selectedAccount.username}</strong> (
                  {target === 'feed'
                    ? 'Feed'
                    : target === 'story'
                      ? 'Stories'
                      : 'Feed + Stories'}
                  )
                </>
              ) : (
                'Conecte uma conta do Instagram acima para liberar o envio direto.'
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(feedImageDataUrl || storyImageDataUrl) && (
                <button
                  type="button"
                  onClick={handleDownloadActiveArt}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-xs font-semibold text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#fa6607]" />
                  Baixar Arte
                </button>
              )}
              {caption.trim() && (
                <button
                  type="button"
                  onClick={() => void handleCopyCaption()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 py-2.5 text-xs font-semibold text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer"
                >
                  {copiedCaption ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-zinc-300" />
                  )}
                  {copiedCaption ? 'Legenda Copiada' : 'Copiar Legenda'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePublish()}
                disabled={publishing || !status?.connected}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#ee2a7b] to-[#fa6607] px-5 py-2.5 text-xs font-bold text-white shadow-lg hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {publishing
                  ? 'Publicando no Instagram...'
                  : target === 'feed'
                    ? 'Publicar Agora no Feed'
                    : target === 'story'
                      ? 'Publicar Agora nos Stories'
                      : 'Publicar no Feed + Stories'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Floating Visual Preview */}
        <FloatingPreviewDock
          dockedClassName="lg:col-span-5"
          defaultFloating
          defaultSize="md"
          title={
            <>
              <Instagram className="h-3.5 w-3.5 text-pink-400 shrink-0" aria-hidden="true" />
              <span>
                Prévia da Publicação ({target === 'story' ? 'Stories 9:16' : 'Instagram'})
              </span>
            </>
          }
          subtitle={
            selectedAccount
              ? `@${selectedAccount.username} · Atualiza em tempo real`
              : 'Instagram Feed & Stories · Atualiza em tempo real'
          }
        >
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#08080A] p-3 min-h-[220px]">
            {(target === 'story' ? storyImageDataUrl || feedImageDataUrl : feedImageDataUrl) ? (
              <img
                src={target === 'story' ? storyImageDataUrl || feedImageDataUrl : feedImageDataUrl}
                alt="Prévia da arte selecionada para o Instagram"
                className="max-h-[42vh] w-auto max-w-full rounded-lg border border-white/10 shadow-2xl object-contain"
              />
            ) : (
              <div className="text-center space-y-2 py-8 px-4">
                <Instagram className="h-8 w-8 text-zinc-600 mx-auto" />
                <p className="text-xs font-medium text-zinc-300">
                  Nenhuma arte carregada ainda
                </p>
                <p className="text-[11px] text-zinc-500">
                  Crie sua arte em Artes Feed, Capas ou Convites e clique em{' '}
                  <strong className="text-zinc-300">Publicar no Instagram</strong>, ou envie uma imagem ao lado.
                </p>
              </div>
            )}
          </div>

          {target === 'both' && storyImageDataUrl && (
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0A0A0A] p-2.5">
              <img
                src={storyImageDataUrl}
                alt="Arte separada para Stories"
                className="h-14 w-9 rounded object-cover border border-white/15 shrink-0"
              />
              <div className="text-[11px] text-zinc-300">
                <div className="font-semibold text-white">Arte vertical exclusiva para Stories pronta</div>
                <div className="text-zinc-400">Será publicada separadamente da arte do Feed.</div>
              </div>
            </div>
          )}

          {(target === 'feed' || target === 'both') && caption.trim() && (
            <div className="rounded-xl border border-white/10 bg-[#0A0A0A] p-3 text-[11px] text-zinc-300 whitespace-pre-line max-h-36 overflow-y-auto leading-relaxed">
              <span className="font-bold text-white mr-1.5">
                @{selectedAccount?.username || 'grupofortnews'}
              </span>
              {caption}
            </div>
          )}
        </FloatingPreviewDock>
      </div>
    </div>
  );
};
