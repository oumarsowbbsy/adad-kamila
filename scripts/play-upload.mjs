#!/usr/bin/env node
// Envoie un App Bundle (.aab) sur Google Play via l'API Google Play Developer, sans outil externe.
// Usage : node scripts/play-upload.mjs <fichier.aab>
//         node scripts/play-upload.mjs --next-version-code [minimum]
//           affiche le prochain versionCode accepté : le plus grand déjà utilisé sur Google Play (toutes pistes
//           et tous les bundles envoyés) + 1, et au moins [minimum]. Rien n'est modifié sur Google Play.
// Variables d'environnement :
//   PLAY_SERVICE_ACCOUNT_JSON  chemin du fichier JSON du compte de service (variable CI de type File)
//   PLAY_PACKAGE_NAME          identifiant de l'application (défaut : com.adad.kamil.mobile)
//   PLAY_TRACK                 piste : internal (défaut), alpha (test fermé), beta (test ouvert), production
//   PLAY_RELEASE_STATUS        completed (défaut) ou draft (obligatoire tant que l'application n'a jamais été publiée)
//   PLAY_RELEASE_NAME          nom de la version affiché dans la Play Console (facultatif)
//   PLAY_RELEASE_NOTES         notes de version en français, 500 caractères maximum (facultatif)
import {createSign} from 'node:crypto';
import {readFileSync} from 'node:fs';

const API = 'https://androidpublisher.googleapis.com';
const fail = message => { console.error(`Play Store : ${message}`); process.exit(1); };

const nextVersionCode = process.argv[2] === '--next-version-code';
const minimum = nextVersionCode ? Number(process.argv[3] || 1) : 0;
if (nextVersionCode && (!Number.isSafeInteger(minimum) || minimum < 1)) fail('minimum de versionCode invalide.');
const bundlePath = nextVersionCode ? null : process.argv[2];
if (!nextVersionCode && !bundlePath) fail('chemin du fichier .aab manquant.');
const accountFile = process.env.PLAY_SERVICE_ACCOUNT_JSON;
if (!accountFile) fail('variable PLAY_SERVICE_ACCOUNT_JSON manquante.');
const packageName = process.env.PLAY_PACKAGE_NAME || 'com.adad.kamil.mobile';
const track = process.env.PLAY_TRACK || 'internal';
const status = process.env.PLAY_RELEASE_STATUS || 'completed';
if (!['internal', 'alpha', 'beta', 'production'].includes(track)) fail(`piste inconnue : ${track}.`);
if (!['completed', 'draft'].includes(status)) fail(`statut inconnu : ${status}.`);

let account;
try { account = JSON.parse(readFileSync(accountFile, 'utf8')); }
catch { fail('le fichier du compte de service est illisible (JSON attendu).'); }
if (!account.client_email || !account.private_key) fail('le fichier du compte de service est incomplet.');

const b64url = value => Buffer.from(value).toString('base64url');

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64url(JSON.stringify({alg: 'RS256', typ: 'JWT'}))}.${b64url(JSON.stringify({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: tokenUri, iat: now, exp: now + 3600,
  }))}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
  const response = await fetch(tokenUri, {
    method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}`}),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) fail(`authentification Google refusée (${response.status} ${body.error || ''}).`);
  return body.access_token;
}

async function call(token, method, path, {body, headers = {}} = {}) {
  const response = await fetch(`${API}${path}`, {method, headers: {Authorization: `Bearer ${token}`, ...headers}, body});
  const text = await response.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* réponse non JSON */ }
  if (!response.ok) fail(`${method} ${path.split('?')[0]} → ${response.status} : ${json.error?.message || text.slice(0, 300)}`);
  return json;
}

const token = await accessToken();
const app = `/androidpublisher/v3/applications/${encodeURIComponent(packageName)}`;
const edit = await call(token, 'POST', `${app}/edits`, {body: '{}', headers: {'Content-Type': 'application/json'}});

if (nextVersionCode) {
  // Google refuse un versionCode déjà utilisé ou inférieur à celui d'une version déjà installée.
  const [tracks, bundles] = await Promise.all([
    call(token, 'GET', `${app}/edits/${edit.id}/tracks`), call(token, 'GET', `${app}/edits/${edit.id}/bundles`)]);
  const used = [
    ...(tracks.tracks ?? []).flatMap(t => (t.releases ?? []).flatMap(r => r.versionCodes ?? [])),
    ...(bundles.bundles ?? []).map(b => b.versionCode),
  ].map(Number).filter(Number.isSafeInteger);
  await call(token, 'DELETE', `${app}/edits/${edit.id}`);
  const highest = used.length ? Math.max(...used) : 0;
  console.error(`Play Store : plus grand versionCode déjà utilisé : ${highest || 'aucun'}.`);
  console.log(Math.max(minimum, highest + 1));
  process.exit(0);
}

console.log(`Modification ouverte (${edit.id}), envoi de ${bundlePath}…`);

const uploaded = await call(token, 'POST', `/upload${app}/edits/${edit.id}/bundles?uploadType=media`, {
  body: readFileSync(bundlePath), headers: {'Content-Type': 'application/octet-stream'},
});
console.log(`App Bundle accepté : versionCode ${uploaded.versionCode}`);

const release = {versionCodes: [String(uploaded.versionCode)], status};
if (process.env.PLAY_RELEASE_NAME) release.name = process.env.PLAY_RELEASE_NAME.slice(0, 50);
const notes = (process.env.PLAY_RELEASE_NOTES || '').trim();
if (notes) release.releaseNotes = [{language: 'fr-FR', text: notes.slice(0, 500)}];
await call(token, 'PUT', `${app}/edits/${edit.id}/tracks/${track}`, {
  body: JSON.stringify({track, releases: [release]}), headers: {'Content-Type': 'application/json'},
});

await call(token, 'POST', `${app}/edits/${edit.id}:commit`);
console.log(`Version ${uploaded.versionCode} publiée sur la piste « ${track} » (statut ${status}).`);
