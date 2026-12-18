import { bootstrapApplication } from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
  PreloadAllModules
} from '@angular/router';

import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { AuthService } from './app/core/services/auth.service';
import { authInterceptor } from './app/core/interceptors/auth.interceptor';
import { serverUrlInterceptor } from './app/core/interceptors/server-url.interceptor';
import { isNativeApp } from './app/core/server';
import { stashSubscriptionLink } from './app/core/subscription-page';

/** Durée minimale de l'écran d'accueil, pour que l'animation se joue en entier. */
const SPLASH_MIN_MS = 2600;
const splashStart = performance.now();

function hideSplash(): void {
  const splash = document.getElementById('ak-splash');
  if (!splash) return;
  const wait = Math.max(0, SPLASH_MIN_MS - (performance.now() - splashStart));
  setTimeout(() => {
    document.documentElement.classList.add('ak-app-ready');
    splash.classList.add('ak-splash-out');
    setTimeout(() => splash.remove(), 800);
  }, wait);
}

async function startApplication(): Promise<void> {
  // Lien « S'abonner sur le site » de l'application iPhone : le code doit survivre à la vérification de connexion.
  if (!isNativeApp) stashSubscriptionLink();
  const auth = new AuthService();
  await auth.initialize();

  await bootstrapApplication(AppComponent, {
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },

      provideIonicAngular(),

      provideRouter(
        routes,
        withPreloading(PreloadAllModules),
        withComponentInputBinding()
      ),

      provideHttpClient(
        withInterceptors([authInterceptor, serverUrlInterceptor])
      )
    ]
  });
  hideSplash();
}

startApplication().catch(error => {
  console.error('Erreur au démarrage de l’application', error);
  hideSplash();
});
