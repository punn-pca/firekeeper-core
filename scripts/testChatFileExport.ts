import assert from 'node:assert/strict';
import { chatExportBaseName, generateChatTextExport, downloadChatTextExport } from '../src/utils/chatFileExport';
import { parseAndroidTextReportExport, saveAndroidTextReportExport, parseAndroidReportExport } from '../mobile/src/screens/androidReportExport';
import { requestAndroidTextReportExport, AndroidTextReportUnavailable } from '../src/utils/androidReportExport';
import { sha256 } from '../src/utils/executionTraceEngine';
import type { ConversationTurn, PCAState } from '../src/types';

const q: ConversationTurn = { role: 'user', content: 'วิเคราะห์ AI ในงาน HR < > / \\ : ? ' + 'รายละเอียดของคำถามที่ยาวมาก'.repeat(20), attachments: [{ id:'f',name:'quote.txt',size:12,type:'text/plain',textContent:'PRIVATE-FILE-CONTENTS' }] };
const makeAnswer = (model: string, label: string, stamp: string): ConversationTurn => {
  const content = '[UNVERIFIED] **' + label + '**\n\n[USER_CLAIM] [MODEL_KNOWLEDGE] [DECISION_GAP] https://example.org/a_b_c\n- `EXAMPLE_CODE`';
  return { role:'assistant', model, timestamp:stamp, content,
    pcaState: {
      execution_id:label, integrity_hash:'a'.repeat(64), published_response_sha256:sha256(content),
      trace_scope:'CLOUDFLARE_WORKER_EXECUTED_STEPS', trace:[{stage:'model_reasoning',status:'COMPLETED',start_time_ms:1,end_time_ms:17}],
      execution_time_ms:16, llm_model:model,
      publication_sources:[{id:'E1',source:'ตัวอย่าง',sourceUrl:'https://example.org/proof',content:'Fixture only'}],
      claim_evidence_matrix:[{claim_id:'C1',claim_text:label,status:'UNTESTED',evidence_links:[{evidence_id:'E1'}]}],
    } as unknown as PCAState };
};
const a=makeAnswer('gemini/gemini-3.1-flash-lite', 'FIRST', '2026-12-29T13:53:36.987Z');
const b=makeAnswer('deepseek/deepseek-chat', 'SECOND', '2026-12-29T13:58:01.205Z');
const first=chatExportBaseName([q,a],'turn'), second=chatExportBaseName([q,b],'turn');
assert.match(first,/วิเคราะห์-AI-ในงาน-HR/);
assert.match(first,/gemini-gemini-3-1-flash-lite-2026-12-29T135336-987Z$/);
assert.match(second,/deepseek-chat-2026-12-29T135801-205Z$/);
assert.notEqual(first,second);
assert.equal(parseAndroidReportExport('https://firekeeper.site/chat',{type:'FIREKEEPER_EXPORT_HTML_V1',filename:first+'.html',html:'x'})?.baseName,first);
assert.ok(first.length<=96 && new TextEncoder().encode(first).length<=240);
assert.match(chatExportBaseName([q,a,q,b],'chat'),/Multi-model/);
assert.match(chatExportBaseName([{role:'assistant',content:'x'}],'turn'),/Model-NA-undated$/);
for (const format of ['md','txt'] as const) {
  const content=await generateChatTextExport([q,a],format);
  assert.ok(content.indexOf('คำถามของคุณ')<content.indexOf('คำตอบของ FIRE KEEPER'));
  assert.match(content,/quote.txt/);
  assert.doesNotMatch(content,/PRIVATE-FILE-CONTENTS|SECOND/);
  assert.match(content,/\[UNVERIFIED\]/);
  assert.match(content,/EXAMPLE_CODE/);
  assert.match(content,/\[USER_CLAIM\] \[MODEL_KNOWLEDGE\] \[DECISION_GAP\] https:\/\/example.org\/a_b_c/);
  if(format==='md') assert.ok(content.includes(a.content));
  else assert.doesNotMatch(content,/\*\*FIRST\*\*/);
  assert.match(content,/a{64}/);
  assert.match(content,/model_reasoning · COMPLETED · 16 ms/);
  assert.match(content,/https:\/\/example.org\/proof/);
  assert.match(content,/\[UNTESTED\] FIRST/);
  assert.match(content,/แหล่งที่เชื่อม: E1/);
  const mismatch=await generateChatTextExport([q,{...a,content:'modified'}],format);
  assert.match(mismatch,/คำตอบไม่ตรงกับฉบับที่บันทึก/);
  assert.doesNotMatch(mismatch,/a{64}|model_reasoning/);
  const full=await generateChatTextExport([q,a,{role:'user',content:'second question'},b],format);
  assert.ok(full.indexOf('FIRST')<full.indexOf('second question') && full.indexOf('second question')<full.indexOf('SECOND'));
  let payload='';
  assert.ok(requestAndroidTextReportExport(first+'.'+format,content,format,{__FIREKEEPER_ANDROID_TEXT_EXPORT_V1__:true,ReactNativeWebView:{postMessage:v=>payload=v}}));
  const msg=JSON.parse(payload);
  const report=parseAndroidTextReportExport('https://firekeeper.site/chat',msg);
  assert.ok(report);
  assert.equal(report.content,content);
  assert.equal(report.baseName,first);
  assert.equal(report.mime,format==='md'?'text/markdown':'text/plain');
  for(const invalid of [{filename:'../escape.'+format},{filename:first+'.html'},{format:'html'},{content:''},{content:'x'.repeat(8*1024*1024+1)}]) {
    assert.equal(parseAndroidTextReportExport('https://firekeeper.site/chat',{...msg,...invalid}),null);
  }
  assert.equal(parseAndroidTextReportExport('https://firekeeper.site.evil.test/chat',msg),null);
  assert.equal(parseAndroidTextReportExport('file:///android_asset/web/index.html',msg),null);
  assert.equal(parseAndroidReportExport('https://firekeeper.site/chat',msg),null);
  const calls: unknown[][]=[];
  const storage={pickDirectory:async()=> 'folder',createFile:async(...args:[string,string,string])=>{calls.push(args);return 'new-file';},write:async(uri:string,value:string)=>{calls.push([uri,value])},remove:async(uri:string)=>{calls.push(['remove',uri])}};
  assert.equal(await saveAndroidTextReportExport(report,storage),true);
  assert.deepEqual(calls,[['folder',first,report.mime],['new-file',content]]);
  calls.length=0;
  assert.equal(await saveAndroidTextReportExport(report,{...storage,pickDirectory:async()=>null}),false);
  assert.deepEqual(calls,[]);
  await assert.rejects(saveAndroidTextReportExport(report,{...storage,write:async()=>{throw Error('write');}}));
  assert.deepEqual(calls,[['folder',first,report.mime],['remove','new-file']]);
  assert.throws(()=>requestAndroidTextReportExport(first+'.'+format,content,format,{__FIREKEEPER_ANDROID_EXPORT_V1__:true,ReactNativeWebView:{postMessage:()=>{throw Error('must not post')}}}),AndroidTextReportUnavailable);
  const g=globalThis as any;
  const prev=[g.window,g.document,g.setTimeout];
  let clicked=false;
  const link={href:'',download:'',click:()=>{clicked=true},remove:()=>{}};
  try {
    g.window={};g.document={createElement:()=>link,body:{appendChild:()=>{}}};
    g.setTimeout=()=>0;
    await downloadChatTextExport([q,a],'turn',format);
    assert.ok(clicked);
    assert.equal(link.download,first+'.'+format);
    assert.equal(await (await fetch(link.href)).text(),content);
    URL.revokeObjectURL(link.href);
  } finally {[g.window,g.document,g.setTimeout]=prev;}
}
console.log('Chat export: Thai question/model/time, exact per-turn trace, MD/plain content, browser and versioned native bridge.');
