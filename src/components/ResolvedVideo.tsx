import React, { useEffect, useState } from 'react';
import { ExternalLink, Film, RefreshCw } from 'lucide-react';
import { isLocalVideoUri, resolveVideoUrl } from '../utils/videoUpload';

interface ResolvedVideoProps extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src?: string | null;
}

export const ResolvedVideo: React.FC<ResolvedVideoProps> = ({
  src,
  poster,
  className,
  preload = 'metadata',
  playsInline = true,
  onError,
  ...rest
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    src && !isLocalVideoUri(src) ? src : null
  );
  const [missingLocal, setMissingLocal] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setMissingLocal(false);
    setPlaybackError(false);

    if (!src) {
      setResolvedSrc(null);
      return;
    }

    if (!isLocalVideoUri(src)) {
      setResolvedSrc(src);
      return;
    }

    void resolveVideoUrl(src).then((url) => {
      if (!active) return;
      if (url) {
        setResolvedSrc(url);
      } else {
        setResolvedSrc(null);
        setMissingLocal(true);
      }
    });

    return () => {
      active = false;
    };
  }, [src, retryKey]);

  if (missingLocal) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-zinc-950 p-6 text-center ${className || ''}`}
      >
        {poster && (
          <img
            src={poster}
            alt="Capa da reportagem em vídeo"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div className="relative z-10 max-w-md rounded-xl border border-white/15 bg-black/75 px-5 py-4 backdrop-blur-sm space-y-2">
          <Film className="mx-auto h-6 w-6 text-[#fa6607]" aria-hidden="true" />
          <p className="text-xs font-semibold text-white">
            Vídeo ainda não sincronizado no servidor
          </p>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            Esta reportagem foi salva localmente antes do envio ao servidor. Abra a matéria no CRM e clique em{' '}
            <strong className="text-white">Subir Vídeo</strong> ou informe um link YouTube/MP4 para liberar a reprodução pública.
          </p>
        </div>
      </div>
    );
  }

  if (playbackError && resolvedSrc) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-zinc-950 p-6 text-center ${className || ''}`}
      >
        {poster && (
          <img
            src={poster}
            alt="Capa da reportagem em vídeo"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div className="relative z-10 max-w-md rounded-xl border border-white/15 bg-black/80 px-5 py-4 backdrop-blur-sm space-y-3">
          <Film className="mx-auto h-6 w-6 text-[#fa6607]" aria-hidden="true" />
          <p className="text-xs font-semibold text-white">
            Não foi possível carregar este vídeo neste navegador
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlaybackError(false);
                setRetryKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tentar novamente
            </button>
            {/^https?:\/\/|^\//i.test(resolvedSrc) && (
              <a
                href={resolvedSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/15"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Abrir arquivo de vídeo
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-zinc-950 text-xs text-zinc-300 ${className || ''}`}
      >
        {poster && (
          <img
            src={poster}
            alt="Carregando vídeo"
            className="absolute inset-0 h-full w-full object-cover opacity-40"
          />
        )}
        <span className="relative z-10 rounded-lg bg-black/70 px-3 py-1.5 font-medium">
          Carregando vídeo...
        </span>
      </div>
    );
  }

  return (
    <video
      key={`${resolvedSrc}-${retryKey}`}
      {...rest}
      src={resolvedSrc}
      poster={poster}
      preload={preload}
      playsInline={playsInline}
      onError={(e) => {
        setPlaybackError(true);
        onError?.(e);
      }}
      className={className}
    />
  );
};
