import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExecutionTraceModal, InlineExecutionTrace } from '../src/components/ExecutionTraceModal';
import { ThemeProvider } from '../src/context/ThemeContext';
import { generateการตัดสินใจExecutionTrace } from '../src/utils/executionTraceEngine';

const trace = generateการตัดสินใจExecutionTrace({
  userInput: 'Synthetic navigation test',
  assistantOutput: 'Synthetic output',
  modelName: 'Test model',
});
const inline = load(renderToStaticMarkup(<ThemeProvider><InlineExecutionTrace trace={trace} /></ThemeProvider>));
assert.equal(inline('[data-trace-display="inline"]').length, 1);
assert.equal(inline('[data-trace-display="overlay"], [role="dialog"], .fixed').length, 0);
assert.match(inline('body').text(), /รายละเอียด Trace และบันทึกการวิเคราะห์/);
assert.match(inline('body').text(), /ช่วงเวลาวิเคราะห์:\s*N\/A/);
assert.match(inline('body').text(), /LLM stage latency:\s*N\/A/);
assert.doesNotMatch(inline('body').text(), /Raw JSON/);
assert.equal(inline('[title="ส่งออก Trace เป็น JSON"]').length, 0);
assert.ok(inline('button[aria-pressed="true"]').length > 0, 'Inline step selector remains available');

const overlay = load(renderToStaticMarkup(<ThemeProvider><ExecutionTraceModal trace={trace} isOpen onClose={() => {}} /></ThemeProvider>));
assert.equal(overlay('.fixed [data-trace-display="overlay"]').length, 1);
assert.match(overlay('body').text(), /Raw JSON/);
assert.equal(overlay('[title="ส่งออก Trace เป็น JSON"]').length, 1);
console.log('Trace renders inline in chat without overlay; Audit Explorer retains its modal and export.');
