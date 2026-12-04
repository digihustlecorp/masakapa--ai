import { useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../firebase';
import type { AccountMeResponse } from '../types/account';
import { updateCustomerDisplayName } from '../services/customerFirestore';

interface SubscriptionStatusBannerProps {
  accountMe: AccountMeResponse;
  isRefreshing: boolean;
  onRefreshStatus: () => void;
  onOpenAdmin: () => void;
}

function formatDateId(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function SubscriptionStatusBanner({
  accountMe,
  isRefreshing,
  onRefreshStatus,
  onOpenAdmin,
}: SubscriptionStatusBannerProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(accountMe.customer?.nama ?? '');
  const [savingName, setSavingName] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const customer = accountMe.customer;
  const status = customer?.effectiveStatus ?? 'pending';

  const handleSaveName = async () => {
    if (!customer || !draftName.trim()) return;
    setSavingName(true);
    try {
      await updateCustomerDisplayName(customer.uid, draftName.trim());
      setEditingName(false);
      onRefreshStatus();
    } finally {
      setSavingName(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationSent(true);
    } catch {
      // Ignore rate limit silently
    }
  };

  const statusMeta = (() => {
    switch (status) {
      case 'active':
        return {
          title: 'Akses Premium 90 Hari Aktif',
          icon: CheckCircle2,
          toneClass: 'bg-white border-[#DECBB8] text-[#24160E]',
          badgeClass: 'text-[#166534]',
        };
      case 'pending':
        return {
          title: 'Menunggu Aktivasi Admin (Pending)',
          icon: Clock,
          toneClass: 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]',
          badgeClass: 'text-[#92400E]',
        };
      case 'expired':
        return {
          title: 'Masa Aktif 90 Hari Telah Berakhir (Expired)',
          icon: AlertTriangle,
          toneClass: 'bg-[#FFF7ED] border-[#FED7AA] text-[#9A3412]',
          badgeClass: 'text-[#9A3412]',
        };
      case 'suspended':
        return {
          title: 'Akun Ditangguhkan (Suspended)',
          icon: Ban,
          toneClass: 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]',
          badgeClass: 'text-[#991B1B]',
        };
    }
  })();

  const StatusIcon = statusMeta.icon;

  return (
    <section
      aria-label="Status Akun dan Langganan"
      className={`border rounded-xl p-4 sm:p-5 space-y-3 ${statusMeta.toneClass}`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <StatusIcon className={`w-5 h-5 shrink-0 mt-0.5 ${statusMeta.badgeClass}`} aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-bold text-[#24160E]">
                {statusMeta.title}
              </span>
              {!editingName ? (
                <span className="text-xs text-[#734B2D] inline-flex items-center gap-1.5">
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#24160E]">
                    {customer?.nama || accountMe.email}
                  </span>
                  <span>({accountMe.email})</span>
                  {customer && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(customer.nama);
                        setEditingName(true);
                      }}
                      aria-label="Ubah nama profil"
                      className="p-0.5 text-[#8B6142] hover:text-[#24160E] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={100}
                    aria-label="Nama baru"
                    className="px-2 py-1 text-xs bg-white border border-[#CBBBA9] rounded text-[#24160E]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    disabled={savingName || !draftName.trim()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-[#5C3A21] text-white rounded cursor-pointer"
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>Simpan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="text-xs text-[#734B2D] underline cursor-pointer"
                  >
                    Batal
                  </button>
                </span>
              )}
            </div>

            {status === 'active' && customer ? (
              <p className="text-xs sm:text-sm text-[#4D3120] tabular-nums">
                Aktif sejak {formatDateId(customer.activationDate)} · Berlaku hingga{' '}
                <span className="font-semibold text-[#24160E]">
                  {formatDateId(customer.expiryDate)}
                </span>{' '}
                ({customer.remainingDays ?? 0} hari tersisa) · Kuota AI:{' '}
                <span className="font-mono font-semibold text-[#24160E]">
                  {customer.aiUsageCount}/{customer.aiQuotaLimit}
                </span>
              </p>
            ) : status === 'pending' ? (
              <p className="text-xs sm:text-sm leading-relaxed">
                Akun Anda sudah terdaftar, namun belum dapat meminta resep AI. Lakukan
                pembayaran dan hubungi admin dengan email{' '}
                <span className="font-semibold">{accountMe.email}</span> untuk mengaktifkan
                paket akses 90 hari.
              </p>
            ) : status === 'expired' ? (
              <p className="text-xs sm:text-sm leading-relaxed">
                Masa aktif 90 hari Anda berakhir pada {formatDateId(customer?.expiryDate ?? null)}.
                Hubungi admin untuk perpanjangan paket 90 hari berikutnya.
              </p>
            ) : (
              <p className="text-xs sm:text-sm leading-relaxed">
                Akses akun ini sedang dinonaktifkan sementara oleh admin. Silakan hubungi dukungan untuk klarifikasi.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {accountMe.isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Buka Admin Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#24160E] bg-white hover:bg-[#F5F0EB] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Perbarui Status</span>
          </button>
        </div>
      </div>

      {!accountMe.emailVerified && (
        <div className="pt-2.5 border-t border-[#E4D9CE]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-[#734B2D]">
          <span>
            Email belum terverifikasi. Periksa kotak masuk Anda untuk mengaktifkan verifikasi email akun.
          </span>
          {verificationSent ? (
            <span className="font-semibold text-[#166534]">Email verifikasi dikirim.</span>
          ) : (
            <button
              type="button"
              onClick={handleResendVerification}
              className="font-semibold text-[#5C3A21] underline cursor-pointer"
            >
              Kirim Ulang Email Verifikasi
            </button>
          )}
        </div>
      )}
    </section>
  );
}
