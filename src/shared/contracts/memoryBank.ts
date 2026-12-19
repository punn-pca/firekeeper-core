export const USER_MEMORY_LAYERS = ['Context', 'Fact', 'Preference', 'Constraint'] as const;
export type UserMemoryLayer = typeof USER_MEMORY_LAYERS[number];

export interface MemoryReviewRecord {
  id: string;
  content: string;
  layer: UserMemoryLayer;
  status: 'PENDING' | 'APPROVED' | 'DISMISSED';
  created_at: string;
  reviewed_at: string | null;
  expires_at: string;
}

// Only a single, deliberate request to remember is eligible. Ordinary chat,
// quotations, files, web results and model responses are not scanned or queued.
export function getRequestedMemory(message: unknown): { content: string; layer: UserMemoryLayer } | null {
  if (typeof message !== 'string' || message.length > 1100 || /[\r\n]/.test(message.trim())) return null;
  const match = message.trim().match(/^(?:ช่วยจำไว้(?:ว่า|[:：\s])?|จำไว้(?:ว่า|[:：\s])?|(?:please )?remember (?:that |this:\s*))/iu);
  if (!match) return null;
  const content = message.trim().slice(match[0].length).trim().replace(/^[:：]\s*/u, '');
  if (content.length < 5 || content.length > 1000 || /[?？]$/.test(content) || containsLikelyMemorySecret(content)) return null;
  return { content, layer: /(?:ฉันชอบ|ผมชอบ|ฉันต้องการ|ผมต้องการ|\bi prefer\b)/iu.test(content) ? 'Preference' : 'Context' };
}

export function containsLikelyMemorySecret(content: string): boolean {
  return /(?:\b(?:password|passphrase|api[_ -]?key|access[_ -]?token|secret[_ -]?key)\b|รหัสผ่าน|คีย์ลับ|\bsk-[\w-]{12,}|\bAIza[\w-]{20,})/iu.test(content);
}

export function isUserMemoryLayer(input: unknown): input is UserMemoryLayer {
  return (USER_MEMORY_LAYERS as readonly unknown[]).includes(input);
}
