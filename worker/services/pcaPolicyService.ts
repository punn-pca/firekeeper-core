import { hasPlanFeature } from '../../src/config/plans';

export interface PcaAccountPolicy {
  allowedProviders: string[];
  restrictedTopics: string[];
  approvalRequired: boolean;
}

export interface PcaProviderPolicyInput {
  provider: string;
  isCustomEndpoint: boolean;
}

export type PcaPolicyDecision =
  | { allowed: true }
  | { allowed: false; status: 403; error: 'POLICY_PROVIDER_DENIED' | 'POLICY_CUSTOM_ENDPOINT_DENIED' | 'POLICY_TOPIC_RESTRICTED' | 'FEATURE_NOT_AVAILABLE'; feature?: string; requiredPlan?: string; message: string };

export function evaluatePcaFeatureEntitlement(input: { user: { role: string; planId: string; isGuest: boolean }; webSearch: boolean }): PcaPolicyDecision {\n  const { user, webSearch } = input;\n  const entitlementPlanId = user.role === 'admin' ? 'enterprise' : user.planId;\n  if (webSearch && (user.isGuest || !hasPlanFeature(entitlementPlanId, 'web_search'))) {\n    return { allowed: false, status: 403, error: 'FEATURE_NOT_AVAILABLE', feature: 'web_search', requiredPlan: 'byok', message: 'Live Web Search ต้องใช้แพ็กเกจ Starter ขึ้นไป' };\n  }\n  return { allowed: true };\n}\n\nexport function evaluatePcaAccountPolicy(input: {
  policy: PcaAccountPolicy;
  provider: PcaProviderPolicyInput;
  question: string;
  user: { role: string; planId: string; isGuest: boolean };
  webSearch: boolean;
}): PcaPolicyDecision {
  const { policy, provider, question, user, webSearch } = input;
  const entitlementPlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  if (webSearch && (user.isGuest || !hasPlanFeature(entitlementPlanId, 'web_search'))) {
    return { allowed: false, status: 403, error: 'FEATURE_NOT_AVAILABLE', feature: 'web_search', requiredPlan: 'byok', message: 'Live Web Search ต้องใช้แพ็กเกจ Starter ขึ้นไป' };
  }
  const normalizedProvider = provider.provider.toLowerCase();
  if (!policy.allowedProviders.includes(normalizedProvider) &&
      !(normalizedProvider === 'deepseek_vision' && policy.allowedProviders.includes('deepseek'))) {
    return { allowed: false, status: 403, error: 'POLICY_PROVIDER_DENIED', message: 'POLICY_PROVIDER_DENIED' };
  }
  if (provider.isCustomEndpoint && normalizedProvider !== 'custom' && !policy.allowedProviders.includes('custom')) {
    return { allowed: false, status: 403, error: 'POLICY_CUSTOM_ENDPOINT_DENIED', message: 'POLICY_CUSTOM_ENDPOINT_DENIED' };
  }
  if (policy.restrictedTopics.length > 0) {
    const norm = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[-_\\s]+/g, ' ');
    const haystack = norm(question);
    if (policy.restrictedTopics.some((topic) => haystack.includes(norm(topic)))) {
      return { allowed: false, status: 403, error: 'POLICY_TOPIC_RESTRICTED', message: 'POLICY_TOPIC_RESTRICTED' };
    }
  }
  return { allowed: true };
}
