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

  const switchMode = () => {
    setAuthModalTab(isLogin ? "register" : "login");
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!isConfigured) {
      setError("Server login belum dikonfigurasi.");
      return;
    }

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
          setSuccessMsg("Cek email kamu untuk konfirmasi akun.");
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
    if (!isConfigured) {
      setError("Server login belum dikonfigurasi.");
      return;
    }
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) {
        setError(res.error);
        setGoogleLoading(false);
      }
    } catch {
      setError("Gagal terhubung ke Google.");
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={closeAuthModal}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="relative w-full max-w-[360px] rounded-xl bg-[#111318] border border-white/10 p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="auth-modal-title" className="text-lg font-semibold tracking-tight">
            {isLogin ? "Masuk" : "Daftar"}
          </h2>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1 -mr-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {!isLogin && (
            <input
              id="auth-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nama (opsional)"
              autoComplete="name"
              aria-label="Nama"
              className="w-full rounded-lg bg-white/[0.06] border border-white/10 focus:border-white/30 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
          )}

          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="email"
            aria-label="Email"
            className="w-full rounded-lg bg-white/[0.06] border border-white/10 focus:border-white/30 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
          />

          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            aria-label="Password"
            className="w-full rounded-lg bg-white/[0.06] border border-white/10 focus:border-white/30 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
          />

          {error && <p className="text-xs text-red-400">{error}</p>}
          {successMsg && <p className="text-xs text-emerald-400">{successMsg}</p>}

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="w-full py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            {submitting ? "Memproses..." : isLogin ? "Masuk" : "Daftar"}
          </button>
        </form>

        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-white/10" />
          <span className="text-xs text-zinc-500">atau</span>
          <div className="flex-1 h-px bg-white/10" />
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={googleLoading || submitting}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
        >
          {googleLoading ? (
            <div className="w-4 h-4 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
          )}
          <span>Google</span>
        </button>

        <p className="mt-5 text-center text-xs text-zinc-400">
          {isLogin ? "Belum punya akun?" : "Sudah punya akun?"}{" "}
          <button
            type="button"
            onClick={switchMode}
            className="text-white hover:underline font-medium cursor-pointer"
          >
            {isLogin ? "Daftar" : "Masuk"}
          </button>
        </p>

        {hasGuestData && (
          <p className="mt-3 text-center text-[11px] text-zinc-500">
            {favoritesCount} favorit & {history.length} riwayat di perangkat ini akan ikut tersimpan.
          </p>
        )}
      </div>
    </div>
  );
}
