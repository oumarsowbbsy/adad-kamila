import {ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked} from '@angular/core';
import {LanguageService} from '../../../core/services/language.service';

/**
 * Nombre qui défile de 0 jusqu'à sa valeur, puis rebondit légèrement (retour client du 22/11/2026).
 * L'animation se joue quand le nombre devient visible (carte du carrousel qui arrive à l'écran) et
 * quand la valeur change. Sans IntersectionObserver ou si l'utilisateur limite les animations,
 * la valeur finale s'affiche directement.
 */
@Component({
  selector: 'app-count-up',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="count-up" [class.landed]="landed()">{{ i18n.number(shown()) }}</span>`,
  styles: [`
    :host { display: inline-block; font-variant-numeric: tabular-nums; }
    .count-up { display: inline-block; }
    .landed { animation: count-up-land .4s cubic-bezier(.2, .8, .2, 1.2); }
    @keyframes count-up-land { 0% { transform: scale(1); } 45% { transform: scale(1.18); } 100% { transform: scale(1); } }
    @media (prefers-reduced-motion: reduce) { .landed { animation: none; } }
  `]
})
export class CountUpComponent {
  readonly value = input.required<number>();
  /** Durée maximale en ms ; par défaut elle grandit avec la valeur (600 à 1 200 ms). */
  readonly duration = input<number | null>(null);
  readonly i18n = inject(LanguageService);
  readonly shown = signal(0);
  readonly landed = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);
  private frame = 0;
  private visible = false;
  private readonly animated = typeof window !== 'undefined' && 'IntersectionObserver' in window
    && typeof requestAnimationFrame !== 'undefined'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const value = this.value();
      untracked(() => this.animated ? (this.visible && this.play(value)) : this.shown.set(value));
    });
    if (this.animated) {
      const observer = new IntersectionObserver(([entry]) => {
        const visible = entry.isIntersecting;
        if (visible && !this.visible) this.play(this.value());
        this.visible = visible;
      }, {threshold: .6});
      observer.observe(this.host.nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    }
    destroyRef.onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private play(target: number): void {
    cancelAnimationFrame(this.frame);
    this.landed.set(false);
    if (target <= 1) { this.shown.set(target); this.landed.set(true); return; }
    const start = performance.now(), duration = this.duration() ?? Math.min(1200, 600 + target * 6);
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      this.shown.set(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) this.frame = requestAnimationFrame(step);
      else this.landed.set(true);
    };
    this.shown.set(0);
    this.frame = requestAnimationFrame(step);
  }
}
