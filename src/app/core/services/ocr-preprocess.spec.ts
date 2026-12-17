import {grayscaleWithStretchedContrast} from './ocr-preprocess';

describe('grayscaleWithStretchedContrast', () => {
  const pixels = (...colors: [number, number, number][]) => new Uint8ClampedArray(colors.flatMap(([r, g, b]) => [r, g, b, 128]));

  it('turns a washed-out photo into black text on a white background', () => {
    // Texte gris foncé sur fond beige clair, comme une page photographiée.
    const image = pixels([90, 80, 70], [90, 80, 70], [230, 220, 200], [230, 220, 200], [160, 150, 140]);
    grayscaleWithStretchedContrast(image);
    const gray = Array.from({length: 5}, (_, i) => image[i * 4]);
    expect(gray[0]).toBe(0);
    expect(gray[2]).toBe(255);
    expect(gray[4]).toBeGreaterThan(0); expect(gray[4]).toBeLessThan(255);
    for (let i = 0; i < 5; i++) {
      expect(image[i * 4 + 1]).toBe(gray[i]); expect(image[i * 4 + 2]).toBe(gray[i]); expect(image[i * 4 + 3]).toBe(255);
    }
  });

  it('leaves a uniform image unchanged instead of dividing by zero', () => {
    const image = pixels([120, 120, 120], [120, 120, 120]);
    grayscaleWithStretchedContrast(image);
    expect(Array.from(image)).toEqual([120, 120, 120, 255, 120, 120, 120, 255]);
  });
});
