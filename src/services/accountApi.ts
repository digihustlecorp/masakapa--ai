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
    const errMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Gagal memuat status akun (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as AccountMeResponse;
}
