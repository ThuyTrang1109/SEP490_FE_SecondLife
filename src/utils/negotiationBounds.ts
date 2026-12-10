import { formatVND } from './translations';

export const NEGOTIATION_PRICE_STEP = 1000;
export const NEGOTIATION_MAX_REJECTIONS_PER_ROLE = 3;

export interface NegotiationBoundItem {
  status?: string | null;
  price: number;
  senderRole?: string | null;
  proposedByRole?: string | null;
}

export interface NegotiationBounds {
  /** Highest price proposed by BUYER that was REJECTED (0 if none). */
  floor: number;
  /** Lowest price proposed by SELLER that was REJECTED, capped by listingPrice. */
  ceiling: number;
  /** Lowest price proposed by SELLER that was REJECTED (null if none). */
  minRejectedSellerPrice: number | null;
  buyerRejectedCount: number;
  sellerRejectedCount: number;
  /** True when ceiling - floor <= 1,000 VND (no valid multiple of 1,000 exists in between). */
  isDeadlocked: boolean;
  isBuyerMaxRejectionsReached: boolean;
  isSellerMaxRejectionsReached: boolean;
  isBothExhausted: boolean;
  isNegotiationClosed: boolean;
}

function isSellerRole(item: NegotiationBoundItem): boolean {
  const role = (item.senderRole || item.proposedByRole || '').toUpperCase();
  return role === 'SELLER';
}

export function computeNegotiationBounds(
  items: NegotiationBoundItem[],
  listingPrice: number,
  maxRejectionsPerRole = NEGOTIATION_MAX_REJECTIONS_PER_ROLE,
): NegotiationBounds {
  let floor = 0;
  let minRejectedSellerPrice: number | null = null;
  let buyerRejectedCount = 0;
  let sellerRejectedCount = 0;

  for (const item of items) {
    if ((item.status || '').toUpperCase() !== 'REJECTED') continue;
    const price = Number(item.price || 0);
    if (isSellerRole(item)) {
      sellerRejectedCount += 1;
      if (price > 0 && (minRejectedSellerPrice === null || price < minRejectedSellerPrice)) {
        minRejectedSellerPrice = price;
      }
    } else {
      buyerRejectedCount += 1;
      if (price > floor) {
        floor = price;
      }
    }
  }

  const safeListingPrice = Number(listingPrice || 0);
  const ceiling =
    minRejectedSellerPrice !== null && (safeListingPrice <= 0 || minRejectedSellerPrice < safeListingPrice)
      ? minRejectedSellerPrice
      : safeListingPrice;

  const isDeadlocked = ceiling > 0 && ceiling - floor <= NEGOTIATION_PRICE_STEP;
  const isBuyerMaxRejectionsReached = buyerRejectedCount >= maxRejectionsPerRole;
  const isSellerMaxRejectionsReached = sellerRejectedCount >= maxRejectionsPerRole;
  const isBothExhausted = isBuyerMaxRejectionsReached && isSellerMaxRejectionsReached;

  return {
    floor,
    ceiling,
    minRejectedSellerPrice,
    buyerRejectedCount,
    sellerRejectedCount,
    isDeadlocked,
    isBuyerMaxRejectionsReached,
    isSellerMaxRejectionsReached,
    isBothExhausted,
    isNegotiationClosed: isDeadlocked || isBothExhausted,
  };
}

export function validateNegotiationOfferInput(params: {
  offerPrice: number;
  listingPrice: number;
  isSeller: boolean;
  bounds: NegotiationBounds;
  lang?: 'vi' | 'en';
}): string | null {
  const { offerPrice, listingPrice, isSeller, bounds, lang = 'vi' } = params;

  if (!offerPrice || offerPrice < NEGOTIATION_PRICE_STEP) {
    return lang === 'vi'
      ? 'Mức giá đề xuất tối thiểu là 1.000 đ'
      : 'Minimum offer is 1,000 VND';
  }
  if (offerPrice % NEGOTIATION_PRICE_STEP !== 0) {
    return lang === 'vi'
      ? 'Mức giá đề xuất phải là bội số của 1.000 đ'
      : 'Offer price must be a multiple of 1,000 VND';
  }

  if (bounds.isDeadlocked || bounds.isBothExhausted) {
    return lang === 'vi'
      ? 'Thương lượng đã kết thúc do không còn khoảng giá phù hợp giữa hai bên. Người mua có thể đặt mua theo giá niêm yết.'
      : 'Negotiation has ended because no valid price range remains.';
  }

  if (isSeller && bounds.isSellerMaxRejectionsReached) {
    return lang === 'vi'
      ? `Bạn đã hết số lần đề xuất giá ngược bị từ chối tối đa (${NEGOTIATION_MAX_REJECTIONS_PER_ROLE} lần).`
      : `You have reached the maximum seller counter-offer rejections (${NEGOTIATION_MAX_REJECTIONS_PER_ROLE}).`;
  }
  if (!isSeller && bounds.isBuyerMaxRejectionsReached) {
    return lang === 'vi'
      ? `Bạn đã hết số lần đề xuất giá bị từ chối tối đa (${NEGOTIATION_MAX_REJECTIONS_PER_ROLE} lần).`
      : `You have reached the maximum buyer offer rejections (${NEGOTIATION_MAX_REJECTIONS_PER_ROLE}).`;
  }

  if (bounds.floor > 0 && offerPrice <= bounds.floor) {
    return lang === 'vi'
      ? `Mức giá đề xuất phải lớn hơn mức giá cao nhất người mua đã bị từ chối (${formatVND(bounds.floor)})`
      : `Offer must be strictly higher than the highest rejected buyer offer (${formatVND(bounds.floor)})`;
  }

  if (bounds.ceiling > 0 && offerPrice >= bounds.ceiling) {
    if (bounds.minRejectedSellerPrice !== null && bounds.ceiling === bounds.minRejectedSellerPrice) {
      return lang === 'vi'
        ? `Mức giá đề xuất phải thấp hơn mức giá thấp nhất người bán đã bị từ chối (${formatVND(bounds.ceiling)})`
        : `Offer must be strictly lower than the lowest rejected seller offer (${formatVND(bounds.ceiling)})`;
    }
    return lang === 'vi'
      ? `Mức giá đề xuất phải thấp hơn giá niêm yết (${formatVND(listingPrice)})`
      : `Offer price must be lower than original price (${formatVND(listingPrice)})`;
  }

  return null;
}
