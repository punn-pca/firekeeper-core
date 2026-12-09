import React, { useState, useEffect } from 'react';
import { X, User, Lock, Mail, LogIn, LogOut, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  auth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type AuthUser,
} from '../lib/firebase';
import { trackSignUp, trackLogin, trackLogout, identifyUserInAnalytics } from '../lib/analytics';
import { recordUserSignUp, recordUserLogin } from '../services/usageTracker';
import { clearProviderSecrets } from '../context/ModelContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => auth.currentUser);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const accountLabel = currentUser?.email || currentUser?.displayName || 'บัญชีผู้ใช้งาน';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user?.uid) identifyUserInAnalytics(user.uid);
    });
    return () => unsubscribe();
  }, []);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsLoading(true);

    try {
      if (isSignUp) {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        trackSignUp('email_password');
        identifyUserInAnalytics(user.uid);
        recordUserSignUp({ uid: user.uid, email: user.email }).catch(() => {});
        setSuccessMessage('สร้างบัญชีผู้ใช้และเข้าสู่ระบบสำเร็จ');
      } else {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        trackLogin('email_password');
        identifyUserInAnalytics(user.uid);
        recordUserLogin({ uid: user.uid, email: user.email }).catch(() => {});
        setSuccessMessage('เข้าสู่ระบบสำเร็จ');
      }
      setTimeout(onClose, 800);
    } catch (err: any) {
      const code = err?.code || '';
      let msg = err?.message || 'เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์';
      if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(code)) {
        msg = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
      } else if (code === 'auth/email-already-in-use') {
        msg = 'อีเมลนี้ถูกใช้งานแล้ว';
      } else if (code === 'auth/weak-password') {
        msg = 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
      } else if (code === 'auth/invalid-email') {
        msg = 'รูปแบบอีเมลไม่ถูกต้อง';
      }
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      trackLogout();
      identifyUserInAnalytics(null);
      await signOut(auth);
      clearProviderSecrets();
      setSuccessMessage('ออกจากระบบเรียบร้อยแล้ว');
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถออกจากระบบได้');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-md bg-[#0F131A] border border-[rgba(255,255,255,0.1)] rounded-2xl shadow-2xl overflow-hidden text-[#F5F7FA]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(255,255,255,0.06)] bg-[#0A0D14]">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-[#FF8A00]/20 flex items-center justify-center text-[#FF8A00]">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-wide">
                {currentUser
                  ? 'บัญชีผู้ใช้งานระบบ (User Account)'
                  : isSignUp
                    ? 'สมัครสมาชิก (Sign Up)'
                    : 'เข้าสู่ระบบ (Sign In)'}
              </h3>
              <p className="text-[11px] text-[#9AA5B1]">Fire Keeper Auth (Cloudflare Workers + D1)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-11 min-w-11 p-2 rounded-lg text-[#9AA5B1] hover:text-[#F5F7FA] hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="flex items-start space-x-2 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
          {successMessage && (
            <div className="flex items-center space-x-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {currentUser ? (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-xl bg-[#151B24] border border-[rgba(255,255,255,0.06)] space-y-2">
                <div className="min-h-11 px-3 text-sm text-[#9AA5B1]">เข้าสู่ระบบในนาม:</div>
                <div className="font-mono text-sm font-bold text-[#FF8A00] truncate">{accountLabel}</div>
                <div className="text-[11px] text-[#9AA5B1] font-mono">UID: {currentUser?.uid || '-'}</div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2.5 px-4 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 font-semibold text-sm transition-all flex items-center justify-center space-x-2 cursor-pointer border border-red-500/30"
              >
                <LogOut className="w-4 h-4" />
                <span>ออกจากระบบ (Sign Out)</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#9AA5B1]">อีเมล (Email)</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9AA5B1]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@enterprise.com"
                    className="w-full bg-[#151B24] border border-[rgba(255,255,255,0.08)] rounded-xl px-3.5 py-2.5 pl-10 text-xs text-[#F5F7FA] placeholder-[#9AA5B1]/50 focus:outline-none focus:border-[#FF8A00] transition-colors"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#9AA5B1]">รหัสผ่าน (Password)</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9AA5B1]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="อย่างน้อย 6 ตัวอักษร"
                    className="w-full bg-[#151B24] border border-[rgba(255,255,255,0.08)] rounded-xl px-3.5 py-2.5 pl-10 text-xs text-[#F5F7FA] placeholder-[#9AA5B1]/50 focus:outline-none focus:border-[#FF8A00] transition-colors"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#FF8A00] hover:bg-[#FF8A00]/90 text-slate-950 font-bold text-sm transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-lg shadow-[#FF8A00]/20 disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {isLoading ? 'กำลังดำเนินการ...' : isSignUp ? 'ลงทะเบียน (Sign Up)' : 'เข้าสู่ระบบ (Sign In)'}
                </span>
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMessage(null);
                    setIsSignUp(!isSignUp);
                  }}
                  className="min-h-11 px-3 text-sm text-[#9AA5B1] hover:text-[#FF8A00] transition-colors cursor-pointer"
                >
                  {isSignUp ? 'มีบัญชีอยู่แล้ว? เข้าสู่ระบบที่นี่' : 'ยังไม่มีบัญชี? สมัครสมาชิกใหม่'}
                </button>
              </div>
            </form>
          )}

          <div className="pt-3 border-t border-[rgba(255,255,255,0.06)]">
            <div className="flex items-start space-x-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                ระบบยืนยันตัวตนทำงานบน <strong>Cloudflare Workers + D1</strong> โดยเข้ารหัสรหัสผ่านด้วย PBKDF2-SHA256 และเก็บเซสชันแบบ HttpOnly Cookie + SHA-256 hash
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
