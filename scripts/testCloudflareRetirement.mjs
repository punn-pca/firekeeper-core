import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

// Rehearse on committed source only. Never remove anything in the actual checkout,
// modify its lockfile, use remote D1, or send credentials to the disposable build.
// Linux CI is the supported environment; prefer the package cache and fetch
// missing public npm artifacts just as the regular CI install does.
assert.equal(process.platform,'linux','Run retirement rehearsal in Linux CI');
const root=resolve(process.cwd());
const checkout=spawnSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'});
assert.equal(checkout.status,0);
assert.equal(resolve(checkout.stdout.trim()),root,'Run from repository root');
const work=mkdtempSync(join(tmpdir(),'firekeeper-retirement-'));
const dest=join(work,'checkout');
mkdirSync(dest);
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
  ['PATH','HOME','USER','TMPDIR','LANG','LC_ALL','NPM_CONFIG_CACHE','npm_config_cache'].includes(k)));
Object.assign(env,{CI:'true',WRANGLER_SEND_METRICS:'false'});
function run(cmd,args,cwd=dest) {
  console.log('Retirement rehearsal: '+cmd+' '+args.join(' '));
  const result=spawnSync(cmd,args,{cwd,env,stdio:'inherit',timeout:240000});
  assert.equal(result.status,0,'Retirement rehearsal failed: '+cmd+' '+args.join(' '));
}
const legacyPaths=['server.ts','src/server','Dockerfile','firebase-applet-config.json','firebase-blueprint.json','firekeeper-cloud-run-fix.patch','.gcloudignore','.dockerignore','.env.example'];
const legacyPackages=['express','cors','firebase','firebase-admin','@google-cloud/firestore','@types/express','@types/cors'];
// CORS itself is not exclusive to the legacy server; Vite or another dependency
// may need it transitively. The Express and Firebase runtime must be absent.
const mustBeAbsent=legacyPackages.filter(x=>x!=='cors'&&x!=='@types/cors');
try {
  const archive=join(work,'source.tar');
  run('git',['archive','--format=tar','--output='+archive,'HEAD'],root);
  run('tar',['-xf',archive,'-C',dest]);
  for(const path of legacyPaths)rmSync(join(dest,path),{recursive:true,force:true});
  for(const path of legacyPaths)assert.ok(!existsSync(join(dest,path)),'Legacy file still present: '+path);
  const manifestPath=join(dest,'package.json');
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  for(const name of legacyPackages) {
    delete manifest.dependencies?.[name];
    delete manifest.devDependencies?.[name];
  }
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  // Re-resolve only the disposable lockfile, preferring cache, then perform a fresh
  // install. No node_modules are copied or inherited from the original checkout.
  run('npm',['install','--package-lock-only','--ignore-scripts','--prefer-offline','--no-audit','--no-fund']);
  const lock=JSON.parse(readFileSync(join(dest,'package-lock.json'),'utf8'));
  for(const pkg of mustBeAbsent) {
    assert.ok(!Object.keys(lock.packages||{}).some(p=>p.endsWith('/node_modules/'+pkg)||p==='node_modules/'+pkg),'Legacy package remains in reduced lockfile: '+pkg);
  }
  run('npm',['ci','--offline','--no-audit','--no-fund']);
  for(const pkg of mustBeAbsent)assert.ok(!existsSync(join(dest,'node_modules',pkg)),'Legacy package installed: '+pkg);
  run('npm',['exec','--offline','--','tsc','--noEmit','-p','tsconfig.worker.json']);
  run('npm',['run','build']);
  run('node',['scripts/testWorkerRuntimeBoundary.mjs']);
  run('npm',['run','test:worker-http']);
  for(const script of ['test:cloudflare-bridge','test:gemini-enterprise','test:worker-claim-benchmark'])run('npm',['run',script]);
  for(const path of [
    'scripts/testPcaSharedServices.ts','scripts/testWorkerClaimPublicationGate.ts',
    'scripts/testWorkerAuditRetention.ts','scripts/testHumanDecisionGate.ts',
    'scripts/testWorkerN8nConfig.ts','scripts/testFloodData.ts','scripts/testContextualSearchResolver.ts',
    'scripts/testMobileNavigationBoundary.ts',
  ])run('node',['--import','tsx',path]);
  run('node',['scripts/testSeoOutput.mjs']);
  console.log('Worker-only rehearsal passed without the legacy server files and selected installed Express/Firebase/Firestore packages.');
} finally {
  rmSync(work,{recursive:true,force:true});
}
