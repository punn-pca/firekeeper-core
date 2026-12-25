import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { DecisionExecutionTrace } from '../types';
import { AndroidTraceJsonExportUnavailable, downloadTraceJson } from '../utils/traceJsonExport';

export function TraceJsonExportButton({ trace, recorded }: {
  trace: DecisionExecutionTrace;
  recorded: boolean;
}) {
  const [error, setError] = useState('');
  return <div data-export-ignore="true" className="flex flex-col items-start gap-1">
    <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-current/25 px-3 py-2 text-xs font-semibold hover:bg-current/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      onClick={() => {
        setError('');
        try { downloadTraceJson(trace, recorded); }
        catch (cause) {
          setError(cause instanceof AndroidTraceJsonExportUnavailable
            ? 'แอปรุ่นนี้ยังบันทึก Trace JSON ไม่ได้ ลองเปิดเว็บใน Chrome ด้วยบัญชีเดิม'
            : 'เริ่มดาวน์โหลดไม่ได้ โปรดลองอีกครั้ง');
        }
      }}>
      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
      ส่งออก Trace JSON
    </button>
    {error && <span role="alert" className="text-xs">{error}</span>}
    <span className="text-xs opacity-75">ไฟล์มีคำถาม คำตอบ และ Trace ของรอบนี้ ตรวจข้อมูลก่อนแชร์</span>
  </div>;
}
