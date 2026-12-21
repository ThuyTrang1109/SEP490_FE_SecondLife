import type { ShipmentBackend } from '../../types';
import { shippingService } from '../../services/shippingService';

export function extractShipmentsWithPackingEvidence(shipments: ShipmentBackend[]): ShipmentBackend[] {
  const byId = new Map<string, ShipmentBackend>();
  for (const shipment of shipments) {
    if (!shipment?.shipmentId) continue;
    const urls = shipment.packingEvidenceUrls;
    if (!Array.isArray(urls) || urls.length === 0) continue;
    byId.set(shipment.shipmentId, shipment);
  }
  return Array.from(byId.values());
}

export async function fetchOrderShipmentsMerged(orderId: string): Promise<ShipmentBackend[]> {
  const [orderRes, inspRes] = await Promise.allSettled([
    shippingService.getOrderShipments(orderId),
    shippingService.getInspectionShipments(orderId, { updateCache: false }),
  ]);
  const combined: ShipmentBackend[] = [
    ...(orderRes.status === 'fulfilled' && Array.isArray(orderRes.value) ? orderRes.value : []),
    ...(inspRes.status === 'fulfilled' && Array.isArray(inspRes.value) ? inspRes.value : []),
  ];
  const byId = new Map<string, ShipmentBackend>();
  for (const shipment of combined) {
    if (!shipment?.shipmentId) continue;
    const existing = byId.get(shipment.shipmentId);
    if (!existing || ((shipment.packingEvidenceUrls?.length ?? 0) > (existing.packingEvidenceUrls?.length ?? 0))) {
      byId.set(shipment.shipmentId, shipment);
    }
  }
  return Array.from(byId.values());
}

export function formatPackingLegLabel(leg?: string | null): string {
  switch (leg) {
    case 'SELLER_TO_BUYER':
      return 'Người bán → Người mua';
    case 'SELLER_TO_CENTER':
      return 'Người bán → Trung tâm kiểm định';
    case 'CENTER_TO_BUYER':
      return 'Trung tâm kiểm định → Người mua';
    case 'CENTER_TO_SELLER':
      return 'Trung tâm kiểm định → Hoàn trả Người bán';
    case 'BUYER_TO_SELLER':
      return 'Người mua → Hoàn hàng Người bán';
    default:
      return leg || 'Vận đơn vận chuyển';
  }
}
