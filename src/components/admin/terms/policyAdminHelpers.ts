import {
  POLICY_AUDIENCE_LABELS,
  POLICY_STATUS_LABELS,
  POLICY_TYPE_LABELS,
  PolicyAudience,
  PolicyType,
  PolicyVersionStatus,
} from '../../../services/policyService';

export const ALL_POLICY_TYPES: PolicyType[] = [
  'TERMS_OF_SERVICE',
  'SELLER_TERMS',
  'BUYER_TERMS',
  'INSPECTOR_TERMS',
  'PRIVACY_POLICY',
];

export const ALL_POLICY_AUDIENCES: PolicyAudience[] = [
  'ALL_USERS',
  'BUYER',
  'SELLER',
  'INSPECTOR',
  'INSPECTION_CENTER',
  'STAFF',
];

export const ALL_POLICY_STATUSES: PolicyVersionStatus[] = [
  'ACTIVE',
  'DRAFT',
  'SCHEDULED',
  'SUPERSEDED',
  'ARCHIVED',
];

export const DEFAULT_AUDIENCE_FOR_TYPE: Record<PolicyType, PolicyAudience> = {
  TERMS_OF_SERVICE: 'ALL_USERS',
  PRIVACY_POLICY: 'ALL_USERS',
  SELLER_TERMS: 'SELLER',
  BUYER_TERMS: 'BUYER',
  INSPECTOR_TERMS: 'INSPECTOR',
};

export const STATUS_BADGE_CLASSES: Record<PolicyVersionStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-300',
  SCHEDULED: 'bg-amber-50 text-amber-800 border-amber-200',
  SUPERSEDED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  ARCHIVED: 'bg-zinc-100 text-zinc-600 border-zinc-300',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE_DRAFT: 'Tạo bản nháp',
  CLONE_DRAFT: 'Sao chép bản nháp',
  CLONE_FROM_VERSION: 'Sao chép từ bản cũ',
  UPDATE_DRAFT: 'Cập nhật bản nháp',
  DELETE_DRAFT: 'Xóa bản nháp',
  PUBLISH: 'Xuất bản ngay',
  AUTO_PUBLISH: 'Tự động xuất bản theo lịch',
  SCHEDULE: 'Đặt lịch xuất bản',
  CANCEL_SCHEDULE: 'Hủy lịch xuất bản',
  SUPERSEDE: 'Thay thế bản cũ',
  ARCHIVE: 'Lưu trữ phiên bản',
};

export function getAuditActionBadgeClass(action: string): string {
  const upper = String(action || '').toUpperCase();
  if (upper === 'PUBLISH' || upper === 'AUTO_PUBLISH') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (upper === 'SCHEDULE') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (upper === 'DELETE_DRAFT' || upper === 'ARCHIVE') {
    return 'bg-rose-50 text-rose-800 border-rose-200';
  }
  if (upper === 'SUPERSEDE' || upper === 'CANCEL_SCHEDULE') {
    return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

export function formatAdminDateTime(iso?: string | null): string {
  if (!iso) return '---';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '---';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalToIso(localVal: string): string | null {
  if (!localVal || !localVal.trim()) return null;
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function suggestNextVersion(currentVersion?: string | null): string {
  if (!currentVersion) return '1.0.0';
  const match = currentVersion.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return `${currentVersion.trim()}-draft`;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return `${major}.${minor + 1}.0`;
}

export function getPolicyTypeLabel(type?: PolicyType | string | null): string {
  if (!type) return '---';
  return POLICY_TYPE_LABELS[type as PolicyType] || type;
}

export function getPolicyAudienceLabel(audience?: PolicyAudience | string | null): string {
  if (!audience) return POLICY_AUDIENCE_LABELS.ALL_USERS;
  return POLICY_AUDIENCE_LABELS[audience as PolicyAudience] || audience;
}

export function getPolicyStatusLabel(status?: PolicyVersionStatus | string | null): string {
  if (!status) return '---';
  return POLICY_STATUS_LABELS[status as PolicyVersionStatus] || status;
}
