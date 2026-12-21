// Local workerd harness only; production's entry is worker/index.ts.
// Do not fall back to the network even if an unexpected request is attempted.
import worker from '../../worker/index';

const forecastDay = '2026-12-20';
const fixturePlace = 'พื้นที่สังเคราะห์ทดสอบ';
const weatherClaim = 'พยากรณ์จำลองมีค่าฝนรวม 12 มม. ในวันที่ 2026-12-20';
const noObservation = '[UNKNOWN] ไม่มีข้อมูลตรวจวัดจริงของสถานี M.7 และยังไม่ได้ตรวจสอบประกาศเตือนภัยทางการ';
const modelSse = (text: string) => new Response(
  'data: '+JSON.stringify({ choices: [{ delta: { content: text } }], usage: { total_tokens: 15 } })+'\n\ndata: [DONE]\n\n',
  { headers: { 'Content-Type': 'text/event-stream' } },
);

globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (req.method === 'GET' && url.hostname === 'geocoding-api.open-meteo.com' && url.pathname === '/v1/search' && url.searchParams.get('name') === fixturePlace) {
    return Response.json({ results: [{ id: 1, name: fixturePlace, country_code: 'TH', latitude: 15, longitude: 104 }] });
  }
  if (req.method === 'GET' && url.hostname === 'api.open-meteo.com' && url.pathname === '/v1/forecast' && url.searchParams.get('timezone') === 'Asia/Bangkok') {
    return Response.json({ timezone: 'Asia/Bangkok', daily: { time: [forecastDay, '2026-12-21'], precipitation_sum: [12, null] } });
  }
  if (req.method === 'GET' && url.hostname === 'app.rid.go.th' && ['/reservoir/api/dam/public', '/reservoir/api/reservoir/public'].includes(url.pathname)) {
    return Response.json({}, { status: 503 });
  }
  if (req.method === 'POST' && url.hostname === 'api.deepseek.com' && url.pathname.endsWith('/chat/completions') && req.headers.get('authorization') === 'Bearer synthetic-deepseek-local-only') {
    const body = await req.json() as {messages: {role: string; content: string}[]};
    const last = body.messages.at(-1);
    if (last?.role !== 'user') return new Response(null, { status: 422 });
    const prompt = JSON.parse(last.content);
    if ('claim' in prompt) {
      if (prompt.claim !== weatherClaim || prompt.evidence?.length !== 1 || prompt.evidence[0].id !== 'flood-weather') return new Response(null, { status: 422 });
      return modelSse(JSON.stringify({
        entailment: [{ subclaim: weatherClaim, evidenceIds: ['flood-weather'], explanation: 'ค่าจำลองระบุในข้อมูลพยากรณ์' }],
        contradiction: [], silence: [], paraphrase_failures: [],
        reasoning: { supportedComponents: [weatherClaim], unsupportedComponents: [], contradictedComponents: [], overallVerdict: 'ENTAILED' },
      }));
    }
    const { sources, previousAdvisory } = JSON.parse(prompt.context);
    if (sources?.length !== 1 || sources[0].id !== 'flood-weather' || !sources[0].content.includes('MODEL_FORECAST_UNVERIFIED')) return new Response(null, { status: 422 });
    if (prompt.question === 'ถามต่อจากรายงานเดิม') {
      if (typeof previousAdvisory !== 'string' || !previousAdvisory.includes(weatherClaim)) return new Response(null, { status: 422 });
      return modelSse('[INFERENCE] คำตอบต่อยอดอ้างเฉพาะรายงานจำลองเดิม\n' + noObservation);
    }
    if (previousAdvisory !== null) return new Response(null, { status: 422 });
    return modelSse('[EVIDENCE] '+ weatherClaim +' {{cite:flood-weather}}\n' + noObservation);
  }
  throw new Error('Unexpected outbound fetch blocked in local workerd fixture');
};
export default worker;
