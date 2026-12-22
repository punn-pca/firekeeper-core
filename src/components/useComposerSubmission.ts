import { useRef, type Dispatch, type SetStateAction } from 'react';
import { auth } from '../lib/firebase';
import type { AttachedFile } from '../types';
import { getDraftPromptStorageKey, safeLocalStorage } from '../utils/safeStorage';

export function useComposerSubmission(
  setPrompt: Dispatch<SetStateAction<string>>,
  setAttachments: Dispatch<SetStateAction<AttachedFile[]>>,
) {
  const submitting = useRef(false);
  const draftRevision = useRef(0);
  const noteDraftEdit = () => { draftRevision.current++; };

  async function submit(
    prompt: string,
    attachments: AttachedFile[],
    send: () => Promise<boolean | void>,
  ) {
    if (submitting.current) return;
    const uid = auth.currentUser?.uid || null;
    const key = getDraftPromptStorageKey(uid);
    const revision = draftRevision.current;
    // Reuse the existing per-account draft, rather than storing a second transcript.
    // A failed request or reload before the first response must not erase it.
    safeLocalStorage.setItem(key, prompt);
    submitting.current = true;
    try {
      const accepted = await send();
      if (accepted !== true || (auth.currentUser?.uid || null) !== uid || draftRevision.current !== revision) return;
      if (safeLocalStorage.getItem(key) === prompt) {
        safeLocalStorage.removeItem(key);
        setPrompt(previous => previous === prompt ? '' : previous);
      }
      const sentFiles = new Set(attachments.map(file => file.id));
      setAttachments(previous => previous.filter(file => !sentFiles.has(file.id)));
    } finally {
      submitting.current = false;
    }
  }

  return { submit, noteDraftEdit };
}
