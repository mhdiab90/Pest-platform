import { mkdir, copyFile, access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build, transform } from 'esbuild';

const required = ['index.html', 'code-intelligence.js', 'pest-crm-module.js', 'hr-salaries-module.js', 'financial-module.js', 'financial-api.js', 'capacitor-bridge.mjs', 'firebase-messaging-sw.js', 'assets/pest-logo-horizontal.webp', 'assets/icon.png', 'assets/pest-ui-theme.css', 'assets/pest-ui-modern-theme.css'];
for (const file of required) {
  try { await access(file); }
  catch { throw new Error('Required mobile build input is missing: ' + file); }
}

await mkdir('www', { recursive: true });
await copyFile('index.html', 'www/index.html');
await copyFile('code-intelligence.js', 'www/code-intelligence.js');
await copyFile('pest-crm-module.js', 'www/pest-crm-module.js');
await copyFile('hr-salaries-module.js', 'www/hr-salaries-module.js');
await copyFile('financial-module.js', 'www/financial-module.js');
await copyFile('firebase-messaging-sw.js', 'www/firebase-messaging-sw.js');
await mkdir('www/assets', { recursive: true });
await copyFile('assets/pest-logo-horizontal.webp', 'www/assets/pest-logo-horizontal.webp');
await copyFile('assets/icon.png', 'www/assets/icon.png');
await copyFile('assets/pest-ui-theme.css', 'www/assets/pest-ui-theme.css');
await copyFile('assets/pest-ui-modern-theme.css', 'www/assets/pest-ui-modern-theme.css');

let html = await readFile('www/index.html', 'utf8');
const babelScripts = [...html.matchAll(/<script type="text\/babel">([\s\S]*?)<\/script>/gi)];
if (babelScripts.length !== 1) {
  throw new Error('Expected exactly one main Babel application script; found ' + babelScripts.length + '.');
}
const compiled = await transform(babelScripts[0][1], {
  loader: 'jsx', target: 'es2020', minify: true, legalComments: 'none'
});
const appHash = createHash('sha256').update(compiled.code).digest('hex').slice(0, 16);
const appBundleName = 'app.' + appHash + '.js';
await writeFile('www/' + appBundleName, compiled.code, 'utf8');
html = html.replace(babelScripts[0][0], '<script defer src="./' + appBundleName + '"></script>');

// Defer external scripts while preserving their document order.
html = html.replace(/<script\b([^>]*?)src="([^"]+)"([^>]*)><\/script>/gi, (all, before, src, after) => {
  if (/\b(?:xlsx-js-style|pdf\.js\/3\.11\.174\/pdf\.min\.js|pdf-lib\/1\.17\.1\/pdf-lib\.min\.js)/i.test(src)) {
    return '<script' + before + 'src="' + src + '"' + after.replace(/\s+defer\b/i, '') + ' async></script>';
  }
  if (/\bdefer\b/i.test(before + ' ' + after)) return all;
  return '<script' + before + 'src="' + src + '"' + after + ' defer></script>';
});

// Babel Standalone is unnecessary after build-time JSX compilation.
html = html.replace(/<script[^>]+babel-standalone[^>]*><\/script>/i, '');
const preconnects = [
  '<link rel="preconnect" href="https://cdn.tailwindcss.com">',
  '<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>',
  '<link rel="preconnect" href="https://www.gstatic.com" crossorigin>',
  '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>'
].filter(link => !html.includes(link)).join('\n  ');
const githubRef = process.env.GITHUB_REF || '';
const otaChannel = githubRef.endsWith('/main') ? 'stable' : 'preview';
const otaWorkerBase = otaChannel === 'preview'
  ? 'https://feature-mobile-push-performance-pest-platform.ai-mhdiab90.workers.dev'
  : 'https://pest-platform.ai-mhdiab90.workers.dev';
const otaConfigScript = '<script>window.PEST_OTA_CONFIG=' +
  JSON.stringify({ channel: otaChannel, workerBase: otaWorkerBase }) +
  ';</script>';
const sharedThemeLink = '<link rel="stylesheet" href="./assets/pest-ui-theme.css?v=20261201-4">';
const modernThemeLink = '<link rel="stylesheet" href="./assets/pest-ui-modern-theme.css?v=20261231-2">';
html = html.replace('</head>', '  ' + otaConfigScript + '\n  ' + preconnects + '\n  ' + sharedThemeLink + '\n  ' + modernThemeLink + '\n</head>');
await writeFile('www/index.html', html, 'utf8');

await build({
  entryPoints: ['capacitor-bridge.mjs'], bundle: true, platform: 'browser',
  format: 'iife', target: ['es2020'], outfile: 'www/capacitor-bridge.js',
  sourcemap: false, minify: true
});
console.log('Optimized mobile assets: JSX precompiled into ' + appBundleName + ', scripts deferred in order, Babel runtime removed.');
