import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { formatOrderStatusLabel, formatEscrowStatusLabel } from '../../utils/enumLabels';
import {
  Wallet,
  TrendingUp,
  Truck,
  ShieldCheck,
  RefreshCw,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  AlertCircle,
  FileText,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  X,
  Info,
  Search,
  Filter,
  CheckCircle2,
  Building2,
  Layers,
  Eye,
  Zap,
  ArrowRightLeft,
  GitBranch,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { adminReportExportService } from '../../services/adminReportExportService';
import { ReportExportButtons } from './ReportExportButtons';
import {
  systemWalletService,
  orderService,
} from '../../services';
import {
  fundSourceService,
  formatTraceEventDisplay,
  type FinancialTraceLayer,
  type TransactionFlowTraceResponse,
} from '../../services/fundSourceService';
import { adminOrderService, AdminOrderResponse } from '../../services/adminOrderService';
import { inspectorService, InspectionOrderDto } from '../../services/inspectorService';
import { AdminInspectionFundsModal } from './AdminInspectionFundsModal';
import { SystemWalletBalanceDialog } from './SystemWalletBalanceDialog';
import { SystemWalletLalamoveSettlePanel } from './SystemWalletLalamoveSettlePanel';
import { AdminFundSourceAccountsPanel } from './AdminFundSourceAccountsPanel';
import { AdminFundFlowHistoryPanel } from './AdminFundFlowHistoryPanel';
import { AdminRevenueCommissionPanel } from './AdminRevenueCommissionPanel';
import type { SystemWalletBalanceFund } from '../../services/systemWalletService';
import { isValidUUID } from '../../utils/negotiationHelper';
import {
  toSystemWalletHistoryItem,
  getSystemWalletBreakdownLines,
  isInternalCommissionTransfer,
} from '../../utils/systemWalletHistory';
import {
  SystemWalletData,
  SystemWalletFundCategory,
  SystemWalletTransaction,
  SystemWalletTransactionFilter,
  OrderSettlementDTO,
  OrderCommissionDTO,
} from '../../types';
import { formatVND } from '../../utils/translations';

export type SystemWalletFilterType =
  | 'ALL'
  | 'PRODUCT_ESCROW'
  | 'USER_SHIPPING'
  | 'HUB_PAYOUT'
  | 'COMMISSION'
  | 'PACKAGE_REVENUE'
  | 'CARRIER_PAYOUT'
  | 'SHIPPING'
  | 'PAYMENT_HOLD'
  | 'INSPECTION_HOLD'
  | 'SETTLEMENT'
  | 'REFUND'
  | 'RETURN_SHIPPING_FEE';

export type SystemWalletViewMode = 'ALL_UNIFIED' | 'ESCROW_ORDERS' | 'INSPECTION_ORDERS';

type UnifiedPlatformItem = ReturnType<typeof toSystemWalletHistoryItem> & { itemTitle?: string };

export type SystemWalletWorkspace =
  | 'system-ledger'
  | 'fund-flows'
  | 'revenue-commission'
  | 'lalamove-expenses'
  | 'fund-sources';

const ORDER_TRACE_LAYER_META: Record<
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

function getOrderTraceLayerMeta(layer?: string | null) {
  const key = (layer || '').toUpperCase() as FinancialTraceLayer;
  return (
    ORDER_TRACE_LAYER_META[key] || {
      label: layer || 'Sự kiện',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
    }
  );
}

export interface SystemWalletTabProps {
  onOpenInspectionAudit?: (orderId: string) => void;
  initialWorkspace?: SystemWalletWorkspace;
  initialFundTransactionId?: string | null;
  initialWithdrawalId?: string | null;
  onConsumeFundDeepLink?: () => void;
  onOpenWithdrawalRequest?: (referenceCodeOrId: string) => void;
  onNotice?: (msg: string) => void;
}

/**
 * Robust date parser supporting ISO, SQL timestamp, DD/MM/YYYY, epoch numbers, and Spring Jackson arrays.
 */
export const parseDateMs = (val: any): number => {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) {
    const t = val.getTime();
    return isNaN(t) ? 0 : t;
  }
  if (Array.isArray(val)) {
    const year = val[0] || 1970;
    const month = (val[1] || 1) - 1;
    const day = val[2] || 1;
    const hour = val[3] || 0;
    const min = val[4] || 0;
    const sec = val[5] || 0;
    return new Date(Date.UTC(year, month, day, hour, min, sec)).getTime();
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.includes('T')) {
      const t = Date.parse(trimmed);
      if (!isNaN(t)) return t;
    }
    const isoLike = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (isoLike) {
      const year = parseInt(isoLike[1], 10);
      const month = parseInt(isoLike[2], 10) - 1;
      const day = parseInt(isoLike[3], 10);
      const hour = isoLike[4] ? parseInt(isoLike[4], 10) : 0;
      const min = isoLike[5] ? parseInt(isoLike[5], 10) : 0;
      const sec = isoLike[6] ? parseInt(isoLike[6], 10) : 0;
      return new Date(year, month, day, hour, min, sec).getTime();
    }
    const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const month = parseInt(dmy[2], 10) - 1;
      const year = parseInt(dmy[3], 10);
      const hour = dmy[4] ? parseInt(dmy[4], 10) : 0;
      const min = dmy[5] ? parseInt(dmy[5], 10) : 0;
      const sec = dmy[6] ? parseInt(dmy[6], 10) : 0;
      return new Date(year, month, day, hour, min, sec).getTime();
    }
    const t = Date.parse(trimmed);
    if (!isNaN(t)) return t;
  }
  return 0;
};

export const SystemWalletTab: React.FC<SystemWalletTabProps> = ({
  onOpenInspectionAudit,
  initialWorkspace,
  initialFundTransactionId,
  initialWithdrawalId,
  onConsumeFundDeepLink,
  onOpenWithdrawalRequest,
  onNotice,
}) => {
  const [workspace, setWorkspace] = useState<SystemWalletWorkspace>(
    initialWorkspace || (initialFundTransactionId || initialWithdrawalId ? 'fund-flows' : 'system-ledger')
  );
  const [selectedSourceAccountIdForFlows, setSelectedSourceAccountIdForFlows] = useState<string | null>(null);

  useEffect(() => {
    if (initialFundTransactionId || initialWithdrawalId) {
      setWorkspace('fund-flows');
    } else if (initialWorkspace) {
      setWorkspace(initialWorkspace);
    }
  }, [initialWorkspace, initialFundTransactionId, initialWithdrawalId]);

  const [wallet, setWallet] = useState<SystemWalletData | null>(null);
  const [transactions, setTransactions] = useState<SystemWalletTransaction[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageSize] = useState(100);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const historyRequest = useRef(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Inspection Funds Integration state
  const [inspectionOrders, setInspectionOrders] = useState<InspectionOrderDto[]>([]);
  const [isLoadingInspection, setIsLoadingInspection] = useState(false);
  const [activeViewMode, setActiveViewMode] = useState<SystemWalletViewMode>('ALL_UNIFIED');
  const [inspectionSearchQuery, setInspectionSearchQuery] = useState('');
  const [inspectionStatusFilter, setInspectionStatusFilter] = useState<'ALL' | 'HELD' | 'SETTLED'>('ALL');
  const [localAuditOrderId, setLocalAuditOrderId] = useState<string | null>(null);

  // Filters state for transactions
  const [activeFilter, setActiveFilter] = useState<SystemWalletFilterType>('ALL');
  const [searchOrderId, setSearchOrderId] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [balanceFund, setBalanceFund] = useState<SystemWalletBalanceFund | null>(null);
  const viewingShippingHistory = activeFilter === 'SHIPPING' || activeFilter === 'USER_SHIPPING';

  // Selected Order Detail Modal (when clicking orderId for Escrow)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<UnifiedPlatformItem | null>(null);
  const [settlementData, setSettlementData] = useState<OrderSettlementDTO | null>(null);
  const [commissionData, setCommissionData] = useState<OrderCommissionDTO | null>(null);
  const [orderDetailData, setOrderDetailData] = useState<AdminOrderResponse | null>(null);
  const [isLoadingOrderInfo, setIsLoadingOrderInfo] = useState(false);
  const [orderInfoError, setOrderInfoError] = useState<string | null>(null);
  const orderInfoRequest = useRef(0);

  // 1-Click Order Financial Trace state inside Order Detail Modal
  const [showOrderTrace, setShowOrderTrace] = useState(false);
  const [orderTraceData, setOrderTraceData] = useState<TransactionFlowTraceResponse | null>(null);
  const [isLoadingOrderTrace, setIsLoadingOrderTrace] = useState(false);
  const [orderTraceError, setOrderTraceError] = useState<string | null>(null);
  const orderTraceRequest = useRef(0);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchOrderId.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchOrderId]);

  const fetchWallet = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await systemWalletService.getSystemWallet();
      setWallet(data);
    } catch (err: any) {
      console.error('Error fetching system wallet:', err);
      setErrorMessage(err?.message || 'Không thể tải số dư ví hệ thống.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchInspectionOrders = useCallback(async () => {
    setIsLoadingInspection(true);
    try {
      const res = await inspectorService.getAllOrders(undefined, 0, 100);
      const extracted = res?.items || (res as any)?.content || (Array.isArray(res) ? res : []);
      const list: InspectionOrderDto[] = Array.isArray(extracted) ? [...extracted] : [];
      setInspectionOrders(list);

      // Đồng bộ danh sách đơn kiểm định vào cache
      try {
        localStorage.setItem('all_inspection_orders_cache', JSON.stringify(list));
      } catch { }
    } catch (err: any) {
      console.warn('Could not fetch inspection orders in SystemWalletTab:', err);
      setInspectionOrders([]);
    } finally {
      setIsLoadingInspection(false);
    }
  }, []);

  const fetchTransactions = useCallback(
    async (page = 0, filterType = activeFilter, orderQuery = debouncedSearch) => {
      const request = ++historyRequest.current;
      setIsLoadingHistory(true);
      setHistoryError(false);
      try {
        const baseFilter: SystemWalletTransactionFilter = {
          page,
          size: pageSize,
        };

        if (isValidUUID(orderQuery)) {
          baseFilter.orderId = orderQuery;
        }

        // Composite type/category filters (combine regular + inspection or package + credit revenue variants)
        if (filterType === 'REFUND' || filterType === 'RETURN_SHIPPING_FEE' || filterType === 'PACKAGE_REVENUE') {
          const [resA, resB] = filterType === 'PACKAGE_REVENUE'
            ? await Promise.all([
                systemWalletService.getTransactions({ ...baseFilter, fundCategory: 'PACKAGE_REVENUE' }),
                systemWalletService.getTransactions({ ...baseFilter, fundCategory: 'CREDIT_PURCHASE_REVENUE' }),
              ])
            : await Promise.all([
                systemWalletService.getTransactions({ ...baseFilter, type: filterType === 'REFUND' ? 'REFUND' : 'RETURN_SHIPPING_FEE' }),
                systemWalletService.getTransactions({ ...baseFilter, type: filterType === 'REFUND' ? 'INSPECTION_REFUND' : 'INSPECTION_RETURN_SHIPPING' }),
              ]);
          if (request !== historyRequest.current) return;
          const mergedMap = new Map<string, SystemWalletTransaction>();
          for (const tx of [...resA.items, ...resB.items]) {
            mergedMap.set(tx.entryId || String(tx.id), tx);
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => parseDateMs(b.createdAt) - parseDateMs(a.createdAt) || b.id - a.id
          );
          setTransactions(merged);
          setCurrentPage(page);
          setTotalPages(Math.max(resA.totalPages || 1, resB.totalPages || 1));
          return;
        }

        const filter: SystemWalletTransactionFilter = { ...baseFilter };
        if (
          filterType === 'COMMISSION' ||
          filterType === 'PRODUCT_ESCROW' ||
          filterType === 'HUB_PAYOUT' ||
          filterType === 'CARRIER_PAYOUT'
        ) {
          filter.fundCategory = filterType;
        } else if (filterType === 'SHIPPING' || filterType === 'USER_SHIPPING') {
          filter.hasShipping = true;
        } else if (filterType === 'PAYMENT_HOLD' || filterType === 'INSPECTION_HOLD') {
          filter.type = filterType;
        } else if (filterType === 'SETTLEMENT') {
          filter.type = 'SETTLEMENT';
          filter.fundCategory = 'PRODUCT_ESCROW';
        }

        const res = await systemWalletService.getTransactions(filter);
        if (request !== historyRequest.current) return;
        setTransactions(res.items);
        setCurrentPage(res.page);
        setTotalPages(res.totalPages || 1);
      } catch (err: any) {
        console.error('Error fetching system transactions:', err);
        if (request === historyRequest.current) {
          setTransactions([]);
          setTotalPages(1);
          setHistoryError(true);
        }
      } finally {
        if (request === historyRequest.current) setIsLoadingHistory(false);
      }
    },
    [activeFilter, debouncedSearch, pageSize]
  );

  useEffect(() => {
    fetchWallet();
    fetchInspectionOrders();
  }, [fetchWallet, fetchInspectionOrders]);

  useEffect(() => {
    fetchTransactions(0, activeFilter, debouncedSearch);
  }, [debouncedSearch, fetchTransactions]);

  const handleRefreshAll = () => {
    fetchWallet();
    fetchInspectionOrders();
    fetchTransactions(currentPage, activeFilter, debouncedSearch);
  };

  const handleFilterChange = (type: SystemWalletFilterType) => {
    if (activeViewMode === 'INSPECTION_ORDERS') {
      setActiveViewMode('ALL_UNIFIED');
    }
    setActiveFilter(type);
    setCurrentPage(0);
  };

  const handleResetFilters = () => {
    setActiveFilter('ALL');
    setSearchOrderId('');
    setCurrentPage(0);
  };

  // Metrics for Inspection Funds
  const inspectionMetrics = useMemo(() => {
    let heldReserveTotal = 0;
    let inspectionShippingHeld = 0;
    let inspectionFeesAwaitingSettlement = 0;
    let totalInspectionCollected = 0;
    let activeInspectionOrdersCount = 0;
    let settledInspectionOrdersCount = 0;

    inspectionOrders.forEach((ord) => {
      const isSettled = Boolean(ord.feeSettledAt);
      const isPaid = Boolean(ord.sellerPaidAt || ord.buyerPaidAt);
      const reserve = Number(ord.returnShippingReserveFee || 0);
      const shipping = Number(ord.shippingFee || 0);
      const fee = Number(ord.inspectionFee || (ord as any).inspectionFeeVnd || 0);
      const deposit = Number(ord.buyerCommitmentDeposit || 0);

      const collected =
        (ord.sellerPaidAt ? (ord.sellerFeeShare || 0) : 0) +
        (ord.buyerPaidAt ? (ord.buyerFeeShare || 0) : 0) +
        deposit;

      totalInspectionCollected += collected;

      if (isSettled) {
        settledInspectionOrdersCount++;
      } else if (isPaid) {
        activeInspectionOrdersCount++;
        heldReserveTotal += reserve;
        inspectionShippingHeld += shipping;
        inspectionFeesAwaitingSettlement += fee;
      }
    });

    return {
      heldReserveTotal,
      inspectionShippingHeld,
      inspectionFeesAwaitingSettlement,
      totalInspectionCollected,
      activeInspectionOrdersCount,
      settledInspectionOrdersCount,
      totalInspectionHeld: heldReserveTotal + inspectionShippingHeld + inspectionFeesAwaitingSettlement,
    };
  }, [inspectionOrders]);

  // 0. Ví tổng hệ thống (Total System Balance) - lấy trực tiếp từ Database
  const totalSystemBalance = Number(wallet?.totalBalance ?? 0);

  // Grand Total of all managed funds - lấy trực tiếp từ Database
  const grandTotalHeld =
    Number(wallet?.heldBalance ?? 0) +
    Number(wallet?.shippingBalance ?? 0) +
    Number(wallet?.inspectionHeldBalance ?? 0);

  // 1. Tổng tiền hàng đang giữ (Product Escrow) - lấy trực tiếp từ Database
  const totalProductHeld = Number(wallet?.heldBalance ?? 0);

  // 2. Tổng tiền kiểm định đang giữ (Inspection Escrow) - lấy trực tiếp từ Database
  const totalInspectionHeld = Number(wallet?.inspectionHeldBalance ?? 0);

  // 3. Tổng tiền ship đã thu của người dùng (All User Shipping Held) - lấy trực tiếp từ Database
  const totalUserShippingHeld = Number(wallet?.shippingBalance ?? 0);

  // 4. Tổng tiền đã thanh toán cho bên Hub (All Hub Payouts) - lấy trực tiếp từ Database
  const totalHubPaid = Number(wallet?.totalHubPaid ?? 0);

  const getTransactionBadgeClass = (type: string, category: SystemWalletFundCategory) => {
    if (category === 'CARRIER_PAYOUT' || type === 'LALAMOVE_SETTLEMENT') {
      return 'bg-teal-100 text-teal-900 border-teal-300';
    }
    if (category === 'PACKAGE_REVENUE' || category === 'CREDIT_PURCHASE_REVENUE') return 'bg-violet-100 text-violet-800 border-violet-200';
    if (category === 'COMMISSION') return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    if (category === 'HUB_PAYOUT') return 'bg-purple-100 text-purple-800 border-purple-300';
    switch (type) {
      case 'PAYMENT_HOLD':
      case 'INSPECTION_HOLD':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'SETTLEMENT':
      case 'INSPECTION_SETTLEMENT':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'REFUND':
      case 'INSPECTION_REFUND':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'RETURN_SHIPPING_FEE':
      case 'INSPECTION_RETURN_SHIPPING':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-300';
    }
  };

  const unifiedTransactions = useMemo(() => {
    const titles = new Map(inspectionOrders.map((order) => [order.id, order.postTitle]));
    return transactions.map((transaction) => {
      const item = toSystemWalletHistoryItem(transaction);
      return { ...item, itemTitle: item.source === 'INSPECTION' ? titles.get(item.orderId) : undefined };
    }).sort((a, b) => parseDateMs(b.createdAt) - parseDateMs(a.createdAt) || b.transaction.id - a.transaction.id);
  }, [transactions, inspectionOrders]);

  const displayedUnifiedItems = useMemo(() => {
    // Hoa hồng sàn tách sang tab "Doanh thu & Hoa hồng"; doanh thu gói/credit vẫn hiển thị dòng cộng (+) trong ví tổng hệ thống
    let list = unifiedTransactions.filter(
      (item) =>
        item.fundCategory !== 'COMMISSION' &&
        item.typeLabel !== 'Hoa hồng sàn'
    );

    if (activeFilter === 'PRODUCT_ESCROW') {
      list = list.filter((item) => item.fundCategory === 'PRODUCT_ESCROW');
    } else if (activeFilter === 'HUB_PAYOUT') {
      list = list.filter((item) =>
        item.fundCategory === 'HUB_PAYOUT' ||
        item.typeLabel === 'Thanh toán ví Hub' ||
        item.typeLabel === 'Thanh toán ví trung tâm kiểm định'
      );
    } else if (activeFilter === 'CARRIER_PAYOUT') {
      list = list.filter((item) =>
        item.fundCategory === 'CARRIER_PAYOUT' || item.type === 'LALAMOVE_SETTLEMENT'
      );
    } else if (activeFilter === 'PACKAGE_REVENUE') {
      list = list.filter((item) =>
        item.fundCategory === 'PACKAGE_REVENUE' ||
        item.fundCategory === 'CREDIT_PURCHASE_REVENUE' ||
        item.type === 'CREDIT_PURCHASE_REVENUE'
      );
    } else if (activeFilter === 'USER_SHIPPING' || activeFilter === 'SHIPPING') {
      list = list.filter((item) =>
        Number(item.transaction.shippingDelta) !== 0 || item.fundCategory === 'CARRIER_PAYOUT'
      );
    } else if (activeFilter === 'PAYMENT_HOLD') {
      list = list.filter((item) =>
        item.typeLabel === 'Nhận ký quỹ' ||
        (item.type === 'PAYMENT_HOLD' && item.typeLabel !== 'Thu phí kiểm định')
      );
    } else if (activeFilter === 'INSPECTION_HOLD') {
      list = list.filter((item) =>
        item.typeLabel === 'Thu phí kiểm định' ||
        item.type === 'INSPECTION_HOLD'
      );
    } else if (activeFilter === 'SETTLEMENT') {
      list = list.filter((item) =>
        item.typeLabel === 'Giải ngân' ||
        (
          (item.type === 'SETTLEMENT' || item.type === 'INSPECTION_SETTLEMENT') &&
          item.fundCategory !== 'COMMISSION' &&
          item.fundCategory !== 'HUB_PAYOUT' &&
          item.typeLabel !== 'Hoa hồng sàn' &&
          item.typeLabel !== 'Thanh toán ví Hub' &&
          item.typeLabel !== 'Thanh toán ví trung tâm kiểm định'
        )
      );
    } else if (activeFilter === 'REFUND') {
      list = list.filter((item) =>
        item.type === 'REFUND' ||
        item.type === 'INSPECTION_REFUND' ||
        item.typeLabel === 'Hoàn tiền' ||
        item.typeLabel === 'Hoàn phí kiểm định'
      );
    } else if (activeFilter === 'RETURN_SHIPPING_FEE') {
      list = list.filter((item) =>
        item.type === 'RETURN_SHIPPING_FEE' ||
        item.type === 'INSPECTION_RETURN_SHIPPING' ||
        item.typeLabel === 'Thu cước trả hàng' ||
        item.typeLabel === 'Cước trả hàng kiểm định'
      );
    }

    if (debouncedSearch) {
      const query = debouncedSearch.toLowerCase().trim();
      const cleanQuery = query.replace(/^#/, '');
      list = list.filter((item) =>
        item.referenceId.toLowerCase().includes(cleanQuery) ||
        item.displayId.toLowerCase().includes(query) ||
        item.itemTitle?.toLowerCase().includes(query) ||
        item.entryId.toLowerCase().includes(cleanQuery) ||
        String(item.transaction.id).includes(cleanQuery) ||
        (item.transaction.lalamoveOrderCode || '').toLowerCase().includes(cleanQuery) ||
        (item.transaction.lalamovePaymentCode || '').toLowerCase().includes(cleanQuery) ||
        (item.transaction.settlementReference || '').toLowerCase().includes(cleanQuery) ||
        item.typeLabel.toLowerCase().includes(query)
      );
    }

    return list;
  }, [unifiedTransactions, activeFilter, debouncedSearch]);

  const escrowItems = useMemo(() => unifiedTransactions.filter((item) => item.source === 'ESCROW'), [unifiedTransactions]);
  const displayedTransactions = useMemo(
    () => displayedUnifiedItems.filter((item) => item.source === 'ESCROW'),
    [displayedUnifiedItems],
  );

  // Filtered Inspection Orders for display (Mới nhất lên trên)
  const displayedInspectionOrders = useMemo(() => {
    const filtered = inspectionOrders.filter((ord) => {
      const query = (inspectionSearchQuery || debouncedSearch).trim().toLowerCase();
      if (
        query &&
        !ord.id.toLowerCase().includes(query) &&
        !(ord.postTitle || '').toLowerCase().includes(query) &&
        !(ord.buyerName || '').toLowerCase().includes(query) &&
        !(ord.sellerName || '').toLowerCase().includes(query)
      ) {
        return false;
      }

      const isSettled = Boolean(ord.feeSettledAt);
      if (inspectionStatusFilter === 'HELD' && isSettled) return false;
      if (inspectionStatusFilter === 'SETTLED' && !isSettled) return false;

      return true;
    });

    filtered.sort((a, b) => {
      const timeA = parseDateMs(a.feeSettledAt || a.sellerPaidAt || a.buyerPaidAt || a.createdAt);
      const timeB = parseDateMs(b.feeSettledAt || b.sellerPaidAt || b.buyerPaidAt || b.createdAt);
      if (timeB !== timeA) return timeB - timeA;
      return b.id.localeCompare(a.id);
    });

    return filtered;
  }, [inspectionOrders, inspectionSearchQuery, debouncedSearch, inspectionStatusFilter]);

  const handleOpenInspectionAudit = (orderId: string) => {
    if (onOpenInspectionAudit) {
      onOpenInspectionAudit(orderId);
    } else {
      setLocalAuditOrderId(orderId);
    }
  };

  const handleOpenOrderDetail = async (item: UnifiedPlatformItem) => {
    const { orderId } = item;
    if (!orderId) return;

    if (item.source === 'INSPECTION') {
      handleOpenInspectionAudit(orderId);
      return;
    }

    const request = ++orderInfoRequest.current;
    orderTraceRequest.current++;
    setSelectedOrderId(orderId);
    setSelectedItem(item);
    setSettlementData(null);
    setCommissionData(null);
    setOrderDetailData(null);
    setOrderInfoError(null);
    setIsLoadingOrderInfo(true);
    setShowOrderTrace(false);
    setOrderTraceData(null);
    setOrderTraceError(null);
    setIsLoadingOrderTrace(false);

    try {
      const [commRes, setRes, orderRes] = await Promise.allSettled([
        orderService.getOrderCommission(orderId),
        orderService.getOrderSettlement(orderId),
        adminOrderService.getAdminOrderById(orderId),
      ]);
      if (request !== orderInfoRequest.current) return;

      if (commRes.status === 'fulfilled') {
        setCommissionData(commRes.value);
      }
      if (setRes.status === 'fulfilled') {
        setSettlementData(setRes.value);
      }
      if (orderRes.status === 'fulfilled') {
        setOrderDetailData(orderRes.value);
      }
      if (
        commRes.status === 'rejected' &&
        setRes.status === 'rejected' &&
        orderRes.status === 'rejected'
      ) {
        setOrderInfoError('Chưa tải được thông tin tài chính của đơn hàng.');
      }
    } finally {
      if (request === orderInfoRequest.current) setIsLoadingOrderInfo(false);
    }
  };

  const closeOrderDetail = () => {
    orderInfoRequest.current++;
    orderTraceRequest.current++;
    setSelectedOrderId(null);
    setSelectedItem(null);
    setOrderDetailData(null);
    setShowOrderTrace(false);
    setOrderTraceData(null);
    setOrderTraceError(null);
    setIsLoadingOrderTrace(false);
  };

  const fetchOrderTrace = useCallback(async (orderId: string) => {
    const reqId = ++orderTraceRequest.current;
    setIsLoadingOrderTrace(true);
    setOrderTraceError(null);
    try {
      const data = await fundSourceService.getOrderFinancialTrace(orderId);
      if (reqId !== orderTraceRequest.current) return;
      setOrderTraceData(data);
    } catch (err: any) {
      if (reqId !== orderTraceRequest.current) return;
      setOrderTraceData(null);
      setOrderTraceError(
        err?.message || 'Không thể tải chuỗi truy vết dòng tiền cho đơn hàng này.',
      );
    } finally {
      if (reqId === orderTraceRequest.current) setIsLoadingOrderTrace(false);
    }
  }, []);

  const handleToggleOrderTrace = () => {
    if (!selectedOrderId) return;
    if (showOrderTrace) {
      setShowOrderTrace(false);
      return;
    }
    setShowOrderTrace(true);
    if (!orderTraceData || orderTraceData.orderId !== selectedOrderId) {
      void fetchOrderTrace(selectedOrderId);
    }
  };

  const isOrderSettled = Boolean(settlementData);
  const isOrderRefundedOrCancelled =
    !isOrderSettled &&
    (orderDetailData?.escrowStatus === 'REFUNDED' ||
      orderDetailData?.status === 'CANCELLED' ||
      selectedItem?.type === 'REFUND');
  const commissionRatePercent =
    commissionData?.ratePercent ??
    (commissionData?.rate != null ? Number((Number(commissionData.rate) * 100).toFixed(2)) : null);
  const selectedRevenue = isOrderRefundedOrCancelled
    ? 0
    : (settlementData?.platformCommission ??
      commissionData?.platformCommission ??
      selectedItem?.transaction.revenueDelta ??
      0);
  const selectedSellerPayout = isOrderRefundedOrCancelled
    ? 0
    : (settlementData?.sellerPayout ??
      commissionData?.sellerPayout ??
      selectedItem?.sellerPayout ??
      null);
  const selectedCommissionBase =
    settlementData?.commissionBase ??
    commissionData?.commissionBase ??
    orderDetailData?.finalPrice ??
    null;
  const selectedShippingFee =
    settlementData?.shippingFee ??
    orderDetailData?.shippingFee ??
    selectedItem?.userShippingFee ??
    0;
  const selectedBreakdownLines = useMemo(
    () => getSystemWalletBreakdownLines(selectedItem),
    [selectedItem]
  );

  const formatDelta = (val: number, align: 'left' | 'right' = 'left') => {
    const justifyClass = align === 'left' ? 'justify-start' : 'justify-end';
    if (val === 0) return <span className="text-slate-400 font-mono">0 đ</span>;
    if (val > 0) {
      return (
        <span className={`text-emerald-700 font-mono font-bold flex items-center gap-0.5 ${justifyClass}`}>
          <ArrowUpRight className="w-3 h-3 text-emerald-600 inline shrink-0" />
          +{formatVND(val)}
        </span>
      );
    }
    return (
      <span className={`text-rose-700 font-mono font-bold flex items-center gap-0.5 ${justifyClass}`}>
        <ArrowDownLeft className="w-3 h-3 text-rose-600 inline shrink-0" />
        {formatVND(val)}
      </span>
    );
  };

  const formatUnifiedDelta = (item: UnifiedPlatformItem | null | undefined) => {
    if (!item) return formatDelta(0, 'left');
    if (isInternalCommissionTransfer(item)) {
      return (
        <div className="flex flex-col items-start">
          <span className="text-emerald-700 font-mono font-bold">
            {formatVND(item.transaction.revenueDelta)}
          </span>
          <span className="text-[10px] text-slate-500 font-normal">
            Trích từ tiền ký quỹ
          </span>
        </div>
      );
    }
    return formatDelta(item.signedDelta);
  };

  const renderDetailButton = (item: UnifiedPlatformItem) =>
    item.source === 'PACKAGE' ? (
      <button
        type="button"
        onClick={() => setWorkspace('revenue-commission')}
        className="w-[104px] h-7 px-2 rounded-lg font-bold text-[10px] transition cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"
        title="Mở tab Doanh thu & Hoa hồng để xem chi tiết gói/credit"
      >
        <TrendingUp className="w-3 h-3 shrink-0" />
        <span>Doanh thu gói</span>
      </button>
    ) : item.orderId && (
    <button
      type="button"
      onClick={() => void handleOpenOrderDetail(item)}
      className={`w-[104px] h-7 px-2 rounded-lg font-bold text-[10px] transition cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap border ${item.source === 'ESCROW'
        ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
        : 'border-amber-500 bg-amber-500 text-white shadow-2xs hover:bg-amber-600 hover:border-amber-600'}`}
    >
      <Eye className="w-3 h-3 shrink-0" />
      <span>{item.actionLabel}</span>
    </button>
  );

  const renderLalamoveTraceBadges = (tx: SystemWalletTransaction) => {
    const hasTrace =
      Boolean(tx.lalamoveOrderCode) ||
      Boolean(tx.settlementReference) ||
      Boolean(tx.lalamovePodUrl);
    if (!hasTrace) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] leading-tight">
        {tx.lalamoveOrderCode && (
          <span
            className="inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono font-bold text-amber-900"
            title={tx.lalamoveProviderStatus ? `Trạng thái Lalamove: ${tx.lalamoveProviderStatus}` : 'Mã đơn Lalamove'}
          >
            <Truck className="h-2.5 w-2.5 shrink-0 text-amber-700" />
            <span>{tx.lalamoveOrderCode}</span>
          </span>
        )}
        {tx.settlementReference && (
          <span
            className="inline-flex items-center gap-0.5 rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono font-bold text-teal-900"
            title={tx.settlementNote || 'Mã chứng từ quyết toán Lalamove'}
          >
            <FileText className="h-2.5 w-2.5 shrink-0 text-teal-700" />
            <span>{tx.settlementReference}</span>
          </span>
        )}
        {tx.lalamovePodUrl && (
          <a
            href={tx.lalamovePodUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-0.5 font-bold text-indigo-700 hover:underline"
          >
            <span>POD</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>
    );
  };

  const historyPagination = (
    <div className="flex items-center gap-1.5">
      <span>Trang <strong>{currentPage + 1}</strong> / <strong>{totalPages}</strong></span>
      <button
        type="button"
        onClick={() => void fetchTransactions(currentPage - 1)}
        disabled={currentPage === 0 || isLoadingHistory}
        className="p-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
        aria-label="Trang trước"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => void fetchTransactions(currentPage + 1)}
        disabled={currentPage >= totalPages - 1 || isLoadingHistory}
        className="p-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
        aria-label="Trang tiếp"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  return (
    <div className="flex flex-col space-y-3">
      {/* 1. Header toolbar - Balanced 2-row layout */}
      <div className="flex flex-col gap-2.5 pb-3 border-b border-slate-200">
        {/* Top Row: Title + Right Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
            Ví hệ thống &amp; kế toán đối soát
          </h2>

          {workspace === 'system-ledger' && (
            <div className="flex flex-wrap items-center gap-2">
              {wallet?.updatedAt && (
                <span className="hidden lg:inline-flex text-[11px] text-slate-400 items-center gap-1 font-mono whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{new Date(wallet.updatedAt).toLocaleTimeString('vi-VN')}</span>
                </span>
              )}

              <ReportExportButtons
                compact
                onExport={(format) => adminReportExportService.exportSystemWalletReport(format)}
              />

              <button
                onClick={handleRefreshAll}
                disabled={isLoading || isLoadingHistory || isLoadingInspection}
                className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Làm mới dữ liệu từ server"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#c34c36] shrink-0 ${isLoading || isLoadingHistory || isLoadingInspection ? 'animate-spin' : ''
                    }`}
                />
                <span>Làm mới</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Row: Full-width Even 5-Tab Workspace Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-slate-100 p-1 rounded-xl border border-slate-200/80 gap-1">
          <button
            type="button"
            onClick={() => setWorkspace('system-ledger')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${workspace === 'system-ledger'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ví hệ thống &amp; Sổ cái</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspace('fund-flows')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${workspace === 'fund-flows'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Dòng tiền thực tế &amp; Đối soát</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspace('revenue-commission')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${workspace === 'revenue-commission'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Doanh thu &amp; Hoa hồng</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspace('lalamove-expenses')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${workspace === 'lalamove-expenses'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Quyết toán cước Lalamove</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspace('fund-sources')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${workspace === 'fund-sources'
              ? 'bg-[#24263e] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Tài khoản nguồn tiền</span>
          </button>
        </div>
      </div>

      {workspace === 'fund-sources' ? (
        <AdminFundSourceAccountsPanel
          onViewTransactions={(sourceId) => {
            setSelectedSourceAccountIdForFlows(sourceId);
            setWorkspace('fund-flows');
          }}
          onNotice={onNotice}
        />
      ) : workspace === 'fund-flows' ? (
        <AdminFundFlowHistoryPanel
          initialSourceAccountId={selectedSourceAccountIdForFlows}
          initialTransactionId={initialFundTransactionId}
          initialWithdrawalId={initialWithdrawalId}
          onConsumeDeepLink={onConsumeFundDeepLink}
          onOpenWithdrawalRequest={onOpenWithdrawalRequest}
          onNotice={onNotice}
        />
      ) : workspace === 'revenue-commission' ? (
        <AdminRevenueCommissionPanel
          onNotice={onNotice}
          onOpenFundSources={() => setWorkspace('fund-sources')}
        />
      ) : workspace === 'lalamove-expenses' ? (
        <SystemWalletLalamoveSettlePanel
          shippingBalance={totalUserShippingHeld}
          onSettled={(result) => {
            handleRefreshAll();
            onNotice?.(
              `Đã quyết toán ${result.settledCount} vận đơn Lalamove (${formatVND(result.totalSettledAmount)}) • Chứng từ: ${result.settlementReference}`
            );
          }}
        />
      ) : (
        <>

          {/* Error alert */}
          {errorMessage && (
            <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-800 font-semibold shrink-0">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* 2. Wallet summary cards - 5 Balanced System Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 shrink-0">
            {/* 1. Ví tổng hệ thống (Total System Balance) */}
            <div
              onClick={() => {
                setActiveViewMode('ALL_UNIFIED');
                handleFilterChange('ALL');
              }}
              className={`flex min-h-32 flex-col gap-2.5 rounded-xl border px-3.5 py-4 shadow-2xs transition cursor-pointer ${activeFilter === 'ALL'
                ? 'border-indigo-500 ring-2 ring-indigo-400 bg-indigo-50/25'
                : 'border-slate-200 hover:border-indigo-300 bg-white'
                }`}
              title="Bấm để xem tất cả giao dịch trong ví hệ thống"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span className="flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Ví tổng hệ thống</span>
                  <span className="px-1 py-0.2 rounded text-[8px] font-extrabold bg-indigo-100 text-indigo-800">
                    Toàn sàn
                  </span>
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-indigo-950 font-mono">
                {formatVND(totalSystemBalance)}
              </div>
              <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[10px] leading-4 text-slate-500">
                <span>Tổng dòng tiền đang lưu ký &amp; vận hành</span>
                <span className="text-indigo-700 font-bold">{activeFilter === 'ALL' ? 'Đang xem' : 'Xem ví tổng →'}</span>
              </div>
            </div>

            {/* 2. Tổng tiền hàng đang giữ (Product Escrow - heldBalance) */}
            <button
              type="button"
              onClick={() => setBalanceFund('PRODUCT_ESCROW')}
              className="flex min-h-32 cursor-pointer flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-4 text-left shadow-2xs transition hover:border-blue-400 hover:bg-blue-50/30 focus-visible:outline-2 focus-visible:outline-blue-500"
              title="Xem từng đơn còn giữ tiền trong Escrow"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tiền hàng đang giữ</span>
                  <span className="px-1 py-0.2 rounded text-[8px] font-extrabold bg-blue-100 text-blue-800">
                    Ký quỹ sàn
                  </span>
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-blue-900 font-mono">
                {wallet ? formatVND(totalProductHeld) : '---'}
              </div>
              <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[10px] leading-4 text-slate-500">
                <span>Tiền mua hàng bảo chứng chưa trả người bán</span>
                <span className="text-blue-700 font-bold">Xem đơn đang giữ tiền →</span>
              </div>
            </button>

            {/* 3. Tiền kiểm định đang giữ (Inspection Escrow) */}
            <div
              onClick={() => {
                setActiveViewMode('ALL_UNIFIED');
                handleFilterChange(activeFilter === 'INSPECTION_HOLD' ? 'ALL' : 'INSPECTION_HOLD');
              }}
              className={`flex min-h-32 flex-col gap-2.5 rounded-xl border px-3.5 py-4 shadow-2xs transition cursor-pointer ${activeFilter === 'INSPECTION_HOLD'
                ? 'border-cyan-500 ring-2 ring-cyan-400 bg-cyan-50/25'
                : 'border-slate-200 hover:border-cyan-300 bg-white'
                }`}
              title="Bấm để lọc các khoản thu phí kiểm định đang giữ ký quỹ cho Hub"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span className="flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Tiền kiểm định đang giữ</span>
                  <span className="px-1 py-0.2 rounded text-[8px] font-extrabold bg-cyan-100 text-cyan-800">
                    Ký quỹ Hub
                  </span>
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-cyan-950 font-mono">
                {formatVND(totalInspectionHeld)}
              </div>
              <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[10px] leading-4 text-slate-500">
                <span>Phí kiểm định đang giữ bảo chứng cho Hub</span>
                <span className="text-cyan-700 font-bold">{activeFilter === 'INSPECTION_HOLD' ? 'Đang lọc' : 'Lọc phí KĐ →'}</span>
              </div>
            </div>

            {/* 4. Tiền ship đã thu của người dùng (shippingBalance) */}
            <div className="flex min-h-32 flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-4 text-left shadow-2xs">
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span className="flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Số dư quỹ cước vận chuyển</span>
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-amber-900 font-mono">
                {formatVND(totalUserShippingHeld)}
              </div>
              <div className="mt-auto text-[10px] leading-4 text-slate-500">
                <span>Các khoản cộng vào quỹ sau khi trừ các bút toán giảm.</span>
              </div>
            </div>

            {/* 5. Tổng tiền đã thanh toán cho bên Hub */}
            <div
              onClick={() => {
                setActiveViewMode('ALL_UNIFIED');
                handleFilterChange(activeFilter === 'HUB_PAYOUT' ? 'ALL' : 'HUB_PAYOUT');
              }}
              className={`flex min-h-32 flex-col gap-2.5 rounded-xl border px-3.5 py-4 shadow-2xs transition cursor-pointer ${activeFilter === 'HUB_PAYOUT'
                ? 'border-purple-500 ring-2 ring-purple-400 bg-purple-50/25'
                : 'border-slate-200 hover:border-purple-300 bg-white'
                }`}
              title="Bấm để lọc lịch sử tiền đã thanh toán cho các Trung tâm kiểm định"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span className="flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-purple-600" />
                  <span>Đã thanh toán cho trung tâm kiểm định</span>

                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-purple-900 font-mono">
                {formatVND(totalHubPaid)}
              </div>
              <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[10px] leading-4 text-slate-500">
                <span>Tiền công kiểm định đã chi trả vào ví các trung tâm kiểm định</span>
                <span className="text-purple-700 font-bold">{activeFilter === 'HUB_PAYOUT' ? 'Đang xem' : 'Lọc trả TTKĐ →'}</span>
              </div>
            </div>
          </div>

          {/* 3. View Mode Tabs & Filter Toolbar - Balanced 2-row layout */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2 text-xs">
            {/* Row 1: View Mode Switcher + Search + Reset */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveViewMode('ALL_UNIFIED')}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${activeViewMode === 'ALL_UNIFIED'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>Lịch sử toàn hệ thống</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveViewMode('ESCROW_ORDERS')}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${activeViewMode === 'ESCROW_ORDERS'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <Wallet className="w-3 h-3 shrink-0" />
                  <span>Đơn mua bán sàn</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveViewMode('INSPECTION_ORDERS')}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${activeViewMode === 'INSPECTION_ORDERS'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span>Đơn trung tâm kiểm định ({inspectionOrders.length})</span>
                </button>
              </div>

              {/* Search by Order ID & Reset */}
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchOrderId}
                    onChange={(e) => setSearchOrderId(e.target.value)}
                    placeholder="Tìm theo mã đơn hàng (Order ID), mã GD hoặc tên sản phẩm..."
                    className="w-full h-8 text-[11px] pl-8 pr-7 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-1 focus:ring-slate-400 font-mono shadow-2xs"
                  />
                  {searchOrderId && (
                    <button
                      type="button"
                      onClick={() => setSearchOrderId('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Xóa tìm kiếm"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {(activeFilter !== 'ALL' || searchOrderId) && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="h-8 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Logically grouped Filter Pills - Fits cleanly on 1 single row */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 text-[11px]">
              <span className="text-[10px] font-bold text-slate-500 inline-flex items-center gap-1 shrink-0">
                <Filter className="w-3 h-3" />
                <span>Bộ lọc:</span>
              </span>

              <button
                type="button"
                onClick={() => handleFilterChange('ALL')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
              >
                Tất cả
              </button>

              {/* Nhóm Sàn Escrow */}
              <button
                type="button"
                onClick={() => handleFilterChange('PAYMENT_HOLD')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'PAYMENT_HOLD'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                  : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-50'
                  }`}
              >
                Nhận ký quỹ
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('SETTLEMENT')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'SETTLEMENT'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                  : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50'
                  }`}
              >
                Giải ngân
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('REFUND')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'REFUND'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                  : 'bg-white text-rose-900 border-rose-200 hover:bg-rose-50'
                  }`}
              >
                Hoàn tiền
              </button>

              <span className="h-3.5 w-px bg-slate-200 hidden sm:inline-block" />

              {/* Nhóm Kiểm định Hub */}
              <button
                type="button"
                onClick={() => handleFilterChange('INSPECTION_HOLD')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'INSPECTION_HOLD'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                  : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-50'
                  }`}
              >
                Thu phí kiểm định
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('HUB_PAYOUT')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'HUB_PAYOUT'
                  ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                  : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-50'
                  }`}
              >
                Chi trả trung tâm kiểm định
              </button>

              <span className="h-3.5 w-px bg-slate-200 hidden sm:inline-block" />

              {/* Nhóm Vận chuyển & Gói dịch vụ */}
              <button
                type="button"
                onClick={() => handleFilterChange('RETURN_SHIPPING_FEE')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'RETURN_SHIPPING_FEE'
                  ? 'bg-orange-600 text-white border-orange-600 shadow-2xs'
                  : 'bg-white text-orange-900 border-orange-200 hover:bg-orange-50'
                  }`}
              >
                Cước trả hàng
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('CARRIER_PAYOUT')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'CARRIER_PAYOUT'
                  ? 'bg-teal-600 text-white border-teal-600 shadow-2xs'
                  : 'bg-white text-teal-900 border-teal-200 hover:bg-teal-50'
                  }`}
                title="Lọc các bút toán quyết toán cước vận chuyển trả Lalamove"
              >
                Quyết toán Lalamove
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('PACKAGE_REVENUE')}
                className={`h-7 px-2.5 rounded-full font-bold transition cursor-pointer border inline-flex items-center whitespace-nowrap focus:outline-none ${activeFilter === 'PACKAGE_REVENUE'
                  ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                  : 'bg-white text-violet-900 border-violet-200 hover:bg-violet-50'
                  }`}
                title="Lọc các giao dịch thu tiền bán gói dịch vụ và mua lẻ credit"
              >
                Gói dịch vụ &amp; Credit
              </button>
            </div>
          </div>

          {/* 4. Table Container - Natural page scrolling with horizontal overflow support */}
          <div className="flex flex-col bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            {/* ==================================================================== */}
            {/* VIEW 1: TOÀN BỘ HỆ THỐNG HỢP NHẤT (ALL UNIFIED TRANSACTIONS)         */}
            {/* ==================================================================== */}
            {activeViewMode === 'ALL_UNIFIED' && (
              <div className="flex flex-col">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100/95 backdrop-blur-xs z-10 border-b border-slate-200 shadow-2xs">
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                        <th className="py-3 px-3.5 text-center w-14">STT</th>
                        <th className="py-3 px-3.5">Phân hệ</th>
                        <th className="py-3 px-3.5">Mã đơn hàng (Order ID)</th>
                        <th className="py-3 px-3.5">Phân loại</th>
                        <th className="py-3 px-3.5 text-left min-w-[180px]">
                          <div>{viewingShippingHistory ? 'Biến động quỹ cước' : 'Số tiền biến động'}</div>

                        </th>
                        <th className="py-3 px-3.5 text-center">Thời gian</th>
                        <th className="py-3 px-3.5 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {isLoadingHistory ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-400">
                            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#c34c36] mb-2" />
                            <span>Đang tải lịch sử giao dịch toàn hệ thống...</span>
                          </td>
                        </tr>
                      ) : historyError ? (
                        <tr><td colSpan={7} className="py-10 text-center text-rose-700">Không tải được lịch sử giao dịch. Hãy thử Làm mới.</td></tr>
                      ) : displayedUnifiedItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-400 italic">
                            {activeFilter !== 'ALL' || searchOrderId
                              ? 'Không tìm thấy giao dịch nào phù hợp với bộ lọc hiện tại.'
                              : 'Chưa có giao dịch nào được ghi nhận.'}
                          </td>
                        </tr>
                      ) : (
                        displayedUnifiedItems.map((item, index) => (
                          <tr
                            key={item.entryId}
                            className={`hover:bg-slate-50/80 transition ${activeFilter === 'SHIPPING' && item.isShipping ? 'bg-amber-50/20' : ''
                              }`}
                          >
                            <td
                              className="py-3 px-3.5 text-center font-mono text-[11px] text-slate-600 font-bold whitespace-nowrap"
                              title={`Mã GD: ${item.entryId}`}
                            >
                              {currentPage * pageSize + index + 1}
                            </td>

                            <td className="py-3 px-3.5 whitespace-nowrap">
                              {item.source === 'PACKAGE' ? (
                                <span className="inline-flex items-center justify-center gap-1 min-w-[124px] w-fit min-h-6 px-2.5 py-1 rounded-md text-[10px] font-bold bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap">
                                  {item.transaction.type === 'CREDIT_PURCHASE_REVENUE' || item.transaction.creditPurchaseId ? 'Mua lẻ credit' : 'Gói dịch vụ'}
                                </span>
                              ) : item.source === 'ESCROW' ? (
                                <span className="inline-flex items-center justify-center gap-1 min-w-[124px] w-fit min-h-6 px-2.5 py-1 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                                  <Wallet className="w-3 h-3 text-blue-500 shrink-0" />
                                  <span>Sàn (Escrow)</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-center gap-1 min-w-[124px] w-fit min-h-6 px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                  <Building2 className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>Trung tâm kiểm định (Kiểm định)</span>
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3.5">
                              {item.source === 'PACKAGE' ? (
                                <span className="font-mono text-[11px] text-violet-800" title={item.referenceId}>
                                  {item.displayId}
                                </span>
                              ) : !item.orderId ? (
                                <span className="text-slate-400">—</span>
                              ) : item.source === 'ESCROW' ? (
                                <button
                                  onClick={() => handleOpenOrderDetail(item)}
                                  className="font-mono text-[11px] text-blue-700 hover:text-blue-900 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                  title="Xem chi tiết đơn hàng sàn"
                                >
                                  <span>{item.displayId}</span>
                                  <ExternalLink className="w-3 h-3 text-blue-500" />
                                </button>
                              ) : (
                                <div>
                                  <button
                                    onClick={() => handleOpenInspectionAudit(item.orderId)}
                                    className="font-mono text-[11px] text-amber-800 hover:text-amber-950 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                    title="Bấm để mở bảng đối soát tiền kiểm định chi tiết"
                                  >
                                    <span>{item.displayId}</span>
                                    <ExternalLink className="w-3 h-3 text-amber-600" />
                                  </button>
                                  {item.itemTitle && (
                                    <span className="text-[10px] text-slate-500 truncate block max-w-[160px]">
                                      {item.itemTitle}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center justify-center min-w-[136px] w-fit min-h-6 px-3 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap ${getTransactionBadgeClass(item.type, item.fundCategory)}`}
                              >
                                {item.typeLabel}
                              </span>
                            </td>

                            {/* GOM THÀNH 1 CỘT: Số Tiền Biến Động (Cộng / Trừ) */}
                            <td className="py-3 px-3.5 text-left font-medium">
                              <div>{viewingShippingHistory ? formatDelta(Number(item.transaction.shippingDelta), 'left') : formatUnifiedDelta(item)}</div>
                              {renderLalamoveTraceBadges(item.transaction)}
                            </td>

                            <td className="py-3 px-3.5 text-center text-[11px] text-slate-500 font-mono whitespace-nowrap">
                              {new Date(item.createdAt).toLocaleString('vi-VN')}
                            </td>

                            <td className="py-3 px-3.5 text-center whitespace-nowrap">
                              {renderDetailButton(item)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pinned Footer for View 1 */}
                <div className="shrink-0 py-1.5 px-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                  <div>
                    Hiển thị <strong>{displayedUnifiedItems.length}</strong> dòng trong trang
                  </div>
                  {historyPagination}
                </div>
              </div>
            )}

            {/* ==================================================================== */}
            {/* VIEW 2: ĐƠN HÀNG MUA BÁN SÀN (ESCROW ORDERS TRANSACTIONS)           */}
            {/* ==================================================================== */}
            {activeViewMode === 'ESCROW_ORDERS' && (
              <div className="flex flex-col">
                {/* Escrow Transactions Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100/95 backdrop-blur-xs z-10 border-b border-slate-200 shadow-2xs">
                      <tr className="text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                        <th className="py-3 px-3.5 text-center w-14">STT</th>
                        <th className="py-3 px-3.5">Mã đơn hàng (Order ID)</th>
                        <th className="py-3 px-3.5">Phân loại</th>
                        <th className="py-3 px-3.5 text-right">Biến động ký quỹ</th>
                        <th
                          className={`py-3 px-3.5 text-right transition ${activeFilter === 'SHIPPING' ? 'bg-amber-100/70 text-amber-900 font-black' : ''
                            }`}
                        >
                          Biến động phí ship
                        </th>
                        <th className="py-3 px-3.5 text-right">Biến động hoa hồng</th>
                        <th className="py-3 px-3.5 text-right">Số dư sau GD</th>
                        <th className="py-3 px-3.5 text-center">Thời gian</th>
                        <th className="py-3 px-3.5 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {isLoadingHistory ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400">
                            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#c34c36] mb-2" />
                            <span>Đang tải lịch sử giao dịch ví hệ thống...</span>
                          </td>
                        </tr>
                      ) : displayedTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-slate-400 italic">
                            {activeFilter !== 'ALL' || searchOrderId
                              ? 'Không tìm thấy giao dịch nào phù hợp với bộ lọc hiện tại.'
                              : 'Chưa có giao dịch nào được ghi nhận trong ví hệ thống.'}
                          </td>
                        </tr>
                      ) : (
                        displayedTransactions.map((item, index) => (
                          <tr
                            key={item.entryId}
                            className={`hover:bg-slate-50/80 transition ${activeFilter === 'SHIPPING' && item.isShipping ? 'bg-amber-50/20' : ''
                              }`}
                          >
                            <td
                              className="py-3 px-3.5 text-center font-mono text-[11px] text-slate-600 font-bold whitespace-nowrap"
                              title={`Mã GD: ${item.entryId}`}
                            >
                              {currentPage * pageSize + index + 1}
                            </td>

                            <td className="py-3 px-3.5">
                              {item.orderId ? (
                                <button
                                  onClick={() => void handleOpenOrderDetail(item)}
                                  className="font-mono text-[11px] text-blue-700 hover:text-blue-900 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                  title="Xem chi tiết đơn hàng sàn"
                                >
                                  <span>
                                    {item.displayId}
                                  </span>
                                  <ExternalLink className="w-3 h-3 text-blue-500" />
                                </button>
                              ) : (
                                <span className="text-slate-400 font-mono text-[11px]">---</span>
                              )}
                            </td>

                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center justify-center min-w-[136px] w-fit min-h-6 px-3 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap ${getTransactionBadgeClass(item.type, item.fundCategory)}`}
                              >
                                {item.typeLabel}
                              </span>
                            </td>

                            <td className="py-3 px-3.5 text-right whitespace-nowrap">
                              {formatDelta(item.transaction.heldDelta)}
                            </td>

                            <td
                              className={`py-3 px-3.5 text-right ${activeFilter === 'SHIPPING' || item.transaction.shippingDelta !== 0
                                ? 'font-bold bg-amber-50/40'
                                : ''
                                }`}
                            >
                              <div className="whitespace-nowrap">{formatDelta(item.transaction.shippingDelta)}</div>
                              <div className="flex justify-end">{renderLalamoveTraceBadges(item.transaction)}</div>
                            </td>

                            <td className="py-3 px-3.5 text-right whitespace-nowrap">
                              {formatDelta(item.transaction.revenueDelta)}
                            </td>

                            <td className="py-3 px-3.5 text-right font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              <div>
                                Ký quỹ: <strong>{formatVND(item.transaction.heldBalanceAfter)}</strong>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Doanh thu: {formatVND(item.transaction.revenueBalanceAfter)}
                              </div>
                            </td>

                            <td className="py-3 px-3.5 text-center text-[11px] text-slate-500 font-mono whitespace-nowrap">
                              {new Date(item.createdAt).toLocaleString('vi-VN')}
                            </td>
                            <td className="py-3 px-3.5 text-center whitespace-nowrap">
                              {renderDetailButton(item)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination controls for Escrow */}
                <div className="shrink-0 py-1.5 px-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600 bg-slate-50">
                  <span>Hiển thị <strong>{displayedTransactions.length}</strong> dòng Sàn trong trang</span>
                  {historyPagination}
                </div>
              </div>
            )}

            {/* ==================================================================== */}
            {/* VIEW 3: ĐƠN KIỂM ĐỊNH HUB (INSPECTION ORDERS FUNDS AUDIT)             */}
            {/* ==================================================================== */}
            {activeViewMode === 'INSPECTION_ORDERS' && (
              <div className="flex flex-col">
                {/* Filter Toolbar for Inspection - Compact single line */}
                <div className="shrink-0 p-1.5 border-b border-slate-100 bg-amber-50/40 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[10px] font-bold text-amber-900 mr-1 flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-amber-700" />
                      <span>Quỹ kiểm định:</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => setInspectionStatusFilter('ALL')}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer border ${inspectionStatusFilter === 'ALL'
                        ? 'bg-amber-800 text-white border-amber-800 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                      Tất cả ({inspectionOrders.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setInspectionStatusFilter('HELD')}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer flex items-center gap-1 border ${inspectionStatusFilter === 'HELD'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-100'
                        }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>Đang giữ cước &amp; dự phòng ({inspectionMetrics.activeInspectionOrdersCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInspectionStatusFilter('SETTLED')}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer flex items-center gap-1 border ${inspectionStatusFilter === 'SETTLED'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Đã quyết toán cước ({inspectionMetrics.settledInspectionOrdersCount})</span>
                    </button>
                  </div>

                  {/* Search input for Inspection */}
                  <div className="relative">
                    <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
                    <input
                      type="text"
                      value={inspectionSearchQuery}
                      onChange={(e) => setInspectionSearchQuery(e.target.value)}
                      placeholder="Tìm đơn KĐ, sản phẩm..."
                      className="w-36 sm:w-48 pl-6 pr-6 py-1 text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 transition shadow-2xs font-mono"
                    />
                    {inspectionSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setInspectionSearchQuery('')}
                        className="absolute right-1.5 top-1.5 text-slate-400 hover:text-slate-600 text-xs"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {/* Inspection Orders Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-amber-50/95 backdrop-blur-xs z-10 border-b border-amber-200/80 shadow-2xs">
                      <tr className="bg-amber-50/70 border-b border-amber-200/80 text-amber-950 uppercase text-[10px] tracking-wider font-bold">
                        <th className="py-2.5 px-3">Mã đơn kiểm định</th>
                        <th className="py-2.5 px-3">Sản Phẩm &amp; Đối Tác</th>
                        <th className="py-2.5 px-3 text-right">Phí kiểm định</th>
                        <th className="py-2.5 px-3 text-right">Cước gửi trung tâm kiểm định</th>
                        <th className="py-2.5 px-3 text-right">Dự phòng hoàn</th>
                        <th className="py-2.5 px-3 text-right">Tổng đã thu</th>
                        <th className="py-2.5 px-3 text-center">Trạng thái quỹ</th>
                        <th className="py-2.5 px-3 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {isLoadingInspection ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-slate-400">
                            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-600 mb-2" />
                            <span>Đang tải danh sách quỹ đơn kiểm định...</span>
                          </td>
                        </tr>
                      ) : displayedInspectionOrders.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-slate-400 italic">
                            Không tìm thấy đơn kiểm định nào phù hợp với bộ lọc.
                          </td>
                        </tr>
                      ) : (
                        displayedInspectionOrders.map((ord) => {
                          const isSettled = Boolean(ord.feeSettledAt);
                          const isPaid = Boolean(ord.sellerPaidAt || ord.buyerPaidAt);
                          const reserve = Number(ord.returnShippingReserveFee || 0);
                          const shipping = Number(ord.shippingFee || 0);
                          const inspFee = Number(ord.inspectionFee || (ord as any).inspectionFeeVnd || 0);
                          const collected =
                            (ord.sellerPaidAt ? (ord.sellerFeeShare || 0) : 0) +
                            (ord.buyerPaidAt ? (ord.buyerFeeShare || 0) : 0) +
                            Number(ord.buyerCommitmentDeposit || 0);

                          return (
                            <tr key={ord.id} className="hover:bg-amber-50/30 transition">
                              <td className="py-2.5 px-3">
                                <button
                                  type="button"
                                  onClick={() => handleOpenInspectionAudit(ord.id)}
                                  className="font-mono text-[11px] text-amber-800 hover:text-amber-950 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                  title="Bấm để mở bảng đối soát tiền kiểm định chi tiết"
                                >
                                  <span>
                                    #{ord.id.slice(0, 8)}...{ord.id.slice(-4)}
                                  </span>
                                  <ExternalLink className="w-3 h-3 text-amber-600" />
                                </button>
                                {ord.orderType && (
                                  <span className="text-[10px] text-slate-400 block font-sans">
                                    {ord.orderType === 'AT_HOME' ? 'Tại nhà' : 'Tại Lab trung tâm kiểm định'}
                                  </span>
                                )}
                              </td>

                              <td className="py-2.5 px-3 max-w-[200px]">
                                <span className="font-bold text-slate-900 block truncate" title={ord.postTitle}>
                                  {ord.postTitle}
                                </span>
                                <span className="text-[10px] text-slate-500 block">
                                  Bán: {ord.sellerName} · Mua: {ord.buyerName}
                                </span>
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                                {formatVND(inspFee)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                                {formatVND(shipping)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800 whitespace-nowrap">
                                {formatVND(reserve)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900 whitespace-nowrap">
                                {formatVND(collected)}
                              </td>

                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                {isSettled ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                    Đã quyết toán
                                  </span>
                                ) : isPaid ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                    Đang giữ quỹ
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                    Chưa nộp đủ
                                  </span>
                                )}
                              </td>

                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleOpenInspectionAudit(ord.id)}
                                  className="w-[104px] h-7 px-2 rounded-lg border border-amber-500 bg-amber-500 hover:bg-amber-600 hover:border-amber-600 text-white font-bold text-[10px] transition cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap shadow-2xs"
                                >
                                  <Eye className="w-3 h-3 shrink-0" />
                                  <span>Đối soát</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pinned Footer for View 3 */}
                <div className="shrink-0 py-1.5 px-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                  <div>
                    Hiển thị <strong>{displayedInspectionOrders.length}</strong> / <strong>{inspectionOrders.length}</strong> đơn trung tâm kiểm định
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Đồng bộ quỹ kiểm định và dự phòng cước hoàn từ API Trung tâm kiểm định
                  </span>
                </div>
              </div>
            )}
          </div>

          {balanceFund && (
            <SystemWalletBalanceDialog
              key={balanceFund}
              fund={balanceFund}
              onClose={() => setBalanceFund(null)}
              onViewHistory={(orderId) => {
                setActiveViewMode('ALL_UNIFIED');
                handleFilterChange(balanceFund);
                setSearchOrderId(orderId ?? '');
                setDebouncedSearch(orderId ?? '');
                setBalanceFund(null);
              }}
              onOpenLalamoveSettle={() => setWorkspace('lalamove-expenses')}
            />
          )}

          {/* Order Settlement & Commission Inspection Modal (for Escrow order) */}
          {selectedOrderId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md animate-fadeIn overflow-y-auto">
              <div className="bg-white rounded-3xl max-w-2xl sm:max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-gray-200 text-sm text-[#24263e] space-y-5 my-auto">
                {/* Modal Header */}
                <div className="flex items-center justify-between pb-4 border-b border-gray-200">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h4 className="font-extrabold text-base sm:text-lg text-slate-900">
                          Chi tiết đơn hàng sàn
                        </h4>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-blue-100 text-blue-800 border border-blue-200">
                          {selectedItem?.typeLabel || 'Quyết toán'}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-500 mt-1">
                        Mã đơn hàng: <strong className="text-slate-800">#{selectedOrderId}</strong>
                        {selectedItem && (
                          <span className="ml-2 text-slate-500">| Mã GD: {selectedItem.entryId}</span>
                        )}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={closeOrderDetail}
                    className="p-2 rounded-xl hover:bg-gray-100 text-slate-500 hover:text-slate-800 transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Modal Body */}
                {isLoadingOrderInfo ? (
                  <div className="py-14 text-center text-slate-400 space-y-2.5">
                    <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-600" />
                    <p className="font-semibold text-sm">Đang tải chi tiết đơn hàng…</p>
                  </div>
                ) : orderInfoError && !selectedItem ? (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold text-sm">
                    {orderInfoError}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {orderInfoError && <p role="status" className="text-xs text-amber-800">{orderInfoError}</p>}
                    {/* 3 KPI Stats Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {/* Card 1: Tổng tiền biến động */}
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col justify-between">
                        <div>
                          <div className="text-[11px] text-slate-600 font-bold uppercase tracking-wider">
                            Biến động giao dịch
                          </div>
                          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono mt-1">
                            {formatUnifiedDelta(selectedItem)}
                          </div>
                        </div>

                        {selectedBreakdownLines.length > 0 ? (
                          <div className="mt-2.5 pt-2 border-t border-slate-200/80 space-y-1">
                            {selectedBreakdownLines.map((line, idx) => (
                              <div key={idx} className="flex items-center justify-between text-xs gap-2">
                                <span className="text-slate-600 font-medium truncate">• {line.label}:</span>
                                <span className="font-mono font-bold text-slate-800 shrink-0">
                                  {line.formattedText}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500 mt-1.5 break-words font-medium leading-relaxed">
                            {selectedItem?.breakdownSummary || 'Ghi nhận qua ví hệ thống'}
                          </div>
                        )}
                      </div>

                      {/* Card 2: Thực trả / Dự kiến trả người bán */}
                      <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-2xl flex flex-col justify-between">
                        <div className="text-[11px] text-blue-800 font-bold uppercase tracking-wider">
                          {isOrderSettled
                            ? 'Thực trả người bán'
                            : isOrderRefundedOrCancelled
                              ? 'Thực trả người bán'
                              : 'Dự kiến trả người bán'}
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-blue-900 font-mono mt-1">
                          {selectedSellerPayout === null ? '—' : formatVND(selectedSellerPayout)}
                        </div>
                        <div className="text-xs text-blue-700 mt-1.5 break-words font-medium leading-relaxed">
                          {isOrderSettled
                            ? `Đã giải ngân lúc ${settlementData?.settledAt ? new Date(settlementData.settledAt).toLocaleString('vi-VN') : ''}`
                            : isOrderRefundedOrCancelled
                              ? 'Đơn đã hủy / hoàn tiền cho người mua'
                              : selectedSellerPayout !== null
                                ? 'Đang giữ ký quỹ — Sẽ giải ngân khi hoàn tất đơn'
                                : 'Chưa có bản chụp quyết toán'}
                        </div>
                      </div>

                      {/* Card 3: Hoa hồng sàn */}
                      <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex flex-col justify-between">
                        <div className="text-[11px] text-emerald-800 font-bold uppercase tracking-wider">
                          {isOrderSettled || isOrderRefundedOrCancelled
                            ? 'Hoa hồng sàn thực thu'
                            : 'Hoa hồng sàn dự kiến'}
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono mt-1">
                          {selectedRevenue > 0 ? formatVND(selectedRevenue) : formatDelta(selectedRevenue)}
                        </div>
                        <div className="text-xs text-emerald-700 mt-1.5 break-words font-medium leading-relaxed">
                          {isOrderRefundedOrCancelled
                            ? 'Không thu hoa hồng do đơn hoàn tiền'
                            : commissionRatePercent !== null
                              ? `Bản chụp ${commissionRatePercent}%${commissionData?.ruleName ? ` (${commissionData.ruleName})` : ''}${isOrderSettled ? '' : ' • Ghi nhận khi tất toán'}`
                              : 'Doanh thu hoa hồng'}
                        </div>
                      </div>
                    </div>

                    {/* Thông tin đơn hàng & đối tác */}
                    {orderDetailData && (
                      <div className="p-4 bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                        <div className="sm:col-span-2 flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <span className="font-extrabold text-slate-900 text-sm truncate">
                            {orderDetailData.postTitle}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              Đơn: {formatOrderStatusLabel(orderDetailData.status)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Ký quỹ: {formatEscrowStatusLabel(orderDetailData.escrowStatus)}
                            </span>
                          </div>
                        </div>
                        <div className="flex justify-between gap-2 py-1">
                          <span className="text-slate-500">Người mua:</span>
                          <span className="font-bold text-slate-800 truncate">{orderDetailData.buyerName}</span>
                        </div>
                        <div className="flex justify-between gap-2 py-1">
                          <span className="text-slate-500">Người bán:</span>
                          <span className="font-bold text-slate-800 truncate">{orderDetailData.sellerName}</span>
                        </div>
                        <div className="flex justify-between gap-2 py-1">
                          <span className="text-slate-500">Phương thức TT:</span>
                          <span className="font-bold text-slate-800">
                            {orderDetailData.paymentMethod === 'BANK_TRANSFER'
                              ? 'Chuyển khoản VietQR (SePay)'
                              : 'Ví SecondLife (Nội bộ)'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 py-1">
                          <span className="text-slate-500">Thời gian thanh toán:</span>
                          <span className="font-mono text-slate-700">
                            {orderDetailData.paidAt
                              ? new Date(orderDetailData.paidAt).toLocaleString('vi-VN')
                              : new Date(orderDetailData.createdAt).toLocaleString('vi-VN')}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Chi tiết phân bổ tài chính */}
                    <div className="p-4 sm:p-5 bg-slate-50/80 border border-slate-200 rounded-2xl space-y-3">
                      <h5 className="font-extrabold text-sm text-slate-900 flex items-center justify-between border-b border-slate-200 pb-2">
                        <span>Phân bổ dòng tiền</span>
                        <span className="text-xs text-slate-500 font-normal">
                          {isOrderSettled
                            ? 'Căn cứ quyết toán đơn hàng (Đã chốt)'
                            : 'Căn cứ bản chụp hoa hồng & ví hệ thống'}
                        </span>
                      </h5>

                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between items-center py-1.5 border-b border-slate-200/60">
                          <span className="text-slate-600 font-medium">Giá trị sản phẩm (Cơ sở hoa hồng):</span>
                          <strong className="font-mono text-slate-900 text-sm font-bold">
                            {selectedCommissionBase != null ? formatVND(selectedCommissionBase) : '—'}
                          </strong>
                        </div>

                        <div className="flex justify-between items-center py-1.5 border-b border-slate-200/60">
                          <span className="text-slate-600 font-medium">
                            {isOrderSettled || isOrderRefundedOrCancelled
                              ? 'Hoa hồng sàn trích thu:'
                              : 'Hoa hồng sàn dự kiến (theo bản chụp):'}
                          </span>
                          <strong className="font-mono text-emerald-700 text-sm font-extrabold">
                            {selectedRevenue > 0 ? formatVND(selectedRevenue) : formatDelta(selectedRevenue)}
                          </strong>
                        </div>

                        <div className="flex justify-between items-center py-1.5 border-b border-slate-200/60">
                          <span className="text-slate-600 font-medium">Cước vận chuyển (Lalamove):</span>
                          <strong className="font-mono text-slate-900 text-sm font-bold">
                            {formatVND(selectedShippingFee)}
                          </strong>
                        </div>

                        <div className="flex justify-between items-center py-2.5 font-bold pt-2 text-slate-900 bg-blue-50/80 px-3.5 rounded-xl border border-blue-100 mt-2">
                          <span className="text-blue-950 font-bold">
                            {isOrderSettled || isOrderRefundedOrCancelled
                              ? 'Người bán thực nhận:'
                              : 'Người bán dự kiến nhận (sau tất toán):'}
                          </span>
                          <strong className="font-mono text-blue-900 text-base sm:text-lg font-black">
                            {selectedSellerPayout === null ? '—' : formatVND(selectedSellerPayout)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Nhật ký & Chứng từ Lalamove */}
                    {selectedItem?.transaction &&
                      (selectedItem.transaction.lalamoveOrderCode ||
                        selectedItem.transaction.lalamovePaymentCode ||
                        selectedItem.transaction.settlementReference ||
                        selectedItem.transaction.lalamovePodUrl) && (
                        <div className="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl space-y-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-200/70">
                            <span className="font-extrabold text-amber-950 inline-flex items-center gap-1.5">
                              <Truck className="w-4 h-4 text-amber-700" />
                              <span>Nhật ký &amp; Chứng từ Lalamove</span>
                            </span>
                            {selectedItem.transaction.lalamoveProviderStatus && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-amber-900 border border-amber-200">
                                {selectedItem.transaction.lalamoveProviderStatus}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                            {selectedItem.transaction.lalamoveOrderCode && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Mã vận đơn Lalamove:</span>
                                <span className="font-mono font-bold text-slate-900">
                                  {selectedItem.transaction.lalamoveOrderCode}
                                </span>
                              </div>
                            )}
                            {selectedItem.transaction.lalamoveActualFee != null && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Cước Lalamove:</span>
                                <span className="font-mono font-bold text-rose-700">
                                  {formatVND(selectedItem.transaction.lalamoveActualFee)}
                                </span>
                              </div>
                            )}
                            {selectedItem.transaction.settlementReference && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Chứng từ quyết toán:</span>
                                <span className="font-mono font-bold text-teal-900">
                                  {selectedItem.transaction.settlementReference}
                                </span>
                              </div>
                            )}
                            {selectedItem.transaction.settlementNote && (
                              <div className="sm:col-span-2 text-slate-700 bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200/70">
                                <span className="font-semibold text-slate-500">Ghi chú: </span>
                                {selectedItem.transaction.settlementNote}
                              </div>
                            )}
                          </div>
                          {selectedItem.transaction.lalamovePodUrl && (
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              <a
                                href={selectedItem.transaction.lalamovePodUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-indigo-700 border border-indigo-200 hover:bg-indigo-50"
                              >
                                <span>Ảnh xác nhận giao (POD)</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                    {/* 1-Click Order Financial Trace (Collapsible Timeline) */}
                    <div className="rounded-2xl border border-indigo-200/90 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={handleToggleOrderTrace}
                        className="w-full px-4 py-3 bg-indigo-50/60 hover:bg-indigo-50 transition flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                            <GitBranch className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-extrabold text-xs sm:text-sm text-indigo-950 truncate">
                              Truy vết toàn chuỗi dòng tiền đơn này
                            </div>
                            <div className="text-[11px] text-indigo-800/80 truncate">
                              Buyer thanh toán → Ký quỹ → Thanh toán Lalamove (−cước) → Hoa hồng &amp; Giải ngân Seller
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-indigo-700">
                          <span>{showOrderTrace ? 'Thu gọn' : 'Xem chuỗi'}</span>
                          {showOrderTrace ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </button>

                      {showOrderTrace && (
                        <div className="p-4 border-t border-indigo-100 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {orderTraceData ? (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                                  Vào NH: {formatVND(Number(orderTraceData.totalActualBankInflow ?? 0))}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                                  Ra NH: {formatVND(Number(orderTraceData.totalActualBankOutflow ?? 0))}
                                </span>
                                {Number(orderTraceData.platformRevenueRecognized ?? 0) > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 font-bold">
                                    DT sàn: {formatVND(Number(orderTraceData.platformRevenueRecognized))}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500 font-semibold">
                                Dòng thời gian các sự kiện tài chính liên kết đơn hàng
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => selectedOrderId && void fetchOrderTrace(selectedOrderId)}
                              disabled={isLoadingOrderTrace}
                              className="px-2 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`w-3 h-3 text-indigo-600 ${isLoadingOrderTrace ? 'animate-spin' : ''
                                  }`}
                              />
                              <span>Tải lại</span>
                            </button>
                          </div>

                          {orderTraceData?.provenanceNotice && (
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                              <span>{orderTraceData.provenanceNotice}</span>
                            </div>
                          )}

                          {isLoadingOrderTrace ? (
                            <div className="py-6 flex items-center justify-center gap-2 text-slate-500">
                              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                              <span className="font-semibold">Đang tải chuỗi truy vết dòng tiền...</span>
                            </div>
                          ) : orderTraceError ? (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11.5px] flex items-center gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>{orderTraceError}</span>
                            </div>
                          ) : !orderTraceData?.events || orderTraceData.events.length === 0 ? (
                            <div className="py-4 text-center text-slate-400 italic text-[11.5px]">
                              Chưa có sự kiện truy vết tài chính liên kết cho đơn hàng này.
                            </div>
                          ) : (
                            <div className="max-h-[340px] overflow-y-auto pr-1">
                              <div className="relative pl-4 border-l-2 border-slate-200 space-y-2.5 ml-1.5">
                                {orderTraceData.events.map((ev) => {
                                  const layerMeta = getOrderTraceLayerMeta(ev.layer);
                                  const fmt = formatTraceEventDisplay(ev, formatVND);
                                  return (
                                    <div
                                      key={`${ev.sequence}-${ev.eventType}-${ev.referenceId || ''}`}
                                      className="relative p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/90"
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
                                        <p className="text-[11px] text-slate-600 mt-1">
                                          {fmt.description}
                                        </p>
                                      )}
                                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[10px] text-slate-500">
                                        {fmt.sourceLabel && (
                                          <span>
                                            Nguồn:{' '}
                                            <strong className="text-slate-700">
                                              {fmt.sourceLabel}
                                            </strong>
                                          </span>
                                        )}
                                        {fmt.destinationLabel && (
                                          <span>
                                            Đích:{' '}
                                            <strong className="text-slate-700">
                                              {fmt.destinationLabel}
                                            </strong>
                                          </span>
                                        )}
                                        {fmt.referenceLabel && (
                                          <span>
                                            Mã:{' '}
                                            <strong className="text-slate-700 font-mono">
                                              {fmt.referenceLabel}
                                            </strong>
                                          </span>
                                        )}
                                        {ev.externalBankReference && (
                                          <span className="font-mono">
                                            Mã NH:{' '}
                                            <strong className="text-slate-700">
                                              {ev.externalBankReference}
                                            </strong>
                                          </span>
                                        )}
                                        {fmt.actorDisplay && (
                                          <span>
                                            Thực hiện:{' '}
                                            <strong className="text-slate-700">
                                              {fmt.actorDisplay}
                                            </strong>
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Modal Footer */}
                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={closeOrderDetail}
                        className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm cursor-pointer shadow-xs transition"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Fallback Local Inspection Funds Modal */}
          {localAuditOrderId && (
            <AdminInspectionFundsModal
              inspectionOrderId={localAuditOrderId}
              isOpen={Boolean(localAuditOrderId)}
              onClose={() => setLocalAuditOrderId(null)}
            />
          )}
        </>
      )}
    </div>
  );
};
