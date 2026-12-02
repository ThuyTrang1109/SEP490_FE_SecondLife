import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart3,
  PieChart,
  TrendingUp,
  Wallet,
  ShieldCheck,
  RefreshCw,
  Download,
  CheckCircle2,
  Clock,
  Layers,
  CreditCard,
  ChevronRight,
  FileSpreadsheet,
  Activity,
  Scale,
  Flag,
  FileCheck,
  AlertTriangle
} from 'lucide-react';
import {
  staffListingService,
  staffReportService,
  staffService,
  walletService,
  type ReportItemDto,
  type StaffOrderConfirmationResponse
} from '../../services';
import type { WalletWithdrawalResponseDto } from '../../services/walletService';
import { parseDateMs } from '../admin/SystemWalletTab';
import { AdminReportPeriodFilter } from '../admin/AdminReportPeriodFilter';
import {
  formatReportBounds,
  isInReportPeriod,
  reportBucket,
  reportGrouping,
  reportPeriodBounds,
  type ReportPeriod
} from '../../utils/adminReportPeriod';
import type { EscrowOrder, Language, Listing, StaffListingItemDTO } from '../../types';
import { formatVND } from '../../utils/translations';
import { observeResourceChanges } from '../../services/observeResourceChanges';

export interface StaffOverviewDashboardProps {
  lang?: Language;
  initialPendingReviewCount?: number;
  initialReports?: ReportItemDto[];
  initialMonitoredOrders?: StaffOrderConfirmationResponse[];
  payoutHoldCount?: number;
  restrictedUsersCount?: number;
  orders?: EscrowOrder[];
  listings?: Listing[];
  onNavigateTab?: (tabId: string) => void;
}

interface DonutSegment {
  label: string;
  value: number;
  color: string;
  bgBadge: string;
  subLabel?: string;
}

const SvgDonutChart: React.FC<{
  segments: DonutSegment[];
  centerTitle: string;
  centerValue: string;
  centerSub?: string;
  size?: number;
  strokeWidth?: number;
  formatValue?: (val: number) => string;
}> = ({
  segments,
  centerTitle,
  centerValue,
  centerSub,
  size = 164,
  strokeWidth = 20,
  formatValue = (v) => String(v)
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = useMemo(() => segments.reduce((s, item) => s + Math.max(0, item.value), 0), [segments]);
  const radius = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeFraction = 0;

  return (
    <div className="flex flex-col xl:flex-row items-center gap-4 min-w-0 w-full overflow-hidden">
      <div className="relative shrink-0 flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 transform">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth={strokeWidth}
          />
          {total > 0 ? (
            segments.map((seg, idx) => {
              const val = Math.max(0, seg.value);
              if (val === 0) return null;
              const fraction = val / total;
              const nonZeroCount = segments.filter((s) => s.value > 0).length;
              const dashLength = Math.max(0, fraction * circumference - (nonZeroCount > 1 ? 2 : 0));
              const dashOffset = -cumulativeFraction * circumference;
              cumulativeFraction += fraction;
              const isHovered = hoveredIdx === idx;

              return (
                <circle
                  key={idx}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-300 cursor-pointer"
                  style={{ opacity: hoveredIdx !== null && !isHovered ? 0.45 : 1 }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })
          ) : (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="transparent"
              stroke="#cbd5e1"
              strokeWidth={strokeWidth}
              strokeDasharray={`${circumference} ${circumference}`}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          {hoveredIdx !== null && segments[hoveredIdx] ? (
            <>
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 line-clamp-1 max-w-[105px]">
                {segments[hoveredIdx].label}
              </span>
              <span className="text-xs sm:text-sm font-black font-mono text-slate-900 mt-0.5 truncate max-w-[115px]">
                {formatValue(segments[hoveredIdx].value)}
              </span>
              <span className="text-[10px] font-bold text-[#c34c36]">
                {total > 0 ? `${Math.round((segments[hoveredIdx].value / total) * 100)}%` : '0%'}
              </span>
            </>
          ) : (
            <>
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                {centerTitle}
              </span>
              <span className="text-xs sm:text-sm font-black font-mono text-slate-900 mt-0.5 leading-tight truncate max-w-[115px]">
                {centerValue}
              </span>
              {centerSub && (
                <span className="text-[9px] font-bold text-emerald-700 mt-0.5">
                  {centerSub}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 w-full space-y-2">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 min-w-0 ${
                isHovered
                  ? 'bg-[#24263e] text-white border-[#24263e] shadow-xs'
                  : 'bg-slate-50/90 hover:bg-slate-100/90 border-slate-200/80 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-3 h-3 rounded-sm shrink-0 shadow-2xs" style={{ backgroundColor: seg.color }} />
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-bold truncate ${isHovered ? 'text-white' : 'text-slate-800'}`} title={seg.label}>
                    {seg.label}
                  </div>
                  {seg.subLabel && (
                    <div className={`text-[10px] truncate ${isHovered ? 'text-slate-300' : 'text-slate-500'}`} title={seg.subLabel}>
                      {seg.subLabel}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0 pl-1">
                <div className={`text-xs font-black font-mono whitespace-nowrap ${isHovered ? 'text-[#fce5da]' : 'text-slate-900'}`}>
                  {formatValue(seg.value)}
                </div>
                <span
                  className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold ${
                    isHovered ? 'bg-white/15 text-white' : seg.bgBadge
                  }`}
                >
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SvgRadialGauge: React.FC<{
  percentage: number;
  label: string;
  subLabel: string;
  color: string;
  passedText: string;
  failedText: string;
}> = ({ percentage, label, subLabel, color, passedText, failedText }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = 70;
  const stroke = 16;
  const normalizedRadius = radius - stroke / 2;
  const circumference = Math.PI * normalizedRadius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-slate-50/70 border border-slate-200/80">
      <div className="relative flex items-center justify-center" style={{ width: 170, height: 100 }}>
        <svg width={170} height={100} viewBox="0 0 170 100" className="overflow-visible">
          <path
            d={`M ${85 - normalizedRadius} 85 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${85 + normalizedRadius} 85`}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
          <path
            d={`M ${85 - normalizedRadius} 85 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${85 + normalizedRadius} 85`}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-700"
          />
        </svg>
        <div className="absolute bottom-2 flex flex-col items-center text-center">
          <span className="text-2xl font-black font-mono text-slate-900">{clamped}%</span>
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">{label}</span>
        </div>
      </div>
      <p className="text-[11px] text-slate-500 font-medium text-center mt-1">{subLabel}</p>
      <div className="w-full flex items-center justify-between text-[11px] font-bold pt-2 mt-2 border-t border-slate-200/70">
        <span className="text-emerald-700 flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          {passedText}
        </span>
        <span className="text-amber-700 flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-500" />
          {failedText}
        </span>
      </div>
    </div>
  );
};

const REASON_LABELS: Record<string, string> = {
  MISLEADING_DESCRIPTION: 'Mô tả sai sự thật',
  COUNTERFEIT: 'Hàng giả / Hàng nhái',
  FRAUD: 'Dấu hiệu gian lận',
  ITEM_NOT_RECEIVED: 'Chưa nhận được hàng',
  LATE_HANDOVER: 'Giao hàng chậm trễ',
  SELLER_CANCELLATION: 'Người bán hủy đơn',
  RETURN_NOT_AS_DESCRIBED: 'Hàng hoàn không đúng mô tả',
  DUPLICATE_LISTING: 'Tin đăng trùng lặp',
  OTHER: 'Lý do khác'
};

const BAR_COLORS = ['#c34c36', '#24263e', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6'];

export const StaffOverviewDashboard: React.FC<StaffOverviewDashboardProps> = ({
  lang = 'vi',
  initialPendingReviewCount = 0,
  initialReports = [],
  initialMonitoredOrders = [],
  payoutHoldCount = 0,
  restrictedUsersCount = 0,
  onNavigateTab
}) => {
  const [period, setPeriod] = useState<ReportPeriod>({ kind: 'ALL' });
  const [reportSection, setReportSection] = useState<'ALL' | 'REPORTS_DISPUTES' | 'LISTINGS_ORDERS' | 'WITHDRAWALS_REFUNDS'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasPartialData, setHasPartialData] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date());
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const [queueListings, setQueueListings] = useState<StaffListingItemDTO[]>([]);
  const [queueTotalElements, setQueueTotalElements] = useState<number>(initialPendingReviewCount);
  const [reports, setReports] = useState<ReportItemDto[]>(initialReports);
  const [monitoredOrders, setMonitoredOrders] = useState<StaffOrderConfirmationResponse[]>(initialMonitoredOrders);
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawalResponseDto[]>([]);

  useEffect(() => {
    if (initialReports.length > 0 && reports.length === 0) {
      setReports(initialReports);
    }
  }, [initialReports, reports.length]);

  useEffect(() => {
    if (initialMonitoredOrders.length > 0 && monitoredOrders.length === 0) {
      setMonitoredOrders(initialMonitoredOrders);
    }
  }, [initialMonitoredOrders, monitoredOrders.length]);

  const loadAllStaffData = useCallback(async () => {
    setIsLoading(true);
    try {
      const fetchAllPages = async <T,>(
        fetchPage: (page: number, size: number) => Promise<{ items?: T[]; content?: T[]; totalElements?: number; totalPages?: number } | T[]>,
        pageSize = 50,
        maxPages = 25
      ): Promise<{ items: T[]; totalElements: number }> => {
        const firstRes: any = await fetchPage(0, pageSize);
        const firstItems: T[] = Array.isArray(firstRes)
          ? firstRes
          : Array.isArray(firstRes?.items)
            ? firstRes.items
            : Array.isArray(firstRes?.content)
              ? firstRes.content
              : [];
        const totalElements = Number(firstRes?.totalElements ?? firstItems.length);
        const totalPages = Math.min(maxPages, Number(firstRes?.totalPages ?? 1));

        if (totalPages <= 1) {
          return { items: firstItems, totalElements: Math.max(totalElements, firstItems.length) };
        }

        const morePromises: Promise<any>[] = [];
        for (let p = 1; p < totalPages; p++) {
          morePromises.push(fetchPage(p, pageSize).catch(() => null));
        }
        const moreResults = await Promise.all(morePromises);
        const allItems = [...firstItems];
        moreResults.forEach((res) => {
          if (!res) return;
          const pageItems: T[] = Array.isArray(res)
            ? res
            : Array.isArray(res?.items)
              ? res.items
              : Array.isArray(res?.content)
                ? res.content
                : [];
          allItems.push(...pageItems);
        });
        return { items: allItems, totalElements: Math.max(totalElements, allItems.length) };
      };

      const [queueRes, reportsRes, ordersRes, withdrawalsRes] = await Promise.allSettled([
        fetchAllPages((page, size) => staffListingService.getStaffQueue(page, size), 50, 25),
        fetchAllPages((page, size) => staffReportService.getReportQueue(undefined, undefined, page, size), 50, 25),
        fetchAllPages((page, size) => staffService.getStaffOrderQueue({ page, size }), 50, 25),
        fetchAllPages((page, size) => walletService.getAdminWithdrawals('ALL', page, size), 100, 25)
      ]);

      if (queueRes.status === 'fulfilled' && queueRes.value) {
        setQueueListings(queueRes.value.items);
        setQueueTotalElements(queueRes.value.totalElements);
      }
      if (reportsRes.status === 'fulfilled' && reportsRes.value) {
        setReports(reportsRes.value.items);
      }
      if (ordersRes.status === 'fulfilled' && ordersRes.value) {
        setMonitoredOrders(ordersRes.value.items);
      }
      if (withdrawalsRes.status === 'fulfilled' && withdrawalsRes.value) {
        setWithdrawals(withdrawalsRes.value.items);
      }

      const settled = [queueRes, reportsRes, ordersRes, withdrawalsRes];
      setHasPartialData(
        settled.some((res) => res.status === 'rejected' || res.value.items.length < res.value.totalElements)
      );
      setLastSyncedAt(new Date());
    } catch (err) {
      console.warn('Error loading staff overview dashboard data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllStaffData();
    return observeResourceChanges(['ORDER', 'LISTING', 'WITHDRAWAL', 'NOTIFICATIONS'], () => {
      void loadAllStaffData();
    }, 60000);
  }, [loadAllStaffData]);

  const reportNow = lastSyncedAt.getTime();
  const bounds = useMemo(() => reportPeriodBounds(period, reportNow) ?? undefined, [period, reportNow]);
  const allTime = period.kind === 'ALL';
  const periodLabel = bounds ? `${formatReportBounds(bounds)} (GMT+7)` : (lang === 'vi' ? 'Toàn thời gian' : 'All time');
  const trendGrouping = reportGrouping(bounds);

  const isWithinDateRange = useCallback(
    (dateVal?: unknown) => isInReportPeriod(parseDateMs(dateVal), bounds),
    [bounds]
  );

  const applyPeriod = (next: ReportPeriod) => {
    setHoveredTrendIdx(null);
    setPeriod(next);
  };

  // ============================================================================
  // 1. REPORTS & DISPUTES ANALYTICS
  // ============================================================================
  const reportAnalytics = useMemo(() => {
    const filtered = reports.filter((r) => isWithinDateRange(r.createdAt));
    const total = filtered.length;
    const open = filtered.filter((r) => r.status === 'OPEN').length;
    const inReview = filtered.filter((r) => r.status === 'IN_REVIEW').length;
    const confirmed = filtered.filter((r) => r.status === 'CONFIRMED').length;
    const dismissed = filtered.filter((r) => r.status === 'DISMISSED').length;
    const resolved = confirmed + dismissed;
    const activeCases = open + inReview;

    const orderDisputes = filtered.filter((r) => Boolean(r.orderId));
    const listingReports = filtered.filter((r) => !r.orderId);
    const activeDisputes = orderDisputes.filter((r) => r.status === 'OPEN' || r.status === 'IN_REVIEW').length;
    const activeListingReports = listingReports.filter((r) => r.status === 'OPEN' || r.status === 'IN_REVIEW').length;

    const refundCandidates = orderDisputes.filter((r) => r.resolutionAction === 'RETURN_AND_REFUND');
    const pendingRefunds = refundCandidates.filter((r) => !r.refundedAt).length;
    const completedRefunds = refundCandidates.filter((r) => Boolean(r.refundedAt)).length;
    const refundedAmount = refundCandidates.reduce((sum, r) => sum + Number(r.refundAmount || 0), 0);

    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 100;

    const reasonMap = new Map<string, number>();
    filtered.forEach((r) => {
      const code = r.reasonCode || 'OTHER';
      reasonMap.set(code, (reasonMap.get(code) || 0) + 1);
    });

    const reasonBreakdown = Array.from(reasonMap.entries())
      .map(([code, count]) => ({
        code,
        label: REASON_LABELS[code] || code,
        count,
        share: total > 0 ? Math.round((count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return {
      total,
      open,
      inReview,
      confirmed,
      dismissed,
      resolved,
      activeCases,
      orderDisputesCount: orderDisputes.length,
      listingReportsCount: listingReports.length,
      activeDisputes,
      activeListingReports,
      pendingRefunds,
      completedRefunds,
      refundedAmount,
      resolutionRate,
      reasonBreakdown
    };
  }, [reports, isWithinDateRange]);

  // ============================================================================
  // 2. LISTING MODERATION & MONITORED ORDERS ANALYTICS
  // ============================================================================
  const moderationAndOrderAnalytics = useMemo(() => {
    const filteredQueue = queueListings.filter((item) => {
      const ts = (item as any).createdAt || (item as any).submittedAt;
      return ts ? isWithinDateRange(ts) : true;
    });
    const pendingListings = allTime ? Math.max(queueTotalElements, filteredQueue.length) : filteredQueue.length;
    const suspiciousListings = filteredQueue.filter(
      (it: any) => Array.isArray(it.duplicateMatches) && it.duplicateMatches.length > 0
    ).length;
    const normalListings = Math.max(0, pendingListings - suspiciousListings);
    const suspiciousRate = pendingListings > 0 ? Math.round((suspiciousListings / pendingListings) * 100) : 0;

    const filteredOrders = monitoredOrders.filter((o) =>
      o.paidAt ? isWithinDateRange(o.paidAt) : true
    );
    const totalMonitored = filteredOrders.length;
    const pendingConfirm = filteredOrders.filter((o) => o.confirmationStatus === 'PENDING').length;
    const confirmedOrders = filteredOrders.filter((o) => o.confirmationStatus === 'CONFIRMED').length;
    const cancelledOrders = filteredOrders.filter((o) => o.confirmationStatus === 'CANCELLED').length;
    const penalizedOrders = filteredOrders.filter(
      (o) => Number(o.latePenaltyPoints || 0) > 0 || Number(o.timeoutPenaltyPoints || 0) > 0
    ).length;

    return {
      pendingListings,
      suspiciousListings,
      normalListings,
      suspiciousRate,
      totalMonitored,
      pendingConfirm,
      confirmedOrders,
      cancelledOrders,
      penalizedOrders
    };
  }, [queueListings, queueTotalElements, monitoredOrders, allTime, isWithinDateRange]);

  // ============================================================================
  // 3. WITHDRAWALS ANALYTICS
  // ============================================================================
  const withdrawalAnalytics = useMemo(() => {
    const filtered = withdrawals.filter((w) => isWithinDateRange(w.createdAt));
    const total = filtered.length;
    const pending = filtered.filter((w) => ['PENDING', 'PROCESSING'].includes(w.status));
    const awaitingReview = filtered.filter((w) => w.status === 'TRANSFERRED_AWAITING_REVIEW');
    const completed = filtered.filter((w) => w.status === 'COMPLETED');
    const issues = filtered.filter((w) =>
      ['DISPUTED', 'DISPUTE_PROCESSING', 'TRANSFER_FAILED', 'REJECTED', 'CANCELLED'].includes(w.status)
    );
    const actionable = filtered.filter((w) =>
      ['PENDING', 'PROCESSING', 'TRANSFER_FAILED', 'DISPUTED', 'DISPUTE_PROCESSING'].includes(w.status)
    );

    const pendingAmount = pending.reduce((s, w) => s + Number(w.amount || 0), 0);
    const awaitingAmount = awaitingReview.reduce((s, w) => s + Number(w.amount || 0), 0);
    const completedAmount = completed.reduce((s, w) => s + Number(w.amount || 0), 0);
    const issueAmount = issues.reduce((s, w) => s + Number(w.amount || 0), 0);
    const actionableAmount = actionable.reduce((s, w) => s + Number(w.amount || 0), 0);
    const totalAmount = filtered.reduce((s, w) => s + Number(w.amount || 0), 0);

    const completionRate = total > 0 ? Math.round(((completed.length + awaitingReview.length) / total) * 100) : 100;

    return {
      total,
      pendingCount: pending.length,
      awaitingCount: awaitingReview.length,
      completedCount: completed.length,
      issueCount: issues.length,
      actionableCount: actionable.length,
      pendingAmount,
      awaitingAmount,
      completedAmount,
      issueAmount,
      actionableAmount,
      totalAmount,
      completionRate
    };
  }, [withdrawals, isWithinDateRange]);

  const totalActionableWorkload =
    moderationAndOrderAnalytics.pendingListings +
    reportAnalytics.activeCases +
    reportAnalytics.pendingRefunds +
    withdrawalAnalytics.actionableCount +
    payoutHoldCount;

  // ============================================================================
  // 4. TIME-SERIES TREND DATA (REPORTS/DISPUTES vs WITHDRAWALS/ORDERS)
  // ============================================================================
  const trendSeriesData = useMemo(() => {
    const bucketMap = new Map<
      string,
      { sortKey: string; label: string; reports: number; operations: number; total: number }
    >();

    const addBucket = (dateVal: unknown, field: 'reports' | 'operations') => {
      const ts = parseDateMs(dateVal);
      if (!Number.isFinite(ts) || !ts || !isInReportPeriod(ts, bounds)) return;
      const { sortKey, label } = reportBucket(ts, trendGrouping);
      const prev = bucketMap.get(sortKey) || { sortKey, label, reports: 0, operations: 0, total: 0 };
      prev[field] += 1;
      prev.total += 1;
      bucketMap.set(sortKey, prev);
    };

    reports.forEach((r) => addBucket(r.createdAt, 'reports'));
    withdrawals.forEach((w) => addBucket(w.createdAt, 'operations'));
    monitoredOrders.forEach((o) => addBucket(o.paidAt, 'operations'));
    queueListings.forEach((l: any) => addBucket(l.createdAt || l.submittedAt, 'operations'));

    const sorted = Array.from(bucketMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    return allTime ? sorted.slice(-10) : sorted;
  }, [reports, withdrawals, monitoredOrders, queueListings, bounds, trendGrouping, allTime]);

  const sparklineBars = useMemo(() => {
    if (trendSeriesData.length === 0) return [];
    const maxVal = Math.max(...trendSeriesData.map((d) => d.total), 1);
    return trendSeriesData.slice(-7).map((d) => ({
      label: d.label,
      total: d.total,
      heightPct: Math.max(14, Math.round((d.total / maxVal) * 100))
    }));
  }, [trendSeriesData]);

  const areaChartGeometry = useMemo(() => {
    const width = 620;
    const height = 210;
    const padLeft = 24;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxVal = Math.max(
      ...trendSeriesData.map((d) => Math.max(d.reports, d.operations)),
      1
    );
    const count = trendSeriesData.length;

    const points = trendSeriesData.map((d, i) => {
      const x = padLeft + (count > 1 ? (i / (count - 1)) * plotW : plotW / 2);
      const yReports = padTop + plotH - (d.reports / maxVal) * plotH;
      const yOps = padTop + plotH - (d.operations / maxVal) * plotH;
      return { x, yReports, yOps, data: d };
    });

    const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length === 0) return '';
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpx1 = p0.x + (p1.x - p0.x) * 0.45;
        const cpy1 = p0.y;
        const cpx2 = p0.x + (p1.x - p0.x) * 0.55;
        const cpy2 = p1.y;
        d += ` C ${cpx1} ${cpy1}, ${cpx2} ${cpy2}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const reportsLinePath = buildSmoothPath(points.map((p) => ({ x: p.x, y: p.yReports })));
    const reportsAreaPath =
      points.length > 1
        ? `${reportsLinePath} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
        : '';

    const opsLinePath = buildSmoothPath(points.map((p) => ({ x: p.x, y: p.yOps })));
    const opsAreaPath =
      points.length > 1
        ? `${opsLinePath} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
        : '';

    return {
      width,
      height,
      padTop,
      plotH,
      points,
      reportsLinePath,
      reportsAreaPath,
      opsLinePath,
      opsAreaPath
    };
  }, [trendSeriesData]);

  // Vertical Bar Chart Columns for Staff Operational Workload
  const workloadBarColumns = useMemo(() => {
    const cols = [
      {
        key: 'listings',
        tabId: 'review-listings',
        label: 'Tin chờ duyệt',
        sub: 'Kiểm duyệt AI',
        count: moderationAndOrderAnalytics.pendingListings,
        gradientFrom: 'from-slate-700',
        gradientTo: 'to-slate-500'
      },
      {
        key: 'listing-reports',
        tabId: 'reports-support',
        label: 'Báo cáo tin',
        sub: 'Chờ/Đang xử lý',
        count: reportAnalytics.activeListingReports,
        gradientFrom: 'from-indigo-600',
        gradientTo: 'to-indigo-400'
      },
      {
        key: 'disputes',
        tabId: 'disputes',
        label: 'Tranh chấp',
        sub: 'Đơn hàng mở',
        count: reportAnalytics.activeDisputes,
        gradientFrom: 'from-[#c34c36]',
        gradientTo: 'to-orange-400'
      },
      {
        key: 'refunds',
        tabId: 'refund-requests',
        label: 'Hoàn tiền',
        sub: 'Chờ hoàn trả',
        count: reportAnalytics.pendingRefunds,
        gradientFrom: 'from-rose-500',
        gradientTo: 'to-pink-400'
      },
      {
        key: 'withdrawals',
        tabId: 'withdrawals',
        label: 'Rút ví chờ',
        sub: 'Cần chuyển CK',
        count: withdrawalAnalytics.actionableCount,
        gradientFrom: 'from-amber-500',
        gradientTo: 'to-amber-400'
      }
    ];
    const totalCols = cols.reduce((sum, c) => sum + c.count, 0);
    const maxVal = Math.max(...cols.map((c) => c.count), 1);
    return cols.map((c) => ({
      ...c,
      heightPct: c.count > 0 ? Math.max(12, Math.round((c.count / maxVal) * 100)) : 0,
      sharePct: totalCols > 0 ? Math.round((c.count / totalCols) * 100) : 0
    }));
  }, [moderationAndOrderAnalytics, reportAnalytics, withdrawalAnalytics]);

  const handleExportCSV = () => {
    const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const rows: Array<[string, string, string, string]> = [
      ['NHÓM NGHIỆP VỤ', 'CHỈ SỐ VẬN HÀNH STAFF', 'GIÁ TRỊ THỰC TẾ', 'GHI CHÚ'],
      ['THÔNG TIN CHUNG', 'Thời điểm xuất báo cáo', nowStr, `Kỳ lọc: ${periodLabel}`],
      ['TỔNG QUAN', 'Tổng đầu việc đang chờ xử lý', String(totalActionableWorkload), 'Tin duyệt + Báo cáo + Tranh chấp + Hoàn tiền + Rút ví'],
      ['KIỂM DUYỆT TIN', 'Tin đăng chờ duyệt', String(moderationAndOrderAnalytics.pendingListings), `${moderationAndOrderAnalytics.suspiciousListings} tin nghi vấn trùng`],
      ['BÁO CÁO & TRANH CHẤP', 'Tổng số báo cáo & tranh chấp', String(reportAnalytics.total), `Tỷ lệ giải quyết: ${reportAnalytics.resolutionRate}%`],
      ['BÁO CÁO & TRANH CHẤP', 'Tranh chấp đơn hàng đang mở', String(reportAnalytics.activeDisputes), `Tổng tranh chấp đơn: ${reportAnalytics.orderDisputesCount}`],
      ['BÁO CÁO & TRANH CHẤP', 'Báo cáo tin đăng đang mở', String(reportAnalytics.activeListingReports), `Tổng báo cáo tin: ${reportAnalytics.listingReportsCount}`],
      ['HOÀN TIỀN', 'Yêu cầu hoàn tiền chờ xử lý', String(reportAnalytics.pendingRefunds), `Đã hoàn: ${reportAnalytics.completedRefunds} (${formatVND(reportAnalytics.refundedAmount)})`],
      ['CHUYỂN KHOẢN RÚT VÍ', 'Lệnh rút tiền cần xử lý', String(withdrawalAnalytics.actionableCount), formatVND(withdrawalAnalytics.actionableAmount)],
      ['CHUYỂN KHOẢN RÚT VÍ', 'Lệnh rút tiền đã hoàn tất', String(withdrawalAnalytics.completedCount), formatVND(withdrawalAnalytics.completedAmount)],
      ['GIÁM SÁT ĐƠN HÀNG', 'Đơn chờ người bán xác nhận', String(moderationAndOrderAnalytics.pendingConfirm), `Tổng đơn giám sát: ${moderationAndOrderAnalytics.totalMonitored}`]
    ];
    const csvContent =
      '\uFEFF' +
      rows
        .map((r) => r.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `bao_cao_van_hanh_staff_secondlife_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 animate-fadeIn max-w-full overflow-x-hidden">
      {/* ============================================================================ */}
      {/* 1. HEADER BANNER & FILTER TOOLBAR                                            */}
      {/* ============================================================================ */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#24263e] to-[#c34c36] text-white flex items-center justify-center shadow-sm shrink-0">
              <BarChart3 className="w-6 h-6 text-[#fce5da]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight uppercase">
                  BIỂU ĐỒ TỔNG QUAN VẬN HÀNH STAFF
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Dữ liệu thực tế từ hệ thống
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tổng hợp trực tiếp tình hình kiểm duyệt tin đăng, báo cáo vi phạm, tranh chấp Escrow, hoàn tiền và giải ngân rút ví.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAllStaffData}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="Đồng bộ lại dữ liệu biểu đồ mới nhất từ Backend"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#c34c36]' : ''}`} />
              <span>{lang === 'vi' ? 'Làm mới' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a83e2b] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Xuất báo cáo CSV' : 'Export CSV'}</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation pills */}
        <div className="my-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: lang === 'vi' ? 'Tất cả biểu đồ tổng quan' : 'All Charts', icon: Layers },
              { id: 'REPORTS_DISPUTES', label: lang === 'vi' ? 'Biểu đồ Khiếu nại & Tranh chấp' : 'Reports & Disputes', icon: Scale },
              { id: 'LISTINGS_ORDERS', label: lang === 'vi' ? 'Biểu đồ Kiểm duyệt & Đơn hàng' : 'Listings & Orders', icon: BarChart3 },
              { id: 'WITHDRAWALS_REFUNDS', label: lang === 'vi' ? 'Biểu đồ Rút ví & Nguyên nhân' : 'Withdrawals & Reasons', icon: PieChart }
            ].map((sec) => {
              const Icon = sec.icon;
              const active = reportSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setReportSection(sec.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-[#fce5da] text-[#24263e] border border-[#24263e]/20 shadow-2xs font-black'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-[11px] text-slate-400 font-mono">
            Cập nhật lúc: {lastSyncedAt.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
          </span>
        </div>

        <AdminReportPeriodFilter lang={lang} now={reportNow} appliedLabel={periodLabel} onApply={applyPeriod} />
        {hasPartialData && (
          <p role="status" className="mt-2 text-xs font-semibold text-amber-700">
            {lang === 'vi'
              ? 'Một phần phân khu chưa có quyền truy cập hoặc chưa tải đủ trang. Biểu đồ phản ánh dữ liệu khả dụng.'
              : 'Some records could not be loaded. Charts reflect the available data.'}
          </p>
        )}
      </div>

      {/* ============================================================================ */}
      {/* 2. TOP 4 KPI CARDS WITH REAL MINI SPARKLINE & PROGRESS BARS                  */}
      {/* ============================================================================ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Tổng đầu việc cần xử lý */}
        <div className="bg-gradient-to-br from-[#24263e] to-[#323556] text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-[#fce5da]/80 uppercase tracking-wider block">
                ĐẦU VIỆC CẦN XỬ LÝ
              </span>
              <span className="text-2xl sm:text-3xl font-black font-mono text-[#fce5da] mt-1 block">
                {totalActionableWorkload}
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/10 text-[#fce5da] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="flex items-end gap-1.5 h-9 mt-3 pt-2 border-t border-white/10">
            {sparklineBars.length > 0 ? (
              sparklineBars.map((bar, i) => (
                <div
                  key={i}
                  title={`${bar.label}: ${bar.total} phát sinh`}
                  className="flex-1 rounded-t bg-[#fce5da]/80 hover:bg-[#c34c36] transition-all"
                  style={{ height: `${bar.heightPct}%` }}
                />
              ))
            ) : (
              <div className="w-full text-[10px] text-slate-400 italic">Chưa có phát sinh theo ngày</div>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-300 mt-2">
            <span>
              Tranh chấp mở: <strong className="text-white font-mono">{reportAnalytics.activeDisputes}</strong>
            </span>
            <span className="text-emerald-300 font-bold">{moderationAndOrderAnalytics.pendingListings} tin duyệt</span>
          </div>
        </div>

        {/* KPI 2: Tranh chấp & Báo cáo vi phạm */}
        <div className="bg-white rounded-2xl border border-emerald-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-wider block">
                BÁO CÁO & TRANH CHẤP
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono text-emerald-700">
                  {reportAnalytics.resolutionRate}%
                </span>
                <span className="text-xs font-bold text-slate-600">
                  ({reportAnalytics.resolved}/{reportAnalytics.total} đã xử lý)
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-semibold">Đang mở / Thẩm định:</span>
              <span className="font-mono font-bold text-[#c34c36]">{reportAnalytics.activeCases} vụ việc</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${reportAnalytics.resolutionRate}%` }}
                title={`Đã xử lý: ${reportAnalytics.resolved}`}
              />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{ width: `${100 - reportAnalytics.resolutionRate}%` }}
                title={`Chưa xử lý: ${reportAnalytics.activeCases}`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
              <span>
                Đơn tranh chấp: <strong className="text-slate-800">{reportAnalytics.orderDisputesCount}</strong>
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab?.('disputes')}
                className="text-emerald-700 font-bold hover:underline cursor-pointer"
              >
                Xử lý ngay →
              </button>
            </div>
          </div>
        </div>

        {/* KPI 3: Kiểm duyệt tin & Giám sát đơn */}
        <div className="bg-white rounded-2xl border border-blue-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold text-blue-800 uppercase tracking-wider block">
                KIỂM DUYỆT & GIÁM SÁT ĐƠN
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono text-slate-900">
                  {moderationAndOrderAnalytics.pendingListings}
                </span>
                <span className="text-xs font-bold text-blue-700">
                  • {moderationAndOrderAnalytics.totalMonitored} đơn giám sát
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <FileCheck className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-semibold">Tin nghi vấn trùng AI:</span>
              <span className="font-mono font-bold text-rose-700">
                {moderationAndOrderAnalytics.suspiciousListings} tin ({moderationAndOrderAnalytics.suspiciousRate}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="bg-gradient-to-r from-blue-600 to-indigo-500 h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, moderationAndOrderAnalytics.suspiciousRate)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
              <span>
                Chờ Seller xác nhận: <strong className="text-blue-700">{moderationAndOrderAnalytics.pendingConfirm}</strong>
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab?.('review-listings')}
                className="text-blue-700 font-bold hover:underline cursor-pointer"
              >
                Duyệt tin →
              </button>
            </div>
          </div>
        </div>

        {/* KPI 4: Rút tiền ví & Hoàn tiền */}
        <div className="bg-white rounded-2xl border border-rose-200/90 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold text-rose-800 uppercase tracking-wider block">
                RÚT TIỀN VÍ & HOÀN TIỀN
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono text-slate-900">
                  {withdrawalAnalytics.actionableCount}
                </span>
                <span className="text-xs font-bold text-[#c34c36]">
                  • {reportAnalytics.pendingRefunds} hoàn tiền
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-semibold">Giá trị chờ chuyển khoản:</span>
              <span className="font-mono font-bold text-amber-800">
                {formatVND(withdrawalAnalytics.actionableAmount)}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#c34c36] to-emerald-500 h-full rounded-full transition-all"
                style={{ width: `${withdrawalAnalytics.completionRate}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
              <span>
                Đã xử lý: <strong className="text-emerald-700">{withdrawalAnalytics.completionRate}%</strong>
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab?.('withdrawals')}
                className="text-rose-700 font-bold hover:underline cursor-pointer"
              >
                Chuyển khoản →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================================ */}
      {/* 3. ROW 1 CHARTS: XU HƯỚNG PHÁT SINH & DONUT TRẠNG THÁI BÁO CÁO / TRANH CHẤP */}
      {/* ============================================================================ */}
      {(reportSection === 'ALL' || reportSection === 'REPORTS_DISPUTES') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT 7 COLS: SVG AREA & LINE CHART */}
          <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-[#24263e] text-[#fce5da] shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      BIỂU ĐỒ XU HƯỚNG PHÁT SINH NGHIỆP VỤ STAFF
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {allTime
                        ? '10 mốc thời gian gần nhất có phát sinh'
                        : trendGrouping === 'month'
                          ? 'Tổng hợp theo tháng trong kỳ'
                          : trendGrouping === 'week'
                            ? 'Tổng hợp theo tuần trong kỳ'
                            : 'Tổng hợp theo ngày trong kỳ'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs font-bold shrink-0">
                  <span className="flex items-center gap-1.5 text-slate-700 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#c34c36] inline-block shrink-0" />
                    <span>Báo cáo & Tranh chấp</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-emerald-700 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shrink-0" />
                    <span>Rút ví & Đơn giám sát</span>
                  </span>
                </div>
              </div>

              <div className="mt-4 relative overflow-hidden">
                {trendSeriesData.length > 0 ? (
                  <svg
                    viewBox={`0 0 ${areaChartGeometry.width} ${areaChartGeometry.height}`}
                    className="w-full h-56 select-none"
                  >
                    <defs>
                      <linearGradient id="staffReportsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#c34c36" stopOpacity="0.32" />
                        <stop offset="95%" stopColor="#c34c36" stopOpacity="0.02" />
                      </linearGradient>
                      <linearGradient id="staffOpsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                        <stop offset="95%" stopColor="#10b981" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {[0, 0.25, 0.5, 0.75, 1].map((step, idx) => {
                      const y = areaChartGeometry.padTop + areaChartGeometry.plotH * step;
                      return (
                        <line
                          key={idx}
                          x1={24}
                          y1={y}
                          x2={areaChartGeometry.width - 24}
                          y2={y}
                          stroke="#f1f5f9"
                          strokeDasharray="4 4"
                          strokeWidth={1}
                        />
                      );
                    })}

                    {areaChartGeometry.reportsAreaPath && (
                      <path d={areaChartGeometry.reportsAreaPath} fill="url(#staffReportsGrad)" />
                    )}
                    {areaChartGeometry.opsAreaPath && (
                      <path d={areaChartGeometry.opsAreaPath} fill="url(#staffOpsGrad)" />
                    )}

                    {areaChartGeometry.reportsLinePath && (
                      <path
                        d={areaChartGeometry.reportsLinePath}
                        fill="none"
                        stroke="#c34c36"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    )}
                    {areaChartGeometry.opsLinePath && (
                      <path
                        d={areaChartGeometry.opsLinePath}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        strokeDasharray="5 3"
                        strokeLinecap="round"
                      />
                    )}

                    {areaChartGeometry.points.map((pt, idx) => {
                      const isHovered = hoveredTrendIdx === idx;
                      return (
                        <g
                          key={idx}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredTrendIdx(idx)}
                          onMouseLeave={() => setHoveredTrendIdx(null)}
                        >
                          {isHovered && (
                            <line
                              x1={pt.x}
                              y1={areaChartGeometry.padTop}
                              x2={pt.x}
                              y2={areaChartGeometry.padTop + areaChartGeometry.plotH}
                              stroke="#24263e"
                              strokeWidth={1.5}
                              strokeDasharray="3 3"
                            />
                          )}
                          <circle cx={pt.x} cy={pt.yReports} r={16} fill="transparent" />
                          <circle cx={pt.x} cy={pt.yOps} r={16} fill="transparent" />

                          <circle
                            cx={pt.x}
                            cy={pt.yReports}
                            r={isHovered ? 6.5 : 4.5}
                            fill="#ffffff"
                            stroke="#c34c36"
                            strokeWidth={3}
                          />
                          <circle
                            cx={pt.x}
                            cy={pt.yOps}
                            r={isHovered ? 5.5 : 3.5}
                            fill="#10b981"
                            stroke="#ffffff"
                            strokeWidth={1.5}
                          />

                          {(isHovered || idx === areaChartGeometry.points.length - 1) && (
                            <g
                              transform={`translate(${Math.min(
                                Math.max(pt.x, 55),
                                areaChartGeometry.width - 55
                              )}, ${Math.max(14, Math.min(pt.yReports, pt.yOps) - 12)})`}
                            >
                              <rect
                                x="-46"
                                y="-14"
                                width="92"
                                height="18"
                                rx="6"
                                fill={isHovered ? '#24263e' : '#fce5da'}
                              />
                              <text
                                x="0"
                                y="-2"
                                textAnchor="middle"
                                fill={isHovered ? '#ffffff' : '#24263e'}
                                fontSize="9.5"
                                fontWeight="800"
                              >
                                {pt.data.total} phát sinh
                              </text>
                            </g>
                          )}

                          {(isHovered || idx % Math.ceil(areaChartGeometry.points.length / 10) === 0) && (
                            <text
                              x={pt.x}
                              y={areaChartGeometry.height - 8}
                              textAnchor="middle"
                              fill={isHovered ? '#c34c36' : '#64748b'}
                              fontSize="10.5"
                              fontWeight={isHovered ? '800' : '600'}
                            >
                              {pt.data.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="h-56 flex flex-col items-center justify-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-slate-400 text-xs">
                    <span>Chưa có phát sinh báo cáo, rút tiền hoặc đơn giám sát trong khoảng thời gian đã chọn.</span>
                  </div>
                )}

                <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  {hoveredTrendIdx !== null && trendSeriesData[hoveredTrendIdx] ? (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#24263e] text-white font-bold text-[11px]">
                          Mốc: {trendSeriesData[hoveredTrendIdx].label}
                        </span>
                        <span className="text-slate-600 font-semibold">
                          Tổng phát sinh: <strong>{trendSeriesData[hoveredTrendIdx].total}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-4 font-mono">
                        <span>
                          Báo cáo/Tranh chấp:{' '}
                          <strong className="text-[#c34c36]">{trendSeriesData[hoveredTrendIdx].reports}</strong>
                        </span>
                        <span>
                          Rút ví/Đơn:{' '}
                          <strong className="text-emerald-700">{trendSeriesData[hoveredTrendIdx].operations}</strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="text-slate-600 font-medium">
                        Tổng hợp kỳ lọc: <strong className="text-slate-900">{reportAnalytics.total} báo cáo & tranh chấp</strong>
                      </span>
                      <div className="flex items-center gap-4 font-mono">
                        <span>
                          Lệnh rút ví: <strong className="text-emerald-700">{withdrawalAnalytics.total}</strong>
                        </span>
                        <span>
                          Đơn giám sát: <strong className="text-indigo-700">{moderationAndOrderAnalytics.totalMonitored}</strong>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: DONUT CHART - TRẠNG THÁI BÁO CÁO & TRANH CHẤP */}
          <div className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                    <PieChart className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      CƠ CẤU TRẠNG THÁI BÁO CÁO & TRANH CHẤP
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Phân bổ tiến độ xử lý {reportAnalytics.total} hồ sơ vi phạm & khiếu nại
                    </p>
                  </div>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('reports-support')}
                    className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-0.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Chi tiết</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-4 min-w-0">
                <SvgDonutChart
                  centerTitle="TỔNG HỒ SƠ"
                  centerValue={`${reportAnalytics.total} hồ sơ`}
                  centerSub={`Đạt ${reportAnalytics.resolutionRate}%`}
                  formatValue={(v) => `${v} hồ sơ`}
                  segments={[
                    {
                      label: 'Chờ tiếp nhận (OPEN)',
                      subLabel: 'Hồ sơ mới gửi chưa có Staff nhận',
                      value: reportAnalytics.open,
                      color: '#f59e0b',
                      bgBadge: 'bg-amber-100 text-amber-800'
                    },
                    {
                      label: 'Đang thẩm định (IN_REVIEW)',
                      subLabel: 'Staff đang đối chiếu bằng chứng',
                      value: reportAnalytics.inReview,
                      color: '#3b82f6',
                      bgBadge: 'bg-blue-100 text-blue-800'
                    },
                    {
                      label: 'Xác nhận vi phạm (CONFIRMED)',
                      subLabel: 'Đã kết luận xử phạt / hoàn trả',
                      value: reportAnalytics.confirmed,
                      color: '#c34c36',
                      bgBadge: 'bg-rose-100 text-rose-800'
                    },
                    {
                      label: 'Đã bác bỏ (DISMISSED)',
                      subLabel: 'Không đủ căn cứ vi phạm',
                      value: reportAnalytics.dismissed,
                      color: '#10b981',
                      bgBadge: 'bg-emerald-100 text-emerald-800'
                    }
                  ]}
                />
              </div>
            </div>

            {/* Stacked Split: Tranh chấp đơn vs Báo cáo tin */}
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5 text-[#c34c36]" />
                  <span>Phân loại đối tượng khiếu nại ({reportAnalytics.total} hồ sơ)</span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('disputes')}
                  className="text-[11px] font-bold text-[#c34c36] hover:underline cursor-pointer"
                >
                  Tranh chấp →
                </button>
              </div>

              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
                {reportAnalytics.total > 0 ? (
                  <>
                    <div
                      className="bg-[#c34c36] h-full transition-all"
                      style={{ width: `${(reportAnalytics.orderDisputesCount / reportAnalytics.total) * 100}%` }}
                      title={`Tranh chấp đơn hàng: ${reportAnalytics.orderDisputesCount}`}
                    />
                    <div
                      className="bg-indigo-500 h-full transition-all"
                      style={{ width: `${(reportAnalytics.listingReportsCount / reportAnalytics.total) * 100}%` }}
                      title={`Báo cáo tin đăng: ${reportAnalytics.listingReportsCount}`}
                    />
                  </>
                ) : (
                  <div className="bg-slate-200 h-full w-full" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600 font-semibold">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#c34c36]" />
                  Tranh chấp đơn: <strong>{reportAnalytics.orderDisputesCount}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                  Báo cáo tin đăng: <strong>{reportAnalytics.listingReportsCount}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================ */}
      {/* 4. ROW 2 CHARTS: BIỂU ĐỒ CỘT ĐẦU VIỆC STAFF & RADIAL GAUGE HIỆU SUẤT         */}
      {/* ============================================================================ */}
      {(reportSection === 'ALL' || reportSection === 'LISTINGS_ORDERS') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT 7 COLS: VERTICAL COLUMN BAR CHART */}
          <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-[#fce5da] text-[#c34c36] shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      BIỂU ĐỒ CỘT PHÂN BỔ ĐẦU VIỆC CẦN XỬ LÝ
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Nhấn vào từng cột để chuyển nhanh sang phân khu nghiệp vụ tương ứng
                    </p>
                  </div>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('review-listings')}
                    className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Kiểm duyệt tin</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-6 pt-4 px-2 sm:px-6 pb-2 bg-slate-50/60 rounded-2xl border border-slate-200/70">
                <div className="h-52 flex items-end justify-around gap-3 sm:gap-6 border-b border-slate-200 pb-3 relative">
                  <div className="absolute inset-x-0 top-0 border-b border-dashed border-slate-200/80 pointer-events-none" />
                  <div className="absolute inset-x-0 top-1/2 border-b border-dashed border-slate-200/80 pointer-events-none" />

                  {workloadBarColumns.map((col, idx) => {
                    const isHovered = hoveredBarIdx === idx;
                    return (
                      <div
                        key={col.key}
                        onMouseEnter={() => setHoveredBarIdx(idx)}
                        onMouseLeave={() => setHoveredBarIdx(null)}
                        onClick={() => onNavigateTab?.(col.tabId)}
                        className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer max-w-[96px]"
                        title={`Mở ${col.label}`}
                      >
                        <div
                          className={`mb-1.5 px-2 py-0.5 rounded-lg text-xs font-black font-mono transition-all whitespace-nowrap ${
                            isHovered
                              ? 'bg-[#24263e] text-white shadow-sm -translate-y-0.5 scale-105'
                              : 'bg-white text-slate-800 border border-slate-200/90 shadow-2xs'
                          }`}
                        >
                          {col.count} <span className="text-[10px] font-bold opacity-75">({col.sharePct}%)</span>
                        </div>

                        <div className="w-full max-w-[54px] h-36 bg-slate-200/60 rounded-t-xl p-1 flex items-end overflow-hidden">
                          <div
                            className={`w-full rounded-t-lg bg-gradient-to-t ${col.gradientFrom} ${col.gradientTo} transition-all duration-500 shadow-xs group-hover:brightness-110`}
                            style={{ height: `${col.heightPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-start justify-around gap-3 sm:gap-6 pt-3">
                  {workloadBarColumns.map((col) => (
                    <div key={col.key} className="flex-1 text-center max-w-[96px]">
                      <div className="text-xs font-extrabold text-slate-800 truncate">{col.label}</div>
                      <div className="text-[10px] text-slate-500 truncate">{col.sub}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                <span className="text-emerald-800 font-bold">Tỷ lệ xử lý báo cáo:</span>
                <span className="font-mono font-black text-emerald-950 text-sm">{reportAnalytics.resolutionRate}%</span>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between">
                <span className="text-indigo-800 font-bold">Đơn chờ Seller duyệt:</span>
                <span className="font-mono font-black text-indigo-950 text-sm">{moderationAndOrderAnalytics.pendingConfirm} đơn</span>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between">
                <span className="text-rose-800 font-bold">Escrow tạm giữ (HOLD):</span>
                <span className="font-mono font-black text-rose-950 text-sm">{payoutHoldCount} đơn</span>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: RADIAL GAUGE & MONITORED ORDER BREAKDOWN */}
          <div className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-blue-100 text-blue-800 shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      HIỆU SUẤT XỬ LÝ & GIÁM SÁT XÁC NHẬN ĐƠN
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Theo dõi SLA xác nhận đơn hàng & tiến độ giải quyết tranh chấp
                    </p>
                  </div>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('monitor-transactions')}
                    className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Giám sát</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <SvgRadialGauge
                  percentage={reportAnalytics.resolutionRate}
                  label="TỶ LỆ GIẢI QUYẾT"
                  subLabel={`Đã xử lý: ${reportAnalytics.resolved}/${reportAnalytics.total} hồ sơ`}
                  color="#10b981"
                  passedText={`${reportAnalytics.resolved} Đã xong`}
                  failedText={`${reportAnalytics.activeCases} Đang mở`}
                />

                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span>Seller đã xác nhận</span>
                      <span className="font-mono text-emerald-700">{moderationAndOrderAnalytics.confirmedOrders} đơn</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 mt-1.5 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all"
                        style={{
                          width: `${
                            moderationAndOrderAnalytics.totalMonitored > 0
                              ? Math.round((moderationAndOrderAnalytics.confirmedOrders / moderationAndOrderAnalytics.totalMonitored) * 100)
                              : 0
                          }%`
                        }}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span>Chờ Seller xác nhận</span>
                      <span className="font-mono text-[#c34c36]">{moderationAndOrderAnalytics.pendingConfirm} đơn</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 mt-1.5 overflow-hidden">
                      <div
                        className="h-full bg-[#c34c36] rounded-full transition-all"
                        style={{
                          width: `${
                            moderationAndOrderAnalytics.totalMonitored > 0
                              ? Math.round((moderationAndOrderAnalytics.pendingConfirm / moderationAndOrderAnalytics.totalMonitored) * 100)
                              : 0
                          }%`
                        }}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-900">Đơn trễ hạn / Bị phạt:</span>
                    <span className="font-mono font-black text-amber-950">{moderationAndOrderAnalytics.penalizedOrders} đơn</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Tin thường chờ duyệt:{' '}
                <strong className="font-mono text-slate-900">{moderationAndOrderAnalytics.normalListings} tin</strong>
              </span>
              <span className="text-slate-600">
                Tin nghi vấn trùng:{' '}
                <strong className="text-rose-700">{moderationAndOrderAnalytics.suspiciousListings} tin</strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================ */}
      {/* 5. ROW 3 CHARTS: DONUT RÚT TIỀN VÍ & BIỂU ĐỒ NGANG NGUYÊN NHÂN BÁO CÁO      */}
      {/* ============================================================================ */}
      {(reportSection === 'ALL' || reportSection === 'WITHDRAWALS_REFUNDS') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT 6 COLS: WITHDRAWAL STATUS DONUT CHART */}
          <div className="lg:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      CƠ CẤU XỬ LÝ CHUYỂN KHOẢN RÚT VÍ
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Phân bổ {withdrawalAnalytics.total} yêu cầu rút tiền ({formatVND(withdrawalAnalytics.totalAmount)})
                    </p>
                  </div>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('withdrawals')}
                    className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Xử lý rút ví</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-4 min-w-0">
                <SvgDonutChart
                  centerTitle="TỔNG LỆNH RÚT"
                  centerValue={`${withdrawalAnalytics.total} lệnh`}
                  centerSub={`${withdrawalAnalytics.completedCount} hoàn tất`}
                  formatValue={(v) => `${v} lệnh`}
                  segments={[
                    {
                      label: 'Đã hoàn tất',
                      subLabel: formatVND(withdrawalAnalytics.completedAmount),
                      value: withdrawalAnalytics.completedCount,
                      color: '#10b981',
                      bgBadge: 'bg-emerald-100 text-emerald-800'
                    },
                    {
                      label: 'Đã CK - Chờ đối soát',
                      subLabel: formatVND(withdrawalAnalytics.awaitingAmount),
                      value: withdrawalAnalytics.awaitingCount,
                      color: '#3b82f6',
                      bgBadge: 'bg-blue-100 text-blue-800'
                    },
                    {
                      label: 'Chờ tiếp nhận / Đang xử lý',
                      subLabel: formatVND(withdrawalAnalytics.pendingAmount),
                      value: withdrawalAnalytics.pendingCount,
                      color: '#f59e0b',
                      bgBadge: 'bg-amber-100 text-amber-800'
                    },
                    {
                      label: 'Khiếu nại / Lỗi CK / Từ chối',
                      subLabel: formatVND(withdrawalAnalytics.issueAmount),
                      value: withdrawalAnalytics.issueCount,
                      color: '#f43f5e',
                      bgBadge: 'bg-rose-100 text-rose-800'
                    }
                  ]}
                />
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-slate-800">
                  Tiến độ giải ngân rút tiền ({withdrawalAnalytics.total} lệnh)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Đạt {withdrawalAnalytics.completionRate}%
                </span>
              </div>

              <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden flex p-0.5 gap-0.5">
                {withdrawalAnalytics.total > 0 ? (
                  <>
                    <div
                      className="bg-emerald-500 h-full rounded-l-full"
                      style={{ width: `${(withdrawalAnalytics.completedCount / withdrawalAnalytics.total) * 100}%` }}
                    />
                    <div
                      className="bg-blue-500 h-full"
                      style={{ width: `${(withdrawalAnalytics.awaitingCount / withdrawalAnalytics.total) * 100}%` }}
                    />
                    <div
                      className="bg-amber-400 h-full"
                      style={{ width: `${(withdrawalAnalytics.pendingCount / withdrawalAnalytics.total) * 100}%` }}
                    />
                    <div
                      className="bg-rose-500 h-full rounded-r-full"
                      style={{ width: `${(withdrawalAnalytics.issueCount / withdrawalAnalytics.total) * 100}%` }}
                    />
                  </>
                ) : (
                  <div className="bg-slate-200 h-full w-full rounded-full" />
                )}
              </div>
            </div>
          </div>

          {/* RIGHT 6 COLS: HORIZONTAL BAR CHART - NGUYÊN NHÂN BÁO CÁO & VI PHẠM */}
          <div className="lg:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-purple-100 text-purple-800 shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide truncate">
                      PHÂN LOẠI NGUYÊN NHÂN BÁO CÁO & KHIẾU NẠI
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Thống kê lý do phát sinh từ {reportAnalytics.total} báo cáo thực tế
                    </p>
                  </div>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('reports-support')}
                    className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* 3 Mini Summary Pills */}
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-amber-800 uppercase block">Đang mở</span>
                    <span className="text-lg font-black font-mono text-amber-950">{reportAnalytics.activeCases}</span>
                  </div>
                  <Clock className="w-5 h-5 text-amber-600" />
                </div>

                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-rose-700 uppercase block">Vi phạm</span>
                    <span className="text-lg font-black font-mono text-rose-950">{reportAnalytics.confirmed}</span>
                  </div>
                  <AlertTriangle className="w-5 h-5 text-rose-600" />
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-emerald-700 uppercase block">Đã bác bỏ</span>
                    <span className="text-lg font-black font-mono text-emerald-950">{reportAnalytics.dismissed}</span>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>
              </div>

              {/* Horizontal Reason Bars */}
              <div className="mt-5 space-y-3">
                {reportAnalytics.reasonBreakdown.length > 0 ? (
                  reportAnalytics.reasonBreakdown.map((item, idx) => {
                    const barColor = BAR_COLORS[idx % BAR_COLORS.length];
                    return (
                      <div
                        key={item.code}
                        className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 hover:border-slate-300 transition space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: barColor }} />
                            <span className="font-extrabold text-slate-800 truncate">{item.label}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-900 font-black font-mono text-[11px] shrink-0">
                            {item.count} vụ ({item.share}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(5, item.share)}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 rounded-xl bg-slate-50 text-center text-xs text-slate-400">
                    Chưa có hồ sơ báo cáo vi phạm nào trong kỳ lọc hiện tại.
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Tổng tiền đã hoàn trả qua khiếu nại: <strong className="font-mono text-slate-800">{formatVND(reportAnalytics.refundedAmount)}</strong></span>
              <button
                type="button"
                onClick={() => onNavigateTab?.('refund-requests')}
                className="font-bold text-[#c34c36] hover:underline cursor-pointer"
              >
                Yêu cầu hoàn tiền →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================ */}
      {/* 6. BẢNG TỔNG HỢP ĐỐI SOÁT NGHIỆP VỤ STAFF (100% REAL DATA)                   */}
      {/* ============================================================================ */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#c34c36]" />
            <h3 className="font-black text-xs sm:text-sm text-slate-900 uppercase tracking-wide">
              BẢNG TỔNG HỢP TRẠNG THÁI NGHIỆP VỤ TRONG CA TRỰC
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Bấm vào từng phân khu để chuyển nhanh sang màn hình xử lý chi tiết
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/90 text-slate-600 text-[11px] font-extrabold uppercase tracking-wider">
                <th className="py-3 px-4">Phân khu nghiệp vụ</th>
                <th className="py-3 px-4">Chỉ số trọng yếu</th>
                <th className="py-3 px-4 text-right">Số liệu hiện hành</th>
                <th className="py-3 px-4 text-center">Trạng thái ca trực</th>
                <th className="py-3 px-4 text-right">Điều hướng nhanh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Kiểm duyệt tin đăng</td>
                <td className="py-3 px-4 text-slate-600">Tin chờ duyệt / Tin nghi vấn trùng lặp AI</td>
                <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                  {moderationAndOrderAnalytics.pendingListings} chờ / {moderationAndOrderAnalytics.suspiciousListings} nghi vấn
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      moderationAndOrderAnalytics.pendingListings > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {moderationAndOrderAnalytics.pendingListings > 0 ? 'Cần kiểm duyệt' : 'Đã duyệt hết'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('review-listings')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Kiểm duyệt tin →
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Báo cáo vi phạm & Hỗ trợ</td>
                <td className="py-3 px-4 text-slate-600">Báo cáo tin đăng đang mở / Tổng báo cáo</td>
                <td className="py-3 px-4 text-right font-mono font-black text-indigo-900">
                  {reportAnalytics.activeListingReports} mở / {reportAnalytics.listingReportsCount} tổng
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      reportAnalytics.activeListingReports > 0
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {reportAnalytics.activeListingReports > 0 ? 'Đang chờ thẩm định' : 'Ổn định'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('reports-support')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Xem báo cáo →
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Tranh chấp đơn hàng & Bằng chứng</td>
                <td className="py-3 px-4 text-slate-600">Tranh chấp đang mở / Tổng tranh chấp đơn</td>
                <td className="py-3 px-4 text-right font-mono font-black text-rose-700">
                  {reportAnalytics.activeDisputes} mở / {reportAnalytics.orderDisputesCount} tổng
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      reportAnalytics.activeDisputes > 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {reportAnalytics.activeDisputes > 0 ? 'Ưu tiên xử lý' : 'Không có tranh chấp'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('disputes')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Xử lý tranh chấp →
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Yêu cầu hoàn tiền</td>
                <td className="py-3 px-4 text-slate-600">Chờ hoàn tiền / Đã hoàn trả thành công</td>
                <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                  {reportAnalytics.pendingRefunds} chờ / {reportAnalytics.completedRefunds} đã hoàn
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      reportAnalytics.pendingRefunds > 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {reportAnalytics.pendingRefunds > 0 ? 'Cần duyệt hoàn tiền' : 'Đã hoàn tất'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('refund-requests')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Yêu cầu hoàn tiền →
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Xử lý chuyển khoản rút ví</td>
                <td className="py-3 px-4 text-slate-600">Lệnh cần xử lý / Tổng giá trị chờ chuyển</td>
                <td className="py-3 px-4 text-right font-mono font-black text-amber-900">
                  {withdrawalAnalytics.actionableCount} lệnh ({formatVND(withdrawalAnalytics.actionableAmount)})
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      withdrawalAnalytics.actionableCount > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {withdrawalAnalytics.actionableCount > 0 ? 'Cần chuyển khoản' : 'Đã xử lý hết'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('withdrawals')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Xử lý rút ví →
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70 transition">
                <td className="py-3 px-4 font-bold text-slate-800">Giám sát giao dịch & Hạn chế User</td>
                <td className="py-3 px-4 text-slate-600">Đơn chờ Seller xác nhận / Tài khoản đang hạn chế</td>
                <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                  {moderationAndOrderAnalytics.pendingConfirm} đơn / {restrictedUsersCount} tài khoản
                </td>
                <td className="py-3 px-4 text-center">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    {moderationAndOrderAnalytics.totalMonitored} đơn theo dõi
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('monitor-transactions')}
                    className="text-[#c34c36] hover:underline font-bold cursor-pointer"
                  >
                    Giám sát giao dịch →
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
