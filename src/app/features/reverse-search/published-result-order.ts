import type {PublishedCorrespondence} from './reverse-search.api';

const PRIORITY: Record<string, number> = {TALSAM: 0, ALLAH_NAMES: 1, PROPHET_NAMES: 2, SALAWAT: 3, QURAN: 4, INVOCATIONS: 5, WORDS: 6, COMBINATIONS: 7};

function complexity(entry: PublishedCorrespondence): number[] {
  const parts = entry.payload.components ?? [];
  const multiplied = entry.payload.hasMultipliers ?? parts.some(part => part.multiplier > 1);
  const max = Math.max(1, ...parts.map(part => part.multiplier));
  const tier = !multiplied ? 1 : parts.length === 0 ? 5 : parts.length === 1 && max <= 3 ? 2 : max <= 3 ? 3 : max <= 4 ? 4 : 5;
  return [tier, parts.length, max, parts.reduce((sum, part) => sum + part.multiplier - 1, 0)];
}

export function orderPublishedResults(results: readonly PublishedCorrespondence[]): PublishedCorrespondence[] {
  return results.map((result, index) => ({result, index})).sort((a, b) => {
    const exact = (entry: PublishedCorrespondence) => entry.category !== 'COMBINATIONS' || entry.payload.type === 'EXACT';
    if (exact(a.result) !== exact(b.result)) return exact(a.result) ? -1 : 1;
    if (!exact(a.result)) {
      const left = complexity(a.result), right = complexity(b.result);
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return left[i] - right[i];
      }
    }
    const category = (PRIORITY[a.result.category] ?? 5) - (PRIORITY[b.result.category] ?? 5);
    return category || a.index - b.index;
  }).map(item => item.result);
}
