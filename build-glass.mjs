import { build } from 'esbuild';
import { readdir, cp, mkdir, rm } from 'node:fs/promises';
const exclude=new Set(['dist','node_modules','vendor','package.json','package-lock.json','pnpm-lock.yaml','build-glass.mjs','ammar-glass-bridge.jsx','vercel.json','api','index.html']);
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for(const e of await readdir('.',{withFileTypes:true})){
 if(e.name.startsWith('.')||exclude.has(e.name))continue;
 await cp(e.name,'dist/'+e.name,{recursive:true});
}
await build({entryPoints:['ammar-glass-bridge.jsx'],outfile:'dist/ammar-glass-bundle.js',bundle:true,minify:true,jsx:'automatic',platform:'browser',target:['safari16','chrome105','firefox105'],define:{'process.env.NODE_ENV':'"production"'}});
await cp('vendor/liquid-glass/LICENSE','dist/liquid-glass-LICENSE.txt');
