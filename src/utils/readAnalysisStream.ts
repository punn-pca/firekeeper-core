/** Read one response without mistaking a socket EOF for a completed analysis. */
export async function readAnalysisStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
  onFrame: (frame: string) => boolean,
): Promise<'complete' | 'cancelled' | 'interrupted'> {
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted) return 'cancelled';
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const frames = buffer.split(/(?:\r?\n){2}/);
      buffer = frames.pop() || '';
      for (const frame of frames) {
        if (onFrame(frame)) return 'complete';
      }
      if (done) return buffer.trim() && onFrame(buffer) ? 'complete' : 'interrupted';
    }
    return 'cancelled';
  } finally {
    try { await reader.cancel(); } catch { /* The connection may already be closed. */ }
  }
}
