import { Injectable } from '@angular/core';
import { createWorker, OEM } from 'tesseract.js';
import { grayscaleWithStretchedContrast, OCR_TARGET_SIZE } from './ocr-preprocess';

/**
 * Clé du modèle dans le cache du navigateur. À changer à chaque remplacement de
 * assets/ocr/lang/ara.traineddata, sinon les appareils gardent l'ancien modèle.
 * Modèle actuel : tessdata « standard » (retour client du 18/11/2026), plus fiable que « fast »
 * sur la calligraphie et les fonds décorés.
 */
const MODEL_CACHE = 'adad-ocr-tessdata-std-1';

@Injectable({ providedIn: 'root' })
export class ArabicOcrService {

  async extractText(image: string, onProgress: (progress: number) => void): Promise<string> {
    const assetsUrl = new URL('assets/ocr/', document.baseURI).href;
    const worker = await createWorker('ara', OEM.LSTM_ONLY, {
      workerPath: `${assetsUrl}worker.min.js`,
      corePath: `${assetsUrl}core/`,
      langPath: `${assetsUrl}lang`,
      cachePath: MODEL_CACHE,
      gzip: false,
      logger: message => {
        if (message.status === 'recognizing text') {
          onProgress(Math.round(message.progress * 100));
        }
      }
    });

    try {
      const result = await worker.recognize(await this.prepare(image));
      return result.data.text.trim();
    } finally {
      await worker.terminate();
    }
  }

  /** Image redimensionnée et contrastée ; l'image d'origine si le navigateur ne peut pas la traiter. */
  private async prepare(image: string): Promise<string | HTMLCanvasElement> {
    try {
      const source = new Image();
      source.src = image;
      await source.decode();
      const scale = OCR_TARGET_SIZE / Math.max(source.naturalWidth, source.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return image;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      grayscaleWithStretchedContrast(pixels.data);
      context.putImageData(pixels, 0, 0);
      return canvas;
    } catch {
      return image;
    }
  }
}
