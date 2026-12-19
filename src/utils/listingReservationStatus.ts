import type { Language } from '../types';

export interface SellerOrderSnapshot {
  id?: string | null;
  postId?: string | null;
  status?: string | null;
  escrowStatus?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  orderReturn?: {
    refundedAt?: string | null;
    shipmentStatus?: string | null;
  } | null;
}

export interface SellerInspectionSnapshot {
  postId?: string | null;
  status?: string | null;
  customerStatus?: string | null;
  buyerPaidAt?: string | null;
  sellerPaidAt?: string | null;
  finalPaymentPaidAt?: string | null;
  linkedOrderId?: string | null;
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

const COMPLETED_INSPECTION_PURCHASE_STATUSES = new Set([
  'PURCHASED',
  'SHIPPING_TO_BUYER',
  'DELIVERING_TO_BUYER',
  'SHIPPED_TO_BUYER',
  'COMPLETED',
]);

const ACTIVE_SHIPPING_ORDER_STATUSES = new Set([
  'SHIPPING',
  'SHIPPED',
  'IN_DELIVERY',
]);

function resolveActiveOrderBadge(
  latestOrder: SellerOrderSnapshot | null | undefined,
  vi: boolean
): ResolvedListingBadge | null {
  if (!latestOrder) return null;
  const orderStatus = String(latestOrder.status || '').trim().toUpperCase();
  const escrowStatus = String(latestOrder.escrowStatus || '').trim().toUpperCase();
  if (INACTIVE_ORDER_STATUSES.has(orderStatus)) return null;
  if (orderStatus === 'COMPLETED' || escrowStatus === 'RELEASED') return null;

  if (orderStatus === 'DELIVERED') {
    return {
      label: vi ? 'Đã giao • Chờ xác nhận' : 'Delivered • Awaiting Confirmation',
      colorClass: 'bg-teal-600 text-white',
    };
  }
  if (ACTIVE_SHIPPING_ORDER_STATUSES.has(orderStatus)) {
    return {
      label: vi ? 'Đang giao hàng' : 'In Delivery',
      colorClass: 'bg-blue-600 text-white',
    };
  }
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
  return null;
}

function hasActiveDisputeReturnForListing(
  postId: string,
  orderId: string | null | undefined,
  disputes?: any[] | null
): boolean {
  if (!Array.isArray(disputes) || disputes.length === 0) return false;
  return disputes.some((d) => {
    if (!d) return false;
    const dPostId = String(d.postId || '').trim();
    const dOrderId = String(d.orderId || '').trim();
    const matches = (postId && dPostId === postId) || (orderId && dOrderId === orderId);
    if (!matches) return false;
    const isReturn = d.resolutionAction === 'RETURN_AND_REFUND' || Boolean(d.returnShipmentId) || Boolean(d.returnShipment);
    if (!isReturn) return false;
    const retShip = d.returnShipment;
    const isCompleted = Boolean(
      d.refundedAt ||
      retShip?.status === 'DELIVERED' ||
      retShip?.status === 'COMPLETED' ||
      retShip?.deliveredAt
    );
    return !isCompleted;
  });
}

/**
 * Overrides stale `RETURNING` status from older failed/cancelled Hub inspections
 * when the listing has a newer active/delivered/completed purchase order or passed inspection.
 */
export function resolveEffectiveSellerListingStatus(
  postId: string,
  currentStatus: string | undefined,
  currentBackendStatus: string | undefined,
  latestOrder?: SellerOrderSnapshot | null,
  latestInspection?: SellerInspectionSnapshot | null,
  disputes?: any[] | null
): { status: string; backendStatus?: string } | null {
  const normBackend = String(currentBackendStatus || '').trim().toUpperCase();
  if (normBackend !== 'RETURNING') return null;

  if (hasActiveDisputeReturnForListing(postId, latestOrder?.id, disputes)) {
    return null;
  }

  if (latestOrder) {
    const orderStatus = String(latestOrder.status || '').trim().toUpperCase();
    const escrowStatus = String(latestOrder.escrowStatus || '').trim().toUpperCase();
    const hasOpenReturn = Boolean(
      latestOrder.orderReturn &&
      !latestOrder.orderReturn.refundedAt &&
      latestOrder.orderReturn.shipmentStatus !== 'DELIVERED' &&
      latestOrder.orderReturn.shipmentStatus !== 'COMPLETED'
    );
    if (hasOpenReturn || orderStatus === 'RETURNED' || orderStatus === 'REFUNDED') {
      return null;
    }
    if (orderStatus === 'COMPLETED' || escrowStatus === 'RELEASED') {
      return { status: 'sold', backendStatus: 'SOLD' };
    }
    if (
      !INACTIVE_ORDER_STATUSES.has(orderStatus) &&
      (PAID_ORDER_STATUSES.has(orderStatus) || escrowStatus === 'HELD' || escrowStatus === 'FROZEN')
    ) {
      return { status: 'reserved', backendStatus: 'RESERVED' };
    }
    if (orderStatus === 'PENDING_PAYMENT' || escrowStatus === 'PENDING') {
      return { status: 'reserved', backendStatus: 'PAYMENT_PENDING' };
    }
  }

  if (latestInspection) {
    const inspStatus = String(latestInspection.status || '').trim().toUpperCase();
    if (
      !INACTIVE_INSPECTION_STATUSES.has(inspStatus) &&
      (COMPLETED_INSPECTION_PURCHASE_STATUSES.has(inspStatus) ||
        inspStatus === 'PASSED' ||
        inspStatus === 'INSPECTION_PASSED' ||
        Boolean(latestInspection.finalPaymentPaidAt) ||
        Boolean(latestInspection.linkedOrderId))
    ) {
      return { status: currentStatus || 'reserved', backendStatus: 'RESERVED' };
    }
  }

  return null;
}

export function isSellerListingOrderInProgress(
  backendStatus: string | null | undefined,
  latestOrder?: SellerOrderSnapshot | null
): boolean {
  const normalizedBackend = String(backendStatus || '').trim().toUpperCase();
  if (normalizedBackend !== 'SOLD') return false;
  return resolveActiveOrderBadge(latestOrder, true) !== null;
}

/**
 * Resolves the accurate seller-facing badge for listings in RESERVED, PAYMENT_PENDING, or SOLD state,
 * distinguishing pre-payment negotiation / inspection requests and in-progress escrow orders from completed sales.
 */
export function resolveSellerReservedListingBadge(
  backendStatus: string | null | undefined,
  lang: Language,
  latestOrder?: SellerOrderSnapshot | null,
  latestInspection?: SellerInspectionSnapshot | null
): ResolvedListingBadge {
  const vi = lang === 'vi';
  const normalizedBackend = String(backendStatus || '').trim().toUpperCase();

  if (normalizedBackend === 'SOLD') {
    const activeOrderBadge = resolveActiveOrderBadge(latestOrder, vi);
    if (activeOrderBadge) return activeOrderBadge;
    return {
      label: vi ? 'Đã bán' : 'Sold',
      colorClass: 'bg-slate-700 text-white',
    };
  }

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
      if (
        COMPLETED_INSPECTION_PURCHASE_STATUSES.has(rawStatus) ||
        Boolean(latestInspection.finalPaymentPaidAt) ||
        Boolean(latestInspection.linkedOrderId)
      ) {
        const activeOrderBadge = resolveActiveOrderBadge(latestOrder, vi);
        if (activeOrderBadge) return activeOrderBadge;
        return {
          label: vi ? 'Đã cọc ký quỹ' : 'Escrow Deposited',
          colorClass: 'bg-[#c34c36] text-white',
        };
      }
      if (rawStatus === 'PASSED' || rawStatus === 'INSPECTION_PASSED') {
        const activeOrderBadge = resolveActiveOrderBadge(latestOrder, vi);
        if (activeOrderBadge) return activeOrderBadge;
        return {
          label: vi ? 'Chờ người mua quyết định' : 'Awaiting Buyer Decision',
          colorClass: 'bg-amber-600 text-white',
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
  const activeOrderBadge = resolveActiveOrderBadge(latestOrder, vi);
  if (activeOrderBadge) return activeOrderBadge;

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
