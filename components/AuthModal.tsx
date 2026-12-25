"use client";

import { useEffect, useState, FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { useFavorites } from "@/context/FavoritesContext";
import { useWatchHistory } from "@/context/WatchHistoryContext";

export default function AuthModal() {
  const {
    isAuthModalOpen,
    authModalTab,
    setAuthModalTab,
    closeAuthModal,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    isConfigured,
  } = useAuth();
  const { favoritesCount } = useFavorites();
  const { history } = useWatchHistory();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const hasGuestData = favoritesCount > 0 || history.length > 0;

  useEffect(() => {
    if (!isAuthModalOpen) {
      setError(null);
      setSuccessMsg(null);
      setPassword("");
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAuthModal();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isAuthModalOpen, closeAuthModal]);

  if (!isAuthModalOpen) return null;

  const isLogin = authModalTab === "login";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!email.trim() || !password) {
      setError("Email dan password wajib diisi.");
      return;
    }

    if (!isLogin && password.length < 6) {
      setError("Password minimal 6 karakter.");
      return;
    }

    setSubmitting(true);
    try {
      if (isLogin) {
        const res = await signInWithEmail(email, password);
        if (res.error) setError(res.error);
      } else {
        const res = await signUpWithEmail(email, password, fullName);
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirmation) {
          setSuccessMsg(
            "Akun berhasil dibuat! Cek email kamu untuk klik tautan verifikasi, lalu masuk untuk sinkronisasi otomatis."
          );
          setPassword("");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSuccessMsg(null);
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) {
        setError(res.error);
        setGoogleLoading(false);
      }
    } catch {
      setError("Gagal terhubung ke Google. Silakan coba lagi.");
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in overflow-y-auto"
      onClick={closeAuthModal}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="relative w-full max-w-md rounded-2xl bg-[#0c0e15] border border-white/[0.12] shadow-2xl p-6 sm:p-7 text-white my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeAuthModal}
          className="absolute top-4 right-4 p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          aria-label="Tutup dialog"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>

        <div className="mb-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-red-500 mb-1">
            FardTV Account
          </p>
          <h2 id="auth-modal-title" className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {isLogin ? "Masuk ke Akun" : "Buat Akun Baru"}
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Sinkronkan film favorit & riwayat tontonanmu di semua perangkat.
          </p>
        </div>

        {/* Guest Data Preservation Banner */}
        {hasGuestData && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 text-[11px] text-emerald-200 leading-relaxed">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5 text-emerald-400">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>
              Aman! <strong>{favoritesCount} favorit</strong> &{" "}
              <strong>{history.length} riwayat tontonan</strong> dari perangkat ini akan otomatis digabungkan ke akunmu.
            </span>
          </div>
        )}

        {!isConfigured && (
          <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2.5 text-[11px] text-amber-200 leading-relaxed">
            Koneksi Supabase belum dikonfigurasi di environment server. Tambahkan{" "}
            <code className="font-mono text-amber-100">NEXT_PUBLIC_SUPABASE_URL</code> dan{" "}
            <code className="font-mono text-amber-100">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> agar
            login & sinkronisasi aktif. Data lokal kamu tetap aman.
          </div>
        )}

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] mb-5">
          <button
            type="button"
            onClick={() => {
              setAuthModalTab("login");
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              isLogin
                ? "bg-red-600 text-white shadow-md shadow-red-600/30"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthModalTab("register");
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              !isLogin
                ? "bg-red-600 text-white shadow-md shadow-red-600/30"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Daftar
          </button>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={!isConfigured || googleLoading || submitting}
          className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 disabled:cursor-not-allowed text-xs sm:text-sm font-bold transition-all cursor-pointer active:scale-[0.98]"
        >
          {googleLoading ? (
            <div className="w-4 h-4 border-2 border-zinc-800 border-t-transparent rounded-full animate-spin" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          )}
          <span>Lanjutkan dengan Google</span>
        </button>

        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-white/[0.08]" />
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            atau email
          </span>
          <div className="flex-1 h-px bg-white/[0.08]" />
        </div>

        {/* Email / Password Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {!isLogin && (
            <div>
              <label htmlFor="auth-name" className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Nama Panggilan <span className="text-zinc-500">(opsional)</span>
              </label>
              <input
                id="auth-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: Fardhan"
                autoComplete="name"
                className="w-full rounded-xl bg-white/[0.05] border border-white/[0.1] focus:border-red-500 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              autoComplete="email"
              className="w-full rounded-xl bg-white/[0.05] border border-white/[0.1] focus:border-red-500 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isLogin ? "Masukkan password" : "Minimal 6 karakter"}
              autoComplete={isLogin ? "current-password" : "new-password"}
              className="w-full rounded-xl bg-white/[0.05] border border-white/[0.1] focus:border-red-500 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={!isConfigured || submitting || googleLoading}
            className="w-full mt-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-bold text-white transition-all shadow-lg shadow-red-950/50 cursor-pointer active:scale-[0.98]"
          >
            {submitting
              ? "Memproses..."
              : isLogin
              ? "Masuk"
              : "Daftar & Simpan Riwayat"}
          </button>
        </form>
      </div>
    </div>
  );
}
