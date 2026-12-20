import crypto from 'crypto';

export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text || '').digest('hex');
}

export { countTokens } from '../../shared/governance/tokenEstimate';
