import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replaceSelection, deleteSelection, sanitizeArabicInput} from '../src/app/features/calculator/services/arabic-text-edit.ts';
import {orderPublishedResults} from '../src/app/features/reverse-search/published-result-order.ts';

test('le clavier insère au curseur', () => {
  assert.deepEqual(replaceSelection('كتب', 1, 1, 'ا'), {text: 'كاتب', caret: 2});
});
test('la saisie remplace la sélection', () => {
  assert.deepEqual(replaceSelection('الله كريم', 5, 9, 'رحيم'), {text: 'الله رحيم', caret: 9});
});
test('effacement au curseur et effacement de la sélection', () => {
  assert.deepEqual(deleteSelection('كاتب', 2, 2), {text: 'كتب', caret: 1});
  assert.deepEqual(deleteSelection('الله كريم', 5, 9), {text: 'الله ', caret: 5});
});
test('effacement au début et texte vide', () => {
  assert.deepEqual(deleteSelection('الله', 0, 0), {text: 'الله', caret: 0});
  assert.deepEqual(deleteSelection('', 0, 0), {text: '', caret: 0});
});
test('le bouton espace garde un espace à la fin pour saisir le mot suivant', () => {
  assert.equal(sanitizeArabicInput(replaceSelection('الله', 4, 4, ' ').text).value, 'الله ');
  assert.equal(sanitizeArabicInput('الله  كريم').value, 'الله كريم');
});
test('le collage conserve les variantes arabes sans calcul implicite', () => {
  assert.deepEqual(sanitizeArabicInput('ؤ ئ ى'), {value: 'ؤ ئ ى', removedInvalidCharacters: false});
  assert.deepEqual(sanitizeArabicInput('الله ABC'), {value: 'الله ', removedInvalidCharacters: true});
  assert.deepEqual(sanitizeArabicInput('ﷲ ﻯ'), {value: 'ﷲ ﻯ', removedInvalidCharacters: false});
});

const result = (id, category, multiplier = 1, hasMultipliers) => ({id, value: 66, category,
  payload: {original: id, components: [{id: 'source', text: 'و', unitValue: 6, multiplier}], hasMultipliers}});
test('priorité Talsam > Nom ALLAH > Coran > Mots > Combinaison', () => {
  const input = [result('sum', 'COMBINATIONS'), result('word', 'WORDS'), result('quran', 'QURAN'),
    result('name', 'ALLAH_NAMES'), result('talsam', 'TALSAM')];
  assert.deepEqual(orderPublishedResults(input).map(r => r.id), ['talsam', 'name', 'quran', 'word', 'sum']);
  assert.equal(input[0].id, 'sum');
});
test('les sommes précèdent les multiplications, y compris celles des combinaisons connues', () => {
  const input = [result('nested', 'COMBINATIONS', 1, true), result('sum1', 'COMBINATIONS'),
    result('mult', 'COMBINATIONS', 11), result('sum2', 'COMBINATIONS')];
  assert.deepEqual(orderPublishedResults(input).map(r => r.id), ['sum1', 'sum2', 'nested', 'mult']);
});

test('les petits coefficients et la diversité précèdent les répétitions excessives', () => {
  const combination = (id, coefficients) => ({id, value: 240, category: 'COMBINATIONS', payload: {
    original: id, components: coefficients.map((multiplier, i) => ({id: `${id}-${i}`, text: id, unitValue: 1, multiplier}))
  }});
  const input = [combination('large', [9, 1]), combination('four', [4, 1]), combination('three', [3, 2]),
    combination('diverse', [3, 1, 1]), combination('single', [50000]), combination('sum', [1, 1, 1])];
  assert.deepEqual(orderPublishedResults(input).map(r => r.id), ['sum', 'three', 'diverse', 'four', 'single', 'large']);
});

test('une correspondance exacte précède une combinaison même si sa catégorie est moins prioritaire', () => {
  const known = {...result('known', 'COMBINATIONS'), payload: {...result('known', 'COMBINATIONS').payload, type: 'EXACT'}};
  const short = {...result('short', 'COMBINATIONS'), payload: {components: [{multiplier: 1}, {multiplier: 1}]}};
  const long = {...result('long', 'COMBINATIONS'), payload: {components: [{multiplier: 1}, {multiplier: 1}, {multiplier: 1}]}};
  assert.deepEqual(orderPublishedResults([long, short, known]).map(r => r.id), ['known', 'short', 'long']);
});
