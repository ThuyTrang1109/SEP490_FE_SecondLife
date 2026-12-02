import { observeResourceChanges } from './services/observeResourceChanges';
import { isValidUUID, isSellerOfferId } from './utils/negotiationHelper';
import { getRoleLandingPath, getRouteAccess, getUserRoles, pathForTab, paths, resolveAppRoute, safeReturnPath } from './app/router/paths';
import { navigatePath, useBrowserLocation } from './app/router/browser';
import { RouteStatusPage } from './app/router/RouteStatusPage';
import React, { useState, lazy, Suspense, useRef, useCallback, useEffect } from 'react';
import { UserRole, Language, Listing, EscrowOrder, DisputeCase, UserProfile, UserCredit, ItemCategory, ConditionGrade, EscrowStatus, InspectionReport, InspectionProposalPrefillData, SellerPostDetailDto } from './types';
import { formatVND } from './utils/translations';
import { extractWardAndCity, getSavedSellerAddress, saveSellerAddress, cleanFullAddress, formatCombinedAddress } from './utils/addressUtils';
import { isPostRequiringInspection, setSystemHighValueThreshold } from './utils/listingInspection';
import { getSortableOrderTimestamp, getBoughtListingIds, markListingAsBought, markListingAsAvailable, reconcileBoughtListingIds, isOrderCancelledOrRefunded, isPostUnderInspectionOrReturning, getPostReturnStatus, getResolvedPostParcel, extractListingIdFromOrder, isOrderBelongingToSeller, isOrderBelongingToBuyer } from './utils/orderUtils';
import { getBuyerInspectionStage } from './utils/inspectionPurchase';
import { resolveCategoryAndItem, initCatalogCache, resolveOrderListing, resolveListingCategory, extractSellerOriginalPrice } from './utils/catalogCache';
import { translateSystemNotification } from './utils/systemNotificationTranslator';
import { useEscrowOrderFeed } from './hooks/orders/useEscrowOrderFeed';
import { readOrderFeedQuery } from './utils/escrowOrderFilters';
import { getPreListingInspection, orderFeedItemToRaw } from './services/orderFeedService';
import { mapEscrowOrder } from './utils/mapEscrowOrder';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HomePageView } from './pages/HomePageView';
import { MarketplaceView } from './pages/MarketplaceView';
import { AuthModal } from './components/modals/AuthModal';
import { VerifyEmailModal } from './components/modals/VerifyEmailModal';
import { LogoutConfirmModal } from './components/modals/LogoutConfirmModal';
import { SessionExpiredModal } from './components/modals/SessionExpiredModal';
import { RealtimeNotificationToast } from './components/common/RealtimeNotificationToast';
import { GlobalPopupModal } from './components/common/GlobalPopupModal';
import type { PolicyTabKey } from './components/modals/PolicyModal';
import { policyService, PolicyAcceptanceStatusDto, canManagePolicies } from './services/policyService';
import './utils/dialogService';
import { clearNotificationsOnLogout, saveScopedLocalNotification } from './utils/notificationStorage';
import { NotificationItem } from './types/notification';
import { canOpenOrderDispute } from './utils/orders/orderDispute';
import { notificationWsClient } from './services/notificationWsClient';
import { ShieldCheck, Sparkles, CheckCircle2, Store, AlertTriangle } from 'lucide-react';
import { authService, userService, topupService, walletService, orderService, inspectorService, negotiationService, postService, adminPostService, shippingService, sellerCreditService, chatService, getAccessToken, getRefreshToken, clearAuthTokens, getStoredUser, setStoredUser, isTokenExpired, isTokenExpiringSoon, recordUserActivity, resetActivityTimer, isUserIdle, refreshAccessToken, checkAndRenewSessionOnReturn, POLICY_ACCEPTANCE_REQUIRED_EVENT, ChatRoomDto } from './services';
import { inspectionCashConfirmedEvent } from './utils/inspectionCashShipping';

// Code-split heavy views via lazyWithRetry to prevent dynamic import fetch errors
const CreateListingView = lazyWithRetry(() => import('./pages/CreateListingView').then(m => ({ default: m.CreateListingView })), 'CreateListingView');
const SellerDashboardView = lazyWithRetry(() => import('./pages/SellerDashboardView').then(m => ({ default: m.SellerDashboardView })), 'SellerDashboardView');
const EscrowOrdersView = lazyWithRetry(() => import('./pages/EscrowOrdersView').then(m => ({ default: m.EscrowOrdersView })), 'EscrowOrdersView');
const InspectorPortalView = lazyWithRetry(() => import('./pages/InspectorPortalView').then(m => ({ default: m.InspectorPortalView })), 'InspectorPortalView');
const InspectionCenterDashboardView = lazyWithRetry(() => import('./pages/InspectionCenterDashboardView').then(m => ({ default: m.InspectionCenterDashboardView })), 'InspectionCenterDashboardView');
const StaffWorkspaceView = lazyWithRetry(() => import('./pages/StaffWorkspaceView').then(m => ({ default: m.StaffWorkspaceView })), 'StaffWorkspaceView');
const AdminDashboardView = lazyWithRetry(() => import('./pages/AdminDashboardView').then(m => ({ default: m.AdminDashboardView })), 'AdminDashboardView');
const InboxView = lazyWithRetry(() => import('./pages/InboxView').then(m => ({ default: m.InboxView })), 'InboxView');
const NotificationCenterView = lazyWithRetry(() => import('./pages/NotificationCenterView').then(m => ({ default: m.NotificationCenterView })), 'NotificationCenterView');
const BuyerInspectionDecisionView = lazyWithRetry(() => import('./pages/BuyerInspectionDecisionView').then(m => ({ default: m.BuyerInspectionDecisionView })), 'BuyerInspectionDecisionView');
const MyDisputesView = lazyWithRetry(() => import('./pages/MyDisputesView').then(m => ({ default: m.MyDisputesView })), 'MyDisputesView');
const UserWithdrawalHistoryPage = lazyWithRetry(() => import('./pages/UserWithdrawalHistoryPage').then(m => ({ default: m.UserWithdrawalHistoryPage })), 'UserWithdrawalHistoryPage');

// Code-split heavy modals via lazyWithRetry
const importListingDetail = () => import('./components/modals/ListingDetailModal').then(m => ({ default: m.ListingDetailModal }));
let listingDetailImport: ReturnType<typeof importListingDetail> | undefined;
const loadListingDetail = () => listingDetailImport ??= importListingDetail().catch((error) => {
  listingDetailImport = undefined;
  throw error;
});
const ListingDetailModal = lazyWithRetry(loadListingDetail, 'ListingDetailModal');
const CheckoutModal = lazyWithRetry(() => import('./components/modals/CheckoutModal').then(m => ({ default: m.CheckoutModal })), 'CheckoutModal');
const ChatModal = lazyWithRetry(() => import('./components/modals/ChatModal').then(m => ({ default: m.ChatModal })), 'ChatModal');
const ProfileDialog = lazyWithRetry(() => import('./components/modals/ProfileDialog').then(m => ({ default: m.ProfileDialog })), 'ProfileDialog');
const SellerRegistrationModal = lazyWithRetry(() => import('./components/modals/SellerRegistrationModal').then(m => ({ default: m.SellerRegistrationModal })), 'SellerRegistrationModal');
const TopUpModal = lazyWithRetry(() => import('./components/modals/TopUpModal').then(m => ({ default: m.TopUpModal })), 'TopUpModal');
const WithdrawalModal = lazyWithRetry(() => import('./components/modals/WithdrawalModal').then(m => ({ default: m.WithdrawalModal })), 'WithdrawalModal');
const PolicyModal = lazyWithRetry(() => import('./components/modals/PolicyModal').then(m => ({ default: m.PolicyModal })), 'PolicyModal');
const TermsOfServicePage = lazyWithRetry(() => import('./pages/TermsOfServicePage').then(m => ({ default: m.TermsOfServicePage })), 'TermsOfServicePage');
const MobileWithdrawalEvidenceUploadPage = lazyWithRetry(() => import('./pages/MobileWithdrawalEvidenceUploadPage').then(m => ({ default: m.MobileWithdrawalEvidenceUploadPage })), 'MobileWithdrawalEvidenceUploadPage');
const PolicyUpdateModal = lazyWithRetry(() => import('./components/modals/PolicyUpdateModal').then(m => ({ default: m.PolicyUpdateModal })), 'PolicyUpdateModal');
const SellerReviewsModal = lazyWithRetry(() => import('./components/modals/SellerReviewsModal').then(m => ({ default: m.SellerReviewsModal })), 'SellerReviewsModal');
const UserReportModal = lazyWithRetry(() => import('./components/modals/UserReportModal').then(m => ({ default: m.UserReportModal })), 'UserReportModal');

// In-memory quick lookup caches to avoid blocking synchronous localStorage disk I/O
const postCacheMap = new Map<string, Listing>();
const postTitleCacheMap = new Map<string, Listing>();

// Sleek loading fallback for lazy-loaded tabs
const ViewLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center min-h-[360px] py-16 px-4">
    <div className="w-10 h-10 rounded-full border-4 border-amber-200 border-t-[#c34c36] animate-spin" />
    <span className="mt-3 text-xs font-semibold text-slate-500 tracking-wider uppercase animate-pulse">
      Đang tải dữ liệu...
    </span>
  </div>
);

const VALID_MAIN_TABS = [
  'home',
  'marketplace',
  'seller-dashboard',
  'create-listing',
  'orders',
  'buyer-inspection-decision',
  'inspection-center',
  'inspection-hub',
  'staff-workspace',
  'admin-dashboard',
  'chat',
  'notifications',
  'disputes',
  'withdrawals'
] as const;

const TAB_STORAGE_KEY = 'secondlife_active_tab';

function getInitialActiveTab(): string {
  const role = getStoredUser()?.role || 'buyer';
  return resolveAppRoute(typeof window === 'undefined' ? '/' : window.location.href, role).tab;
}

export default function App() {
  const [lang, setLang] = useState<Language>('vi');
  const browserLocation = useBrowserLocation();
  React.useEffect(() => { document.body.classList.remove('dark'); }, []);

  // User Auth State - Isolated per browser/device via localStorage
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const token = getAccessToken();
    const stored = getStoredUser();
    if (!token || !stored) {
      return null;
    }
    return stored as UserProfile;
  });

  const hadSessionRef = React.useRef<boolean>(
    Boolean(getAccessToken() || getRefreshToken() || getStoredUser())
  );
  React.useEffect(() => {
    if (currentUser) {
      hadSessionRef.current = true;
    }
  }, [currentUser]);

  const [currentRole, setCurrentRole] = useState<UserRole>(() => {
    const token = getAccessToken();
    const stored = getStoredUser();
    return token && stored && stored.role ? stored.role : 'buyer';
  });

  const [isRestoringSession, setIsRestoringSession] = useState(() => Boolean(getAccessToken()));
  const currentUserId = currentUser?.id;
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;
  const isCenterAccount = currentUser?.role === 'inspection_center' || currentRole === 'inspection_center';
  const effectiveUser = currentUser || (getAccessToken() ? getStoredUser() : null);
  const effectiveRole = effectiveUser?.role || currentRole;
  const route = resolveAppRoute(browserLocation, effectiveRole);
  const routeAccess = getRouteAccess(route, effectiveUser, isRestoringSession);
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const ordersScope = `${currentUser?.id || ''}:${currentRole}`;
  const ordersScopeRef = useRef(ordersScope);
  ordersScopeRef.current = ordersScope;
  const activeTab = route.tab;
  const navigationRole = route.role && getUserRoles(effectiveUser).includes(route.role) ? route.role : effectiveRole;
  const setActiveTab = (value: React.SetStateAction<string>) => {
    const tab = typeof value === 'function' ? value(activeTab) : value;
    navigatePath(pathForTab(tab, navigationRole));
  };

  // Pending action after login (redirect or resume action)
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [pendingCheckoutItem, setPendingCheckoutItem] = useState<Listing | null>(null);
  const [createListingReturnTab, setCreateListingReturnTab] = useState<string>('marketplace');
  const [inspectionDecisionOrder, setInspectionDecisionOrder] = useState<EscrowOrder | null>(null);
  const [inspectionDecisionOrderId, setInspectionDecisionOrderId] = useState<string | null>(null);

  // Restore & verify session for THIS browser from Backend /me on startup/refresh
  React.useEffect(() => {
    let cancelled = false;
    const token = getAccessToken();
    const stored = getStoredUser();
    const hadInitialSession = hadSessionRef.current || Boolean(token || stored || getRefreshToken());

    if (token) {
      userService.getMyProfile().then(async (profile) => {
        if (cancelled) return;
        if (profile) {
          // Xác định vai trò người dùng để tránh gọi sai API chuyên biệt
          const roleUpperList = (profile.roles || []).map((r: string) => (r || '').toUpperCase());
          const isInternal = roleUpperList.some((r: string) =>
            ['INSPECTOR', 'ROLE_INSPECTOR', 'HUB_INSPECTOR', 'STAFF', 'ROLE_STAFF', 'ADMIN', 'ROLE_ADMIN', 'INSPECTION_CENTER', 'ROLE_INSPECTION_CENTER'].includes(r)
          );
          const isSeller = !isInternal && roleUpperList.some((r: string) => r === 'SELLER' || r === 'ROLE_SELLER');
          const isBuyer = !isInternal && !isSeller;

          // Lấy thông tin địa chỉ kho bưu tá / onboarding từ BE (Chỉ gọi cho Buyer hoặc Seller, tuyệt đối không gọi cho role nội bộ như Inspector/Admin/Staff)
          let pickupAddr: any = null;
          if (!isInternal && (isSeller || isBuyer)) {
            try {
              const tasks: Promise<any>[] = [shippingService.getSellerOnboarding()];
              if (isSeller) {
                tasks.push(shippingService.getPickupAddress());
              }
              const results = await Promise.allSettled(tasks);
              const obRes = results[0];
              const paRes = isSeller ? results[1] : null;
              if (paRes && paRes.status === 'fulfilled' && paRes.value?.address) {
                pickupAddr = paRes.value;
              } else if (obRes && obRes.status === 'fulfilled' && obRes.value?.pickupAddress) {
                pickupAddr = obRes.value.pickupAddress;
              }
            } catch (_) { }
          }

          if (cancelled) return;
          const fullPickup = pickupAddr
            ? [pickupAddr.address, pickupAddr.wardName, pickupAddr.provinceName].filter(Boolean).join(', ')
            : '';

          const stored = getStoredUser();
          const savedAddr = getSavedSellerAddress();

          const profileFullAddress = formatCombinedAddress(
            profile.streetAddress,
            profile.ward,
            profile.district,
            profile.province
          );

          const resolvedPickup = cleanFullAddress(
            fullPickup || (isSeller ? '' : stored?.pickupAddress || profileFullAddress || savedAddr?.address || '')
          );
          const resolvedAddress = cleanFullAddress(stored?.address || profileFullAddress || savedAddr?.address || '');
          const resolvedWard = stored?.wardName || pickupAddr?.wardName || profile.ward || savedAddr?.wardName || '';
          const resolvedProv = stored?.provinceName || pickupAddr?.provinceName || profile.province || savedAddr?.provinceName || '';

          if (isSeller && (fullPickup || resolvedPickup)) {
            saveSellerAddress(fullPickup || resolvedPickup, resolvedWard, resolvedProv);
          }

          const syncedUser: UserProfile = {
            id: profile.id,
            name: profile.fullName || profile.email,
            email: profile.email,
            role: (roleUpperList.includes('ADMIN') || roleUpperList.includes('ROLE_ADMIN'))
              ? 'admin'
              : (roleUpperList.includes('INSPECTION_CENTER') || roleUpperList.includes('ROLE_INSPECTION_CENTER'))
                ? 'inspection_center'
                : (roleUpperList.includes('INSPECTOR') || roleUpperList.includes('ROLE_INSPECTOR') || roleUpperList.includes('HUB_INSPECTOR'))
                  ? 'inspector'
                  : (roleUpperList.includes('STAFF') || roleUpperList.includes('ROLE_STAFF'))
                    ? 'staff'
                    : (roleUpperList.includes('SELLER') || roleUpperList.includes('ROLE_SELLER'))
                      ? 'seller'
                      : 'buyer',
            phone: profile.phone || '',
            address: resolvedAddress,
            pickupAddress: resolvedPickup,
            province: profile.province,
            district: profile.district,
            ward: profile.ward,
            streetAddress: profile.streetAddress,
            latitude: isSeller ? pickupAddr?.latitude : profile.latitude ?? stored?.latitude,
            longitude: isSeller ? pickupAddr?.longitude : profile.longitude ?? stored?.longitude,
            wardName: resolvedWard,
            provinceName: resolvedProv,
            avatar: profile.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=256',
            accountStatus: profile.accountStatus,
            kycStatus: (profile.roles?.includes('SELLER') || profile.roles?.includes('ROLE_SELLER')) ? 'verified' : 'unverified',
            emailVerified: Boolean(profile.emailVerified),
            roles: profile.roles,
            permissions: profile.permissions,
            trustScore:
              (profile as any).sellerReputation?.score !== undefined && (profile as any).sellerReputation?.score !== null
                ? Number((profile as any).sellerReputation.score)
                : stored?.trustScore,
            completedOrdersCount:
              (profile as any).sellerReputation?.goodTransactions !== undefined &&
              (profile as any).sellerReputation?.goodTransactions !== null
                ? Number((profile as any).sellerReputation.goodTransactions)
                : stored?.completedOrdersCount,
            sellerRating:
              Number((profile as any).sellerReputation?.evaluatedOrders ?? 0) > 0
                ? Math.max(
                    0,
                    Math.min(
                      5,
                      ((profile as any).sellerReputation?.transactionScore !== undefined &&
                      (profile as any).sellerReputation?.transactionScore !== null
                        ? Number((profile as any).sellerReputation.transactionScore)
                        : (Number((profile as any).sellerReputation?.goodTransactions ?? 0) /
                            Number((profile as any).sellerReputation.evaluatedOrders)) *
                          100) / 20
                    )
                  )
                : 0,
          };
          setCurrentUser(syncedUser);
          setCurrentRole(syncedUser.role);
          setStoredUser(syncedUser);
          if (isSeller) {
            saveSellerAddress(
              syncedUser.pickupAddress || syncedUser.address || '',
              syncedUser.wardName || syncedUser.ward || '',
              syncedUser.provinceName || syncedUser.province || ''
            );
          }

        } else {
          clearAuthTokens();
          setCurrentUser(null);
          setCurrentRole('buyer');
          hadSessionRef.current = false;
          if (hadInitialSession) {
            setIsSessionExpiredOpen(true);
            showToast(
              lang === 'vi'
                ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.'
                : 'Session expired. Please log in again.'
            );
          }
        }
      }).catch(() => {
        if (cancelled) return;
        clearAuthTokens();
        setCurrentUser(null);
        setCurrentRole('buyer');
        hadSessionRef.current = false;
        if (hadInitialSession) {
          setIsSessionExpiredOpen(true);
          showToast(
            lang === 'vi'
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.'
              : 'Session expired. Please log in again.'
          );
        }
      }).finally(() => {
        if (!cancelled) setIsRestoringSession(false);
      });
    } else {
      setIsRestoringSession(false);
      if (hadInitialSession) {
        clearAuthTokens();
        setCurrentUser(null);
        setCurrentRole('buyer');
        hadSessionRef.current = false;
        setIsSessionExpiredOpen(true);
        showToast(
          lang === 'vi'
            ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.'
            : 'Session expired. Please log in again.'
        );
      } else {
        clearAuthTokens();
        setCurrentUser(null);
        setCurrentRole('buyer');
      }
    }
    return () => { cancelled = true; };
  }, []);

  // The unauthorized_session listener was moved below state declarations to utilize toast and modal.

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [isSessionExpiredOpen, setIsSessionExpiredOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isSellerRegistrationModalOpen, setIsSellerRegistrationModalOpen] = useState(false);
  const [isVerifyEmailModalOpen, setIsVerifyEmailModalOpen] = useState(false);
  const [verifyEmailTarget, setVerifyEmailTarget] = useState('');
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isTopUpModalOpen, setIsTopUpModalOpen] = useState(false);
  const [topUpInitialTab, setTopUpInitialTab] = useState<'wallet' | 'packages'>('packages');
  const [isWithdrawalModalOpen, setIsWithdrawalModalOpen] = useState(false);
  const [withdrawalModalInitialTab, setWithdrawalModalInitialTab] = useState<'create' | 'history'>('create');
  const [focusedWithdrawalId, setFocusedWithdrawalId] = useState<string | null>(null);
  const [userCreditBalance, setUserCreditBalance] = useState<number>(500);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [checkoutNegotiationId, setCheckoutNegotiationId] = useState<string | undefined>(undefined);
  const [userCredit, setUserCredit] = useState<UserCredit>({
    postCredits: 10,
    valuationCredits: 0,
    chatCredits: 20,
  });

  const closeRouteModal = (fallback: string) => {
    const role = currentUser?.role || currentRole;
    const safeFallback = ['admin', 'inspector', 'inspection_center', 'staff'].includes(role) && (fallback === '/' || fallback === paths.products)
      ? getRoleLandingPath(role)
      : fallback;
    const previous = safeReturnPath(window.history.state?.returnPath || null);
    if (previous && previous !== browserLocation) {
      const targetRoute = resolveAppRoute(previous, role);
      if (getRouteAccess(targetRoute, currentUser) === 'allowed' && (!['admin', 'inspector', 'inspection_center'].includes(role) || previous !== '/')) {
        navigatePath(previous, { replace: true });
        return;
      }
    }
    navigatePath(safeFallback, { replace: true });
  };
  const openAuth = (mode: 'login' | 'register' | 'forgot' = 'login', returnTo?: string) => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
    const authPath = mode === 'register' ? '/register' : mode === 'forgot' ? '/forgot-password' : '/login';
    navigatePath(authPath + (returnTo ? `?redirect=${encodeURIComponent(returnTo)}` : ''), {
      state: { returnPath: browserLocation },
    });
  };
  const openProfile = () => {
    const { pathname, search, hash } = window.location;
    navigatePath(paths.profile, { state: { returnPath: `${pathname}${search}${hash}` } });
  };
  const openChat = (listing: Listing, action?: string, prefill?: InspectionProposalPrefillData) => {
    setSelectedListing(null);
    setChatListing(listing);
    setChatPredefinedRoomId(undefined);
    setChatPartnerName(listing.sellerName);
    setChatPartnerAvatar(listing.sellerAvatar);
    setChatRoom(undefined);
    const draft = prefill ? { ...prefill, postId: listing.id, buyerId: currentUser?.id } : null;
    setInspectionChatDraft(draft);
    if (draft) {
      try {
        sessionStorage.setItem(`secondlife_inspection_prefill_${listing.id}`, JSON.stringify(draft));
      } catch (e) {
        console.warn('Failed to save inspection prefill to sessionStorage:', e);
      }
    }
    const query = `?postId=${encodeURIComponent(listing.id)}${action ? `&action=${encodeURIComponent(action)}` : ''}${prefill?.centerId ? `&centerId=${encodeURIComponent(prefill.centerId)}` : ''
      }${prefill?.inspectionMethod ? `&method=${encodeURIComponent(prefill.inspectionMethod)}` : ''}${prefill?.buyerFeePercent != null ? `&buyerFeePercent=${prefill.buyerFeePercent}` : ''}${prefill?.feeSplit ? `&feeSplit=${encodeURIComponent(prefill.feeSplit)}` : ''
      }`;
    navigatePath(paths.chat(navigationRole) + query);
  };
  const openProduct = (listing: Listing, own = false) => {
    initialSellerDetail.current = null;
    setSelectedListing(listing);
    const adminPath = activeTab === 'admin-dashboard' && getUserRoles(currentUser).includes('admin');
    const target = own ? paths.sellerProduct(listing.id)
      : adminPath ? `/admin/products/${encodeURIComponent(listing.id)}` : paths.product(listing.id);
    navigatePath(target, {
      state: { returnPath: browserLocation },
    });
  };

  const closeProductDetail = () => {
    setSelectedListing(null);
    closeRouteModal(route.role === 'seller' ? '/seller/products' : route.role === 'admin' ? '/admin/products' : paths.products);
  };

  // Policy Modal & Active Session Policy Re-Acceptance State (supports multi-policy queue & HTTP 428 enforcement)
  const [isPolicyModalOpen, setIsPolicyModalOpen] = useState(false);
  const [policyInitialTab, setPolicyInitialTab] = useState<PolicyTabKey>('about');
  const [pendingPolicies, setPendingPolicies] = useState<PolicyAcceptanceStatusDto[]>([]);
  const [isPolicyUpdateModalOpen, setIsPolicyUpdateModalOpen] = useState(false);
  const [dismissedPolicyKey, setDismissedPolicyKey] = useState<string | null>(null);

  const isPureAdminUser = React.useMemo(() => {
    if (!currentUser) return false;
    const roles = getUserRoles(currentUser);
    return roles.includes('admin') && currentUser.role === 'admin';
  }, [currentUser]);

  const loadPendingMandatoryPolicies = React.useCallback(async () => {
    try {
      const pending = await policyService.getPendingPolicies();
      return pending.hasPendingMandatory && pending.pendingPolicies.length > 0
        ? pending.pendingPolicies
        : [];
    } catch {
      try {
        const status = await policyService.getAcceptanceStatus();
        return status.requiresAcceptance ? [status] : [];
      } catch {
        return [];
      }
    }
  }, []);

  React.useEffect(() => {
    if (!currentUserId || !getAccessToken() || isPureAdminUser) {
      setPendingPolicies([]);
      setIsPolicyUpdateModalOpen(false);
      return;
    }
    let cancelled = false;
    loadPendingMandatoryPolicies()
      .then((list) => {
        if (cancelled) return;
        setPendingPolicies(list);
        const key = list.map((p) => p.activePolicyVersionId).sort().join(',');
        if (list.length > 0 && dismissedPolicyKey !== key) {
          setIsPolicyUpdateModalOpen(true);
        } else {
          setIsPolicyUpdateModalOpen(false);
        }
      })
      .catch(() => {
        // Non-blocking: never interrupt restored session if status check transiently fails
      });
    return () => {
      cancelled = true;
    };
  }, [currentUserId, isPureAdminUser, dismissedPolicyKey, loadPendingMandatoryPolicies]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePolicyRequiredEvent = async (evt: Event) => {
      if (!currentUserId || !getAccessToken() || isPureAdminUser) return;
      const custom = evt as CustomEvent<{ pendingPolicies?: PolicyAcceptanceStatusDto[] }>;
      const fromEvent = Array.isArray(custom.detail?.pendingPolicies)
        ? custom.detail.pendingPolicies
        : [];
      setDismissedPolicyKey(null);
      if (fromEvent.length > 0) {
        setPendingPolicies(fromEvent);
        setIsPolicyUpdateModalOpen(true);
        return;
      }
      const freshList = await loadPendingMandatoryPolicies();
      if (freshList.length > 0) {
        setPendingPolicies(freshList);
        setIsPolicyUpdateModalOpen(true);
      }
    };
    window.addEventListener(POLICY_ACCEPTANCE_REQUIRED_EVENT, handlePolicyRequiredEvent as EventListener);
    return () => {
      window.removeEventListener(POLICY_ACCEPTANCE_REQUIRED_EVENT, handlePolicyRequiredEvent as EventListener);
    };
  }, [currentUserId, isPureAdminUser, loadPendingMandatoryPolicies]);

  // Load wallet balance from Backend
  const loadUserWallet = React.useCallback(async () => {
    if ((currentUser?.role || currentRole) === 'inspector') return;
    if (currentUserId && getAccessToken()) {
      try {
        const w = await walletService.getMyWallet();
        if (currentUserIdRef.current !== currentUserId) return;
        if (w && typeof w.balance === 'number') {
          setWalletBalance(w.balance);
          setCurrentUser((prev) => {
            if (!prev || prev.id !== currentUserId || (prev.walletBalanceVnd === w.balance && prev.walletBalance === w.balance)) return prev;
            return { ...prev, walletBalance: w.balance, walletBalanceVnd: w.balance };
          });
        }
      } catch (err) {
        console.warn('Could not load wallet from server:', err);
      }
    }
  }, [currentUserId, currentUser?.role, currentRole]);

  React.useEffect(() => {
    const refreshWallet = (e?: any) => {
      const detail = e?.detail;
      if (typeof detail?.balance === 'number') {
        setWalletBalance(detail.balance);
        setCurrentUser((prev) => {
          if (!prev) return prev;
          if (prev.walletBalance === detail.balance && prev.walletBalanceVnd === detail.balance) return prev;
          return { ...prev, walletBalance: detail.balance, walletBalanceVnd: detail.balance };
        });
        return;
      } else if (typeof detail?.deductAmount === 'number' && detail.deductAmount > 0) {
        setWalletBalance((prev) => Math.max(0, prev - detail.deductAmount));
        setCurrentUser((prev) => {
          if (!prev) return prev;
          const currentBal = prev.walletBalanceVnd ?? prev.walletBalance ?? 0;
          const newBal = Math.max(0, currentBal - detail.deductAmount);
          return { ...prev, walletBalance: newBal, walletBalanceVnd: newBal };
        });
        return;
      }
      void loadUserWallet();
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === inspectionCashConfirmedEvent || event.key === 'sl_wallet_last_updated') {
        refreshWallet();
      }
    };

    const stopWalletReconciliation = observeResourceChanges([], () => { void loadUserWallet(); });
    window.addEventListener(inspectionCashConfirmedEvent, refreshWallet);
    window.addEventListener('secondlife_wallet_updated', refreshWallet);
    window.addEventListener('wallet_balance_updated', refreshWallet);
    window.addEventListener('storage', handleStorage);
    return () => {
      stopWalletReconciliation();
      window.removeEventListener(inspectionCashConfirmedEvent, refreshWallet);
      window.removeEventListener('secondlife_wallet_updated', refreshWallet);
      window.removeEventListener('wallet_balance_updated', refreshWallet);
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadUserWallet]);

  // Fetch credit balance and wallet on load if user is logged in
  React.useEffect(() => {
    if (!isRestoringSession && currentUserId && getAccessToken()) {
      loadUserWallet();

      // Chỉ tài khoản Người bán (Seller) mới có và sử dụng credit
      const isSeller =
        currentRole === 'seller' ||
        currentUser?.role === 'seller';

      if (isSeller) {
        Promise.all([
          topupService.getMyCredit().catch(() => null),
          sellerCreditService.getCredits().catch(() => null)
        ])
          .then(([aiCreditObj, sellerCreditObj]) => {
            if (aiCreditObj || sellerCreditObj) {
              const merged: UserCredit = {
                postCredits: sellerCreditObj?.postCredits ?? (aiCreditObj as any)?.postCredits ?? 0,
                valuationCredits: sellerCreditObj?.valuationCredits ?? (aiCreditObj as any)?.valuationCredits ?? 0,
                chatCredits: sellerCreditObj?.chatCredits ?? (aiCreditObj as any)?.aiChatBalance ?? (aiCreditObj as any)?.chatCredits ?? 0,
              };
              setUserCredit(merged);
              if (aiCreditObj && typeof (aiCreditObj as any).balance === 'number') {
                setUserCreditBalance((aiCreditObj as any).balance);
              }
            }
          })
          .catch(() => { });
      }
    }
  }, [currentUserId, currentUser?.role, currentRole, isRestoringSession, loadUserWallet]);


  const handleConfirmLogout = () => {
    setIsSessionExpiredOpen(false);
    authService.logout().finally(() => {
      try {
        notificationWsClient.disconnect();
      } catch { }
      clearNotificationsOnLogout();
      clearAuthTokens();
      resetActivityTimer();
      setCurrentUser(null);
      setCurrentRole('buyer');
      setActiveTab('marketplace');
      setIsProfileDialogOpen(false);
      setOrders([]);

      // Xóa toàn bộ thông tin bài đăng nháp và cache đơn hàng dở dang của tài khoản để tránh rò rỉ sang tài khoản khác
      try {
        // Giữ lại center_inspection_orders cho trung tâm kiểm định, chỉ dọn cache bài nháp
        localStorage.removeItem('all_seller_posts_cache');
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (
            key &&
            (key.startsWith('create_listing_active_draft_') ||
              key === 'create_listing_active_draft' ||
              key.startsWith('order_listing_') ||
              key.startsWith('order_buyer_info_') ||
              key.startsWith('buyer_info_'))
          ) {
            localStorage.removeItem(key);
          }
        }
        sessionStorage.removeItem('create_listing_active_draft');
        sessionStorage.removeItem(TAB_STORAGE_KEY);
        sessionStorage.removeItem('secondlife_admin_active_tab');
        sessionStorage.removeItem('secondlife_staff_active_tab');
        sessionStorage.removeItem('secondlife_center_active_tab');
        sessionStorage.removeItem('secondlife_orders_filter_tab');
        sessionStorage.removeItem('secondlife_inspection_decision_order_id');
      } catch { }

      // Force a hard reload to ensure all memory states and third-party scripts are cleared
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.search = '';
        cleanUrl.hash = '';
        window.history.replaceState(null, '', paths.products);
      } catch (e) { }
      window.location.reload();
    });
  };

  // Helper to recover locally placed or cached orders from localStorage (strictly scoped to user)
  const getLocalStoredOrders = React.useCallback((targetUser?: UserProfile | null): EscrowOrder[] => {
    // If authenticated user, server database is authoritative; do not load mock local orders
    if (getAccessToken()) {
      return [];
    }
    const userToUse = targetUser || currentUser || (typeof getStoredUser === 'function' ? getStoredUser() : null);
    const activeUserId = userToUse?.id || (typeof window !== 'undefined' ? localStorage.getItem('user_id') : '') || '';
    if (!activeUserId && !userToUse?.name && !userToUse?.email) return [];

    const result: EscrowOrder[] = [];
    const seenIds = new Set<string>();

    const activeRole = userToUse?.role || currentRole;
    const isInspectionRole = Boolean(
      activeRole === 'inspection_center' ||
      activeRole === 'inspector' ||
      activeRole === 'admin'
    );

    // 1. Check recent_placed_orders and center_inspection_orders for the current user
    try {
      const activeUserName = (targetUser?.name || currentUser?.name || '').trim().toLowerCase();
      const activeUserEmail = (targetUser?.email || currentUser?.email || '').trim().toLowerCase();
      const raw = localStorage.getItem('recent_placed_orders');
      const rawCenter = localStorage.getItem('center_inspection_orders');
      const listRecent = raw ? JSON.parse(raw) : [];
      const listCenter = rawCenter ? JSON.parse(rawCenter) : [];
      const combined = [
        ...(Array.isArray(listCenter) ? listCenter : []),
        ...(Array.isArray(listRecent) ? listRecent : [])
      ];

      if (Array.isArray(combined)) {
        combined.forEach((o) => {
          if (o?.id && !seenIds.has(o.id)) {
            const isLocalConfirmed = typeof window !== 'undefined' && (
              localStorage.getItem(`order_receipt_confirmed_${o.id}`) === 'true'
            );
            const isLocalCancelled = typeof window !== 'undefined' && (
              localStorage.getItem(`order_cancellation_info_${o.id}`) !== null ||
              localStorage.getItem(`order_cancelled_${o.id}`) === 'true'
            );
            if (isLocalConfirmed || o.escrowStatus === 'RELEASED' || o.escrowStatus === 'COMPLETED_RELEASED' || (o as any).backendStatus === 'COMPLETED' || (o as any).status === 'COMPLETED') {
              o.escrowStatus = 'COMPLETED_RELEASED';
              o.backendStatus = 'COMPLETED';
              (o as any).status = 'COMPLETED';
              o.cancellationReasonCode = undefined;
              o.cancellationReason = undefined;
            } else if (isLocalCancelled || o.escrowStatus === 'REFUNDED_TO_BUYER' || o.backendStatus === 'CANCELLED' || (o as any).status === 'CANCELLED') {
              o.escrowStatus = 'REFUNDED_TO_BUYER';
              o.backendStatus = 'CANCELLED';
              (o as any).status = 'CANCELLED';
            }
            const isBuyer = Boolean(
              (o.buyerId && String(o.buyerId) === String(activeUserId)) ||
              (o.buyerId === 'buyer-current') ||
              (activeUserName && o.buyerName && o.buyerName.trim().toLowerCase() === activeUserName) ||
              (activeUserEmail && (o as any).buyerEmail && String((o as any).buyerEmail).trim().toLowerCase() === activeUserEmail)
            );
            const isSeller = Boolean(
              (o.sellerId && String(o.sellerId) === String(activeUserId)) ||
              (o.listing?.sellerId && String(o.listing.sellerId) === String(activeUserId)) ||
              (o.listing?.userId && String(o.listing.userId) === String(activeUserId)) ||
              (o.listing?.user?.id && String(o.listing.user.id) === String(activeUserId)) ||
              (activeUserName && o.sellerName && o.sellerName.trim().toLowerCase() === activeUserName) ||
              (activeUserName && o.listing?.sellerName && o.listing.sellerName.trim().toLowerCase() === activeUserName) ||
              (activeUserEmail && (o as any).sellerEmail && String((o as any).sellerEmail).trim().toLowerCase() === activeUserEmail) ||
              (activeUserEmail && (o.listing as any)?.sellerEmail && String((o.listing as any).sellerEmail).trim().toLowerCase() === activeUserEmail) 
            );
            const isInspectionOrder = Boolean(
              o.hasInspectionService ||
              o.inspectionMethod ||
              (o.inspectionFeeVnd && o.inspectionFeeVnd > 0) ||
              o.escrowStatus === 'AWAITING_INSPECTION' ||
              o.escrowStatus === 'INSPECTION_IN_PROGRESS' ||
              o.escrowStatus === 'INSPECTION_PASSED' ||
              o.status === 'CONFIRMED_PENDING_DISPATCH' ||
              o.status === 'WAITING_INSPECTION' ||
              o.backendStatus === 'CONFIRMED_PENDING_DISPATCH'
            );
            if (isBuyer || isSeller || (isInspectionRole && isInspectionOrder)) {
              if (o.listing) {
                o.listing = resolveOrderListing(o.listing);
              }
              seenIds.add(o.id);
              result.push(o);
            }
          }
        });
      }
    } catch { }

    result.sort((a, b) => {
      const timeA = getSortableOrderTimestamp(a);
      const timeB = getSortableOrderTimestamp(b);
      if (timeB !== timeA) return timeB - timeA;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });

    const seenOrderIds = new Set<string>();
    const deduplicatedResult = result.filter((o) => {
      const orderId = String(o.id || '');
      if (!orderId) return true;
      if (seenOrderIds.has(orderId)) {
        return false;
      }
      seenOrderIds.add(orderId);
      return true;
    });

    return deduplicatedResult;
  }, [currentUser?.id]);

  // Core Data State
  const [listings, setListings] = useState<Listing[]>([]);
  const [marketplaceRefreshVersion, setMarketplaceRefreshVersion] = useState(0);
  const [orders, setOrders] = useState<EscrowOrder[]>(() => {
    // Only use local stored orders if NO access token (guest/unauthenticated)
    // Authenticated users must load real orders from server to prevent status jumping and bleed
    if (getAccessToken()) {
      return [];
    }
    return getLocalStoredOrders(getStoredUser());
  });
  const [disputes, setDisputes] = useState<DisputeCase[]>([]);

  const listingsRef = useRef<Listing[]>(listings);
  listingsRef.current = listings;

  const ordersRef = useRef<EscrowOrder[]>(orders);
  ordersRef.current = orders;

  const lastListingsFetchRef = useRef<number>(0);
  const isFetchingListingsRef = useRef<boolean>(false);
  const lastOrdersFetchRef = useRef<number>(0);
  const pendingOrdersRef = useRef<{ scope: string; refresh: boolean } | null>(null);
  const lastOrdersScopeRef = useRef('');
  const refreshOrdersRef = useRef<(force?: boolean) => Promise<void>>(undefined);

  // Sync orders whenever logged-in user changes (prevents account order bleed)
  const prevUserIdRef = useRef<string | null>(currentUser?.id || null);
  React.useEffect(() => {
    const currentId = currentUser?.id || null;
    if (prevUserIdRef.current !== currentId) {
      prevUserIdRef.current = currentId;
      if (!currentId) {
        setOrders([]);
      } else if (getAccessToken()) {
        void refreshOrdersRef.current?.(true);
      } else {
        setOrders(getLocalStoredOrders(currentUser));
      }
    }
  }, [currentUser?.id, getLocalStoredOrders]);

  // Clean up stale mock orders from localStorage for authenticated users to avoid ghost badges
  React.useEffect(() => {
    if (getAccessToken() && typeof window !== 'undefined') {
      try {
        localStorage.removeItem('recent_placed_orders');
        localStorage.removeItem('my_seller_inspection_orders');
        localStorage.removeItem('all_orders_cache');
      } catch { }
    }
  }, [currentUser?.id]);

  // Load high-value inspection policy threshold from backend (đúng endpoint theo role)
  React.useEffect(() => {
    if (!currentUser) return;
    const roles = getUserRoles(currentUser);
    const canCallSellerEndpoint = roles.includes('seller');
    const canCallAdminEndpoint = !canCallSellerEndpoint && canManagePolicies(currentUser);
    if (!canCallSellerEndpoint && !canCallAdminEndpoint) return;

    let cancelled = false;
    const fetchPolicy = canCallSellerEndpoint
      ? inspectorService.getHighValueInspectionPolicy()
      : inspectorService.getAdminHighValueInspectionPolicy();

    fetchPolicy
      .then((p) => {
        if (!cancelled && p?.thresholdPrice && Number(p.thresholdPrice) > 0) {
          setSystemHighValueThreshold(Number(p.thresholdPrice));
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // Modals
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const initialSellerDetail = useRef<SellerPostDetailDto | null>(null);
  const [checkoutListing, setCheckoutListing] = useState<Listing | null>(null);
  const [checkoutAgreedPrice, setCheckoutAgreedPrice] = useState<number | undefined>(undefined);
  const [chatListing, setChatListing] = useState<Listing | null>(null);
  const [inspectionChatDraft, setInspectionChatDraft] = useState<InspectionProposalPrefillData | null>(null);
  const [chatPredefinedRoomId, setChatPredefinedRoomId] = useState<string | undefined>(undefined);
  const [chatPartnerName, setChatPartnerName] = useState<string | undefined>(undefined);
  const [chatPartnerAvatar, setChatPartnerAvatar] = useState<string | undefined>(undefined);
  const [chatRoom, setChatRoom] = useState<ChatRoomDto | undefined>(undefined);
  const [unreadChatsCount, setUnreadChatsCount] = useState<number>(0);
  const chatRoomsCacheRef = useRef<ChatRoomDto[]>([]);
  const [sellerReviewsModalData, setSellerReviewsModalData] = useState<{ sellerId: string; sellerName: string } | null>(null);
  const [reportingOrderForDispute, setReportingOrderForDispute] = useState<EscrowOrder | null>(null);

  // Flash Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    const translated = translateSystemNotification(msg);
    setToastMessage(translated);
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Listen for 401 Unauthorized session revocation events
  React.useEffect(() => {
    const handleUnauthorized = (e?: Event) => {
      const customEvt = e as CustomEvent<{ hadSession?: boolean; reason?: string }>;
      const hadUser = Boolean(
        customEvt?.detail?.hadSession ||
        hadSessionRef.current ||
        currentUser ||
        getAccessToken() ||
        getRefreshToken() ||
        getStoredUser()
      );
      const isCelebratingUpgrade = (() => {
        try { return sessionStorage.getItem('seller_upgrade_celebrating') === '1'; } catch { return false; }
      })();
      if (isCelebratingUpgrade) {
        return;
      }

      const isSellerUpgrade = (() => {
        try { return sessionStorage.getItem('seller_upgrade_relogin') === '1'; } catch { return false; }
      })();
      console.log('[App] Received unauthorized_session event! hadUser:', hadUser, 'isSellerUpgrade:', isSellerUpgrade, 'reason:', customEvt?.detail?.reason);
      clearAuthTokens();
      resetActivityTimer();
      setCurrentUser(null);
      setCurrentRole('buyer');
      hadSessionRef.current = false;

      if (isSellerUpgrade) {
        try { sessionStorage.removeItem('seller_upgrade_relogin'); } catch { }
        setIsSellerRegistrationModalOpen(false);
        setIsSessionExpiredOpen(false);
        navigatePath(paths.home);
        showToast(
          lang === 'vi'
            ? '🎉 Chúc mừng bạn đã đăng ký Người Bán thành công! Vui lòng đăng nhập lại để kích hoạt quyền Người Bán.'
            : '🎉 Congratulations! Your Seller registration is complete. Please log in again to activate Seller access.'
        );
        openAuth('login');
        return;
      }

      // Hiển thị modal và thông báo hết hạn phiên nếu trước đó người dùng có phiên đăng nhập
      if (hadUser) {
        setIsSessionExpiredOpen(true);
        showToast(
          lang === 'vi'
            ? 'Phiên đăng nhập đã hết hạn do không có hoạt động. Vui lòng đăng nhập lại.'
            : 'Session expired due to inactivity. Please log in again.'
        );
      }
    };
    window.addEventListener('unauthorized_session', handleUnauthorized);
    return () => window.removeEventListener('unauthorized_session', handleUnauthorized);
  }, [lang, currentUser]);

  // Idle Time & Token Watchdog (30-minute idle check + proactive JWT renewal for active users)
  React.useEffect(() => {
    // Record activity on mount and register user interaction listeners
    recordUserActivity(true);

    const handleUserInteraction = () => {
      recordUserActivity();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'click', 'scroll', 'touchstart', 'wheel'];
    events.forEach((evt) => {
      window.addEventListener(evt, handleUserInteraction, { passive: true });
    });

    // Lắng nghe khi người dùng quay lại tab (chuyển từ tab khác hoặc ứng dụng khác về)
    // Tự động làm mới token mượt mà nếu refreshToken còn hiệu lực (7 ngày), áp dụng đồng bộ cho cả Người mua & Người bán
    const handleTabActive = () => {
      if (document.visibilityState === 'visible' && currentUser) {
        checkAndRenewSessionOnReturn();
      }
    };
    document.addEventListener('visibilitychange', handleTabActive);
    window.addEventListener('focus', handleTabActive);

    const interval = setInterval(() => {
      if (!currentUser) return;

      const token = getAccessToken();
      const rToken = getRefreshToken();

      // If user has no tokens at all, nothing to watch
      if (!token && !rToken) return;

      // Check if user has been inactive/idle for >= 30 minutes (1,800,000 ms)
      if (isUserIdle(30 * 60 * 1000)) {
        console.log('[App] User inactive for 30 minutes. Session expired.');
        window.dispatchEvent(new Event('unauthorized_session'));
        return;
      }

      // User is actively using the system: proactively refresh token if expiring within 60 seconds
      if (token && isTokenExpiringSoon(token, 60)) {
        console.log('[App] User is actively using the system. Seamlessly renewing JWT token.');
        refreshAccessToken().then((newToken) => {
          if (!newToken && isTokenExpired(token)) {
            console.log('[App] Refresh token rejected or expired on BE. Revoking session.');
            window.dispatchEvent(new Event('unauthorized_session'));
          }
        });
      }
    }, 10000);

    return () => {
      clearInterval(interval);
      events.forEach((evt) => {
        window.removeEventListener(evt, handleUserInteraction);
      });
      document.removeEventListener('visibilitychange', handleTabActive);
      window.removeEventListener('focus', handleTabActive);
    };
  }, [currentUser]);

  // Auth Guard Helper
  const protectedTabs = ['create-listing', 'seller-dashboard', 'orders', 'inspection-hub', 'inspection-center', 'admin-dashboard', 'staff-workspace', 'chat', 'notifications', 'disputes', 'withdrawals', 'profile'];

  const requireAuth = (onSuccessAction?: () => void, customMsg?: string): boolean => {
    if (!currentUser) {
      openAuth('login', browserLocation);
      showToast(
        customMsg || (lang === 'vi'
          ? 'Vui lòng đăng nhập để tiếp tục thực hiện hành động này.'
          : 'Please log in to proceed.')
      );
      return false;
    }
    onSuccessAction?.();
    return true;
  };

  const handleTabChange = (tab: string) => {
    if (protectedTabs.includes(tab) && !currentUser) {
      setPendingTab(tab);
      const returnTo = ['orders', 'chat', 'notifications', 'disputes'].includes(tab) ? `/${tab}` : pathForTab(tab, 'buyer');
      navigatePath(`/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (tab === 'create-listing') {
      if (currentUser && ['admin', 'inspector', 'inspection_center'].includes(currentUser.role)) {
        showToast(lang === 'vi'
          ? 'Tài khoản Quản trị viên và Kỹ sư Hub không được đăng ký làm Người Bán.'
          : 'Admin and Inspector roles cannot register as sellers.');
        return;
      }
      if (currentUser && currentUser.role !== 'seller' && currentUser.role !== 'staff') {
        setIsSellerRegistrationModalOpen(true);
        return;
      }
    }

    if (tab === 'wallet') {
      setIsTopUpModalOpen(true);
      return;
    }

    if (['about', 'rules', 'terms', 'privacy', 'security', 'info'].includes(tab)) {
      showToast('Nội dung Điều khoản, Quy chế hoạt động và Chính sách bảo mật của Sàn SecondLife đã được niêm yết và bảo vệ bởi quỹ ký quỹ Escrow.');
      return;
    }

    if (checkoutListing) {
      const closedListingId = checkoutListing?.id;
      if (closedListingId) {
        markListingAsAvailable(String(closedListingId));
        reconcileBoughtListingIds();
      }
      setCheckoutListing(null);
      setCheckoutAgreedPrice(undefined);
      setCheckoutNegotiationId(undefined);
    }

    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNotificationNavigate = React.useCallback((actionUrl: string | null, notification?: NotificationItem) => {
    if (!actionUrl) { navigatePath(pathForTab('notifications', currentRole)); return; }
    const target = new URL(actionUrl, window.location.origin);
    if (target.origin !== window.location.origin) return;
    const isWithdrawalNotification =
      notification?.referenceType === 'WALLET_WITHDRAWAL' ||
      target.pathname === '/admin/withdrawals' ||
      target.pathname === '/staff/withdrawals' ||
      target.pathname.startsWith('/wallet/withdrawals');
    if (isWithdrawalNotification) {
      if (currentRole === 'staff') {
        navigatePath('/staff/withdrawals');
        return;
      }
      if (currentRole === 'admin') {
        navigatePath('/admin/withdrawals');
        return;
      }
      const withdrawalIdMatch = target.pathname.match(/^\/(?:wallet|buyer|seller)\/withdrawals\/([^/]+)\/?$/);
      const targetWithdrawalId = withdrawalIdMatch
        ? decodeURIComponent(withdrawalIdMatch[1])
        : (notification?.referenceId || null);
      if (currentRole === 'buyer' || currentRole === 'seller') {
        navigatePath(paths.withdrawals(currentRole, targetWithdrawalId || undefined));
        return;
      }
      setWithdrawalModalInitialTab('history');
      setFocusedWithdrawalId(targetWithdrawalId);
      setIsWithdrawalModalOpen(true);
      return;
    }
    if (target.pathname.includes('/wallet')) { setIsTopUpModalOpen(true); return; }
    if (notification?.referenceType === 'REPORT' && isValidUUID(notification.referenceId ?? '')) {
      if (target.pathname.startsWith('/staff/reports/')) {
        target.pathname = '/staff/disputes/' + encodeURIComponent(notification.referenceId!);
      } else if (currentRole === 'seller' && !target.pathname.startsWith('/staff/') && !target.pathname.startsWith('/admin/')) {
        target.pathname = paths.disputes('seller', notification.referenceId!);
      } else if (currentRole === 'buyer' && (target.pathname === '/disputes' || target.pathname.startsWith('/reports/'))) {
        target.pathname = paths.disputes('buyer', notification.referenceId!);
      }
    }
    const match = resolveAppRoute(`${target.pathname}${target.search}${target.hash}`, currentRole);
    const access = getRouteAccess(match, currentUser);
    if (access === 'unauthorized') {
      if (match.tab === 'orders') {
        const orderId = match.params.orderId;
        const fallbackUrl = orderId ? paths.orders(currentRole, orderId) : pathForTab('orders', currentRole);
        navigatePath(fallbackUrl);
        return;
      }
      navigatePath(pathForTab('notifications', currentRole));
      return;
    }
    navigatePath(match.url);
  }, [currentRole, currentUser]);



  // Handlers
  const handleRoleChange = async (newRole: UserRole) => {
    if (!currentUser) { openAuth('login'); return; }
    let verifiedUser = currentUser;
    if (!getUserRoles(verifiedUser).includes(newRole)) {
      try {
        const profile = await userService.getMyProfile();
        verifiedUser = { ...verifiedUser, roles: profile.roles, permissions: profile.permissions };
      } catch (err: any) {
        const status = err?.status || err?.response?.status;
        if (status === 401 || !getAccessToken()) {
          return;
        }
        navigatePath(paths.unauthorized);
        return;
      }
    }
    if (!getUserRoles(verifiedUser).includes(newRole)) { navigatePath(paths.unauthorized); return; }
    try { sessionStorage.removeItem('seller_upgrade_relogin'); } catch { }
    const updated = { ...verifiedUser, role: newRole, roles: verifiedUser.roles || [verifiedUser.role] };
    setCurrentRole(newRole);
    setCurrentUser(updated);
    setStoredUser(updated);
    navigatePath(getRoleLandingPath(newRole));
  };

  const handleListingCreated = (newListing: Listing) => {
    setListings((prev) => {
      const idx = prev.findIndex((l) => l.id === newListing.id);
      if (idx !== -1) {
        const updated = [...prev];
        updated[idx] = { ...prev[idx], ...newListing };
        return updated;
      }
      return [newListing, ...prev];
    });

    const isRejected = newListing.backendStatus === 'REJECTED' || newListing.status === 'rejected';
    const isPendingInspection = newListing.backendStatus === 'PENDING_INSPECTION';
    const isPendingReview = newListing.backendStatus === 'PENDING';
    const isInsufficientCredit = newListing.backendStatus === 'INSUFFICIENT_CREDIT';

    // 1. Trường hợp bài đăng bị AI từ chối duyệt
    if (isRejected) {
      const reason = newListing.rejectionReason ? `: ${newListing.rejectionReason}` : '';
      showToast(
        lang === 'vi'
          ? `Bài đăng "${newListing.title}" đã bị AI từ chối kiểm duyệt${reason}. Vui lòng chỉnh sửa lại.`
          : `Listing "${newListing.title}" was rejected by AI moderation${reason}. Please revise.`
      );
      setActiveTab('seller-dashboard');
      return;
    }

    // 2. Trường hợp bài đăng chờ kiểm định chuyên gia Hub
    if (isPendingInspection) {
      showToast(
        lang === 'vi'
          ? `Bài đăng "${newListing.title}" đang chờ Kỹ thuật viên kiểm định chất lượng (PENDING_INSPECTION).`
          : `Listing "${newListing.title}" is pending Inspection Hub review.`
      );
      setActiveTab('marketplace');
      return;
    }

    // 3. Trường hợp bài đăng chờ Staff đối soát thủ công
    if (isPendingReview) {
      showToast(
        lang === 'vi'
          ? `Bài đăng "${newListing.title}" đã được gửi và đang chờ duyệt (PENDING).`
          : `Listing "${newListing.title}" is pending review.`
      );
      setActiveTab('marketplace');
      return;
    }

    // 4. Trường hợp không đủ credit
    if (isInsufficientCredit) {
      showToast(
        lang === 'vi'
          ? `Chưa thể xuất bản bài đăng "${newListing.title}" do không đủ credit.`
          : `Could not publish listing "${newListing.title}" due to insufficient credit.`
      );
      setActiveTab('seller-dashboard');
      return;
    }

    // 5. Trường hợp AI duyệt thành công (ACTIVE): Tự động quay về Sàn đồ cũ
    const targetTab = 'marketplace';
    setActiveTab(targetTab as any);
    showToast(
      lang === 'vi'
        ? `Đăng bán thành công sản phẩm "${newListing.title}"! Giá niêm yết: ${formatVND(newListing.priceVnd)}.`
        : `Successfully published "${newListing.title}"! Listed price: ${formatVND(newListing.priceVnd)}.`
    );
  };

  const mapBackendPostToListing = React.useCallback((post: any, alreadyAvailable = false): Listing => {
    const rawTitle = post.title || 'Thiết bị gia dụng SecondLife';
    const cleanTitle = rawTitle.replace(/^Tiêu đề:\s*/i, '').trim();
    const titleLower = cleanTitle.toLowerCase();
    const descLower = (post.description || '').toLowerCase();

    // 1. Nhận diện danh mục, loại sản phẩm và thương hiệu thông minh từ catalog & metadata
    const resolvedProduct = resolveCategoryAndItem({
      postId: post.postId || post.id,
      categoryId: post.categoryId,
      itemId: post.itemId,
      title: cleanTitle,
      description: post.description || post.aiDescription,
      category: post.category,
      brand: post.brand,
      model: post.model,
    });

    let detectedCategory: ItemCategory = (resolvedProduct.displayCategory || 'Đồ gia dụng') as ItemCategory;
    let detectedBrand = resolvedProduct.brand || 'Chính hãng';

    // 2. Nhận diện tình trạng máy (Condition Grade)
    let detectedGrade: ConditionGrade = 'Like New';
    const conditionStr = (post.itemCondition || descLower).toLowerCase().replaceAll('_', ' ');
    if (conditionStr === 'new' || conditionStr.includes('99%') || conditionStr.includes('như mới') || conditionStr.includes('like new') || conditionStr.includes('brand new')) {
      detectedGrade = 'Like New';
    } else if (conditionStr.includes('95%') || conditionStr.includes('tốt') || conditionStr.includes('good') || conditionStr.includes('chắc chắn')) {
      detectedGrade = 'Good';
    } else if (conditionStr === 'used' || conditionStr.includes('90%') || conditionStr.includes('khá') || conditionStr.includes('fair')) {
      detectedGrade = 'Fair';
    }

    // 3. Ảnh gia dụng chất lượng cao theo đúng phân loại
    const categoryFallbacks: Record<string, string[]> = {
      'Tủ lạnh & Tủ đông': [
        'https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?auto=format&fit=crop&q=80&w=800',
        'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?auto=format&fit=crop&q=80&w=800',
      ],
      'Máy giặt & Máy sấy': [
        'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&q=80&w=800',
        'https://images.unsplash.com/photo-1545173168-9f1947eebb7f?auto=format&fit=crop&q=80&w=800',
      ],
      'Lò vi sóng & Lò nướng': [
        'https://images.unsplash.com/photo-1574269909862-7e1d70bb8078?auto=format&fit=crop&q=80&w=800',
        'https://images.unsplash.com/photo-1585659722983-3a675dabf23d?auto=format&fit=crop&q=80&w=800',
      ],
      'Điều hòa & Máy lọc': [
        'https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&q=80&w=800',
      ],
      'Robot & Máy hút bụi': [
        'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&q=80&w=800',
      ],
      'Nồi cơm & Bếp từ': [
        'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=800',
      ],
      'Phòng ngủ': [
        'https://images.unsplash.com/photo-1558997519-83ea9252def8?auto=format&fit=crop&q=80&w=800',
        'https://images.unsplash.com/photo-1540518614846-7ede433c4ef7?auto=format&fit=crop&q=80&w=800'
      ],
      'Tủ quần áo': [
        'https://images.unsplash.com/photo-1558997519-83ea9252def8?auto=format&fit=crop&q=80&w=800'
      ],
      'Khung giường': [
        'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&q=80&w=800'
      ],
      'Phòng khách': [
        'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&q=80&w=800'
      ],
      'Sofa / Ghế dài': [
        'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&q=80&w=800'
      ],
      'Bếp & Phòng ăn': [
        'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=800'
      ],
      'Ban công & Giặt giũ': [
        'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&q=80&w=800'
      ],
      'Phòng tắm & Vệ sinh': [
        'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&q=80&w=800'
      ],
      'Khác': [
        'https://images.unsplash.com/photo-1581291518857-4e27b48ff24e?auto=format&fit=crop&q=80&w=800'
      ]
    };

    const fallbackList = categoryFallbacks[detectedCategory] || categoryFallbacks[resolvedProduct.categoryName] || [
      'https://images.unsplash.com/photo-1558997519-83ea9252def8?auto=format&fit=crop&q=80&w=800'
    ];
    const defaultImg = fallbackList[0];

    const rawImgs = Array.isArray(post.imageUrls) && post.imageUrls.length > 0
      ? post.imageUrls.filter(Boolean)
      : (post.imageUrl ? [post.imageUrl] : []);

    const photoList = rawImgs.length > 0 ? rawImgs : [defaultImg];
    const price = Number(post.price || 0);

    const isOwner = Boolean(
      currentUser && (
        (post.userId && String(post.userId) === String(currentUser.id)) ||
        (post.sellerId && String(post.sellerId) === String(currentUser.id)) ||
        (post.user?.id && String(post.user.id) === String(currentUser.id)) ||
        (post.user?.email && currentUser.email && post.user.email.trim().toLowerCase() === currentUser.email.trim().toLowerCase()) ||
        (post.user?.fullName && currentUser.name && post.user.fullName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()) ||
        (post.user?.name && currentUser.name && post.user.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
      )
    );

    const postSellerAddress = cleanFullAddress(post.sellerAddress ?? post.pickupAddress ?? post.user?.address ?? '');
    const postLocation = extractWardAndCity(postSellerAddress);

    const resolvedParcel = getResolvedPostParcel(
      post.postId || post.id,
      post,
      post.description || post.aiDescription,
      detectedCategory
    );

    return {
      id: post.postId || post.id || `post-${Date.now()}`,
      categoryId: post.categoryId || resolvedProduct.categoryId,
      itemId: post.itemId || resolvedProduct.itemId,
      categoryName: resolvedProduct.categoryName,
      itemName: resolvedProduct.itemName,
      title: cleanTitle,
      category: (resolvedProduct.displayCategory || detectedCategory) as ItemCategory,
      brand: detectedBrand,
      model: post.model || resolvedProduct.model || 'Standard',
      purchaseYear: 2024,
      priceVnd: price,
      originalPriceVnd: extractSellerOriginalPrice(post) || undefined,
      conditionGrade: detectedGrade,
      declaredConditionText: post.itemCondition || (detectedGrade === 'Like New' ? 'Độ mới 99%, nguyên zin chưa sửa chữa' : 'Tình trạng tốt, hoạt động ổn định'),
      description: post.description || post.aiDescription || 'Đã qua thẩm định và xác thực trên hệ thống SecondLife.',
      location: postLocation,
      sellerAddress: postSellerAddress,
      sellerId: post.sellerId || post.user?.id || post.userId || (isOwner && currentUser ? currentUser.id : ''),
      sellerName: isOwner && currentUser?.name ? currentUser.name : (post.sellerName || post.user?.profile?.fullName || post.user?.fullName || post.user?.email || 'Người bán SecondLife'),
      sellerAvatar: post.sellerAvatar || post.user?.profile?.avatarUrl || post.user?.avatarUrl || undefined,
      sellerRating: post.sellerRating ?? 0,
      sellerCompletedOrders: post.sellerCompletedOrders ?? (post.user?.completedOrdersCount ?? 0),
      sellerVerified: true,
      status: (() => {
        if (alreadyAvailable || post.status === 'ACTIVE') return 'active';
        if (post.status === 'RETURNING') return 'reserved';
        const returnStatus = getPostReturnStatus(post, ordersRef.current);
        if (returnStatus?.isReturning) return 'reserved';
        if (returnStatus?.isReturned) return 'draft';
        if (isPostUnderInspectionOrReturning(post, ordersRef.current) || isPostUnderInspectionOrReturning(post.postId || post.id, ordersRef.current)) return 'reserved';
        if (localStorage.getItem(`listing_available_${post.postId || post.id}`) === 'true') return 'active';
        if (String(post.status || '').toUpperCase() === 'SOLD') return 'sold';
        return getBoughtListingIds().has(String(post.postId || post.id)) ? 'reserved' : (post.status === 'ACTIVE' ? 'active' : post.status === 'DRAFT' ? 'draft' : post.status === 'REJECTED' ? 'rejected' : 'reserved');
      })() as any,
      backendStatus: (() => {
        if (alreadyAvailable || post.status === 'ACTIVE' || post.status === 'RETURNING') return post.status;
        const returnStatus = getPostReturnStatus(post, ordersRef.current);
        if (returnStatus?.isReturning) return 'RETURNING';
        if (returnStatus?.isReturned) return 'RETURNED';
        if (isPostUnderInspectionOrReturning(post, ordersRef.current) || isPostUnderInspectionOrReturning(post.postId || post.id, ordersRef.current)) return 'RESERVED';
        if (localStorage.getItem(`listing_available_${post.postId || post.id}`) === 'true') return 'ACTIVE';
        if (String(post.status || '').toUpperCase() === 'SOLD') return 'SOLD';
        return getBoughtListingIds().has(String(post.postId || post.id)) ? 'RESERVED' : (post.status || 'ACTIVE');
      })(),
      rejectionReason: post.rejectionReason,
      createdAt: post.publishedAt || post.createdAt || new Date().toISOString(),
      isInspectionGuaranteed: true,
      requiresInspection: isPostRequiringInspection(post),
      isInspected: post.isInspected === true,
      inspectionMethod: post.inspectionMethod || post.orderType || undefined,
      photos: {
        front: photoList[0] || defaultImg,
        back: photoList[1] || '',
        screenOrDetails: photoList[2] || '',
        accessoriesOrBox: photoList[3] || '',
        serialOrReceipt: photoList[4] || '',
        extraDetail: photoList[5] || '',
      },
      photoGallery: photoList,
      aiPriceEstimation: post.aiSuggestedPrice && post.aiSuggestedPrice > 0 ? {
        minVnd: Math.round(Number(post.aiSuggestedPrice) * 0.9),
        maxVnd: Math.round(Number(post.aiSuggestedPrice) * 1.1),
        suggestedVnd: Number(post.aiSuggestedPrice),
        quickSaleVnd: Math.round(Number(post.aiSuggestedPrice) * 0.85),
        confidence: 96,
        daysToSell: 3,
      } : undefined,
      shippingWeight: resolvedParcel.weight,
      shippingLength: resolvedParcel.length,
      shippingWidth: resolvedParcel.width,
      shippingHeight: resolvedParcel.height,
    };
  }, [
    currentUser?.id,
    currentUser?.name,
    currentUser?.email,
  ]);

  // Synchronize listings directly with Backend
  const loadListingsFromBackend = React.useCallback(async (force = false) => {
    if (force) setMarketplaceRefreshVersion((version) => version + 1);
    const now = Date.now();
    if (!force && isFetchingListingsRef.current) return;
    if (!force && now - lastListingsFetchRef.current < 20000 && listingsRef.current.length > 0) {
      return;
    }
    isFetchingListingsRef.current = true;
    try {
      let postsData: any[] = [];
      try {
        const publicRes = await postService.getPublicListings(0, 100);
        if (publicRes && publicRes.length > 0) {
          postsData = publicRes;
        }
      } catch (err) {
        console.warn('Lỗi gọi public listings:', err);
      }

      // CHỈ gọi adminPostService.getAdminPosts nếu người dùng có vai trò ADMIN (tránh 403 Forbidden)
      const isAdmin = currentUser?.role === 'admin' || currentRole === 'admin';
      if (postsData.length === 0 && getAccessToken() && isAdmin) {
        try {
          const adminRes = await adminPostService.getAdminPosts();
          const items = adminRes?.content || adminRes?.items || (Array.isArray(adminRes) ? adminRes : []);
          if (items && items.length > 0) {
            // Lọc bỏ hoàn toàn các bản nháp chưa submit (DRAFT) của người bán
            const nonDrafts = items.filter((p: any) => p.status !== 'DRAFT');
            postsData = nonDrafts;
          }
        } catch { }
      }

      // Nếu là người bán (SELLER), lấy thêm các bài đăng cá nhân từ BE
      const isSeller = currentUser?.role === 'seller' || currentRole === 'seller';
      if (getAccessToken() && isSeller) {
        try {
          const myRes = await postService.getMyPosts(0, 50);
          const myItems = Array.isArray(myRes) ? myRes : (myRes?.content || myRes?.items || []);
          if (myItems && myItems.length > 0) {
            try {
              localStorage.setItem('all_seller_posts_cache', JSON.stringify(myItems));
            } catch { }
            const existingIds = new Set(postsData.map((p: any) => p.postId || p.id));
            for (const myItem of myItems) {
              const myId = myItem.postId || myItem.id;
              if (!existingIds.has(myId)) {
                postsData.push(myItem);
              }
            }
          }
        } catch { }
      }

      if (postsData.length > 0) {
        const mapped = postsData.map((post) => mapBackendPostToListing(post));
        mapped.forEach((l) => {
          if (l?.id) {
            postCacheMap.set(String(l.id), l);
            if (l.title) {
              postTitleCacheMap.set(l.title.toLowerCase().trim(), l);
            }
          }
        });

        // Giữ lại các listing vừa được khôi phục ACTIVE mà BE chưa kịp trả về
        const existingMappedIds = new Set(mapped.map((l) => String(l.id)));
        const boughtIds = getBoughtListingIds();
        const activeRestored = listingsRef.current.filter((l) =>
          (l.status === 'active' || l.backendStatus === 'ACTIVE' || localStorage.getItem(`listing_available_${l.id}`) === 'true') &&
          !existingMappedIds.has(String(l.id)) &&
          !boughtIds.has(String(l.id))
        );
        setListings([...mapped, ...activeRestored]);
      } else {
        const boughtIds = getBoughtListingIds();
        const activeRestored = listingsRef.current.filter((l) =>
          (l.status === 'active' || l.backendStatus === 'ACTIVE' || localStorage.getItem(`listing_available_${l.id}`) === 'true') && !boughtIds.has(String(l.id))
        );
        setListings(activeRestored);
      }
      lastListingsFetchRef.current = Date.now();
    } catch (err) {
      console.warn('Lỗi tải danh sách bài đăng từ Backend:', err);
      const boughtIds = getBoughtListingIds();
      const activeRestored = listingsRef.current.filter((l) =>
        (l.status === 'active' || l.backendStatus === 'ACTIVE' || localStorage.getItem(`listing_available_${l.id}`) === 'true') && !boughtIds.has(String(l.id))
      );
      setListings(activeRestored);
    } finally {
      isFetchingListingsRef.current = false;
    }
  }, [mapBackendPostToListing, currentUser?.role, currentRole]);

  // Reload listings after profile updates so their pickup address comes from the listing API.
  const handleUserProfileUpdated = React.useCallback(
    (updated: UserProfile, successToast?: string) => {
      setCurrentUser(updated);
      setStoredUser(updated);
      const buyerAddress = cleanFullAddress(updated.address || '');
      if (updated.role !== 'seller' && buyerAddress) {
        setOrders((prevOrders) =>
          prevOrders.map((order) => order.buyerId === updated.id ? { ...order, buyerAddress } : order)
        );
      }
      loadListingsFromBackend(true);
      if (successToast) {
        showToast(successToast);
      }
    },
    [loadListingsFromBackend]
  );

  const requestedOrderFeedQuery = readOrderFeedQuery(browserLocation);
  const orderFeedQuery = requestedOrderFeedQuery.filter === 'pre_listing' &&
    (route.role === 'buyer' || currentRole !== 'seller' || requestedOrderFeedQuery.perspective === 'buyer')
    ? { ...requestedOrderFeedQuery, filter: 'all' as const, page: 0 }
    : requestedOrderFeedQuery;
  const orderFeed = useEscrowOrderFeed(
    activeTab === 'orders' && routeAccess === 'allowed' && !isRestoringSession && Boolean(currentUser?.id),
    ordersScope,
    orderFeedQuery,
    isValidUUID(route.params.orderId || '') ? route.params.orderId : undefined,
  );
  const orderFeedRows = React.useMemo(() => {
    const data = orderFeed.data;
    if (!data) return { orders: [], detail: null };
    const mapRow = (row: typeof data.items[number]) => mapEscrowOrder(orderFeedItemToRaw(row), {
      currentListings: listingsRef.current, currentUser: currentUserRef.current, currentRole,
      postCacheMap, postTitleCacheMap, authoritative: true,
    });
    return {
      orders: data.items.filter((row) => !getPreListingInspection(row)).map(mapRow),
      detail: data.detail && !getPreListingInspection(data.detail) ? mapRow(data.detail) : null,
    };
  }, [orderFeed.data, currentRole]);
  const refreshOrderFeedRef = useRef(orderFeed.refresh);
  refreshOrderFeedRef.current = orderFeed.refresh;

  // Synchronize orders directly with Backend
  const loadUserOrders = React.useCallback(async (force = false) => {
    if (force) refreshOrderFeedRef.current();
    const currentUser = currentUserRef.current;
    if (!currentUser || !getAccessToken()) {
      setOrders([]);
      return;
    }
    // The center page owns its orders. Avoid loading the same data (and chats) in App.
    if (isRestoringSession || isCenterAccount) {
      return;
    }
    const scope = `${currentUser.id}:${currentRole}`;
    if (pendingOrdersRef.current?.scope === scope) {
      if (force) pendingOrdersRef.current.refresh = true;
      return;
    }
    if (lastOrdersScopeRef.current !== scope) lastOrdersFetchRef.current = 0;
    const now = Date.now();
    if (!force && now - lastOrdersFetchRef.current < 3000) {
      return;
    }
    lastOrdersFetchRef.current = now;
    lastOrdersScopeRef.current = scope;
    const pending = { scope, refresh: false };
    pendingOrdersRef.current = pending;
    try {
      const isInspector = currentUser?.role === 'inspector' || currentRole === 'inspector';
      const isAdmin = currentUser?.role === 'admin' || currentRole === 'admin';
      const isStaff = currentUser?.role === 'staff' || currentRole === 'staff';
      const isInternalRole = isInspector || isAdmin || isStaff;

      const [buyerRes, sellerRes, inspBuyerRes, inspSellerRes, chatRooms, inspMyRes] = await Promise.all([
        !isInternalRole ? orderService.getBuyerOrders(0, 50).catch(() => ({ content: [] })) : Promise.resolve({ content: [] }),
        !isInternalRole ? orderService.getSellerOrders(0, 50).catch(() => ({ content: [] })) : Promise.resolve({ content: [] }),
        !isInternalRole ? inspectorService.getMyBuyerOrders(0, 50).catch(() => ({ items: [] } as any)) : Promise.resolve({ items: [] } as any),
        !isInternalRole ? inspectorService.getMySellerOrders(0, 50).catch(() => ({ items: [] } as any)) : Promise.resolve({ items: [] } as any),
        !isInternalRole ? chatService.getChatRooms().catch(() => [] as any[]) : Promise.resolve([] as any[]),
        isInspector ? inspectorService.getMyOrders().catch(() => [] as any[]) : Promise.resolve([] as any[])
      ]);
      if (ordersScopeRef.current !== scope) return;

      const buyerNameMap = new Map<string, string>();
      const buyerPhoneMap = new Map<string, string>();
      const sellerNameMap = new Map<string, string>();

      const postImageMap = new Map<string, string>();
      const postTitleMap = new Map<string, string>();

      (chatRooms || []).forEach((room: any) => {
        if (room.buyerId && room.buyerName) {
          buyerNameMap.set(room.buyerId, room.buyerName);
        }
        if (room.postId && room.buyerName) {
          buyerNameMap.set(`post_${room.postId}`, room.buyerName);
        }
        if (room.sellerId && room.sellerName) {
          sellerNameMap.set(room.sellerId, room.sellerName);
        }
        if (room.postId && room.postImageUrl) {
          postImageMap.set(room.postId, room.postImageUrl);
        }
        if (room.postId && room.postTitle) {
          postTitleMap.set(room.postId, room.postTitle);
        }
      });

      let allSellerPostsCached: any[] = [];
      try {
        const rawSellerPosts = localStorage.getItem('all_seller_posts_cache');
        if (rawSellerPosts) allSellerPostsCached = JSON.parse(rawSellerPosts);
      } catch { }

      const rawBuyerItems = (buyerRes as any)?.content || (buyerRes as any)?.items || (Array.isArray(buyerRes) ? buyerRes : []);
      const rawSellerItems = (sellerRes as any)?.content || (sellerRes as any)?.items || (Array.isArray(sellerRes) ? sellerRes : []);
      const rawInspBuyerItems = (inspBuyerRes as any)?.data?.items || (inspBuyerRes as any)?.items || (inspBuyerRes as any)?.content || (Array.isArray(inspBuyerRes) ? inspBuyerRes : []);
      const rawInspSellerItems = (inspSellerRes as any)?.data?.items || (inspSellerRes as any)?.items || (inspSellerRes as any)?.content || (Array.isArray(inspSellerRes) ? inspSellerRes : []);
      const rawInspMyItems = (inspMyRes as any)?.data?.items || (inspMyRes as any)?.items || (inspMyRes as any)?.content || (Array.isArray(inspMyRes) ? inspMyRes : []);

      // Collect cancelled post IDs from buyer and seller orders
      const cancelledPostIds = new Set<string>();
      rawBuyerItems.forEach((item: any) => {
        const isCancelled = item?.status === 'CANCELLED' || item?.escrowStatus === 'REFUNDED' || item?.escrowStatus === 'REFUNDED_TO_BUYER';
        if (isCancelled) {
          const pid = String(item.postId || item.post?.id || item.post?.postId || '');
          if (pid) cancelledPostIds.add(pid);
        }
      });
      rawSellerItems.forEach((item: any) => {
        const isCancelled = item?.status === 'CANCELLED' || item?.escrowStatus === 'REFUNDED' || item?.escrowStatus === 'REFUNDED_TO_BUYER';
        if (isCancelled) {
          const pid = String(item.postId || item.post?.id || item.post?.postId || '');
          if (pid) cancelledPostIds.add(pid);
        }
      });

      // Index all inspection orders by id and linkedOrderId to merge with escrow orders
      const allInspDtos = [...rawInspBuyerItems, ...rawInspSellerItems, ...rawInspMyItems];
      const inspByLinkedId = new Map<string, any>();
      const inspById = new Map<string, any>();

      allInspDtos.forEach((insp: any) => {
        if (!insp) return;
        if (insp.id) inspById.set(insp.id, insp);
        if (insp.linkedOrderId) inspByLinkedId.set(insp.linkedOrderId, insp);

        // Đồng bộ realtime appointment từ BE vào localStorage
        if (insp.counterScheduledAt || insp.appointmentScheduledAt) {
          const targetIds = [insp.id, insp.linkedOrderId].filter(Boolean);
          const isCounter = Boolean(insp.counterScheduledAt || insp.appointmentStatus === 'COUNTERED_BY_CENTER');
          const apptStatus = isCounter
            ? 'COUNTERED_BY_CENTER'
            : (insp.appointmentStatus || (insp.inspectorId ? 'CONFIRMED' : 'PENDING_CENTER_CONFIRMATION'));
          const apptRecord = {
            scheduledAt: insp.appointmentScheduledAt,
            note: insp.appointmentNote || '',
            shift: insp.counterShift || 'MORNING',
            status: apptStatus,
            counterScheduledAt: insp.counterScheduledAt,
            counterShift: insp.counterShift,
            counterNote: insp.counterNote,
          };
          targetIds.forEach((tid) => {
            try {
              localStorage.setItem(`order_appointment_${tid}`, JSON.stringify(apptRecord));
            } catch { }
          });
        }
      });

      // Deduplicate and merge by order id
      const orderMap = new Map<string, any>();
      rawBuyerItems.forEach((item: any) => {
        if (!item?.id) return;
        const matchedInsp = inspByLinkedId.get(item.id) || inspById.get(item.id);
        if (matchedInsp?.status === 'INSPECTING' || matchedInsp?.homeCheckedInAt) {
          try {
            localStorage.setItem(`at_home_inspector_arrived_${item.id}`, 'true');
            localStorage.setItem(`order_inspecting_${item.id}`, 'true');
            localStorage.setItem(`inspection_status_${item.id}`, 'INSPECTING');
            if (matchedInsp.id) {
              localStorage.setItem(`at_home_inspector_arrived_${matchedInsp.id}`, 'true');
              localStorage.setItem(`order_inspecting_${matchedInsp.id}`, 'true');
              localStorage.setItem(`inspection_status_${matchedInsp.id}`, 'INSPECTING');
            }
          } catch { }
        }
        const merged = matchedInsp ? {
          ...item,
          ...matchedInsp,
          id: item.id,
          inspectionOrderId: matchedInsp.id,
          purchaseShippingFee: item.shippingFee,
          orderType: matchedInsp.orderType || item.orderType,
          inspectionMethod: matchedInsp.orderType || item.inspectionMethod || 'AT_HOME',
          inspectionStatus: matchedInsp.status || item.inspectionStatus,
          homeCheckedInAt: matchedInsp.homeCheckedInAt || item.homeCheckedInAt,
          appointmentScheduledAt: matchedInsp.appointmentScheduledAt || item.appointmentScheduledAt,
          appointmentNote: matchedInsp.appointmentNote || item.appointmentNote,
          appointmentStatus: matchedInsp.appointmentStatus || item.appointmentStatus,
          counterScheduledAt: matchedInsp.counterScheduledAt || item.counterScheduledAt,
          counterShift: matchedInsp.counterShift || item.counterShift,
          counterNote: matchedInsp.counterNote || item.counterNote,
          appointmentRejectionReason: matchedInsp.appointmentRejectionReason || item.appointmentRejectionReason,
          inspectorId: matchedInsp.inspectorId || item.inspectorId,
          inspectorName: matchedInsp.inspectorName || item.inspectorName,
          status: matchedInsp.status === 'WAITING_SELLER_APPROVAL' ? 'WAITING_SELLER_APPROVAL' : item.status,
          __isInspection: true,
        } : { ...item, __isInspection: Boolean(item.hasInspectionService || item.inspectionFeeVnd) };
        orderMap.set(item.id, merged);
      });

      rawSellerItems.forEach((item: any) => {
        if (!item?.id) return;
        const matchedInsp = inspByLinkedId.get(item.id) || inspById.get(item.id);
        if (matchedInsp?.status === 'INSPECTING' || matchedInsp?.homeCheckedInAt) {
          try {
            localStorage.setItem(`at_home_inspector_arrived_${item.id}`, 'true');
            localStorage.setItem(`order_inspecting_${item.id}`, 'true');
            localStorage.setItem(`inspection_status_${item.id}`, 'INSPECTING');
            if (matchedInsp.id) {
              localStorage.setItem(`at_home_inspector_arrived_${matchedInsp.id}`, 'true');
              localStorage.setItem(`order_inspecting_${matchedInsp.id}`, 'true');
              localStorage.setItem(`inspection_status_${matchedInsp.id}`, 'INSPECTING');
            }
          } catch { }
        }
        const merged = matchedInsp ? {
          ...item,
          ...matchedInsp,
          id: item.id,
          inspectionOrderId: matchedInsp.id,
          purchaseShippingFee: item.shippingFee,
          orderType: matchedInsp.orderType || item.orderType,
          inspectionMethod: matchedInsp.orderType || item.inspectionMethod || 'AT_HOME',
          inspectionStatus: matchedInsp.status || item.inspectionStatus,
          homeCheckedInAt: matchedInsp.homeCheckedInAt || item.homeCheckedInAt,
          appointmentScheduledAt: matchedInsp.appointmentScheduledAt || item.appointmentScheduledAt,
          appointmentNote: matchedInsp.appointmentNote || item.appointmentNote,
          appointmentStatus: matchedInsp.appointmentStatus || item.appointmentStatus,
          counterScheduledAt: matchedInsp.counterScheduledAt || item.counterScheduledAt,
          counterShift: matchedInsp.counterShift || item.counterShift,
          counterNote: matchedInsp.counterNote || item.counterNote,
          appointmentRejectionReason: matchedInsp.appointmentRejectionReason || item.appointmentRejectionReason,
          inspectorId: matchedInsp.inspectorId || item.inspectorId,
          inspectorName: matchedInsp.inspectorName || item.inspectorName,
          status: matchedInsp.status === 'WAITING_SELLER_APPROVAL' ? 'WAITING_SELLER_APPROVAL' : item.status,
          __isInspection: true,
        } : { ...item, __isInspection: Boolean(item.hasInspectionService || item.inspectionFeeVnd) };
        orderMap.set(item.id, merged);
      });

      // Thêm các đơn kiểm định độc lập chưa có trong orderMap
      allInspDtos.forEach((insp: any) => {
        if (!insp?.id || insp.inspectionScope === 'PRE_LISTING') return;
        if (insp.linkedOrderId && orderMap.has(insp.linkedOrderId)) return;
        if (!orderMap.has(insp.id)) {
          orderMap.set(insp.id, { ...insp, __isInspection: true });
        }
      });

      // Nạp thêm các đơn kiểm định cục bộ từ my_seller_inspection_orders và recent_placed_orders (CHỈ KHI CHƯA ĐĂNG NHẬP)
      if (!getAccessToken()) {
        try {
          const rawLocalSellerInsp = localStorage.getItem('my_seller_inspection_orders');
          if (rawLocalSellerInsp) {
            const list = JSON.parse(rawLocalSellerInsp);
            if (Array.isArray(list)) {
              list.forEach((item: any) => {
                if (item?.id && item.inspectionScope !== 'PRE_LISTING' &&
                    inspById.get(item.id)?.inspectionScope !== 'PRE_LISTING' && !orderMap.has(item.id)) {
                  orderMap.set(item.id, { ...item, __isInspection: true });
                }
              });
            }
          }
        } catch { }

        try {
          const rawRecent = localStorage.getItem('recent_placed_orders');
          if (rawRecent) {
            const list = JSON.parse(rawRecent);
            if (Array.isArray(list)) {
              list.forEach((item: any) => {
                if (item?.id && !orderMap.has(item.id)) {
                  orderMap.set(item.id, { ...item, __isInspection: Boolean(item.hasInspectionService || item.inspectionFeeVnd) });
                }
              });
            }
          }
        } catch { }
      }

      const items = Array.from(orderMap.values());
      if (items && items.length > 0) {
        const currentListings = listingsRef.current;
        const mappedOrders = items.map((order) => mapEscrowOrder(order, {
          currentListings, currentUser, currentRole, allSellerPostsCached, mapBackendPostToListing,
          postCacheMap, postTitleCacheMap, buyerNameMap, buyerPhoneMap, sellerNameMap, postImageMap, postTitleMap,
        }));

        // Merge with recent locally placed orders so newly placed orders are never lost (only if not authenticated)
        const localRecentOrders = getAccessToken() ? [] : getLocalStoredOrders(currentUser);
        const combined = [...mappedOrders];

        const cancelledListingKeys = new Set<string>();
        const activeBackendListingKeys = new Set<string>();
        mappedOrders.forEach((m) => {
          const lid = String(m.listingId || m.listing?.id || '');
          const title = (m.listing?.title || '').trim().toLowerCase();
          if (isOrderCancelledOrRefunded(m)) {
            if (lid) cancelledListingKeys.add(lid);
            if (title) cancelledListingKeys.add(title);
          } else {
            if (lid) activeBackendListingKeys.add(lid);
            if (title) activeBackendListingKeys.add(title);
          }
        });

        const currentUserName = currentUser?.name?.trim().toLowerCase();
        let localStorageNeedsUpdate = false;

        localRecentOrders.forEach((locOrd) => {
          const isLocCompleted =
            (typeof window !== 'undefined' && localStorage.getItem(`order_receipt_confirmed_${locOrd.id}`) === 'true') ||
            (locOrd.escrowStatus as any) === 'RELEASED' ||
            locOrd.escrowStatus === 'COMPLETED_RELEASED' ||
            (locOrd as any).backendStatus === 'COMPLETED';

          const locStatusUpper = String(locOrd.backendStatus || (locOrd as any).status || '').toUpperCase();
          const isLocActiveInspection = Boolean(locOrd.hasInspectionService || locOrd.inspectionMethod || (locOrd.inspectionFeeVnd && locOrd.inspectionFeeVnd > 0)) &&
            [
              'WAITING_SELLER_APPROVAL',
              'WAITING_BUYER_APPROVAL',
              'WAITING_FEE_PAYMENT',
              'CONFIRMED_PENDING_DISPATCH',
              'DISPATCHED',
              'SCHEDULED',
              'SHIPPING_TO_CENTER',
              'INSPECTING',
              'PASSED',
              'DELIVERING_TO_BUYER',
              'AWAITING_INSPECTION',
            ].includes(locStatusUpper);

          const isLocCancelled =
            !isLocCompleted &&
            !isLocActiveInspection && (
              (typeof window !== 'undefined' && (
                localStorage.getItem(`order_cancellation_info_${locOrd.id}`) !== null ||
                localStorage.getItem(`order_cancelled_${locOrd.id}`) === 'true'
              )) ||
              locOrd.escrowStatus === 'REFUNDED_TO_BUYER' ||
              locOrd.backendStatus === 'CANCELLED' ||
              (locOrd as any).status === 'CANCELLED'
            );

          if (isLocCompleted) {
            locOrd.escrowStatus = 'COMPLETED_RELEASED';
            locOrd.backendStatus = 'COMPLETED';
            (locOrd as any).status = 'COMPLETED';
            locOrd.cancellationReasonCode = undefined;
            locOrd.cancellationReason = undefined;
          } else if (isLocActiveInspection) {
            // Khôi phục đơn kiểm định hợp lệ nếu lỡ bị gán nhầm cờ hủy
            if (locOrd.escrowStatus === 'REFUNDED_TO_BUYER' || locOrd.backendStatus === 'CANCELLED') {
              locOrd.escrowStatus = 'AWAITING_INSPECTION';
              locOrd.backendStatus = 'WAITING_SELLER_APPROVAL' as any;
              (locOrd as any).status = 'WAITING_SELLER_APPROVAL';
              locOrd.cancellationReasonCode = undefined;
              locOrd.cancellationReason = undefined;
              if (typeof window !== 'undefined') {
                try {
                  localStorage.removeItem(`order_cancellation_info_${locOrd.id}`);
                  localStorage.removeItem(`order_cancelled_${locOrd.id}`);
                } catch { }
              }
            }
          } else if (isLocCancelled) {
            locOrd.escrowStatus = 'REFUNDED_TO_BUYER';
            locOrd.backendStatus = 'CANCELLED';
            (locOrd as any).status = 'CANCELLED';
            try {
              const rawCancel = localStorage.getItem(`order_cancellation_info_${locOrd.id}`);
              if (rawCancel) {
                const cancelObj = JSON.parse(rawCancel);
                locOrd.cancellationReasonCode = cancelObj.reasonCode || locOrd.cancellationReasonCode;
                locOrd.cancellationReason = cancelObj.reason || locOrd.cancellationReason;
              }
            } catch { }
          }
          const isBuyer = Boolean(
            (currentUser?.id && String(locOrd.buyerId) === String(currentUser.id)) ||
            (locOrd.buyerId === 'buyer-current') ||
            (currentUserName && locOrd.buyerName && locOrd.buyerName.trim().toLowerCase() === currentUserName) ||
            (currentUser?.email && (locOrd as any).buyerEmail && String((locOrd as any).buyerEmail).trim().toLowerCase() === currentUser.email.trim().toLowerCase())
          );
          const isSeller = Boolean(
            (currentUser?.id && String(locOrd.sellerId) === String(currentUser.id)) ||
            (currentUser?.id && locOrd.listing?.sellerId && String(locOrd.listing.sellerId) === String(currentUser.id)) ||
            (currentUser?.id && (locOrd.listing as any)?.userId && String((locOrd.listing as any).userId) === String(currentUser.id)) ||
            (currentUser?.id && (locOrd.listing as any)?.user?.id && String((locOrd.listing as any).user.id) === String(currentUser.id)) ||
            (currentUserName && locOrd.sellerName && locOrd.sellerName.trim().toLowerCase() === currentUserName) ||
            (currentUserName && locOrd.listing?.sellerName && locOrd.listing.sellerName.trim().toLowerCase() === currentUserName) ||
            (currentUser?.email && (locOrd as any).sellerEmail && String((locOrd as any).sellerEmail).trim().toLowerCase() === currentUser.email.trim().toLowerCase()) ||
            (currentUser?.email && (locOrd.listing as any)?.sellerEmail && String((locOrd.listing as any).sellerEmail).trim().toLowerCase() === currentUser.email.trim().toLowerCase()) 
          );
          const isInspectionRole = Boolean(
            currentUser?.role === 'inspector' ||
            currentRole === 'inspector' ||
            currentUser?.role === 'admin'
          );
          const isInspectionOrder = Boolean(
            locOrd.hasInspectionService ||
            locOrd.inspectionMethod ||
            (locOrd.inspectionFeeVnd && locOrd.inspectionFeeVnd > 0)
          );

          if (!isBuyer && !isSeller && !(isInspectionRole && isInspectionOrder)) return;

          const locListingKey = String(locOrd.listingId || locOrd.listing?.id || '');

          // If backend already has the authoritative order with the exact same ID, skip local duplicate
          const backendHasSameOrder = mappedOrders.some((m) => String(m.id) === String(locOrd.id));
          if (backendHasSameOrder) {
            return;
          }

          if (!combined.some((o) => String(o.id) === String(locOrd.id))) {
            combined.unshift(locOrd);
          }
        });

        // Sắp xếp đơn theo thứ tự thời gian: Mới nhất ở ĐẦU, cũ hơn ở SAU
        combined.sort((a, b) => {
          const timeA = getSortableOrderTimestamp(a);
          const timeB = getSortableOrderTimestamp(b);
          if (timeB !== timeA) return timeB - timeA;
          return String(b.id || '').localeCompare(String(a.id || ''));
        });

        const seenOrderIds = new Set<string>();
        const deduplicatedCombined = combined.filter((o) => {
          const orderId = String(o.id || '');
          if (!orderId) return true;
          if (seenOrderIds.has(orderId)) {
            return false;
          }
          seenOrderIds.add(orderId);
          return true;
        });

        // Cache all orders for instant synchronous reference by getBoughtListingIds
        try {
          localStorage.setItem('all_orders_cache', JSON.stringify(deduplicatedCombined));
        } catch { }

        // Reconcile and free up any listings whose orders are refunded/cancelled
        reconcileBoughtListingIds(deduplicatedCombined);

        // Identify listings that should be restored to 'active' on the floor
        const cancelledListingIds = new Set<string>();
        deduplicatedCombined.forEach((o) => {
          const lid = extractListingIdFromOrder(o);
          if (!lid) return;
          if (isOrderCancelledOrRefunded(o)) {
            cancelledListingIds.add(lid);
          }
        });

        const freeListings = Array.from(cancelledListingIds);
        if (freeListings.length > 0) {
          freeListings.forEach((lid) => {
            try {
              localStorage.setItem(`listing_available_${lid}`, 'true');
            } catch { }
          });
        }

        setOrders(deduplicatedCombined);
      } else {
        // If user is authenticated, server is authoritative; if 0 orders returned, orders list is empty
        if (getAccessToken()) {
          try {
            localStorage.setItem('all_orders_cache', JSON.stringify([]));
          } catch { }
          setOrders([]);
        } else {
          const localRecentOrders = getLocalStoredOrders(currentUser);
          localRecentOrders.sort((a, b) => {
            const timeA = getSortableOrderTimestamp(a);
            const timeB = getSortableOrderTimestamp(b);
            if (timeB !== timeA) return timeB - timeA;
            return String(b.id || '').localeCompare(String(a.id || ''));
          });
          try {
            localStorage.setItem('all_orders_cache', JSON.stringify(localRecentOrders));
          } catch { }
          reconcileBoughtListingIds(localRecentOrders);
          setOrders(localRecentOrders);
        }
      }
      lastOrdersFetchRef.current = Date.now();
    } catch (err) {
      if (ordersScopeRef.current !== scope) return;
      console.warn('Could not load orders from backend:', err);
      if (getAccessToken()) {
        setOrders([]);
      } else {
        const localRecentOrders = getLocalStoredOrders(currentUser);
        try {
          localStorage.setItem('all_orders_cache', JSON.stringify(localRecentOrders));
        } catch { }
        reconcileBoughtListingIds(localRecentOrders);
        setOrders(localRecentOrders);
      }
    } finally {
      if (pendingOrdersRef.current === pending) {
        pendingOrdersRef.current = null;
        if (pending.refresh && ordersScopeRef.current === scope) void refreshOrdersRef.current?.(true);
      }
    }
  }, [currentUser?.id, currentUser?.role, currentRole, isCenterAccount, isRestoringSession, getLocalStoredOrders, mapBackendPostToListing]);
  refreshOrdersRef.current = loadUserOrders;

  useEffect(() => {
    if (routeAccess !== 'allowed' || isRestoringSession || !['marketplace', 'home'].includes(activeTab)) return;
    return observeResourceChanges(['LISTING'], () => { void loadListingsFromBackend(true); }, 45000);
  }, [activeTab, routeAccess, isRestoringSession, loadListingsFromBackend]);

  // Refresh listings on mount or when switching to listing-centric tabs
  React.useEffect(() => {
    if (routeAccess !== 'allowed' || isRestoringSession) return;
    const listingTabs = ['home', 'seller-dashboard', 'create-listing', 'admin-dashboard'];
    if (activeTab === 'marketplace' || listingTabs.includes(activeTab)) initCatalogCache();
    if (listingTabs.includes(activeTab)) loadListingsFromBackend();
  }, [loadListingsFromBackend, activeTab, routeAccess, isRestoringSession]);

  useEffect(() => {
    if (routeAccess !== 'allowed' || isRestoringSession || !['marketplace', 'seller-dashboard'].includes(activeTab)) return;
    const preload = () => { void loadListingDetail().catch(() => { }); };
    if (typeof window.requestIdleCallback === 'function') {
      const idle = window.requestIdleCallback(preload, { timeout: 1000 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(preload, 250);
    return () => window.clearTimeout(timer);
  }, [activeTab, routeAccess, isRestoringSession]);

  // Orders are only refreshed when user accesses order-sensitive tabs or on auth change
  React.useEffect(() => {
    const orderTabs = ['orders', 'seller-dashboard', 'disputes', 'buyer-inspection-decision', 'inspection-hub', 'admin-dashboard'];
    if (routeAccess === 'allowed' && !isRestoringSession && currentUser && orderTabs.includes(activeTab)) {
      loadUserOrders();
    }
  }, [loadUserOrders, activeTab, currentUser?.id, routeAccess, isRestoringSession]);

  // Realtime background polling for new orders when on orders or seller dashboard
  React.useEffect(() => {
    const orderTabs = ['orders', 'seller-dashboard', 'disputes', 'buyer-inspection-decision', 'inspection-hub'];
    if (routeAccess !== 'allowed' || isRestoringSession || !currentUser || !orderTabs.includes(activeTab)) return;

    let timer: any = null;
    const scheduleNext = () => {
      // Khi WebSocket hoạt động: poll rất thưa (45s) làm safety net, giảm tải tối đa cho BE
      // Khi WebSocket mất kết nối: poll dự phòng 20s
      const intervalMs = notificationWsClient.isConnected() ? 45_000 : 20_000;
      timer = setTimeout(() => {
        // Tạm ngưng polling hoàn toàn khi người dùng ẩn tab trình duyệt hoặc nhàn rỗi
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          scheduleNext();
          return;
        }
        if (isUserIdle(30 * 60 * 1000)) {
          scheduleNext();
          return;
        }

        if (activeTab === 'orders') refreshOrderFeedRef.current();
        loadUserOrders().finally(() => {
          scheduleNext();
        });
      }, intervalMs);
    };

    scheduleNext();

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [activeTab, currentUser, loadUserOrders, routeAccess, isRestoringSession]);

  // Ensure WebSocket STOMP notification client is connected for authenticated user
  React.useEffect(() => {
    const token = getAccessToken();
    if (token && currentUser?.id) {
      notificationWsClient.connect(token);
    }
  }, [currentUser?.id]);

  // Live Navbar unread chats badge count (initial load + WS /user/queue/messages + read/storage events)
  React.useEffect(() => {
    const userId = currentUser?.id ? String(currentUser.id) : '';
    const isInternalChatExcluded = ['admin', 'inspector', 'inspection_center'].includes(currentRole);
    if (!userId || isRestoringSession || isInternalChatExcluded) {
      chatRoomsCacheRef.current = [];
      setUnreadChatsCount(0);
      return;
    }

    let active = true;
    const computeUnreadCount = (rooms: ChatRoomDto[]): number => {
      let count = 0;
      for (const room of rooms) {
        if (!room?.id) continue;
        const readTime = Number(localStorage.getItem(`chat_room_last_read_${room.id}_${userId}`) || 0);
        const touchTime = Number(localStorage.getItem(`chat_room_latest_touch_${room.id}`) || 0);
        const serverTime = room.updatedAt ? new Date(room.updatedAt).getTime() : 0;
        const latestActivity = Math.max(touchTime, serverTime);
        const lastSenderId = localStorage.getItem(`chat_room_latest_sender_${room.id}`);
        if (lastSenderId && lastSenderId.toLowerCase() === userId.toLowerCase()) {
          continue;
        }
        if (latestActivity > readTime) {
          count += 1;
        }
      }
      return count;
    };

    const refreshUnreadChats = async () => {
      try {
        const rooms = await chatService.getChatRooms();
        if (!active) return;
        const uniqueRooms: ChatRoomDto[] = [];
        const seen = new Set<string>();
        for (const r of rooms) {
          if (r?.id && !seen.has(r.id)) {
            seen.add(r.id);
            uniqueRooms.push(r);
          }
        }
        chatRoomsCacheRef.current = uniqueRooms;
        setUnreadChatsCount(computeUnreadCount(uniqueRooms));
      } catch {
        // Keep last known count on transient network error
      }
    };

    void refreshUnreadChats();

    const unsubChat = notificationWsClient.subscribeChat((msg) => {
      if (!active || !msg?.conversationId) return;
      const now = Date.now();
      try {
        localStorage.setItem(`chat_room_latest_touch_${msg.conversationId}`, String(now));
        if (msg.messageContent) {
          localStorage.setItem(`chat_room_latest_msg_${msg.conversationId}`, msg.messageContent);
        }
        if (msg.senderId) {
          localStorage.setItem(`chat_room_latest_sender_${msg.conversationId}`, String(msg.senderId));
        }
      } catch { }

      const exists = chatRoomsCacheRef.current.some((r) => r.id === msg.conversationId);
      if (exists) {
        chatRoomsCacheRef.current = chatRoomsCacheRef.current.map((r) =>
          r.id === msg.conversationId ? { ...r, updatedAt: new Date(now).toISOString() } : r
        );
        setUnreadChatsCount(computeUnreadCount(chatRoomsCacheRef.current));
      } else {
        void refreshUnreadChats();
      }
    }, () => { });

    const recomputeFromCache = () => {
      if (!active) return;
      setUnreadChatsCount(computeUnreadCount(chatRoomsCacheRef.current));
    };

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('chat_room_')) {
        recomputeFromCache();
      }
    };

    const stopChatResourceObserver = observeResourceChanges(['CHAT'], () => {
      void refreshUnreadChats();
    });

    window.addEventListener('chat_room_read_updated', recomputeFromCache);
    window.addEventListener('storage', handleStorage);

    return () => {
      active = false;
      unsubChat();
      stopChatResourceObserver();
      window.removeEventListener('chat_room_read_updated', recomputeFromCache);
      window.removeEventListener('storage', handleStorage);
    };
  }, [currentUser?.id, currentRole, isRestoringSession]);

  // Event-driven real-time synchronization via WebSocket STOMP
  React.useEffect(() => {
    if (routeAccess !== 'allowed' || isRestoringSession || !currentUser?.id) return;

    // A. Lắng nghe real-time notification events từ WebSocket STOMP
    const unsubWs = notificationWsClient.subscribeListener((notification) => {
      const ref = String(notification.referenceType || '').toUpperCase();
      if (
        !ref ||
        ref === 'INSPECTION_ORDER' ||
        ref === 'ORDER' ||
        ref === 'ESCROW' ||
        ref === 'SHIPMENT' ||
        ref === 'PAYMENT' ||
          ref === 'DISPUTE' || ref === 'REPORT'
      ) {
        void loadUserOrders(true);
      }
    });

    // B. Khi người dùng focus lại tab sau khi chuyển tab/cửa sổ khác -> Sync tức thì 1 lần
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !isUserIdle(30 * 60 * 1000)) {
        void loadUserOrders(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsubWs();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.id, loadUserOrders, routeAccess, isRestoringSession]);

  // Listen for instant order placement events across windows/tabs (debounced to avoid loop)
  React.useEffect(() => {
    let timer: any = null;
    const triggerDebouncedFetch = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadUserOrders(true);
      }, 600);
    };

    const stopReconciliation = observeResourceChanges(['ORDER', 'INSPECTION', 'SHIPMENT'], triggerDebouncedFetch);
    window.addEventListener('secondlife_order_placed_signal', triggerDebouncedFetch);
    window.addEventListener('secondlife_inspection_task_created', triggerDebouncedFetch);
    window.addEventListener('secondlife_order_assigned_signal', triggerDebouncedFetch);
    window.addEventListener('secondlife_appointment_countered', triggerDebouncedFetch);
    window.addEventListener('secondlife_appointment_scheduled', triggerDebouncedFetch);
    window.addEventListener('secondlife_appointment_confirmed', triggerDebouncedFetch);
    window.addEventListener('secondlife_appointment_rejected', triggerDebouncedFetch);
    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === 'secondlife_order_placed_signal' ||
        e.key === 'recent_placed_orders' ||
        e.key === 'center_inspection_orders' ||
        e.key === 'my_seller_inspection_orders' ||
        e.key?.startsWith('order_assigned_inspector_') ||
        e.key?.startsWith('order_appointment_')
      ) {
        triggerDebouncedFetch();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      if (timer) clearTimeout(timer);
      stopReconciliation();
      window.removeEventListener('secondlife_order_placed_signal', triggerDebouncedFetch);
      window.removeEventListener('secondlife_inspection_task_created', triggerDebouncedFetch);
      window.removeEventListener('secondlife_order_assigned_signal', triggerDebouncedFetch);
      window.removeEventListener('secondlife_appointment_countered', triggerDebouncedFetch);
      window.removeEventListener('secondlife_appointment_scheduled', triggerDebouncedFetch);
      window.removeEventListener('secondlife_appointment_confirmed', triggerDebouncedFetch);
      window.removeEventListener('secondlife_appointment_rejected', triggerDebouncedFetch);
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadUserOrders]);

  const handleOrderPlaced = (newOrder: EscrowOrder) => {
    try {
      if (newOrder.listing) {
        localStorage.setItem(`order_listing_${newOrder.id}`, JSON.stringify(newOrder.listing));
        if (newOrder.listing.id) {
          localStorage.setItem(`cached_post_${newOrder.listing.id}`, JSON.stringify(newOrder.listing));
        }
        if (newOrder.listing.title) {
          localStorage.setItem(`cached_post_title_${newOrder.listing.title.toLowerCase().trim()}`, JSON.stringify(newOrder.listing));
        }
      }
      localStorage.setItem(`order_buyer_info_${newOrder.id}`, JSON.stringify({
        buyerName: newOrder.buyerName,
        buyerPhone: newOrder.buyerPhone,
        buyerAddress: newOrder.buyerAddress,
        buyerId: newOrder.buyerId,
      }));
      if (newOrder.buyerId) {
        localStorage.setItem(`buyer_info_${newOrder.buyerId}`, JSON.stringify({
          name: newOrder.buyerName,
          phone: newOrder.buyerPhone,
        }));
      }

      // Persist to recent_placed_orders
      let existingRecent: EscrowOrder[] = [];
      try {
        const stored = localStorage.getItem('recent_placed_orders');
        if (stored) existingRecent = JSON.parse(stored);
      } catch { }
      const updatedRecent = [newOrder, ...existingRecent.filter((o) => o.id !== newOrder.id)].slice(0, 30);
      localStorage.setItem('recent_placed_orders', JSON.stringify(updatedRecent));
    } catch { }

    // Lập tức ẩn sản phẩm vừa mua khỏi sàn (status -> reserved)
    const boughtListingId = newOrder.listingId || newOrder.listing?.id;
    if (boughtListingId) {
      markListingAsBought(String(boughtListingId));
      setListings((prev) =>
        prev.map((l) =>
          String(l.id) === String(boughtListingId) ? { ...l, status: 'reserved', backendStatus: 'RESERVED' } : l
        )
      );
    }
    loadListingsFromBackend(true);

    setOrders((prev) => {
      const filtered = prev.filter((o) => o.id !== newOrder.id);
      const nextList = [newOrder, ...filtered];
      nextList.sort((a, b) => {
        const timeA = getSortableOrderTimestamp(a);
        const timeB = getSortableOrderTimestamp(b);
        if (timeB !== timeA) return timeB - timeA;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
      const seenActiveListingIds = new Set<string>();
      return nextList.filter((o) => {
        const isEnded = o.escrowStatus === 'REFUNDED_TO_BUYER' || o.escrowStatus === 'COMPLETED_RELEASED' || o.backendStatus === 'CANCELLED';
        const listingKey = String(o.listingId || o.listing?.id || '');
        if (listingKey && !isEnded) {
          if (seenActiveListingIds.has(listingKey)) return false;
          seenActiveListingIds.add(listingKey);
        }
        return true;
      });
    });
    setCheckoutListing(null);
    setCheckoutAgreedPrice(undefined);
    setCheckoutNegotiationId(undefined);
    setSelectedListing(null);
    navigatePath(paths.orders(currentRole) + (newOrder.hasInspectionService ? '?filter=inspecting' : '?filter=all'));
    if (newOrder.hasInspectionService) {
      try {
        sessionStorage.setItem('secondlife_orders_filter_tab', 'inspecting');
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('order_tab');
        newUrl.searchParams.delete('tab');
        newUrl.searchParams.delete('tap');
        if (newUrl.toString() !== window.location.href) {
          window.history.replaceState(null, '', newUrl.toString());
        }
        window.dispatchEvent(new Event('secondlife_tab_changed'));
      } catch { }
    } else {
      try {
        sessionStorage.setItem('secondlife_orders_filter_tab', 'all');
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('order_tab');
        newUrl.searchParams.delete('tab');
        newUrl.searchParams.delete('tap');
        if (newUrl.toString() !== window.location.href) {
          window.history.replaceState(null, '', newUrl.toString());
        }
        window.dispatchEvent(new Event('secondlife_tab_changed'));
      } catch { }
    }
    loadUserWallet();
    showToast(`Đã phong tỏa Escrow ${formatVND(newOrder.totalPaidVnd)} cho đơn hàng #${newOrder.id}! Bưu tá đang chuẩn bị lấy hàng.`);
  };

  const handleConfirmReceipt = async (orderId: string) => {
    const order = orderFeedRows.orders.find((item) => item.id === orderId) ||
      (orderFeedRows.detail?.id === orderId ? orderFeedRows.detail : undefined) || orders.find((item) => item.id === orderId);
    if (order && getBuyerInspectionStage(order)) return;
    try {
      await orderService.confirmDelivery(orderId);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`order_receipt_confirmed_${orderId}`, 'true');
      }
      setOrders((prev) =>
        prev.map((ord) =>
          ord.id === orderId
            ? { ...ord, escrowStatus: 'COMPLETED_RELEASED', backendStatus: 'COMPLETED', status: 'COMPLETED' }
            : ord
        )
      );
      showToast(lang === 'vi' ? 'Đã xác nhận nhận hàng! Tiền trong Escrow đã được giải ngân thành công cho người bán.' : 'Delivery confirmed! Escrow funds released to seller.');
      loadUserOrders(true);
      loadUserWallet();
    } catch (err: any) {
      console.warn('Backend confirmDelivery failed:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        (lang === 'vi' ? 'Không thể xác nhận nhận hàng. Vui lòng thử lại.' : 'Failed to confirm delivery. Please try again.');
      showToast(errMsg);
    }
  };

  const handleMarkShipped = async (orderId: string) => {
    try {
      await orderService.markAsShipped(orderId);
    } catch (err: any) {
      console.warn('Backend markAsShipped fallback:', err);
    }
    setOrders((prev) =>
      prev.map((ord) =>
        ord.id === orderId ? { ...ord, escrowStatus: 'SHIPPED_TO_BUYER' } : ord
      )
    );
    refreshOrderFeedRef.current();
    showToast(lang === 'vi' ? 'Đã xác nhận gửi hàng! Bưu tá đang vận chuyển đến người mua.' : 'Marked as shipped!');
  };

  const handleCancelOrder = async (
    orderId: string,
    cancelData?: { reasonCode: 'BUYER_REQUESTED' | 'SELLER_OUT_OF_STOCK' | 'SELLER_CANNOT_FULFILL'; reason: string }
  ) => {
    let targetOrder = orderFeedRows.orders.find((order) => order.id === orderId) ||
      (orderFeedRows.detail?.id === orderId ? orderFeedRows.detail : undefined) || orders.find((o) => o.id === orderId);
    if (!targetOrder) {
      try {
        const rawAll = localStorage.getItem('all_orders_cache');
        if (rawAll) {
          const parsed: EscrowOrder[] = JSON.parse(rawAll);
          targetOrder = parsed.find((o) => String(o.id) === String(orderId));
        }
      } catch { }
    }
    if (!targetOrder) {
      try {
        const rawRecent = localStorage.getItem('recent_placed_orders');
        if (rawRecent) {
          const parsed: EscrowOrder[] = JSON.parse(rawRecent);
          targetOrder = parsed.find((o) => String(o.id) === String(orderId));
        }
      } catch { }
    }
    if (!targetOrder) {
      try {
        const rawSeller = localStorage.getItem('my_seller_inspection_orders');
        if (rawSeller) {
          const parsed: EscrowOrder[] = JSON.parse(rawSeller);
          targetOrder = parsed.find((o) => String(o.id) === String(orderId));
        }
      } catch { }
    }
    if (!targetOrder) {
      try {
        const rawCenter = localStorage.getItem('center_inspection_orders');
        if (rawCenter) {
          const parsed: EscrowOrder[] = JSON.parse(rawCenter);
          targetOrder = parsed.find((o) => String(o.id) === String(orderId));
        }
      } catch { }
    }

    const isSellerCancel = targetOrder?.sellerId === currentUser?.id || currentRole === 'seller';
    const effectiveCancelData = cancelData || (isSellerCancel ? {
      reasonCode: 'SELLER_OUT_OF_STOCK' as const,
      reason: 'Người bán hết hàng hoặc không thể chuẩn bị đơn hàng này.',
    } : {
      reasonCode: 'BUYER_REQUESTED' as const,
      reason: 'Người mua yêu cầu hủy đơn hàng.',
    });

    const isInspectionOrder = Boolean(
      targetOrder?.hasInspectionService ||
      targetOrder?.inspectionMethod ||
      (targetOrder?.inspectionFeeVnd && targetOrder.inspectionFeeVnd > 0) ||
      targetOrder?.escrowStatus === 'AWAITING_INSPECTION' ||
      targetOrder?.status === 'WAITING_INSPECTION' ||
      targetOrder?.status === 'CONFIRMED_PENDING_DISPATCH'
    );

    try {
      // Gọi backend hủy đơn trước khi cập nhật state / localStorage
      if (isInspectionOrder) {
        if (isSellerCancel) {
          await inspectorService.respondRequest(orderId, {
            action: 'REJECT',
            sellerConsentZinLoss: false,
            rejectReason: effectiveCancelData.reason,
          });
        } else {
          await inspectorService.buyerRespondRequest(orderId, {
            action: 'REJECT',
            note: effectiveCancelData.reason,
          });
        }
      } else {
        // Đơn hàng tiêu chuẩn (không kiểm định): gọi backend hủy đơn
        await orderService.cancelOrder(orderId, effectiveCancelData);
      }

      // Lưu thông tin lý do hủy vào localStorage sau khi backend xác nhận thành công
      try {
        localStorage.setItem(`order_cancellation_info_${orderId}`, JSON.stringify(effectiveCancelData));
        localStorage.setItem(`order_cancelled_${orderId}`, 'true');
      } catch { }

      setOrders((prev) =>
        prev.map((ord) =>
          String(ord.id) === String(orderId)
            ? {
              ...ord,
              escrowStatus: 'REFUNDED_TO_BUYER',
              backendStatus: 'CANCELLED',
              status: 'CANCELLED',
              cancellationReasonCode: effectiveCancelData.reasonCode,
              cancellationReason: effectiveCancelData.reason,
            }
            : ord
        )
      );

      // Cập nhật recent_placed_orders, all_orders_cache, center_inspection_orders và my_seller_inspection_orders
      try {
        const updateStorageOrder = (key: string) => {
          try {
            const stored = localStorage.getItem(key);
            if (stored) {
              const parsed: EscrowOrder[] = JSON.parse(stored);
              const updated = parsed.map((o) =>
                String(o.id) === String(orderId)
                  ? {
                    ...o,
                    escrowStatus: 'REFUNDED_TO_BUYER' as const,
                    backendStatus: 'CANCELLED' as const,
                    status: 'CANCELLED',
                    cancellationReasonCode: effectiveCancelData.reasonCode,
                    cancellationReason: effectiveCancelData.reason,
                  }
                  : o
              );
              localStorage.setItem(key, JSON.stringify(updated));
            }
          } catch { }
        };

        updateStorageOrder('recent_placed_orders');
        updateStorageOrder('all_orders_cache');
        updateStorageOrder('center_inspection_orders');
        updateStorageOrder('my_seller_inspection_orders');
        localStorage.setItem(`order_cancelled_${orderId}`, 'true');
        // TUYỆT ĐỐI GIỮ LẠI order_listing_${orderId} để đơn hàng đã hủy không bị mất thông tin sản phẩm và hiển thị đầy đủ
      } catch { }

      // Lập tức khôi phục bài đăng thành ACTIVE trên sàn (vì đơn đã hủy)
      let cancelledListingId = targetOrder?.listingId || targetOrder?.listing?.id || (targetOrder as any)?.postId || (targetOrder as any)?.post?.id;
      if (!cancelledListingId) {
        try {
          const rawOrderListing = localStorage.getItem(`order_listing_${orderId}`);
          if (rawOrderListing) {
            const parsed = JSON.parse(rawOrderListing);
            if (parsed?.id) cancelledListingId = parsed.id;
          }
        } catch { }
      }

      if (cancelledListingId) {
        markListingAsAvailable(String(cancelledListingId));
        reconcileBoughtListingIds();
        setListings((prev) => {
          let found = false;
          const updated = prev.map((l) => {
            if (String(l.id) === String(cancelledListingId)) {
              found = true;
              return { ...l, status: 'active' as const, backendStatus: 'ACTIVE' as const };
            }
            return l;
          });
          if (!found && targetOrder?.listing) {
            updated.unshift({
              ...targetOrder.listing,
              id: String(cancelledListingId),
              status: 'active' as const,
              backendStatus: 'ACTIVE' as const,
            });
          }
          return updated;
        });
      }

      // Hoàn trả số dư ví cho Người Mua
      const refundAmount = targetOrder?.totalPaidVnd || ((targetOrder?.itemPriceVnd || 0) + (targetOrder?.shippingFeeVnd || 0) + (targetOrder?.inspectionFeeVnd || 0));
      if (refundAmount > 0 && (targetOrder?.buyerId === currentUser?.id || currentRole === 'buyer')) {
        setWalletBalance((prev) => prev + refundAmount);
        setCurrentUser((prev) => {
          if (!prev) return prev;
          const currentBal = prev.walletBalanceVnd ?? prev.walletBalance ?? 0;
          const newBal = currentBal + refundAmount;
          return { ...prev, walletBalance: newBal, walletBalanceVnd: newBal };
        });
      }

      loadListingsFromBackend(true);
      loadUserOrders(true);
      loadUserWallet();
      showToast(lang === 'vi' ? 'Đã hủy đơn hàng! Tiền ký quỹ Escrow đã được hoàn lại 100% vào ví người mua.' : 'Order cancelled and refunded to buyer.');
    } catch (err: any) {
      console.warn('handleCancelOrder error:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        (lang === 'vi' ? 'Không thể hủy đơn hàng. Vui lòng thử lại.' : 'Failed to cancel order. Please try again.');
      showToast(errMsg);
    }
  };

  const handleOpenDispute = (order: EscrowOrder) => {
    if (order.buyerId !== currentUser?.id || !canOpenOrderDispute(order)) {
      showToast(lang === 'vi' ? 'Đơn hàng hiện không đủ điều kiện khiếu nại.' : 'This order is not eligible for a dispute.');
      return;
    }
    setReportingOrderForDispute(order);
  };

  const handleCompleteInspection = (
    orderId: string,
    verdict: 'PASS' | 'FAIL',
    tamperSeal: string,
    summary: string,
    meta?: any
  ) => {
    const isPass = verdict === 'PASS';
    const nextEscrowStatus: EscrowStatus = isPass ? 'INSPECTION_PASSED' : 'INSPECTION_FAILED';
    const nextBackendStatus = isPass ? 'PASSED' : 'FAILED';
    const targetOrder = orders.find((o) => o.id === orderId) || meta?.order;

    const conditionScore =
      typeof meta?.conditionScore === 'number'
        ? meta.conditionScore
        : isPass
          ? 96
          : 40;
    const conditionGrade = meta?.conditionGrade || targetOrder?.listing?.conditionGrade || 'Like New';
    const inspectorPhotos =
      meta?.inspectorPhotos && meta.inspectorPhotos.length > 0
        ? meta.inspectorPhotos
        : ([targetOrder?.listing?.photos?.front, targetOrder?.listing?.photos?.back].filter(Boolean) as string[]);

    const inspectionReport: InspectionReport = {
      id: `REP-${Math.floor(1000 + Math.random() * 9000)}`,
      orderId: orderId,
      centerId: targetOrder?.inspectionCenterId || 'center-hcm-01',
      centerName: targetOrder?.inspectionCenterName || 'SecondLife Hub Flagship Lab',
      inspectorName: currentUser?.name || 'KTV Trưởng Hải Đăng (Level 4)',
      inspectedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      verdict,
      detectedGrade: conditionGrade,
      conditionScore,
      tamperSealId: tamperSeal,
      checklistResults: meta?.checklistResults || [],
      inspectorPhotos,
      summaryNotes: summary || (isPass ? 'Đạt tiêu chuẩn thẩm định kỹ thuật 100%' : 'Không đạt yêu cầu kỹ thuật'),
    };

    // 1. Cập nhật in-memory state orders
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id === orderId) {
          return {
            ...ord,
            escrowStatus: nextEscrowStatus,
            backendStatus: nextBackendStatus as any,
            status: nextBackendStatus,
            inspectionReport,
            updatedAt: new Date().toISOString(),
            ...(isPass
              ? {}
              : {
                cancellationReasonCode: 'INSPECTION_FAILED',
                cancellationReason: `Sản phẩm không đạt kiểm định Hub: ${meta?.inspectorNotes || summary || 'Không đạt quy chuẩn kỹ thuật'}`,
              }),
          };
        }
        return ord;
      })
    );

    // 2. Cập nhật và lưu vào recent_placed_orders trong localStorage
    try {
      const rawRecent = localStorage.getItem('recent_placed_orders');
      if (rawRecent) {
        const list: EscrowOrder[] = JSON.parse(rawRecent);
        const updatedList = list.map((ord) => {
          if (ord.id === orderId) {
            return {
              ...ord,
              escrowStatus: nextEscrowStatus,
              backendStatus: nextBackendStatus as any,
              status: nextBackendStatus,
              inspectionReport,
              updatedAt: new Date().toISOString(),
              ...(isPass
                ? {}
                : {
                  cancellationReasonCode: 'INSPECTION_FAILED',
                  cancellationReason: `Sản phẩm không đạt kiểm định Hub: ${meta?.inspectorNotes || summary || 'Không đạt quy chuẩn kỹ thuật'}`,
                }),
            };
          }
          return ord;
        });
        localStorage.setItem('recent_placed_orders', JSON.stringify(updatedList));
      }
    } catch (e) {
      console.warn('Failed to persist inspection result to recent_placed_orders:', e);
    }

    // 3. Cập nhật và lưu vào center_inspection_orders trong localStorage
    try {
      const rawCenter = localStorage.getItem('center_inspection_orders');
      if (rawCenter) {
        const listCenter = JSON.parse(rawCenter);
        const updatedCenter = listCenter.map((ord: any) => {
          if (ord.id === orderId) {
            return {
              ...ord,
              escrowStatus: nextEscrowStatus,
              status: nextBackendStatus,
              backendStatus: nextBackendStatus,
              inspectionReport,
              updatedAt: new Date().toISOString(),
            };
          }
          return ord;
        });
        localStorage.setItem('center_inspection_orders', JSON.stringify(updatedCenter));
      }
    } catch (e) {
      console.warn('Failed to persist inspection result to center_inspection_orders:', e);
    }

    try {
      localStorage.setItem(`inspection_status_${orderId}`, nextBackendStatus);
      window.dispatchEvent(new CustomEvent('secondlife_inspection_completed', {
        detail: { orderId, status: nextBackendStatus }
      }));
    } catch (e) {
      console.warn('Failed to save inspection_status to localStorage:', e);
    }

    // 4. Phát thông báo tình trạng đến Người mua (Buyer) và Người bán (Seller)
    const productTitle = targetOrder?.listing?.title || 'Sản phẩm kiểm định';
    const shortOrderId = orderId.length > 8 ? orderId.slice(0, 8).toUpperCase() : orderId;
    const targetBuyerId = targetOrder?.buyerId || 'buyer-current';
    const targetSellerId = targetOrder?.sellerId || targetOrder?.listing?.sellerId || 'seller-01';

    // A. Thông báo cho Người mua (Buyer)
    if (isPass) {
      const buyerNotif: NotificationItem = {
        id: `notif-insp-buyer-pass-${orderId}-${Date.now()}`,
        title: `Kết quả kiểm định: ĐẠT TIÊU CHUẨN (${conditionGrade} • ${conditionScore}/100)`,
        message: `Sản phẩm "${productTitle}" (Đơn #${shortOrderId}) đã được kiểm định ĐẠT TIÊU CHUẨN tại Hub SecondLife và dán tem niêm phong #${tamperSeal}. Vui lòng xem biên bản kiểm định chi tiết và xác nhận quyết định nhận hàng!`,
        type: 'INSPECTION',
        referenceId: orderId,
        referenceType: 'INSPECTION_ORDER',
        actionUrl: paths.decision('buyer', orderId),
        isRead: false,
        readAt: null,
        createdAt: new Date().toISOString(),
        recipientId: targetBuyerId,
        recipientRole: 'buyer',
      };
      saveScopedLocalNotification(buyerNotif, targetBuyerId, 'buyer');
    } else {
      const buyerNotif: NotificationItem = {
        id: `notif-insp-buyer-fail-${orderId}-${Date.now()}`,
        title: `Kết quả kiểm định: KHÔNG ĐẠT TIÊU CHUẨN`,
        message: `Sản phẩm "${productTitle}" (Đơn #${shortOrderId}) KHÔNG ĐẠT tiêu chuẩn chất lượng tại Hub. Lý do: ${meta?.inspectorNotes || summary || 'Không đúng mô tả kỹ thuật'}. Phí kiểm định và vận chuyển được chia theo tỷ lệ đã thống nhất. Nếu có khoản dự phòng cước trả hàng, phần dư sẽ được hoàn theo tỷ lệ này sau khi trừ cước thực tế.`,
        type: 'INSPECTION',
        referenceId: orderId,
        referenceType: 'INSPECTION_ORDER',
        actionUrl: paths.orders('buyer', orderId) + '?filter=disputed',
        isRead: false,
        readAt: null,
        createdAt: new Date().toISOString(),
        recipientId: targetBuyerId,
        recipientRole: 'buyer',
      };
      saveScopedLocalNotification(buyerNotif, targetBuyerId, 'buyer');
    }

    // B. Thông báo cho Người bán (Seller)
    if (isPass) {
      const sellerNotif: NotificationItem = {
        id: `notif-insp-seller-pass-${orderId}-${Date.now()}`,
        title: `Sản phẩm của bạn đã ĐẠT CHUẨN kiểm định Hub`,
        message: `Thiết bị "${productTitle}" (Đơn #${shortOrderId}) của bạn đã được Hub kiểm định ĐẠT CHUẨN (${conditionGrade} • ${conditionScore}/100) và niêm phong bằng mã tem #${tamperSeal}. Đơn hàng đang được gửi thông báo đến Người mua để xác nhận giao hàng.`,
        type: 'INSPECTION',
        referenceId: orderId,
        referenceType: 'INSPECTION_ORDER',
        actionUrl: paths.orders('seller', orderId) + '?filter=inspecting',
        isRead: false,
        readAt: null,
        createdAt: new Date().toISOString(),
        recipientId: targetSellerId,
        recipientRole: 'seller',
      };
      saveScopedLocalNotification(sellerNotif, targetSellerId, 'seller');
    } else {
      const sellerNotif: NotificationItem = {
        id: `notif-insp-seller-fail-${orderId}-${Date.now()}`,
        title: `Sản phẩm KHÔNG ĐẠT tiêu chuẩn kiểm định Hub`,
        message: `Thiết bị "${productTitle}" (Đơn #${shortOrderId}) không vượt qua thẩm định tại Hub. Lý do: ${meta?.inspectorNotes || summary || 'Không đúng mô tả kỹ thuật'}. Trung tâm sẽ liên hệ để làm thủ tục hoàn trả thiết bị về địa chỉ kho của bạn.`,
        type: 'INSPECTION',
        referenceId: orderId,
        referenceType: 'INSPECTION_ORDER',
        actionUrl: paths.orders('seller', orderId) + '?filter=disputed',
        isRead: false,
        readAt: null,
        createdAt: new Date().toISOString(),
        recipientId: targetSellerId,
        recipientRole: 'seller',
      };
      saveScopedLocalNotification(sellerNotif, targetSellerId, 'seller');
    }

    // 5. Phát tín hiệu toàn cục để cập nhật chuông và danh sách đơn hàng
    try {
      window.dispatchEvent(
        new CustomEvent('secondlife_inspection_completed', {
          detail: { orderId, verdict, tamperSeal, inspectionReport },
        })
      );
      window.dispatchEvent(new CustomEvent('orders_updated'));
      window.dispatchEvent(new Event('storage'));
    } catch { }

    showToast(
      isPass
        ? `Đã thẩm định ĐẠT CHUẨN đơn hàng #${shortOrderId}! Tem NFC: #${tamperSeal}. Đã gửi thông báo kết quả đến Người mua và Người bán.`
        : `Đã thẩm định KHÔNG ĐẠT đơn hàng #${shortOrderId}. Đã gửi thông báo kết quả đến Người mua và Người bán.`
    );
  };

  const handleResolveDispute = (disputeId: string, decision: 'REFUND_BUYER' | 'RELEASE_SELLER') => {
    const disp = disputes.find((d) => d.id === disputeId);
    if (!disp) return;

    setDisputes((prev) => prev.filter((d) => d.id !== disputeId));
    if (disp.orderId) {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id === disp.orderId) {
            return {
              ...o,
              escrowStatus: decision === 'REFUND_BUYER' ? 'REFUNDED_TO_BUYER' : 'COMPLETED_RELEASED'
            };
          }
          return o;
        })
      );
    }
    showToast(
      decision === 'REFUND_BUYER'
        ? `Trọng tài phán quyết: Hoàn trả 100% tiền qua Escrow cho Người mua.`
        : `Trọng tài phán quyết: Bác khiếu nại, giải ngân tiền cho Người bán.`
    );
  };

  React.useEffect(() => {
    if (isRestoringSession) return;
    if (['admin', 'inspector', 'inspection_center'].includes(effectiveRole) && (browserLocation === '/' || activeTab === 'home')) {
      navigatePath(getRoleLandingPath(effectiveRole), { replace: true });
      return;
    }
    if (routeAccess === 'login') {
      navigatePath(`/login?redirect=${encodeURIComponent(browserLocation)}`, { replace: true });
      return;
    }
    if (routeAccess === 'unauthorized') { navigatePath(paths.unauthorized, { replace: true }); return; }
    if (route.url !== browserLocation) { navigatePath(route.url, { replace: true }); return; }
    const authMode = route.modal === 'login' || route.modal === 'register' || route.modal === 'forgot' ? route.modal : null;
    setIsAuthModalOpen(Boolean(authMode));
    if (authMode) setAuthModalMode(authMode);
    setIsProfileDialogOpen(route.modal === 'profile');
    if (route.modal !== 'product') setSelectedListing(null);
    if (route.params.inspectionId && activeTab === 'buyer-inspection-decision') {
      setInspectionDecisionOrderId(route.params.inspectionId);
      const targetId = route.params.inspectionId;
      const found = orders.find((order) => order.id === targetId || (order as any).inspectionOrderId === targetId) ||
        (() => {
          try {
            const raw = localStorage.getItem('all_orders_cache');
            if (raw) {
              const list: EscrowOrder[] = JSON.parse(raw);
              return list.find((o) => o.id === targetId || (o as any).inspectionOrderId === targetId) || null;
            }
          } catch { }
          return null;
        })();
      if (found) {
        setInspectionDecisionOrder(found);
      }
    }
  }, [browserLocation, routeAccess, isRestoringSession, orders, activeTab, route.params.inspectionId]);

  const [routeProductError, setRouteProductError] = useState<string | null>(null);
  const selectedListingRef = React.useRef(selectedListing);
  selectedListingRef.current = selectedListing;
  const checkoutListingRef = React.useRef(checkoutListing);
  checkoutListingRef.current = checkoutListing;

  const editProductId = activeTab === 'create-listing' ? route.params.productId : undefined;
  const [draftEdit, setDraftEdit] = useState<{
    postId: string;
    ownerId: string;
    result: 'ready' | 'locked' | 'failed';
    listing?: Listing;
  } | null>(null);
  const editResult = draftEdit?.postId === editProductId && draftEdit?.ownerId === currentUserId ? draftEdit : null;
  const editingDraft = editResult?.listing;

  React.useEffect(() => {
    setDraftEdit(null);
    if (!editProductId || !currentUserId || routeAccess !== 'allowed' || isRestoringSession) return;
    const controller = new AbortController();
    const target = { postId: editProductId, ownerId: currentUserId };
    postService.getMyPostDetail(editProductId, controller.signal).then((post) => {
      if (controller.signal.aborted) return;
      if (!post.sellerActions?.editContent) {
        setDraftEdit({ ...target, result: 'locked' });
        return;
      }
      const listing = {
        ...mapBackendPostToListing(post),
        title: post.title ?? '',
        description: post.description ?? post.aiDescription ?? '',
        backendStatus: post.status,
      };
      setDraftEdit({ ...target, result: 'ready', listing });
    }).catch(() => {
      if (!controller.signal.aborted) setDraftEdit({ ...target, result: 'failed' });
    });
    return () => controller.abort();
  }, [editProductId, currentUserId, routeAccess, isRestoringSession, mapBackendPostToListing]);

  React.useEffect(() => {
    let cancelled = false;
    const productId = route.params.productId;
    setRouteProductError(null);
    if (!productId || activeTab === 'create-listing' || routeAccess !== 'allowed' || isRestoringSession) return;
    if (selectedListing?.id === productId || selectedListingRef.current?.id === productId || checkoutListing?.id === productId || checkoutListingRef.current?.id === productId) return;
    const load = route.role === 'seller' ? postService.getMyPostDetail(productId)
      : route.role === 'admin' ? adminPostService.getAdminPosts().then((response) => {
          const posts = response?.content || response?.items || (Array.isArray(response) ? response : []);
          return posts.find((post: any) => String(post.id || post.postId) === productId);
        }) : postService.getListingDetail(productId);
    load.then((data) => {
      if (cancelled) return;
      if (!data) { setRouteProductError('Không tìm thấy sản phẩm hoặc sản phẩm không còn công khai.'); return; }
      initialSellerDetail.current = route.role === 'seller' ? data as SellerPostDetailDto : null;
      setSelectedListing(mapBackendPostToListing(data));
    }).catch((error) => { if (!cancelled) setRouteProductError(error.message || 'Không thể tải sản phẩm.'); });
    return () => { cancelled = true; };
  }, [browserLocation, routeAccess, isRestoringSession, mapBackendPostToListing, selectedListing?.id, checkoutListing?.id]);

  if (routeAccess !== 'allowed') return <ViewLoadingFallback />;
  if (activeTab === 'mobile-withdrawal-upload') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <MobileWithdrawalEvidenceUploadPage />
      </Suspense>
    );
  }
  if (activeTab === 'unauthorized' || activeTab === 'not-found') {
    const landingHome = effectiveUser ? getRoleLandingPath(effectiveRole) : '/';
    return <RouteStatusPage status={activeTab} home={landingHome} />;
  }
  if (editProductId && !editingDraft) {
    if (!editResult) return <ViewLoadingFallback />;
    const dashboardPath = pathForTab('seller-dashboard', 'seller');
    const locked = editResult.result === 'locked';
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] p-4">
        <section className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#24263e]">
            {locked
              ? (lang === 'vi' ? 'Bài đăng đã khóa chỉnh sửa' : 'Listing editing is locked')
              : (lang === 'vi' ? 'Không thể mở bài đăng' : 'Could not open this listing')}
          </h1>
          {locked && (
            <p className="text-sm text-slate-600">
              {lang === 'vi'
                ? 'Bạn có thể sửa nội dung bản nháp hoặc bài bị từ chối chưa trừ credit đăng bài.'
                : 'You can edit drafts and rejected listings that have not used a listing credit.'}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2 text-sm font-semibold">
            {locked && (
              <button
                type="button"
                onClick={() => navigatePath(paths.sellerProduct(editProductId), { state: { returnPath: dashboardPath } })}
                className="rounded-xl bg-[#24263e] px-4 py-2 text-white hover:bg-black"
              >
                {lang === 'vi' ? 'Xem chi tiết' : 'View details'}
              </button>
            )}
            <button type="button" onClick={() => navigatePath(dashboardPath)} className="rounded-xl border border-slate-200 px-4 py-2 text-slate-700 hover:bg-slate-50">
              {lang === 'vi' ? 'Về kênh người bán' : 'Back to Seller Dashboard'}
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col font-sans bg-[#faf8f5] text-[#24263e] selection:bg-[#c34c36] selection:text-white ${activeTab === 'chat' && !checkoutListing ? 'h-screen max-h-screen overflow-hidden' : ''
      }`}>
      {/* Navigation */}
      {activeTab !== 'admin-dashboard' &&
        activeTab !== 'inspection-center' &&
        activeTab !== 'inspection-hub' &&
        activeTab !== 'staff-workspace' && (
          <Navbar
            currentRole={currentRole}
            onRoleChange={handleRoleChange}
            lang={lang}
            onLangChange={setLang}
            activeTab={activeTab}
            onTabChange={(tab) => {
              if (tab === 'create-listing') {
                setCreateListingReturnTab(activeTab === 'seller-dashboard' ? 'seller-dashboard' : 'marketplace');
              }
              handleTabChange(tab);
            }}
            activeOrdersCount={(() => {
              if (activeTab === 'orders' && orderFeed.counts) {
                const c = orderFeed.counts;
                return (c.awaiting_pickup || 0) + (c.inspecting || 0) + (c.shipping || 0) + (c.delivered || 0) + (c.disputed || 0);
              }
              return orders.filter((o) => {
                if (o.escrowStatus === 'COMPLETED_RELEASED' || o.escrowStatus === 'REFUNDED_TO_BUYER' || (o as any).status === 'CANCELLED') return false;
                if (currentRole === 'seller') {
                  return isOrderBelongingToSeller(o, currentUser?.id, currentUser?.name, currentUser?.email);
                }
                if (currentRole === 'buyer') {
                  return isOrderBelongingToBuyer(o, currentUser?.id, currentUser?.name, currentUser?.email);
                }
                return true;
              }).length;
            })()}
            unreadChatsCount={unreadChatsCount}
            currentUser={currentUser}
            onOpenAuth={openAuth}
            onLogout={() => {
              setIsLogoutModalOpen(true);
            }}
            onOpenProfile={() => {
              if (!currentUser) {
                requireAuth(undefined, lang === 'vi' ? 'Vui lòng đăng nhập để xem hồ sơ cá nhân.' : 'Please log in to view your profile.');
              } else {
                openProfile();
              }
            }}
            onOpenTopUp={() => {
              if (!currentUser) {
                requireAuth(undefined, lang === 'vi' ? 'Vui lòng đăng nhập để nạp xu.' : 'Please log in to top up credit.');
              } else {
                setIsTopUpModalOpen(true);
              }
            }}
            userCreditBalance={userCreditBalance}
            userCredit={userCredit}
            walletBalance={walletBalance}
            token={getAccessToken()}
            onNavigateNotification={handleNotificationNavigate}
            onOpenNotifications={() => handleTabChange('notifications')}
            onOpenSellerRegister={() => {
              if (currentUser && ['admin', 'inspector'].includes(currentUser.role)) {
                showToast(lang === 'vi'
                  ? 'Tài khoản Quản trị viên và Kỹ sư Hub không được đăng ký làm Người Bán.'
                  : 'Admin and Inspector roles cannot register as sellers.');
                return;
              }
              setIsSellerRegistrationModalOpen(true);
            }}
          />
        )}

      {/* Floating Welcome & System Toast Notification (Positioned at top-right below navbar) */}
      {toastMessage && (
        <div className="fixed top-24 sm:top-28 right-4 sm:right-6 lg:right-8 z-[100] w-[calc(100%-2rem)] sm:w-auto min-w-[320px] max-w-md bg-gradient-to-r from-[#fbf8f3] via-[#f5ede3] to-[#ebdccb] backdrop-blur-2xl text-[#2b1d16] px-4.5 py-3.5 rounded-2xl shadow-2xl border-2 border-[#cea981]/60 flex items-center gap-3.5 transition-all duration-300 transform scale-100 animate-in fade-in slide-in-from-top-3">
          <div className="w-9 h-9 rounded-xl bg-[#2b1d16] flex items-center justify-center shrink-0 shadow-md ring-2 ring-[#cea981]/40">
            <Sparkles className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div className="flex-1 pr-2 min-w-0">
            <span className="text-xs sm:text-sm font-extrabold tracking-wide text-[#2b1d16] leading-tight block break-words">{toastMessage}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="w-7 h-7 rounded-full bg-[#2b1d16]/10 hover:bg-[#2b1d16]/20 text-[#2b1d16] flex items-center justify-center text-xs transition-colors shrink-0 cursor-pointer border border-[#2b1d16]/20 font-bold"
            title="Đóng"
          >
            ✕
          </button>
        </div>
      )}


      {/* Main Content Area */}
      <main
        className={
          checkoutListing
            ? 'flex-1 w-full p-0 m-0 bg-[#f8fafc]'
            : activeTab === 'chat'
              ? 'flex-1 min-h-0 w-full p-2 sm:p-2.5 m-0 overflow-hidden flex flex-col'
              : activeTab === 'admin-dashboard' ||
                activeTab === 'inspection-center' ||
                activeTab === 'inspection-hub' ||
                activeTab === 'staff-workspace' ||
                activeTab === 'buyer-inspection-decision'
                ? 'flex-1 w-full p-0 m-0'
                : 'flex-1 w-full px-3 sm:px-5 lg:px-6 pt-3 sm:pt-4 pb-8 m-0'
        }
      >
        <Suspense fallback={<ViewLoadingFallback />}>
          {checkoutListing ? (
            <CheckoutModal
              listing={checkoutListing}
              currentUser={currentUser}
              agreedPrice={checkoutAgreedPrice}
              negotiationId={checkoutNegotiationId}
              onOpenDeposit={() => setIsTopUpModalOpen(true)}
              onNavigateToChat={(item, prefill) => {
                const closedListingId = checkoutListing?.id;
                if (closedListingId) {
                  markListingAsAvailable(String(closedListingId));
                }
                setCheckoutListing(null);
                setCheckoutAgreedPrice(undefined);
                setCheckoutNegotiationId(undefined);
                openChat(item, 'inspection_proposal', prefill);
              }}
              onClose={() => {
                const closedListingId = checkoutListing?.id;
                if (closedListingId) {
                  markListingAsAvailable(String(closedListingId));
                  reconcileBoughtListingIds();
                  setListings((prev) =>
                    prev.map((l) =>
                      String(l.id) === String(closedListingId) ? { ...l, status: 'active', backendStatus: 'ACTIVE' } : l
                    )
                  );
                }
                setCheckoutListing(null);
                setCheckoutAgreedPrice(undefined);
                setCheckoutNegotiationId(undefined);
                if (!selectedListing && route.modal === 'product') closeRouteModal(paths.products);
                loadListingsFromBackend(true);
              }}
              onCancelUnpaid={(msg) => {
                const cancelledListingId = checkoutListing?.id;
                if (cancelledListingId) {
                  markListingAsAvailable(String(cancelledListingId));
                  reconcileBoughtListingIds();
                  setListings((prev) =>
                    prev.map((l) =>
                      String(l.id) === String(cancelledListingId) ? { ...l, status: 'active', backendStatus: 'ACTIVE' } : l
                    )
                  );
                }
                setCheckoutListing(null);
                setCheckoutAgreedPrice(undefined);
                setCheckoutNegotiationId(undefined);
                if (!selectedListing && route.modal === 'product') closeRouteModal(paths.products);
                loadListingsFromBackend(true);
                showToast(msg || (lang === 'vi' ? 'Đơn hàng chưa được thanh toán! Đã quay lại trang mua hàng.' : 'Order not paid. Returned to shopping page.'));
              }}
              showToast={showToast}
              onOrderPlaced={handleOrderPlaced}
              lang={lang}
            />
          ) : (
            <>
              {activeTab === 'terms-of-service' && (
                <TermsOfServicePage onBack={() => navigatePath(effectiveUser ? getRoleLandingPath(effectiveRole) : '/')} />
              )}

              {activeTab === 'home' && (
                <HomePageView
                  lang={lang}
                  currentUser={currentUser}
                  onExploreMarketplace={() => setActiveTab('marketplace')}
                  onCreateListing={() => {
                    if (!currentUser) {
                      setPendingTab('create-listing');
                      requireAuth(undefined, lang === 'vi'
                        ? 'Vui lòng đăng nhập để thử nghiệm định giá AI và đăng bán sản phẩm.'
                        : 'Please log in to experience AI valuation and create listings.');
                    } else if (['admin', 'inspector'].includes(currentUser.role)) {
                      showToast(lang === 'vi'
                        ? 'Tài khoản Quản trị viên và Kỹ sư Hub không được đăng ký làm Người Bán.'
                        : 'Admin and Inspector roles cannot register as sellers.');
                    } else if (currentUser.role !== 'seller' && currentUser.role !== 'staff') {
                      setIsSellerRegistrationModalOpen(true);
                    } else {
                      setActiveTab('create-listing');
                    }
                  }}
                  onOpenAuth={openAuth}
                />
              )}

              {activeTab === 'marketplace' && (
                <MarketplaceView
                  mapListing={mapBackendPostToListing}
                  refreshVersion={marketplaceRefreshVersion}
                  onSelectListing={(listing) => openProduct(listing)}
                  lang={lang}
                />
              )}

              {activeTab === 'seller-dashboard' && (
                <SellerDashboardView
                  listings={listings}
                  orders={orders}
                  onSelectListing={(listing) => openProduct(listing, true)}
                  onCreateListing={(draft) => {
                    setCreateListingReturnTab('seller-dashboard');
                    navigatePath(draft?.id ? paths.editProduct(draft.id) : pathForTab('create-listing', currentRole));
                  }}
                  onDeleteListing={(listingId) => {
                    setListings((prev) => prev.filter((l) => l.id !== listingId));
                  }}
                  onViewOrders={() => handleTabChange('orders')}
                  onViewWithdrawalHistory={() => navigatePath(paths.withdrawals('seller'))}
                  currentUser={currentUser}
                  lang={lang}
                />
              )}

              {activeTab === 'create-listing' && (
                currentUser && currentUser.role !== 'seller' && currentUser.role !== 'staff' ? (
                  <div className="py-12 px-4 text-center max-w-xl mx-auto space-y-4">
                    <div className="w-16 h-16 rounded-3xl bg-[#faf8f5] text-[#24263e] flex items-center justify-center mx-auto shadow-md">
                      <Store className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {lang === 'vi' ? 'Bạn cần đăng ký thành người bán' : 'Seller Registration Required'}
                    </h3>
                    <p className="text-sm text-slate-500">
                      {lang === 'vi'
                        ? 'Để đảm bảo chất lượng kiểm định Hub và an toàn giao dịch qua quỹ Escrow, vui lòng hoàn tất đăng ký thông tin gian hàng và xác thực eKYC trước khi đăng bán sản phẩm.'
                        : 'To ensure Hub inspection quality and Escrow transaction safety, please register your store profile and complete eKYC before posting listings.'}
                    </p>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        onClick={() => setActiveTab('marketplace')}
                        className="px-5 py-2.5 rounded-xl border border-gray-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition cursor-pointer"
                      >
                        {lang === 'vi' ? 'Quay lại Sàn' : 'Back to Market'}
                      </button>
                      <button
                        onClick={() => {
                          if (['admin', 'inspector'].includes(currentUser.role)) {
                            showToast(lang === 'vi'
                              ? 'Tài khoản Quản trị viên và Kỹ sư Hub không được đăng ký làm Người Bán.'
                              : 'Admin and Inspector roles cannot register as sellers.');
                            return;
                          }
                          setIsSellerRegistrationModalOpen(true);
                        }}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white text-sm font-bold shadow-md hover:opacity-95 transition cursor-pointer"
                      >
                        {lang === 'vi' ? 'ĐĂNG KÝ NGƯỜI BÁN NGAY' : 'Register as Seller Now'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <CreateListingView
                    onListingCreated={handleListingCreated}
                    lang={lang}
                    onCancel={() => {
                      const targetTab = createListingReturnTab || (editingDraft ? 'seller-dashboard' : 'marketplace');
                      try {
                        for (let i = localStorage.length - 1; i >= 0; i--) {
                          const key = localStorage.key(i);
                          if (key && (key.startsWith('create_listing_active_draft_') || key === 'create_listing_active_draft')) {
                            localStorage.removeItem(key);
                          }
                        }
                        sessionStorage.removeItem('create_listing_active_draft');
                      } catch { }
                      setActiveTab(targetTab as any);
                    }}
                    onDeleteDraft={(draftId) => {
                      setListings((prev) => prev.filter((l) => l.id !== draftId));
                    }}
                    currentUser={currentUser}
                    initialDraft={editingDraft}
                    onOpenTopUp={(tab) => {
                      setTopUpInitialTab(tab || 'packages');
                      setIsTopUpModalOpen(true);
                    }}
                    userCredits={userCredit}
                  />
                )
              )}

              {activeTab === 'orders' && (
                <EscrowOrdersView
                  orders={orderFeedRows.orders}
                  overviewOrders={orders}
                  routeOrder={orderFeedRows.detail}
                  filterQuery={orderFeedQuery}
                  filterResult={orderFeed.data}
                  filterCounts={orderFeed.counts}
                  filterFailed={orderFeed.failed}
                  currentUser={currentUser}
                  onConfirmReceipt={handleConfirmReceipt}
                  onOpenDispute={handleOpenDispute}
                  onMarkShipped={handleMarkShipped}
                  onCancelOrder={handleCancelOrder}
                  onRefreshOrders={() => loadUserOrders(true)}
                  onRefreshFilter={orderFeed.refresh}
                  lang={lang}
                  userRole={route.role === 'buyer' ? 'buyer' : currentRole}
                  onOpenChat={openChat}
                  onOpenInspectionDecision={(ord) => {
                    setInspectionDecisionOrder(ord);
                    setInspectionDecisionOrderId(ord.id);
                    navigatePath(paths.decision(navigationRole, ord.id));
                  }}
                  onNavigateToDisputes={() => handleTabChange('disputes')}
                  isLoading={orderFeed.loading}
                />
              )}

              {activeTab === 'buyer-inspection-decision' && (
                <BuyerInspectionDecisionView
                  key={route.params.inspectionId || inspectionDecisionOrderId || inspectionDecisionOrder?.id}
                  orderId={route.params.inspectionId || inspectionDecisionOrderId || inspectionDecisionOrder?.id}
                  order={!route.params.inspectionId || route.params.inspectionId === inspectionDecisionOrder?.id ? inspectionDecisionOrder : null}
                  currentUser={currentUser}
                  userRole={route.role === 'buyer' ? 'buyer' : currentRole}
                  lang={lang}
                  onBack={() => handleTabChange('orders')}
                  onSuccess={() => {
                    loadUserOrders(true);
                    handleTabChange('orders');
                  }}
                  onOpenChat={openChat}
                  onOpenTopUp={() => setIsTopUpModalOpen(true)}
                />
              )}

              {activeTab === 'inspection-center' && (
                <InspectionCenterDashboardView
                  key={currentUserId}
                  initialOrders={orders}
                  currentUser={currentUser}
                  lang={lang}
                  onNavigate={setActiveTab}
                  onLogout={() => setIsLogoutModalOpen(true)}
                  onViewWebsite={() => setActiveTab('home')}
                />
              )}

              {activeTab === 'inspection-hub' && (
                (currentUser?.role === 'inspection_center' || currentRole === 'inspection_center') ? (
                  <InspectionCenterDashboardView
                    key={currentUserId}
                    initialOrders={orders}
                    currentUser={currentUser}
                    lang={lang}
                    onNavigate={setActiveTab}
                    onLogout={() => setIsLogoutModalOpen(true)}
                    onViewWebsite={() => setActiveTab('home')}
                  />
                ) : (
                  <InspectorPortalView
                    orders={orders}
                    currentUser={currentUser}
                    onCompleteInspection={handleCompleteInspection}
                    lang={lang}
                    onNavigate={setActiveTab}
                    onLogout={() => setIsLogoutModalOpen(true)}
                    onViewWebsite={() => setActiveTab('home')}
                  />
                )
              )}

              {activeTab === 'staff-workspace' && (
                <StaffWorkspaceView
                  listings={listings}
                  orders={orders}
                  lang={lang}
                  currentUser={currentUser}
                  onLogout={() => setIsLogoutModalOpen(true)}
                  onViewWebsite={() => setActiveTab('home')}
                />
              )}

              {activeTab === 'admin-dashboard' && (
                <AdminDashboardView
                  orders={orders}
                  disputes={disputes}
                  listings={listings}
                  onResolveDispute={handleResolveDispute}
                  lang={lang}
                  currentUser={currentUser}
                  onLogout={() => setIsLogoutModalOpen(true)}
                  onOpenListingDetail={(listing) => openProduct(listing)}
                />
              )}

              {activeTab === 'chat' && (
                <InboxView
                  listings={listings}
                  currentRole={currentRole}
                  currentUser={currentUser}
                  lang={lang}
                  initialListing={chatListing}
                  initialInspectionDraft={inspectionChatDraft}
                  initialRoomId={route.params.conversationId}
                  initialPartnerName={chatPartnerName}
                  initialPartnerAvatar={chatPartnerAvatar}
                  initialRoom={chatRoom}
                  onBuyClick={(item, agreedPrice, negotiationId) => {
                    if (!currentUser) {
                      setPendingCheckoutItem(item);
                      requireAuth(undefined, lang === 'vi'
                        ? 'Vui lòng đăng nhập để tiến hành mua hàng bảo đảm Escrow và kiểm định Hub.'
                        : 'Please log in to purchase with Escrow protection.');
                      return;
                    }
                    const isRealNego = negotiationId && isValidUUID(negotiationId) && !isSellerOfferId(negotiationId);
                    setCheckoutAgreedPrice(isRealNego ? agreedPrice : undefined);
                    setCheckoutNegotiationId(isRealNego ? negotiationId : undefined);
                    setCheckoutListing(item);
                  }}
                  onOpenSellerReviews={(sellerId, sellerName) => {
                    setSellerReviewsModalData({ sellerId, sellerName });
                  }}
                />
              )}

              {/* Notifications Center Page (Requirement 3 & Phase 3) */}
              {activeTab === 'notifications' && (
                <NotificationCenterView
                  lang={lang}
                  currentUser={currentUser}
                  currentRole={currentRole}
                  onNavigateToUrl={handleNotificationNavigate}
                  onBackToHome={() => handleTabChange('home')}
                />
              )}

              {/* User Withdrawal History Page */}
              {activeTab === 'withdrawals' && (
                <UserWithdrawalHistoryPage
                  lang={lang}
                  initialWithdrawalId={route.params.withdrawalId || null}
                  walletBalance={walletBalance}
                  onWalletUpdated={(newBal) => setWalletBalance(newBal)}
                  onOpenCreateWithdrawal={() => {
                    setWithdrawalModalInitialTab('create');
                    setFocusedWithdrawalId(null);
                    setIsWithdrawalModalOpen(true);
                  }}
                  onBack={() => navigatePath(getRoleLandingPath(currentRole))}
                  showToast={showToast}
                />
              )}

              {/* My Disputes & Escrow Arbitration Page */}
              {activeTab === 'disputes' && (
                <MyDisputesView
                  currentUser={currentUser}
                  currentRole={route.role ?? currentRole}
                  lang={lang}
                  orders={orders}
                  initialReportId={route.params.reportId}
                  onCloseReport={() => navigatePath(pathForTab('disputes', route.role ?? currentRole), { replace: true })}
                  onNavigateToOrder={(orderId) => navigatePath(paths.orders(currentRole, orderId))}
                  onNavigateToPost={(postId) => {
                    const item = listings.find((l) => l.id === postId);
                    if (item) openProduct(item);
                    else handleTabChange('marketplace');
                  }}
                  onBack={() => handleTabChange('orders')}
                />
              )}
            </>
          )}
        </Suspense>
      </main>

      {/* Modals & Popups */}
      <Suspense fallback={null}>
        {/* Product Modal Loading / Error Overlay for direct URL access */}
        {route.modal === 'product' && !selectedListing && !checkoutListing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl flex flex-col items-center text-center">
              {routeProductError ? (
                <>
                  <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mb-3">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-bold text-slate-800 mb-4">{routeProductError}</p>
                  <button
                    onClick={() => closeRouteModal(paths.products)}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition cursor-pointer"
                  >
                    Về danh sách sản phẩm
                  </button>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-full border-4 border-amber-200 border-t-[#c34c36] animate-spin mb-3" />
                  <p className="text-xs font-bold text-slate-600 tracking-wide uppercase animate-pulse">
                    Đang tải thông tin sản phẩm...
                  </p>
                  <button
                    onClick={() => closeRouteModal(paths.products)}
                    className="mt-4 px-3 py-1.5 rounded-xl border border-slate-200 text-[11px] text-slate-500 hover:bg-slate-100 font-semibold cursor-pointer"
                  >
                    Đóng
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Listing Detail Modal */}
        {selectedListing && !checkoutListing && (
          <Suspense fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
              <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 text-center shadow-xl">
                <p className="font-semibold">{selectedListing.title}</p>
                <p role="status" className="text-sm text-slate-600">{lang === 'vi' ? 'Đang mở chi tiết sản phẩm…' : 'Opening product details…'}</p>
                <button type="button" className="rounded-lg border px-3 py-1 text-sm"
                  onClick={closeProductDetail}>
                  {lang === 'vi' ? 'Đóng' : 'Close'}
                </button>
              </div>
            </div>
          }>
            <ListingDetailModal
              key={selectedListing.id}
              listing={selectedListing}
              initialSellerDetail={initialSellerDetail.current?.id === selectedListing.id ? initialSellerDetail.current : null}
              currentUser={currentUser}
              onClose={closeProductDetail}
              isAdmin={currentRole === 'admin'}
              onBuyClick={(item) => {
                if (!currentUser) {
                  setPendingCheckoutItem(item);
                  requireAuth(undefined, lang === 'vi'
                    ? 'Vui lòng đăng nhập để tiến hành mua hàng bảo đảm Escrow và kiểm định Hub.'
                    : 'Please log in to purchase with Escrow protection.');
                  return;
                }
                if (currentUser.id === item.sellerId) {
                  showToast(lang === 'vi' ? 'Bạn không thể tự mua sản phẩm của chính mình.' : 'You cannot buy your own product.');
                  return;
                }
                // Retain selectedListing so route stays active and user returns seamlessly if checkout is closed
                setCheckoutAgreedPrice(undefined);
                setCheckoutNegotiationId(undefined);
                setCheckoutListing(item);
              }}
              onChatClick={(item) => {
                if (!currentUser) {
                  requireAuth(undefined, lang === 'vi'
                    ? 'Vui lòng đăng nhập để chat và thương lượng giá với người bán.'
                    : 'Please log in to chat and negotiate with seller.');
                  return;
                }
                if (currentUser.id === item.sellerId) {
                  showToast(lang === 'vi' ? 'Bạn không thể tự chat hoặc thương lượng với chính mình.' : 'You cannot chat with yourself.');
                  return;
                }
                setSelectedListing(null);
                setChatListing(item);
                setChatPredefinedRoomId(undefined);
                setChatPartnerName(item.sellerName);
                setChatPartnerAvatar(item.sellerAvatar);
                setChatRoom(undefined);
                openChat(item);
              }}
              onOpenSellerReviews={(sellerId, sellerName) => {
                setSellerReviewsModalData({ sellerId, sellerName });
              }}
              lang={lang}
            />
          </Suspense>
        )}

        {/* Checkout Modal rendered inside main */}


        {/* ChatModal popup has been replaced by the dedicated full-page Messenger chat view */}

        {/* Seller Reviews & Trust Modal Popup */}
        {sellerReviewsModalData && (
          <SellerReviewsModal
            sellerId={sellerReviewsModalData.sellerId}
            sellerName={sellerReviewsModalData.sellerName}
            isOpen={!!sellerReviewsModalData}
            onClose={() => setSellerReviewsModalData(null)}
            lang={lang}
          />
        )}

        {/* Order Dispute / Claim Modal */}
        {reportingOrderForDispute && (
          <UserReportModal
            isOpen={!!reportingOrderForDispute}
            onClose={() => setReportingOrderForDispute(null)}
            orderId={reportingOrderForDispute.linkedOrderId || reportingOrderForDispute.id}
            shippingDeliveredAt={reportingOrderForDispute.shippingDeliveredAt}
            itemTitle={reportingOrderForDispute.listing?.title}
            onNavigateToDisputes={() => handleTabChange('disputes')}
            onSuccess={() => { void loadUserOrders(true); }}
          />
        )}

        {/* Authentication Modal */}
        <AuthModal
          isOpen={isAuthModalOpen}
          initialMode={authModalMode}
          onClose={() => {
            setIsAuthModalOpen(false);
            setPendingTab(null);
            const live = resolveAppRoute(window.location.href, getStoredUser()?.role || currentRole);
            if (['login', 'register', 'forgot'].includes(live.modal || '')) closeRouteModal('/');
          }}
          onLoginSuccess={(user) => {
            setIsSessionExpiredOpen(false);
            resetActivityTimer();
            recordUserActivity(true);
            const profileUser: UserProfile = {
              id: user.id,
              name: user.name,
              email: user.email,
              phone: user.phone || '',
              address: user.address || '',
              role: user.role,
              roles: user.roles,
              permissions: user.permissions,
              avatar: user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=256',
              kycStatus: user.role === 'seller' ? 'verified' : 'unverified',
              emailVerified: Boolean(user.emailVerified),
              gender: user.gender || undefined,
            };
            setCurrentUser(profileUser);
            setCurrentRole(user.role);
            setStoredUser(profileUser);
            saveSellerAddress(
              profileUser.pickupAddress || profileUser.address || '',
              profileUser.wardName || profileUser.ward || '',
              profileUser.provinceName || profileUser.province || ''
            );
            showToast(
              lang === 'vi'
                ? `Chào mừng ${user.name}${['buyer', 'seller'].includes(user.role) ? '' : ` (${user.role === 'inspector' ? 'Kỹ sư Hub' : user.role === 'staff' ? 'Nhân viên vận hành' : 'Quản trị'})`} đã đăng nhập!`
                : `Welcome ${user.name}! Logged in successfully${['buyer', 'seller'].includes(user.role) ? '' : ` as ${user.role.toUpperCase()}`}.`
            );
            setIsAuthModalOpen(false);
            const rawReturnTo = safeReturnPath(new URL(window.location.href).searchParams.get('redirect'));
            let destination: string;

            const resolveSafePendingDestination = () => {
              if (!pendingTab) return getRoleLandingPath(user.role);
              const candidatePath = pathForTab(pendingTab, user.role);
              const candidateRoute = resolveAppRoute(candidatePath, user.role);
              if (getRouteAccess(candidateRoute, profileUser) === 'allowed') {
                return candidatePath;
              }
              return getRoleLandingPath(user.role);
            };
            const shouldPromptSellerUpgrade =
              pendingTab === 'create-listing' &&
              user.role === 'buyer' &&
              !getUserRoles(profileUser).includes('seller') &&
              !getUserRoles(profileUser).includes('staff');

            if (user.role === 'admin') {
              if (rawReturnTo && rawReturnTo.startsWith('/admin') && getRouteAccess(resolveAppRoute(rawReturnTo, user.role), profileUser) === 'allowed') {
                destination = rawReturnTo;
              } else {
                destination = getRoleLandingPath('admin');
              }
            } else if (user.role === 'inspector') {
              if (rawReturnTo && rawReturnTo.startsWith('/inspector') && getRouteAccess(resolveAppRoute(rawReturnTo, user.role), profileUser) === 'allowed') {
                destination = rawReturnTo;
              } else {
                destination = getRoleLandingPath('inspector');
              }
            } else if (user.role === 'inspection_center') {
              if (rawReturnTo && (rawReturnTo.startsWith('/inspection-center') || rawReturnTo.startsWith('/inspector-center')) && getRouteAccess(resolveAppRoute(rawReturnTo, user.role), profileUser) === 'allowed') {
                destination = rawReturnTo;
              } else {
                destination = getRoleLandingPath('inspection_center');
              }
            } else if (user.role === 'staff') {
              if (rawReturnTo && rawReturnTo.startsWith('/staff') && getRouteAccess(resolveAppRoute(rawReturnTo, user.role), profileUser) === 'allowed') {
                destination = rawReturnTo;
              } else {
                destination = getRoleLandingPath('staff');
              }
            } else if (rawReturnTo) {
              const testRoute = resolveAppRoute(rawReturnTo, user.role);
              const access = getRouteAccess(testRoute, profileUser);
              if (access === 'allowed') {
                destination = rawReturnTo;
              } else {
                destination = resolveSafePendingDestination();
              }
            } else {
              destination = resolveSafePendingDestination();
            }

            setPendingTab(null);
            navigatePath(destination, { replace: true });
            if (shouldPromptSellerUpgrade) {
              setIsSellerRegistrationModalOpen(true);
            }
            if (pendingCheckoutItem && ['buyer', 'seller'].includes(user.role)) {
              setSelectedListing(pendingCheckoutItem);
              setCheckoutListing(pendingCheckoutItem);
              setPendingCheckoutItem(null);
            }
          }}
          lang={lang}
        />

        {/* Session Expired Modal */}
        <SessionExpiredModal
          isOpen={isSessionExpiredOpen}
          lang={lang}
          onLoginAgain={() => {
            setIsSessionExpiredOpen(false);
            openAuth('login');
          }}
        />

        {/* User Profile Dialog */}
        {isProfileDialogOpen && (
          <ProfileDialog
            isOpen={isProfileDialogOpen}
            onClose={() => { setIsProfileDialogOpen(false); closeRouteModal(getRoleLandingPath(currentRole)); }}
            currentUser={currentUser}
            currentRole={currentRole}
            lang={lang}
            onOpenDisputes={['buyer', 'seller'].includes(currentRole) ? (reportId) => {
              setIsProfileDialogOpen(false);
              navigatePath(reportId ? paths.disputes(currentRole, reportId) : pathForTab('disputes', currentRole));
            } : undefined}
            onUpdateProfile={(updated) => {
              handleUserProfileUpdated(
                updated,
                lang === 'vi'
                  ? 'Đã lưu thông tin hồ sơ cá nhân thành công!'
                  : 'User profile updated successfully!'
              );
            }}
            onRoleChange={handleRoleChange}
            onChangePassword={() => {
              setIsProfileDialogOpen(false);
              openAuth('forgot');
            }}
            onLogout={() => {
              setIsLogoutModalOpen(true);
            }}
            onOpenVerifyEmail={(targetEmail) => {
              setVerifyEmailTarget(targetEmail);
              setIsVerifyEmailModalOpen(true);
            }}
            onOpenTopUp={() => setIsTopUpModalOpen(true)}
            onOpenWithdrawalHistory={['buyer', 'seller'].includes(currentRole) ? () => navigatePath(paths.withdrawals(currentRole)) : undefined}
            onOpenSellerRegister={() => {
              setIsProfileDialogOpen(false);
              setIsSellerRegistrationModalOpen(true);
            }}
          />
        )}

        {/* 6-Digit OTP Email Verification Modal Popup */}
        <VerifyEmailModal
          isOpen={isVerifyEmailModalOpen}
          email={verifyEmailTarget || currentUser?.email || 'user@secondlife.vn'}
          autoSendOnOpen={true}
          onClose={() => setIsVerifyEmailModalOpen(false)}
          onSuccess={() => {
            if (currentUser) {
              const updatedUser: UserProfile = {
                ...currentUser,
                emailVerified: true,
              };
              setCurrentUser(updatedUser);
              setStoredUser(updatedUser);
            }
            showToast(
              lang === 'vi'
                ? 'Xác thực địa chỉ email thành công! Tài khoản đã được bảo mật toàn diện.'
                : 'Email address verified successfully! Your account is now fully secured.'
            );
          }}
          lang={lang}
        />

        {/* Seller Registration Modal */}
        {isSellerRegistrationModalOpen && (
          <SellerRegistrationModal
            isOpen={isSellerRegistrationModalOpen}
            onClose={() => setIsSellerRegistrationModalOpen(false)}
            currentUser={currentUser}
            lang={lang}
            onUpdateProfile={(updated) => {
              const toastMessage =
                updated.kycStatus === 'verified'
                  ? (lang === 'vi'
                      ? currentUser?.role === 'seller'
                        ? 'Đã cập nhật hồ sơ người bán thành công!'
                        : 'Đã kích hoạt hồ sơ người bán thành công!'
                      : currentUser?.role === 'seller'
                        ? 'Seller profile updated successfully!'
                        : 'Seller account activated successfully!')
                  : updated.kycStatus === 'pending'
                    ? (lang === 'vi'
                        ? 'Đã gửi hồ sơ eKYC! Hồ sơ đang chờ quản trị viên xét duyệt.'
                        : 'eKYC submitted! Pending administrator review.')
                    : undefined;
              handleUserProfileUpdated(updated, toastMessage);
            }}
            onRoleChange={handleRoleChange}
            onNavigateToCreateListing={() => {
              setActiveTab('create-listing');
            }}
          />
        )}

        {/* TopUp Credits Modal Popup (Requirement 7) */}
        {isTopUpModalOpen && (
          <TopUpModal
            isOpen={isTopUpModalOpen}
            onClose={() => setIsTopUpModalOpen(false)}
            currentUser={currentUser}
            currentRole={currentRole}
            lang={lang}
            initialTab={topUpInitialTab}
            currentCredit={userCreditBalance}
            userCredit={userCredit}
            walletBalance={walletBalance}
            onCreditUpdated={(newBal) => setUserCreditBalance(newBal)}
            onUserCreditUpdated={(newCredit) => {
              setUserCredit(newCredit);
              window.dispatchEvent(new CustomEvent('seller_credits_updated', { detail: newCredit }));
            }}
            onWalletUpdated={(newBal) => setWalletBalance(newBal)}
            onOpenWithdraw={['buyer', 'seller'].includes(currentRole) ? () => {
              setWithdrawalModalInitialTab('create');
              setFocusedWithdrawalId(null);
              setIsWithdrawalModalOpen(true);
            } : undefined}
            onOpenWithdrawalHistory={['buyer', 'seller'].includes(currentRole) ? () => navigatePath(paths.withdrawals(currentRole)) : undefined}
          />
        )}

        {/* Withdrawal Modal Popup (Direct navigation from withdrawal notifications) */}
        {isWithdrawalModalOpen && (
          <WithdrawalModal
            isOpen={isWithdrawalModalOpen}
            onClose={() => {
              setIsWithdrawalModalOpen(false);
              setFocusedWithdrawalId(null);
            }}
            availableBalance={walletBalance}
            initialTab={withdrawalModalInitialTab}
            initialWithdrawalId={focusedWithdrawalId}
            onSuccess={() => {
              void loadUserWallet();
              window.dispatchEvent(new Event('secondlife_wallet_updated'));
            }}
          />
        )}

        {/* Logout Confirmation Modal Popup */}
        <LogoutConfirmModal
          isOpen={isLogoutModalOpen}
          onClose={() => setIsLogoutModalOpen(false)}
          onConfirm={handleConfirmLogout}
          lang={lang}
        />

        {/* Policies & System Information Modal */}
        {isPolicyModalOpen && (
          <PolicyModal
            isOpen={isPolicyModalOpen}
            initialTab={policyInitialTab}
            onClose={() => setIsPolicyModalOpen(false)}
            lang={lang}
          />
        )}

        {/* Active Session Policy Update Confirmation Modal */}
        {isPolicyUpdateModalOpen && pendingPolicies.length > 0 && (
          <PolicyUpdateModal
            isOpen={isPolicyUpdateModalOpen}
            pendingPolicies={pendingPolicies}
            onAccepted={() => {
              setPendingPolicies([]);
              setDismissedPolicyKey(null);
              setIsPolicyUpdateModalOpen(false);
              showToast('Đã ghi nhận xác nhận toàn bộ Điều khoản sử dụng và Quy chế hoạt động hiện hành.');
            }}
            onLogout={() => {
              setIsPolicyUpdateModalOpen(false);
              handleConfirmLogout();
            }}
            onDismissForExistingAssets={() => {
              const key = pendingPolicies.map((p) => p.activePolicyVersionId).sort().join(',');
              setDismissedPolicyKey(key);
              setIsPolicyUpdateModalOpen(false);
            }}
          />
        )}
      </Suspense>

      {/* Global In-App Popup Modal (Replaces all native browser localhost alerts & confirms) */}
      <GlobalPopupModal />

      {/* Real-time Push Notification Floating Toast (On top of all modals) */}
      <RealtimeNotificationToast
        lang={lang}
        currentUser={currentUser}
        currentRole={currentRole}
        onNavigateToUrl={handleNotificationNavigate}
      />

      {/* E-Commerce Footer */}
      {activeTab !== 'admin-dashboard' && activeTab !== 'inspection-hub' && activeTab !== 'inspection-center' && activeTab !== 'staff-workspace' && (activeTab !== 'chat' || !!checkoutListing) && (
        <Footer
          lang={lang}
          currentRole={currentRole}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onOpenProfile={() => {
            if (!currentUser) {
              requireAuth(undefined, lang === 'vi' ? 'Vui lòng đăng nhập để xem thông tin hồ sơ.' : 'Please log in to view profile.');
            } else {
              openProfile();
            }
          }}
          onOpenPolicy={(policyKey) => {
            setPolicyInitialTab(policyKey);
            setIsPolicyModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
