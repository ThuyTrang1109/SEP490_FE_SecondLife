import React from 'react';
import { ShieldAlert, Lock, AlertTriangle, AlertCircle, CheckCircle2, X, Pencil } from 'lucide-react';
import {
  ChatSafetyBlockedDetails,
  ChatSafetyStatusResponse,
  formatRemainingCountdown,
  getChatViolationLabel,
} from '../../services/chatSafetyService';

const DEFAULT_BANNER_MESSAGE =
  'Giao dịch an toàn qua SecondLife Escrow: Không chia sẻ SĐT, số tài khoản, Zalo/Facebook hoặc chuyển khoản ngoài sàn. Hệ thống tự động chặn tin nhắn vi phạm.';

const DEFAULT_NEW_ROOM_RULES = [
  'Không chia sẻ số điện thoại, số tài khoản ngân hàng, email hoặc liên kết mạng xã hội (Zalo, Facebook, Telegram...) trong khung chat.',
  'Mọi giao dịch thanh toán và đặt cọc cần thực hiện qua Quỹ bảo lãnh Escrow và kiểm định của SecondLife để đảm bảo quyền lợi khi phát sinh tranh chấp.',
  'Hệ thống tự động quét và chặn các tin nhắn vi phạm (bao gồm viết không dấu, nói lái hoặc tách nhỏ tin nhắn). Vi phạm nhiều lần liên tiếp sẽ bị tạm khóa gửi tin.',
];

interface PinnedBannerProps {
  status: ChatSafetyStatusResponse | null;
  remainingMuteSeconds: number;
  onOpenRules?: () => void;
}

export const ChatSafetyPinnedBanner: React.FC<PinnedBannerProps> = ({
  status,
  remainingMuteSeconds,
  onOpenRules,
}) => {
  const isMuted = remainingMuteSeconds > 0;
  const bannerText = status?.bannerMessage || DEFAULT_BANNER_MESSAGE;

  if (isMuted) {
    return (
      <div className="px-3.5 py-2.5 bg-red-50 border-b border-red-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-start gap-2 min-w-0">
          <Lock className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <p className="text-[11px] leading-snug text-red-800 font-semibold">
            Tài khoản đang bị tạm khóa gửi tin nhắn do vi phạm quy tắc giao dịch ngoài sàn. Còn lại{' '}
            <span className="font-mono font-bold bg-red-100 px-1.5 py-0.5 rounded text-red-900">
              {formatRemainingCountdown(remainingMuteSeconds)}
            </span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="px-3.5 py-2 bg-amber-50/90 border-b border-amber-200/80 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-start gap-2 min-w-0">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-snug text-amber-900 font-medium">
          {bannerText}
        </p>
      </div>
      {onOpenRules && (
        <button
          type="button"
          onClick={onOpenRules}
          className="text-[11px] font-bold text-amber-800 hover:text-amber-950 underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Quy tắc
        </button>
      )}
    </div>
  );
};

interface NewRoomWarningDialogProps {
  isOpen: boolean;
  status: ChatSafetyStatusResponse | null;
  onAcknowledge: () => void;
}

export const ChatNewRoomWarningDialog: React.FC<NewRoomWarningDialogProps> = ({
  isOpen,
  status,
  onAcknowledge,
}) => {
  if (!isOpen) return null;
  const title = status?.newRoomDialogTitle || 'Lưu ý an toàn trước khi trò chuyện';
  const rules = status?.newRoomRules?.length ? status.newRoomRules : DEFAULT_NEW_ROOM_RULES;

  return (
    <div className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-amber-200 max-w-md w-full overflow-hidden animate-fadeIn">
        <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#24263e]">{title}</h3>
            <p className="text-[11px] text-amber-800">Bảo vệ giao dịch qua Quỹ bảo lãnh SecondLife Escrow</p>
          </div>
        </div>

        <div className="p-5 space-y-3">
          {rules.map((rule, idx) => (
            <div key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-[#c34c36] shrink-0 mt-0.5" />
              <span>{rule}</span>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onAcknowledge}
            className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-black text-white text-xs font-bold transition cursor-pointer"
          >
            Tôi đã hiểu và đồng ý
          </button>
        </div>
      </div>
    </div>
  );
};

interface BlockedWarningDialogProps {
  blocked: ChatSafetyBlockedDetails | null;
  remainingMuteSeconds: number;
  onClose: () => void;
}

export const ChatBlockedWarningDialog: React.FC<BlockedWarningDialogProps> = ({
  blocked,
  remainingMuteSeconds,
  onClose,
}) => {
  if (!blocked) return null;
  const isMuted = blocked.code === 'CHAT_USER_MUTED' || remainingMuteSeconds > 0;
  const violationLabel = getChatViolationLabel(blocked.violationCode);

  return (
    <div className="fixed inset-0 z-[130] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-red-200 max-w-md w-full overflow-hidden animate-fadeIn">
        <div className="px-5 py-4 bg-red-50 border-b border-red-200 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              {isMuted ? <Lock className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-red-900">{blocked.warningTitle}</h3>
              <p className="text-[11px] font-semibold text-red-700 mt-0.5">{violationLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-red-600 hover:bg-red-100 cursor-pointer shrink-0"
            aria-label="Đóng cảnh báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <p className="text-xs text-slate-700 leading-relaxed">{blocked.warningMessage}</p>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 font-medium">Mức cảnh báo hiện tại</span>
            {isMuted ? (
              <span className="font-bold text-red-700">
                Tạm khóa gửi tin ({formatRemainingCountdown(remainingMuteSeconds || blocked.remainingMuteSeconds)})
              </span>
            ) : (
              <span className="font-bold text-amber-700">
                Vi phạm lần {blocked.strikeCount} / {blocked.maxStrikesBeforeMute}
              </span>
            )}
          </div>

          {!isMuted && (
            <p className="text-[11px] text-slate-500">
              Nội dung tin nhắn của bạn vẫn được giữ lại trong ô nhập để bạn chỉnh sửa và gửi lại đúng quy định.
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a93d29] text-white text-xs font-bold transition cursor-pointer"
          >
            {isMuted ? 'Đã hiểu' : 'Đã hiểu, quay lại chỉnh sửa'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface BlockedMessageBubbleProps {
  text: string;
  timestamp: string;
  violationCode?: string | null;
  blockedReason?: string | null;
  onEditDraft?: (text: string) => void;
  onOpenRules?: () => void;
}

export const ChatBlockedMessageBubble: React.FC<BlockedMessageBubbleProps> = ({
  text,
  timestamp,
  violationCode,
  blockedReason,
  onEditDraft,
  onOpenRules,
}) => {
  const violationLabel = getChatViolationLabel(violationCode);
  const reasonText =
    blockedReason?.trim() ||
    'Tin nhắn chứa nội dung vi phạm quy tắc giao dịch an toàn nên không được gửi tới đối phương.';

  return (
    <div className="flex flex-col items-end gap-2 my-1.5 animate-fadeIn">
      <div className="flex items-center justify-end gap-2 max-w-[85%]">
        <span
          className="w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs"
          title="Tin nhắn bị chặn - không gửi tới đối phương"
          aria-label="Tin nhắn bị chặn"
        >
          <AlertCircle className="w-4 h-4" />
        </span>

        <div className="min-w-0">
          <div className="p-3 rounded-2xl rounded-br-xs bg-red-50 border border-red-300 text-red-950 text-xs font-medium leading-relaxed break-words whitespace-pre-wrap shadow-2xs">
            {text}
          </div>
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px]">
            <span className="font-bold text-red-600">Không thể gửi</span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-400">{timestamp}</span>
          </div>
        </div>
      </div>

      <div className="w-full flex justify-center">
        <div className="max-w-md w-full rounded-xl bg-red-50/85 border border-red-200 px-3.5 py-2.5 text-[11px] leading-relaxed text-red-900 shadow-2xs">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-red-800">{violationLabel}</p>
              <p className="text-red-900/90 mt-0.5">{reasonText}</p>
              <p className="text-[10px] text-red-700/80 mt-1">
                Chỉ mình bạn nhìn thấy tin nhắn bị chặn này; đối phương hoàn toàn không nhận được.
              </p>
              {(onEditDraft || onOpenRules) && (
                <div className="flex flex-wrap items-center gap-3 mt-1.5 pt-1.5 border-t border-red-200/70">
                  {onEditDraft && (
                    <button
                      type="button"
                      onClick={() => onEditDraft(text)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 hover:text-red-900 underline cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Đưa lại vào ô nhập để sửa</span>
                    </button>
                  )}
                  {onOpenRules && (
                    <button
                      type="button"
                      onClick={onOpenRules}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      Xem quy tắc
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
