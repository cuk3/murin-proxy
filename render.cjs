'use strict';

// Render assigns its final hostname at creation. Use only this deployment's exact HTTPS origin.
const fs = require('node:fs');
const path = require('node:path');
const files = [
  'index.html', 'app.js', 'install.js', 'catalog.js', 'ranking.js', 'rating-config.js', 'style.css',
  'manifest.webmanifest', 'sw.js', 'assets/Manrope-LICENSE.txt', 'assets/Map-LICENSE.txt',
  'assets/QR-LICENSE.txt', 'assets/cyrillic.woff2', 'assets/latin.woff2', 'assets/icon-192.png',
  'assets/icon-512.png', 'assets/qr.js', 'assets/world.svg', 'assets/dog.png',
  'assets/murin.svg', 'assets/murin-192.png', 'assets/murin-512.png',
  'assets/murin-1024.png', 'assets/murin-maskable.png'
];
module.exports = files;

if (require.main === module) {
  const host = process.env.RENDER_EXTERNAL_HOSTNAME || new URL(process.env.RENDER_EXTERNAL_URL).hostname;
  if (!/^[a-z0-9-]+\.onrender\.com$/.test(host)) throw new Error('Expected the Render site hostname');
  const dist = path.join(__dirname, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  for (const file of files) fs.copyFileSync(path.join(__dirname, file), path.join(dist, file));
  fs.appendFileSync(path.join(dist, 'rating-config.js'),
    '\nwindow.murinSupabase.renderOrigin = ' + JSON.stringify('https://' + host) + ';\n');
  console.log('Built ' + files.length + ' public files for https://' + host);
}
