import { request, type PageResponse } from './apiClient';

export type FundSourceAccountType = 'RECEIVING' | 'PAYOUT' | 'PAYMENT' | 'OPERATING';
export type FundSourcePurpose = 'INFLOW_ONLY' | 'OUTFLOW_ONLY' | 'BOTH' | 'OPERATING_RESERVE';
export type FundSourceAccountStatus = 'ACTIVE' | 'INACTIVE';
export type FundFlowDirection = 'INFLOW' | 'OUTFLOW';
export type FundSourceTransactionType =
  | 'USER_WITHDRAWAL'
  | 'USER_DEPOSIT'
  | 'ORDER_BANK_PAYMENT'
  | 'LALAMOVE_PAYMENT'
  | 'LALAMOVE_TOPUP'
  | 'PROFIT_SWEEP_OUT'
  | 'PROFIT_SWEEP_IN'
  | 'OTHER_ADJUSTMENT';

export type FinancialTraceLayer =
  | 'ACTUAL_BANK_INFLOW'
  | 'ACTUAL_BANK_OUTFLOW'
  | 'INTERNAL_WALLET_MOVEMENT'
  | 'INTERNAL_SYSTEM_LEDGER'
  | 'REVENUE_RECOGNITION'
  | 'BUSINESS_EVENT';
export type FundTransferStatus = 'RECORDED' | 'FAILED' | 'REVERSED';
export type FundTransactionStatus = 'RECORDED' | 'CANCELLED' | 'ADJUSTED';
export type FundReconciliationStatus =
  | 'NOT_RECORDED'
  | 'PENDING_RECONCILIATION'
  | 'RECONCILED'
  | 'MISMATCH'
  | 'UNDER_REVIEW'
  | 'REVERSED';

export interface PlatformFundSourceAccountRequest {
  internalCode: string;
  bankCode: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  accountType: FundSourceAccountType;
  purpose: FundSourcePurpose;
  allowStaffWithdrawal: boolean;
  note?: string;
  reason?: string;
}

export interface FundSourceStatusUpdateRequest {
  status: FundSourceAccountStatus;
  reason?: string;
}

export interface FundReconciliationUpdateRequest {
  reconciliationStatus: FundReconciliationStatus;
  reason?: string;
  note?: string;
  externalBankReference?: string;
}

export interface FundSourceAssignAccountRequest {
  sourceAccountId: string;
  reason: string;
  externalBankReference?: string;
}

export interface PlatformFundSourceAccountResponse {
  id: string;
  internalCode: string;
  bankCode: string;
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  accountNumber?: string | null;
  accountType: FundSourceAccountType;
  purpose: FundSourcePurpose;
  allowStaffWithdrawal: boolean;
  status: FundSourceAccountStatus;
  note?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  totalInflow: number;
  totalOutflow: number;
  netRecordedFlow: number;
  transactionCount: number;
  pendingReconciliationCount: number;
  mismatchCount: number;
}

export interface PlatformFundSourceAccountAuditResponse {
  id: string;
  sourceAccountId: string;
  action: string;
  oldStatus?: FundSourceAccountStatus | null;
  newStatus?: FundSourceAccountStatus | null;
  changeSummary?: string | null;
  reason?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  createdAt: string;
}

export interface StaffFundSourceOptionResponse {
  id: string;
  internalCode: string;
  bankCode: string;
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  accountType: FundSourceAccountType;
  purpose: FundSourcePurpose;
  totalInflow?: number;
  totalOutflow?: number;
  netRecordedFlow?: number;
}

export interface FundSourceTransactionHistoryResponse {
  id: string;
  fundTransactionId: string;
  oldReconciliationStatus?: FundReconciliationStatus | null;
  newReconciliationStatus: FundReconciliationStatus;
  action: string;
  reason?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  createdAt: string;
}

export interface FundSourceTransactionResponse {
  id: string;
  transactionCode: string;
  direction: FundFlowDirection;
  transactionType: FundSourceTransactionType;
  referenceType?: string | null;
  referenceId?: string | null;
  referenceCode?: string | null;
  withdrawalId?: string | null;
  walletTransactionId?: string | null;
  sourceAccountId?: string | null;
  sourceAccountCode?: string | null;
  sourceBankName?: string | null;
  sourceAccountNumberMasked?: string | null;
  sourceAccountHolder?: string | null;
  destinationBankCode?: string | null;
  destinationBankName?: string | null;
  destinationAccountNumberMasked?: string | null;
  destinationAccountNumber?: string | null;
  destinationAccountHolder?: string | null;
  amount: number;
  currency: string;
  externalBankReference?: string | null;
  transferDescription?: string | null;
  relatedUserId?: string | null;
  relatedUserName?: string | null;
  relatedUserRole?: string | null;
  acceptedByStaffId?: string | null;
  acceptedByStaffName?: string | null;
  evidenceUploadedByStaffId?: string | null;
  evidenceUploadedByStaffName?: string | null;
  confirmedByStaffId?: string | null;
  confirmedByStaffName?: string | null;
  evidenceUrl?: string | null;
  transferStatus: FundTransferStatus;
  transactionStatus: FundTransactionStatus;
  reconciliationStatus: FundReconciliationStatus;
  reconciledBy?: string | null;
  reconciledByName?: string | null;
  reconciledAt?: string | null;
  reconciliationNote?: string | null;
  transferredAt?: string | null;
  createdAt: string;
  history?: FundSourceTransactionHistoryResponse[];
  occurredAt?: string | null;
  sepayTransactionId?: number | null;
  depositRequestId?: string | null;
  orderId?: string | null;
  shipmentId?: string | null;
  lalamovePaymentId?: string | null;
}

export interface FinancialTraceEventResponse {
  sequence: number;
  timestamp?: string | null;
  layer: FinancialTraceLayer;
  eventType: string;
  title: string;
  description?: string | null;
  amount?: number | null;
  currency?: string | null;
  direction?: string | null;
  sourceAccountLabel?: string | null;
  destinationAccountLabel?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  referenceCode?: string | null;
  externalBankReference?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  status?: string | null;
  evidenceUrl?: string | null;
}

export interface TransactionFlowTraceResponse {
  traceScope: string;
  rootTransactionId?: string | null;
  rootTransactionCode?: string | null;
  orderId?: string | null;
  withdrawalId?: string | null;
  depositRequestId?: string | null;
  shipmentId?: string | null;
  lalamovePaymentId?: string | null;
  totalActualBankInflow: number;
  totalActualBankOutflow: number;
  platformRevenueRecognized: number;
  provenanceNotice?: string | null;
  events: FinancialTraceEventResponse[];
}

export interface FundFlowSummaryResponse {
  actualBankInflow: number;
  sepayDepositInflow: number;
  userDepositInflow?: number;
  orderBankPaymentInflow?: number;
  totalSellerReturnShippingDebt?: number;
  totalUnfundedExpense?: number;
  actualBankOutflow: number;
  withdrawalOutflowTotal: number;
  pendingWithdrawalLiability: number;
  userWalletAvailableTotal: number;
  userWalletReservedTotal: number;
  systemWalletHeldBalance: number;
  systemWalletShippingBalance: number;
  systemWalletRevenueBalance: number;
  pendingReconciliationCount: number;
  notRecordedSourceCount: number;
  reconciledCount: number;
  mismatchCount: number;
  underReviewCount: number;
  reversedCount: number;
  totalRecordedOutflowTransactions: number;
  realTimeBankBalanceSupported: boolean;
  netBankFlow: number;
  withdrawalOutflow: number;
  lalamoveOutflow: number;
}

export interface FundFlowSummaryParams {
  from?: string;
  to?: string;
}

export interface FundFlowTransactionsQueryParams {
  q?: string;
  direction?: FundFlowDirection | 'ALL';
  transactionType?: FundSourceTransactionType | 'ALL';
  sourceAccountId?: string;
  staffId?: string;
  relatedRole?: string;
  reconciliationStatus?: FundReconciliationStatus | 'ALL';
  orderId?: string;
  shipmentId?: string;
  withdrawalId?: string;
  bankName?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
  sort?: string;
}

export const FUND_SOURCE_ACCOUNT_TYPE_LABELS: Record<FundSourceAccountType, string> = {
  RECEIVING: 'Tài khoản thu (SePay / Nạp)',
  PAYOUT: 'Tài khoản chi trả rút tiền',
  PAYMENT: 'Tài khoản thanh toán',
  OPERATING: 'Tài khoản vận hành',
};

export const FUND_SOURCE_PURPOSE_LABELS: Record<FundSourcePurpose, string> = {
  INFLOW_ONLY: 'Chỉ nhận tiền vào',
  OUTFLOW_ONLY: 'Chỉ chi tiền ra',
  BOTH: 'Thu & Chi',
  OPERATING_RESERVE: 'Dự phòng vận hành',
};

export const FUND_SOURCE_TRANSACTION_TYPE_LABELS: Record<FundSourceTransactionType, string> = {
  USER_WITHDRAWAL: 'Chi rút tiền ví',
  USER_DEPOSIT: 'Nạp tiền ví (SePay)',
  ORDER_BANK_PAYMENT: 'Thanh toán đơn qua NH',
  LALAMOVE_PAYMENT: 'Thanh toán cước vận chuyển',
  LALAMOVE_TOPUP: 'Nạp ví doanh nghiệp vận chuyển',
  PROFIT_SWEEP_OUT: 'Kết chuyển lợi nhuận (Xuất nguồn)',
  PROFIT_SWEEP_IN: 'Kết chuyển lợi nhuận (Nhận TK vận hành)',
  OTHER_ADJUSTMENT: 'Điều chỉnh khác',
};

export const FUND_RECONCILIATION_META: Record<
  FundReconciliationStatus,
  { label: string; badgeClass: string; pillClass: string }
> = {
  PENDING_RECONCILIATION: {
    label: 'Chờ đối soát',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    pillClass: 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/70',
  },
  NOT_RECORDED: {
    label: 'Chưa ghi nhận nguồn',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    pillClass: 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100/70',
  },
  RECONCILED: {
    label: 'Đã đối soát',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    pillClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/70',
  },
  MISMATCH: {
    label: 'Có chênh lệch',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    pillClass: 'border-rose-200 bg-rose-50/70 text-rose-900 hover:bg-rose-100/70',
  },
  UNDER_REVIEW: {
    label: 'Đang kiểm tra',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    pillClass: 'border-purple-200 bg-purple-50/70 text-purple-900 hover:bg-purple-100/70',
  },
  REVERSED: {
    label: 'Đã hoàn đảo',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    pillClass: 'border-slate-300 bg-slate-100/70 text-slate-800 hover:bg-slate-200/70',
  },
};

export function getReconciliationMeta(status?: string | null) {
  const key = (status || '').toUpperCase() as FundReconciliationStatus;
  return (
    FUND_RECONCILIATION_META[key] || {
      label: status || 'Chưa xác định',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      pillClass: 'border-slate-200 bg-slate-50 text-slate-700',
    }
  );
}

export const fundSourceService = {
  async getAdminFundSources(): Promise<PlatformFundSourceAccountResponse[]> {
    const res = await request<PlatformFundSourceAccountResponse[]>('/v1/admin/fund-sources', {
      method: 'GET',
      requiresAuth: true,
    });
    const data = (res as any)?.data ?? res;
    return Array.isArray(data) ? data : [];
  },

  async getAdminFundSource(id: string): Promise<PlatformFundSourceAccountResponse> {
    const res = await request<PlatformFundSourceAccountResponse>(
      `/v1/admin/fund-sources/${encodeURIComponent(id)}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as PlatformFundSourceAccountResponse;
  },

  async createFundSource(
    payload: PlatformFundSourceAccountRequest,
  ): Promise<PlatformFundSourceAccountResponse> {
    const res = await request<PlatformFundSourceAccountResponse>('/v1/admin/fund-sources', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as PlatformFundSourceAccountResponse;
  },

  async updateFundSource(
    id: string,
    payload: PlatformFundSourceAccountRequest,
  ): Promise<PlatformFundSourceAccountResponse> {
    const res = await request<PlatformFundSourceAccountResponse>(
      `/v1/admin/fund-sources/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as PlatformFundSourceAccountResponse;
  },

  async updateFundSourceStatus(
    id: string,
    payload: FundSourceStatusUpdateRequest,
  ): Promise<PlatformFundSourceAccountResponse> {
    const res = await request<PlatformFundSourceAccountResponse>(
      `/v1/admin/fund-sources/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as PlatformFundSourceAccountResponse;
  },

  async getFundSourceAudits(id: string): Promise<PlatformFundSourceAccountAuditResponse[]> {
    const res = await request<PlatformFundSourceAccountAuditResponse[]>(
      `/v1/admin/fund-sources/${encodeURIComponent(id)}/audits`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    const data = (res as any)?.data ?? res;
    return Array.isArray(data) ? data : [];
  },

  async getFundFlowSummary(params?: FundFlowSummaryParams): Promise<FundFlowSummaryResponse> {
    const query = new URLSearchParams();
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const res = await request<FundFlowSummaryResponse>(`/v1/admin/fund-flows/summary${suffix}`, {
      method: 'GET',
      requiresAuth: true,
    });
    return ((res as any)?.data ?? res) as FundFlowSummaryResponse;
  },

  async getFundFlowTransactions(
    params: FundFlowTransactionsQueryParams = {},
  ): Promise<PageResponse<FundSourceTransactionResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 20));
    if (params.sort) query.set('sort', params.sort);
    if (params.q && params.q.trim()) query.set('q', params.q.trim());
    if (params.direction && params.direction !== 'ALL') query.set('direction', params.direction);
    if (params.transactionType && params.transactionType !== 'ALL') {
      query.set('transactionType', params.transactionType);
    }
    if (params.sourceAccountId && params.sourceAccountId !== 'ALL') {
      query.set('sourceAccountId', params.sourceAccountId);
    }
    if (params.staffId) query.set('staffId', params.staffId);
    if (params.relatedRole && params.relatedRole !== 'ALL') {
      query.set('relatedRole', params.relatedRole);
    }
    if (params.reconciliationStatus && params.reconciliationStatus !== 'ALL') {
      query.set('reconciliationStatus', params.reconciliationStatus);
    }
    if (params.orderId && params.orderId.trim()) {
      query.set('orderId', params.orderId.trim());
    }
    if (params.shipmentId && params.shipmentId.trim()) {
      query.set('shipmentId', params.shipmentId.trim());
    }
    if (params.withdrawalId && params.withdrawalId.trim()) {
      query.set('withdrawalId', params.withdrawalId.trim());
    }
    if (params.bankName && params.bankName.trim()) {
      query.set('bankName', params.bankName.trim());
    }
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);

    const res = await request<PageResponse<FundSourceTransactionResponse>>(
      `/v1/admin/fund-flows/transactions?${query.toString()}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    const data = (res as any)?.data ?? res;
    const items = Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.content)
        ? data.content
        : [];
    return {
      items,
      page: data?.page ?? data?.number ?? params.page ?? 0,
      size: data?.size ?? params.size ?? 20,
      totalElements: data?.totalElements ?? items.length,
      totalPages: data?.totalPages ?? 1,
      isLast: data?.isLast ?? data?.last ?? true,
    };
  },

  async getFundFlowTransactionDetail(id: string): Promise<FundSourceTransactionResponse> {
    const res = await request<FundSourceTransactionResponse>(
      `/v1/admin/fund-flows/transactions/${encodeURIComponent(id)}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as FundSourceTransactionResponse;
  },

  async getTransactionTrace(id: string): Promise<TransactionFlowTraceResponse> {
    const res = await request<TransactionFlowTraceResponse>(
      `/v1/admin/fund-flows/transactions/${encodeURIComponent(id)}/trace`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as TransactionFlowTraceResponse;
  },

  async getOrderFinancialTrace(orderId: string): Promise<TransactionFlowTraceResponse> {
    const res = await request<TransactionFlowTraceResponse>(
      `/v1/admin/fund-flows/orders/${encodeURIComponent(orderId)}/trace`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as TransactionFlowTraceResponse;
  },

  async getFundFlowTransactionByWithdrawalId(
    withdrawalId: string,
  ): Promise<FundSourceTransactionResponse> {
    const res = await request<FundSourceTransactionResponse>(
      `/v1/admin/fund-flows/transactions/by-withdrawal/${encodeURIComponent(withdrawalId)}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as FundSourceTransactionResponse;
  },

  async updateReconciliationStatus(
    id: string,
    payload: FundReconciliationUpdateRequest,
  ): Promise<FundSourceTransactionResponse> {
    const res = await request<FundSourceTransactionResponse>(
      `/v1/admin/fund-flows/transactions/${encodeURIComponent(id)}/reconciliation`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as FundSourceTransactionResponse;
  },

  async assignSourceAccount(
    id: string,
    payload: FundSourceAssignAccountRequest,
  ): Promise<FundSourceTransactionResponse> {
    const res = await request<FundSourceTransactionResponse>(
      `/v1/admin/fund-flows/transactions/${encodeURIComponent(id)}/source-account`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        requiresAuth: true,
      },
    );
    return ((res as any)?.data ?? res) as FundSourceTransactionResponse;
  },

  async getActiveStaffWithdrawalSources(): Promise<StaffFundSourceOptionResponse[]> {
    const res = await request<StaffFundSourceOptionResponse[]>('/v1/staff/fund-sources/active', {
      method: 'GET',
      requiresAuth: true,
    });
    const data = (res as any)?.data ?? res;
    return Array.isArray(data) ? data : [];
  },
};

const TRACE_EVENT_CODE_VI: Record<string, string> = {
  PAYMENT: 'Thanh toán đơn hàng',
  REFUND: 'Hoàn tiền',
  DEPOSIT: 'Nạp tiền ví',
  EARNING: 'Nhận tiền bán hàng',
  WITHDRAW: 'Rút tiền ví',
  WITHDRAWAL: 'Rút tiền ví',
  PAYMENT_HOLD: 'Nhận ký quỹ đơn hàng',
  SETTLEMENT: 'Giải ngân quyết toán',
  RETURN_SHIPPING_FEE: 'Thu cước trả hàng',
  INSPECTION_HOLD: 'Thu phí kiểm định',
  INSPECTION_SETTLEMENT: 'Quyết toán kiểm định',
  INSPECTION_REFUND: 'Hoàn phí kiểm định',
  INSPECTION_RETURN_SHIPPING: 'Cước trả hàng kiểm định',
  PACKAGE_REVENUE: 'Doanh thu bán gói',
  CREDIT_PURCHASE_REVENUE: 'Doanh thu bán lượt lẻ (AI / đăng bài / định giá)',
  SHIPPING_REIMBURSE: 'Hoàn cước vận chuyển',
  USER_DEPOSIT: 'Nạp tiền ví (SePay)',
  ORDER_BANK_PAYMENT: 'Thanh toán đơn VietQR',
  USER_WITHDRAWAL: 'Chi rút tiền thủ công',
  LALAMOVE_PAYMENT: 'Thanh toán cước vận chuyển',
  LALAMOVE_TOPUP: 'Nạp ví doanh nghiệp vận chuyển',
  PROFIT_SWEEP_OUT: 'Kết chuyển lợi nhuận (Xuất nguồn)',
  PROFIT_SWEEP_IN: 'Kết chuyển lợi nhuận (Nhận TK vận hành)',
  OTHER_ADJUSTMENT: 'Điều chỉnh khác',
};

const TRACE_STATUS_VI: Record<string, string> = {
  POSTED: 'Đã ghi sổ',
  RECORDED: 'Đã ghi nhận',
  COMPLETED: 'Hoàn tất',
  DELIVERED: 'Đã giao hàng',
  SETTLED: 'Đã quyết toán',
  CAPTURED: 'Đã chốt',
  ALLOCATED: 'Đã phân bổ',
  RECONCILED: 'Đã đối soát',
  PENDING_RECONCILIATION: 'Chờ đối soát',
  NOT_RECORDED: 'Chưa ghi nhận nguồn',
  UNDER_REVIEW: 'Đang kiểm tra',
  MISMATCH: 'Có chênh lệch',
  REVERSED: 'Đã hoàn đảo',
  CANCELLED: 'Đã hủy',
  CANCELED: 'Đã hủy',
  FAILED: 'Thất bại',
  PENDING: 'Đang chờ',
  PENDING_PAYMENT: 'Chờ thanh toán',
  PROCESSING: 'Đang xử lý',
  CONFIRMED: 'Đã xác nhận',
  SHIPPED: 'Đang giao hàng',
  PICKED: 'Đã lấy hàng',
  ON_GOING: 'Đang giao hàng',
  ASSIGNED: 'Đã nhận tài xế',
  READY_TO_PICK: 'Chờ lấy hàng',
  HELD: 'Đang ký quỹ',
  FROZEN: 'Đang đóng băng',
  RELEASED: 'Đã giải ngân',
  REFUNDED: 'Đã hoàn tiền',
  TRANSFERRED_AWAITING_REVIEW: 'Đã chuyển (Chờ xác nhận)',
  DISPUTED: 'Đang khiếu nại',
  DISPUTE_PROCESSING: 'Đang xác minh khiếu nại',
  DISPUTE_RESOLVED: 'Đã xử lý khiếu nại',
  TRANSFER_FAILED: 'Chuyển khoản thất bại',
  EXPIRED: 'Hết hạn',
};

const TRACE_ACCOUNT_LABEL_VI: Record<string, string> = {
  SYSTEM_WALLET: 'Ví hệ thống',
  USER_WALLET: 'Ví người dùng',
  NOT_RECORDED: 'Chưa ghi nhận nguồn',
  SEPAY: 'Cổng thanh toán SePay',
  LALAMOVE: 'Đơn vị vận chuyển',
};

const TRACE_ACTOR_ROLE_VI: Record<string, string> = {
  SYSTEM: 'Hệ thống',
  BUYER: 'Người mua',
  SELLER: 'Người bán',
  ADMIN: 'Quản trị viên',
  STAFF: 'Nhân viên',
  INSPECTION_CENTER: 'Trung tâm kiểm định',
  INSPECTOR: 'Kiểm định viên',
};

function formatTraceMoneyString(rawNum: string, formatVND: (n: number) => string): string {
  const parsed = Number(rawNum);
  if (Number.isNaN(parsed)) return rawNum;
  return formatVND(parsed);
}

export function formatTraceEventDisplay(
  ev: FinancialTraceEventResponse,
  formatVND: (n: number) => string,
) {
  // 1. Title: translate trailing enum codes like "Biến động ví nội bộ: PAYMENT"
  let title = ev.title || '';
  const colonIdx = title.lastIndexOf(':');
  if (colonIdx !== -1) {
    const prefix = title.slice(0, colonIdx).trim();
    const rawCode = title.slice(colonIdx + 1).trim().toUpperCase();
    if (TRACE_EVENT_CODE_VI[rawCode]) {
      title = `${prefix}: ${TRACE_EVENT_CODE_VI[rawCode]}`;
    }
  } else if (TRACE_EVENT_CODE_VI[title.trim().toUpperCase()]) {
    title = TRACE_EVENT_CODE_VI[title.trim().toUpperCase()];
  }

  // 2. Status
  const rawStatus = (ev.status || '').trim().toUpperCase();
  const statusLabel = rawStatus ? TRACE_STATUS_VI[rawStatus] || ev.status || null : null;

  // 3. Description: translate Held/Shipping/Revenue & format raw numbers cleanly
  let description = ev.description || '';
  if (description) {
    description = description
      .replace(/Held:\s*(-?\d+(?:\.\d+)?)/gi, (_, num) => `Ký quỹ: ${formatTraceMoneyString(num, formatVND)}`)
      .replace(/Shipping:\s*(-?\d+(?:\.\d+)?)/gi, (_, num) => `Quỹ cước: ${formatTraceMoneyString(num, formatVND)}`)
      .replace(/Revenue:\s*(-?\d+(?:\.\d+)?)/gi, (_, num) => `Doanh thu: ${formatTraceMoneyString(num, formatVND)}`)
      .replace(
        /Số dư trước:\s*(-?\d+(?:\.\d+)?)\s*->\s*sau:\s*(-?\d+(?:\.\d+)?)/gi,
        (_, before, after) =>
          `Số dư trước: ${formatTraceMoneyString(before, formatVND)} → sau: ${formatTraceMoneyString(after, formatVND)}`,
      )
      .replace(/\bBANK_TRANSFER\b/g, 'Chuyển khoản VietQR')
      .replace(/\bWALLET\b/g, 'Ví SecondLife')
      .replace(/\bPREPAID_TOPUP\b/g, 'Nạp ví doanh nghiệp')
      .replace(/\bPER_TRIP\b/g, 'Thanh toán theo chuyến')
      .replace(/\bINVOICE\b/g, 'Hóa đơn định kỳ');
  }

  // 4. Amount: prevent double minus like "--730.000 đ"
  let amountText: string | null = null;
  let amountClass = 'text-slate-900';
  if (ev.amount != null) {
    const rawAmt = Number(ev.amount);
    const absAmt = Math.abs(rawAmt);
    if (ev.direction === 'INFLOW') {
      amountText = `+${formatVND(absAmt)}`;
      amountClass = 'text-emerald-700';
    } else if (ev.direction === 'OUTFLOW') {
      amountText = `-${formatVND(absAmt)}`;
      amountClass = 'text-rose-700';
    } else {
      amountText = rawAmt < 0 ? `-${formatVND(absAmt)}` : formatVND(absAmt);
    }
  }

  // 5. Source / Destination / Reference / Actor
  const translateAccount = (val?: string | null) => {
    if (!val) return null;
    const upper = val.trim().toUpperCase();
    return TRACE_ACCOUNT_LABEL_VI[upper] || val;
  };
  const sourceLabel = translateAccount(ev.sourceAccountLabel);
  const destinationLabel = translateAccount(ev.destinationAccountLabel);

  let referenceLabel: string | null = null;
  if (ev.referenceCode) {
    const upperRef = ev.referenceCode.trim().toUpperCase();
    referenceLabel = TRACE_EVENT_CODE_VI[upperRef] || ev.referenceCode;
  }

  let actorDisplay: string | null = null;
  if (ev.actorName) {
    const upperName = ev.actorName.trim().toUpperCase();
    const upperRole = (ev.actorRole || '').trim().toUpperCase();
    const nameVi = upperName === 'SYSTEM' ? 'Hệ thống' : ev.actorName;
    const roleVi = upperRole ? TRACE_ACTOR_ROLE_VI[upperRole] || ev.actorRole : null;
    if (roleVi && roleVi.toLowerCase() !== nameVi.toLowerCase()) {
      actorDisplay = `${nameVi} (${roleVi})`;
    } else {
      actorDisplay = nameVi;
    }
  }

  return {
    title,
    statusLabel,
    description,
    amountText,
    amountClass,
    sourceLabel,
    destinationLabel,
    referenceLabel,
    actorDisplay,
  };
}
