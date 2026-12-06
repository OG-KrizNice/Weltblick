import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { locale,languages,translate } from './public/app-language.mjs';
import { APP_VERSION,compareVersions,parseRelease } from './public/app-update.mjs';
test('eleven selectable UI locales; German default and representative translations',()=>{
 assert.equal(locale,'de');
 for(const id of ['de','en','zh-CN','hi','es','ar','fr','bn','pt','id','ru'])assert.ok(languages.some(x=>x.id===id));
 for(const [id,today] of [['de','Heute'],['en','Today'],['zh-CN','今天'],['hi','आज'],['es','Hoy'],['ar','اليوم'],['fr','Aujourd’hui'],['bn','আজ'],['pt','Hoje'],['id','Hari ini'],['ru','Сегодня']])assert.equal(translate('Heute',id),today);
 assert.equal(translate('Example unconstrained article title','ar'),'Example unconstrained article title');
 const metadata=JSON.parse(readFileSync(new URL('./package.json',import.meta.url)));
 assert.equal(metadata.version,APP_VERSION);
 assert.ok(readFileSync(new URL('./android/app/build.gradle.kts',import.meta.url),'utf8').includes('versionName = '+JSON.stringify(APP_VERSION)));
});
test('only well-formed newer non-draft stable releases are presented',()=>{
 assert.equal(compareVersions('0.5.10','0.5.2'),1);
 assert.equal(parseRelease({tag_name:'v0.5.1'},'0.5.0').available,'0.5.1');
 assert.equal(parseRelease({tag_name:'v0.4.3'}).available,undefined);
 assert.throws(()=>parseRelease({tag_name:'v0.5.1',prerelease:true}));
 assert.throws(()=>parseRelease({tag_name:'v0.5.1',draft:true}));
 assert.throws(()=>parseRelease({tag_name:'v0.5.1-malicious'}));
});
