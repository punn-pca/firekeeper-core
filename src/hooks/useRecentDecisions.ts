import { useState, useEffect } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';

export interface PcaDecision {
  id: string;
  title: string;
  time: string;
  status: 'VERIFIED' | 'ADVISORY' | 'CRITICAL';
  statusColor: string;
  timestamp?: any;
  fullLog?: any;
}

export function useRecentDecisions(userId: string | null) {
  const [decisions, setDecisions] = useState<PcaDecision[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setDecisions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchWithAuthorization('/api/audit/recent?limit=5')
      .then((res) => (res.ok ? res.json() : { logs: [] }))
      .then((body) => {
        if (cancelled) return;
        const rows = Array.isArray(body?.logs) ? body.logs : [];
        const mapped: PcaDecision[] = rows.map((row: any) => {
          const data = row.payload || {};
          const dateObj = new Date(row.created_at || data.start_time || Date.now());
          const isToday = new Date().toDateString() === dateObj.toDateString();
          const timeStr = dateObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
          const dateStr = dateObj.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
          const displayTime = isToday ? timeStr : `${dateStr} ${timeStr}`;

          let status: PcaDecision['status'] = 'VERIFIED';
          let statusColor = 'border-emerald-500/30 text-emerald-400 bg-emerald-500/5';

          const conf = data.confidence;
          const level = typeof conf === 'string' ? conf : conf?.calibrated_level || '';
          const score = typeof conf?.global_score === 'number' ? conf.global_score : 0.8;

          if (level === 'ต่ำ' || level.toLowerCase() === 'low' || score < 0.6) {
            status = 'CRITICAL';
            statusColor = 'border-rose-500/30 text-rose-400 bg-rose-500/5';
          } else if (level === 'ปานกลาง' || level.toLowerCase() === 'medium' || score < 0.8) {
            status = 'ADVISORY';
            statusColor = 'border-amber-500/30 text-amber-400 bg-amber-500/5';
          }

          const title =
            data.input_summary?.topic_preview ||
            data.question ||
            data.user_input ||
            'Analysis Session';

          return {
            id: row.id,
            title,
            time: displayTime,
            status,
            statusColor,
            timestamp: row.created_at,
            fullLog: data,
          };
        });
        setDecisions(mapped);
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('[useRecentDecisions] Failed to fetch D1 audit logs:', err);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { decisions, loading };
}
