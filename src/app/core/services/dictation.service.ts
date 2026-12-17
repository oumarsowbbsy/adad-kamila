import {Injectable, NgZone, inject} from '@angular/core';
import {Capacitor, type PluginListenerHandle} from '@capacitor/core';
import {SpeechRecognition} from '@capacitor-community/speech-recognition';

/** Erreurs présentées à l'utilisateur (clés du catalogue de traduction). */
export type DictationError = 'Micro refusé. Autorisez le micro dans les réglages pour dicter.'
  | 'Rien n’a été entendu. Réessayez en parlant plus près du micro.'
  | 'La dictée nécessite une connexion Internet.'
  | 'La dictée n’est pas disponible sur cet appareil.';

export class DictationFailure extends Error {
  constructor(readonly reason: DictationError) { super(reason); }
}

/** Arrêt automatique après ce silence, une fois du texte reconnu (iOS ne s'arrête pas seul). */
const SILENCE_MS = 2500;
/** Durée maximale d'une dictée. */
const MAX_MS = 30_000;
/** Arrêt si rien n'est entendu : sur Android, le plugin ne remonte pas les erreurs une fois l'écoute lancée. */
const NO_SPEECH_MS = 8000;
/** Sur Android, le résultat final arrive après l'événement « stopped » : on l'attend un court instant. */
const FINAL_RESULT_MS = 1500;

interface WebRecognition {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: {results: ArrayLike<ArrayLike<{transcript: string}> & {isFinal: boolean}>}) => void) | null;
  onerror: ((event: {error: string}) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type WebRecognitionConstructor = new () => WebRecognition;

/**
 * Dictée vocale (retour client du 18/11/2026) : reconnaissance native sur Android / iOS
 * (@capacitor-community/speech-recognition), API Web Speech dans le navigateur.
 * Une seule dictée à la fois ; un second appui sur le micro l'arrête et garde le texte entendu.
 */
@Injectable({providedIn: 'root'})
export class DictationService {
  private readonly zone = inject(NgZone);
  private stopCurrent: (() => void) | null = null;

  /** Disponibilité sans demander d'autorisation (le micro n'est sollicité qu'au premier appui). */
  async available(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try { return (await SpeechRecognition.available()).available; } catch { return false; }
    }
    return webRecognition() !== null;
  }

  /** Écoute jusqu'au silence, à l'arrêt manuel ou à la durée maximale ; renvoie le texte reconnu. */
  listen(language: string, onPartial?: (text: string) => void): Promise<string> {
    this.stop();
    const partial = (text: string) => this.zone.run(() => onPartial?.(text));
    return Capacitor.isNativePlatform() ? this.listenNative(language, partial) : this.listenWeb(language, partial);
  }

  stop(): void {
    const stop = this.stopCurrent;
    this.stopCurrent = null;
    stop?.();
  }

  private async listenNative(language: string, onPartial: (text: string) => void): Promise<string> {
    let permission = await SpeechRecognition.checkPermissions();
    if (permission.speechRecognition !== 'granted') permission = await SpeechRecognition.requestPermissions();
    if (permission.speechRecognition !== 'granted') throw new DictationFailure('Micro refusé. Autorisez le micro dans les réglages pour dicter.');
    return new Promise<string>((resolve, reject) => {
      let heard = '', settled = false, stopped = false;
      let silence: ReturnType<typeof setTimeout> | undefined = setTimeout(() => finish(), NO_SPEECH_MS);
      const handles: Promise<PluginListenerHandle>[] = [];
      const finish = (error?: DictationFailure) => {
        if (settled) return;
        settled = true;
        clearTimeout(silence); clearTimeout(limit);
        handles.forEach(handle => void handle.then(h => h.remove()));
        void SpeechRecognition.stop().catch(() => undefined);
        this.zone.run(() => error ? reject(error) : heard ? resolve(heard) : reject(new DictationFailure('Rien n’a été entendu. Réessayez en parlant plus près du micro.')));
      };
      const limit = setTimeout(() => finish(), MAX_MS);
      this.stopCurrent = () => finish();
      handles.push(SpeechRecognition.addListener('partialResults', data => {
        const text = data.matches?.[0]?.trim();
        if (!text) return;
        heard = text; onPartial(text);
        // Après « stopped », ce message est le résultat final : inutile d'attendre davantage.
        if (stopped) { finish(); return; }
        clearTimeout(silence); silence = setTimeout(() => finish(), SILENCE_MS);
      }));
      handles.push(SpeechRecognition.addListener('listeningState', data => {
        if (data.status !== 'stopped' || stopped) return;
        stopped = true;
        clearTimeout(silence); silence = setTimeout(() => finish(), FINAL_RESULT_MS);
      }));
      SpeechRecognition.start({language, maxResults: 1, partialResults: true, popup: false})
        .catch(() => finish(new DictationFailure('La dictée n’est pas disponible sur cet appareil.')));
    });
  }

  private listenWeb(language: string, onPartial: (text: string) => void): Promise<string> {
    const Recognition = webRecognition();
    if (!Recognition) return Promise.reject(new DictationFailure('La dictée n’est pas disponible sur cet appareil.'));
    return new Promise<string>((resolve, reject) => {
      const recognition = new Recognition();
      recognition.lang = language; recognition.continuous = false; recognition.interimResults = true; recognition.maxAlternatives = 1;
      let heard = '', failure: DictationFailure | null = null;
      recognition.onresult = event => {
        heard = Array.from(event.results, result => result[0]?.transcript ?? '').join('').trim();
        if (heard) onPartial(heard);
      };
      recognition.onerror = event => {
        failure = new DictationFailure(event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'Micro refusé. Autorisez le micro dans les réglages pour dicter.'
          : event.error === 'network' ? 'La dictée nécessite une connexion Internet.'
          : event.error === 'no-speech' || event.error === 'aborted' ? 'Rien n’a été entendu. Réessayez en parlant plus près du micro.'
          : 'La dictée n’est pas disponible sur cet appareil.');
      };
      const limit = setTimeout(() => recognition.stop(), MAX_MS);
      recognition.onend = () => {
        clearTimeout(limit);
        if (this.stopCurrent === stop) this.stopCurrent = null;
        this.zone.run(() => heard ? resolve(heard)
          : reject(failure ?? new DictationFailure('Rien n’a été entendu. Réessayez en parlant plus près du micro.')));
      };
      const stop = () => recognition.stop();
      this.stopCurrent = stop;
      try { recognition.start(); } catch { clearTimeout(limit); reject(new DictationFailure('La dictée n’est pas disponible sur cet appareil.')); }
    });
  }
}

function webRecognition(): WebRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {SpeechRecognition?: WebRecognitionConstructor; webkitSpeechRecognition?: WebRecognitionConstructor};
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/** Nombre dicté : chiffres latins, arabes ou persans, espaces de milliers ignorés (« 1 200 » → 1200). */
export function dictatedNumber(text: string): number | null {
  const digits = text.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0)).replace(/\D+/g, '');
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Langue de reconnaissance selon la langue de l'application. */
export function dictationLocale(language: string): string {
  return language === 'ar' ? 'ar-SA' : language === 'en' ? 'en-US' : 'fr-FR';
}
