import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractShipmentsWithPackingEvidence,
  formatPackingLegLabel,
} from '../utils/orders/shipmentPackingEvidence';
import { PACKING_EVIDENCE_WARNING_TEXT } from '../components/shipping/PackingEvidenceSection';
import {
  buildDisputeDossierHtml,
  type ResolvedDossierMedia,
} from '../utils/orders/disputeReconciliationDossier';

test('extractShipmentsWithPackingEvidence keeps unique shipments that carry packing evidence', () => {
  const result = extractShipmentsWithPackingEvidence([
    {
      shipmentId: 'ship-1',
      orderId: 'ord-1',
      leg: 'SELLER_TO_BUYER',
      orderCode: 'LLM-1',
      status: 'READY_TO_PICK',
      providerStatus: 'ASSIGNING_DRIVER',
      expectedDeliveryTime: null,
      deliveredAt: null,
      packingEvidenceUrls: ['/api/v1/reports/evidence/11111111-1111-1111-1111-111111111111'],
    },
    {
      shipmentId: 'ship-2',
      orderId: 'ord-1',
      leg: 'BUYER_TO_SELLER',
      orderCode: 'LLM-2',
      status: 'READY_TO_PICK',
      providerStatus: 'ASSIGNING_DRIVER',
      expectedDeliveryTime: null,
      deliveredAt: null,
      packingEvidenceUrls: [],
    },
    {
      shipmentId: 'ship-1',
      orderId: 'ord-1',
      leg: 'SELLER_TO_BUYER',
      orderCode: 'LLM-1',
      status: 'PICKED',
      providerStatus: 'PICKED_UP',
      expectedDeliveryTime: null,
      deliveredAt: null,
      packingEvidenceUrls: ['/api/v1/reports/evidence/11111111-1111-1111-1111-111111111111'],
    },
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].shipmentId, 'ship-1');
  assert.equal(formatPackingLegLabel(result[0].leg), 'Người bán → Người mua');
  assert.equal(formatPackingLegLabel('CENTER_TO_BUYER'), 'Trung tâm kiểm định → Người mua');
  assert.match(PACKING_EVIDENCE_WARNING_TEXT, /tranh chấp/i);
  assert.match(PACKING_EVIDENCE_WARNING_TEXT, /trách nhiệm sẽ thuộc về bên sai/i);
});

test('buildDisputeDossierHtml renders Lalamove shipment, packing evidence, buyer claim, seller response, and escapes HTML', () => {
  const mediaMap = new Map<string, ResolvedDossierMedia>([
    [
      'https://cdn.example.com/pack.jpg',
      {
        originalUrl: 'https://cdn.example.com/pack.jpg',
        kind: 'IMAGE',
        src: 'data:image/png;base64,iVBORw0KGgo=',
      },
    ],
    [
      '/api/v1/reports/evidence/video-1',
      {
        originalUrl: '/api/v1/reports/evidence/video-1',
        kind: 'VIDEO',
        src: 'https://signed.example.com/pack.mp4',
        expiresAt: '2026-12-19T12:00:00Z',
      },
    ],
  ]);

  const html = buildDisputeDossierHtml({
    report: {
      id: 'rep-12345678-abcd',
      orderId: 'ord-9988',
      reasonCode: 'DAMAGED',
      description: 'Hàng vỡ góc <script>alert(1)</script>',
      status: 'IN_REVIEW',
      responsibleParty: 'CARRIER',
      evidenceUrls: [],
      createdAt: '2026-12-19T10:00:00Z',
    } as any,
    shipments: [
      {
        shipmentId: 'ship-1',
        orderId: 'ord-9988',
        leg: 'CENTER_TO_BUYER',
        orderCode: 'LLM-8899',
        status: 'DELIVERED',
        senderName: 'Trung tâm HCM',
        senderPhone: '0281112223',
        senderAddress: 'Quận 1, TP.HCM',
        receiverName: 'Nguyen Van A',
        receiverPhone: '0901234567',
        receiverAddress: 'Quận 7, TP.HCM',
        packingEvidenceUrls: [
          'https://cdn.example.com/pack.jpg',
          '/api/v1/reports/evidence/video-1',
        ],
        createdAt: '2026-12-19T08:00:00Z',
      } as any,
    ],
    responses: [
      {
        id: 'resp-1',
        authorRole: 'SELLER',
        description: 'Shop đã chèn xốp 3 lớp <img src=x onerror=alert(2)>',
        evidenceUrls: [],
        createdAt: '2026-12-19T11:00:00Z',
      } as any,
    ],
    mediaMap,
    exportedAtIso: '2026-12-19T11:30:00Z',
  });

  assert.match(html, /#LLM-8899/);
  assert.match(html, /Trung tâm kiểm định → Người mua/);
  assert.match(html, /data:image\/png;base64,iVBORw0KGgo=/);
  assert.match(html, /https:\/\/signed\.example\.com\/pack\.mp4/);
  assert.match(html, /Hàng vỡ góc &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Shop đã chèn xốp 3 lớp &lt;img src=x onerror=alert\(2\)&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});
