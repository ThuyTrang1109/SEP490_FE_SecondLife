import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSystemMessage } from '../services/chatService';
import { canBuyChatOffer, getChatPostStatusBadge, getChatProductActions, hasBlockingNegotiationForNewOffer, resolveCancelledOfferCopy, resolveChatPostStatus, resolveChatTradeActionGuards } from '../utils/chatProduct';

const acceptedOffer = { status: 'ACCEPTED', price: 5000000, negotiationId: '5a0d1fc4-390d-4c32-8c1c-079b07dfa708' } as const;

test('a paid negotiation stays in chat history and cannot reopen checkout', () => {
  const payload = { ...acceptedOffer, type: 'OFFER', status: 'COMPLETED' };
  const offer = parseSystemMessage(`SYSTEM: ${JSON.stringify(payload)}`).offer;

  assert.equal(offer?.status, 'COMPLETED');
  assert.equal(offer?.price, acceptedOffer.price);
  assert.equal(canBuyChatOffer('ACTIVE', offer!), false);
});

test('a stale accepted card cannot open checkout for a sold or payment-pending post', () => {
  assert.equal(canBuyChatOffer('SOLD', acceptedOffer), false);
  assert.equal(canBuyChatOffer('PAYMENT_PENDING', acceptedOffer), false);
});

test('an accepted offer remains usable while the item is available or reserved for the deal', () => {
  assert.equal(canBuyChatOffer('ACTIVE', acceptedOffer), true);
  const heldForDeal = resolveChatPostStatus('RESERVED', 'RESERVED');
  assert.equal(canBuyChatOffer(heldForDeal, acceptedOffer), true);
  assert.equal(getChatProductActions(heldForDeal, acceptedOffer.price).canBuy, false);
  assert.equal(canBuyChatOffer('ACTIVE', { ...acceptedOffer, status: 'EXPIRED' }), false);
});

test('a current Hub return blocks checkout until the post is available again', () => {
  for (const status of [resolveChatPostStatus('RETURNING', 'ACTIVE'), resolveChatPostStatus('RESERVED', 'RETURNING')]) {
    assert.equal(getChatPostStatusBadge(status)?.label, 'Đang hoàn hàng về người bán');
    assert.equal(canBuyChatOffer(status, acceptedOffer), false);
  }
  assert.equal(canBuyChatOffer(resolveChatPostStatus('RESERVED', 'RESERVED'), acceptedOffer), true);
});

test('paused listing detail overrides stale chat status and disables trade actions', () => {
  const paused = resolveChatPostStatus('ACTIVE', 'INACTIVE');
  assert.equal(getChatPostStatusBadge(paused)?.label, 'Sản phẩm đang tạm ngừng bán');
  assert.deepEqual(getChatProductActions(paused, acceptedOffer.price), { canBuy: false, canNegotiate: false });
  assert.equal(canBuyChatOffer(paused, acceptedOffer), false);
  assert.equal(resolveChatPostStatus('INACTIVE', 'ACTIVE'), 'ACTIVE');
});

test('checkout requires a valid negotiation ID and a price agreement that is still in effect', () => {
  assert.equal(canBuyChatOffer('RESERVED', { ...acceptedOffer, negotiationId: 'seller-offer-local' }), false);
  assert.equal(canBuyChatOffer('RESERVED', { ...acceptedOffer, expiredAt: '2000-01-01T00:00:00Z' }), false);
});

test('cancelled offer explains automatic closure when another buyer paid or reserved first', () => {
  assert.deepEqual(resolveCancelledOfferCopy('SOLD', 'vi'), {
    title: 'Thỏa thuận giá đã tự động đóng',
    description: 'Sản phẩm đã được người mua khác thanh toán trước nên thỏa thuận này đã tự động đóng.',
  });
  assert.deepEqual(resolveCancelledOfferCopy('RESERVED', 'vi'), {
    title: 'Thỏa thuận giá đã tự động đóng',
    description: 'Sản phẩm đã được người mua khác đóng phí kiểm định giữ chỗ nên thỏa thuận này đã tự động đóng.',
  });
  assert.deepEqual(resolveCancelledOfferCopy('ACTIVE', 'vi'), {
    title: 'Đề xuất giá đã được hủy',
    description: 'Yêu cầu trả giá đã được hủy.',
  });
});

test('a historical COMPLETED offer does not block new negotiations once the post is ACTIVE again', () => {
  assert.equal(
    hasBlockingNegotiationForNewOffer('ACTIVE', [{ status: 'COMPLETED' }]),
    false,
  );
  assert.equal(
    hasBlockingNegotiationForNewOffer('SOLD', [{ status: 'COMPLETED' }]),
    true,
  );
  assert.equal(
    hasBlockingNegotiationForNewOffer('ACTIVE', [{ status: 'ACCEPTED', expiredAt: '2099-01-01T00:00:00Z' }]),
    true,
  );
  assert.equal(
    hasBlockingNegotiationForNewOffer('ACTIVE', [{ status: 'ACCEPTED', expiredAt: '2000-01-01T00:00:00Z' }]),
    false,
  );
});

test('trade action guards cross-lock pending offer and open inspection without hiding existing offer actions', () => {
  assert.deepEqual(
    resolveChatTradeActionGuards({
      postStatus: 'ACTIVE',
      hasActiveInspection: false,
      isReturningToSeller: false,
      hasPendingOffer: true,
    }),
    {
      isListingClosed: false,
      canOfferNewPrice: false,
      canProposeInspectionNow: false,
      inspectionBlockedByPendingOffer: true,
      offerBlockedByOpenInspection: false,
    },
  );

  assert.deepEqual(
    resolveChatTradeActionGuards({
      postStatus: 'ACTIVE',
      hasActiveInspection: true,
      isReturningToSeller: false,
      hasPendingOffer: false,
    }),
    {
      isListingClosed: false,
      canOfferNewPrice: false,
      canProposeInspectionNow: false,
      inspectionBlockedByPendingOffer: false,
      offerBlockedByOpenInspection: true,
    },
  );

  assert.deepEqual(
    resolveChatTradeActionGuards({
      postStatus: 'ACTIVE',
      hasActiveInspection: false,
      isReturningToSeller: false,
      hasPendingOffer: false,
    }),
    {
      isListingClosed: false,
      canOfferNewPrice: true,
      canProposeInspectionNow: true,
      inspectionBlockedByPendingOffer: false,
      offerBlockedByOpenInspection: false,
    },
  );
});
