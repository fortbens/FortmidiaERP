import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';

export interface ImageUploadDropzoneProps {
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFileSelected?: (file: File) => void;
  label?: string;
  helperText?: string;
  accept?: string;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  variant?: 'default' | 'compact' | 'inline';
  theme?: 'dark' | 'light';
  accentColor?: 'orange' | 'gold';
  className?: string;
  ariaLabel?: string;
  title?: string;
  previewUrl?: string;
  previewAlt?: string;
  onClear?: () => void;
  clearLabel?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

function isAcceptedFile(file: File, accept: string): boolean {
  const normalized = (accept || 'image/*').toLowerCase();
  if (!normalized || normalized === '*/*') return true;
  if (normalized.includes('image/')) {
    if (file.type && file.type.startsWith('image/')) return true;
    return /\.(png|jpe?g|webp|gif|svg|ico|bmp|avif)$/i.test(file.name);
  }
  return true;
}

export const ImageUploadDropzone: React.FC<ImageUploadDropzoneProps> = ({
  onChange,
  onFileSelected,
  label = 'Selecionar Imagem',
  helperText = 'ou arraste e solte aqui',
  accept = 'image/*',
  disabled = false,
  loading = false,
  loadingLabel = 'Processando imagem...',
  variant = 'default',
  theme = 'dark',
  accentColor = 'orange',
  className = '',
  ariaLabel,
  title,
  previewUrl,
  previewAlt = 'Prévia da imagem',
  onClear,
  clearLabel = 'Remover',
  inputRef,
}) => {
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedInputRef = inputRef ?? internalInputRef;
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  const isBusy = disabled || loading;

  const triggerFilePicker = () => {
    if (isBusy) return;
    resolvedInputRef.current?.click();
  };

  const emitFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isBusy) return;
    const first = files[0];
    if (!isAcceptedFile(first, accept)) {
      setDropError('Formato inválido. Arraste uma imagem PNG, JPG, WebP ou SVG.');
      window.setTimeout(() => setDropError(null), 3500);
      return;
    }
    setDropError(null);
    if (onFileSelected) {
      onFileSelected(first);
    }
    if (onChange) {
      let forwardedFiles: FileList = files;
      try {
        const dt = new DataTransfer();
        dt.items.add(first);
        forwardedFiles = dt.files;
      } catch {
        forwardedFiles = files;
      }
      const syntheticEvent = {
        target: { files: forwardedFiles, value: '' },
        currentTarget: { files: forwardedFiles, value: '' },
      } as unknown as React.ChangeEvent<HTMLInputElement>;
      onChange(syntheticEvent);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isBusy) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isBusy) return;
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (isBusy) return;
    emitFiles(e.dataTransfer?.files ?? null);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDropError(null);
    const file = e.target.files?.[0];
    if (file && onFileSelected) {
      onFileSelected(file);
    }
    if (onChange) {
      onChange(e);
    }
  };

  const accentBtnClass =
    accentColor === 'gold'
      ? 'bg-[#D4AF37] text-black hover:bg-[#c5a028] shadow-md shadow-[#D4AF37]/20'
      : 'bg-[#fa6607] text-white hover:bg-[#e55a00] shadow-md shadow-[#fa6607]/25';

  const zoneColorsClass =
    theme === 'light'
      ? isDragging
        ? 'border-[#fa6607] bg-orange-100/80 ring-2 ring-[#fa6607]/35'
        : 'border-orange-300/90 bg-orange-50/50 hover:border-[#fa6607] hover:bg-orange-50/90'
      : isDragging
        ? 'border-[#fa6607] bg-[#fa6607]/15 ring-2 ring-[#fa6607]/40'
        : accentColor === 'gold'
          ? 'border-[#D4AF37]/45 bg-[#121216] hover:border-[#D4AF37] hover:bg-[#D4AF37]/[0.07]'
          : 'border-[#fa6607]/45 bg-[#121216] hover:border-[#fa6607] hover:bg-[#fa6607]/[0.07]';

  const helperColorClass = theme === 'light' ? 'text-zinc-600' : 'text-zinc-400';

  const paddingClass =
    variant === 'inline'
      ? 'px-2.5 py-2 rounded-lg'
      : variant === 'compact'
        ? 'px-2.5 py-2.5 rounded-xl'
        : 'p-3.5 rounded-xl';

  const btnSizeClass =
    variant === 'inline'
      ? 'px-3 py-1.5 text-[11px]'
      : variant === 'compact'
        ? 'px-3 py-1.5 text-[11px]'
        : 'px-4 py-2 text-xs';

  return (
    <div
      role="button"
      tabIndex={isBusy ? -1 : 0}
      aria-label={ariaLabel || label}
      aria-disabled={isBusy}
      title={title || `${label} — Clique ou arraste e solte uma imagem`}
      onClick={triggerFilePicker}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
          e.preventDefault();
          triggerFilePicker();
        }
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative border-2 border-dashed transition-all select-none ${paddingClass} ${zoneColorsClass} ${
        isBusy ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <input
        ref={resolvedInputRef}
        type="file"
        accept={accept}
        disabled={isBusy}
        onChange={handleInputChange}
        className="hidden"
      />

      <div
        className={`flex flex-wrap items-center ${
          variant === 'default' ? 'justify-center text-center flex-col gap-2' : 'justify-center gap-2'
        }`}
      >
        {previewUrl && variant !== 'inline' && (
          <div className="relative h-12 w-16 overflow-hidden rounded-lg border border-white/20 bg-white/95 p-0.5 shrink-0">
            <img src={previewUrl} alt={previewAlt} className="h-full w-full object-contain" />
          </div>
        )}

        <span
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-bold tracking-tight transition-transform group-hover:scale-[1.02] whitespace-nowrap ${btnSizeClass} ${accentBtnClass}`}
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{loading ? loadingLabel : isDragging ? 'Solte a imagem aqui' : label}</span>
        </span>

        {helperText && (
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-medium ${
              isDragging
                ? 'text-[#fa6607] font-semibold'
                : helperColorClass
            }`}
          >
            <ImageIcon className="h-3 w-3 opacity-75 shrink-0" aria-hidden="true" />
            <span>{isDragging ? 'Solte para enviar imediatamente' : helperText}</span>
          </span>
        )}

        {previewUrl && onClear && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-2 py-1 text-[10px] font-semibold text-red-400 hover:bg-red-500/20 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            {clearLabel}
          </button>
        )}
      </div>

      {dropError && (
        <div className="mt-1.5 text-center text-[10px] font-semibold text-red-400">
          {dropError}
        </div>
      )}
    </div>
  );
};
