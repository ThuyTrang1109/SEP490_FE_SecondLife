import { observeResourceChanges } from '../../services/observeResourceChanges';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  Truck,
  RotateCcw,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Building2,
  DollarSign,
  Eye,
  X,
  CreditCard,
  User,
  MapPin,
  BadgeAlert
} from 'lucide-react';
import { adminCommissionService } from '../../services/adminCommissionService';
import { adminOrderService, AdminOrderResponse, AdminOrderStatsResponse } from '../../services/adminOrderService';
import { orderService } from '../../services/orderService';
import { adminReportExportService } from '../../services/adminReportExportService';
import { ReportExportButtons } from './ReportExportButtons';
import { formatVND } from '../../utils/translations';
import { formatPaymentMethodLabel } from '../../utils/enumLabels';
import { formatCancellationReasonCode, getCancellationReasonDisplay } from '../../utils/orders/orderCancellation';
import { toCommissionRatePercent } from '../../utils/orders/orderFinance';
import { Language, OrderCommissionDTO, UserProfile } from '../../types';

interface AdminOrdersTabProps {
  lang?: Language;
  currentUser?: UserProfile | null;
  onOpenListingDetail?: (listing: any) => void;
}

function formatDeliveryAddress(raw?: string): string {
  if (!raw) return 'Địa chỉ đăng ký của người mua';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed.address || parsed.fullAddress || parsed.deliveryAddress || raw;
    }
  } catch { }
  return raw;
}

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  lang = 'vi',
  currentUser,
}) => {
  // Orders State from Database
  const [orders, setOrders] = useState<AdminOrderResponse[]>([]);
  const [stats, setStats] = useState<AdminOrderStatsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [escrowFilter, setEscrowFilter] = useState<string>('ALL');
  const [inspectionFilter, setInspectionFilter] = useState<'ALL' | 'INSPECTION_ONLY' | 'DIRECT_ONLY'>('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Modals & Detail
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderResponse | null>(null);
  const [selectedOrderCommission, setSelectedOrderCommission] = useState<OrderCommissionDTO | null>(null);
  const [activeCommissionRate, setActiveCommissionRate] = useState<number>(0.05);

  useEffect(() => {
    adminCommissionService.getCommissionRules(0, 10).then((res) => {
      const active = res.items?.find((r) => r.active);
      if (active && active.rate != null) {
        setActiveCommissionRate(active.rate);
      }
    }).catch(() => { });
  }, []);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);

  useEffect(() => {
    setSelectedOrderCommission(null);
    if (!isDetailModalOpen || !selectedOrder?.id || selectedOrder.status === 'PENDING_PAYMENT') {
      return;
    }
    let active = true;
    orderService.getOrderCommission(selectedOrder.id)
      .then((dto) => {
        if (active && dto) {
          setSelectedOrderCommission(dto);
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [isDetailModalOpen, selectedOrder?.id, selectedOrder?.status]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Copy handler
  const handleCopyId = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 1. Fetch Orders directly from Database API
  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let hasInspectionParam: boolean | undefined = undefined;
      if (inspectionFilter === 'INSPECTION_ONLY') hasInspectionParam = true;
      else if (inspectionFilter === 'DIRECT_ONLY') hasInspectionParam = false;

      const res = await adminOrderService.getAdminOrders({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        escrowStatus: escrowFilter !== 'ALL' ? escrowFilter : undefined,
        search: searchQuery.trim() || undefined,
        hasInspection: hasInspectionParam,
        page: currentPage,
        size: pageSize,
      });

      const items = res?.items || (res as any)?.content || (Array.isArray(res) ? res : []);
      setOrders(items);
      setTotalElements(res?.totalElements ?? items.length);
      setTotalPages(res?.totalPages ?? Math.max(1, Math.ceil((res?.totalElements ?? items.length) / pageSize)));
    } catch (err: any) {
      console.error('Lỗi tải danh sách đơn hàng từ database:', err);
      setError(err?.message || 'Không thể tải dữ liệu đơn hàng từ máy chủ cơ sở dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, escrowFilter, searchQuery, inspectionFilter, currentPage, pageSize]);

  // 2. Fetch Stats directly from Database API
  const loadStats = useCallback(async () => {
    try {
      const res = await adminOrderService.getAdminOrderStats();
      if (res) {
        setStats(res);
      }
    } catch (err: any) {
      console.warn('Lỗi lấy thống kê đơn hàng từ DB:', err);
    }
  }, []);

  useEffect(() => {
    loadOrders();
    loadStats();
    return observeResourceChanges(['ORDER'], () => { void loadOrders(); void loadStats(); }, 45000);
  }, [loadOrders, loadStats]);

  // Derived, 100% database-accurate counts from API or loaded orders
  const confirmedCount = useMemo(() => {
    if (stats?.confirmedOrders !== undefined) {
      return Number(stats.confirmedOrders) + Number(stats.processingOrders ?? 0);
    }
    return orders.filter((o) => o.status === 'CONFIRMED' || o.status === 'PROCESSING').length;
  }, [stats, orders]);

  const shippingCount = useMemo(() => {
    if (stats?.shippingOrders !== undefined) {
      return Number(stats.shippingOrders) + Number(stats.deliveredOrders ?? 0);
    }
    return orders.filter((o) => o.status === 'SHIPPED' || o.status === 'DELIVERED').length;
  }, [stats, orders]);

  const completedCount = useMemo(() => {
    if (stats?.completedOrders !== undefined) return Number(stats.completedOrders);
    return orders.filter((o) => o.status === 'COMPLETED').length;
  }, [stats, orders]);

  const cancelledCount = useMemo(() => {
    if (stats?.cancelledOrders !== undefined) return Number(stats.cancelledOrders);
    return orders.filter((o) => o.status === 'CANCELLED').length;
  }, [stats, orders]);

  const totalCount = useMemo(() => {
    if (stats?.totalOrders !== undefined) return Number(stats.totalOrders);
    return totalElements || orders.length;
  }, [stats, totalElements, orders]);

  // Helper: Status badge
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" /> Hoàn thành
          </span>
        );
      case 'CONFIRMED':
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 whitespace-nowrap"
            title="Seller đã xác nhận"
          >
            <Check className="w-3 h-3 text-sky-600 shrink-0" /> Đã xác nhận
          </span>
        );
      case 'SHIPPED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
            <Truck className="w-3 h-3 text-blue-600 shrink-0" /> Đang giao
          </span>
        );
      case 'DELIVERED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 whitespace-nowrap">
            <Check className="w-3 h-3 text-indigo-600 shrink-0" /> Đã nhận hàng
          </span>
        );
      case 'PROCESSING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
            <Clock className="w-3 h-3 text-amber-600 shrink-0" /> Chờ xử lý
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 whitespace-nowrap">
            <X className="w-3 h-3 text-rose-600 shrink-0" /> Đã hủy
          </span>
        );
      case 'PENDING_PAYMENT':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 whitespace-nowrap">
            <CreditCard className="w-3 h-3 text-slate-600 shrink-0" /> Chờ thanh toán
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  // Helper: Escrow badge
  const renderEscrowBadge = (escrow: string) => {
    switch (escrow) {
      case 'HELD':
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap"
            title="Đang giữ tiền ký quỹ (HELD)"
          >
            <ShieldCheck className="w-3 h-3 text-amber-600 shrink-0" /> Đang giữ
          </span>
        );
      case 'RELEASED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" /> Đã giải ngân
          </span>
        );
      case 'REFUNDED':
      case 'REFUNDED_TO_BUYER':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-300 whitespace-nowrap">
            <RotateCcw className="w-3 h-3 text-purple-600 shrink-0" /> Đã hoàn tiền
          </span>
        );
      case 'FROZEN':
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-300 whitespace-nowrap"
            title="Đóng băng tranh chấp (FROZEN)"
          >
            <BadgeAlert className="w-3 h-3 text-rose-600 shrink-0" /> Đóng băng
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
            {escrow}
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Header Toolbar & Sub-tabs */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200/80 p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-[#24263e] text-white rounded-lg shadow-xs">
                <Package className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-black text-slate-900 tracking-tight">
                {lang === 'vi' ? 'QUẢN LÝ ĐƠN HÀNG TOÀN SÀN' : 'SYSTEM ORDERS MANAGEMENT'}
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1 pl-9">
              {lang === 'vi'
                ? 'Dữ liệu đơn hàng thực tế (Ký quỹ Escrow, vận chuyển và giải ngân).'
                : 'Authoritative marketplace escrow orders, shipments and payouts from PostgreSQL database.'}
            </p>
          </div>

          {/* Sub-tab Navigation */}
          {/* Total Orders Badge */}
          <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 rounded-xl border border-slate-200 self-start md:self-auto text-xs font-bold text-slate-700">
            <Package className="w-4 h-4 text-[#e07a5f]" />
            <span>{lang === 'vi' ? 'Danh sách đơn hàng' : 'Orders List'}</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] bg-white text-slate-800 font-mono shadow-2xs">
              {totalCount}
            </span>
          </div>
        </div>
      </div>

      {/* KHUNG ĐẦU: 6 Thẻ Thống Kê Chuẩn 100% Theo Cơ Sở Dữ Liệu */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Card 1: Tổng đơn */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Tổng đơn hàng</span>
            <span className="p-1.5 bg-slate-100 rounded-lg text-slate-700">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            {totalCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">
            Doanh số: <strong className="text-slate-700">{formatVND(stats?.totalGmv)}</strong>
          </div>
        </div>

        {/* Card 2: Đã xác nhận / Chờ giao */}
        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-xs hover:border-sky-300 transition bg-linear-to-br from-sky-50/40 to-white">
          <div className="flex items-center justify-between text-sky-700 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Đã xác nhận</span>
            <span className="p-1.5 bg-sky-100 rounded-lg text-sky-800">
              <Check className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-sky-800 font-mono">
            {confirmedCount}
          </div>
          <div className="text-[11px] text-sky-600 mt-1">
            Người bán đã duyệt đơn
          </div>
        </div>

        {/* Card 3: Đang vận chuyển */}
        <div className="bg-white p-4 rounded-xl border border-blue-200 shadow-xs hover:border-blue-300 transition bg-linear-to-br from-blue-50/40 to-white">
          <div className="flex items-center justify-between text-blue-700 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Đang vận chuyển</span>
            <span className="p-1.5 bg-blue-100 rounded-lg text-blue-800">
              <Truck className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-blue-800 font-mono">
            {shippingCount}
          </div>
          <div className="text-[11px] text-blue-600 mt-1">
            Bưu tá đang giao hàng
          </div>
        </div>

        {/* Card 4: Hoàn thành & Đã giải ngân */}
        <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs hover:border-emerald-300 transition bg-linear-to-br from-emerald-50/40 to-white">
          <div className="flex items-center justify-between text-emerald-700 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Hoàn thành</span>
            <span className="p-1.5 bg-emerald-100 rounded-lg text-emerald-800">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-emerald-800 font-mono">
            {completedCount}
          </div>
          <div className="text-[11px] text-emerald-600 mt-1">
            Đã giải ngân cho Seller
          </div>
        </div>

        {/* Card 5: Đã hủy đơn */}
        <div className="bg-white p-4 rounded-xl border border-rose-200 shadow-xs hover:border-rose-300 transition bg-linear-to-br from-rose-50/40 to-white">
          <div className="flex items-center justify-between text-rose-700 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Đã hủy đơn</span>
            <span className="p-1.5 bg-rose-100 rounded-lg text-rose-800">
              <X className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-rose-800 font-mono">
            {cancelledCount}
          </div>
          <div className="text-[11px] text-rose-600 mt-1">
            Đã hoàn tiền cho Buyer
          </div>
        </div>

        {/* Card 6: Escrow đang giữ bảo đảm */}
        <div className="bg-white p-4 rounded-xl border border-indigo-200 shadow-xs hover:border-indigo-300 transition bg-linear-to-br from-indigo-50/40 to-white">
          <div className="flex items-center justify-between text-indigo-700 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Escrow đang giữ</span>
            <span className="p-1.5 bg-indigo-100 rounded-lg text-indigo-800">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div className="text-xl font-black text-indigo-900 truncate">
            {formatVND(stats?.heldEscrowAmount)}
          </div>
          <div className="text-[11px] text-indigo-600 mt-1 truncate">
            Đang giữ bảo đảm giao dịch
          </div>
        </div>
      </div>

      {/* KHUNG SAU: Bố Cục Lại Đẹp Mắt, Gọn Gàng, Chuẩn UI Bảng Điều Khiển Hiện Đại */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-4 space-y-3">
        {/* Hàng 1: Ô Tìm Kiếm Rộng Rãi + Các Nút Thao Tác (Xuất CSV, Làm Mới) */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Ô Tìm Kiếm */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={lang === 'vi' ? 'Tìm theo mã đơn (ID), tên sản phẩm, email người mua / người bán...' : 'Search by order ID, title, buyer, seller...'}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(0);
              }}
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-[#24263e] focus:bg-white transition"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(0);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Nút Xuất CSV/Excel & Nút Làm Mới */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <ReportExportButtons
              lang={lang}
              disabled={totalCount === 0}
              onExport={(format) =>
                adminReportExportService.exportOrdersReport(format, {
                  status: statusFilter,
                  escrowStatus: escrowFilter,
                  hasInspection:
                    inspectionFilter === 'INSPECTION_ONLY'
                      ? true
                      : inspectionFilter === 'DIRECT_ONLY'
                        ? false
                        : undefined,
                  search: searchQuery.trim() || undefined,
                })
              }
            />
            <button
              onClick={() => {
                loadOrders();
                loadStats();
              }}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
              title="Làm mới dữ liệu từ Database"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#24263e]' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </div>

        {/* Hàng 2: Bộ Lọc Phân Loại & Đếm Kết Quả */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Lọc Trạng thái */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 text-[11px] font-medium">Trạng thái:</span>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(0);
                }}
                className="bg-transparent text-slate-800 font-bold focus:outline-hidden text-xs cursor-pointer"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="CONFIRMED">Seller đã xác nhận ({confirmedCount})</option>
                <option value="SHIPPED">Đang giao hàng ({shippingCount})</option>
                <option value="DELIVERED">Đã nhận hàng (2)</option>
                <option value="COMPLETED">Hoàn tất & Giải ngân ({completedCount})</option>
                <option value="CANCELLED">Đã hủy đơn ({cancelledCount})</option>
                <option value="PENDING_PAYMENT">Chờ thanh toán</option>
              </select>
            </div>

            {/* Lọc Escrow */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 text-[11px] font-medium">Ký quỹ Escrow:</span>
              <select
                value={escrowFilter}
                onChange={(e) => {
                  setEscrowFilter(e.target.value);
                  setCurrentPage(0);
                }}
                className="bg-transparent text-slate-800 font-bold focus:outline-hidden text-xs cursor-pointer"
              >
                <option value="ALL">Tất cả loại ký quỹ</option>
                <option value="HELD">Đang giữ tiền (HELD)</option>
                <option value="RELEASED">Đã giải ngân (RELEASED)</option>
                <option value="REFUNDED">Đã hoàn tiền (REFUNDED)</option>
                <option value="FROZEN">Đóng băng tranh chấp (FROZEN)</option>
              </select>
            </div>

            {/* Lọc Dịch vụ */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 text-[11px] font-medium">Dịch vụ:</span>
              <select
                value={inspectionFilter}
                onChange={(e) => {
                  setInspectionFilter(e.target.value as any);
                  setCurrentPage(0);
                }}
                className="bg-transparent text-slate-800 font-bold focus:outline-hidden text-xs cursor-pointer"
              >
                <option value="ALL">Tất cả hình thức</option>
                <option value="INSPECTION_ONLY">Qua trung tâm kiểm định kiểm định</option>
                <option value="DIRECT_ONLY">Giao dịch trực tiếp</option>
              </select>
            </div>

            {/* Nút Đặt Lại Bộ Lọc */}
            {(statusFilter !== 'ALL' || escrowFilter !== 'ALL' || inspectionFilter !== 'ALL' || searchQuery) && (
              <button
                onClick={() => {
                  setStatusFilter('ALL');
                  setEscrowFilter('ALL');
                  setInspectionFilter('ALL');
                  setSearchQuery('');
                  setCurrentPage(0);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200 transition font-bold text-[11px]"
              >
                <X className="w-3 h-3" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>

          {/* Huy hiệu tổng kết số đơn phù hợp */}
          <div className="text-[11px] text-slate-500 font-medium self-center">
            Tìm thấy <strong className="text-slate-900 font-mono font-bold">{totalElements}</strong> đơn hàng phù hợp
          </div>
        </div>
      </div>

      {/* Thông báo lỗi nếu truy vấn DB gặp sự cố */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <span className="text-xs font-semibold">{error}</span>
          </div>
          <button
            onClick={() => {
              loadOrders();
              loadStats();
            }}
            className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg transition"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Bảng Dữ Liệu Đơn Hàng từ PostgreSQL Database */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200/80 uppercase text-[10px] tracking-wider">
                <th className="py-2.5 pl-3 pr-2 whitespace-nowrap">Mã đơn</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Sản phẩm</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Người mua</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Người bán</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Tổng tiền</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Dịch vụ</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Trạng thái</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Ký quỹ</th>
                <th className="py-2.5 pl-2 pr-3 text-center whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#24263e] mb-2" />
                    <span>Đang truy vấn dữ liệu đơn hàng từ cơ sở dữ liệu...</span>
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Package className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <span className="font-semibold text-slate-600 block">Không tìm thấy đơn hàng nào trong DB</span>
                    <span className="text-[11px] text-slate-400">Hãy thử đổi tiêu chí tìm kiếm hoặc bộ lọc</span>
                  </td>
                </tr>
              ) : (
                orders.map((ord) => (
                  <tr
                    key={ord.id}
                    className="hover:bg-slate-50/80 transition cursor-pointer align-middle"
                    onClick={() => {
                      setSelectedOrder(ord);
                      setIsDetailModalOpen(true);
                    }}
                  >
                    {/* 1. Mã đơn & Thời gian */}
                    <td className="py-2.5 pl-3 pr-2 whitespace-nowrap">
                      <div className="flex items-center gap-1 font-mono font-bold text-slate-900 text-[11px]">
                        <span>#{ord.id.slice(0, 8)}</span>
                        <button
                          onClick={(e) => handleCopyId(ord.id, e)}
                          className="text-slate-400 hover:text-slate-700 transition"
                          title="Sao chép toàn bộ ID"
                        >
                          {copiedId === ord.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                        {new Date(ord.createdAt).toLocaleDateString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>

                    {/* 2. Sản phẩm */}
                    <td className="py-2.5 px-2 min-w-[165px] max-w-[230px]">
                      <div className="flex items-start gap-2">
                        <img
                          src={ord.postImageUrl || 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&q=80&w=800'}
                          alt={ord.postTitle}
                          className="w-9 h-9 object-cover rounded-lg border border-slate-200 shrink-0 mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 leading-snug break-words" title={ord.postTitle}>
                            {ord.postTitle}
                          </p>
                          <span className="text-[10px] text-slate-500 font-mono font-semibold">
                            {formatVND(ord.finalPrice)}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* 3. Người mua */}
                    <td className="py-2.5 px-2 min-w-[105px] max-w-[145px]">
                      <div className="font-semibold text-slate-900 leading-snug break-words" title={ord.buyerName}>
                        {ord.buyerName}
                      </div>
                      <div className="text-[10px] text-slate-400 break-all leading-tight mt-0.5" title={ord.buyerEmail || ord.buyerPhone}>
                        {ord.buyerPhone || ord.buyerEmail || '—'}
                      </div>
                    </td>

                    {/* 4. Người bán */}
                    <td className="py-2.5 px-2 min-w-[105px] max-w-[145px]">
                      <div className="font-semibold text-slate-900 leading-snug break-words" title={ord.sellerName}>
                        {ord.sellerName}
                      </div>
                      <div className="text-[10px] text-slate-400 break-all leading-tight mt-0.5" title={ord.sellerEmail || ord.sellerPhone}>
                        {ord.sellerPhone || ord.sellerEmail || '—'}
                      </div>
                    </td>

                    {/* 5. Tổng tiền */}
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900 text-xs">
                        {formatVND(ord.totalAmount)}
                      </div>
                      {ord.shippingFee > 0 && (
                        <div className="text-[10px] text-slate-400">
                          Ship: {formatVND(ord.shippingFee)}
                        </div>
                      )}
                    </td>

                    {/* 6. Dịch vụ Hub */}
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {ord.hasInspection ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap"
                          title="Qua trung tâm kiểm định kiểm định"
                        >
                          <Building2 className="w-3 h-3 text-indigo-600 shrink-0" /> Trung tâm kiểm định KĐ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap">
                          Trực tiếp
                        </span>
                      )}
                    </td>

                    {/* 7. Trạng thái đơn */}
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {renderStatusBadge(ord.status)}
                    </td>

                    {/* 8. Ký quỹ Escrow */}
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {renderEscrowBadge(ord.escrowStatus)}
                    </td>

                    {/* 9. Thao tác */}
                    <td className="py-2.5 pl-2 pr-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setSelectedOrder(ord);
                          setIsDetailModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#24263e] hover:text-white text-slate-700 text-[10px] font-bold whitespace-nowrap transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3 shrink-0" />
                        <span>Chi tiết</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t border-slate-200/80 gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span>Hiển thị</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(0);
              }}
              className="bg-slate-100 font-bold text-slate-800 rounded px-2 py-1 border border-slate-200 focus:outline-hidden"
            >
              <option value={10}>10 đơn/trang</option>
              <option value={20}>20 đơn/trang</option>
              <option value={50}>50 đơn/trang</option>
            </select>
            <span>trong tổng số <strong className="text-slate-800 font-mono">{totalElements}</strong> đơn</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              disabled={currentPage === 0 || loading}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1 font-mono font-bold text-slate-800">
              {currentPage + 1} / {Math.max(1, totalPages)}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={currentPage >= totalPages - 1 || loading}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 4. Modal Chi Tiết Đơn Hàng (Order Detail Modal) */}
      {isDetailModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            {/* Modal Header */}
            <div className="shrink-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-3">
                <span className="p-2 bg-[#24263e] text-white rounded-xl">
                  <Package className="w-5 h-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-slate-900 font-mono">
                      #{selectedOrder.id}
                    </h3>
                    <button
                      onClick={(e) => handleCopyId(selectedOrder.id, e)}
                      className="text-slate-400 hover:text-slate-700"
                      title="Sao chép mã đơn"
                    >
                      {copiedId === selectedOrder.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Tạo lúc: {new Date(selectedOrder.createdAt).toLocaleString('vi-VN')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  {renderStatusBadge(selectedOrder.status)}
                  {renderEscrowBadge(selectedOrder.escrowStatus)}
                </div>
                <button
                  onClick={() => setIsDetailModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto modal-scrollbar p-6 space-y-6 text-xs text-slate-700">
              {/* Timeline Progress */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-3 text-[11px] uppercase tracking-wider">
                  Tiến trình đơn hàng
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-[11px]">
                  {/* Step 1: Placed */}
                  <div className="flex flex-col items-center">
                    <span className="w-7 h-7 rounded-full flex items-center justify-center bg-emerald-500 text-white font-bold text-xs mb-1">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-bold text-slate-800">Đặt hàng</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(selectedOrder.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* Step 2: Escrow Paid */}
                  <div className="flex flex-col items-center">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs mb-1 ${selectedOrder.paidAt || selectedOrder.escrowStatus !== 'HELD'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 text-slate-600'
                        }`}
                    >
                      {selectedOrder.paidAt ? <Check className="w-3.5 h-3.5" /> : '2'}
                    </span>
                    <span className="font-bold text-slate-800">Ký quỹ Escrow</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {selectedOrder.paidAt
                        ? new Date(selectedOrder.paidAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                        : 'Đã giữ ví'}
                    </span>
                  </div>

                  {/* Step 3: Seller Confirmed */}
                  <div className="flex flex-col items-center">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs mb-1 ${selectedOrder.sellerConfirmedAt
                        ? 'bg-emerald-500 text-white'
                        : selectedOrder.status === 'SHIPPED' || selectedOrder.status === 'DELIVERED' || selectedOrder.status === 'COMPLETED' || selectedOrder.status === 'CONFIRMED'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-200 text-slate-600'
                        }`}
                    >
                      {selectedOrder.sellerConfirmedAt || selectedOrder.status === 'CONFIRMED' ? <Check className="w-3.5 h-3.5" /> : '3'}
                    </span>
                    <span className="font-bold text-slate-800">Người bán duyệt</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {selectedOrder.sellerConfirmedAt
                        ? new Date(selectedOrder.sellerConfirmedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                        : selectedOrder.status === 'CONFIRMED' ? 'Đã duyệt' : '—'}
                    </span>
                  </div>

                  {/* Step 4: Shipping */}
                  <div className="flex flex-col items-center">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs mb-1 ${selectedOrder.status === 'SHIPPED' || selectedOrder.status === 'DELIVERED' || selectedOrder.status === 'COMPLETED'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 text-slate-600'
                        }`}
                    >
                      {selectedOrder.status === 'SHIPPED' || selectedOrder.status === 'DELIVERED' || selectedOrder.status === 'COMPLETED' ? <Check className="w-3.5 h-3.5" /> : '4'}
                    </span>
                    <span className="font-bold text-slate-800">Giao hàng</span>
                    <span className="text-[10px] text-slate-400">
                      {selectedOrder.status === 'SHIPPED' ? 'Đang giao' : selectedOrder.shippingDeliveredAt ? 'Đã nhận' : '—'}
                    </span>
                  </div>

                  {/* Step 5: Completed */}
                  <div className="flex flex-col items-center">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs mb-1 ${selectedOrder.status === 'COMPLETED' || selectedOrder.escrowStatus === 'RELEASED'
                        ? 'bg-emerald-500 text-white'
                        : selectedOrder.status === 'CANCELLED'
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-200 text-slate-600'
                        }`}
                    >
                      {selectedOrder.status === 'COMPLETED' ? <Check className="w-3.5 h-3.5" /> : selectedOrder.status === 'CANCELLED' ? <X className="w-3.5 h-3.5" /> : '5'}
                    </span>
                    <span className="font-bold text-slate-800">
                      {selectedOrder.status === 'CANCELLED' ? 'Đã hủy đơn' : 'Giải ngân'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {selectedOrder.escrowStatus === 'RELEASED'
                        ? 'Đã chuyển tiền'
                        : selectedOrder.escrowStatus === 'REFUNDED'
                          ? 'Đã hoàn tiền'
                          : 'Chờ buyer xác nhận'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Product Card */}
              <div className="flex items-start gap-4 p-4 rounded-xl border border-slate-200 bg-white">
                <img
                  src={selectedOrder.postImageUrl || 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&q=80&w=800'}
                  alt={selectedOrder.postTitle}
                  className="w-20 h-20 object-cover rounded-xl border border-slate-200 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 font-mono">
                      Mã bài: #{selectedOrder.postId?.slice(0, 8)}
                    </span>
                    {selectedOrder.hasInspection && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                        Kiểm định trung tâm kiểm định
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm mt-1">{selectedOrder.postTitle}</h4>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-base font-black text-[#e07a5f] font-mono">
                      {formatVND(selectedOrder.finalPrice)}
                    </span>
                    {selectedOrder.postPrice && selectedOrder.postPrice > selectedOrder.finalPrice && (
                      <span className="text-xs text-slate-400 line-through font-mono">
                        {formatVND(selectedOrder.postPrice)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Parties Details (Buyer & Seller) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Buyer Card */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center gap-2 text-slate-800 font-bold mb-3">
                    <User className="w-4 h-4 text-blue-600" />
                    <span>Thông tin Người Mua</span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div>
                      <span className="text-slate-400">Họ và tên:</span>{' '}
                      <strong className="text-slate-800">{selectedOrder.buyerName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Email:</span>{' '}
                      <span className="font-mono text-slate-700">{selectedOrder.buyerEmail || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Số điện thoại:</span>{' '}
                      <span className="font-mono text-slate-700">{selectedOrder.buyerPhone || '—'}</span>
                    </div>
                    <div className="pt-1 flex items-start gap-1.5 text-slate-600">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <span>{formatDeliveryAddress(selectedOrder.deliveryAddress)}</span>
                    </div>
                  </div>
                </div>

                {/* Seller Card */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center gap-2 text-slate-800 font-bold mb-3">
                    <User className="w-4 h-4 text-emerald-600" />
                    <span>Thông tin Người Bán</span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div>
                      <span className="text-slate-400">Họ và tên:</span>{' '}
                      <strong className="text-slate-800">{selectedOrder.sellerName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Email:</span>{' '}
                      <span className="font-mono text-slate-700">{selectedOrder.sellerEmail || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Số điện thoại:</span>{' '}
                      <span className="font-mono text-slate-700">{selectedOrder.sellerPhone || '—'}</span>
                    </div>
                    <div className="pt-1">
                      <span className="text-slate-400">Phương thức thanh toán:</span>{' '}
                      <span className="font-bold text-slate-800">{formatPaymentMethodLabel(selectedOrder.paymentMethod)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Escrow Financial Breakdown */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center gap-2 text-slate-800 font-bold mb-3">
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                  <span>Hạch toán dòng tiền ký quỹ Escrow</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  <div className="flex justify-between py-2">
                    <span className="text-slate-600">Tiền hàng thanh toán:</span>
                    <span className="font-mono font-bold text-slate-800">{formatVND(selectedOrder.finalPrice)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-slate-600">Cước vận chuyển:</span>
                    <span className="font-mono font-bold text-slate-800">{formatVND(selectedOrder.shippingFee)}</span>
                  </div>
                  <div className="flex justify-between py-2 font-bold text-sm bg-slate-50 px-2 rounded-lg my-1">
                    <span className="text-slate-900">Tổng tiền người mua đã trả:</span>
                    <span className="font-mono text-[#e07a5f]">{formatVND(selectedOrder.totalAmount)}</span>
                  </div>
                  {(() => {
                    const commRate =
                      selectedOrderCommission?.rate ??
                      (selectedOrder as any)?.commissionRate ??
                      (selectedOrder as any)?.platformFeePercent ??
                      activeCommissionRate;
                    const rawPercent = commRate <= 1 ? toCommissionRatePercent(commRate) : commRate;
                    const commPercent = selectedOrderCommission?.ratePercent ?? Number(rawPercent.toFixed(2));
                    const commAmount =
                      selectedOrderCommission?.platformCommission != null
                        ? Number(selectedOrderCommission.platformCommission)
                        : (selectedOrder as any)?.platformFeeVnd != null
                          ? Number((selectedOrder as any).platformFeeVnd)
                          : Math.round(selectedOrder.finalPrice * (rawPercent / 100));
                    const sellerPayout =
                      selectedOrderCommission?.sellerPayout != null
                        ? Number(selectedOrderCommission.sellerPayout)
                        : (selectedOrder as any)?.sellerPayout != null
                          ? Number((selectedOrder as any).sellerPayout)
                          : Math.max(0, selectedOrder.finalPrice - commAmount);

                    return (
                      <>
                        <div className="flex justify-between py-2 text-slate-500">
                          <span>Hoa hồng sàn ước tính ({commPercent}%):</span>
                          <span className="font-mono">-{formatVND(commAmount)}</span>
                        </div>
                        <div className="flex justify-between py-2 font-bold text-emerald-800">
                          <span>Thực nhận người bán sau giải ngân:</span>
                          <span className="font-mono">+{formatVND(sellerPayout)}</span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Cancellation Reason if cancelled */}
              {selectedOrder.cancellationReasonCode && (() => {
                const reasonLabel = formatCancellationReasonCode(selectedOrder.cancellationReasonCode, 'vi');
                const normalizedRaw = String(selectedOrder.cancellationReasonCode).trim().toUpperCase();
                const hasMappedLabel = reasonLabel.trim().toUpperCase() !== normalizedRaw;
                const cancelInfo = getCancellationReasonDisplay(
                  { id: selectedOrder.id, cancellationReasonCode: selectedOrder.cancellationReasonCode } as any,
                  'vi'
                );
                return (
                  <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/50 space-y-1">
                    <div className="flex items-center gap-2 text-rose-800 font-bold">
                      <AlertCircle className="w-4 h-4" />
                      <span>Lý do hủy đơn hàng</span>
                    </div>
                    <p className="text-xs text-rose-800 font-bold">
                      {hasMappedLabel ? reasonLabel : 'Đơn hàng đã bị hủy'}
                    </p>
                    {cancelInfo.reason && (
                      <p className="text-xs text-rose-700 leading-relaxed">
                        {cancelInfo.reason}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="shrink-0 border-t border-slate-200 px-6 py-3.5 bg-slate-50 flex items-center justify-end">
              <button
                onClick={() => setIsDetailModalOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-lg text-xs transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
