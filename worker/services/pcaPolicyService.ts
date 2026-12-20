import { findRestrictedTopic } from '../../src/shared/governance/restrictedTopics';
import { getPlan, hasPlanFeature } from '../../src/config/plans';
import type { WorkerAppEnv } from '../types';
type PcaDb = WorkerAppEnv['Bindings']['DB'];

export interface PcaAccountPolicy {
  allowedProviders: string[];
  restrictedTopics: string[];
  approvalRequired: boolean;
  updatedAt?: string | null;
}

export const DEFAULT_PCA_ACCOUNT_POLICY: PcaAccountPolicy = {
  allowedProviders: ['deepseek', 'deepseek_vision', 'openai', 'anthropic', 'gemini', 'groq', 'mistral', 'perplexity', 'openrouter', 'ollama'],
  restrictedTopics: [],
  approvalRequired: false,
  updatedAt: null,
};

export async function loadPcaAccountPolicy(db: PcaDb, userId: string): Promise<PcaAccountPolicy> {
  const row = await db
    .prepare('SELECT policy_json, updated_at FROM account_policies WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ policy_json: string; updated_at: string }>();
  return parseStoredPcaAccountPolicy(row);
}

/** Parse the same exact policy snapshot that an atomic D1 write will guard. */
export function parseStoredPcaAccountPolicy(row: { policy_json: string; updated_at: string } | null): PcaAccountPolicy {
  if (!row) return { ...DEFAULT_PCA_ACCOUNT_POLICY };
  try {
    const parsed = JSON.parse(row.policy_json);
    // Previous releases persisted approval-only policy records. Preserve their
    // explicit requirement without allowing custom endpoints or an approval bypass.
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
        parsed.approvalRequired === true &&
        Object.keys(parsed).every(key => ['approvalRequired', 'updatedAt', 'updatedBy'].includes(key))) {
      return { ...DEFAULT_PCA_ACCOUNT_POLICY, approvalRequired: true, updatedAt: row.updated_at };
    }
    if (!parsed || !Array.isArray(parsed.allowedProviders) || typeof parsed.approvalRequired !== 'boolean' ||
        !Array.isArray(parsed.restrictedTopics) ||
        parsed.allowedProviders.some((value: unknown) => typeof value !== 'string') ||
        parsed.restrictedTopics.some((value: unknown) => typeof value !== 'string' || !value.trim())) {
      throw new Error('INVALID_STORED_ACCOUNT_POLICY');
    }
    return {
      allowedProviders: parsed.allowedProviders,
      approvalRequired: parsed.approvalRequired,
      restrictedTopics: parsed.restrictedTopics,
      updatedAt: row.updated_at,
    };
  } catch {
    throw new Error('INVALID_STORED_ACCOUNT_POLICY');
  }
}

export interface PcaProviderPolicyInput {
  provider: string;
  isCustomEndpoint: boolean;
}

export type PcaPolicyDecision =
  | { allowed: true }
  | { allowed: false; status: 403; error: 'POLICY_PROVIDER_DENIED' | 'POLICY_CUSTOM_ENDPOINT_DENIED' | 'POLICY_TOPIC_RESTRICTED' | 'FEATURE_NOT_AVAILABLE'; feature?: string; requiredPlan?: string; message: string };

export type PcaWebSearchMode = 'off' | 'public-only' | 'configured';
type PcaEntitlementUser = { role: string; planId: string; isGuest: boolean };

export function resolvePcaWebSearchMode(user: PcaEntitlementUser, requested: boolean): PcaWebSearchMode {
  if (!requested || user.isGuest) return 'off';
  const plan = getPlan(user.role === 'admin' ? 'enterprise' : user.planId);
  if (!plan.features.includes('web_search')) return 'off';
  // Free and unknown plan IDs never route to metered search providers.
  return plan.id === 'free' ? 'public-only' : 'configured';
}

export function evaluatePcaFeatureEntitlement(input: {
  user: PcaEntitlementUser;
  webSearch: boolean;
  usesByok?: boolean;
}): PcaPolicyDecision {
  const { user, webSearch, usesByok = false } = input;
  const entitlementPlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  if (usesByok && (user.isGuest || !hasPlanFeature(entitlementPlanId, 'byok'))) {
    return {
      allowed: false,
      status: 403,
      error: 'FEATURE_NOT_AVAILABLE',
      feature: 'byok',
      requiredPlan: 'byok',
      message: 'การใช้ BYOK API Key ต้องใช้แพ็กเกจ Starter ขึ้นไป — Guest ต้องสมัครสมาชิกก่อน',
    };
  }
  if (webSearch && resolvePcaWebSearchMode(user, true) === 'off') {
    return {
      allowed: false,
      status: 403,
      error: 'FEATURE_NOT_AVAILABLE',
      feature: 'web_search',
      requiredPlan: 'free',
      message: 'เข้าสู่ระบบด้วยบัญชีสมาชิกเพื่อค้นเว็บ แพ็กเกจ Free ใช้งานได้',
    };
  }
  return { allowed: true };
}

export function evaluatePcaAccountPolicy(input: {
  policy: PcaAccountPolicy;
  provider: PcaProviderPolicyInput;
  question: string;
}): PcaPolicyDecision {
  const { policy, provider, question } = input;
  const normalizedProvider = provider.provider.toLowerCase();
  if (
    !policy.allowedProviders.includes(normalizedProvider) &&
    !(normalizedProvider === 'deepseek_vision' && policy.allowedProviders.includes('deepseek'))
  ) {
    return { allowed: false, status: 403, error: 'POLICY_PROVIDER_DENIED', message: 'POLICY_PROVIDER_DENIED' };
  }
  if (
    provider.isCustomEndpoint &&
    normalizedProvider !== 'custom' &&
    !policy.allowedProviders.includes('custom')
  ) {
    return { allowed: false, status: 403, error: 'POLICY_CUSTOM_ENDPOINT_DENIED', message: 'POLICY_CUSTOM_ENDPOINT_DENIED' };
  }
  return evaluatePcaTopicPolicy(policy, [question]);
}

/** Use on every trust boundary, including hydrated text and publication. */
export function evaluatePcaTopicPolicy(policy: PcaAccountPolicy, texts: readonly string[]): PcaPolicyDecision {
  if (findRestrictedTopic(policy, texts)) {
    return { allowed: false, status: 403, error: 'POLICY_TOPIC_RESTRICTED', message: 'POLICY_TOPIC_RESTRICTED' };
  }
  return { allowed: true };
}
