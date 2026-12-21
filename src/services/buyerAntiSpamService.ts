import { request } from './apiClient';

export type BuyerRiskLevel = 'NORMAL' | 'WATCH' | 'HIGH_RISK';

export type BuyerAbuseEventType =
  | 'BANK_TRANSFER_EXPIRED'
  | 'INSPECTION_FEE_EXPIRED'
  | 'INSPECTION_FINAL_PAYMENT_EXPIRED'
  | 'NEGOTIATION_ACCEPTED_EXPIRED'
  | 'RATE_LIMIT_HIT'
  | 'COOLDOWN_TRIGGERED'
  | 'COOLDOWN_CLEARED_BY_ADMIN'
  | 'ORDER_COMPLETED_REWARD';

export interface BuyerAntiSpamPolicyResponse {
  id: string;
  policyKey: string;
  maxPendingBankTransferOrders: number;
  maxUnpaidInspectionRequests: number;
  maxUnpaidAcceptedNegotiations: number;
  rateLimitMaxActions: number;
  rateLimitWindowMinutes: number;
  cooldownViolationThreshold: number;
  cooldownWindowHours: number;
  cooldownDurationHours: number;
  updatedBy?: string | null;
  updatedAt: string;
}

export interface UpdateBuyerAntiSpamPolicyRequest {
  maxPendingBankTransferOrders: number;
  maxUnpaidInspectionRequests: number;
  maxUnpaidAcceptedNegotiations: number;
  rateLimitMaxActions: number;
  rateLimitWindowMinutes: number;
  cooldownViolationThreshold: number;
  cooldownWindowHours: number;
  cooldownDurationHours: number;
}

export interface BuyerTrustStatusResponse {
  trustScore: number;
  riskLevel: BuyerRiskLevel;
  fraudFlagged: boolean;
  cooldownActive: boolean;
  cooldownUntil?: string | null;
  cooldownReason?: string | null;
  walletPurchaseAllowed: boolean;
  activePendingBankTransferOrders: number;
  maxPendingBankTransferOrders: number;
  activeUnpaidInspectionRequests: number;
  maxUnpaidInspectionRequests: number;
  activeUnpaidAcceptedNegotiations: number;
  maxUnpaidAcceptedNegotiations: number;
  recentViolationsInWindow: number;
  cooldownViolationThreshold: number;
}

export interface AdminBuyerTrustSummaryResponse {
  userId: string;
  email: string;
  fullName?: string | null;
  trustScore: number;
  riskLevel: BuyerRiskLevel;
  fraudFlagged: boolean;
  cooldownActive: boolean;
  cooldownUntil?: string | null;
  cooldownReason?: string | null;
  consecutiveViolations: number;
  totalPaymentExpirations: number;
  totalCompletedOrders: number;
  lastViolationAt?: string | null;
  updatedAt: string;
}

export interface BuyerAbuseEventResponse {
  id: string;
  userId: string;
  eventType: BuyerAbuseEventType;
  referenceType?: string | null;
  referenceId?: string | null;
  scoreDelta: number;
  note?: string | null;
  actorId?: string | null;
  createdAt: string;
}

export interface PageResult<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  pageNumber?: number;
  pageSize?: number;
  number?: number;
  size?: number;
}

export function getBuyerRiskLevelLabel(level?: string | null): string {
  switch ((level || '').toUpperCase()) {
    case 'HIGH_RISK':
      return 'Rủi ro cao';
    case 'WATCH':
      return 'Cần theo dõi';
    case 'NORMAL':
      return 'Bình thường';
    default:
      return 'Đang cập nhật';
  }
}

export function getBuyerAbuseEventLabel(type?: string | null): string {
  switch ((type || '').toUpperCase()) {
    case 'BANK_TRANSFER_EXPIRED':
      return 'Quá hạn thanh toán VietQR';
    case 'INSPECTION_FEE_EXPIRED':
      return 'Quá hạn đóng phí kiểm định';
    case 'INSPECTION_FINAL_PAYMENT_EXPIRED':
      return 'Quá hạn thanh toán sau kiểm định';
    case 'NEGOTIATION_ACCEPTED_EXPIRED':
      return 'Quá hạn thanh toán chốt giá';
    case 'RATE_LIMIT_HIT':
      return 'Vượt tần suất thao tác';
    case 'COOLDOWN_TRIGGERED':
      return 'Kích hoạt hạn chế tạm thời';
    case 'COOLDOWN_CLEARED_BY_ADMIN':
      return 'Quản trị viên gỡ hạn chế';
    case 'ORDER_COMPLETED_REWARD':
      return 'Cộng điểm hoàn tất đơn hàng';
    default:
      return 'Ghi nhận hệ thống';
  }
}

export type BuyerTrustStatusDto = BuyerTrustStatusResponse;

export const buyerAntiSpamService = {
  async getMyTrustStatus(): Promise<BuyerTrustStatusResponse> {
    const res = await request<BuyerTrustStatusResponse>('/v1/buyer/trust-status', {
      method: 'GET',
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as BuyerTrustStatusResponse;
  },

  async getAdminPolicy(): Promise<BuyerAntiSpamPolicyResponse> {
    const res = await request<BuyerAntiSpamPolicyResponse>('/v1/admin/anti-spam/policy', {
      method: 'GET',
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as BuyerAntiSpamPolicyResponse;
  },

  async updateAdminPolicy(payload: UpdateBuyerAntiSpamPolicyRequest): Promise<BuyerAntiSpamPolicyResponse> {
    const res = await request<BuyerAntiSpamPolicyResponse>('/v1/admin/anti-spam/policy', {
      method: 'PUT',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as BuyerAntiSpamPolicyResponse;
  },

  async listAdminBuyerTrust(params: {
    riskLevel?: BuyerRiskLevel | '';
    flaggedOnly?: boolean;
    cooldownOnly?: boolean;
    q?: string;
    page?: number;
    size?: number;
  }): Promise<PageResult<AdminBuyerTrustSummaryResponse>> {
    const sp = new URLSearchParams();
    if (params.riskLevel) sp.set('riskLevel', params.riskLevel);
    if (params.flaggedOnly) sp.set('flaggedOnly', 'true');
    if (params.cooldownOnly) sp.set('cooldownOnly', 'true');
    if (params.q && params.q.trim()) sp.set('q', params.q.trim());
    sp.set('page', String(params.page ?? 0));
    sp.set('size', String(params.size ?? 10));
    const res = await request<PageResult<AdminBuyerTrustSummaryResponse>>(
      `/v1/admin/anti-spam/buyer-trust?${sp.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      }
    );
    return ((res as any)?.data ?? res) as PageResult<AdminBuyerTrustSummaryResponse>;
  },

  async getAdminBuyerEvents(userId: string, page = 0, size = 15): Promise<PageResult<BuyerAbuseEventResponse>> {
    const res = await request<PageResult<BuyerAbuseEventResponse>>(
      `/v1/admin/anti-spam/buyer-trust/${encodeURIComponent(userId)}/events?page=${page}&size=${size}`,
      {
        method: 'GET',
        requiresAuth: true,
      }
    );
    return ((res as any)?.data ?? res) as PageResult<BuyerAbuseEventResponse>;
  },

  async clearBuyerCooldown(userId: string, reason: string): Promise<AdminBuyerTrustSummaryResponse> {
    const res = await request<AdminBuyerTrustSummaryResponse>(
      `/v1/admin/anti-spam/buyer-trust/${encodeURIComponent(userId)}/clear-cooldown`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
        requiresAuth: true,
      }
    );
    return ((res as any)?.data ?? res) as AdminBuyerTrustSummaryResponse;
  },
};
