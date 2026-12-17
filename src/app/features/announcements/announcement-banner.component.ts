import {ChangeDetectionStrategy, Component, computed, inject, output, signal} from '@angular/core';
import {AnnouncementsStore, AnnouncementTarget, announcementSegments, announcementTarget} from '../../core/services/announcements.store';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {LanguageService} from '../../core/services/language.service';

/** Bandeau des annonces de l'équipe, en haut de l'écran ; chaque annonce fermée ne revient plus sur cet appareil. */
@Component({
  selector: 'app-announcement-banner', standalone: true, imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (current(); as a) {
      @let text = store.text(a);
      <aside class="announcement" [class.important]="a.level === 'IMPORTANT'" role="region" [attr.aria-label]="'Annonce' | translate">
        <div class="head">
          <span class="badge">{{ (a.level === 'IMPORTANT' ? 'Important' : 'Annonce') | translate }}</span>
          @if (list().length > 1) { <span class="count">{{ i18n.number(index() + 1) }} / {{ i18n.number(list().length) }}</span> }
          <button type="button" class="close" [attr.aria-label]="'Fermer l’annonce' | translate" (click)="close(a.id)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <h2 dir="auto">
          @if (target(a.link)) { <button type="button" class="title-link" (click)="follow(a.link)">{{ text.title }}</button> }
          @else { {{ text.title }} }
        </h2>
        <p dir="auto" [class.clamped]="!expanded()">@for (part of segments(text.body); track $index) {@if (part.url) {<a [href]="part.url" target="_blank" rel="noopener noreferrer">{{ part.text }}</a>} @else {<ng-container>{{ part.text }}</ng-container>}}</p>
        <div class="actions">
          @if (text.body.length > 160) {
            <button type="button" class="link" (click)="expanded.set(!expanded())">{{ (expanded() ? 'Réduire' : 'Lire la suite') | translate }}</button>
          }
          @if (target(a.link)) { <button type="button" class="link strong" (click)="follow(a.link)">{{ 'En savoir plus' | translate }}</button> }
          @if (list().length > 1) { <button type="button" class="link" (click)="next()">{{ 'Annonce suivante' | translate }}</button> }
        </div>
      </aside>
    }`,
  styles: [`
    .announcement { margin: 12px 16px 0; padding: 12px 14px; border-radius: var(--ak-r-lg); background: var(--ak-surface-2); border: 1px solid var(--ak-border); box-shadow: var(--ak-shadow-sm); }
    .announcement.important { background: var(--ak-gold-soft); border-color: color-mix(in srgb, var(--ak-gold) 50%, var(--ak-border)); }
    .head { display: flex; align-items: center; gap: 8px; }
    .badge { padding: 2px 8px; border-radius: 999px; background: var(--ak-surface-3); color: var(--ak-text-2); font-size: 11px; font-weight: 700; }
    .important .badge { background: var(--ak-gold); color: var(--ak-surface); }
    .count { font-size: 12px; color: var(--ak-muted); }
    .close { margin-inline-start: auto; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 50%; background: transparent; color: var(--ak-text-2); cursor: pointer; }
    .close svg { width: 18px; height: 18px; }
    h2 { margin: 6px 0 2px; font-size: 16px; font-weight: 800; color: var(--ak-text); }
    p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ak-text-2); white-space: pre-line; overflow-wrap: anywhere; }
    p.clamped { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .actions { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; }
    .actions:empty { display: none; }
    .link { padding: 4px 0; border: 0; background: none; color: var(--ak-primary); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .link.strong { font-weight: 800; }
    .title-link { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 35%, transparent); text-underline-offset: 3px; }
    p a { color: var(--ak-primary); font-weight: 600; text-decoration: underline; overflow-wrap: anywhere; }
  `]
})
export class AnnouncementBannerComponent {
  readonly store = inject(AnnouncementsStore);
  readonly i18n = inject(LanguageService);
  /** Lien vers un écran de l'application : géré par la page d'accueil. */
  readonly navigate = output<Exclude<AnnouncementTarget, {kind: 'web'} | null>>();
  readonly expanded = signal(false);
  private readonly position = signal(0);

  /** Annonce ouverte depuis une notification d'abord, puis les autres. */
  readonly list = computed(() => {
    const visible = this.store.visible(), focused = this.store.focused();
    const first = focused ? this.store.items().find(item => item.id === focused) : undefined;
    return first ? [first, ...visible.filter(item => item.id !== first.id)] : visible;
  });
  readonly index = computed(() => Math.min(this.position(), Math.max(0, this.list().length - 1)));
  readonly current = computed(() => this.list()[this.index()] ?? null);

  target(link: string | null) { return announcementTarget(link); }
  segments(body: string) { return announcementSegments(body); }

  close(id: string) { this.store.dismiss(id); this.expanded.set(false); }
  next() { this.position.set((this.index() + 1) % this.list().length); this.expanded.set(false); }

  follow(link: string | null) {
    const target = announcementTarget(link);
    if (!target) return;
    if (target.kind === 'web') window.open(target.url, '_blank', 'noopener');
    else this.navigate.emit(target);
  }
}
