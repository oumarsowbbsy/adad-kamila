import {Component, effect, inject, signal, untracked} from '@angular/core';
import {IonPopover} from '@ionic/angular';
import {AuthService} from '../../core/services/auth.service';
import {LanguageService} from '../../core/services/language.service';
import {NotificationsStore} from '../../core/services/notifications.store';
import {NotificationsComponent} from './notifications.component';
import {TranslatePipe} from '../../core/i18n/translation-pipes';

@Component({selector: 'app-notification-bell', standalone: true, imports: [IonPopover, NotificationsComponent, TranslatePipe], template: `
  @if (auth.authenticated()) {
    <button type="button" class="bell" [attr.aria-label]="store.unreadCount() ? i18n.t('{0} notification(s) non lue(s)', [store.unreadCount()]) : i18n.t('Notifications')" aria-haspopup="dialog" [attr.aria-expanded]="visible()" (click)="show($event)">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
      @if (store.unreadCount() > 0) { <span class="badge" aria-hidden="true">{{ store.unreadCount() > 99 ? '99+' : i18n.number(store.unreadCount()) }}</span> }
    </button>
    <ion-popover [isOpen]="visible()" [event]="anchor" (didDismiss)="visible.set(false)" [attr.aria-label]="'Notifications' | translate">
      <ng-template>
        <div class="notification-panel">
          <button type="button" class="close" [attr.aria-label]="'Fermer les notifications' | translate" (click)="visible.set(false)">×</button>
          <app-notifications [showPreferences]="false" (notificationOpened)="visible.set(false)"></app-notifications>
        </div>
      </ng-template>
    </ion-popover>
  }
`, styles: [`:host{display:inline-flex;align-items:center}.bell{position:relative;display:grid;place-items:center;width:44px;height:44px;margin:0 4px;border:1px solid var(--ak-border);border-radius:13px;background:var(--ak-surface);color:var(--ak-text);box-shadow:var(--ak-shadow-sm);cursor:pointer;transition:transform .15s}.bell:active{transform:scale(.94)}.bell svg{width:21px;height:21px}.badge{position:absolute;inset-block-start:-4px;inset-inline-end:-4px;min-width:19px;height:19px;padding:0 5px;display:grid;place-items:center;border-radius:20px;border:2px solid var(--ak-bg);background:var(--ak-danger);color:#fff;font-size:10px;font-weight:800;box-sizing:border-box}.notification-panel{position:relative;max-height:70vh;overflow-y:auto;padding:14px 16px}.close{position:sticky;inset-block-start:0;float:inline-end;z-index:1;display:grid;place-items:center;border:0;border-radius:50%;width:40px;height:40px;font-size:22px;line-height:1;background:var(--ak-surface-3);color:var(--ak-text);cursor:pointer}ion-popover{--width:min(390px,calc(100vw - 24px));--max-height:75vh;--border-radius:22px}`]})
export class NotificationBellComponent {
  readonly store = inject(NotificationsStore); readonly auth = inject(AuthService); readonly i18n = inject(LanguageService);
  readonly visible = signal(false); anchor?: Event;
  constructor() {
    effect(() => { this.auth.userId(); this.visible.set(false); });
    // Pendant que la cloche est ouverte, une nouvelle notification recharge la liste et est aussitôt vue.
    let previous = 0;
    effect(() => { const visible = this.visible(), unread = this.store.unreadCount(); const arrived = unread > previous; previous = unread;
      if (visible && arrived) untracked(() => { if (!this.store.busy() && !this.store.actionBusy()) void this.store.load().then(() => this.store.markSeen()); }); });
  }
  show(event: Event) { this.anchor = event; this.visible.set(true); void this.store.load().then(() => this.store.markSeen()); }
}
