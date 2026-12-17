import { inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { from, switchMap } from 'rxjs';

import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  console.log('>>> INTERCEPTEUR EXECUTE :', request.url);
  const authService = inject(AuthService);

  if (!request.url.startsWith('/api/')) {
    return next(request);
  }

  return from(authService.getAccessToken()).pipe(
    switchMap(token => {
      if (!token) {
        return next(request);
      }

      return next(
        request.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`
          }
        })
      );
    })
  );
};
