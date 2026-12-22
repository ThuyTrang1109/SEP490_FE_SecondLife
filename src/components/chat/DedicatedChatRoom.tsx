import { observeResourceChanges } from '../../services/observeResourceChanges';
import { Coins as UiCoins } from 'lucide-react';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { getNegotiationStep, isValidUUID, isSellerOfferId, isNegotiationExpired } from '../../utils/negotiationHelper';
import { ChatMessage, Listing, Language, UserRole, UserProfile, Negotiation } from '../../types';
import { formatVND } from '../../utils/translations';
import {
  computeNegotiationBounds,
  NEGOTIATION_MAX_REJECTIONS_PER_ROLE,
  validateNegotiationOfferInput,
} from '../../utils/negotiationBounds';
import {
  Send,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Tag,
  Check,
  ShieldCheck,
  Loader2,
  CheckCheck,
  ArrowLeft,
  Award,
  MessageSquare,
  Lock,
  Clock
} from 'lucide-react';
import {
  negotiationService,
  chatService,
  parseSystemMessage,
  ChatMessageDto,
  ChatRoomDto,
  SystemOfferPayload,
  reputationService,
  SellerReputationDto,
  notificationWsClient,
  postService,
} from '../../services';
import { SystemInspectionProposalPayload, InspectionProposalPrefillData } from '../../types';
import { inspectorService, InspectionOrderDto } from '../../services/inspectorService';
import { InspectionProposalModal } from '../modals/InspectionProposalModal';
import {
  chatSafetyService,
  ChatSafetyStatusResponse,
  ChatSafetyBlockedDetails,
  parseChatSafetyError,
} from '../../services/chatSafetyService';
import {
  ChatSafetyPinnedBanner,
  ChatNewRoomWarningDialog,
  ChatBlockedWarningDialog,
  ChatBlockedMessageBubble,
} from './ChatSafetyBannerAndModals';
import { buyerFeePercentFor, feePercentLabel, legacyFeeSplit } from '../../utils/inspectionFeePercent';
import { InspectionProposalCard } from './InspectionProposalCard';
import { paths } from '../../app/router/paths';
import { navigatePath, useBrowserLocation } from '../../app/router/browser';
import { formatVndInput, cleanVndInput, handleVndInputChange, handleVndInputKeyDown } from '../../utils/numberToWords';
import { clearInspectionChatIntent, inspectionChatDraftFromUrl, isInspectionProposalForPost, matchesInspectionChatDraft } from '../../utils/inspectionChatDraft';
import { createChatInspectionReader, getChatInspectionOrderId, getCurrentChatInspection, isActiveChatInspection, matchesChatInspection } from '../../utils/chatInspection';
import { canBuyChatOffer, getChatPostStatusBadge, getChatProductActions, hasBlockingNegotiationForNewOffer, normalizeChatPostStatus, resolveCancelledOfferCopy, resolveChatPostStatus, resolveChatTradeActionGuards } from '../../utils/chatProduct';
import { formatOrderCancellationReason } from '../../utils/inspectionPurchase';
import { getListingInspectionRecency } from '../../utils/listingInspection';
import { getCachedItemById } from '../../utils/catalogCache';
import { dialogService } from '../../utils/dialogService';
import { buyerAntiSpamService, BuyerTrustStatusDto } from '../../services/buyerAntiSpamService';
import { BuyerTrustStatusBanner } from '../common/BuyerTrustStatusBanner';
import { UserAvatar } from '../common/UserAvatar';

export interface DedicatedChatRoomProps {
  room: ChatRoomDto;
  listing: Listing;
  initialInspectionDraft?: InspectionProposalPrefillData | null;
  currentUser?: UserProfile | null;
  currentRole: UserRole;
  lang: Language;
  onBack?: () => void;
  onBuyClick?: (listing: Listing, agreedPrice?: number, negotiationId?: string) => void;
  onOpenSellerReviews?: (sellerId: string, sellerName: string) => void;
  onRoomActivity?: () => void;
}

function formatOfferExpiry(expiredAt?: string | null, lang: Language = 'vi'): string | null {
  if (!expiredAt) return null;
  const d = new Date(expiredAt);
  if (isNaN(d.getTime())) return null;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const MM = String(d.getMonth() + 1).padStart(2, '0');
  return lang === 'vi'
    ? `Hiệu lực đến ${hh}:${mm} ${dd}/${MM}`
    : `Valid until ${hh}:${mm} ${dd}/${MM}`;
}

export const DedicatedChatRoom: React.FC<DedicatedChatRoomProps> = ({
  room,
  listing,
  initialInspectionDraft,
  currentUser,
  currentRole,
  lang,
  onBack,
  onBuyClick,
  onOpenSellerReviews,
  onRoomActivity,
}) => {
  const effectiveUserId = currentUser?.id ? String(currentUser.id) : null;

  // 1. Precise Role Detection (buyer vs seller)
  const isExplicitBuyer = Boolean(
    effectiveUserId && room?.buyerId && effectiveUserId.toLowerCase() === String(room.buyerId).toLowerCase()
  );
  const isExplicitSeller = Boolean(
    effectiveUserId && room?.sellerId && effectiveUserId.toLowerCase() === String(room.sellerId).toLowerCase()
  );
  const isListingSeller = Boolean(
    effectiveUserId && listing?.sellerId && effectiveUserId.toLowerCase() === String(listing.sellerId).toLowerCase()
  );
  const isListingBuyer = Boolean(
    effectiveUserId && listing?.sellerId && effectiveUserId.toLowerCase() !== String(listing.sellerId).toLowerCase()
  );

  const isSeller = isExplicitBuyer
    ? false
    : isExplicitSeller
      ? true
      : isListingSeller
        ? true
        : isListingBuyer
          ? false
          : currentRole === 'seller';

  const isBuyer = !isSeller;
  const [buyerTrustStatus, setBuyerTrustStatus] = useState<BuyerTrustStatusDto | null>(null);

  useEffect(() => {
    if (!isBuyer) return;
    let active = true;
    buyerAntiSpamService
      .getMyTrustStatus()
      .then((res) => {
        if (active) setBuyerTrustStatus(res);
      })
      .catch(() => {
        // Non-blocking: BE enforces anti-spam rules on submit
      });
    return () => {
      active = false;
    };
  }, [isBuyer]);

  const isNameOfCurrentUser = useCallback((name?: string) => {
    if (!name || !currentUser) return false;
    const n = name.trim().toLowerCase();
    const myName = (currentUser.name || '').trim().toLowerCase();
    const myEmail = (currentUser.email || '').trim().toLowerCase();
    return (myName && n === myName) || (myEmail && n === myEmail);
  }, [currentUser]);

  const resolvedPartnerName = useMemo(() => {
    if (isSeller) {
      if (room?.buyerName && !isNameOfCurrentUser(room.buyerName)) {
        return room.buyerName;
      }
      return lang === 'vi' ? 'Người mua' : 'Buyer';
    } else {
      if (room?.sellerName && !isNameOfCurrentUser(room.sellerName)) {
        return room.sellerName;
      }
      if (listing.sellerName && !isNameOfCurrentUser(listing.sellerName)) {
        return listing.sellerName;
      }
      return lang === 'vi' ? 'Người bán' : 'Seller';
    }
  }, [isSeller, room, listing.sellerName, isNameOfCurrentUser, lang]);

  const resolvedPartnerAvatar = useMemo(() => {
    if (isSeller) {
      return room?.buyerAvatar || null;
    } else {
      return room?.sellerAvatar || listing.sellerAvatar || null;
    }
  }, [isSeller, room, listing.sellerAvatar]);

  const sellerId = room.sellerId;
  const [sellerReputation, setSellerReputation] = useState<{ sellerId: string; data: SellerReputationDto | null } | null>(null);
  const reputation = sellerReputation?.sellerId === sellerId ? sellerReputation : null;

  useEffect(() => {
    let isMounted = true;
    if (isBuyer && sellerId) {
      reputationService.getSellerReputation(sellerId)
        .then((rep) => {
          if (isMounted) setSellerReputation({ sellerId, data: rep });
        });
    }
    return () => {
      isMounted = false;
    };
  }, [isBuyer, sellerId]);

  // Messages & Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [inputMessage, setInputMessage] = useState('');
  const [offerInput, setOfferInput] = useState<number>(
    listing?.priceVnd ? Math.round((listing.priceVnd * 0.92) / 100000) * 100000 : 0
  );

  useEffect(() => {
    if (listing?.priceVnd && listing.priceVnd > 0) {
      setOfferInput(Math.round((listing.priceVnd * 0.92) / 100000) * 100000);
    }
  }, [listing?.id, listing?.priceVnd]);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [negotiationLoading, setNegotiationLoading] = useState(false);
  const [roomNegotiations, setRoomNegotiations] = useState<Negotiation[]>([]);
  const [actionToast, setActionToast] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const showActionToast = useCallback((message: string, type: 'error' | 'success' = 'error') => {
    setActionToast({ type, message });
  }, []);
  useEffect(() => {
    if (!actionToast) return;
    const timer = setTimeout(() => setActionToast(null), 4500);
    return () => clearTimeout(timer);
  }, [actionToast]);
  const [isSending, setIsSending] = useState(false);
  const [safetyStatus, setSafetyStatus] = useState<ChatSafetyStatusResponse | null>(null);
  const [remainingMuteSeconds, setRemainingMuteSeconds] = useState(0);
  const [showNewRoomWarning, setShowNewRoomWarning] = useState(false);
  const [blockedWarning, setBlockedWarning] = useState<ChatSafetyBlockedDetails | null>(null);

  useEffect(() => {
    let active = true;
    chatSafetyService.getMySafetyStatus()
      .then((st) => {
        if (!active) return;
        setSafetyStatus(st);
        setRemainingMuteSeconds(st.muted ? st.remainingMuteSeconds : 0);
      })
      .catch(() => { });
    return () => { active = false; };
  }, [room.id]);

  useEffect(() => {
    if (remainingMuteSeconds <= 0) return;
    const interval = setInterval(() => {
      setRemainingMuteSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [remainingMuteSeconds > 0]);

  useEffect(() => {
    if (!room?.id || loadingMessages) return;
    const ackKey = `secondlife_chat_safety_ack_${room.id}`;
    try {
      const alreadyAck = localStorage.getItem(ackKey) === '1';
      if (!alreadyAck) {
        setShowNewRoomWarning(true);
      }
    } catch {
      setShowNewRoomWarning(true);
    }
  }, [room?.id, loadingMessages]);

  const handleAcknowledgeSafety = useCallback(() => {
    try {
      if (room?.id) localStorage.setItem(`secondlife_chat_safety_ack_${room.id}`, '1');
    } catch { }
    setShowNewRoomWarning(false);
  }, [room?.id]);
  const isSendingOfferRef = useRef(false);
  const isSendingMessageRef = useRef(false);
  const isRespondingOfferRef = useRef(false);
  const isCancellingOfferRef = useRef(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  // Inspection Proposal state
  const routeLocation = useBrowserLocation();
  const [inspectionPrefillData, setInspectionPrefillData] = useState<InspectionProposalPrefillData | null>(null);
  const [showInspectionProposalModal, setShowInspectionProposalModal] = useState(false);
  const roomPostStatus = normalizeChatPostStatus(room.postStatus);
  const [chatListingMeta, setChatListingMeta] = useState<{
    postId: string;
    roomPostStatus: string;
    status?: string | null;
    isInspected?: boolean | null;
    inspectedAt?: string | null;
    inspectionMethod?: string | null;
    itemId?: string | null;
    inspectionSupported?: boolean;
  } | null>(null);
  const detailStatus = chatListingMeta?.postId === listing.id && chatListingMeta.roomPostStatus === roomPostStatus
    ? chatListingMeta.status
    : undefined;
  const postStatus = resolveChatPostStatus(roomPostStatus, detailStatus);
  const isReturningToSeller = postStatus === 'RETURNING';

  useEffect(() => {
    const postId = listing.id;
    const canCheckAvailability = ['ACTIVE', 'RESERVED', 'INACTIVE'].includes(roomPostStatus);
    if (!postId || (!isBuyer && !canCheckAvailability)) return;

    let cancelled = false;
    const refresh = async () => {
      const [detail, proposalContext] = await Promise.all([
        postService.getListingDetail(postId, true),
        isBuyer && roomPostStatus === 'ACTIVE'
          ? inspectorService.getProposalContext(postId).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (cancelled) return;
      const effectiveItemId = detail?.itemId ?? listing.itemId ?? null;
      const cachedItem = getCachedItemById(effectiveItemId);
      const supported =
        typeof proposalContext?.inspectionSupported === 'boolean'
          ? proposalContext.inspectionSupported
          : cachedItem
            ? cachedItem.inspectionSupported !== false
            : true;
      if (detail || proposalContext) {
        setChatListingMeta({
          postId,
          roomPostStatus,
          status: detail?.status ?? null,
          isInspected: detail?.isInspected ?? null,
          inspectedAt: detail?.inspectedAt ?? null,
          inspectionMethod: detail?.inspectionMethod ?? null,
          itemId: effectiveItemId,
          inspectionSupported: supported,
        });
      }
    };
    void refresh();
    const stop = canCheckAvailability
      ? observeResourceChanges(['LISTING'], () => void refresh(), 12000)
      : undefined;

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [isBuyer, listing.id, roomPostStatus]);

  const chatInspectionRecency = useMemo(
    () =>
      getListingInspectionRecency(
        {
          ...listing,
          isInspected: chatListingMeta?.isInspected ?? listing.isInspected,
          inspectedAt: chatListingMeta?.inspectedAt ?? listing.inspectedAt,
        },
        lang
      ),
    [listing, chatListingMeta, lang]
  );

  const hasPendingOfferRef = useRef(false);

  const openInspectionProposal = useCallback(async (location?: string) => {
    if (postStatus === 'INACTIVE') return;
    if (hasPendingOfferRef.current) {
      await dialogService.warning(
        lang === 'vi'
          ? 'Bạn đang có đề xuất trả giá chờ phản hồi cho sản phẩm này. Vui lòng chờ người bán duyệt hoặc hủy đề xuất trả giá trước khi gửi yêu cầu kiểm định.'
          : 'You currently have a pending price offer for this product. Please wait for a response or cancel your price offer before requesting an inspection.',
        lang === 'vi' ? 'Đang có đề xuất trả giá' : 'Pending Price Offer'
      );
      return;
    }
    let latestRecency = chatInspectionRecency;
    if (listing?.id) {
      const detail = await postService.getListingDetail(listing.id, true);
      if (detail) {
        setChatListingMeta({
          postId: listing.id,
          roomPostStatus,
          status: detail.status,
          isInspected: detail.isInspected,
          inspectedAt: detail.inspectedAt,
          inspectionMethod: detail.inspectionMethod,
        });
        if (detail.status === 'INACTIVE') return;
        latestRecency = getListingInspectionRecency(
          {
            ...listing,
            isInspected: detail.isInspected ?? listing.isInspected,
            inspectedAt: detail.inspectedAt ?? listing.inspectedAt,
          },
          lang
        );
      }
    }

    if (latestRecency.isInspected) {
      if (latestRecency.isWithinCooldown) {
        await dialogService.warning(
          latestRecency.blockedMessage,
          lang === 'vi' ? 'Chưa thể yêu cầu kiểm định lại' : 'Re-inspection Unavailable'
        );
        return;
      }
      if (!location) {
        const confirmed = await dialogService.confirm(latestRecency.confirmReinspectionMessage, {
          title: lang === 'vi' ? 'Xác nhận tái kiểm định' : 'Confirm Re-inspection',
          confirmText: lang === 'vi' ? 'Đồng ý tái kiểm định' : 'Confirm Re-inspection',
          cancelText: lang === 'vi' ? 'Hủy' : 'Cancel',
        });
        if (!confirmed) return;
      }
    }

    if (listing?.id) {
      try {
        const proposalContext = await inspectorService.getProposalContext(listing.id);
        if (proposalContext?.inspectionSupported === false) {
          await dialogService.warning(
            lang === 'vi'
              ? `Loại sản phẩm "${proposalContext.itemName || 'này'}" không áp dụng kiểm định kỹ thuật. Bạn có thể trao đổi và mua trực tiếp qua ví bảo vệ Escrow.`
              : `This product category (${proposalContext.itemName || 'item'}) does not support technical inspection. Please purchase directly via Escrow protection.`,
            lang === 'vi' ? 'Không hỗ trợ kiểm định' : 'Inspection Not Supported'
          );
          return;
        }
        if (proposalContext?.buyerHasPendingNegotiation) {
          await dialogService.warning(
            lang === 'vi'
              ? 'Bạn đang có đề xuất trả giá chờ phản hồi cho sản phẩm này. Vui lòng chờ người bán duyệt hoặc hủy đề xuất trả giá trước khi gửi yêu cầu kiểm định.'
              : 'You currently have a pending price offer for this product. Please wait for a response or cancel your price offer before requesting an inspection.',
            lang === 'vi' ? 'Đang có đề xuất trả giá' : 'Pending Price Offer'
          );
          return;
        }
        if (proposalContext?.buyerAlreadyProposedOnPost) {
          await dialogService.warning(
            lang === 'vi'
              ? 'Bạn đã gửi đề xuất kiểm định đang chờ xử lý cho sản phẩm này. Vui lòng chờ phản hồi hoặc hoàn tất/hủy đề xuất hiện tại.'
              : 'You already have a pending inspection proposal for this product.',
            lang === 'vi' ? 'Đã có đề xuất kiểm định' : 'Proposal Already Exists'
          );
          return;
        }
        if ((proposalContext?.otherPendingProposalsCount ?? 0) > 0) {
          const confirmed = await dialogService.confirm(
            lang === 'vi'
              ? `Sản phẩm này hiện đang có ${proposalContext.otherPendingProposalsCount} yêu cầu kiểm định khác đang thương lượng với người bán. Ai hoàn tất đóng phí kiểm định vào Escrow trước sẽ được giữ hàng và các đề xuất khác sẽ tự động hủy. Bạn vẫn muốn tiếp tục gửi đề xuất chứ?`
              : `There are currently ${proposalContext.otherPendingProposalsCount} other pending inspection proposal(s) on this product. Whoever funds the inspection fee into Escrow first will reserve the item and competing proposals will be cancelled. Do you want to continue?`,
            {
              title: lang === 'vi' ? 'Đang có yêu cầu kiểm định khác' : 'Competing Inspection Proposals',
              confirmText: lang === 'vi' ? 'Vẫn tiếp tục' : 'Continue Anyway',
              cancelText: lang === 'vi' ? 'Quay lại' : 'Cancel',
            }
          );
          if (!confirmed) return;
        }
      } catch {
        // Bỏ qua lỗi mạng/auth tạm thời ở bước pre-check để BE vẫn kiểm soát khi mở modal / submit
      }
    }

    let draft: InspectionProposalPrefillData | null = null;
    if (matchesInspectionChatDraft(initialInspectionDraft, listing.id, effectiveUserId || '')) {
      draft = initialInspectionDraft ?? null;
    }
    try {
      if (!draft) {
        const raw = sessionStorage.getItem(`secondlife_inspection_prefill_${listing.id}`);
        const saved = raw ? JSON.parse(raw) : null;
        if (matchesInspectionChatDraft(saved, listing.id, effectiveUserId || '')) draft = saved;
      }
    } catch (e) {
      console.warn('Failed to parse inspection prefill from sessionStorage:', e);
    }
    const fallback = location ? inspectionChatDraftFromUrl(location, listing.id) : null;
    setInspectionPrefillData((previous) => draft ?? fallback ??
      (matchesInspectionChatDraft(previous, listing.id, effectiveUserId || '') ? previous : null));
    setShowInspectionProposalModal(true);
    setShowOfferForm(false);
  }, [initialInspectionDraft, listing, effectiveUserId, chatInspectionRecency, lang, roomPostStatus, postStatus]);

  useEffect(() => {
    if (!isBuyer || room.postId !== listing.id || !isInspectionProposalForPost(routeLocation, listing.id)) return;
    void openInspectionProposal(routeLocation);
    navigatePath(clearInspectionChatIntent(routeLocation), { replace: true });
  }, [isBuyer, room.postId, listing.id, routeLocation, openInspectionProposal]);
  const [inspectionOrders, setInspectionOrders] = useState<ReadonlyMap<string, InspectionOrderDto | null>>(new Map());
  const [loadingInspectionOrder, setLoadingInspectionOrder] = useState(true);
  const { postId, buyerId } = room;
  const inspectionReader = useMemo(() => createChatInspectionReader(
    (orderId) => inspectorService.getOrder(orderId, { bypassCache: true }),
    (key, order) => {
      const verified = order && matchesChatInspection(order, { postId, buyerId, sellerId }) ? order : null;
      setInspectionOrders((previous) => {
        if (!verified && previous.has(key)) return previous;
        return new Map(previous).set(key, verified);
      });
    },
  ), [postId, buyerId, sellerId]);

  const explicitInspectionId = useMemo(() => {
    try {
      const search = routeLocation ? (routeLocation.includes('?') ? routeLocation.split('?')[1] : '') : window.location.search;
      const sp = new URLSearchParams(search);
      return sp.get('inspectionId') || sp.get('orderId') || undefined;
    } catch {
      return undefined;
    }
  }, [routeLocation]);

  useEffect(() => {
    if (explicitInspectionId) {
      void inspectionReader.ensure(explicitInspectionId);
    }
  }, [explicitInspectionId, inspectionReader]);

  const currentInspectionOrder = useMemo(() => {
    if (explicitInspectionId) {
      const explicit = inspectionOrders.get(explicitInspectionId.toLowerCase());
      if (explicit) return explicit;
    }
    return getCurrentChatInspection(inspectionOrders.values());
  }, [inspectionOrders, explicitInspectionId]);
  const hasActiveInspection = isActiveChatInspection(currentInspectionOrder);
  const isCheckoutBlocked = hasActiveInspection || isReturningToSeller;

  // Messenger Read/Unread State Tracking
  const readInitialLastRead = useCallback((targetRoomId: string, userId?: string | null): number | null => {
    if (!targetRoomId || !userId) return null;
    try {
      const prevKey = `chat_room_prev_read_${targetRoomId}_${userId}`;
      const fromPrev = sessionStorage.getItem(prevKey);
      if (fromPrev !== null) {
        sessionStorage.removeItem(prevKey);
        const parsedPrev = Number(fromPrev);
        return Number.isFinite(parsedPrev) && parsedPrev > 0 ? parsedPrev : null;
      }
      const key = `chat_room_last_read_${targetRoomId}_${userId}`;
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }, []);

  const [initialLastReadTimestamp, setInitialLastReadTimestamp] = useState<number | null>(() =>
    readInitialLastRead(room.id, effectiveUserId)
  );

  useEffect(() => {
    setInitialLastReadTimestamp(readInitialLastRead(room.id, effectiveUserId));
  }, [room.id, effectiveUserId, readInitialLastRead]);

  const markRoomAsRead = useCallback(() => {
    if (!room.id || !effectiveUserId) return;
    const now = Date.now();
    localStorage.setItem(`chat_room_last_read_${room.id}_${effectiveUserId}`, now.toString());
    window.dispatchEvent(new CustomEvent('chat_room_read_updated', { detail: { roomId: room.id, userId: effectiveUserId } }));
    onRoomActivity?.();
  }, [room.id, effectiveUserId, onRoomActivity]);

  const loadInspectionOrderForRoom = useCallback(async () => {
    if (!postId) return;
    try {
      setLoadingInspectionOrder(true);
      const res = isSeller
        ? await inspectorService.getMySellerOrders(0, 50)
        : await inspectorService.getMyBuyerOrders(0, 50);
      const list: InspectionOrderDto[] = res?.items ?? (res as { content?: InspectionOrderDto[] })?.content ?? [];
      const matched = getCurrentChatInspection(list.filter((order) => matchesChatInspection(order, { postId, buyerId, sellerId })));
      if (matched?.id) await inspectionReader.ensure(matched.id);
    } catch (err) {
      console.warn('[DedicatedChatRoom] Could not load inspection order:', err);
    } finally {
      setLoadingInspectionOrder(false);
    }
  }, [postId, buyerId, sellerId, isSeller, inspectionReader]);

  const refreshCurrentInspectionOrder = useCallback(() => {
    return currentInspectionOrder?.id
      ? inspectionReader.read(currentInspectionOrder.id)
      : loadInspectionOrderForRoom();
  }, [currentInspectionOrder?.id, inspectionReader, loadInspectionOrderForRoom]);

  useEffect(() => {
    loadInspectionOrderForRoom();
  }, [loadInspectionOrderForRoom]);

  const loadRoomNegotiations = useCallback(async () => {
    if (!postId) return;
    try {
      const page = isSeller
        ? await negotiationService.getSellerNegotiations(0, 50)
        : await negotiationService.getBuyerNegotiations(0, 50);
      const list = page.content || [];
      const filtered = list.filter((n) => {
        const samePost = String(n.postId || '').toLowerCase() === String(postId || '').toLowerCase();
        if (!samePost) return false;
        if (buyerId && n.buyerId) {
          return String(n.buyerId).toLowerCase() === String(buyerId).toLowerCase();
        }
        return true;
      });
      setRoomNegotiations(filtered);
    } catch (err) {
      console.warn('[DedicatedChatRoom] Could not load room negotiations:', err);
    }
  }, [postId, buyerId, isSeller]);

  useEffect(() => {
    void loadRoomNegotiations();
  }, [loadRoomNegotiations]);

  const dbNegotiationById = useMemo(() => {
    const map = new Map<string, Negotiation>();
    for (const n of roomNegotiations) {
      if (n.id) map.set(n.id.toLowerCase(), n);
    }
    return map;
  }, [roomNegotiations]);

  const mapDtoToChatMessage = useCallback((dto: ChatMessageDto): ChatMessage => {
    const myId = effectiveUserId?.toLowerCase();
    const sender = dto.senderId ? dto.senderId.toLowerCase() : '';
    const isMe = Boolean(myId && sender && myId === sender);

    const parsedSys = parseSystemMessage(dto.messageContent);
    let isOffer = false;
    let offerAmount: number | undefined;
    let offerStatus: 'pending' | 'accepted' | 'declined' | 'cancelled' | undefined;
    let offerSenderRole: 'buyer' | 'seller' | undefined;
    let negotiationId: string | undefined;

    if (parsedSys.isSystem && parsedSys.offer) {
      isOffer = true;
      offerAmount = parsedSys.offer.price;
      offerStatus = parsedSys.offer.status === 'ACCEPTED'
        ? 'accepted'
        : parsedSys.offer.status === 'REJECTED'
          ? 'declined'
          : parsedSys.offer.status === 'CANCELLED'
            ? 'cancelled'
            : parsedSys.offer.status === 'PENDING' ? 'pending' : undefined;
      negotiationId = parsedSys.offer.negotiationId;
      offerSenderRole = parsedSys.offer.senderRole || (parsedSys.offer.negotiationId?.startsWith('seller-offer-') ? 'seller' : 'buyer');
    }

    let timestampStr = '';
    try {
      if (dto.sentAt) {
        const d = new Date(dto.sentAt);
        if (!isNaN(d.getTime())) {
          timestampStr = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        }
      }
    } catch { }
    if (!timestampStr) {
      timestampStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    }

    return {
      id: dto.id || `msg-${Date.now()}-${Math.random()}`,
      senderId: dto.senderId || (isMe ? (effectiveUserId || '') : (room.sellerId || '')),
      senderName: isMe ? (currentUser?.name || 'Tôi') : resolvedPartnerName,
      senderRole: isMe ? (isSeller ? 'seller' : 'buyer') : (isSeller ? 'buyer' : 'seller'),
      text: dto.messageContent,
      timestamp: timestampStr,
      createdAt: dto.sentAt,
      isOffer,
      offerAmountVnd: offerAmount,
      offerStatus,
      offerSenderRole,
      negotiationId,
      isInspectionProposal: Boolean(parsedSys.inspectionProposal),
      inspectionProposal: parsedSys.inspectionProposal,
      deliveryStatus: dto.deliveryStatus || 'SENT',
      safetyWarningCode: dto.safetyWarningCode || null,
      blockedReason: dto.blockedReason || null,
    };
  }, [effectiveUserId, currentUser?.name, resolvedPartnerName, isSeller, room.sellerId]);

  const historyRequest = useRef(0);
  // Load message history from backend
  const reloadMessages = useCallback(async () => {
    const request = ++historyRequest.current;
    try {
      const history = await chatService.getMessages(room.id);
      if (request === historyRequest.current && Array.isArray(history)) {
        // Deduplicate by message ID and consolidate negotiation offers by negotiationId
        const seenIds = new Set<string>();
        const negotiationIndexMap = new Map<string, number>();
        const mapped: ChatMessage[] = [];

        for (const dto of history) {
          if (dto.id && seenIds.has(dto.id)) continue;
          if (dto.id) seenIds.add(dto.id);

          const chatMsg = mapDtoToChatMessage(dto);
          const negoId = chatMsg.negotiationId;

          if (negoId) {
            if (negotiationIndexMap.has(negoId)) {
              // Update the existing card in place with latest status & details from newer message
              const idx = negotiationIndexMap.get(negoId)!;
              mapped[idx] = chatMsg;
              continue;
            }
            negotiationIndexMap.set(negoId, mapped.length);
          }
          mapped.push(chatMsg);
        }
        setMessages((prev) => {
          const pendingOptimistic = prev.filter(
            (m) =>
              (m.id.startsWith('temp-') || m.id.startsWith('msg-')) &&
              !mapped.some((serverMsg) => serverMsg.senderId === m.senderId && serverMsg.text.trim() === m.text.trim())
          );
          const next = pendingOptimistic.length > 0 ? [...mapped, ...pendingOptimistic] : mapped;
          if (
            prev.length === next.length &&
            prev.every((m, idx) => m.id === next[idx].id && m.text === next[idx].text && m.offerStatus === next[idx].offerStatus)
          ) {
            return prev;
          }
          return next;
        });
      }
    } catch (err) {
      console.warn('[DedicatedChatRoom] Failed to load messages:', err);
    }
  }, [room.id, mapDtoToChatMessage]);

  useEffect(() => {
    let isMounted = true;
    setLoadingMessages(true);
    markRoomAsRead();

    reloadMessages().finally(() => {
      if (isMounted) setLoadingMessages(false);
    });

    return () => {
      isMounted = false;
    };
  }, [reloadMessages, markRoomAsRead]);

  // Robust deduplication and synchronization for incoming messages (WebSocket or API response)
  const syncIncomingMessage = useCallback((incoming: ChatMessage) => {
    setMessages((prev) => {
      // 1. If exact id already exists: skip duplicate
      if (prev.some((m) => m.id === incoming.id)) {
        return prev;
      }

      // 2. If it's an offer: match and update existing offer card by negotiationId
      if (incoming.negotiationId) {
        const existingOfferIndex = prev.findIndex(
          (m) => m.negotiationId === incoming.negotiationId
        );
        if (existingOfferIndex !== -1) {
          const next = [...prev];
          next[existingOfferIndex] = incoming;
          // Filter out any other duplicate cards for this same negotiationId
          return next.filter((m, idx) => idx === existingOfferIndex || m.negotiationId !== incoming.negotiationId);
        }
      }

      // 3. If standard message from the current user: replace matching optimistic message (temp-* or msg-*)
      const isFromMe = Boolean(
        effectiveUserId && incoming.senderId &&
        effectiveUserId.toLowerCase() === incoming.senderId.toLowerCase()
      );

      if (isFromMe) {
        const optIndex = prev.findIndex(
          (m) =>
            (m.id.startsWith('temp-') || m.id.startsWith('msg-')) &&
            m.text.trim() === incoming.text.trim()
        );
        if (optIndex !== -1) {
          const next = [...prev];
          next[optIndex] = incoming;
          return next;
        }
      }

      // 4. Truly new message
      return [...prev, incoming];
    });
  }, [effectiveUserId]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior,
      });
    }
  }, []);

  // WebSocket real-time subscription
  useEffect(() => {
    chatService.connectWebSocket();
    const unsubscribe = chatService.subscribeToMessages((dto) => {
      const isSameRoom = String(dto.conversationId || '').toLowerCase() === String(room.id || '').toLowerCase();
      if (isSameRoom) {
        const incoming = mapDtoToChatMessage(dto);
        syncIncomingMessage(incoming);
        markRoomAsRead();
        if (incoming.isOffer) {
          void loadRoomNegotiations();
        }

        // Also check if this message is or mentions an inspection order
        const orderId = getChatInspectionOrderId(incoming.inspectionProposal?.orderId);
        if (orderId) {
          inspectorService.invalidateOrderCache(orderId);
          // Cập nhật lạc quan ngay lập tức thẻ đề xuất trên màn hình đối phương
          if (incoming.inspectionProposal) {
            const prop = incoming.inspectionProposal;
            setInspectionOrders((prev) => {
              const key = orderId.toLowerCase();
              const existing = prev.get(key);
              const updatedStatus = prop.orderStatus || (prop.status === 'COUNTERED'
                ? (prop.proposedByRole === 'seller' ? 'WAITING_BUYER_APPROVAL' : 'WAITING_SELLER_APPROVAL')
                : prop.status);
              const merged: InspectionOrderDto = {
                ...(existing || {
                  id: orderId,
                  postId: listing.id,
                  postTitle: listing.title,
                  postPrice: listing.priceVnd,
                  buyerId: room.buyerId,
                  sellerId: room.sellerId,
                }),
                status: updatedStatus || existing?.status || 'WAITING_BUYER_APPROVAL',
                feePayer: prop.feePayer || (prop.feeSplit === 'BUYER_100' ? 'BUYER_PAYS' : prop.feeSplit === 'SELLER_100' ? 'SELLER_PAYS' : 'SPLIT_50_50'),
                buyerFeePercent: prop.buyerFeePercent ?? buyerFeePercentFor(prop.feePayer ?? prop.feeSplit) ?? existing?.buyerFeePercent,
                previousBuyerFeePercent: prop.buyerFeePercent == null ? existing?.previousBuyerFeePercent : prop.previousBuyerFeePercent,
                buyerFeeShare: prop.buyerFeeShare ?? existing?.buyerFeeShare,
                sellerFeeShare: prop.sellerFeeShare ?? existing?.sellerFeeShare,
                inspectionFee: prop.baseInspectionFee ?? existing?.inspectionFee,
                shippingFee: prop.shippingToCenterFee ?? existing?.shippingFee,
                returnShippingReserveFee: prop.returnShippingReserveFee ?? existing?.returnShippingReserveFee,
                note: prop.note || existing?.note,
                customerStatus: updatedStatus || existing?.customerStatus,
              };
              return new Map(prev).set(key, merged);
            });
          }
          void inspectionReader.read(orderId);
        } else if (
          dto.messageContent?.includes('KIỂM ĐỊNH') ||
          dto.messageContent?.includes('INSPECTION') ||
          dto.messageContent?.includes('ĐỀ XUẤT') ||
          dto.messageContent?.includes('phí kiểm định')
        ) {
          inspectorService.invalidateOrderCache();
          refreshCurrentInspectionOrder();
          void reloadMessages();
        }

        // Auto-scroll down smoothly if user is already near bottom
        if (messagesContainerRef.current) {
          const { scrollHeight, scrollTop, clientHeight } = messagesContainerRef.current;
          if (scrollHeight - scrollTop - clientHeight < 150) {
            setTimeout(() => scrollToBottom('smooth'), 50);
          }
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [room.id, mapDtoToChatMessage, markRoomAsRead, syncIncomingMessage, scrollToBottom, refreshCurrentInspectionOrder, inspectionReader, reloadMessages, loadRoomNegotiations, listing.id, listing.title, listing.priceVnd, room.buyerId, room.sellerId]);

  // Real-time notification, order update, and focus/visibility listener
  useEffect(() => {
    const handleNotification = (notif: any) => {
      if (!notif) return;
      const type = String(notif.type || '').toUpperCase();
      const refType = String(notif.referenceType || '').toUpperCase();
      if (refType === 'ORDER') {
        void reloadMessages();
        onRoomActivity?.();
      }
      const title = String(notif.title || '').toLowerCase();
      const message = String(notif.message || '').toLowerCase();
      const refId = notif.referenceId;

      const isInspectionRelated =
        type === 'INSPECTION' ||
        refType === 'INSPECTION_ORDER' ||
        title.includes('kiểm định') ||
        title.includes('phí') ||
        title.includes('đề xuất') ||
        message.includes('kiểm định') ||
        message.includes('đề xuất');

      if (isInspectionRelated) {
        if (refType === 'INSPECTION_ORDER' && typeof refId === 'string' && inspectionReader.knows(refId)) {
          void inspectionReader.read(refId);
        } else if (!currentInspectionOrder?.id || !refId || refType !== 'INSPECTION_ORDER') {
          void refreshCurrentInspectionOrder();
        }
        void reloadMessages();
      }
    };

    const unsubWs = notificationWsClient.subscribeListener(handleNotification);

    const handleCustomEvent = (e: any) => {
      if (e.detail) {
        handleNotification(e.detail);
      }
    };
    window.addEventListener('secondlife_notification', handleCustomEvent);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshCurrentInspectionOrder();
        reloadMessages();
        void loadRoomNegotiations();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      unsubWs();
      window.removeEventListener('secondlife_notification', handleCustomEvent);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [refreshCurrentInspectionOrder, reloadMessages, loadRoomNegotiations, inspectionReader, currentInspectionOrder?.id, onRoomActivity]);

  // Fallback & resource-change synchronization for messages, offers, and inspection orders
  useEffect(() => {
    const syncRoomState = () => {
      void reloadMessages();
      void loadRoomNegotiations();
      if (currentInspectionOrder?.id) {
        void refreshCurrentInspectionOrder();
      }
    };

    const stopObserver = observeResourceChanges(
      ['CHAT', 'NEGOTIATION', 'INSPECTION'],
      syncRoomState
    );

    const activeInspectionStatuses = [
      'WAITING_SELLER_APPROVAL',
      'WAITING_BUYER_APPROVAL',
      'WAITING_FEE_PAYMENT',
      'CONFIRMED_PENDING_DISPATCH',
    ];
    const hasActiveInspection = Boolean(
      currentInspectionOrder?.id && activeInspectionStatuses.includes(currentInspectionOrder.status)
    );
    const isActivelyNegotiatingInspection =
      currentInspectionOrder?.status === 'WAITING_SELLER_APPROVAL' ||
      currentInspectionOrder?.status === 'WAITING_BUYER_APPROVAL';

    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const scheduleNext = () => {
      if (stopped) return;
      const wsConnected = chatService.isWebSocketConnected();
      const intervalMs = isActivelyNegotiatingInspection
        ? 4_000
        : !wsConnected
          ? 4_000
          : hasActiveInspection
            ? 12_000
            : 10_000;

      timer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          scheduleNext();
          return;
        }
        const tasks: Promise<unknown>[] = [reloadMessages(), loadRoomNegotiations()];
        if (hasActiveInspection) {
          tasks.push(refreshCurrentInspectionOrder());
        }
        Promise.allSettled(tasks).finally(() => {
          scheduleNext();
        });
      }, intervalMs);
    };
    scheduleNext();

    return () => {
      stopped = true;
      stopObserver();
      if (timer) clearTimeout(timer);
    };
  }, [
    room.id,
    currentInspectionOrder?.id,
    currentInspectionOrder?.status,
    reloadMessages,
    loadRoomNegotiations,
    refreshCurrentInspectionOrder,
  ]);

  // Analyze negotiation offers from messages
  const negotiationMap = useMemo(() => {
    const map = new Map<string, {
      id: string;
      status: SystemOfferPayload['status'];
      price: number;
      senderRole?: 'buyer' | 'seller';
      expiredAt?: string;
    }>();
    messages.forEach((m) => {
      const parsed = parseSystemMessage(m.text);
      if (parsed.offer && parsed.offer.negotiationId) {
        const prev = map.get(parsed.offer.negotiationId);
        const dbMatch = dbNegotiationById.get(parsed.offer.negotiationId.toLowerCase());
        const derivedRole: 'buyer' | 'seller' | undefined =
          parsed.offer.senderRole ||
          (dbMatch?.proposedByRole?.toUpperCase() === 'SELLER'
            ? 'seller'
            : dbMatch?.proposedByRole?.toUpperCase() === 'BUYER'
              ? 'buyer'
              : undefined) ||
          prev?.senderRole ||
          (isSellerOfferId(parsed.offer.negotiationId) ? 'seller' : undefined);
        map.set(parsed.offer.negotiationId, {
          id: parsed.offer.negotiationId,
          status: parsed.offer.status,
          price: parsed.offer.price,
          senderRole: derivedRole,
          expiredAt: parsed.offer.expiredAt || dbMatch?.expiredAt || prev?.expiredAt,
        });
      } else if (m.isOffer && m.negotiationId) {
        const prev = map.get(m.negotiationId);
        const dbMatch = dbNegotiationById.get(m.negotiationId.toLowerCase());
        map.set(m.negotiationId, {
          id: m.negotiationId,
          status: m.offerStatus === 'accepted' ? 'ACCEPTED' : m.offerStatus === 'declined' ? 'REJECTED' : m.offerStatus === 'cancelled' ? 'CANCELLED' : 'PENDING',
          price: m.offerAmountVnd || listing.priceVnd,
          senderRole: m.offerSenderRole || prev?.senderRole,
          expiredAt: dbMatch?.expiredAt || prev?.expiredAt,
        });
      }
    });
    return map;
  }, [messages, listing.priceVnd, dbNegotiationById]);

  // Map each orderId to its latest proposal message ID in the conversation
  const latestMsgIdByOrderId = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = messages.length - 1; i >= 0; i--) {
      const parsed = parseSystemMessage(messages[i].text);
      const orderId = getChatInspectionOrderId(parsed.inspectionProposal?.orderId ?? messages[i].inspectionProposal?.orderId);
      if (orderId) {
        if (!map.has(orderId)) {
          map.set(orderId, messages[i].id);
        }
      }
    }
    return map;
  }, [messages]);

  useEffect(() => {
    for (const orderId of latestMsgIdByOrderId.keys()) void inspectionReader.ensure(orderId);
  }, [latestMsgIdByOrderId, inspectionReader]);

  const cachedItemForListing = getCachedItemById(
    (chatListingMeta?.postId === listing.id ? chatListingMeta.itemId : undefined) ?? listing.itemId
  );
  const itemSupportsInspection =
    chatListingMeta?.postId === listing.id && typeof chatListingMeta.inspectionSupported === 'boolean'
      ? chatListingMeta.inspectionSupported
      : cachedItemForListing
        ? cachedItemForListing.inspectionSupported !== false
        : true;

  const canShowInspectionProposalButton = isBuyer && postStatus === 'ACTIVE' && !isCheckoutBlocked
    && itemSupportsInspection
    && !(chatInspectionRecency.isInspected && chatInspectionRecency.isWithinCooldown)
    && !loadingMessages && !loadingInspectionOrder
    && Array.from(latestMsgIdByOrderId.keys()).every((orderId) => inspectionOrders.has(orderId));

  // Consolidate offer cards so each appears once, while letting inspection proposals flow chronologically
  const displayMessages = useMemo(() => {
    const latestNegoMsgMap = new Map<string, ChatMessage>();

    for (const m of messages) {
      const parsed = parseSystemMessage(m.text);
      const negoId = parsed.offer?.negotiationId || m.negotiationId;
      if (negoId) {
        latestNegoMsgMap.set(negoId, m);
      }
    }

    const seenNegotiationIds = new Set<string>();
    const result: ChatMessage[] = [];

    for (const m of messages) {
      const parsed = parseSystemMessage(m.text);
      const negoId = parsed.offer?.negotiationId || m.negotiationId;

      if (negoId) {
        if (seenNegotiationIds.has(negoId)) {
          continue;
        }
        seenNegotiationIds.add(negoId);
        result.push(latestNegoMsgMap.get(negoId) || m);
      } else {
        result.push(m);
      }
    }

    // Check if an inspection proposal message for this specific currentInspectionOrder exists in messages
    const hasThisInspectionInMessages = currentInspectionOrder
      ? messages.some((m) => {
        const parsed = parseSystemMessage(m.text);
        const orderId = parsed.inspectionProposal?.orderId || m.inspectionProposal?.orderId;
        return Boolean(orderId && String(orderId).toLowerCase() === String(currentInspectionOrder.id).toLowerCase());
      })
      : false;

    // If an active inspection order exists from API but no message exists in chat yet for this specific order, inject it into the stream
    if (currentInspectionOrder && hasActiveInspection && !hasThisInspectionInMessages) {
      const reference = { type: 'INSPECTION_PROPOSAL', orderId: currentInspectionOrder.id };
      result.push({
        id: `active-inspection-${currentInspectionOrder.id}`,
        senderId: currentInspectionOrder.buyerId || '',
        senderName: 'Hệ thống Kiểm định',
        senderRole: 'system',
        text: `SYSTEM: ${JSON.stringify(reference)}`,
        timestamp: '',
        isOffer: false,
        isInspectionProposal: true,
      });
    }

    return result;
  }, [messages, currentInspectionOrder, hasActiveInspection]);

  // Scroll to bottom of message container (strictly inside container, never touches window scroll)
  useEffect(() => {
    if (!loadingMessages && displayMessages.length > 0) {
      const timer = setTimeout(() => {
        scrollToBottom('instant');
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [room.id, loadingMessages, scrollToBottom, displayMessages.length]);

  const activePendingNegotiation = useMemo(() => {
    return Array.from(negotiationMap.values()).find(
      (n) => n.status === 'PENDING' && !isNegotiationExpired({ expiredAt: n.expiredAt })
    );
  }, [negotiationMap]);

  const hasPendingOffer = Boolean(activePendingNegotiation);
  hasPendingOfferRef.current = hasPendingOffer;

  const rejectedNegotiations = useMemo(() => {
    return Array.from(negotiationMap.values()).filter((n) => n.status === 'REJECTED');
  }, [negotiationMap]);

  const negotiationBounds = useMemo(
    () =>
      computeNegotiationBounds(
        Array.from(negotiationMap.values()),
        listing.priceVnd,
        NEGOTIATION_MAX_REJECTIONS_PER_ROLE,
      ),
    [negotiationMap, listing.priceVnd],
  );

  const maxRejectedPrice = negotiationBounds.floor;
  const maxRejectionsAllowed = NEGOTIATION_MAX_REJECTIONS_PER_ROLE;
  const isMaxRejectionsReached =
    negotiationBounds.isNegotiationClosed ||
    (isSeller
      ? negotiationBounds.isSellerMaxRejectionsReached
      : negotiationBounds.isBuyerMaxRejectionsReached);

  const acceptedNegotiations = useMemo(() => {
    return Array.from(negotiationMap.values()).filter(
      (n) => n.status === 'ACCEPTED' && !isNegotiationExpired({ expiredAt: n.expiredAt })
    );
  }, [negotiationMap]);

  const hasAcceptedOrCompletedOffer = useMemo(() => {
    if (acceptedNegotiations.length > 0) return true;
    return hasBlockingNegotiationForNewOffer(postStatus, [
      ...Array.from(negotiationMap.values()),
      ...roomNegotiations,
    ]);
  }, [acceptedNegotiations, negotiationMap, postStatus, roomNegotiations]);

  const latestAccepted = acceptedNegotiations[acceptedNegotiations.length - 1];
  const latestAcceptedOffer = latestAccepted?.price;
  const latestAcceptedNegotiationId = latestAccepted?.id;
  const purchasedOffer = postStatus === 'SOLD'
    ? Array.from(negotiationMap.values()).reverse().find((n) => n.status === 'COMPLETED')
    : undefined;
  const displayedAgreedPrice = purchasedOffer?.price ?? latestAcceptedOffer;

  // Check if buyer has initiated any price negotiation request in this room
  const hasBuyerRequestedNegotiation = useMemo(() => {
    for (const [, entry] of negotiationMap) {
      if (entry.senderRole !== 'seller' && !isSellerOfferId(entry.id)) return true;
    }
    return displayMessages.some((m) => {
      const parsed = parseSystemMessage(m.text);
      if (parsed.offer) {
        return parsed.offer.senderRole !== 'seller' && !isSellerOfferId(parsed.offer.negotiationId);
      }
      return Boolean(m.isOffer && m.offerSenderRole !== 'seller' && !isSellerOfferId(m.negotiationId));
    });
  }, [displayMessages, negotiationMap]);

  const postStatusBadge = getChatPostStatusBadge(postStatus, lang);
  const tradeActionGuards = resolveChatTradeActionGuards({
    postStatus,
    hasActiveInspection,
    isReturningToSeller,
    hasPendingOffer,
  });
  const isListingClosed = tradeActionGuards.isListingClosed;
  const canBuyAtAgreedPrice = Boolean(latestAccepted && !isCheckoutBlocked &&
    canBuyChatOffer(postStatus, { ...latestAccepted, negotiationId: latestAccepted.id }));
  const canBuyFromHeader = latestAccepted
    ? canBuyAtAgreedPrice
    : !isCheckoutBlocked && getChatProductActions(postStatus, listing.priceVnd).canBuy;
  const offerCheckoutBlockMessage = isReturningToSeller
    ? (lang === 'vi'
      ? 'Sản phẩm đang được hoàn về người bán. Có thể đặt mua sau khi người bán nhận lại hàng nếu giá chốt còn hiệu lực.'
      : 'The item is returning to the seller. Checkout can resume after delivery if the agreed price is still valid.')
    : hasActiveInspection
      ? (lang === 'vi' ? 'Sản phẩm đang trong quy trình kiểm định.' : 'The item is in the inspection process.')
      : (lang === 'vi' ? 'Hiện không thể đặt mua qua thỏa thuận này.' : 'Checkout is unavailable for this offer.');

  // Button display condition (strict logic: locked once ACCEPTED/COMPLETED or while inspection is open; seller only sees button after buyer requested)
  const canShowOfferButton = tradeActionGuards.canOfferNewPrice && !hasAcceptedOrCompletedOffer && (
    isSeller ? hasBuyerRequestedNegotiation : !isMaxRejectionsReached
  );

  // Send regular text message
  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputMessage;
    if (!text.trim() || isSendingMessageRef.current || isSending) return;

    isSendingMessageRef.current = true;
    setIsSending(true);

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      senderId: effectiveUserId || '',
      senderName: currentUser?.name || 'Tôi',
      senderRole: isSeller ? 'seller' : 'buyer',
      text,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setInputMessage('');
    setTimeout(() => scrollToBottom('smooth'), 50);

    try {
      const serverDto = await chatService.sendMessage(room.id, text);
      const serverMsg = mapDtoToChatMessage(serverDto);
      setMessages((prev) => {
        // If serverMsg.id is already in prev (from WebSocket arrival):
        if (serverMsg.id && prev.some((m) => m.id === serverMsg.id)) {
          // Remove the optimistic placeholder so it does not duplicate
          return prev.filter((m) => m.id !== tempId);
        }
        // Otherwise replace temp placeholder with server message
        return prev.map((m) => (m.id === tempId ? serverMsg : m));
      });
      markRoomAsRead();
    } catch (err) {
      const blocked = parseChatSafetyError(err);
      if (blocked) {
        if (blocked.blockedMessage) {
          const blockedUiMsg = mapDtoToChatMessage(blocked.blockedMessage);
          setMessages((prev) => {
            if (prev.some((m) => m.id === blockedUiMsg.id)) {
              return prev.filter((m) => m.id !== tempId);
            }
            return prev.map((m) => (m.id === tempId ? blockedUiMsg : m));
          });
          setTimeout(() => scrollToBottom('smooth'), 50);
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
        }
        if (blocked.code === 'CHAT_USER_MUTED' || blocked.remainingMuteSeconds > 0) {
          setBlockedWarning(blocked);
          if (blocked.remainingMuteSeconds > 0) {
            setRemainingMuteSeconds(blocked.remainingMuteSeconds);
          }
        }
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInputMessage(text);
        showActionToast((err as any)?.message || 'Không thể gửi tin nhắn. Vui lòng thử lại.');
      }
      console.warn('Failed to send message:', err);
    } finally {
      setIsSending(false);
      isSendingMessageRef.current = false;
    }
  };

  // Send Offer (Buyer or Seller)
  const handleSendOffer = async () => {
    if (isListingClosed || isCheckoutBlocked || !offerInput || offerInput <= 0 || isSendingOfferRef.current) return;

    const validationError = validateNegotiationOfferInput({
      offerPrice: offerInput,
      listingPrice: listing.priceVnd,
      isSeller,
      bounds: negotiationBounds,
      lang: lang === 'en' ? 'en' : 'vi',
    });
    if (validationError) {
      setOfferError(validationError);
      return;
    }

    if (isSeller && !hasBuyerRequestedNegotiation) {
      setOfferError(
        lang === 'vi'
          ? 'Người bán chỉ có thể đề xuất giá sau khi người mua đã gửi yêu cầu trả giá.'
          : 'Seller can only propose a price after buyer has requested negotiation.'
      );
      return;
    }

    isSendingOfferRef.current = true;
    setNegotiationLoading(true);
    setOfferError(null);

    try {
      if (isSeller) {
        const res = await negotiationService.createSellerCounterOffer(room.postId, room.buyerId, offerInput);
        setShowOfferForm(false);
        if (res?.id) {
          const offerPayload: SystemOfferPayload = {
            type: 'OFFER',
            status: 'PENDING',
            price: res.offeredPrice ?? offerInput,
            negotiationId: res.id,
            senderRole: 'seller',
            ...(res.expiredAt ? { expiredAt: res.expiredAt } : {}),
          };
          const optimisticOfferMsg: ChatMessage = {
            id: `nego-${res.id}`,
            senderId: effectiveUserId || '',
            senderName: currentUser?.name || 'Tôi',
            senderRole: 'seller',
            text: `SYSTEM: ${JSON.stringify(offerPayload)}`,
            timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            isOffer: true,
            offerAmountVnd: res.offeredPrice ?? offerInput,
            offerStatus: 'pending',
            offerSenderRole: 'seller',
            negotiationId: res.id,
          };
          syncIncomingMessage(optimisticOfferMsg);
        }
        void Promise.allSettled([reloadMessages(), loadRoomNegotiations()]);
      } else {
        const res = await negotiationService.createNegotiation(listing.id, offerInput);
        setShowOfferForm(false);
        // Note: Backend NegotiationService already creates and broadcasts the SYSTEM offer message!
        // We optimistically create the card locally for immediate feedback without sending a duplicate message to the backend.
        if (res?.id) {
          const offerPayload: SystemOfferPayload = {
            type: 'OFFER',
            status: 'PENDING',
            price: res.offeredPrice ?? offerInput,
            negotiationId: res.id,
            senderRole: 'buyer',
            ...(res.expiredAt ? { expiredAt: res.expiredAt } : {}),
          };
          const optimisticOfferMsg: ChatMessage = {
            id: `nego-${res.id}`,
            senderId: effectiveUserId || '',
            senderName: currentUser?.name || 'Tôi',
            senderRole: 'buyer',
            text: `SYSTEM: ${JSON.stringify(offerPayload)}`,
            timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            isOffer: true,
            offerAmountVnd: res.offeredPrice ?? offerInput,
            offerStatus: 'pending',
            offerSenderRole: 'buyer',
            negotiationId: res.id,
          };
          syncIncomingMessage(optimisticOfferMsg);
        }
        void Promise.allSettled([reloadMessages(), loadRoomNegotiations()]);
      }
      markRoomAsRead();
      setTimeout(() => scrollToBottom('smooth'), 50);
    } catch (err: any) {
      console.warn('Negotiation creation error:', err);
      const msg = err?.response?.data?.message || err?.message || '';
      const displayMsg = msg || (lang === 'vi' ? 'Không thể gửi đề xuất giá lúc này. Vui lòng thử lại.' : 'Could not create offer.');
      setOfferError(displayMsg);
    } finally {
      setNegotiationLoading(false);
      isSendingOfferRef.current = false;
    }
  };

  // Respond to Offer (Accept / Reject)
  const handleRespondOffer = async (
    negotiationId: string,
    action: 'accepted' | 'declined',
    senderRole?: 'buyer' | 'seller',
    price?: number
  ) => {
    if (isRespondingOfferRef.current) return;
    isRespondingOfferRef.current = true;

    try {
      let updatedNego: Negotiation | null = null;
      if (isValidUUID(negotiationId)) {
        if (action === 'accepted') {
          updatedNego = await negotiationService.acceptNegotiation(negotiationId);
        } else {
          updatedNego = await negotiationService.rejectNegotiation(negotiationId);
        }
        // Backend already creates and broadcasts the SYSTEM message!
      } else if (isSellerOfferId(negotiationId)) {
        const offerPrice = price || listing.priceVnd;
        const statusStr = action === 'accepted' ? 'ACCEPTED' : 'REJECTED';
        const legacyPayload: SystemOfferPayload = {
          type: 'OFFER',
          status: statusStr,
          price: offerPrice,
          negotiationId,
          senderRole: senderRole || 'seller',
        };
        await chatService.sendMessage(room.id, `SYSTEM: ${JSON.stringify(legacyPayload)}`);
      } else {
        throw new Error(lang === 'vi' ? 'Mã đề xuất thương lượng không hợp lệ.' : 'Invalid negotiation ID.');
      }

      // Optimistically update the existing offer card in local state
      const offerPrice = updatedNego?.offeredPrice ?? price ?? listing.priceVnd;
      const statusStr = action === 'accepted' ? 'ACCEPTED' : 'REJECTED';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.negotiationId === negotiationId) {
            const existingParsed = parseSystemMessage(m.text).offer;
            const resolvedSenderRole = senderRole || existingParsed?.senderRole || m.offerSenderRole;
            const resolvedExpiredAt = updatedNego?.expiredAt || existingParsed?.expiredAt;
            const nextPayload: SystemOfferPayload = {
              type: 'OFFER',
              status: statusStr,
              price: offerPrice,
              negotiationId,
              ...(resolvedSenderRole ? { senderRole: resolvedSenderRole } : {}),
              ...(resolvedExpiredAt ? { expiredAt: resolvedExpiredAt } : {}),
            };
            return {
              ...m,
              offerStatus: action,
              text: `SYSTEM: ${JSON.stringify(nextPayload)}`,
            };
          }
          return m;
        })
      );

      void Promise.allSettled([reloadMessages(), loadRoomNegotiations()]);
      markRoomAsRead();
    } catch (err: any) {
      console.warn('Offer response error:', err);
      const msg = err?.response?.data?.message || err?.message || '';
      showActionToast(
        msg || (lang === 'vi' ? 'Không thể phản hồi đề xuất giá lúc này. Vui lòng thử lại.' : 'Could not respond to offer.'),
        'error'
      );
    } finally {
      isRespondingOfferRef.current = false;
    }
  };

  // Cancel Offer
  const handleCancelOffer = async (
    negotiationId: string,
    senderRole?: 'buyer' | 'seller',
    price?: number
  ) => {
    if (isCancellingOfferRef.current) return;
    isCancellingOfferRef.current = true;

    try {
      if (isValidUUID(negotiationId)) {
        await negotiationService.cancelNegotiation(negotiationId);
        // Backend already creates and broadcasts the SYSTEM CANCELLED message!
      } else if (isSellerOfferId(negotiationId)) {
        const offerPrice = price || listing.priceVnd;
        const legacyPayload: SystemOfferPayload = {
          type: 'OFFER',
          status: 'CANCELLED',
          price: offerPrice,
          negotiationId,
          senderRole: senderRole || 'seller',
        };
        await chatService.sendMessage(room.id, `SYSTEM: ${JSON.stringify(legacyPayload)}`);
      } else {
        throw new Error(lang === 'vi' ? 'Mã đề xuất thương lượng không hợp lệ.' : 'Invalid negotiation ID.');
      }

      // Optimistically update the existing offer card in local state to CANCELLED
      const offerPrice = price || listing.priceVnd;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.negotiationId === negotiationId) {
            const existingParsed = parseSystemMessage(m.text).offer;
            const resolvedSenderRole = senderRole || existingParsed?.senderRole || m.offerSenderRole;
            const nextPayload: SystemOfferPayload = {
              type: 'OFFER',
              status: 'CANCELLED',
              price: offerPrice,
              negotiationId,
              ...(resolvedSenderRole ? { senderRole: resolvedSenderRole } : {}),
            };
            return {
              ...m,
              offerStatus: 'cancelled',
              text: `SYSTEM: ${JSON.stringify(nextPayload)}`,
            };
          }
          return m;
        })
      );

      void Promise.allSettled([reloadMessages(), loadRoomNegotiations()]);
      markRoomAsRead();
    } catch (err: any) {
      console.warn('Offer cancel error:', err);
      const msg = err?.response?.data?.message || err?.message || '';
      showActionToast(
        msg || (lang === 'vi' ? 'Không thể hủy đề xuất giá lúc này. Vui lòng thử lại.' : 'Could not cancel offer.'),
        'error'
      );
    } finally {
      isCancellingOfferRef.current = false;
    }
  };

  // Buy Now click
  const handleBuyNow = (priceToUse?: number, specificNegotiationId?: string) => {
    const finalPrice = priceToUse || latestAcceptedOffer || listing.priceVnd;
    const finalNegoId = specificNegotiationId || latestAcceptedNegotiationId;
    if (!isBuyer || isCheckoutBlocked) return;
    if (finalNegoId) {
      const negotiation = negotiationMap.get(finalNegoId);
      if (!negotiation || !canBuyChatOffer(postStatus, {
        ...negotiation,
        price: finalPrice,
        negotiationId: finalNegoId,
      })) return;
    } else if (!getChatProductActions(postStatus, finalPrice).canBuy) {
      return;
    }
    onBuyClick?.(listing, finalPrice, finalNegoId);
  };

  // Handle proposal submission from InspectionProposalModal
  const handleProposalSubmitSuccess = async (newOrder: InspectionOrderDto) => {
    setShowInspectionProposalModal(false);

    const totalAtCenterFee =
      (newOrder.inspectionFee || 0) + (newOrder.shippingFee || 0) + (newOrder.returnShippingReserveFee || 0);

    const proposalPayload: SystemInspectionProposalPayload = {
      type: 'INSPECTION_PROPOSAL',
      orderId: newOrder.id,
      status: 'PENDING',
      method: (newOrder.orderType as any) || 'AT_CENTER',
      feeSplit: legacyFeeSplit(newOrder.buyerFeePercent ?? buyerFeePercentFor(newOrder.feePayer)),
      buyerFeePercent: newOrder.buyerFeePercent,
      previousBuyerFeePercent: newOrder.previousBuyerFeePercent,
      estimatedFeeVnd: totalAtCenterFee,
      proposedByRole: 'buyer',
      orderStatus: newOrder.status || 'WAITING_SELLER_APPROVAL',
      buyerFeeShare: newOrder.buyerFeeShare,
      sellerFeeShare: newOrder.sellerFeeShare,
      cashShippingSimulation: newOrder.cashShippingSimulation,
      feePayer: newOrder.feePayer as any,
      centerId: newOrder.inspectionCenterId || undefined,
      centerName: (newOrder as any).centerName,
      baseInspectionFee: newOrder.inspectionFee,
      shippingToCenterFee: newOrder.shippingFee,
      returnShippingReserveFee: newOrder.returnShippingReserveFee,
      isZinLossAcknowledged: true,
    };

    // Tạo tin nhắn lạc quan ngay để thẻ đề xuất mới xuất hiện tức thì ở dưới cùng, không bị trễ hay ghi đè thẻ cũ
    const tempMsgId = `temp-proposal-${newOrder.id}-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempMsgId,
      senderId: effectiveUserId || '',
      senderName: currentUser?.name || 'Tôi',
      senderRole: 'buyer',
      text: `SYSTEM: ${JSON.stringify(proposalPayload)}`,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      isOffer: false,
      isInspectionProposal: true,
      inspectionProposal: proposalPayload,
    };
    inspectionReader.accept(newOrder);
    syncIncomingMessage(optimisticMsg);

    try {
      const serverDto = await chatService.sendMessage(room.id, `SYSTEM: ${JSON.stringify(proposalPayload)}`);
      if (serverDto) {
        syncIncomingMessage(mapDtoToChatMessage(serverDto));
      }

      const feeSplitText = feePercentLabel(newOrder.buyerFeePercent ?? buyerFeePercentFor(newOrder.feePayer) ?? 50, 'vi');
      const textDto = await chatService.sendMessage(
        room.id,
        `[ĐỀ XUẤT KIỂM ĐỊNH]: -  Người mua đã gửi yêu cầu kiểm định tại trung tâm. Phương án: ${feeSplitText}. Tổng phí: ${formatVND(totalAtCenterFee)}. Vui lòng xem và phản hồi trên thẻ đề xuất!`
      );
      if (textDto) {
        syncIncomingMessage(mapDtoToChatMessage(textDto));
      }

      markRoomAsRead();
      setTimeout(() => scrollToBottom('smooth'), 100);
    } catch (err) {
      console.warn('Failed to send inspection proposal system message:', err);
    }
  };

  // Handle updates when Seller or Buyer interacts with proposal card
  const handleInspectionOrderUpdated = async (updated: InspectionOrderDto) => {
    inspectionReader.accept(updated);

    const totalAtCenterFee =
      (updated.inspectionFee || 0) + (updated.shippingFee || 0) + (updated.returnShippingReserveFee || 0);

    const proposalPayload: SystemInspectionProposalPayload = {
      type: 'INSPECTION_PROPOSAL',
      orderId: updated.id,
      status:
        updated.status === 'WAITING_FEE_PAYMENT' || updated.status === 'CONFIRMED_PENDING_DISPATCH'
          ? 'ACCEPTED'
          : updated.status === 'REJECTED' || updated.status === 'CANCELLED'
            ? 'REJECTED'
            : updated.status === 'WAITING_BUYER_APPROVAL' || updated.status === 'WAITING_SELLER_APPROVAL'
              ? 'COUNTERED'
              : 'PENDING',
      method: updated.orderType === 'AT_HOME' ? 'AT_HOME' : 'AT_CENTER',
      feeSplit: legacyFeeSplit(updated.buyerFeePercent ?? buyerFeePercentFor(updated.feePayer)),
      buyerFeePercent: updated.buyerFeePercent,
      previousBuyerFeePercent: updated.previousBuyerFeePercent,
      estimatedFeeVnd: totalAtCenterFee,
      proposedByRole: isSeller ? 'seller' : 'buyer',
      orderStatus: updated.status,
      buyerFeeShare: updated.buyerFeeShare,
      sellerFeeShare: updated.sellerFeeShare,
      cashShippingSimulation: updated.cashShippingSimulation,
      feePayer: updated.feePayer as any,
      centerId: updated.inspectionCenterId ?? undefined,
      baseInspectionFee: updated.inspectionFee,
      shippingToCenterFee: updated.shippingFee,
      returnShippingReserveFee: updated.returnShippingReserveFee,
      isZinLossAcknowledged: updated.buyerConsentZin,
      note: updated.note,
      rejectionReason: updated.note,
    };

    // Tạo tin nhắn lạc quan để thẻ cập nhật trạng thái lập tức
    const tempUpdateId = `temp-proposal-${updated.id}-${Date.now()}`;
    const optimisticUpdateMsg: ChatMessage = {
      id: tempUpdateId,
      senderId: effectiveUserId || '',
      senderName: currentUser?.name || (isSeller ? 'Người bán' : 'Người mua'),
      senderRole: isSeller ? 'seller' : 'buyer',
      text: `SYSTEM: ${JSON.stringify(proposalPayload)}`,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      isOffer: false,
      isInspectionProposal: true,
      inspectionProposal: proposalPayload,
    };
    syncIncomingMessage(optimisticUpdateMsg);

    try {
      const serverDto = await chatService.sendMessage(room.id, `SYSTEM: ${JSON.stringify(proposalPayload)}`);
      if (serverDto) {
        syncIncomingMessage(mapDtoToChatMessage(serverDto));
      }

      let updateNoticeText = '';
      if (updated.status === 'WAITING_BUYER_APPROVAL' || updated.status === 'WAITING_SELLER_APPROVAL') {
        const feeSplitLabel = feePercentLabel(updated.buyerFeePercent ?? buyerFeePercentFor(updated.feePayer) ?? 50, 'vi');
        const proposer = updated.status === 'WAITING_BUYER_APPROVAL' ? 'Người bán' : 'Người mua';
        updateNoticeText = `[ĐỀ XUẤT LẠI KIỂM ĐỊNH]: ${proposer} đã đề xuất lại phương án chi phí: ${feeSplitLabel}. Vui lòng xem và phản hồi trên thẻ đề xuất!`;
      } else if (updated.status === 'WAITING_FEE_PAYMENT' || updated.status === 'CONFIRMED_PENDING_DISPATCH') {
        updateNoticeText = `[CHẤP NHẬN ĐỀ XUẤT]: Đề xuất kiểm định đã được đồng ý. Vui lòng tiến hành nộp phí kiểm định theo quy định!`;
      } else if (updated.status === 'CANCELLED') {
        const cleanNote = formatOrderCancellationReason(updated.note, 'vi') || updated.note;
        const reasonDetail = cleanNote ? `. Lý do: ${cleanNote}` : '.';
        updateNoticeText = `[HỦY ĐỀ XUẤT]: Đề xuất kiểm định đã được hủy${reasonDetail}`;
      } else if (updated.status === 'REJECTED') {
        const cleanNote = formatOrderCancellationReason(updated.note, 'vi') || updated.note;
        const reasonDetail = cleanNote ? `. Lý do: ${cleanNote}` : '.';
        updateNoticeText = `[TỪ CHỐI ĐỀ XUẤT]: Đề xuất kiểm định đã bị từ chối${reasonDetail}`;
      }

      if (updateNoticeText) {
        const textDto = await chatService.sendMessage(room.id, updateNoticeText);
        if (textDto) {
          syncIncomingMessage(mapDtoToChatMessage(textDto));
        }
      }

      markRoomAsRead();
      setTimeout(() => scrollToBottom('smooth'), 100);
    } catch (err) {
      console.warn('Failed to broadcast updated inspection proposal:', err);
    }
  };

  // Unread divider detection
  const firstUnreadMsgId = useMemo(() => {
    if (!initialLastReadTimestamp || initialLastReadTimestamp <= 0) return null;
    const unread = displayMessages.find((m) => {
      const isFromPartner = Boolean(m.senderId && m.senderId.toLowerCase() !== effectiveUserId?.toLowerCase());
      if (!isFromPartner) return false;
      const msgTime = m.createdAt ? new Date(m.createdAt).getTime() : NaN;
      return Number.isFinite(msgTime) && msgTime > initialLastReadTimestamp;
    });
    return unread?.id || null;
  }, [displayMessages, initialLastReadTimestamp, effectiveUserId]);

  // Last sent message by ME
  const myLastMsgIndex = useMemo(() => {
    for (let i = displayMessages.length - 1; i >= 0; i--) {
      const m = displayMessages[i];
      if (m.deliveryStatus === 'BLOCKED') continue;
      const isMe = m.senderId && m.senderId.toLowerCase() === effectiveUserId?.toLowerCase();
      if (isMe) return i;
    }
    return -1;
  }, [displayMessages, effectiveUserId]);

  // Check if partner has sent messages AFTER my last message (means partner saw it!)
  const isLastMsgSeen = useMemo(() => {
    if (myLastMsgIndex === -1) return false;
    for (let i = myLastMsgIndex + 1; i < displayMessages.length; i++) {
      const m = displayMessages[i];
      const isFromPartner = m.senderId && m.senderId.toLowerCase() !== effectiveUserId?.toLowerCase();
      if (isFromPartner) return true;
    }
    return false;
  }, [myLastMsgIndex, displayMessages, effectiveUserId]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 w-full bg-[#FFFFFF] overflow-hidden">
      {/* 1. CONVERSATION HEADER */}
      <div className={`px-4 sm:px-5 py-3 border-b flex items-center justify-between shrink-0 ${isSeller
        ? 'bg-gradient-to-r from-[#24263e] to-slate-800 text-white border-slate-700'
        : 'bg-gradient-to-r from-[#fce5da] to-white border-slate-200 text-[#24263e]'
        }`}>
        <div className="flex items-center gap-2.5 sm:gap-3 overflow-hidden">
          {/* Mobile Back Button to conversation list */}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className={`p-1.5 -ml-1 rounded-xl transition cursor-pointer md:hidden ${isSeller ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-black hover:bg-black/5'
                }`}
              title="Quay lại danh sách"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <UserAvatar
            src={resolvedPartnerAvatar}
            name={resolvedPartnerName}
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl shrink-0 ${isSeller ? 'border-2 border-white/20' : 'border border-[#24263e]/20'
              }`}
            role={isSeller ? 'buyer' : 'seller'}
          />

          <div className="overflow-hidden">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`font-extrabold text-xs sm:text-sm truncate ${isSeller ? 'text-white' : 'text-[#24263e]'}`}>
                {resolvedPartnerName}
              </span>

              {/* Explicit Partner Role Badge */}
              {isSeller ? (
                <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-200 rounded text-[9px] font-bold border border-blue-400/30">
                  {lang === 'vi' ? 'Đối tác: Người mua' : 'Partner: Buyer'}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[9px] font-bold border border-emerald-300">
                  {lang === 'vi' ? 'Đối tác: Người bán' : 'Partner: Seller'}
                </span>
              )}

              {/* Seller Trust Score Pill */}
              {isBuyer && sellerId && (reputation ? (
                <button
                  type="button"
                  onClick={() => onOpenSellerReviews?.(sellerId, resolvedPartnerName)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[10px] font-black text-amber-800 shadow-2xs hover:bg-amber-50 cursor-pointer transition"
                  title="Bấm để xem chi tiết uy tín và đánh giá từ người mua khác"
                >
                  <Award className="w-3 h-3 text-amber-600" />
                  <span>
                    {reputation.data?.score != null
                      ? (lang === 'vi' ? `${reputation.data.score}/100 uy tín` : `${reputation.data.score}/100 reputation`)
                      : (lang === 'vi' ? 'Chưa có điểm uy tín' : 'Reputation score unavailable')}
                  </span>
                </button>
              ) : (
                <span role="status" className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                  <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                  {lang === 'vi' ? 'Đang tải điểm uy tín…' : 'Loading reputation…'}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. PINNED ORDER / LISTING BANNER (VISIBLE TO BOTH SELLER & BUYER - NO DESCRIPTION) */}
      <div className="bg-[#faf8f5] border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={listing.photos?.front || room.postImageUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200'}
            alt={listing.title}
            className="w-13 h-13 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                {lang === 'vi' ? 'Thông tin sản phẩm' : 'Product Info'}
              </span>
              {isSeller ? (
                <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded border border-blue-200">
                  {lang === 'vi' ? 'Sản phẩm của bạn' : 'Your Listing'}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded border border-emerald-200">
                  {lang === 'vi' ? 'Sản phẩm mua' : 'Purchasing Item'}
                </span>
              )}
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-medium hidden sm:inline-flex">
                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                {lang === 'vi' ? 'Bảo lãnh Escrow 100%' : '100% Escrow Protected'}
              </span>
            </div>

            {/* Product Title - Clean and No Description */}
            <h4 className="text-xs sm:text-sm font-bold text-[#24263e] truncate max-w-xs sm:max-w-md mt-0.5" title={listing.title}>
              {listing.title}
            </h4>

            {/* Price display */}
            <div className="flex items-center gap-2 mt-0.5">
              {displayedAgreedPrice ? (
                <>
                  <span className="text-xs font-black text-emerald-700">
                    {formatVND(displayedAgreedPrice)}
                  </span>
                  {listing.priceVnd > 0 && (
                    <span className="text-[11px] line-through text-slate-400 font-medium">
                      {formatVND(listing.priceVnd)}
                    </span>
                  )}
                  <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1 py-0.5 rounded">
                    {purchasedOffer
                      ? (lang === 'vi' ? 'Đã mua theo giá chốt' : 'Purchased at agreed price')
                      : (lang === 'vi' ? 'Đã chốt giá' : 'Deal Agreed')}
                  </span>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  {listing.priceVnd > 0 ? (
                    <span className="text-xs font-black text-[#c34c36]">
                      {formatVND(listing.priceVnd)}
                    </span>
                  ) : null}
                  {(!listing.priceVnd || listing.priceVnd <= 0) && (
                    <span className="text-slate-400 font-medium italic text-xs flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin inline" />
                      <span>{lang === 'vi' ? 'Đang cập nhật giá...' : 'Loading price...'}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Action for Order Banner */}
        <div className="shrink-0 flex items-center gap-2">
          {hasActiveInspection && !isReturningToSeller && currentInspectionOrder ? (
            <button
              type="button"
              onClick={() => navigatePath(paths.decision(currentRole, currentInspectionOrder.id))}
              className="px-3 py-1.5 sm:px-4 sm:py-2 text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition cursor-pointer bg-gradient-to-r from-blue-600 to-indigo-700 hover:opacity-95"
              title={lang === 'vi' ? 'Xem chi tiết đơn kiểm định' : 'View inspection details'}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">
                {lang === 'vi' ? 'Xem đơn kiểm định' : 'View Inspection'}
              </span>
            </button>
          ) : isBuyer ? (
            canBuyFromHeader ? (
              <button
                type="button"
                onClick={() => handleBuyNow()}
                className={`px-3 py-1.5 sm:px-4 sm:py-2 text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition hover:opacity-95 cursor-pointer ${canBuyAtAgreedPrice
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-700'
                  : 'bg-gradient-to-r from-[#c34c36] to-[#24263e]'
                  }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="whitespace-nowrap">
                  {canBuyAtAgreedPrice
                    ? (lang === 'vi' ? `Mua giá chốt (${formatVND(latestAcceptedOffer)})` : `Buy Deal (${formatVND(latestAcceptedOffer)})`)
                    : (lang === 'vi' ? 'Mua Ngay' : 'Buy Now')}
                </span>
              </button>
            ) : isListingClosed ? (
              <span className="px-3 py-1.5 sm:px-4 sm:py-2 font-bold text-xs rounded-xl border flex items-center gap-1.5 select-none bg-slate-100 text-slate-500 border-slate-200">
                <Lock className="w-3.5 h-3.5" />
                <span>{postStatusBadge?.label || (lang === 'vi' ? 'Không thể mua' : 'Unavailable')}</span>
              </span>
            ) : null
          ) : displayedAgreedPrice ? (
            <div className="text-right">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">{purchasedOffer
                  ? (lang === 'vi' ? 'Đã mua theo giá chốt' : 'Purchased at agreed price')
                  : (lang === 'vi' ? 'Đã đồng ý giá' : 'Deal Agreed')}</span>
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* INLINE ACTION TOAST */}
      {actionToast && (
        <div
          role="alert"
          className={`px-4 py-2 border-b text-xs font-bold flex items-center justify-between gap-2 shrink-0 animate-fadeIn ${actionToast.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{actionToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2.5. PINNED CHAT SAFETY BANNER */}
      <ChatSafetyPinnedBanner
        status={safetyStatus}
        remainingMuteSeconds={remainingMuteSeconds}
        onOpenRules={() => setShowNewRoomWarning(true)}
      />

      {/* 3. MESSAGE STREAM */}
      <div ref={messagesContainerRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#fdfdfd]" style={{ overscrollBehavior: "contain" }}>
        {loadingMessages ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-7 h-7 text-[#c34c36] animate-spin" />
            <p className="text-xs font-semibold text-slate-400">
              {lang === 'vi' ? 'Đang đồng bộ tin nhắn...' : 'Loading messages...'}
            </p>
          </div>
        ) : displayMessages.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center justify-center space-y-2 text-slate-400">
            <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center text-slate-300">
              <MessageSquare className="w-6 h-6" />
            </div>
            <p className="text-xs font-bold text-slate-600">
              {lang === 'vi' ? 'Chưa có tin nhắn nào trong phòng chat' : 'No messages yet in this room'}
            </p>
            <p className="text-[11px] text-slate-400 max-w-xs">
              {lang === 'vi'
                ? 'Hãy gửi lời chào hoặc bắt đầu đàm phán giá an toàn qua Quỹ bảo lãnh Escrow.'
                : 'Send a greeting or propose a negotiation via Escrow.'}
            </p>
          </div>
        ) : (
          displayMessages.map((msg, index) => {
            const isMe = Boolean(effectiveUserId && msg.senderId && effectiveUserId.toLowerCase() === msg.senderId.toLowerCase());
            const parsedSys = parseSystemMessage(msg.text);
            const isUnreadDivider = msg.id === firstUnreadMsgId;
            const isMyLastSent = index === myLastMsgIndex;

            return (
              <React.Fragment key={msg.id}>
                {/* Messenger-style Unread Divider */}
                {isUnreadDivider && (
                  <div className="flex items-center justify-center my-4 animate-fadeIn">
                    <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200 rounded-full text-[11px] font-bold text-blue-800 shadow-2xs">
                      <AlertCircle className="w-3.5 h-3.5 text-blue-600" />
                      <span>{lang === 'vi' ? 'Tin nhắn mới chưa đọc' : 'New unread messages'}</span>
                    </div>
                  </div>
                )}

                {/* BLOCKED MESSAGE (SENDER-ONLY RED INDICATOR + INLINE WARNING) */}
                {msg.deliveryStatus === 'BLOCKED' ? (
                  <ChatBlockedMessageBubble
                    text={msg.text}
                    timestamp={msg.timestamp}
                    violationCode={msg.safetyWarningCode}
                    blockedReason={msg.blockedReason}
                    onEditDraft={(draftText) => setInputMessage(draftText)}
                    onOpenRules={() => setShowNewRoomWarning(true)}
                  />
                ) : parsedSys.isSystem && parsedSys.inspectionProposal ? (
                  (() => {
                    const orderId = getChatInspectionOrderId(parsedSys.inspectionProposal.orderId);
                    const latestMessageId = orderId ? latestMsgIdByOrderId.get(orderId) : undefined;
                    const order = orderId ? inspectionOrders.get(orderId) : null;
                    if (latestMessageId && latestMessageId !== msg.id) {
                      return (
                        <p className="mx-auto w-fit rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                          {lang === 'vi' ? 'Đề xuất kiểm định trước đó' : 'Previous inspection proposal'}
                        </p>
                      );
                    }
                    if (!order) {
                      return (
                        <div role="status" className="mx-auto flex w-full max-w-lg items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                          {order === undefined && <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />}
                          <span>{order === undefined
                            ? (lang === 'vi' ? 'Đang tải thông tin kiểm định…' : 'Loading inspection details…')
                            : (lang === 'vi' ? 'Chưa tải được thông tin kiểm định' : 'Inspection details unavailable')}</span>
                          {order === null && orderId && (
                            <button type="button" className="ml-auto font-semibold text-blue-700 hover:underline"
                              onClick={() => {
                                setInspectionOrders((previous) => {
                                  const next = new Map(previous);
                                  next.delete(orderId);
                                  return next;
                                });
                                void inspectionReader.read(orderId);
                              }}>
                              {lang === 'vi' ? 'Thử lại' : 'Retry'}
                            </button>
                          )}
                        </div>
                      );
                    }

                    const prop = parsedSys.inspectionProposal;
                    const effectiveOrder: InspectionOrderDto = order.buyerFeePercent == null ? {
                      ...order,
                      ...(prop.feePayer ? { feePayer: prop.feePayer } : {}),
                      buyerFeePercent: prop.buyerFeePercent,
                      previousBuyerFeePercent: prop.previousBuyerFeePercent,
                      ...(prop.feeSplit === 'BUYER_100' ? { feePayer: 'BUYER_PAYS' as const } : prop.feeSplit === 'SELLER_100' ? { feePayer: 'SELLER_PAYS' as const } : prop.feeSplit === 'SPLIT_50_50' ? { feePayer: 'SPLIT_50_50' as const } : {}),
                      ...(prop.buyerFeeShare != null ? { buyerFeeShare: prop.buyerFeeShare } : {}),
                      ...(prop.sellerFeeShare != null ? { sellerFeeShare: prop.sellerFeeShare } : {}),
                    } : order;

                    return (
                      <InspectionProposalCard
                        key={`${order.id}-${effectiveOrder.status}-${effectiveOrder.buyerFeePercent}-${effectiveOrder.feePayer}-${effectiveOrder.buyerFeeShare}-${effectiveOrder.sellerFeeShare}`}
                        order={effectiveOrder}
                        listing={listing}
                        isSeller={isSeller}
                        isBuyer={isBuyer}
                        currentRole={currentRole}
                        lang={lang}
                        onOrderUpdated={handleInspectionOrderUpdated}
                        onRefreshOrder={inspectionReader.read}
                        onViewDetails={(orderId) => navigatePath(paths.decision(currentRole, orderId))}
                      />
                    );
                  })()
                ) : parsedSys.isSystem && parsedSys.offer ? (
                  (() => {
                    const offer = parsedSys.offer;
                    const mapEntry = offer.negotiationId ? negotiationMap.get(offer.negotiationId) : undefined;
                    const matchedDbNego = offer.negotiationId ? dbNegotiationById.get(offer.negotiationId.toLowerCase()) : undefined;
                    const resolvedExpiredAt = offer.expiredAt || mapEntry?.expiredAt || matchedDbNego?.expiredAt;
                    const rawStatus = mapEntry?.status || offer.status;
                    const isClientExpired =
                      (rawStatus === 'PENDING' || rawStatus === 'ACCEPTED') &&
                      isNegotiationExpired({ expiredAt: resolvedExpiredAt });
                    const latestStatus = isClientExpired ? 'EXPIRED' : rawStatus;
                    const isAccepted = latestStatus === 'ACCEPTED';
                    const isCompleted = latestStatus === 'COMPLETED';
                    const isAgreed = isAccepted || isCompleted;
                    const isRejected = latestStatus === 'REJECTED';
                    const isCancelled = latestStatus === 'CANCELLED';
                    const isExpired = latestStatus === 'EXPIRED';
                    const isPending = latestStatus === 'PENDING';
                    const canUseOffer = !isCheckoutBlocked && canBuyChatOffer(postStatus, {
                      ...offer,
                      status: latestStatus,
                      expiredAt: resolvedExpiredAt,
                    });
                    const expiryLabel = (isPending || isAccepted) ? formatOfferExpiry(resolvedExpiredAt, lang) : null;

                    const isSellerOffer =
                      offer.senderRole === 'seller' ||
                      mapEntry?.senderRole === 'seller' ||
                      matchedDbNego?.proposedByRole?.toUpperCase() === 'SELLER' ||
                      isSellerOfferId(offer.negotiationId);
                    const resolvedOfferSenderRole: 'buyer' | 'seller' = isSellerOffer ? 'seller' : 'buyer';
                    const isProposerMe = isSellerOffer ? isSeller : isBuyer;
                    const isRecipientMe = isSellerOffer ? isBuyer : isSeller;

                    return (
                      <div className="flex justify-center my-3 animate-fadeIn">
                        <div className={`max-w-md w-full rounded-2xl border p-3.5 shadow-xs text-center transition-all ${isAgreed
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                          : isRejected || isCancelled || isExpired
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-gradient-to-b from-amber-50 to-orange-50/50 border-amber-300 text-amber-950'
                          }`}>
                          <div className="flex items-center justify-center gap-1.5 mb-1.5">
                            {isAgreed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : isRejected || isCancelled || isExpired ? (
                              <XCircle className="w-4 h-4 text-rose-500" />
                            ) : (
                              <Tag className="w-4 h-4 text-amber-600" />
                            )}
                            <span className="text-[11px] font-black uppercase tracking-wider">
                              {isCompleted
                                ? (lang === 'vi' ? 'Đã mua theo giá chốt' : 'Purchased at agreed price')
                                : isAccepted
                                  ? 'Thỏa thuận chốt giá thành công'
                                  : isRejected
                                    ? 'Đề xuất giá đã bị từ chối'
                                    : isCancelled
                                      ? resolveCancelledOfferCopy(postStatus, lang).title
                                      : isExpired
                                        ? (lang === 'vi' ? 'Thỏa thuận đã hết hạn' : 'Offer expired')
                                        : isSellerOffer
                                          ? 'Người bán đề xuất giá mới'
                                          : 'Đề xuất thương lượng giá mới'}
                            </span>
                          </div>

                          <div className="my-1.5 flex items-baseline justify-center gap-2">
                            <span className="text-base font-black text-[#c34c36]">
                              {formatVND(offer.price)}
                            </span>
                            {listing.priceVnd > 0 && (
                              <span className="text-xs line-through text-slate-400 font-medium">
                                {formatVND(listing.priceVnd)}
                              </span>
                            )}
                            {listing.priceVnd > 0 && listing.priceVnd > offer.price && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                                Tiết kiệm {formatVND(listing.priceVnd - offer.price)}
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-slate-600 mb-2">
                            {isCompleted
                              ? (lang === 'vi' ? 'Người mua đã thanh toán theo mức giá này.' : 'The buyer paid the agreed price.')
                              : isAccepted
                                ? (canUseOffer
                                  ? (isBuyer
                                    ? 'Chưa giữ hàng · Ai thanh toán trước được hàng. Người bán đã đồng ý mức giá này, bạn có thể đặt mua qua Escrow hoặc đề xuất kiểm định.'
                                    : 'Sản phẩm vẫn mở bán trên sàn cho đến khi người mua thanh toán hoặc đóng phí kiểm định vào Escrow.')
                                  : offerCheckoutBlockMessage)
                                : isRejected
                                  ? (isProposerMe ? 'Mức giá đề xuất chưa được chấp nhận.' : 'Bạn đã từ chối mức giá đề xuất này.')
                                  : isCancelled
                                    ? resolveCancelledOfferCopy(postStatus, lang).description
                                    : isPending && !isListingClosed
                                      ? (isRecipientMe
                                        ? (isSellerOffer ? 'Người bán đề xuất giá ưu đãi cho bạn. Bạn có muốn đồng ý mua?' : 'Người mua gửi đề xuất giá cho sản phẩm của bạn. Vui lòng phản hồi:')
                                        : 'Đề xuất giá đã gửi tới đối phương, đang chờ phản hồi...')
                                      : ''}
                          </p>

                          {expiryLabel && (
                            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 mb-1.5">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{expiryLabel}</span>
                            </div>
                          )}

                          {/* Recipient Action buttons */}
                          {isPending && !isListingClosed && isRecipientMe && offer.negotiationId && (
                            <div className="flex items-center justify-center gap-2 mt-2 pt-2 border-t border-amber-200/60">
                              <button
                                type="button"
                                onClick={() => handleRespondOffer(offer.negotiationId!, 'accepted', resolvedOfferSenderRole, offer.price)}
                                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1 cursor-pointer shadow-xs transition"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{lang === 'vi' ? 'Chấp nhận giá này' : 'Accept Offer'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRespondOffer(offer.negotiationId!, 'declined', resolvedOfferSenderRole, offer.price)}
                                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1 cursor-pointer shadow-xs transition"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>{lang === 'vi' ? 'Từ chối' : 'Decline'}</span>
                              </button>
                            </div>
                          )}

                          {/* Proposer Cancel button */}
                          {isPending && !isListingClosed && isProposerMe && offer.negotiationId && (
                            <div className="mt-2 pt-2 border-t border-amber-200/60 flex justify-center">
                              <button
                                type="button"
                                onClick={() => handleCancelOffer(offer.negotiationId!, resolvedOfferSenderRole, offer.price)}
                                className="px-3 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-lg text-[10px] font-bold cursor-pointer transition flex items-center gap-1"
                              >
                                <X className="w-3 h-3" />
                                <span>{lang === 'vi' ? 'Hủy đề xuất trả giá' : 'Cancel Offer'}</span>
                              </button>
                            </div>
                          )}

                          {/* Checkout button for Buyer after accepted */}
                          {canUseOffer && isBuyer && (
                            <div className="mt-2 pt-2 border-t border-emerald-200 flex justify-center">
                              <button
                                type="button"
                                onClick={() => handleBuyNow(offer.price, offer.negotiationId)}
                                className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-700 hover:opacity-95 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                              >
                                <ShoppingBag className="w-4 h-4" />
                                <span>{lang === 'vi' ? `Đặt mua ngay với giá ${formatVND(offer.price)}` : `Buy Now at ${formatVND(offer.price)}`}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  /* STANDARD TEXT MESSAGE */
                  <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-end gap-1.5 max-w-[80%]">
                      {!isMe && (
                        <UserAvatar
                          src={resolvedPartnerAvatar}
                          name={resolvedPartnerName}
                          className="w-7 h-7 rounded-lg border border-slate-200 shrink-0 mb-1"
                          role={isSeller ? 'buyer' : 'seller'}
                        />
                      )}
                      <div>
                        <div
                          className={`p-3 rounded-2xl text-xs font-medium shadow-2xs leading-relaxed break-words ${isMe
                            ? 'bg-gradient-to-r from-[#24263e] to-slate-800 text-white rounded-br-xs'
                            : 'bg-white border border-slate-200 text-[#24263e] rounded-bl-xs'
                            }`}
                        >
                          {(() => {
                            if (typeof msg.text === 'string' && (msg.text.includes('[HỦY ĐỀ XUẤT]') || msg.text.includes('[TỪ CHỐI ĐỀ XUẤT]')) && msg.text.includes('. Lý do:')) {
                              const match = msg.text.match(/^(.*?\. Lý do:\s*)(.+)$/);
                              if (match) {
                                const prefix = match[1];
                                const rawReason = match[2];
                                const cleanReason = formatOrderCancellationReason(rawReason, 'vi');
                                return `${prefix}${cleanReason}`;
                              }
                            }
                            return parsedSys.isSystem ? parsedSys.cleanText : msg.text;
                          })()}
                        </div>
                        <div className={`text-[10px] text-slate-400 mt-1 flex items-center gap-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <span>{msg.timestamp}</span>
                        </div>
                      </div>
                    </div>

                    {/* Messenger-style Read / Sent status under my latest sent message */}
                    {isMe && isMyLastSent && (
                      <div className="flex items-center gap-1 mt-0.5 mr-1 text-[10px] font-semibold text-slate-400 animate-fadeIn">
                        {isLastMsgSeen ? (
                          <span className="flex items-center gap-1 text-blue-600">
                            <CheckCheck className="w-3.5 h-3.5 text-blue-600" />
                            <span>{lang === 'vi' ? 'Đã xem' : 'Seen'}</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-slate-400">
                            <Check className="w-3.5 h-3.5 text-slate-400" />
                            <span>{lang === 'vi' ? 'Đã gửi' : 'Sent'}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* 4. QUICK OFFER DRAWER / POPUP */}
      {showOfferForm && canShowOfferButton && (
        <div className={`p-3.5 border-t flex flex-col gap-2.5 animate-fadeIn shrink-0 ${isSeller ? 'bg-blue-50/40 border-blue-100' : 'bg-orange-50/40 border-orange-100'
          }`}>
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700">
              {isSeller
                ? 'Nhập mức giá bạn muốn đề xuất bán (VNĐ):'
                : 'Nhập mức giá bạn muốn đề xuất mua (VNĐ):'}
            </label>
            <span className="text-xs font-bold text-slate-500">
              {lang === 'vi' ? 'Giá sản phẩm:' : 'Listed price:'}{' '}
              {listing.priceVnd > 0 ? (
                formatVND(listing.priceVnd)
              ) : (
                <span className="italic text-slate-400">{lang === 'vi' ? 'Đang tải...' : 'Loading...'}</span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                inputMode="numeric"
                value={offerInput > 0 ? formatVndInput(offerInput) : ''}
                onChange={(e) => {
                  handleVndInputChange(e, (num) => {
                    setOfferInput(num);
                    setOfferError(null);
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSendOffer();
                    return;
                  }
                  handleVndInputKeyDown(e, (num) => {
                    setOfferInput(num);
                    setOfferError(null);
                  });
                }}
                placeholder="VD: 1.500.000"
                className={`w-full px-3.5 py-2 pr-9 border rounded-xl text-xs font-bold text-[#24263e] bg-white focus:outline-none ${isSeller ? 'focus:border-blue-600' : 'focus:border-[#c34c36]'
                  }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 pointer-events-none select-none">
                đ
              </span>
            </div>

            <button
              type="button"
              onClick={handleSendOffer}
              disabled={negotiationLoading}
              className={`px-4 py-2 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5 ${isSeller ? 'bg-blue-600 hover:bg-blue-700' : 'bg-[#c34c36] hover:bg-[#a83d2a]'
                }`}
            >
              {negotiationLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSeller ? 'Gửi đề xuất bán' : 'Gửi yêu cầu trả giá'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOfferForm(false)}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {offerError && (
            <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{offerError}</span>
            </p>
          )}
        </div>
      )}

      {isBuyer && buyerTrustStatus && (showOfferForm || buyerTrustStatus.cooldownActive) && (
        <div className="px-3 py-2 border-t border-slate-200 bg-slate-50/70 shrink-0">
          <BuyerTrustStatusBanner status={buyerTrustStatus} compact />
        </div>
      )}

      {/* 5. BOTTOM TOOLBAR (INPUT & ACTIONS) */}
      <div className={`p-3 border-t flex items-center gap-2 shrink-0 ${isSeller ? 'bg-slate-50 border-slate-200' : 'bg-white border-slate-200'
        }`}>
        {/* Price negotiation button */}
        {canShowOfferButton && (
          <button
            type="button"
            onClick={() => {
              const step = getNegotiationStep(listing.priceVnd, maxRejectedPrice);
              if (!isSeller && maxRejectedPrice > 0 && offerInput <= maxRejectedPrice && listing.priceVnd > step) {
                setOfferInput(Math.min(listing.priceVnd - step, maxRejectedPrice + step));
              }
              setShowOfferForm(!showOfferForm);
              setShowInspectionProposalModal(false);
              setOfferError(null);
            }}
            className={`px-3 py-2 text-white rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer shadow-xs flex items-center gap-1 ${isSeller
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:opacity-95'
              : 'bg-gradient-to-r from-[#c34c36] to-[#e36a54] hover:opacity-95'
              }`}
          >
            <span><UiCoins size={16} aria-hidden="true" /></span>
            <span>
              {isSeller
                ? 'Đề xuất giá'
                : maxRejectedPrice > 0
                  ? 'Trả giá lại'
                  : 'Trả giá'}
            </span>
          </button>
        )}

        {/* Inspection Proposal Button (Only for Buyer when listing is active and no active proposal) */}
        {canShowInspectionProposalButton && (
          <button
            type="button"
            onClick={() => void openInspectionProposal()}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer shadow-xs flex items-center gap-1.5 ${tradeActionGuards.inspectionBlockedByPendingOffer
              ? 'bg-slate-200 text-slate-600 hover:bg-slate-300/80'
              : 'text-white bg-gradient-to-r from-blue-600 to-indigo-700 hover:opacity-95'
              }`}
            title={
              tradeActionGuards.inspectionBlockedByPendingOffer
                ? (lang === 'vi'
                  ? 'Đang có đề xuất trả giá chờ phản hồi — vui lòng chờ duyệt hoặc hủy đề xuất trả giá trước khi gửi kiểm định'
                  : 'You have a pending price offer — wait for approval or cancel it before requesting inspection')
                : 'Đề xuất kiểm định tại trung tâm & thương lượng chia phí'
            }
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'vi' ? 'Đề xuất kiểm định' : 'Inspection Proposal'}</span>
            <span className="sm:hidden">Kiểm định</span>
          </button>
        )}

        {/* Text Input */}
        <input
          type="text"
          value={inputMessage}
          disabled={remainingMuteSeconds > 0}
          onChange={(e) => setInputMessage(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
          placeholder={
            remainingMuteSeconds > 0
              ? 'Tài khoản đang tạm khóa gửi tin nhắn...'
              : isSeller
                ? 'Tư vấn cho người mua...'
                : 'Nhắn tin thương lượng (an toàn 100% qua Escrow)...'
          }
          className={`flex-1 px-3.5 py-2 border rounded-xl text-xs text-[#24263e] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${isSeller
            ? 'bg-white border-slate-200 focus:border-blue-500'
            : 'bg-[#faf8f5] border-gray-200 focus:border-[#c34c36]'
            }`}
        />

        {/* Send Button */}
        <button
          type="button"
          onClick={() => handleSendMessage()}
          disabled={isSending || remainingMuteSeconds > 0}
          className={`p-2.5 text-white rounded-xl cursor-pointer transition shadow-xs flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed ${isSeller ? 'bg-blue-600 hover:bg-blue-700' : 'bg-[#24263e] hover:bg-black'
            }`}
        >
          {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>

      {/* 6. INSPECTION PROPOSAL MODAL FOR BUYER */}
      {postStatus !== 'INACTIVE' && showInspectionProposalModal && <InspectionProposalModal
        key={inspectionPrefillData?.savedAt ?? listing.id}
        isOpen
        onClose={() => setShowInspectionProposalModal(false)}
        listing={listing}
        currentUser={currentUser}
        lang={lang}
        negotiationId={inspectionPrefillData ? inspectionPrefillData.negotiationId : latestAcceptedNegotiationId}
        agreedPrice={inspectionPrefillData ? inspectionPrefillData.agreedPrice : latestAcceptedOffer}
        initialData={inspectionPrefillData}
        onSubmitSuccess={handleProposalSubmitSuccess}
      />}

      {/* 7. CHAT SAFETY WARNING DIALOGS */}
      <ChatNewRoomWarningDialog
        isOpen={showNewRoomWarning}
        status={safetyStatus}
        onAcknowledge={handleAcknowledgeSafety}
      />
      <ChatBlockedWarningDialog
        blocked={blockedWarning}
        remainingMuteSeconds={remainingMuteSeconds}
        onClose={() => setBlockedWarning(null)}
      />
    </div>
  );
};
