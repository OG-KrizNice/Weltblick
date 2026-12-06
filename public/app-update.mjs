import { translate as t } from './app-language.mjs';
export const APP_VERSION='1.0.0';
export const RELEASE_URL='https://github.com/OG-KrizNice/Weltblick/releases/latest';
export function compareVersions(a,b) {
 if(![a,b].every(v=>typeof v==='string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v)))throw Error('version');
 for(let i=0;i<3;i++){const c=Number(a.split('.')[i])-Number(b.split('.')[i]);if(c)return Math.sign(c);}
 return 0;
}
export function parseRelease(release,installed=APP_VERSION) {
 if(!release || release.draft || release.prerelease || !/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(release.tag_name))throw Error('release');
 const v=release.tag_name.slice(1);
 return {installed,available:compareVersions(v,installed)>0?v:undefined};
}
function bridge(method,input=''){
 if(!window.WeltblickNative)return;
 return new Promise((resolve,reject)=>{
  const id='u'+crypto.randomUUID();
  callbacks.set(id,{resolve,reject});
  const timer=setTimeout(()=>{if(callbacks.delete(id))reject(Error('timeout'));},75000);
  callbacks.get(id).timer=timer;
  WeltblickNative.update(id,method,input);
 });
}
const callbacks=new Map();
export function initUpdate(webCheck) {
 const open=document.querySelector('#update-open');
 if(!open)return;
 window.weltblickUpdateResult=(id,result)=>{
  const cb=callbacks.get(id);if(!cb)return;
  callbacks.delete(id);clearTimeout(cb.timer);
  if(result?.error)cb.reject(Error('update'));else cb.resolve(result?.value);
 };
 const d=document.createElement('dialog');d.className='theme-dialog';
 d.innerHTML='<div class="section-head"><h2>Auf Updates prüfen</h2><form method="dialog"><button class="secondary">Schließen</button></form></div><div class="stack"><p id="update-version"></p><p id="update-status" role="status"></p><div class="actions"><button id="update-check">Auf Updates prüfen</button><button id="update-install" hidden>Installieren</button><a id="update-release" href="'+RELEASE_URL+'" target="_blank" rel="noopener noreferrer" hidden>Release öffnen</a></div></div>';
 document.body.append(d);
 const version=d.querySelector('#update-version'), status=d.querySelector('#update-status'), check=d.querySelector('#update-check'), install=d.querySelector('#update-install'), release=d.querySelector('#update-release');
 let candidate;
 open.onclick=()=>{version.textContent=t('Version')+' '+APP_VERSION;d.showModal();};
 check.onclick=async()=>{
  check.disabled=true;install.hidden=true;release.hidden=true;status.textContent='';candidate=null;
  try{
   const native=window.WeltblickNative?.update;
   const update=native?await bridge('check'):await webCheck();
   if(!update?.available){status.textContent=t('Weltblick ist aktuell.');return;}
   if(compareVersions(update.available,update.installed)<=0)throw Error('update');
   candidate=update.available;
   status.textContent=t('Update verfügbar')+': '+candidate;
   install.hidden=!native;release.hidden=false;
  }catch{status.textContent=t('Update konnte nicht geprüft oder verifiziert werden.');}
  finally{check.disabled=false;}
 };
 install.onclick=async()=>{
  if(!candidate)return;
  install.disabled=true;check.disabled=true;
  try{if(await bridge('install',candidate)==='permission')status.textContent=t('Installationsberechtigung wurde noch nicht erteilt.');}
  catch{status.textContent=t('Update konnte nicht geprüft oder verifiziert werden.');}
  finally{install.disabled=false;check.disabled=false;}
 };
}
