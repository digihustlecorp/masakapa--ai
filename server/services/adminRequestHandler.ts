import {
  adminListCustomers,
  adminManageCustomer,
  AuthAccessError,
  verifyCallerToken,
} from './firebaseServer.ts';
import type { AdminManagePayload } from '../types.ts';

export async function handleAdminListCustomersRequest(
  authorizationHeader?: string,
  searchEmail?: string
) {
  try {
    const caller = await verifyCallerToken(authorizationHeader);
    const customers = await adminListCustomers(caller, searchEmail);

    return {
      statusCode: 200,
      body: {
        customers,
        serverTime: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message, code: error.code },
      };
    }
    console.error('[admin/customers GET] Unexpected error:', error);
    return {
      statusCode: 500,
      body: { error: 'Gagal mengambil daftar pelanggan dari server.' },
    };
  }
}

export async function handleAdminManageCustomerRequest(
  rawBody: unknown,
  authorizationHeader?: string
) {
  try {
    const caller = await verifyCallerToken(authorizationHeader);
    const body = rawBody as Partial<AdminManagePayload> | undefined;

    if (!body || typeof body !== 'object') {
      return {
        statusCode: 400,
        body: { error: 'Permintaan admin tidak valid.' },
      };
    }

    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const action = body.action;

    if (
      !uid ||
      (action !== 'activate_90_days' &&
        action !== 'suspend' &&
        action !== 'reactivate' &&
        action !== 'update_quota')
    ) {
      return {
        statusCode: 400,
        body: { error: 'Parameter uid atau action admin tidak valid.' },
      };
    }

    const updated = await adminManageCustomer(
      caller,
      uid,
      action,
      body.aiQuotaLimit
    );

    return {
      statusCode: 200,
      body: {
        customer: updated,
        serverTime: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message, code: error.code },
      };
    }
    console.error('[admin/customers POST] Unexpected error:', error);
    return {
      statusCode: 500,
      body: { error: 'Gagal memperbarui data pelanggan di server.' },
    };
  }
}
