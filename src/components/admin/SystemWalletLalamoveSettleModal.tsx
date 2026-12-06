import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { systemWalletService } from '../../services/systemWalletService';
import type {
  SystemWalletLalamoveSettlementResult,
  SystemWalletPendingLalamoveShipment,
} from '../../types';
import { formatShippingLeg } from '../../utils/lalamoveVehicle';
import { formatVND } from '../../utils/translations';

interface Props {
  shippingBalance: number;
  onClose: () => void;
  onSettled: (result: SystemWalletLalamoveSettlementResult) => void;
}

const LEG_OPTIONS = [
  { value: 'ALL', label: 'Mọi chặng vận chuyển' },
  { value: 'SELLER_TO_BUYER', label: 'Giao thẳng' },
  { value: 'SELLER_TO_HUB', label: 'Người bán → Trung tâm KĐ' },
  { value: 'CENTER_TO_BUYER', label: 'Trung tâm KĐ → Người mua' },
  { value: 'CENTER_TO_SELLER', label: 'Trung tâm KĐ → Người bán' },
  { value: 'BUYER_TO_SELLER', label: 'Hoàn hàng (Người mua → Người bán)' },
];

export const SystemWalletLalamoveSettleModal: React.FC<Props> = ({
  shippingBalance,
  onClose,
  onSettled,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [leg, setLeg] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<SystemWalletPendingLalamoveShipment[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLast, setIsLast] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedMap, setSelectedMap] = useState<Record<string, SystemWalletPendingLalamoveShipment>>({});
  const [settlementReference, setSettlementReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SystemWalletLalamoveSettlementResult | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchPending = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await systemWalletService.getPendingLalamoveSettlements(
        { leg, q: debouncedQ, page, size: 15 },
        signal
      );
      if (signal?.aborted) return;
      setItems(res.items);
      setTotalElements(res.totalElements);
      setTotalPages(Math.max(1, res.totalPages));
      setIsLast(res.isLast);
    } catch (err: any) {
      if (!signal?.aborted) {
        setLoadError(err?.message || 'Không tải được danh sách vận đơn Lalamove chờ quyết toán.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [leg, debouncedQ, page]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPending(controller.signal);
    return () => controller.abort();
  }, [fetchPending]);

  const selectedItems = useMemo(() => Object.values(selectedMap), [selectedMap]);
  const totalSelectedAmount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + Number(item.effectiveFee || 0), 0),
    [selectedItems]
  );
  const projectedBalanceAfter = shippingBalance - totalSelectedAmount;
  const exceedsBalance = totalSelectedAmount > shippingBalance;

  const allOnPageSelected =
    items.length > 0 && items.every((item) => Boolean(selectedMap[item.shipmentId]));

  const toggleRow = (item: SystemWalletPendingLalamoveShipment) => {
    setSubmitError(null);
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[item.shipmentId]) {
        delete next[item.shipmentId];
      } else {
        next[item.shipmentId] = item;
      }
      return next;
    });
  };

  const toggleAllOnPage = () => {
    setSubmitError(null);
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (allOnPageSelected) {
        for (const item of items) {
          delete next[item.shipmentId];
        }
      } else {
        for (const item of items) {
          next[item.shipmentId] = item;
        }
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (selectedItems.length === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 vận đơn Lalamove để quyết toán.');
      return;
    }
    if (selectedItems.length > 100) {
      setSubmitError('Chỉ có thể quyết toán tối đa 100 vận đơn mỗi lần.');
      return;
    }
    const trimmedRef = settlementReference.trim();
    if (!trimmedRef) {
      setSubmitError('Vui lòng nhập Mã chứng từ / hóa đơn Lalamove.');
      return;
    }
    if (exceedsBalance) {
      setSubmitError('Tổng cước chọn quyết toán vượt quá số dư quỹ cước vận chuyển hiện có.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await systemWalletService.settleLalamoveShipments({
        shipmentIds: selectedItems.map((item) => item.shipmentId),
        settlementReference: trimmedRef,
        note: note.trim() || undefined,
      });
      setLastResult(result);
      setSelectedMap({});
      setSettlementReference('');
      setNote('');
      onSettled(result);
      void fetchPending();
    } catch (err: any) {
      setSubmitError(err?.message || 'Quyết toán cước Lalamove thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lalamove-settle-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!submitting) onClose();
      }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-6xl overflow-hidden rounded-2xl bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-black/55"
    >
      <div className="flex max-h-[92vh] flex-col overflow-hidden">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-xs">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 id="lalamove-settle-modal-title" className="text-base font-extrabold text-slate-950">
                Quyết toán cước Lalamove từ Quỹ cước Ví hệ thống
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Chọn các vận đơn Lalamove đã giao xong (DELIVERED/COMPLETED) để trừ trực tiếp quỹ cước đã thu và ghi nhận bút toán chi bất biến kèm mã hóa đơn/POD.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng quyết toán Lalamove"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto subtle-scrollbar p-5 space-y-4">
          {lastResult && (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <div className="font-extrabold">
                  Đã quyết toán {lastResult.settledCount} vận đơn Lalamove ({formatVND(lastResult.totalSettledAmount)}) — Chứng từ: {lastResult.settlementReference}
                </div>
                <div className="mt-0.5 text-emerald-800">
                  Quỹ cước ví hệ thống: {formatVND(lastResult.shippingBalanceBefore)} →{' '}
                  <strong className="font-mono">{formatVND(lastResult.shippingBalanceAfter)}</strong>
                </div>
              </div>
            </div>
          )}

          {/* KPI + Filter bar */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 lg:col-span-4">
              <div className="text-[11px] font-bold text-amber-800">Số dư quỹ cước hiện có</div>
              <div className="mt-0.5 font-mono text-lg font-black text-amber-950">
                {formatVND(shippingBalance)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:col-span-8">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm mã đơn Lalamove, client code hoặc Order ID..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
              <select
                value={leg}
                onChange={(e) => {
                  setLeg(e.target.value);
                  setPage(0);
                }}
                aria-label="Lọc chặng vận chuyển"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-amber-500 focus:outline-none"
              >
                {LEG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void fetchPending()}
                disabled={loading}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Tải lại</span>
              </button>
            </div>
          </div>

          {/* Pending Shipments Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto subtle-scrollbar">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleAllOnPage}
                        aria-label="Chọn tất cả vận đơn trong trang"
                        className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2.5">Mã Lalamove &amp; Chứng từ giao</th>
                    <th className="px-3 py-2.5">Chặng &amp; Đơn hệ thống</th>
                    <th className="px-3 py-2.5 text-right">Đã thu khách</th>
                    <th className="px-3 py-2.5 text-right">Cước Lalamove</th>
                    <th className="px-3 py-2.5 text-right">Chênh lệch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-amber-600" />
                        <span>Đang tải vận đơn Lalamove chờ quyết toán...</span>
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-rose-700 font-semibold">
                        {loadError}
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500 italic">
                        Không có vận đơn Lalamove nào đang chờ quyết toán.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => {
                      const checked = Boolean(selectedMap[item.shipmentId]);
                      const refOrderId = item.inspectionOrderId || item.orderId;
                      return (
                        <tr
                          key={item.shipmentId}
                          onClick={() => toggleRow(item)}
                          className={`cursor-pointer transition ${
                            checked ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRow(item)}
                              aria-label={`Chọn vận đơn ${item.lalamoveOrderCode || item.shipmentId}`}
                              className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-bold text-slate-900">
                              {item.lalamoveOrderCode || item.clientOrderCode || item.shipmentId.slice(0, 8)}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px]">
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700 border border-emerald-200">
                                {item.providerStatus || item.status}
                              </span>
                              {item.podUrl && (
                                <a
                                  href={item.podUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                                >
                                  <ImageIcon className="h-2.5 w-2.5" />
                                  <span>POD</span>
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{formatShippingLeg(item.leg)}</div>
                            <div className="font-mono text-[10px] text-slate-500" title={refOrderId || undefined}>
                              {item.inspectionOrderId ? 'KĐ: ' : 'Đơn: '}
                              {refOrderId ? `${refOrderId.slice(0, 8)}…${refOrderId.slice(-4)}` : '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-700 whitespace-nowrap">
                            {formatVND(item.userShippingCollected)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                            <div className="font-extrabold text-rose-700">{formatVND(item.effectiveFee)}</div>
                            {item.actualFee != null &&
                              item.quotedFee != null &&
                              Number(item.actualFee) !== Number(item.quotedFee) && (
                                <div className="text-[10px] text-slate-400">
                                  Báo giá: {formatVND(item.quotedFee)}
                                </div>
                              )}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold whitespace-nowrap ${
                              item.feeDifference >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {item.feeDifference > 0 ? '+' : ''}
                            {formatVND(item.feeDifference)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span>
                Tổng <strong>{totalElements}</strong> vận đơn chờ quyết toán
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 0 || loading}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang <strong>{page + 1}</strong> / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={isLast || loading}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Settlement Form */}
          <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-slate-500">Số vận đơn đang chọn</div>
                <div className="mt-0.5 font-mono text-base font-black text-slate-900">
                  {selectedItems.length} vận đơn
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-slate-500">Tổng tiền trừ quỹ cước</div>
                <div className="mt-0.5 font-mono text-base font-black text-rose-700">
                  -{formatVND(totalSelectedAmount)}
                </div>
              </div>
              <div
                className={`rounded-lg border px-3 py-2 ${
                  exceedsBalance ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-500">Số dư quỹ cước dự kiến sau trừ</div>
                <div
                  className={`mt-0.5 font-mono text-base font-black ${
                    exceedsBalance ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatVND(projectedBalanceAfter)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mã chứng từ / Hóa đơn Lalamove <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={settlementReference}
                  onChange={(e) => setSettlementReference(e.target.value)}
                  placeholder="VD: LLM-BILL-20261203 hoặc mã chuyển khoản nạp ví Lalamove"
                  className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Ghi chú đối soát (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Đối soát kỳ cước Lalamove tuần 1/12..."
                  className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {submitError && (
              <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelectedMap({})}
                disabled={selectedItems.length === 0 || submitting}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Bỏ chọn ({selectedItems.length})
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={submitting || selectedItems.length === 0 || exceedsBalance}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-amber-700 disabled:opacity-45 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Xác nhận quyết toán &amp; Trừ quỹ cước</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
};
