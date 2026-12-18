import { HttpErrorResponse } from '@angular/common/http';
import { messages } from '../i18n/messages';
import { messageFor } from './arabic-ocr.service';

describe('messageFor', () => {
  const at = (status: number) => messageFor(new HttpErrorResponse({ status }));

  it('explique chaque réponse du serveur OCR', () => {
    expect(at(0)).toContain('connexion internet');
    expect(at(429)).toContain('Réessayez dans une heure');
    expect(at(415)).toContain('format non pris en charge');
    expect(at(503)).toContain('momentanément indisponible');
    expect(at(500)).toContain('Impossible de lire cette image');
    expect(messageFor(new Error('x'))).toContain('Impossible de lire cette image');
  });

  it('n’affiche que des messages traduits', () => {
    const french = new Set(messages.map(([fr]) => fr));
    for (const status of [0, 413, 415, 429, 500, 502, 503, 504]) {
      expect(french.has(at(status)), String(status)).toBe(true);
    }
  });
});
