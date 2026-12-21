import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ArrowDown,
  Wallet,
  ShieldCheck,
  Search,
  RefreshCw,
  RotateCcw,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Building2,
  Users,
  FileText,
  History,
  ExternalLink,
  Info,
  Scale,
  GitBranch,
  Clock,
  Link2,
  Layers,
  TrendingUp,
} from 'lucide-react';
import {
  fundSourceService,
  FundFlowSummaryResponse,
  FundSourceTransactionResponse,
  PlatformFundSourceAccountResponse,
  FundFlowDirection,
  FundSourceTransactionType,
  FundReconciliationStatus,
  FinancialTraceLayer,
  TransactionFlowTraceResponse,
  FUND_SOURCE_TRANSACTION_TYPE_LABELS,
  FUND_RECONCILIATION_META,
  getReconciliationMeta,
  formatTraceEventDisplay,
} from '../../services/fundSourceService';
import { walletService } from '../../services/walletService';
import { observeResourceChanges } from '../../services/observeResourceChanges';
import { formatVND } from '../../utils/translations';
import { isValidUUID } from '../../utils/negotiationHelper';

export interface AdminFundFlowHistoryPanelProps {
  initialSourceAccountId?: string | null;
  initialTransactionId?: string | null;
  initialWithdrawalId?: string | null;
  onConsumeDeepLink?: () => void;
  onOpenWithdrawalRequest?: (referenceCodeOrId: string) => void;
  onNotice?: (msg: string) => void;
}

const ROLE_LABELS: Record<string, string> = {
  BUYER: 'Người mua',
  SELLER: 'Người bán',
  INSPECTION_CENTER: 'Trung tâm kiểm định',
  INSPECTOR: 'Kỹ thuật viên',
};

const RECONCILE_OPTIONS: Array<{ value: FundReconciliationStatus; label: string }> = [
  { value: 'RECONCILED', label: 'Đã đối soát (RECONCILED)' },
  { value: 'UNDER_REVIEW', label: 'Đang kiểm tra (UNDER_REVIEW)' },
  { value: 'MISMATCH', label: 'Có chênh lệch (MISMATCH)' },
  { value: 'REVERSED', label: 'Đã hoàn đảo (REVERSED)' },
];

const TRACE_LAYER_META: Record<
  FinancialTraceLayer,
  { label: string; badgeClass: string; dotClass: string }
> = {
  ACTUAL_BANK_INFLOW: {
    label: 'Tiền thực vào NH',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  ACTUAL_BANK_OUTFLOW: {
    label: 'Tiền thực ra NH',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  INTERNAL_WALLET_MOVEMENT: {
    label: 'Biến động ví nội bộ',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotClass: 'bg-indigo-500',
  },
  INTERNAL_SYSTEM_LEDGER: {
    label: 'Sổ cái hệ thống',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  REVENUE_RECOGNITION: {
    label: 'Ghi nhận doanh thu',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    dotClass: 'bg-violet-500',
  },
  BUSINESS_EVENT: {
    label: 'Sự kiện nghiệp vụ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  },
};

function getTraceLayerMeta(layer?: string | null) {
  const key = (layer || '').toUpperCase() as FinancialTraceLayer;
  return (
    TRACE_LAYER_META[key] || {
      label: layer || 'Sự kiện',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
    }
  );
}

function isDistinctTimestamp(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const msA = Date.parse(a);
  const msB = Date.parse(b);
  if (Number.isNaN(msA) || Number.isNaN(msB)) return false;
  return Math.abs(msA - msB) >= 60_000;
}

export const AdminFundFlowHistoryPanel: React.FC<AdminFundFlowHistoryPanelProps> = ({
  initialSourceAccountId,
  initialTransactionId,
  initialWithdrawalId,
  onConsumeDeepLink,
  onOpenWithdrawalRequest,
  onNotice,
}) => {
  const [summary, setSummary] = useState<FundFlowSummaryResponse | null>(null);
  const [sourceAccounts, setSourceAccounts] = useState<PlatformFundSourceAccountResponse[]>([]);
  const [transactions, setTransactions] = useState<FundSourceTransactionResponse[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [orderIdInput, setOrderIdInput] = useState('');
  const [debouncedOrderId, setDebouncedOrderId] = useState('');
  const [bankNameInput, setBankNameInput] = useState('');
  const [debouncedBankName, setDebouncedBankName] = useState('');
  const [direction, setDirection] = useState<FundFlowDirection | 'ALL'>('ALL');
  const [transactionType, setTransactionType] = useState<FundSourceTransactionType | 'ALL'>('ALL');
  const [sourceAccountId, setSourceAccountId] = useState<string>(initialSourceAccountId || 'ALL');
  const [relatedRole, setRelatedRole] = useState<string>('ALL');
  const [reconciliationStatus, setReconciliationStatus] = useState<FundReconciliationStatus | 'ALL'>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Detail, Financial Trace & Manual Reconciliation Modal
  const [detail, setDetail] = useState<FundSourceTransactionResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [traceData, setTraceData] = useState<TransactionFlowTraceResponse | null>(null);
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [evidenceBlobUrl, setEvidenceBlobUrl] = useState<string | null>(null);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  // Reconciliation form
  const [targetReconcileStatus, setTargetReconcileStatus] =
    useState<FundReconciliationStatus>('RECONCILED');
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [reconcileBankRef, setReconcileBankRef] = useState('');
  const [submittingReconcile, setSubmittingReconcile] = useState(false);
  const [reconcileFormError, setReconcileFormError] = useState<string | null>(null);

  // Assign source account form (for NOT_RECORDED transactions)
  const [assignSourceId, setAssignSourceId] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [assignBankRef, setAssignBankRef] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [submittingAssign, setSubmittingAssign] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setDebouncedOrderId(orderIdInput.trim());
      setDebouncedBankName(bankNameInput.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, orderIdInput, bankNameInput]);

  useEffect(() => {
    if (initialSourceAccountId) {
      setSourceAccountId(initialSourceAccountId);
      setPage(0);
    }
  }, [initialSourceAccountId]);

  const toStartIso = (d: string) => (d ? `${d}T00:00:00+07:00` : undefined);
  const toEndIso = (d: string) => {
    if (!d) return undefined;
    const parts = d.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return undefined;
    const next = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
    const y = next.getUTCFullYear();
    const m = String(next.getUTCMonth() + 1).padStart(2, '0');
    const day = String(next.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}T00:00:00+07:00`;
  };

  const loadSummaryAndSources = useCallback(async () => {
    try {
      const [sumRes, srcRes] = await Promise.allSettled([
        fundSourceService.getFundFlowSummary({
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
        }),
        fundSourceService.getAdminFundSources(),
      ]);
      if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
      if (srcRes.status === 'fulfilled') setSourceAccounts(srcRes.value);
    } catch {
      // Non-blocking
    }
  }, [fromDate, toDate]);

  const loadTransactions = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fundSourceService.getFundFlowTransactions({
          q: debouncedQ || undefined,
          direction,
          transactionType,
          sourceAccountId,
          relatedRole,
          reconciliationStatus,
          orderId: isValidUUID(debouncedOrderId) ? debouncedOrderId : undefined,
          bankName: debouncedBankName || undefined,
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
          page: targetPage,
          size: pageSize,
        });
        setTransactions(res.items || []);
        setPage(res.page);
        setTotalPages(Math.max(1, res.totalPages || 1));
        setTotalElements(res.totalElements || 0);
      } catch (err: any) {
        setError(err?.message || 'Không thể tải lịch sử dòng tiền & đối soát.');
        setTransactions([]);
      } finally {
        setLoading(false);
      }
    },
    [
      debouncedQ,
      debouncedOrderId,
      debouncedBankName,
      direction,
      transactionType,
      sourceAccountId,
      relatedRole,
      reconciliationStatus,
      fromDate,
      toDate,
      page,
      pageSize,
    ],
  );

  useEffect(() => {
    void loadSummaryAndSources();
  }, [loadSummaryAndSources]);

  useEffect(() => {
    void loadTransactions(page);
  }, [loadTransactions, page]);

  // Realtime refresh when Staff confirms a withdrawal or wallet updates
  useEffect(() => {
    return observeResourceChanges(['WALLET', 'WITHDRAWAL'], () => {
      void loadSummaryAndSources();
      void loadTransactions(page);
    });
  }, [loadSummaryAndSources, loadTransactions, page]);

  const initDetailForm = (tx: FundSourceTransactionResponse) => {
    const defaultStatus: FundReconciliationStatus =
      tx.sourceAccountId == null
        ? 'UNDER_REVIEW'
        : tx.reconciliationStatus === 'RECONCILED'
          ? 'RECONCILED'
          : 'RECONCILED';
    setTargetReconcileStatus(defaultStatus);
    setReconcileReason('');
    setReconcileNote(tx.reconciliationNote || '');
    setReconcileBankRef(tx.externalBankReference || '');
    setReconcileFormError(null);
  };

  const openTransactionDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const data = await fundSourceService.getFundFlowTransactionDetail(id);
      setDetail(data);
      initDetailForm(data);
    } catch (err: any) {
      setDetailError(err?.message || 'Không thể tải chi tiết giao dịch dòng tiền.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const openTransactionByWithdrawalId = useCallback(async (withdrawalId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const data = await fundSourceService.getFundFlowTransactionByWithdrawalId(withdrawalId);
      setDetail(data);
      initDetailForm(data);
    } catch (err: any) {
      setDetailError(
        err?.message || 'Chưa tìm thấy bản ghi dòng tiền nguồn cho lệnh rút tiền này.',
      );
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  // Handle bidirectional deep-link from WithdrawalsTab
  useEffect(() => {
    if (initialTransactionId) {
      void openTransactionDetail(initialTransactionId);
      onConsumeDeepLink?.();
    } else if (initialWithdrawalId) {
      void openTransactionByWithdrawalId(initialWithdrawalId);
      onConsumeDeepLink?.();
    }
  }, [
    initialTransactionId,
    initialWithdrawalId,
    openTransactionDetail,
    openTransactionByWithdrawalId,
    onConsumeDeepLink,
  ]);

  // Load Financial Trace Timeline whenever detail opens
  useEffect(() => {
    let cancelled = false;
    if (!detail?.id) {
      setTraceData(null);
      setTraceError(null);
      setLoadingTrace(false);
      return;
    }

    setLoadingTrace(true);
    setTraceError(null);
    fundSourceService
      .getTransactionTrace(detail.id)
      .then((res) => {
        if (!cancelled) setTraceData(res);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setTraceData(null);
          setTraceError(err?.message || 'Không thể tải chuỗi truy vết dòng tiền.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTrace(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detail?.id]);

  // Load authenticated transfer proof image when detail opens
  useEffect(() => {
    let cancelled = false;
    let blobUrl: string | null = null;
    const rawUrl =
      detail?.evidenceUrl ||
      (detail?.withdrawalId
        ? `/v1/wallets/withdrawals/evidence/${encodeURIComponent(detail.withdrawalId)}`
        : '');

    if (!detail || !rawUrl) {
      setEvidenceBlobUrl(null);
      setLoadingEvidence(false);
      return;
    }

    setLoadingEvidence(true);
    walletService
      .fetchWithdrawalEvidenceBlobUrl(rawUrl)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        blobUrl = url;
        setEvidenceBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setEvidenceBlobUrl(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvidence(false);
      });

    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [detail?.id, detail?.evidenceUrl, detail?.withdrawalId]);

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedQ('');
    setOrderIdInput('');
    setDebouncedOrderId('');
    setBankNameInput('');
    setDebouncedBankName('');
    setDirection('ALL');
    setTransactionType('ALL');
    setSourceAccountId('ALL');
    setRelatedRole('ALL');
    setReconciliationStatus('ALL');
    setFromDate('');
    setToDate('');
    setPage(0);
  };

  const handleRefreshAll = () => {
    void loadSummaryAndSources();
    void loadTransactions(page);
  };

  const handleSubmitAssignSourceAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (!assignSourceId) {
      setAssignError('Vui lòng chọn tài khoản nguồn SecondLife để gán.');
      return;
    }
    if (assignReason.trim().length < 3) {
      setAssignError('Vui lòng nhập lý do gán tài khoản nguồn (tối thiểu 3 ký tự).');
      return;
    }

    setSubmittingAssign(true);
    setAssignError(null);
    try {
      const updated = await fundSourceService.assignSourceAccount(detail.id, {
        sourceAccountId: assignSourceId,
        reason: assignReason.trim(),
        externalBankReference: assignBankRef.trim() || undefined,
      });
      setDetail(updated);
      initDetailForm(updated);
      setAssignSourceId('');
      setAssignReason('');
      setAssignBankRef('');
      onNotice?.(
        `Đã gán tài khoản nguồn ${updated.sourceAccountCode || ''} cho giao dịch ${updated.transactionCode}.`,
      );
      void loadSummaryAndSources();
      void loadTransactions(page);
    } catch (err: any) {
      setAssignError(err?.message || 'Gán tài khoản nguồn thất bại.');
    } finally {
      setSubmittingAssign(false);
    }
  };

  const handleSubmitReconciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;

    if (targetReconcileStatus === 'RECONCILED' && !detail.sourceAccountId) {
      setReconcileFormError(
        'Không thể đánh dấu Đã đối soát khi giao dịch chưa ghi nhận tài khoản nguồn SecondLife.',
      );
      return;
    }

    if (targetReconcileStatus !== 'RECONCILED' && !reconcileReason.trim()) {
      setReconcileFormError(
        'Vui lòng nhập lý do đối soát bắt buộc cho trạng thái Đang kiểm tra / Có chênh lệch / Đã hoàn đảo.',
      );
      return;
    }

    setSubmittingReconcile(true);
    setReconcileFormError(null);
    try {
      const updated = await fundSourceService.updateReconciliationStatus(detail.id, {
        reconciliationStatus: targetReconcileStatus,
        reason: reconcileReason.trim() || undefined,
        note: reconcileNote.trim() || undefined,
        externalBankReference: reconcileBankRef.trim() || undefined,
      });
      setDetail(updated);
      initDetailForm(updated);
      onNotice?.(
        `Đã cập nhật trạng thái đối soát giao dịch ${updated.transactionCode} -> ${
          getReconciliationMeta(updated.reconciliationStatus).label
        }.`,
      );
      void loadSummaryAndSources();
      void loadTransactions(page);
    } catch (err: any) {
      setReconcileFormError(err?.message || 'Cập nhật trạng thái đối soát thất bại.');
    } finally {
      setSubmittingReconcile(false);
    }
  };

  const toggleReconciliationPill = (status: FundReconciliationStatus) => {
    setReconciliationStatus((prev) => (prev === status ? 'ALL' : status));
    setPage(0);
  };

  const actualBankInflow = Number(summary?.actualBankInflow ?? 0);
  const userDepositInflow = Number(summary?.userDepositInflow ?? summary?.sepayDepositInflow ?? 0);
  const orderBankPaymentInflow = Number(summary?.orderBankPaymentInflow ?? 0);
  const sepayInflowPct =
    actualBankInflow > 0 ? Math.min(100, Math.round((userDepositInflow / actualBankInflow) * 100)) : 0;
  const orderInflowPct =
    actualBankInflow > 0 ? Math.min(100, Math.round((orderBankPaymentInflow / actualBankInflow) * 100)) : 0;

  const totalSellerReturnShippingDebt = Number(summary?.totalSellerReturnShippingDebt ?? 0);
  const totalUnfundedExpense = Number(summary?.totalUnfundedExpense ?? 0);

  const actualBankOutflow = Number(summary?.actualBankOutflow ?? 0);
  const withdrawalOutflow = Number(
    summary?.withdrawalOutflow ?? summary?.withdrawalOutflowTotal ?? 0,
  );
  const lalamoveOutflow = Number(summary?.lalamoveOutflow ?? 0);
  const withdrawalOutflowPct =
    actualBankOutflow > 0
      ? Math.min(100, Math.round((withdrawalOutflow / actualBankOutflow) * 100))
      : 0;
  const lalamoveOutflowPct =
    actualBankOutflow > 0
      ? Math.min(100, Math.round((lalamoveOutflow / actualBankOutflow) * 100))
      : 0;

  const netBankFlow =
    summary?.netBankFlow !== undefined && summary?.netBankFlow !== null
      ? Number(summary.netBankFlow)
      : actualBankInflow - actualBankOutflow;

  const internalUserWalletTotal =
    Number(summary?.userWalletAvailableTotal ?? 0) + Number(summary?.userWalletReservedTotal ?? 0);
  const internalEscrowTotal =
    Number(summary?.systemWalletHeldBalance ?? 0) + Number(summary?.systemWalletShippingBalance ?? 0);
  const internalHeldTotal = internalUserWalletTotal + internalEscrowTotal;
  const internalRevenueTotal = Number(summary?.systemWalletRevenueBalance ?? 0);

  const attentionReconciliationCount =
    Number(summary?.pendingReconciliationCount ?? 0) +
    Number(summary?.notRecordedSourceCount ?? 0) +
    Number(summary?.mismatchCount ?? 0) +
    Number(summary?.underReviewCount ?? 0);

  return (
    <div className="flex flex-col space-y-2.5 min-w-0">
      {/* 1. Summary Strip — Actual Bank Flow vs Reconciliation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 shrink-0">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-0.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
            <span className="flex items-center gap-1.5 truncate">
              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Tiền thực vào ngân hàng</span>
            </span>
          </div>
          <div className="text-base font-black font-mono tabular-nums text-emerald-950 truncate">
            {formatVND(actualBankInflow)}
          </div>
          <div className="text-[10px] text-emerald-800/80 truncate">
            Nạp ví SePay: <strong className="font-mono tabular-nums">{formatVND(userDepositInflow)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-2.5 space-y-0.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-800">
            <span className="flex items-center gap-1.5 truncate">
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Tiền thực ra ngân hàng</span>
            </span>
          </div>
          <div className="text-base font-black font-mono tabular-nums text-rose-950 truncate">
            {formatVND(actualBankOutflow)}
          </div>
          <div className="text-[10px] text-rose-800/90 space-y-0.5">
            <div className="flex flex-wrap gap-x-2">
              <span>
                Rút tiền User: <strong className="font-mono tabular-nums">{formatVND(withdrawalOutflow)}</strong>
              </span>
              <span>
                Đơn vị vận chuyển: <strong className="font-mono tabular-nums">{formatVND(lalamoveOutflow)}</strong>
              </span>
            </div>
            <div className="text-rose-700/80 truncate">
              {summary?.totalRecordedOutflowTransactions ?? 0} lệnh chi · Chờ chuyển:{' '}
              <strong className="font-mono tabular-nums">{formatVND(Number(summary?.pendingWithdrawalLiability ?? 0))}</strong>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5 space-y-0.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800">
            <span className="flex items-center gap-1.5 truncate">
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Dòng tiền thuần ngân hàng</span>
            </span>
          </div>
          <div
            className={`text-base font-black font-mono tabular-nums truncate ${
              netBankFlow >= 0 ? 'text-indigo-950' : 'text-rose-700'
            }`}
          >
            {netBankFlow >= 0 ? '+' : ''}
            {formatVND(netBankFlow)}
          </div>
          <div className="text-[10px] text-indigo-800/80 truncate">
            Tiền thực vào − Tiền thực ra ngân hàng
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-2.5 space-y-0.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
            <span className="flex items-center gap-1.5 truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="truncate">Chờ đối soát / Sai lệch</span>
            </span>
          </div>
          <div className="text-base font-black font-mono tabular-nums text-amber-950">
            {attentionReconciliationCount} GD
          </div>
          <div className="text-[10px] text-amber-900/85 flex flex-wrap gap-x-2 gap-y-0.5">
            <span>
              Chờ ĐS: <strong className="font-mono">{summary?.pendingReconciliationCount ?? 0}</strong>
            </span>
            <span>
              Chưa nguồn: <strong className="font-mono">{summary?.notRecordedSourceCount ?? 0}</strong>
            </span>
            <span className="text-rose-700">
              Sai lệch: <strong className="font-mono">{summary?.mismatchCount ?? 0}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* 1b. Visual Cash Flow Diagram (Sơ đồ trực quan dòng tiền nguồn) */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-2.5 sm:p-3 space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#24263e] text-white flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-extrabold text-slate-900 tracking-tight truncate">
                Sơ đồ trực quan dòng tiền nguồn (Cash Flow Visualization)
              </h3>
              <p className="text-[10.5px] text-slate-500 truncate">
                Phân tách dòng tiền thực qua tài khoản ngân hàng với lớp kế toán ví nội bộ
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
            <Info className="w-3 h-3 text-slate-500" />
            <span>Dòng tiền thuần NH = Vào thực tế − Ra thực tế</span>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.2fr)_auto_minmax(0,1fr)] gap-2 items-stretch">
          {/* Cột 1: Tiền thực vào NH (Actual Bank Inflow) */}
          <div className="min-w-0 rounded-xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/30 p-2.5 flex flex-col justify-between space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-900">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Tiền thực vào NH</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-emerald-100/80 text-emerald-800 border border-emerald-200">
                  INFLOW
                </span>
              </div>
              <div className="text-lg font-black font-mono text-emerald-950 tracking-tight">
                +{formatVND(actualBankInflow)}
              </div>
            </div>

            {/* Proportional stacked bar */}
            <div className="space-y-1.5">
              <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${sepayInflowPct}%` }}
                  title={`Nạp ví SePay: ${sepayInflowPct}%`}
                />
                <div
                  className="h-full bg-teal-400 transition-all duration-300"
                  style={{ width: `${orderInflowPct}%` }}
                  title={`Thanh toán đơn VietQR: ${orderInflowPct}%`}
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/90 border border-emerald-200/70 text-[10.5px]">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <span className="truncate">Nạp ví SePay</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-900 shrink-0">
                    {formatVND(userDepositInflow)}{' '}
                    <span className="text-[9.5px] text-emerald-700/80">({sepayInflowPct}%)</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/90 border border-emerald-200/70 text-[10.5px]">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold truncate">
                    <span className="w-2 h-2 rounded-full bg-teal-400 shrink-0" />
                    <span className="truncate">Thanh toán đơn VietQR</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-900 shrink-0">
                    {formatVND(orderBankPaymentInflow)}{' '}
                    <span className="text-[9.5px] text-emerald-700/80">({orderInflowPct}%)</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Arrow 1 -> 2 */}
          <div className="flex items-center justify-center py-0.5 lg:py-0">
            <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shadow-2xs">
              <ArrowRight className="w-3.5 h-3.5 hidden lg:block text-emerald-600" />
              <ArrowDown className="w-3.5 h-3.5 lg:hidden text-emerald-600" />
            </div>
          </div>

          {/* Cột 2: Trung tâm điều phối & Phân lớp kế toán */}
          <div className="min-w-0 rounded-xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/60 via-white to-slate-50/70 p-2.5 flex flex-col justify-between space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-950">
                  <Scale className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Dòng tiền thuần NH</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-indigo-100/80 text-indigo-800 border border-indigo-200">
                  VÀO − RA
                </span>
              </div>
              <div
                className={`text-lg font-black font-mono tracking-tight ${
                  netBankFlow >= 0 ? 'text-indigo-950' : 'text-rose-700'
                }`}
              >
                {netBankFlow >= 0 ? '+' : ''}
                {formatVND(netBankFlow)}
              </div>
            </div>

            {/* Clean horizontal separator + internal accounting metrics */}
            <div className="pt-2 border-t border-dashed border-indigo-200/90 space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Phân lớp kế toán nội bộ
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                  <span>Không cộng vào dòng tiền NH</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="p-2 rounded-lg bg-white border border-slate-200/80 space-y-0.5">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                    <Wallet className="w-3 h-3 text-indigo-500 shrink-0" />
                    <span className="truncate">Đang giữ nội bộ</span>
                  </div>
                  <div className="font-mono font-black text-xs text-slate-900 truncate" title={formatVND(internalHeldTotal)}>
                    {formatVND(internalHeldTotal)}
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate" title={`Ví User: ${formatVND(internalUserWalletTotal)} · Ký quỹ: ${formatVND(internalEscrowTotal)}`}>
                    Ví User + Ký quỹ Escrow
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-white border border-slate-200/80 space-y-0.5">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                    <TrendingUp className="w-3 h-3 text-violet-600 shrink-0" />
                    <span className="truncate">Doanh thu nội bộ</span>
                  </div>
                  <div className="font-mono font-black text-xs text-violet-900 truncate" title={formatVND(internalRevenueTotal)}>
                    {formatVND(internalRevenueTotal)}
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">
                    Hoa hồng + Gói nạp
                  </div>
                </div>
              </div>

              {(totalSellerReturnShippingDebt > 0 || totalUnfundedExpense > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {totalSellerReturnShippingDebt > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold"
                      title={`Nợ cước hoàn Seller: ${formatVND(totalSellerReturnShippingDebt)}`}
                    >
                      <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>Nợ cước hoàn Seller:</span>
                      <strong className="font-mono">{formatVND(totalSellerReturnShippingDebt)}</strong>
                    </span>
                  )}
                  {totalUnfundedExpense > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-900 border border-rose-200 text-[10px] font-bold"
                      title={`Chi phí vượt quỹ (Unfunded): ${formatVND(totalUnfundedExpense)}`}
                    >
                      <AlertCircle className="w-3 h-3 text-rose-600 shrink-0" />
                      <span>Chi phí vượt quỹ (Unfunded):</span>
                      <strong className="font-mono">{formatVND(totalUnfundedExpense)}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Arrow 2 -> 3 */}
          <div className="flex items-center justify-center py-0.5 lg:py-0">
            <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shadow-2xs">
              <ArrowRight className="w-3.5 h-3.5 hidden lg:block text-rose-600" />
              <ArrowDown className="w-3.5 h-3.5 lg:hidden text-rose-600" />
            </div>
          </div>

          {/* Cột 3: Tiền thực ra NH (Actual Bank Outflow) */}
          <div className="min-w-0 rounded-xl border border-rose-200/90 bg-gradient-to-br from-rose-50/70 via-white to-orange-50/30 p-2.5 flex flex-col justify-between space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-rose-900">
                  <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>Tiền thực ra NH</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-rose-100/80 text-rose-800 border border-rose-200">
                  OUTFLOW
                </span>
              </div>
              <div className="text-lg font-black font-mono text-rose-950 tracking-tight">
                -{formatVND(actualBankOutflow)}
              </div>
            </div>

            {/* Proportional progress bars for Withdrawal vs Lalamove */}
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-semibold text-slate-700 truncate">
                    Rút tiền User thủ công
                  </span>
                  <span className="font-mono font-bold text-rose-900 shrink-0">
                    {formatVND(withdrawalOutflow)}{' '}
                    <span className="text-[9.5px] text-rose-700/80">({withdrawalOutflowPct}%)</span>
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-rose-100 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 rounded-full transition-all duration-300"
                    style={{ width: `${withdrawalOutflowPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-semibold text-slate-700 truncate">
                    Thanh toán đơn vị vận chuyển (Chuyến &amp; Nạp ví)
                  </span>
                  <span className="font-mono font-bold text-orange-900 shrink-0">
                    {formatVND(lalamoveOutflow)}{' '}
                    <span className="text-[9.5px] text-orange-700/80">({lalamoveOutflowPct}%)</span>
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-orange-100 overflow-hidden">
                  <div
                    className="h-full bg-orange-500 rounded-full transition-all duration-300"
                    style={{ width: `${lalamoveOutflowPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Reconciliation Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {(
          [
            {
              status: 'PENDING_RECONCILIATION' as FundReconciliationStatus,
              count: summary?.pendingReconciliationCount ?? 0,
            },
            {
              status: 'NOT_RECORDED' as FundReconciliationStatus,
              count: summary?.notRecordedSourceCount ?? 0,
            },
            {
              status: 'MISMATCH' as FundReconciliationStatus,
              count: summary?.mismatchCount ?? 0,
            },
            {
              status: 'UNDER_REVIEW' as FundReconciliationStatus,
              count: summary?.underReviewCount ?? 0,
            },
            {
              status: 'RECONCILED' as FundReconciliationStatus,
              count: summary?.reconciledCount ?? 0,
            },
            {
              status: 'REVERSED' as FundReconciliationStatus,
              count: summary?.reversedCount ?? 0,
            },
          ]
        ).map(({ status, count }) => {
          const meta = FUND_RECONCILIATION_META[status];
          const active = reconciliationStatus === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => toggleReconciliationPill(status)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-[#24263e] text-white border-[#24263e] shadow-2xs'
                  : meta.pillClass
              }`}
            >
              <span>{meta.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                  active ? 'bg-white/20 text-white' : 'bg-white/80 text-slate-800'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 2. Filters & Search Bar */}
      <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-2 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1.5 text-xs shrink-0">
        <div className="relative col-span-2 sm:col-span-2 lg:col-span-2 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm mã GD, SLWD-..., Bank Ref, chủ TK..."
            className="w-full min-w-0 pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#24263e]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={direction}
          onChange={(e) => {
            setDirection(e.target.value as FundFlowDirection | 'ALL');
            setPage(0);
          }}
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Mọi chiều</option>
          <option value="INFLOW">Tiền vào</option>
          <option value="OUTFLOW">Tiền ra</option>
        </select>

        <select
          value={transactionType}
          onChange={(e) => {
            setTransactionType(e.target.value as FundSourceTransactionType | 'ALL');
            setPage(0);
          }}
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Mọi loại GD</option>
          {(Object.keys(FUND_SOURCE_TRANSACTION_TYPE_LABELS) as FundSourceTransactionType[]).map(
            (key) => (
              <option key={key} value={key}>
                {FUND_SOURCE_TRANSACTION_TYPE_LABELS[key]}
              </option>
            ),
          )}
        </select>

        <select
          value={sourceAccountId}
          onChange={(e) => {
            setSourceAccountId(e.target.value);
            setPage(0);
          }}
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Mọi tài khoản nguồn</option>
          {sourceAccounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.internalCode} ({acc.bankCode})
            </option>
          ))}
        </select>

        <select
          value={relatedRole}
          onChange={(e) => {
            setRelatedRole(e.target.value);
            setPage(0);
          }}
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Mọi vai trò</option>
          <option value="BUYER">Người mua</option>
          <option value="SELLER">Người bán</option>
          <option value="INSPECTION_CENTER">Trung tâm kiểm định</option>
        </select>

        <select
          value={reconciliationStatus}
          onChange={(e) => {
            setReconciliationStatus(e.target.value as FundReconciliationStatus | 'ALL');
            setPage(0);
          }}
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Mọi đối soát</option>
          {(Object.keys(FUND_RECONCILIATION_META) as FundReconciliationStatus[]).map((status) => (
            <option key={status} value={status}>
              {FUND_RECONCILIATION_META[status].label}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={orderIdInput}
          onChange={(e) => setOrderIdInput(e.target.value)}
          placeholder="Lọc Order ID (UUID)..."
          title="Nhập chính xác UUID đơn hàng để lọc"
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#24263e]"
        />

        <input
          type="text"
          value={bankNameInput}
          onChange={(e) => setBankNameInput(e.target.value)}
          placeholder="Lọc ngân hàng..."
          title="Lọc theo tên ngân hàng nguồn hoặc thụ hưởng"
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#24263e]"
        />

        <input
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(0);
          }}
          title="Từ ngày"
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(0);
          }}
          title="Đến ngày"
          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
        />

        <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleResetFilters}
            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold inline-flex items-center justify-center gap-1 cursor-pointer truncate"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span className="truncate">Đặt lại</span>
          </button>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loading}
            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 truncate"
          >
            <RefreshCw className={`w-3 h-3 text-[#c34c36] shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span className="truncate">Làm mới</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {detailError && !detail && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{detailError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDetailError(null)}
            className="p-1 rounded hover:bg-amber-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3. Transactions Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
        {loading ? (
          <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
            <span className="text-xs font-semibold">Đang tải lịch sử dòng tiền...</span>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-1.5">
            <FileText className="w-8 h-8 text-slate-300" />
            <div className="text-xs font-bold text-slate-600">
              Không có giao dịch dòng tiền phù hợp với bộ lọc
            </div>
          </div>
        ) : (
          <>
            {/* Mobile / Narrow Laptop (< xl): Responsive Cards */}
            <div className="xl:hidden divide-y divide-slate-100">
              {transactions.map((tx) => {
                const recMeta = getReconciliationMeta(tx.reconciliationStatus);
                const isInflow = tx.direction === 'INFLOW';
                const primaryTime = tx.occurredAt || tx.transferredAt || tx.createdAt;
                return (
                  <div key={tx.id} className="p-3 space-y-2 hover:bg-slate-50/70 transition">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-xs text-slate-900 truncate">
                          {tx.transactionCode}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-500">
                          {primaryTime ? new Date(primaryTime).toLocaleString('vi-VN') : '—'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`font-mono font-black text-xs tabular-nums ${isInflow ? 'text-emerald-700' : 'text-[#c34c36]'}`}>
                          {isInflow ? '+' : '-'}
                          {formatVND(Number(tx.amount || 0))}
                        </div>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border mt-0.5 ${recMeta.badgeClass}`}>
                          {recMeta.label}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] bg-slate-50/70 rounded-lg p-2">
                      <div className="min-w-0">
                        <span className="text-slate-400">Loại: </span>
                        <span className="font-semibold text-slate-800">
                          {FUND_SOURCE_TRANSACTION_TYPE_LABELS[tx.transactionType] || tx.transactionType}
                        </span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">Nguồn: </span>
                        <span className="font-mono font-bold text-slate-800">
                          {tx.sourceAccountCode || 'NOT_RECORDED'}
                        </span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">Đối tác: </span>
                        <span className="font-semibold text-slate-800">
                          {tx.relatedUserName || tx.destinationAccountHolder || '—'}
                        </span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">NV: </span>
                        <span className="text-slate-700">
                          {tx.confirmedByStaffName || tx.acceptedByStaffName || '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] font-mono text-slate-500 truncate">
                        {tx.referenceCode || ''} {tx.externalBankReference ? `· Ref: ${tx.externalBankReference}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => void openTransactionDetail(tx.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Chi tiết</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop (xl+): Full-Width Fit-to-Screen Table (no horizontal overflow) */}
            <div className="hidden xl:block w-full">
              <table className="w-full table-fixed text-left text-[11.5px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wide leading-tight">
                    <th className="py-2 px-2 w-[9%]">Thời gian NH</th>
                    <th className="py-2 px-2 w-[16%]">Mã GD / Tham chiếu</th>
                    <th className="py-2 px-2 w-[12%]">Loại &amp; Chiều</th>
                    <th className="py-2 px-2 w-[14%]">Tài khoản nguồn</th>
                    <th className="py-2 px-2 w-[13%]">Người nhận &amp; Vai trò</th>
                    <th className="py-2 px-2 w-[10%] text-right">Số tiền</th>
                    <th className="py-2 px-2 w-[8%]">NV xác nhận</th>
                    <th className="py-2 px-2 w-[11%]">Trạng thái CK / ĐS</th>
                    <th className="py-2 px-2 w-[7%] text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((tx) => {
                    const recMeta = getReconciliationMeta(tx.reconciliationStatus);
                    const isInflow = tx.direction === 'INFLOW';
                    const primaryTime = tx.occurredAt || tx.transferredAt || tx.createdAt;
                    const showRecordedNote = Boolean(
                      tx.occurredAt && tx.createdAt && isDistinctTimestamp(tx.occurredAt, tx.createdAt),
                    );
                    const sourceDetail = `${tx.sourceBankName || ''} · ${tx.sourceAccountNumberMasked || ''}`;
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-2 px-2 font-mono text-[10.5px] text-slate-700 min-w-0">
                          <div className="font-semibold truncate">
                            {primaryTime ? new Date(primaryTime).toLocaleDateString('vi-VN') : '—'}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {primaryTime ? new Date(primaryTime).toLocaleTimeString('vi-VN') : ''}
                          </div>
                          {showRecordedNote && (
                            <div
                              className="text-[9.5px] text-amber-700 font-sans mt-0.5 flex items-center gap-0.5 truncate"
                              title={`Ghi nhận vào hệ thống lúc ${new Date(tx.createdAt).toLocaleString('vi-VN')}`}
                            >
                              <Clock className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">Ghi sổ: {new Date(tx.createdAt).toLocaleDateString('vi-VN')}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2 font-mono min-w-0">
                          <div className="font-bold text-slate-900 truncate" title={tx.transactionCode}>
                            {tx.transactionCode}
                          </div>
                          {tx.referenceCode && (
                            <div className="text-[10px] text-indigo-700 font-semibold truncate" title={tx.referenceCode}>
                              {tx.referenceCode}
                            </div>
                          )}
                          {tx.externalBankReference && (
                            <div className="text-[9.5px] text-slate-500 truncate" title={`Ref: ${tx.externalBankReference}`}>
                              Ref: {tx.externalBankReference}
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                              isInflow
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}
                          >
                            {isInflow ? (
                              <ArrowDownLeft className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span>{isInflow ? 'Tiền vào' : 'Tiền ra'}</span>
                          </span>
                          <div className="text-[10px] text-slate-600 font-medium mt-0.5 leading-snug break-words">
                            {FUND_SOURCE_TRANSACTION_TYPE_LABELS[tx.transactionType] ||
                              tx.transactionType}
                          </div>
                        </td>

                        <td className="py-2 px-2 min-w-0">
                          {tx.sourceAccountId ? (
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-slate-900 truncate" title={tx.sourceAccountCode || ''}>
                                {tx.sourceAccountCode || '—'}
                              </div>
                              <div className="text-[10px] text-slate-600 truncate" title={sourceDetail}>
                                {sourceDetail}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                              NOT_RECORDED
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2 min-w-0">
                          <div
                            className="font-semibold text-slate-900 truncate"
                            title={tx.relatedUserName || tx.destinationAccountHolder || ''}
                          >
                            {tx.relatedUserName || tx.destinationAccountHolder || '—'}
                          </div>
                          <div className="text-[10px] text-indigo-700 font-bold truncate">
                            {tx.relatedUserRole
                              ? ROLE_LABELS[tx.relatedUserRole.toUpperCase()] || tx.relatedUserRole
                              : '—'}
                          </div>
                          {tx.destinationBankName && (
                            <div
                              className="text-[9.5px] text-slate-500 truncate"
                              title={`${tx.destinationBankName} · ${tx.destinationAccountNumberMasked || ''}`}
                            >
                              {tx.destinationBankName} · {tx.destinationAccountNumberMasked || ''}
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2 text-right font-mono font-black tabular-nums min-w-0">
                          <span className={`block truncate ${isInflow ? 'text-emerald-700' : 'text-[#c34c36]'}`}>
                            {isInflow ? '+' : '-'}
                            {formatVND(Number(tx.amount || 0))}
                          </span>
                        </td>

                        <td className="py-2 px-2 text-[10.5px] text-slate-700 min-w-0">
                          <div
                            className="truncate"
                            title={tx.confirmedByStaffName || tx.acceptedByStaffName || ''}
                          >
                            {tx.confirmedByStaffName || tx.acceptedByStaffName || '—'}
                          </div>
                        </td>

                        <td className="py-2 px-2 space-y-0.5 min-w-0">
                          <div>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border max-w-full truncate ${recMeta.badgeClass}`}
                              title={recMeta.label}
                            >
                              {recMeta.label}
                            </span>
                          </div>
                          <div className="text-[9.5px] text-slate-500 font-mono truncate" title={`CK: ${tx.transferStatus}`}>
                            CK: {tx.transferStatus}
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openTransactionDetail(tx.id)}
                            className="px-2 py-1 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Xem chi tiết giao dịch"
                          >
                            <Eye className="w-3 h-3 shrink-0" />
                            <span className="hidden 2xl:inline">Chi tiết</span>
                            <span className="2xl:hidden">Xem</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination Footer */}
        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
          <span>
            Tổng <strong>{totalElements}</strong> giao dịch
          </span>
          <div className="flex items-center gap-1.5">
            <span>
              Trang <strong>{page + 1}</strong> / <strong>{totalPages}</strong>
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0 || loading}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1 || loading}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Loading Detail Overlay */}
      {loadingDetail && !detail && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center">
          <div className="bg-white px-5 py-4 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-bold text-slate-700">
            <Loader2 className="w-4 h-4 animate-spin text-[#c34c36]" />
            <span>Đang tải chi tiết giao dịch dòng tiền...</span>
          </div>
        </div>
      )}

      {/* 4. Fund Transaction Detail & Manual Reconciliation Modal (6 sections) */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-extrabold text-sm sm:text-base font-mono">
                    {detail.transactionCode}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      getReconciliationMeta(detail.reconciliationStatus).badgeClass
                    }`}
                  >
                    {getReconciliationMeta(detail.reconciliationStatus).label}
                  </span>
                </div>
                <p className="text-[11px] text-white/75 mt-0.5">
                  {FUND_SOURCE_TRANSACTION_TYPE_LABELS[detail.transactionType] ||
                    detail.transactionType}{' '}
                  · Tạo lúc:{' '}
                  {detail.createdAt ? new Date(detail.createdAt).toLocaleString('vi-VN') : '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              {/* Section 1: Thông tin giao dịch & Nghiệp vụ liên kết */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#c34c36]" />
                    <span>1. Thông tin giao dịch &amp; Nghiệp vụ liên kết</span>
                  </h4>
                  {(detail.withdrawalId || detail.transactionType === 'USER_WITHDRAWAL') &&
                    onOpenWithdrawalRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detail.referenceCode || detail.withdrawalId || '';
                        setDetail(null);
                        onOpenWithdrawalRequest(target);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Mở yêu cầu rút tiền</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
                  <div>
                    <div className="text-[10.5px] text-slate-500">Mã tham chiếu</div>
                    <div className="font-mono font-bold text-slate-900 break-all">
                      {detail.referenceCode || detail.withdrawalId || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">Người dùng / Đối tác</div>
                    <div className="font-semibold text-slate-900">
                      {detail.relatedUserName || detail.destinationAccountHolder || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">Vai trò</div>
                    <div className="font-bold text-indigo-700">
                      {detail.relatedUserRole
                        ? ROLE_LABELS[detail.relatedUserRole.toUpperCase()] ||
                          detail.relatedUserRole
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">Số tiền</div>
                    <div
                      className={`font-mono font-black text-sm ${
                        detail.direction === 'INFLOW' ? 'text-emerald-700' : 'text-[#c34c36]'
                      }`}
                    >
                      {detail.direction === 'INFLOW' ? '+' : '-'}
                      {formatVND(Number(detail.amount || 0))}
                    </div>
                  </div>
                </div>

                {/* Timestamps & Related Business IDs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-slate-200/80 text-[11px]">
                  <div>
                    <span className="text-slate-500">Thời gian thực tế NH:</span>{' '}
                    <strong className="font-mono text-slate-900">
                      {detail.occurredAt || detail.transferredAt
                        ? new Date(detail.occurredAt || detail.transferredAt || '').toLocaleString('vi-VN')
                        : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Thời điểm ghi sổ:</span>{' '}
                    <strong className="font-mono text-slate-700">
                      {detail.createdAt ? new Date(detail.createdAt).toLocaleString('vi-VN') : '—'}
                    </strong>
                  </div>
                  {detail.orderId && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-indigo-500 shrink-0" />
                      <span className="text-slate-500 shrink-0">Order:</span>
                      <strong className="font-mono text-indigo-800 truncate" title={detail.orderId}>
                        {detail.orderId}
                      </strong>
                    </div>
                  )}
                  {detail.shipmentId && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-amber-600 shrink-0" />
                      <span className="text-slate-500 shrink-0">Shipment:</span>
                      <strong className="font-mono text-amber-900 truncate" title={detail.shipmentId}>
                        {detail.shipmentId}
                      </strong>
                    </div>
                  )}
                  {detail.withdrawalId && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-rose-500 shrink-0" />
                      <span className="text-slate-500 shrink-0">Withdrawal:</span>
                      <strong className="font-mono text-slate-800 truncate" title={detail.withdrawalId}>
                        {detail.withdrawalId}
                      </strong>
                    </div>
                  )}
                  {detail.depositRequestId && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="text-slate-500 shrink-0">Deposit:</span>
                      <strong className="font-mono text-emerald-800 truncate" title={detail.depositRequestId}>
                        {detail.depositRequestId}
                      </strong>
                    </div>
                  )}
                  {detail.lalamovePaymentId && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-orange-600 shrink-0" />
                      <span className="text-slate-500 shrink-0">Đơn vị vận chuyển:</span>
                      <strong className="font-mono text-orange-800 truncate" title={detail.lalamovePaymentId}>
                        {detail.lalamovePaymentId}
                      </strong>
                    </div>
                  )}
                  {detail.sepayTransactionId != null && (
                    <div className="flex items-center gap-1 min-w-0">
                      <Link2 className="w-3 h-3 text-sky-600 shrink-0" />
                      <span className="text-slate-500 shrink-0">SePay ID:</span>
                      <strong className="font-mono text-sky-800">#{detail.sepayTransactionId}</strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Nguồn tiền & Tài khoản nhận */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <span>2a. Tài khoản nguồn SecondLife</span>
                  </h4>
                  {detail.sourceAccountId ? (
                    <div className="space-y-1 text-[11.5px]">
                      <div>
                        Mã nội bộ:{' '}
                        <strong className="font-mono">{detail.sourceAccountCode}</strong>
                      </div>
                      <div>
                        Ngân hàng: <strong>{detail.sourceBankName || '—'}</strong>
                      </div>
                      <div>
                        Số TK:{' '}
                        <strong className="font-mono">
                          {detail.sourceAccountNumberMasked || '—'}
                        </strong>
                      </div>
                      <div>
                        Chủ TK: <strong className="uppercase">{detail.sourceAccountHolder || '—'}</strong>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                      Chưa ghi nhận tài khoản nguồn SecondLife (NOT_RECORDED).
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>2b. Tài khoản thụ hưởng (Snapshot)</span>
                  </h4>
                  <div className="space-y-1 text-[11.5px]">
                    <div>
                      Ngân hàng:{' '}
                      <strong>
                        {detail.destinationBankName || detail.destinationBankCode || '—'}
                      </strong>
                    </div>
                    <div>
                      Số TK:{' '}
                      <strong className="font-mono">
                        {detail.destinationAccountNumber ||
                          detail.destinationAccountNumberMasked ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      Chủ TK:{' '}
                      <strong className="uppercase">
                        {detail.destinationAccountHolder || '—'}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Chuỗi truy vết dòng tiền (Financial Trace Timeline) */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-indigo-600" />
                    <span>3. Chuỗi truy vết dòng tiền (Financial Trace Timeline)</span>
                  </h4>
                  {traceData && (
                    <div className="flex items-center gap-2 text-[10.5px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                        Vào NH: {formatVND(Number(traceData.totalActualBankInflow ?? 0))}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                        Ra NH: {formatVND(Number(traceData.totalActualBankOutflow ?? 0))}
                      </span>
                      {Number(traceData.platformRevenueRecognized ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 font-bold">
                          DT sàn: {formatVND(Number(traceData.platformRevenueRecognized))}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {traceData?.provenanceNotice && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{traceData.provenanceNotice}</span>
                  </div>
                )}

                {loadingTrace ? (
                  <div className="py-4 flex items-center gap-2 text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    <span>Đang tải chuỗi truy vết dòng tiền...</span>
                  </div>
                ) : traceError ? (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{traceError}</span>
                  </div>
                ) : !traceData?.events || traceData.events.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic">
                    Chưa có sự kiện truy vết liên kết cho giao dịch này.
                  </div>
                ) : (
                  <div className="relative pl-4 border-l-2 border-slate-200 space-y-2.5 ml-1.5">
                    {traceData.events.map((ev) => {
                      const layerMeta = getTraceLayerMeta(ev.layer);
                      const fmt = formatTraceEventDisplay(ev, formatVND);
                      return (
                        <div
                          key={`${ev.sequence}-${ev.eventType}-${ev.referenceId || ''}`}
                          className="relative p-2.5 rounded-lg bg-slate-50/90 border border-slate-200/90"
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full border-2 border-white shadow-2xs absolute -left-[22px] top-3 ${layerMeta.dotClass}`}
                          />
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${layerMeta.badgeClass}`}
                              >
                                {layerMeta.label}
                              </span>
                              <span className="font-bold text-slate-900 text-[11.5px]">
                                {fmt.title}
                              </span>
                              {fmt.statusLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[9.5px] font-semibold text-slate-600">
                                  {fmt.statusLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              {fmt.amountText && (
                                <div className={`font-mono font-black text-xs ${fmt.amountClass}`}>
                                  {fmt.amountText}
                                </div>
                              )}
                              <div className="font-mono text-[10px] text-slate-500">
                                {ev.timestamp
                                  ? new Date(ev.timestamp).toLocaleString('vi-VN')
                                  : '—'}
                              </div>
                            </div>
                          </div>
                          {fmt.description && (
                            <p className="text-[11px] text-slate-600 mt-1">{fmt.description}</p>
                          )}
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[10px] text-slate-500">
                            {fmt.sourceLabel && (
                              <span>
                                Nguồn: <strong className="text-slate-700">{fmt.sourceLabel}</strong>
                              </span>
                            )}
                            {fmt.destinationLabel && (
                              <span>
                                Đích: <strong className="text-slate-700">{fmt.destinationLabel}</strong>
                              </span>
                            )}
                            {fmt.referenceLabel && (
                              <span>
                                Mã: <strong className="text-slate-700 font-mono">{fmt.referenceLabel}</strong>
                              </span>
                            )}
                            {ev.externalBankReference && (
                              <span className="font-mono">
                                Mã NH: <strong className="text-slate-700">{ev.externalBankReference}</strong>
                              </span>
                            )}
                            {fmt.actorDisplay && (
                              <span>
                                Thực hiện: <strong className="text-slate-700">{fmt.actorDisplay}</strong>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 4: Nhân sự thực hiện */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-600" />
                  <span>4. Nhân sự thực hiện</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11.5px]">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10.5px] text-slate-500">Tiếp nhận lệnh</div>
                    <div className="font-bold text-slate-900">
                      {detail.acceptedByStaffName || detail.acceptedByStaffId || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10.5px] text-slate-500">Tải ảnh biên lai</div>
                    <div className="font-bold text-slate-900">
                      {detail.evidenceUploadedByStaffName ||
                        detail.evidenceUploadedByStaffId ||
                        '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10.5px] text-slate-500">Xác nhận đã chuyển</div>
                    <div className="font-bold text-slate-900">
                      {detail.confirmedByStaffName || detail.confirmedByStaffId || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 5: Chứng từ & Liên kết sổ cái */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-slate-700" />
                  <span>5. Chứng từ &amp; Liên kết sổ cái</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-7 space-y-1.5 text-[11.5px]">
                    <div>
                      Mã tham chiếu NH (FT / Bank Ref):{' '}
                      <strong className="font-mono text-slate-900">
                        {detail.externalBankReference || '—'}
                      </strong>
                    </div>
                    <div>
                      Mã bút toán sổ cái Ví (Wallet Tx):{' '}
                      <strong className="font-mono text-slate-800">
                        {detail.walletTransactionId || '—'}
                      </strong>
                    </div>
                    <div>
                      Thời điểm chuyển khoản:{' '}
                      <strong>
                        {detail.transferredAt
                          ? new Date(detail.transferredAt).toLocaleString('vi-VN')
                          : '—'}
                      </strong>
                    </div>
                    {detail.transferDescription && (
                      <div>
                        Nội dung ghi nhận:{' '}
                        <span className="text-slate-700">{detail.transferDescription}</span>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5">
                    {loadingEvidence ? (
                      <div className="p-3 rounded-lg bg-slate-50 text-slate-500 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Đang tải ảnh biên lai...</span>
                      </div>
                    ) : evidenceBlobUrl ? (
                      <button
                        type="button"
                        onClick={() => setZoomedImageUrl(evidenceBlobUrl)}
                        className="group relative rounded-xl overflow-hidden border border-slate-300 bg-white cursor-zoom-in"
                      >
                        <img
                          src={evidenceBlobUrl}
                          alt="Biên lai chuyển khoản"
                          className="w-36 h-36 object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[10px] font-bold py-1 text-center">
                          Bấm để phóng to
                        </span>
                      </button>
                    ) : (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-400 italic">
                        Không có ảnh biên lai chuyển khoản đính kèm.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 6: Đối soát thủ công (Admin) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>6. Đối soát thủ công (Admin)</span>
                  </h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                      getReconciliationMeta(detail.reconciliationStatus).badgeClass
                    }`}
                  >
                    {getReconciliationMeta(detail.reconciliationStatus).label}
                  </span>
                </div>

                {(detail.reconciledByName || detail.reconciledAt || detail.reconciliationNote) && (
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] space-y-0.5 text-slate-700">
                    <div>
                      Người đối soát gần nhất:{' '}
                      <strong>{detail.reconciledByName || detail.reconciledBy || '—'}</strong> ·{' '}
                      {detail.reconciledAt
                        ? new Date(detail.reconciledAt).toLocaleString('vi-VN')
                        : '—'}
                    </div>
                    {detail.reconciliationNote && (
                      <div>
                        Ghi chú đối soát: <strong>{detail.reconciliationNote}</strong>
                      </div>
                    )}
                  </div>
                )}

                <div className="p-2.5 rounded-lg bg-indigo-50/80 border border-indigo-200 text-[11px] text-indigo-950 flex items-start gap-2">
                  <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                  <span>
                    Lưu ý quan trọng: Đối soát thủ công của Admin chỉ phục vụ kế toán và truy vết
                    nguồn tiền nội bộ — <strong>không làm thay đổi số dư ví</strong> và{' '}
                    <strong>không ảnh hưởng thời hạn 48 giờ</strong> xác nhận/khiếu nại của người
                    dùng.
                  </span>
                </div>

                {!detail.sourceAccountId && detail.transactionStatus !== 'CANCELLED' && (
                  <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2.5">
                    <div className="text-[11px] text-amber-950 font-semibold flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        Giao dịch chưa có tài khoản nguồn SecondLife (Chưa ghi nhận nguồn), do đó
                        chưa thể chuyển sang trạng thái Đã đối soát. Admin có thể gán bổ sung tài
                        khoản nguồn bên dưới (bắt buộc nhập lý do kiểm toán):
                      </span>
                    </div>

                    {assignError && (
                      <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{assignError}</span>
                      </div>
                    )}

                    <form onSubmit={handleSubmitAssignSourceAccount} className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-amber-950 mb-1">
                            Chọn tài khoản nguồn SecondLife <span className="text-rose-500">*</span>
                          </label>
                          <select
                            value={assignSourceId}
                            onChange={(e) => {
                              setAssignSourceId(e.target.value);
                              setAssignError(null);
                            }}
                            className="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="">-- Chọn tài khoản nguồn --</option>
                            {sourceAccounts
                              .filter((acc) => {
                                if (detail.direction === 'OUTFLOW') {
                                  return acc.purpose !== 'INFLOW_ONLY';
                                }
                                return acc.purpose !== 'OUTFLOW_ONLY';
                              })
                              .map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.internalCode} • {acc.bankName} • {acc.accountNumberMasked}
                                  {acc.status === 'INACTIVE' ? ' (Tạm ngưng)' : ''}
                                </option>
                              ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-amber-950 mb-1">
                            Mã tham chiếu NH (tùy chọn)
                          </label>
                          <input
                            type="text"
                            value={assignBankRef}
                            onChange={(e) => setAssignBankRef(e.target.value)}
                            placeholder={detail.externalBankReference || 'VD: FT26120100991'}
                            className="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white font-mono text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-amber-950 mb-1">
                          Lý do gán tài khoản nguồn <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={assignReason}
                          onChange={(e) => {
                            setAssignReason(e.target.value);
                            setAssignError(null);
                          }}
                          placeholder="VD: Đã đối chiếu sao kê MB Bank ngày 02/12 khớp giao dịch rút tiền này"
                          className="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white text-xs"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingAssign}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {submittingAssign ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Gán tài khoản nguồn &amp; Mở khóa đối soát</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {reconcileFormError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{reconcileFormError}</span>
                  </div>
                )}

                <form onSubmit={handleSubmitReconciliation} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Trạng thái đối soát mới
                      </label>
                      <select
                        value={targetReconcileStatus}
                        onChange={(e) => {
                          setTargetReconcileStatus(e.target.value as FundReconciliationStatus);
                          setReconcileFormError(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {RECONCILE_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            disabled={opt.value === 'RECONCILED' && !detail.sourceAccountId}
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Mã tham chiếu sao kê NH (tùy chọn bổ sung)
                      </label>
                      <input
                        type="text"
                        value={reconcileBankRef}
                        onChange={(e) => setReconcileBankRef(e.target.value)}
                        placeholder="VD: FT26120100991"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Lý do đối soát{' '}
                      {targetReconcileStatus !== 'RECONCILED' && (
                        <span className="text-rose-500">* (Bắt buộc)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={reconcileReason}
                      onChange={(e) => {
                        setReconcileReason(e.target.value);
                        if (reconcileFormError) setReconcileFormError(null);
                      }}
                      placeholder="VD: Đã khớp sao kê Vietcombank ngày 01/12/2026..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Ghi chú kế toán bổ sung
                    </label>
                    <textarea
                      rows={2}
                      value={reconcileNote}
                      onChange={(e) => setReconcileNote(e.target.value)}
                      placeholder="Ghi chú chi tiết về chứng từ, chênh lệch hoặc hướng xử lý..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        submittingReconcile ||
                        (targetReconcileStatus === 'RECONCILED' && !detail.sourceAccountId)
                      }
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {submittingReconcile ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Lưu kết quả đối soát</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Section 7: Lịch sử đối soát */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <History className="w-4 h-4 text-slate-700" />
                  <span>7. Lịch sử đối soát (Bất biến)</span>
                </h4>
                {!detail.history || detail.history.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic">
                    Chưa có bản ghi lịch sử đối soát.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detail.history.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 font-bold text-slate-800">
                            <span>{item.action}</span>
                            <span className="font-mono text-[10.5px] text-slate-500">
                              ({item.oldReconciliationStatus || 'INIT'} {'->'}{' '}
                              {item.newReconciliationStatus})
                            </span>
                          </div>
                          <span className="font-mono text-[10.5px] text-slate-500">
                            {item.createdAt
                              ? new Date(item.createdAt).toLocaleString('vi-VN')
                              : '—'}
                          </span>
                        </div>
                        {item.reason && (
                          <div className="text-[11px] text-slate-700">Lý do: {item.reason}</div>
                        )}
                        <div className="text-[10.5px] text-slate-500">
                          Thực hiện bởi:{' '}
                          <strong>{item.actorName || item.actorId || 'Hệ thống'}</strong>
                          {item.actorRole ? ` (${item.actorRole})` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for zoomed receipt */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setZoomedImageUrl(null)}
        >
          <img
            src={zoomedImageUrl}
            alt="Ảnh biên lai phóng to"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
