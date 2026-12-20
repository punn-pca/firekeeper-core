import React from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X, Clock, CheckCircle2 } from 'lucide-react';
import { useConversation, type TrashedConversation } from '../context/การสนทนาContext';
import { useTheme } from '../context/ThemeContext';

interface ConversationDrawerProps {
  onNavigateToChat?: () => void;
}

export const ConversationDrawer: React.FC<ConversationDrawerProps> = ({ onNavigateToChat }) => {
  const {
    conversations,
    currentConversationId,
    selectConversation,
    deleteConversation,
    createNewConversation,
    isDrawerOpen,
    closeDrawer,
    canUseTrash,
    historyPolicyLoaded,
    activeConversation,
    loadTrash,
    restoreConversation,
    purgeConversation,
  } = useConversation();

  const { theme } = useTheme();
  const isLight = theme === 'light';

  const [showTrash, setShowTrash] = React.useState(false);
  const [trash, setTrash] = React.useState<TrashedConversation[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState('');
  const [deletePrompt, setDeletePrompt] = React.useState<{ id: string; permanent: boolean } | null>(null);
  const isTrash = canUseTrash && showTrash;

  React.useEffect(() => {
    if (!isDrawerOpen) {
      setShowTrash(false);
      setTrash([]);
      setDeletePrompt(null);
      setStatus('');
    }
  }, [isDrawerOpen]);
  React.useEffect(() => {
    setTrash([]);
    setShowTrash(false);
    setDeletePrompt(null);
  }, [canUseTrash, activeConversation?.userId]);

  const openTrash = async () => {
    setStatus('');
    setShowTrash(true);
    setBusy(true);
    try { setTrash(await loadTrash()); }
    catch { setStatus('โหลดถังขยะไม่ได้ กรุณาลองใหม่'); }
    finally { setBusy(false); }
  };
  const restore = async (id: string) => {
    setStatus('');
    setBusy(true);
    try {
      await restoreConversation(id);
      setTrash((previous) => previous.filter(item => item.id !== id));
      setStatus('คืนแชทไปยังประวัติแล้ว วันหมดอายุเดิมไม่เปลี่ยน');
    } catch (error) {
      if (error instanceof Error && error.message === 'TRASH_EXPIRED') {
        setTrash((previous) => previous.filter(item => item.id !== id));
        setStatus('แชทนี้หมดเวลากู้คืนหรือถูกลบไปแล้ว');
      } else setStatus('กู้คืนไม่สำเร็จ กรุณาลองใหม่');
    } finally { setBusy(false); }
  };
  const confirmDelete = async () => {
    if (!deletePrompt) return;
    const { id, permanent } = deletePrompt;
    setStatus('');
    setBusy(true);
    try {
      if (permanent) {
        const result = await purgeConversation(id);
        setTrash((previous) => previous.filter(item => item.id !== id));
        setStatus(result === 'pending' ? 'นำแชทออกแล้ว แต่ระบบยังล้างสำเนาในที่จัดเก็บไม่เสร็จ' : 'ลบแชทจากพื้นที่ใช้งานแล้ว');
      } else {
        await deleteConversation(id);
        setStatus('ย้ายไปถังขยะแล้ว ดูกำหนดกู้คืนได้ในถังขยะ');
      }
      setDeletePrompt(null);
    } catch (error) {
      if (error instanceof Error && error.message === 'TRASH_EXPIRED') {
        setTrash(previous => previous.filter(item => item.id !== id));
        setDeletePrompt(null);
        setStatus('ไม่พบแชทนี้แล้ว');
      } else setStatus('ดำเนินการไม่สำเร็จ กรุณาลองใหม่');
    } finally { setBusy(false); }
  };

  if (!isDrawerOpen) return null;

  // Keep the drawer above sticky Workspace chrome and outside app stacking contexts.
  return createPortal(
    <div className="fixed inset-0 z-[130] flex">
      {/* Backdrop */}
      <div
        onClick={closeDrawer}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity animate-fadeIn"
      />

      {/* Drawer Panel */}
      <div className={`relative w-96 max-w-[90vw] border-r flex flex-col h-full z-10 shadow-2xl animate-slideRight ${
        isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0E1525] border-slate-800 text-slate-100'
      }`}>
        {/* Header with Tabs */}
        <div className={`p-4 border-b flex items-center justify-between ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-800'
        }`}>
          <h2 className="text-sm font-bold">ประวัติการสนทนา</h2>
          <button
            onClick={closeDrawer}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isLight ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
            title="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {canUseTrash && (
          <div className="flex gap-2 px-3 pt-3 text-xs">
            <button type="button" aria-pressed={!isTrash} disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => { setShowTrash(false); setStatus(''); setDeletePrompt(null); }}>ประวัติ</button>
            <button type="button" aria-pressed={isTrash} disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => { setDeletePrompt(null); void openTrash(); }}>ถังขยะ</button>
          </div>
        )}
        {status && <p role="status" className="px-3 pt-2 text-sm">{status}</p>}
        {deletePrompt && (
          <div role="group" aria-label="ยืนยันการลบแชท" className="mx-3 mt-3 space-y-2 rounded-lg border p-3 text-xs">
            <p>{!activeConversation?.userId && !canUseTrash ? 'ลบแชทจากอุปกรณ์นี้และกู้คืนไม่ได้' : deletePrompt.permanent ? 'ลบแชทจากพื้นที่ใช้งานและกู้คืนไม่ได้ ประวัติการตัดสินใจอาจยังอยู่แยกต่างหาก การลบนี้ไม่ยืนยันว่าสำเนาสำรองหรือข้อมูลที่ผู้ให้บริการภายนอกเก็บถูกลบแล้ว โปรดใช้ช่องทางในนโยบายความเป็นส่วนตัวสำหรับคำขอลบข้อมูลเพิ่มเติม' : 'ย้ายแชทไปถังขยะ กู้คืนได้ไม่เกิน 30 วันหรือถึงวันหมดอายุเดิม แล้วแต่ว่าวันไหนมาก่อน ประวัติการตัดสินใจอาจยังอยู่แยกต่างหาก'}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="rounded-lg border border-rose-500 px-3 py-2" onClick={() => void confirmDelete()}>{deletePrompt.permanent ? 'ยืนยันลบถาวร' : 'ยืนยันย้าย'}</button>
              {!deletePrompt.permanent && <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => setDeletePrompt({ ...deletePrompt, permanent: true })}>ลบถาวรแทน</button>}
              <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => setDeletePrompt(null)}>ยกเลิก</button>
            </div>
          </div>
        )}

        {isTrash ? (
          <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
            <p>กู้คืนได้ก่อนกำหนดด้านล่างเท่านั้น ไม่ต่ออายุแชทเดิม แชทที่ลบถาวรไปก่อนมีถังขยะจะไม่ปรากฏที่นี่</p>
            {!busy && trash.length === 0 && <p className="py-3 text-center">ไม่มีแชทที่กู้คืนได้</p>}
            {trash.map(item => (
              <div key={item.id} className="space-y-2 rounded-lg border p-3">
                <p className="break-words font-semibold">{item.title || 'แชท'}</p>
                <p>กู้คืนก่อน {new Date(item.recoverUntil).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => void restore(item.id)}>กู้คืน</button>
                  <button type="button" disabled={busy} className="rounded-lg border border-rose-500 px-3 py-2" onClick={() => setDeletePrompt({ id: item.id, permanent: true })}>ลบถาวร</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
        <div className="flex-1 flex flex-col min-h-0">
            {/* New Chat Button */}
            <div className="p-3">
              <button
                onClick={() => {
                  createNewConversation();
                  closeDrawer();
                  onNavigateToChat?.();
                }}
                className="w-full bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl p-3 font-semibold text-xs flex items-center justify-center space-x-2 transition-all shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>เริ่มต้นการวิเคราะห์ใหม่</span>
              </button>
            </div>

            {/* Sessions List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              {conversations.length === 0 ? (
                <div className="text-center py-8 text-slate-500">ไม่พบประวัติการสนทนา</div>
              ) : (
                conversations.map((session) => {
                  const isActive = session.id === currentConversationId;
                  const turnCount = session.turns.filter((t) => t.role === 'user').length;

                  return (
                    <div
                      key={session.id}
                      onClick={() => {
                        selectConversation(session.id);
                        onNavigateToChat?.();
                        if (window.innerWidth < 1024) closeDrawer(); // close only on mobile/tablet or just always close
                      }}
                      className={`group relative rounded-xl p-3 cursor-pointer border transition-all flex items-center justify-between gap-2 ${
                        isActive
                          ? isLight ? 'bg-[#FFF7E6] border-amber-500 text-[#172033] shadow-sm' : 'bg-slate-800/90 border-amber-500/50 text-amber-200'
                          : isLight ? 'bg-white border-slate-200 text-[#172033] hover:bg-slate-50' : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <span className="font-medium text-xs truncate block font-sans">
                          {session.title || 'เซสชันการวิเคราะห์'}
                        </span>
                        <div className="flex items-center space-x-2 text-[10px] text-slate-500 font-mono">
                          <Clock className="w-3 h-3" />
                          <span>{new Date(session.created_at).toLocaleDateString('th-TH')}</span>
                          <span>• {turnCount} คำถาม</span>
                        </div>
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setStatus('');
                          setDeletePrompt({ id: session.id, permanent: !canUseTrash });
                        }}
                        disabled={busy || !historyPolicyLoaded}
                        title={canUseTrash ? "ย้ายไปถังขยะ" : "ลบแชท"}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition-all shrink-0 cursor-pointer flex items-center gap-1 shadow-sm"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        <span className="text-[10px] font-bold">{canUseTrash ? "ถังขยะ" : "ลบ"}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        
        )}
        {/* Footer */}
        <div className={`p-3 border-t flex items-center justify-between text-xs ${
          isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-slate-900 border-slate-800 text-slate-400'
        }`}>
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> บันทึกอัตโนมัติ
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="py-1.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow transition-all cursor-pointer"
          >
            เสร็จสิ้น
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
export const การสนทนาDrawer = ConversationDrawer;
