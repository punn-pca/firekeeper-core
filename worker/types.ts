import type { D1Database, Fetcher, R2Bucket } from '@cloudflare/workers-types';
import type { PlanId } from '../src/config/plans';

export interface WorkerEnv {
  DB: D1Database;
  BUCKET?: R2Bucket;
  ASSETS: Fetcher;

  // Non-secret vars from wrangler.jsonc
  APP_ORIGIN?: string;
  DEPLOYMENT_ENV?: string;
  CONVERSATION_RETENTION_DAYS?: string;
  CONVERSATION_TRASH_ENABLED?: string;
  MEMORY_RETENTION_DAYS?: string;
  AUDIT_LOG_RETENTION_DAYS?: string;
  /** Exact HTTPS origins approved by the operator for customer provider endpoints. */
  LLM_CUSTOM_ENDPOINT_ORIGINS?: string;

  // Secrets configured via `wrangler secret put`
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  MISTRAL_API_KEY?: string;
  PERPLEXITY_API_KEY?: string;
  OLLAMA_BASE_URL?: string;
  ADMIN_EMAILS?: string;
  ADMIN_UID?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_BYOK?: string;
  STRIPE_PRICE_PROFESSIONAL?: string;
  STRIPE_PRICE_TEAM?: string;
  STRIPE_PRICE_BUSINESS?: string;
  TAVILY_API_KEY?: string;
  X_BEARER_TOKEN?: string;
  X_API_KEY?: string; // X API Key is not a substitute for the Bearer Token used by v2 search.
  X_EVIDENCE_ENABLED?: string;
  X_POST_QUEUE_ENABLED?: string;
  X_POST_LIVE_ENABLED?: string;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
  X_POST_OAUTH_REDIRECT_URI?: string;
  X_POST_TOKEN_KEY_B64?: string;
  // Flood Lab is opt-in; provider agreement/key must be configured separately.
  FLOOD_LAB_ENABLED?: string;
  FLOOD_WEATHER_MODE?: string;
  OPEN_METEO_API_KEY?: string;
  FIREKEEPER_FLOOD_PROVIDER?: string;
  FIREKEEPER_FLOOD_MODEL?: string;
  N8N_SERVICE_TOKEN?: string;
  N8N_GATEWAY_ENABLED?: string;
  N8N_WORKSPACE_ID?: string;
  N8N_ALLOWED_APPROVER_UIDS?: string;
  GEMINI_ENTERPRISE_SERVICE_TOKEN?: string;
  GEMINI_ENTERPRISE_WORKSPACE_ID?: string;
  GEMINI_ENTERPRISE_A2A_BASE_URL?: string;
  GEMINI_ENTERPRISE_OAUTH_CLIENT_ID?: string;
  GEMINI_ENTERPRISE_OAUTH_SUBJECT?: string;
  GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES?: string;
}

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  role: 'admin' | 'user';
  planId: PlanId;
  isGuest: boolean;
  token: string;
}

export interface HonoVariables {
  authUser: AuthUser | null;
  requestId: string;
}

export type WorkerAppEnv = {
  Bindings: WorkerEnv;
  Variables: HonoVariables;
};
