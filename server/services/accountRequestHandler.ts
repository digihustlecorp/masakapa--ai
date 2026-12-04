import {
  AuthAccessError,
  getCustomerRecordForCaller,
  isServerAdmin,
  verifyCallerToken,
} from './firebaseServer.ts';

export async function handleGetAccountMeRequest(authorizationHeader?: string) {
  try {
    const caller = await verifyCallerToken(authorizationHeader);
    const customer = await getCustomerRecordForCaller(caller);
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
      return {
        statusCode: error.statusCode,
        body: { error: error.message, code: error.code },
      };
    }
    console.error('[account/me] Unexpected error:', error);
    return {
      statusCode: 500,
      body: { error: 'Gagal memuat status akun dari server.' },
    };
  }
}
