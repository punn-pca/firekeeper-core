export type WorkspaceRole = 'owner' | 'reviewer' | 'analyst' | 'viewer';

export interface WorkspaceAuthorizationRecord {
  ownerId?: unknown;
  members?: unknown;
}

/**
 * Resolve a user's workspace role from the persisted workspace record.
 * Never accept a role supplied by the caller as authorization evidence.
 */
export function getWorkspaceRole(workspace: WorkspaceAuthorizationRecord | null | undefined, userId: string): WorkspaceRole | null {
  if (!workspace || !userId) return null;
  if (workspace.ownerId === userId) return 'owner';
  const members = Array.isArray(workspace.members) ? workspace.members : [];
  const member = members.find((entry: any) => entry?.userId === userId);
  return member && ['reviewer', 'analyst', 'viewer'].includes(member.role)
    ? member.role as WorkspaceRole
    : null;
}

export function canRequestApproval(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'reviewer' || role === 'analyst';
}

export function canReviewApproval(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'reviewer';
}
