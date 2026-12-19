import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiEndpoint } from '../config/env';
import { auth, type AuthUser } from '../lib/firebase';
import { getRequestedMemory, type MemoryReviewRecord, type UserMemoryLayer } from '../shared/contracts/memoryBank';
import type { MemoryItem } from '../types';

interface BankData {
  owner: string;
  memories: MemoryItem[];
  pending: MemoryReviewRecord[];
  decisions: MemoryReviewRecord[];
  loaded: boolean;
  queueAvailable: boolean;
  error: string;
}

function emptyBank(owner = ''): BankData {
  return {owner, memories: [], pending: [], decisions: [], loaded: false, queueAvailable: false, error: ''};
}

async function memoryApi<T>(user: AuthUser, url: string, method = 'GET', data?: object): Promise<T> {
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new Error('ACCOUNT_CHANGED');
  const response = await fetch(getApiEndpoint(url), {
    method,
    headers: {Authorization: `Bearer ${token}`, ...(data ? {'Content-Type': 'application/json'} : {})},
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

type Review = {pending: MemoryReviewRecord[]; decisions: MemoryReviewRecord[]};

export function useMemoryBank(user: AuthUser | null, showBank: boolean) {
  const owner = user?.uid ?? '';
  const [bank, setBank] = useState<BankData>(() => emptyBank());
  const [notice, setNotice] = useState<{owner:string; text:string} | null>(null);
  const revision = useRef(0);

  const refresh = useCallback(async (account = auth.currentUser) => {
    if (!account) return;
    const seq = ++revision.current;
    const [active, queue] = await Promise.allSettled([
      memoryApi<{memories: MemoryItem[]}>(account, '/api/memory'),
      memoryApi<Review>(account, '/api/memory/candidates'),
    ]);
    if (auth.currentUser?.uid !== account.uid || seq !== revision.current) return;
    const activeItems = active.status === 'fulfilled' && Array.isArray(active.value.memories) ? active.value.memories : null;
    const reviewItems = queue.status === 'fulfilled' && Array.isArray(queue.value.pending) && Array.isArray(queue.value.decisions) ? queue.value : null;
    setBank({
      owner: account.uid,
      memories: activeItems?.filter(item => !item.userId || item.userId === account.uid) ?? [],
      pending: reviewItems?.pending ?? [],
      decisions: reviewItems?.decisions ?? [],
      loaded: activeItems !== null,
      queueAvailable: reviewItems !== null,
      error: activeItems === null ? 'โหลดคลังความจำไม่สำเร็จ กรุณาลองใหม่' : reviewItems === null ? 'ยังโหลดคิวรอตรวจไม่ได้ กรุณาลองใหม่' : '',
    });
  }, []);

  useEffect(() => {
    if (owner && showBank) void refresh();
  }, [owner, showBank, refresh]);

  const mutate = async (url: string, method: string, data?: object) => {
    const account = auth.currentUser;
    if (!account || account.uid !== owner) throw new Error('ACCOUNT_CHANGED');
    await memoryApi(account, url, method, data);
    if (auth.currentUser?.uid === owner) await refresh(account);
  };

  return {
    ...((owner && bank.owner === owner) ? bank : emptyBank(owner)),
    notice: notice?.owner === owner ? notice.text : '',
    clearNotice: () => setNotice(null),
    refresh: () => refresh(),
    add: (content: string, layer: UserMemoryLayer) => mutate('/api/memory', 'POST', {content, layer}),
    remove: (id: string) => mutate('/api/memory/' + encodeURIComponent(id), 'DELETE'),
    review: (id: string, action: 'approve' | 'dismiss') => mutate('/api/memory/candidates/' + encodeURIComponent(id) + '/review', 'POST', {action}),
    async queueFromChat(message: string, account: AuthUser) {
      if (!getRequestedMemory(message) || auth.currentUser?.uid !== account.uid) return;
      try {
        const result = await memoryApi<{created: boolean}>(account, '/api/memory/candidates', 'POST', {message});
        if (auth.currentUser?.uid !== account.uid) return;
        setNotice({owner: account.uid, text: result.created ? 'เพิ่มรายการรอตรวจในคลังความจำแล้ว ยังไม่นำไปใช้เป็นความจำระยะยาว' : 'ไม่ได้เพิ่มเข้าคิว: อาจมีรายการนี้แล้วหรือคิวเต็ม'});
        if (showBank) void refresh(account);
      } catch {
        if (auth.currentUser?.uid === account.uid) setNotice({owner: account.uid, text: 'เพิ่มเข้าคิวความจำไม่สำเร็จ ยังไม่ได้บันทึก กรุณาลองใหม่'});
      }
    },
  };
}
