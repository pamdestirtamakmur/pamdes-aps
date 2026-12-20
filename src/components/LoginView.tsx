import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HardHat,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { OfflineIndicator } from '@/src/components/OfflineIndicator';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';

interface LoginViewProps {
  storedAdminCodeHash: string;
  utilityName: string;
}

export function LoginView({ storedAdminCodeHash, utilityName }: LoginViewProps) {
  const {
    user,
    isAdmin,
    signInWithGoogle,
    signInAdminWithEmail,
    sendAdminPasswordReset,
    unlockWithAccessCode,
    logout,
    signingIn,
    authError,
    clearAuthError,
  } = useAuth();

  const [loginMethod, setLoginMethod] = useState<'google' | 'adminEmail'>('google');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  const [mode, setMode] = useState<'operator' | 'admin'>(isAdmin ? 'admin' : 'operator');
  const [preferAdminEmail, setPreferAdminEmail] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const handleSubmitAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailStatusMsg(null);
    const res = await signInAdminWithEmail(adminEmail, adminPassword);
    if (!res.ok) {
      setEmailError(res.error || 'Gagal masuk sebagai Admin.');
    }
  };

  const handleResetAdminPassword = async () => {
    setEmailError(null);
    setEmailStatusMsg(null);
    setSendingReset(true);
    try {
      const res = await sendAdminPasswordReset(adminEmail);
      if (res.ok) {
        setEmailStatusMsg(
          'Link atur kata sandi/PIN sudah dikirim ke email tersebut. Cek kotak masuk atau folder spam.'
        );
      } else {
        setEmailError(res.error || 'Gagal mengirim link atur kata sandi.');
      }
    } finally {
      setSendingReset(false);
    }
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    setSubmitting(true);
    try {
      const res = await unlockWithAccessCode(mode, code, storedAdminCodeHash);
      if (!res.ok) {
        setCodeError(res.error || 'Kode akses tidak valid.');
      } else {
        setCode('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-between p-5 sm:p-8 safe-bottom">
      <OfflineIndicator />
      {/* Top Brand */}
      <div className="pt-4 sm:pt-8 text-center space-y-3 max-w-sm mx-auto">
        <div className="w-20 h-20 mx-auto rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg ring-1 ring-white/20">
          <img
            src="/pwa-192x192.png"
            alt="Logo PAMDES Tirta Makmur"
            className="w-full h-full object-contain rounded-xl"
          />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">PAMDES Ops</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {utilityName} · Monitoring Produksi, Tugas WO, Absensi Selfie & Stok Barang
          </p>
        </div>
      </div>

      {/* Main Card (Thumb-friendly Mobile First) */}
      <div className="w-full max-w-sm mx-auto my-6 bg-white rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5">
        {!user || !user.emailVerified ? (
          <div className="space-y-4">
            {/* Switch: Google (Operator/PC) vs Admin (Email & Sandi/PIN) */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('google');
                  setEmailError(null);
                  setEmailStatusMsg(null);
                }}
                className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  loginMethod === 'google'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <HardHat className="w-3.5 h-3.5" />
                <span>Google / Tim</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('adminEmail');
                  clearAuthError();
                }}
                className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  loginMethod === 'adminEmail'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin (Email)</span>
              </button>
            </div>

            {loginMethod === 'google' ? (
              <>
                <div className="space-y-1 text-center">
                  <h2 className="text-lg font-bold text-slate-900">Verifikasi Perangkat</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Masuk dengan akun Google terlebih dahulu untuk mengamankan koneksi real-time ke server PAMDES.
                  </p>
                </div>

                {authError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span className="flex-1">{authError}</span>
                    <button
                      type="button"
                      onClick={clearAuthError}
                      className="font-semibold underline shrink-0"
                    >
                      Tutup
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  disabled={signingIn}
                  className="w-full min-h-[50px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-3 active:scale-[0.99] transition-all"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menghubungkan...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                      <span>Lanjut dengan Google</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <form onSubmit={handleSubmitAdminEmail} className="space-y-3.5">
                <div className="space-y-1 text-center">
                  <h2 className="text-lg font-bold text-slate-900">Masuk Khusus Admin</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Masuk dari HP tanpa perlu menambahkan akun Google PC.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-email-input"
                    className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1"
                  >
                    <Mail className="w-3.5 h-3.5 text-brand-600" />
                    <span>Email Admin</span>
                  </label>
                  <input
                    id="admin-email-input"
                    type="email"
                    autoComplete="email"
                    required
                    value={adminEmail}
                    onChange={(e) => {
                      setAdminEmail(e.target.value);
                      setEmailError(null);
                    }}
                    placeholder="email@pamdes.com"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-brand-600 bg-slate-50 text-sm text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-pass-input"
                    className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                    <span>PIN / Kata Sandi Admin</span>
                  </label>
                  <div className="relative">
                    <input
                      id="admin-pass-input"
                      type={showAdminPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => {
                        setAdminPassword(e.target.value);
                        setEmailError(null);
                      }}
                      placeholder="Minimal 6 karakter"
                      className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl border border-slate-200 focus:border-brand-600 bg-slate-50 text-sm font-mono text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((p) => !p)}
                      aria-label={showAdminPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {emailError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{emailError}</span>
                  </div>
                )}

                {emailStatusMsg && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{emailStatusMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[50px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk ke Panel Admin</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => void handleResetAdminPassword()}
                  className="w-full text-center text-[11px] font-semibold text-brand-700 hover:underline py-1"
                >
                  {sendingReset
                    ? 'Mengirim link ke email...'
                    : 'Belum punya / lupa kata sandi? Kirim link atur sandi'}
                </button>

                <p className="text-[10px] text-slate-500 text-center leading-relaxed bg-slate-50 rounded-xl p-2.5">
                  Alternatif cepat: masuk memakai akun Google apa saja di HP, lalu beri akses <strong>Set Admin</strong> dari PC melalui menu <strong>Tim → Akun Google</strong>.
                </p>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Segmented Role Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setMode('operator');
                  setCode('');
                  setCodeError(null);
                  setEmailError(null);
                  setEmailStatusMsg(null);
                }}
                className={`min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'operator'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <HardHat className="w-4 h-4" />
                <span>Operator</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('admin');
                  setCode('');
                  setCodeError(null);
                  setEmailError(null);
                  setEmailStatusMsg(null);
                }}
                className={`min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'admin'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            </div>

            {mode === 'admin' && (!isAdmin || preferAdminEmail) ? (
              <form onSubmit={handleSubmitAdminEmail} className="space-y-3.5">
                <div className="space-y-1 text-center">
                  <div className="text-sm font-bold text-slate-900">Masuk Admin via Email</div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Masukkan email Admin dan kata sandi/PIN (min. 6 karakter).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-email-connected"
                    className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1"
                  >
                    <Mail className="w-3.5 h-3.5 text-brand-600" />
                    <span>Email Admin</span>
                  </label>
                  <input
                    id="admin-email-connected"
                    type="email"
                    autoComplete="email"
                    required
                    value={adminEmail}
                    onChange={(e) => {
                      setAdminEmail(e.target.value);
                      setEmailError(null);
                    }}
                    placeholder="email@pamdes.com"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-brand-600 bg-slate-50 text-sm text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-pass-connected"
                    className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                    <span>PIN / Kata Sandi Admin</span>
                  </label>
                  <div className="relative">
                    <input
                      id="admin-pass-connected"
                      type={showAdminPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => {
                        setAdminPassword(e.target.value);
                        setEmailError(null);
                      }}
                      placeholder="Minimal 6 karakter"
                      className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl border border-slate-200 focus:border-brand-600 bg-slate-50 text-sm font-mono text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((p) => !p)}
                      aria-label={showAdminPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {emailError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{emailError}</span>
                  </div>
                )}

                {emailStatusMsg && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{emailStatusMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[50px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk ke Panel Admin</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={() => void handleResetAdminPassword()}
                    className="w-full text-center text-[11px] font-semibold text-brand-700 hover:underline py-1"
                  >
                    {sendingReset
                      ? 'Mengirim link ke email...'
                      : 'Belum punya / lupa kata sandi? Kirim link atur sandi'}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreferAdminEmail(false);
                        setEmailError(null);
                        setEmailStatusMsg(null);
                      }}
                      className="w-full text-center text-[11px] font-semibold text-slate-600 hover:text-slate-900 py-0.5"
                    >
                      Gunakan PIN cepat ({user.email})
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <form onSubmit={handleSubmitCode} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="access-code-input"
                    className="text-xs font-semibold text-slate-600 flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                    <span>
                      {mode === 'admin'
                        ? 'Masukkan PIN / Kode Akses Admin'
                        : 'Masukkan Kode Akses Karyawan'}
                    </span>
                  </label>
                  <input
                    id="access-code-input"
                    type="password"
                    autoComplete="off"
                    maxLength={20}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setCodeError(null);
                    }}
                    placeholder={mode === 'admin' ? 'Kode Admin' : 'Contoh: ANDI01 / 1111'}
                    className="w-full min-h-[54px] px-4 rounded-2xl border-2 border-slate-200 focus:border-brand-600 bg-slate-50 text-center font-mono text-xl font-bold tracking-[0.25em] text-slate-900 outline-none"
                  />
                  <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                    {mode === 'admin'
                      ? 'Kode awal Admin: 1234 (dapat diubah di menu Manajemen Tim).'
                      : 'Minta Kode Akses kepada Admin melalui menu Manajemen Tim.'}
                  </p>
                </div>

                {codeError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{codeError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || code.trim().length < 4}
                  className="w-full min-h-[50px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Masuk ke Laman {mode === 'admin' ? 'Admin' : 'Operator'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {mode === 'admin' && isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreferAdminEmail(true);
                      setCodeError(null);
                    }}
                    className="w-full text-center text-[11px] font-semibold text-brand-700 hover:underline py-0.5"
                  >
                    Masuk dengan Email & Kata Sandi Admin lain
                  </button>
                )}
              </form>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="truncate">{user.email}</span>
              <button
                type="button"
                onClick={() => void logout()}
                className="text-slate-600 hover:text-rose-600 font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Ganti</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="max-w-sm w-full mx-auto space-y-3 pb-2">
        <PWAInstallButton variant="banner" />
        <p className="text-center text-[11px] text-slate-500">
          Data tersinkronisasi real-time · Aman & terverifikasi
        </p>
      </div>
    </div>
  );
}
