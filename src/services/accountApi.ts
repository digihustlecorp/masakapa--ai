import type { AccountMeResponse } from '../types/account';

export async function fetchAccountMe(idToken: string): Promise<AccountMeResponse> {
  const res = await fetch('/api/account/me', {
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
    const errObj =
      typeof data === 'object' && data !== null
        ? (data as { message?: unknown; error?: unknown })
        : null;
    const errMsg =
      errObj && typeof errObj.message === 'string' && errObj.message
        ? errObj.message
        : errObj && typeof errObj.error === 'string' && errObj.error
          ? errObj.error
          : `Gagal memuat status akun (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as AccountMeResponse;
}
