// Pre-renderiza la página en ../docs/index.html y genera robots.txt y sitemap.xml.
// Se ejecuta después de `vite build` (cliente) y `vite build --ssr` (servidor).
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

// Rastreadores de entrenamiento / recolección para IA que respetan robots.txt
const AI_CRAWLERS = [
  'GPTBot', 'ClaudeBot', 'anthropic-ai', 'Claude-Web', 'CCBot', 'Google-Extended', 'Applebot-Extended',
  'Bytespider', 'meta-externalagent', 'FacebookBot', 'Amazonbot', 'cohere-ai', 'cohere-training-data-crawler',
  'Diffbot', 'Omgilibot', 'omgili', 'ImagesiftBot', 'AI2Bot', 'PetalBot', 'Timpibot', 'img2dataset', 'Kangaroo Bot',
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Carpeta publicada por GitHub Pages (main → /docs), definida en vite.config.js
const dist = path.join(root, '..', 'docs');
const ssrDir = path.join(root, 'dist-ssr');

const { render, structuredData } = await import(pathToFileURL(path.join(ssrDir, 'entry-server.js')).href);

const indexPath = path.join(dist, 'index.html');
const template = await readFile(indexPath, 'utf8');
if (!template.includes('<!--app-html-->')) throw new Error('Falta el marcador <!--app-html--> en index.html');
if (!template.includes('<!--structured-data-->')) throw new Error('Falta el marcador <!--structured-data--> en index.html');

// La URL canónica ya fue inyectada en el HTML por vite.config.js: se reutiliza.
const siteUrl = template.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (!siteUrl) throw new Error('No se encontró la URL canónica en index.html');
const today = new Date().toISOString().slice(0, 10);

// `<` escapado: el JSON va dentro de un <script> y ningún texto debe poder cerrarlo
const jsonLd = JSON.stringify(structuredData(siteUrl, today)).replace(/</g, '\\u003c');
await writeFile(
  indexPath,
  template
    .replace('<!--structured-data-->', `<script type="application/ld+json">${jsonLd}</script>`)
    .replace('<!--app-html-->', render()),
);

await writeFile(
  path.join(dist, 'robots.txt'),
  `# Buscadores: bienvenidos.
User-agent: *
Allow: /
# Preferencias de uso del contenido: sí a la búsqueda, no al entrenamiento de IA
Content-Signal: search=yes, ai-train=no

# Rastreadores que recogen contenido para entrenar o alimentar modelos de IA: no.
# (Los de búsqueda de esos mismos servicios no están aquí: pueden enlazar la página.)
${AI_CRAWLERS.map((bot) => `User-agent: ${bot}`).join('\n')}
Disallow: /

Sitemap: ${siteUrl}sitemap.xml
`,
);
await writeFile(
  path.join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${siteUrl}</loc>
    <lastmod>${today}</lastmod>
    <image:image><image:loc>${siteUrl}og-image.png</image:loc></image:image>
  </url>
</urlset>
`,
);

await rm(ssrDir, { recursive: true, force: true });
console.log(`✓ pre-renderizado docs/index.html · robots.txt · sitemap.xml (${siteUrl})`);
