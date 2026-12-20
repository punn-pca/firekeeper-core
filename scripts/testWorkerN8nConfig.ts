import assert from 'node:assert/strict';
import { n8nRoutes } from '../worker/routes/n8n';
import type { WorkerEnv } from '../worker/types';
const req = (env: Partial<WorkerEnv>, token = 'fixture-service') => n8nRoutes.request('/api/integrations/n8n/health',
  { headers: { Authorization: 'Bearer '+token } },env as WorkerEnv);
const base = { N8N_SERVICE_TOKEN:'fixture-service',N8N_WORKSPACE_ID:'fixture-ws',N8N_ALLOWED_APPROVER_UIDS:'reviewer' };
assert.equal((await req(base)).status,503,'Old secret alone cannot activate gateway');
assert.equal((await req({...base,N8N_GATEWAY_ENABLED:'true',N8N_SERVICE_TOKEN:''})).status,503);
assert.equal((await req({...base,N8N_GATEWAY_ENABLED:'true',N8N_WORKSPACE_ID:''})).status,503);
assert.equal((await req({...base,N8N_GATEWAY_ENABLED:'true',N8N_ALLOWED_APPROVER_UIDS:''})).status,503);
assert.equal((await req({...base,N8N_GATEWAY_ENABLED:'true'},'wrong')).status,401);
console.log('n8n Worker configuration fail-closed tests passed.');
