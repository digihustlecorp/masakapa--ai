import {
  adminListCustomers,
  adminManageCustomer,
  AuthAccessError,
  verifyCallerToken,
} from './firebaseServer.ts';
import type { AdminManagePayload } from '../types.ts';

function buildAuthAccessErrorResponse(err: AuthAccessError) {
  if (err.statusCode === 401) {
    return {
      statusCode: 401,
      body: {
        error: err.code || 'UNAUTHENTICATED',
        code: err.code || 'UNAUTHENTICATED',
        message: err.message,
      },
    };
  }

  return {
    statusCode: err.statusCode,
    body: {
      error: err.message,
      code: err.code,
      message: err.message,
    },
  };
}

export async function handleAdminListCustomersRequest(
  authorizationHeader?: string,
  searchEmail?: string,
  cookieHeader?: string
) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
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
      return buildAuthAccessErrorResponse(error);
    }
    const errName = error instanceof Error ? error.name : 'UnexpectedError';
    console.error(`[admin/customers GET] Unexpected error (${errName}).`);
    return {
      statusCode: 500,
      body: { error: 'Gagal mengambil daftar pelanggan dari server.' },
    };
  }
}

export async function handleAdminManageCustomerRequest(
  rawBody: unknown,
  authorizationHeader?: string,
  cookieHeader?: string
) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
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
      return buildAuthAccessErrorResponse(error);
    }
    const errName = error instanceof Error ? error.name : 'UnexpectedError';
    console.error(`[admin/customers POST] Unexpected error (${errName}).`);
    return {
      statusCode: 500,
      body: { error: 'Gagal memperbarui data pelanggan di server.' },
    };
  }
}
