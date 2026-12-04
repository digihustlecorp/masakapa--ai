export type CustomerAccessStatus = 'pending' | 'active' | 'expired' | 'suspended';

export interface CustomerRecord {
  uid: string;
  nama: string;
  email: string;
  status: CustomerAccessStatus;
  effectiveStatus: CustomerAccessStatus;
  activationDate: string | null;
  expiryDate: string | null;
  aiQuotaLimit: number;
  aiUsageCount: number;
  remainingDays: number | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AccountMeResponse {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  customer: CustomerRecord | null;
  serverTime: string;
}

export type AdminActionType =
  | 'activate_90_days'
  | 'suspend'
  | 'reactivate'
  | 'update_quota';

export interface AdminManagePayload {
  uid: string;
  action: AdminActionType;
  aiQuotaLimit?: number;
}
