import { PageResponse, request } from './apiClient';

export type PolicyType =
  | 'TERMS_OF_SERVICE'
  | 'SELLER_TERMS'
  | 'BUYER_TERMS'
  | 'INSPECTOR_TERMS'
  | 'PRIVACY_POLICY';

export type PolicyAudience =
  | 'ALL_USERS'
  | 'BUYER'
  | 'SELLER'
  | 'INSPECTOR'
  | 'INSPECTION_CENTER'
  | 'STAFF';

export type PolicyVersionStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'SUPERSEDED'
  | 'ARCHIVED';

export type PolicyAcceptanceContext =
  | 'POLICY_UPDATE'
  | 'LOGIN'
  | 'REGISTER'
  | 'GOOGLE_LOGIN'
  | 'SELLER_ONBOARDING';

export interface PolicyVersionDto {
  id: string;
  policyType: PolicyType;
  audience?: PolicyAudience;
  language?: string;
  title: string;
  version: string;
  contentMarkdown: string;
  contentHash: string;
  changeSummary?: string | null;
  status: PolicyVersionStatus;
  mandatoryAcceptance?: boolean;
  requiresReacceptance: boolean;
  publishedAt: string | null;
  effectiveAt: string | null;
  scheduledAt?: string | null;
  archivedAt?: string | null;
  createdAt?: string | null;
  updatedAt: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  scheduledBy?: string | null;
  scheduledByName?: string | null;
  publishedBy?: string | null;
  publishedByName?: string | null;
  archivedBy?: string | null;
  archivedByName?: string | null;
  lockVersion?: number | null;
}

export interface PolicyVersionSummaryDto {
  id: string;
  policyType: PolicyType;
  audience?: PolicyAudience;
  language?: string;
  title: string;
  version: string;
  contentHash: string;
  changeSummary?: string | null;
  status: PolicyVersionStatus;
  mandatoryAcceptance?: boolean;
  requiresReacceptance: boolean;
  publishedAt: string | null;
  effectiveAt: string | null;
  scheduledAt?: string | null;
  archivedAt?: string | null;
  createdAt?: string | null;
  updatedAt: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  scheduledBy?: string | null;
  scheduledByName?: string | null;
  publishedBy?: string | null;
  publishedByName?: string | null;
  archivedBy?: string | null;
  archivedByName?: string | null;
  lockVersion?: number | null;
}

export interface PolicyAcceptanceStatusDto {
  policyType: PolicyType;
  audience?: PolicyAudience;
  language?: string;
  activePolicyVersionId: string;
  activeVersion: string;
  activeTitle: string;
  changeSummary?: string | null;
  publishedAt: string | null;
  effectiveAt: string | null;
  mandatoryAcceptance?: boolean;
  requiresReacceptance?: boolean;
  requiresAcceptance: boolean;
  acceptedCurrentVersion: boolean;
  acceptedAt: string | null;
  lastConfirmedAt: string | null;
  lastAcceptedVersion: string | null;
  lastAcceptedAt: string | null;
}

export interface PendingPoliciesDto {
  hasPendingMandatory: boolean;
  pendingCount: number;
  pendingPolicies: PolicyAcceptanceStatusDto[];
  allApplicablePolicies: PolicyAcceptanceStatusDto[];
}

export interface PolicyDiffLineDto {
  type: 'ADDED' | 'REMOVED' | 'UNCHANGED';
  fromLineNumber?: number | null;
  toLineNumber?: number | null;
  oldLineNumber?: number | null;
  newLineNumber?: number | null;
  content: string;
}

export interface PolicyVersionCompareDto {
  fromVersion: PolicyVersionSummaryDto;
  toVersion: PolicyVersionSummaryDto;
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
  metadataChanges?: Record<string, { from?: unknown; to?: unknown }> | string[];
  lines?: PolicyDiffLineDto[];
  diffLines?: PolicyDiffLineDto[];
}

export interface PolicyConsentRoleBreakdownDto {
  role?: string;
  totalUsers?: number;
  total?: number;
  eligible?: number;
  accepted: number;
  pending: number;
  reacceptanceRequired?: number;
}

export interface PolicyConsentStatsDto {
  policyVersionId: string;
  policyType: PolicyType;
  audience?: PolicyAudience;
  language?: string;
  version: string;
  title?: string;
  status?: PolicyVersionStatus;
  totalEligibleUsers: number;
  acceptedCount: number;
  pendingCount: number;
  reacceptanceRequiredCount: number;
  completionRatePercent: number;
  byRole?: Record<string, PolicyConsentRoleBreakdownDto | number> | PolicyConsentRoleBreakdownDto[];
  bySource?: Record<string, number>;
  byPlatform?: Record<string, number>;
}

export type PolicyUserAcceptanceStatus =
  | 'ACCEPTED'
  | 'PENDING'
  | 'REACCEPTANCE_REQUIRED';

export interface PolicyUserAcceptanceItemDto {
  userId: string;
  fullName?: string | null;
  displayName?: string | null;
  email?: string | null;
  roles: string[];
  policyVersionId?: string | null;
  version?: string | null;
  acceptedVersion?: string | null;
  status: PolicyUserAcceptanceStatus;
  acceptedAt?: string | null;
  lastConfirmedAt?: string | null;
  source?: string | null;
  platform?: string | null;
  context?: string | null;
  locale?: string | null;
}

export interface PolicyVersionAuditDto {
  id: string;
  policyVersionId?: string | null;
  policyType: PolicyType;
  audience?: PolicyAudience | null;
  language?: string | null;
  version: string;
  action: string;
  actorId?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  oldMetadata?: string | null;
  newMetadata?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface CreatePolicyDraftPayload {
  policyType: PolicyType;
  audience: PolicyAudience;
  language: string;
  title: string;
  version: string;
  contentMarkdown: string;
  changeSummary?: string | null;
  mandatoryAcceptance: boolean;
  requiresReacceptance: boolean;
  effectiveAt?: string | null;
  cloneFromVersionId?: string | null;
  reason?: string | null;
}

export interface UpdatePolicyDraftPayload {
  title: string;
  version: string;
  contentMarkdown: string;
  changeSummary?: string | null;
  audience?: PolicyAudience;
  language?: string;
  mandatoryAcceptance: boolean;
  requiresReacceptance: boolean;
  effectiveAt?: string | null;
  lockVersion?: number | null;
  reason?: string | null;
}

export interface PublishPolicyPayload {
  effectiveAt?: string | null;
  reason?: string | null;
}

export interface SchedulePolicyPayload {
  effectiveAt: string;
  reason?: string | null;
}

export interface AdminPolicyListParams {
  type?: PolicyType | '';
  audience?: PolicyAudience | '';
  language?: string;
  status?: PolicyVersionStatus | '';
  search?: string;
  page?: number;
  size?: number;
}

export interface AdminUserAcceptancesParams {
  status?: 'ALL' | PolicyUserAcceptanceStatus;
  role?: string;
  search?: string;
  page?: number;
  size?: number;
}

export interface AdminAuditListParams {
  versionId?: string;
  page?: number;
  size?: number;
}

export const POLICY_TYPE_LABELS: Record<PolicyType, string> = {
  TERMS_OF_SERVICE: 'Điều khoản sử dụng chung',
  SELLER_TERMS: 'Điều khoản Người bán',
  BUYER_TERMS: 'Điều khoản Người mua',
  INSPECTOR_TERMS: 'Điều khoản Kiểm định viên',
  PRIVACY_POLICY: 'Chính sách bảo mật',
};

export const POLICY_AUDIENCE_LABELS: Record<PolicyAudience, string> = {
  ALL_USERS: 'Tất cả người dùng',
  BUYER: 'Người mua (BUYER)',
  SELLER: 'Người bán (SELLER)',
  INSPECTOR: 'Kiểm định viên (INSPECTOR)',
  INSPECTION_CENTER: 'Trung tâm kiểm định',
  STAFF: 'Nhân viên vận hành (STAFF)',
};

export const POLICY_STATUS_LABELS: Record<PolicyVersionStatus, string> = {
  DRAFT: 'Bản nháp',
  SCHEDULED: 'Đã lên lịch',
  ACTIVE: 'Đang hiệu lực',
  SUPERSEDED: 'Đã thay thế',
  ARCHIVED: 'Đã lưu trữ',
};

/**
 * Checks whether the current user holds ADMIN role and ADMIN_CONFIG_MANAGE permission.
 * Never grants access to STAFF or non-admin roles.
 */
export function canManagePolicies(user: any): boolean {
  if (!user) return false;
  const primaryRole = String(user.role || '').trim().toUpperCase().replace(/^ROLE_/, '');
  const rolesList: string[] = Array.isArray(user.roles)
    ? user.roles.map((r: any) => String(r || '').trim().toUpperCase().replace(/^ROLE_/, ''))
    : [];
  const isAdmin = primaryRole === 'ADMIN' || rolesList.includes('ADMIN');
  if (!isAdmin) return false;

  const authorities: string[] = Array.isArray(user.authorities)
    ? user.authorities.map((a: any) => (typeof a === 'string' ? a : a?.authority || ''))
    : Array.isArray(user.permissions)
      ? user.permissions
      : [];

  if (authorities.length === 0) return true;
  return authorities.includes('ADMIN_CONFIG_MANAGE');
}

function buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

function normalizePageResponse<T>(raw: any, fallbackPage = 0, fallbackSize = 20): PageResponse<T> {
  if (!raw) {
    return {
      items: [],
      page: fallbackPage,
      size: fallbackSize,
      totalElements: 0,
      totalPages: 0,
      isLast: true,
    };
  }
  if (Array.isArray(raw)) {
    return {
      items: raw as T[],
      page: 0,
      size: raw.length,
      totalElements: raw.length,
      totalPages: raw.length > 0 ? 1 : 0,
      isLast: true,
    };
  }
  const items: T[] = Array.isArray(raw.items)
    ? raw.items
    : Array.isArray(raw.content)
      ? raw.content
      : [];
  const page = typeof raw.page === 'number' ? raw.page : typeof raw.number === 'number' ? raw.number : fallbackPage;
  const size = typeof raw.size === 'number' ? raw.size : fallbackSize;
  const totalElements = typeof raw.totalElements === 'number' ? raw.totalElements : items.length;
  const totalPages =
    typeof raw.totalPages === 'number'
      ? raw.totalPages
      : size > 0
        ? Math.ceil(totalElements / size)
        : 1;
  const isLast =
    typeof raw.isLast === 'boolean'
      ? raw.isLast
      : typeof raw.last === 'boolean'
        ? raw.last
        : page + 1 >= Math.max(totalPages, 1);
  return {
    items,
    page,
    size,
    totalElements,
    totalPages,
    isLast,
  };
}

interface PolicyCacheEntry {
  data: PolicyVersionDto;
  cachedAtMs: number;
}

const currentPolicyCache = new Map<string, PolicyCacheEntry>();
const CACHE_TTL_MS = 60_000;

export const policyService = {
  async getCurrentPolicy(
    forceRefresh = false,
    type: PolicyType = 'TERMS_OF_SERVICE',
    audience?: PolicyAudience,
    language = 'vi'
  ): Promise<PolicyVersionDto> {
    const cacheKey = `${type}|${audience || ''}|${language || 'vi'}`;
    const existing = currentPolicyCache.get(cacheKey);
    if (!forceRefresh && existing && Date.now() - existing.cachedAtMs < CACHE_TTL_MS) {
      return existing.data;
    }
    const query = buildQuery({ type, audience, language });
    const res = await request<PolicyVersionDto>(`/v1/policies/current${query}`, {
      method: 'GET',
      requiresAuth: false,
    });
    currentPolicyCache.set(cacheKey, { data: res.data, cachedAtMs: Date.now() });
    return res.data;
  },

  clearCache(): void {
    currentPolicyCache.clear();
  },

  async getPolicyVersion(versionId: string): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(`/v1/policies/versions/${encodeURIComponent(versionId)}`, {
      method: 'GET',
      requiresAuth: false,
    });
    return res.data;
  },

  async listPublishedVersions(
    type: PolicyType = 'TERMS_OF_SERVICE',
    audience?: PolicyAudience,
    language = 'vi'
  ): Promise<PolicyVersionSummaryDto[]> {
    const query = buildQuery({ type, audience, language });
    const res = await request<PolicyVersionSummaryDto[]>(`/v1/policies/versions${query}`, {
      method: 'GET',
      requiresAuth: false,
    });
    return res.data || [];
  },

  async getApplicablePolicies(): Promise<PolicyVersionSummaryDto[]> {
    const res = await request<PolicyVersionSummaryDto[]>('/v1/policies/applicable', {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data || [];
  },

  async getAcceptanceStatus(
    type: PolicyType = 'TERMS_OF_SERVICE',
    audience?: PolicyAudience,
    language = 'vi'
  ): Promise<PolicyAcceptanceStatusDto> {
    const query = buildQuery({ type, audience, language });
    const res = await request<PolicyAcceptanceStatusDto>(`/v1/policies/acceptance/status${query}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },

  async getPendingPolicies(): Promise<PendingPoliciesDto> {
    const res = await request<PendingPoliciesDto>('/v1/policies/acceptance/pending', {
      method: 'GET',
      requiresAuth: true,
    });
    const data = res.data;
    const pendingPolicies = Array.isArray(data?.pendingPolicies) ? data.pendingPolicies : [];
    const allApplicablePolicies = Array.isArray(data?.allApplicablePolicies)
      ? data.allApplicablePolicies
      : pendingPolicies;
    const pendingCount = typeof data?.pendingCount === 'number' ? data.pendingCount : pendingPolicies.length;
    return {
      hasPendingMandatory: Boolean(data?.hasPendingMandatory ?? pendingCount > 0),
      pendingCount,
      pendingPolicies,
      allApplicablePolicies,
    };
  },

  async acceptPolicy(
    policyVersionId: string,
    context: PolicyAcceptanceContext = 'POLICY_UPDATE',
    options?: {
      locale?: string;
      source?: 'WEB' | 'MOBILE_ANDROID' | 'MOBILE_IOS';
    }
  ): Promise<PolicyAcceptanceStatusDto> {
    const res = await request<PolicyAcceptanceStatusDto>('/v1/policies/acceptance', {
      method: 'POST',
      body: JSON.stringify({
        policyVersionId,
        accepted: true,
        source: options?.source || 'WEB',
        context,
        ...(options?.locale ? { locale: options.locale } : {}),
      }),
      requiresAuth: true,
    });
    return res.data;
  },

  // =========================================================================
  // SYSTEM ADMIN MANAGEMENT APIs (/v1/admin/policies/...)
  // =========================================================================

  async listAdminVersions(
    params: AdminPolicyListParams = {}
  ): Promise<PageResponse<PolicyVersionSummaryDto>> {
    const query = buildQuery({
      type: params.type || undefined,
      audience: params.audience || undefined,
      language: params.language || undefined,
      status: params.status || undefined,
      search: params.search?.trim() || undefined,
      page: params.page ?? 0,
      size: params.size ?? 20,
    });
    const res = await request<any>(`/v1/admin/policies/versions${query}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return normalizePageResponse<PolicyVersionSummaryDto>(res.data, params.page ?? 0, params.size ?? 20);
  },

  async getAdminVersion(id: string): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(`/v1/admin/policies/versions/${encodeURIComponent(id)}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },

  async createDraft(payload: CreatePolicyDraftPayload): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>('/v1/admin/policies/versions/drafts', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return res.data;
  },

  async updateDraft(id: string, payload: UpdatePolicyDraftPayload): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(`/v1/admin/policies/versions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return res.data;
  },

  async deleteDraft(id: string): Promise<void> {
    await request<void>(`/v1/admin/policies/versions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      requiresAuth: true,
    });
  },

  async publishVersion(id: string, payload?: PublishPolicyPayload): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/publish`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
        requiresAuth: true,
      }
    );
    this.clearCache();
    return res.data;
  },

  async scheduleVersion(id: string, payload: SchedulePolicyPayload): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/schedule`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        requiresAuth: true,
      }
    );
    return res.data;
  },

  async cancelSchedule(id: string, reason?: string): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/cancel-schedule`,
      {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
        requiresAuth: true,
      }
    );
    return res.data;
  },

  async archiveVersion(id: string, reason?: string): Promise<PolicyVersionDto> {
    const res = await request<PolicyVersionDto>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
        requiresAuth: true,
      }
    );
    this.clearCache();
    return res.data;
  },

  async compareVersions(fromVersionId: string, toVersionId: string): Promise<PolicyVersionCompareDto> {
    const query = buildQuery({ fromVersionId, toVersionId });
    const res = await request<PolicyVersionCompareDto>(`/v1/admin/policies/versions/compare${query}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return res.data;
  },

  async getConsentStats(id: string): Promise<PolicyConsentStatsDto> {
    const res = await request<any>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/consent-stats`,
      {
        method: 'GET',
        requiresAuth: true,
      }
    );
    const raw = res.data || {};
    return {
      ...raw,
      totalEligibleUsers: Number(raw.totalEligibleUsers ?? raw.eligibleUserCount ?? 0),
      acceptedCount: Number(raw.acceptedCount ?? 0),
      pendingCount: Number(raw.pendingCount ?? 0),
      reacceptanceRequiredCount: Number(
        raw.reacceptanceRequiredCount ?? raw.reacceptanceNeededCount ?? 0
      ),
      completionRatePercent: Number(
        raw.completionRatePercent ?? raw.completionPercentage ?? 0
      ),
      byRole: raw.byRole ?? raw.acceptedByRole ?? {},
      bySource: raw.bySource ?? raw.acceptedBySource ?? {},
    };
  },

  async getUserAcceptances(
    id: string,
    params: AdminUserAcceptancesParams = {}
  ): Promise<PageResponse<PolicyUserAcceptanceItemDto>> {
    const query = buildQuery({
      status: params.status && params.status !== 'ALL' ? params.status : undefined,
      role: params.role && params.role !== 'ALL' ? params.role : undefined,
      search: params.search?.trim() || undefined,
      page: params.page ?? 0,
      size: params.size ?? 20,
    });
    const res = await request<any>(
      `/v1/admin/policies/versions/${encodeURIComponent(id)}/acceptances${query}`,
      {
        method: 'GET',
        requiresAuth: true,
      }
    );
    const page = normalizePageResponse<any>(res.data, params.page ?? 0, params.size ?? 20);
    return {
      ...page,
      items: page.items.map((item: any) => ({
        ...item,
        status: (item.status ?? item.acceptanceStatus ?? 'PENDING') as PolicyUserAcceptanceStatus,
        acceptedVersion: item.acceptedVersion ?? item.lastAcceptedVersion ?? null,
        roles: Array.isArray(item.roles) ? item.roles : [],
      })),
    };
  },

  async listAudits(
    params: AdminAuditListParams = {}
  ): Promise<PageResponse<PolicyVersionAuditDto>> {
    const query = buildQuery({
      page: params.page ?? 0,
      size: params.size ?? 20,
    });
    const endpoint = params.versionId
      ? `/v1/admin/policies/versions/${encodeURIComponent(params.versionId)}/audits${query}`
      : `/v1/admin/policies/audits${query}`;
    const res = await request<any>(endpoint, {
      method: 'GET',
      requiresAuth: true,
    });
    return normalizePageResponse<PolicyVersionAuditDto>(res.data, params.page ?? 0, params.size ?? 20);
  },
};
