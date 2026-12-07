import { Router, type RequestHandler } from 'express';

type ConversationReadResult =
  | { status: 'found'; conversation: unknown }
  | { status: 'not_found' }
  | { status: 'forbidden' };

type V1RouterDependencies = {
  rateLimit: RequestHandler;
  requireAuth: RequestHandler;
  readConversation: (userId: string, conversationId: string) => Promise<ConversationReadResult>;
};

/**
 * Explicitly versioned public API router.
 *
 * Only routes registered here are part of the /api/v1 contract.
 * Do not forward unknown paths to legacy /api handlers.
 */
export function createV1Router(dependencies: V1RouterDependencies): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      apiVersion: 'v1',
    });
  });

  router.get('/conversations/:id', dependencies.rateLimit, dependencies.requireAuth, async (req, res) => {
    const userId = (req as any).userId;
    if (typeof userId !== 'string' || !userId) {
      return res.status(401).json({ error: 'Unauthorized', message: 'User ID missing' });
    }

    const conversationId = String(req.params.id || '').trim();
    if (!conversationId || conversationId.length > 128 || conversationId.includes('/')) {
      return res.status(400).json({ error: 'INVALID_CONVERSATION_ID' });
    }

    try {
      const result = await dependencies.readConversation(userId, conversationId);
      if (result.status === 'not_found') {
        return res.status(404).json({ error: 'Not Found', message: 'Conversation not found' });
      }
      if (result.status === 'forbidden') {
        return res.status(403).json({ error: 'Forbidden', message: 'FORBIDDEN: You do not have permission to view this conversation' });
      }
      return res.json({ success: true, conversation: result.conversation });
    } catch (error: any) {
      if (error?.code === 'PERSISTENCE_UNAVAILABLE') {
        return res.status(503).json({ error: 'PERSISTENCE_UNAVAILABLE' });
      }
      return res.status(500).json({ error: 'Failed to fetch conversation' });
    }
  });

  return router;
}
