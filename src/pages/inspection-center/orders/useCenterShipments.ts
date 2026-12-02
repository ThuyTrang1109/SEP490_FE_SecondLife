import { useState, useEffect, useRef, type RefObject } from 'react';
import { shippingService, InspectionOrderDto, ApiError, isUserIdle, notificationWsClient } from '../../../services';
import { UserProfile, ShipmentBackend } from '../../../types';
import { dialogService } from '../../../utils/dialogService';
import { notifyInspectionCashConfirmed } from '../../../utils/inspectionCashShipping';
import {
  canBookCenterBuyerDelivery,
  canBookCenterReturn,
  canReadCenterInspectionShipments,
  getHubBuyerShipmentLabel,
  getLatestInboundShipment,
  getLatestInspectionShipment,
  hasCenterReceivedInbound,
  isPaidHubBuyerDelivery,
  isShipmentInterrupted,
  getHubReturnProgress,
  getHubReturnState,
  isHubReturnCase,
  shouldTrackInboundShipment,
  shouldSyncHubReturnOnOpen,
} from '../../../utils/inspectionCenterData';
import { INBOUND_SHIPMENT_CONCURRENCY } from './shipmentTrackingConfig';
import type { useCenterOrders } from './useCenterOrders';
import { getOrderBuyerAddress, getOrderBuyerPhone, getOrderHubAddress, getOrderHubName } from '../dispatch/orderContacts';

interface Options {
  currentUser: UserProfile | null | undefined;
  loadingShipmentsRef: RefObject<boolean>;
  loadOrders: ReturnType<typeof useCenterOrders>['loadOrders'];
  showNotice: (msg: string) => void;
  showOrderShipments: boolean;
  isDispatchTab: boolean;
  trackedOrders: ReturnType<typeof useCenterOrders>['trackedOrders'];
}

export function useCenterShipments({ currentUser, loadingShipmentsRef, loadOrders, showNotice, showOrderShipments, isDispatchTab, trackedOrders }: Options) {
  const [deniedShipmentOrders, setDeniedShipmentOrders] = useState<ReadonlySet<string>>(new Set());
  const [inboundShipments, setInboundShipments] = useState<ReadonlyMap<string, ShipmentBackend>>(new Map());
  const [buyerShipments, setBuyerShipments] = useState<ReadonlyMap<string, ShipmentBackend | null>>(new Map());
  const [bookingBuyerOrderId, setBookingBuyerOrderId] = useState<string | null>(null);
  const bookingBuyerOrderRef = useRef<string | null>(null);
  const buyerBookingVersion = useRef(0);
  const buyerBookingRequestIds = useRef(new Map<string, string>());
  const [hubReturns, setHubReturns] = useState<ReadonlyMap<string, ReturnType<typeof getHubReturnState>>>(new Map());
  const [bookingReturnId, setBookingReturnId] = useState<string | null>(null);
  const [returnQuoteOrder, setReturnQuoteOrder] = useState<InspectionOrderDto | null>(null);
  const returnBookingRef = useRef<string | null>(null);
  const returnBookingVersion = useRef(0);
  const returnRequestIds = useRef(new Map<string, string>());
  const [expandedInboundOrderId, setExpandedInboundOrderId] = useState<string | null>(null);
  const [expandedReturnOrderId, setExpandedReturnOrderId] = useState<string | null>(null);
  const [expandedBuyerOrderId, setExpandedBuyerOrderId] = useState<string | null>(null);

  const isOrderReceivedAtHub = (order: InspectionOrderDto) =>
    hasCenterReceivedInbound(order, inboundShipments.get(order.id));

  useEffect(() => {
    if (!showOrderShipments && !isDispatchTab) return;
    const shipmentOrders = showOrderShipments ? trackedOrders : trackedOrders.filter(shouldTrackInboundShipment);

    const trackedIds = new Set(trackedOrders.map((order) => order.id));
    setInboundShipments((previous) => {
      const current = new Map([...previous].filter(([id]) => trackedIds.has(id)));
      return current.size === previous.size ? previous : current;
    });
    setBuyerShipments((previous) => {
      const current = new Map([...previous].filter(([id]) => trackedIds.has(id)));
      return current.size === previous.size ? previous : current;
    });
    setHubReturns((previous) => new Map([...previous].filter(([id]) => trackedIds.has(id))));
    if (shipmentOrders.length === 0 || document.hidden || isUserIdle()) return;

    const controller = new AbortController();
    let nextIndex = 0;
    loadingShipmentsRef.current = true;

    const readShipments = async () => {
      while (!controller.signal.aborted && nextIndex < shipmentOrders.length) {
        const order = shipmentOrders[nextIndex++];
        const orderId = order.id;
        if (deniedShipmentOrders.has(orderId)) continue;
        const bookingVersion = buyerBookingVersion.current;
        const returnVersion = returnBookingVersion.current;
        const modalRequest = shipmentModalRequestRef.current;
        let shipments: ShipmentBackend[];
        try {
          shipments = await shippingService.getInspectionShipments(orderId, {
            signal: controller.signal,
            isBackground: true,
          });
        } catch (error) {
          // Preserve the last known status during transient errors.
          if (!(error instanceof ApiError) || ![401, 403, 404].includes(error.status)) continue;
          if (!controller.signal.aborted) {
            if (error.status === 403) setDeniedShipmentOrders((previous) => new Set(previous).add(orderId));
            setHubReturns((previous) => {
              const current = new Map(previous);
              current.delete(orderId);
              return current;
            });
            setBuyerShipments((previous) => {
              const current = new Map(previous);
              current.delete(orderId);
              return current;
            });
            setInboundShipments((previous) => {
              const current = new Map(previous);
              current.delete(orderId);
              return current;
            });
          }
          continue;
        }
        if (controller.signal.aborted) return;

        if (isHubReturnCase(order) && returnVersion === returnBookingVersion.current) {
          setHubReturns((previous) => new Map(previous).set(orderId, getHubReturnState(shipments, order.status)));
          if (returnModalOrderIdRef.current === orderId && modalRequest === shipmentModalRequestRef.current) {
            setInspectionShipments(shipments.filter((shipment) => shipment.leg === 'CENTER_TO_SELLER'));
          }
        }

        const shipment = getLatestInboundShipment(shipments);
        if (isPaidHubBuyerDelivery(order) && bookingVersion === buyerBookingVersion.current) {
          const delivery = getLatestInspectionShipment(shipments, 'CENTER_TO_BUYER');
          setBuyerShipments((previous) => {
            const existing = previous.get(orderId);
            if (previous.has(orderId) && existing?.shipmentId === delivery?.shipmentId &&
              existing?.status === delivery?.status && existing?.providerStatus === delivery?.providerStatus &&
              existing?.orderCode === delivery?.orderCode) return previous;
            return new Map(previous).set(orderId, delivery);
          });
        }
        setInboundShipments((previous) => {
          const existing = previous.get(orderId);
          if (existing?.shipmentId === shipment?.shipmentId &&
            existing?.status === shipment?.status &&
            existing?.providerStatus === shipment?.providerStatus &&
            existing?.cashPayerId === shipment?.cashPayerId &&
            existing?.cashConfirmedAt === shipment?.cashConfirmedAt &&
            existing?.orderCode === shipment?.orderCode) return previous;

          const current = new Map(previous);
          if (shipment) current.set(orderId, shipment);
          else current.delete(orderId);
          return current;
        });
      }
    };

    void Promise.all(Array.from(
      { length: Math.min(INBOUND_SHIPMENT_CONCURRENCY, shipmentOrders.length) },
      readShipments,
    )).finally(() => {
      if (!controller.signal.aborted) loadingShipmentsRef.current = false;
    });
    return () => {
      controller.abort();
      loadingShipmentsRef.current = false;
    };
    // A denied ID is skipped on the next polling round without restarting other reads in this one.
  }, [showOrderShipments, isDispatchTab, trackedOrders]);

  // Inspection Shipment Modal State (GET/POST /api/v1/inspection-orders/{inspectionId}/shipments)
  const [shipmentModalOrder, setShipmentModalOrder] = useState<InspectionOrderDto | null>(null);
  const returnModalOrderIdRef = useRef<string | null>(null);
  const shipmentModalRequestRef = useRef(0);
  const shipmentSyncRequests = useRef(new Map<string, Promise<ShipmentBackend>>());
  const [syncingShipments, setSyncingShipments] = useState<ReadonlySet<string>>(new Set());
  const [inspectionShipments, setInspectionShipments] = useState<ShipmentBackend[]>([]);
  const [isLoadingShipments, setIsLoadingShipments] = useState(false);
  const [hasLoadedShipmentModal, setHasLoadedShipmentModal] = useState(false);
  const [shipmentError, setShipmentError] = useState<string | null>(null);
  const [shipmentSuccess, setShipmentSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!shipmentModalOrder) return;
    const orderId = shipmentModalOrder.id;
    const controller = new AbortController();
    const unsubscribe = notificationWsClient.subscribeListener((notification) => {
      if (notification.type !== 'SHIPPING' || notification.referenceType !== 'INSPECTION_ORDER' ||
          notification.referenceId !== orderId) return;
      void shippingService.getInspectionShipments(orderId, { signal: controller.signal, isBackground: true })
        .then((latest) => {
          if (controller.signal.aborted) return;
          setInspectionShipments((previous) => previous.map((shipment) =>
            latest.find((item) => item.shipmentId === shipment.shipmentId) ?? shipment));
        })
        .catch(() => {
          if (!controller.signal.aborted) setShipmentError('Không tải được trạng thái vận đơn mới nhất.');
        });
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [shipmentModalOrder]);
  const handleBookReturn = async (order: InspectionOrderDto, maxReturnFee: number): Promise<string | null> => {
    const state = hubReturns.get(order.id);
    if (returnBookingRef.current || !canBookCenterReturn(order, currentUser?.id, currentUser?.role, state)) {
      return 'Đơn hiện chưa sẵn sàng để đặt chuyến trả.';
    }

    returnBookingRef.current = order.id;
    setBookingReturnId(order.id);
    try {
      const isInterrupted = isShipmentInterrupted(state?.shipment);
      const key = `hub_return_request_${order.id}_${state?.shipment?.shipmentId || 'first'}${isInterrupted ? `_retry_${state?.shipment?.status || 'interrupted'}` : ''}`;
      let requestId = returnRequestIds.current.get(key);
      if (!requestId) {
        try { requestId = localStorage.getItem(key) || undefined; } catch { }
        requestId ||= crypto.randomUUID();
        returnRequestIds.current.set(key, requestId);
        try { localStorage.setItem(key, requestId); } catch { }
      }

      returnBookingVersion.current++;
      try {
        const shipment = await shippingService.createInspectionShipment(order.id, { requestId, leg: 'CENTER_TO_SELLER', maxReturnFee });
        setHubReturns((previous) => new Map(previous).set(order.id, { received: true, shipment }));
        if (['CANCELLED', 'FAILED'].includes(shipment.status)) {
          return shipment.lastError || getHubReturnProgress(shipment).label;
        }
        setReturnQuoteOrder(null);
        showNotice(getHubReturnProgress(shipment).label);
        return null;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Không tạo được vận đơn trả người bán.';
        return error instanceof ApiError && error.status === 403
          ? 'Trung tâm không phụ trách đơn hoặc tài khoản thiếu quyền.'
          : error instanceof ApiError && error.status === 409 && /vượt.*dự phòng/i.test(message)
            ? 'Cước chiều về vượt khoản dự phòng đã thu, cần xử lý chênh lệch trước khi đặt chuyến.'
            : message;
      } finally {
        try {
          const shipments = await shippingService.getInspectionShipments(order.id);
          try {
            if (Array.isArray(shipments) && shipments.length > 0) {
              localStorage.setItem(`sl_order_shipments_${order.id}`, JSON.stringify(shipments));
              localStorage.setItem(`order_shipments_${order.id}`, JSON.stringify(shipments));
            }
          } catch { }
          returnBookingVersion.current++;
          setHubReturns((previous) => new Map(previous).set(order.id, getHubReturnState(shipments, order.status)));
        } catch { }
        await loadOrders(true);
      }
    } finally {
      returnBookingRef.current = null;
      setBookingReturnId(null);
    }
  };

  const handleBookBuyerDelivery = async (order: InspectionOrderDto) => {
    const previousShipment = buyerShipments.get(order.id);
    if (bookingBuyerOrderRef.current || !canBookCenterBuyerDelivery(order, currentUser?.id, previousShipment)) return;
    const modalRequest = shipmentModalRequestRef.current;
    bookingBuyerOrderRef.current = order.id;
    setBookingBuyerOrderId(order.id);
    try {
      const hubAddress = getOrderHubAddress(order, currentUser);
      const hubName = getOrderHubName(order, currentUser);
      const buyerAddress = getOrderBuyerAddress(order);
      const buyerName = order.buyerName || 'Nguyen Hieu Tuan';
      const buyerPhone = getOrderBuyerPhone(order);

      const confirmed = await dialogService.confirm(
        `Xác nhận tạo vận đơn Lalamove giao “${order.postTitle || 'sản phẩm'}” theo báo giá đã thanh toán qua Escrow?`,
        {
          title: 'Giao hàng từ trung tâm kiểm định đến người mua',
          confirmText: 'Tạo vận đơn',
          cancelText: 'Hủy bỏ',
          routeDetails: {
            originTitle: 'Điểm lấy hàng (Từ trung tâm kiểm định)',
            originName: hubName,
            originAddress: hubAddress,
            destinationTitle: 'Điểm giao hàng (Đến Người mua)',
            destinationName: buyerPhone ? `${buyerName} (${buyerPhone})` : buyerName,
            destinationAddress: buyerAddress,
          },
        },
      );
      if (!confirmed) return;

      // Keep the same request ID if a submission needs to be retried.
      const key = `hub_delivery_request_${order.id}_${previousShipment?.shipmentId || 'first'}`;
      let requestId = buyerBookingRequestIds.current.get(key);
      if (!requestId) {
        try { requestId = sessionStorage.getItem(key) || undefined; } catch { }
        requestId ||= crypto.randomUUID();
        buyerBookingRequestIds.current.set(key, requestId);
        try { sessionStorage.setItem(key, requestId); } catch { }
      }

      const shipment = await shippingService.createInspectionShipment(order.id, {
        requestId,
        leg: 'CENTER_TO_BUYER',
      });
      buyerBookingVersion.current++;
      setBuyerShipments((previous) => new Map(previous).set(order.id, shipment));
      if (shipmentModalOrder?.id === order.id && modalRequest === shipmentModalRequestRef.current) {
        setInspectionShipments((previous) => [
          shipment,
          ...previous.filter((item) => item.leg === 'CENTER_TO_BUYER' && item.shipmentId !== shipment.shipmentId),
        ]);
      }
      try {
        const raw = localStorage.getItem(`sl_order_shipments_${order.id}`) || localStorage.getItem(`order_shipments_${order.id}`);
        const parsed = raw ? JSON.parse(raw) : [];
        const updated = Array.isArray(parsed) ? [shipment, ...parsed.filter((s: any) => s.shipmentId !== shipment.shipmentId)] : [shipment];
        localStorage.setItem(`sl_order_shipments_${order.id}`, JSON.stringify(updated));
        localStorage.setItem(`order_shipments_${order.id}`, JSON.stringify(updated));
      } catch { }
      showNotice(shipment.orderCode
        ? `Đã tạo vận đơn giao người mua #${shipment.orderCode}`
        : getHubBuyerShipmentLabel(shipment));
    } catch (error) {
      void dialogService.error(error instanceof Error ? error.message : 'Không tạo được vận đơn giao người mua.');
    } finally {
      bookingBuyerOrderRef.current = null;
      setBookingBuyerOrderId(null);
    }
  };

  const handleSyncCenterShipment = async (orderId: string, shipment: ShipmentBackend, modalRequest: number) => {
    const shipmentId = shipment.shipmentId;
    if (!shipment.orderCode || !shipmentId) return;
    let pending = shipmentSyncRequests.current.get(shipmentId);
    if (!pending) {
      setSyncingShipments((previous) => new Set(previous).add(shipmentId));
      pending = shippingService.syncShipment(shipmentId).then((synced) => {
        if (synced?.shipmentId !== shipmentId) throw new Error('Máy chủ chưa trả về vận đơn đã đồng bộ.');

        if (shipment.leg === 'CENTER_TO_SELLER') {
          if (!shipment.cashConfirmedAt && synced.cashConfirmedAt) notifyInspectionCashConfirmed();
          returnBookingVersion.current++;
          setHubReturns((previous) => {
            const state = previous.get(orderId);
            return state?.shipment?.shipmentId === shipmentId
              ? new Map(previous).set(orderId, { ...state, shipment: synced }) : previous;
          });
          if (synced.status === 'DELIVERED') void loadOrders(true);
        } else if (shipment.leg === 'CENTER_TO_BUYER') {
          buyerBookingVersion.current++;
          setBuyerShipments((previous) => previous.get(orderId)?.shipmentId === shipmentId
            ? new Map(previous).set(orderId, synced) : previous);
        } else if (shipment.leg === 'SELLER_TO_CENTER') {
          setInboundShipments((previous) => previous.get(orderId)?.shipmentId === shipmentId
            ? new Map(previous).set(orderId, synced) : previous);
        }
        return synced;
      }).finally(() => {
        shipmentSyncRequests.current.delete(shipmentId);
        setSyncingShipments((previous) => {
          const next = new Set(previous);
          next.delete(shipmentId);
          return next;
        });
      });
      shipmentSyncRequests.current.set(shipmentId, pending);
    }

    setShipmentError(null);
    setShipmentSuccess(null);
    try {
      const synced = await pending;
      if (modalRequest !== shipmentModalRequestRef.current) return;
      setInspectionShipments((previous) => previous.map((item) => item.shipmentId === shipmentId ? { ...item, ...synced } : item));
      setShipmentSuccess(shipment.leg === 'CENTER_TO_SELLER'
        ? `Đã đồng bộ Lalamove · ${getHubReturnProgress(synced).label}` : 'Đã đồng bộ trạng thái từ Lalamove.');
    } catch (error) {
      if (modalRequest !== shipmentModalRequestRef.current) return;
      const reason = error instanceof Error ? error.message : '';
      setShipmentError(reason ? `Không đồng bộ được vận đơn Lalamove. ${reason}` : 'Không đồng bộ được vận đơn Lalamove.');
    }
  };

  const closeShipmentModal = () => {
    returnModalOrderIdRef.current = null;
    shipmentModalRequestRef.current++;
    setShipmentModalOrder(null);
  };

  const handleOpenShipmentModal = async (
    ord: InspectionOrderDto,
    targetLeg?: 'SELLER_TO_CENTER' | 'CENTER_TO_BUYER' | 'CENTER_TO_SELLER',
  ) => {
    const request = ++shipmentModalRequestRef.current;
    const returnDelivery = isHubReturnCase(ord);
    returnModalOrderIdRef.current = null;
    setShipmentModalOrder(ord);
    setInspectionShipments([]);
    setHasLoadedShipmentModal(false);
    setShipmentError(null);
    setShipmentSuccess(null);

    if (!canReadCenterInspectionShipments(ord, currentUser?.id)) {
      setShipmentError('Trung tâm chưa có quyền xem vận đơn của đơn kiểm định này.');
      setIsLoadingShipments(false);
      return;
    }

    if (returnDelivery) returnModalOrderIdRef.current = ord.id;
    const buyerDelivery = isPaidHubBuyerDelivery(ord);
    setIsLoadingShipments(true);
    try {
      const list = await shippingService.getInspectionShipments(ord.id);
      if (request !== shipmentModalRequestRef.current) return;
      const leg = targetLeg ?? (returnDelivery ? 'CENTER_TO_SELLER' : buyerDelivery ? 'CENTER_TO_BUYER' : 'SELLER_TO_CENTER');
      let matchingShipments = list.filter((shipment) => shipment.leg === leg);

      if (matchingShipments.length === 0) {
        if (leg === 'SELLER_TO_CENTER') {
          const cachedInbound = inboundShipments.get(ord.id);
          if (cachedInbound) matchingShipments = [cachedInbound];
        } else if (leg === 'CENTER_TO_BUYER') {
          const cachedBuyer = buyerShipments.get(ord.id);
          if (cachedBuyer) matchingShipments = [cachedBuyer];
        } else if (leg === 'CENTER_TO_SELLER') {
          const cachedReturn = hubReturns.get(ord.id)?.shipment;
          if (cachedReturn) matchingShipments = [cachedReturn];
        }
      }

      setInspectionShipments(matchingShipments);
      if (returnDelivery) {
        const returnState = getHubReturnState(list, ord.status);
        setHubReturns((previous) => new Map(previous).set(ord.id, returnState));
        if (shouldSyncHubReturnOnOpen(returnState.shipment)) {
          void handleSyncCenterShipment(ord.id, returnState.shipment, request);
        }
      } else if (buyerDelivery) {
        setBuyerShipments((previous) => new Map(previous).set(ord.id, getLatestInspectionShipment(list, 'CENTER_TO_BUYER')));
      }
      const inbound = getLatestInboundShipment(list);
      if (inbound) {
        setInboundShipments((previous) => new Map(previous).set(ord.id, inbound));
      }
      setHasLoadedShipmentModal(true);
    } catch (error) {
      if (request === shipmentModalRequestRef.current) setShipmentError(error instanceof Error ? error.message : 'Không tải được vận đơn kiểm định.');
    } finally {
      if (request === shipmentModalRequestRef.current) setIsLoadingShipments(false);
    }
  };

  return {
    bookingBuyerOrderId,
    bookingReturnId,
    buyerShipments,
    closeShipmentModal,
    deniedShipmentOrders,
    expandedBuyerOrderId,
    expandedInboundOrderId,
    expandedReturnOrderId,
    handleBookBuyerDelivery,
    handleBookReturn,
    handleOpenShipmentModal,
    handleSyncCenterShipment,
    hasLoadedShipmentModal,
    hubReturns,
    inboundShipments,
    inspectionShipments,
    isLoadingShipments,
    isOrderReceivedAtHub,
    returnQuoteOrder,
    setDeniedShipmentOrders,
    setExpandedBuyerOrderId,
    setExpandedInboundOrderId,
    setExpandedReturnOrderId,
    setReturnQuoteOrder,
    setShipmentError,
    setShipmentSuccess,
    shipmentError,
    shipmentModalOrder,
    shipmentModalRequestRef,
    shipmentSuccess,
    syncingShipments,
  };
}
