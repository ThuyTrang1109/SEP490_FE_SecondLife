import { request, type PageResponse } from './apiClient';
import type { FundReconciliationStatus } from './fundSourceService';

export type LalamovePaymentModel = 'PREPAID_TOPUP' | 'PER_TRIP' | 'INVOICE' | 'OTHER';

export interface DailyRevenuePointResponse {
  date: string;
  orderCommission: number;
  inspectionRetainedFee: number;
  packageRevenue: number;
  creditPurchaseRevenue: number;
  totalRevenue: number;
  settledOrderCount: number;
}

export interface CategoryCommissionBreakdownResponse {
  categoryId?: string | null;
  categoryName?: string | null;
  settledOrderCount: number;
  totalGmv: number;
  totalCommission: number;
  averageCommissionRate: number;
}

export interface SellerCommissionBreakdownResponse {
  sellerId?: string | null;
  sellerName?: string | null;
  sellerEmail?: string | null;
  settledOrderCount: number;
  totalGmv: number;
  totalCommission: number;
  totalSellerPayout: number;
}

export interface RevenueCommissionSummaryResponse {
  totalOrderCommission: number;
  totalInspectionRetainedFee: number;
  totalPackageRevenue: number;
  totalCreditPurchaseRevenue: number;
  totalPlatformRevenue: number;
  totalSettledGmv: number;
  settledOrderCount: number;
  averageCommissionRate: number;
  dailyTrend: DailyRevenuePointResponse[];
  categoryBreakdown: CategoryCommissionBreakdownResponse[];
  topSellers: SellerCommissionBreakdownResponse[];
}

export interface OrderCommissionItemResponse {
  settlementId: string;
  orderId: string;
  postId?: string | null;
  postTitle?: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  buyerId?: string | null;
  buyerName?: string | null;
  sellerId?: string | null;
  sellerName?: string | null;
  orderFinalPrice: number;
  commissionBase: number;
  commissionRate: number;
  rawCommission: number;
  platformCommission: number;
  sellerPayout: number;
  shippingFee: number;
  ruleId?: string | null;
  ruleName?: string | null;
  ruleType?: string | null;
  currency: string;
  settledAt?: string | null;
}

export interface OtherRevenueItemResponse {
  id: string;
  revenueType: string;
  title: string;
  description?: string | null;
  userId?: string | null;
  userName?: string | null;
  amount: number;
  currency: string;
  status?: string | null;
  occurredAt?: string | null;
}

export interface LalamoveExpenseSummaryResponse {
  totalRecordedShippingExpense: number;
  totalActualLalamovePaid: number;
  totalAllocatedToShipments: number;
  totalUnpaidShippingExpense: number;
  unallocatedPrepaidAmount: number;
  pendingReconciliationCount: number;
  paymentModelNote?: string | null;
}

export interface ShipmentExpenseItemResponse {
  shipmentId: string;
  orderId?: string | null;
  inspectionOrderId?: string | null;
  provider?: string | null;
  leg?: string | null;
  status?: string | null;
  providerStatus?: string | null;
  orderCode?: string | null;
  clientOrderCode?: string | null;
  quotedFee: number;
  actualFee?: number | null;
  effectiveFee: number;
  allocatedPaidAmount: number;
  unpaidAmount: number;
  paymentState: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | string;
  linkedPaymentCodes: string[];
  deliveredAt?: string | null;
  createdAt?: string | null;
}

export interface LalamovePaymentAllocationResponse {
  id: string;
  lalamovePaymentId: string;
  shipmentId: string;
  orderId?: string | null;
  shipmentOrderCode?: string | null;
  shipmentClientOrderCode?: string | null;
  allocatedAmount: number;
  note?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
}

export interface LalamovePaymentResponse {
  id: string;
  paymentCode: string;
  paymentModel: LalamovePaymentModel;
  providerName?: string | null;
  providerAccountLabel?: string | null;
  sourceAccountId: string;
  sourceAccountCode?: string | null;
  sourceBankName?: string | null;
  sourceAccountNumberMasked?: string | null;
  sourceAccountHolder?: string | null;
  amount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  currency: string;
  externalBankReference?: string | null;
  invoiceNumber?: string | null;
  paymentDate?: string | null;
  evidenceUrl?: string | null;
  note?: string | null;
  fundSourceTransactionId?: string | null;
  status?: string | null;
  reconciliationStatus?: FundReconciliationStatus | null;
  recordedBy?: string | null;
  recordedByName?: string | null;
  createdAt?: string | null;
  allocations: LalamovePaymentAllocationResponse[];
}

export interface LalamoveAllocationItemRequest {
  shipmentId: string;
  allocatedAmount: number;
  note?: string;
}

export interface LalamovePaymentCreateRequest {
  paymentModel: LalamovePaymentModel;
  sourceAccountId: string;
  amount: number;
  paymentDate: string;
  providerAccountLabel?: string;
  externalBankReference?: string;
  invoiceNumber?: string;
  evidenceUrl?: string;
  note?: string;
  allocations?: LalamoveAllocationItemRequest[];
}

export interface LalamovePaymentAllocateRequest {
  allocations: LalamoveAllocationItemRequest[];
}

export interface OrderCommissionsQueryParams {
  from?: string;
  to?: string;
  categoryId?: string;
  sellerId?: string;
  ruleId?: string;
  q?: string;
  page?: number;
  size?: number;
  sort?: string;
}

export interface OtherRevenuesQueryParams {
  revenueType?: 'ALL' | 'PACKAGE' | 'CREDIT' | string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
  sort?: string;
}

export interface LalamoveShipmentsQueryParams {
  status?: string;
  leg?: string;
  paymentState?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
  sort?: string;
}

export interface LalamovePaymentsQueryParams {
  paymentModel?: LalamovePaymentModel | 'ALL';
  sourceAccountId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
  sort?: string;
}

export const LALAMOVE_PAYMENT_MODEL_LABELS: Record<LalamovePaymentModel, string> = {
  PREPAID_TOPUP: 'Nạp ví doanh nghiệp (Prepaid)',
  PER_TRIP: 'Thanh toán từng chuyến (Per Trip)',
  INVOICE: 'Thanh toán hóa đơn kỳ (Invoice)',
  OTHER: 'Khác',
};

function normalizePageResponse<T>(
  raw: any,
  defaultPage = 0,
  defaultSize = 20,
): PageResponse<T> {
  const data = raw?.data ?? raw;
  const items: T[] = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.content)
      ? data.content
      : [];
  return {
    items,
    page: data?.page ?? data?.number ?? defaultPage,
    size: data?.size ?? defaultSize,
    totalElements: data?.totalElements ?? items.length,
    totalPages: Math.max(1, data?.totalPages ?? 1),
    isLast: data?.isLast ?? data?.last ?? true,
  };
}

export const adminFinanceAnalyticsService = {
  async getRevenueCommissionSummary(
    from?: string,
    to?: string,
  ): Promise<RevenueCommissionSummaryResponse> {
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const res = await request<RevenueCommissionSummaryResponse>(
      `/v1/admin/finance/revenue-commission/summary${suffix}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as RevenueCommissionSummaryResponse;
  },

  async getOrderCommissions(
    params: OrderCommissionsQueryParams = {},
  ): Promise<PageResponse<OrderCommissionItemResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 20));
    if (params.sort) query.set('sort', params.sort);
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
    if (params.categoryId && params.categoryId !== 'ALL') {
      query.set('categoryId', params.categoryId);
    }
    if (params.sellerId) query.set('sellerId', params.sellerId);
    if (params.ruleId) query.set('ruleId', params.ruleId);
    if (params.q && params.q.trim()) query.set('q', params.q.trim());

    const res = await request<PageResponse<OrderCommissionItemResponse>>(
      `/v1/admin/finance/revenue-commission/orders?${query.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return normalizePageResponse<OrderCommissionItemResponse>(
      res,
      params.page ?? 0,
      params.size ?? 20,
    );
  },

  async getOtherRevenues(
    params: OtherRevenuesQueryParams = {},
  ): Promise<PageResponse<OtherRevenueItemResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 20));
    if (params.sort) query.set('sort', params.sort);
    if (params.revenueType && params.revenueType !== 'ALL') {
      query.set('revenueType', params.revenueType);
    }
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);

    const res = await request<PageResponse<OtherRevenueItemResponse>>(
      `/v1/admin/finance/revenue-commission/other-revenues?${query.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return normalizePageResponse<OtherRevenueItemResponse>(
      res,
      params.page ?? 0,
      params.size ?? 20,
    );
  },

  async getLalamoveSummary(
    from?: string,
    to?: string,
  ): Promise<LalamoveExpenseSummaryResponse> {
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const res = await request<LalamoveExpenseSummaryResponse>(
      `/v1/admin/finance/lalamove/summary${suffix}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as LalamoveExpenseSummaryResponse;
  },

  async getLalamoveShipments(
    params: LalamoveShipmentsQueryParams = {},
  ): Promise<PageResponse<ShipmentExpenseItemResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 20));
    if (params.sort) query.set('sort', params.sort);
    if (params.status && params.status !== 'ALL') query.set('status', params.status);
    if (params.leg && params.leg !== 'ALL') query.set('leg', params.leg);
    if (params.paymentState && params.paymentState !== 'ALL') {
      query.set('paymentState', params.paymentState);
    }
    if (params.q && params.q.trim()) query.set('q', params.q.trim());
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);

    const res = await request<PageResponse<ShipmentExpenseItemResponse>>(
      `/v1/admin/finance/lalamove/shipments?${query.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return normalizePageResponse<ShipmentExpenseItemResponse>(
      res,
      params.page ?? 0,
      params.size ?? 20,
    );
  },

  async getLalamovePayments(
    params: LalamovePaymentsQueryParams = {},
  ): Promise<PageResponse<LalamovePaymentResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 20));
    if (params.sort) query.set('sort', params.sort);
    if (params.paymentModel && params.paymentModel !== 'ALL') {
      query.set('paymentModel', params.paymentModel);
    }
    if (params.sourceAccountId && params.sourceAccountId !== 'ALL') {
      query.set('sourceAccountId', params.sourceAccountId);
    }
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);

    const res = await request<PageResponse<LalamovePaymentResponse>>(
      `/v1/admin/finance/lalamove/payments?${query.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return normalizePageResponse<LalamovePaymentResponse>(
      res,
      params.page ?? 0,
      params.size ?? 20,
    );
  },

  async recordLalamovePayment(
    body: LalamovePaymentCreateRequest,
  ): Promise<LalamovePaymentResponse> {
    const res = await request<LalamovePaymentResponse>('/v1/admin/finance/lalamove/payments', {
      method: 'POST',
      body: JSON.stringify(body),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as LalamovePaymentResponse;
  },

  async allocateLalamovePayment(
    paymentId: string,
    body: LalamovePaymentAllocateRequest,
  ): Promise<LalamovePaymentResponse> {
    const res = await request<LalamovePaymentResponse>(
      `/v1/admin/finance/lalamove/payments/${encodeURIComponent(paymentId)}/allocations`,
      {
        method: 'POST',
        body: JSON.stringify(body),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as LalamovePaymentResponse;
  },

  async cancelLalamovePayment(
    paymentId: string,
    reason?: string,
  ): Promise<LalamovePaymentResponse> {
    const trimmed = reason?.trim();
    const query = trimmed ? `?reason=${encodeURIComponent(trimmed)}` : '';
    const res = await request<LalamovePaymentResponse>(
      `/v1/admin/finance/lalamove/payments/${encodeURIComponent(paymentId)}/cancel${query}`,
      {
        method: 'POST',
        body: JSON.stringify(trimmed ? { reason: trimmed } : {}),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as LalamovePaymentResponse;
  },
};
