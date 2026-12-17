import {Component, ElementRef, HostListener, computed, inject, output, signal, viewChild} from '@angular/core';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {LanguageService} from '../../core/services/language.service';
import type {Language} from '../../core/services/account.api';

export const ONBOARDING_KEY = 'adad-onboarding-done';

/** Vrai si la présentation n'a encore jamais été terminée sur cet appareil. */
export function shouldShowOnboarding(): boolean {
  try { return localStorage.getItem(ONBOARDING_KEY) !== '1'; } catch { return false; }
}

interface Slide { kind: 'welcome' | 'calc' | 'scan' | 'find' | 'save'; title: string; text: string; warning?: string; }

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './onboarding.component.html',
  styleUrls: ['./onboarding.component.scss'],
  host: {role: 'dialog', 'aria-modal': 'true', '[attr.aria-label]': 'i18n.t("Présentation de l’application")'}
})
export class OnboardingComponent {
  readonly i18n = inject(LanguageService);
  readonly finished = output<void>();

  readonly slides: readonly Slide[] = [
    {kind: 'welcome', title: 'Bienvenue', text: 'Calculez la valeur Abjad de vos textes arabes et explorez leur Istikhradj.'},
    {kind: 'calc', title: 'Calculez', text: 'Saisissez un texte arabe avec votre clavier ou le clavier intégré, choisissez l’alphabet maghrébin ou oriental, puis lancez le calcul.'},
    {kind: 'scan', title: 'Scannez', text: 'Photographiez une page ou importez une image : le texte est reconnu, vous le corrigez, puis il part au calcul.'},
    {kind: 'find', title: 'Trouvez', text: 'Partez d’une valeur pour découvrir les noms et les textes qui lui correspondent.',
      warning: 'Ne pratiquez pas l’utilisation de noms ou d’invocations sans l’autorisation, l’enseignement ou l’encadrement d’une personne qualifiée lorsque votre tradition le requiert.'},
    {kind: 'save', title: 'Retrouvez tout', text: 'Vos favoris et votre historique sont conservés. Vous pouvez aussi proposer vos propres contributions.'}
  ];
  readonly languages: readonly {code: Language; label: string}[] = [
    {code: 'fr', label: 'Français'}, {code: 'en', label: 'English'}, {code: 'ar', label: 'العربية'}
  ];

  readonly index = signal(0);
  readonly isLast = computed(() => this.index() === this.slides.length - 1);
  readonly dragOffset = signal(0);
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');
  private startX: number | null = null;

  setLanguage(code: Language): void { this.i18n.language.set(code); }

  go(i: number): void { this.index.set(Math.max(0, Math.min(this.slides.length - 1, i))); }
  next(): void { if (this.isLast()) this.finish(); else this.go(this.index() + 1); }
  prev(): void { this.go(this.index() - 1); }

  finish(): void {
    try { localStorage.setItem(ONBOARDING_KEY, '1'); } catch { /* Stockage indisponible : la présentation reviendra. */ }
    this.finished.emit();
  }

  private get rtl(): boolean { return document.documentElement.dir === 'rtl'; }

  onPointerDown(event: PointerEvent): void {
    if ((event.target as HTMLElement).closest('button')) return;
    this.startX = event.clientX;
    this.track()?.nativeElement.setPointerCapture?.(event.pointerId);
  }
  onPointerMove(event: PointerEvent): void {
    if (this.startX === null) return;
    this.dragOffset.set(event.clientX - this.startX);
  }
  onPointerUp(): void {
    if (this.startX === null) return;
    const width = this.track()?.nativeElement.clientWidth || 320;
    const delta = this.dragOffset() * (this.rtl ? -1 : 1);
    if (delta < -width * 0.18) this.next();
    else if (delta > width * 0.18) this.prev();
    this.startX = null;
    this.dragOffset.set(0);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    const forward = this.rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = this.rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forward) this.next();
    else if (event.key === back) this.prev();
    else if (event.key === 'Escape') this.finish();
  }
}
