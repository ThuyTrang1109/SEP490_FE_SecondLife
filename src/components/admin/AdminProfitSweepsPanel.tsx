import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowRightLeft,
  Plus,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  Building2,
} from 'lucide-react';
import {
  adminProfitSweepService,
  ProfitSweepResponse,
  ProfitSweepSummaryResponse,
} from '../../services/adminProfitSweepService';
import {
  fundSourceService,
  PlatformFundSourceAccountResponse,
} from '../../services/fundSourceService';
import { formatVND } from '../../utils/translations';

export interface AdminProfitSweepsPanelProps {
  onNotice?: (msg: string) => void;
  onOpenFundSources?: () => void;
}

export const AdminProfitSweepsPanel: React.FC<AdminProfitSweepsPanelProps> = ({
  onNotice,
  onOpenFundSources,
}) => {
  const [summary, setSummary] = useState<ProfitSweepSummaryResponse | null>(null);
  const [sweeps, setSweeps] = useState<ProfitSweepResponse[]>([]);
  const [accounts, setAccounts] = useState<PlatformFundSourceAccountResponse[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<ProfitSweepResponse | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadAll = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError(null);
      try {
        const [sumRes, listRes, accRes] = await Promise.all([
          adminProfitSweepService.getSummary(),
          adminProfitSweepService.getSweeps(targetPage, 15),
          fundSourceService.getAdminFundSources(),
        ]);
        setSummary(sumRes);
        setSweeps(listRes.items);
        setPage(listRes.page);
        setTotalPages(Math.max(1, listRes.totalPages));
        setTotalElements(listRes.totalElements);
        setAccounts(accRes);
      } catch (err: any) {
        setError(err?.message || 'Không thể tải dữ liệu kết chuyển lợi nhuận.');
      } finally {
        setLoading(false);
      }
    },
    [page],
  );

  useEffect(() => {
    void loadAll(page);
  }, [loadAll, page]);

  const activeSourceAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'ACTIVE' && a.purpose !== 'INFLOW_ONLY'),
    [accounts],
  );

  const activeOperatingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.status === 'ACTIVE' &&
          (a.accountType === 'OPERATING' || a.purpose === 'OPERATING_RESERVE'),
      ),
    [accounts],
  );

  const selectedFromAccount = useMemo(
    () => activeSourceAccounts.find((a) => a.id === fromAccountId) || null,
    [activeSourceAccounts, fromAccountId],
  );

  const parsedAmount = Number(amountInput.replace(/[^\d.]/g, '')) || 0;
  const availableProfit = Number(summary?.availableSweepableProfit ?? 0);
  const exceedsNetFlow =
    selectedFromAccount != null &&
    parsedAmount > 0 &&
    parsedAmount > Number(selectedFromAccount.netRecordedFlow ?? 0);

  const openCreateModal = () => {
    const defaultFrom = activeSourceAccounts.find((a) => a.accountType !== 'OPERATING') || activeSourceAccounts[0];
    const defaultTo =
      activeOperatingAccounts.find((a) => a.id !== defaultFrom?.id) || activeOperatingAccounts[0];
    setFromAccountId(defaultFrom?.id || '');
    setToAccountId(defaultTo?.id || '');
    setAmountInput(availableProfit > 0 ? String(Math.floor(availableProfit)) : '');
    setBankRef('');
    setEvidenceUrl('');
    setNote('');
    setFormError(null);
    setIsCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromAccountId || !toAccountId) {
      setFormError('Vui lòng chọn đầy đủ tài khoản nguồn xuất và tài khoản đích OPERATING.');
      return;
    }
    if (fromAccountId === toAccountId) {
      setFormError('Tài khoản nguồn xuất và tài khoản đích không được trùng nhau.');
      return;
    }
    if (parsedAmount <= 0) {
      setFormError('Số tiền kết chuyển phải lớn hơn 0.');
      return;
    }
    if (parsedAmount > availableProfit) {
      setFormError(
        `Số tiền kết chuyển (${formatVND(parsedAmount)}) vượt quá lợi nhuận khả dụng (${formatVND(availableProfit)}).`,
      );
      return;
    }
    if (bankRef.trim().length < 3) {
      setFormError('Vui lòng nhập mã giao dịch ngân hàng (tối thiểu 3 ký tự).');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await adminProfitSweepService.createSweep({
        fromSourceAccountId: fromAccountId,
        toSourceAccountId: toAccountId,
        amount: parsedAmount,
        bankTransactionRef: bankRef.trim(),
        evidenceUrl: evidenceUrl.trim() || undefined,
        note: note.trim() || undefined,
      });
      setIsCreateOpen(false);
      onNotice?.(
        `Đã ghi nhận phiếu kết chuyển lợi nhuận ${created.sweepCode} (${formatVND(created.amount)}).`,
      );
      void loadAll(0);
    } catch (err: any) {
      setFormError(err?.message || 'Ghi nhận phiếu kết chuyển thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      setCancelError('Vui lòng nhập lý do hủy phiếu (tối thiểu 3 ký tự).');
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await adminProfitSweepService.cancelSweep(cancelTarget.id, {
        reason: cancelReason.trim(),
      });
      setCancelTarget(null);
      setCancelReason('');
      onNotice?.(`Đã hủy phiếu kết chuyển ${updated.sweepCode} và đảo cặp bút toán nguồn tiền.`);
      void loadAll(page);
    } catch (err: any) {
      setCancelError(err?.message || 'Hủy phiếu kết chuyển thất bại.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header + Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          Ghi nhận chuyển lợi nhuận thực tế từ tài khoản vận hành/SePay sang tài khoản ngân hàng công ty (
          <span className="font-mono font-bold text-slate-800">OPERATING</span>). Không tính trùng vào dòng tiền vào/ra toàn sàn.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll(page)}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#c34c36] ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={availableProfit <= 0 || activeOperatingAccounts.length === 0}
            className="px-3 py-1.5 rounded-lg bg-[#24263e] hover:bg-[#c34c36] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo phiếu kết chuyển</span>
          </button>
        </div>
      </div>

      {activeOperatingAccounts.length === 0 && !loading && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Chưa có tài khoản đích loại <strong>Tài khoản vận hành (OPERATING)</strong> đang hoạt động. Vui lòng tạo một tài khoản loại{' '}
              <span className="font-mono">OPERATING</span> tại tab <strong>Tài khoản nguồn tiền</strong> trước khi kết chuyển lợi nhuận.
            </span>
          </div>
          {onOpenFundSources && (
            <button
              type="button"
              onClick={onOpenFundSources}
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              Đi tới tạo tài khoản OPERATING →
            </button>
          )}
        </div>
      )}

      {/* 4 Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
            <div className="text-[10.5px] font-bold text-indigo-800">Lợi nhuận ròng ước tính</div>
            <div className="text-base font-black font-mono text-indigo-950 mt-0.5">
              {formatVND(Number(summary.estimatedNetProfit ?? 0))}
            </div>
            <div className="text-[10px] text-indigo-800/80 mt-0.5">
              Doanh thu {formatVND(Number(summary.grossPlatformRevenue ?? 0))} − Chi phí{' '}
              {formatVND(Number(summary.totalUnfundedExpense ?? 0))}
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3">
            <div className="text-[10.5px] font-bold text-sky-800">Đã kết chuyển về TK công ty</div>
            <div className="text-base font-black font-mono text-sky-950 mt-0.5">
              {formatVND(Number(summary.totalProfitSwept ?? 0))}
            </div>
            <div className="text-[10px] text-sky-800/80 mt-0.5">
              <strong>{summary.recordedSweepCount}</strong> phiếu đang hiệu lực
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="text-[10.5px] font-bold text-emerald-800">Khả dụng có thể kết chuyển</div>
            <div className="text-base font-black font-mono text-emerald-950 mt-0.5">
              {formatVND(Number(summary.availableSweepableProfit ?? 0))}
            </div>
            <div className="text-[10px] text-emerald-800/80 mt-0.5">
              Hạn mức tối đa được phép rút lợi nhuận
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-[10.5px] font-bold text-slate-700">Tài khoản OPERATING sẵn sàng</div>
            <div className="text-base font-black font-mono text-slate-900 mt-0.5">
              {activeOperatingAccounts.length} tài khoản
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Đối soát sao kê hai đầu (Xuất / Nhận)
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Sweeps Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#c34c36]" />
            <span className="text-xs font-semibold">Đang tải danh sách phiếu kết chuyển...</span>
          </div>
        ) : sweeps.length === 0 ? (
          <div className="p-10 text-center text-slate-500 flex flex-col items-center gap-2">
            <ArrowRightLeft className="w-8 h-8 text-slate-300" />
            <div className="text-xs font-bold text-slate-700">Chưa có phiếu kết chuyển lợi nhuận nào</div>
            <p className="text-[11px] text-slate-500 max-w-md">
              Khi Admin chuyển lợi nhuận từ tài khoản SePay sang tài khoản công ty (OPERATING), tạo phiếu tại đây để tự động ghi cặp bút toán Xuất/Nhận và theo dõi hạn mức lợi nhuận.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider">
                  <th className="py-2.5 px-3">Mã phiếu / Thời gian</th>
                  <th className="py-2.5 px-3">Nguồn xuất → Đích nhận</th>
                  <th className="py-2.5 px-3 text-right">Số tiền</th>
                  <th className="py-2.5 px-3">Mã GD Ngân hàng</th>
                  <th className="py-2.5 px-3 text-center">Trạng thái</th>
                  <th className="py-2.5 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sweeps.map((item) => {
                  const isCancelled = item.status === 'CANCELLED';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-black text-slate-900">{item.sweepCode}</div>
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          {new Date(item.sweptAt || item.createdAt).toLocaleString('vi-VN')}
                        </div>
                        {item.createdByName && (
                          <div className="text-[10px] text-slate-400">Bởi: {item.createdByName}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-0.5 text-[11px]">
                          <div className="font-semibold text-slate-800">
                            Xuất: <span className="font-mono font-bold">{item.fromSourceAccountCode || '—'}</span>{' '}
                            ({item.fromSourceBankName} • {item.fromSourceAccountNumberMasked})
                          </div>
                          <div className="font-semibold text-emerald-800">
                            Nhận: <span className="font-mono font-bold">{item.toSourceAccountCode || '—'}</span>{' '}
                            ({item.toSourceBankName} • {item.toSourceAccountNumberMasked})
                          </div>
                          {item.note && (
                            <div className="text-[10.5px] text-slate-500 mt-0.5">Ghi chú: {item.note}</div>
                          )}
                          {isCancelled && item.cancelReason && (
                            <div className="text-[10.5px] text-rose-700 font-semibold mt-0.5">
                              Lý do hủy: {item.cancelReason}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-black text-slate-900">
                        {formatVND(Number(item.amount ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                        {item.bankTransactionRef}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isCancelled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                            <XCircle className="w-3 h-3" />
                            <span>Đã hủy</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đã ghi nhận</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {!isCancelled && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(item);
                              setCancelReason('');
                              setCancelError(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                          >
                            Hủy phiếu
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-3 py-2 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              Tổng <strong>{totalElements}</strong> phiếu · Trang {page + 1}/{totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Sweep Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                <Building2 className="w-4 h-4 text-[#c34c36]" />
                <span>Tạo phiếu kết chuyển lợi nhuận</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between">
                <span className="font-semibold">Lợi nhuận khả dụng tối đa:</span>
                <span className="font-mono font-black text-sm">{formatVND(availableProfit)}</span>
              </div>

              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tài khoản nguồn xuất tiền <span className="text-rose-500">*</span>
                </label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="">-- Chọn tài khoản xuất --</option>
                  {activeSourceAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.internalCode} • {acc.bankName} • {acc.accountNumberMasked} (Ròng:{' '}
                      {formatVND(Number(acc.netRecordedFlow ?? 0))})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tài khoản đích nhận lợi nhuận (OPERATING) <span className="text-rose-500">*</span>
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="">-- Chọn tài khoản OPERATING --</option>
                  {activeOperatingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.internalCode} • {acc.bankName} • {acc.accountNumberMasked}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Số tiền kết chuyển (VND) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, availableProfit)}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="VD: 500000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã giao dịch ngân hàng <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={bankRef}
                    onChange={(e) => setBankRef(e.target.value)}
                    placeholder="VD: FT26120900881"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              {exceedsNetFlow && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Cảnh báo mềm: Số tiền kết chuyển đang lớn hơn dòng tiền ròng ghi nhận của nguồn{' '}
                    <strong>{selectedFromAccount?.internalCode}</strong> (
                    {formatVND(Number(selectedFromAccount?.netRecordedFlow ?? 0))}). Vui lòng kiểm tra số dư thực tế tại ngân hàng.
                  </span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Đường dẫn chứng từ UNC (tùy chọn)
                </label>
                <input
                  type="text"
                  value={evidenceUrl}
                  onChange={(e) => setEvidenceUrl(e.target.value)}
                  placeholder="https://... (nếu có)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú (tùy chọn)</label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Kết chuyển lợi nhuận sàn đợt tháng 12/2026"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-[#c34c36] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Xác nhận kết chuyển</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Sweep Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-rose-50">
              <div className="font-extrabold text-rose-900 text-sm">
                Hủy phiếu kết chuyển {cancelTarget.sweepCode}
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="p-1 rounded-lg text-rose-400 hover:text-rose-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="p-4 space-y-3 text-xs">
              <p className="text-slate-600">
                Hành động này sẽ đánh dấu phiếu <strong>{cancelTarget.sweepCode}</strong> ({formatVND(cancelTarget.amount)}) là{' '}
                <strong>Đã hủy</strong> và tự động đảo đồng bộ cặp bút toán Xuất/Nhận tương ứng trên sổ nguồn tiền.
              </p>
              {cancelError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {cancelError}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Lý do hủy phiếu <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="VD: Nhập nhầm mã giao dịch ngân hàng cần tạo lại"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Xác nhận hủy phiếu</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
