export type LabelLang = 'vi' | 'en';

export function formatRoleLabel(role?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(role || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa xác định';
  const mapVi: Record<string, string> = {
    BUYER: 'Người mua',
    SELLER: 'Người bán',
    ADMIN: 'Quản trị viên',
    SUPER_ADMIN: 'Quản trị cấp cao',
    STAFF: 'Nhân viên',
    INSPECTOR: 'Kỹ thuật viên',
    INSPECTION_CENTER: 'Trung tâm kiểm định',
    CENTER_MANAGER: 'Quản lý trung tâm',
    USER: 'Người dùng',
    GUEST: 'Khách',
    SYSTEM: 'Hệ thống',
    UNKNOWN: 'Chưa xác định',
  };
  const mapEn: Record<string, string> = {
    BUYER: 'Buyer',
    SELLER: 'Seller',
    ADMIN: 'Administrator',
    SUPER_ADMIN: 'Super Admin',
    STAFF: 'Staff',
    INSPECTOR: 'Inspector',
    INSPECTION_CENTER: 'Inspection Center',
    CENTER_MANAGER: 'Center Manager',
    USER: 'User',
    GUEST: 'Guest',
    SYSTEM: 'System',
    UNKNOWN: 'Unknown',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatRolesLabel(roles?: string[] | null, lang: LabelLang = 'vi'): string {
  if (!roles || roles.length === 0) return formatRoleLabel('BUYER', lang);
  return roles.map((r) => formatRoleLabel(r, lang)).join(', ');
}

export function formatUserStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa xác định';
  const mapVi: Record<string, string> = {
    ACTIVE: 'Đang hoạt động',
    INACTIVE: 'Ngừng hoạt động',
    LOCKED: 'Đã khóa',
    BANNED: 'Đã khóa vĩnh viễn',
    SUSPENDED: 'Tạm khóa',
    PENDING: 'Chờ xác thực',
    PENDING_VERIFICATION: 'Chờ xác thực',
    VERIFIED: 'Đã xác thực',
    UNVERIFIED: 'Chưa xác thực',
    DELETED: 'Đã xóa',
  };
  const mapEn: Record<string, string> = {
    ACTIVE: 'Active',
    INACTIVE: 'Inactive',
    LOCKED: 'Locked',
    BANNED: 'Banned',
    SUSPENDED: 'Suspended',
    PENDING: 'Pending',
    PENDING_VERIFICATION: 'Pending Verification',
    VERIFIED: 'Verified',
    UNVERIFIED: 'Unverified',
    DELETED: 'Deleted',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatOrderStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    PENDING: 'Chờ xử lý',
    PENDING_PAYMENT: 'Chờ thanh toán',
    AWAITING_PAYMENT: 'Chờ thanh toán',
    PAID: 'Đã thanh toán',
    CONFIRMED: 'Đã xác nhận',
    PROCESSING: 'Đang xử lý',
    SHIPPING: 'Đang giao hàng',
    SHIPPED: 'Đang giao hàng',
    IN_TRANSIT: 'Đang vận chuyển',
    DELIVERED: 'Đã giao hàng',
    COMPLETED: 'Hoàn tất',
    CANCELLED: 'Đã hủy',
    CANCELED: 'Đã hủy',
    REFUNDED: 'Đã hoàn tiền',
    DISPUTED: 'Đang tranh chấp',
    RETURNING: 'Đang hoàn hàng',
    RETURNED: 'Đã hoàn hàng',
    EXPIRED: 'Hết hạn',
    FAILED: 'Thất bại',
    REJECTED: 'Bị từ chối',
  };
  const mapEn: Record<string, string> = {
    PENDING: 'Pending',
    PENDING_PAYMENT: 'Pending Payment',
    AWAITING_PAYMENT: 'Awaiting Payment',
    PAID: 'Paid',
    CONFIRMED: 'Confirmed',
    PROCESSING: 'Processing',
    SHIPPING: 'Shipping',
    SHIPPED: 'Shipped',
    IN_TRANSIT: 'In Transit',
    DELIVERED: 'Delivered',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
    CANCELED: 'Cancelled',
    REFUNDED: 'Refunded',
    DISPUTED: 'Disputed',
    RETURNING: 'Returning',
    RETURNED: 'Returned',
    EXPIRED: 'Expired',
    FAILED: 'Failed',
    REJECTED: 'Rejected',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatEscrowStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    PENDING: 'Chờ ký quỹ',
    HOLDING: 'Đang giữ ký quỹ',
    HELD: 'Đang giữ ký quỹ',
    FUNDED: 'Đã nạp ký quỹ',
    RELEASED: 'Đã giải ngân',
    REFUNDED: 'Đã hoàn tiền',
    PARTIALLY_REFUNDED: 'Hoàn tiền một phần',
    DISPUTED: 'Tạm giữ tranh chấp',
    FROZEN: 'Đang tạm giữ',
    CANCELLED: 'Đã hủy ký quỹ',
    COMPLETED: 'Hoàn tất',
    NONE: 'Không ký quỹ',
  };
  const mapEn: Record<string, string> = {
    PENDING: 'Pending Escrow',
    HOLDING: 'Holding',
    HELD: 'Held',
    FUNDED: 'Funded',
    RELEASED: 'Released',
    REFUNDED: 'Refunded',
    PARTIALLY_REFUNDED: 'Partially Refunded',
    DISPUTED: 'Disputed',
    FROZEN: 'Frozen',
    CANCELLED: 'Cancelled',
    COMPLETED: 'Completed',
    NONE: 'None',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatPaymentMethodLabel(method?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(method || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    SEPAY: 'Chuyển khoản ngân hàng (VietQR / SePay)',
    VIETQR: 'Chuyển khoản VietQR',
    BANK_TRANSFER: 'Chuyển khoản ngân hàng',
    WALLET: 'Ví SecondLife',
    ESCROW: 'Ký quỹ SecondLife',
    ESCROW_WALLET: 'Ký quỹ qua Ví SecondLife',
    VNPAY: 'VNPay',
    MOMO: 'Ví MoMo',
    CASH: 'Tiền mặt',
    COD: 'Thanh toán khi nhận hàng',
  };
  const mapEn: Record<string, string> = {
    SEPAY: 'Bank Transfer (VietQR / SePay)',
    VIETQR: 'VietQR Bank Transfer',
    BANK_TRANSFER: 'Bank Transfer',
    WALLET: 'SecondLife Wallet',
    ESCROW: 'SecondLife Escrow',
    ESCROW_WALLET: 'SecondLife Escrow Wallet',
    VNPAY: 'VNPay',
    MOMO: 'MoMo Wallet',
    CASH: 'Cash',
    COD: 'Cash on Delivery',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatShipmentStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return '—';
  const mapVi: Record<string, string> = {
    PENDING: 'Chờ tạo vận đơn',
    CREATED: 'Đã tạo vận đơn',
    ASSIGNING_DRIVER: 'Đang tìm tài xế',
    ON_GOING: 'Tài xế đang đến lấy',
    PICKED_UP: 'Đã lấy hàng',
    IN_TRANSIT: 'Đang vận chuyển',
    DELIVERED: 'Đã giao hàng',
    COMPLETED: 'Hoàn tất giao hàng',
    CANCELLED: 'Đã hủy vận đơn',
    CANCELED: 'Đã hủy vận đơn',
    REJECTED: 'Bị từ chối',
    EXPIRED: 'Hết hạn',
    FAILED: 'Giao thất bại',
    RETURNED: 'Đã hoàn hàng',
  };
  const mapEn: Record<string, string> = {
    PENDING: 'Pending',
    CREATED: 'Created',
    ASSIGNING_DRIVER: 'Assigning Driver',
    ON_GOING: 'Driver En Route',
    PICKED_UP: 'Picked Up',
    IN_TRANSIT: 'In Transit',
    DELIVERED: 'Delivered',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
    CANCELED: 'Cancelled',
    REJECTED: 'Rejected',
    EXPIRED: 'Expired',
    FAILED: 'Failed',
    RETURNED: 'Returned',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatListingStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    ACTIVE: 'Đang hiển thị',
    PUBLISHED: 'Đang hiển thị',
    APPROVED: 'Đã duyệt',
    PENDING: 'Chờ duyệt',
    PENDING_REVIEW: 'Chờ nhân viên duyệt',
    INACTIVE: 'Tạm ngừng bán',
    PENDING_INSPECTION: 'Chờ kiểm định',
    DRAFT: 'Bản nháp',
    RESERVED: 'Đã đặt cọc',
    SOLD: 'Đã bán',
    HIDDEN: 'Đã ẩn',
    REJECTED: 'Bị từ chối',
    EXPIRED: 'Hết hạn',
    DELETED: 'Đã xóa',
    ARCHIVED: 'Đã lưu trữ',
    LOCKED: 'Đã khóa',
    SUSPENDED: 'Tạm ngưng',
  };
  const mapEn: Record<string, string> = {
    ACTIVE: 'Active',
    PUBLISHED: 'Published',
    APPROVED: 'Approved',
    PENDING: 'Pending',
    PENDING_REVIEW: 'Pending Review',
    INACTIVE: 'Paused',
    PENDING_INSPECTION: 'Pending Inspection',
    DRAFT: 'Draft',
    RESERVED: 'Reserved',
    SOLD: 'Sold',
    HIDDEN: 'Hidden',
    REJECTED: 'Rejected',
    EXPIRED: 'Expired',
    DELETED: 'Deleted',
    ARCHIVED: 'Archived',
    LOCKED: 'Locked',
    SUSPENDED: 'Suspended',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatInspectionStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    PENDING: 'Chờ xử lý',
    PENDING_SELLER_ACCEPTANCE: 'Chờ người bán duyệt',
    PENDING_BUYER_ACCEPTANCE: 'Chờ người mua duyệt',
    PENDING_PAYMENT: 'Chờ thanh toán phí KĐ',
    AWAITING_PAYMENT: 'Chờ thanh toán phí KĐ',
    PAID: 'Đã thanh toán phí KĐ',
    SCHEDULED: 'Đã lên lịch hẹn',
    APPOINTMENT_REQUESTED: 'Đã đề xuất lịch hẹn',
    APPOINTMENT_CONFIRMED: 'Đã chốt lịch hẹn',
    ASSIGNED: 'Đã phân công KTV',
    DISPATCHED: 'KTV đang di chuyển',
    IN_TRANSIT: 'Đang gửi đến trung tâm',
    SHIPPED_TO_CENTER: 'Đang gửi đến trung tâm',
    ARRIVED_AT_CENTER: 'Đã đến trung tâm KĐ',
    IN_PROGRESS: 'Đang kiểm định',
    INSPECTING: 'Đang kiểm định',
    COMPLETED: 'Hoàn tất kiểm định',
    PASSED: 'Đạt chuẩn kiểm định',
    FAILED: 'Không đạt kiểm định',
    BUYER_ACCEPTED: 'Người mua đồng ý mua',
    BUYER_REJECTED: 'Người mua từ chối mua',
    CANCELLED: 'Đã hủy',
    REJECTED: 'Đã từ chối',
    EXPIRED: 'Hết hạn',
    APPEALED: 'Đang khiếu nại KĐ',
  };
  const mapEn: Record<string, string> = {
    PENDING: 'Pending',
    PENDING_SELLER_ACCEPTANCE: 'Pending Seller',
    PENDING_BUYER_ACCEPTANCE: 'Pending Buyer',
    PENDING_PAYMENT: 'Pending Payment',
    AWAITING_PAYMENT: 'Awaiting Payment',
    PAID: 'Paid',
    SCHEDULED: 'Scheduled',
    APPOINTMENT_REQUESTED: 'Appointment Requested',
    APPOINTMENT_CONFIRMED: 'Appointment Confirmed',
    ASSIGNED: 'Assigned',
    DISPATCHED: 'Dispatched',
    IN_TRANSIT: 'In Transit',
    SHIPPED_TO_CENTER: 'Shipped to Center',
    ARRIVED_AT_CENTER: 'Arrived at Center',
    IN_PROGRESS: 'In Progress',
    INSPECTING: 'Inspecting',
    COMPLETED: 'Completed',
    PASSED: 'Passed',
    FAILED: 'Failed',
    BUYER_ACCEPTED: 'Buyer Accepted',
    BUYER_REJECTED: 'Buyer Rejected',
    CANCELLED: 'Cancelled',
    REJECTED: 'Rejected',
    EXPIRED: 'Expired',
    APPEALED: 'Appealed',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatChecklistStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'N/A' : 'Không áp dụng';
  const mapVi: Record<string, string> = {
    PASS: 'Đạt',
    PASSED: 'Đạt',
    OK: 'Đạt',
    FAIL: 'Không đạt',
    FAILED: 'Không đạt',
    MINOR_DEFECT: 'Lỗi nhẹ',
    MAJOR_DEFECT: 'Lỗi nặng',
    NA: 'Không áp dụng',
    N_A: 'Không áp dụng',
    NOT_APPLICABLE: 'Không áp dụng',
    SKIPPED: 'Bỏ qua',
    PENDING: 'Chờ kiểm tra',
  };
  const mapEn: Record<string, string> = {
    PASS: 'Pass',
    PASSED: 'Passed',
    OK: 'OK',
    FAIL: 'Fail',
    FAILED: 'Failed',
    MINOR_DEFECT: 'Minor Defect',
    MAJOR_DEFECT: 'Major Defect',
    NA: 'N/A',
    N_A: 'N/A',
    NOT_APPLICABLE: 'N/A',
    SKIPPED: 'Skipped',
    PENDING: 'Pending',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatWalletTxTypeLabel(type?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(type || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Transaction' : 'Giao dịch';
  const mapVi: Record<string, string> = {
    DEPOSIT: 'Nạp tiền',
    TOPUP: 'Nạp tiền',
    TOP_UP: 'Nạp tiền',
    WITHDRAW: 'Rút tiền',
    WITHDRAWAL: 'Rút tiền',
    PAYMENT: 'Thanh toán',
    ESCROW_HOLD: 'Giữ tiền ký quỹ',
    ESCROW_RELEASE: 'Giải ngân ký quỹ',
    ESCROW_REFUND: 'Hoàn tiền ký quỹ',
    REFUND: 'Hoàn tiền',
    COMMISSION: 'Phí hoa hồng sàn',
    PLATFORM_FEE: 'Phí nền tảng',
    INSPECTION_FEE: 'Phí kiểm định',
    INSPECTION_HOLD: 'Giữ phí kiểm định',
    INSPECTION_PAYOUT: 'Chi trả phí kiểm định',
    HUB_PAYOUT: 'Thanh toán trung tâm KĐ',
    SELLER_PAYOUT: 'Giải ngân cho người bán',
    SHIPPING_FEE: 'Phí vận chuyển',
    PENALTY: 'Phí phạt',
    CREDIT_PURCHASE: 'Mua gói Credit',
    ADJUSTMENT: 'Điều chỉnh số dư',
    POSTED: 'Đã ghi nhận',
    REVERSED: 'Đã đảo bút toán',
  };
  const mapEn: Record<string, string> = {
    DEPOSIT: 'Deposit',
    TOPUP: 'Top-up',
    TOP_UP: 'Top-up',
    WITHDRAW: 'Withdraw',
    WITHDRAWAL: 'Withdrawal',
    PAYMENT: 'Payment',
    ESCROW_HOLD: 'Escrow Hold',
    ESCROW_RELEASE: 'Escrow Release',
    ESCROW_REFUND: 'Escrow Refund',
    REFUND: 'Refund',
    COMMISSION: 'Commission Fee',
    PLATFORM_FEE: 'Platform Fee',
    INSPECTION_FEE: 'Inspection Fee',
    INSPECTION_HOLD: 'Inspection Hold',
    INSPECTION_PAYOUT: 'Inspection Payout',
    HUB_PAYOUT: 'Center Payout',
    SELLER_PAYOUT: 'Seller Payout',
    SHIPPING_FEE: 'Shipping Fee',
    PENALTY: 'Penalty',
    CREDIT_PURCHASE: 'Credit Package',
    ADJUSTMENT: 'Balance Adjustment',
    POSTED: 'Posted',
    REVERSED: 'Reversed',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatReportStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Unknown' : 'Chưa rõ';
  const mapVi: Record<string, string> = {
    OPEN: 'Đang mở',
    PENDING: 'Chờ xử lý',
    IN_REVIEW: 'Đang thẩm định',
    UNDER_REVIEW: 'Đang thẩm định',
    PROCESSING: 'Đang xử lý',
    CONFIRMED: 'Đã xác nhận',
    RESOLVED: 'Đã giải quyết',
    CLOSED: 'Đã đóng',
    DISMISSED: 'Đã bác bỏ',
    REJECTED: 'Đã từ chối',
    ESCALATED: 'Chuyển cấp cao',
    CANCELLED: 'Đã hủy',
  };
  const mapEn: Record<string, string> = {
    OPEN: 'Open',
    PENDING: 'Pending',
    IN_REVIEW: 'In Review',
    UNDER_REVIEW: 'Under Review',
    PROCESSING: 'Processing',
    CONFIRMED: 'Confirmed',
    RESOLVED: 'Resolved',
    CLOSED: 'Closed',
    DISMISSED: 'Dismissed',
    REJECTED: 'Rejected',
    ESCALATED: 'Escalated',
    CANCELLED: 'Cancelled',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || code;
}

export function formatTierStatusLabel(status?: string | null, lang: LabelLang = 'vi'): string {
  const code = String(status || '').trim().toUpperCase();
  if (!code) return lang === 'en' ? 'Active' : 'Đang áp dụng';
  const mapVi: Record<string, string> = {
    ACTIVE: 'Đang áp dụng',
    APPROVED: 'Đã duyệt',
    PENDING: 'Chờ duyệt',
    REJECTED: 'Bị từ chối',
    INACTIVE: 'Ngừng áp dụng',
    DRAFT: 'Bản nháp',
    ARCHIVED: 'Đã lưu trữ',
  };
  const mapEn: Record<string, string> = {
    ACTIVE: 'Active',
    APPROVED: 'Approved',
    PENDING: 'Pending',
    REJECTED: 'Rejected',
    INACTIVE: 'Inactive',
    DRAFT: 'Draft',
    ARCHIVED: 'Archived',
  };
  return (lang === 'en' ? mapEn[code] : mapVi[code]) || status || '';
}
