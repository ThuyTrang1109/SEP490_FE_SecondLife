import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { formatShippingLeg } from '../../utils/lalamoveVehicle';
import { formatShipmentStatusLabel } from '../../utils/enumLabels';
import {
  Truck,
  CreditCard,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  RefreshCw,
  RotateCcw,
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Info,
  X,
  FileText,
  Split,
  Receipt,
  ShieldCheck,
  Zap,
  Building2,
  Ban,
} from 'lucide-react';
import {
  adminFinanceAnalyticsService,
  LalamoveExpenseSummaryResponse,
  ShipmentExpenseItemResponse,
  LalamovePaymentResponse,
  LalamovePaymentModel,
  LalamoveAllocationItemRequest,
  LALAMOVE_PAYMENT_MODEL_LABELS,
} from '../../services/adminFinanceAnalyticsService';
import {
  fundSourceService,
  PlatformFundSourceAccountResponse,
  getReconciliationMeta,
} from '../../services/fundSourceService';
import { formatVND } from '../../utils/translations';
import { isValidUUID } from '../../utils/negotiationHelper';

export interface AdminLalamoveExpensePanelProps {
  onNotice?: (msg: string) => void;
}

type LalamoveSubTab = 'shipments' | 'payments';

interface DraftAllocationRow {
  rowKey: string;
  shipmentId: string;
  allocatedAmount: string;
  note: string;
}

function getPaymentStateMeta(state?: string | null) {
  switch ((state || '').toUpperCase()) {
    case 'PAID':
      return {
        label: 'Đã thanh toán',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'PARTIALLY_PAID':
      return {
        label: 'Thanh toán một phần',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    default:
      return {
        label: 'Chưa thanh toán',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
      };
  }
}

function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export const AdminLalamoveExpensePanel: React.FC<AdminLalamoveExpensePanelProps> = ({
  onNotice,
}) => {
  const [subTab, setSubTab] = useState<LalamoveSubTab>('shipments');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Summary & fund sources
  const [summary, setSummary] = useState<LalamoveExpenseSummaryResponse | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [sourceAccounts, setSourceAccounts] = useState<PlatformFundSourceAccountResponse[]>([]);
  const [unpaidShipmentOptions, setUnpaidShipmentOptions] = useState<ShipmentExpenseItemResponse[]>(
    [],
  );

  // Shipments tab state
  const [shipmentSearchInput, setShipmentSearchInput] = useState('');
  const [debouncedShipmentQ, setDebouncedShipmentQ] = useState('');
  const [paymentStateFilter, setPaymentStateFilter] = useState<string>('ALL');
  const [shipments, setShipments] = useState<ShipmentExpenseItemResponse[]>([]);
  const [shipmentsPage, setShipmentsPage] = useState(0);
  const [shipmentsTotalPages, setShipmentsTotalPages] = useState(1);
  const [shipmentsTotalElements, setShipmentsTotalElements] = useState(0);
  const [loadingShipments, setLoadingShipments] = useState(true);
  const [shipmentsError, setShipmentsError] = useState<string | null>(null);

  // Payments tab state
  const [paymentModelFilter, setPaymentModelFilter] = useState<LalamovePaymentModel | 'ALL'>('ALL');
  const [payments, setPayments] = useState<LalamovePaymentResponse[]>([]);
  const [paymentsPage, setPaymentsPage] = useState(0);
  const [paymentsTotalPages, setPaymentsTotalPages] = useState(1);
  const [paymentsTotalElements, setPaymentsTotalElements] = useState(0);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);

  // Create Payment Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createConfirmStep, setCreateConfirmStep] = useState(false);
  const [createModel, setCreateModel] = useState<LalamovePaymentModel>('PREPAID_TOPUP');
  const [createSourceAccountId, setCreateSourceAccountId] = useState('');
  const [createAmount, setCreateAmount] = useState('');
  const [createPaymentDate, setCreatePaymentDate] = useState(() => toLocalDateTimeInput());
  const [createBankRef, setCreateBankRef] = useState('');
  const [createInvoiceNumber, setCreateInvoiceNumber] = useState('');
  const [createProviderLabel, setCreateProviderLabel] = useState('Tài khoản doanh nghiệp vận chuyển');
  const [createEvidenceUrl, setCreateEvidenceUrl] = useState('');
  const [createNote, setCreateNote] = useState('');
  const [createAllocations, setCreateAllocations] = useState<DraftAllocationRow[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Allocate Existing Payment Modal
  const [allocateTarget, setAllocateTarget] = useState<LalamovePaymentResponse | null>(null);
  const [allocateConfirmStep, setAllocateConfirmStep] = useState(false);
  const [allocateRows, setAllocateRows] = useState<DraftAllocationRow[]>([]);
  const [allocateError, setAllocateError] = useState<string | null>(null);
  const [submittingAllocate, setSubmittingAllocate] = useState(false);

  // Cancel Payment Confirmation Modal
  const [cancelTarget, setCancelTarget] = useState<LalamovePaymentResponse | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const pageSize = 15;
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

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedShipmentQ(shipmentSearchInput.trim());
      setShipmentsPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [shipmentSearchInput]);

  const activeOutflowAccounts = useMemo(
    () =>
      sourceAccounts.filter(
        (acc) => acc.status === 'ACTIVE' && acc.purpose !== 'INFLOW_ONLY',
      ),
    [sourceAccounts],
  );

  const loadSummaryAndLookups = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const [sumRes, srcRes, unpaidRes] = await Promise.allSettled([
        adminFinanceAnalyticsService.getLalamoveSummary(
          toStartIso(fromDate),
          toEndIso(toDate),
        ),
        fundSourceService.getAdminFundSources(),
        adminFinanceAnalyticsService.getLalamoveShipments({
          paymentState: 'UNPAID',
          page: 0,
          size: 50,
        }),
      ]);

      if (sumRes.status === 'fulfilled') {
        setSummary(sumRes.value);
      } else {
        setSummaryError(
          (sumRes.reason as any)?.message || 'Không thể tải tổng hợp chi phí vận chuyển.',
        );
      }
      if (srcRes.status === 'fulfilled') {
        setSourceAccounts(srcRes.value || []);
      }
      if (unpaidRes.status === 'fulfilled') {
        setUnpaidShipmentOptions(
          (unpaidRes.value.items || []).filter((s) => Number(s.unpaidAmount || 0) > 0),
        );
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [fromDate, toDate]);

  const loadShipments = useCallback(
    async (targetPage = shipmentsPage) => {
      setLoadingShipments(true);
      setShipmentsError(null);
      try {
        const res = await adminFinanceAnalyticsService.getLalamoveShipments({
          paymentState: paymentStateFilter,
          q: debouncedShipmentQ || undefined,
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
          page: targetPage,
          size: pageSize,
          sort: 'createdAt,desc',
        });
        setShipments(res.items || []);
        setShipmentsPage(res.page);
        setShipmentsTotalPages(Math.max(1, res.totalPages || 1));
        setShipmentsTotalElements(res.totalElements || 0);
      } catch (err: any) {
        setShipmentsError(err?.message || 'Không thể tải danh sách chi phí vận đơn.');
        setShipments([]);
      } finally {
        setLoadingShipments(false);
      }
    },
    [paymentStateFilter, debouncedShipmentQ, fromDate, toDate, shipmentsPage],
  );

  const loadPayments = useCallback(
    async (targetPage = paymentsPage) => {
      setLoadingPayments(true);
      setPaymentsError(null);
      try {
        const res = await adminFinanceAnalyticsService.getLalamovePayments({
          paymentModel: paymentModelFilter,
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
          page: targetPage,
          size: pageSize,
          sort: 'paymentDate,desc',
        });
        setPayments(res.items || []);
        setPaymentsPage(res.page);
        setPaymentsTotalPages(Math.max(1, res.totalPages || 1));
        setPaymentsTotalElements(res.totalElements || 0);
      } catch (err: any) {
        setPaymentsError(err?.message || 'Không thể tải danh sách chứng từ thanh toán vận chuyển.');
        setPayments([]);
      } finally {
        setLoadingPayments(false);
      }
    },
    [paymentModelFilter, fromDate, toDate, paymentsPage],
  );

  useEffect(() => {
    void loadSummaryAndLookups();
  }, [loadSummaryAndLookups]);

  useEffect(() => {
    if (subTab === 'shipments') {
      void loadShipments(shipmentsPage);
    }
  }, [subTab, loadShipments, shipmentsPage]);

  useEffect(() => {
    if (subTab === 'payments') {
      void loadPayments(paymentsPage);
    }
  }, [subTab, loadPayments, paymentsPage]);

  const handleRefreshAll = () => {
    void loadSummaryAndLookups();
    if (subTab === 'shipments') {
      void loadShipments(shipmentsPage);
    } else {
      void loadPayments(paymentsPage);
    }
  };

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setShipmentSearchInput('');
    setDebouncedShipmentQ('');
    setPaymentStateFilter('ALL');
    setPaymentModelFilter('ALL');
    setShipmentsPage(0);
    setPaymentsPage(0);
  };

  const openCreateModal = () => {
    setCreateModel('PREPAID_TOPUP');
    setCreateSourceAccountId(activeOutflowAccounts[0]?.id || '');
    setCreateAmount('');
    setCreatePaymentDate(toLocalDateTimeInput());
    setCreateBankRef('');
    setCreateInvoiceNumber('');
    setCreateProviderLabel('Tài khoản doanh nghiệp vận chuyển');
    setCreateEvidenceUrl('');
    setCreateNote('');
    setCreateAllocations([]);
    setCreateError(null);
    setCreateConfirmStep(false);
    setShowCreateModal(true);
  };

  const addDraftRow = (
    setter: React.Dispatch<React.SetStateAction<DraftAllocationRow[]>>,
  ) => {
    setter((prev) => [
      ...prev,
      {
        rowKey: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        shipmentId: '',
        allocatedAmount: '',
        note: '',
      },
    ]);
  };

  const parseAndValidateAllocations = (
    rows: DraftAllocationRow[],
    maxAmount: number,
    requireAtLeastOne: boolean,
  ): { items: LalamoveAllocationItemRequest[]; error?: string } => {
    const nonEmpty = rows.filter(
      (r) => r.shipmentId.trim() !== '' || r.allocatedAmount.trim() !== '',
    );
    if (requireAtLeastOne && nonEmpty.length === 0) {
      return { items: [], error: 'Vui lòng thêm ít nhất 1 vận đơn để phân bổ.' };
    }

    let sum = 0;
    const seen = new Set<string>();
    const items: LalamoveAllocationItemRequest[] = [];

    for (let i = 0; i < nonEmpty.length; i++) {
      const row = nonEmpty[i];
      const sid = row.shipmentId.trim();
      if (!isValidUUID(sid)) {
        return {
          items: [],
          error: `Dòng phân bổ #${i + 1}: Mã vận đơn (shipmentId) phải là UUID hợp lệ.`,
        };
      }
      if (seen.has(sid)) {
        return {
          items: [],
          error: `Dòng phân bổ #${i + 1}: Vận đơn bị trùng lặp trong cùng lần phân bổ.`,
        };
      }
      seen.add(sid);

      const amt = Number(row.allocatedAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return {
          items: [],
          error: `Dòng phân bổ #${i + 1}: Số tiền phân bổ phải lớn hơn 0.`,
        };
      }
      sum += amt;
      items.push({
        shipmentId: sid,
        allocatedAmount: amt,
        note: row.note.trim() || undefined,
      });
    }

    if (sum > maxAmount + 0.001) {
      return {
        items: [],
        error: `Tổng số tiền phân bổ (${formatVND(sum)}) vượt quá hạn mức cho phép (${formatVND(
          maxAmount,
        )}).`,
      };
    }

    return { items };
  };

  const handleValidateCreateStep = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!createSourceAccountId) {
      setCreateError('Vui lòng chọn Tài khoản nguồn chi trả SecondLife đang hoạt động.');
      return;
    }
    const numericAmount = Number(createAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setCreateError('Số tiền thanh toán phải lớn hơn 0.');
      return;
    }
    if (!createPaymentDate) {
      setCreateError('Vui lòng chọn ngày giờ thanh toán.');
      return;
    }

    const { error: allocErr } = parseAndValidateAllocations(
      createAllocations,
      numericAmount,
      false,
    );
    if (allocErr) {
      setCreateError(allocErr);
      return;
    }

    setCreateConfirmStep(true);
  };

  const handleSubmitCreatePayment = async () => {
    const numericAmount = Number(createAmount);
    const { items, error: allocErr } = parseAndValidateAllocations(
      createAllocations,
      numericAmount,
      false,
    );
    if (allocErr) {
      setCreateError(allocErr);
      setCreateConfirmStep(false);
      return;
    }

    setSubmittingCreate(true);
    setCreateError(null);
    try {
      const paymentIso = new Date(createPaymentDate).toISOString();
      const saved = await adminFinanceAnalyticsService.recordLalamovePayment({
        paymentModel: createModel,
        sourceAccountId: createSourceAccountId,
        amount: numericAmount,
        paymentDate: paymentIso,
        providerAccountLabel: createProviderLabel.trim() || undefined,
        externalBankReference: createBankRef.trim() || undefined,
        invoiceNumber: createInvoiceNumber.trim() || undefined,
        evidenceUrl: createEvidenceUrl.trim() || undefined,
        note: createNote.trim() || undefined,
        allocations: items.length > 0 ? items : undefined,
      });

      setShowCreateModal(false);
      onNotice?.(
        `Đã ghi nhận chứng từ thanh toán vận chuyển ${saved.paymentCode} (${formatVND(
          Number(saved.amount),
        )}) và đồng bộ vào Dòng tiền thực chi.`,
      );
      void loadSummaryAndLookups();
      void loadShipments(shipmentsPage);
      void loadPayments(0);
      setSubTab('payments');
    } catch (err: any) {
      setCreateError(err?.message || 'Ghi nhận thanh toán vận chuyển thất bại.');
      setCreateConfirmStep(false);
    } finally {
      setSubmittingCreate(false);
    }
  };

  const openAllocateModal = (payment: LalamovePaymentResponse) => {
    setAllocateTarget(payment);
    setAllocateConfirmStep(false);
    setAllocateError(null);
    setAllocateRows([
      {
        rowKey: `${Date.now()}-init`,
        shipmentId: '',
        allocatedAmount: '',
        note: '',
      },
    ]);
  };

  const handleValidateAllocateStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocateTarget) return;
    setAllocateError(null);
    const maxRem = Number(allocateTarget.unallocatedAmount || 0);
    const { error: allocErr } = parseAndValidateAllocations(allocateRows, maxRem, true);
    if (allocErr) {
      setAllocateError(allocErr);
      return;
    }
    setAllocateConfirmStep(true);
  };

  const handleSubmitAllocate = async () => {
    if (!allocateTarget) return;
    const maxRem = Number(allocateTarget.unallocatedAmount || 0);
    const { items, error: allocErr } = parseAndValidateAllocations(allocateRows, maxRem, true);
    if (allocErr) {
      setAllocateError(allocErr);
      setAllocateConfirmStep(false);
      return;
    }

    setSubmittingAllocate(true);
    setAllocateError(null);
    try {
      const updated = await adminFinanceAnalyticsService.allocateLalamovePayment(
        allocateTarget.id,
        { allocations: items },
      );
      setAllocateTarget(null);
      onNotice?.(
        `Đã phân bổ thành công cho chứng từ ${updated.paymentCode}. Còn chưa phân bổ: ${formatVND(
          Number(updated.unallocatedAmount || 0),
        )}.`,
      );
      void loadSummaryAndLookups();
      void loadShipments(shipmentsPage);
      void loadPayments(paymentsPage);
    } catch (err: any) {
      setAllocateError(err?.message || 'Phân bổ vận đơn thất bại.');
      setAllocateConfirmStep(false);
    } finally {
      setSubmittingAllocate(false);
    }
  };

  const openCancelModal = (payment: LalamovePaymentResponse) => {
    setCancelTarget(payment);
    setCancelReason('');
    setCancelError(null);
  };

  const handleSubmitCancelPayment = async () => {
    if (!cancelTarget) return;
    setSubmittingCancel(true);
    setCancelError(null);
    try {
      const updated = await adminFinanceAnalyticsService.cancelLalamovePayment(
        cancelTarget.id,
        cancelReason.trim() || undefined,
      );
      setCancelTarget(null);
      setCancelReason('');
      onNotice?.(
        `Đã hủy chứng từ thanh toán vận chuyển ${updated?.paymentCode || cancelTarget.paymentCode}.`,
      );
      void loadSummaryAndLookups();
      void loadShipments(shipmentsPage);
      void loadPayments(paymentsPage);
    } catch (err: any) {
      setCancelError(err?.message || 'Hủy chứng từ thanh toán vận chuyển thất bại.');
    } finally {
      setSubmittingCancel(false);
    }
  };

  const createAllocSum = useMemo(
    () =>
      createAllocations.reduce((sum, r) => {
        const v = Number(r.allocatedAmount);
        return sum + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0),
    [createAllocations],
  );

  const allocateRowSum = useMemo(
    () =>
      allocateRows.reduce((sum, r) => {
        const v = Number(r.allocatedAmount);
        return sum + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0),
    [allocateRows],
  );

  const recordedShippingTotal = Number(summary?.totalRecordedShippingExpense ?? 0);
  const actualLalamovePaidTotal = Number(summary?.totalActualLalamovePaid ?? 0);
  const allocatedShippingTotal = Number(summary?.totalAllocatedToShipments ?? 0);
  const coveragePct =
    recordedShippingTotal > 0
      ? Math.min(100, (allocatedShippingTotal / recordedShippingTotal) * 100)
      : 0;
  const roundedCoveragePct = Math.round(coveragePct);

  return (
    <div className="flex flex-col space-y-3">
      {/* Corporate Lalamove Accounting Banner */}
      <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-950 shrink-0">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-extrabold">Mô hình Tài khoản Doanh nghiệp Vận chuyển:</span> Phí cước
            vận đơn ghi nhận trên hệ thống (<strong>Recorded Shipping Expense</strong>) tách biệt với
            dòng tiền thực chi ngân hàng (<strong>Actual Bank Outflow</strong>). Tiền chỉ được tính
            là thực chi ra ngân hàng khi Admin ghi nhận chứng từ thanh toán / nạp ví đơn vị vận chuyển từ Tài
            khoản nguồn SecondLife.
            {summary?.paymentModelNote && (
              <span className="block text-[11px] text-amber-900/90 mt-0.5">
                {summary.paymentModelNote}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="px-3.5 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold transition inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-auto shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Ghi nhận thanh toán vận chuyển</span>
        </button>
      </div>

      {/* Date & Refresh Toolbar */}
      <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-600">Kỳ theo dõi:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setShipmentsPage(0);
              setPaymentsPage(0);
            }}
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
          />
          <span className="text-slate-400">đến</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setShipmentsPage(0);
              setPaymentsPage(0);
            }}
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Đặt lại</span>
          </button>
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loadingSummary || loadingShipments || loadingPayments}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3 h-3 text-[#c34c36] ${
                loadingSummary || loadingShipments || loadingPayments ? 'animate-spin' : ''
              }`}
            />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {summaryError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{summaryError}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 shrink-0">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-slate-700" />
              <span>Tổng chi phí cước ghi nhận</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-slate-950">
            {formatVND(Number(summary?.totalRecordedShippingExpense ?? 0))}
          </div>
          <div className="text-[10.5px] text-slate-600">
            Đã phân bổ vào vận đơn:{' '}
            <strong className="font-mono">
              {formatVND(Number(summary?.totalAllocatedToShipments ?? 0))}
            </strong>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Đã thanh toán thực tế vận chuyển</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-emerald-950">
            {formatVND(Number(summary?.totalActualLalamovePaid ?? 0))}
          </div>
          <div className="text-[10.5px] text-emerald-800/85">
            Chứng từ chờ đối soát:{' '}
            <strong className="font-mono">{summary?.pendingReconciliationCount ?? 0}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-800">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Chi phí chưa thanh toán</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-rose-950">
            {formatVND(Number(summary?.totalUnpaidShippingExpense ?? 0))}
          </div>
          <div className="text-[10.5px] text-rose-800/85">
            Tổng phần cước vận đơn chưa được phân bổ chứng từ chi
          </div>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800">
            <span className="flex items-center gap-1.5">
              <Split className="w-3.5 h-3.5" />
              <span>Nạp trước chưa phân bổ</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-indigo-950">
            {formatVND(Number(summary?.unallocatedPrepaidAmount ?? 0))}
          </div>
          <div className="text-[10.5px] text-indigo-800/85">
            Số dư chứng từ đã chi sẵn sàng phân bổ cho vận đơn mới
          </div>
        </div>
      </div>

      {/* Tiến độ thanh toán cước Lalamove Progress Bar Card */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold text-slate-900">
                Tiến độ thanh toán cước vận chuyển
              </h3>
              <p className="text-[10.5px] text-slate-500">
                Tỷ lệ chi phí vận đơn đã được phân bổ chứng từ chi so với tổng cước vận đơn ghi nhận
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-bold text-slate-700">
              <strong className="text-emerald-700">{formatVND(allocatedShippingTotal)}</strong>
              {' / '}
              <span>{formatVND(recordedShippingTotal)}</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-extrabold border ${
                coveragePct >= 100
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : coveragePct > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {roundedCoveragePct}%
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/60">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                coveragePct >= 100
                  ? 'bg-emerald-500'
                  : coveragePct >= 50
                    ? 'bg-indigo-500'
                    : 'bg-amber-500'
              }`}
              style={{ width: `${coveragePct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
            <span>
              Đã chi thực tế vận chuyển:{' '}
              <strong className="font-mono text-slate-800">
                {formatVND(actualLalamovePaidTotal)}
              </strong>
            </span>
            <span>
              Còn chưa thanh toán:{' '}
              <strong className="font-mono text-[#c34c36]">
                {formatVND(Number(summary?.totalUnpaidShippingExpense ?? 0))}
              </strong>
            </span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-950">
          <div className="flex items-start gap-2">
            <Zap className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>Chế độ Sandbox tự động thanh toán theo chuyến (PER_TRIP):</strong> Khi vận đơn
              vận chuyển giao thành công (DELIVERED), hệ thống tự động sinh chứng từ chi và phân bổ
              cước tương ứng vào dòng tiền thực ra ngân hàng.
            </span>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[10.5px] font-mono font-bold text-emerald-900 shrink-0">
            <Building2 className="w-3 h-3 text-emerald-600" />
            <span>Tài khoản nguồn mặc định: SL-LALAMOVE-PAY</span>
          </span>
        </div>
      </div>

      {/* Sub-tabs & Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setSubTab('shipments')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'shipments'
                ? 'bg-[#24263e] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Chi phí vận đơn (Shipments)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payments')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'payments'
                ? 'bg-[#24263e] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Chứng từ thanh toán vận chuyển (Bank Outflow)</span>
          </button>
        </div>

        {subTab === 'shipments' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={shipmentSearchInput}
                onChange={(e) => setShipmentSearchInput(e.target.value)}
                placeholder="Tìm mã vận đơn, Order ID..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#24263e]"
              />
              {shipmentSearchInput && (
                <button
                  type="button"
                  onClick={() => setShipmentSearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              value={paymentStateFilter}
              onChange={(e) => {
                setPaymentStateFilter(e.target.value);
                setShipmentsPage(0);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Mọi trạng thái thanh toán</option>
              <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
              <option value="PARTIALLY_PAID">Thanh toán một phần</option>
              <option value="PAID">Đã thanh toán (PAID)</option>
            </select>
          </div>
        ) : (
          <select
            value={paymentModelFilter}
            onChange={(e) => {
              setPaymentModelFilter(e.target.value as LalamovePaymentModel | 'ALL');
              setPaymentsPage(0);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">Mọi mô hình thanh toán</option>
            {(Object.keys(LALAMOVE_PAYMENT_MODEL_LABELS) as LalamovePaymentModel[]).map((m) => (
              <option key={m} value={m}>
                {LALAMOVE_PAYMENT_MODEL_LABELS[m]}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Sub-tab 1: Shipments Table */}
      {subTab === 'shipments' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          {shipmentsError && (
            <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{shipmentsError}</span>
            </div>
          )}
          {loadingShipments ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
              <span className="text-xs font-semibold">Đang tải danh sách chi phí vận đơn...</span>
            </div>
          ) : shipments.length === 0 ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-1.5">
              <FileText className="w-8 h-8 text-slate-300" />
              <div className="text-xs font-bold text-slate-600">
                Không có vận đơn nào phù hợp bộ lọc
              </div>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Mã vận đơn / ĐVVC</th>
                    <th className="py-2.5 px-3">Đơn hàng</th>
                    <th className="py-2.5 px-3">Chặng &amp; Trạng thái</th>
                    <th className="py-2.5 px-3 text-right">Báo giá / Thực tế / Hiệu lực</th>
                    <th className="py-2.5 px-3 text-right">Đã phân bổ chi</th>
                    <th className="py-2.5 px-3 text-right">Chưa thanh toán</th>
                    <th className="py-2.5 px-3">Trạng thái chi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipments.map((s) => {
                    const pMeta = getPaymentStateMeta(s.paymentState);
                    return (
                      <tr key={s.shipmentId} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono">
                          <div className="font-bold text-slate-900">
                            {s.orderCode || s.clientOrderCode || s.shipmentId.slice(0, 8)}
                          </div>
                          <div className="text-[10px] text-slate-500" title={s.shipmentId}>
                            ID: {s.shipmentId.slice(0, 8)}...
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-indigo-800">
                          {s.orderId ? (
                            <span title={s.orderId}>#{s.orderId.slice(0, 8)}</span>
                          ) : s.inspectionOrderId ? (
                            <span title={s.inspectionOrderId}>
                              INSP #{s.inspectionOrderId.slice(0, 8)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{s.leg ? formatShippingLeg(s.leg) : '—'}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatShipmentStatusLabel(s.status || s.providerStatus)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono">
                          <div className="font-black text-slate-900">
                            {formatVND(Number(s.effectiveFee ?? 0))}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Báo giá: {formatVND(Number(s.quotedFee ?? 0))}
                            {s.actualFee != null
                              ? ` · Thực tế: ${formatVND(Number(s.actualFee))}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-bold text-emerald-700">
                          {formatVND(Number(s.allocatedPaidAmount ?? 0))}
                          {s.linkedPaymentCodes && s.linkedPaymentCodes.length > 0 && (
                            <div className="text-[9.5px] text-slate-500 font-normal">
                              {s.linkedPaymentCodes.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-bold text-[#c34c36]">
                          {formatVND(Number(s.unpaidAmount ?? 0))}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${pMeta.badgeClass}`}
                          >
                            {pMeta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              Tổng <strong>{shipmentsTotalElements}</strong> vận đơn
            </span>
            <div className="flex items-center gap-1.5">
              <span>
                Trang <strong>{shipmentsPage + 1}</strong> / <strong>{shipmentsTotalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setShipmentsPage((p) => Math.max(0, p - 1))}
                disabled={shipmentsPage === 0 || loadingShipments}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShipmentsPage((p) => Math.min(shipmentsTotalPages - 1, p + 1))}
                disabled={shipmentsPage >= shipmentsTotalPages - 1 || loadingShipments}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Payments Table */}
      {subTab === 'payments' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          {paymentsError && (
            <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{paymentsError}</span>
            </div>
          )}
          {loadingPayments ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
              <span className="text-xs font-semibold">Đang tải chứng từ thanh toán vận chuyển...</span>
            </div>
          ) : payments.length === 0 ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-1.5">
              <Receipt className="w-8 h-8 text-slate-300" />
              <div className="text-xs font-bold text-slate-600">
                Chưa có chứng từ thanh toán vận chuyển nào được ghi nhận
              </div>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Mã chứng từ / Ngày chi</th>
                    <th className="py-2.5 px-3">Mô hình &amp; Ref NH</th>
                    <th className="py-2.5 px-3">Tài khoản nguồn chi</th>
                    <th className="py-2.5 px-3 text-right">Tổng tiền chi</th>
                    <th className="py-2.5 px-3 text-right">Đã phân bổ / Còn lại</th>
                    <th className="py-2.5 px-3">Đối soát</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => {
                    const recMeta = getReconciliationMeta(p.reconciliationStatus);
                    const statusUpper = (p.status || 'RECORDED').toUpperCase();
                    const isRecorded = statusUpper === 'RECORDED';
                    const isCancelled = statusUpper === 'CANCELLED';
                    const hasUnallocated = isRecorded && Number(p.unallocatedAmount || 0) > 0;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono">
                          <div className="font-bold text-slate-900">{p.paymentCode}</div>
                          <div className="text-[10px] text-slate-500">
                            {p.paymentDate ? new Date(p.paymentDate).toLocaleString('vi-VN') : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 max-w-[200px]">
                          <div className="font-semibold text-slate-800">
                            {LALAMOVE_PAYMENT_MODEL_LABELS[p.paymentModel] || p.paymentModel}
                          </div>
                          {p.paymentModel === 'PER_TRIP' && (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <Zap className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                <span>Tự động theo chuyến</span>
                              </span>
                            </div>
                          )}
                          {p.externalBankReference && (
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              Ref: {p.externalBankReference}
                            </div>
                          )}
                          {p.invoiceNumber && (
                            <div className="text-[10px] font-mono text-indigo-700 truncate">
                              HĐ: {p.invoiceNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">
                            {p.sourceAccountCode || '—'}
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            {p.sourceBankName} · {p.sourceAccountNumberMasked}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-black text-[#c34c36]">
                          -{formatVND(Number(p.amount ?? 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono">
                          <div className="text-emerald-700 font-bold">
                            Đã PB: {formatVND(Number(p.allocatedAmount ?? 0))}
                          </div>
                          <div className="text-[10.5px] text-indigo-700 font-semibold">
                            Còn lại: {formatVND(Number(p.unallocatedAmount ?? 0))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${recMeta.badgeClass}`}
                          >
                            {recMeta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isCancelled ? (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-300 text-[10px] font-bold inline-flex items-center gap-1">
                                <Ban className="w-3 h-3" />
                                <span>Đã hủy</span>
                              </span>
                            ) : (
                              <>
                                {hasUnallocated ? (
                                  <button
                                    type="button"
                                    onClick={() => openAllocateModal(p)}
                                    className="px-2.5 py-1 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Split className="w-3 h-3" />
                                    <span>Phân bổ vận đơn</span>
                                  </button>
                                ) : (
                                  <span className="text-[10.5px] text-emerald-700 font-bold inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Đã phân bổ hết</span>
                                  </span>
                                )}
                                {isRecorded && (
                                  <button
                                    type="button"
                                    onClick={() => openCancelModal(p)}
                                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                    title="Hủy chứng từ thanh toán vận chuyển"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Hủy chứng từ</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              Tổng <strong>{paymentsTotalElements}</strong> chứng từ
            </span>
            <div className="flex items-center gap-1.5">
              <span>
                Trang <strong>{paymentsPage + 1}</strong> / <strong>{paymentsTotalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPaymentsPage((p) => Math.max(0, p - 1))}
                disabled={paymentsPage === 0 || loadingPayments}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPaymentsPage((p) => Math.min(paymentsTotalPages - 1, p + 1))}
                disabled={paymentsPage >= paymentsTotalPages - 1 || loadingPayments}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Ghi nhận thanh toán Lalamove (with Confirmation Step) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base">
                  Ghi nhận thanh toán / nạp ví vận chuyển
                </h3>
                <p className="text-[11px] text-white/75 mt-0.5">
                  Tạo chứng từ chi thực tế từ Tài khoản nguồn SecondLife và đồng bộ sang Dòng tiền
                  thực chi (Bank Outflow)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              {!createConfirmStep ? (
                <form id="create-lalamove-form" onSubmit={handleValidateCreateStep} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Mô hình thanh toán <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={createModel}
                        onChange={(e) => setCreateModel(e.target.value as LalamovePaymentModel)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {(Object.keys(LALAMOVE_PAYMENT_MODEL_LABELS) as LalamovePaymentModel[]).map(
                          (m) => (
                            <option key={m} value={m}>
                              {LALAMOVE_PAYMENT_MODEL_LABELS[m]}
                            </option>
                          ),
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Tài khoản nguồn chi trả <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={createSourceAccountId}
                        onChange={(e) => setCreateSourceAccountId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="">-- Chọn tài khoản nguồn SecondLife --</option>
                        {activeOutflowAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.internalCode} · {acc.bankName} · {acc.accountNumberMasked}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Số tiền thực chi (VND) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={createAmount}
                        onChange={(e) => setCreateAmount(e.target.value)}
                        placeholder="VD: 5000000"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Ngày giờ thanh toán thực tế <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="datetime-local"
                        value={createPaymentDate}
                        onChange={(e) => setCreatePaymentDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Mã tham chiếu ngân hàng (FT / Bank Ref)
                      </label>
                      <input
                        type="text"
                        value={createBankRef}
                        onChange={(e) => setCreateBankRef(e.target.value)}
                        placeholder="VD: FT26120188991"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Số hóa đơn vận chuyển (Invoice No)
                      </label>
                      <input
                        type="text"
                        value={createInvoiceNumber}
                        onChange={(e) => setCreateInvoiceNumber(e.target.value)}
                        placeholder="VD: INV-LLM-2026-12"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nhãn tài khoản đơn vị vận chuyển doanh nghiệp
                      </label>
                      <input
                        type="text"
                        value={createProviderLabel}
                        onChange={(e) => setCreateProviderLabel(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        URL chứng từ / biên lai (tùy chọn)
                      </label>
                      <input
                        type="url"
                        value={createEvidenceUrl}
                        onChange={(e) => setCreateEvidenceUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ghi chú kế toán</label>
                    <textarea
                      rows={2}
                      value={createNote}
                      onChange={(e) => setCreateNote(e.target.value)}
                      placeholder="Ghi chú đợt nạp ví hoặc danh sách chuyến..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  {/* Optional 1-to-N Shipment Allocations */}
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-slate-900">
                          Phân bổ ngay cho vận đơn (tùy chọn)
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          Tổng phân bổ ({formatVND(createAllocSum)}) không được vượt quá số tiền
                          thanh toán ({formatVND(Number(createAmount) || 0)}).
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => addDraftRow(setCreateAllocations)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Thêm vận đơn</span>
                      </button>
                    </div>

                    {createAllocations.map((row) => (
                      <div
                        key={row.rowKey}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-slate-200"
                      >
                        <div className="sm:col-span-6">
                          {unpaidShipmentOptions.length > 0 ? (
                            <select
                              value={row.shipmentId}
                              onChange={(e) => {
                                const sid = e.target.value;
                                const matched = unpaidShipmentOptions.find(
                                  (u) => u.shipmentId === sid,
                                );
                                setCreateAllocations((prev) =>
                                  prev.map((r) =>
                                    r.rowKey === row.rowKey
                                      ? {
                                          ...r,
                                          shipmentId: sid,
                                          allocatedAmount:
                                            r.allocatedAmount ||
                                            (matched ? String(matched.unpaidAmount) : ''),
                                        }
                                      : r,
                                  ),
                                );
                              }}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-mono"
                            >
                              <option value="">-- Chọn vận đơn chưa thanh toán --</option>
                              {unpaidShipmentOptions.map((u) => (
                                <option key={u.shipmentId} value={u.shipmentId}>
                                  {(u.orderCode || u.shipmentId.slice(0, 8))} · Còn{' '}
                                  {formatVND(Number(u.unpaidAmount))}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={row.shipmentId}
                              onChange={(e) =>
                                setCreateAllocations((prev) =>
                                  prev.map((r) =>
                                    r.rowKey === row.rowKey
                                      ? { ...r, shipmentId: e.target.value }
                                      : r,
                                  ),
                                )
                              }
                              placeholder="UUID vận đơn (shipmentId)"
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-mono"
                            />
                          )}
                        </div>
                        <div className="sm:col-span-3">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={row.allocatedAmount}
                            onChange={(e) =>
                              setCreateAllocations((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey
                                    ? { ...r, allocatedAmount: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            placeholder="Số tiền PB"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={row.note}
                            onChange={(e) =>
                              setCreateAllocations((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey ? { ...r, note: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Ghi chú"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px]"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setCreateAllocations((prev) =>
                                prev.filter((r) => r.rowKey !== row.rowKey),
                              )
                            }
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Xóa dòng"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </form>
              ) : (
                /* Confirmation Step */
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                  <div className="flex items-center gap-2 font-extrabold text-amber-950 text-sm">
                    <ShieldCheck className="w-5 h-5 text-amber-700" />
                    <span>Xác nhận ghi nhận chứng từ chi vận chuyển</span>
                  </div>
                  <p className="text-amber-900">
                    Thao tác này sẽ tạo một bản ghi <strong>Actual Bank Outflow</strong> trong lịch
                    sử dòng tiền thực tế của SecondLife. Vui lòng kiểm tra kỹ thông tin:
                  </p>
                  <div className="bg-white rounded-xl border border-amber-200 p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mô hình thanh toán:</span>
                      <strong>{LALAMOVE_PAYMENT_MODEL_LABELS[createModel]}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Số tiền thực chi:</span>
                      <strong className="font-mono text-[#c34c36] text-sm">
                        {formatVND(Number(createAmount) || 0)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Ngày thanh toán:</span>
                      <strong className="font-mono">
                        {new Date(createPaymentDate).toLocaleString('vi-VN')}
                      </strong>
                    </div>
                    {createBankRef && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Mã tham chiếu NH:</span>
                        <strong className="font-mono">{createBankRef}</strong>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500">Phân bổ ngay:</span>
                      <strong className="font-mono">
                        {formatVND(createAllocSum)} ({createAllocations.filter((r) => r.shipmentId).length} vận đơn)
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              {!createConfirmStep ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    form="create-lalamove-form"
                    className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold cursor-pointer"
                  >
                    Tiếp tục xác nhận
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={submittingCreate}
                    onClick={() => setCreateConfirmStep(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Quay lại chỉnh sửa
                  </button>
                  <button
                    type="button"
                    disabled={submittingCreate}
                    onClick={() => void handleSubmitCreatePayment()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {submittingCreate ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Xác nhận ghi nhận chi</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Phân bổ vận đơn cho chứng từ hiện có */}
      {allocateTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base font-mono">
                  Phân bổ vận đơn — {allocateTarget.paymentCode}
                </h3>
                <p className="text-[11px] text-white/75 mt-0.5">
                  Số dư chưa phân bổ:{' '}
                  <strong className="text-[#fce5da]">
                    {formatVND(Number(allocateTarget.unallocatedAmount || 0))}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocateTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
              {allocateError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{allocateError}</span>
                </div>
              )}

              {!allocateConfirmStep ? (
                <form id="allocate-lalamove-form" onSubmit={handleValidateAllocateStep} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">
                      Tổng phân bổ đợt này:{' '}
                      <strong className="font-mono text-indigo-800">
                        {formatVND(allocateRowSum)}
                      </strong>{' '}
                      / {formatVND(Number(allocateTarget.unallocatedAmount || 0))}
                    </span>
                    <button
                      type="button"
                      onClick={() => addDraftRow(setAllocateRows)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Thêm dòng vận đơn</span>
                    </button>
                  </div>

                  {allocateRows.map((row) => (
                    <div
                      key={row.rowKey}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200"
                    >
                      <div className="sm:col-span-6">
                        {unpaidShipmentOptions.length > 0 ? (
                          <select
                            value={row.shipmentId}
                            onChange={(e) => {
                              const sid = e.target.value;
                              const matched = unpaidShipmentOptions.find(
                                (u) => u.shipmentId === sid,
                              );
                              setAllocateRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey
                                    ? {
                                        ...r,
                                        shipmentId: sid,
                                        allocatedAmount:
                                          r.allocatedAmount ||
                                          (matched ? String(matched.unpaidAmount) : ''),
                                      }
                                    : r,
                                ),
                              );
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono"
                          >
                            <option value="">-- Chọn vận đơn chưa thanh toán --</option>
                            {unpaidShipmentOptions.map((u) => (
                              <option key={u.shipmentId} value={u.shipmentId}>
                                {(u.orderCode || u.shipmentId.slice(0, 8))} · Còn{' '}
                                {formatVND(Number(u.unpaidAmount))}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={row.shipmentId}
                            onChange={(e) =>
                              setAllocateRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey
                                    ? { ...r, shipmentId: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            placeholder="UUID vận đơn (shipmentId)"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono"
                          />
                        )}
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={row.allocatedAmount}
                          onChange={(e) =>
                            setAllocateRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey
                                  ? { ...r, allocatedAmount: e.target.value }
                                  : r,
                              ),
                            )
                          }
                          placeholder="Số tiền PB"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={row.note}
                          onChange={(e) =>
                            setAllocateRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey ? { ...r, note: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="Ghi chú"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px]"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setAllocateRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey))
                          }
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Xóa dòng"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </form>
              ) : (
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <div className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    <span>Xác nhận phân bổ vận đơn</span>
                  </div>
                  <p className="text-indigo-900">
                    Xác nhận phân bổ tổng số tiền{' '}
                    <strong className="font-mono">{formatVND(allocateRowSum)}</strong> từ chứng từ{' '}
                    <strong className="font-mono">{allocateTarget.paymentCode}</strong> vào{' '}
                    <strong>{allocateRows.filter((r) => r.shipmentId).length}</strong> vận đơn?
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              {!allocateConfirmStep ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAllocateTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    form="allocate-lalamove-form"
                    className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold cursor-pointer"
                  >
                    Tiếp tục xác nhận
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={submittingAllocate}
                    onClick={() => setAllocateConfirmStep(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    disabled={submittingAllocate}
                    onClick={() => void handleSubmitAllocate()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {submittingAllocate ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Xác nhận phân bổ</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Xác nhận hủy chứng từ thanh toán Lalamove */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-rose-700 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 shrink-0" />
                <div>
                  <h3 className="font-extrabold text-sm">Hủy chứng từ thanh toán vận chuyển</h3>
                  <p className="text-[11px] text-white/80 font-mono">{cancelTarget.paymentCode}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingCancel}
                onClick={() => setCancelTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Xác nhận hủy chứng từ chi {cancelTarget.paymentCode}?</span>
                </div>
                <p className="text-[11px] text-rose-800/90">
                  Số tiền <strong className="font-mono">{formatVND(Number(cancelTarget.amount ?? 0))}</strong> sẽ
                  được đánh dấu hủy và hoàn đảo các phân bổ vận đơn liên quan (nếu có).
                </p>
              </div>

              {cancelError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{cancelError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Lý do hủy chứng từ (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="VD: Nhập trùng chứng từ hoặc sai số tiền thanh toán..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submittingCancel}
                onClick={() => setCancelTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={submittingCancel}
                onClick={() => void handleSubmitCancelPayment()}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submittingCancel ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Ban className="w-3.5 h-3.5" />
                )}
                <span>Xác nhận hủy chứng từ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
