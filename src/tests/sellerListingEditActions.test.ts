import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SellerListingAvailabilityMenu } from '../components/listing/SellerListingAvailabilityMenu';
import { SellerListingEditActions } from '../components/listing/SellerListingEditActions';
import type { SellerListingActions } from '../types';

function renderActions(actions?: SellerListingActions) {
  const noop = () => {};
  return renderToStaticMarkup(createElement(SellerListingEditActions, {
    actions,
    lang: 'vi',
    onEdit: noop,
    onReclassify: noop,
  }));
}

test('draft editing is offered independently of shipping package updates', () => {
  const html = renderActions({ editContent: true, updateShippingPackage: false, reclassifyItem: false });
  assert.match(html, /Sửa tin đăng/);
  assert.doesNotMatch(html, /Cập nhật kiện hàng|Chọn lại loại thiết bị/);
});

test('published listing does not show package updates and only shows allowed reclassification', () => {
  const actions = { editContent: false, updateShippingPackage: true, reclassifyItem: false };
  const html = renderActions(actions);
  assert.doesNotMatch(html, /Cập nhật kiện hàng/);
  assert.doesNotMatch(html, /Sửa tin đăng|Chọn lại loại thiết bị/);
  assert.match(renderActions({ ...actions, reclassifyItem: true }), /Chọn lại loại thiết bị/);
});

test('availability menu offers pause, resume, or the reason a listing is locked', () => {
  const render = (status: string) => renderToStaticMarkup(createElement(SellerListingAvailabilityMenu, {
    status,
    lang: 'vi',
    busy: false,
    onChange: () => {},
  }));
  assert.match(render('ACTIVE'), /Tạm ngừng bán/);
  assert.match(render('INACTIVE'), /Mở bán lại/);
  assert.match(render('RESERVED'), /disabled=""/);
  assert.match(render('RESERVED'), /đang được giữ chỗ/);
  assert.equal(render('SOLD'), '');
});

test('locked and unverified listings have no edit buttons', () => {
  assert.equal(renderActions({ editContent: false, updateShippingPackage: false, reclassifyItem: false }), '');
  assert.equal(renderActions(), '');
});
