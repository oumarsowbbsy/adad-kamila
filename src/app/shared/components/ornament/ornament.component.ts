import {Component} from '@angular/core';

/** Séparateur décoratif : deux filets dorés et une petite étoile à huit branches. */
@Component({
  selector: 'app-ornament',
  standalone: true,
  template: `
    <span class="line"></span>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 14.6 7.7 19.8 6.2 18.3 11.4 21 12 18.3 12.6 19.8 17.8 14.6 16.3 12 21 9.4 16.3 4.2 17.8 5.7 12.6 3 12 5.7 11.4 4.2 6.2 9.4 7.7Z"/>
      <circle cx="12" cy="12" r="2.2"/>
    </svg>
    <span class="line"></span>
  `,
  styles: [`
    :host { display: flex; align-items: center; gap: 10px; margin: 22px 8px 4px; color: var(--ak-gold); }
    .line { flex: 1; height: 1px; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--ak-gold) 55%, transparent)); }
    .line:last-child { transform: scaleX(-1); }
    svg { width: 16px; height: 16px; flex-shrink: 0; }
    path { fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linejoin: round; }
    circle { fill: currentColor; }
  `],
  host: {'aria-hidden': 'true'}
})
export class OrnamentComponent {}
