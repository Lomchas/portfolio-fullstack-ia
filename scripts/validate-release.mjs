#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, copyFile, lstat, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const npm = win ? 'npm.cmd' : 'npm';
const flags = new Set();
const values = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (['--audit', '--offline', '--help', '--allow-dirty'].includes(arg)) flags.add(arg);
  else if (['--python', '--cache', '--output'].includes(arg) && process.argv[i+1] && !process.argv[i+1].startsWith('--')) values[arg] = process.argv[++i];
  else { console.error('Argumento no válido:', arg); process.exit(2); }
}
if (flags.has('--help')) {
  console.log('node scripts/validate-release.mjs [--audit | --offline] [--cache DIR] [--output NUEVO_DIR] [--python EJECUTABLE] [--allow-dirty]');
  process.exit(0);
}
if (flags.has('--audit') && flags.has('--offline')) { console.error('--audit necesita red; no combinar con --offline'); process.exit(2); }
const python = values['--python'] || (win ? 'python' : 'python3.12');
const git = (...args) => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) throw r.error || new Error(`git ${args[0]}: ${r.stderr}`);
  return r.stdout;
};
const sha = git('rev-parse','HEAD').trim();
const dirty = git('status','--porcelain').trim();
if (dirty && !flags.has('--allow-dirty')) { console.error('Checkout no limpio. Haz commit o usa --allow-dirty (solo archivos trazados).'); process.exit(2); }
if (process.versions.node.split('.')[0] !== '24') { console.error('Se requiere Node 24: actual',process.version); process.exit(2); }
const output = values['--output'] ? resolve(values['--output']) : await mkdtemp(join(tmpdir(),'portfolio-evidence-'));
if (values['--output']) await mkdir(output, { mode: 0o700 }); // refuse existing directories
const work = await mkdtemp(join(tmpdir(),'portfolio-validation-'));
const cache = resolve(values['--cache'] || join(work,'npm-cache'));
const npmrc = join(work,'empty-user.npmrc');
const globalNpmrc = join(work,'empty-global.npmrc');
await writeFile(npmrc,'');
await writeFile(globalNpmrc,'');
const results = [];
const active = new Set();
let interrupted = false;
let server;
// Allow runtime/network settings needed to fetch public dependencies, not application credentials.
const env = {};
for (const k of ['PATH','Path','PATHEXT','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','TMPDIR','HOME','USERPROFILE','LANG','LC_ALL','HTTP_PROXY','HTTPS_PROXY','NO_PROXY','http_proxy','https_proxy','no_proxy','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR','REQUESTS_CA_BUNDLE']) if (process.env[k] !== undefined) env[k] = process.env[k];
Object.assign(env,{TZ:'America/Bogota',NEXT_TELEMETRY_DISABLED:'1',CI:'true',PYTHONDONTWRITEBYTECODE:'1',npm_config_userconfig:npmrc,npm_config_globalconfig:globalNpmrc,npm_config_registry:'https://registry.npmjs.org/',npm_config_cache:cache,npm_config_fund:'false',npm_config_audit:'false',npm_config_ignore_scripts:'true'});
if (flags.has('--offline')) env.npm_config_offline='true';
const kill = (child, force=false) => {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (win) spawnSync('taskkill',['/pid',String(child.pid),'/T','/F'],{stdio:'ignore'});
    else process.kill(-child.pid,force?'SIGKILL':'SIGTERM');
  } catch { /* already gone */ }
};
for (const sig of ['SIGINT','SIGTERM']) process.on(sig,()=>{ interrupted=true; for(const child of active) kill(child,true); });
function start(command,args,cwd,file,extraEnv={}) {
  const fd=openSync(file,'w',0o600);
  let child;
  try { child=spawn(command,args,{cwd,env:{...env,...extraEnv},stdio:['ignore',fd,fd],detached:!win,shell:win&&command===npm,windowsHide:true}); }
  finally { closeSync(fd); }
  active.add(child);
  const done=new Promise(resolve=>{
    child.once('error',error=>resolve({code:null,error:error.message}));
    child.once('close',(code,signal)=>resolve({code,signal}));
  }).finally(()=>active.delete(child));
  return {child,done};
}
function record(name,status,start,details={}) {
  const result={name,status,seconds:Math.round((Date.now()-start)/100)/10,...details};
  results.push(result); console.log(`${status.padEnd(7)} ${name} (${result.seconds}s)${details.error?' — '+details.error:''}`);
  return status==='PASS';
}
async function step(name,command,args,cwd,extraEnv={},timeoutMs=300000) {
  const started=Date.now(),log=`${name}.log`;
  if(interrupted) return record(name,'SKIP',started,{error:'interrumpido'});
  let timedOut=false,timer;
  try {
    const p=start(command,args,cwd,join(output,log),extraEnv);
    timer=setTimeout(()=>{timedOut=true;kill(p.child,true);},timeoutMs);
    const r=await p.done;
    return record(name,r.code===0&&!timedOut&&!interrupted?'PASS':'FAIL',started,{command:[command,...args],log,exitCode:r.code,signal:r.signal,...(timedOut?{error:'timeout'}:r.error?{error:r.error}:{})});
  } catch (error) {return record(name,'FAIL',started,{log,error:error.message});}
  finally {clearTimeout(timer);}
}
const skip=(name,reason)=>record(name,'SKIP',Date.now(),{error:reason});
async function trackedCopy() {
  const roots=['frontend_projects/01-crm-ventas-ia/','frontend_projects/02-norte/','enterprise_platform/','docs/'];
  for(const relative of git('ls-files','-z').split('\0')){
    if(!roots.some(p=>relative.startsWith(p))) continue;
    if(/(^|\/)\.env(?:\.|$)/.test(relative) && !relative.endsWith('.env.example')) throw new Error(`Archivo .env secreto trazado: ${relative}`);
    const from=join(root,relative),to=join(work,relative);
    const info=await lstat(from);
    if(!info.isFile()) throw new Error(`Archivo no regular: ${relative}`);
    await mkdir(dirname(to),{recursive:true}); await copyFile(from,to);
  }
}
async function withServer(crm) {
  const started=Date.now(),log='crm-server.log';
  try {
    const port=await new Promise((res,rej)=>{const s=createServer();s.once('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?rej(e):res(p));});});
    const origin=`http://127.0.0.1:${port}`;
    server=start(process.execPath,[join(crm,'node_modules','next','dist','bin','next'),'start','--hostname','127.0.0.1','--port',String(port)],crm,join(output,log));
    let ready=false;
    for(let tries=0;tries<60&&!interrupted;tries++){
      if(server.child.exitCode!==null||server.child.signalCode!==null) break;
      try {const r=await fetch(`${origin}/`,{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break;}}catch{}
      await delay(500);
    }
    if(!ready||server.child.exitCode!==null||server.child.signalCode!==null) throw new Error('Servidor no listo');
    // Verify both the home page and a CRM page, in addition to lab/API smoke tests.
    for(const route of ['/','/leads']){const r=await fetch(origin+route,{signal:AbortSignal.timeout(3000)});if(r.status!==200) throw new Error(`${route}: HTTP ${r.status}`); await r.arrayBuffer();}
    record('crm-server','PASS',started,{log,origin});
    const smokeTests=['tests/smoke.mjs'];
    if((await readdir(join(crm,'tests'))).includes('security-headers.test.mjs')) smokeTests.push('tests/security-headers.test.mjs');
    await step('crm-smoke',process.execPath,['--test',...smokeTests],crm,{DEMO_ORIGIN:origin},90000);
  } catch(e) {record('crm-server','FAIL',started,{log,error:e.message});skip('crm-smoke','servidor no disponible');}
  finally {if(server){kill(server.child);await Promise.race([server.done,delay(2000)]);kill(server.child,true);await Promise.race([server.done,delay(2000)]);server=undefined;}}
}
const npmArgs=['ci','--ignore-scripts','--no-fund','--no-audit'];
try {
  const versions=spawnSync(python,['--version'],{env,encoding:'utf8'});
  if(versions.error||versions.status!==0||!/^Python 3\.12\./.test(versions.stdout.trim())) throw new Error(`Se requiere Python 3.12: ${versions.stdout||versions.error?.message||versions.stderr}`);
  console.log(`SHA ${sha}${dirty?' (archivos trazados modificados; no reproduce un SHA limpio)':''} · Node ${process.version} · ${versions.stdout.trim()}\nEvidencia: ${output}`);
  await trackedCopy();
  const crm=join(work,'frontend_projects','01-crm-ventas-ia'), norte=join(work,'frontend_projects','02-norte'),pilot=join(work,'enterprise_platform');
  const crmTests=(await readdir(join(crm,'tests'))).filter(f=>f.endsWith('.test.mjs')&&f!=='security-headers.test.mjs').sort().map(f=>`tests/${f}`);
  if(!crmTests.length) throw new Error('No hay pruebas unitarias CRM');
  await step('crm-unit',process.execPath,['--test',...crmTests],crm);
  await step('pilot-python',python,['-m','unittest','discover','-v'],pilot,{},180000);
  const pilotWebTests=(await readdir(join(pilot,'web'))).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>`web/${f}`);
  if(!pilotWebTests.length) record('pilot-client','FAIL',Date.now(),{error:'No hay pruebas web del piloto'});
  else await step('pilot-client',process.execPath,['--test',...pilotWebTests],pilot);
  // Never execute package lifecycle installation scripts or invoke cloud workflows.
  const crmInstalled=await step('crm-install',npm,npmArgs,crm,{},600000);
  if(crmInstalled){
    await step('crm-typecheck',npm,['run','typecheck'],crm);
    await step('crm-lint',npm,['run','lint'],crm);
    if(await step('crm-build',npm,['run','build'],crm,{},360000)) await withServer(crm);
    else {skip('crm-server','build fallido');skip('crm-smoke','build fallido');}
  }else for(const name of ['crm-typecheck','crm-lint','crm-build','crm-server','crm-smoke']) skip(name,'instalación fallida');
  const norteInstalled=await step('norte-install',npm,npmArgs,norte,{},600000);
  if(norteInstalled){
    await step('norte-unit',npm,['test'],norte);
    if(await step('norte-build',npm,['run','build'],norte)){
      const started=Date.now();
      try{const generated=await readFile(join(norte,'dist','index.html')),committed=await readFile(join(crm,'public','lab','norte','index.html'));record('norte-demo-sync',generated.equals(committed)?'PASS':'FAIL',started,generated.equals(committed)?{}:{error:'HTML compilado no coincide con el trazado'});}catch(e){record('norte-demo-sync','FAIL',started,{error:e.message});}
    }else skip('norte-demo-sync','Norte no compiló');
  }else for(const name of ['norte-unit','norte-build','norte-demo-sync']) skip(name,'instalación fallida');
  if(flags.has('--audit')) for(const [label,cwd] of [['crm',crm],['norte',norte]]){
    await step(`${label}-audit`,npm,['audit','--package-lock-only','--json','--audit-level=low'],cwd,{},180000);
    await step(`${label}-audit-prod`,npm,['audit','--omit=dev','--package-lock-only','--json','--audit-level=low'],cwd,{},180000);
  }
  else console.log('NE      Auditoría de registro no solicitada (--audit). No equivale a cero avisos.');
} catch(e){record('setup','FAIL',Date.now(),{error:e.message});}
finally {
  for(const child of active) kill(child,true);
  const failed=interrupted||results.some(r=>r.status!=='PASS');
  const report={sha,dirty:!!dirty,trackedOnly:true,startedWith:{node:process.version,python,platform:process.platform},auditRequested:flags.has('--audit'),interrupted,success:!failed,results};
  await writeFile(join(output,'summary.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  await rm(work,{recursive:true,force:true});
  console.log(`\n${failed?'FAIL':'PASS'}: ${results.filter(r=>r.status==='PASS').length}/${results.length} etapas; ${output}`);
  process.exitCode=interrupted?130:failed?1:0;
}
