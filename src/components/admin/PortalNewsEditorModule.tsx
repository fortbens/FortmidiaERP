import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Image as ImageIcon,
  Info,
  Loader2,
  Newspaper,
  Palette,
  Plus,
  Send,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { NEWS_SEALS, NEWS_TERRITORIES } from '../../data/initialData';
import { useFortMidia } from '../../context/FortMidiaContext';
import { aiApi, isApiOnlineStatus } from '../../services/api';
import {
  ChiefApprovalStatus,
  CimbajuCity,
  EditorialPauta,
  NewsSeal,
  SocialCreativeDraft,
} from '../../types/fortmidia';
import { MediaFrame } from '../MediaFrame';
import { ResolvedVideo } from '../ResolvedVideo';
import { FortNewsLogo, OFFICIAL_FORTNEWS_LOGO_URL } from '../FortMidiaLogo';
import {
  getArticlePosterUrl,
  getVideoEmbedUrl,
  getYouTubeThumbnailUrl,
  isVideoArticle,
} from '../../utils/videoEmbed';
import { IDEAL_ARTICLE_PHOTO_SPEC, processUploadedPhoto } from '../../utils/imageUpload';
import { isLocalVideoUri, reuploadLocalVideoToServer, uploadVideoFile } from '../../utils/videoUpload';
import { AudioArticleTranscriber } from './AudioArticleTranscriber';

interface PortalNewsEditorModuleProps {
  onOpenFortNewsPortal: () => void;
  onOpenMarketingStudio: (pautaId?: string) => void;
}

interface ExtractedDraft {
  title: string;
  summary: string;
  body: string;
  suggestedSeal: NewsSeal;
  city: CimbajuCity;
  imageUrl?: string;
  sources?: { title: string; uri: string }[];
  socialCreative?: SocialCreativeDraft;
}

const IMAGE_PRESETS = [
  { label: 'Estúdio Podcast', url: '/assets/aistudio/Microfone_dc305011.jpg' },
  { label: 'Outdoor Rodovia', url: '/assets/aistudio/outdoor_6fc8fbe7.jpg' },
  { label: 'Revista FortNews', url: '/assets/aistudio/Mockup_Revista_4c06e73a.jpg' },
  { label: 'Logo FortNews Oficial', url: OFFICIAL_FORTNEWS_LOGO_URL },
];

export const PortalNewsEditorModule: React.FC<PortalNewsEditorModuleProps> = ({
  onOpenFortNewsPortal,
  onOpenMarketingStudio,
}) => {
  const {
    pautas,
    teamMembers,
    activeAdminUserId,
    newsPortalSettings,
    updateNewsPortalSettings,
    addPauta,
    updatePautaContent,
    updatePautaSeal,
    deletePauta,
    chiefEditorApprovePauta,
    publishPautaToSite,
    unpublishPauta,
    apiSyncError,
  } = useFortMidia();

  const activeUser =
    teamMembers.find((m) => m.id === activeAdminUserId) ?? teamMembers[0];
  const isSuperAdmin =
    activeUser?.role === 'Super Admin / Diretoria' || activeUser?.hierarchyLevel === 1;
  const canDelete = isSuperAdmin || activeUser?.permissions?.canDelete === true;

  // AI Regional News Extractor state
  const [extractRegion, setExtractRegion] = useState<CimbajuCity>('Franco da Rocha');
  const [extractTopic, setExtractTopic] = useState(
    'Infraestrutura, obras, mobilidade, saúde ou segurança regional'
  );
  const [sourceHint, setSourceHint] = useState('');
  const [extractCount, setExtractCount] = useState(3);
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractNotice, setExtractNotice] = useState('');
  const [extractedDrafts, setExtractedDrafts] = useState<ExtractedDraft[]>([]);

  // Ticker AI quick refresh state
  const [tickerLoading, setTickerLoading] = useState(false);

  // Full Article Editor state (for creating new OR editing existing OR editing an AI-extracted draft)
  const [editingPautaId, setEditingPautaId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [city, setCity] = useState<CimbajuCity>('Franco da Rocha');
  const [seal, setSeal] = useState<NewsSeal>('Cidades');
  const [reporter, setReporter] = useState('Redação Portal FortNews');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('/assets/aistudio/Microfone_dc305011.jpg');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [videoUrl, setVideoUrl] = useState('');
  const [featured, setFeatured] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoMeta, setPhotoMeta] = useState<{
    fileName: string;
    width: number;
    height: number;
    sizeKb: number;
    storage?: 'server' | 'embedded';
    aspectWarning?: string;
  } | null>(null);
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<{
    fileName: string;
    sizeMb: number;
    storage: 'server' | 'local';
    serverError?: string;
  } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [isDraggingPhotoBtn, setIsDraggingPhotoBtn] = useState(false);
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const [isDraggingVideoBtn, setIsDraggingVideoBtn] = useState(false);
  const photoDragDepthRef = useRef(0);
  const videoDragDepthRef = useRef(0);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const editorSectionRef = useRef<HTMLElement | null>(null);
  const [pendingSources, setPendingSources] = useState<{ title: string; uri: string }[]>([]);
  const [pendingSocial, setPendingSocial] = useState<SocialCreativeDraft | undefined>(undefined);
  const [isAiOrigin, setIsAiOrigin] = useState(false);
  const [audioResetSignal, setAudioResetSignal] = useState(0);

  // List filters
  const [statusFilter, setStatusFilter] = useState<'Todas' | ChiefApprovalStatus>('Todas');
  const [cityFilter, setCityFilter] = useState<'Todas' | CimbajuCity>('Todas');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const chiefCandidates = teamMembers.filter(
    (m) =>
      m.active &&
      (m.role === 'Redator-Chefe' ||
        m.role === 'Super Admin / Diretoria' ||
        m.role === 'Administrador')
  );
  const defaultChief =
    chiefCandidates.find((m) => m.role === 'Redator-Chefe') || chiefCandidates[0];
  const [chiefName, setChiefName] = useState(defaultChief?.name || 'Emerson Carneiro');

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const publishedCount = useMemo(
    () => pautas.filter((p) => p.approvalStatus === 'Publicada no Site').length,
    [pautas]
  );
  const awaitingCount = useMemo(
    () =>
      pautas.filter(
        (p) =>
          p.approvalStatus === 'Aguardando Redator-Chefe' ||
          p.approvalStatus === 'Em Apuração'
      ).length,
    [pautas]
  );

  const filteredArticles = useMemo(
    () =>
      pautas.filter((p) => {
        const mStatus = statusFilter === 'Todas' || p.approvalStatus === statusFilter;
        const mCity = cityFilter === 'Todas' || p.city === cityFilter;
        return mStatus && mCity;
      }),
    [pautas, statusFilter, cityFilter]
  );

  const resetEditor = () => {
    setEditingPautaId(null);
    setTitle('');
    setCity('Franco da Rocha');
    setSeal('Cidades');
    setReporter('Redação Portal FortNews');
    setSummary('');
    setBody('');
    setImageUrl('/assets/aistudio/Microfone_dc305011.jpg');
    setMediaType('image');
    setVideoUrl('');
    setFeatured(false);
    setPhotoMeta(null);
    setPhotoError(null);
    setVideoMeta(null);
    setVideoError(null);
    setEditorError(null);
    setPendingSources([]);
    setPendingSocial(undefined);
    setIsAiOrigin(false);
    setAudioResetSignal((prev) => prev + 1);
  };

  const loadExistingIntoEditor = (art: EditorialPauta) => {
    setEditingPautaId(art.id);
    setTitle(art.title.toLocaleUpperCase('pt-BR'));
    setCity(art.city);
    setSeal(art.seal);
    setReporter(art.reporter);
    setSummary(art.summary);
    setBody(art.body);
    setImageUrl(art.imageUrl || getArticlePosterUrl(art) || '/assets/aistudio/Microfone_dc305011.jpg');
    setMediaType(isVideoArticle(art) ? 'video' : art.mediaType || 'image');
    setVideoUrl(art.videoUrl || '');
    setFeatured(Boolean(art.featured));
    setPhotoMeta(null);
    setPhotoError(null);
    setVideoMeta(null);
    setVideoError(null);
    setEditorError(null);
    setPendingSources(art.sourceUrls || []);
    setPendingSocial(art.socialCreative);
    setIsAiOrigin(Boolean(art.aiGenerated));
    flash(`Matéria "${art.title.slice(0, 42)}..." carregada no editor.`);
    editorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const loadExtractedDraftIntoEditor = (draft: ExtractedDraft) => {
    setEditingPautaId(null);
    setTitle(draft.title.toLocaleUpperCase('pt-BR'));
    setCity(draft.city);
    setSeal(draft.suggestedSeal);
    setReporter('Apuração Web IA · Revisão Editorial');
    setSummary(draft.summary);
    setBody(draft.body);
    setImageUrl(draft.imageUrl?.trim() || '/assets/aistudio/Microfone_dc305011.jpg');
    setMediaType('image');
    setVideoUrl('');
    setFeatured(false);
    setPhotoMeta(null);
    setPhotoError(null);
    setVideoMeta(null);
    setVideoError(null);
    setEditorError(null);
    setPendingSources(Array.isArray(draft.sources) ? draft.sources : []);
    setPendingSocial(draft.socialCreative);
    setIsAiOrigin(true);
    flash('Notícia regional extraída carregada no editor acima. Ajuste texto, selo ou mídia antes de publicar.');
    editorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleExtractRegionalNews = async () => {
    setExtractLoading(true);
    setExtractError('');
    setExtractNotice('');
    try {
      const res = await aiApi.scanNews<{
        articles?: ExtractedDraft[];
        notice?: string;
        aiError?: string;
        error?: string;
      }>({
        region: extractRegion,
        topic: extractTopic,
        sourceHint: sourceHint.trim(),
        count: extractCount,
      });
      if (!res.ok || !res.data) {
        setExtractError(res.error || 'Erro ao extrair notícias regionais.');
        return;
      }
      const list = Array.isArray(res.data.articles) ? res.data.articles : [];
      setExtractedDrafts(list);
      if (res.data.aiError || res.data.notice) {
        setExtractNotice(
          [res.data.notice, res.data.aiError ? `Detalhe Gemini: ${res.data.aiError}` : '']
            .filter(Boolean)
            .join(' ')
        );
      }
      if (list.length === 0) {
        setExtractError('Nenhuma notícia encontrada com esses critérios. Tente ampliar as palavras-chave.');
      } else {
        flash(
          res.data.notice
            ? `${list.length} matéria(s) extraída(s) ao vivo! (${res.data.notice})`
            : `${list.length} matéria(s) extraída(s) da região. Clique em "Editar Matéria" para revisar e publicar.`
        );
      }
    } catch {
      setExtractError('Não foi possível conectar ao servidor de extração IA.');
    } finally {
      setExtractLoading(false);
    }
  };

  const handleRefreshAiTicker = async () => {
    setTickerLoading(true);
    try {
      const res = await aiApi.generateTicker<{ items?: string[]; generatedAt?: string }>({
        region: extractRegion,
      });
      if (res.ok && Array.isArray(res.data?.items) && res.data.items.length > 0) {
        updateNewsPortalSettings({
          marqueeAiItems: res.data.items,
          marqueeTickerEnabled: true,
          marqueeUpdatedAt: res.data.generatedAt || 'Agora',
        });
        flash('Legenda Circulante do Jornal FortNews atualizada por IA.');
      }
    } catch {
      // Ignore silent fail
    } finally {
      setTickerLoading(false);
    }
  };

  const handleSaveArticle = (targetMode: 'approval_queue' | 'publish_now') => {
    setEditorError(null);

    if (videoUploading || photoUploading) {
      const waitMsg = 'Aguarde o envio da mídia concluir antes de enviar a matéria.';
      setEditorError(waitMsg);
      flash(waitMsg);
      return;
    }

    if (!title.trim()) {
      const msg = 'Preencha o Título da Manchete antes de enviar para o Redator-Chefe ou publicar.';
      setEditorError(msg);
      flash(msg);
      return;
    }

    const trimmedVideo = videoUrl.trim();
    const resolvedMediaType: 'image' | 'video' =
      mediaType === 'video' ? 'video' : 'image';

    if (resolvedMediaType === 'video' && !trimmedVideo) {
      const msg = 'Envie um arquivo de vídeo (Subir Vídeo) ou cole um link do YouTube, Vimeo ou MP4.';
      setEditorError(msg);
      flash(msg);
      return;
    }

    if (
      resolvedMediaType === 'video' &&
      isLocalVideoUri(trimmedVideo) &&
      targetMode === 'publish_now' &&
      isApiOnlineStatus()
    ) {
      const msg =
        'Este vídeo está salvo apenas localmente neste dispositivo e apareceria como tela preta em fortnews.com.br. Clique em "Reenviar ao Servidor", envie o MP4 novamente ou use um link YouTube/Vimeo antes de publicar.';
      setEditorError(msg);
      flash(msg);
      return;
    }

    const resolvedSummary = summary.trim() || title.trim();
    const resolvedBody = body.trim() || resolvedSummary;

    const nowStamp = `${new Date().toLocaleDateString('pt-BR')} · ${new Date().toLocaleTimeString(
      'pt-BR',
      { hour: '2-digit', minute: '2-digit' }
    )}`;

    const ytThumb = getYouTubeThumbnailUrl(trimmedVideo);
    const isDefaultPreset = IMAGE_PRESETS.some((p) => p.url === imageUrl);
    const resolvedImageUrl =
      resolvedMediaType === 'video' && ytThumb && (!imageUrl.trim() || isDefaultPreset)
        ? ytThumb
        : imageUrl.trim() || ytThumb || undefined;

    const targetApprovalStatus: ChiefApprovalStatus =
      targetMode === 'publish_now' ? 'Publicada no Site' : 'Aguardando Redator-Chefe';

    if (editingPautaId) {
      updatePautaContent(editingPautaId, {
        title: title.trim(),
        city,
        seal,
        reporter: reporter.trim() || 'Redação Portal FortNews',
        summary: resolvedSummary,
        body: resolvedBody,
        imageUrl: resolvedImageUrl,
        mediaType: resolvedMediaType,
        videoUrl: resolvedMediaType === 'video' ? trimmedVideo || undefined : undefined,
        featured,
        sourceUrls: pendingSources,
        socialCreative: pendingSocial,
        ...(targetMode === 'publish_now'
          ? {
              approvalStatus: 'Publicada no Site',
              status: 'Publicado',
              approvedBy: `${chiefName} (Editor-Chefe)`,
              publishedAt: nowStamp,
            }
          : {
              approvalStatus: 'Aguardando Redator-Chefe',
              status: 'Edição & Cortes',
            }),
      });
      if (statusFilter !== 'Todas' && statusFilter !== targetApprovalStatus) {
        setStatusFilter('Todas');
      }
      if (cityFilter !== 'Todas' && cityFilter !== city) {
        setCityFilter('Todas');
      }
      flash(
        targetMode === 'publish_now'
          ? resolvedMediaType === 'video'
            ? 'Matéria em VÍDEO atualizada e PUBLICADA no Portal FortNews e no site FortMídia!'
            : 'Matéria atualizada e PUBLICADA no Portal FortNews e no site FortMídia!'
          : resolvedMediaType === 'video'
            ? 'Matéria em VÍDEO atualizada e enviada para a esteira do Redator-Chefe!'
            : 'Edições salvas e enviadas para aprovação do Redator-Chefe.'
      );
      resetEditor();
      return;
    }

    addPauta({
      title: title.trim(),
      city,
      seal,
      format: 'Portal 24/7',
      reporter: reporter.trim() || 'Redação Portal FortNews',
      deadline: new Date().toLocaleDateString('pt-BR'),
      status: targetMode === 'publish_now' ? 'Publicado' : 'Edição & Cortes',
      approvalStatus: targetApprovalStatus,
      approvedBy:
        targetMode === 'publish_now' ? `${chiefName} (Editor-Chefe)` : undefined,
      publishedAt: targetMode === 'publish_now' ? nowStamp : undefined,
      summary: resolvedSummary,
      body: resolvedBody,
      imageUrl: resolvedImageUrl,
      mediaType: resolvedMediaType,
      videoUrl: resolvedMediaType === 'video' ? trimmedVideo || undefined : undefined,
      featured,
      aiGenerated: isAiOrigin,
      sourceUrls: pendingSources.length > 0 ? pendingSources : undefined,
      socialCreative: pendingSocial,
    });

    // Garante que a nova matéria fique imediatamente visível na esteira ao lado
    if (statusFilter !== 'Todas' && statusFilter !== targetApprovalStatus) {
      setStatusFilter('Todas');
    }
    if (cityFilter !== 'Todas' && cityFilter !== city) {
      setCityFilter('Todas');
    }

    flash(
      targetMode === 'publish_now'
        ? resolvedMediaType === 'video'
          ? 'Nova matéria em VÍDEO publicada imediatamente no Portal Jornal FortNews e na FortMídia!'
          : 'Nova matéria publicada imediatamente no Portal Jornal FortNews!'
        : resolvedMediaType === 'video'
          ? 'Matéria em VÍDEO enviada para a esteira do Redator-Chefe com sucesso!'
          : 'Matéria incluída e enviada para fila do Redator-Chefe.'
    );
    resetEditor();
  };

  const applyPhotoFile = async (file: File) => {
    setPhotoUploading(true);
    setPhotoError(null);
    try {
      const processed = await processUploadedPhoto(file);
      setImageUrl(processed.dataUrl);
      setPhotoMeta({
        fileName: processed.fileName,
        width: processed.width,
        height: processed.height,
        sizeKb: processed.sizeKb,
        storage: processed.storage,
        aspectWarning: processed.aspectWarning,
      });
      if (editingPautaId) {
        updatePautaContent(editingPautaId, { imageUrl: processed.dataUrl });
        flash(
          `Foto "${processed.fileName}" (${processed.width}×${processed.height} · ${processed.sizeKb} KB) aplicada e salva na matéria em edição!`
        );
      } else {
        flash(
          `Foto "${processed.fileName}" (${processed.width}×${processed.height} · ${processed.sizeKb} KB) carregada na capa da matéria!`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível carregar a foto selecionada.';
      setPhotoError(msg);
      flash(msg);
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await applyPhotoFile(file);
  };

  const isVideoFileCandidate = (file: File) =>
    file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(file.name);

  const isImageFileCandidate = (file: File) =>
    file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name);

  const handlePhotoDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    photoDragDepthRef.current = 0;
    setIsDraggingPhoto(false);
    setIsDraggingPhotoBtn(false);
    if (photoUploading || videoUploading) return;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (isVideoFileCandidate(file) && !isImageFileCandidate(file)) {
      await applyVideoFile(file);
      return;
    }
    await applyPhotoFile(file);
  };

  const applyVideoFile = async (file: File) => {
    setVideoUploading(true);
    setVideoUploadProgress(0);
    setVideoError(null);
    setEditorError(null);
    try {
      const uploaded = await uploadVideoFile(file, (pct) => setVideoUploadProgress(pct));
      setVideoUrl(uploaded.videoUrl);
      setMediaType('video');
      setVideoMeta({
        fileName: uploaded.fileName,
        sizeMb: uploaded.sizeMb,
        storage: uploaded.storage,
        serverError: uploaded.serverError,
      });

      const isPresetOrEmpty = !imageUrl.trim() || IMAGE_PRESETS.some((p) => p.url === imageUrl);
      const nextPoster = uploaded.posterDataUrl && isPresetOrEmpty ? uploaded.posterDataUrl : undefined;
      if (nextPoster) {
        setImageUrl(nextPoster);
      }

      if (editingPautaId) {
        updatePautaContent(editingPautaId, {
          mediaType: 'video',
          videoUrl: uploaded.videoUrl,
          ...(nextPoster ? { imageUrl: nextPoster } : {}),
        });
      }

      flash(
        uploaded.storage === 'server'
          ? `Vídeo "${uploaded.fileName}" (${uploaded.sizeMb} MB) enviado ao servidor e pronto para exibição em fortnews.com.br!`
          : `Atenção: o vídeo "${uploaded.fileName}" (${uploaded.sizeMb} MB) ficou salvo apenas neste navegador. Clique em "Reenviar ao Servidor" ou cole um link YouTube/Vimeo para reproduzir em fortnews.com.br.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível enviar o vídeo selecionado.';
      setVideoError(msg);
      flash(msg);
    } finally {
      setVideoUploading(false);
      setVideoUploadProgress(null);
    }
  };

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await applyVideoFile(file);
  };

  const handleVideoDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    videoDragDepthRef.current = 0;
    setIsDraggingVideo(false);
    setIsDraggingVideoBtn(false);
    if (videoUploading || photoUploading) return;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (isImageFileCandidate(file) && !isVideoFileCandidate(file)) {
      await applyPhotoFile(file);
      return;
    }
    await applyVideoFile(file);
  };

  const handleReuploadLocalVideo = async () => {
    if (!isLocalVideoUri(videoUrl) || videoUploading) return;

    setVideoUploading(true);
    setVideoUploadProgress(0);
    setVideoError(null);
    setEditorError(null);
    try {
      const result = await reuploadLocalVideoToServer(videoUrl, (pct) =>
        setVideoUploadProgress(pct)
      );
      if (!result.url) {
        const msg = result.error || 'Não foi possível reenviar este vídeo ao servidor.';
        setVideoError(msg);
        flash(msg);
        return;
      }

      setVideoUrl(result.url);
      setMediaType('video');
      setVideoMeta((prev) =>
        prev
          ? {
              ...prev,
              storage: 'server',
              serverError: undefined,
            }
          : null
      );

      if (editingPautaId) {
        updatePautaContent(editingPautaId, {
          mediaType: 'video',
          videoUrl: result.url,
        });
      }

      flash(
        'Vídeo reenviado ao servidor com sucesso! Agora ele já reproduz normalmente em fortnews.com.br.'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível reenviar este vídeo ao servidor.';
      setVideoError(msg);
      flash(msg);
    } finally {
      setVideoUploading(false);
      setVideoUploadProgress(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
            Portal de Notícias — Matérias, Extrator IA & Publicação
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Extraia notícias regionais com Inteligência Artificial para editar, crie matérias do zero, aprove como Redator-Chefe e publique direto no Jornal FortNews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefreshAiTicker}
            disabled={tickerLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#121215] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/5 cursor-pointer"
          >
            {tickerLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6600]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#FF6600]" />
            )}
            Atualizar Ticker IA
          </button>
          <button
            type="button"
            onClick={onOpenFortNewsPortal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir Jornal FortNews ({publishedCount} no ar)
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* BLOCO 1: EDITOR COMPLETO (INCLUIR / REDIGIR NOVA MATÉRIA) + MESA DE APROVAÇÃO & SITE */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Editor Completo */}
        <section
          ref={editorSectionRef}
          className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121215] p-5 sm:p-6 space-y-4 self-start"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-[#fa6607]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-white">
                {editingPautaId ? 'Editar Matéria Existente' : 'Incluir / Redigir Nova Matéria'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#fa6607]/40 bg-[#fa6607]/10 px-2.5 py-1 text-xs font-semibold text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview
              </button>
              {editingPautaId && (
                <button
                  type="button"
                  onClick={resetEditor}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  + Nova Matéria Limpa
                </button>
              )}
            </div>
          </div>

          <AudioArticleTranscriber
            city={city}
            resetSignal={audioResetSignal}
            onAppendText={(chunk) =>
              setBody((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk))
            }
            onApplyStructuredArticle={(art) => {
              if (art.title) setTitle(art.title.toLocaleUpperCase('pt-BR'));
              if (art.summary) setSummary(art.summary);
              if (art.body) setBody(art.body);
              if (art.suggestedSeal && NEWS_SEALS.includes(art.suggestedSeal as NewsSeal)) {
                setSeal(art.suggestedSeal as NewsSeal);
              }
              setIsAiOrigin(true);
            }}
            onFeedback={(msg) => flash(msg)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Selo / Editoria</label>
              <select
                value={seal}
                onChange={(e) => setSeal(e.target.value as NewsSeal)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {NEWS_SEALS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Território / Cidade</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value as CimbajuCity)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {NEWS_TERRITORIES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Título da Manchete (MAIÚSCULAS) *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.toLocaleUpperCase('pt-BR'))}
              placeholder="MANCHETE JORNALÍSTICA FORTE E DIRETA..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs font-semibold uppercase text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Resumo / Subtítulo (Linha Fina) *</label>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Resumo de 1 a 2 frases exibido na capa do Portal FortNews..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Texto Completo da Reportagem</label>
            <textarea
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Corpo completo da reportagem com detalhes locais, serviços ao cidadão e fontes..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white leading-relaxed"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Repórter / Assinatura</label>
              <input
                type="text"
                value={reporter}
                onChange={(e) => setReporter(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Editor-Chefe Responsável</label>
              <select
                value={chiefName}
                onChange={(e) => setChiefName(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
              >
                {chiefCandidates.length > 0 ? (
                  chiefCandidates.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))
                ) : (
                  <option value="Emerson Carneiro">Emerson Carneiro</option>
                )}
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-white/10 bg-[#0A0A0A] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-zinc-200">
                Formato de Mídia da Matéria (Foto ou Vídeo Padronizado)
              </label>
              <div className="inline-flex rounded-lg border border-white/15 bg-[#121215] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMediaType('image')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 cursor-pointer ${
                    mediaType === 'image' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                  }`}
                >
                  <ImageIcon className="h-3 w-3" />
                  Foto / Capa
                </button>
                <button
                  type="button"
                  onClick={() => setMediaType('video')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 cursor-pointer ${
                    mediaType === 'video' ? 'bg-[#FF6600] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Film className="h-3 w-3" />
                  Matéria em Vídeo
                </button>
              </div>
            </div>

            {mediaType === 'video' && (
              <div className="space-y-2.5 border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[11px] text-[#D4AF37]">
                    Arquivo de Vídeo (MP4/WebM/MOV) ou Link YouTube / Vimeo / Reels
                  </label>
                  {getYouTubeThumbnailUrl(videoUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        const thumb = getYouTubeThumbnailUrl(videoUrl);
                        if (thumb) setImageUrl(thumb);
                      }}
                      className="text-[11px] font-medium text-[#FF6600] hover:underline cursor-pointer"
                    >
                      Usar capa do YouTube
                    </button>
                  )}
                </div>

                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/*"
                  className="hidden"
                  onChange={handleUploadVideo}
                />

                {/* Live Video Preview + Drag & Drop Upload Box */}
                <div
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (videoUploading) return;
                    videoDragDepthRef.current += 1;
                    setIsDraggingVideo(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (videoUploading) return;
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                    if (!isDraggingVideo) setIsDraggingVideo(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    videoDragDepthRef.current = Math.max(0, videoDragDepthRef.current - 1);
                    if (videoDragDepthRef.current === 0) setIsDraggingVideo(false);
                  }}
                  onDrop={handleVideoDrop}
                  className={`relative overflow-hidden rounded-lg border transition-all ${
                    isDraggingVideo
                      ? 'border-[#fa6607] bg-[#fa6607]/15 ring-2 ring-[#fa6607]/40'
                      : 'border-white/15 bg-black'
                  }`}
                >
                  {videoUrl.trim() ? (
                    <>
                      <div className="aspect-video max-h-48 w-full bg-black">
                        {getVideoEmbedUrl(videoUrl) ? (
                          <iframe
                            src={getVideoEmbedUrl(videoUrl) || undefined}
                            title={title || 'Pré-visualização do vídeo'}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-full w-full border-0"
                          />
                        ) : (
                          <ResolvedVideo
                            src={videoUrl}
                            poster={imageUrl || getYouTubeThumbnailUrl(videoUrl) || undefined}
                            controls
                            playsInline
                            className="h-full w-full object-contain"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#121215] px-3 py-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium min-w-0 truncate ${
                            isLocalVideoUri(videoUrl) ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {isLocalVideoUri(videoUrl) ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          {videoMeta
                            ? `${videoMeta.fileName} (${videoMeta.sizeMb} MB · ${
                                videoMeta.storage === 'server' ? 'Servidor' : 'Somente local'
                              })`
                            : isLocalVideoUri(videoUrl)
                              ? 'Vídeo salvo apenas localmente (reenvie ao servidor)'
                              : videoUrl.includes('/uploads/videos/')
                                ? 'Vídeo hospedado no servidor e pronto no portal'
                                : 'Vídeo vinculado à matéria'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => videoInputRef.current?.click()}
                            disabled={videoUploading}
                            className="rounded bg-[#FF6600] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer disabled:opacity-60"
                          >
                            Trocar Vídeo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVideoUrl('');
                              setVideoMeta(null);
                              setVideoError(null);
                            }}
                            className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-white/5 cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      disabled={videoUploading}
                      className={`flex min-h-[8.5rem] w-full flex-col items-center justify-center gap-2 border-2 border-dashed p-4 text-center transition-all cursor-pointer disabled:opacity-60 ${
                        isDraggingVideo
                          ? 'border-[#fa6607] bg-[#fa6607]/15'
                          : 'border-[#fa6607]/45 bg-[#121216] hover:border-[#fa6607] hover:bg-[#fa6607]/[0.07]'
                      }`}
                    >
                      <span className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#fa6607]/25 hover:bg-[#e55a00]">
                        {videoUploading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        {videoUploading
                          ? videoUploadProgress !== null
                            ? `Enviando vídeo (${videoUploadProgress}%)...`
                            : 'Enviando vídeo...'
                          : isDraggingVideo
                            ? 'Solte o vídeo aqui'
                            : 'Selecionar Vídeo da Matéria'}
                      </span>
                      <span className="text-[11px] font-medium text-zinc-300">
                        {isDraggingVideo
                          ? 'Solte para iniciar o upload automaticamente'
                          : 'ou arraste e solte o vídeo aqui'}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        MP4, WebM ou MOV · Até 300 MB · Também aceita link YouTube / Vimeo abaixo
                      </span>
                    </button>
                  )}

                  {isDraggingVideo && videoUrl.trim() && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 bg-black/80 backdrop-blur-[2px] border-2 border-dashed border-[#fa6607] rounded-lg text-center px-4">
                      <Upload className="h-6 w-6 text-[#fa6607]" />
                      <span className="text-xs font-bold text-white">
                        Solte o novo vídeo aqui para substituir
                      </span>
                      <span className="text-[10px] text-zinc-300">
                        MP4, WebM ou MOV · Até 300 MB
                      </span>
                    </div>
                  )}
                </div>

                {(videoMeta?.storage === 'local' || isLocalVideoUri(videoUrl)) && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-200 leading-relaxed">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
                    <div className="space-y-2">
                      <div>
                        <strong className="font-semibold text-amber-100">
                          Vídeo salvo apenas localmente neste dispositivo:
                        </strong>{' '}
                        {videoMeta?.serverError
                          ? `${videoMeta.serverError} `
                          : 'O upload direto não foi gravado no servidor. '}
                        Para que o vídeo apareça para todos os visitantes em <strong>fortnews.com.br</strong> sem tela preta, reenvie ao servidor ou informe um link do <strong>YouTube, Vimeo ou Instagram Reels</strong>.
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isLocalVideoUri(videoUrl) && (
                          <button
                            type="button"
                            onClick={handleReuploadLocalVideo}
                            disabled={videoUploading}
                            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400 cursor-pointer disabled:opacity-60"
                          >
                            {videoUploading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Upload className="h-3 w-3" />
                            )}
                            {videoUploading && videoUploadProgress !== null
                              ? `Reenviando (${videoUploadProgress}%)...`
                              : 'Reenviar ao Servidor'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => videoInputRef.current?.click()}
                          disabled={videoUploading}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/15 cursor-pointer disabled:opacity-60"
                        >
                          Selecionar Arquivo MP4
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {videoError && (
                  <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
                    {videoError}
                  </div>
                )}

                <div className="flex gap-2">
                  {videoUrl.startsWith('data:video/') ||
                  isLocalVideoUri(videoUrl) ||
                  videoUrl.includes('/uploads/videos/') ? (
                    <div
                      className={`flex flex-1 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs min-w-0 ${
                        isLocalVideoUri(videoUrl)
                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                          : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      }`}
                    >
                      <span className="truncate">
                        {videoMeta
                          ? `${videoMeta.storage === 'server' ? 'Vídeo no servidor' : 'Vídeo local'}: ${videoMeta.fileName} (${videoMeta.sizeMb} MB)`
                          : isLocalVideoUri(videoUrl)
                            ? 'Vídeo local (clique em Reenviar ao Servidor ou troque o MP4)'
                            : 'Vídeo pronto no servidor para fortnews.com.br'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoUrl('');
                          setVideoMeta(null);
                        }}
                        className="shrink-0 text-[11px] font-semibold text-zinc-200 underline hover:text-white cursor-pointer"
                      >
                        Usar Link
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={videoUrl}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setVideoUrl(nextVal);
                        setVideoMeta(null);
                        setVideoError(null);
                        setEditorError(null);
                        if (nextVal.trim()) setMediaType('video');
                        const ytThumb = getYouTubeThumbnailUrl(nextVal);
                        const isPreset = IMAGE_PRESETS.some((p) => p.url === imageUrl);
                        if (ytThumb && (!imageUrl.trim() || isPreset)) {
                          setImageUrl(ytThumb);
                        }
                      }}
                      placeholder="https://youtube.com/watch?v=..., Vimeo, Reels ou MP4"
                      className="flex-1 rounded-lg border border-white/15 bg-[#121215] px-3 py-2 text-xs text-white"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!videoUploading) setIsDraggingVideoBtn(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                      if (!videoUploading) setIsDraggingVideoBtn(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingVideoBtn(false);
                    }}
                    onDrop={handleVideoDrop}
                    disabled={videoUploading}
                    title="Clique para selecionar ou arraste e solte um vídeo aqui"
                    className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-xs font-semibold cursor-pointer shrink-0 transition-all disabled:opacity-60 ${
                      isDraggingVideoBtn
                        ? 'border-[#fa6607] bg-[#fa6607] text-white ring-2 ring-[#fa6607]/40 scale-[1.02]'
                        : 'border-[#FF6600]/60 bg-[#FF6600]/12 text-[#FF6600] hover:bg-[#FF6600]/22'
                    }`}
                  >
                    {videoUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {videoUploading
                      ? videoUploadProgress !== null
                        ? `Enviando (${videoUploadProgress}%)...`
                        : 'Subindo Vídeo...'
                      : isDraggingVideoBtn
                        ? 'Solte o Vídeo'
                        : 'Subir Vídeo (ou arraste)'}
                  </button>
                </div>
              </div>
            )}

            {/* Guia Visual de Dimensões Ideais para Evitar Matérias Sem Foto ou Vídeo */}
            <div className="flex items-start gap-2.5 rounded-lg border border-[#FF6600]/30 bg-[#FF6600]/[0.07] px-3 py-2.5 text-[11px] text-zinc-300 leading-relaxed">
              <Info className="h-4 w-4 shrink-0 text-[#FF6600] mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <div className="font-semibold text-white">
                  Dimensões recomendadas para exibição correta no Portal FortNews e FortMídia:
                </div>
                <div>
                  • <strong className="text-zinc-100">Foto de Capa:</strong>{' '}
                  <span className="font-mono text-[#FF6600] font-semibold">1200×630 px</span> ou{' '}
                  <span className="font-mono text-[#FF6600] font-semibold">
                    {IDEAL_ARTICLE_PHOTO_SPEC.width}×{IDEAL_ARTICLE_PHOTO_SPEC.height} px
                  </span>{' '}
                  (horizontal 16:9 · {IDEAL_ARTICLE_PHOTO_SPEC.formats} · até {IDEAL_ARTICLE_PHOTO_SPEC.maxRecommendedMb} MB · mínimo {IDEAL_ARTICLE_PHOTO_SPEC.minWidth}×{IDEAL_ARTICLE_PHOTO_SPEC.minHeight} px). Evite colar links externos bloqueados — faça upload direto.
                </div>
                <div>
                  • <strong className="text-zinc-100">Matéria em Vídeo:</strong> prefira link do{' '}
                  <strong className="text-zinc-100">YouTube, Vimeo ou Reels</strong> (carrega em qualquer aparelho) ou arquivo <strong className="text-zinc-100">MP4 (H.264)</strong> enviado ao servidor + foto de capa horizontal.
                </div>
              </div>
            </div>

            <label className="block text-[11px] text-zinc-400">
              {mediaType === 'video'
                ? 'Imagem de Capa / Poster do Vídeo (1200×630 px ou 1280×720 px — padroniza o card no portal)'
                : 'Foto de Capa da Matéria (Upload, Arrastar & Soltar, URL ou Presets · Ideal: 1200×630 px ou 1280×720 px)'}
            </label>

            {/* Hidden File Input controlled via explicit button/dropzone */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadPhoto}
            />

            {/* Live Cover Photo Preview + Drag & Drop Upload Box */}
            <div
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (photoUploading) return;
                photoDragDepthRef.current += 1;
                setIsDraggingPhoto(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (photoUploading) return;
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                if (!isDraggingPhoto) setIsDraggingPhoto(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                photoDragDepthRef.current = Math.max(0, photoDragDepthRef.current - 1);
                if (photoDragDepthRef.current === 0) setIsDraggingPhoto(false);
              }}
              onDrop={handlePhotoDrop}
              className={`relative overflow-hidden rounded-lg border transition-all ${
                isDraggingPhoto
                  ? 'border-[#FF6600] bg-[#FF6600]/15 ring-2 ring-[#FF6600]/40'
                  : 'border-white/15 bg-[#121215]'
              }`}
            >
              {imageUrl.trim() ? (
                <div className="relative h-44 w-full bg-zinc-950">
                  <MediaFrame
                    src={imageUrl}
                    alt={title || 'Pré-visualização da foto de capa'}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute top-2 left-2 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
                    Arraste e solte uma foto aqui para trocar
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      {photoMeta
                        ? `${photoMeta.fileName} (${photoMeta.width}×${photoMeta.height} · ${photoMeta.sizeKb} KB)`
                        : imageUrl.startsWith('data:image/')
                          ? `Foto enviada do dispositivo (${Math.max(1, Math.round(imageUrl.length / 1024))} KB)`
                          : 'Capa pronta na matéria'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={photoUploading}
                        className="inline-flex items-center gap-1 rounded-md bg-[#FF6600] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer disabled:opacity-60"
                      >
                        {photoUploading ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Upload className="h-3 w-3" />
                        )}
                        {photoUploading ? 'Enviando...' : 'Trocar Foto'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl('');
                          setPhotoMeta(null);
                          setPhotoError(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-black/70 px-2 py-1 text-[11px] text-zinc-200 hover:bg-black cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        Remover
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={photoUploading}
                  className={`flex min-h-[9.5rem] w-full flex-col items-center justify-center gap-2.5 border-2 border-dashed p-4 text-center transition-all cursor-pointer ${
                    isDraggingPhoto
                      ? 'border-[#fa6607] bg-[#fa6607]/15'
                      : 'border-[#fa6607]/45 bg-[#121216] hover:border-[#fa6607] hover:bg-[#fa6607]/[0.07]'
                  }`}
                >
                  <span className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#fa6607]/25 hover:bg-[#e55a00]">
                    {photoUploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {photoUploading
                      ? 'Otimizando e carregando foto...'
                      : isDraggingPhoto
                        ? 'Solte a foto aqui'
                        : 'Selecionar Foto de Capa'}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-300">
                    {isDraggingPhoto
                      ? 'Solte para aplicar automaticamente na capa'
                      : 'ou arraste e solte a imagem aqui'}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    JPG, PNG ou WebP · Otimização automática para publicação no Portal
                  </span>
                </button>
              )}

              {isDraggingPhoto && imageUrl.trim() && (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 bg-black/80 backdrop-blur-[2px] border-2 border-dashed border-[#fa6607] rounded-lg text-center px-4">
                  <Upload className="h-6 w-6 text-[#fa6607]" />
                  <span className="text-xs font-bold text-white">
                    Solte a foto aqui para aplicar na capa da matéria
                  </span>
                  <span className="text-[10px] text-zinc-300">
                    JPG, PNG ou WebP · Otimização automática
                  </span>
                </div>
              )}
            </div>

            {photoMeta?.aspectWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
                <span>{photoMeta.aspectWarning}</span>
              </div>
            )}

            {photoError && (
              <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
                {photoError}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {IMAGE_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => {
                    setImageUrl(preset.url);
                    setPhotoMeta(null);
                    setPhotoError(null);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                    imageUrl === preset.url
                      ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600]'
                      : 'border-white/10 bg-[#121215] text-zinc-400 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              {imageUrl.startsWith('data:image/') ? (
                <div className="flex flex-1 items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 min-w-0">
                  <span className="truncate">
                    Foto local carregada{' '}
                    {photoMeta
                      ? `· ${photoMeta.fileName} (${photoMeta.sizeKb} KB)`
                      : `(${Math.max(1, Math.round(imageUrl.length / 1024))} KB)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      setPhotoMeta(null);
                    }}
                    className="shrink-0 text-[11px] font-semibold text-zinc-200 underline hover:text-white cursor-pointer"
                  >
                    Colar URL
                  </button>
                </div>
              ) : (
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setPhotoMeta(null);
                    setPhotoError(null);
                  }}
                  placeholder="Cole uma URL de imagem (https://...) ou clique em Foto"
                  className="flex-1 rounded-lg border border-white/15 bg-[#121215] px-3 py-2 text-xs text-white"
                />
              )}
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!photoUploading) setIsDraggingPhotoBtn(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                  if (!photoUploading) setIsDraggingPhotoBtn(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingPhotoBtn(false);
                }}
                onDrop={handlePhotoDrop}
                disabled={photoUploading}
                title="Clique para selecionar ou arraste e solte uma foto aqui"
                className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-xs font-semibold cursor-pointer shrink-0 transition-all disabled:opacity-60 ${
                  isDraggingPhotoBtn
                    ? 'border-[#fa6607] bg-[#fa6607] text-white ring-2 ring-[#fa6607]/40 scale-[1.02]'
                    : 'border-[#FF6600]/60 bg-[#FF6600]/15 text-[#FF6600] hover:bg-[#FF6600]/25'
                }`}
              >
                {photoUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {photoUploading
                  ? 'Subindo...'
                  : isDraggingPhotoBtn
                    ? 'Solte a Foto'
                    : 'Subir Foto (ou arraste)'}
              </button>
            </div>
          </div>

          {/* Opção de Destaque na Capa do Site */}
          <label
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
              featured
                ? 'border-amber-400/50 bg-amber-500/10'
                : 'border-white/10 bg-[#0A0A0A] hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Star
                className={`h-4 w-4 shrink-0 ${
                  featured ? 'fill-amber-400 text-amber-400' : 'text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Deixar matéria em destaque no site
                </div>
                <div className="text-[11px] text-zinc-400">
                  Posiciona esta matéria na manchete principal da capa no FortNews e no FortMídia.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="h-4 w-4 accent-[#fa6607] shrink-0"
            />
          </label>

          {(editorError || apiSyncError) && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {editorError || apiSyncError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#fa6607]/45 bg-[#fa6607]/10 px-4 py-2.5 text-xs font-semibold text-[#fa6607] hover:bg-[#fa6607]/20 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Pré-visualizar (Preview)
            </button>
            <button
              type="button"
              disabled={videoUploading || photoUploading}
              onClick={() => handleSaveArticle('approval_queue')}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0A0A0A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5 cursor-pointer disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5 text-[#D4AF37]" />
              {videoUploading ? 'Enviando Vídeo...' : 'Enviar p/ Redator-Chefe'}
            </button>
            <button
              type="button"
              disabled={videoUploading || photoUploading}
              onClick={() => handleSaveArticle('publish_now')}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              {videoUploading ? 'Aguarde o Vídeo...' : 'Aprovar & Publicar no Site'}
            </button>
          </div>
        </section>

        {/* Lista & Mesa de Aprovação */}
        <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121215] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Matérias do Portal ({filteredArticles.length})
              </h2>
              <p className="text-[11px] text-zinc-400">
                {publishedCount} publicadas no ar · {awaitingCount} aguardando aprovação
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filtrar matérias por status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'Todas' | ChiefApprovalStatus)}
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] text-white"
              >
                <option value="Todas">Todos Status</option>
                <option value="Publicada no Site">Publicada no Site</option>
                <option value="Aguardando Redator-Chefe">Aguardando Redator-Chefe</option>
                <option value="Aprovada pelo Redator-Chefe">Aprovada (Fora do Ar)</option>
                <option value="Em Apuração">Em Apuração</option>
              </select>
              <select
                aria-label="Filtrar matérias por território"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value as 'Todas' | CimbajuCity)}
                className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] text-white"
              >
                <option value="Todas">Todas Regiões</option>
                {NEWS_TERRITORIES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
            {filteredArticles.map((art) => {
              const isPublished = art.approvalStatus === 'Publicada no Site';
              return (
                <div
                  key={art.id}
                  className="rounded-xl border border-white/10 bg-[#0A0A0A] p-4 space-y-3"
                >
                  <div className="flex gap-3 min-w-0">
                    {(() => {
                      const artIsVideo = isVideoArticle(art);
                      const artPoster = getArticlePosterUrl(art);
                      if (!artPoster && !artIsVideo) return null;
                      return (
                        <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-950">
                          {artPoster ? (
                            <MediaFrame
                              src={artPoster}
                              alt={art.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-900 to-black text-[#FF6600]">
                              <Film className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                          {artIsVideo && (
                            <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold text-[#FF6600]">
                              ▶ VÍDEO
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`font-semibold ${
                            isPublished ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {art.approvalStatus}
                        </span>
                        <span className="text-zinc-500">{art.city}</span>
                      </div>
                      <h3 className="mt-1 font-display text-sm font-bold text-white leading-snug break-words">
                        {art.title}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-400 line-clamp-2">{art.summary}</p>
                      {isLocalVideoUri(art.videoUrl) && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          Vídeo salvo só localmente — clique em Editar para reenviar ao servidor
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <select
                      aria-label={`Selo da matéria ${art.title}`}
                      value={art.seal}
                      onChange={(e) => updatePautaSeal(art.id, e.target.value as NewsSeal)}
                      className="rounded-lg border border-white/15 bg-[#121215] px-2.5 py-1 text-[11px] font-medium text-[#D4AF37]"
                    >
                      {NEWS_SEALS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !art.featured;
                          updatePautaContent(art.id, { featured: next });
                          flash(
                            next
                              ? `Matéria "${art.title.slice(0, 38)}..." marcada como DESTAQUE na capa do site.`
                              : `Matéria "${art.title.slice(0, 38)}..." removida dos destaques da capa.`
                          );
                        }}
                        title={
                          art.featured
                            ? 'Remover matéria do destaque no site'
                            : 'Colocar matéria em destaque na capa do site'
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                          art.featured
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                            : 'border-white/15 bg-[#121215] text-zinc-400 hover:text-amber-300 hover:border-amber-400/40'
                        }`}
                      >
                        <Star
                          className={`h-3 w-3 ${art.featured ? 'fill-amber-300 text-amber-300' : ''}`}
                          aria-hidden="true"
                        />
                        {art.featured ? 'Em Destaque' : 'Destacar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => loadExistingIntoEditor(art)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/5 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" />
                        Editar
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenMarketingStudio(art.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 px-2.5 py-1 text-[11px] font-medium text-[#FF6600] hover:bg-[#FF6600]/20 cursor-pointer"
                      >
                        <Palette className="h-3 w-3" />
                        Criar Arte
                      </button>

                      {isPublished ? (
                        <button
                          type="button"
                          onClick={() => unpublishPauta(art.id)}
                          className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/5 cursor-pointer"
                        >
                          Retirar do Ar
                        </button>
                      ) : art.approvalStatus === 'Aprovada pelo Redator-Chefe' ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isLocalVideoUri(art.videoUrl) && isApiOnlineStatus()) {
                              loadExistingIntoEditor(art);
                              const msg =
                                'Esta matéria usa um vídeo salvo apenas localmente. Clique em "Reenviar ao Servidor" ou selecione o MP4 novamente antes de publicar.';
                              setEditorError(msg);
                              flash(msg);
                              return;
                            }
                            publishPautaToSite(art.id);
                            flash(`"${art.title.slice(0, 35)}..." publicada no Portal FortNews!`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          Publicar Agora
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (isLocalVideoUri(art.videoUrl) && isApiOnlineStatus()) {
                              loadExistingIntoEditor(art);
                              const msg =
                                'Esta matéria usa um vídeo salvo apenas localmente. Clique em "Reenviar ao Servidor" ou selecione o MP4 novamente antes de publicar.';
                              setEditorError(msg);
                              flash(msg);
                              return;
                            }
                            chiefEditorApprovePauta(art.id, chiefName, true);
                            flash(`Aprovada por ${chiefName} e publicada no Portal FortNews!`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#fa6607] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          Aprovar &amp; Publicar
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            deletePauta(art.id);
                            flash('Matéria removida pelo administrador.');
                          }}
                          aria-label={`Excluir matéria ${art.title}`}
                          className="inline-flex items-center rounded-lg border border-red-500/30 p-1 text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* BLOCO 2: EXTRATOR REGIONAL DE NOTÍCIAS POR IA (SEGUNDA TABELA) */}
      <section className="rounded-xl border border-[#fa6607]/30 bg-[#121215] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Bot className="h-5 w-5 text-[#fa6607] shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Extrator Regional de Notícias por IA (Google Search ao Vivo)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Puxa fatos reais da cidade ou portal escolhido e abre no editor acima para você revisar linha por linha antes de publicar.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <label className="block text-[11px] text-zinc-400 mb-1">Região / Cidade</label>
            <select
              value={extractRegion}
              onChange={(e) => setExtractRegion(e.target.value as CimbajuCity)}
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            >
              {NEWS_TERRITORIES.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4">
            <label className="block text-[11px] text-zinc-400 mb-1">Tema ou Palavras-chave</label>
            <input
              type="text"
              value={extractTopic}
              onChange={(e) => setExtractTopic(e.target.value)}
              placeholder="Ex: Rodovia, Prefeitura, CPTM, Hospital..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block text-[11px] text-zinc-400 mb-1">
              Portal / Link de Referência (Opcional)
            </label>
            <input
              type="text"
              value={sourceHint}
              onChange={(e) => setSourceHint(e.target.value)}
              placeholder="Ex: prefeitura, agência oficial ou portal regional..."
              className="w-full rounded-lg border border-white/15 bg-[#0A0A0A] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="lg:col-span-2 flex items-end gap-2">
            <select
              aria-label="Quantidade de notícias"
              value={extractCount}
              onChange={(e) => setExtractCount(Number(e.target.value))}
              className="w-16 rounded-lg border border-white/15 bg-[#0A0A0A] px-2 py-2 text-xs text-white"
            >
              <option value={1}>1x</option>
              <option value={2}>2x</option>
              <option value={3}>3x</option>
              <option value={4}>4x</option>
            </select>
            <button
              type="button"
              disabled={extractLoading}
              onClick={handleExtractRegionalNews}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {extractLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {extractLoading ? 'Extraindo...' : 'Extrair Agora'}
            </button>
          </div>
        </div>

        {extractError && (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300 break-words">
            {extractError}
          </div>
        )}

        {extractNotice && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 break-words">
            {extractNotice}
          </div>
        )}

        {extractedDrafts.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <div className="text-xs font-semibold text-zinc-300">
              Matérias Extraídas ({extractedDrafts.length}) — Escolha uma para abrir no editor acima:
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {extractedDrafts.map((draft, i) => {
                const draftSources = Array.isArray(draft.sources) ? draft.sources : [];
                return (
                <div
                  key={`ext-${i}`}
                  className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0A0A0A] p-4 space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#D4AF37]">{draft.suggestedSeal}</span>
                      <span className="text-zinc-500">{draft.city}</span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-white leading-snug">
                      {draft.title}
                    </h3>
                    <p className="text-xs text-zinc-400 line-clamp-3">{draft.summary}</p>
                    {draftSources.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {draftSources.slice(0, 2).map((src, si) => (
                          <a
                            key={si}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:underline truncate max-w-[160px]"
                          >
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                            {src.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => loadExtractedDraftIntoEditor(draft)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6600] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#FF5500] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar Matéria
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Article Live Preview Modal (FortNews Layout) */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-white text-zinc-900 shadow-2xl">
            {/* FortNews Orange Header Bar */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-orange-200 bg-[#fa6607] px-5 py-3 text-white">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                  <FortNewsLogo onLightSurface className="h-7" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider">
                  Pré-visualização da Matéria · Portal FortNews
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Fechar pré-visualização"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-black/20 text-white hover:bg-black/35 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <span className="rounded bg-[#fa6607] px-2.5 py-0.5 text-white">{seal}</span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-700">{city}</span>
                <span className="text-zinc-400">·</span>
                <span className="font-normal normal-case text-zinc-500">
                  {new Date().toLocaleDateString('pt-BR')}
                </span>
              </div>

              <h3
                id="article-preview-title"
                className="font-display text-2xl sm:text-3xl font-extrabold leading-tight text-zinc-950"
              >
                {title.trim() || 'Título da Manchete (preencha no editor)'}
              </h3>

              <p className="text-sm sm:text-base leading-relaxed text-zinc-600 border-l-4 border-[#fa6607] pl-4">
                {summary.trim() || 'Resumo / linha-fina da reportagem exibida na capa do Portal FortNews.'}
              </p>

              <div className="text-xs text-zinc-500">
                Por <strong className="text-zinc-800">{reporter || 'Redação Portal FortNews'}</strong> ·
                Revisão Editorial: {chiefName}
              </div>

              {(mediaType === 'video' || Boolean(videoUrl.trim())) && videoUrl.trim() ? (
                <div className="overflow-hidden rounded-xl border border-zinc-200 bg-black aspect-video">
                  {getVideoEmbedUrl(videoUrl) ? (
                    <iframe
                      src={getVideoEmbedUrl(videoUrl) || undefined}
                      title={title || 'Pré-visualização do vídeo'}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  ) : (
                    <ResolvedVideo
                      src={videoUrl}
                      poster={imageUrl || getYouTubeThumbnailUrl(videoUrl) || undefined}
                      controls
                      playsInline
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
              ) : (
                imageUrl && (
                  <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 aspect-[16/9]">
                    <MediaFrame
                      src={imageUrl}
                      alt={title || 'Capa da matéria'}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )
              )}

              <div className="space-y-3 text-sm leading-relaxed text-zinc-800">
                {(body.trim() || summary.trim() || 'Escreva o corpo completo da matéria no editor para visualizar os parágrafos formatados aqui.')
                  .split(/\n\s*\n/)
                  .filter(Boolean)
                  .map((para, idx) => (
                    <p key={idx}>{para.trim()}</p>
                  ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  Voltar ao Editor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewOpen(false);
                    handleSaveArticle('publish_now');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#fa6607] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Aprovar &amp; Publicar Agora
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
