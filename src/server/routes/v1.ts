import { Router } from 'express';

/**
 * Explicitly versioned public API router.
 *
 * Only routes registered here are part of the /api/v1 contract.
 * Do not forward unknown paths to legacy /api handlers.
 */
export function createV1Router(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      apiVersion: 'v1',
    });
  });

  return router;
}
