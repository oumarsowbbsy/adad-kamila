// Compile l'application installée (Android / iOS) avec l'adresse du serveur :
//   ADAD_SERVER_URL=https://adad.example.com npm run build:native
// L'adresse est intégrée à la compilation : la version web, servie par le serveur, n'en a pas besoin.
import {spawnSync} from 'node:child_process';

const raw = (process.env.ADAD_SERVER_URL ?? '').trim().replace(/\/+$/, '');
let url;
try { url = new URL(raw); } catch { url = null; }
if (!url || url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
  console.error('ADAD_SERVER_URL doit être une adresse https sans chemin, par exemple https://adad.example.com');
  process.exit(1);
}
const args = ['ng', 'build', '--define', `ADAD_SERVER_URL=${JSON.stringify(url.origin)}`];
console.info(`[build:native] serveur=${url.origin}`);
const result = spawnSync('npx', args, {stdio: 'inherit', shell: process.platform === 'win32'});
process.exit(result.status ?? 1);
