import type { Listing } from '../types';
import type { ChatRoomDto, SystemOfferPayload } from '../services/chatService';
import { isPostRequiringInspection } from './listingInspection';
import { isNegotiationExpired, isValidUUID } from './negotiationHelper';

export type ChatProductListing = Omit<Listing, 'priceVnd'> & {
  priceVnd: number | null;
};

export const CHAT_PRODUCT_PLACEHOLDER = '/product-placeholder.svg';

export function normalizeChatPostStatus(status?: string | null): string {
  return status?.trim().toUpperCase() || 'UNKNOWN';
}

export function resolveChatPostStatus(roomStatus?: string | null, detailStatus?: string | null): string {
  const status = normalizeChatPostStatus(roomStatus);
  const detail = normalizeChatPostStatus(detailStatus);
  if (detail === 'INACTIVE' || (status === 'INACTIVE' && detail === 'ACTIVE')) return detail;
  // Post detail also reports Hub returns that are tracked separately from the room's post status.
  if ((status === 'ACTIVE' || status === 'RESERVED') && detail === 'RETURNING') {
    return 'RETURNING';
  }
  return status;
}

export function getChatPostStatusBadge(status?: string | null, lang: 'vi' | 'en' = 'vi'): {
  label: string;
  className: string;
  isClosed: boolean;
} | null {
  const norm = normalizeChatPostStatus(status);
  switch (norm) {
    case 'INACTIVE':
      return {
        label: lang === 'vi' ? 'Sản phẩm đang tạm ngừng bán' : 'This listing is paused',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
        isClosed: true,
      };
    case 'SOLD':
      return {
        label: lang === 'vi' ? 'Đã bán' : 'Sold',
        className: 'bg-slate-100 text-slate-700 border-slate-300',
        isClosed: true,
      };
    case 'PAYMENT_PENDING':
      return {
        label: lang === 'vi' ? 'Chờ thanh toán' : 'Payment pending',
        className: 'bg-amber-50 text-amber-800 border-amber-300',
        isClosed: true,
      };
    case 'RETURNING':
      return {
        label: lang === 'vi' ? 'Đang hoàn hàng về người bán' : 'Returning to seller',
        className: 'bg-amber-50 text-amber-800 border-amber-300',
        isClosed: true,
      };
    case 'RESERVED':
      return {
        label: lang === 'vi' ? 'Đã giữ chỗ' : 'Reserved',
        className: 'bg-purple-50 text-purple-800 border-purple-200',
        isClosed: true,
      };
    case 'REJECTED':
      return {
        label: lang === 'vi' ? 'Bị từ chối' : 'Rejected',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
        isClosed: true,
      };
    case 'DRAFT':
      return {
        label: lang === 'vi' ? 'Bản nháp' : 'Draft',
        className: 'bg-slate-50 text-slate-500 border-slate-200',
        isClosed: true,
      };
    case 'PENDING':
    case 'PENDING_INSPECTION':
      return {
        label: lang === 'vi' ? 'Đang duyệt' : 'Pending',
        className: 'bg-amber-50 text-amber-600 border-amber-200',
        isClosed: true,
      };
    case 'ACTIVE':
      return {
        label: lang === 'vi' ? 'Đang mở bán' : 'Active',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        isClosed: false,
      };
    default:
      return null;
  }
}

// Marketplace data only supplements fields that the chat API does not provide.
// In particular, a missing chat price/status must not revive stale listing data.
export function buildChatProductListing(room: ChatRoomDto, existing?: Listing): ChatProductListing {
  const price = room.postPrice != null && Number.isFinite(room.postPrice) && room.postPrice >= 0
    ? room.postPrice
    : null;
  const status = normalizeChatPostStatus(room.postStatus);
  const image = room.postImageUrl?.trim() || CHAT_PRODUCT_PLACEHOLDER;
  const listingStatus: Listing['status'] = status === 'ACTIVE' ? 'active'
    : status === 'INACTIVE' ? 'inactive'
    : status === 'RESERVED' ? 'reserved'
    : status === 'SOLD' ? 'sold'
    : status === 'PAYMENT_PENDING' ? 'reserved'
    : status === 'DRAFT' ? 'draft'
    : status === 'REJECTED' ? 'rejected'
    : status === 'PENDING_INSPECTION' ? 'pending_inspection'
    : 'pending';

  return {
    ...existing,
    id: room.postId,
    title: room.postTitle?.trim() || 'Sản phẩm trao đổi',
    priceVnd: price,
    backendStatus: status,
    status: listingStatus,
    sellerId: room.sellerId,
    sellerName: room.sellerName || existing?.sellerName || 'Người bán',
    sellerAvatar: room.sellerAvatar || existing?.sellerAvatar,
    category: existing?.category || '',
    brand: existing?.brand || '',
    model: existing?.model || '',
    purchaseYear: existing?.purchaseYear || 0,
    conditionGrade: existing?.conditionGrade || 'Good',
    declaredConditionText: existing?.declaredConditionText || '',
    description: existing?.description || '',
    location: existing?.location || '',
    sellerRating: existing?.sellerRating ?? 0,
    sellerCompletedOrders: existing?.sellerCompletedOrders ?? 0,
    sellerVerified: existing?.sellerVerified ?? false,
    photos: {
      front: image,
      back: existing?.photos?.back || '',
      screenOrDetails: existing?.photos?.screenOrDetails || '',
      accessoriesOrBox: existing?.photos?.accessoriesOrBox || '',
      serialOrReceipt: existing?.photos?.serialOrReceipt || '',
    },
    photoGallery: room.postImageUrl ? [image] : [],
    createdAt: existing?.createdAt || room.updatedAt || '',
    isInspectionGuaranteed: existing?.isInspectionGuaranteed ?? false,
    requiresInspection: existing?.requiresInspection ?? isPostRequiringInspection({ price }),
  };
}

export function getChatProductActions(
  status: string | null | undefined,
  price: number | null,
  acceptedNegotiationId?: string,
) {
  const normalizedStatus = normalizeChatPostStatus(status);
  const hasPrice = price != null && Number.isFinite(price) && price > 0;
  return {
    canNegotiate: hasPrice && normalizedStatus === 'ACTIVE',
    canBuy: hasPrice && (
      normalizedStatus === 'ACTIVE' ||
      (normalizedStatus === 'RESERVED' && Boolean(acceptedNegotiationId))
    ),
  };
}

export function canBuyChatOffer(postStatus: string | null | undefined, offer: Omit<SystemOfferPayload, 'type'>): boolean {
  return offer.status === 'ACCEPTED' && isValidUUID(offer.negotiationId) && !isNegotiationExpired(offer)
    && getChatProductActions(postStatus, offer.price, offer.negotiationId).canBuy;
}

export function resolveCancelledOfferCopy(
  postStatus: string | null | undefined,
  lang: 'vi' | 'en' = 'vi',
  isProposerMe?: boolean
): { title: string; description: string } {
  const norm = normalizeChatPostStatus(postStatus);
  if (norm === 'SOLD') {
    return {
      title: lang === 'vi' ? 'Thỏa thuận giá đã tự động đóng' : 'Price offer closed automatically',
      description: lang === 'vi'
        ? 'Sản phẩm đã được người mua khác thanh toán trước nên thỏa thuận này đã tự động đóng.'
        : 'This offer was closed automatically because another buyer completed payment first.',
    };
  }
  if (norm === 'RESERVED') {
    return {
      title: lang === 'vi' ? 'Thỏa thuận giá đã tự động đóng' : 'Price offer closed automatically',
      description: lang === 'vi'
        ? 'Sản phẩm đã được người mua khác đóng phí kiểm định giữ chỗ nên thỏa thuận này đã tự động đóng.'
        : 'This offer was closed automatically because another buyer funded inspection escrow first.',
    };
  }
  const description = isProposerMe === undefined
    ? (lang === 'vi' ? 'Yêu cầu trả giá đã được hủy.' : 'The price offer was cancelled.')
    : isProposerMe
      ? (lang === 'vi' ? 'Bạn đã hủy yêu cầu thương lượng giá này.' : 'You cancelled this offer.')
      : (lang === 'vi' ? 'Đối phương đã hủy yêu cầu thương lượng giá này.' : 'The other party cancelled this offer.');
  return {
    title: lang === 'vi' ? 'Đề xuất giá đã được hủy' : 'Offer cancelled',
    description,
  };
}

/**
 * Determines whether existing negotiation records block creating a new offer in the room.
 * Active (non-expired) ACCEPTED offers always block, whereas historical COMPLETED offers
 * only block while the post itself is no longer ACTIVE (e.g. SOLD/RESERVED).
 */
export function hasBlockingNegotiationForNewOffer(
  postStatus: string | null | undefined,
  negotiations: Array<{ status?: string | null; expiredAt?: string | null; expiresAt?: string | null }>
): boolean {
  const normStatus = normalizeChatPostStatus(postStatus);
  return negotiations.some((n) => {
    const offerStatus = String(n?.status || '').trim().toUpperCase();
    if (offerStatus === 'ACCEPTED') {
      return !isNegotiationExpired(n);
    }
    if (offerStatus === 'COMPLETED') {
      return normStatus !== 'ACTIVE';
    }
    return false;
  });
}

export interface ChatTradeActionGuards {
  isListingClosed: boolean;
  canOfferNewPrice: boolean;
  canProposeInspectionNow: boolean;
  inspectionBlockedByPendingOffer: boolean;
  offerBlockedByOpenInspection: boolean;
}

/**
 * Cross-lock rules between price negotiation and inspection proposals:
 * - Only postStatus !== 'ACTIVE' closes existing PENDING offer card actions (Cancel/Accept/Reject).
 * - Creating a NEW price offer is blocked while an inspection order is open or returning.
 * - Requesting inspection is blocked while a PENDING negotiation is awaiting response,
 *   but allowed once the price is ACCEPTED (linked via negotiationId).
 */
export function resolveChatTradeActionGuards(params: {
  postStatus: string | null | undefined;
  hasActiveInspection: boolean;
  isReturningToSeller: boolean;
  hasPendingOffer: boolean;
}): ChatTradeActionGuards {
  const isListingClosed = normalizeChatPostStatus(params.postStatus) !== 'ACTIVE';
  const isCheckoutBlocked = params.hasActiveInspection || params.isReturningToSeller;
  return {
    isListingClosed,
    canOfferNewPrice: !isListingClosed && !isCheckoutBlocked && !params.hasPendingOffer,
    canProposeInspectionNow: !isListingClosed && !isCheckoutBlocked && !params.hasPendingOffer,
    inspectionBlockedByPendingOffer: !isListingClosed && !isCheckoutBlocked && params.hasPendingOffer,
    offerBlockedByOpenInspection: !isListingClosed && isCheckoutBlocked,
  };
}
