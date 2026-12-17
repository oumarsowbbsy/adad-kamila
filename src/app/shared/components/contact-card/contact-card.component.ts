import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {firstValueFrom, timeout} from 'rxjs';
import {TranslatePipe} from '../../../core/i18n/translation-pipes';
import {LanguageService} from '../../../core/services/language.service';
import {whatsappLink} from '../../../core/services/subscription.api';

/** Adresse affichée tant que le serveur n'a pas répondu (ou hors connexion). */
export const DEFAULT_CONTACT_EMAIL = 'dooka.adad.kamila@gmail.com';

/**
 * « Nous contacter » : e-mail et WhatsApp, accessibles avec ou sans compte.
 * Les coordonnées viennent de /api/v1/app-config (le numéro WhatsApp est celui de la console).
 */
@Component({
  selector: 'app-contact-card', standalone: true, imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="contact-card" [attr.aria-label]="'Nous contacter' | translate">
      <h2>{{ "Nous contacter" | translate }}</h2>
      <p>{{ "Une question, un souci ? Écrivez-nous par e-mail ou sur WhatsApp, avec ou sans compte." | translate }}</p>
      <div class="contact-actions">
        <a class="contact-action mail" [href]="mailLink()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg>
          <span><strong>{{ "E-mail" | translate }}</strong><small>{{ contact().email }}</small></span>
        </a>
        @if (whatsappContactLink(); as link) {
          <a class="contact-action whatsapp" [href]="link" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.6a8.3 8.3 0 0 1-12.3 7.3L3.5 20l1.2-4A8.3 8.3 0 1 1 20 11.6Z"/><path d="M9 8.8c.2 2.6 2.4 5 5.2 5.4l1-1.2-1.6-.9-.8.6a4 4 0 0 1-2-2l.6-.8-.9-1.6Z"/></svg>
            <span><strong>WhatsApp</strong><small dir="ltr">+{{ i18n.digits(contact().whatsapp) }}</small></span>
          </a>
        }
      </div>
    </section>`,
  styles: [`
    :host { display: block; }
    .contact-card { margin: 0 0 16px; padding: 16px; border-radius: 16px; border: 1px solid color-mix(in srgb, var(--ak-gold) 30%, var(--ak-border));
      background: var(--ak-gold-soft); color: var(--ak-text); }
    h2 { margin: 0 0 6px; font-size: 17px; }
    p { margin: 0 0 12px; color: var(--ak-text-2); font-size: 14px; line-height: 1.45; }
    .contact-actions { display: grid; gap: 10px; }
    .contact-action { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 10px 14px; border-radius: 12px;
      background: var(--ak-surface, #fff); border: 1px solid var(--ak-border); color: inherit; text-decoration: none; }
    .contact-action svg { flex: none; width: 24px; height: 24px; }
    .contact-action span { display: grid; min-width: 0; }
    .contact-action small { color: var(--ak-text-2); font-size: 13px; overflow-wrap: anywhere; }
    .contact-action.whatsapp svg { color: #1fa855; }
    .contact-action.mail svg { color: var(--ak-gold-strong, currentColor); }
  `]
})
export class ContactCardComponent {
  private readonly http = inject(HttpClient);
  readonly i18n = inject(LanguageService);
  readonly contact = signal({email: DEFAULT_CONTACT_EMAIL, whatsapp: ''});
  readonly mailLink = computed(() => `mailto:${this.contact().email}`);
  readonly whatsappContactLink = computed(() => {
    const number = this.contact().whatsapp;
    return number ? whatsappLink(number, this.i18n.t('Bonjour, j’ai une question sur l’application Adad Kamila.')) : '';
  });

  constructor() { void this.load(); }

  private async load(): Promise<void> {
    try {
      const config = await firstValueFrom(this.http.get<{contact?: {email?: unknown; whatsapp?: unknown}}>('/api/v1/app-config').pipe(timeout(10000)));
      const email = typeof config?.contact?.email === 'string' && config.contact.email.includes('@') ? config.contact.email : DEFAULT_CONTACT_EMAIL;
      const whatsapp = typeof config?.contact?.whatsapp === 'string' ? config.contact.whatsapp.replace(/\D/g, '') : '';
      this.contact.set({email, whatsapp});
    } catch { /* Hors connexion : l'adresse e-mail par défaut reste affichée. */ }
  }
}
