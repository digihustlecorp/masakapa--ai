import type { AdminManagePayload, CustomerRecord } from '../types/account';

export async function fetchAdminCustomers(
  idToken: string,
  searchEmail?: string
): Promise<{ customers: CustomerRecord[]; serverTime: string }> {
  const queryParam = searchEmail?.trim()
    ? `?q=${encodeURIComponent(searchEmail.trim())}`
    : '';

  const res = await fetch(`/api/admin/customers${queryParam}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });

  const rawText = await res.text();
  let data: unknown = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Server mengembalikan respons non-JSON (HTTP ${res.status}).`);
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Gagal mengambil data pelanggan (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as { customers: CustomerRecord[]; serverTime: string };
}

export async function manageAdminCustomer(
  idToken: string,
  payload: AdminManagePayload
): Promise<{ customer: CustomerRecord; serverTime: string }> {
  const res = await fetch('/api/admin/customers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const rawText = await res.text();
  let data: unknown = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Server mengembalikan respons non-JSON (HTTP ${res.status}).`);
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Gagal memperbarui status pelanggan (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as { customer: CustomerRecord; serverTime: string };
}
