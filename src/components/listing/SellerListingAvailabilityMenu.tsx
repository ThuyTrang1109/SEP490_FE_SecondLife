import { Ellipsis } from 'lucide-react';
import type { Language } from '../../types';

interface SellerListingAvailabilityMenuProps {
  status?: string;
  lang: Language;
  busy: boolean;
  onChange: (paused: boolean) => void;
}

export function SellerListingAvailabilityMenu({ status, lang, busy, onChange }: SellerListingAvailabilityMenuProps) {
  const vi = lang === 'vi';
  const paused = status === 'INACTIVE';
  const blocked = status === 'RESERVED' || status === 'PAYMENT_PENDING' || status === 'RETURNING';
  if (status !== 'ACTIVE' && !paused && !blocked) return null;

  const action = paused ? (vi ? 'Mở bán lại' : 'Resume listing') : (vi ? 'Tạm ngừng bán' : 'Pause listing');
  const reason = status === 'RETURNING'
    ? (vi ? 'Sản phẩm đang được hoàn về người bán.' : 'The item is returning to the seller.')
    : (vi ? 'Sản phẩm đang được giữ chỗ hoặc có giao dịch đang xử lý.' : 'The item is reserved or has a transaction in progress.');

  return (
    <details
      className="relative shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary
        aria-label={vi ? 'Thao tác bán hàng' : 'Listing availability actions'}
        className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 [&::-webkit-details-marker]:hidden"
      >
        <Ellipsis aria-hidden="true" className="size-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
        <button
          type="button"
          disabled={busy || blocked}
          onClick={(event) => {
            const menu = event.currentTarget.closest('details');
            if (menu) {
              menu.open = false;
              menu.querySelector('summary')?.focus();
            }
            onChange(!paused);
          }}
          className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:text-slate-400"
        >
          {action}
        </button>
        {blocked && <p className="px-3 pb-2 text-xs text-slate-600">{reason}</p>}
      </div>
    </details>
  );
}
