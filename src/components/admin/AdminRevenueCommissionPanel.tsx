import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Percent,
  ShieldCheck,
  Package,
  Coins,
  Search,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  Info,
  BarChart3,
  Layers,
  Users,
  FileText,
  X,
  ArrowRightLeft,
} from 'lucide-react';
import {
  adminFinanceAnalyticsService,
  RevenueCommissionSummaryResponse,
  OrderCommissionItemResponse,
  OtherRevenueItemResponse,
} from '../../services/adminFinanceAnalyticsService';
import { AdminProfitSweepsPanel } from './AdminProfitSweepsPanel';
import { systemWalletService } from '../../services/systemWalletService';
import { SystemWalletData } from '../../types';
import { formatVND } from '../../utils/translations';
import { formatOrderStatusLabel } from '../../utils/enumLabels';

export interface AdminRevenueCommissionPanelProps {
  onNotice?: (msg: string) => void;
  onOpenFundSources?: () => void;
}

type RevenueSubTab = 'orders' | 'other-revenues' | 'profit-sweeps';

function formatRatePercent(rate?: number | null): string {
  const num = Number(rate ?? 0);
  if (Number.isNaN(num)) return '0%';
  const pct = num <= 1 ? num * 100 : num;
  return `${pct.toFixed(pct % 1 === 0 ? 0 : 2)}%`;
}

export const AdminRevenueCommissionPanel: React.FC<AdminRevenueCommissionPanelProps> = ({
  onNotice,
  onOpenFundSources,
}) => {
  const [subTab, setSubTab] = useState<RevenueSubTab>('orders');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Summary state
  const [summary, setSummary] = useState<RevenueCommissionSummaryResponse | null>(null);
  const [systemWallet, setSystemWallet] = useState<SystemWalletData | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Order commissions table state
  const [orderSearchInput, setOrderSearchInput] = useState('');
  const [debouncedOrderQ, setDebouncedOrderQ] = useState('');
  const [orders, setOrders] = useState<OrderCommissionItemResponse[]>([]);
  const [ordersPage, setOrdersPage] = useState(0);
  const [ordersTotalPages, setOrdersTotalPages] = useState(1);
  const [ordersTotalElements, setOrdersTotalElements] = useState(0);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  // Other revenues table state
  const [otherRevenueType, setOtherRevenueType] = useState<'ALL' | 'PACKAGE' | 'CREDIT'>('ALL');
  const [otherRevenues, setOtherRevenues] = useState<OtherRevenueItemResponse[]>([]);
  const [otherPage, setOtherPage] = useState(0);
  const [otherTotalPages, setOtherTotalPages] = useState(1);
  const [otherTotalElements, setOtherTotalElements] = useState(0);
  const [loadingOther, setLoadingOther] = useState(false);
  const [otherError, setOtherError] = useState<string | null>(null);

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
      setDebouncedOrderQ(orderSearchInput.trim());
      setOrdersPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [orderSearchInput]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const [data, walletRes] = await Promise.all([
        adminFinanceAnalyticsService.getRevenueCommissionSummary(
          toStartIso(fromDate),
          toEndIso(toDate),
        ),
        systemWalletService.getSystemWallet().catch(() => null),
      ]);
      setSummary(data);
      setSystemWallet(walletRes);
    } catch (err: any) {
      setSummaryError(err?.message || 'Không thể tải báo cáo doanh thu & hoa hồng.');
    } finally {
      setLoadingSummary(false);
    }
  }, [fromDate, toDate]);

  const loadOrderCommissions = useCallback(
    async (targetPage = ordersPage) => {
      setLoadingOrders(true);
      setOrdersError(null);
      try {
        const res = await adminFinanceAnalyticsService.getOrderCommissions({
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
          q: debouncedOrderQ || undefined,
          page: targetPage,
          size: pageSize,
          sort: 'settledAt,desc',
        });
        setOrders(res.items || []);
        setOrdersPage(res.page);
        setOrdersTotalPages(Math.max(1, res.totalPages || 1));
        setOrdersTotalElements(res.totalElements || 0);
      } catch (err: any) {
        setOrdersError(err?.message || 'Không thể tải danh sách hoa hồng theo đơn hàng.');
        setOrders([]);
      } finally {
        setLoadingOrders(false);
      }
    },
    [fromDate, toDate, debouncedOrderQ, ordersPage],
  );

  const loadOtherRevenues = useCallback(
    async (targetPage = otherPage) => {
      setLoadingOther(true);
      setOtherError(null);
      try {
        const res = await adminFinanceAnalyticsService.getOtherRevenues({
          revenueType: otherRevenueType,
          from: toStartIso(fromDate),
          to: toEndIso(toDate),
          page: targetPage,
          size: pageSize,
        });
        setOtherRevenues(res.items || []);
        setOtherPage(res.page);
        setOtherTotalPages(Math.max(1, res.totalPages || 1));
        setOtherTotalElements(res.totalElements || 0);
      } catch (err: any) {
        setOtherError(err?.message || 'Không thể tải doanh thu Gói nạp & Credit.');
        setOtherRevenues([]);
      } finally {
        setLoadingOther(false);
      }
    },
    [otherRevenueType, fromDate, toDate, otherPage],
  );

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (subTab === 'orders') {
      void loadOrderCommissions(ordersPage);
    }
  }, [subTab, loadOrderCommissions, ordersPage]);

  useEffect(() => {
    if (subTab === 'other-revenues') {
      void loadOtherRevenues(otherPage);
    }
  }, [subTab, loadOtherRevenues, otherPage]);

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setOrderSearchInput('');
    setDebouncedOrderQ('');
    setOtherRevenueType('ALL');
    setOrdersPage(0);
    setOtherPage(0);
  };

  const handleRefreshAll = () => {
    void loadSummary();
    if (subTab === 'orders') {
      void loadOrderCommissions(ordersPage);
    } else {
      void loadOtherRevenues(otherPage);
    }
  };

  const dailyTrend = summary?.dailyTrend || [];
  const maxDailyTotal = Math.max(
    1,
    ...dailyTrend.map((d) => Number(d.totalRevenue || 0)),
  );
  const categoryBreakdown = summary?.categoryBreakdown || [];
  const topSellers = summary?.topSellers || [];

  return (
    <div className="flex flex-col space-y-3">
      {/* Accounting Separation Banner */}
      <div className="p-3 rounded-xl bg-violet-50/80 border border-violet-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-violet-950 shrink-0">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-extrabold">Ghi nhận Doanh thu nội bộ (Internal Revenue Recognition):</span>{' '}
            Số liệu được tổng hợp bất biến từ <strong>OrderCommissionSnapshot</strong>,{' '}
            <strong>OrderSettlement</strong>, gói nạp và giao dịch mua Credit — tách biệt hoàn toàn với
            Dòng tiền thực vào/ra ngân hàng (Actual Bank Inflow/Outflow).
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-white border border-violet-200 text-violet-900 font-bold">
            Tổng DT sàn: {formatVND(Number(summary?.totalPlatformRevenue ?? 0))}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold">
            GMV quyết toán: {formatVND(Number(summary?.totalSettledGmv ?? 0))}
          </span>
        </div>
      </div>

      {/* Global Date Filter Toolbar */}
      <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-600">Kỳ báo cáo:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setOrdersPage(0);
              setOtherPage(0);
            }}
            title="Từ ngày"
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
          />
          <span className="text-slate-400">đến</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setOrdersPage(0);
              setOtherPage(0);
            }}
            title="Đến ngày"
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
            disabled={loadingSummary || loadingOrders || loadingOther}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3 h-3 text-[#c34c36] ${loadingSummary || loadingOrders || loadingOther ? 'animate-spin' : ''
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
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
            <span className="flex items-center gap-1.5">
              <Percent className="w-3.5 h-3.5" />
              <span>Tổng hoa hồng đơn hàng</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-emerald-950">
            {formatVND(Number(summary?.totalOrderCommission ?? 0))}
          </div>
          <div className="text-[10.5px] text-emerald-800/85">
            <strong>{summary?.settledOrderCount ?? 0}</strong> đơn quyết toán · Tỷ lệ TB:{' '}
            <strong className="font-mono">{formatRatePercent(summary?.averageCommissionRate)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Phí kiểm định giữ lại</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-amber-950">
            {formatVND(Number(summary?.totalInspectionRetainedFee ?? 0))}
          </div>
          <div className="text-[10.5px] text-amber-800/85">
            Phần doanh thu kiểm định giữ lại sau phân bổ Hub
          </div>
        </div>

        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-violet-800">
            <span className="flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              <span>Doanh thu Gói nạp</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-violet-950">
            {formatVND(Number(summary?.totalPackageRevenue ?? 0))}
          </div>
          <div className="text-[10.5px] text-violet-800/85">
            Ghi nhận từ các gói Topup Package đã thanh toán
          </div>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-800">
            <span className="flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" />
              <span>Doanh thu Credit lẻ</span>
            </span>
          </div>
          <div className="text-lg font-black font-mono text-sky-950">
            {formatVND(Number(summary?.totalCreditPurchaseRevenue ?? 0))}
          </div>
          <div className="text-[10.5px] text-sky-800/85">
            Đã đồng bộ từ <span className="font-mono font-semibold">credit_purchases</span> vào doanh thu Ví hệ thống
          </div>
        </div>
      </div>

      {/* 3-Card Net Profit Summary Strip (System Wallet Ledger) */}
      {systemWallet && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-1">
            <div className="text-[11px] font-bold text-indigo-800">
              Tổng doanh thu sàn tích lũy (Ví hệ thống)
            </div>
            <div className="text-lg font-black font-mono text-indigo-950">
              {formatVND(Number(systemWallet.revenueBalance ?? 0))}
            </div>
            <div className="text-[10.5px] text-indigo-900/80 leading-relaxed">
              Hoa hồng {formatVND(Number(systemWallet.orderCommissionRevenueBalance ?? 0))} · Gói nạp{' '}
              {formatVND(Number(systemWallet.packageRevenueBalance ?? 0))} · Lượt lẻ{' '}
              {formatVND(Number(systemWallet.creditPurchaseRevenueBalance ?? 0))} · Phí KĐ{' '}
              {formatVND(Number(systemWallet.inspectionRetainedRevenueBalance ?? 0))}
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-1">
            <div className="text-[11px] font-bold text-rose-800">
              Chi phí bù cước / phát sinh ghi nhận
            </div>
            <div className="text-lg font-black font-mono text-rose-950">
              -{formatVND(Number(systemWallet.totalUnfundedExpense ?? 0))}
            </div>
            <div className="text-[10.5px] text-rose-900/80 leading-relaxed">
              Tổng chi phí không được tài trợ (<span className="font-mono">unfunded_expense</span>) phát sinh trên sổ kế toán sàn
            </div>
          </div>

          <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-3.5 space-y-1">
            <div className="text-[11px] font-bold text-emerald-900">
              Lợi nhuận ròng ước tính hệ thống
            </div>
            <div className="text-lg font-black font-mono text-emerald-950">
              {formatVND(
                Number(
                  systemWallet.estimatedNetProfit ??
                    Number(systemWallet.revenueBalance ?? 0) - Number(systemWallet.totalUnfundedExpense ?? 0),
                ),
              )}
            </div>
            <div className="text-[10.5px] text-emerald-900/80 leading-relaxed">
              Bằng Tổng doanh thu sàn − Chi phí ghi nhận (không tạo tài khoản ngân hàng ảo để tránh đếm trùng tiền mặt)
            </div>
          </div>
        </div>
      )}

      {/* Visual Analytics Row: Daily Trend + Category Breakdown + Top Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 shrink-0">
        {/* Daily Trend CSS Bar Chart */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#c34c36]" />
              <span>Xu hướng doanh thu theo ngày</span>
            </h3>
            <span className="text-[10px] text-slate-500 font-semibold">
              {dailyTrend.length} ngày có phát sinh
            </span>
          </div>
          {loadingSummary ? (
            <div className="flex-1 min-h-[150px] flex items-center justify-center text-slate-400 gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải biểu đồ...</span>
            </div>
          ) : dailyTrend.length === 0 ? (
            <div className="flex-1 min-h-[150px] flex flex-col items-center justify-center text-slate-400 text-xs gap-1">
              <TrendingUp className="w-6 h-6 text-slate-300" />
              <span>Chưa có dữ liệu doanh thu trong kỳ</span>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-end min-h-[160px] pt-4">
              <div className="flex items-end gap-1.5 h-36 overflow-x-auto pb-1">
                {dailyTrend.slice(-14).map((point) => {
                  const total = Number(point.totalRevenue || 0);
                  const heightPct = Math.max(6, Math.round((total / maxDailyTotal) * 100));
                  const shortDate = point.date?.length >= 10 ? point.date.slice(5, 10) : point.date;
                  return (
                    <div
                      key={point.date}
                      className="flex-1 min-w-[26px] h-full flex flex-col items-center justify-end group relative"
                      title={`${point.date} | Tổng: ${formatVND(total)} | Hoa hồng: ${formatVND(
                        Number(point.orderCommission || 0),
                      )} (${point.settledOrderCount} đơn) | Phí KĐ giữ lại: ${formatVND(
                        Number(point.inspectionRetainedFee || 0),
                      )} | Gói: ${formatVND(
                        Number(point.packageRevenue || 0),
                      )} | Credit: ${formatVND(Number(point.creditPurchaseRevenue || 0))}`}
                    >
                      <div className="w-full max-w-[30px] flex flex-col justify-end h-full">
                        <div
                          className="w-full rounded-t-md bg-gradient-to-t from-[#24263e] to-emerald-600 group-hover:from-[#c34c36] group-hover:to-amber-500 transition-all"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[9px] font-mono text-slate-500 mt-1 truncate max-w-full">
                        {shortDate}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="text-[10px] text-slate-400 mt-1 text-right">
                Di chuột vào từng cột để xem chi tiết hoa hồng, kiểm định, gói nạp &amp; credit
              </div>
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col">
          <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 mb-2.5">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Hoa hồng theo danh mục</span>
          </h3>
          {loadingSummary ? (
            <div className="flex-1 min-h-[150px] flex items-center justify-center text-slate-400 gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải...</span>
            </div>
          ) : categoryBreakdown.length === 0 ? (
            <div className="flex-1 min-h-[150px] flex items-center justify-center text-slate-400 text-xs">
              Chưa có dữ liệu phân bổ danh mục
            </div>
          ) : (
            <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
              {categoryBreakdown.map((cat, idx) => (
                <div
                  key={cat.categoryId || `${cat.categoryName}-${idx}`}
                  className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      {cat.categoryName || 'Chưa phân loại'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {cat.settledOrderCount} đơn · GMV {formatVND(Number(cat.totalGmv || 0))} · TB{' '}
                      <span className="font-mono font-semibold">
                        {formatRatePercent(cat.averageCommissionRate)}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono font-black text-emerald-700 shrink-0">
                    {formatVND(Number(cat.totalCommission || 0))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Sellers */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col">
          <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 mb-2.5">
            <Users className="w-4 h-4 text-emerald-600" />
            <span>Top người bán đóng góp</span>
          </h3>
          {loadingSummary ? (
            <div className="flex-1 min-h-[150px] flex items-center justify-center text-slate-400 gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải...</span>
            </div>
          ) : topSellers.length === 0 ? (
            <div className="flex-1 min-h-[150px] flex items-center justify-center text-slate-400 text-xs">
              Chưa có dữ liệu người bán
            </div>
          ) : (
            <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
              {topSellers.map((seller, idx) => (
                <div
                  key={seller.sellerId || `${seller.sellerEmail}-${idx}`}
                  className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      {seller.sellerName || seller.sellerEmail || 'Người bán'}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {seller.settledOrderCount} đơn · Thực nhận{' '}
                      {formatVND(Number(seller.totalSellerPayout || 0))}
                    </div>
                  </div>
                  <div className="font-mono font-black text-emerald-700 shrink-0">
                    {formatVND(Number(seller.totalCommission || 0))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sub-tabs Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${subTab === 'orders'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>Hoa hồng theo đơn hàng / sản phẩm</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('other-revenues')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${subTab === 'other-revenues'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Doanh thu Gói nạp &amp; Credit</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('profit-sweeps')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'profit-sweeps'
                ? 'bg-[#24263e] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Kết chuyển lợi nhuận</span>
          </button>
        </div>

        {subTab === 'orders' ? (
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={orderSearchInput}
              onChange={(e) => setOrderSearchInput(e.target.value)}
              placeholder="Tìm mã đơn, tên sản phẩm, người bán..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#24263e]"
            />
            {orderSearchInput && (
              <button
                type="button"
                onClick={() => setOrderSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : subTab === 'other-revenues' ? (
          <div className="flex items-center gap-1.5">
            {(
              [
                { value: 'ALL', label: 'Tất cả' },
                { value: 'PACKAGE', label: 'Gói nạp (Topup Package)' },
                { value: 'CREDIT', label: 'Credit lẻ (Credit Purchase)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOtherRevenueType(opt.value);
                  setOtherPage(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${otherRevenueType === opt.value
                  ? 'bg-[#24263e] text-white border-[#24263e]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {subTab === 'profit-sweeps' && (
        <AdminProfitSweepsPanel onNotice={onNotice} onOpenFundSources={onOpenFundSources} />
      )}

      {/* Sub-tab 1: Order Commissions Table */}
      {subTab === 'orders' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          {ordersError && (
            <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{ordersError}</span>
            </div>
          )}
          {loadingOrders ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
              <span className="text-xs font-semibold">Đang tải danh sách hoa hồng đơn hàng...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-1.5">
              <FileText className="w-8 h-8 text-slate-300" />
              <div className="text-xs font-bold text-slate-600">
                Chưa có đơn hàng quyết toán phù hợp bộ lọc
              </div>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Mã đơn</th>
                    <th className="py-2.5 px-3">Sản phẩm &amp; Danh mục</th>
                    <th className="py-2.5 px-3">Người bán</th>
                    <th className="py-2.5 px-3 text-right">Cơ sở tính HH</th>
                    <th className="py-2.5 px-3">Quy tắc &amp; Tỷ lệ Snapshot</th>
                    <th className="py-2.5 px-3 text-right">Doanh thu</th>
                    <th className="py-2.5 px-3 text-right">Thực nhận Seller</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Ngày quyết toán</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((item) => (
                    <tr key={item.settlementId} className="hover:bg-slate-50/70 transition align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono font-bold text-slate-900">
                        <span title={item.orderId}>#{item.orderId.slice(0, 8)}</span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[220px]">
                        <div className="font-semibold text-slate-900 truncate" title={item.postTitle || ''}>
                          {item.postTitle || '—'}
                        </div>
                        <div className="text-[10.5px] text-indigo-700 font-medium">
                          {item.categoryName || 'Chưa phân loại'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 max-w-[160px]">
                        <div className="font-medium text-slate-800 truncate" title={item.sellerName || ''}>
                          {item.sellerName || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono text-slate-800">
                        {formatVND(Number(item.commissionBase ?? item.orderFinalPrice ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 max-w-[180px]">
                        <div className="font-semibold text-slate-800 truncate" title={item.ruleName || ''}>
                          {item.ruleName || 'Mặc định'}
                        </div>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px] font-bold mt-0.5">
                          {formatRatePercent(item.commissionRate)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-black text-emerald-700">
                        +{formatVND(Number(item.platformCommission ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-semibold text-slate-800">
                        {formatVND(Number(item.sellerPayout ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600">
                        {item.settledAt ? new Date(item.settledAt).toLocaleString('vi-VN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              Tổng <strong>{ordersTotalElements}</strong> đơn quyết toán
            </span>
            <div className="flex items-center gap-1.5">
              <span>
                Trang <strong>{ordersPage + 1}</strong> / <strong>{ordersTotalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setOrdersPage((p) => Math.max(0, p - 1))}
                disabled={ordersPage === 0 || loadingOrders}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOrdersPage((p) => Math.min(ordersTotalPages - 1, p + 1))}
                disabled={ordersPage >= ordersTotalPages - 1 || loadingOrders}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Other Revenues (Topup Package & Credit Purchase) */}
      {subTab === 'other-revenues' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          {otherError && (
            <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{otherError}</span>
            </div>
          )}
          {loadingOther ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#c34c36]" />
              <span className="text-xs font-semibold">Đang tải doanh thu Gói nạp &amp; Credit...</span>
            </div>
          ) : otherRevenues.length === 0 ? (
            <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-1.5">
              <Package className="w-8 h-8 text-slate-300" />
              <div className="text-xs font-bold text-slate-600">
                Chưa có giao dịch Gói nạp hoặc Credit lẻ phù hợp bộ lọc
              </div>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Thời gian</th>
                    <th className="py-2.5 px-3">Loại doanh thu</th>
                    <th className="py-2.5 px-3">Nội dung / Gói</th>
                    <th className="py-2.5 px-3">Người mua</th>
                    <th className="py-2.5 px-3">Trạng thái</th>
                    <th className="py-2.5 px-3 text-right">Số tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {otherRevenues.map((item) => {
                    const isPackage =
                      item.revenueType === 'PACKAGE' || item.revenueType === 'TOPUP_PACKAGE';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {item.occurredAt ? new Date(item.occurredAt).toLocaleString('vi-VN') : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${isPackage
                              ? 'bg-violet-50 text-violet-800 border-violet-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                              }`}
                          >
                            {isPackage ? 'Gói nạp (Topup Package)' : 'Credit lẻ (Credit Purchase)'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          <div className="font-bold text-slate-900 truncate">{item.title}</div>
                          {item.description && (
                            <div className="text-[10.5px] text-slate-500 truncate">
                              {item.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-800 font-medium">
                          {item.userName || '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                            {formatOrderStatusLabel(item.status || 'COMPLETED')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-black text-emerald-700">
                          +{formatVND(Number(item.amount ?? 0))}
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
              Tổng <strong>{otherTotalElements}</strong> giao dịch
            </span>
            <div className="flex items-center gap-1.5">
              <span>
                Trang <strong>{otherPage + 1}</strong> / <strong>{otherTotalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setOtherPage((p) => Math.max(0, p - 1))}
                disabled={otherPage === 0 || loadingOther}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOtherPage((p) => Math.min(otherTotalPages - 1, p + 1))}
                disabled={otherPage >= otherTotalPages - 1 || loadingOther}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
