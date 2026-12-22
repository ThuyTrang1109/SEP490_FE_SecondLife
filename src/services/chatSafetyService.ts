import { request, requestGet, ApiError } from './apiClient';
import type { ChatMessageDto } from './chatService';

export type ChatSafetyViolationCode =
  | 'PHONE_NUMBER_DETECTED'
  | 'BANK_ACCOUNT_DETECTED'
  | 'SOCIAL_LINK_OR_HANDLE_DETECTED'
  | 'OFF_PLATFORM_TRANSACTION_INTENT'
  | 'SPLIT_MESSAGE_BYPASS'
  | 'USER_TEMPORARILY_MUTED';

export interface ChatSafetyStatusResponse {
  moderationEnabled: boolean;
  muted: boolean;
  mutedUntil?: string | null;
  remainingMuteSeconds: number;
  recentStrikeCount: number;
  maxStrikesBeforeMute: number;
  muteDurationMinutes: number;
  bannerMessage: string;
  newRoomDialogTitle: string;
  newRoomRules: string[];
}

export interface ChatSafetyBlockedDetails {
  code: 'CHAT_SAFETY_BLOCKED' | 'CHAT_USER_MUTED';
  violationCode: string;
  warningTitle: string;
  warningMessage: string;
  strikeCount: number;
  maxStrikesBeforeMute: number;
  mutedUntil?: string | null;
  remainingMuteSeconds: number;
  blockedMessage?: ChatMessageDto | null;
}

export interface ChatSafetyPolicyResponse {
  id: string;
  policyKey: string;
  enabled: boolean;
  maxStrikesBeforeMute: number;
  strikeWindowMinutes: number;
  muteDurationMinutes: number;
  splitMessageCheckEnabled: boolean;
  splitMessageHistoryCount: number;
  splitMessageWindowMinutes: number;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface UpdateChatSafetyPolicyRequest {
  enabled: boolean;
  maxStrikesBeforeMute: number;
  strikeWindowMinutes: number;
  muteDurationMinutes: number;
  splitMessageCheckEnabled: boolean;
  splitMessageHistoryCount: number;
  splitMessageWindowMinutes: number;
}

export interface AdminChatSafetySummaryResponse {
  totalViolations: number;
  violationsLast24Hours: number;
  activeMutedUsers: number;
  countByViolationCode: Record<string, number>;
}

export interface AdminChatSafetyViolationResponse {
  id: string;
  roomId: string;
  postId?: string | null;
  senderId: string;
  senderEmail?: string | null;
  senderName?: string | null;
  violationCode: string;
  ruleLabel: string;
  originalExcerpt: string;
  normalizedExcerpt?: string | null;
  detectedPattern?: string | null;
  strikeNumber: number;
  mutedUntil?: string | null;
  createdAt: string;
}

export interface AdminChatUserSafetyStateResponse {
  userId: string;
  email?: string | null;
  fullName?: string | null;
  muted: boolean;
  mutedUntil?: string | null;
  remainingMuteSeconds: number;
  recentViolationCount: number;
  totalViolations: number;
  lastViolationAt?: string | null;
  lastViolationCode?: string | null;
  unmutedAt?: string | null;
  unmuteReason?: string | null;
}

export interface SpringPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export function getChatViolationLabel(code?: string | null): string {
  switch (code) {
    case 'PHONE_NUMBER_DETECTED':
      return 'Chia sẻ số điện thoại / ngụy trang SĐT';
    case 'BANK_ACCOUNT_DETECTED':
      return 'Số tài khoản ngân hàng / chuyển khoản ngoài';
    case 'SOCIAL_LINK_OR_HANDLE_DETECTED':
      return 'Liên kết ngoài / mạng xã hội (Zalo, FB...)';
    case 'OFF_PLATFORM_TRANSACTION_INTENT':
      return 'Lôi kéo giao dịch / cọc ngoài nền tảng';
    case 'SPLIT_MESSAGE_BYPASS':
      return 'Tách nhỏ SĐT / STK qua nhiều tin nhắn';
    case 'USER_TEMPORARILY_MUTED':
      return 'Đang trong thời gian tạm khóa gửi tin';
    default:
      return 'Vi phạm quy tắc an toàn chat';
  }
}

export function formatRemainingCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseChatSafetyError(err: unknown): ChatSafetyBlockedDetails | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as ApiError & { code?: string; details?: any; status?: number };
  if (e.code !== 'CHAT_SAFETY_BLOCKED' && e.code !== 'CHAT_USER_MUTED') {
    return null;
  }
  const d = e.details || {};
  return {
    code: e.code,
    violationCode: d.violationCode || (e.code === 'CHAT_USER_MUTED' ? 'USER_TEMPORARILY_MUTED' : 'OFF_PLATFORM_TRANSACTION_INTENT'),
    warningTitle: d.warningTitle || (e.code === 'CHAT_USER_MUTED' ? 'Tài khoản đang tạm khóa gửi tin nhắn' : 'Tin nhắn đã bị chặn vì lý do an toàn'),
    warningMessage: d.warningMessage || e.message || 'Tin nhắn chứa dấu hiệu trao đổi thông tin liên lạc hoặc giao dịch ngoài sàn nên không được phép gửi đi.',
    strikeCount: typeof d.strikeCount === 'number' ? d.strikeCount : 1,
    maxStrikesBeforeMute: typeof d.maxStrikesBeforeMute === 'number' ? d.maxStrikesBeforeMute : 3,
    mutedUntil: d.mutedUntil || null,
    remainingMuteSeconds: typeof d.remainingMuteSeconds === 'number' ? d.remainingMuteSeconds : 0,
    blockedMessage: d.blockedMessage || null,
  };
}

export const chatSafetyService = {
  async getMySafetyStatus(): Promise<ChatSafetyStatusResponse> {
    const res = await requestGet<any>('/api/v1/chats/safety-status');
    return (res?.data ?? res) as ChatSafetyStatusResponse;
  },

  async getAdminPolicy(): Promise<ChatSafetyPolicyResponse> {
    const res = await requestGet<any>('/api/v1/admin/chat-safety/policy');
    return (res?.data ?? res) as ChatSafetyPolicyResponse;
  },

  async updateAdminPolicy(payload: UpdateChatSafetyPolicyRequest): Promise<ChatSafetyPolicyResponse> {
    const res = await request<any>('/api/v1/admin/chat-safety/policy', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return (res?.data ?? res) as ChatSafetyPolicyResponse;
  },

  async getAdminSummary(): Promise<AdminChatSafetySummaryResponse> {
    const res = await requestGet<any>('/api/v1/admin/chat-safety/summary');
    return (res?.data ?? res) as AdminChatSafetySummaryResponse;
  },

  async listAdminViolations(params: {
    violationCode?: string;
    search?: string;
    page?: number;
    size?: number;
  }): Promise<SpringPage<AdminChatSafetyViolationResponse>> {
    const qs = new URLSearchParams();
    if (params.violationCode) qs.set('violationCode', params.violationCode);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 20));
    const res = await requestGet<any>(`/api/v1/admin/chat-safety/violations?${qs.toString()}`);
    return (res?.data ?? res) as SpringPage<AdminChatSafetyViolationResponse>;
  },

  async listAdminUsers(params: {
    mutedOnly?: boolean;
    search?: string;
    page?: number;
    size?: number;
  }): Promise<SpringPage<AdminChatUserSafetyStateResponse>> {
    const qs = new URLSearchParams();
    if (params.mutedOnly) qs.set('mutedOnly', 'true');
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 20));
    const res = await requestGet<any>(`/api/v1/admin/chat-safety/users?${qs.toString()}`);
    return (res?.data ?? res) as SpringPage<AdminChatUserSafetyStateResponse>;
  },

  async unmuteAdminUser(userId: string, reason: string): Promise<AdminChatUserSafetyStateResponse> {
    const res = await request<any>(`/api/v1/admin/chat-safety/users/${userId}/unmute`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return (res?.data ?? res) as AdminChatUserSafetyStateResponse;
  },
};
