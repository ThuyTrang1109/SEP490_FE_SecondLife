import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Barcode, Copy, Check, CheckCircle2, ShieldCheck, QrCode, Clock } from 'lucide-react';
import { ScannableQRCode } from '../common/ScannableQRCode';
import { canInspectorCheckIn } from '../../utils/inspectionAppointmentTime';

export function getAtHomeIntakeCode(orderId: string): string {
  if (!orderId) return 'SL-ATHOME-00000000';
  const clean = orderId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
  return `SL-ATHOME-${clean}`;
}

export function generateBarcodeBars(code: string): number[] {
  const bars: number[] = [];
  const seed = code.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  for (let i = 0; i < 46; i++) {
    const val = (seed * (i + 1) * 31) % 100;
    bars.push(val < 25 ? 1.5 : val < 60 ? 2.5 : val < 85 ? 3.5 : 4.5);
  }
  return bars;
}

interface AtHomeIntakeBarcodeProps {
  orderId: string;
  isArrived?: boolean;
  isExpired?: boolean;
  lang?: 'vi' | 'en';
  compact?: boolean;
  appointmentTime?: string;
  inspectorName?: string;
  format?: 'barcode' | 'qr';
}

export const AtHomeIntakeBarcode: React.FC<AtHomeIntakeBarcodeProps> = ({
  orderId,
  isArrived = false,
  isExpired = false,
  lang = 'vi',
  compact = false,
  appointmentTime,
  inspectorName,
  format = 'barcode',
}) => {
  const [copied, setCopied] = useState(false);
  const barcodeSvgRef = useRef<SVGSVGElement>(null);
  const intakeCode = useMemo(() => getAtHomeIntakeCode(orderId), [orderId]);
  const isQr = format === 'qr';

  const isTimeExpired = useMemo(() => {
    if (isArrived) return false;
    if (isExpired) return true;
    if (!appointmentTime) return false;
    return canInspectorCheckIn(appointmentTime).expired === true;
  }, [isArrived, isExpired, appointmentTime]);

  useEffect(() => {
    if (isQr || isTimeExpired || isArrived || !barcodeSvgRef.current) return;
    try {
      JsBarcode(barcodeSvgRef.current, intakeCode, {
        format: 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width: 2,
        height: 52,
        margin: 10,
        displayValue: false,
      });
    } catch (err) {
      console.warn('JsBarcode render error:', err);
    }
  }, [intakeCode, isQr, isTimeExpired, isArrived]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(intakeCode).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (isTimeExpired) {
    return (
      <div className={`rounded-xl border bg-amber-50/80 border-amber-200 text-xs text-amber-900 flex items-start gap-2 shadow-2xs ${compact ? 'p-2.5' : 'p-3'}`}>
        <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="text-[11px] text-amber-900 leading-relaxed">
          {lang === 'vi'
            ? 'Kỹ thuật viên chưa đến check-in đúng hẹn. Mã tiếp nhận tạm ẩn, Trung tâm Trung tâm kiểm định SecondLife sẽ sớm liên hệ gửi lịch mới cho bạn.'
            : 'Technician did not check in on time. Intake code is temporarily hidden; Hub will reschedule with you soon.'}
        </p>
      </div>
    );
  }

  if (isArrived) {
    return (
      <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-950 flex items-center gap-3 shadow-2xs">
        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-xs sm:text-sm text-emerald-900">
              {lang === 'vi' ? 'Kỹ thuật viên đã đến và đang kiểm tra' : 'Technician has arrived and is inspecting'}
            </span>
            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-300">
              {lang === 'vi' ? 'Đã xác thực mã' : 'Verified'}
            </span>
          </div>
          <p className="text-[11px] text-emerald-700 mt-0.5 leading-relaxed">
            {lang === 'vi'
              ? `${inspectorName ? `Kỹ thuật viên ${inspectorName}` : 'Kỹ thuật viên'} đã quét mã tiếp nhận và đang tiến hành quy trình đo kiểm kỹ thuật tại chỗ.`
              : 'Technician has scanned intake barcode and is performing on-site technical inspection.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border bg-gradient-to-b from-amber-50/70 via-white to-amber-50/40 border-amber-200 shadow-2xs overflow-hidden ${compact ? 'p-3 space-y-2' : 'p-3.5 sm:p-4 space-y-2.5'}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-amber-200/60 pb-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
            {isQr ? <QrCode className="w-3.5 h-3.5" /> : <Barcode className="w-3.5 h-3.5" />}
          </div>
          <span className="text-[11px] font-black uppercase text-amber-950 tracking-wider">
            {isQr
              ? (lang === 'vi' ? 'Mã QR tiếp nhận kiểm định tại nhà' : 'At-home inspection check-in QR code')
              : (lang === 'vi' ? 'Mã vạch tiếp nhận KTV tại nhà' : 'At-Home Inspector Intake Barcode')}
          </span>
        </div>
        <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-md border border-amber-200/80 flex items-center gap-1 shrink-0">
          <ShieldCheck className="w-3 h-3 text-amber-600" />
          <span>{lang === 'vi' ? 'Xác thực đúng KTV Trung tâm kiểm định' : 'Hub Verified'}</span>
        </span>
      </div>

      {/* Barcode Visualizer */}
      <div className="bg-white p-2.5 rounded-xl border border-gray-200/90 text-center shadow-2xs space-y-1">
        {isQr ? (
          <ScannableQRCode value={orderId} size={128} className="mx-auto" allowRemoteFallback={false} />
        ) : (
          <div className="w-full flex items-center justify-center overflow-x-auto">
            <svg
              ref={barcodeSvgRef}
              role="img"
              aria-label={`Barcode ${intakeCode}`}
              className="max-w-full h-14"
            />
          </div>
        )}
        <span className="font-mono text-xs text-slate-800 font-black tracking-[0.25em] block select-all">
          {intakeCode}
        </span>
      </div>

      {/* Code Text and Copy Action */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="text-[11px] text-amber-900/90 flex-1 min-w-0 leading-tight">
          <span className="font-bold block sm:inline">{lang === 'vi' ? 'Mã tiếp nhận:' : 'Intake Code:'} </span>
          <code className="font-mono font-black text-amber-950 bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200 select-all">
            {intakeCode}
          </code>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0 ${copied
            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
            : 'bg-gradient-to-r from-amber-600 to-orange-600 text-white hover:from-amber-700 hover:to-orange-700'
            }`}
          title={lang === 'vi' ? 'Sao chép mã tiếp nhận' : 'Copy intake code'}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{lang === 'vi' ? 'Đã chép mã' : 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Sao chép mã' : 'Copy Code'}</span>
            </>
          )}
        </button>
      </div>

      {/* Instructions for seller */}
      <p className="text-[10px] text-amber-900/75 leading-relaxed pt-0.5 italic">
        {isQr
          ? (lang === 'vi' ? 'Khi kỹ thuật viên đến, hãy đưa mã QR để quét hoặc đọc mã tiếp nhận để nhập.' : 'Show this QR code or provide the intake code to the technician on arrival.')
          : (lang === 'vi'
            ? 'Đưa mã vạch trên màn hình hoặc đọc mã tiếp nhận cho Kỹ thuật viên quét khi đến nhà. Thao tác này giúp xác thực đúng nhân sự kiểm định của SecondLife và bảo vệ bạn.'
            : 'Show this barcode or provide the intake code to the technician upon arrival to verify authentic SecondLife staff.')}
      </p>
    </div>
  );
};

