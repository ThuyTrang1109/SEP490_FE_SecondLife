import React, { useState, useRef, useMemo, useEffect } from 'react';
import { ShieldCheck, Sparkles, MapPin, Star, CheckCircle2 } from 'lucide-react';
import { Listing, Language } from '../../types';
import { formatVND } from '../../utils/translations';
import { soundFx } from '../../utils/soundEffects';
import { extractWardAndCity } from '../../utils/addressUtils';
import { extractSellerOriginalPrice } from '../../utils/catalogCache';
import { optimizeCloudinaryImageUrl } from '../../utils/imageUrl';
import {
  getListingInspectionBadgeText,
  getListingInspectionRecency,
} from '../../utils/listingInspection';
import {
  orderReviewService,
  reputationService,
  SellerReputationDto,
  SellerReviewSummaryDto,
} from '../../services';

interface ProductCard3DProps {
  item: Listing;
  conditionLabel?: string;
  sellerAddress?: string | null;
  lang: Language;
  onSelectListing: (listing: Listing) => void;
  onOpen3DViewer?: (listing: Listing) => void;
  onPrefetchDetail?: () => void;
}

export const ProductCard3D: React.FC<ProductCard3DProps> = ({
  item,
  conditionLabel,
  sellerAddress,
  lang,
  onSelectListing,
  onOpen3DViewer,
  onPrefetchDetail,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [rotateX, setRotateX] = useState(0);
  const [rotateY, setRotateY] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const effectiveOriginalPrice = React.useMemo(() => {
    return extractSellerOriginalPrice(item) || (item.originalPriceVnd && item.originalPriceVnd > 0 ? item.originalPriceVnd : null);
  }, [item]);

  const inspectionRecency = React.useMemo(() => {
    return getListingInspectionRecency(item, lang);
  }, [item, lang]);
  const isInspected = inspectionRecency.isInspected;

  const displayLocation =
    extractWardAndCity(sellerAddress) ||
    (lang === 'vi' ? 'Chưa cập nhật địa chỉ' : 'Address not updated');

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const rotX = -((y - centerY) / centerY) * 4;
    const rotY = ((x - centerX) / centerX) * 4;

    setRotateX(rotX);
    setRotateY(rotY);
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
    onPrefetchDetail?.();
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setRotateX(0);
    setRotateY(0);
  };

  const [sellerRep, setSellerRep] = useState<SellerReputationDto | null>(null);
  const [sellerReviewSummary, setSellerReviewSummary] = useState<SellerReviewSummaryDto | null>(null);
  const [hasEnteredViewport, setHasEnteredViewport] = useState(
    () => typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    if (hasEnteredViewport) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setHasEnteredViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEnteredViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '150px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasEnteredViewport]);

  useEffect(() => {
    if (!hasEnteredViewport) return;
    let mounted = true;
    if (item.sellerId && item.sellerId !== 'me' && item.sellerId !== 'current-user') {
      Promise.all([
        reputationService.getSellerReputation(item.sellerId),
        orderReviewService.getSellerSummary(item.sellerId),
      ]).then(([rep, summary]) => {
        if (!mounted) return;
        if (rep) setSellerRep(rep);
        if (summary) setSellerReviewSummary(summary);
      });
    }
    return () => {
      mounted = false;
    };
  }, [hasEnteredViewport, item.sellerId]);

  // Lấy dữ liệu đánh giá sao thực tế từ API reviews/summary của người bán
  const { realRating, reviewCount } = useMemo(() => {
    const totalFromSummary = Number(sellerReviewSummary?.totalReviews ?? 0);
    if (totalFromSummary > 0) {
      return {
        realRating: Number(sellerReviewSummary?.averageRating ?? 0).toFixed(1),
        reviewCount: totalFromSummary
      };
    }

    if (item.sellerRating && item.sellerRating > 0) {
      return {
        realRating: Number(item.sellerRating).toFixed(1),
        reviewCount: 0
      };
    }

    return {
      realRating: null,
      reviewCount: 0
    };
  }, [sellerReviewSummary, item.sellerRating]);

  const effectiveTrustScore = useMemo(() => {
    if (sellerRep && sellerRep.score !== undefined && sellerRep.score !== null) {
      return sellerRep.score;
    }
    if (item.sellerTrustScore !== undefined && item.sellerTrustScore !== null) {
      return item.sellerTrustScore;
    }
    return null;
  }, [sellerRep, item.sellerTrustScore]);

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => onSelectListing(item)}
      style={{
        transform: isHovered
          ? `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-4px)`
          : 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0px)',
        transformStyle: 'preserve-3d',
        transition: isHovered ? 'transform 0.1s ease-out' : 'transform 0.3s ease-out'
      }}
      className="group relative bg-white rounded-xl border border-slate-200 hover:border-[#c34c36] shadow-2xs hover:shadow-md flex flex-col overflow-hidden cursor-pointer select-none transition-all duration-300"
    >
      {/* Photo container */}
      <div className="relative aspect-4/3 w-full bg-[#faf8f5] overflow-hidden flex items-center justify-center p-2">
        <img
          src={optimizeCloudinaryImageUrl(item.photoGallery?.[0] || item.photos.front, 520)}
          alt={item.title}
          width={400}
          height={300}
          className="w-full h-full object-contain transition-transform duration-300"
          loading="lazy"
          decoding="async"
        />

        {/* Top Badges */}
        <div className="absolute top-2 left-2 flex items-center gap-1 z-20 flex-wrap">
          {item.isInspectionGuaranteed && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-[#24263e]/85 text-white backdrop-blur-md shadow-xs"
              title={lang === 'vi' ? 'Đã quét AI và kiểm duyệt bởi Ban quản trị' : 'AI Scanned & Admin Verified'}
            >
              <Sparkles className="w-2.5 h-2.5 text-amber-300" />
              <span>AI Verified</span>
            </span>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between space-y-2 bg-white">
        <div>
          {/* Brand & Location */}
          <div className="flex items-center justify-between text-[10px] text-[#24263e]/60 mb-0.5">
            <span className="font-bold text-[#24263e] uppercase tracking-wide truncate max-w-[120px]">
              {(item.brand && item.brand !== 'SecondLife' && item.brand !== 'Hãng' ? item.brand : item.itemName || 'Chính hãng')} • {item.purchaseYear}
            </span>
            <span className="flex items-center gap-0.5 text-[#24263e]/70 font-medium shrink-0 max-w-[130px] truncate" title={displayLocation}>
              <MapPin className="w-2.5 h-2.5 text-[#24263e] shrink-0" />
              <span className="truncate">{displayLocation}</span>
            </span>
          </div>

          {/* Title */}
          <h3 className="font-bold text-[#24263e] text-xs sm:text-[13px] line-clamp-2 leading-snug group-hover:text-[#c34c36] transition-colors min-h-[2rem]">
            {item.title}
          </h3>

          {/* Inspected Status Flag */}
          {isInspected && (
            <div
              title={
                inspectionRecency.summaryText
                  ? `${getListingInspectionBadgeText(item.inspectionMethod, lang)} ${inspectionRecency.summaryText}`
                  : getListingInspectionBadgeText(item.inspectionMethod, lang)
              }
              className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border w-fit mt-1 max-w-full ${
                inspectionRecency.isWithinCooldown
                  ? 'text-emerald-900 bg-emerald-100 border-emerald-400/90'
                  : 'text-emerald-700 bg-emerald-50/55 border-emerald-200/70'
              }`}
            >
              <CheckCircle2
                className={`w-3 h-3 shrink-0 ${
                  inspectionRecency.isWithinCooldown ? 'text-emerald-700' : 'text-emerald-500'
                }`}
              />
              <span className="truncate">
                {getListingInspectionBadgeText(item.inspectionMethod, lang)}
                {inspectionRecency.compactSummaryText ? ` • ${inspectionRecency.compactSummaryText}` : ''}
              </span>
            </div>
          )}
        </div>

        {/* AI Fair Price Range */}
        {item.aiPriceEstimation && (
          <div className="bg-[#faf8f5] rounded-lg p-1.5 border border-slate-200 space-y-0.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#24263e] flex items-center gap-0.5 font-semibold">
                <Sparkles className="w-2.5 h-2.5 text-[#24263e]" />
                {lang === 'vi' ? 'Giá AI:' : 'AI Price:'}
              </span>
              <span className="font-bold text-[#24263e] text-[10px]">
                {formatVND(item.aiPriceEstimation.minVnd)} - {formatVND(item.aiPriceEstimation.maxVnd)}
              </span>
            </div>
            <div className="w-full bg-slate-200 h-1 rounded-full overflow-hidden flex">
              <div className="bg-[#24263e] h-full rounded-full" style={{ width: '85%' }} />
            </div>
          </div>
        )}

        {/* Price & Seller Info */}
        <div className="pt-2 border-t border-slate-100 space-y-1.5">
          {/* Row 1: Giá bán nổi bật */}
          <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-sm sm:text-base font-black text-[#c34c36] leading-none">
                {formatVND(item.priceVnd)}
              </span>
              {effectiveOriginalPrice && effectiveOriginalPrice > 0 && (
                <span className="text-[10px] text-slate-400 line-through font-medium">
                  {formatVND(effectiveOriginalPrice)}
                </span>
              )}
            </div>
            <span className="text-[9px] font-medium text-[#24263e]/60 bg-[#faf8f5] px-1.5 py-0.5 rounded border border-slate-200">
              {lang === 'vi' ? 'Giá bán' : 'Price'}
            </span>
          </div>

          {/* Row 2: Người bán & Điểm uy tín - Hiển thị trọn vẹn, không bị che khuất */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1 min-w-0 flex-1">
              <span className="text-[11px] font-bold text-[#24263e] truncate" title={item.sellerName}>
                {item.sellerName}
              </span>
              {item.sellerVerified && (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0 text-[10px]">
              {realRating !== null ? (
                <span
                  className="inline-flex items-center gap-0.5 font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                  title={`${reviewCount} ${lang === 'vi' ? 'lượt đánh giá thực tế' : 'reviews'}`}
                >
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <span>{realRating}</span>
                  {reviewCount > 1 && <span className="text-[9px] text-amber-700/80">({reviewCount})</span>}
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-0.5 font-semibold text-slate-500 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200"
                  title={lang === 'vi' ? 'Người bán mới, chưa có lượt đánh giá nào' : 'New seller, no reviews yet'}
                >
                  <Star className="w-2.5 h-2.5 text-slate-300" />
                  <span className="text-[9.5px]">{lang === 'vi' ? 'Mới' : 'New'}</span>
                </span>
              )}
              {effectiveTrustScore !== null && (
                <span
                  className="inline-flex items-center gap-0.5 font-bold text-[#24263e] bg-slate-100 px-1.5 py-0.5 rounded"
                  title={lang === 'vi' ? 'Điểm uy tín người bán' : 'Seller trust score'}
                >
                  <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
                  <span>{effectiveTrustScore}/100</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
