/**
 * Deterministic conversation title generation.
 * Titles describe the subject, not the latest generic command.
 */
const GENERIC = new Set(['ต่อ','ต่อเลย','ทำต่อ','แก้','แก้เลย','ตรวจ','ตรวจสอบ','เช็ก','เช็ค','รวม','รวมเลย','จบ','จบได้ยัง','เริ่ม','ok','โอเค','yes','ได้','ครับ','ค่ะ','ช่วยหน่อย','ทำให้หน่อย']);
const STOP = new Set(['และ','หรือ','ของ','ที่','จาก','ใน','ให้','กับ','เป็น','คือ','ว่า','แล้ว','แต่','เพื่อ','โดย','ยัง','มี','ได้','ไป','มา','นั้น','นี้','มัน','เรา','ผม','คุณ','the','a','an','and','or','of','to','for','in','on','with','is','are','this','that']);
const TOPICS: Array<[string,string[]]> = [
  ['FIREKEEPER — RAG Document Ingestion & Truncation',['rag','ingestion','truncation','document','เอกสาร','ตัดทอน','ดึงข้อมูล','retrieval']],
  ['FIREKEEPER — Groq Context & Token Optimization',['groq','token','context','rate limit','tpm','429','gpt-oss','qwen']],
  ['FIREKEEPER — Evidence & Claim Verification',['evidence','claim','fact','inference','unverified','หลักฐาน','ข้อเท็จจริง','ตรวจสอบ']],
  ['FIREKEEPER — Human Approval & Decision Gate',['approval','decision gate','human approval','อนุมัติ','ตัดสินใจ','decision']],
  ['FIREKEEPER — PCA 12-Stage Architecture',['pca','12-stage','12 stage','12 ขั้นตอน','architecture','สถาปัตยกรรม']],
  ['FIREKEEPER — Governance & Trace Validation',['governance','trace','audit','governance suite','ธรรมาภิบาล','trace']],
  ['FIREKEEPER — Web / Landing Page Specification',['landing page','หน้าเว็บ','เว็บไซต์','web','specification']],
  ['FIREKEEPER — Authentication & Conversation History',['auth','authentication','login','guest','firebase','conversation','ประวัติแชท','ประวัติการสนทนา']],
];
function clean(text:string):string {
  return text.replace(/https?:\/\/\S+/gi,' ').replace(/\[[A-Z_]+\]/g,' ').replace(/[^\p{L}\p{N}\s-]/gu,' ').replace(/\s+/g,' ').trim();
}
function isGeneric(text:string):boolean {
  const t=clean(text).toLowerCase();
  return !t || GENERIC.has(t) || t.length<4;
}
function topicTitle(turns:Array<{role?:string;content?:string}>):string|null {
  const userTexts=turns.filter(t=>t.role==='user').map(t=>clean(String(t.content||''))).filter(t=>!isGeneric(t));
  if(!userTexts.length) return null;
  const corpus=userTexts.join(' ').toLowerCase();
  let best:{title:string;score:number}|null=null;
  for(const [title,keywords] of TOPICS){
    let score=0;
    for(const keyword of keywords) if(corpus.includes(keyword.toLowerCase())) score++;
    if(!best || score>best.score) best={title,score};
  }
  if(best && best.score>0) return best.title;
  const words=userTexts[0].split(/\s+/).filter(w=>!STOP.has(w.toLowerCase()));
  const short=words.slice(0,8).join(' ');
  return short.length>=4 ? short.slice(0,70) : 'FIREKEEPER — Analysis Session';
}
export function generateConversationTitle(turns:Array<{role?:string;content?:string}>,fallback?:string):string {
  const generated=topicTitle(turns);
  if(generated) return generated;
  const f=clean(String(fallback||''));
  return isGeneric(f) ? 'FIREKEEPER — Analysis Session' : f.slice(0,70);
}
export function isGenericConversationTitle(title?:string):boolean { return isGeneric(String(title||'')); }
