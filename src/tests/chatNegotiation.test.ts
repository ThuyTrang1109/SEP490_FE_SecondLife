import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSystemMessage } from '../services/chatService';
import { canBuyChatOffer, getChatPostStatusBadge, getChatProductActions, resolveChatPostStatus } from '../utils/chatProduct';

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
