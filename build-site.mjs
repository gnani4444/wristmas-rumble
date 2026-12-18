import {readdir,copyFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
import sharp from 'sharp';
const out='wristmas-site/client/';
await mkdir(out,{recursive:true});
await Promise.all((await readdir('public')).map(name=>name.endsWith('.png')
  ? sharp('public/'+name).resize(480,480,{fit:'inside'}).png({palette:true,effort:3}).toFile(out+name)
  : copyFile('public/'+name,out+name)));
await copyFile('node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2',out+'jersey.woff2');
await build({entryPoints:['node_modules/qrcode/lib/browser.js'],bundle:true,platform:'browser',minify:true,format:'esm',outfile:out+'qr.js'});
process.chdir('wristmas-site');
await import('./wristmas-site/build.mjs');
