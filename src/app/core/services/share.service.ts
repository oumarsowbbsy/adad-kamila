import {Injectable} from '@angular/core';
import {Capacitor} from '@capacitor/core';
import {Share} from '@capacitor/share';

/** Résultat d'un partage : feuille native ouverte, annulée par l'utilisateur, ou texte copié faute de partage disponible. */
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';

/**
 * Partage natif (CDC §61) : feuille de partage du système (WhatsApp, Messages, email…) sur Android / iOS,
 * Web Share API dans un navigateur compatible, sinon copie dans le presse-papiers.
 */
@Injectable({providedIn: 'root'})
export class ShareService {
  async share(title: string, text: string): Promise<ShareOutcome> {
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({title, text, dialogTitle: title});
        return 'shared';
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({title, text});
        return 'shared';
      }
    } catch (error) {
      // L'utilisateur a fermé la feuille de partage : ce n'est pas une erreur.
      if (isCancellation(error)) return 'cancelled';
    }
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
}

function isCancellation(error: unknown): boolean {
  const name = (error as {name?: string})?.name ?? '';
  const message = String((error as {message?: string})?.message ?? error ?? '').toLowerCase();
  return name === 'AbortError' || message.includes('cancel') || message.includes('abort');
}
