import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  GripHorizontal,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Pin,
} from 'lucide-react';

export type FloatingPreviewSize = 'sm' | 'md' | 'lg';

export interface FloatingPreviewDockProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  dockedClassName?: string;
  isFloating: boolean;
  onFloatingChange: (floating: boolean) => void;
  defaultSize?: FloatingPreviewSize;
  children: React.ReactNode;
}

const SIZE_WIDTH_MAP: Record<FloatingPreviewSize, number> = {
  sm: 300,
  md: 380,
  lg: 480,
};

export const FloatingPreviewDock: React.FC<FloatingPreviewDockProps> = ({
  title,
  subtitle,
  headerActions,
  dockedClassName = 'md:col-span-5',
  isFloating,
  onFloatingChange,
  defaultSize = 'md',
  children,
}) => {
  const [size, setSize] = useState<FloatingPreviewSize>(defaultSize);
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const clampPosition = useCallback(
    (x: number, y: number, targetSize: FloatingPreviewSize = size) => {
      if (typeof window === 'undefined') return { x, y };
      const margin = 12;
      const topSafe = 72;
      const panelW = Math.min(SIZE_WIDTH_MAP[targetSize], window.innerWidth - margin * 2);
      const panelH = panelRef.current?.offsetHeight || 360;
      const maxX = Math.max(margin, window.innerWidth - panelW - margin);
      const maxY = Math.max(topSafe, window.innerHeight - Math.min(panelH, 220) - margin);
      return {
        x: Math.min(maxX, Math.max(margin, x)),
        y: Math.min(maxY, Math.max(topSafe, y)),
      };
    },
    [size]
  );

  // Compute clean initial floating position (top-right below the 64px navbar)
  useEffect(() => {
    if (!isFloating) {
      setMinimized(false);
      return;
    }
    if (typeof window === 'undefined') return;
    setPos((prev) => {
      if (prev) return clampPosition(prev.x, prev.y, size);
      const width = Math.min(SIZE_WIDTH_MAP[size], window.innerWidth - 24);
      return clampPosition(window.innerWidth - width - 20, 80, size);
    });
  }, [isFloating, size, clampPosition]);

  // Keep floating panel inside viewport when window resizes
  useEffect(() => {
    if (!isFloating) return;
    const handleResize = () => {
      setPos((prev) => {
        if (!prev) return prev;
        return clampPosition(prev.x, prev.y, size);
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isFloating, size, clampPosition]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloating || minimized) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, label')) return;

    const rect = panelRef.current?.getBoundingClientRect();
    const startX = pos?.x ?? rect?.left ?? 20;
    const startY = pos?.y ?? rect?.top ?? 80;

    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX,
      startY,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.pointerX;
    const dy = e.clientY - dragOriginRef.current.pointerY;
    setPos(clampPosition(dragOriginRef.current.startX + dx, dragOriginRef.current.startY + dy));
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    dragOriginRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  };

  const floatingWidth =
    typeof window !== 'undefined'
      ? Math.min(SIZE_WIDTH_MAP[size], window.innerWidth - 24)
      : SIZE_WIDTH_MAP[size];

  const floatingStyle: React.CSSProperties | undefined =
    isFloating && !minimized
      ? {
          position: 'fixed',
          left: pos ? `${pos.x}px` : undefined,
          top: pos ? `${pos.y}px` : '80px',
          right: pos ? undefined : '20px',
          width: `${floatingWidth}px`,
          maxHeight: 'calc(100vh - 96px)',
          zIndex: 50,
        }
      : isFloating && minimized
        ? {
            position: 'fixed',
            right: '20px',
            bottom: '20px',
            zIndex: 50,
          }
        : undefined;

  return (
    <div
      ref={panelRef}
      style={floatingStyle}
      className={
        isFloating
          ? minimized
            ? 'rounded-xl border border-[#fa6607]/60 bg-[#111114]/95 shadow-2xl shadow-black/70 backdrop-blur-md'
            : 'flex flex-col rounded-xl border border-[#fa6607]/55 bg-[#111114]/95 shadow-2xl shadow-black/80 backdrop-blur-md overflow-hidden'
          : `${dockedClassName} md:sticky md:top-20 md:self-start rounded-xl border border-white/10 bg-[#121215] shadow-xl flex flex-col md:max-h-[calc(100vh-5.75rem)] overflow-hidden`
      }
    >
      {/* Header Bar (Draggable in Floating Mode) */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 bg-[#0D0D10]/95 shrink-0 ${
          isFloating && !minimized
            ? isDragging
              ? 'cursor-grabbing select-none'
              : 'cursor-grab select-none'
            : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isFloating && !minimized && (
            <GripHorizontal
              className="h-4 w-4 text-[#fa6607] shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
              {title}
            </div>
            {subtitle && !minimized && (
              <div className="text-[10px] text-zinc-400 truncate">{subtitle}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isFloating && !minimized && (
            <div
              className="inline-flex rounded-md border border-white/15 bg-[#0A0A0A] p-0.5 text-[10px]"
              role="group"
              aria-label="Tamanho da prévia flutuante"
            >
              {(
                [
                  { id: 'sm', label: 'P' },
                  { id: 'md', label: 'M' },
                  { id: 'lg', label: 'G' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSize(opt.id)}
                  title={`Tamanho ${opt.label}`}
                  className={`rounded px-1.5 py-0.5 font-bold cursor-pointer transition-colors ${
                    size === opt.id
                      ? 'bg-[#fa6607] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {isFloating && (
            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              title={minimized ? 'Expandir prévia flutuante' : 'Minimizar prévia flutuante'}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#16161A] px-2 py-1 text-[10px] font-semibold text-zinc-200 hover:border-[#fa6607]/60 hover:text-white cursor-pointer"
            >
              {minimized ? (
                <>
                  <Maximize2 className="h-3 w-3 text-[#fa6607]" aria-hidden="true" />
                  <span>Expandir</span>
                </>
              ) : (
                <Minimize2 className="h-3 w-3 text-zinc-300" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMinimized(false);
              onFloatingChange(!isFloating);
            }}
            title={
              isFloating
                ? 'Fixar prévia novamente na coluna lateral (acompanha a rolagem)'
                : 'Soltar como janela flutuante arrastável sobre a tela'
            }
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer transition-colors ${
              isFloating
                ? 'border-[#fa6607]/60 bg-[#fa6607]/20 text-[#ff9d5c] hover:bg-[#fa6607]/30'
                : 'border-[#fa6607]/50 bg-[#fa6607] text-white hover:bg-[#e55a00]'
            }`}
          >
            {isFloating ? (
              <>
                <Pin className="h-3 w-3" aria-hidden="true" />
                <span>Fixar</span>
              </>
            ) : (
              <>
                <PictureInPicture2 className="h-3 w-3" aria-hidden="true" />
                <span>Flutuar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Optional Action Row inside Preview (hidden only when minimized, preserving mounted children below) */}
      {headerActions && !minimized && (
        <div className="border-b border-white/10 bg-[#101013] px-4 py-2 shrink-0">
          {headerActions}
        </div>
      )}

      {/* Body (stays mounted via CSS hidden when minimized so <canvas> / <video> refs never reset!) */}
      <div
        className={
          minimized
            ? 'hidden'
            : 'p-4 space-y-3.5 overflow-y-auto overscroll-contain flex-1 min-h-0'
        }
      >
        {children}
      </div>

      {/* Minimized subtle hint */}
      {isFloating && minimized && (
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
            Clique para abrir a prévia em tempo real
          </span>
        </button>
      )}
    </div>
  );
};
