type SessionReference = { id: string; userId: string };

// A saved conversation ID may be stale. A choice can never cross accounts.
export function selectOwnedConversationId(
  sessions: readonly SessionReference[], userId: string | null, ...preferences: (string | null | undefined)[]
): string | null {
  const ownerId = userId || 'guest';
  const owned = sessions.filter(session => session.userId === ownerId);
  for (const preference of preferences) {
    if (preference && owned.some(session => session.id === preference)) return preference;
  }
  return owned[0]?.id ?? null;
}
