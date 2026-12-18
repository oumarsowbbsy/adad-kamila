import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

/**
 * Côté le plus long de la photo envoyée. Mesuré sur le serveur (docs/ocr.md) : un vers calligraphié à 1100 px est lu
 * en 5 s et plus justement qu'à 1900 px (8,8 s).
 */
const MAX_SIDE = 1200;
const MAX_BYTES = 1_900_000;

/** Erreur affichable telle quelle (message du catalogue de traductions). */
export class OcrError extends Error {}

/**
 * Lecture du texte arabe d'une photo par le serveur (modèle Nuqta-Arabic-OCR, voir docs/ocr.md).
 * Aucune lecture sur le téléphone : sans connexion, le scanner indique qu'il faut du réseau.
 */
@Injectable({ providedIn: 'root' })
export class ArabicOcrService {
  private readonly http = inject(HttpClient);

  async extractText(image: string): Promise<string> {
    const body = new FormData();
    body.append('image', await this.prepare(image), 'scan.jpg');
    try {
      const result = await firstValueFrom(this.http.post<{ text: string }>('/api/v1/ocr', body));
      return (result?.text ?? '').trim();
    } catch (error: unknown) {
      throw new OcrError(messageFor(error));
    }
  }

  /** Photo réduite et recompressée en JPEG ; l'image d'origine si le navigateur ne peut pas la traiter. */
  private async prepare(image: string): Promise<Blob> {
    const original = await (await fetch(image)).blob();
    try {
      const source = new Image();
      source.src = image;
      await source.decode();
      const scale = Math.min(1, MAX_SIDE / Math.max(source.naturalWidth, source.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) return original;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.92, 0.8, 0.65]) {
        const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
      }
      return original;
    } catch {
      return original;
    }
  }
}

export function messageFor(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : -1;
  if (status === 0) return 'Le scanner a besoin d’une connexion internet. Vérifiez votre réseau puis réessayez.';
  if (status === 429) return 'Trop de lectures d’images en peu de temps. Réessayez dans une heure.';
  if (status === 413 || status === 415) return 'Image trop lourde ou dans un format non pris en charge. Essayez une autre photo.';
  if (status === 503 || status === 502 || status === 504) return 'Le scanner est momentanément indisponible. Réessayez dans un instant.';
  return 'Impossible de lire cette image. Vérifiez les autorisations et essayez avec une photo nette.';
}
