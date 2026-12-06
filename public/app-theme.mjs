const colors = ['background','surface','raised','line','text','muted','primary','onPrimary','focus','error','statusBar','onStatusBar','navigationBar','onNavigationBar'];
const legacy = colors.filter(x => !['onPrimary','statusBar','onStatusBar','navigationBar','onNavigationBar'].includes(x));
const modes = new Set(['light','dark','system']);
const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
export function parseTheme(data, filename = 'Importiertes Design') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Ungültige Theme-Datei.');
  const palette = (obj, keys) => {
    if (!obj || !keys.every(key => own(obj,key) && color(obj[key]))) throw Error('Die Palette ist unvollständig oder enthält ungültige Farben.');
    return Object.fromEntries(keys.map(key => [key, obj[key]]));
  };
  const makeLegacy = p => ({...p, statusBar:p.surface, onStatusBar:p.text, navigationBar:p.surface, onNavigationBar:p.text, onPrimary:(parseInt(p.primary.slice(1,3),16)*3+parseInt(p.primary.slice(3,5),16)*6+parseInt(p.primary.slice(5,7),16)>1320?'#141414':'#ffffff')});
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0,60) : filename.slice(0,60);
  if (!own(data,'version')) {
    const p = makeLegacy(palette(data.EigeneFarben ?? data, legacy));
    return { version:1, name, mode:'system', palettes:{light:p,dark:{...p}}, gradients:{} };
  }
  if (data.version !== 1 || !modes.has(data.mode)) throw Error('Theme-Version oder Modus wird nicht unterstützt.');
  const gradients = {};
  if (data.gradients != null) {
    if (typeof data.gradients !== 'object' || Array.isArray(data.gradients)) throw Error('Ungültige Farbverläufe.');
    for (const [mode, g] of Object.entries(data.gradients)) {
      if (!['light','dark'].includes(mode) || !g || !Number.isInteger(g.angle) || g.angle<0 || g.angle>359 ||
          !Array.isArray(g.stops) || g.stops.length<2 || g.stops.length>5 ||
          !g.stops.every((s,i,a)=>s && color(s.color) && Number.isInteger(s.at) && s.at>=0 && s.at<=100 && (!i || s.at>a[i-1].at)) ||
          g.stops[0].at!==0 || g.stops.at(-1).at!==100) throw Error('Ungültiger Farbverlauf.');
      gradients[mode]={angle:g.angle,stops:g.stops.map(({color,at})=>({color,at}))};
    }
  }
  return {version:1,name,mode:data.mode,palettes:{light:palette(data.palettes?.light,colors),dark:palette(data.palettes?.dark,colors)},gradients};
}
const light={background:'#f7f5ef',surface:'#fffcf6',raised:'#edf0e7',line:'#d7dcd3',text:'#122728',muted:'#4b6260',primary:'#225942',onPrimary:'#ffffff',focus:'#397a62',error:'#8b2317',statusBar:'#fffcf6',onStatusBar:'#122728',navigationBar:'#edf0e7',onNavigationBar:'#122728'};
const dark={background:'#161b1b',surface:'#222929',raised:'#2b3636',line:'#475857',text:'#f7f7f3',muted:'#bacbc9',primary:'#a2dfb6',onPrimary:'#172b20',focus:'#91e5b3',error:'#ffb2a1',statusBar:'#222929',onStatusBar:'#f7f7f3',navigationBar:'#222929',onNavigationBar:'#f7f7f3'};
const defaults = { version:1, name:'Weltblick Standard', mode:'system', palettes:{light,dark}, gradients:{} };
export const androidDefaultTheme = parseTheme({"version":1,"name":"Weltblick Standard","mode":"system","palettes":{"light":{"background":"#fffcf8","surface":"#fffcf8","raised":"#f0dfdf","line":"#e4d9d4","primary":"#a7192e","text":"#241a19","muted":"#625b56","focus":"#961728","error":"#a61b35","onPrimary":"#ffffff","statusBar":"#f9f6f1","onStatusBar":"#241a19","navigationBar":"#f9f6f1","onNavigationBar":"#241a19"},"dark":{"background":"#191516","surface":"#241d20","raised":"#42272f","line":"#4a383b","primary":"#9c273d","text":"#f3e8e4","muted":"#c4b5b0","focus":"#ff9aa6","error":"#fda4af","onPrimary":"#ffffff","statusBar":"#191516","onStatusBar":"#f3e8e4","navigationBar":"#191516","onNavigationBar":"#f3e8e4"}},"gradients":{"light":{"angle":115,"stops":[{"at":0,"color":"#fffcf8"},{"at":100,"color":"#a7192e"}]},"dark":{"angle":115,"stops":[{"at":0,"color":"#241d20"},{"at":100,"color":"#9c273d"}]}}});
const key='weltblick-design-v1';
export const themeCatalog = new Map(canvaThemes.map(theme => [theme.id, parseTheme(theme)]));
const save = state => localStorage.setItem(key,JSON.stringify(state));
export function readThemeSelection(d) {
  const imports=[];
  for(const entry of Array.isArray(d?.imports)?d.imports.slice(0,30):[]) {
    try {
      if(typeof entry?.id==='string' && entry.id!=='standard' && !imports.some(x=>x.id===entry.id)) {
        imports.push({id:entry.id,theme:parseTheme(entry.theme)});
      }
    } catch { /* Andere gültige Importe bleiben verfügbar. */ }
  }
  const id = d?.id ?? 'standard';
  const imported = imports.some(x=>x.id===id);
  if (id !== 'standard' && !imported && !themeCatalog.has(id)) return {id:'standard',override:null,imports};
  const override = modes.has(d?.override) && (imported || id==='standard' || d.override!=='system') ? d.override : null;
  return {id,override,imports};
}
function load() {
 try {
  return readThemeSelection(JSON.parse(localStorage.getItem(key) || '{}'));
 } catch {return {id:'standard',override:null,imports:[]};}
}
export function effectiveTheme(theme, override, darkSystem) {
 const chosen = override || theme.mode;
 const mode = chosen==='system' ? darkSystem ? 'dark' : 'light' : chosen;
 const gradient = theme.gradients[mode];
 return { mode, palette:theme.palettes[mode], gradient:gradient ? 'linear-gradient('+gradient.angle+'deg,'+gradient.stops.map(s=>s.color+' '+s.at+'%').join(',')+')' : 'none' };
}
export function initTheme() {
 let state=load();
 const standard = window.WeltblickNative ? androidDefaultTheme : defaults;
 if (window.WeltblickNative && state.id === 'standard' && !localStorage.getItem('weltblick-android-standard-v2')) {
  state = {...state, override:null};
  save(state);
 }
 if (window.WeltblickNative) localStorage.setItem('weltblick-android-standard-v2','1');
 const darkQuery=matchMedia('(prefers-color-scheme: dark)');
 const root=document.documentElement;
 const button=document.querySelector('#theme-open');
 if(!button)return;
 const dialog=document.createElement('dialog');
 dialog.className='theme-dialog';
 dialog.innerHTML='<div class="section-head"><h2>Design</h2><form method="dialog"><button class="secondary">Schließen</button></form></div><div class="stack"><div id="theme-defaults" class="theme-row" aria-label="Weltblick Standard"></div><label>Farbpalette<select id="theme-catalog"></select></label><label id="theme-mode-label">Modus<select id="theme-mode"></select></label><div id="theme-list" class="stack" aria-label="Gespeicherte Designs"></div><label>Design-JSON importieren<input id="theme-file" type="file" accept=".json,application/json"></label><p class="meta" role="status" id="theme-message"></p></div>';
 document.body.append(dialog);
 const modeInput=dialog.querySelector('#theme-mode');
 const modeLabel=dialog.querySelector('#theme-mode-label');
 const standardChoices=dialog.querySelector('#theme-defaults');
 const catalogInput=dialog.querySelector('#theme-catalog');
 const list=dialog.querySelector('#theme-list');
 const file=dialog.querySelector('#theme-file');
 const message=dialog.querySelector('#theme-message');
 const isImported = () => state.imports.some(entry=>entry.id===state.id);
 const current = () => state.imports.find(entry=>entry.id===state.id)?.theme || themeCatalog.get(state.id) || standard;
 const option = (value,label) => {
  const element=document.createElement('option');element.value=value;element.textContent=label;return element;
 };
 function apply(){
  const {mode,palette,gradient}=effectiveTheme(current(),state.override,darkQuery.matches);
  root.dataset.weltblickTheme=mode;
  for(const [name,value] of Object.entries(palette))root.style.setProperty('--wb-'+name,value);
  root.style.setProperty('--wb-gradient',gradient);
  const meta=document.querySelector('meta[name=theme-color]');
  if(meta)meta.content=palette.statusBar;
  window.WeltblickNative?.themeBars?.(palette.statusBar,palette.onStatusBar,palette.navigationBar,palette.onNavigationBar);
 }
 function update(next) {
  try { save(next);state=next;apply();render();message.textContent=''; }
  catch {message.textContent='Das Design konnte nicht gespeichert werden.';}
 }
 function render(){
  standardChoices.replaceChildren();
  for(const [mode,label] of [['system','System'],['light','Hell'],['dark','Dunkel']]){
   const selected=state.id==='standard' && (state.override || 'system')===mode;
   const button=document.createElement('button');button.type='button';button.textContent=label;
   button.className=selected?'primary':'secondary';button.setAttribute('aria-pressed',String(selected));
   button.onclick=()=>update({...state,id:'standard',override:mode});
   standardChoices.append(button);
  }
  catalogInput.replaceChildren(option('','Farbpalette auswählen'),
    ...[...themeCatalog].map(([id,theme])=>option(id,theme.name)));
  catalogInput.firstElementChild.disabled=true;
  catalogInput.value=!isImported() && themeCatalog.has(state.id) ? state.id : '';
  modeLabel.hidden=state.id==='standard';
  modeInput.replaceChildren(...(isImported() ? [option('','Wie im Design'),option('system','System')] : []),
    option('light','Hell'),option('dark','Dunkel'));
  modeInput.value=state.override || (isImported() ? '' : current().mode);
  list.replaceChildren();
  for(const {id,theme} of state.imports){
   const row=document.createElement('div'),select=document.createElement('button');
   row.className='theme-row';select.type='button';select.className=id===state.id?'primary':'secondary';
   select.textContent=theme.name;select.setAttribute('aria-pressed',String(id===state.id));
   select.onclick=()=>{if(id!==state.id)update({...state,id,override:null});};row.append(select);
   {
    const remove=document.createElement('button');remove.type='button';remove.className='secondary';
    remove.textContent='×';remove.setAttribute('aria-label',theme.name+' entfernen');
    remove.onclick=()=>update({...state,id:state.id===id?'standard':state.id,override:state.id===id?null:state.override,imports:state.imports.filter(x=>x.id!==id)});
    row.append(remove);
   }
   list.append(row);
  }
 }
 modeInput.onchange=()=>update({...state,override:modeInput.value || null});
 catalogInput.onchange=()=>{
  if(themeCatalog.has(catalogInput.value))update({...state,id:catalogInput.value,override:null});
 };
 file.onchange=async()=>{
  const selected=file.files[0];file.value='';
  if(!selected)return;
  try {
   if(selected.size>64*1024 || state.imports.length>=30)throw Error('Die Datei ist zu groß oder die Sammlung ist voll.');
   const theme=parseTheme(JSON.parse((await selected.text()).replace(/^\uFEFF/,'')),selected.name.replace(/\.json$/i,''));
   const id=crypto.randomUUID?.() || String(Date.now())+'-'+Math.random().toString(36).slice(2);
   update({...state,id,override:null,imports:[...state.imports,{id,theme}]});
  } catch(e){message.textContent=e.message || 'Die Theme-Datei konnte nicht gelesen werden.';}
 };
 button.onclick=()=>{render();message.textContent='';dialog.showModal();};
 darkQuery.addEventListener('change',apply);
 apply();
}
import { canvaThemes } from './canva-themes.mjs';
