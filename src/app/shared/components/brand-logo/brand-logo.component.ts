import {Component, input} from '@angular/core';

/**
 * Logo « عدد الكاملة » : un médaillon en étoile à huit branches (khatam)
 * portant la lettre ع, affiché seul (sans le nom en arabe). Couleurs pilotées par les tokens.
 */
@Component({
  selector: 'app-brand-logo',
  standalone: true,
  template: `
    <span class="brand" [class.compact]="compact()" role="img" aria-label="عدد الكاملة">
      <svg class="mark" viewBox="0 0 48 48" aria-hidden="true">
        <g class="star">
          <rect x="9" y="9" width="30" height="30" rx="3"/>
          <rect x="9" y="9" width="30" height="30" rx="3" transform="rotate(45 24 24)"/>
        </g>
        <circle class="ring" cx="24" cy="24" r="12.5"/>
        <text class="letter" x="24" y="24" text-anchor="middle" dominant-baseline="central">ع</text>
      </svg>
    </span>
  `,
  styles: [`
    :host { display: flex; justify-content: center; width: 100%; min-width: 0; container-type: inline-size; }
    .brand { display: inline-flex; align-items: center; gap: 9px; color: var(--ak-text); }
    .mark { width: 34px; height: 34px; flex-shrink: 0; overflow: visible; animation: ak-pop .5s var(--ak-ease) both; }
    .star rect { fill: var(--ak-gold-soft); stroke: var(--ak-gold); stroke-width: 1.6; stroke-linejoin: round; }
    .ring { fill: var(--ak-surface); stroke: var(--ak-gold); stroke-width: 1; opacity: .9; }
    .letter { font-family: var(--ak-font-ar); font-size: 17px; font-weight: 700; fill: var(--ak-gold-strong); }
    .brand:hover .star { transform: rotate(45deg); }
    .star { transform-origin: 24px 24px; transition: transform .6s var(--ak-ease); }
    @container (max-width: 111px) { .mark { width: 30px; height: 30px; } }
  `]
})
export class BrandLogoComponent {
  readonly compact = input(false);
}
