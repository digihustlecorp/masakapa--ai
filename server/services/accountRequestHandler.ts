import {
  AuthAccessError,
  getOrCreatePendingCustomerForCaller,
  isServerAdmin,
  verifyCallerToken,
} from './firebaseServer.ts';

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

export async function handleGetAccountMeRequest(
  authorizationHeader?: string,
  cookieHeader?: string
) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
    const customer = await getOrCreatePendingCustomerForCaller(caller);
    const isAdmin = isServerAdmin(caller);

    return {
      statusCode: 200,
      body: {
        uid: caller.uid,
        email: caller.email,
        emailVerified: caller.emailVerified,
        isAdmin,
        customer,
        serverTime: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return buildAuthAccessErrorResponse(error);
    }
    const errName = error instanceof Error ? error.name : 'UnexpectedError';
    console.error(`[account/me] Unexpected error (${errName}).`);
    return {
      statusCode: 500,
      body: {
        error: 'Gagal memuat status akun dari server.',
        code: 'ACCOUNT_STATUS_ERROR',
      },
    };
  }
}
