import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CalendarCheck,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import { fetchAdminCustomers, manageAdminCustomer } from '../services/adminApi';
import type {
  AdminActionType,
  CustomerAccessStatus,
  CustomerRecord,
} from '../types/account';

interface AdminDashboardProps {
  onBackToGenerator: () => void;
  onCustomerUpdated?: () => void;
}

type StatusFilter = 'all' | CustomerAccessStatus;

function formatDateTimeId(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function statusDisplayLabel(status: CustomerAccessStatus): string {
  switch (status) {
    case 'active':
      return 'Aktif';
    case 'pending':
      return 'Pending';
    case 'expired':
      return 'Kedaluwarsa';
    case 'suspended':
      return 'Ditangguhkan';
  }
}

function statusTextClass(status: CustomerAccessStatus): string {
  switch (status) {
    case 'active':
      return 'text-[#166534]';
    case 'pending':
      return 'text-[#92400E]';
    case 'expired':
      return 'text-[#9A3412]';
    case 'suspended':
      return 'text-[#991B1B]';
  }
}

export function AdminDashboard({
  onBackToGenerator,
  onCustomerUpdated,
}: AdminDashboardProps) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [searchEmail, setSearchEmail] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadCustomers = useCallback(async (queryText?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sesi admin tidak ditemukan.');
      const token = await user.getIdToken();
      const data = await fetchAdminCustomers(token, queryText);
      setCustomers(data.customers);
      const initialQuotas: Record<string, string> = {};
      for (const c of data.customers) {
        initialQuotas[c.uid] = String(c.aiQuotaLimit);
      }
      setQuotaDrafts(initialQuotas);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal memuat daftar pelanggan.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const handleAction = async (
    uid: string,
    action: AdminActionType,
    aiQuotaLimit?: number
  ) => {
    setBusyUid(uid);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sesi admin tidak ditemukan.');
      const token = await user.getIdToken();
      const res = await manageAdminCustomer(token, {
        uid,
        action,
        aiQuotaLimit,
      });

      setCustomers((prev) =>
        prev.map((c) => (c.uid === uid ? res.customer : c))
      );
      setQuotaDrafts((prev) => ({
        ...prev,
        [uid]: String(res.customer.aiQuotaLimit),
      }));

      const actionDesc =
        action === 'activate_90_days'
          ? `Akses 90 hari diaktifkan untuk ${res.customer.email}.`
          : action === 'suspend'
            ? `Akun ${res.customer.email} berhasil ditangguhkan.`
            : action === 'reactivate'
              ? `Akun ${res.customer.email} berhasil diaktifkan kembali.`
              : `Kuota AI untuk ${res.customer.email} diperbarui menjadi ${res.customer.aiQuotaLimit}.`;
      setSuccessMessage(actionDesc);
      onCustomerUpdated?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal memperbarui akun pelanggan.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = searchEmail.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesQuery =
        !q ||
        c.email.toLowerCase().includes(q) ||
        c.nama.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' || c.effectiveStatus === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [customers, searchEmail, statusFilter]);

  const metrics = useMemo(() => {
    let active = 0;
    let pending = 0;
    let inactive = 0;
    for (const c of customers) {
      if (c.effectiveStatus === 'active') active++;
      else if (c.effectiveStatus === 'pending') pending++;
      else inactive++;
    }
    return {
      total: customers.length,
      active,
      pending,
      inactive,
    };
  }, [customers]);

  return (
    <section aria-label="Dashboard Admin Pelanggan" className="space-y-6">
      {/* Header Card */}
      <div className="bg-white border border-[#E4D9CE] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5C3A21]">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Panel Administrasi Terverifikasi Server</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#24160E]">
            Manajemen Pelanggan & Aktivasi 90 Hari
          </h2>
          <p className="text-sm text-[#734B2D]">
            Verifikasi pembayaran pelanggan, aktifkan akses 90 hari, atur kuota AI, atau tangguhkan akun.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadCustomers(searchEmail)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#24160E] bg-white hover:bg-[#F5F0EB] border border-[#DECBB8] rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={onBackToGenerator}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Aplikasi</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-[#734B2D]">Total Pelanggan</p>
          <p className="text-2xl font-bold font-mono text-[#24160E] tabular-nums">
            {metrics.total}
          </p>
        </div>
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-[#734B2D]">Aktif (90 Hari)</p>
          <p className="text-2xl font-bold font-mono text-[#166534] tabular-nums">
            {metrics.active}
          </p>
        </div>
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-[#734B2D]">Menunggu Aktivasi</p>
          <p className="text-2xl font-bold font-mono text-[#92400E] tabular-nums">
            {metrics.pending}
          </p>
        </div>
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-[#734B2D]">Expired / Ditangguhkan</p>
          <p className="text-2xl font-bold font-mono text-[#991B1B] tabular-nums">
            {metrics.inactive}
          </p>
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[#8B6142] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchEmail}
            onChange={(e) => setSearchEmail(e.target.value)}
            placeholder="Cari berdasarkan email atau nama..."
            aria-label="Cari pelanggan berdasarkan email"
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F0EB] rounded-lg border border-[#E4D9CE]">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'pending', label: 'Pending' },
              { id: 'active', label: 'Aktif' },
              { id: 'expired', label: 'Expired' },
              { id: 'suspended', label: 'Ditangguhkan' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-[#24160E] border border-[#DECBB8]'
                  : 'text-[#734B2D] hover:text-[#24160E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customers Table / Responsive List */}
      <div className="bg-white border border-[#E4D9CE] rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2.5 text-sm text-[#734B2D]">
            <Loader2 className="w-5 h-5 animate-spin text-[#5C3A21]" aria-hidden="true" />
            <span>Memuat daftar pelanggan...</span>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[#24160E]">
              Tidak ada pelanggan yang sesuai dengan pencarian.
            </p>
            <p className="text-xs text-[#734B2D]">
              Pelanggan baru akan otomatis muncul di sini setelah mendaftar akun.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4D9CE] bg-[#FCFAF8] text-xs font-semibold text-[#734B2D]">
                  <th className="py-3.5 px-4">Pelanggan</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Tanggal Aktivasi</th>
                  <th className="py-3.5 px-4">Tanggal Kedaluwarsa</th>
                  <th className="py-3.5 px-4">Kuota AI</th>
                  <th className="py-3.5 px-4 text-right">Aksi Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3ECE5] text-sm">
                {filteredCustomers.map((customer) => {
                  const isBusy = busyUid === customer.uid;
                  const draftQuota = quotaDrafts[customer.uid] ?? String(customer.aiQuotaLimit);
                  return (
                    <tr key={customer.uid} className="hover:bg-[#FCFAF8] transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-[#24160E]">{customer.nama}</p>
                        <p className="text-xs text-[#734B2D]">{customer.email}</p>
                        <p className="text-[11px] font-mono text-[#A98467] mt-0.5">
                          UID: {customer.uid}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span
                          className={`text-xs font-bold ${statusTextClass(
                            customer.effectiveStatus
                          )}`}
                        >
                          {statusDisplayLabel(customer.effectiveStatus)}
                        </span>
                        {customer.effectiveStatus === 'active' &&
                          customer.remainingDays !== null && (
                            <p className="text-xs text-[#734B2D] tabular-nums mt-0.5">
                              Sisa {customer.remainingDays} hari
                            </p>
                          )}
                      </td>

                      <td className="py-3.5 px-4 align-top text-xs text-[#4D3120] tabular-nums whitespace-nowrap">
                        {formatDateTimeId(customer.activationDate)}
                      </td>

                      <td className="py-3.5 px-4 align-top text-xs text-[#4D3120] tabular-nums whitespace-nowrap">
                        {formatDateTimeId(customer.expiryDate)}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono text-[#734B2D] tabular-nums whitespace-nowrap">
                            {customer.aiUsageCount} /
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            value={draftQuota}
                            onChange={(e) =>
                              setQuotaDrafts((prev) => ({
                                ...prev,
                                [customer.uid]: e.target.value,
                              }))
                            }
                            aria-label={`Batas kuota AI untuk ${customer.email}`}
                            className="w-18 px-2 py-1 text-xs font-mono bg-[#FCFAF8] border border-[#CBBBA9] rounded text-[#24160E] tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAction(
                                customer.uid,
                                'update_quota',
                                Number(draftQuota)
                              )
                            }
                            className="px-2 py-1 text-xs font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            Simpan
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAction(customer.uid, 'activate_90_days')
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <CalendarCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {customer.effectiveStatus === 'active'
                                ? 'Perpanjang 90 Hari'
                                : 'Aktifkan 90 Hari'}
                            </span>
                          </button>

                          {customer.effectiveStatus === 'suspended' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleAction(customer.uid, 'reactivate')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#166534] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Aktifkan Kembali</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleAction(customer.uid, 'suspend')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Tangguhkan</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
