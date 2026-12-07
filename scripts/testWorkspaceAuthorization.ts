import assert from 'node:assert/strict';
import { canRequestApproval, canReviewApproval, getWorkspaceRole } from '../src/server/services/workspaceAuthorization';

const workspace = {
  ownerId: 'owner-1',
  members: [
    { userId: 'reviewer-1', role: 'reviewer' },
    { userId: 'analyst-1', role: 'analyst' },
    { userId: 'viewer-1', role: 'viewer' },
    { userId: 'invalid-1', role: 'administrator' },
  ],
};

assert.equal(getWorkspaceRole(workspace, 'owner-1'), 'owner');
assert.equal(getWorkspaceRole(workspace, 'reviewer-1'), 'reviewer');
assert.equal(getWorkspaceRole(workspace, 'analyst-1'), 'analyst');
assert.equal(getWorkspaceRole(workspace, 'viewer-1'), 'viewer');
assert.equal(getWorkspaceRole(workspace, 'invalid-1'), null);
assert.equal(getWorkspaceRole(workspace, 'outsider'), null);
assert.equal(getWorkspaceRole(null, 'owner-1'), null);
assert.equal(getWorkspaceRole(workspace, ''), null);
assert.equal(getWorkspaceRole({ ownerId: 'owner-1', members: [{ userId: 'owner-1', role: 'viewer' }] }, 'owner-1'), 'owner');

for (const role of ['owner', 'reviewer', 'analyst'] as const) {
  assert.equal(canRequestApproval(role), true, role);
}
assert.equal(canRequestApproval('viewer'), false);
assert.equal(canRequestApproval(null), false);

for (const role of ['owner', 'reviewer'] as const) {
  assert.equal(canReviewApproval(role), true, role);
}
assert.equal(canReviewApproval('analyst'), false);
assert.equal(canReviewApproval('viewer'), false);
assert.equal(canReviewApproval(null), false);

console.log('Workspace authorization role matrix passed.');
