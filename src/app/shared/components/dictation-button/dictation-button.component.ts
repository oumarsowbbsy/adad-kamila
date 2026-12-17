import {ChangeDetectionStrategy, Component, OnDestroy, inject, input, output, signal} from '@angular/core';
import {DictationFailure, DictationService} from '../../../core/services/dictation.service';
import {TranslatePipe} from '../../../core/i18n/translation-pipes';

/**
 * Bouton micro : un appui lance la dictée, un second l'arrête. Le texte entendu s'affiche pendant
 * l'écoute puis est émis par `dictated`. Masqué quand l'appareil ou le navigateur ne sait pas dicter.
 */
@Component({
  selector: 'app-dictation-button',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (available()) {
      <button type="button" class="mic" [class.listening]="listening()" [attr.aria-pressed]="listening()"
              [attr.aria-label]="(listening() ? 'Arrêter la dictée' : label()) | translate"
              [title]="(listening() ? 'Arrêter la dictée' : label()) | translate" (click)="toggle()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>
        </svg>
      </button>
      @if (listening() || error()) {
        <p class="dictation-status" [class.error]="!!error()" [attr.role]="error() ? 'alert' : 'status'" [attr.lang]="error() ? null : textLang()" [attr.dir]="error() ? null : 'auto'">
          {{ error() ? (error() | translate) : (heard() || ('Parlez, je vous écoute…' | translate)) }}
        </p>
      }
    }
  `,
  styles: [`
    :host { display: contents; }
    .mic { display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 12px; background: transparent;
      color: var(--ak-muted); cursor: pointer; transition: background .2s, color .2s; }
    .mic svg { width: 21px; height: 21px; }
    .mic:hover { background: var(--ak-surface-2, rgba(0,0,0,.05)); color: var(--ak-text); }
    .mic.listening { background: var(--ak-gold-soft); color: var(--ak-gold-strong); animation: ak-mic-pulse 1.2s ease-in-out infinite; }
    /* Pas « .status » : cette classe globale (pastilles de statut) impose nowrap et fait déborder la page. */
    .dictation-status { flex-basis: 100%; order: 10; min-width: 0; max-width: 100%; margin: 4px 0 0; font-size: 14px; line-height: 1.45;
      color: var(--ak-text-2); white-space: normal; overflow-wrap: anywhere; }
    .dictation-status.error { color: var(--ak-danger, #b3261e); }
    @keyframes ak-mic-pulse { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--ak-gold) 45%, transparent); } 50% { box-shadow: 0 0 0 7px transparent; } }
    @media (prefers-reduced-motion: reduce) { .mic.listening { animation: none; } }
  `]
})
export class DictationButtonComponent implements OnDestroy {
  /** Langue de reconnaissance (BCP 47), ex. « ar-SA ». */
  readonly language = input.required<string>();
  /** Libellé accessible (clé du catalogue de traduction). */
  readonly label = input('Dicter');
  /** Langue du texte entendu, pour l'affichage pendant l'écoute. */
  readonly textLang = input<string | null>(null);
  readonly dictated = output<string>();

  readonly available = signal(false);
  readonly listening = signal(false);
  readonly heard = signal('');
  readonly error = signal('');
  private readonly dictation = inject(DictationService);

  constructor() {
    void this.dictation.available().then(available => this.available.set(available));
  }

  async toggle(): Promise<void> {
    if (this.listening()) { this.dictation.stop(); return; }
    this.error.set(''); this.heard.set(''); this.listening.set(true);
    try {
      const text = await this.dictation.listen(this.language(), partial => this.heard.set(partial));
      this.dictated.emit(text);
    } catch (failure) {
      this.error.set(failure instanceof DictationFailure ? failure.reason : 'La dictée n’est pas disponible sur cet appareil.');
    } finally {
      this.listening.set(false); this.heard.set('');
    }
  }

  ngOnDestroy(): void { if (this.listening()) this.dictation.stop(); }
}
