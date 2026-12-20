import { spawnSync } from 'node:child_process';
const env={...process.env,FIREKEEPER_PREVIEW_NOINDEX:'1',FIREKEEPER_STAGING_BUILD:'1'};
for(const args of [['scripts/optimize-images-webp.mjs'],['node_modules/vite/bin/vite.js','build']]){
  const r=spawnSync(process.execPath,args,{env,stdio:'inherit'});
  if(r.status!==0)process.exit(r.status??1);
}
