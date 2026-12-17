// Traitement de l'image avant la lecture Tesseract (sans dépendance, testable sous Node).

/** Côté le plus long de l'image transmise à Tesseract : agrandit les petites captures, réduit les grandes photos. */
export const OCR_TARGET_SIZE = 3000;
/** Part des pixels les plus sombres et les plus clairs ignorée pour étirer le contraste. */
const CONTRAST_CUTOFF = 0.01;

/**
 * Niveaux de gris puis contraste étiré (1 % des pixels ignorés à chaque extrémité), en place.
 * Mesuré sur les captures du client : avec l'agrandissement, 10 → 11 et 1 → 5 mots justes sur 24.
 */
export function grayscaleWithStretchedContrast(pixels: Uint8ClampedArray): void {
  const count = pixels.length / 4;
  const gray = new Uint8Array(count);
  const histogram = new Array<number>(256).fill(0);
  for (let i = 0; i < count; i++) {
    const value = Math.round((pixels[i * 4] * 299 + pixels[i * 4 + 1] * 587 + pixels[i * 4 + 2] * 114) / 1000);
    gray[i] = value;
    histogram[value]++;
  }
  const cut = Math.floor(count * CONTRAST_CUTOFF);
  let low = 0, high = 255;
  for (let seen = 0; low < 255 && seen + histogram[low] <= cut; low++) seen += histogram[low];
  for (let seen = 0; high > 0 && seen + histogram[high] <= cut; high--) seen += histogram[high];
  const scale = high > low ? 255 / (high - low) : 1;
  for (let i = 0; i < count; i++) {
    const value = high > low ? Math.min(255, Math.max(0, Math.round((gray[i] - low) * scale))) : gray[i];
    pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = value;
    pixels[i * 4 + 3] = 255;
  }
}
