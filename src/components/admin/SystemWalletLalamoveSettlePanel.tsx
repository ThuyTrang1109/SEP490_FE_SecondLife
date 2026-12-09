import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  History,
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
  SystemWalletTransaction,
} from '../../types';
import { formatShippingLeg } from '../../utils/lalamoveVehicle';
import { formatVND } from '../../utils/translations';

interface Props {
  shippingBalance: number;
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

const formatDateTime = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export const SystemWalletLalamoveSettlePanel: React.FC<Props> = ({
  shippingBalance,
  onSettled,
}) => {
  const [subTab, setSubTab] = useState<'pending' | 'history'>('pending');

  // Pending state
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

  // Selection & Modal state
  const [selectedMap, setSelectedMap] = useState<Record<string, SystemWalletPendingLalamoveShipment>>({});
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [settlementReference, setSettlementReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SystemWalletLalamoveSettlementResult | null>(null);

  // Settled history state (stays inside this tab, separate from general ledger)
  const [historyItems, setHistoryItems] = useState<SystemWalletTransaction[]>([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyTotalElements, setHistoryTotalElements] = useState(0);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyIsLast, setHistoryIsLast] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const handleCopyOrderId = (e: React.MouseEvent, orderId: string) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(orderId).then(() => {
      setCopiedOrderId(orderId);
      window.setTimeout(() => {
        setCopiedOrderId((prev) => (prev === orderId ? null : prev));
      }, 1500);
    });
  };

  const renderSystemOrderBadge = (orderId: string | null | undefined, isInspection: boolean) => {
    if (!orderId) {
      return <span className="text-slate-400">—</span>;
    }
    const isCopied = copiedOrderId === orderId;
    return (
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <span
          className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold border ${
            isInspection
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-blue-200 bg-blue-50 text-blue-700'
          }`}
        >
          {isInspection ? 'Kiểm định' : 'Đơn hàng'}
        </span>
        <span className="font-mono text-[11px] font-semibold text-slate-800 break-all">
          {orderId}
        </span>
        <button
          type="button"
          onClick={(e) => handleCopyOrderId(e, orderId)}
          title="Sao chép mã đơn đầy đủ"
          aria-label={`Sao chép mã đơn ${orderId}`}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
        >
          {isCopied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
        </button>
      </div>
    );
  };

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

  const fetchSettledHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await systemWalletService.getTransactions({
        type: 'LALAMOVE_SETTLEMENT',
        fundCategory: 'CARRIER_PAYOUT',
        page: historyPage,
        size: 15,
      });
      setHistoryItems(res.items);
      setHistoryTotalElements(res.totalElements);
      setHistoryTotalPages(Math.max(1, res.totalPages));
      setHistoryIsLast(res.isLast);
    } catch (err: any) {
      setHistoryError(err?.message || 'Không tải được lịch sử đã quyết toán Lalamove.');
    } finally {
      setHistoryLoading(false);
    }
  }, [historyPage]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPending(controller.signal);
    return () => controller.abort();
  }, [fetchPending]);

  useEffect(() => {
    void fetchSettledHistory();
  }, [fetchSettledHistory]);

  const selectedItems = useMemo(() => Object.values(selectedMap), [selectedMap]);
  const totalSelectedAmount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + Number(item.effectiveFee || 0), 0),
    [selectedItems]
  );
  const projectedBalanceAfter = shippingBalance - totalSelectedAmount;
  const exceedsBalance = totalSelectedAmount > shippingBalance;

  const filteredHistoryItems = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter((tx) =>
      [
        tx.settlementReference,
        tx.settlementNote,
        tx.lalamoveOrderCode,
        tx.lalamovePaymentCode,
        tx.orderId,
        tx.inspectionOrderId,
        tx.entryId,
        String(tx.id),
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [historyItems, historySearch]);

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

  const openSettlePopup = () => {
    setSubmitError(null);
    if (!settlementReference.trim()) {
      const singleLinkedCode =
        selectedItems.length === 1 ? selectedItems[0].linkedLalamovePaymentCodes?.[0]?.trim() : '';
      if (singleLinkedCode) {
        setSettlementReference(singleLinkedCode);
      } else {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        setSettlementReference(`LLM-SETTLE-${yyyy}${mm}${dd}`);
      }
    }
    setShowSettleModal(true);
  };

  const closeSettlePopup = () => {
    if (submitting) return;
    setShowSettleModal(false);
    setSubmitError(null);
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
    if (exceedsBalance) {
      setSubmitError('Tổng cước chọn quyết toán vượt quá số dư quỹ cước vận chuyển hiện có.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await systemWalletService.settleLalamoveShipments({
        shipmentIds: selectedItems.map((item) => item.shipmentId),
        settlementReference: trimmedRef || undefined,
        note: note.trim() || undefined,
      });
      setLastResult(result);
      setSelectedMap({});
      setSettlementReference('');
      setNote('');
      setShowSettleModal(false);
      onSettled(result);
      void fetchPending();
      setHistoryPage(0);
      void fetchSettledHistory();
    } catch (err: any) {
      setSubmitError(err?.message || 'Quyết toán cước Lalamove thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-xs">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-950">
              Quyết toán cước Lalamove từ Quỹ cước Ví hệ thống
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Tick chọn các vận đơn Lalamove đã giao xong (DELIVERED/COMPLETED) để trừ trực tiếp Quỹ cước vận chuyển và ghi log bất biến kèm mã chứng từ / ảnh POD.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented switcher staying inside Lalamove Settlement */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setSubTab('pending')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                subTab === 'pending'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              <span>Chờ quyết toán</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                  subTab === 'pending' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {totalElements}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('history');
                void fetchSettledHistory();
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                subTab === 'history'
                  ? 'bg-teal-700 text-white'
                  : 'text-teal-800 hover:bg-teal-50'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Lịch sử đã quyết toán</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                  subTab === 'history' ? 'bg-white/20 text-white' : 'bg-teal-100 text-teal-800'
                }`}
              >
                {historyTotalElements}
              </span>
            </button>
          </div>

          {subTab === 'pending' && (
            <button
              type="button"
              onClick={openSettlePopup}
              disabled={selectedItems.length === 0}
              title={
                selectedItems.length === 0
                  ? 'Tick chọn ít nhất 1 vận đơn bên dưới để thao tác quyết toán'
                  : `Mở popup xác nhận quyết toán ${selectedItems.length} vận đơn`
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>
                Xác nhận quyết toán &amp; Trừ quỹ cước
                {selectedItems.length > 0 ? ` (${selectedItems.length})` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {lastResult && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <div className="flex items-start gap-2.5">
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
          {subTab !== 'history' && (
            <button
              type="button"
              onClick={() => {
                setSubTab('history');
                void fetchSettledHistory();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              <span>Xem lịch sử đã quyết toán</span>
            </button>
          )}
        </div>
      )}

      {subTab === 'pending' ? (
        <>
          {/* Balance + Selection summary + Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2">
                <div className="text-[11px] font-bold text-amber-800">Số dư quỹ cước hiện có</div>
                <div className="font-mono text-base font-black text-slate-950">{formatVND(shippingBalance)}</div>
              </div>

              {selectedItems.length > 0 && (
                <div
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2 ${
                    exceedsBalance ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-[11px] font-bold text-slate-500">
                      Đang chọn {selectedItems.length} vận đơn
                    </div>
                    <div
                      className={`font-mono text-sm font-black ${
                        exceedsBalance ? 'text-rose-700' : 'text-rose-700'
                      }`}
                    >
                      -{formatVND(totalSelectedAmount)}
                      <span className="ml-2 text-[11px] font-semibold text-slate-500">
                        (Sau trừ: {formatVND(projectedBalanceAfter)})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMap({})}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm mã đơn Lalamove, client code hoặc Order ID..."
                  className="h-9 w-64 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
              <select
                value={leg}
                onChange={(e) => {
                  setLeg(e.target.value);
                  setPage(0);
                }}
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
                    <th className="px-3 py-2.5 text-right">Cước Lalamove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-amber-600" />
                        <span>Đang tải vận đơn Lalamove chờ quyết toán...</span>
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-rose-700 font-semibold">
                        {loadError}
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-500 italic">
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
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{formatShippingLeg(item.leg)}</div>
                            {item.orderId ? (
                              <>
                                {renderSystemOrderBadge(item.orderId, false)}
                                {item.inspectionOrderId && (
                                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                                    Kèm KĐ: {item.inspectionOrderId}
                                  </div>
                                )}
                              </>
                            ) : (
                              renderSystemOrderBadge(item.inspectionOrderId, true)
                            )}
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
        </>
      ) : (
        /* Dedicated Lalamove Settled History View */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2">
                <div className="text-[11px] font-bold text-teal-800">Số dư quỹ cước hiện có</div>
                <div className="font-mono text-base font-black text-slate-950">{formatVND(shippingBalance)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2">
                <div className="text-[11px] font-bold text-slate-500">Tổng vận đơn đã quyết toán</div>
                <div className="font-mono text-base font-black text-teal-700">
                  {historyTotalElements} vận đơn
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Tìm mã chứng từ, mã Lalamove, Order ID..."
                  className="h-9 w-72 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => void fetchSettledHistory()}
                disabled={historyLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                <span>Tải lại</span>
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto subtle-scrollbar">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Thời gian &amp; Bút toán</th>
                    <th className="px-3 py-2.5">Chứng từ quyết toán &amp; Ghi chú</th>
                    <th className="px-3 py-2.5">Mã Lalamove &amp; POD</th>
                    <th className="px-3 py-2.5">Đơn hệ thống</th>
                    <th className="px-3 py-2.5 text-right">Đã trừ quỹ cước</th>
                    <th className="px-3 py-2.5 text-right">Quỹ cước sau trừ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-600" />
                        <span>Đang tải lịch sử đã quyết toán Lalamove...</span>
                      </td>
                    </tr>
                  ) : historyError ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-rose-700 font-semibold">
                        {historyError}
                      </td>
                    </tr>
                  ) : filteredHistoryItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500 italic">
                        {historySearch.trim()
                          ? 'Không tìm thấy bút toán quyết toán nào khớp từ khóa.'
                          : 'Chưa có vận đơn Lalamove nào được quyết toán từ Quỹ cước Ví hệ thống.'}
                      </td>
                    </tr>
                  ) : (
                    filteredHistoryItems.map((tx) => {
                      const refOrderId = tx.inspectionOrderId || tx.orderId;
                      const settledFee = Number(
                        tx.carrierFee ?? Math.abs(Number(tx.shippingDelta || 0))
                      );
                      return (
                        <tr key={tx.entryId || tx.id} className="hover:bg-slate-50/80 transition">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{formatDateTime(tx.createdAt)}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              #{tx.entryId || tx.id}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-teal-800">
                              <FileText className="h-3 w-3 shrink-0" />
                              <span>{tx.settlementReference || '—'}</span>
                            </div>
                            {tx.settlementNote && (
                              <div className="mt-1 max-w-xs text-[11px] text-slate-600 line-clamp-2" title={tx.settlementNote}>
                                {tx.settlementNote}
                              </div>
                            )}
                            {tx.lalamovePaymentCode && (
                              <div className="mt-1 font-mono text-[10px] text-slate-400">
                                Phiếu chi gắn kèm: {tx.lalamovePaymentCode}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-bold text-slate-900">
                              {tx.lalamoveOrderCode || (tx.shipmentId ? tx.shipmentId.slice(0, 8) : '—')}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px]">
                              {tx.lalamoveProviderStatus && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">
                                  {tx.lalamoveProviderStatus}
                                </span>
                              )}
                              {tx.lalamovePodUrl && (
                                <a
                                  href={tx.lalamovePodUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                                >
                                  <ImageIcon className="h-2.5 w-2.5" />
                                  <span>POD</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                              {tx.lalamoveShareLink && (
                                <a
                                  href={tx.lalamoveShareLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 font-semibold text-slate-600 hover:underline"
                                >
                                  <span>Lalamove</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 min-w-[230px]">
                            {tx.orderId && tx.orderId !== tx.inspectionOrderId ? (
                              <>
                                {renderSystemOrderBadge(tx.orderId, false)}
                                {tx.inspectionOrderId && (
                                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                                    Kèm KĐ: {tx.inspectionOrderId}
                                  </div>
                                )}
                              </>
                            ) : (
                              renderSystemOrderBadge(refOrderId, Boolean(tx.inspectionOrderId))
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-extrabold text-rose-700 whitespace-nowrap">
                            -{formatVND(settledFee)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                            {formatVND(Number(tx.shippingBalanceAfter || 0))}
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
                Tổng <strong>{historyTotalElements}</strong> bút toán đã quyết toán
              </span>
              {historyTotalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={historyPage === 0 || historyLoading}
                    onClick={() => setHistoryPage((p) => Math.max(0, p - 1))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang <strong>{historyPage + 1}</strong> / {historyTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={historyIsLast || historyLoading}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settlement Confirmation Modal */}
      {showSettleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          onClick={closeSettlePopup}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lalamove-settle-modal-title"
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50/60 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-600 text-white">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h4 id="lalamove-settle-modal-title" className="text-sm font-extrabold text-slate-950">
                    Xác nhận quyết toán &amp; Trừ quỹ cước Lalamove
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Kiểm tra lại danh sách vận đơn và nhập mã chứng từ để trừ trực tiếp Quỹ cước Ví hệ thống.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSettlePopup}
                disabled={submitting}
                aria-label="Đóng popup"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-slate-500">Số vận đơn đang chọn</div>
                  <div className="mt-0.5 font-mono text-base font-black text-slate-900">
                    {selectedItems.length} vận đơn
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-slate-500">Tổng tiền trừ quỹ cước</div>
                  <div className="mt-0.5 font-mono text-base font-black text-rose-700">
                    -{formatVND(totalSelectedAmount)}
                  </div>
                </div>
                <div
                  className={`rounded-xl border px-3 py-2.5 ${
                    exceedsBalance ? 'border-rose-300 bg-rose-50' : 'border-emerald-200 bg-emerald-50/50'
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

              {/* Selected shipments preview */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60">
                <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                  Danh sách vận đơn sẽ quyết toán ({selectedItems.length})
                </div>
                <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto subtle-scrollbar bg-white">
                  {selectedItems.map((item) => (
                    <div
                      key={item.shipmentId}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900 truncate">
                          {item.lalamoveOrderCode || item.clientOrderCode || item.shipmentId.slice(0, 8)}
                        </div>
                        <div className="text-[11px] text-slate-500">{formatShippingLeg(item.leg)}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-extrabold text-rose-700">
                          -{formatVND(item.effectiveFee)}
                        </span>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => toggleRow(item)}
                          title="Bỏ vận đơn này"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Mã chứng từ / Hóa đơn Lalamove <span className="font-normal text-slate-500">(tùy chọn, tự điền nếu để trống)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    autoFocus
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
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={closeSettlePopup}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                >
                  Hủy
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
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
