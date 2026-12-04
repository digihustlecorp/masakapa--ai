import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ChefHat,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  UserPlus,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { ensureCustomerProfile } from '../services/customerFirestore';

type AuthMode = 'login' | 'register' | 'reset';

interface AuthPanelProps {
  onAuthSuccess: () => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email atau password tidak sesuai. Periksa kembali atau gunakan fitur Reset Password.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk menggunakan akun Anda.';
    case 'auth/weak-password':
      return 'Password terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit sebelum mencoba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/operation-not-allowed':
      return 'Metode login Email/Password belum diaktifkan di Firebase Console > Authentication > Sign-in method.';
    case 'auth/network-request-failed':
      return 'Koneksi internet bermasalah. Silakan periksa jaringan Anda.';
    default:
      return 'Gagal memproses autentikasi. Silakan coba beberapa saat lagi.';
  }
}

export function AuthPanel({ onAuthSuccess }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMessage('Masukkan alamat email Anda terlebih dahulu.');
      return;
    }

    if (mode === 'reset') {
      setIsSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMessage(
          `Tautan reset password telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam Anda.`
        );
      } catch (err) {
        setErrorMessage(mapFirebaseAuthError(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal terdiri dari 6 karakter.');
      return;
    }

    if (mode === 'register' && !nama.trim()) {
      setErrorMessage('Masukkan nama lengkap Anda untuk pendaftaran akun.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = nama.trim().slice(0, 100);
        await updateProfile(cred.user, { displayName: cleanName });
        await ensureCustomerProfile(cred.user, cleanName);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-blocking if verification email rate-limited
        }
        onAuthSuccess();
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await ensureCustomerProfile(cred.user);
        onAuthSuccess();
      }
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureCustomerProfile(cred.user);
      onAuthSuccess();
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start py-4">
      {/* Left Value Summary */}
      <div className="lg:col-span-6 space-y-5 bg-white border border-[#E4D9CE] rounded-xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#5C3A21] text-white">
            <ChefHat className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-[#24160E]">
              Masak apa? by digihustlecorp
            </p>
            <p className="text-xs text-[#8B6142]">Akses Premium 90 Hari</p>
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold text-[#24160E] leading-snug text-balance">
          Masuk untuk Mulai Meracik Resep dari Bahan Dapur Anda
        </h2>

        <p className="text-sm text-[#4D3120] leading-relaxed">
          Daftar akun baru atau masuk dengan akun pelanggan Anda. Akun baru berstatus{' '}
          <span className="font-semibold text-[#24160E]">Menunggu Aktivasi (pending)</span>{' '}
          hingga admin memverifikasi pembayaran dan mengaktifkan akses penuh selama{' '}
          <span className="font-semibold text-[#24160E]">90 hari</span>.
        </p>

        <div className="pt-3 border-t border-[#E4D9CE] space-y-2.5 text-xs sm:text-sm text-[#4D3120]">
          <p className="font-semibold text-[#24160E]">Yang Anda Dapatkan Selama 90 Hari:</p>
          <ul className="space-y-1.5 list-disc list-inside text-[#734B2D]">
            <li>5 rekomendasi resep kekinian berbasis bahan kulkas & kategori</li>
            <li>Takaran lengkap hingga bumbu dasar & estimasi biaya Rupiah</li>
            <li>Daftar bahan yang belum tersedia agar belanja lebih terarah</li>
            <li>Simpan resep favorit lintas perangkat dan unduh PDF siap cetak</li>
          </ul>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-6 bg-white border border-[#E4D9CE] rounded-xl p-6 sm:p-8 space-y-5">
        {/* Segmented Auth Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#F5F0EB] rounded-lg border border-[#E4D9CE]">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-[#24160E] border border-[#DECBB8]'
                : 'text-[#734B2D] hover:text-[#24160E]'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-[#24160E] border border-[#DECBB8]'
                : 'text-[#734B2D] hover:text-[#24160E]'
            }`}
          >
            Daftar Akun
          </button>
          <button
            type="button"
            onClick={() => switchMode('reset')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'reset'
                ? 'bg-white text-[#24160E] border border-[#DECBB8]'
                : 'text-[#734B2D] hover:text-[#24160E]'
            }`}
          >
            Reset Password
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-nama"
                className="block text-sm font-semibold text-[#24160E]"
              >
                Nama Lengkap
              </label>
              <input
                id="auth-nama"
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama lengkap Anda"
                disabled={isSubmitting}
                maxLength={100}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block text-sm font-semibold text-[#24160E]"
            >
              Alamat Email
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              disabled={isSubmitting}
              autoComplete="email"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21]"
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-semibold text-[#24160E]"
                >
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-xs font-medium text-[#734B2D] hover:text-[#24160E] underline cursor-pointer"
                  >
                    Lupa password?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                disabled={isSubmitting}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21]"
              />
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs sm:text-sm"
            >
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs sm:text-sm"
            >
              <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[46px] px-5 py-2.5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] disabled:bg-[#8B6142] rounded-lg transition-colors cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Memproses...</span>
              </>
            ) : mode === 'register' ? (
              <>
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Daftar Akun Baru</span>
              </>
            ) : mode === 'reset' ? (
              <>
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>Kirim Tautan Reset Password</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Masuk ke Akun</span>
              </>
            )}
          </button>
        </form>

        {mode !== 'reset' && (
          <div className="space-y-3 pt-2 border-t border-[#E4D9CE]">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isSubmitting}
              className="w-full min-h-[44px] px-4 py-2 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#24160E] bg-[#FCFAF8] hover:bg-[#F5F0EB] border border-[#DECBB8] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <Mail className="w-4 h-4 text-[#5C3A21]" aria-hidden="true" />
              <span>Lanjutkan dengan Akun Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
