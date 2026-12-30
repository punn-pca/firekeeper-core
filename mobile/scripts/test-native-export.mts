import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Built test module uses the actual parser and save functions in the app.
import {parseAndroidReportExport,parseAndroidTraceJsonExport,parseAndroidTextReportExport,saveAndroidReportExport,saveAndroidTraceJsonExport,saveAndroidTextReportExport} from '../src/screens/androidReportExport.ts';
const url='https://firekeeper.site/chat';
const baseName='FIRE-KEEPER-คำถาม-DeepSeek-2026-12-30T070000Z';
const content='คำถาม: ทดสอบ\n[FACT] 🔥\nTrace: '+ 'a'.repeat(64);
const events:unknown[][]=[];
const storage={
 pickDirectory:async()=> 'folder',
 createFile:async(...args:[string,string,string])=>{events.push(args);return 'new-document'},
 write:async(uri:string,value:string)=>{events.push([uri,value])},
 remove:async(uri:string)=>{events.push(['remove',uri])},
};
for(const format of ['md','txt'] as const){
 const msg={type:'FIREKEEPER_EXPORT_TEXT_V1',filename:baseName+'.'+format,content,format};
 const r=parseAndroidTextReportExport(url,msg); assert.ok(r);
 assert.equal(r.baseName,baseName); assert.equal(r.content,content);
 const mime=format==='md'?'text/markdown':'text/plain';
 assert.equal(r.mime,mime);
 for(const bad of [{filename:'../test.'+format},{filename:baseName+'.html'},{format:'html'},{content:''},{content:'x'.repeat(8*1024*1024+1)}]) assert.equal(parseAndroidTextReportExport(url,{...msg,...bad}),null);
 for(const origin of ['https://firekeeper.site.evil.test','https://firekeeper.site:444/chat','https://firekeeper.site@evil.test/chat','file:///android_asset/web/index.html']) assert.equal(parseAndroidTextReportExport(origin,msg),null);
 assert.equal(parseAndroidReportExport(url,msg),null);
 assert.equal(parseAndroidTraceJsonExport(url,msg),null);
 assert.equal(await saveAndroidTextReportExport(r,storage),true);
 assert.deepEqual(events,[['folder',msg.filename,mime],['new-document',content]]);events.length=0;
 assert.equal(await saveAndroidTextReportExport(r,{...storage,pickDirectory:async()=>null}),false);assert.deepEqual(events,[]);
 await assert.rejects(saveAndroidTextReportExport(r,{...storage,write:async()=>{throw Error('provider write error')}}));assert.deepEqual(events,[['folder',msg.filename,mime],['remove','new-document']]);events.length=0;
}
const html='<p>'+content+'</p>', h=parseAndroidReportExport(url,{type:'FIREKEEPER_EXPORT_HTML_V1',filename:baseName+'.html',html});assert.ok(h);
assert.equal(await saveAndroidReportExport(h,storage),true);assert.deepEqual(events,[['folder',baseName,'text/html'],['new-document',html]]);events.length=0;
const json=JSON.stringify({export_schema:'FIRE_KEEPER_TRACE_EXPORT_V1',trace_origin:'RECORDED_EXECUTION_TRACE',runtime_stages_present:true,trace:{execution_id:'TEST',content}});
const j=parseAndroidTraceJsonExport(url,{type:'FIREKEEPER_EXPORT_TRACE_JSON_V1',filename:'FIRE_KEEPER_Execution_Trace_TEST.json',json});assert.ok(j);
assert.equal(await saveAndroidTraceJsonExport(j,storage),true);assert.deepEqual(events,[['folder','FIRE_KEEPER_Execution_Trace_TEST','application/json'],['new-document',json]]);
const screen=readFileSync(new URL('../src/screens/WebFirekeeperScreen.tsx',import.meta.url),'utf8');
assert.match(screen,/__FIREKEEPER_ANDROID_TEXT_EXPORT_V1__ = true/);assert.match(screen,/await saveAndroidTextReportExport\(textReport, storage\)/);
assert.match(screen,/!isAndroidReportExportPage\(latestUrl.current\) \|\| !isAndroidReportExportPage\(url\)/);
console.log('Native contract: HTML, Trace JSON, MD/TXT with explicit filename extensions, Thai Unicode, trusted origin, cancel and cleanup.');
