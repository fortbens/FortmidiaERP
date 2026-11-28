import React, { useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { aiApi } from '../../services/api';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionResultList {
  readonly length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

interface BrowserSpeechRecognitionEvent {
  readonly resultIndex: number;
  readonly results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognitionErrorEvent {
  readonly error: string;
  readonly message?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Falha ao converter o áudio selecionado.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de áudio.'));
    reader.readAsDataURL(blob);
  });
}

function formatTimer(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export interface StructuredAudioArticle {
  title: string;
  summary: string;
  body: string;
  suggestedSeal?: string;
}

interface AudioArticleTranscriberProps {
  city?: string;
  onAppendText: (text: string) => void;
  onApplyStructuredArticle?: (article: StructuredAudioArticle) => void;
  onFeedback?: (message: string) => void;
  resetSignal?: number;
}

export const AudioArticleTranscriber: React.FC<AudioArticleTranscriberProps> = ({
  city,
  onAppendText,
  onApplyStructuredArticle,
  onFeedback,
  resetSignal = 0,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveVoiceActive, setLiveVoiceActive] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioMimeType, setAudioMimeType] = useState('audio/webm');
  const [audioFileName, setAudioFileName] = useState('');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeMode, setTranscribeMode] = useState<'auto' | 'article' | 'text' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const isRecordingRef = useRef(false);
  const liveCapturedAnyRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);
  const onAppendTextRef = useRef(onAppendText);
  const onFeedbackRef = useRef(onFeedback);
  const cityRef = useRef(city);

  useEffect(() => {
    onAppendTextRef.current = onAppendText;
    onFeedbackRef.current = onFeedback;
    cityRef.current = city;
  }, [onAppendText, onFeedback, city]);

  const stopTracksAndTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const stopSpeechRecognition = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setLiveVoiceActive(false);
    setInterimText('');
  };

  const clearAll = () => {
    isRecordingRef.current = false;
    stopSpeechRecognition();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    stopTracksAndTimer();
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    setAudioBase64(null);
    setAudioFileName('');
    setAudioPreviewUrl(null);
    setErrorMsg(null);
    setLastTranscript('');
    setInterimText('');
  };

  useEffect(() => {
    if (resetSignal > 0) {
      clearAll();
    }
  }, [resetSignal]);

  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      stopSpeechRecognition();
      stopTracksAndTimer();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const runServerTranscription = async (
    base64: string,
    mimeType: string,
    formatAsArticle: boolean,
    modeLabel: 'auto' | 'article' | 'text'
  ) => {
    setTranscribing(true);
    setTranscribeMode(modeLabel);
    setErrorMsg(null);
    try {
      const res = await aiApi.transcribeAudio({
        audioBase64: base64,
        mimeType,
        city: cityRef.current,
        formatAsArticle,
      });

      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Não foi possível transcrever o áudio.');
        return;
      }

      const transcriptText = (res.data.transcript || '').trim();
      if (transcriptText) {
        setLastTranscript(transcriptText);
      }

      if (formatAsArticle && res.data.article && onApplyStructuredArticle) {
        onApplyStructuredArticle(res.data.article);
        onFeedbackRef.current?.(
          'Áudio transcrito e estruturado em manchete, resumo e texto da matéria!'
        );
      } else if (transcriptText) {
        onAppendTextRef.current(transcriptText);
        onFeedbackRef.current?.(
          'Áudio transcrito automaticamente e inserido no texto da matéria!'
        );
      } else {
        setErrorMsg('A transcrição retornou vazia. Tente gravar mais próximo ao microfone.');
      }
    } catch {
      setErrorMsg('Não foi possível conectar à API de transcrição de áudio.');
    } finally {
      setTranscribing(false);
      setTranscribeMode(null);
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    setInterimText('');
    liveCapturedAnyRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    const hasMediaRecorder =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!SpeechCtor && !hasMediaRecorder) {
      setErrorMsg(
        'Seu navegador não suporta gravação de voz direta. Use o botão "Subir Áudio" (MP3, OGG, M4A ou WAV).'
      );
      return;
    }

    let startedAny = false;

    // 1. Start Audio Recording via MediaRecorder (for playback + automatic server AI fallback)
    if (hasMediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const candidateTypes = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/ogg;codecs=opus',
          'audio/mp4',
        ];
        const chosenType = candidateTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
        const recorder = chosenType
          ? new MediaRecorder(stream, { mimeType: chosenType })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          stopTracksAndTimer();
          setIsRecording(false);
          isRecordingRef.current = false;

          const rawMime = recorder.mimeType || chosenType || 'audio/webm';
          const cleanMime = rawMime.split(';')[0].trim() || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: cleanMime });

          if (blob.size === 0) {
            if (!liveCapturedAnyRef.current) {
              setErrorMsg('Nenhum áudio foi captado. Verifique o microfone e tente novamente.');
            }
            return;
          }

          if (blob.size > 16 * 1024 * 1024) {
            setErrorMsg('O áudio gravado excedeu 16 MB. Faça gravações mais curtas.');
            return;
          }

          try {
            const b64 = await blobToBase64(blob);
            if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
            const url = URL.createObjectURL(blob);
            previewUrlRef.current = url;
            setAudioBase64(b64);
            setAudioMimeType(cleanMime);
            setAudioFileName(
              `Gravacao-voz-${new Date().toLocaleTimeString('pt-BR').replace(/:/g, '-')}.webm`
            );
            setAudioPreviewUrl(url);

            // Automatic transcription fallback via Audio API if live Web Speech API didn't emit text
            if (!liveCapturedAnyRef.current) {
              await runServerTranscription(b64, cleanMime, false, 'auto');
            } else {
              onFeedbackRef.current?.(
                'Gravação finalizada! O texto ditado já foi inserido na matéria.'
              );
            }
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar o áudio gravado.');
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        startedAny = true;
      } catch {
        if (!SpeechCtor) {
          setErrorMsg(
            'Permissão do microfone negada ou dispositivo indisponível. Libere o microfone ou use "Subir Áudio".'
          );
          return;
        }
      }
    }

    // 2. Start Live Web Speech API (pt-BR) for instant real-time transcription into the text field
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.lang = 'pt-BR';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
          let interim = '';
          let finalSegment = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const text = result?.[0]?.transcript || '';
            if (result.isFinal) {
              finalSegment += text;
            } else {
              interim += text;
            }
          }
          setInterimText(interim.trim());
          const cleanFinal = finalSegment.trim();
          if (cleanFinal) {
            liveCapturedAnyRef.current = true;
            setLastTranscript((prev) => (prev ? `${prev} ${cleanFinal}` : cleanFinal));
            onAppendTextRef.current(cleanFinal);
          }
        };

        recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setLiveVoiceActive(false);
            if (!startedAny) {
              setErrorMsg(
                'Permissão do microfone negada. Libere o microfone no navegador ou use "Subir Áudio".'
              );
              setIsRecording(false);
              isRecordingRef.current = false;
              stopTracksAndTimer();
            }
          }
        };

        recognition.onend = () => {
          // Auto-restart Web Speech API if browser paused due to brief silence while still recording
          if (isRecordingRef.current && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              setLiveVoiceActive(false);
            }
          } else {
            setLiveVoiceActive(false);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setLiveVoiceActive(true);
        startedAny = true;
      } catch {
        setLiveVoiceActive(false);
      }
    }

    if (!startedAny) {
      setErrorMsg('Não foi possível iniciar o microfone. Verifique as permissões do navegador.');
      return;
    }

    isRecordingRef.current = true;
    setRecordingSeconds(0);
    setIsRecording(true);
    timerRef.current = window.setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
  };

  const handleStopRecording = () => {
    isRecordingRef.current = false;
    stopSpeechRecognition();

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracksAndTimer();
      setIsRecording(false);
      if (liveCapturedAnyRef.current) {
        onFeedbackRef.current?.('Ditado por voz encerrado e transcrito no campo de texto!');
      }
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    if (file.size > 16 * 1024 * 1024) {
      setErrorMsg('O arquivo de áudio ultrapassa o limite de 16 MB.');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const inferredMime =
      file.type && file.type.startsWith('audio/')
        ? file.type.split(';')[0]
        : ext === 'ogg' || ext === 'opus'
          ? 'audio/ogg'
          : ext === 'm4a' || ext === 'mp4'
            ? 'audio/mp4'
            : ext === 'wav'
              ? 'audio/wav'
              : ext === 'aac'
                ? 'audio/aac'
                : ext === 'webm'
                  ? 'audio/webm'
                  : 'audio/mpeg';

    try {
      const b64 = await blobToBase64(file);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(file);
      previewUrlRef.current = url;
      setAudioBase64(b64);
      setAudioMimeType(inferredMime);
      setAudioFileName(file.name);
      setAudioPreviewUrl(url);
      setLastTranscript('');

      // Automatically transcribe uploaded audio straight into the article text field
      await runServerTranscription(b64, inferredMime, false, 'auto');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível ler o áudio.');
    }
  };

  return (
    <div className="rounded-xl border border-[#fa6607]/35 bg-gradient-to-br from-[#fa6607]/10 via-[#0E0E12] to-[#0A0A0C] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              isRecording ? 'bg-red-600 text-white animate-pulse' : 'bg-[#fa6607]/15 text-[#fa6607]'
            }`}
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">
              Gravação de Voz &amp; Transcrição Automática
            </div>
            <p className="text-[11px] text-zinc-400">
              Fale no microfone ou suba um áudio (WhatsApp OGG, MP3, M4A, WAV) para transcrever direto no texto da matéria.
            </p>
          </div>
        </div>

        {(audioPreviewUrl || lastTranscript) && !isRecording && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/5 cursor-pointer"
          >
            <X className="h-3 w-3" />
            Limpar
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.ogg,.opus,.m4a,.mp3,.wav,.webm,.aac"
        className="hidden"
        onChange={handleUploadAudioFile}
      />

      <div className="flex flex-wrap gap-2">
        {isRecording ? (
          <button
            type="button"
            onClick={handleStopRecording}
            className="flex-1 min-w-[185px] inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            Parar Gravação ·{' '}
            <span className="font-mono tabular-nums">{formatTimer(recordingSeconds)}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={transcribing}
            onClick={handleStartRecording}
            className="flex-1 min-w-[185px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#fa6607] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            Gravar Áudio e Transcrever
          </button>
        )}

        <button
          type="button"
          disabled={isRecording || transcribing}
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 min-w-[175px] inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#121216] px-3.5 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/5 disabled:opacity-60 cursor-pointer"
        >
          <FileAudio className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
          Subir Áudio (WhatsApp / MP3)
        </button>
      </div>

      {/* Live Speech Recognition Status Bar */}
      {isRecording && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-100 space-y-1">
          <div className="flex items-center gap-2 font-semibold">
            <Volume2 className="h-3.5 w-3.5 text-red-300 animate-pulse shrink-0" aria-hidden="true" />
            <span>
              {liveVoiceActive
                ? 'Ouvindo e transcrevendo ao vivo para o texto da matéria...'
                : 'Gravando áudio... Ao parar, a transcrição será inserida automaticamente no texto.'}
            </span>
          </div>
          {interimText && (
            <p className="text-zinc-200 italic truncate">&ldquo;{interimText}&rdquo;</p>
          )}
        </div>
      )}

      {/* Automatic Transcription Spinner */}
      {transcribing && (
        <div className="flex items-center gap-2 rounded-lg border border-[#fa6607]/40 bg-[#fa6607]/15 px-3 py-2 text-xs font-medium text-orange-100">
          <Loader2 className="h-4 w-4 animate-spin text-[#fa6607] shrink-0" aria-hidden="true" />
          <span>
            {transcribeMode === 'article'
              ? 'Estruturando manchete, resumo e texto completo a partir do áudio...'
              : 'Transcrevendo áudio automaticamente para o campo de texto da matéria...'}
          </span>
        </div>
      )}

      {/* Recorded/Uploaded Audio Player + Optional AI Structuring Actions */}
      {audioPreviewUrl && !isRecording && (
        <div className="space-y-2.5 rounded-lg border border-white/10 bg-[#0A0A0A] p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
            <span className="truncate font-medium">
              {audioFileName || 'Áudio gravado'}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-zinc-500">
              {audioMimeType}
            </span>
          </div>
          <audio controls src={audioPreviewUrl} className="h-9 w-full" />
          {audioBase64 && (
            <div className="flex flex-wrap gap-2">
              {onApplyStructuredArticle && (
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={() => runServerTranscription(audioBase64, audioMimeType, true, 'article')}
                  className="flex-1 min-w-[190px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#fa6607] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a00] disabled:opacity-60 cursor-pointer"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Montar Matéria Completa (IA)
                </button>
              )}
              <button
                type="button"
                disabled={transcribing}
                onClick={() => runServerTranscription(audioBase64, audioMimeType, false, 'text')}
                className="flex-1 min-w-[165px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#121216] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#fa6607]" aria-hidden="true" />
                Refinar Transcrição (IA)
              </button>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
          {errorMsg}
        </div>
      )}

      {lastTranscript && !isRecording && (
        <details className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-[11px] text-zinc-300">
          <summary className="cursor-pointer font-semibold text-zinc-200">
            Ver último trecho transcrito ({lastTranscript.length} caracteres)
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-zinc-400 leading-relaxed max-h-36 overflow-y-auto">
            {lastTranscript}
          </p>
        </details>
      )}
    </div>
  );
};
