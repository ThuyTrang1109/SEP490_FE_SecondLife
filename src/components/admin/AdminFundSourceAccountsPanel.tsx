import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  RefreshCw,
  Edit3,
  Power,
  History,
  ArrowRightLeft,
  AlertCircle,
  CheckCircle2,
  X,
  Loader2,
  ShieldCheck,
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
} from 'lucide-react';
import {
  fundSourceService,
  FundFlowSummaryResponse,
  PlatformFundSourceAccountResponse,
  PlatformFundSourceAccountAuditResponse,
  PlatformFundSourceAccountRequest,
  FundSourceAccountType,
  FundSourcePurpose,
  FUND_SOURCE_ACCOUNT_TYPE_LABELS,
  FUND_SOURCE_PURPOSE_LABELS,
} from '../../services/fundSourceService';
import { withdrawalBanks } from '../../services/withdrawalBanks';
import { formatVND } from '../../utils/translations';

export interface AdminFundSourceAccountsPanelProps {
  onViewTransactions: (sourceAccountId: string) => void;
  onNotice?: (msg: string) => void;
}

interface AccountFormState {
  internalCode: string;
  bankCode: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  accountType: FundSourceAccountType;
  purpose: FundSourcePurpose;
  allowStaffWithdrawal: boolean;
  note: string;
  reason: string;
}

const DEFAULT_FORM: AccountFormState = {
  internalCode: '',
  bankCode: '',
  bankName: '',
  accountHolderName: '',
  accountNumber: '',
  accountType: 'PAYOUT',
  purpose: 'OUTFLOW_ONLY',
  allowStaffWithdrawal: true,
  note: '',
  reason: '',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE: 'Tạo mới tài khoản nguồn',
  CREATED: 'Tạo mới tài khoản nguồn',
  UPDATE: 'Cập nhật thông tin',
  UPDATED: 'Cập nhật thông tin',
  STATUS_CHANGED: 'Thay đổi trạng thái',
  ACTIVATE: 'Kích hoạt tài khoản',
  ACTIVATED: 'Kích hoạt tài khoản',
  DEACTIVATE: 'Ngừng sử dụng tài khoản',
  DEACTIVATED: 'Ngừng sử dụng tài khoản',
};

export const AdminFundSourceAccountsPanel: React.FC<AdminFundSourceAccountsPanelProps> = ({
  onViewTransactions,
  onNotice,
}) => {
  const [accounts, setAccounts] = useState<PlatformFundSourceAccountResponse[]>([]);
  const [flowSummary, setFlowSummary] = useState<FundFlowSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<PlatformFundSourceAccountResponse | null>(null);
  const [loadingEditDetail, setLoadingEditDetail] = useState(false);
  const [formState, setFormState] = useState<AccountFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingForm, setSubmittingForm] = useState(false);

  // Status Toggle Modal (mandatory reason, no delete)
  const [statusTarget, setStatusTarget] = useState<PlatformFundSourceAccountResponse | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [submittingStatus, setSubmittingStatus] = useState(false);

  // Audit Log Modal
  const [auditTarget, setAuditTarget] = useState<PlatformFundSourceAccountResponse | null>(null);
  const [audits, setAudits] = useState<PlatformFundSourceAccountAuditResponse[]>([]);
  const [loadingAudits, setLoadingAudits] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, summaryRes] = await Promise.all([
        fundSourceService.getAdminFundSources(),
        fundSourceService.getFundFlowSummary().catch(() => null),
      ]);
      setAccounts(list);
      setFlowSummary(summaryRes);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải danh sách tài khoản nguồn tiền.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openCreateModal = () => {
    setEditingAccount(null);
    setFormState(DEFAULT_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = async (account: PlatformFundSourceAccountResponse) => {
    setEditingAccount(account);
    setFormError(null);
    setIsFormOpen(true);
    setLoadingEditDetail(true);
    try {
      const full = await fundSourceService.getAdminFundSource(account.id);
      setFormState({
        internalCode: full.internalCode || '',
        bankCode: full.bankCode || '',
        bankName: full.bankName || '',
        accountHolderName: full.accountHolderName || '',
        accountNumber: full.accountNumber || '',
        accountType: full.accountType || 'PAYOUT',
        purpose: full.purpose || 'OUTFLOW_ONLY',
        allowStaffWithdrawal: Boolean(full.allowStaffWithdrawal),
        note: full.note || '',
        reason: '',
      });
    } catch (err: any) {
      setFormError(err?.message || 'Không thể tải chi tiết số tài khoản để chỉnh sửa.');
      setFormState({
        internalCode: account.internalCode || '',
        bankCode: account.bankCode || '',
        bankName: account.bankName || '',
        accountHolderName: account.accountHolderName || '',
        accountNumber: account.accountNumber || '',
        accountType: account.accountType || 'PAYOUT',
        purpose: account.purpose || 'OUTFLOW_ONLY',
        allowStaffWithdrawal: Boolean(account.allowStaffWithdrawal),
        note: account.note || '',
        reason: '',
      });
    } finally {
      setLoadingEditDetail(false);
    }
  };

  const handleBankSelect = (bankCode: string) => {
    const matched = withdrawalBanks.find((b) => b.code === bankCode);
    setFormState((prev) => ({
      ...prev,
      bankCode,
      bankName: matched ? matched.name : prev.bankName,
    }));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formState.internalCode.trim() ||
      !formState.bankCode.trim() ||
      !formState.bankName.trim() ||
      !formState.accountHolderName.trim() ||
      !formState.accountNumber.trim()
    ) {
      setFormError('Vui lòng nhập đầy đủ mã nội bộ, ngân hàng, chủ tài khoản và số tài khoản.');
      return;
    }

    setSubmittingForm(true);
    setFormError(null);
    const payload: PlatformFundSourceAccountRequest = {
      internalCode: formState.internalCode.trim().toUpperCase(),
      bankCode: formState.bankCode.trim().toUpperCase(),
      bankName: formState.bankName.trim(),
      accountHolderName: formState.accountHolderName.trim().toUpperCase(),
      accountNumber: formState.accountNumber.replace(/\s+/g, ''),
      accountType: formState.accountType,
      purpose: formState.purpose,
      allowStaffWithdrawal: formState.allowStaffWithdrawal,
      note: formState.note.trim() || undefined,
      reason: formState.reason.trim() || undefined,
    };

    try {
      if (editingAccount) {
        await fundSourceService.updateFundSource(editingAccount.id, payload);
        onNotice?.(`Đã cập nhật tài khoản nguồn ${payload.internalCode}.`);
      } else {
        await fundSourceService.createFundSource(payload);
        onNotice?.(`Đã tạo tài khoản nguồn ${payload.internalCode}.`);
      }
      setIsFormOpen(false);
      await loadAccounts();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu thông tin tài khoản nguồn.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const openStatusModal = (account: PlatformFundSourceAccountResponse) => {
    setStatusTarget(account);
    setStatusReason('');
    setStatusError(null);
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    if (!statusReason.trim()) {
      setStatusError('Vui lòng nhập lý do thay đổi trạng thái tài khoản nguồn.');
      return;
    }
    const nextStatus = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setSubmittingStatus(true);
    setStatusError(null);
    try {
      await fundSourceService.updateFundSourceStatus(statusTarget.id, {
        status: nextStatus,
        reason: statusReason.trim(),
      });
      onNotice?.(
        `Đã chuyển tài khoản ${statusTarget.internalCode} sang trạng thái ${
          nextStatus === 'ACTIVE' ? 'Đang hoạt động' : 'Ngừng sử dụng'
        }.`,
      );
      setStatusTarget(null);
      await loadAccounts();
    } catch (err: any) {
      setStatusError(err?.message || 'Không thể cập nhật trạng thái tài khoản nguồn.');
    } finally {
      setSubmittingStatus(false);
    }
  };

  const openAuditModal = async (account: PlatformFundSourceAccountResponse) => {
    setAuditTarget(account);
    setAudits([]);
    setAuditError(null);
    setLoadingAudits(true);
    try {
      const list = await fundSourceService.getFundSourceAudits(account.id);
      setAudits(list);
    } catch (err: any) {
      setAuditError(err?.message || 'Không thể tải lịch sử thay đổi tài khoản nguồn.');
    } finally {
      setLoadingAudits(false);
    }
  };

  const activeCount = accounts.filter((a) => a.status === 'ACTIVE').length;
  const staffPayoutCount = accounts.filter(
    (a) => a.status === 'ACTIVE' && a.allowStaffWithdrawal,
  ).length;

  return (
    <div className="flex flex-col space-y-3 min-w-0 w-full">
      {/* Top toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
            Tổng tài khoản: <strong className="font-mono">{accounts.length}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
            Đang hoạt động: <strong className="font-mono">{activeCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
            Cho phép Staff chi rút: <strong className="font-mono">{staffPayoutCount}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#c34c36] ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3 py-1.5 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm tài khoản nguồn</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Recorded Fund Flow vs User Wallet Liability Overview */}
      {flowSummary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
          <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2.5">
            <div className="text-[10.5px] font-bold text-emerald-800">Tổng tiền vào ghi nhận</div>
            <div className="text-sm font-black font-mono tabular-nums text-emerald-950 mt-0.5 break-words">
              +{formatVND(Number(flowSummary.actualBankInflow ?? 0))}
            </div>
            <div className="text-[10px] text-emerald-800/80 mt-0.5 leading-snug">
              Nạp ví &amp; thanh toán đơn qua SePay
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-rose-200 bg-rose-50/40 px-3 py-2.5">
            <div className="text-[10.5px] font-bold text-rose-800">Tổng tiền ra ghi nhận</div>
            <div className="text-sm font-black font-mono tabular-nums text-rose-950 mt-0.5 break-words">
              -{formatVND(Number(flowSummary.actualBankOutflow ?? 0))}
            </div>
            <div className="text-[10px] text-rose-800/80 mt-0.5 leading-snug">
              Rút tiền thủ công &amp; chi trả đơn vị vận chuyển
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2.5">
            <div className="text-[10.5px] font-bold text-indigo-800">Dòng tiền ròng ghi nhận</div>
            <div className="text-sm font-black font-mono tabular-nums text-indigo-950 mt-0.5 break-words">
              {formatVND(Number(flowSummary.netBankFlow ?? 0))}
            </div>
            <div className="text-[10px] text-indigo-800/80 mt-0.5 leading-snug">
              Tổng vào − Tổng ra (không phải số dư ngân hàng thời gian thực)
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2.5">
            <div className="text-[10.5px] font-bold text-amber-900">Tổng nghĩa vụ ví người dùng</div>
            <div className="text-sm font-black font-mono tabular-nums text-amber-950 mt-0.5 break-words">
              {formatVND(
                Number(flowSummary.userWalletAvailableTotal ?? 0) +
                  Number(flowSummary.userWalletReservedTotal ?? 0),
              )}
            </div>
            <div className="text-[10px] text-amber-900/80 mt-0.5 leading-snug">
              Khả dụng {formatVND(Number(flowSummary.userWalletAvailableTotal ?? 0))} · Phong tỏa{' '}
              {formatVND(Number(flowSummary.userWalletReservedTotal ?? 0))}
            </div>
          </div>
        </div>
      )}

      {/* Accounts Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
            <span className="text-xs font-semibold">Đang tải danh sách tài khoản nguồn...</span>
          </div>
        ) : accounts.length === 0 ? (
          <div className="p-10 text-center text-slate-500 flex flex-col items-center gap-2">
            <Building2 className="w-9 h-9 text-slate-300" />
            <div className="text-xs font-bold text-slate-700">
              Chưa có tài khoản nguồn tiền SecondLife nào được cấu hình
            </div>
            <p className="text-[11px] text-slate-500 max-w-md">
              Thêm ít nhất một tài khoản nguồn đang hoạt động để Staff chọn khi xác nhận chuyển khoản rút tiền và giúp Admin đối soát dòng tiền.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-1 px-3.5 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm tài khoản nguồn đầu tiên</span>
            </button>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet (< lg): Stacked Responsive Cards */}
            <div className="lg:hidden divide-y divide-slate-100">
              {accounts.map((acc) => {
                const isActive = acc.status === 'ACTIVE';
                return (
                  <div key={acc.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-black text-slate-900 break-all">
                          {acc.internalCode}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700 leading-snug">
                          {acc.bankName} <span className="font-mono text-slate-400">({acc.bankCode})</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {isActive ? 'Đang hoạt động' : 'Tạm ngưng'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase text-slate-400">Số TK &amp; Chủ TK</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">{acc.accountNumberMasked}</div>
                        <div className="text-[11px] font-semibold text-slate-700 uppercase break-words">
                          {acc.accountHolderName}
                        </div>
                        {acc.note && <div className="text-[10px] text-slate-500 mt-0.5 break-words">{acc.note}</div>}
                      </div>

                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase text-slate-400">Loại &amp; Dòng tiền</div>
                        <div className="font-semibold text-slate-800 mt-0.5">
                          {FUND_SOURCE_ACCOUNT_TYPE_LABELS[acc.accountType] || acc.accountType} ·{' '}
                          <span className="font-normal text-slate-600">
                            {FUND_SOURCE_PURPOSE_LABELS[acc.purpose] || acc.purpose}
                          </span>
                        </div>
                        <div className="mt-1 font-mono tabular-nums space-y-0.5">
                          {acc.purpose === 'OUTFLOW_ONLY' ? (
                            <div className="text-rose-700 font-bold">
                              Đã chi: -{formatVND(Number(acc.totalOutflow || 0))}
                            </div>
                          ) : (
                            <>
                              <div className="text-emerald-700 font-bold">
                                Vào: +{formatVND(Number(acc.totalInflow || 0))}
                              </div>
                              <div className="text-rose-700 font-bold">
                                Ra: -{formatVND(Number(acc.totalOutflow || 0))}
                              </div>
                              <div className="text-[10.5px] font-sans text-slate-600">
                                Ròng:{' '}
                                <span className="font-mono font-bold text-indigo-900">
                                  {formatVND(
                                    Number(
                                      acc.netRecordedFlow ??
                                        Number(acc.totalInflow || 0) - Number(acc.totalOutflow || 0),
                                    ),
                                  )}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-800">{acc.transactionCount} GD</span>
                        {acc.allowStaffWithdrawal && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Staff chi rút</span>
                          </span>
                        )}
                        {acc.pendingReconciliationCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold">
                            Chờ ĐS: {acc.pendingReconciliationCount}
                          </span>
                        )}
                        {acc.mismatchCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-bold">
                            Lệch: {acc.mismatchCount}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onViewTransactions(acc.id)}
                          className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>Xem giao dịch</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openEditModal(acc)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openStatusModal(acc)}
                          className={`px-2 py-1 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                            isActive
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{isActive ? 'Ngừng dùng' : 'Bật lại'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openAuditModal(acc)}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3 h-3" />
                          <span>Lịch sử</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop (lg+): Full-Width Fit-to-Screen Table (zero horizontal clipping) */}
            <div className="hidden lg:block w-full">
              <table className="w-full table-auto text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-2.5">Mã / Ngân hàng</th>
                    <th className="py-2.5 px-2.5">Số TK &amp; Chủ TK</th>
                    <th className="py-2.5 px-2">Loại &amp; Mục đích</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Trạng thái</th>
                    <th className="py-2.5 px-2.5 text-right">Tổng vào / ra đã ghi nhận</th>
                    <th className="py-2.5 px-2 text-center">Giao dịch &amp; Đối soát</th>
                    <th className="py-2.5 px-2.5 text-right w-[178px]">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {accounts.map((acc) => {
                    const isActive = acc.status === 'ACTIVE';
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-3 px-2.5 min-w-0">
                          <div className="font-mono font-black text-slate-900 text-[11.5px] break-all">
                            {acc.internalCode}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-700 mt-0.5 leading-snug break-words">
                            {acc.bankName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">{acc.bankCode}</div>
                        </td>

                        <td className="py-3 px-2.5 min-w-0">
                          <div className="font-mono font-bold text-slate-900 whitespace-nowrap">
                            {acc.accountNumberMasked}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-600 uppercase mt-0.5 leading-snug break-words">
                            {acc.accountHolderName}
                          </div>
                          {acc.note && (
                            <div
                              className="text-[10px] text-slate-400 line-clamp-2 mt-0.5 leading-snug break-words"
                              title={acc.note}
                            >
                              {acc.note}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-2 min-w-0">
                          <div className="font-semibold text-slate-800 text-[11.5px] leading-snug">
                            {FUND_SOURCE_ACCOUNT_TYPE_LABELS[acc.accountType] || acc.accountType}
                          </div>
                          <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                            {FUND_SOURCE_PURPOSE_LABELS[acc.purpose] || acc.purpose}
                          </div>
                          {acc.allowStaffWithdrawal && (
                            <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold whitespace-nowrap">
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              <span>Staff chi rút</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-300'
                            }`}
                          >
                            {isActive ? 'Đang hoạt động' : 'Tạm ngưng'}
                          </span>
                        </td>

                        <td className="py-3 px-2.5 text-right font-mono tabular-nums min-w-0">
                          {acc.purpose === 'OUTFLOW_ONLY' ? (
                            <div className="flex flex-col items-end">
                              <div className="text-[10px] font-sans font-semibold text-slate-500">
                                Tổng đã chi trả
                              </div>
                              <div className="text-rose-700 font-bold inline-flex items-center justify-end gap-0.5 mt-0.5 whitespace-nowrap">
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                                <span>-{formatVND(Number(acc.totalOutflow || 0))}</span>
                              </div>
                              <div className="text-[9.5px] font-sans text-slate-400 mt-0.5 leading-snug max-w-[155px]">
                                Chỉ ghi chiều chi (thu từ khách ở nguồn chính)
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-end">
                              <div className="text-emerald-700 font-bold inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
                                <ArrowDownLeft className="w-3 h-3 shrink-0" />
                                <span>+{formatVND(Number(acc.totalInflow || 0))}</span>
                              </div>
                              <div className="text-rose-700 font-bold inline-flex items-center justify-end gap-0.5 mt-0.5 whitespace-nowrap">
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                                <span>-{formatVND(Number(acc.totalOutflow || 0))}</span>
                              </div>
                              <div className="text-[10px] font-sans text-slate-500 mt-0.5 whitespace-nowrap">
                                Ròng:{' '}
                                <span className="font-mono font-bold text-indigo-900">
                                  {formatVND(
                                    Number(
                                      acc.netRecordedFlow ??
                                        Number(acc.totalInflow || 0) - Number(acc.totalOutflow || 0),
                                    ),
                                  )}
                                </span>
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-2 text-center min-w-0">
                          <div className="font-mono font-bold text-slate-800 whitespace-nowrap">
                            {acc.transactionCount} GD
                          </div>
                          <div className="flex items-center justify-center gap-1 mt-1 flex-wrap">
                            {acc.pendingReconciliationCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold whitespace-nowrap">
                                Chờ ĐS: {acc.pendingReconciliationCount}
                              </span>
                            )}
                            {acc.mismatchCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-bold whitespace-nowrap">
                                Lệch: {acc.mismatchCount}
                              </span>
                            )}
                            {acc.pendingReconciliationCount === 0 && acc.mismatchCount === 0 && (
                              <span className="text-[10px] text-slate-400 leading-snug">
                                Không có tồn đọng
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-2.5 text-right w-[178px]">
                          <div className="flex flex-col items-end gap-1">
                            <button
                              type="button"
                              onClick={() => onViewTransactions(acc.id)}
                              className="w-full justify-center px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Xem lịch sử dòng tiền của tài khoản này"
                            >
                              <ArrowRightLeft className="w-3 h-3 shrink-0" />
                              <span>Xem giao dịch</span>
                            </button>

                            <div className="grid grid-cols-3 gap-1 w-full">
                              <button
                                type="button"
                                onClick={() => void openEditModal(acc)}
                                className="justify-center px-1.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                                title="Chỉnh sửa thông tin tài khoản"
                              >
                                <Edit3 className="w-2.5 h-2.5 shrink-0" />
                                <span>Sửa</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openStatusModal(acc)}
                                className={`justify-center px-1.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer border whitespace-nowrap ${
                                  isActive
                                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                                }`}
                                title={isActive ? 'Ngừng sử dụng tài khoản' : 'Kích hoạt lại tài khoản'}
                              >
                                <Power className="w-2.5 h-2.5 shrink-0" />
                                <span>{isActive ? 'Ngừng' : 'Bật'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void openAuditModal(acc)}
                                className="justify-center px-1.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                                title="Xem lịch sử thay đổi cấu hình"
                              >
                                <History className="w-2.5 h-2.5 shrink-0" />
                                <span>Lịch sử</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between shrink-0">
              <h3 className="font-extrabold text-sm tracking-tight">
                {editingAccount
                  ? `Chỉnh sửa tài khoản nguồn ${editingAccount.internalCode}`
                  : 'Thêm tài khoản nguồn tiền SecondLife'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-4 overflow-y-auto space-y-3 text-xs">
              {loadingEditDetail && (
                <div className="p-2.5 rounded-lg bg-slate-50 text-slate-600 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải chi tiết tài khoản...</span>
                </div>
              )}

              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã định danh nội bộ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.internalCode}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, internalCode: e.target.value }))
                    }
                    placeholder="VD: SL-PAYOUT-VCB-01"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Chọn nhanh ngân hàng
                  </label>
                  <select
                    value={
                      withdrawalBanks.some((b) => b.code === formState.bankCode)
                        ? formState.bankCode
                        : ''
                    }
                    onChange={(e) => handleBankSelect(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  >
                    <option value="">-- Chọn ngân hàng --</option>
                    {withdrawalBanks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} - {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã ngân hàng <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.bankCode}
                    onChange={(e) => setFormState((p) => ({ ...p, bankCode: e.target.value }))}
                    placeholder="VD: VCB, MBBANK, TCB"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Tên ngân hàng <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.bankName}
                    onChange={(e) => setFormState((p) => ({ ...p, bankName: e.target.value }))}
                    placeholder="VD: Vietcombank"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Số tài khoản <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.accountNumber}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, accountNumber: e.target.value }))
                    }
                    placeholder="Nhập số tài khoản ngân hàng"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Tên chủ tài khoản <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.accountHolderName}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, accountHolderName: e.target.value }))
                    }
                    placeholder="CONG TY TNHH SECONDLIFE"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 uppercase focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Loại tài khoản</label>
                  <select
                    value={formState.accountType}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        accountType: e.target.value as FundSourceAccountType,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  >
                    {(Object.keys(FUND_SOURCE_ACCOUNT_TYPE_LABELS) as FundSourceAccountType[]).map(
                      (key) => (
                        <option key={key} value={key}>
                          {FUND_SOURCE_ACCOUNT_TYPE_LABELS[key]}
                        </option>
                      ),
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mục đích sử dụng</label>
                  <select
                    value={formState.purpose}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        purpose: e.target.value as FundSourcePurpose,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                  >
                    {(Object.keys(FUND_SOURCE_PURPOSE_LABELS) as FundSourcePurpose[]).map(
                      (key) => (
                        <option key={key} value={key}>
                          {FUND_SOURCE_PURPOSE_LABELS[key]}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formState.allowStaffWithdrawal}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, allowStaffWithdrawal: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-[11px] font-semibold text-indigo-950">
                  Cho phép Staff chọn tài khoản này khi xác nhận chuyển khoản rút tiền cho người dùng
                </span>
              </label>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú vận hành</label>
                <textarea
                  rows={2}
                  value={formState.note}
                  onChange={(e) => setFormState((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Mô tả phạm vi sử dụng tài khoản nguồn..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Lý do tạo / chỉnh sửa (ghi vào nhật ký kiểm toán)
                </label>
                <input
                  type="text"
                  value={formState.reason}
                  onChange={(e) => setFormState((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="VD: Thiết lập tài khoản chi trả rút tiền chính"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingForm || loadingEditDetail}
                  className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submittingForm ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{editingAccount ? 'Lưu thay đổi' : 'Tạo tài khoản nguồn'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Status Toggle Modal */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between">
              <h3 className="font-extrabold text-sm">
                {statusTarget.status === 'ACTIVE'
                  ? `Ngừng sử dụng ${statusTarget.internalCode}`
                  : `Kích hoạt lại ${statusTarget.internalCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-600 leading-relaxed">
                {statusTarget.status === 'ACTIVE'
                  ? 'Khi chuyển sang INACTIVE, Staff sẽ không còn thấy tài khoản này trong danh sách chọn chuyển khoản mới. Lịch sử giao dịch cũ vẫn được giữ nguyên.'
                  : 'Khi kích hoạt lại ACTIVE, tài khoản nguồn có thể tiếp tục được sử dụng theo cấu hình mục đích.'}
              </p>

              {statusError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {statusError}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Lý do thay đổi trạng thái <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={statusReason}
                  onChange={(e) => {
                    setStatusReason(e.target.value);
                    if (statusError) setStatusError(null);
                  }}
                  placeholder="Nhập lý do kiểm toán bắt buộc..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#24263e]/20 focus:border-[#24263e]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStatusTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={submittingStatus}
                  onClick={() => void handleConfirmStatusToggle()}
                  className={`px-4 py-2 rounded-xl text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    statusTarget.status === 'ACTIVE'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {submittingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {statusTarget.status === 'ACTIVE'
                      ? 'Xác nhận ngừng sử dụng'
                      : 'Xác nhận kích hoạt'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Audit Log Modal */}
      {auditTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 bg-[#24263e] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-sm">
                  Lịch sử thay đổi — {auditTarget.internalCode}
                </h3>
                <p className="text-[11px] text-white/75">
                  {auditTarget.bankName} · {auditTarget.accountNumberMasked}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditTarget(null)}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              {loadingAudits ? (
                <div className="py-8 text-center text-slate-400 flex flex-col items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#c34c36]" />
                  <span>Đang tải nhật ký kiểm toán...</span>
                </div>
              ) : auditError ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {auditError}
                </div>
              ) : audits.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  Chưa có bản ghi thay đổi nào.
                </div>
              ) : (
                audits.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-500">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString('vi-VN') : '—'}
                      </span>
                    </div>
                    {(log.oldStatus || log.newStatus) && (
                      <div className="text-[11px] text-slate-600 font-mono">
                        Trạng thái: {log.oldStatus || '—'} {'->'} {log.newStatus || '—'}
                      </div>
                    )}
                    {log.changeSummary && (
                      <div className="text-[11px] text-slate-700">{log.changeSummary}</div>
                    )}
                    {log.reason && (
                      <div className="text-[11px] text-slate-600">
                        Lý do: <span className="font-semibold text-slate-800">{log.reason}</span>
                      </div>
                    )}
                    <div className="text-[10.5px] text-slate-500">
                      Thực hiện bởi: <strong>{log.actorName || log.actorId || 'Hệ thống'}</strong>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
