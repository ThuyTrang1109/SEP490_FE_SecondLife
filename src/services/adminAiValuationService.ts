import { request } from './apiClient';

export type ValuationPricingRegime =
  | 'STANDARD_DEPRECIATION'
  | 'MARKET_INDEXED'
  | 'APPRECIATING_OR_COLLECTIBLE';

export type ValuationConfidenceLevel =
  | 'HIGH'
  | 'MEDIUM'
  | 'LOW'
  | 'INSUFFICIENT_DATA';

export interface ValuationEvidenceItemDto {
  sourceTier: string;
  title: string;
  priceMin?: number | null;
  priceMax?: number | null;
  referencePrice?: number | null;
  sourceName: string;
  sourceUrl?: string | null;
  recordedAt?: string | null;
  similarityScore?: number | null;
}

export interface AiValuationPolicyDto {
  id: string;
  policyKey: string;
  minComparableSamples: number;
  comparableLookbackDays: number;
  googleSearchGroundingEnabled: boolean;
  googleSearchCacheTtlHours: number;
  googleSearchDailyLimit: number;
  googleSearchUsedToday: number;
  googleSearchTimeoutMs: number;
  abstainWhenInsufficientEvidence: boolean;
  maxGuardrailDeviationPercent: number;
  defaultAnnualDepreciationRate: number;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface UpdateAiValuationPolicyPayload {
  minComparableSamples: number;
  comparableLookbackDays: number;
  googleSearchGroundingEnabled: boolean;
  googleSearchCacheTtlHours: number;
  googleSearchDailyLimit: number;
  googleSearchTimeoutMs: number;
  abstainWhenInsufficientEvidence: boolean;
  maxGuardrailDeviationPercent: number;
  defaultAnnualDepreciationRate: number;
}

export interface ValuationMarketReferenceDto {
  id: string;
  categoryId?: string | null;
  categoryName?: string | null;
  itemId?: string | null;
  itemName?: string | null;
  brand?: string | null;
  modelKeyword: string;
  searchKeywords?: string | null;
  newRetailPrice?: number | null;
  usedPriceMin: number;
  usedPriceMax: number;
  pricingRegime: ValuationPricingRegime;
  sourceName: string;
  sourceUrl?: string | null;
  referenceDate: string;
  notes?: string | null;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface UpsertValuationMarketReferencePayload {
  categoryId?: string | null;
  itemId?: string | null;
  brand?: string | null;
  modelKeyword: string;
  searchKeywords?: string | null;
  newRetailPrice?: number | null;
  usedPriceMin: number;
  usedPriceMax: number;
  pricingRegime: ValuationPricingRegime;
  sourceName: string;
  sourceUrl?: string | null;
  referenceDate?: string | null;
  notes?: string | null;
  active?: boolean;
}

export interface AdminValuationAuditLogDto {
  estimateId: string;
  listingId: string;
  listingTitle?: string | null;
  itemName?: string | null;
  brand?: string | null;
  fairPriceMin?: number | null;
  fairPriceMax?: number | null;
  suggestedPrice?: number | null;
  modelVersion?: string | null;
  confidenceLevel?: ValuationConfidenceLevel | string | null;
  confidenceScore?: number | null;
  pricingRegime?: ValuationPricingRegime | string | null;
  abstained: boolean;
  guardrailApplied: boolean;
  guardrailNote?: string | null;
  evidenceSummary?: string | null;
  comparableCount: number;
  benchmarkCount: number;
  webSourceCount: number;
  evidences: ValuationEvidenceItemDto[];
  createdAt?: string | null;
}

export interface PageResult<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export function getPricingRegimeLabel(regime?: string | null): string {
  switch ((regime || '').toUpperCase()) {
    case 'MARKET_INDEXED':
      return 'Theo giá thị trường';
    case 'APPRECIATING_OR_COLLECTIBLE':
      return 'Hàng sưu tầm / Có thể tăng giá';
    default:
      return 'Khấu hao chuẩn';
  }
}

export function getConfidenceLevelLabel(level?: string | null): string {
  switch ((level || '').toUpperCase()) {
    case 'HIGH':
      return 'Cao';
    case 'MEDIUM':
      return 'Trung bình';
    case 'LOW':
      return 'Thấp';
    case 'INSUFFICIENT_DATA':
      return 'Chưa đủ dữ liệu';
    default:
      return 'Tham khảo';
  }
}

export function getEvidenceTierLabel(tier?: string | null): string {
  switch ((tier || '').toUpperCase()) {
    case 'INTERNAL_COMPARABLE':
      return 'Giao dịch nội sàn';
    case 'ADMIN_BENCHMARK':
      return 'Chuẩn giá RAG hệ thống';
    case 'WEB_GROUNDING':
      return 'Nguồn thị trường web';
    default:
      return 'Nguồn tham chiếu';
  }
}

export const adminAiValuationService = {
  async getPolicy(): Promise<AiValuationPolicyDto> {
    const res = await request<AiValuationPolicyDto>('/v1/admin/ai-valuation/policy', {
      method: 'GET',
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as AiValuationPolicyDto;
  },

  async updatePolicy(payload: UpdateAiValuationPolicyPayload): Promise<AiValuationPolicyDto> {
    const res = await request<AiValuationPolicyDto>('/v1/admin/ai-valuation/policy', {
      method: 'PUT',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as AiValuationPolicyDto;
  },

  async listReferences(params: {
    categoryId?: string;
    itemId?: string;
    regime?: ValuationPricingRegime | '';
    activeOnly?: boolean;
    q?: string;
    page?: number;
    size?: number;
  }): Promise<PageResult<ValuationMarketReferenceDto>> {
    const sp = new URLSearchParams();
    if (params.categoryId) sp.set('categoryId', params.categoryId);
    if (params.itemId) sp.set('itemId', params.itemId);
    if (params.regime) sp.set('regime', params.regime);
    if (params.activeOnly) sp.set('activeOnly', 'true');
    if (params.q && params.q.trim()) sp.set('q', params.q.trim());
    sp.set('page', String(params.page ?? 0));
    sp.set('size', String(params.size ?? 20));
    const res = await request<PageResult<ValuationMarketReferenceDto>>(
      `/v1/admin/ai-valuation/references?${sp.toString()}`,
      { method: 'GET', requiresAuth: true }
    );
    return ((res as any)?.data ?? res) as PageResult<ValuationMarketReferenceDto>;
  },

  async createReference(payload: UpsertValuationMarketReferencePayload): Promise<ValuationMarketReferenceDto> {
    const res = await request<ValuationMarketReferenceDto>('/v1/admin/ai-valuation/references', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as ValuationMarketReferenceDto;
  },

  async updateReference(
    id: string,
    payload: UpsertValuationMarketReferencePayload
  ): Promise<ValuationMarketReferenceDto> {
    const res = await request<ValuationMarketReferenceDto>(
      `/v1/admin/ai-valuation/references/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload), requiresAuth: true }
    );
    return ((res as any)?.data ?? res) as ValuationMarketReferenceDto;
  },

  async deleteReference(id: string): Promise<void> {
    await request<void>(`/v1/admin/ai-valuation/references/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      requiresAuth: true,
    });
  },

  async bulkImportReferences(
    references: UpsertValuationMarketReferencePayload[]
  ): Promise<ValuationMarketReferenceDto[]> {
    const res = await request<ValuationMarketReferenceDto[]>('/v1/admin/ai-valuation/references/import', {
      method: 'POST',
      body: JSON.stringify({ references }),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as ValuationMarketReferenceDto[];
  },

  async listAuditLogs(page = 0, size = 15): Promise<PageResult<AdminValuationAuditLogDto>> {
    const res = await request<PageResult<AdminValuationAuditLogDto>>(
      `/v1/admin/ai-valuation/audit-logs?page=${page}&size=${size}`,
      { method: 'GET', requiresAuth: true }
    );
    return ((res as any)?.data ?? res) as PageResult<AdminValuationAuditLogDto>;
  },

  async promoteAuditLogToReference(estimateId: string): Promise<ValuationMarketReferenceDto> {
    const res = await request<ValuationMarketReferenceDto>(
      `/v1/admin/ai-valuation/audit-logs/${encodeURIComponent(estimateId)}/promote-reference`,
      { method: 'POST', requiresAuth: true }
    );
    return ((res as any)?.data ?? res) as ValuationMarketReferenceDto;
  },
};
