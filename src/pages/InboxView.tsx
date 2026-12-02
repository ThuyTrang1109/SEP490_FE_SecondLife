import { useBrowserLocation, navigatePath } from '../app/router/browser';
import { resolveAppRoute, paths } from '../app/router/paths';
import { observeResourceChanges } from '../services/observeResourceChanges';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Listing, Language, UserRole, UserProfile, Negotiation, InspectionProposalPrefillData } from '../types';
import {
  MessageSquare,
  Clock,
  Loader2,
  Tag,
  X,
  CheckCircle2,
  XCircle,
  Search,
  ShieldCheck,
  Package
} from 'lucide-react';
import {
  chatService,
  ChatRoomDto,
  parseSystemMessage,
  getStoredUser,
  negotiationService
} from '../services';
import { formatVND } from '../utils/translations';
import { DedicatedChatRoom } from '../components/chat/DedicatedChatRoom';
import { buildChatProductListing, getChatPostStatusBadge } from '../utils/chatProduct';
import { isPostUnderInspectionOrReturning } from '../utils/orderUtils';
import { inspectionChatParams, isInspectionProposalForPost, resolveChatRoomPath } from '../utils/inspectionChatDraft';
import { UserAvatar } from '../components/common/UserAvatar';

interface InboxViewProps {
  listings: Listing[];
  currentRole: UserRole;
  lang: Language;
  currentUser?: UserProfile | null;
  initialListing?: Listing | null;
  initialInspectionDraft?: InspectionProposalPrefillData | null;
  initialRoomId?: string;
  initialPartnerName?: string;
  initialPartnerAvatar?: string;
  initialRoom?: ChatRoomDto;
  onBuyClick?: (listing: Listing, agreedPrice?: number, negotiationId?: string) => void;
  onOpenSellerReviews?: (sellerId: string, sellerName: string) => void;
  onOpenChat?: (
    listing: Listing,
    roomId?: string,
    partnerName?: string,
    partnerAvatar?: string,
    room?: ChatRoomDto
  ) => void;
}

export const InboxView: React.FC<InboxViewProps> = ({
  listings,
  currentRole,
  lang,
  currentUser,
  initialListing,
  initialInspectionDraft,
  initialRoomId,
  initialRoom,
  onBuyClick,
  onOpenSellerReviews,
}) => {
  const routeLocation = useBrowserLocation();
  const chatRoute = resolveAppRoute(routeLocation, currentUser?.role || currentRole);
  const requestedPostId = inspectionChatParams(routeLocation).get('postId');
  const selectedRoomId = chatRoute.params.conversationId || (requestedPostId ? null : initialRoomId) || null;
  const [activeTab, setActiveTab] = useState<'chats' | 'negotiations'>(() =>
    chatRoute.section === 'negotiations' ? 'negotiations' : 'chats'
  );
  const [rooms, setRooms] = useState<ChatRoomDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');

  // Negotiations state
  const isSellerPerspective = (chatRoute.role || currentRole) === 'seller';
  const [negotiationTab, setNegotiationTab] = useState<'seller' | 'buyer'>(() => {
    if (chatRoute.path.startsWith('/buyer/')) return 'buyer';
    if (chatRoute.path.startsWith('/seller/')) return 'seller';
    return isSellerPerspective ? 'seller' : 'buyer';
  });

  useEffect(() => {
    if (chatRoute.section === 'negotiations') {
      setActiveTab('negotiations');
    }
    if (chatRoute.path.startsWith('/buyer/')) {
      setNegotiationTab('buyer');
    } else if (chatRoute.path.startsWith('/seller/')) {
      setNegotiationTab('seller');
    } else {
      setNegotiationTab(isSellerPerspective ? 'seller' : 'buyer');
    }
  }, [chatRoute.section, chatRoute.path, isSellerPerspective]);
  const [sellerNegotiations, setSellerNegotiations] = useState<Negotiation[]>([]);
  const [buyerNegotiations, setBuyerNegotiations] = useState<Negotiation[]>([]);
  const [loadingNegotiations, setLoadingNegotiations] = useState<boolean>(false);
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // Splitter resizable pane state
  const splitContainerRef = useRef<HTMLDivElement>(null);
  // Keep external listing navigation from reopening a room after returning to the inbox.
  const openedListingRef = useRef<string | null>(null);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('inbox_splitter_width');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 260 && parsed <= 600) return parsed;
      }
    } catch { }
    return 360;
  });
  const [isDraggingSplitter, setIsDraggingSplitter] = useState<boolean>(false);
  const [isDesktop, setIsDesktop] = useState(typeof window !== 'undefined' ? window.innerWidth >= 768 : true);

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingSplitter(true);
  };

  useEffect(() => {
    if (!isDraggingSplitter) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
      const minW = 260;
      const maxW = Math.min(600, rect.width * 0.55);
      const clamped = Math.max(minW, Math.min(maxW, newWidth));
      setLeftWidth(clamped);
    };

    const handleMouseUp = () => {
      setIsDraggingSplitter(false);
      try {
        localStorage.setItem('inbox_splitter_width', leftWidth.toString());
      } catch { }
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplitter, leftWidth]);

  const handleResetSplitterWidth = () => {
    setLeftWidth(360);
    try {
      localStorage.setItem('inbox_splitter_width', '360');
    } catch { }
  };

  const activeUserId = currentUser?.id ? String(currentUser.id) : '';

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => setNoticeMessage(null), 4000);
  };

  const isNameOfMe = useCallback((name?: string) => {
    const activeUser = currentUser || getStoredUser();
    if (!name || !activeUser) return false;
    const n = name.trim().toLowerCase();
    const myName = (activeUser.fullName || activeUser.name || '').trim().toLowerCase();
    const myEmail = (activeUser.email || '').trim().toLowerCase();
    return (myName && n === myName) || (myEmail && n === myEmail);
  }, [currentUser]);

  // Helper to determine role and partner information per room based on IDs
  const getRoomPartnerInfo = useCallback(
    (room: ChatRoomDto) => {
      const activeUser = currentUser || getStoredUser();
      const currentUserId = activeUser?.id ? String(activeUser.id) : null;
      const isMeSeller = Boolean(currentUserId && room.sellerId && currentUserId === String(room.sellerId));
      const isMeBuyer = Boolean(currentUserId && room.buyerId && currentUserId === String(room.buyerId));

      let isRoomSeller = false;
      if (isMeSeller) {
        isRoomSeller = true;
      } else if (isMeBuyer) {
        isRoomSeller = false;
      } else {
        const foundListing = listings?.find((l) => l.id === room.postId);
        if (foundListing?.sellerId && currentUserId && String(foundListing.sellerId) === currentUserId) {
          isRoomSeller = true;
        }
      }

      let partnerName: string;
      let partnerAvatar: string;
      let roleLabel: string;

      if (isRoomSeller) {
        roleLabel = lang === 'vi' ? 'Người mua' : 'Buyer';
        partnerName =
          (!isNameOfMe(room.buyerName) && room.buyerName) ||
          (lang === 'vi' ? 'Khách hàng' : 'Customer');
        partnerAvatar = room.buyerAvatar || '';
      } else {
        roleLabel = lang === 'vi' ? 'Người bán' : 'Seller';
        partnerName =
          (!isNameOfMe(room.sellerName) && room.sellerName) ||
          (lang === 'vi' ? 'Người bán' : 'Seller');
        partnerAvatar = room.sellerAvatar || '';
      }

      return { isRoomSeller, partnerName, partnerAvatar, roleLabel };
    },
    [currentUser, listings, lang, isNameOfMe]
  );

  // Unread status checker for rooms
  const isRoomUnread = useCallback(
    (room: ChatRoomDto): boolean => {
      if (!activeUserId) return false;
      const readTime = Number(localStorage.getItem(`chat_room_last_read_${room.id}_${activeUserId}`) || 0);
      const touchTime = Number(localStorage.getItem(`chat_room_latest_touch_${room.id}`) || 0);
      const serverTime = room.updatedAt ? new Date(room.updatedAt).getTime() : 0;
      const latestActivity = Math.max(touchTime, serverTime);

      // If last message was sent by me, do not mark as unread for me
      const lastSenderId = localStorage.getItem(`chat_room_latest_sender_${room.id}`);
      if (lastSenderId && lastSenderId.toLowerCase() === activeUserId.toLowerCase()) {
        return false;
      }

      return latestActivity > readTime;
    },
    [activeUserId]
  );

  // Effective timestamp for sorting
  const getRoomEffectiveTimestamp = (room: ChatRoomDto): number => {
    const localTouch = localStorage.getItem(`chat_room_latest_touch_${room.id}`);
    const localTime = localTouch ? Number(localTouch) : 0;
    const serverTime = room.updatedAt ? new Date(room.updatedAt).getTime() : 0;
    return Math.max(localTime, serverTime);
  };

  // Fetch chat rooms
  const loadChatRooms = useCallback(async () => {
    try {
      const serverRooms = await chatService.getChatRooms();
      const uniqueRooms: ChatRoomDto[] = [];
      const seenIds = new Set<string>();

      for (const r of serverRooms) {
        if (!seenIds.has(r.id)) {
          seenIds.add(r.id);
          const mergedRoom = { ...r };
          const localMsg = localStorage.getItem(`chat_room_latest_msg_${r.id}`);
          const localTouch = localStorage.getItem(`chat_room_latest_touch_${r.id}`);
          if (localMsg && localTouch) {
            const touchTime = Number(localTouch);
            const serverTime = r.updatedAt ? new Date(r.updatedAt).getTime() : 0;
            const serverOffer = parseSystemMessage(r.lastMessage || '').offer;
            const localOffer = parseSystemMessage(localMsg).offer;
            const isSameOffer = serverOffer?.negotiationId && serverOffer.negotiationId === localOffer?.negotiationId;
            if (touchTime > serverTime && !isSameOffer) {
              mergedRoom.lastMessage = localMsg;
              mergedRoom.updatedAt = new Date(touchTime).toISOString();
            }
          }
          uniqueRooms.push(mergedRoom);
        }
      }

      uniqueRooms.sort((a, b) => getRoomEffectiveTimestamp(b) - getRoomEffectiveTimestamp(a));
      setRooms(uniqueRooms);
    } catch (err) {
      console.warn('Failed to load chat rooms:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch negotiations
  const loadNegotiations = useCallback(async () => {
    setLoadingNegotiations(true);
    try {
      const [sellerRes, buyerRes] = await Promise.allSettled([
        negotiationService.getSellerNegotiations(0, 50),
        negotiationService.getBuyerNegotiations(0, 50),
      ]);
      if (sellerRes.status === 'fulfilled') {
        setSellerNegotiations(sellerRes.value.content || []);
      }
      if (buyerRes.status === 'fulfilled') {
        setBuyerNegotiations(buyerRes.value.content || []);
      }
    } catch (err) {
      console.warn('Failed to load negotiations:', err);
    } finally {
      setLoadingNegotiations(false);
    }
  }, []);

  // Initial loading & background polling
  useEffect(() => {
    loadChatRooms();
    loadNegotiations();

    chatService.connectWebSocket();
    const unsubscribe = chatService.subscribeToMessages((msg) => {
      if (msg?.conversationId) {
        localStorage.setItem(`chat_room_latest_touch_${msg.conversationId}`, Date.now().toString());
        localStorage.setItem(`chat_room_latest_msg_${msg.conversationId}`, msg.messageContent);
        if (msg.senderId) {
          localStorage.setItem(`chat_room_latest_sender_${msg.conversationId}`, msg.senderId);
        }
      }
      loadChatRooms();
    });

    const stopResourceObserver = observeResourceChanges(['CHAT', 'NEGOTIATION'], () => {
      void loadChatRooms();
      void loadNegotiations();
    });

    const intervalId = setInterval(() => {
      loadChatRooms();
    }, 12000);

    return () => {
      unsubscribe();
      stopResourceObserver();
      clearInterval(intervalId);
    };
  }, [loadChatRooms, loadNegotiations]);

  // The post query represents an explicit request to open/create a conversation.
  // Once resolved, only the conversation URL controls selection, including Back/Forward.
  useEffect(() => {
    if (selectedRoomId || !requestedPostId) {
      openedListingRef.current = null;
      return;
    }
    if (loading || openedListingRef.current === routeLocation) return;
    openedListingRef.current = routeLocation;
    const isInspectionRequest = isInspectionProposalForPost(routeLocation, requestedPostId);
    const existing = rooms.find((room) => room.postId === requestedPostId &&
      (!isInspectionRequest || room.buyerId === activeUserId));
    const roomPath = (roomId: string) => resolveChatRoomPath(chatRoute.role || currentRole, roomId, routeLocation);
    if (existing) {
      navigatePath(roomPath(existing.id), { replace: true });
      return;
    }
    const requestedUrl = window.location.href;
    chatService.getOrCreateRoom(requestedPostId).then((room) => {
      if (!room?.id) return;
      setRooms((previous) => [room, ...previous.filter((item) => item.id !== room.id)]);
      if (window.location.href === requestedUrl) {
        navigatePath(roomPath(room.id), { replace: true });
      }
    }).catch((error) => {
      console.warn('Failed to get or create room for listing:', error);
    });
  }, [selectedRoomId, requestedPostId, rooms, loading, routeLocation, activeUserId, chatRoute.role, currentRole]);

  const handleSelectRoom = (room: ChatRoomDto) => {
    if (activeUserId) {
      try {
        const prevRead = localStorage.getItem(`chat_room_last_read_${room.id}_${activeUserId}`);
        if (prevRead) {
          sessionStorage.setItem(`chat_room_prev_read_${room.id}_${activeUserId}`, prevRead);
        }
      } catch { }
      localStorage.setItem(`chat_room_last_read_${room.id}_${activeUserId}`, Date.now().toString());
      window.dispatchEvent(new CustomEvent('chat_room_read_updated', { detail: { roomId: room.id, userId: activeUserId } }));
    }
    navigatePath(paths.chat(chatRoute.role || currentRole, room.id));
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const selectedRoom = useMemo(() => {
    if (!selectedRoomId) return null;
    const found = rooms.find((r) => r.id === selectedRoomId);
    if (found) return found;
    if (initialRoom && initialRoom.id === selectedRoomId) return initialRoom;
    return null;
  }, [selectedRoomId, rooms, initialRoom]);

  const selectedListing = useMemo((): Listing | null => {
    if (!selectedRoom) return initialListing || null;

    const matchedInitial = initialListing && initialListing.id === selectedRoom.postId && (initialListing.priceVnd || 0) > 0
      ? initialListing
      : undefined;
    const matchedFromListings = listings?.find((l) => l.id === selectedRoom.postId && (l.priceVnd || 0) > 0);
    const existing = matchedFromListings || matchedInitial;

    return buildChatProductListing(selectedRoom, existing) as unknown as Listing;
  }, [selectedRoom, listings, initialListing]);

  // Format preview message
  // Structured last-message preview (zero emojis, clean icons + typography)
  const getLastMessagePreview = (rawText?: string): {
    text: string;
    icon?: 'accepted' | 'rejected' | 'pending_offer' | 'expired' | 'cancelled' | 'inspection';
    tone: 'default' | 'emerald' | 'rose' | 'amber' | 'blue' | 'muted';
  } => {
    if (!rawText || !rawText.trim()) {
      return {
        text: lang === 'vi' ? 'Bắt đầu cuộc trò chuyện...' : 'Start conversation...',
        tone: 'muted',
      };
    }

    const parsed = parseSystemMessage(rawText);
    if (parsed.isSystem) {
      if (parsed.offer) {
        const off = parsed.offer;
        const isSellerOffer =
          off.senderRole === 'seller' ||
          Boolean(off.negotiationId?.startsWith('seller-offer-') || off.negotiationId?.startsWith('seller-sug-'));

        if (off.status === 'COMPLETED') {
          return {
            text: `${lang === 'vi' ? 'Đã hoàn tất giá' : 'Completed at'} ${formatVND(off.price)}`,
            icon: 'accepted',
            tone: 'emerald',
          };
        }
        if (off.status === 'EXPIRED') {
          return {
            text: lang === 'vi' ? 'Đề xuất giá đã hết hạn' : 'Offer expired',
            icon: 'expired',
            tone: 'muted',
          };
        }
        if (off.status === 'ACCEPTED') {
          return {
            text: `${lang === 'vi' ? 'Đã chốt giá' : 'Agreed price'}: ${formatVND(off.price)}`,
            icon: 'accepted',
            tone: 'emerald',
          };
        }
        if (off.status === 'REJECTED') {
          return {
            text: `${lang === 'vi' ? 'Từ chối giá' : 'Rejected'}: ${formatVND(off.price)}`,
            icon: 'rejected',
            tone: 'rose',
          };
        }
        if (off.status === 'CANCELLED') {
          return {
            text: lang === 'vi' ? 'Đề xuất giá đã bị hủy' : 'Offer cancelled',
            icon: 'cancelled',
            tone: 'muted',
          };
        }
        return {
          text: `${isSellerOffer ? (lang === 'vi' ? 'Người bán đề xuất' : 'Seller offered') : (lang === 'vi' ? 'Đề xuất giá' : 'New offer')}: ${formatVND(off.price)}`,
          icon: 'pending_offer',
          tone: 'amber',
        };
      }

      if (parsed.inspectionProposal) {
        const insp = parsed.inspectionProposal;
        const st = String(insp.orderStatus || insp.status || 'PENDING').toUpperCase();
        if (st === 'ACCEPTED') {
          return { text: lang === 'vi' ? 'Đã chấp nhận đề xuất kiểm định' : 'Inspection proposal accepted', icon: 'inspection', tone: 'emerald' };
        }
        if (st === 'REJECTED') {
          return { text: lang === 'vi' ? 'Đã từ chối đề xuất kiểm định' : 'Inspection proposal rejected', icon: 'rejected', tone: 'rose' };
        }
        if (st === 'CANCELLED') {
          return { text: lang === 'vi' ? 'Đề xuất kiểm định đã bị hủy' : 'Inspection proposal cancelled', icon: 'cancelled', tone: 'muted' };
        }
        if (st === 'WAITING_FEE_PAYMENT') {
          return { text: lang === 'vi' ? 'Đã thống nhất kiểm định · Chờ nộp phí' : 'Inspection agreed · Awaiting fee', icon: 'inspection', tone: 'blue' };
        }
        return { text: lang === 'vi' ? 'Đề xuất kiểm định sản phẩm' : 'Product inspection proposal', icon: 'inspection', tone: 'blue' };
      }

      return {
        text: parsed.cleanText || (lang === 'vi' ? 'Thông báo hệ thống' : 'System notice'),
        tone: 'muted',
      };
    }

    // Clean up legacy bracketed system text e.g. "[CHẤP NHẬN ĐỀ XUẤT]: ..."
    const trimmed = rawText.trim();
    const bracketMatch = trimmed.match(/^\[([A-ZÀ-Ỹ\s_]+)\]\s*:\s*(.+)$/i);
    if (bracketMatch) {
      const label = bracketMatch[1].trim().toUpperCase();
      const body = bracketMatch[2].trim();
      if (label.includes('CHẤP NHẬN')) {
        return { text: body || 'Đã chấp nhận đề xuất kiểm định', icon: 'inspection', tone: 'emerald' };
      }
      if (label.includes('TỪ CHỐI')) {
        return { text: body || 'Đã từ chối đề xuất kiểm định', icon: 'rejected', tone: 'rose' };
      }
      if (label.includes('ĐỀ XUẤT') || label.includes('KIỂM ĐỊNH')) {
        return { text: body || 'Đề xuất kiểm định sản phẩm', icon: 'inspection', tone: 'blue' };
      }
      return { text: body, tone: 'default' };
    }

    return { text: trimmed, tone: 'default' };
  };

  const getNegotiationStatusBadge = (status: string) => {
    const normalized = (status || '').toUpperCase();
    switch (normalized) {
      case 'ACCEPTED':
        return { label: lang === 'vi' ? 'Đã chốt giá' : 'Accepted', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      case 'COMPLETED':
        return { label: lang === 'vi' ? 'Đã hoàn tất' : 'Completed', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      case 'REJECTED':
        return { label: lang === 'vi' ? 'Đã từ chối' : 'Rejected', className: 'bg-rose-50 text-rose-700 border-rose-200' };
      case 'CANCELLED':
        return { label: lang === 'vi' ? 'Đã hủy' : 'Cancelled', className: 'bg-slate-100 text-slate-600 border-slate-200' };
      case 'EXPIRED':
        return { label: lang === 'vi' ? 'Đã hết hạn' : 'Expired', className: 'bg-slate-100 text-slate-500 border-slate-200' };
      default:
        return { label: lang === 'vi' ? 'Chờ phản hồi' : 'Pending', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    }
  };

  // Filtered rooms
  const unreadCount = useMemo(() => {
    return rooms.filter(isRoomUnread).length;
  }, [rooms, isRoomUnread]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      // 1. Filter by unread mode
      if (filterMode === 'unread' && !isRoomUnread(r)) {
        return false;
      }
      // 2. Filter by search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const { partnerName } = getRoomPartnerInfo(r);
        const matchTitle = (r.postTitle || '').toLowerCase().includes(q);
        const matchPartner = partnerName.toLowerCase().includes(q);
        const matchLastMsg = (r.lastMessage || '').toLowerCase().includes(q);
        return matchTitle || matchPartner || matchLastMsg;
      }
      return true;
    });
  }, [rooms, filterMode, searchQuery, isRoomUnread, getRoomPartnerInfo]);

  // Negotiation Actions
  const handleAcceptNegotiation = async (id: string) => {
    setActionInProgressId(id);
    try {
      const updated = await negotiationService.acceptNegotiation(id);
      setSellerNegotiations((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: updated?.status || 'ACCEPTED' } : item))
      );
      showNotice(lang === 'vi' ? 'Đã chấp nhận đề xuất trả giá thành công.' : 'Accepted negotiation successfully.');
    } catch {
      showNotice(lang === 'vi' ? 'Lỗi khi chấp nhận đề xuất.' : 'Error accepting negotiation.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleRejectNegotiation = async (id: string) => {
    setActionInProgressId(id);
    try {
      const updated = await negotiationService.rejectNegotiation(id);
      setSellerNegotiations((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: updated?.status || 'REJECTED' } : item))
      );
      showNotice(lang === 'vi' ? 'Đã từ chối đề xuất trả giá.' : 'Rejected negotiation.');
    } catch {
      showNotice(lang === 'vi' ? 'Lỗi khi từ chối đề xuất.' : 'Error rejecting negotiation.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleCancelNegotiation = async (id: string) => {
    setActionInProgressId(id);
    try {
      const updated = await negotiationService.cancelNegotiation(id);
      setBuyerNegotiations((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: updated?.status || 'CANCELLED' } : item))
      );
      showNotice(lang === 'vi' ? 'Đã hủy đề xuất thương lượng.' : 'Cancelled negotiation.');
    } catch {
      showNotice(lang === 'vi' ? 'Lỗi khi hủy đề xuất.' : 'Error cancelling negotiation.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleOpenNegotiationChat = async (neg: Negotiation) => {
    const matched = rooms.find((r) => {
      if (r.postId !== neg.postId) return false;
      if (negotiationTab === 'buyer' && activeUserId) {
        return !r.buyerId || String(r.buyerId) === activeUserId;
      }
      if (negotiationTab === 'seller' && neg.buyerId) {
        return String(r.buyerId) === String(neg.buyerId);
      }
      return true;
    }) || rooms.find((r) => r.postId === neg.postId);

    if (matched) {
      handleSelectRoom(matched);
      setActiveTab('chats');
      return;
    }

    setActionInProgressId(neg.id);
    try {
      const created = await chatService.getOrCreateRoom(neg.postId);
      if (created?.id) {
        setRooms((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        handleSelectRoom(created);
        setActiveTab('chats');
      } else {
        showNotice(lang === 'vi' ? 'Không thể mở phòng chat cho tin đăng này.' : 'Unable to open chat room for this listing.');
      }
    } catch (err: any) {
      showNotice(
        err?.response?.data?.message ||
        err?.message ||
        (lang === 'vi' ? 'Không thể mở phòng chat. Vui lòng thử lại.' : 'Unable to open chat room. Please try again.')
      );
    } finally {
      setActionInProgressId(null);
    }
  };

  return (
    <div className="w-full h-full min-h-0 flex-1 flex flex-col overflow-hidden">
      {noticeMessage && (
        <div className="mb-3 p-3.5 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-lg animate-fadeIn flex items-center justify-between">
          <span>{noticeMessage}</span>
          <button onClick={() => setNoticeMessage(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* DEDICATED FULL-PAGE MESSENGER CHAT CONTAINER WITH SPLITTER */}
      <div
        ref={splitContainerRef}
        className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex-1 h-full min-h-0 flex flex-col md:flex-row relative"
      >

        {/* LEFT COLUMN: CONVERSATION LIST (Hidden on mobile if a room is active) */}
        <div
          style={{ width: isDesktop ? `${leftWidth}px` : '100%' }}
          className={`w-full md:shrink-0 flex flex-col h-full min-h-0 bg-[#faf8f5] ${selectedRoom ? 'hidden md:flex' : 'flex'
            }`}
        >
          {/* Header of Conversation List */}
          <div className="px-4 pt-3.5 pb-3 border-b border-slate-200/80 bg-white shrink-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-[15px] font-bold text-[#24263e] flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#c34c36]/10 text-[#c34c36] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </span>
                <span className="truncate whitespace-nowrap">
                  {lang === 'vi' ? 'Tin nhắn' : 'Messages'}
                </span>
              </h2>

              {/* View Switcher: Chats vs Negotiations */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('chats')}
                  className={`px-2.5 py-1 rounded-md whitespace-nowrap transition cursor-pointer ${activeTab === 'chats'
                    ? 'bg-white text-[#24263e] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  {lang === 'vi' ? 'Hội thoại' : 'Chats'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('negotiations')}
                  className={`px-2.5 py-1 rounded-md whitespace-nowrap transition cursor-pointer ${activeTab === 'negotiations'
                    ? 'bg-white text-[#24263e] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  {lang === 'vi' ? 'Trả giá' : 'Offers'}
                </button>
              </div>
            </div>

            {activeTab === 'chats' && (
              <>
                {/* Search Box */}
                <div className="relative mb-2.5">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={lang === 'vi' ? 'Tìm theo tên, sản phẩm...' : 'Search conversations...'}
                    className="w-full h-9 pl-8.5 pr-8 bg-slate-50 border border-slate-200/90 rounded-xl text-[12.5px] text-[#24263e] placeholder:text-slate-400 focus:outline-none focus:border-[#c34c36] focus:bg-white transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Filter Tabs: All vs Unread */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterMode('all')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer ${filterMode === 'all'
                      ? 'bg-[#24263e] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                      }`}
                  >
                    {lang === 'vi' ? 'Tất cả' : 'All'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilterMode('unread')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer flex items-center gap-1.5 ${filterMode === 'unread'
                      ? 'bg-[#c34c36] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                      }`}
                  >
                    <span>{lang === 'vi' ? 'Chưa đọc' : 'Unread'}</span>
                    {unreadCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${filterMode === 'unread'
                        ? 'bg-white/20 text-white'
                        : 'bg-[#c34c36]/15 text-[#c34c36]'
                        }`}>
                        {unreadCount}
                      </span>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* ROOMS LIST */}
          {activeTab === 'chats' ? (
            <div className="flex-1 min-h-0 overflow-y-auto bg-white divide-y divide-slate-100/90">
              {loading ? (
                <div className="py-20 text-center flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 text-[#c34c36] animate-spin" />
                  <p className="text-xs font-medium text-slate-400">
                    {lang === 'vi' ? 'Đang tải hộp thư...' : 'Loading chats...'}
                  </p>
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="p-8 text-center text-slate-400 space-y-2">
                  <MessageSquare className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="text-xs font-semibold text-slate-600">
                    {filterMode === 'unread'
                      ? (lang === 'vi' ? 'Không có tin nhắn chưa đọc nào' : 'No unread messages')
                      : (lang === 'vi' ? 'Không tìm thấy cuộc trò chuyện nào' : 'No conversations found')}
                  </p>
                </div>
              ) : (
                filteredRooms.map((room) => {
                  const { partnerName, partnerAvatar, roleLabel, isRoomSeller } = getRoomPartnerInfo(room);
                  const isSelected = selectedRoomId === room.id;
                  const unread = isRoomUnread(room);
                  const timeStr = room.updatedAt
                    ? new Date(room.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const preview = getLastMessagePreview(room.lastMessage);
                  const isReturning =
                    isPostUnderInspectionOrReturning({ postId: room.postId, postTitle: room.postTitle }) ||
                    isPostUnderInspectionOrReturning(room.postId);
                  const statusBadge = isReturning
                    ? { label: lang === 'vi' ? 'Đang hoàn hàng' : 'Returning', className: 'bg-amber-50 text-amber-700 border-amber-200/80' }
                    : room.postStatus
                      ? getChatPostStatusBadge(room.postStatus, lang)
                      : null;

                  const previewToneClass =
                    preview.tone === 'emerald'
                      ? 'text-emerald-700'
                      : preview.tone === 'rose'
                        ? 'text-rose-600'
                        : preview.tone === 'amber'
                          ? 'text-amber-700'
                          : preview.tone === 'blue'
                            ? 'text-blue-700'
                            : unread
                              ? 'text-slate-800'
                              : 'text-slate-500';

                  return (
                    <div
                      key={room.id}
                      onClick={() => handleSelectRoom(room)}
                      className={`px-3.5 py-3 transition cursor-pointer flex items-center gap-3 relative ${isSelected
                        ? 'bg-[#c34c36]/[0.05] md:border-l-[3px] md:border-l-[#c34c36]'
                        : unread
                          ? 'bg-slate-50/80 hover:bg-slate-100/70'
                          : 'hover:bg-slate-50/90'
                        }`}
                    >
                      {/* Clean Circular Partner Avatar with optional mini product thumb */}
                      <div className="relative shrink-0">
                        <UserAvatar
                          src={partnerAvatar}
                          name={partnerName}
                          className="w-11 h-11 rounded-full border border-slate-200/80"
                          role={isRoomSeller ? 'buyer' : 'seller'}
                        />
                        {room.postImageUrl && (
                          <img
                            src={room.postImageUrl}
                            alt=""
                            className="w-5 h-5 rounded-md object-cover border border-white shadow-xs absolute -right-0.5 -bottom-0.5 bg-slate-100"
                          />
                        )}
                      </div>

                      {/* Clean 3-Line Content Hierarchy */}
                      <div className="flex-1 min-w-0 space-y-0.5">
                        {/* Line 1: Partner Name + Subtle Role + Timestamp */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`text-[13px] truncate ${unread ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>
                              {partnerName}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              · {roleLabel}
                            </span>
                          </div>
                          {timeStr && (
                            <span className={`text-[11px] shrink-0 tabular-nums ${unread ? 'text-[#c34c36] font-semibold' : 'text-slate-400'}`}>
                              {timeStr}
                            </span>
                          )}
                        </div>

                        {/* Line 2: Product Title + Single Inline Status Pill */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] text-slate-500 truncate flex items-center gap-1 min-w-0" title={room.postTitle || undefined}>
                            <Package className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{room.postTitle || (lang === 'vi' ? 'Sản phẩm' : 'Listing')}</span>
                          </span>
                          {statusBadge && (
                            <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap leading-none ${statusBadge.className}`}>
                              {statusBadge.label}
                            </span>
                          )}
                        </div>

                        {/* Line 3: Clean Icon + Last Message Preview + Unread Dot */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className={`flex items-center gap-1.5 min-w-0 text-[12px] ${previewToneClass} ${unread ? 'font-semibold' : 'font-normal'}`}>
                            {preview.icon === 'accepted' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
                            {preview.icon === 'rejected' && <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />}
                            {preview.icon === 'pending_offer' && <Tag className="w-3.5 h-3.5 shrink-0 text-amber-600" />}
                            {preview.icon === 'expired' && <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
                            {preview.icon === 'cancelled' && <XCircle className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
                            {preview.icon === 'inspection' && (
                              <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${preview.tone === 'emerald' ? 'text-emerald-600' : 'text-blue-600'}`} />
                            )}
                            <span className="truncate">{preview.text}</span>
                          </div>
                          {unread && (
                            <span className="w-2 h-2 rounded-full bg-[#c34c36] shrink-0" title="Tin nhắn chưa đọc" />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* NEGOTIATIONS LIST SUB-VIEW */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNegotiationTab('seller')}
                  className={`flex-1 py-1.5 text-[11.5px] font-semibold rounded-lg transition cursor-pointer whitespace-nowrap ${negotiationTab === 'seller' ? 'bg-white text-[#24263e] shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  Khách trả giá ({sellerNegotiations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNegotiationTab('buyer')}
                  className={`flex-1 py-1.5 text-[11.5px] font-semibold rounded-lg transition cursor-pointer whitespace-nowrap ${negotiationTab === 'buyer' ? 'bg-white text-[#24263e] shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  Tôi trả giá ({buyerNegotiations.length})
                </button>
              </div>

              {(negotiationTab === 'seller' ? sellerNegotiations : buyerNegotiations).map((neg) => {
                const foundListing = listings?.find((l) => l.id === neg.postId);
                const isActionLoading = actionInProgressId === neg.id;
                const stBadge = getNegotiationStatusBadge(neg.status);

                return (
                  <div key={neg.id} className="p-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-[#24263e] truncate">
                        {foundListing?.title || neg.postTitle || 'Sản phẩm'}
                      </span>
                      <span className="text-[12.5px] font-bold text-[#c34c36] shrink-0">
                        {formatVND(neg.offeredPrice)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${stBadge.className}`}>
                        {stBadge.label}
                      </span>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => void handleOpenNegotiationChat(neg)}
                        className="text-[#c34c36] font-semibold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'vi' ? 'Vào chat' : 'Open chat'}
                      </button>
                    </div>

                    {/* Quick actions for PENDING */}
                    {neg.status === 'PENDING' && negotiationTab === 'seller' && (
                      <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleAcceptNegotiation(neg.id)}
                          disabled={isActionLoading}
                          className="flex-1 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
                        >
                          Chấp nhận
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectNegotiation(neg.id)}
                          disabled={isActionLoading}
                          className="flex-1 py-1 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-lg text-xs font-bold"
                        >
                          Từ chối
                        </button>
                      </div>
                    )}

                    {neg.status === 'PENDING' && negotiationTab === 'buyer' && (
                      <div className="pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleCancelNegotiation(neg.id)}
                          disabled={isActionLoading}
                          className="w-full py-1 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-bold"
                        >
                          Hủy yêu cầu
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RESIZABLE SPLITTER BAR (DESKTOP) */}
        <div
          onMouseDown={handleSplitterMouseDown}
          onDoubleClick={handleResetSplitterWidth}
          className={`hidden md:flex w-2 shrink-0 cursor-col-resize select-none relative z-10 items-center justify-center transition-colors group ${isDraggingSplitter ? 'bg-[#c34c36]' : 'bg-slate-200 hover:bg-[#c34c36]/70'
            }`}
          title={lang === 'vi' ? 'Kéo để đổi độ rộng (Nhấp đúp để đặt lại)' : 'Drag to resize (Double-click to reset)'}
        >
          {/* Subtle grab handle indicator */}
          <div className="flex flex-col gap-1 items-center justify-center py-2 pointer-events-none">
            <div className={`w-0.5 h-1.5 rounded-full ${isDraggingSplitter ? 'bg-white' : 'bg-slate-400 group-hover:bg-white'}`} />
            <div className={`w-0.5 h-1.5 rounded-full ${isDraggingSplitter ? 'bg-white' : 'bg-slate-400 group-hover:bg-white'}`} />
            <div className={`w-0.5 h-1.5 rounded-full ${isDraggingSplitter ? 'bg-white' : 'bg-slate-400 group-hover:bg-white'}`} />
            <div className={`w-0.5 h-1.5 rounded-full ${isDraggingSplitter ? 'bg-white' : 'bg-slate-400 group-hover:bg-white'}`} />
          </div>
        </div>

        {/* RIGHT COLUMN: DEDICATED CHAT ROOM & ORDER BANNER */}
        <div className={`flex-1 flex flex-col h-full min-h-0 min-w-0 bg-white overflow-hidden ${!selectedRoom ? 'hidden md:flex' : 'flex'
          }`}>
          {selectedRoom && selectedListing ? (
            <DedicatedChatRoom
              key={selectedRoom.id}
              room={selectedRoom}
              listing={selectedListing}
              initialInspectionDraft={initialInspectionDraft}
              currentUser={currentUser}
              currentRole={currentRole}
              lang={lang}
              onBack={() => navigatePath(paths.chat(chatRoute.role || currentRole))}
              onBuyClick={onBuyClick}
              onOpenSellerReviews={onOpenSellerReviews}
              onRoomActivity={loadChatRooms}
            />
          ) : (
            /* EMPTY PLACEHOLDER WHEN NO CONVERSATION IS SELECTED */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-[#fbfbfa]">
              <div className="w-16 h-16 rounded-3xl bg-white border border-slate-200 flex items-center justify-center shadow-xs text-slate-300 mb-3">
                <MessageSquare className="w-8 h-8 text-[#c34c36]" />
              </div>
              <h3 className="text-base font-bold text-[#24263e] mb-1">
                {lang === 'vi' ? 'Chọn một cuộc trò chuyện để bắt đầu' : 'Select a conversation to start chatting'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm">
                {lang === 'vi'
                  ? 'Trang chat riêng hỗ trợ trao đổi tin nhắn trực tiếp, đàm phán giá và bảo lãnh giao dịch an toàn 100% qua Quỹ tín thác Escrow của Trung tâm kiểm định SecondLife.'
                  : 'Direct private chat supporting negotiations, inspection proposals and 100% Escrow safe transactions.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
