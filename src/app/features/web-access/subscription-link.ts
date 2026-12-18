import {Injectable, inject, signal} from '@angular/core';
import {firstValueFrom, timeout} from 'rxjs';
import {SubscriptionApi} from '../../core/services/subscription.api';
import {takeSubscriptionLink} from '../../core/subscription-page';
import {hasPremiumIntent, rememberPremiumIntent} from '../account/subscription-card.component';

/**
 * Seule exception à la version web réservée aux administrateurs : l'abonnement ouvert depuis l'application iPhone
 * (« S'abonner sur le site »). Avec le code de l'application, le paiement du compte s'affiche sans connexion ;
 * sans code ou avec un code expiré, le visiteur se connecte puis retrouve le paiement (demande mémorisée 30 min).
 */
@Injectable({providedIn: 'root'})
export class SubscriptionLink {
  private readonly api = inject(SubscriptionApi);
  /** Le site a été ouvert pour s'abonner : la fenêtre d'accès affiche l'abonnement au lieu du refus. */
  readonly active = signal(false);
  /** Échange du code de l'application en cours. */
  readonly opening = signal(false);

  /** Appelé une fois au démarrage de la version web. */
  start(): void {
    const code = takeSubscriptionLink();
    if (code) rememberPremiumIntent();
    this.active.set(!!code || hasPremiumIntent() || !!this.api.handoff());
    if (code && code !== '1') void this.exchange(code);
  }

  private async exchange(code: string): Promise<void> {
    this.opening.set(true);
    try {
      const opened = await firstValueFrom(this.api.openHandoff(code).pipe(timeout(10000)));
      this.api.handoff.set({...opened, expiresAt: Date.now() + 55 * 60_000});
    } catch { /* lien expiré ou déjà utilisé : connexion demandée */ }
    finally { this.opening.set(false); }
  }
}
