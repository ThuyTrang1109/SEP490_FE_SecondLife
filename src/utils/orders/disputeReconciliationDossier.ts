import type { ReportItemDto, ReportSubmissionResponse } from '../../services';
import type { ShipmentBackend } from '../../types';
import { userReportService } from '../../services/userReportService';
import { formatVND } from '../translations';
import { formatDisputeReason, LALAMOVE_STATUS_MAP, RESPONSIBLE_PARTY_MAP } from './orderDispute';
import { extractShipmentsWithPackingEvidence, formatPackingLegLabel } from './shipmentPackingEvidence';

export interface ResolvedDossierMedia {
  originalUrl: string;
  kind: 'IMAGE' | 'VIDEO' | 'ERROR';
  src?: string;
  expiresAt?: string;
  error?: string;
}

export interface BuildDisputeDossierParams {
  report: ReportItemDto;
  shipments: ShipmentBackend[];
  responses: ReportSubmissionResponse[];
  mediaMap: Map<string, ResolvedDossierMedia>;
  exportedAtIso?: string;
}

export function escapeDossierHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHrefOrSrc(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) {
    return escapeDossierHtml(trimmed);
  }
  return '';
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return escapeDossierHtml(iso);
  return escapeDossierHtml(new Date(parsed).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

async function resolveEvidenceItem(url: string): Promise<ResolvedDossierMedia> {
  if (/^(https?:\/\/)/i.test(url)) {
    const isVideo = /\.(mp4|webm|mov|mkv|avi|m4v)(\?.*)?$/i.test(url);
    return { originalUrl: url, kind: isVideo ? 'VIDEO' : 'IMAGE', src: url };
  }
  try {
    const view = await userReportService.loadPrivateEvidenceView(url);
    try {
      if (view.kind === 'IMAGE' && view.src.startsWith('blob:')) {
        const res = await fetch(view.src);
        const blob = await res.blob();
        const dataUrl = await blobToDataUrl(blob);
        return { originalUrl: url, kind: 'IMAGE', src: dataUrl };
      }
      return {
        originalUrl: url,
        kind: view.kind,
        src: view.src,
        expiresAt: view.expiresAt,
      };
    } finally {
      view.dispose();
    }
  } catch (err) {
    return {
      originalUrl: url,
      kind: 'ERROR',
      error: err instanceof Error ? err.message : 'Không tải được tệp bằng chứng',
    };
  }
}

function renderMediaCards(urls: string[], mediaMap: Map<string, ResolvedDossierMedia>, labelPrefix: string): string {
  if (!urls.length) {
    return '<p class="muted">Không có tệp đính kèm.</p>';
  }
  return `<div class="media-grid">${urls
    .map((url, idx) => {
      const resolved = mediaMap.get(url);
      const label = `${escapeDossierHtml(labelPrefix)} #${idx + 1}`;
      if (!resolved || resolved.kind === 'ERROR') {
        return `<div class="media-card">
          <div class="media-label">${label}</div>
          <div class="muted">${escapeDossierHtml(resolved?.error || 'Tệp bằng chứng riêng tư')}</div>
          <div class="mono">${escapeDossierHtml(url)}</div>
        </div>`;
      }
      const safeSrc = safeHrefOrSrc(resolved.src);
      if (resolved.kind === 'IMAGE' && safeSrc) {
        return `<div class="media-card">
          <div class="media-label">${label} (Ảnh)</div>
          <img src="${safeSrc}" alt="${label}" />
        </div>`;
      }
      return `<div class="media-card">
        <div class="media-label">${label} (Video)</div>
        ${safeSrc ? `<p><a href="${safeSrc}" target="_blank" rel="noreferrer">Mở / tải video bằng chứng</a></p>` : '<p class="muted">Chưa có liên kết phát video.</p>'}
        ${resolved.expiresAt ? `<div class="muted">Link phát có hiệu lực tới: ${formatDateTimeVi(resolved.expiresAt)}</div>` : ''}
      </div>`;
    })
    .join('')}</div>`;
}

export function buildDisputeDossierHtml({
  report,
  shipments,
  responses,
  mediaMap,
  exportedAtIso = new Date().toISOString(),
}: BuildDisputeDossierParams): string {
  const packingShipments = extractShipmentsWithPackingEvidence(shipments);
  const sellerResponses = responses.filter((r) => r.authorRole === 'SELLER');
  const buyerSupplements = responses.filter((r) => r.authorRole === 'BUYER');
  const responsibleLabel =
    RESPONSIBLE_PARTY_MAP[String(report.responsibleParty || '').toUpperCase()] ||
    report.responsibleParty ||
    'Chưa kết luận';

  const shipmentRowsHtml = shipments.length
    ? shipments
      .map((s) => {
        const trackingSafe = safeHrefOrSrc(s.shareLink);
        const podSafe = safeHrefOrSrc(s.podUrl);
        return `<tr>
            <td><strong>${escapeDossierHtml(formatPackingLegLabel(s.leg))}</strong><div class="mono">${escapeDossierHtml(s.orderCode ? `#${s.orderCode}` : s.shipmentId)}</div></td>
            <td>${escapeDossierHtml(LALAMOVE_STATUS_MAP[s.status] || s.status)}</td>
            <td>
              <div><strong>Gửi:</strong> ${escapeDossierHtml(s.senderName || '—')} (${escapeDossierHtml(s.senderPhone || '—')})</div>
              <div class="muted">${escapeDossierHtml(s.senderAddress || '—')}</div>
              <div style="margin-top:4px;"><strong>Nhận:</strong> ${escapeDossierHtml(s.receiverName || '—')} (${escapeDossierHtml(s.receiverPhone || '—')})</div>
              <div class="muted">${escapeDossierHtml(s.receiverAddress || '—')}</div>
            </td>
            <td>
              <div>Tạo: ${formatDateTimeVi(s.createdAt)}</div>
              <div>Giao: ${formatDateTimeVi(s.deliveredAt)}</div>
              <div>Cước: ${escapeDossierHtml(s.actualFee != null ? formatVND(s.actualFee) : s.quotedFee != null ? formatVND(s.quotedFee) : '—')}</div>
              ${trackingSafe ? `<div><a href="${trackingSafe}" target="_blank" rel="noreferrer">Link theo dõi vận đơn</a></div>` : ''}
              ${podSafe ? `<div><a href="${podSafe}" target="_blank" rel="noreferrer">Ảnh POD tài xế</a></div>` : ''}
            </td>
          </tr>`;
      })
      .join('')
    : '<tr><td colspan="4" class="muted">Chưa ghi nhận vận đơn vận chuyển trên đơn hàng này.</td></tr>';

  const packingBlocksHtml = packingShipments.length
    ? packingShipments
      .map(
        (ship) => `<div class="sub-box">
            <div class="sub-head">
              <strong>${escapeDossierHtml(formatPackingLegLabel(ship.leg))}${ship.orderCode ? ` • Mã vận đơn #${escapeDossierHtml(ship.orderCode)}` : ''}</strong>
              <span class="mono">Thời điểm đóng gói/tạo vận đơn: ${formatDateTimeVi(ship.createdAt)}</span>
            </div>
            ${renderMediaCards(ship.packingEvidenceUrls || [], mediaMap, 'Đóng gói')}
          </div>`,
      )
      .join('')
    : '<p class="muted">Không tìm thấy video/ảnh đóng gói trước khi tạo vận đơn.</p>';

  const sellerTextHtml = sellerResponses.length
    ? sellerResponses
      .map(
        (sr) => `<div class="sub-box">
            <div class="sub-head"><strong>Giải trình người bán</strong><span class="mono">${formatDateTimeVi(sr.createdAt)}</span></div>
            <p>${escapeDossierHtml(sr.description)}</p>
          </div>`,
      )
      .join('')
    : '<p class="muted">Người bán chưa gửi giải trình văn bản.</p>';

  const buyerSupplementsHtml = buyerSupplements.length
    ? buyerSupplements
      .map(
        (br) => `<div class="sub-box">
            <div class="sub-head"><strong>Bổ sung từ người mua</strong><span class="mono">${formatDateTimeVi(br.createdAt)}</span></div>
            <p>${escapeDossierHtml(br.description)}</p>
            ${renderMediaCards(br.evidenceUrls || [], mediaMap, 'Bổ sung')}
          </div>`,
      )
      .join('')
    : '';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hồ sơ đối soát tranh chấp #${escapeDossierHtml(report.id.slice(0, 8))}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 12px; line-height: 1.5; margin: 0; padding: 20px; background: #fff; }
    h1 { font-size: 17px; margin: 0 0 4px; color: #0f172a; text-transform: uppercase; }
    h2 { font-size: 13px; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1.5px solid #cbd5e1; color: #0f172a; text-transform: uppercase; }
    .header { border-bottom: 2px solid #24263e; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; gap: 16px; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #475569; word-break: break-all; }
    .muted { color: #64748b; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    .sub-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; margin-bottom: 10px; background: #fff; page-break-inside: avoid; }
    .sub-head { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; border-bottom: 1px solid #f1f5f9; padding-bottom: 5px; margin-bottom: 8px; }
    .media-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
    .media-card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; background: #f8fafc; break-inside: avoid; }
    .media-label { font-weight: 700; font-size: 11px; margin-bottom: 6px; }
    .media-card img { width: 100%; max-height: 180px; object-fit: contain; border-radius: 4px; background: #fff; }
    .sign-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; margin-top: 22px; page-break-inside: avoid; }
    .sign-box { border: 1px dashed #94a3b8; border-radius: 8px; padding: 12px; min-height: 82px; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Biên bản tổng hợp bằng chứng &amp; đối soát vận chuyển</h1>
      <div class="muted">Sàn giao dịch SecondLife • Tài liệu phục vụ đối soát nội bộ và làm việc với đơn vị vận chuyển</div>
    </div>
    <div style="text-align:right;">
      <div><strong>Hồ sơ:</strong> <span class="mono">#${escapeDossierHtml(report.id.slice(0, 8))}</span></div>
      <div class="muted">Xuất lúc: ${formatDateTimeVi(exportedAtIso)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><strong>Mã hồ sơ đầy đủ:</strong> <span class="mono">${escapeDossierHtml(report.id)}</span></div>
    <div><strong>Mã đơn hàng:</strong> <span class="mono">${escapeDossierHtml(report.orderId || 'N/A')}</span></div>
    <div><strong>Lý do khiếu nại:</strong> ${escapeDossierHtml(formatDisputeReason(report.reasonCode))}</div>
    <div><strong>Trạng thái hồ sơ:</strong> ${escapeDossierHtml(report.status)}</div>
    <div><strong>Bên chịu trách nhiệm:</strong> ${escapeDossierHtml(responsibleLabel)}</div>
    <div><strong>Thời điểm mở khiếu nại:</strong> ${formatDateTimeVi(report.createdAt)}</div>
    ${report.decisionReason ? `<div style="grid-column: 1 / -1;"><strong>Kết luận trọng tài:</strong> ${escapeDossierHtml(report.decisionReason)}</div>` : ''}
  </div>

  <h2>1. Thông tin vận đơn đối tác vận chuyển</h2>
  <table>
    <thead>
      <tr>
        <th style="width:22%;">Chặng &amp; Mã vận đơn</th>
        <th style="width:14%;">Trạng thái</th>
        <th style="width:36%;">Điểm lấy / Điểm giao</th>
        <th style="width:28%;">Thời gian, Cước &amp; Chứng từ</th>
      </tr>
    </thead>
    <tbody>${shipmentRowsHtml}</tbody>
  </table>

  <h2>2. Bằng chứng hàng nguyên vẹn trước khi giao tài xế (Đóng gói)</h2>
  ${packingBlocksHtml}
  ${sellerTextHtml}

  <h2>3. Bằng chứng &amp; nội dung khiếu nại từ Người mua</h2>
  <div class="sub-box">
    <div class="sub-head"><strong>Mô tả khiếu nại ban đầu</strong><span class="mono">${formatDateTimeVi(report.createdAt)}</span></div>
    <p>${escapeDossierHtml(report.description)}</p>
    ${renderMediaCards(report.evidenceUrls || [], mediaMap, 'Khui hàng')}
  </div>
  ${buyerSupplementsHtml}

  <h2>4. Xác nhận đối soát với đơn vị vận chuyển</h2>
  <div class="sign-grid">
    <div class="sign-box">
      <strong>Đại diện Vận hành SecondLife (Staff)</strong>
      <div class="muted" style="margin-top:4px;">(Ký, ghi rõ họ tên &amp; ngày đối soát)</div>
    </div>
    <div class="sign-box">
      <strong>Đại diện Đối tác vận chuyển / Trạm</strong>
      <div class="muted" style="margin-top:4px;">(Xác nhận tiếp nhận hồ sơ khiếu nại #${escapeDossierHtml(report.id.slice(0, 8))})</div>
    </div>
  </div>
</body>
</html>`;
}

export async function prepareDisputeDossier({
  report,
  shipments,
  responses,
}: Omit<BuildDisputeDossierParams, 'mediaMap' | 'exportedAtIso'>): Promise<{
  html: string;
  filename: string;
  unresolvedCount: number;
}> {
  const uniqueUrls = new Set<string>();
  (report.evidenceUrls || []).forEach((u) => u && uniqueUrls.add(u));
  responses.forEach((r) => (r.evidenceUrls || []).forEach((u) => u && uniqueUrls.add(u)));
  shipments.forEach((s) => (s.packingEvidenceUrls || []).forEach((u) => u && uniqueUrls.add(u)));

  const resolvedEntries = await Promise.all(
    Array.from(uniqueUrls).map(async (url) => [url, await resolveEvidenceItem(url)] as const),
  );
  const mediaMap = new Map<string, ResolvedDossierMedia>(resolvedEntries);
  const unresolvedCount = resolvedEntries.filter(([, item]) => item.kind === 'ERROR').length;

  return {
    html: buildDisputeDossierHtml({ report, shipments, responses, mediaMap }),
    filename: `ho-so-doi-soat-${report.id.slice(0, 8)}.html`,
    unresolvedCount,
  };
}
