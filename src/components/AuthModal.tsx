import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Lock,
  Mail,
  LogIn,
  LogOut,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Eye,
  EyeOff,
  Flame,
  ArrowRight,
} from 'lucide-react';
import {
  auth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAsGuest,
  signOut,
  onAuthStateChanged,
  type AuthUser,
} from '../lib/firebase';
import { trackSignUp, trackLogin, trackLogout, identifyUserInAnalytics } from '../lib/analytics';
import { recordUserSignUp, recordUserLogin } from '../services/usageTracker';
import { clearProviderSecrets } from '../context/ModelContext';
import { useTheme } from '../context/ThemeContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => auth.currentUser);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGuestLoading, setIsGuestLoading] = useState(false);

  const isGuestUser = Boolean(currentUser?.isGuest);
  const accountLabel = currentUser?.email || currentUser?.displayName || 'บัญชีผู้ใช้งาน';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user?.uid) identifyUserInAnalytics(user.uid);
      if (user?.isGuest) setIsSignUp(true);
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
        setSuccessMessage('สร้างบัญชีผู้ใช้และเข้าสู่ระบบสำเร็จ (20 ครั้ง/วัน)');
      } else {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        trackLogin('email_password');
        identifyUserInAnalytics(user.uid);
        recordUserLogin({ uid: user.uid, email: user.email }).catch(() => {});
        setSuccessMessage('เข้าสู่ระบบสำเร็จ');
      }
      setEmail('');
      setPassword('');
      setTimeout(onClose, 700);
    } catch (err: any) {
      const code = err?.code || '';
      let msg = err?.message || 'เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์';
      if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(code)) {
        msg = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
      } else if (code === 'auth/email-already-in-use') {
        msg = 'อีเมลนี้ถูกใช้งานแล้ว กรุณาสลับไปแท็บเข้าสู่ระบบ';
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

  const handleStartGuest = async () => {
    setError(null);
    setSuccessMessage(null);
    setIsGuestLoading(true);
    try {
      const credential = await signInAsGuest();
      trackLogin('other');
      identifyUserInAnalytics(credential.user.uid);
      setSuccessMessage('เริ่มโหมด Guest สำเร็จ — ทดลองวิเคราะห์ได้ทันที (5 ครั้ง/วัน)');
      setTimeout(onClose, 600);
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถเริ่มโหมด Guest ได้ กรุณาลองใหม่');
    } finally {
      setIsGuestLoading(false);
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

  const showAuthForm = !currentUser || isGuestUser;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain p-2 sm:p-4 bg-black/75 backdrop-blur-md animate-fadeIn" style={{ paddingTop: 'max(env(safe-area-inset-top), 0.5rem)', paddingBottom: 'max(env(safe-area-inset-bottom), 0.5rem)' }}>
      <div
        className={`relative w-full max-w-md min-h-0 max-h-[calc(100dvh-1rem)] rounded-3xl border overflow-hidden flex flex-col fk-glass-panel transition-colors ${
          isLight
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-[#10131A]/95 border-white/10 text-[#F5F7FA]'
        }`}
      >
        {/* Top Accent Glow */}
        <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500" />

        {/* Header */}
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            isLight ? 'border-slate-200/80 bg-slate-50/70' : 'border-white/[0.07] bg-white/[0.02]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-600/10 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-[0_0_20px_rgba(255,122,0,0.18)]">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base tracking-tight">
                {currentUser && !isGuestUser
                  ? 'บัญชีผู้ใช้งาน (Member Account)'
                  : isGuestUser
                    ? 'อัปเกรดจากโหมด Guest เป็นสมาชิกฟรี'
                    : 'เข้าใช้งาน FIRE KEEPER'}
              </h3>
              <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Cloudflare Workers + D1 Identity & Session
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900' : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain touch-pan-y">
          {error && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
          {successMessage && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Active Guest Banner */}
          {isGuestUser && (
            <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Sparkles className="w-3.5 h-3.5" />
                  กำลังใช้งานโหมด Guest
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-[11px] font-semibold text-rose-400 hover:underline cursor-pointer"
                >
                  ออกจาก Guest
                </button>
              </div>
              <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                โควต้าทดลองใช้ <strong>5 ครั้ง/วัน</strong> (เก็บประวัติชั่วคราว 3 วัน) — สมัครสมาชิกฟรีด้านล่างเพื่อรับ <strong>20 ครั้ง/วัน</strong> และเก็บประวัติถาวร
              </p>
            </div>
          )}

          {/* Registered Member Profile View */}
          {currentUser && !isGuestUser ? (
            <div className="space-y-4 py-1">
              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#161A24] border-white/[0.07]'
                }`}
              >
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>เข้าสู่ระบบในนาม</div>
                <div className="font-mono text-sm font-bold text-amber-500 truncate">{accountLabel}</div>
                <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-slate-400">
                  <span>UID: {currentUser.uid}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    MEMBER
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2.5 px-4 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-500/30"
              >
                <LogOut className="w-4 h-4" />
                <span>ออกจากระบบ (Sign Out)</span>
              </button>
            </div>
          ) : (
            showAuthForm && (
              <>
                {/* Segmented Control: Sign In vs Sign Up */}
                <div
                  className={`grid grid-cols-2 p-1 rounded-2xl border ${
                    isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#0B0D13] border-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setIsSignUp(false);
                    }}
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      !isSignUp
                        ? isLight
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'bg-[#1C212E] text-white shadow-xs'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    เข้าสู่ระบบ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setIsSignUp(true);
                    }}
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      isSignUp
                        ? isLight
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'bg-[#1C212E] text-white shadow-xs'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    สมัครสมาชิกฟรี
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className={`text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                      อีเมล (Email)
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className={`w-full rounded-2xl border px-3.5 py-2.5 pl-10 text-xs sm:text-sm focus:outline-none focus:border-amber-500 transition-colors ${
                          isLight
                            ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                            : 'bg-[#161A24] border-white/[0.08] text-white placeholder-slate-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className={`text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                      รหัสผ่าน (Password)
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                        className={`w-full rounded-2xl border px-3.5 py-2.5 pl-10 pr-10 text-xs sm:text-sm focus:outline-none focus:border-amber-500 transition-colors ${
                          isLight
                            ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                            : 'bg-[#161A24] border-white/[0.08] text-white placeholder-slate-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || isGuestLoading}
                    className="fk-btn-flame w-full py-2.5 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>
                      {isLoading
                        ? 'กำลังดำเนินการ...'
                        : isSignUp
                          ? 'สมัครสมาชิกฟรี · 20 ครั้ง/วัน'
                          : 'เข้าสู่ระบบ'}
                    </span>
                  </button>
                </form>

                {/* One-Click Guest Mode CTA (when completely logged out) */}
                {!isGuestUser && (
                  <>
                    <div className="relative flex py-0.5 items-center">
                      <div className={`flex-grow border-t ${isLight ? 'border-slate-200' : 'border-white/[0.08]'}`} />
                      <span className="flex-shrink mx-3 text-[11px] text-slate-400">หรือทดลองทันทีโดยไม่ใช้รหัสผ่าน</span>
                      <div className={`flex-grow border-t ${isLight ? 'border-slate-200' : 'border-white/[0.08]'}`} />
                    </div>

                    <button
                      type="button"
                      onClick={handleStartGuest}
                      disabled={isLoading || isGuestLoading}
                      className={`w-full py-2.5 px-4 rounded-2xl border font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                        isLight
                          ? 'border-amber-300 bg-amber-50/80 hover:bg-amber-100 text-amber-900'
                          : 'border-amber-500/30 bg-amber-500/[0.08] hover:bg-amber-500/[0.15] text-amber-300'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>{isGuestLoading ? 'กำลังเปิดเซสชัน Guest...' : 'เข้าใช้งานแบบ Guest (5 ครั้ง/วัน)'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </>
            )
          )}

          <div className={`pt-3 border-t ${isLight ? 'border-slate-200/80' : 'border-white/[0.06]'}`}>
            <div className="flex items-start gap-2 p-2.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/20 text-emerald-400 text-[11px] leading-relaxed">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                เข้ารหัสรหัสผ่านด้วย <strong>PBKDF2-SHA256</strong> และแยกข้อมูลรายบัญชีบน <strong>Cloudflare D1</strong> (รองรับ BYOK API Key ในเมนูตั้งค่าโมเดล)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
