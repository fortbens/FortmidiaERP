import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { EditorialPauta } from '../../types/fortmidia';
import { matchesPautaQuery } from '../../utils/pautaCode';

interface PautaSearchPickerProps {
  pautas: EditorialPauta[];
  selectedPautaId: string;
  onSelect: (pautaId: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'default' | 'lg';
}

export const PautaSearchPicker: React.FC<PautaSearchPickerProps> = ({
  pautas,
  selectedPautaId,
  onSelect,
  placeholder = 'Digitar nº (ex: 3 ou FN-0003), título ou cidade...',
  ariaLabel = 'Buscar e importar matéria por número interno, título ou cidade',
  size = 'default',
}) => {
  const isLarge = size === 'lg';
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selectedPauta = useMemo(
    () => pautas.find((p) => p.id === selectedPautaId) ?? null,
    [pautas, selectedPautaId]
  );

  const filtered = useMemo(
    () => pautas.filter((p) => matchesPautaQuery(p, query)),
    [pautas, query]
  );

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleChoose = (pauta: EditorialPauta) => {
    onSelect(pauta.id);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search
          className={`pointer-events-none absolute ${
            isLarge
              ? 'left-3.5 h-5 w-5 text-[#fa6607]'
              : 'left-3 h-3.5 w-3.5 text-zinc-500'
          }`}
          aria-hidden="true"
        />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter' && open && filtered.length > 0) {
              e.preventDefault();
              handleChoose(filtered[0]);
            }
          }}
          placeholder={
            selectedPauta
              ? `${selectedPauta.internalCode || ''} · ${selectedPauta.title}`
              : placeholder
          }
          className={
            isLarge
              ? 'w-full rounded-xl border-2 border-[#fa6607]/65 bg-[#0A0A0D] pl-11 pr-20 py-3.5 text-sm font-medium text-white placeholder:text-zinc-300 shadow-lg shadow-black/35 focus:border-[#fa6607] focus:ring-2 focus:ring-[#fa6607]/25 focus:outline-none'
              : 'w-full rounded-lg border border-white/15 bg-[#0A0A0A] pl-8 pr-14 py-2 text-xs text-white placeholder:text-zinc-400 focus:border-[#fa6607] focus:outline-none'
          }
        />

        <div className={`absolute flex items-center gap-1 ${isLarge ? 'right-3' : 'right-2'}`}>
          {(query || selectedPautaId) && (
            <button
              type="button"
              aria-label="Limpar busca de matéria"
              onClick={() => {
                setQuery('');
                if (selectedPautaId && !query) {
                  onSelect('');
                }
                setOpen(true);
              }}
              className={`inline-flex items-center justify-center rounded text-zinc-400 hover:text-white cursor-pointer ${
                isLarge ? 'h-7 w-7 hover:bg-white/10' : 'h-5 w-5'
              }`}
            >
              <X className={isLarge ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
            </button>
          )}
          <button
            type="button"
            aria-label="Abrir lista de matérias"
            onClick={() => setOpen((prev) => !prev)}
            className={`inline-flex items-center justify-center rounded text-zinc-400 hover:text-white cursor-pointer ${
              isLarge ? 'h-7 w-7 hover:bg-white/10' : 'h-5 w-5'
            }`}
          >
            <ChevronDown
              className={`${isLarge ? 'h-4 w-4 text-[#fa6607]' : 'h-3.5 w-3.5'} transition-transform ${
                open ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Active selection indicator */}
      {selectedPauta && !open && (
        <div
          className={
            isLarge
              ? 'mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#fa6607]/30 bg-[#fa6607]/10 px-3 py-1.5 text-xs text-zinc-200'
              : 'mt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-400'
          }
        >
          <span className="truncate">
            Matéria ativa:{' '}
            <strong className="font-mono font-bold text-[#fa6607] tabular-nums">
              {selectedPauta.internalCode}
            </strong>{' '}
            · <strong className="text-white">{selectedPauta.title}</strong> ({selectedPauta.city} · {selectedPauta.seal})
          </span>
        </div>
      )}

      {/* Searchable Dropdown List */}
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-[#fa6607]/40 bg-[#121216] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#17171C] px-3.5 py-2 text-[11px] text-zinc-300">
            <span>Controle Interno (nº não aparece nos sites públicos)</span>
            <span className="font-mono font-semibold text-[#fa6607] tabular-nums">
              {filtered.length} de {pautas.length}
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
            {filtered.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-zinc-400">
                Nenhuma matéria encontrada para &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = p.id === selectedPautaId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleChoose(p)}
                    className={`w-full text-left transition-colors cursor-pointer flex items-start justify-between gap-2.5 ${
                      isLarge ? 'px-4 py-3' : 'px-3 py-2.5'
                    } ${isSelected ? 'bg-[#fa6607]/15' : 'hover:bg-white/[0.05]'}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono font-bold text-[#fa6607] tabular-nums shrink-0 ${
                            isLarge ? 'text-xs' : 'text-[11px]'
                          }`}
                        >
                          {p.internalCode || 'FN-0000'}
                        </span>
                        <span
                          className={`truncate font-semibold text-white ${
                            isLarge ? 'text-sm' : 'text-xs'
                          }`}
                        >
                          {p.title}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                        <span>{p.city}</span>
                        <span aria-hidden="true">·</span>
                        <span>{p.seal}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            p.approvalStatus === 'Publicada no Site'
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }
                        >
                          {p.approvalStatus}
                        </span>
                      </div>
                    </div>

                    {isSelected && (
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#fa6607]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
