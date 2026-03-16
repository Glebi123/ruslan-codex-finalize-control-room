export type TenantSummary = {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  cityId: string | null;
  description: string | null;
  rating: number;
  isApproved: boolean;
  isOnTestPeriod: boolean;
  testPeriodEndAt: string | null;
  lastSeenAt: string | null;
  isActive: boolean;
};

export type CreateTenantRequest = {
  fullName: string;
  phone: string;
  email?: string;
  cityId?: string;
  description?: string;
  isApproved?: boolean;
  isOnTestPeriod?: boolean;
  testPeriodEndAt?: string;
};

export type UpdateTenantRequest = Partial<CreateTenantRequest> & {
  isActive?: boolean;
};
