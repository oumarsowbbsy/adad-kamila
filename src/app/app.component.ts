import {computed, inject as languageInject, signal} from '@angular/core';
import {AuthService} from './core/services/auth.service';
import {isNativeApp} from './core/server';
import {WebAccessGateComponent} from './features/web-access/web-access-gate.component';
import {SubscriptionLink} from './features/web-access/subscription-link';
import {LanguageService} from './core/services/language.service';
import {ThemeService} from './core/services/theme.service';
import {ScreenProtectionService} from './core/services/screen-protection.service';
import { Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import {Capacitor} from '@capacitor/core';
import {Keyboard} from '@capacitor/keyboard';
import {OnboardingComponent, shouldShowOnboarding} from './features/onboarding/onboarding.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, OnboardingComponent, WebAccessGateComponent],
})
export class AppComponent {
  readonly i18n = languageInject(LanguageService);
  readonly theme = languageInject(ThemeService);
  readonly screenProtection = languageInject(ScreenProtectionService);
  /** Présentation affichée au premier lancement (après l'écran de démarrage). */
  private readonly auth = languageInject(AuthService);
  /** Version web : réservée aux administrateurs ; les applications installées ne sont pas concernées. */
  readonly webLocked = computed(() => !isNativeApp && !this.auth.admin());
  readonly onboarding = signal(shouldShowOnboarding());
  readonly onboardingLeaving = signal(false);
  constructor() {
    // Clavier du téléphone ouvert : la barre de navigation et les boutons collés en bas cachaient le champ
    // en cours de saisie (retour du 08/12/2026). La classe sert aux styles de src/theme/shell.scss.
    if (!isNativeApp) languageInject(SubscriptionLink).start();
    const root = document.documentElement;
    if (Capacitor.isNativePlatform()) {
      void Keyboard.addListener('keyboardWillShow', () => root.classList.add('ak-keyboard-open'));
      void Keyboard.addListener('keyboardWillHide', () => root.classList.remove('ak-keyboard-open'));
    } else if (window.visualViewport) {
      // Navigateur : pas d'événement clavier, mais la zone visible rétrécit nettement quand il s'ouvre.
      const viewport = window.visualViewport;
      const update = () => root.classList.toggle('ak-keyboard-open', viewport.height < window.innerHeight * 0.75);
      viewport.addEventListener('resize', update);
    }
  }

  closeOnboarding(): void {
    this.onboardingLeaving.set(true);
    setTimeout(() => { this.onboarding.set(false); this.onboardingLeaving.set(false); }, 380);
  }
}
