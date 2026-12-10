// Arma dist/worker.js: un worker de Cloudflare que lleva adentro todos los archivos de la app y los sirve.
// Se usa así porque la subida de "assets" de wrangler no pasa por el proxy de la sesión; un script solo sí.
// Uso: node scripts/empaquetar.mjs  (lo corre "npm run deploy" antes de publicar)
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const IGNORAR = new Set(['tests', 'scripts', 'dist', 'node_modules', 'package.json', 'wrangler.jsonc', '.assetsignore', '_headers', '.wrangler']);
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
};

const archivos = {};
(function recorrer(dir) {
  for (const nombre of readdirSync(dir)) {
    if (IGNORAR.has(nombre) || nombre.startsWith('.')) continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) { recorrer(ruta); continue; }
    const tipo = TIPOS[extname(nombre)];
    if (!tipo) continue;
    archivos['/' + relative(raiz, ruta)] = { tipo, b64: readFileSync(ruta).toString('base64') };
  }
})(raiz);

const codigo = `// Generado por scripts/empaquetar.mjs: no editar a mano.
const ARCHIVOS = ${JSON.stringify(archivos)};
const cache = new Map();
function cuerpo(ruta) {
  if (!cache.has(ruta)) cache.set(ruta, Uint8Array.from(atob(ARCHIVOS[ruta].b64), (c) => c.charCodeAt(0)));
  return cache.get(ruta);
}
export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método no permitido', { status: 405 });
    let ruta = decodeURIComponent(new URL(request.url).pathname);
    if (ruta.endsWith('/')) ruta += 'index.html';
    if (ruta === '/index.html' && new URL(request.url).pathname === '/index.html') return Response.redirect(new URL('/', request.url), 301);
    if (!ARCHIVOS[ruta]) ruta = ruta.includes('.') ? null : '/index.html';
    if (!ruta) return new Response('No encontrado', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : cuerpo(ruta), { headers: {
      'content-type': ARCHIVOS[ruta].tipo, 'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    } });
  },
};
`;
mkdirSync(join(raiz, 'dist'), { recursive: true });
writeFileSync(join(raiz, 'dist/worker.js'), codigo);
console.log(`dist/worker.js: ${Object.keys(archivos).length} archivos, ${Math.round(codigo.length / 1024)} KB`);
