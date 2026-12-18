import { readdir,readFile,writeFile,mkdir,copyFile,rm } from 'node:fs/promises';
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'};
const assets = {};
for (const name of await readdir('client')) {
  const ext=name.split('.').pop();
  if (!types[ext]) continue;
  assets[name]=[types[ext],await readFile('client/'+name, ['png','woff2'].includes(ext)?'base64':'utf8')];
}
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
// A public clone can build and test without the owner's Site identity.
try {
  await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
} catch (error) {
  if (error.code!=='ENOENT') throw error;
  await rm('dist/.openai/hosting.json',{force:true});
}
await writeFile('dist/server/index.js','const ASSETS='+JSON.stringify(assets)+';\n'+await readFile('worker.js','utf8'));
