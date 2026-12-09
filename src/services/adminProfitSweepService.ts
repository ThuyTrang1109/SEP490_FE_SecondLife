import { request, type PageResponse } from './apiClient';

export interface ProfitSweepSummaryResponse {
  grossPlatformRevenue: number;
  totalUnfundedExpense: number;
  estimatedNetProfit: number;
  totalProfitSwept: number;
  availableSweepableProfit: number;
  recordedSweepCount: number;
}

export interface ProfitSweepResponse {
  id: string;
  sweepCode: string;
  fromSourceAccountId: string;
  fromSourceAccountCode?: string | null;
  fromSourceBankName?: string | null;
  fromSourceAccountNumberMasked?: string | null;
  toSourceAccountId: string;
  toSourceAccountCode?: string | null;
  toSourceBankName?: string | null;
  toSourceAccountNumberMasked?: string | null;
  amount: number;
  currency: string;
  bankTransactionRef: string;
  evidenceUrl?: string | null;
  note?: string | null;
  status: 'RECORDED' | 'CANCELLED' | string;
  outflowTransactionId?: string | null;
  inflowTransactionId?: string | null;
  sweptAt: string;
  createdBy?: string | null;
  createdByName?: string | null;
  cancelledBy?: string | null;
  cancelledByName?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
}

export interface ProfitSweepCreateRequest {
  fromSourceAccountId: string;
  toSourceAccountId: string;
  amount: number;
  bankTransactionRef: string;
  evidenceUrl?: string;
  note?: string;
  sweptAt?: string;
}

export interface ProfitSweepCancelRequest {
  reason: string;
}

export const adminProfitSweepService = {
  async getSummary(): Promise<ProfitSweepSummaryResponse> {
    const res = await request<ProfitSweepSummaryResponse>('/v1/admin/profit-sweeps/summary', {
      method: 'GET',
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as ProfitSweepSummaryResponse;
  },

  async getSweeps(page = 0, size = 15): Promise<PageResponse<ProfitSweepResponse>> {
    const res = await request<PageResponse<ProfitSweepResponse>>(
      `/v1/admin/profit-sweeps?page=${page}&size=${size}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    const data = ((res as any)?.data ?? res) as any;
    const items = Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.content)
        ? data.content
        : [];
    const resolvedPage = Number(data?.page ?? data?.number ?? page);
    const resolvedTotalPages = Math.max(1, Number(data?.totalPages ?? 1));
    return {
      items,
      page: resolvedPage,
      size: Number(data?.size ?? size),
      totalElements: Number(data?.totalElements ?? items.length),
      totalPages: resolvedTotalPages,
      isLast: Boolean(data?.isLast ?? data?.last ?? resolvedPage >= resolvedTotalPages - 1),
    };
  },

  async createSweep(payload: ProfitSweepCreateRequest): Promise<ProfitSweepResponse> {
    const res = await request<ProfitSweepResponse>('/v1/admin/profit-sweeps', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as ProfitSweepResponse;
  },

  async cancelSweep(id: string, payload: ProfitSweepCancelRequest): Promise<ProfitSweepResponse> {
    const res = await request<ProfitSweepResponse>(
      `/v1/admin/profit-sweeps/${encodeURIComponent(id)}/cancel`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as ProfitSweepResponse;
  },
};
