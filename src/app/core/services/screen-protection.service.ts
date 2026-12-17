import {DestroyRef, inject, Injectable, signal} from '@angular/core';
import {DOCUMENT} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {App} from '@capacitor/app';
import {Capacitor, registerPlugin} from '@capacitor/core';
import {firstValueFrom, timeout} from 'rxjs';

export type CaptureNotice = 'SCREENSHOT' | 'RECORDING';

export interface ScreenProtectionPlugin { setEnabled(options: {enabled: boolean}): Promise<{enabled: boolean}>; }
/** Module natif Android (ScreenProtectionPlugin.java) : active ou coupe FLAG_SECURE. */
export const nativeScreenProtection = registerPlugin<ScreenProtectionPlugin>('ScreenProtection');

/**
 * Protection anti-capture (CDC §15 et §28), réglée par l'administrateur depuis la console.
 * - Android : le blocage est natif (FLAG_SECURE). Ce service lit le réglage du serveur au démarrage et à
 *   chaque retour dans l'application, puis l'applique. Sans réponse du serveur, le dernier choix connu
 *   reste appliqué (protégé par défaut).
 * - iOS : le contenu est masqué nativement pendant un enregistrement ; ce service relaie les événements
 *   de capture envoyés par le code natif pour afficher un rappel.
 */
@Injectable({providedIn: 'root'})
export class ScreenProtectionService {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly http = inject(HttpClient);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Module natif ; remplaçable dans les tests. */
  native: ScreenProtectionPlugin = nativeScreenProtection;

  readonly notice = signal<CaptureNotice | null>(null);

  constructor() {
    const screenshot = () => this.show('SCREENSHOT');
    const recording = () => this.show('RECORDING');
    this.window?.addEventListener('adadScreenshot', screenshot);
    this.window?.addEventListener('adadScreenRecording', recording);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.window?.removeEventListener('adadScreenshot', screenshot);
      this.window?.removeEventListener('adadScreenRecording', recording);
      clearTimeout(this.timer);
    });
    if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ScreenProtection')) {
      void this.refresh();
      void App.addListener('resume', () => void this.refresh()).then(handle => destroyRef.onDestroy(() => void handle.remove()));
    }
  }

  /** Lit le réglage de l'administrateur et l'applique ; en cas d'échec, l'état actuel est conservé. */
  async refresh(): Promise<void> {
    try {
      const config = await firstValueFrom(this.http.get<{screenProtection?: unknown}>('/api/v1/app-config').pipe(timeout(10000)));
      if (typeof config?.screenProtection !== 'boolean') return;
      await this.native.setEnabled({enabled: config.screenProtection});
    } catch { /* Hors connexion ou serveur indisponible : on garde le dernier choix connu. */ }
  }

  dismiss(): void { clearTimeout(this.timer); this.notice.set(null); }

  private show(kind: CaptureNotice): void {
    clearTimeout(this.timer);
    this.notice.set(kind);
    this.timer = setTimeout(() => this.notice.set(null), 6000);
  }
}
