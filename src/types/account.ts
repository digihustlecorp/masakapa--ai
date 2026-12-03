/**
 * Extensible account, membership, and billing domain contracts.
 * Prepared for future integration with Firebase Authentication,
 * Cloud Firestore, and payment gateway subscriptions.
 */

export type MembershipTier = 'free' | 'pro';

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  membershipTier: MembershipTier;
  subscriptionStatus?: SubscriptionStatus;
  createdAt: string;
}

export interface AuthSessionProvider {
  getCurrentUser(): Promise<UserProfile | null>;
  onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void;
}

export interface MembershipQuota {
  tier: MembershipTier;
  dailyRecipeLimit: number | null;
  cloudFavoritesLimit: number | null;
  pdfExportEnabled: boolean;
}

export const DEFAULT_FREE_QUOTA: MembershipQuota = {
  tier: 'free',
  dailyRecipeLimit: null,
  cloudFavoritesLimit: null,
  pdfExportEnabled: true,
};
