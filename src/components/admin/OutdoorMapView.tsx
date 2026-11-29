import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapCanvas,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { configApi } from '../../services/api';
import { OutdoorAvailability, OutdoorPoint } from '../../types/fortmidia';

declare global {
  interface Window {
    gm_authFailure?: () => void;
    google?: {
      maps?: {
        marker?: {
          AdvancedMarkerElement?: unknown;
        };
        importLibrary?: (name: string) => Promise<unknown>;
      };
    };
  }
}

interface OutdoorMapViewProps {
  points: OutdoorPoint[];
  selectedPointId?: string | null;
  onSelectPoint?: (point: OutdoorPoint | null) => void;
  onQuickStatusChange?: (id: string, availability: OutdoorAvailability) => void;
  onRequestReserve?: (point: OutdoorPoint) => void;
  showPrices?: boolean;
  consultPriceLabel?: string;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  heightClassName?: string;
}

export const OUTDOOR_PIN_STYLES: Record<
  OutdoorAvailability,
  { bg: string; border: string; glyph: string; shortLabel: string }
> = {
  Disponível: {
    bg: '#16A34A',
    border: '#14532D',
    glyph: '#DCFCE7',
    shortLabel: 'Livre (Verde)',
  },
  Reservado: {
    bg: '#EAB308',
    border: '#854D0E',
    glyph: '#422006',
    shortLabel: 'Reservado (Amarelo)',
  },
  Ocupado: {
    bg: '#DC2626',
    border: '#7F1D1D',
    glyph: '#FEE2E2',
    shortLabel: 'Ocupado (Vermelho)',
  },
  'Em Manutenção': {
    bg: '#71717A',
    border: '#3F3F46',
    glyph: '#F4F4F5',
    shortLabel: 'Manutenção',
  },
};

const DEFAULT_CIMBAJU_COORDS = { lat: -23.3219, lng: -46.7272 };

function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function isValidLatLng(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function isGoogleMapsNamespaceReady(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.google?.maps);
  } catch {
    return false;
  }
}

function isAdvancedMarkerLibraryReady(): boolean {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        window.google?.maps?.marker &&
        typeof window.google.maps.marker.AdvancedMarkerElement === 'function'
    );
  } catch {
    return false;
  }
}

interface MapErrorBoundaryProps {
  children: React.ReactNode;
  onRuntimeError: (message: string) => void;
  fallback: React.ReactNode;
}

interface MapErrorBoundaryState {
  hasError: boolean;
}

class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
  state: MapErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    try {
      this.props.onRuntimeError(
        error?.message || 'Erro interno ao inicializar o Google Maps.'
      );
    } catch {
      // Prevent secondary errors while handling boundary
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const MapCameraSync: React.FC<{ activePoint: OutdoorPoint | null }> = ({ activePoint }) => {
  const map = useMap();
  const isMountedRef = useRef(true);
  const mapInstanceRef = useRef<ReturnType<typeof useMap>>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    mapInstanceRef.current = map ?? null;
    if (!isMountedRef.current) return;
    if (!isGoogleMapsNamespaceReady()) return;
    if (!map || !activePoint) return;
    if (!isValidLatLng(activePoint.lat, activePoint.lng)) return;

    try {
      const div = typeof map.getDiv === 'function' ? map.getDiv() : null;
      if (!div || !document.contains(div)) return;
      if (typeof map.panTo === 'function') {
        map.panTo({ lat: activePoint.lat, lng: activePoint.lng });
      }
    } catch {
      // Ignore transient Google Maps panTo errors when switching tabs or unmounting
    }
  }, [map, activePoint?.id, activePoint?.lat, activePoint?.lng]);

  return null;
};

interface OutdoorMarkerItemProps {
  point: OutdoorPoint;
  isSelected: boolean;
  showPrices: boolean;
  consultPriceLabel: string;
  onSelect: () => void;
  onClose: () => void;
  onQuickStatusChange?: (id: string, availability: OutdoorAvailability) => void;
  onRequestReserve?: (point: OutdoorPoint) => void;
}

const OutdoorMarkerItem: React.FC<OutdoorMarkerItemProps> = ({
  point,
  isSelected,
  showPrices,
  consultPriceLabel,
  onSelect,
  onClose,
  onQuickStatusChange,
  onRequestReserve,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      try {
        if (marker && 'map' in marker) {
          marker.map = null;
        }
      } catch {
        // Ignore cleanup errors if Google Maps instance was already torn down
      }
    };
  }, [marker]);

  if (!isValidLatLng(point.lat, point.lng)) {
    return null;
  }

  const palette = OUTDOOR_PIN_STYLES[point.availability] || OUTDOOR_PIN_STYLES['Disponível'];

  const handleMarkerClick = () => {
    if (!isMountedRef.current) return;
    try {
      onSelect();
    } catch {
      // Guard marker click handler against runtime exceptions
    }
  };

  const handleInfoClose = () => {
    if (!isMountedRef.current) return;
    try {
      onClose();
    } catch {
      // Guard info window close handler
    }
  };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: point.lat, lng: point.lng }}
        title={`${point.code} — ${point.title} (${point.availability})`}
        onClick={handleMarkerClick}
      >
        <Pin
          background={palette.bg}
          borderColor={palette.border}
          glyphColor={palette.glyph}
          scale={isSelected ? 1.32 : 1.12}
        />
      </AdvancedMarker>

      {isSelected && marker && isGoogleMapsNamespaceReady() && (
        <InfoWindow anchor={marker} maxWidth={310} onCloseClick={handleInfoClose}>
          <div className="p-1 text-zinc-900 space-y-2 min-w-[235px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-zinc-900">
                {point.code}
              </span>
              <span
                className="rounded px-2 py-0.5 text-[10px] font-bold shadow-xs"
                style={{
                  backgroundColor: palette.bg,
                  color: point.availability === 'Reservado' ? '#18181B' : '#FFFFFF',
                }}
              >
                {point.availability}
              </span>
            </div>

            <div className="text-xs font-bold text-zinc-950 leading-snug">{point.title}</div>
            <div className="text-[11px] text-zinc-600 leading-snug">{point.address}</div>

            <div className="grid grid-cols-2 gap-1.5 border-t border-zinc-200 pt-2 text-[11px]">
              <div>
                <span className="text-zinc-500">Praça:</span>{' '}
                <strong className="text-zinc-900">{point.city}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Formato:</span>{' '}
                <strong className="font-mono text-zinc-900">{point.dimensions}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Iluminação:</span>{' '}
                <strong className="text-zinc-900">{point.lighting.split(' ')[0]}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Ciclo:</span>{' '}
                <strong className="font-mono text-zinc-950">
                  {showPrices ? formatBRL(point.bimonthlyPrice) : consultPriceLabel}
                </strong>
              </div>
            </div>

            {point.currentAdvertiser && (
              <div className="rounded bg-zinc-100 px-2 py-1 text-[11px] text-zinc-700">
                {point.availability === 'Reservado' ? 'Reservado para:' : 'Anunciante:'}{' '}
                <strong>{point.currentAdvertiser}</strong>
              </div>
            )}

            {onQuickStatusChange && (
              <div className="border-t border-zinc-200 pt-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-zinc-500">Alterar status:</span>
                <select
                  aria-label={`Status rápido para ${point.code}`}
                  value={point.availability}
                  onChange={(e) =>
                    onQuickStatusChange(point.id, e.target.value as OutdoorAvailability)
                  }
                  className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-900"
                >
                  <option value="Disponível">Disponível (Verde)</option>
                  <option value="Reservado">Reservado (Amarelo)</option>
                  <option value="Ocupado">Ocupado (Vermelho)</option>
                  <option value="Em Manutenção">Em Manutenção</option>
                </select>
              </div>
            )}

            {onRequestReserve && (
              <button
                type="button"
                onClick={() => onRequestReserve(point)}
                className="w-full rounded-lg bg-[#FF6600] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#FF5500] cursor-pointer"
              >
                {point.availability === 'Disponível'
                  ? 'Solicitar Reserva deste Ponto'
                  : point.availability === 'Reservado'
                    ? 'Consultar Lista de Espera'
                    : 'Consultar Próxima Disponibilidade'}
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface SafeMapOverlayContentProps {
  points: OutdoorPoint[];
  activePoint: OutdoorPoint | null;
  activeId: string | null;
  showPrices: boolean;
  consultPriceLabel: string;
  pickMode: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onSelect: (pt: OutdoorPoint | null) => void;
  onQuickStatusChange?: (id: string, availability: OutdoorAvailability) => void;
  onRequestReserve?: (point: OutdoorPoint) => void;
}

/**
 * Only mounts markers, camera sync, and info windows after BOTH `window.google?.maps`
 * and the Google Maps instance (`useMap()`) are confirmed ready and mounted.
 */
const SafeMapOverlayContent: React.FC<SafeMapOverlayContentProps> = ({
  points,
  activePoint,
  activeId,
  showPrices,
  consultPriceLabel,
  pickMode,
  pickedCoords,
  onSelect,
  onQuickStatusChange,
  onRequestReserve,
}) => {
  const apiIsLoaded = useApiIsLoaded();
  const map = useMap();
  const isMountedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    if (!isMountedRef.current) return;
    if (!apiIsLoaded || !map || !isGoogleMapsNamespaceReady()) {
      setMapReady(false);
      return;
    }

    let cancelled = false;
    const verifyReady = async () => {
      try {
        if (!isAdvancedMarkerLibraryReady() && typeof window.google?.maps?.importLibrary === 'function') {
          await window.google.maps.importLibrary('marker');
        }
        if (cancelled || !isMountedRef.current) return;
        const div = typeof map.getDiv === 'function' ? map.getDiv() : null;
        if (div && document.contains(div) && isGoogleMapsNamespaceReady() && isAdvancedMarkerLibraryReady()) {
          setMapReady(true);
        }
      } catch {
        if (!cancelled && isMountedRef.current) {
          setMapReady(false);
        }
      }
    };

    void verifyReady();

    return () => {
      cancelled = true;
    };
  }, [apiIsLoaded, map]);

  if (!mapReady || !map || !isGoogleMapsNamespaceReady() || !isAdvancedMarkerLibraryReady()) {
    return null;
  }

  return (
    <>
      <MapCameraSync activePoint={activePoint} />

      {points.map((point) => (
        <OutdoorMarkerItem
          key={point.id}
          point={point}
          isSelected={activeId === point.id}
          showPrices={showPrices}
          consultPriceLabel={consultPriceLabel}
          onSelect={() => onSelect(point)}
          onClose={() => onSelect(null)}
          onQuickStatusChange={onQuickStatusChange}
          onRequestReserve={onRequestReserve}
        />
      ))}

      {pickMode && pickedCoords && isValidLatLng(pickedCoords.lat, pickedCoords.lng) && (
        <AdvancedMarker position={pickedCoords} title="Novo ponto selecionado">
          <Pin background="#2563EB" borderColor="#1E3A8A" glyphColor="#EFF6FF" scale={1.25} />
        </AdvancedMarker>
      )}
    </>
  );
};

export const OutdoorMapView: React.FC<OutdoorMapViewProps> = ({
  points,
  selectedPointId,
  onSelectPoint,
  onQuickStatusChange,
  onRequestReserve,
  showPrices = true,
  consultPriceLabel = 'Consulte',
  pickMode = false,
  pickedCoords,
  onPickCoords,
  heightClassName = 'h-[460px]',
}) => {
  const envKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [apiKey, setApiKey] = useState<string>(envKey);
  const [apiKeyChecked, setApiKeyChecked] = useState<boolean>(Boolean(envKey));
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState<number>(0);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    selectedPointId ?? points[0]?.id ?? null
  );

  const isMountedRef = useRef<boolean>(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (selectedPointId !== undefined) {
      setInternalSelectedId(selectedPointId);
    }
  }, [selectedPointId]);

  useEffect(() => {
    if (envKey) {
      setApiKey(envKey);
      setApiKeyChecked(true);
      return;
    }
    let cancelled = false;
    configApi
      .getPublicConfig()
      .then((res) => {
        if (cancelled || !isMountedRef.current) return;
        if (res.ok && res.data?.mapsApiKey) {
          setApiKey(res.data.mapsApiKey);
        }
        setApiKeyChecked(true);
      })
      .catch(() => {
        if (!cancelled && isMountedRef.current) {
          setApiKeyChecked(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [envKey]);

  // Intercept Google Maps auth/billing failures (main.js calls window.gm_authFailure)
  useEffect(() => {
    if (!apiKey) return;
    const previousHandler = window.gm_authFailure;
    window.gm_authFailure = () => {
      if (isMountedRef.current) {
        setMapLoadError(
          'A chave do Google Maps não pôde ser autenticada neste domínio. Exibindo visualização alternativa dos outdoors.'
        );
      }
      if (typeof previousHandler === 'function') {
        try {
          previousHandler();
        } catch {
          // Ignore errors from chained handler
        }
      }
    };

    return () => {
      if (previousHandler !== undefined) {
        window.gm_authFailure = previousHandler;
      } else {
        delete window.gm_authFailure;
      }
    };
  }, [apiKey, retryKey]);

  const activeId = selectedPointId !== undefined ? selectedPointId : internalSelectedId;
  const activePoint = points.find((p) => p.id === activeId) ?? null;

  const firstValidPoint = points.find((p) => isValidLatLng(p.lat, p.lng));
  const defaultCenter =
    pickedCoords && isValidLatLng(pickedCoords.lat, pickedCoords.lng)
      ? { lat: pickedCoords.lat, lng: pickedCoords.lng }
      : firstValidPoint
        ? { lat: firstValidPoint.lat, lng: firstValidPoint.lng }
        : DEFAULT_CIMBAJU_COORDS;

  const handleSelect = useCallback(
    (pt: OutdoorPoint | null) => {
      if (!isMountedRef.current) return;
      setInternalSelectedId(pt ? pt.id : null);
      if (onSelectPoint) {
        try {
          onSelectPoint(pt);
        } catch {
          // Protect caller callback
        }
      }
    },
    [onSelectPoint]
  );

  const handleMapClick = useCallback(
    (ev: { detail?: { latLng?: { lat: number; lng: number } | null } }) => {
      if (!isMountedRef.current || !isGoogleMapsNamespaceReady()) return;
      try {
        const latLng = ev?.detail?.latLng;
        if (pickMode && onPickCoords && latLng && isValidLatLng(latLng.lat, latLng.lng)) {
          onPickCoords({
            lat: Number(latLng.lat.toFixed(6)),
            lng: Number(latLng.lng.toFixed(6)),
          });
        }
      } catch {
        // Ignore click errors during map teardown
      }
    },
    [pickMode, onPickCoords]
  );

  const handleRetryMap = () => {
    if (!isMountedRef.current) return;
    setMapLoadError(null);
    setRetryKey((prev) => prev + 1);
  };

  const countByStatus: Record<OutdoorAvailability, number> = {
    Disponível: points.filter((p) => p.availability === 'Disponível').length,
    Reservado: points.filter((p) => p.availability === 'Reservado').length,
    Ocupado: points.filter((p) => p.availability === 'Ocupado').length,
    'Em Manutenção': points.filter((p) => p.availability === 'Em Manutenção').length,
  };

  const legendItems: OutdoorAvailability[] =
    countByStatus['Em Manutenção'] > 0
      ? ['Disponível', 'Reservado', 'Ocupado', 'Em Manutenção']
      : ['Disponível', 'Reservado', 'Ocupado'];

  const renderVisualFallback = (reason?: string | null) => (
    <div className="flex h-full w-full flex-col justify-between bg-[#0D0D0F] p-5 overflow-y-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FF6600]/15 text-[#FF6600]">
            {reason ? (
              <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <MapPin className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-white">
              {reason
                ? 'Modo Visual Alternativo — Mapa de Outdoors'
                : apiKeyChecked
                  ? 'Painel de Coordenadas de Outdoors (Google Maps indisponível)'
                  : 'Carregando Mapa Interativo de Outdoors...'}
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              {reason ||
                `Consulte e gerencie os ${points.length} pontos georreferenciados abaixo enquanto o Google Maps não estiver ativo.`}
            </p>
          </div>
        </div>
        {apiKey && reason && (
          <button
            type="button"
            onClick={handleRetryMap}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#16161A] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Recarregar Mapa
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {points.slice(0, 9).map((point) => {
          const palette = OUTDOOR_PIN_STYLES[point.availability] || OUTDOOR_PIN_STYLES['Disponível'];
          const isSel = activeId === point.id;
          return (
            <button
              key={point.id}
              type="button"
              onClick={() => handleSelect(point)}
              className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                isSel
                  ? 'border-[#FF6600] bg-[#FF6600]/10'
                  : 'border-white/10 bg-[#141418] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-white">{point.code}</span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: palette.bg,
                    color: point.availability === 'Reservado' ? '#18181B' : '#FFFFFF',
                  }}
                >
                  {point.availability}
                </span>
              </div>
              <div className="mt-1 text-xs font-semibold text-zinc-100 line-clamp-1">
                {point.title}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400 line-clamp-1">
                {point.city} · {point.address}
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-zinc-500">
                <span>
                  {isValidLatLng(point.lat, point.lng)
                    ? `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`
                    : 'Sem coordenadas'}
                </span>
                <span className="text-zinc-200 font-semibold">
                  {showPrices ? formatBRL(point.bimonthlyPrice) : consultPriceLabel}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {points.length === 0 && (
        <div className="py-8 text-center text-xs text-zinc-400">
          Nenhum ponto de outdoor cadastrado para os filtros atuais.
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-xl border border-white/10 bg-[#121215] overflow-hidden">
      {/* Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-white">
          <MapPin className="h-4 w-4 text-[#FF6600] shrink-0" aria-hidden="true" />
          <span>Mapa Georreferenciado de Outdoors ({points.length} pontos)</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-200">
          {legendItems.map((st) => (
            <span
              key={st}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0A0A0A] px-2.5 py-1"
            >
              <span
                className="h-2.5 w-2.5 rounded-full inline-block shrink-0"
                style={{ backgroundColor: OUTDOOR_PIN_STYLES[st].bg }}
              />
              <span className="font-medium">{OUTDOOR_PIN_STYLES[st].shortLabel}</span>
              <span className="font-mono text-zinc-400 tabular-nums">
                ({countByStatus[st]})
              </span>
            </span>
          ))}
        </div>
      </div>

      {pickMode && (
        <div className="border-b border-[#FF6600]/30 bg-[#FF6600]/10 px-4 py-2 text-[11px] text-amber-200 flex items-center gap-2">
          <Navigation className="h-3.5 w-3.5 text-[#FF6600] shrink-0" aria-hidden="true" />
          <span>
            Modo de Posicionamento Ativo: clique em qualquer lugar do mapa para definir a latitude e longitude exatas do novo Outdoor.
          </span>
        </div>
      )}

      {/* Map Canvas */}
      <div ref={containerRef} className={`relative w-full ${heightClassName}`}>
        {!apiKey || mapLoadError ? (
          renderVisualFallback(mapLoadError)
        ) : (
          <MapErrorBoundary
            key={`map-boundary-${retryKey}`}
            onRuntimeError={(msg) => {
              if (isMountedRef.current) {
                setMapLoadError(
                  `Falha ao renderizar o Google Maps (${msg}). Exibindo lista visual segura dos pontos.`
                );
              }
            }}
            fallback={renderVisualFallback(
              'O Google Maps encontrou um erro ao carregar. Exibindo lista visual segura dos outdoors.'
            )}
          >
            <APIProvider
              apiKey={apiKey}
              libraries={['marker']}
              language="pt-BR"
              region="BR"
              onError={() => {
                if (isMountedRef.current) {
                  setMapLoadError(
                    'Não foi possível carregar o script do Google Maps (main.js). Exibindo visualização alternativa.'
                  );
                }
              }}
            >
              <GoogleMapCanvas
                mapId="DEMO_MAP_ID"
                defaultCenter={defaultCenter}
                defaultZoom={11}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={handleMapClick}
                style={{ width: '100%', height: '100%' }}
              >
                <SafeMapOverlayContent
                  points={points}
                  activePoint={activePoint}
                  activeId={activeId}
                  showPrices={showPrices}
                  consultPriceLabel={consultPriceLabel}
                  pickMode={pickMode}
                  pickedCoords={pickedCoords}
                  onSelect={handleSelect}
                  onQuickStatusChange={onQuickStatusChange}
                  onRequestReserve={onRequestReserve}
                />
              </GoogleMapCanvas>
            </APIProvider>
          </MapErrorBoundary>
        )}
      </div>
    </div>
  );
};
