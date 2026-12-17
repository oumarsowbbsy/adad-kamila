// Fast source audit: no browser, network, database or application credentials.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {parseTemplate, TmplAstText, TmplAstBoundText} from '@angular/compiler';

const root = fileURLToPath(new URL('../src/app/', import.meta.url));
const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const sourceFiles = walk(root).filter(file => !file.endsWith('.spec.ts'));
const catalogue = new Map();
for (const file of sourceFiles.filter(file => /[\\/]i18n[\\/](catalog|messages)\.ts$/.test(file))) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'messages' && ts.isArrayLiteralExpression(node.initializer)) {
      for (const row of node.initializer.elements) catalogue.set(row.elements[0].text, {en: row.elements[1].text, ar: row.elements[2].text});
    }
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'catalog' && ts.isObjectLiteralExpression(node.initializer)) {
      for (const item of node.initializer.properties) catalogue.set(item.name.text, Object.fromEntries(item.initializer.properties.map(p => [p.name.getText(source).replaceAll('"', ''), p.initializer.text])));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

test('each catalogue entry has English/Arabic text and preserves interpolation parameters', () => {
  const placeholders = value => [...value.matchAll(/\{\d+\}/g)].map(m => m[0]).sort();
  for (const [key, translations] of catalogue) {
    for (const language of ['en', 'ar']) {
      assert.ok(translations[language]?.trim(), `${language}: ${key}`);
      assert.deepEqual(placeholders(translations[language]), placeholders(key), `${language}: ${key}`);
    }
  }
});

test('all templates translate static interface text, accessibility labels and literal translation keys', () => {
  const missing = new Set();
  const checkKey = key => { if (typeof key === 'string' && !catalogue.has(key)) missing.add(key); };
  function expression(node, seen = new WeakSet()) {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (node.constructor.name === 'Call' && node.receiver?.name === 't') checkKey(node.args?.[0]?.value);
    if (node.constructor.name === 'BindingPipe' && ['translate', 'translateError'].includes(node.name)) checkKey(node.exp?.value);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => expression(child, seen));
      else expression(value, seen);
    }
  }
  for (const file of sourceFiles.filter(file => file.endsWith('.html'))) {
    const source = fs.readFileSync(file, 'utf8');
    const parsed = parseTemplate(source, file, {preserveWhitespaces: true});
    assert.ok(!parsed.errors?.length, `${file}: template syntax`);
    const visit = node => {
      if (node instanceof TmplAstText && /[A-Za-zÀ-ÿ]/.test(node.value) && !['Français', 'English'].includes(node.value.trim()))
        assert.fail(`${file}: untranslated text ${node.value.trim()}`);
      if (node instanceof TmplAstBoundText) expression(node.value.ast);
      for (const attribute of node.attributes ?? []) {
        if (['aria-label', 'title', 'placeholder', 'alt'].includes(attribute.name) && /[A-Za-zÀ-ÿ]/.test(attribute.value))
          assert.fail(`${file}: untranslated ${attribute.name}`);
      }
      for (const input of node.inputs ?? []) expression(input.value.ast);
      for (const property of ['children', 'branches', 'cases', 'empty', 'placeholder', 'loading', 'error']) {
        if (Array.isArray(node[property])) node[property].forEach(visit);
        else if (node[property] && typeof node[property] === 'object') visit(node[property]);
      }
    };
    parsed.nodes.forEach(visit);
  }
  assert.deepEqual([...missing].sort(), [], 'Missing translation keys');
});

test('all account, support and contribution validation messages have translations', () => {
  const services = fileURLToPath(new URL('../../adad-engine/src/main/java/com/adad/kamil/adadengine/application/service/', import.meta.url));
  for (const file of walk(services).filter(file => /(?:Account|Favorites|Support|Contribution).*Service\.java$/.test(path.basename(file)))) {
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/(?:error\(\d+,|throw new IllegalArgumentException\()\s*"([^"]+)"/g))
      assert.ok(catalogue.has(match[1]), `${path.basename(file)}: ${match[1]}`);
  }
});
