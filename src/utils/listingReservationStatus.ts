import type { Language } from '../types';

export interface SellerOrderSnapshot {
  postId?: string | null;
  status?: string | null;
  escrowStatus?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SellerInspectionSnapshot {
  postId?: string | null;
  status?: string | null;
  customerStatus?: string | null;
  buyerPaidAt?: string | null;
  sellerPaidAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ResolvedListingBadge {
  label: string;
  colorClass: string;
}

const INACTIVE_ORDER_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'FAILED',
  'EXPIRED',
  'REFUNDED',
]);

const INACTIVE_INSPECTION_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'REJECTED',
  'EXPIRED',
  'FAILED',
  'PAYMENT_EXPIRED',
  'BUYER_REJECTED',
]);

const PAID_ORDER_STATUSES = new Set([
  'PROCESSING',
  'READY_TO_PICK',
  'ASSIGNED',
  'PICKED',
  'SHIPPING',
  'SHIPPED',
  'IN_DELIVERY',
  'DELIVERED',
  'COMPLETED',
  'DISPUTED',
]);

const PRE_PAYMENT_INSPECTION_STATUSES = new Set([
  'PENDING',
  'PENDING_SELLER_AGREE',
  'WAITING_SELLER_APPROVAL',
  'WAITING_BUYER_APPROVAL',
  'WAITING_FEE_PAYMENT',
]);

/**
 * Resolves the accurate seller-facing badge for listings in RESERVED or PAYMENT_PENDING state,
 * distinguishing pre-payment negotiation / inspection requests from actual escrow deposits.
 */
export function resolveSellerReservedListingBadge(
  backendStatus: string | null | undefined,
  lang: Language,
  latestOrder?: SellerOrderSnapshot | null,
  latestInspection?: SellerInspectionSnapshot | null
): ResolvedListingBadge {
  const vi = lang === 'vi';
  const normalizedBackend = String(backendStatus || '').trim().toUpperCase();

  // 1. Check active post-listing inspection request before assuming escrow deposit
  if (latestInspection) {
    const rawStatus = String(latestInspection.status || '').trim().toUpperCase();
    const customerStatus = String(latestInspection.customerStatus || rawStatus).trim().toUpperCase();
    if (!INACTIVE_INSPECTION_STATUSES.has(rawStatus) && !INACTIVE_INSPECTION_STATUSES.has(customerStatus)) {
      if (
        customerStatus === 'WAITING_SELLER_APPROVAL' ||
        rawStatus === 'PENDING_SELLER_AGREE' ||
        rawStatus === 'PENDING'
      ) {
        return {
          label: vi ? 'Chờ xác nhận kiểm định' : 'Awaiting Inspection Approval',
          colorClass: 'bg-amber-500 text-white',
        };
      }
      if (customerStatus === 'WAITING_BUYER_APPROVAL' || rawStatus === 'WAITING_BUYER_APPROVAL') {
        return {
          label: vi ? 'Đang thương lượng phí KĐ' : 'Negotiating Inspection Fee',
          colorClass: 'bg-purple-600 text-white',
        };
      }
      if (customerStatus === 'WAITING_FEE_PAYMENT' || rawStatus === 'WAITING_FEE_PAYMENT') {
        return {
          label: vi ? 'Chờ thanh toán phí KĐ' : 'Awaiting Inspection Fee Payment',
          colorClass: 'bg-amber-600 text-white',
        };
      }
      if (rawStatus === 'PURCHASED' || rawStatus === 'SHIPPING_TO_BUYER') {
        return {
          label: vi ? 'Đã cọc ký quỹ' : 'Escrow Deposited',
          colorClass: 'bg-[#c34c36] text-white',
        };
      }
      if (!PRE_PAYMENT_INSPECTION_STATUSES.has(rawStatus)) {
        return {
          label: vi ? 'Đang kiểm định' : 'Under Inspection',
          colorClass: 'bg-indigo-600 text-white',
        };
      }
    }
  }

  // 2. Check active purchase order escrow state
  if (latestOrder) {
    const orderStatus = String(latestOrder.status || '').trim().toUpperCase();
    const escrowStatus = String(latestOrder.escrowStatus || '').trim().toUpperCase();
    if (!INACTIVE_ORDER_STATUSES.has(orderStatus)) {
      if (
        escrowStatus === 'HELD' ||
        escrowStatus === 'FROZEN' ||
        PAID_ORDER_STATUSES.has(orderStatus)
      ) {
        return {
          label: vi ? 'Đã cọc ký quỹ' : 'Escrow Deposited',
          colorClass: 'bg-[#c34c36] text-white',
        };
      }
      if (orderStatus === 'PENDING_PAYMENT' || escrowStatus === 'PENDING') {
        return {
          label: vi ? 'Chờ thanh toán' : 'Awaiting Payment',
          colorClass: 'bg-amber-600 text-white',
        };
      }
    }
  }

  // 3. Payment pending checkout (VietQR not yet transferred)
  if (normalizedBackend === 'PAYMENT_PENDING') {
    return {
      label: vi ? 'Chờ thanh toán' : 'Awaiting Payment',
      colorClass: 'bg-amber-600 text-white',
    };
  }

  // 4. Negotiation accepted / reserved without any paid order or inspection deposit yet
  return {
    label: vi ? 'Đang thương lượng / Giữ chỗ' : 'Negotiating / Reserved',
    colorClass: 'bg-amber-600 text-white',
  };
}
