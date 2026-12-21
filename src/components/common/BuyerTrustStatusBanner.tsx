import React from 'react';
import { ShieldAlert, ShieldCheck, Info } from 'lucide-react';
import {
  BuyerTrustStatusResponse,
  getBuyerRiskLevelLabel,
} from '../../services/buyerAntiSpamService';

interface BuyerTrustStatusBannerProps {
  status: BuyerTrustStatusResponse | null;
  compact?: boolean;
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * 1:1 Field & Order Parity with Mobile Buyer `BuyerTrustStatusBanner`:
 * 1. Cooldown / Status header + Wallet purchase note
 * 2. Active pending caps (VietQR -> Inspection -> Accepted Negotiations)
 * 3. Trust score & Vietnamese risk level label
 * 4. Lazy Locking reservation rule copy
 */
export const BuyerTrustStatusBanner: React.FC<BuyerTrustStatusBannerProps> = ({
  status,
  compact = false,
}) => {
  if (!status) return null;

  const isCooldown = status.cooldownActive;
  const isRiskElevated = status.riskLevel !== 'NORMAL' || status.fraudFlagged;

  const containerStyle = isCooldown
    ? 'bg-rose-50 border-rose-200 text-rose-950'
    : isRiskElevated
      ? 'bg-amber-50 border-amber-200 text-amber-950'
      : 'bg-slate-50 border-slate-200 text-slate-800';

  const riskBadgeStyle =
    status.riskLevel === 'HIGH_RISK'
      ? 'bg-rose-100 text-rose-800 border-rose-200'
      : status.riskLevel === 'WATCH'
        ? 'bg-amber-100 text-amber-800 border-amber-200'
        : 'bg-emerald-100 text-emerald-800 border-emerald-200';

  return (
    <div className={`rounded-2xl border ${containerStyle} ${compact ? 'p-3' : 'p-3.5'} space-y-2.5 text-xs`}>
      {/* 1. Cooldown / Status Header */}
      <div className="flex items-start gap-2">
        {isCooldown ? (
          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        ) : (
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-bold text-xs leading-snug">
            {isCooldown
              ? `Tài khoản đang tạm hạn chế đến ${formatDateTimeVi(status.cooldownUntil)}`
              : 'Trạng thái hạn mức giao dịch của bạn'}
          </div>
          {isCooldown && (
            <div className="text-[11px] leading-relaxed text-rose-800">
              {status.cooldownReason
                ? `${status.cooldownReason} `
                : ''}
              Vẫn có thể mua ngay bằng Ví SecondLife.
            </div>
          )}
        </div>
      </div>

      {/* 2. Active Pending Caps (Exact Order: VietQR -> Inspection -> Accepted Negotiations) */}
      <div className="flex flex-wrap gap-1.5">
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Đơn VietQR chờ: {status.activePendingBankTransferOrders}/{status.maxPendingBankTransferOrders}
        </span>
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Kiểm định chờ phí: {status.activeUnpaidInspectionRequests}/{status.maxUnpaidInspectionRequests}
        </span>
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Chốt giá chờ mua: {status.activeUnpaidAcceptedNegotiations}/{status.maxUnpaidAcceptedNegotiations}
        </span>
      </div>

      {/* 3. Trust Score & Vietnamese Risk Level */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="text-[11px] font-semibold text-slate-700">
          Điểm uy tín: <span className="font-black text-slate-900">{status.trustScore}/100</span>
        </div>
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${riskBadgeStyle}`}>
          {getBuyerRiskLevelLabel(status.riskLevel)}
        </span>
      </div>

      {/* 4. Lazy Locking Reservation Rule Copy */}
      <div className="flex items-start gap-1.5 pt-1 border-t border-slate-200/70 text-[11px] text-slate-600 leading-snug">
        <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span>
          Bài đăng chỉ được giữ chỗ khi thanh toán thành công hoặc đóng phí kiểm định vào Escrow.
        </span>
      </div>
    </div>
  );
};
