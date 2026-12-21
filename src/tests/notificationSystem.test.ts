import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBackendNotificationForUser,
  isNotificationForUser,
  compareNotificationsNewestFirst,
  filterDuplicateLocalNotifications,
} from '../utils/notificationStorage';
import { normalizeNotificationItem } from '../services/notificationService';
import { NotificationItem } from '../types/notification';
import { UserProfile } from '../types';

test('isNotificationForUser strictly prevents seller notifications from appearing in buyer notifications', () => {
  const buyerUser: UserProfile = {
    id: 'user-buyer-123',
    name: 'Nguyen Hieu Tuan',
    email: 'buyer@example.com',
    role: 'buyer',
    roles: ['buyer'],
    verified: true,
  } as any;

  const sellerUser: UserProfile = {
    id: 'user-seller-456',
    name: 'Gian Hàng Verified Seller',
    email: 'seller@example.com',
    role: 'seller',
    roles: ['seller', 'buyer'],
    verified: true,
  } as any;

  // 1. Seller order notification generated upon checkout
  const sellerNotif: NotificationItem = {
    id: 'notif-seller-inspection-order-999',
    recipientId: 'user-seller-456',
    recipientRole: 'seller',
    title: 'Đơn đặt hàng mới cần xác nhận',
    message: 'Khách mua Nguyen Hieu Tuan vừa đặt mua sản phẩm "Máy Sấy Tóc Braun Silencio 1000 Model 4588 - Nguyên Zin" của bên seller. Vui lòng xác nhận đơn hàng!',
    type: 'INSPECTION_SELLER_REQUEST',
    referenceId: 'order-999',
    referenceType: 'INSPECTION_ORDER',
    actionUrl: '/seller/orders?filter=awaiting_pickup',
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:50:00.000Z',
    ...( { recipientName: 'Gian Hàng Verified Seller', recipientEmail: 'seller@example.com' } as any),
  };

  // Buyer MUST NOT see this notification
  assert.equal(isNotificationForUser(sellerNotif, buyerUser, 'buyer'), false);

  // Seller MUST see this notification
  assert.equal(isNotificationForUser(sellerNotif, sellerUser, 'seller'), true);

  // 2. Buyer order notification generated upon checkout
  const buyerNotif: NotificationItem = {
    id: 'notif-buyer-order-999',
    recipientId: 'user-buyer-123',
    recipientRole: 'buyer',
    title: 'Đặt đơn hàng thành công',
    message: 'Bạn đã đặt mua sản phẩm "Máy Sấy Tóc Braun Silencio 1000 Model 4588 - Nguyên Zin". Đang chờ Người bán xác nhận!',
    type: 'ORDER',
    referenceId: 'order-999',
    referenceType: 'ORDER',
    actionUrl: '/buyer/orders',
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:50:00.000Z',
  };

  // Buyer MUST see their own notification
  assert.equal(isNotificationForUser(buyerNotif, buyerUser, 'buyer'), true);

  // Seller MUST NOT see buyer's notification
  assert.equal(isNotificationForUser(buyerNotif, sellerUser, 'seller'), false);
});

test('isNotificationForUser blocks notifications with a different targetId', () => {
  const currentUser: UserProfile = {
    id: 'user-111',
    name: 'User One',
    email: 'user1@example.com',
    role: 'buyer',
    roles: ['buyer'],
    verified: true,
  } as any;

  const notifForOtherUser: NotificationItem = {
    id: 'notif-222',
    recipientId: 'user-222',
    title: 'Thông báo cá nhân',
    message: 'Nội dung riêng',
    type: 'SYSTEM',
    referenceId: null,
    referenceType: null,
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:50:00.000Z',
  };

  assert.equal(isNotificationForUser(notifForOtherUser, currentUser, 'buyer'), false);
});

test('compareNotificationsNewestFirst correctly sorts newest items to the top', () => {
  const notifOld: NotificationItem = {
    id: 'notif-1',
    title: 'Cũ hơn',
    message: '10 phút trước',
    type: 'SYSTEM',
    referenceId: null,
    referenceType: null,
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:00:00.000Z',
  };

  const notifNew: NotificationItem = {
    id: 'notif-2',
    title: 'Mới hơn',
    message: 'Vừa xong',
    type: 'SYSTEM',
    referenceId: null,
    referenceType: null,
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:10:00.000Z',
  };

  const notifSameTimeA: NotificationItem = {
    id: 'notif-a',
    title: 'Cùng giờ A',
    message: 'Vừa xong A',
    type: 'SYSTEM',
    referenceId: null,
    referenceType: null,
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:10:00.000Z',
  };

  const notifSameTimeB: NotificationItem = {
    id: 'notif-b',
    title: 'Cùng giờ B',
    message: 'Vừa xong B',
    type: 'SYSTEM',
    referenceId: null,
    referenceType: null,
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-11-18T08:10:00.000Z',
  };

  const list = [notifOld, notifNew];
  list.sort(compareNotificationsNewestFirst);

  // Newest should be index 0
  assert.equal(list[0].id, 'notif-2');
  assert.equal(list[1].id, 'notif-1');

  // Same time tie-breaking by ID descending ('notif-b' before 'notif-a')
  const tieList = [notifSameTimeA, notifSameTimeB];
  tieList.sort(compareNotificationsNewestFirst);
  assert.equal(tieList[0].id, 'notif-b');
  assert.equal(tieList[1].id, 'notif-a');
});

test('filterDuplicateLocalNotifications removes legacy local checkout notification when backend notification exists for same order', () => {
  const orderId = '174d553c-041a-47b0-8781-bc8f7aa6687c';
  const localDup: NotificationItem = {
    id: `notif-buyer-${orderId}`,
    title: 'Đặt đơn hàng thành công',
    message: 'Bạn đã đặt mua sản phẩm "Máy xay sinh tố". Đang chờ Người bán xác nhận!',
    type: 'ORDER',
    referenceId: orderId,
    referenceType: 'ORDER',
    actionUrl: `/buyer/orders/${orderId}`,
    isRead: false,
    readAt: null,
    createdAt: '2026-12-01T04:30:00.000Z',
  };
  const localOther: NotificationItem = {
    id: 'notif-local-other-1',
    title: 'Thông báo khác',
    message: 'Không trùng',
    type: 'SYSTEM',
    referenceId: 'other-ref',
    referenceType: 'SYSTEM',
    actionUrl: null,
    isRead: false,
    readAt: null,
    createdAt: '2026-12-01T04:29:00.000Z',
  };
  const backendNotif: NotificationItem = {
    id: '99999999-1111-2222-3333-444444444444',
    title: 'Đặt hàng thành công',
    message: `Đơn hàng #${orderId} cho sản phẩm 'Máy xay sinh tố' đã được tạo thành công và giữ tiền ký quỹ an toàn.`,
    type: 'ORDER',
    referenceId: orderId,
    referenceType: 'ORDER',
    actionUrl: `/buyer/orders/${orderId}`,
    isRead: false,
    readAt: null,
    createdAt: '2026-12-01T04:30:01.000Z',
  };

  const filtered = filterDuplicateLocalNotifications([localDup, localOther], [backendNotif]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'notif-local-other-1');
});

test('normalizeNotificationItem maps backend "read" property to "isRead"', () => {
  const fromBackendRead = normalizeNotificationItem({
    id: '111',
    title: 'Test',
    message: 'Msg',
    type: 'ORDER',
    read: true,
    createdAt: '2026-12-02T07:00:00Z',
  });
  assert.equal(fromBackendRead.isRead, true);

  const fromBackendUnread = normalizeNotificationItem({
    id: '222',
    title: 'Test 2',
    message: 'Msg 2',
    type: 'ORDER',
    read: false,
    createdAt: '2026-12-02T07:00:00Z',
  });
  assert.equal(fromBackendUnread.isRead, false);
});

test('isBackendNotificationForUser preserves backend INSPECTION and SYSTEM notifications for center, inspector, and admin', () => {
  const centerUser = {
    id: 'center-1',
    name: 'Trung_Tam_Kiem_Dinh_HCM',
    email: 'center@secondlife.com',
    role: 'inspection_center' as const,
    roles: ['INSPECTION_CENTER'],
    verified: true,
    walletBalance: 0,
  };
  const inspectorUser = {
    id: 'inspector-1',
    name: 'Kiem_Dinh_Vien_HCM',
    email: 'inspector@secondlife.com',
    role: 'inspector' as const,
    roles: ['INSPECTOR'],
    verified: true,
    walletBalance: 0,
  };
  const adminUser = {
    id: 'admin-1',
    name: 'System Administrator',
    email: 'admin@secondlife.com',
    role: 'admin' as const,
    roles: ['ADMIN'],
    verified: true,
    walletBalance: 0,
  };

  const backendInspectionNotif = normalizeNotificationItem({
    id: 'be-1',
    title: 'Đơn kiểm định mới được giao',
    message: 'Người bán đã bàn giao thiết bị đến trạm.',
    type: 'INSPECTION',
    referenceId: 'insp-123',
    referenceType: 'INSPECTION_ORDER',
    actionUrl: '/inspector-center/orders/insp-123',
    isRead: false,
    createdAt: '2026-12-19T11:00:00Z',
  });
  const backendSystemNotif = normalizeNotificationItem({
    id: 'be-2',
    title: 'Cập nhật hệ thống',
    message: 'Biểu mẫu checklist đã được duyệt.',
    type: 'SYSTEM',
    isRead: false,
    createdAt: '2026-12-19T11:05:00Z',
  });
  const otherUserNotif = normalizeNotificationItem({
    id: 'be-3',
    title: 'Thông báo tài khoản khác',
    message: 'Chỉ dành cho user khác',
    type: 'INSPECTION',
    recipientId: 'other-user-99',
    isRead: false,
    createdAt: '2026-12-19T11:10:00Z',
  });

  // Verify old local heuristic was indeed rejecting backend inspection notifications without recipient metadata
  assert.equal(isNotificationForUser(backendInspectionNotif, centerUser, 'inspection_center'), false);
  assert.equal(isNotificationForUser(backendInspectionNotif, inspectorUser, 'inspector'), false);
  assert.equal(isNotificationForUser(backendSystemNotif, adminUser, 'admin'), false);

  // Backend REST / STOMP notifications are scoped server-side and must pass unless recipientId mismatches
  assert.equal(isBackendNotificationForUser(backendInspectionNotif, centerUser), true);
  assert.equal(isBackendNotificationForUser(backendInspectionNotif, inspectorUser), true);
  assert.equal(isBackendNotificationForUser(backendSystemNotif, adminUser), true);
  assert.equal(isBackendNotificationForUser(otherUserNotif, centerUser), false);
});
