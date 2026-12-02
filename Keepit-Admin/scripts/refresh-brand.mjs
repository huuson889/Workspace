// Copy the existing Keepit brand exactly; never redraw or regenerate it.
import {readFile,writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),svg=await readFile(new URL('../Keepit-OCR/assets/icons/icon.svg',root));
const uri='data:image/svg+xml;base64,'+svg.toString('base64');
await writeFile(new URL('web/brand.js',root),`// Exact Keepit extension asset. Refresh with node scripts/refresh-brand.mjs.\nexport const brandSrc=${JSON.stringify(uri)};\nexport const brandImage='<img class="keepit-logo" src="'+brandSrc+'" alt="" width="37" height="37">';\n`);
let html=await readFile(new URL('web/index.html',root),'utf8');html=html.replace(/<link rel="icon"[^>]*>/,`<link rel="icon" type="image/svg+xml" href="${uri}">`);await writeFile(new URL('web/index.html',root),html);
await writeFile(new URL('tests/brand-integrity.json',root),JSON.stringify({source:'../Keepit-OCR/assets/icons/icon.svg',sha256:createHash('sha256').update(svg).digest('hex'),method:'byte-for-byte embedding as base64 in UI and favicon; no extension changes'},null,2));
