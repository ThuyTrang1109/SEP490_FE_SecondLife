import test from 'node:test';
import assert from 'node:assert/strict';
import { canManagePolicies } from '../services/policyService';
import { isSafeMarkdownHref } from '../components/policy/PolicyDocumentView';
import { translateApiError } from '../services/apiClient';
import { getRouteAccess, panelPaths, resolveAppRoute } from '../app/router/paths';

test('canManagePolicies enforces ADMIN role and ADMIN_CONFIG_MANAGE permission', () => {
  assert.equal(canManagePolicies(null), false);
  assert.equal(canManagePolicies({ role: 'buyer', roles: ['BUYER'] }), false);
  assert.equal(
    canManagePolicies({ role: 'staff', roles: ['STAFF'], permissions: ['ADMIN_CONFIG_MANAGE'] }),
    false
  );
  assert.equal(
    canManagePolicies({ role: 'admin', roles: ['ADMIN'], permissions: ['ADMIN_RBAC_MANAGE'] }),
    false
  );
  assert.equal(
    canManagePolicies({ role: 'admin', roles: ['ADMIN'], permissions: ['ADMIN_CONFIG_MANAGE'] }),
    true
  );
  assert.equal(
    canManagePolicies({
      role: 'admin',
      roles: ['ROLE_ADMIN'],
      authorities: [{ authority: 'ADMIN_CONFIG_MANAGE' }],
    }),
    true
  );
});

test('isSafeMarkdownHref permits safe links and blocks XSS schemes', () => {
  assert.equal(isSafeMarkdownHref('https://secondlife.vn/terms'), true);
  assert.equal(isSafeMarkdownHref('http://localhost:3000/terms-of-service'), true);
  assert.equal(isSafeMarkdownHref('mailto:support@secondlife.vn'), true);
  assert.equal(isSafeMarkdownHref('/terms-of-service'), true);

  assert.equal(isSafeMarkdownHref('javascript:alert(1)'), false);
  assert.equal(isSafeMarkdownHref('  JaVaScRiPt:alert(1)'), false);
  assert.equal(isSafeMarkdownHref('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMarkdownHref('vbscript:msgbox(1)'), false);
  assert.equal(isSafeMarkdownHref('//evil.example.com/phish'), false);
  assert.equal(isSafeMarkdownHref(''), false);
});

test('admin terms-of-service route resolves cleanly and blocks non-admin roles', () => {
  assert.equal(panelPaths.admin?.['terms-of-service'], '/admin/terms-of-service');
  const resolved = resolveAppRoute('/admin/terms-of-service', 'admin');
  assert.equal(resolved.tab, 'admin-dashboard');
  assert.equal(resolved.section, 'terms-of-service');
  assert.equal(resolved.role, 'admin');

  assert.equal(getRouteAccess(resolved, { role: 'admin', roles: ['ADMIN'] }), 'allowed');
  assert.equal(getRouteAccess(resolved, { role: 'staff', roles: ['STAFF'] }), 'unauthorized');
  assert.equal(getRouteAccess(resolved, { role: 'buyer', roles: ['BUYER'] }), 'unauthorized');
  assert.equal(getRouteAccess(resolved, null), 'login');
});

test('translateApiError translates policy enforcement and optimistic lock errors to Vietnamese', () => {
  const consentMsg = translateApiError('POLICY_ACCEPTANCE_REQUIRED');
  assert.match(consentMsg, /điều khoản bắt buộc/i);

  const lockMsg = translateApiError('Optimistic lock version mismatch');
  assert.match(lockMsg, /quản trị viên khác cập nhật/i);
});
