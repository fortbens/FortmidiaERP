import React, { useEffect, useState } from 'react';
import { ExternalLink, Play, RefreshCw, X, Youtube } from 'lucide-react';

export interface YouTubeChannelVideoItem {
  id: string;
  title: string;
  publishedAt: string;
  publishedLabel: string;
  thumbnailUrl: string;
  videoUrl: string;
  embedUrl: string;
  authorName: string;
}

interface YouTubeFeedResponse {
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  videos: YouTubeChannelVideoItem[];
  error?: string;
}

interface YouTubeChannelSectionProps {
  channelUrl?: string;
  enabled?: boolean;
  title?: string;
  maxVideos?: number;
  variant: 'fortnews' | 'fortmidia';
  theme?: 'dark' | 'light';
  accentColor?: string;
}

export const YouTubeChannelSection: React.FC<YouTubeChannelSectionProps> = ({
  channelUrl,
  enabled = true,
  title = 'Últimos Vídeos do Canal no YouTube',
  maxVideos = 6,
  variant,
  theme = 'dark',
  accentColor = '#fa6607',
}) => {
  const [videos, setVideos] = useState<YouTubeChannelVideoItem[]>([]);
  const [channelTitle, setChannelTitle] = useState<string>('');
  const [resolvedChannelUrl, setResolvedChannelUrl] = useState<string>(channelUrl || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<YouTubeChannelVideoItem | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const cleanChannel = (channelUrl || '').trim();
  const safeLimit = Math.max(1, Math.min(12, Number(maxVideos) || 6));

  useEffect(() => {
    if (!enabled || !cleanChannel) {
      setVideos([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    const params = new URLSearchParams({
      channel: cleanChannel,
      limit: String(safeLimit),
    });

    fetch(`/api/youtube/latest?${params.toString()}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Partial<YouTubeFeedResponse>;
        if (!res.ok) {
          throw new Error(data.error || 'Não foi possível carregar os vídeos do YouTube.');
        }
        return data as YouTubeFeedResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setVideos(Array.isArray(data.videos) ? data.videos : []);
        setChannelTitle(data.channelTitle || '');
        setResolvedChannelUrl(data.channelUrl || cleanChannel);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Não foi possível carregar o canal do YouTube.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, cleanChannel, safeLimit, refreshTick]);

  if (!enabled || !cleanChannel) {
    return null;
  }

  const isLight = variant === 'fortnews' || theme === 'light';
  const safeExternalHref =
    resolvedChannelUrl.startsWith('https://') || resolvedChannelUrl.startsWith('http://')
      ? resolvedChannelUrl
      : 'https://www.youtube.com/@FortnewsPodcast';

  const containerClass =
    variant === 'fortnews'
      ? 'rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-5'
      : isLight
        ? 'border-b border-zinc-200 bg-white py-12 sm:py-14'
        : 'border-b border-white/10 bg-[#0D0D10] py-12 sm:py-14';

  const cardClass = isLight
    ? 'group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 hover:border-[#fa6607] hover:shadow-md transition-all text-left cursor-pointer'
    : 'group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#141418] hover:border-[#fa6607]/60 transition-all text-left cursor-pointer';

  const innerContent = (
    <div className={variant === 'fortmidia' ? 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6' : 'space-y-5'}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
            style={{ backgroundColor: '#DC2626' }}
          >
            <Youtube className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: accentColor }}
              >
                Canal Oficial no YouTube
              </span>
              {channelTitle && (
                <span className={`text-[11px] ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  · {channelTitle}
                </span>
              )}
            </div>
            <h2
              className={`font-display text-lg sm:text-2xl font-bold leading-tight ${
                isLight ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {title}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            title="Atualizar lista de vídeos do YouTube"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60 ${
              isLight
                ? 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </button>
          <a
            href={safeExternalHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
          >
            <span>Abrir Canal</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Active Inline Video Player */}
      {activeVideo && (
        <div
          className={`overflow-hidden rounded-xl border ${
            isLight ? 'border-zinc-200 bg-zinc-950 text-white' : 'border-[#fa6607]/40 bg-black text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#141418] px-4 py-2.5">
            <div className="min-w-0 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold uppercase text-white shrink-0">
                <Play className="h-2.5 w-2.5 fill-white" aria-hidden="true" />
                Assistindo
              </span>
              <span className="truncate text-xs font-semibold text-white">{activeVideo.title}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={activeVideo.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white"
              >
                YouTube
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Fechar player do vídeo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="aspect-video w-full bg-black">
            <iframe
              key={activeVideo.id}
              src={`${activeVideo.embedUrl}&autoplay=1`}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && videos.length === 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: Math.min(safeLimit, 6) }).map((_, i) => (
            <div
              key={i}
              className={`overflow-hidden rounded-xl border ${
                isLight ? 'border-zinc-200 bg-zinc-100' : 'border-white/10 bg-white/[0.04]'
              } animate-pulse`}
            >
              <div className="aspect-video w-full bg-black/20" />
              <div className="p-3.5 space-y-2">
                <div className="h-3 w-1/3 rounded bg-current/15" />
                <div className="h-4 w-5/6 rounded bg-current/15" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error / Empty Fallback */}
      {!loading && errorMsg && videos.length === 0 && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
            isLight
              ? 'border-zinc-200 bg-zinc-50 text-zinc-600'
              : 'border-white/10 bg-white/[0.03] text-zinc-400'
          }`}
        >
          <span>{errorMsg}</span>
          <a
            href={safeExternalHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[#DC2626] hover:underline shrink-0"
          >
            Ver vídeos diretamente no YouTube
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}

      {/* Video Grid */}
      {videos.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((vid) => {
            const isPlaying = activeVideo?.id === vid.id;
            return (
              <button
                key={vid.id}
                type="button"
                onClick={() => setActiveVideo(vid)}
                className={`${cardClass} ${
                  isPlaying ? 'ring-2 ring-[#fa6607]' : ''
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-black">
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent flex items-center justify-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DC2626]/95 text-white shadow-lg transition-transform group-hover:scale-110">
                      <Play className="h-5 w-5 fill-white ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                  <span className="absolute bottom-2 left-2 rounded bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {vid.publishedLabel}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <h3
                    className={`font-display text-sm font-bold leading-snug line-clamp-2 ${
                      isLight
                        ? 'text-zinc-900 group-hover:text-[#fa6607]'
                        : 'text-white group-hover:text-[#fa6607]'
                    }`}
                  >
                    {vid.title}
                  </h3>
                  <div
                    className={`mt-2 flex items-center justify-between text-[11px] ${
                      isLight ? 'text-zinc-500' : 'text-zinc-400'
                    }`}
                  >
                    <span className="truncate">{vid.authorName || channelTitle || 'YouTube'}</span>
                    <span className="font-semibold text-[#DC2626] shrink-0">Assistir</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (variant === 'fortnews') {
    return <section className={containerClass}>{innerContent}</section>;
  }

  return (
    <section id="youtube-videos" aria-label="Últimos Vídeos no YouTube" className={containerClass}>
      {innerContent}
    </section>
  );
};
