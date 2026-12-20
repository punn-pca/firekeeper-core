import { getPlan } from '../../src/config/plans';
import type { WorkerAppEnv } from '../types';
type PcaDb = WorkerAppEnv['Bindings']['DB'];
import { getDailyAnalysisCount, reserveAnalysisRequest } from '../lib/db';

export const GUEST_DAILY_ANALYSIS_LIMIT = 5;

export type PcaQuotaUser = { userId: string; role: string; planId: string; isGuest: boolean };

export async function checkPcaDailyQuota(db: PcaDb, user: PcaQuotaUser, usesByok: boolean) {
  const effectivePlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  const plan = getPlan(effectivePlanId);
  const dailyLimit = user.isGuest ? GUEST_DAILY_ANALYSIS_LIMIT : plan.dailyAnalysisLimit;
  if ((user.isGuest || !usesByok) && dailyLimit !== null) {
    const usedToday = await getDailyAnalysisCount(db, user.userId);
    if (usedToday >= dailyLimit) {
      return {
        allowed: false as const,
        status: 429 as const,
        error: 'DAILY_QUOTA_EXCEEDED' as const,
        message: user.isGuest
          ? `โควต้าโหมด Guest ครบแล้ว (${usedToday}/${dailyLimit} ครั้ง/วัน) — สมัครสมาชิกฟรีเพื่อรับ 20 ครั้ง/วัน หรืออัปเกรดเป็น Starter เพื่อใช้ BYOK API Key`
          : `ใช้งานครบโควต้ารายวันแล้ว (${usedToday}/${dailyLimit}) — สามารถใช้ BYOK API Key หรืออัปเกรดแผนได้`,
      };
    }
  }
  return { allowed: true as const, plan, dailyLimit: user.isGuest || !usesByok ? dailyLimit : null };
}

export async function reservePcaAnalysisRequest(db: PcaDb, requestId: string, userId: string, dailyLimit: number | null = null) {
  return reserveAnalysisRequest(db, requestId, userId, dailyLimit);
}
