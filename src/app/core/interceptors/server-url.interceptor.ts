import {HttpInterceptorFn} from '@angular/common/http';
import {serverUrl} from '../server';

/** Dans l'application installée, les appels relatifs à l'API sont envoyés au serveur configuré. */
export const serverUrlInterceptor: HttpInterceptorFn = (request, next) =>
  serverUrl && request.url.startsWith('/api/') ? next(request.clone({url: serverUrl + request.url})) : next(request);
