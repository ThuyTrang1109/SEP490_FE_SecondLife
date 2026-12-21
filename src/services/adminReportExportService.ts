import { getAccessToken, resolveApiUrl } from './apiClient';

export type ReportExportFormat = 'csv' | 'xlsx';

function parseDownloadFilename(contentDisposition: string | null, fallbackName: string): string {
  if (!contentDisposition) return fallbackName;
  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/["']/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/["']/g, '');
    }
  }
  const plainMatch = contentDisposition.match(/filename=([^;\n]+)/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim().replace(/["']/g, '');
  }
  return fallbackName;
}

function buildQuery(params: Record<string, string | boolean | number | undefined | null>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function downloadReportFile(endpoint: string, fallbackFileName: string): Promise<void> {
  const url = resolveApiUrl(endpoint);
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (url.includes('ngrok')) {
    headers['ngrok-skip-browser-warning'] = 'true';
  }

  const response = await fetch(url, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    let message = `Xuất báo cáo thất bại (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) {
        message = String(errJson.message);
      }
    } catch {
      // ignore non-json body
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const filename = parseDownloadFilename(response.headers.get('content-disposition'), fallbackFileName);
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const adminReportExportService = {
  exportOverviewReport(
    format: ReportExportFormat,
    params?: { fromMs?: number; toMs?: number; periodLabel?: string }
  ): Promise<void> {
    const query = buildQuery({
      format,
      from: params?.fromMs !== undefined ? new Date(params.fromMs).toISOString() : undefined,
      to: params?.toMs !== undefined ? new Date(params.toMs).toISOString() : undefined,
      periodLabel: params?.periodLabel,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    return downloadReportFile(
      `/api/v1/admin/reports/overview/export${query}`,
      `bao_cao_tong_quan_secondlife_${dateStamp}.${format}`
    );
  },

  exportOrdersReport(
    format: ReportExportFormat,
    params?: {
      status?: string;
      escrowStatus?: string;
      hasInspection?: boolean;
      search?: string;
    }
  ): Promise<void> {
    const query = buildQuery({
      format,
      status: params?.status && params.status !== 'ALL' ? params.status : undefined,
      escrowStatus: params?.escrowStatus && params.escrowStatus !== 'ALL' ? params.escrowStatus : undefined,
      hasInspection: params?.hasInspection,
      search: params?.search,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    return downloadReportFile(
      `/api/v1/admin/reports/orders/export${query}`,
      `bao_cao_don_hang_secondlife_${dateStamp}.${format}`
    );
  },

  exportWithdrawalsReport(
    format: ReportExportFormat,
    params?: { status?: string }
  ): Promise<void> {
    const query = buildQuery({
      format,
      status: params?.status && params.status !== 'ALL' ? params.status : undefined,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    return downloadReportFile(
      `/api/v1/admin/reports/withdrawals/export${query}`,
      `bao_cao_rut_tien_secondlife_${dateStamp}.${format}`
    );
  },

  exportSystemWalletReport(
    format: ReportExportFormat,
    params?: { type?: string; fundCategory?: string }
  ): Promise<void> {
    const query = buildQuery({
      format,
      type: params?.type,
      fundCategory: params?.fundCategory,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    return downloadReportFile(
      `/api/v1/admin/reports/system-wallet/export${query}`,
      `bao_cao_vi_he_thong_secondlife_${dateStamp}.${format}`
    );
  },

  exportInspectionsReport(
    format: ReportExportFormat,
    params?: { status?: string }
  ): Promise<void> {
    const query = buildQuery({
      format,
      status: params?.status && params.status !== 'ALL' ? params.status : undefined,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    return downloadReportFile(
      `/api/v1/admin/reports/inspections/export${query}`,
      `bao_cao_kiem_dinh_secondlife_${dateStamp}.${format}`
    );
  },
};
