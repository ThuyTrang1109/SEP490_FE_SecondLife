import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Scale,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
  Search,
  Filter,
  RefreshCw,
  Plus,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Package,
  Layers,
  Image as ImageIcon,
  AlertCircle,
  ArrowLeft,
  X,
  User,
  ShieldAlert,
  Loader2,
  Play,
  Video,
  Maximize2,
  Send
} from 'lucide-react';
import { Language, UserProfile, EscrowOrder, UserRole, type ShipmentBackend } from '../types';
import { SellerDisputeResponseModal } from '../components/seller/SellerDisputeResponseModal';
import { SellerDisputeFees } from '../components/seller/SellerDisputeFees';
import { SellerOrderDisputes } from '../components/seller/SellerOrderDisputes';
import { shippingService } from '../services/shippingService';
import { observeResourceChanges } from '../services/observeResourceChanges';
import { formatVND } from '../utils/translations';
import { formatDisputeDateTime } from '../utils/orders/orderDispute';
import {
  REPORT_RESPONSE_MAX_SUBMISSIONS,
  countTotalReportSubmissions,
  hasReachedReportResponseLimit,
} from '../utils/reportEvidenceLimits';
import {
  userReportService,
  UserReportResponseDto,
  ReportSubmissionResponse,
  ReportStatus,
  ReportReasonCode,
  ResponsibleParty
} from '../services/userReportService';
import { UserReportModal } from '../components/modals/UserReportModal';

interface MyDisputesViewProps {
  currentUser: UserProfile | null;
  lang: Language;
  onNavigateToOrder?: (orderId: string) => void;
  onNavigateToPost?: (postId: string) => void;
  orders?: EscrowOrder[];
  onBack?: () => void;
  currentRole?: UserRole;
  initialReportId?: string;
  onCloseReport?: () => void;
  onNavigateToNotifications?: () => void;
}

type EvidenceView = Awaited<ReturnType<typeof userReportService.loadPrivateEvidenceView>>;

import { DisputeEvidenceThumbnail as DisputeEvidenceMediaItem } from '../components/common/DisputeEvidenceThumbnail';

const returnStatusLabels: Record<string, string> = {
  PENDING: 'Chờ tạo vận đơn',
  CREATING: 'Đang tạo vận đơn',
  CREATED: 'Đã tạo vận đơn',
  CREATION_UNCERTAIN: 'Đang đối soát vận đơn',
  READY_TO_PICK: 'Đang tìm tài xế',
  PICKING: 'Tài xế đang tới lấy hàng',
  PICKED: 'Đã lấy hàng hoàn',
  DELIVERING: 'Đang chuyển về người bán',
  PICKED_UP: 'Đã lấy hàng hoàn',
  IN_TRANSIT: 'Đang chuyển về người bán',
  DELIVERED: 'Đã giao lại cho người bán',
  CANCELLED: 'Đã hủy vận đơn',
  FAILED: 'Giao hàng hoàn gặp sự cố',
  RETURNED: 'Hãng vận chuyển đã trả lại kiện hàng',
};

export const MyDisputesView: React.FC<MyDisputesViewProps> = ({
  currentUser,
  lang,
  onNavigateToOrder,
  onNavigateToPost,
  orders = [],
  onBack,
  currentRole,
  initialReportId,
  onCloseReport,
  onNavigateToNotifications,
}) => {
  const isSeller = (currentRole ?? currentUser?.role) === 'seller';
  const [reports, setReports] = useState<UserReportResponseDto[]>([]);
  const [sellerStats, setSellerStats] = useState({ total: 0, open: 0, inReview: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [targetFilter, setTargetFilter] = useState<'ALL' | 'ORDER' | 'LISTING'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReportStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [selectedReport, setSelectedReport] = useState<UserReportResponseDto | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailRefresh, setDetailRefresh] = useState(0);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailResponses, setDetailResponses] = useState<ReportSubmissionResponse[]>([]);
  const [returnShipment, setReturnShipment] = useState<ShipmentBackend | null>(null);
  const [showResponse, setShowResponse] = useState(false);
  const [preview, setPreview] = useState<EvidenceView | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    if (!isSeller && initialReportId) setDetailId(initialReportId);
  }, [isSeller, initialReportId]);

  useEffect(() => {
    if (!detailId) return;
    let active = true;
    setDetailError(null);
    setDetailLoading(true);

    Promise.all([
      userReportService.getReportById(detailId),
      userReportService.getReportResponses(detailId, 0, 50).catch(() => null),
    ])
      .then(async ([report, responsesPage]) => {
        if (!active) return;
        setSelectedReport(report);
        setDetailResponses(responsesPage?.items ?? []);
        setReports((prev) => prev.map((item) => (item.id === report.id ? { ...item, ...report } : item)));
        if (report.orderId && report.returnShipmentId && !report.refundedAt) {
          const shipments = await shippingService.getOrderShipments(report.orderId);
          if (active) {
            setReturnShipment(
              shipments.find((item) => item.leg === 'BUYER_TO_SELLER' && item.shipmentId === report.returnShipmentId) ?? null
            );
          }
        }
      })
      .catch((error: unknown) => {
        if (active) setDetailError(error instanceof Error ? error.message : 'Không tải được thông tin khiếu nại.');
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => { active = false; };
  }, [detailId, detailRefresh]);

  useEffect(() => {
    if (!preview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      preview?.dispose?.();
    };
  }, [preview]);

  const openEvidence = async (url: string) => {
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const view: EvidenceView = url.startsWith('https://') || url.startsWith('http://')
        ? { kind: 'IMAGE', src: url, dispose: () => { } }
        : await userReportService.loadPrivateEvidenceView(url);
      setPreview(view);
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : 'Không xem được bằng chứng.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailId(null);
    setSelectedReport(null);
    setDetailResponses([]);
    setReturnShipment(null);
    setShowResponse(false);
    if (initialReportId) onCloseReport?.();
  };

  // Load user reports from BE: GET /api/v1/reports/me
  const fetchReports = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      if (isSeller) {
        const [myRes, sellerRes] = await Promise.allSettled([
          userReportService.getMyReports(0, 50),
          userReportService.getSellerDisputes(0, 50),
        ]);
        const items = myRes.status === 'fulfilled' ? myRes.value?.items || [] : [];
        const sellerItems = sellerRes.status === 'fulfilled' ? sellerRes.value?.items || [] : [];
        setReports(items);
        setSellerStats({
          total: sellerItems.length,
          open: sellerItems.filter((r) => r.status === 'OPEN').length,
          inReview: sellerItems.filter((r) => r.status === 'IN_REVIEW').length,
          resolved: sellerItems.filter((r) => r.status === 'CONFIRMED' || r.status === 'DISMISSED').length,
        });
      } else {
        const res = await userReportService.getMyReports(0, 50);
        const items = res?.items || [];
        const enriched = await Promise.all(
          items.map(async (item) => {
            if (!item.orderId) return item;
            try {
              const respPage = await userReportService.getReportResponses(item.id, 0, 50);
              return { ...item, buyerSupplements: respPage.items || [] };
            } catch {
              return item;
            }
          })
        );
        setReports(enriched);
      }
    } catch (err: any) {
      console.error('[MyDisputesView] Failed to fetch reports:', err);
      setError(
        lang === 'vi'
          ? 'Không thể tải danh sách khiếu nại từ hệ thống. Vui lòng thử lại sau.'
          : 'Unable to load disputes from server. Please try again.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [lang, isSeller]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useEffect(() => {
    return observeResourceChanges(['REPORT', 'ORDER', 'SHIPMENT'], () => {
      void fetchReports(true);
      if (detailId) {
        setDetailRefresh((value) => value + 1);
      }
    });
  }, [fetchReports, detailId]);

  // Translations & Helpers
  const getReasonLabel = (code: ReportReasonCode | string) => {
    switch (code) {
      case 'MISLEADING_DESCRIPTION':
        return lang === 'vi' ? 'Mô tả sai lệch / Che giấu lỗi' : 'Misleading Description';
      case 'COUNTERFEIT':
        return lang === 'vi' ? 'Hàng giả / Hàng nhái' : 'Counterfeit Item';
      case 'FRAUD':
        return lang === 'vi' ? 'Dấu hiệu lừa đảo / Chuyển khoản ngoài' : 'Fraudulent Activity';
      case 'ITEM_NOT_RECEIVED':
        return lang === 'vi' ? 'Chưa nhận được hàng quá hạn' : 'Item Not Received';
      case 'RETURN_NOT_AS_DESCRIBED':
        return lang === 'vi' ? 'Hàng nhận được hư hỏng / Sai khác' : 'Damaged / Different Item';
      case 'LATE_HANDOVER':
        return lang === 'vi' ? 'Người bán chậm bàn giao hàng' : 'Late Handover by Seller';
      case 'SELLER_CANCELLATION':
        return lang === 'vi' ? 'Người bán tự ý hủy đơn hàng' : 'Seller Unilateral Cancellation';
      case 'DUPLICATE_LISTING':
        return lang === 'vi' ? 'Tin đăng trùng lặp / Spam' : 'Duplicate Listing';
      case 'OTHER':
      default:
        return lang === 'vi' ? 'Lý do khác' : 'Other Reason';
    }
  };

  const getStatusBadge = (status: ReportStatus) => {
    switch (status) {
      case 'OPEN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-50 text-amber-800 border border-amber-200">
            <Clock className="w-3 h-3 text-amber-600 animate-pulse" />
            <span>{lang === 'vi' ? 'Chờ tiếp nhận' : 'Pending Review'}</span>
          </span>
        );
      case 'IN_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-blue-50 text-blue-800 border border-blue-200">
            <Scale className="w-3 h-3 text-blue-600" />
            <span>{lang === 'vi' ? 'Đang thẩm định' : 'In Arbitration'}</span>
          </span>
        );
      case 'CONFIRMED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>{lang === 'vi' ? 'Đã xác nhận vi phạm' : 'Confirmed / Resolved'}</span>
          </span>
        );
      case 'DISMISSED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-slate-100 text-slate-600 border border-slate-200">
            <XCircle className="w-3 h-3 text-slate-500" />
            <span>{lang === 'vi' ? 'Đã bác bỏ' : 'Dismissed'}</span>
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-700">
            {status}
          </span>
        );
    }
  };

  const getResponsiblePartyLabel = (party?: ResponsibleParty | null) => {
    switch (party) {
      case 'SELLER':
        return lang === 'vi' ? 'Người bán chịu trách nhiệm' : 'Seller responsible';
      case 'BUYER':
        return lang === 'vi' ? 'Người mua chịu trách nhiệm' : 'Buyer Fault';
      case 'CARRIER':
        return lang === 'vi' ? 'Đơn vị vận chuyển làm hư hại / chậm trễ' : 'Carrier Fault';
      case 'NONE':
        return lang === 'vi' ? 'Không xác định bên có lỗi' : 'No Party at Fault';
      default:
        return lang === 'vi' ? 'Chưa xác định' : 'Pending determination';
    }
  };

  // Filtered reports
  const filteredReports = reports.filter((r) => {
    // Target filter
    if (targetFilter === 'ORDER' && !r.orderId) return false;
    if (targetFilter === 'LISTING' && !r.postId) return false;

    // Status filter
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchDesc = r.description?.toLowerCase().includes(q);
      const matchReason = r.reasonCode?.toLowerCase().includes(q);
      const matchId = r.id?.toLowerCase().includes(q);
      const matchOrder = r.orderId?.toLowerCase().includes(q);
      const matchPost = r.postId?.toLowerCase().includes(q);
      if (!matchDesc && !matchReason && !matchId && !matchOrder && !matchPost) {
        return false;
      }
    }

    return true;
  });

  // Pagination for buyer disputes (5 disputes per page)
  const BUYER_ITEMS_PER_PAGE = 5;
  const [buyerPage, setBuyerPage] = useState(1);

  useEffect(() => {
    setBuyerPage(1);
  }, [targetFilter, statusFilter, searchQuery]);

  const totalBuyerPages = Math.max(1, Math.ceil(filteredReports.length / BUYER_ITEMS_PER_PAGE));
  const safeBuyerPage = Math.min(buyerPage, totalBuyerPages);
  const paginatedBuyerReports = useMemo(() => {
    const startIndex = (safeBuyerPage - 1) * BUYER_ITEMS_PER_PAGE;
    return filteredReports.slice(startIndex, startIndex + BUYER_ITEMS_PER_PAGE);
  }, [filteredReports, safeBuyerPage]);

  // Statistics
  const totalCount = isSeller ? sellerStats.total + reports.length : reports.length;
  const openCount = isSeller
    ? sellerStats.open + reports.filter((r) => r.status === 'OPEN').length
    : reports.filter((r) => r.status === 'OPEN').length;
  const inReviewCount = isSeller
    ? sellerStats.inReview + reports.filter((r) => r.status === 'IN_REVIEW').length
    : reports.filter((r) => r.status === 'IN_REVIEW').length;
  const resolvedCount = isSeller
    ? sellerStats.resolved + reports.filter((r) => r.status === 'CONFIRMED' || r.status === 'DISMISSED').length
    : reports.filter((r) => r.status === 'CONFIRMED' || r.status === 'DISMISSED').length;

  return (
    <div className="min-h-screen bg-[#faf8f5] text-[#24263e] pb-16">
      {/* Top Banner / Header */}
      <div className="bg-[#24263e] text-white pt-8 pb-14 px-4 sm:px-6 lg:px-8 border-b border-black/10 shadow-lg relative overflow-hidden">
        {/* Glow ambient background effects */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 rounded-full bg-[#c34c36]/15 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 -mb-20 w-64 h-64 rounded-full bg-blue-600/10 blur-3xl pointer-events-none" />

        <div className="w-full relative z-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              {onBack && (
                <button
                  onClick={onBack}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white transition cursor-pointer font-bold"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Quay lại' : 'Back'}</span>
                </button>
              )}
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#c34c36] to-[#e36a54] flex items-center justify-center text-white shadow-md">
                  <Scale className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                    {lang === 'vi' ? 'Khiếu nại & trọng tài Escrow' : 'My disputes & arbitrations'}
                  </h1>
                  <p className="text-xs text-white/70 mt-0.5 font-medium">
                    {lang === 'vi'
                      ? 'Theo dõi minh bạch các yêu cầu khiếu nại đơn hàng & báo cáo vi phạm được bảo lãnh bởi SecondLife'
                      : 'Track all order dispute cases and violation reports protected by SecondLife Escrow'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                onClick={() => fetchReports(true)}
                disabled={refreshing}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white transition cursor-pointer flex items-center gap-1.5 border border-white/15"
                title="Tải lại dữ liệu"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{lang === 'vi' ? 'Làm mới' : 'Refresh'}</span>
              </button>

              {!isSeller && (
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-[#c34c36] to-[#e36a54] hover:opacity-95 text-white transition cursor-pointer flex items-center gap-1.5 shadow-md"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'vi' ? 'Gửi khiếu nại mới' : 'Open dispute'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Metrics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-8">
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-white/70 text-xs font-bold">
                <span>{lang === 'vi' ? 'Tổng khiếu nại' : 'Total cases'}</span>
                <FileText className="w-4 h-4 text-white/80" />
              </div>
              <div className="text-2xl font-black text-white mt-1.5 font-mono">{totalCount}</div>
            </div>

            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-amber-300 text-xs font-bold">
                <span>{lang === 'vi' ? 'Chờ tiếp nhận' : 'Pending review'}</span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-300 mt-1.5 font-mono">{openCount}</div>
            </div>

            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-blue-300 text-xs font-bold">
                <span>{lang === 'vi' ? 'Đang thẩm định' : 'In arbitration'}</span>
                <Scale className="w-4 h-4 text-blue-300" />
              </div>
              <div className="text-2xl font-black text-blue-300 mt-1.5 font-mono">{inReviewCount}</div>
            </div>

            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-emerald-300 text-xs font-bold">
                <span>{lang === 'vi' ? 'Đã giải quyết' : 'Resolved / closed'}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-black text-emerald-300 mt-1.5 font-mono">{resolvedCount}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="w-full px-4 sm:px-6 lg:px-8 -mt-6 relative z-10 space-y-6">
        {isSeller && (
          <>
            <SellerOrderDisputes
              key={currentUser?.id}
              onOpenOrder={onNavigateToOrder}
              onOpenPost={onNavigateToPost}
              lang={lang}
              getReasonLabel={getReasonLabel}
              initialReportId={initialReportId}
              onCloseInitialReport={onCloseReport}
            />
            <SellerDisputeFees onOpenOrder={onNavigateToOrder} />
          </>
        )}

        {/* Section: Báo cáo do tài khoản gửi */}
        <div>
          {isSeller && (
            <div className="flex items-center gap-2.5 pb-2 mb-3">
              <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center text-[#c34c36] shadow-2xs">
                <Send className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {lang === 'vi' ? 'Báo cáo tôi đã gửi' : 'Reports submitted by me'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'vi'
                    ? 'Danh sách các yêu cầu khiếu nại hoặc báo cáo vi phạm do chính bạn gửi lên hệ thống'
                    : 'List of disputes or reports submitted by your account'}
                </p>
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-3 sm:p-4 mb-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Target Type Filter Tabs */}
              <div className="flex items-center gap-1.5 bg-[#faf8f5] p-1 rounded-xl border border-gray-200 overflow-x-auto">
                <button
                  onClick={() => setTargetFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${targetFilter === 'ALL'
                    ? 'bg-[#24263e] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#24263e]'
                    }`}
                >
                  {lang === 'vi' ? 'Tất cả đối tượng' : 'All Targets'}
                </button>
                <button
                  onClick={() => setTargetFilter('ORDER')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${targetFilter === 'ORDER'
                    ? 'bg-[#24263e] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#24263e]'
                    }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Đơn hàng Escrow' : 'Orders'}</span>
                </button>
                <button
                  onClick={() => setTargetFilter('LISTING')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${targetFilter === 'LISTING'
                    ? 'bg-[#24263e] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#24263e]'
                    }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Bài đăng bán' : 'Listings'}</span>
                </button>
              </div>

              {/* Status Filter & Search Input */}
              <div className="flex items-center gap-2.5 flex-1 max-w-xl">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      lang === 'vi'
                        ? 'Tìm theo mã khiếu nại, mã đơn, nội dung...'
                        : 'Search by case ID, order ID, description...'
                    }
                    className="w-full pl-9 pr-3 py-2 bg-[#faf8f5] border border-gray-200 rounded-xl text-xs text-[#24263e] focus:outline-none focus:border-[#c34c36] transition"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="px-3 py-2 bg-[#faf8f5] border border-gray-200 rounded-xl text-xs font-bold text-[#24263e] focus:outline-none focus:border-[#c34c36] cursor-pointer"
                >
                  <option value="ALL">{lang === 'vi' ? 'Mọi trạng thái' : 'All Statuses'}</option>
                  <option value="OPEN">{lang === 'vi' ? 'Chờ tiếp nhận' : 'Pending'}</option>
                  <option value="IN_REVIEW">{lang === 'vi' ? 'Đang thẩm định' : 'In Review'}</option>
                  <option value="CONFIRMED">{lang === 'vi' ? 'Đã xác nhận vi phạm' : 'Confirmed'}</option>
                  <option value="DISMISSED">{lang === 'vi' ? 'Đã bác bỏ' : 'Dismissed'}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Reports Content List */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white rounded-2xl p-5 border border-gray-200 animate-pulse space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-1/3 h-4 bg-slate-200 rounded" />
                    <div className="w-24 h-6 bg-slate-200 rounded-full" />
                  </div>
                  <div className="w-2/3 h-4 bg-slate-200 rounded" />
                  <div className="w-full h-12 bg-slate-100 rounded-xl" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-rose-800 space-y-2">
              <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
              <p className="text-sm font-bold">{error}</p>
              <button
                onClick={() => fetchReports(true)}
                className="px-4 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition cursor-pointer"
              >
                {lang === 'vi' ? 'Thử lại' : 'Retry'}
              </button>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-4 shadow-sm">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Scale className="w-8 h-8" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="text-base font-black text-[#24263e]">
                  {lang === 'vi' ? 'Chưa có khiếu nại nào' : 'No Disputes Found'}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {lang === 'vi'
                    ? 'Khi có sai khác về đơn hàng đã nhận hoặc phát hiện sản phẩm có dấu hiệu vi phạm, bạn có thể gửi yêu cầu để ban quản trị secondLife hỗ trợ bảo vệ quyền lợi.'
                    : 'When there are discrepancies with delivered orders or listings, you can file a dispute for SecondLife Arbitration.'}
                </p>
              </div>
              {!isSeller && (
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="px-4 py-2 bg-[#24263e] hover:bg-black text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  {lang === 'vi' ? 'Tạo khiếu nại đầu tiên' : 'File a dispute now'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {paginatedBuyerReports.map((report) => {
                const isOrder = Boolean(report.orderId);
                const hasResolvedDecision = report.status === 'CONFIRMED' || report.status === 'DISMISSED';

                return (
                  <div
                    key={report.id}
                    className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm hover:shadow-md transition-all space-y-4"
                  >
                    {/* Card Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-gray-100">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-xs ${isOrder ? 'bg-[#24263e]' : 'bg-[#c34c36]'
                            }`}
                        >
                          {isOrder ? <Package className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-[#24263e] font-mono">
                              Mã vụ việc: #{report.id.substring(0, 8)}...
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 uppercase">
                              {isOrder ? 'Đơn hàng' : 'Bài đăng'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>
                              {new Date(report.createdAt).toLocaleString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {getStatusBadge(report.status)}
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-8 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-xs font-black flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                            <span>{getReasonLabel(report.reasonCode)}</span>
                          </span>

                          {report.orderId && (
                            <button
                              onClick={() => onNavigateToOrder?.(report.orderId!)}
                              className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <span>Đơn hàng #{report.orderId.substring(0, 8)}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}

                          {report.postId && (
                            <button
                              onClick={() => onNavigateToPost?.(report.postId!)}
                              className="text-xs font-bold text-[#c34c36] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <span>Bài đăng #{report.postId.substring(0, 8)}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed font-normal bg-[#faf8f5] p-3 rounded-xl border border-gray-100">
                          "{report.description}"
                        </p>

                        {/* Evidence Photo / Video Thumbnails (initial + buyer supplements merged cleanly) */}
                        {(() => {
                          const allMediaUrls = [
                            ...(report.evidenceUrls || []),
                            ...(report.buyerSupplements || []).flatMap((s) => s.evidenceUrls || []),
                          ];
                          if (allMediaUrls.length === 0) return null;
                          return (
                            <div className="space-y-2 pt-1.5">
                              <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                                <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                                <span>{lang === 'vi' ? 'Bằng chứng đã cung cấp' : 'Uploaded evidence'}</span>
                                <span className="text-[10px] text-slate-400 font-normal">
                                  ({allMediaUrls.length} {lang === 'vi' ? 'tệp ảnh/video' : 'media files'})
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
                                {allMediaUrls.map((url, idx) => (
                                  <DisputeEvidenceMediaItem
                                    key={`${url}-${idx}`}
                                    url={url}
                                    idx={idx}
                                    onOpen={(view) => setPreview({ kind: view.kind, src: view.src, dispose: view.dispose || (() => { }) })}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Arbitration Resolution Column */}
                      <div className="md:col-span-4 bg-[#faf8f5] rounded-xl p-3.5 border border-gray-200 flex flex-col justify-between space-y-2">
                        <div className="space-y-2">
                          <div className="text-xs font-extrabold text-[#24263e] flex items-center gap-1.5">
                            <Scale className="w-3.5 h-3.5 text-[#c34c36]" />
                            <span>{lang === 'vi' ? 'Quyết định' : 'Arbitration Outcome'}</span>
                          </div>

                          {hasResolvedDecision ? (
                            <div className="space-y-1.5 text-xs">
                              <div className="text-[11px] text-slate-500">
                                {lang === 'vi' ? 'Bên có lỗi:' : 'Fault:'}
                                <strong className="block text-[#24263e] font-bold mt-0.5">
                                  {getResponsiblePartyLabel(report.responsibleParty)}
                                </strong>
                              </div>

                              {report.decisionReason && (
                                <div className="p-2 rounded-lg bg-white border border-gray-200 text-[11px] text-slate-700 italic">
                                  "{report.decisionReason}"
                                </div>
                              )}

                              {report.resolvedAt && (
                                <div className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  <span>
                                    {lang === 'vi' ? 'Ra quyết định: ' : 'Resolved: '}
                                    {formatDisputeDateTime(report.resolvedAt)}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : report.status === 'IN_REVIEW' ? (
                            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                              <div className="font-bold flex items-center gap-1">
                                <Scale className="w-3 h-3 text-blue-600" />
                                <span>Đang trong phiên phân xử</span>
                              </div>
                              <p className="text-[11px] text-blue-800 leading-tight">
                                Trọng tài viên SecondLife đang đối soát lời khai và video/ảnh bằng chứng của cả hai bên.
                              </p>
                            </div>
                          ) : (
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                              <div className="font-bold flex items-center gap-1">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>Đang chờ phân bổ</span>
                              </div>
                              <p className="text-[11px] text-amber-800 leading-tight">
                                Yêu cầu khiếu nại đã được ghi nhận vào hàng đợi xử lý của nhân viên SecondLife.
                              </p>
                            </div>
                          )}
                        </div>

                        <button
                          onClick={() => { setReturnShipment(null); setDetailResponses([]); setSelectedReport(report); setDetailId(report.id); }}
                          className="w-full py-1.5 px-3 bg-white hover:bg-slate-50 text-[#24263e] border border-slate-300 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span>{lang === 'vi' ? 'Xem toàn bộ tiến trình' : 'View Full Timeline'}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination for Buyer Disputes */}
          {totalBuyerPages > 1 && (
            <div className="mt-5 pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <div>
                Trang <strong className="text-slate-800">{safeBuyerPage}</strong> trên{' '}
                <strong className="text-slate-800">{totalBuyerPages}</strong>
                <span className="ml-1 text-slate-400">({filteredReports.length} khiếu nại)</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading || safeBuyerPage <= 1}
                  onClick={() => setBuyerPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs cursor-pointer font-bold transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Trang trước</span>
                </button>
                <button
                  type="button"
                  disabled={loading || safeBuyerPage >= totalBuyerPages}
                  onClick={() => setBuyerPage((p) => Math.min(totalBuyerPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs cursor-pointer font-bold transition"
                >
                  <span>Trang sau</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {previewError && <p role="alert" className="fixed bottom-5 right-5 z-[60] rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
        {previewError} <button className="ml-2 underline" onClick={() => setPreviewError(null)}>Đóng</button>
      </p>}

      {detailId && !selectedReport && (
        <div className="fixed inset-0 z-[9999] grid place-items-center bg-black/60 p-4">
          <div role="dialog" aria-label="Chi tiết khiếu nại" className="w-full max-w-sm rounded-xl bg-white p-5">
            <p role="status">{detailError ?? 'Đang tải chi tiết khiếu nại…'}</p>
            <button className="mt-3 rounded border px-3 py-1" onClick={closeDetail}>Đóng</button>
          </div>
        </div>
      )}

      {/* Detail Timeline Modal */}
      {typeof document !== 'undefined' && selectedReport && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-hidden animate-fadeIn"
          onClick={closeDetail}
        >
          <div
            className="relative bg-white rounded-2xl max-w-xl w-full h-[88vh] max-h-[88vh] shadow-2xl border border-gray-200 flex flex-col overflow-hidden text-[#24263e]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header - Khóa cứng ở đỉnh */}
            <div className="h-14 px-5 bg-[#24263e] text-white border-b border-white/10 flex items-center justify-between shrink-0 select-none z-20">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#cea981]" />
                <h3 className="text-sm font-black text-white">
                  {lang === 'vi' ? 'Tiến trình trọng tài khiếu nại' : 'Dispute Arbitration Timeline'}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-white/70 hover:text-white flex items-center justify-center font-bold transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 subtle-scrollbar">
              {/* Status Header */}
              <div className="flex items-center justify-between bg-[#faf8f5] p-3 rounded-xl border border-gray-200">
                <div>
                  <div className="text-[11px] text-slate-500 font-bold">Mã hồ sơ khiếu nại</div>
                  <div className="text-xs font-black font-mono text-[#24263e] mt-0.5">
                    #{selectedReport.id}
                  </div>
                </div>
                <div>{getStatusBadge(selectedReport.status)}</div>
              </div>

              {/* Step Timeline */}
              <div className="space-y-4 pt-2">
                <h4 className="text-xs font-black text-[#24263e] uppercase tracking-wider">
                  {lang === 'vi' ? 'Dòng thời gian xử lý' : 'Processing Timeline'}
                </h4>

                <div className="space-y-4 pl-2 border-l-2 border-[#c34c36]/40 ml-2">
                  {/* Step 1: Open */}
                  <div className="relative pl-5">
                    <div className="absolute -left-[15px] top-0.5 w-5 h-5 rounded-full bg-[#c34c36] text-white flex items-center justify-center text-[10px] font-bold shadow-xs">
                      1
                    </div>
                    <div className="text-xs font-black text-[#24263e]">
                      {lang === 'vi' ? 'Tiếp nhận khiếu nại & đóng băng Escrow' : 'Case Opened & Escrow Frozen'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {new Date(selectedReport.createdAt).toLocaleString('vi-VN')}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 bg-[#faf8f5] p-2.5 rounded-lg border border-gray-100">
                      Lý do: <strong>{getReasonLabel(selectedReport.reasonCode)}</strong>
                      <br />
                      Nội dung: "{selectedReport.description}"
                    </p>

                    {/* Bằng chứng đính kèm trong chi tiết */}
                    {selectedReport.evidenceUrls && selectedReport.evidenceUrls.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200/70">
                        <div className="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                          <span>{lang === 'vi' ? 'Bằng chứng đã cung cấp' : 'Uploaded evidence'}</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            ({selectedReport.evidenceUrls.length} {lang === 'vi' ? 'tệp' : 'files'})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {selectedReport.evidenceUrls.map((url, idx) => (
                            <DisputeEvidenceMediaItem
                              key={`detail-${url}-${idx}`}
                              url={url}
                              idx={idx}
                              onOpen={(view) => setPreview({ kind: view.kind, src: view.src, dispose: view.dispose || (() => { }) })}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Bằng chứng & nội dung bổ sung của người mua */}
                    {detailResponses.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/70 space-y-2">
                        <div className="text-[11px] font-bold text-blue-800 flex items-center gap-1.5">
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'vi'
                              ? `Bổ sung bằng chứng (${detailResponses.length})`
                              : `Supplemental Evidence (${detailResponses.length})`}
                          </span>
                        </div>
                        {detailResponses.map((resp, respIdx) => (
                          <div
                            key={resp.id || `resp-${respIdx}`}
                            className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/70 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                              <span className="font-bold text-blue-900">Lần bổ sung #{respIdx + 1}</span>
                              <span>{new Date(resp.createdAt).toLocaleString('vi-VN')}</span>
                            </div>
                            {resp.description && (
                              <p className="text-xs text-slate-700 whitespace-pre-wrap">"{resp.description}"</p>
                            )}
                            {resp.evidenceUrls && resp.evidenceUrls.length > 0 && (
                              <div className="flex items-center gap-2 flex-wrap">
                                {resp.evidenceUrls.map((url, idx) => (
                                  <DisputeEvidenceMediaItem
                                    key={`resp-ev-${resp.id}-${url}-${idx}`}
                                    url={url}
                                    idx={idx}
                                    onOpen={(view) => setPreview({ kind: view.kind, src: view.src, dispose: view.dispose || (() => { }) })}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Step 2: In Review */}
                  <div className="relative pl-5">
                    <div
                      className={`absolute -left-[15px] top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${selectedReport.status === 'IN_REVIEW' || selectedReport.status === 'CONFIRMED' || selectedReport.status === 'DISMISSED'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 text-slate-500'
                        }`}
                    >
                      2
                    </div>
                    <div className="text-xs font-black text-[#24263e]">
                      {lang === 'vi' ? 'Thẩm định chứng từ & đối soát bằng chứng' : 'Evidence Audit & Review'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {selectedReport.status === 'OPEN'
                        ? 'Đang chờ phân bổ nhân viên trọng tài'
                        : 'Trọng tài viên đang xem xét bằng chứng'}
                    </div>
                  </div>

                  {/* Step 3: Resolved */}
                  <div className="relative pl-5">
                    <div
                      className={`absolute -left-[15px] top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${selectedReport.status === 'CONFIRMED'
                        ? 'bg-emerald-600 text-white'
                        : selectedReport.status === 'DISMISSED'
                          ? 'bg-slate-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                        }`}
                    >
                      3
                    </div>
                    <div className="text-xs font-black text-[#24263e]">
                      {lang === 'vi' ? 'Quyết định cuối cùng' : 'Final Arbitration Decision'}
                    </div>
                    {selectedReport.resolvedAt ? (
                      <div className="mt-1.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                        <div className="font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{getResponsiblePartyLabel(selectedReport.responsibleParty)}</span>
                        </div>
                        {selectedReport.decisionReason && (
                          <p className="text-[11px] text-emerald-800">
                            "{selectedReport.decisionReason}"
                          </p>
                        )}
                        <div className="text-[10px] text-slate-500 pt-1">
                          {lang === 'vi' ? 'Thời gian ra quyết định: ' : 'Decision time: '}
                          {formatDisputeDateTime(selectedReport.resolvedAt)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 mt-0.5">Chưa có phán quyết cuối cùng</div>
                    )}
                  </div>
                </div>
              </div>

              {detailError && <p role="alert" className="text-xs text-rose-700">{detailError}</p>}
              {selectedReport.orderId && selectedReport.resolutionAction === 'RETURN_AND_REFUND' && (
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <h4 className="font-extrabold">Trả hàng và hoàn tiền</h4>
                  {selectedReport.refundedAt ? (
                    <div className="mt-2 space-y-1 text-emerald-800">
                      <p><strong>Đã hoàn vào ví SecondLife</strong>{selectedReport.refundAmount == null ? '' : ' · ' + formatVND(selectedReport.refundAmount)}</p>
                      <p>{new Date(selectedReport.refundedAt).toLocaleString('vi-VN')}</p>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1">
                      <p>{returnShipment?.status === 'DELIVERED' ? 'Hàng đã về người bán. Hệ thống đang xử lý hoàn tiền.'
                        : selectedReport.returnShipmentId ? 'Đang xử lý trả hàng' : 'Đã duyệt, đang chờ tạo vận đơn hoàn.'}</p>
                      {returnShipment && <>
                        <p>Mã vận đơn <strong>{returnShipment.orderCode ?? returnShipment.shipmentId}</strong></p>
                        <p>{returnStatusLabels[returnShipment.status] ?? 'Đang cập nhật trạng thái vận đơn'}</p>
                      </>}
                    </div>
                  )}
                </section>
              )}

              {selectedReport.orderId && selectedReport.status === 'OPEN' && (() => {
                const buyerSupplementCount = detailResponses.filter(
                  (item) => item.authorRole !== 'SELLER' && item.authorRole !== 'STAFF'
                ).length;
                const totalBuyerSubmissions = countTotalReportSubmissions(buyerSupplementCount, true);
                const reachedSupplementLimit = hasReachedReportResponseLimit(buyerSupplementCount, true);
                return (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={reachedSupplementLimit}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      onClick={() => setShowResponse(true)}
                    >
                      Bổ sung bằng chứng ({totalBuyerSubmissions}/{REPORT_RESPONSE_MAX_SUBMISSIONS})
                    </button>
                    {reachedSupplementLimit && (
                      <span className="text-[11px] font-medium text-amber-800">
                        Đã đạt giới hạn tối đa {REPORT_RESPONSE_MAX_SUBMISSIONS}/{REPORT_RESPONSE_MAX_SUBMISSIONS} lần (1 lần khiếu nại ban đầu + {REPORT_RESPONSE_MAX_SUBMISSIONS - 1} lần bổ sung).
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer - Khóa cứng ở đáy */}
            <div className="p-4 bg-slate-50 border-t border-gray-100 flex justify-end gap-2 shrink-0 select-none z-20">
              <button
                type="button"
                disabled={detailLoading}
                onClick={() => {
                  setDetailRefresh((value) => value + 1);
                  void fetchReports(true);
                }}
                className="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${detailLoading ? 'animate-spin' : ''}`} />
                <span>{detailLoading ? 'Đang tải...' : 'Làm mới'}</span>
              </button>
              <button
                onClick={closeDetail}
                className="px-4 py-2 bg-[#24263e] hover:bg-black text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                {lang === 'vi' ? 'Đóng' : 'Close'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showResponse && selectedReport?.orderId && (
        <SellerDisputeResponseModal isOpen reportId={selectedReport.id} orderId={selectedReport.orderId}
          participant="buyer" onClose={() => setShowResponse(false)}
          responseState={selectedReport.status === 'OPEN' ? 'available' : 'closed'}
          onSuccess={() => {
            setDetailRefresh((value) => value + 1);
            void fetchReports(true);
          }} />
      )}

      {typeof document !== 'undefined' && preview && createPortal(
        <div
          onClick={() => setPreview(null)}
          className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md cursor-pointer animate-fadeIn overflow-hidden"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] w-full bg-slate-950/80 rounded-2xl p-2 sm:p-3 border border-white/10 shadow-2xl flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header thanh xem trước */}
            <div className="w-full flex items-center justify-between pb-2 px-1 text-white border-b border-white/10 mb-2">
              <div className="flex items-center gap-2">
                {preview.kind === 'VIDEO' ? (
                  <Video className="w-4 h-4 text-rose-500" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-emerald-400" />
                )}
                <span className="text-xs font-bold">
                  {preview.kind === 'VIDEO' ? 'Xem video bằng chứng' : 'Xem ảnh bằng chứng'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer flex items-center gap-1 text-xs"
                title="Đóng (phím Esc)"
              >
                <X className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px]">Đóng</span>
              </button>
            </div>

            {/* Media Content */}
            <div className="w-full flex items-center justify-center overflow-hidden rounded-xl bg-black/40 min-h-[200px] max-h-[78vh]">
              {preview.kind === 'VIDEO' ? (
                <video
                  src={preview.src}
                  controls
                  autoPlay
                  playsInline
                  className="w-full max-h-[75vh] rounded-xl object-contain"
                />
              ) : (
                <img
                  src={preview.src}
                  alt="Ảnh bằng chứng"
                  className="w-full max-h-[75vh] rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Create New Report / Dispute Modal (Chỉ dành cho người mua) */}
      {!isSeller && (
        <UserReportModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={() => {
            fetchReports(true);
          }}
        />
      )}
    </div>
  );
};
