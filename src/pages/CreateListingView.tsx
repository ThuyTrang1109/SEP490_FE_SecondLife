import React, { useState, useEffect, useMemo, useRef } from 'react';
import { isPostRequiringInspection } from '../utils/listingInspection';
import {
  Sparkles,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Info,
  RefreshCw,
  Loader2,
  Plus,
  Bot,
  X,
  Send,
  History,
  Coins,
  Check,
  ExternalLink,
  Tag,
  DollarSign,
  PenLine,
  FileEdit,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MessageSquare,
  Truck,
  MapPin,
  Eye,
  Trash2,
  RotateCcw,
  Lock,
  Wrench,
  Calendar,
  Search
} from 'lucide-react';
import {
  ItemCategory,
  ConditionGrade,
  Listing,
  Language,
  CategoryBackend,
  ItemBackend,
  UserProfile,
  UserCredit
} from '../types';
import { translations, formatVND, formatConditionGrade } from '../utils/translations';
import { formatLalamoveVehicle } from '../utils/lalamoveVehicle';
import { numberToVietnameseWords, formatVndInput, cleanVndInput, handleVndInputChange, handleVndInputKeyDown } from '../utils/numberToWords';
import {
  mediaService,
  postService,
  inspectorService,
  categoryService,
  itemService,
  aiChatService,
  sellerCreditService,
  CreditBalanceResponseDto,
  ListingDraftResponse,
  AiPriceEstimationResponse,
  PostSubmitResponse,
  ApiError,
  shippingService,
  VehicleCatalog,
  VehicleLimit,
  Parcel,
  getVehicleCatalog,
  toBaseInteger,
  fromBaseInteger,
  validParcel,
  fitsVehicle,
  suggestVehicle
} from '../services';
import { parseQuestionItem, splitCompoundQuestion, getStandardProductQuestions } from '../utils/questionParser';
import { extractWardAndCity, cleanFullAddress } from '../utils/addressUtils';
import { savePostMetadata, extractSellerOriginalPrice } from '../utils/catalogCache';
import { translateSystemNotification } from '../utils/systemNotificationTranslator';
import { getListingPhotoUploadIssues, type ListingPhotoUploadIssue } from '../utils/listingPhotoUploadErrors';
import { MarkdownDescriptionEditor, MarkdownContent } from '../components/common/MarkdownDescription';
import { PreListingInspectionWorkflow } from '../components/listing/PreListingInspectionWorkflow';



/**
 * Loại bỏ các câu hỏi mẫu / gợi ý khảo sát do BE sinh ra nếu bị lọt vào ô mô tả sản phẩm.
 * Ví dụ:
 * **Tình trạng hoạt động** (Ví dụ: Hoạt động tốt, Cần vệ sinh/sửa chữa nhẹ, Hỏng một phần)
 * **Loại máy hút mùi** (Ví dụ: Âm tủ, Kính cong, Đảo độc lập, Treo tường cổ điển)
 * ...
 */
export const cleanDescriptionFromQuestionTemplate = (desc: string): string => {
  if (!desc || typeof desc !== 'string') return '';
  const lines = desc.split('\n');
  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    // 0. Lọc bỏ thông tin giá sản phẩm lúc mua/giá mua mới/giá gốc và tag ẩn không hiển thị vào mô tả bài viết
    if (/<!--(?:sl_orig_price|ORIGINAL_PRICE):\d+-->/i.test(trimmed)) {
      return false;
    }
    if (/^[-*•\d\.\)]*\s*(Giá\s*lúc\s*mua\s*mới|Giá\s*lúc\s*mua|Giá\s*mua\s*mới|Giá\s*mua\s*gốc|Giá\s*gốc|Giá\s*mua)\s*:/i.test(trimmed)) {
      return false;
    }
    // 1. Dạng chuẩn của template câu hỏi BE: **Tiêu đề** (Ví dụ: ...)
    if (/^[-*•\d\.\)]*\s*\*\*.*?\*\*\s*\([Vv]í\s*dụ\s*:?.*?\)/i.test(trimmed)) {
      return false;
    }
    // 2. Dạng khớp các trường khảo sát cụ thể mà BE sinh ra
    if (
      /^[-*•\d\.\)]*\s*(\*\*)?(Tình trạng hoạt động|Loại máy hút mùi|Loại máy|Thời gian đã qua sử dụng|Độ sạch sẽ và ngoại hình|Độ sạch sẽ|Các phụ kiện đi kèm|Phụ kiện đi kèm).*?(\(Ví\s*dụ|\(Gợi ý|\))/i.test(trimmed)
    ) {
      return false;
    }
    // 3. Dòng chỉ chứa gợi ý (Ví dụ: ...)
    if (/^\s*\([Vv]í\s*dụ\s*:.*?(\)|$)/i.test(trimmed)) {
      return false;
    }
    return true;
  });

  return filtered.join('\n').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\uFE0F\u200D\u20E3]/gu, '').replace(/(^|\s)\*\*[ \t]+/gm, '$1**').replace(/^([ \t]*[-*+•]\s+)[ \t]+/gm, '$1').replace(/^[ \t]+(?![-*+•\d])/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
};

/**
 * Loại bỏ các dòng/từ kết thúc dở dang, cụt lửng do AI bị cạn token hoặc ngắt kết nối giữa chừng (ví dụ dòng cuối chỉ có "Thông", "Đặc điểm:", "•", v.v.).
 */
export const trimDanglingAiSentences = (desc: string): string => {
  if (!desc || typeof desc !== 'string') return '';
  let lines = desc.trim().split('\n');

  while (lines.length > 0) {
    const lastLine = lines[lines.length - 1].trim();
    if (!lastLine) {
      lines.pop();
      continue;
    }
    // Dòng cộc lốc chỉ có 1-2 từ không có dấu câu kết thúc (như "Thông", "Đặc điểm", "Lưu ý")
    const isDanglingWord =
      /^(thông|thông tin|thông số|đặc điểm|tính năng|chi tiết|lưu ý|cam kết|phụ kiện|hiện trạng|tình trạng|yêu cầu)[:\s-]*$/i.test(lastLine) ||
      (lastLine.split(/\s+/).length <= 2 && !/[.!?:;]$/.test(lastLine) && lastLine.length < 25);

    // Dòng kết thúc bằng dấu hai chấm dở dang hoặc dấu bullet point không có nội dung
    const isDanglingSymbol = /[:\-–—*•]\s*$/.test(lastLine);

    if (isDanglingWord || isDanglingSymbol) {
      lines.pop();
    } else {
      break;
    }
  }

  return lines.join('\n').trim();
};

export const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch { }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};


interface CreateListingViewProps {
  onListingCreated: (newListing: Listing) => void;
  lang: Language;
  onCancel: () => void;
  currentUser?: UserProfile | null;
  initialDraft?: Listing;
  onDeleteDraft?: (draftId: string) => void;
  onOpenTopUp?: (defaultTab?: 'wallet' | 'packages') => void;
  userCredits?: UserCredit;
}

export const CreateListingView: React.FC<CreateListingViewProps> = ({
  onListingCreated,
  lang,
  onCancel,
  currentUser,
  initialDraft,
  onDeleteDraft,
  onOpenTopUp,
  userCredits
}) => {
  const t = translations[lang];

  // 5 Linear Steps matching Main Flow 1 Guide
  // Step 1: Chọn Category, Item & Tải 3-6 ảnh
  // Step 2: Mô tả AI & Chỉnh sửa / Chat
  // Step 3: Lưu Draft & Xác nhận mô tả
  // Step 4: Định giá AI (1 credit VALUATION) & Chọn giá bán
  // Step 5: Xem lại & Gửi đăng
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [isStep2ShippingExpanded, setIsStep2ShippingExpanded] = useState(false);

  // Toast State
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    const translated = translateSystemNotification(msg);
    setToastMsg(translated);
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Credit Balance State
  const [credits, setCredits] = useState<CreditBalanceResponseDto | null>(null);
  const [isLoadingCredits, setIsLoadingCredits] = useState(false);

  // Category & Item from Backend
  const [backendCategories, setBackendCategories] = useState<CategoryBackend[]>([]);
  const [backendItems, setBackendItems] = useState<ItemBackend[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [isLoadingItems, setIsLoadingItems] = useState(false);

  // Toàn bộ danh mục sản phẩm phục vụ tìm kiếm nhanh (Tự động điền Danh mục & Sản phẩm)
  const [allItems, setAllItems] = useState<ItemBackend[]>([]);
  const [isLoadingAllItems, setIsLoadingAllItems] = useState<boolean>(false);
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [isProductSearchOpen, setIsProductSearchOpen] = useState<boolean>(false);

  // Basic Form State
  const [title, setTitle] = useState('');
  const [isSuggestingTitle, setIsSuggestingTitle] = useState(false);
  const [pickupCoords, setPickupCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [pickupAddressDisplay, setPickupAddressDisplay] = useState<string>('');
  const [isLoadingPickup, setIsLoadingPickup] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    const resolveSellerLocation = async () => {
      setPickupAddressDisplay('');
      setPickupCoords(null);
      try {
        setIsLoadingPickup(true);
        const [pickupRes, obRes] = await Promise.allSettled([
          shippingService.getPickupAddress(),
          shippingService.getSellerOnboarding(),
        ]);
        if (!isMounted) return;

        let pa: any = null;
        if (pickupRes.status === 'fulfilled' && pickupRes.value) {
          pa = pickupRes.value;
        } else if (obRes.status === 'fulfilled' && obRes.value?.pickupAddress) {
          pa = obRes.value.pickupAddress;
        }

        if (pa?.address) {
          setPickupAddressDisplay(pa.address);
          const lat = typeof pa.latitude === 'number' ? pa.latitude : Number(pa.latitude);
          const lng = typeof pa.longitude === 'number' ? pa.longitude : Number(pa.longitude);
          if (
            pa.latitude != null &&
            pa.longitude != null &&
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            lat >= -90 &&
            lat <= 90 &&
            lng >= -180 &&
            lng <= 180
          ) {
            setPickupCoords({ latitude: lat, longitude: lng });
          } else {
            setPickupCoords(null);
          }
        } else {
          setPickupCoords(null);
        }
      } catch (e) {
        if (isMounted) setPickupCoords(null);
      } finally {
        if (isMounted) setIsLoadingPickup(false);
      }
    };

    resolveSellerLocation();
    return () => {
      isMounted = false;
    };
  }, [currentUser?.id, currentUser?.pickupAddress]);

  type CatalogState =
    | { status: 'idle' }
    | { status: 'loading'; key: string }
    | { status: 'ready'; key: string; data: VehicleCatalog }
    | { status: 'error'; key: string; message: string; httpStatus?: number };

  const [catalogState, setCatalogState] = useState<CatalogState>({ status: 'idle' });
  const [refreshVersion, setRefreshVersion] = useState<number>(0);
  const [isVehicleInfoOpen, setIsVehicleInfoOpen] = useState<boolean>(false);

  const pickupKey = pickupCoords != null
    ? `${pickupCoords.latitude}/${pickupCoords.longitude}`
    : null;

  useEffect(() => {
    if (!pickupCoords || !pickupKey) {
      setCatalogState({ status: 'idle' });
      return;
    }

    const controller = new AbortController();
    let active = true;
    setCatalogState({ status: 'loading', key: pickupKey });

    getVehicleCatalog(
      { latitude: pickupCoords.latitude, longitude: pickupCoords.longitude },
      controller.signal
    )
      .then((data) => {
        if (active) {
          setCatalogState({ status: 'ready', key: pickupKey, data });
        }
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        const msg = error instanceof Error ? error.message : 'Chưa tải được danh mục xe';
        const httpStatus = (error as any)?.status;
        setCatalogState({
          status: 'error',
          key: pickupKey,
          message: msg,
          httpStatus,
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [pickupKey, refreshVersion]);
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const maxAllowedPurchaseYear = currentYear;

  // Ngày hôm nay (YYYY-MM-DD)
  const todayStr = useMemo(() => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  // Ngày tối đa cho phép chọn: hôm qua (YYYY-MM-DD) - Tuyệt đối không cho chọn hôm nay hoặc tương lai
  const maxAllowedPurchaseDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const formatDateDisplayVN = (isoDate: string): string => {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  };

  const parseDateStringToIso = (text: string): string | null => {
    if (!text) return null;
    const s = text.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (m) {
      const dd = m[1].padStart(2, '0');
      const mm = m[2].padStart(2, '0');
      const yyyy = m[3];
      return `${yyyy}-${mm}-${dd}`;
    }
    return null;
  };

  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');

  // Ngày mua sản phẩm (mặc định: ngày hôm qua - ngày gần nhất trong quá khứ)
  const [purchaseDate, setPurchaseDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });

  // Text hiển thị / cho phép tự nhập ngày dd/mm/yyyy
  const [purchaseDateInputText, setPurchaseDateInputText] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  });

  const [purchaseYear, setPurchaseYear] = useState<number>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.getFullYear();
  });

  const dateInputRef = useRef<HTMLInputElement>(null);

  const handleDatePick = (isoVal: string) => {
    setPurchaseDate(isoVal);
    setPurchaseDateInputText(formatDateDisplayVN(isoVal));
    const [y] = isoVal.split('-').map(Number);
    if (Number.isFinite(y) && y >= 1990) {
      setPurchaseYear(y);
    }
  };

  const handleDateTextChange = (text: string) => {
    setPurchaseDateInputText(text);
    const iso = parseDateStringToIso(text);
    if (iso) {
      setPurchaseDate(iso);
      const [y] = iso.split('-').map(Number);
      if (Number.isFinite(y) && y >= 1990) {
        setPurchaseYear(y);
      }
    } else {
      if (!text.trim()) {
        setPurchaseDate('');
      }
    }
  };

  const quickDateShortcuts = useMemo(() => [
    { label: 'Hôm qua', daysAgo: 1 },
    { label: '1 tháng trước', monthsAgo: 1 },
    { label: '3 tháng trước', monthsAgo: 3 },
    { label: '6 tháng trước', monthsAgo: 6 },
    { label: '1 năm trước', yearsAgo: 1 },
    { label: '2 năm trước', yearsAgo: 2 },
    { label: '3 năm trước', yearsAgo: 3 },
    { label: 'Đầu năm nay', startOfYear: true },
  ], []);

  const applyQuickDate = (item: { label: string; daysAgo?: number; monthsAgo?: number; yearsAgo?: number; startOfYear?: boolean }) => {
    const d = new Date();
    if (item.daysAgo) {
      d.setDate(d.getDate() - item.daysAgo);
    } else if (item.monthsAgo) {
      d.setMonth(d.getMonth() - item.monthsAgo);
    } else if (item.yearsAgo) {
      d.setFullYear(d.getFullYear() - item.yearsAgo);
    } else if (item.startOfYear) {
      d.setMonth(0, 1);
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (d >= today) {
      d.setDate(today.getDate() - 1);
    }
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    handleDatePick(iso);
  };

  const [purchaseTimeNote, setPurchaseTimeNote] = useState<string>('');
  const [originalPriceVnd, setOriginalPriceVnd] = useState<number | ''>('');
  const [itemCondition, setItemCondition] = useState<string>('USED_GOOD');
  const [description, setDescription] = useState('');
  const [finalPriceVnd, setFinalPriceVnd] = useState<number>(0);
  const [isManualPricingInStep3, setIsManualPricingInStep3] = useState<boolean>(false);

  // Images state: Raw files for FormData & previews
  const [photoFiles, setPhotoFiles] = useState(() => new Map<string, File>());
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [photoUploadIssues, setPhotoUploadIssues] = useState<ListingPhotoUploadIssue[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  // Trạng thái theo dõi khi người dùng bấm Tiếp tục ở các bước để kích hoạt hiển thị lỗi inline
  const [hasSubmittedStep1, setHasSubmittedStep1] = useState(false);
  const [hasSubmittedStep2, setHasSubmittedStep2] = useState(false);
  const [hasSubmittedStep3, setHasSubmittedStep3] = useState(false);

  // Validation lỗi tại chỗ (Inline Validation) - Giới hạn thời gian mua: chỉ được chọn ngày trong quá khứ (< hôm nay)
  const purchaseDateError = useMemo(() => {
    if (!purchaseDate || !purchaseDate.trim()) {
      return 'Vui lòng chọn hoặc nhập ngày mua sản phẩm.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      return 'Định dạng ngày mua không hợp lệ. Vui lòng chọn từ lịch hoặc nhập theo định dạng dd/mm/yyyy.';
    }
    const [y, m, d] = purchaseDate.split('-').map(Number);
    const parsedDate = new Date(y, m - 1, d);
    if (
      isNaN(parsedDate.getTime()) ||
      parsedDate.getFullYear() !== y ||
      parsedDate.getMonth() !== m - 1 ||
      parsedDate.getDate() !== d
    ) {
      return 'Ngày mua không tồn tại trên lịch.';
    }
    if (purchaseDate >= todayStr) {
      return 'Thời gian mua phải là ngày trong quá khứ (không được chọn hôm nay hoặc ngày tương lai). Bạn có thể chọn ngày đã qua trong năm nay hoặc các năm trước.';
    }
    if (purchaseDate < '1990-01-01') {
      return 'Thời gian mua không hợp lý (tối thiểu từ năm 1990).';
    }
    return null;
  }, [purchaseDate, todayStr]);

  const purchaseYearError = purchaseDateError;

  const brandError = useMemo(() => {
    if (!brand || !brand.trim()) return 'Vui lòng nhập hoặc chọn thương hiệu sản phẩm.';
    return null;
  }, [brand]);

  const categoryError = useMemo(() => {
    if (!selectedCategoryId) return 'Vui lòng chọn danh mục sản phẩm.';
    return null;
  }, [selectedCategoryId]);

  const itemError = useMemo(() => {
    const itemsForCat = backendItems.filter(i => i.categoryId === selectedCategoryId);
    if (itemsForCat.length > 0 && !selectedItemId) {
      return 'Vui lòng chọn loại thiết bị.';
    }
    return null;
  }, [selectedCategoryId, selectedItemId, backendItems]);

  const photoError = useMemo(() => {
    if (photoPreviews.length < 3) {
      return lang === 'vi'
        ? 'Vui lòng tải lên tối thiểu 3 ảnh sản phẩm thực tế (tối đa 6 ảnh).'
        : 'Please upload at least 3 product photos (maximum 6 photos).';
    }
    return null;
  }, [photoPreviews.length, lang]);

  const originalPriceError = useMemo(() => {
    if (originalPriceVnd === '' || originalPriceVnd === null || originalPriceVnd === undefined) {
      if (initialDraft) {
        return lang === 'vi' ? 'Vui lòng nhập giá bán sản phẩm.' : 'Please enter selling price.';
      }
      return null;
    }
    const num = Number(originalPriceVnd);
    if (isNaN(num) || !isFinite(num)) {
      return lang === 'vi' ? 'Giá sản phẩm không hợp lệ.' : 'Invalid price.';
    }
    if (num <= 0) {
      return lang === 'vi' ? 'Giá sản phẩm phải lớn hơn 0đ.' : 'Price must be greater than 0đ.';
    }
    if (num < 1000) {
      return lang === 'vi' ? 'Giá sản phẩm tối thiểu là 1.000đ.' : 'Minimum price is 1,000 VND.';
    }
    if (num > 1000000000) {
      return lang === 'vi' ? 'Giá sản phẩm không được vượt quá 1.000.000.000đ (1 tỷ VNĐ).' : 'Price cannot exceed 1,000,000,000 VND.';
    }
    return null;
  }, [originalPriceVnd, initialDraft, lang]);

  // Gợi ý thương hiệu đồ gia dụng thông minh theo Danh mục và Loại sản phẩm
  const brandSuggestionsData = useMemo(() => {
    const selectedCat = backendCategories.find(c => c.id === selectedCategoryId);
    const selectedItm = backendItems.find(i => i.id === selectedItemId);
    const itmName = (selectedItm?.name || '').toLowerCase();
    const catName = (selectedCat?.name || '').toLowerCase();

    // 1. Bàn ăn, Ghế ăn, Bàn ghế nội thất gia đình (Ưu tiên số 1: Bàn ăn thuộc Phòng ăn cũng là Bàn ghế, không được nhận nhầm sang đồ điện bếp)
    if (
      itmName.includes('bàn ăn') ||
      itmName.includes('ghế ăn') ||
      itmName.includes('bàn làm việc') ||
      itmName.includes('bàn học') ||
      itmName.includes('bàn trà') ||
      itmName.includes('bàn sofa') ||
      itmName.includes('bàn ban công') ||
      itmName.includes('bàn trang điểm') ||
      itmName.includes('ghế sofa') ||
      itmName.includes('ghế bành') ||
      itmName.includes('ghế xoay') ||
      itmName.includes('ghế công thái học') ||
      itmName.includes('sofa') ||
      itmName.includes('giường') ||
      itmName.includes('nệm') ||
      itmName.includes('đệm') ||
      itmName.includes('tủ quần áo') ||
      itmName.includes('tủ đầu giường') ||
      itmName.includes('tủ giày') ||
      itmName.includes('kệ sách') ||
      itmName.includes('giá sách') ||
      itmName.includes('kệ tivi') ||
      itmName.includes('giá phơi') ||
      itmName.includes('giàn phơi')
    ) {
      return {
        placeholder: 'VD: Hòa phát, xuân hòa, IKEA, JYSK, an cường, hàng xưởng đặt đóng...',
        brands: ['Hòa phát', 'Xuân hòa', 'IKEA', 'JYSK', 'An cường', 'Nhà xinh', 'Duy tân', 'Hoàng anh gia lai', 'Hàng xưởng / Tự đóng', 'Hàng nhập khẩu']
      };
    }

    // 2. Bếp & Phòng ăn (Thiết bị điện & gia dụng nhà bếp)
    if (catName.includes('bếp') || catName.includes('phòng ăn') || catName.includes('kitchen') || catName.includes('dining')) {
      return {
        placeholder: 'VD: Cuckoo, Sunhouse, Tiger, Zojirushi, BlueStone, Philips, Kangaroo...',
        brands: ['Cuckoo', 'Sunhouse', 'Tiger', 'Zojirushi', 'BlueStone', 'Philips', 'Toshiba', 'Panasonic', 'Sharp', 'Kangaroo', 'Lock&Lock', 'Tefal']
      };
    }

    // 3. Phòng khách & Phòng ngủ
    if (catName.includes('khách') || catName.includes('ngủ') || catName.includes('living') || catName.includes('bedroom')) {
      return {
        placeholder: 'VD: Daikin, Panasonic, LG, Casper, Mitsubishi, Xiaomi...',
        brands: ['Panasonic', 'Daikin', 'LG', 'Samsung', 'Casper', 'Mitsubishi Electric', 'Xiaomi', 'Sony', 'Sharp', 'Toshiba']
      };
    }

    // 4. Ban công & Giặt sấy
    if (catName.includes('ban công') || catName.includes('giặt') || catName.includes('laundry')) {
      return {
        placeholder: 'VD: Electrolux, LG, Toshiba, Panasonic, Aqua, Samsung...',
        brands: ['Electrolux', 'LG', 'Toshiba', 'Panasonic', 'Aqua', 'Samsung', 'Whirlpool', 'Coex', 'Beko']
      };
    }

    // 5. Phòng tắm & Vệ sinh
    if (catName.includes('tắm') || catName.includes('vệ sinh') || catName.includes('bath')) {
      return {
        placeholder: 'VD: Ariston, Ferroli, Panasonic, Inax, Toto...',
        brands: ['Ariston', 'Ferroli', 'Panasonic', 'Inax', 'Toto', 'Kangaroo', 'Sunhouse', 'Electrolux', 'Karcher']
      };
    }

    // Fallback mặc định chung cho đồ gia dụng
    return {
      placeholder: 'VD: Panasonic, Toshiba, Sunhouse, Philips, BlueStone, Sharp...',
      brands: ['Panasonic', 'Toshiba', 'Sunhouse', 'Philips', 'Sharp', 'Electrolux', 'BlueStone', 'Kangaroo', 'Samsung', 'LG']
    };
  }, [selectedCategoryId, selectedItemId, backendCategories, backendItems]);

  // Kích thước và trọng lượng đóng gói (Lalamove)
  const [shippingWeight, setShippingWeight] = useState<number | ''>('');
  const [shippingLength, setShippingLength] = useState<number | ''>('');
  const [shippingWidth, setShippingWidth] = useState<number | ''>('');
  const [shippingHeight, setShippingHeight] = useState<number | ''>('');

  // Đơn vị và input nhập liệu thông minh cho kiện hàng Lalamove
  const [weightUnit, setWeightUnit] = useState<'kg' | 'g'>('kg');
  const [rawWeightInput, setRawWeightInput] = useState<string>('');
  const [dimensionUnit, setDimensionUnit] = useState<'cm' | 'm'>('cm');
  const [rawLengthInput, setRawLengthInput] = useState<string>('');
  const [rawWidthInput, setRawWidthInput] = useState<string>('');
  const [rawHeightInput, setRawHeightInput] = useState<string>('');

  // Lựa chọn Hàng có tháo được
  const [canDisassemble, setCanDisassemble] = useState<boolean>(false);

  const handleCanDisassembleChange = (value: boolean) => {
    setCanDisassemble(value);
    if (postId) {
      try {
        localStorage.setItem(`post_can_disassemble_${postId}`, String(value));
      } catch { }
    }
  };

  const handleWeightChange = (valStr: string) => {
    setRawWeightInput(valStr);
    const base = toBaseInteger(valStr, weightUnit === 'kg' ? 3 : 0);
    setShippingWeight(base !== null ? base : '');
  };

  const handleWeightUnitSwitch = (newUnit: 'kg' | 'g') => {
    if (newUnit === weightUnit) return;
    setWeightUnit(newUnit);
    if (postId) {
      try {
        localStorage.setItem(`post_weight_unit_${postId}`, newUnit);
      } catch { }
    }
    const targetDec = newUnit === 'kg' ? 3 : 0;
    if (typeof shippingWeight === 'number' && shippingWeight >= 1) {
      setRawWeightInput(fromBaseInteger(shippingWeight, targetDec));
    } else {
      setRawWeightInput('');
      setShippingWeight('');
    }
  };

  const handleDimensionChange = (field: 'length' | 'width' | 'height', valStr: string) => {
    if (field === 'length') setRawLengthInput(valStr);
    if (field === 'width') setRawWidthInput(valStr);
    if (field === 'height') setRawHeightInput(valStr);

    const base = toBaseInteger(valStr, dimensionUnit === 'm' ? 2 : 0);
    if (field === 'length') setShippingLength(base !== null ? base : '');
    if (field === 'width') setShippingWidth(base !== null ? base : '');
    if (field === 'height') setShippingHeight(base !== null ? base : '');
  };

  const handleDimensionUnitSwitch = (newUnit: 'cm' | 'm') => {
    if (newUnit === dimensionUnit) return;
    setDimensionUnit(newUnit);
    if (postId) {
      try {
        localStorage.setItem(`post_dimension_unit_${postId}`, newUnit);
      } catch { }
    }
    const targetDec = newUnit === 'm' ? 2 : 0;
    setRawLengthInput(typeof shippingLength === 'number' && shippingLength >= 1 ? fromBaseInteger(shippingLength, targetDec) : '');
    setRawWidthInput(typeof shippingWidth === 'number' && shippingWidth >= 1 ? fromBaseInteger(shippingWidth, targetDec) : '');
    setRawHeightInput(typeof shippingHeight === 'number' && shippingHeight >= 1 ? fromBaseInteger(shippingHeight, targetDec) : '');
    if (typeof shippingLength !== 'number' || shippingLength < 1) setShippingLength('');
    if (typeof shippingWidth !== 'number' || shippingWidth < 1) setShippingWidth('');
    if (typeof shippingHeight !== 'number' || shippingHeight < 1) setShippingHeight('');
  };

  const shippingSyncOriginRef = useRef<'shipping' | 'text' | null>(null);
  const lastAutoParsedSignatureRef = useRef<string>('');

  const stripShippingBlockFromDescription = (text: string) =>
    (text || '').replace(/\n*\*\*Thông số kiện hàng giao hàng:\*\*[\s\S]*?(?=\n\n\*\*|$)/g, '').trim();

  const hasCompletePackageDimensions = () =>
    typeof shippingLength === 'number' &&
    shippingLength >= 1 &&
    typeof shippingWidth === 'number' &&
    shippingWidth >= 1 &&
    typeof shippingHeight === 'number' &&
    shippingHeight >= 1;

  /** Remove vague "- Kích thước: ..." AI/Q&A bullets when exact Dài × Rộng × Cao dimensions exist. */
  const stripConflictingSizeBullets = (text: string) => {
    if (!hasCompletePackageDimensions()) return text;
    return (text || '')
      .replace(/^[ \t]*(?:[-*•]\s*)?(?:\*\*)?Kích thước(?:\*\*)?\s*:[^\n]*\n?/gim, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const upsertShippingBlockInDescription = (text: string) => {
    const block = formatShippingSpecsMarkdown();
    const cleaned = stripConflictingSizeBullets(stripShippingBlockFromDescription(text || ''));
    if (!block) return cleaned;
    return cleaned ? `${cleaned}\n\n${block}` : block;
  };

  const parseVietnameseLengthCm = (raw: string): number | undefined => {
    const s = raw.trim().toLowerCase();
    // Dạng viết tắt tiếng Việt: 1m6 -> 160 cm, 1m65 -> 165 cm, 0m8 -> 80 cm
    const shorthand = s.match(/^(\d+)\s*m\s*(\d{1,2})$/i);
    if (shorthand) {
      const meters = Number(shorthand[1]);
      const frac = shorthand[2];
      const cmPart = frac.length === 1 ? Number(frac) * 10 : Number(frac);
      const total = meters * 100 + cmPart;
      return total >= 1 ? total : undefined;
    }
    const std = s.match(/^(\d+(?:[.,]\d+)?)\s*(cm|m)$/i);
    if (std) {
      const num = Number(std[1].replace(',', '.'));
      if (!Number.isFinite(num) || num <= 0) return undefined;
      const cm = Math.round(num * (std[2].toLowerCase() === 'm' ? 100 : 1));
      return cm >= 1 ? cm : undefined;
    }
    return undefined;
  };

  const extractShippingSpecsFromText = (text: string) => {
    if (!text || !text.trim()) return {};
    const result: {
      weight?: number;
      length?: number;
      width?: number;
      height?: number;
      canDisassemble?: boolean;
    } = {};

    const weightMatch = text.match(/(?:trọng\s*lượng|cân\s*nặng|nặng|khối\s*lượng)\s*[:\-]?\s*(?:khoảng|tầm|dưới|trên|cỡ)?\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gram|ký|kí)\b/i)
      || text.match(/(\d+(?:[.,]\d+)?)\s*(kg|gram|ký|kí)\b/i);
    if (weightMatch) {
      const rawNum = Number(weightMatch[1].replace(',', '.'));
      const unit = weightMatch[2].toLowerCase();
      if (Number.isFinite(rawNum) && rawNum > 0) {
        const grams = (unit === 'kg' || unit === 'ký' || unit === 'kí') ? Math.round(rawNum * 1000) : Math.round(rawNum);
        if (grams >= 1) result.weight = grams;
      }
    }

    const dimToken = '(?:\\d+\\s*m\\s*\\d{1,2}|\\d+(?:[.,]\\d+)?\\s*(?:cm|m))';
    const tripleRe = new RegExp(`(${dimToken})\\s*[x×*]\\s*(${dimToken})\\s*[x×*]\\s*(${dimToken})\\b`, 'i');
    const tripleMatch = text.match(tripleRe);
    if (tripleMatch) {
      const l = parseVietnameseLengthCm(tripleMatch[1]);
      const w = parseVietnameseLengthCm(tripleMatch[2]);
      const h = parseVietnameseLengthCm(tripleMatch[3]);
      if (l && w && h) {
        result.length = Math.max(l, w);
        result.width = Math.min(l, w);
        result.height = h;
      }
    } else {
      const lMatch = text.match(new RegExp(`(?:chiều\\s*dài|dài)\\s*[:\\-]?\\s*(?:khoảng|tầm|dưới|trên|cỡ)?\\s*(${dimToken})\\b`, 'i'));
      const wMatch = text.match(new RegExp(`(?:chiều\\s*rộng|rộng|ngang)\\s*[:\\-]?\\s*(?:khoảng|tầm|dưới|trên|cỡ)?\\s*(${dimToken})\\b`, 'i'));
      const hMatch = text.match(new RegExp(`(?:chiều\\s*cao|cao)\\s*[:\\-]?\\s*(?:khoảng|tầm|dưới|trên|cỡ)?\\s*(${dimToken})\\b`, 'i'));
      if (lMatch) result.length = parseVietnameseLengthCm(lMatch[1]);
      if (wMatch) result.width = parseVietnameseLengthCm(wMatch[1]);
      if (hMatch) result.height = parseVietnameseLengthCm(hMatch[1]);

      // Nếu khách ghi ngắn gọn như "ghế khoảng dưới 1m6" (không ghi chữ "dài"), tự nhận diện làm Chiều dài
      if (!result.length && !result.width && !result.height) {
        const standaloneMatch = text.match(new RegExp(`(?:khoảng|tầm|dưới|trên|cỡ|kích\\s*thước)?\\s*(${dimToken})\\b`, 'i'));
        if (standaloneMatch) {
          const val = parseVietnameseLengthCm(standaloneMatch[1]);
          if (val) result.length = val;
        }
      }
    }

    if (/\btháo\s*rời\b/i.test(text) && !/không\s*(?:thể\s*)?tháo\s*rời/i.test(text)) {
      result.canDisassemble = true;
    }
    return result;
  };

  const formatShippingSpecsMarkdown = () => {
    const lines: string[] = [];
    if (typeof shippingWeight === 'number' && shippingWeight >= 1) {
      const weightText = shippingWeight >= 1000
        ? `${Number((shippingWeight / 1000).toFixed(3))} kg (${shippingWeight.toLocaleString('vi-VN')} g)`
        : `${shippingWeight.toLocaleString('vi-VN')} g`;
      lines.push(`• Trọng lượng kiện hàng: ${weightText}`);
    }
    if (
      typeof shippingLength === 'number' && shippingLength >= 1 &&
      typeof shippingWidth === 'number' && shippingWidth >= 1 &&
      typeof shippingHeight === 'number' && shippingHeight >= 1
    ) {
      lines.push(`• Kích thước (Dài × Rộng × Cao): ${shippingLength} × ${shippingWidth} × ${shippingHeight} cm`);
    } else {
      if (typeof shippingLength === 'number' && shippingLength >= 1) lines.push(`• Chiều dài: ${shippingLength} cm`);
      if (typeof shippingWidth === 'number' && shippingWidth >= 1) lines.push(`• Chiều rộng: ${shippingWidth} cm`);
      if (typeof shippingHeight === 'number' && shippingHeight >= 1) lines.push(`• Chiều cao: ${shippingHeight} cm`);
    }
    if (lines.length > 0) {
      lines.push(`• Đóng gói / tháo rời: ${canDisassemble ? 'Có thể tháo rời linh kiện' : 'Nguyên khối'}`);
    }
    return lines.length > 0 ? `**Thông số kiện hàng giao hàng:**\n${lines.join('\n')}` : '';
  };

  const applyParsedSpecsToShipping = (
    specs: ReturnType<typeof extractShippingSpecsFromText>,
    options: { onlyIfMissing?: boolean } = {},
  ) => {
    const { onlyIfMissing = false } = options;
    let changed = false;
    const weightDec = weightUnit === 'kg' ? 3 : 0;
    const dimDec = dimensionUnit === 'm' ? 2 : 0;

    const hasWeight = typeof shippingWeight === 'number' && shippingWeight >= 1;
    const hasLength = typeof shippingLength === 'number' && shippingLength >= 1;
    const hasWidth = typeof shippingWidth === 'number' && shippingWidth >= 1;
    const hasHeight = typeof shippingHeight === 'number' && shippingHeight >= 1;

    if (specs.weight && specs.weight !== shippingWeight && (!onlyIfMissing || !hasWeight)) {
      setShippingWeight(specs.weight);
      setRawWeightInput(fromBaseInteger(specs.weight, weightDec));
      changed = true;
    }
    if (specs.length && specs.length !== shippingLength && (!onlyIfMissing || !hasLength)) {
      setShippingLength(specs.length);
      setRawLengthInput(fromBaseInteger(specs.length, dimDec));
      changed = true;
    }
    if (specs.width && specs.width !== shippingWidth && (!onlyIfMissing || !hasWidth)) {
      setShippingWidth(specs.width);
      setRawWidthInput(fromBaseInteger(specs.width, dimDec));
      changed = true;
    }
    if (specs.height && specs.height !== shippingHeight && (!onlyIfMissing || !hasHeight)) {
      setShippingHeight(specs.height);
      setRawHeightInput(fromBaseInteger(specs.height, dimDec));
      changed = true;
    }
    if (specs.canDisassemble && !canDisassemble && !onlyIfMissing) {
      handleCanDisassembleChange(true);
    }
    return changed;
  };

  const handleSyncShippingFromDescription = () => {
    const baseDescription = stripShippingBlockFromDescription(description);
    const answersText = Object.values(questionAnswers || {}).filter(Boolean).join('\n');
    const combinedText = `${answersText}\n${baseDescription}`.trim();
    if (!combinedText) {
      showToast(lang === 'vi' ? 'Mô tả sản phẩm đang trống, chưa có thông số để đồng bộ.' : 'Description is empty.');
      return;
    }
    const specs = extractShippingSpecsFromText(combinedText);
    const updatedAny = applyParsedSpecsToShipping(specs);
    showToast(
      updatedAny
        ? (lang === 'vi' ? 'Đã đồng bộ trọng lượng / kích thước từ mô tả sản phẩm!' : 'Synced package dimensions from description!')
        : (lang === 'vi' ? 'Không tìm thấy thông số trọng lượng / kích thước (VD: 5 kg, 40 x 30 x 20 cm) trong mô tả.' : 'No weight/dimensions found in description.')
    );
  };

  const handleSyncShippingToDescription = () => {
    const block = formatShippingSpecsMarkdown();
    if (!block) {
      showToast(lang === 'vi' ? 'Vui lòng nhập ít nhất trọng lượng hoặc kích thước trước khi đồng bộ vào mô tả.' : 'Please enter weight or dimensions first.');
      return;
    }
    setDescription((prev) => upsertShippingBlockInDescription(prev || ''));
    showToast(lang === 'vi' ? 'Đã đồng bộ thông tin kiện hàng vào Mô tả chi tiết sản phẩm!' : 'Synced shipping specs into product description!');
  };

  const catalog = catalogState.status === 'ready' && catalogState.key === pickupKey
    ? catalogState.data
    : null;
  const city = catalog?.cities?.[0]; // Dữ liệu scoped theo tọa độ điểm lấy hàng

  const parcel: Parcel = useMemo(() => ({
    weight: typeof shippingWeight === 'number' ? shippingWeight : 0,
    length: typeof shippingLength === 'number' ? shippingLength : 0,
    width: typeof shippingWidth === 'number' ? shippingWidth : 0,
    height: typeof shippingHeight === 'number' ? shippingHeight : 0,
  }), [shippingWeight, shippingLength, shippingWidth, shippingHeight]);

  const parcelIsValid = useMemo(() => {
    if (!catalog) return false;
    return validParcel(parcel, catalog);
  }, [parcel, catalog]);

  const isLengthLessThanWidth = useMemo(() => {
    return (
      typeof shippingLength === 'number' &&
      typeof shippingWidth === 'number' &&
      shippingLength > 0 &&
      shippingWidth > 0 &&
      shippingLength < shippingWidth
    );
  }, [shippingLength, shippingWidth]);

  const fitting = useMemo(() => {
    if (!catalog || !city || !parcelIsValid) return [];
    return city.vehicles.filter((v) => fitsVehicle(parcel, v, catalog));
  }, [catalog, city, parcelIsValid, parcel]);

  const suggested = useMemo(() => {
    return suggestVehicle(fitting);
  }, [fitting]);

  const canConfirmShipping = Boolean(pickupKey && parcelIsValid && fitting.length > 0);

  // Chuỗi hiển thị kích thước và trọng lượng theo đúng đơn vị người dùng đã chọn (kg/g, m/cm)
  const displayWeight = useMemo(() => {
    if (typeof shippingWeight !== 'number' || shippingWeight < 1) return '---';
    if (weightUnit === 'kg') {
      return `${fromBaseInteger(shippingWeight, 3)} kg`;
    }
    return `${shippingWeight.toLocaleString('vi-VN')} g`;
  }, [shippingWeight, weightUnit]);

  const displayLength = useMemo(() => {
    if (typeof shippingLength !== 'number' || shippingLength < 1) return '---';
    if (dimensionUnit === 'm') {
      return `${fromBaseInteger(shippingLength, 2)} m`;
    }
    return `${shippingLength} cm`;
  }, [shippingLength, dimensionUnit]);

  const displayWidth = useMemo(() => {
    if (typeof shippingWidth !== 'number' || shippingWidth < 1) return '---';
    if (dimensionUnit === 'm') {
      return `${fromBaseInteger(shippingWidth, 2)} m`;
    }
    return `${shippingWidth} cm`;
  }, [shippingWidth, dimensionUnit]);

  const displayHeight = useMemo(() => {
    if (typeof shippingHeight !== 'number' || shippingHeight < 1) return '---';
    if (dimensionUnit === 'm') {
      return `${fromBaseInteger(shippingHeight, 2)} m`;
    }
    return `${shippingHeight} cm`;
  }, [shippingHeight, dimensionUnit]);




  // Video state (POST /api/v1/media/upload-video)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);

  // Dung lượng video tối đa theo cấu hình từ BE (mặc định 10MB theo SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE từ BE .env)
  const [maxVideoSizeMb, setMaxVideoSizeMb] = useState<number>(() => {
    const envMb = Number((import.meta as any).env?.VITE_MAX_VIDEO_SIZE_MB);
    if (Number.isFinite(envMb) && envMb > 0) return envMb;
    const cached = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('secondlife_max_video_size_mb') : null;
    if (cached) {
      const parsed = Number(cached);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 10;
  });

  useEffect(() => {
    mediaService.getMediaLimits().then((limits) => {
      if (limits?.maxVideoSizeMb && limits.maxVideoSizeMb > 0) {
        setMaxVideoSizeMb(limits.maxVideoSizeMb);
        try {
          sessionStorage.setItem('secondlife_max_video_size_mb', String(limits.maxVideoSizeMb));
        } catch { }
      }
    }).catch(() => { });
  }, []);

  // Post & AI Session IDs from Backend
  const [postId, setPostId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [aiInitialMessage, setAiInitialMessage] = useState<string>('');
  const [aiVisualReport, setAiVisualReport] = useState<string>('');
  const [draftPost, setDraftPost] = useState<ListingDraftResponse | null>(null);
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);

  // Modal Cảnh báo xác nhận khi người dùng muốn rời khỏi / hủy quy trình đăng bài
  const [isConfirmExitModalOpen, setIsConfirmExitModalOpen] = useState(false);

  // Modal Cảnh báo xác nhận trước khi Gửi Đăng Bài chính thức
  const [isConfirmSubmitModalOpen, setIsConfirmSubmitModalOpen] = useState(false);

  // Modal Cảnh báo khi người dùng nhấn chuyển sang bước tiếp theo (không cho phép quay lại)
  interface StepTransitionWarningState {
    targetStep: number;
    title: string;
    stepName: string;
    warningMessage: string;
    confirmButtonText?: string;
    onConfirm: () => void | Promise<void>;
  }
  const [stepTransitionWarning, setStepTransitionWarning] = useState<StepTransitionWarningState | null>(null);

  const draftId = postId || initialDraft?.id;
  const canDeleteDraft = Boolean(draftId)
    && (draftPost?.status ?? initialDraft?.status)?.toUpperCase() === 'DRAFT'
    && initialDraft?.listingCreditCharged !== true;

  const handleDeleteCurrentDraft = async () => {
    if (!canDeleteDraft || isSubmittingPost || isDeletingDraft) return;
    if (!draftId) {
      setIsConfirmDeleteOpen(false);
      onCancel();
      return;
    }

    setIsDeletingDraft(true);
    try {
      await postService.deleteDraft(String(draftId));
      showToast(lang === 'vi' ? 'Đã xóa bản nháp thành công!' : 'Draft deleted successfully!');
      onDeleteDraft?.(String(draftId));
      setIsConfirmDeleteOpen(false);
      setTimeout(() => {
        onCancel();
      }, 400);
    } catch (err: any) {
      console.error('Lỗi khi xóa bản nháp:', err);
      const msg = err.response?.data?.message || err.message || (lang === 'vi' ? 'Không thể xóa bản nháp' : 'Failed to delete draft');
      showToast(msg);
    } finally {
      setIsDeletingDraft(false);
    }
  };

  const handleCancelCreation = async () => {
    // 1. Dọn dẹp sạch toàn bộ bản nháp cục bộ
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('create_listing_active_draft_') || key === 'create_listing_active_draft')) {
          localStorage.removeItem(key);
        }
      }
      sessionStorage.removeItem('create_listing_active_draft');
    } catch { }

    // 2. Nếu đang đăng bài dở dang (tạo mới từ đầu, không phải mở sửa bản nháp cũ ở dashboard) và đã có postId trên BE:
    // Xóa bản nháp trên BE để không để lại bài rác
    const draftIdToDelete = !initialDraft && canDeleteDraft ? postId : null;
    if (draftIdToDelete) {
      try {
        await postService.deleteDraft(String(draftIdToDelete));
      } catch (e) {
        console.warn('Không thể xóa bản nháp dở dang trên BE:', e);
      }
    }

    onCancel();
  };

  // Load Draft from Backend (GET /api/v1/posts/{postId}/draft)
  const [isLoadDraftModalOpen, setIsLoadDraftModalOpen] = useState(false);
  const [draftIdInput, setDraftIdInput] = useState('');
  const [isLoadingDraft, setIsLoadingDraft] = useState(false);

  const handleLoadDraftFromBackend = async (draftIdToLoad: string) => {
    const cleanId = draftIdToLoad.trim();
    if (!cleanId) {
      showToast(lang === 'vi' ? 'Vui lòng nhập mã bài đăng nháp!' : 'Please enter draft ID!');
      return;
    }
    setIsLoadingDraft(true);
    try {
      const post = await postService.getMyPostDetail(cleanId);
      if (!post.sellerActions?.editContent) {
        showToast(lang === 'vi' ? 'Bài đăng này đã khóa chỉnh sửa.' : 'Editing is locked for this listing.');
        return;
      }
      const draft = await postService.getDraft(cleanId);
      if (draft) {
        setPostId(draft.postId || draft.id || cleanId);
        setDraftPost(draft);
        if (draft.title) setTitle(draft.title);
        if (draft.description) setDescription(draft.description);
        if (draft.price) {
          const savedOrig = extractSellerOriginalPrice(draft) || Number(localStorage.getItem(`post_original_price_${cleanId}`));
          setOriginalPriceVnd(savedOrig > 0 ? savedOrig : draft.price);
          setFinalPriceVnd(draft.price);
          setIsManualPricingInStep3(true);
        }
        if (draft.itemCondition) setItemCondition(draft.itemCondition);
        if (draft.categoryId) setSelectedCategoryId(draft.categoryId);
        if (draft.itemId) setSelectedItemId(draft.itemId);
        if (draft.imageUrls && draft.imageUrls.length > 0) {
          setPhotoPreviews(draft.imageUrls);
        }
        try {
          const savedMsg = localStorage.getItem(`post_ai_initial_msg_${cleanId}`);
          if (savedMsg) setAiInitialMessage(savedMsg);
          const savedReport = localStorage.getItem(`post_ai_visual_report_${cleanId}`);
          if (savedReport) setAiVisualReport(savedReport);
          const savedAns = localStorage.getItem(`post_question_answers_${cleanId}`);
          if (savedAns) {
            const parsed = JSON.parse(savedAns);
            if (parsed && typeof parsed === 'object') setQuestionAnswers(parsed);
          }
          const savedDate = (draft as any).purchaseDate || localStorage.getItem(`post_purchase_date_${cleanId}`);
          const draftYear = (draft as any).purchaseYear;
          if (savedDate) {
            handleDatePick(savedDate);
          } else if (draftYear) {
            setPurchaseYear(draftYear);
            if (draftYear < currentYear) {
              handleDatePick(`${draftYear}-06-15`);
            } else {
              handleDatePick(maxAllowedPurchaseDate);
            }
          }
        } catch { }
        showToast(lang === 'vi' ? `Đã tải lại bản nháp #${cleanId.slice(0, 8)} thành công!` : 'Draft loaded successfully!');
        setIsLoadDraftModalOpen(false);
      }
    } catch (err: any) {
      console.warn('Lỗi tải bản nháp:', err);
      showToast(err?.message || (lang === 'vi' ? 'Không tìm thấy bản nháp với mã này.' : 'Draft not found.'));
    } finally {
      setIsLoadingDraft(false);
    }
  };

  // Initialize from draft if provided
  useEffect(() => {
    if (initialDraft) {
      setPostId(initialDraft.id);
      setTitle(initialDraft.title || '');
      setBrand(initialDraft.brand || '');
      setModel(initialDraft.model || '');
      const savedDate = (initialDraft as any).purchaseDate || localStorage.getItem(`post_purchase_date_${initialDraft.id}`);
      if (savedDate) {
        handleDatePick(savedDate);
      } else if (initialDraft.purchaseYear) {
        setPurchaseYear(initialDraft.purchaseYear);
        const y = initialDraft.purchaseYear;
        if (y < currentYear) {
          handleDatePick(`${y}-06-15`);
        } else {
          handleDatePick(maxAllowedPurchaseDate);
        }
      }
      const savedTimeNote = (initialDraft as any).purchaseTimeNote || localStorage.getItem(`post_purchase_time_note_${initialDraft.id}`);
      if (savedTimeNote) setPurchaseTimeNote(savedTimeNote);
      const existingSellingPrice = initialDraft.priceVnd || (initialDraft as any).price || '';
      const existingOrigPrice = extractSellerOriginalPrice(initialDraft) || initialDraft.originalPriceVnd || Number(localStorage.getItem(`post_original_price_${initialDraft.id}`));
      if (existingOrigPrice) {
        setOriginalPriceVnd(Number(existingOrigPrice));
      } else if (existingSellingPrice) {
        setOriginalPriceVnd(Number(existingSellingPrice));
      }
      if (existingSellingPrice) {
        setFinalPriceVnd(Number(existingSellingPrice));
        setIsManualPricingInStep3(true);
      }
      try {
        const savedWu = localStorage.getItem(`post_weight_unit_${initialDraft.id}`) as 'kg' | 'g' | null;
        const savedDu = localStorage.getItem(`post_dimension_unit_${initialDraft.id}`) as 'cm' | 'm' | null;
        if (savedWu) setWeightUnit(savedWu);
        if (savedDu) setDimensionUnit(savedDu);

        const savedCanDisassemble = localStorage.getItem(`post_can_disassemble_${initialDraft.id}`);
        if (savedCanDisassemble !== null) {
          setCanDisassemble(savedCanDisassemble === 'true');
        } else if ((initialDraft as any).canDisassemble !== undefined) {
          setCanDisassemble(Boolean((initialDraft as any).canDisassemble));
        }

        if (initialDraft.shippingWeight) {
          const w = Number(initialDraft.shippingWeight);
          if (Number.isSafeInteger(w) && w >= 1) {
            setShippingWeight(w);
            setRawWeightInput(fromBaseInteger(w, savedWu === 'g' ? 0 : 3));
          }
        }
        if (initialDraft.shippingLength) {
          const l = Number(initialDraft.shippingLength);
          if (Number.isSafeInteger(l) && l >= 1) {
            setShippingLength(l);
            setRawLengthInput(fromBaseInteger(l, savedDu === 'm' ? 2 : 0));
          }
        }
        if (initialDraft.shippingWidth) {
          const wi = Number(initialDraft.shippingWidth);
          if (Number.isSafeInteger(wi) && wi >= 1) {
            setShippingWidth(wi);
            setRawWidthInput(fromBaseInteger(wi, savedDu === 'm' ? 2 : 0));
          }
        }
        if (initialDraft.shippingHeight) {
          const h = Number(initialDraft.shippingHeight);
          if (Number.isSafeInteger(h) && h >= 1) {
            setShippingHeight(h);
            setRawHeightInput(fromBaseInteger(h, savedDu === 'm' ? 2 : 0));
          }
        }
      } catch {
        if (initialDraft.shippingWeight) {
          const w = Number(initialDraft.shippingWeight);
          if (Number.isSafeInteger(w) && w >= 1) {
            setShippingWeight(w);
            setRawWeightInput(fromBaseInteger(w, 3));
          }
        }
        if (initialDraft.shippingLength) {
          const l = Number(initialDraft.shippingLength);
          if (Number.isSafeInteger(l) && l >= 1) {
            setShippingLength(l);
            setRawLengthInput(fromBaseInteger(l, 0));
          }
        }
        if (initialDraft.shippingWidth) {
          const wi = Number(initialDraft.shippingWidth);
          if (Number.isSafeInteger(wi) && wi >= 1) {
            setShippingWidth(wi);
            setRawWidthInput(fromBaseInteger(wi, 0));
          }
        }
        if (initialDraft.shippingHeight) {
          const h = Number(initialDraft.shippingHeight);
          if (Number.isSafeInteger(h) && h >= 1) {
            setShippingHeight(h);
            setRawHeightInput(fromBaseInteger(h, 0));
          }
        }
      }
      if (initialDraft.conditionGrade) {
        // Map condition grade string back to enum value if needed
        const gradeMap: any = {
          'Like New': 'LIKE_NEW',
          'Good': 'USED_GOOD',
          'Fair': 'USED_FAIR'
        };
        setItemCondition(gradeMap[initialDraft.conditionGrade] || 'USED_GOOD');
      }
      if (initialDraft.description) {
        setDescription(cleanDescriptionFromQuestionTemplate(initialDraft.description));
      }
      if (initialDraft.photoGallery && initialDraft.photoGallery.length > 0) {
        setPhotoPreviews(initialDraft.photoGallery);
      } else if (initialDraft.photos) {
        const p = initialDraft.photos;
        setPhotoPreviews([p.front, p.back, p.screenOrDetails, p.accessoriesOrBox, p.serialOrReceipt, p.extraDetail].filter(Boolean) as string[]);
      }
      if (initialDraft.categoryId) {
        setSelectedCategoryId(initialDraft.categoryId);
      }
      if (initialDraft.itemId) {
        setSelectedItemId(initialDraft.itemId);
      }

      setDraftPost({
        postId: initialDraft.id,
        id: initialDraft.id,
        title: initialDraft.title || '',
        description: initialDraft.description || '',
        imageUrls: initialDraft.photoGallery || [],
        descriptionAccepted: !!initialDraft.description,
        status: initialDraft.status.toUpperCase(),
      });

      // Khôi phục câu hỏi AI, nhận xét ảnh và câu trả lời khảo sát từ localStorage nếu có
      try {
        const savedMsg = localStorage.getItem(`post_ai_initial_msg_${initialDraft.id}`);
        if (savedMsg) setAiInitialMessage(savedMsg);
        const savedReport = localStorage.getItem(`post_ai_visual_report_${initialDraft.id}`);
        if (savedReport) setAiVisualReport(savedReport);
        const savedAns = localStorage.getItem(`post_question_answers_${initialDraft.id}`);
        if (savedAns) {
          const parsed = JSON.parse(savedAns);
          if (parsed && typeof parsed === 'object') setQuestionAnswers(parsed);
        }
      } catch { }

      // Nếu bản nháp đã có ảnh, tự động chuyển ngay sang Bước 2 để người dùng tiếp tục chỉnh sửa bài
      if ((initialDraft.photoGallery && initialDraft.photoGallery.length > 0) || (initialDraft.photos && initialDraft.photos.front)) {
        setCurrentStep(2);
      }

      // Tải bổ sung thông tin chi tiết nhất từ backend nếu có (sử dụng getDraft cho bản nháp chưa công khai)
      if (initialDraft.id) {
        postService.getDraft(initialDraft.id).then((freshDraft: any) => {
          if (freshDraft) {
            setDraftPost(current => current && freshDraft.status ? { ...current, status: freshDraft.status } : current);
            if (freshDraft.title) setTitle(freshDraft.title);
            if (freshDraft.description) setDescription(cleanDescriptionFromQuestionTemplate(freshDraft.description));
            if (freshDraft.descriptionAccepted) setDescriptionAccepted(true);
            if (freshDraft.price) {
              setOriginalPriceVnd(Number(freshDraft.price));
              setFinalPriceVnd(Number(freshDraft.price));
              setIsManualPricingInStep3(true);
            }
            if (freshDraft.itemCondition) setItemCondition(freshDraft.itemCondition);
            if (freshDraft.categoryId) setSelectedCategoryId(freshDraft.categoryId);
            if (freshDraft.itemId) setSelectedItemId(freshDraft.itemId);
            try {
              const savedWu = localStorage.getItem(`post_weight_unit_${freshDraft.id || initialDraft.id}`) as 'kg' | 'g' | null;
              const savedDu = localStorage.getItem(`post_dimension_unit_${freshDraft.id || initialDraft.id}`) as 'cm' | 'm' | null;
              if (savedWu) setWeightUnit(savedWu);
              if (savedDu) setDimensionUnit(savedDu);

              const savedCanDisassemble = localStorage.getItem(`post_can_disassemble_${freshDraft.id || initialDraft.id}`);
              if (savedCanDisassemble !== null) {
                setCanDisassemble(savedCanDisassemble === 'true');
              } else if ((freshDraft as any).canDisassemble !== undefined) {
                setCanDisassemble(Boolean((freshDraft as any).canDisassemble));
              }

              if (freshDraft.shippingWeight) {
                const w = Number(freshDraft.shippingWeight);
                if (Number.isSafeInteger(w) && w >= 1) {
                  setShippingWeight(w);
                  setRawWeightInput(fromBaseInteger(w, savedWu === 'g' ? 0 : 3));
                }
              }
              if (freshDraft.shippingLength) {
                const l = Number(freshDraft.shippingLength);
                if (Number.isSafeInteger(l) && l >= 1) {
                  setShippingLength(l);
                  setRawLengthInput(fromBaseInteger(l, savedDu === 'm' ? 2 : 0));
                }
              }
              if (freshDraft.shippingWidth) {
                const wi = Number(freshDraft.shippingWidth);
                if (Number.isSafeInteger(wi) && wi >= 1) {
                  setShippingWidth(wi);
                  setRawWidthInput(fromBaseInteger(wi, savedDu === 'm' ? 2 : 0));
                }
              }
              if (freshDraft.shippingHeight) {
                const h = Number(freshDraft.shippingHeight);
                if (Number.isSafeInteger(h) && h >= 1) {
                  setShippingHeight(h);
                  setRawHeightInput(fromBaseInteger(h, savedDu === 'm' ? 2 : 0));
                }
              }
            } catch {
              if (freshDraft.shippingWeight) {
                const w = Number(freshDraft.shippingWeight);
                if (Number.isSafeInteger(w) && w >= 1) {
                  setShippingWeight(w);
                  setRawWeightInput(fromBaseInteger(w, 3));
                }
              }
              if (freshDraft.shippingLength) {
                const l = Number(freshDraft.shippingLength);
                if (Number.isSafeInteger(l) && l >= 1) {
                  setShippingLength(l);
                  setRawLengthInput(fromBaseInteger(l, 0));
                }
              }
              if (freshDraft.shippingWidth) {
                const wi = Number(freshDraft.shippingWidth);
                if (Number.isSafeInteger(wi) && wi >= 1) {
                  setShippingWidth(wi);
                  setRawWidthInput(fromBaseInteger(wi, 0));
                }
              }
              if (freshDraft.shippingHeight) {
                const h = Number(freshDraft.shippingHeight);
                if (Number.isSafeInteger(h) && h >= 1) {
                  setShippingHeight(h);
                  setRawHeightInput(fromBaseInteger(h, 0));
                }
              }
            }
          }
        }).catch((err) => {
          console.warn('Lỗi lấy chi tiết bản nháp từ server:', err);
        });
      }
    }
  }, [initialDraft]);

  // Dọn dẹp sạch toàn bộ dữ liệu nháp tạm thời (khi thoát khỏi hệ thống hoặc vào trang mới thì không lưu giữ thông tin nháp)
  useEffect(() => {
    if (!initialDraft) {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('create_listing_active_draft_') || key === 'create_listing_active_draft')) {
            localStorage.removeItem(key);
          }
        }
      } catch { }
    }
  }, [initialDraft]);

  // Tự động loại bỏ các câu hỏi mẫu/gợi ý khảo sát nếu bị lọt vào ô mô tả sản phẩm ở bước 2
  useEffect(() => {
    if (
      description &&
      (/(\(Ví\s*dụ\s*:|\(ví\s*dụ\s*:|\*\*Tình trạng hoạt động\*\*|\*\*Loại máy hút mùi\*\*|\*\*Các phụ kiện đi kèm\*\*)/i.test(description))
    ) {
      const cleaned = cleanDescriptionFromQuestionTemplate(description);
      if (cleaned !== description) {
        setDescription(cleaned);
      }
    }
  }, [description]);

  // Mode: 'ai' | 'manual'
  const [initMode, setInitMode] = useState<'ai' | 'manual' | null>(null);
  const [postMode, setPostMode] = useState<'ai' | 'manual'>('ai');
  const [showAiChatDrawer, setShowAiChatDrawer] = useState<boolean>(true);
  const [showQuestionsList, setShowQuestionsList] = useState<boolean>(true);

  // Derived category & item question guide
  const currentCategory = backendCategories.find(c => c.id === selectedCategoryId);
  const currentItem = backendItems.find(i => i.id === selectedItemId);

  // Removed static currentQuestionGuide

  // Warning from AI Vision (Llava) if uploaded image is detected as catalog / stock photo
  const isCatalogPhotoWarning = useMemo(() => {
    if (!aiInitialMessage) return false;
    const lower = aiInitialMessage.toLowerCase();
    return (
      lower.includes('ảnh quảng cáo') ||
      lower.includes('ảnh catalog') ||
      lower.includes('không phải ảnh chụp thực tế') ||
      lower.includes('không có cơ sở để đánh giá ngoại hình')
    );
  }, [aiInitialMessage]);

  // Dynamic question parser: Extracts questions generated by Backend AI from aiInitialMessage
  const parsedAiQuestions = useMemo(() => {
    if (!aiInitialMessage) return [];

    // Tự động chuẩn hóa xuống dòng nếu chuỗi các câu hỏi bị dính liền trên 1 dòng
    let normalized = aiInitialMessage;
    normalized = normalized.replace(/\)\s+(?=[A-ZÀ-Ỹ0-9\*\#])/g, ')\n');
    normalized = normalized.replace(/\?\s+(?=[A-ZÀ-Ỹ0-9\*\#])/g, '?\n');

    const lines = normalized.split('\n');
    const questions: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // Match "1. ...", "1) ...", "- 1. ...", "* 1. ..."
      const numMatch = trimmed.match(/^[-*•]?\s*(\d+)[\.\)]\s*(.+)$/);
      if (numMatch && numMatch[2]) {
        questions.push(numMatch[2].trim());
        continue;
      }
      // Match bullet with bold question: "- **Câu hỏi:** ..." or "* **Câu hỏi:** ..."
      const bulletBoldMatch = trimmed.match(/^[-*•]\s*(\**.*?\*\*.*)$/);
      if (bulletBoldMatch && bulletBoldMatch[1]) {
        questions.push(bulletBoldMatch[1].trim());
        continue;
      }
      // Match simple bullets with a question mark
      const bulletMatch = trimmed.match(/^[-*•]\s*(.+)$/);
      if (bulletMatch && bulletMatch[1] && bulletMatch[1].includes('?')) {
        questions.push(bulletMatch[1].trim());
        continue;
      }
      // Match any line ending with ? or having parenthesized hint (Ví dụ: ...)
      if (trimmed.endsWith('?') || /\((?:ví\s*dụ|vd|gợi\s*ý)/i.test(trimmed)) {
        questions.push(trimmed);
        continue;
      }
      // Match standalone line if longer than 5 chars
      if (trimmed.length > 5 && !trimmed.toLowerCase().startsWith('lưu ý') && !trimmed.toLowerCase().startsWith('chào bạn')) {
        questions.push(trimmed);
      }
    }

    // If we couldn't parse structured lines but the message contains a question mark,
    // we can split the text by '?' as a fallback.
    if (questions.length === 0 && normalized.includes('?')) {
      const parts = normalized.split('?').map(p => p.trim()).filter(p => p.length > 10);
      parts.forEach(p => questions.push(p + '?'));
    }

    // Final fallback: if nothing worked, just treat the whole message as one question so the form doesn't disappear
    if (questions.length === 0 && normalized.trim().length > 10) {
      questions.push(normalized.trim());
    }

    return questions;
  }, [aiInitialMessage]);

  // Effective questions to display: Solely rely on dynamic questions from Backend DB AI template
  const effectiveQuestions = useMemo(() => {
    const rawQuestions = parsedAiQuestions;
    const splittedQuestions = rawQuestions.flatMap(q => splitCompoundQuestion(q));

    // Deduplicate questions to prevent UI repetition
    const uniqueQuestions: string[] = [];
    const seenKeys = new Set<string>();

    for (const q of splittedQuestions) {
      // Clean string for comparison: remove non-alphanumeric, spaces, and make lowercase
      const cleanKey = q.replace(/[^a-zA-Z0-9\u00C0-\u1EF9]/g, '').toLowerCase();
      if (!seenKeys.has(cleanKey)) {
        seenKeys.add(cleanKey);
        uniqueQuestions.push(q);
      }
    }

    // Lọc bỏ câu hỏi về Hãng / Thương hiệu vì người bán đã chọn hoặc điền ở bước đầu tiên
    const filtered = uniqueQuestions.filter(q => {
      const lower = q.toLowerCase().trim();
      // Giữ lại các câu hỏi liên quan đến bảo hành (ví dụ: "Bảo hành chính hãng không")
      if (lower.includes('bảo hành') || lower.includes('bo hnh') || lower.includes('chính hãng')) return true;

      // Lọc bỏ câu hỏi về thời gian/năm mua/giá mua vì người bán đã điền ở Bước 1
      if (
        lower.includes('thời gian đã sử dụng') ||
        lower.includes('thời gian sử dụng') ||
        lower.includes('thời gian mua') ||
        lower.includes('thời gian bạn mua') ||
        lower.includes('năm mua') ||
        lower.includes('năm bạn mua') ||
        lower.includes('giá mua mới') ||
        lower.includes('giá lúc mua') ||
        lower.includes('giá gốc')
      ) {
        return false;
      }

      if (
        lower === 'hãng?' ||
        lower === 'hãng' ||
        lower.startsWith('hãng?') ||
        lower.startsWith('hãng:') ||
        lower.includes('hãng sản xuất') ||
        lower.includes('thương hiệu') ||
        lower.includes('nhà sản xuất') ||
        lower.includes('tên hãng') ||
        lower.includes('thuộc hãng nào') ||
        (lower.includes('hãng') && lower.length < 30)
      ) {
        return false;
      }
      return true;
    });

    if (filtered.length > 0) {
      return filtered;
    }

    // Fallback: Khi bản nháp chưa có tin nhắn AI hoặc mở trực tiếp, luôn cung cấp 4 câu hỏi chuẩn theo danh mục & thiết bị
    const selectedCat = backendCategories.find(c => c.id === selectedCategoryId);
    const selectedItm = backendItems.find(i => i.id === selectedItemId);
    const catName = selectedCat?.name || '';
    const itmName = selectedItm?.name || '';
    return getStandardProductQuestions(catName, itmName, brand);
  }, [parsedAiQuestions, aiInitialMessage, postId, initialDraft, selectedCategoryId, selectedItemId, backendCategories, backendItems, brand]);


  // Questionnaire Answers State
  const [questionAnswers, setQuestionAnswers] = useState<Record<number, string>>({});

  // Tự động đồng bộ kích thước/trọng lượng từ câu trả lời khảo sát & mô tả sản phẩm sang ô Thông tin kiện hàng
  useEffect(() => {
    if (shippingSyncOriginRef.current === 'shipping') {
      shippingSyncOriginRef.current = null;
      return;
    }
    const baseDescription = stripShippingBlockFromDescription(description);
    const answersText = Object.values(questionAnswers || {}).filter(Boolean).join('\n');
    const combinedText = `${answersText}\n${baseDescription}`.trim();
    if (!combinedText) return;

    const specs = extractShippingSpecsFromText(combinedText);
    const sig = JSON.stringify(specs);
    if (sig === '{}' || sig === lastAutoParsedSignatureRef.current) return;
    lastAutoParsedSignatureRef.current = sig;

    shippingSyncOriginRef.current = 'text';
    applyParsedSpecsToShipping(specs, { onlyIfMissing: true });
  }, [description, questionAnswers]);

  // Tự động đồng bộ Thông tin kiện hàng giao hàng vào Mô tả chi tiết sản phẩm để khớp số liệu trên bài đăng
  useEffect(() => {
    if (currentStep !== 2) return;
    const block = formatShippingSpecsMarkdown();
    if (!block) return;

    setDescription((prev) => {
      const next = upsertShippingBlockInDescription(prev || '');
      if (next === prev) return prev;
      shippingSyncOriginRef.current = 'shipping';
      return next;
    });
  }, [shippingWeight, shippingLength, shippingWidth, shippingHeight, canDisassemble, currentStep]);

  const [isApplyingAnswers, setIsApplyingAnswers] = useState(false);
  const [isSubmittingAnswersToAi, setIsSubmittingAnswersToAi] = useState(false);
  const [applySuccessNotice, setApplySuccessNotice] = useState<string | null>(null);

  const answeredCount = useMemo(() => {
    return (Object.values(questionAnswers) as string[]).filter((v) => v && typeof v === 'string' && v.trim().length > 0).length;
  }, [questionAnswers]);

  const handleAnswerChange = (idx: number, val: string) => {
    setQuestionAnswers((prev) => {
      const next = { ...prev, [idx]: val };
      const curId = postId || initialDraft?.id;
      if (curId) {
        try {
          localStorage.setItem(`post_question_answers_${curId}`, JSON.stringify(next));
        } catch { }
      }
      return next;
    });
    const qText = effectiveQuestions[idx] || '';
    if (qText.toLowerCase().includes('thương hiệu') || (qText.toLowerCase().includes('hãng') && !qText.toLowerCase().includes('bảo hành') && !qText.toLowerCase().includes('chính hãng'))) {
      const cleanBrand = val.trim();
      if (cleanBrand && cleanBrand.length < 30) {
        setBrand(cleanBrand);
      }
    }
  };

  const isSuggestionActive = (currentVal: string, suggestion: string): boolean => {
    if (!currentVal || !suggestion) return false;
    const trimmedSug = suggestion.trim().toLowerCase();
    const items = currentVal
      .split(/[,;\n]+/)
      .map((i) => i.trim().toLowerCase())
      .filter(Boolean);
    return items.includes(trimmedSug);
  };

  const handleToggleSuggestion = (idx: number, suggestion: string) => {
    const rawCurrent = questionAnswers[idx] || '';
    const trimmedSug = suggestion.trim();
    if (!trimmedSug) return;

    // Tách chuỗi hiện tại theo dấu phẩy, chấm phẩy hoặc dấu xuống dòng
    const currentItems = rawCurrent
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    const lowerSug = trimmedSug.toLowerCase();
    const existingIndex = currentItems.findIndex((item) => item.toLowerCase() === lowerSug);

    let nextItems: string[];
    if (existingIndex >= 0) {
      // Đã chọn -> Bỏ chọn (toggle off)
      nextItems = currentItems.filter((_, i) => i !== existingIndex);
    } else {
      // Chưa chọn -> Thêm vào danh sách (toggle on)
      nextItems = [...currentItems, trimmedSug];
    }

    handleAnswerChange(idx, nextItems.join(', '));
  };

  // Tự động tạo tiêu đề bài đăng hấp dẫn chuẩn sàn TMĐT từ thông tin & khảo sát
  const buildSmartProductTitle = (): string => {
    const selectedCat = backendCategories.find(c => c.id === selectedCategoryId);
    const selectedItm = backendItems.find(i => i.id === selectedItemId);
    const itmName = selectedItm?.name || selectedCat?.name || 'Sản phẩm';
    const brandName = brand?.trim() || '';
    const modelName = model?.trim() || '';

    // Trích xuất thông số cốt lõi từ câu trả lời thông số kỹ thuật (câu 4) hoặc ảnh
    let keySpec = '';
    const answer4 = [questionAnswers[3], questionAnswers[4], questionAnswers[5]].filter(Boolean).join(', ').trim();
    if (answer4) {
      const specMatch = answer4.match(/\b(\d+(?:[\.,]\d+)?\s*(?:l|lít|kg|w|watt|inch|hp|btu|4k|qled|oled|inverter|cửa ngang|cửa trước|nắp gài|ngăn đá dưới))\b/i);
      if (specMatch) {
        keySpec = specMatch[0].toUpperCase();
      } else {
        const firstWords = answer4.split(/[,;\n]/)[0].trim();
        if (firstWords.length <= 25) {
          keySpec = firstWords;
        }
      }
    }

    return [itmName, brandName, modelName, keySpec].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  };

  // =========================================================================
  // Gợi ý tiêu đề bài đăng bằng AI (-1 credit AI)
  // =========================================================================
  const handleSuggestTitleWithAi = async () => {
    if ((credits?.chatCredits ?? 0) < 1) {
      showToast(lang === 'vi'
        ? 'Bạn đã hết lượt dùng AI chat (cần 1 credit). Vui lòng nạp thêm credit để AI gợi ý tiêu đề.'
        : 'Insufficient AI Chat credits. Please top up to use AI title suggestion.');
      return;
    }
    if (!postId) {
      const smartTitle = buildSmartProductTitle();
      setTitle(smartTitle);
      return;
    }

    setIsSuggestingTitle(true);
    try {
      const contextInfo = [
        brand ? `Hãng: ${brand}` : '',
        model ? `Model: ${model}` : '',
        itemCondition ? `Tình trạng: ${itemCondition}` : '',
        aiVisualReport ? `Ngoại quan: ${aiVisualReport.slice(0, 100)}` : ''
      ].filter(Boolean).join(', ');

      const res = await postService.suggestTitle(postId, contextInfo);
      if (res && res.title) {
        setTitle(res.title);
        await loadCredits();
        showToast(lang === 'vi' ? 'Đã tạo tiêu đề gợi ý từ AI (-1 credit)!' : 'Generated title suggestion with AI (-1 credit)!');
      } else {
        const smartTitle = buildSmartProductTitle();
        setTitle(smartTitle);
      }
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg.toLowerCase().includes('insufficient') || errMsg.toLowerCase().includes('credit')) {
        showToast(lang === 'vi' ? 'Bạn đã hết lượt dùng AI chat (hết credit).' : 'Insufficient AI chat credits.');
        await loadCredits();
      } else {
        // Fallback to client-side smart title generator
        const smartTitle = buildSmartProductTitle();
        setTitle(smartTitle);
        showToast(lang === 'vi' ? 'Không thể kết nối AI, đã tạo tiêu đề mẫu từ thông tin sẵn có.' : 'Used template title.');
      }
    } finally {
      setIsSuggestingTitle(false);
    }
  };

  // Tự động tổng hợp bài mô tả sản phẩm hoàn chỉnh, kết hợp cả ngoại quan từ ảnh và khảo sát thực tế
  const buildSmartProductDescription = (): string => {
    const sections: string[] = [];

    // 1. Ngoại hình & Thiết kế thực tế (Được AI Vision nhận diện từ ảnh chụp)
    if (aiVisualReport && aiVisualReport.trim()) {
      sections.push('**Ngoại hình & Thiết kế thực tế:**\n' + aiVisualReport.trim());
    }

    // 2. Thông số cơ bản (không đưa giá lúc mua vào mô tả bài đăng)
    const basicSpecs: string[] = [];
    if (brand && brand.trim()) basicSpecs.push(`• Thương hiệu: ${brand.trim()}`);
    if (model && model.trim()) basicSpecs.push(`• Model: ${model.trim()}`);
    if (purchaseYear) {
      if (purchaseTimeNote && purchaseTimeNote.trim()) {
        basicSpecs.push(`• Thời gian mua: Năm ${purchaseYear} (${purchaseTimeNote.trim()})`);
      } else {
        basicSpecs.push(`• Năm mua: ${purchaseYear}`);
      }
    } else if (purchaseTimeNote && purchaseTimeNote.trim()) {
      basicSpecs.push(`• Khoảng thời gian mua: ${purchaseTimeNote.trim()}`);
    }

    if (basicSpecs.length > 0) {
      sections.push('**Thông số cơ bản:**\n' + basicSpecs.join('\n'));
    }

    // 3. Hiện trạng sử dụng thực tế (Chuyển đổi câu hỏi thành tiêu đề tự nhiên, loại bỏ dấu ? thô sơ)
    const answerLines: string[] = [];
    effectiveQuestions.forEach((q, idx) => {
      const ans = questionAnswers[idx]?.trim();
      if (!ans) return;
      const parsed = parseQuestionItem(q, idx);

      let naturalLabel = parsed.label;
      const lower = naturalLabel.toLowerCase();
      if (lower.includes('tần suất') || lower.includes('mức độ sử dụng')) {
        naturalLabel = 'Tần suất & mức độ sử dụng';
      } else if (lower.includes('ngoại quan') || lower.includes('phụ kiện')) {
        naturalLabel = 'Hiện trạng ngoại quan & phụ kiện';
      } else if (lower.startsWith('thông số kỹ thuật')) {
        naturalLabel = 'Thông số kỹ thuật & công năng';
      } else if (lower.includes('hoạt động') || lower.includes('vận hành') || lower.includes('bảo hành') || lower.includes('sửa chữa')) {
        naturalLabel = 'Tình trạng máy móc & bảo hành';
      } else {
        naturalLabel = naturalLabel.replace(/^(\d+[\.\)]\s*|\*\*)/, '').replace(/\s+(?:là\s+bao\s+nhiêu|khoảng\s+bao\s+nhiêu|bao\s+nhiêu|như\s+thế\s+nào)[^?]*\??$/i, '').replace(/(\*\*|\?)\s*$/, '').trim();
      }

      if (hasCompletePackageDimensions() && /^kích\s*thước$/i.test(naturalLabel)) {
        return;
      }

      answerLines.push(`• ${naturalLabel}: ${ans}`);
    });

    if (answerLines.length > 0) {
      sections.push('**Hiện trạng thực tế từ người bán:**\n' + answerLines.join('\n'));
    }

    const shippingBlock = formatShippingSpecsMarkdown();
    if (shippingBlock) {
      sections.push(shippingBlock);
    }

    return sections.join('\n\n').trim();
  };

  const handleApplyAnswersToDescription = () => {
    if (answeredCount === 0 && !aiVisualReport) {
      showToast(lang === 'vi' ? 'Vui lòng điền câu trả lời cho ít nhất một câu hỏi trước khi áp dụng.' : 'Please answer at least one question before applying.');
      return;
    }
    setIsApplyingAnswers(true);
    const fullSmartDesc = buildSmartProductDescription();
    if (fullSmartDesc) {
      setDescription(fullSmartDesc);
      setTitle(buildSmartProductTitle());
      setApplySuccessNotice(lang === 'vi' ? 'Đã tổng hợp đầy đủ ngoại hình và hiện trạng vào ô Mô tả bên dưới!' : 'Updated complete visual and condition details into description below!');
      setTimeout(() => setApplySuccessNotice(null), 4000);
    }
    setIsApplyingAnswers(false);
  };

  const handleSendAnswersToAi = async () => {
    if (answeredCount === 0) {
      showToast(lang === 'vi' ? 'Vui lòng điền câu trả lời cho ít nhất một câu hỏi trước khi gửi cho AI.' : 'Please answer at least one question before sending to AI.');
      return;
    }
    if (!sessionId || !postId) {
      handleApplyAnswersToDescription();
      return;
    }

    if ((credits?.chatCredits ?? 0) < 1) {
      showToast(lang === 'vi' ? 'Bạn đã hết lượt dùng AI hoàn thiện mô tả (cần 1 credit chat). Vui lòng nạp thêm credit.' : 'Out of AI chat credits.');
      return;
    }

    setIsSubmittingAnswersToAi(true);
    const formattedAnswers = effectiveQuestions
      .map((q, idx) => {
        const ans = questionAnswers[idx]?.trim();
        if (!ans) return null;
        const parsed = parseQuestionItem(q, idx);
        return `${parsed.label}: ${ans}`;
      })
      .filter(Boolean)
      .join(', ');

    const basicInfoParts: string[] = [];
    if (brand && brand.trim()) basicInfoParts.push(`Thương hiệu: ${brand.trim()}`);
    if (model && model.trim()) basicInfoParts.push(`Model: ${model.trim()}`);
    if (purchaseYear) {
      if (purchaseTimeNote && purchaseTimeNote.trim()) {
        basicInfoParts.push(`Thời gian mua: Năm ${purchaseYear} (${purchaseTimeNote.trim()})`);
      } else {
        basicInfoParts.push(`Năm mua: ${purchaseYear}`);
      }
    } else if (purchaseTimeNote && purchaseTimeNote.trim()) {
      basicInfoParts.push(`Khoảng thời gian mua: ${purchaseTimeNote.trim()}`);
    }
    if (typeof shippingWeight === 'number' && shippingWeight >= 1) {
      basicInfoParts.push(
        `Trọng lượng kiện hàng thực tế: ${(shippingWeight / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg (${shippingWeight} g)`
      );
    }
    if (hasCompletePackageDimensions()) {
      basicInfoParts.push(
        `Kích thước kiện hàng thực tế (Dài × Rộng × Cao): ${shippingLength} × ${shippingWidth} × ${shippingHeight} cm (${canDisassemble ? 'có thể tháo rời linh kiện khi đóng gói' : 'nguyên khối'})`
      );
    }

    const basicStr = basicInfoParts.length > 0 ? `Thông tin sản phẩm: ${basicInfoParts.join(', ')}.\n` : '';
    const visualStr = aiVisualReport ? `Ghi nhận ngoại quan từ ảnh chụp: ${aiVisualReport}.\n` : '';
    const surveyStr = formattedAnswers ? `Khảo sát hiện trạng thực tế từ người bán: ${formattedAnswers}.\n` : '';
    const instructionStr = `Yêu cầu biên tập: Chỉ dùng dữ kiện đã cung cấp, giữ nguyên lỗi và vết trầy đã biết. Nếu đã có trọng lượng và kích thước kiện hàng thực tế, hãy dùng đúng số đo Dài × Rộng × Cao bằng cm đó, tuyệt đối không viết thêm dòng kích thước ước lượng chung chung gây mâu thuẫn. Viết mô tả súc tích, kết câu trọn vẹn, không viết dở dang. Hãy trình bày gồm đoạn mở đầu giới thiệu và các gạch đầu dòng thông số, hiện trạng thực tế từ các câu trả lời trên.`;
    const promptMessage = `${basicStr}${visualStr}${surveyStr}${instructionStr}`.trim();

    try {
      // Gửi trực tiếp promptMessage qua finalizeChat để AI biên tập mô tả và tiêu đề, trừ 1 credit chat
      const finalizeRes = isSessionCompleted ? await postService.regenerateChat(sessionId, promptMessage) : await postService.finalizeChat(sessionId, promptMessage).catch((e: any) => (e?.status === 409 || String(e?.message || '').toLowerCase().includes('already completed')) ? postService.regenerateChat(sessionId, promptMessage) : Promise.reject(e));
      const reply = finalizeRes?.description || (finalizeRes as any)?.message || '';

      if (reply) {
        let cleanedReply = cleanDescriptionFromQuestionTemplate(reply);
        cleanedReply = trimDanglingAiSentences(cleanedReply);

        // Kiểm tra xem bài viết AI đã bao gồm thông tin khảo sát chưa
        // Nếu AI chỉ viết được đoạn mở đầu rồi bị ngắt hoặc cạn token (chưa có phần thông số/hiện trạng khảo sát)
        const hasDetailedSections = /(thông số|hiện trạng|tình trạng thực tế|cam kết)/i.test(cleanedReply) && cleanedReply.length > 350;

        if (!hasDetailedSections && answeredCount > 0) {
          const introParagraph = cleanedReply || '';
          const supplementarySections: string[] = [];
          if (introParagraph) {
            supplementarySections.push(introParagraph);
          }

          // Thông số cơ bản
          const basicSpecs: string[] = [];
          if (brand && brand.trim()) basicSpecs.push(`• Thương hiệu: ${brand.trim()}`);
          if (model && model.trim()) basicSpecs.push(`• Model: ${model.trim()}`);
          if (purchaseYear) {
            if (purchaseTimeNote && purchaseTimeNote.trim()) {
              basicSpecs.push(`• Thời gian mua: Năm ${purchaseYear} (${purchaseTimeNote.trim()})`);
            } else {
              basicSpecs.push(`• Năm mua: ${purchaseYear}`);
            }
          } else if (purchaseTimeNote && purchaseTimeNote.trim()) {
            basicSpecs.push(`• Khoảng thời gian mua: ${purchaseTimeNote.trim()}`);
          }
          if (basicSpecs.length > 0 && !introParagraph.includes('Thương hiệu:')) {
            supplementarySections.push('**Thông số cơ bản:**\n' + basicSpecs.join('\n'));
          }

          // Hiện trạng thực tế từ khảo sát người dùng
          const answerLines: string[] = [];
          effectiveQuestions.forEach((q, idx) => {
            const ans = questionAnswers[idx]?.trim();
            if (!ans) return;
            const parsed = parseQuestionItem(q, idx);
            let naturalLabel = parsed.label;
            const lower = naturalLabel.toLowerCase();
            if (lower.includes('tần suất') || lower.includes('mức độ sử dụng')) {
              naturalLabel = 'Tần suất & mức độ sử dụng';
            } else if (lower.includes('ngoại quan') || lower.includes('phụ kiện')) {
              naturalLabel = 'Hiện trạng ngoại quan & phụ kiện';
            } else if (lower.startsWith('thông số kỹ thuật')) {
              naturalLabel = 'Thông số kỹ thuật & công năng';
            } else if (lower.includes('hoạt động') || lower.includes('vận hành') || lower.includes('bảo hành') || lower.includes('sửa chữa')) {
              naturalLabel = 'Tình trạng máy móc & bảo hành';
            } else {
              naturalLabel = naturalLabel.replace(/^(\d+[\.\)]\s*|\*\*)/, '').replace(/\s+(?:là\s+bao\s+nhiêu|khoảng\s+bao\s+nhiêu|bao\s+nhiêu|như\s+thế\s+nào)[^?]*\??$/i, '').replace(/(\*\*|\?)\s*$/, '').trim();
            }
            if (hasCompletePackageDimensions() && /^kích\s*thước$/i.test(naturalLabel)) {
              return;
            }
            answerLines.push(`• ${naturalLabel}: ${ans}`);
          });

          if (answerLines.length > 0) {
            supplementarySections.push('**Hiện trạng thực tế từ người bán:**\n' + answerLines.join('\n'));
          }


          cleanedReply = supplementarySections.join('\n\n').trim();
        }

        setDescription(upsertShippingBlockInDescription(cleanedReply));
        const generatedTitle = (finalizeRes as any)?.title;
        if (generatedTitle && generatedTitle.trim()) {
          setTitle(generatedTitle.trim());
        } else {
          setTitle(buildSmartProductTitle());
        }
        setIsSessionCompleted(true);
        // Tải lại số dư credit ngay lập tức để cập nhật số lượt còn lại trên UI
        await loadCredits();
        setApplySuccessNotice(lang === 'vi' ? 'Trợ lý AI đã tổng hợp xong tiêu đề & mô tả (-1 credit AI)!' : 'AI generated engaging title and sales description below!');
        setTimeout(() => setApplySuccessNotice(null), 5000);
      } else {
        handleApplyAnswersToDescription();
      }
    } catch (err: any) {
      console.warn('Lỗi AI hoàn thiện mô tả:', err);
      if (err?.message?.toLowerCase().includes('insufficient') || err?.message?.toLowerCase().includes('credit')) {
        showToast(lang === 'vi' ? 'Bạn đã hết lượt dùng AI hoàn thiện mô tả (hết credit chat). Vui lòng nạp thêm credit.' : 'Out of AI credits.');
        await loadCredits();
      } else {
        handleApplyAnswersToDescription();
      }
    } finally {
      setIsSubmittingAnswersToAi(false);
    }
  };

  const [isRegeneratingAi, setIsRegeneratingAi] = useState(false);

  const handleRegenerateWithAi = async () => {
    if (!sessionId) {
      showToast(lang === 'vi' ? 'Chưa có phiên hội thoại AI để viết lại.' : 'No active AI session to regenerate.');
      return;
    }
    if ((credits?.chatCredits ?? 0) < 1) {
      showToast(lang === 'vi' ? 'Bạn đã hết lượt dùng AI (cần 1 credit chat). Vui lòng nạp thêm credit.' : 'Out of AI chat credits.');
      return;
    }

    setIsRegeneratingAi(true);
    try {
      const res = await aiChatService.regenerate(sessionId);
      const newDesc = res?.description || (res as any)?.message || '';
      if (newDesc) {
        let cleaned = cleanDescriptionFromQuestionTemplate(newDesc);
        cleaned = trimDanglingAiSentences(cleaned);
        setDescription(cleaned);
      }
      const newTitle = (res as any)?.title;
      if (newTitle && newTitle.trim()) {
        setTitle(newTitle.trim());
      }
      await loadCredits();
      setApplySuccessNotice(lang === 'vi' ? 'Đã viết lại bài mô tả & tiêu đề mới bằng AI (-1 credit)!' : 'AI regenerated new title and description!');
      setTimeout(() => setApplySuccessNotice(null), 5000);
    } catch (err: any) {
      console.warn('Lỗi AI viết lại bản nháp:', err);
      showToast(err?.message || (lang === 'vi' ? 'Không thể viết lại bản nháp bằng AI' : 'Failed to regenerate with AI'));
    } finally {
      setIsRegeneratingAi(false);
    }
  };

  const [userChatCount, setUserChatCount] = useState<number>(0);
  const [isSessionCompleted, setIsSessionCompleted] = useState<boolean>(false);

  // Step Loading States
  const [isInitializingPost, setIsInitializingPost] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isAcceptingDescription, setIsAcceptingDescription] = useState(false);
  const [descriptionAccepted, setDescriptionAccepted] = useState(false);

  // AI Chat & Finalize states in Step 2
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'ai' | 'user'; text: string; time: string }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [isFinalizingChat, setIsFinalizingChat] = useState(false);

  // AI Valuation in Step 4
  const [valuationInputError, setValuationInputError] = useState(false);
  const [isEstimatingPrice, setIsEstimatingPrice] = useState(false);
  const [valuationResult, setValuationResult] = useState<AiPriceEstimationResponse | null>(null);
  const [valuationHistory, setValuationHistory] = useState<any[]>([]);
  const [showValuationHistory, setShowValuationHistory] = useState(false);
  const [valuationRequestId, setValuationRequestId] = useState<string>('');

  // Submit in Step 5
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);
  const [submitResult, setSubmitResult] = useState<PostSubmitResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showNoCreditsModal, setShowNoCreditsModal] = useState(false);
  const [showNoValuationModal, setShowNoValuationModal] = useState(false);
  const [mismatchType, setMismatchType] = useState<'item' | 'brand' | null>(null);
  const [detectedBrand, setDetectedBrand] = useState<string>('');
  const [imageMismatchReason, setImageMismatchReason] = useState<string | null>(null);
  const [showMismatchModal, setShowMismatchModal] = useState<boolean>(false);
  const [showAiScanConfirmModal, setShowAiScanConfirmModal] = useState<boolean>(false);

  // Pre-Listing High Value Inspection Policy & Workflow Modal
  const [highValueThreshold, setHighValueThreshold] = useState<number | null>(null);
  const requiresPreListingInspection = highValueThreshold !== null && finalPriceVnd > highValueThreshold;
  const needsListingCreditToSubmit =
    highValueThreshold !== null && !requiresPreListingInspection && credits !== null && credits.postCredits < 1;
  const [isPreListingWorkflowOpen, setIsPreListingWorkflowOpen] = useState<boolean>(false);
  const [preListingOrderId, setPreListingOrderId] = useState<string | null>(null);
  const [preListingNextAction, setPreListingNextAction] = useState<string | null>(null);

  // Load high value inspection policy on mount
  useEffect(() => {
    let isMounted = true;
    inspectorService
      .getHighValueInspectionPolicy()
      .then((policy) => {
        if (isMounted && policy && typeof policy.thresholdPrice === 'number' && policy.thresholdPrice > 0) {
          setHighValueThreshold(policy.thresholdPrice);
        }
      })
      .catch((err) => {
        console.warn('Failed to load high value inspection policy:', err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Xử lý yêu cầu thoát/hủy đăng bài: Chặn khi đang đăng bài và mở cảnh báo xác nhận
  const handleRequestCancel = () => {
    if (isSubmittingPost) {
      showToast(lang === 'vi' ? 'Hệ thống đang tiến hành đăng bài, vui lòng không quay lại lúc này!' : 'Post submission in progress, please do not leave!');
      return;
    }
    // Nếu người dùng đã nhập thông tin hoặc đang ở Bước 2+ hoặc đã có postId
    if (postId || currentStep > 1 || photoPreviews.length > 0 || title.trim() || description.trim()) {
      setIsConfirmExitModalOpen(true);
    } else {
      handleCancelCreation();
    }
  };

  // Chặn phím Back trình duyệt (popstate) và reload tab (beforeunload) khi đang đăng bài
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSubmittingPost || (!submitResult && (postId || currentStep > 1 || photoPreviews.length > 0))) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };

    const handlePopState = () => {
      if (isSubmittingPost) {
        window.history.pushState(null, '', window.location.href);
        showToast(
          lang === 'vi'
            ? 'Hệ thống đang tiến hành đăng bài, vui lòng không quay lại lúc này!'
            : 'Submitting post, please do not go back!'
        );
        return;
      }

      if (currentStep > 1) {
        window.history.pushState(null, '', window.location.href);
        showToast(
          lang === 'vi'
            ? 'Quy trình đăng bài không cho phép quay lại bước trước!'
            : 'Cannot go back to the previous step in listing process!'
        );
        return;
      }

      if (!submitResult && (postId || photoPreviews.length > 0)) {
        window.history.pushState(null, '', window.location.href);
        setIsConfirmExitModalOpen(true);
      }
    };

    window.history.pushState(null, '', window.location.href);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isSubmittingPost, postId, currentStep, photoPreviews.length, submitResult, lang]);

  // Load Seller Credits
  const loadCredits = async (showFeedback?: boolean | unknown) => {
    const isExplicit = showFeedback === true;
    setIsLoadingCredits(true);
    try {
      const res = await sellerCreditService.getCredits();
      if (res) {
        setCredits(res);
        if (isExplicit) {
          showToast(
            lang === 'vi'
              ? `Đã làm mới số dư Credit: ${res.postCredits ?? 0} Đăng bài · ${res.valuationCredits ?? 0} Định giá AI · ${res.chatCredits ?? 0} Chat AI`
              : `Credits refreshed: ${res.postCredits ?? 0} Listing · ${res.valuationCredits ?? 0} Valuation · ${res.chatCredits ?? 0} Chat`
          );
        }
      }
    } catch (err) {
      console.warn('Không tải được số dư credit:', err);
      if (isExplicit) {
        showToast(lang === 'vi' ? 'Không thể tải lại số dư credit lúc này.' : 'Failed to reload credits.');
      }
    } finally {
      setIsLoadingCredits(false);
    }
  };

  const handleCheckCreditsManual = () => {
    loadCredits(true);
  };

  useEffect(() => {
    loadCredits();
  }, []);

  // Sync real-time when userCredits prop updates from App.tsx (e.g. after purchasing in TopUpModal)
  useEffect(() => {
    if (userCredits) {
      setCredits({
        postCredits: userCredits.postCredits ?? 0,
        valuationCredits: userCredits.valuationCredits ?? 0,
        chatCredits: userCredits.chatCredits ?? 0,
      });
    }
  }, [userCredits]);

  // Real-time listener: window focus, tab visibility, and custom event seller_credits_updated
  useEffect(() => {
    const handleCreditsEvent = (e: any) => {
      if (e?.detail) {
        setCredits({
          postCredits: e.detail.postCredits ?? 0,
          valuationCredits: e.detail.valuationCredits ?? 0,
          chatCredits: e.detail.chatCredits ?? 0,
        });
      }
      loadCredits();
    };

    const handleFocusOrVisible = () => {
      loadCredits();
    };

    window.addEventListener('seller_credits_updated', handleCreditsEvent);
    window.addEventListener('focus', handleFocusOrVisible);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadCredits();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('seller_credits_updated', handleCreditsEvent);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);


  // Load Categories on mount
  useEffect(() => {
    setIsLoadingCategories(true);
    categoryService.getCategories()
      .then((catList) => {
        if (Array.isArray(catList) && catList.length > 0) {
          setBackendCategories(catList);
          setSelectedCategoryId((prev) => {
            if (prev) return prev;
            if (initialDraft?.categoryId) return initialDraft.categoryId;
            if (initialDraft?.category) {
              const matched = catList.find(c => c.name.toLowerCase() === (initialDraft.category as string).toLowerCase());
              if (matched) return matched.id;
            }
            return catList[0].id;
          });
        }
      })
      .catch((err) => console.error('Lỗi tải danh mục:', err))
      .finally(() => setIsLoadingCategories(false));
  }, [initialDraft?.categoryId, initialDraft?.category]);

  // Load Items when category changes
  useEffect(() => {
    if (selectedCategoryId) {
      setIsLoadingItems(true);
      itemService.getItemsByCategory(selectedCategoryId)
        .then((itemList) => {
          const selectableList = (Array.isArray(itemList) ? itemList : []).filter(i => i.selectable !== false);
          if (selectableList.length > 0) {
            setBackendItems(selectableList);
            setSelectedItemId((prev) => {
              if (initialDraft?.itemId && selectableList.some(i => i.id === initialDraft.itemId)) {
                return initialDraft.itemId;
              }
              if (prev && selectableList.some(i => i.id === prev)) {
                return prev;
              }
              return '';
            });
          } else {
            setBackendItems([]);
            setSelectedItemId('');
          }
        })
        .catch((err) => console.error('Lỗi tải items:', err))
        .finally(() => setIsLoadingItems(false));
    }
  }, [selectedCategoryId, initialDraft?.itemId]);

  // Load toàn bộ sản phẩm trên hệ thống để phục vụ tìm kiếm nhanh (Tự động điền danh mục & thiết bị)
  useEffect(() => {
    setIsLoadingAllItems(true);
    itemService.getItems()
      .then((items) => {
        if (Array.isArray(items) && items.length > 0) {
          setAllItems(items.filter(i => i.selectable !== false));
        }
      })
      .catch((err) => console.warn('Lỗi tải toàn bộ danh mục sản phẩm:', err))
      .finally(() => setIsLoadingAllItems(false));
  }, []);

  // Hàm loại bỏ dấu tiếng Việt để tìm kiếm sản phẩm thông minh không phân biệt dấu
  const removeVietnameseAccents = (str: string): string => {
    return (str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim();
  };

  // Danh sách sản phẩm được lọc theo từ khóa tìm kiếm
  const filteredProducts = useMemo(() => {
    const q = removeVietnameseAccents(productSearchQuery);
    if (!q) {
      // Khi chưa gõ từ khóa, gợi ý 15 sản phẩm phổ biến nhất
      return allItems.slice(0, 15).map((item) => {
        const cat = backendCategories.find((c) => c.id === item.categoryId);
        return {
          ...item,
          categoryName: cat?.name || 'Đồ gia dụng',
        };
      });
    }

    return allItems
      .filter((item) => {
        const cat = backendCategories.find((c) => c.id === item.categoryId);
        const nameNorm = removeVietnameseAccents(item.name);
        const catNorm = removeVietnameseAccents(cat?.name || '');
        const descNorm = removeVietnameseAccents(item.description || '');
        return nameNorm.includes(q) || catNorm.includes(q) || descNorm.includes(q);
      })
      .map((item) => {
        const cat = backendCategories.find((c) => c.id === item.categoryId);
        return {
          ...item,
          categoryName: cat?.name || 'Đồ gia dụng',
        };
      })
      .slice(0, 30);
  }, [allItems, backendCategories, productSearchQuery]);

  // Khi chọn sản phẩm từ ô tìm kiếm: TỰ ĐỘNG ĐIỀN CẢ DANH MỤC VÀ SẢN PHẨM
  const handleSelectProductFromSearch = (item: ItemBackend & { categoryName?: string }) => {
    setSelectedCategoryId(item.categoryId);
    setSelectedItemId(item.id);
    setProductSearchQuery(item.name);
    setIsProductSearchOpen(false);

    // Đảm bảo item xuất hiện ngay trong backendItems
    setBackendItems((prev) => {
      if (prev.some((i) => i.id === item.id)) return prev;
      return [item, ...prev];
    });

    const catName = item.categoryName || backendCategories.find((c) => c.id === item.categoryId)?.name || '';
    showToast(lang === 'vi' ? `Đã tự động chọn: ${item.name} (${catName})` : `Selected: ${item.name} (${catName})`);
  };

  const handleClearProductSearch = () => {
    setProductSearchQuery('');
    setIsProductSearchOpen(true);
  };

  // Đồng bộ ô tìm kiếm khi sản phẩm được chọn từ dropdown hoặc tải bản nháp
  useEffect(() => {
    if (selectedItemId && allItems.length > 0) {
      const found = allItems.find((i) => i.id === selectedItemId);
      if (found && !isProductSearchOpen && !productSearchQuery) {
        setProductSearchQuery(found.name);
      }
    }
  }, [selectedItemId, allItems, isProductSearchOpen, productSearchQuery]);

  // Handle Photo File selection (multi-file or single-file)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? (Array.from(e.target.files) as File[]) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = 6 - photoPreviews.length;
    const toAdd: File[] = files.slice(0, remainingSlots > 0 ? remainingSlots : 0);

    const newPreviews = toAdd.map((f: File) => URL.createObjectURL(f));
    setPhotoFiles((prev) => {
      const next = new Map(prev);
      toAdd.forEach((file, index) => next.set(newPreviews[index], file));
      return next;
    });
    setPhotoPreviews((prev) => [...prev, ...newPreviews]);
    setPhotoUploadIssues((prev) => prev.filter((issue) => issue.previewUrl));
  };

  const handleRemovePhoto = (idx: number) => {
    const removedPreview = photoPreviews[idx];
    setPhotoPreviews((prev) => prev.filter((_, i) => i !== idx));
    setPhotoFiles((prev) => {
      const next = new Map(prev);
      next.delete(removedPreview);
      return next;
    });
    setPhotoUploadIssues((prev) => prev.filter((issue) => issue.previewUrl && issue.previewUrl !== removedPreview));
  };

  const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > maxVideoSizeMb * 1024 * 1024) {
      showToast(lang === 'vi' ? `Video không được vượt quá ${maxVideoSizeMb}MB theo cấu hình hệ thống` : `Video must not exceed ${maxVideoSizeMb}MB`);
      return;
    }
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));

    // Upload video directly via mediaService.uploadVideo
    setIsUploadingVideo(true);
    try {
      const res = await mediaService.uploadVideo(file, 'listings/videos');
      if (res?.url) {
        setUploadedVideoUrl(res.url);
        showToast(lang === 'vi' ? 'Tải video thực tế sản phẩm thành công!' : 'Product video uploaded!');
      }
    } catch (err: any) {
      console.warn('Video upload error:', err);
      const errMsg = err?.message || '';
      // Tự động đồng bộ nếu BE trả về lỗi dung lượng cụ thể (ví dụ: "Dung lượng video vượt quá giới hạn tối đa cho phép (X MB)")
      const match = errMsg.match(/(\d+)\s*(?:MB|byte|bytes)/i);
      if (match) {
        const detectedMb = match[0].toLowerCase().includes('byte')
          ? Math.round(Number(match[1]) / (1024 * 1024))
          : Number(match[1]);
        if (detectedMb > 0 && detectedMb !== maxVideoSizeMb) {
          setMaxVideoSizeMb(detectedMb);
          try {
            sessionStorage.setItem('secondlife_max_video_size_mb', String(detectedMb));
          } catch { }
        }
      }
      showToast(errMsg || (lang === 'vi' ? 'Không thể tải video lên máy chủ' : 'Failed to upload video'));
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleRemoveVideo = () => {
    setVideoFile(null);
    setVideoPreviewUrl(null);
    setUploadedVideoUrl(null);
  };

  // Keep the preview associated with each submitted file for indexed API errors.
  const prepareImageUploads = async () => {
    const uploads: { previewUrl: string; file: Blob }[] = [];
    for (const previewUrl of photoPreviews.slice(0, 6)) {
      const file = photoFiles.get(previewUrl);
      if (file) {
        uploads.push({ previewUrl, file });
      } else if (/^https?:\/\//i.test(previewUrl)) {
        try {
          const res = await fetch(previewUrl);
          if (res.ok) uploads.push({ previewUrl, file: await res.blob() });
        } catch {
          // ignore fetch fail
        }
      }
    }
    return uploads;
  };

  // =========================================================================
  // STEP 1: Init Post (POST /api/v1/posts/init with multipart/form-data)
  // =========================================================================
  const validateStep1 = (): boolean => {
    setHasSubmittedStep1(true);

    if (categoryError) {
      showToast(categoryError);
      const el = document.getElementById('category-select') || document.querySelector('select');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return false;
    }

    if (itemError) {
      showToast(itemError);
      const el = document.getElementById('item-select') || document.querySelectorAll('select')[1];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return false;
    }

    if (brandError) {
      showToast(brandError);
      const el = document.getElementById('brand-input') || document.querySelector('input[placeholder*="Philips"], input[placeholder*="Hãng"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return false;
    }

    if (purchaseDateError) {
      showToast(purchaseDateError);
      const el = document.getElementById('purchase-date-input') || document.getElementById('purchase-date-text-input');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return false;
    }

    if (originalPriceError) {
      showToast(originalPriceError);
      const el = document.getElementById('original-price-input') || document.querySelector('input[inputmode="numeric"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return false;
    }

    if (isLengthLessThanWidth) {
      showToast(
        lang === 'vi'
          ? 'Kích thước kiện hàng không hợp lệ: Chiều dài phải lớn hơn hoặc bằng chiều rộng (Dài ≥ Rộng).'
          : 'Invalid package dimensions: Length must be greater than or equal to width.'
      );
      const el = document.getElementById('shipping-package-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    const hasValidWeight = typeof shippingWeight === 'number' && shippingWeight >= 1;
    const hasValidDims = hasCompletePackageDimensions();
    if (!hasValidWeight || !hasValidDims || (catalog && !parcelIsValid)) {
      showToast(
        lang === 'vi'
          ? `Vui lòng nhập đầy đủ và hợp lệ trọng lượng (≥ 1 g) và kích thước kiện hàng giao hàng (≥ ${catalog?.minDimensionCm || 1} cm).`
          : `Please enter valid package weight (>= 1g) and dimensions (>= ${catalog?.minDimensionCm || 1} cm).`
      );
      const el = document.getElementById('shipping-package-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    if (catalog && city?.vehicles?.length && fitting.length === 0) {
      showToast(
        lang === 'vi'
          ? 'Không có loại xe Lalamove đủ tải trọng và kích thước cho kiện hàng tại điểm lấy hàng.'
          : 'No Lalamove vehicle fits this package at pickup location.'
      );
      const el = document.getElementById('shipping-package-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    if (photoError) {
      showToast(photoError);
      const el = document.getElementById('photos-section') || document.querySelector('input[type="file"]')?.parentElement;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    return true;
  };

  const handleRequestManualPost = () => {
    if (!validateStep1()) return;

    setStepTransitionWarning({
      targetStep: 2,
      title: lang === 'vi' ? 'Xác nhận chuyển sang bước 2' : 'Confirm Move to Step 2',
      stepName: lang === 'vi' ? 'Bước 2: Tự nhập tiêu đề & mô tả sản phẩm' : 'Step 2: Title & Description',
      warningMessage:
        lang === 'vi'
          ? 'Sau khi chuyển sang Bước 2, bạn sẽ KHÔNG THỂ quay lại Bước 1 để thay đổi danh mục hoặc chọn lại ảnh sản phẩm. Bạn có chắc chắn thông tin và ảnh đã chính xác?'
          : 'Once you proceed to Step 2, you will NOT be able to go back to Step 1 to change categories or photos. Are you sure you want to proceed?',
      confirmButtonText: lang === 'vi' ? 'Xác nhận & sang bước 2' : 'Confirm & Go to Step 2',
      onConfirm: () => {
        handleInitPost('manual');
      },
    });
  };

  const handleTriggerAiChat = () => {
    if (!validateStep1()) return;

    if (postId || initialDraft?.id) {
      setStepTransitionWarning({
        targetStep: 2,
        title: lang === 'vi' ? 'Xác nhận chuyển sang bước 2' : 'Confirm Move to Step 2',
        stepName: lang === 'vi' ? 'Bước 2: Hoàn thiện mô tả cùng trợ lý AI' : 'Step 2: AI Description & Chat',
        warningMessage:
          lang === 'vi'
            ? 'Sau khi chuyển sang Bước 2, bạn sẽ KHÔNG THỂ quay lại Bước 1 để thay đổi danh mục hoặc chọn lại ảnh sản phẩm. Bạn có chắc chắn muốn tiếp tục?'
            : 'Once you proceed to Step 2, you will NOT be able to go back to Step 1 to change categories or photos. Are you sure you want to proceed?',
        confirmButtonText: lang === 'vi' ? 'Xác nhận & sang bước 2' : 'Confirm & Go to Step 2',
        onConfirm: () => {
          handleInitPost('ai');
        },
      });
      return;
    }
    if ((credits?.chatCredits ?? 0) < 1) {
      showToast(lang === 'vi'
        ? 'Bạn đã hết lượt dùng AI chat (cần 1 credit). Vui lòng nạp thêm credit để quét hình ảnh sản phẩm.'
        : 'Insufficient AI Chat credits. Please top up to use AI visual scan.');
      return;
    }
    // Mở pop-up xác nhận để người dùng đối chiếu kỹ thông tin trước khi tiêu tốn credit
    setShowAiScanConfirmModal(true);
  };

  const handleInitPost = async (mode: 'ai' | 'manual' = 'ai') => {
    if (isInitializingPost || !validateStep1()) return;

    // Nếu bản nháp đã tồn tại (đã có postId hoặc initialDraft.id):
    // KHÔNG gọi postService.initPost nữa để tránh tạo bản nháp trùng lặp trong DB và xóa trắng mô tả của người dùng!
    if (postId || initialDraft?.id) {
      const activePostId = postId || initialDraft!.id;
      setPostId(activePostId);
      setInitMode(mode);
      setPostMode(mode);
      if (mode === 'ai') {
        setShowAiChatDrawer(true);
      }
      try {
        const savedMsg = localStorage.getItem(`post_ai_initial_msg_${activePostId}`);
        if (savedMsg) setAiInitialMessage(savedMsg);
        const savedReport = localStorage.getItem(`post_ai_visual_report_${activePostId}`);
        if (savedReport) setAiVisualReport(savedReport);
        const savedAns = localStorage.getItem(`post_question_answers_${activePostId}`);
        if (savedAns) {
          const parsed = JSON.parse(savedAns);
          if (parsed && typeof parsed === 'object') setQuestionAnswers(prev => ({ ...parsed, ...prev }));
        }
      } catch { }
      setCurrentStep(2);
      return;
    }

    if (mode === 'ai' && (credits?.chatCredits ?? 0) < 1) {
      showToast(lang === 'vi'
        ? 'Bạn đã hết lượt dùng AI chat (cần 1 credit). Vui lòng nạp thêm credit để AI quét ngoại hình và hỗ trợ mô tả sản phẩm.'
        : 'Insufficient AI Chat credits. Please top up to use AI visual scan.');
      return;
    }

    setInitMode(mode);
    setPostMode(mode);
    setShowAiChatDrawer(mode === 'ai');
    setIsInitializingPost(true);
    setPhotoUploadIssues([]);
    let uploadedPreviews: string[] = [];
    try {
      const uploads = await prepareImageUploads();
      uploadedPreviews = uploads.map(({ previewUrl }) => previewUrl);

      const initRes = await postService.initPost({
        categoryId: selectedCategoryId,
        itemId: selectedItemId || undefined,
        brand: brand?.trim() || undefined,
        model: model?.trim() || undefined,
        images: uploads.map(({ file }) => file),
        mode: mode
      });

      if (initRes && initRes.postId) {
        if (mode === 'ai') {
          // Re-fetch credits to reflect deduction of 1 AI_CHAT credit
          await loadCredits();
        }
        setPostId(initRes.postId);
        setSessionId(initRes.sessionId);
        const questionnaireTemplate = initRes.aiInitialMessage || '';
        const visualAssessment = initRes.aiDescription || '';
        setAiInitialMessage(questionnaireTemplate);
        setAiVisualReport(visualAssessment);
        try {
          if (questionnaireTemplate) {
            localStorage.setItem(`post_ai_initial_msg_${initRes.postId}`, questionnaireTemplate);
          }
          if (visualAssessment) {
            localStorage.setItem(`post_ai_visual_report_${initRes.postId}`, visualAssessment);
          }
        } catch { }

        // Auto-generate title from selections if empty
        const selectedCat = backendCategories.find(c => c.id === selectedCategoryId);
        const selectedItm = backendItems.find(i => i.id === selectedItemId);
        const defaultTitle = `${brand ? brand + ' ' : ''}${model ? model + ' ' : ''}${selectedItm?.name || selectedCat?.name || 'Sản phẩm gia dụng'}`.trim();
        if (!title.trim() && defaultTitle) {
          setTitle(defaultTitle);
        }

        // QUAN TRỌNG: Không tự ý nhồi nhận xét ảnh hay câu hỏi khảo sát vào ô mô tả sản phẩm.
        // Để trống để người bán tự viết hoặc bấm "Gửi AI Hoàn Thiện Mô Tả" sau khi trả lời khảo sát.
        setDescription('');

        setDraftPost({
          postId: initRes.postId,
          id: initRes.postId,
          title: defaultTitle,
          description: '',
          aiDescription: visualAssessment,
          descriptionAccepted: false,
          imageUrls: photoPreviews,
          status: 'DRAFT',
        });

        // Lưu metadata bài đăng vào cache để đảm bảo nhận diện đúng danh mục & thương hiệu
        const currentCatName = selectedCat?.name || '';
        const currentItmName = selectedItm?.name || '';
        const numOrig = typeof originalPriceVnd === 'number' && originalPriceVnd > 0 ? originalPriceVnd : Number(localStorage.getItem('temp_creating_original_price') || 0);
        if (numOrig > 0) {
          try {
            localStorage.setItem(`post_original_price_${initRes.postId}`, String(numOrig));
          } catch { }
        }
        if (purchaseDate) {
          try {
            localStorage.setItem(`post_purchase_date_${initRes.postId}`, purchaseDate);
          } catch { }
        }
        if (purchaseTimeNote && purchaseTimeNote.trim()) {
          try {
            localStorage.setItem(`post_purchase_time_note_${initRes.postId}`, purchaseTimeNote.trim());
          } catch { }
        }
        try {
          localStorage.setItem(`post_can_disassemble_${initRes.postId}`, String(canDisassemble));
        } catch { }
        savePostMetadata({
          postId: initRes.postId,
          categoryId: selectedCategoryId,
          itemId: selectedItemId,
          categoryName: currentCatName,
          itemName: currentItmName,
          category: currentItmName || currentCatName,
          brand: brand?.trim() || '',
          model: model?.trim() || '',
          purchaseYear,
          purchaseDate,
          purchaseTimeNote: purchaseTimeNote.trim() || undefined,
          originalPriceVnd: numOrig > 0 ? numOrig : undefined,
          canDisassemble
        });

        // Reset chat tracking
        setUserChatCount(0);
        setIsSessionCompleted(false);
        setQuestionAnswers({});

        // Initialize Chat messages with tailored questions
        // Use Backend AI's initial combined message directly
        let initialAiText = initRes.aiInitialMessage;
        if (!initialAiText) {
          initialAiText = lang === 'vi'
            ? `Chào bạn! Tôi là Trợ lý AI SecondLife. Đã nhận diện ${photoPreviews.length} ảnh của sản phẩm. Bạn vui lòng bổ sung thêm thông tin nhé.`
            : `Hello! I am SecondLife AI Assistant. Detected ${photoPreviews.length} photos. Please provide more details.`;
        }

        setChatMessages([
          {
            role: 'ai',
            text: initialAiText,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);

        setCurrentStep(2);
      } else {
        throw new Error('Hệ thống không trả về postId từ init');
      }
    } catch (err: any) {
      const issues = err instanceof ApiError ? getListingPhotoUploadIssues(err.errors, uploadedPreviews, err.status) : [];
      if (issues.length) {
        setShowAiChatDrawer(false);
        setPhotoUploadIssues(issues);
        const firstPhoto = photoPreviews.findIndex((previewUrl) => issues.some((issue) => issue.previewUrl === previewUrl));
        const targetId = firstPhoto >= 0 ? `listing-photo-${firstPhoto}` : 'photos-section';
        requestAnimationFrame(() => {
          document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return;
      }
      const errMsg = String(err?.message || '');
      if (errMsg.includes('HÌNH ẢNH KHÔNG KHỚP THƯƠNG HIỆU') || errMsg.includes('KHÔNG KHỚP THƯƠNG HIỆU')) {
        let detected = '';
        const match = errMsg.match(/\[DETECTED_BRAND:\s*([^\]]+)\]/);
        if (match) {
          detected = match[1].trim();
        }
        const cleanMsg = errMsg
          .replace(/^(Khởi tạo bài đăng thất bại:\s*)?HÌNH ẢNH KHÔNG KHỚP THƯƠNG HIỆU:\s*/i, '')
          .replace(/\[DETECTED_BRAND:[^\]]+\]\s*/g, '')
          .trim();
        setMismatchType('brand');
        setDetectedBrand(detected);
        setImageMismatchReason(cleanMsg);
        setShowMismatchModal(true);
        await loadCredits();
      } else if (errMsg.includes('HÌNH ẢNH KHÔNG KHỚP') || errMsg.includes('không khớp với loại') || errMsg.includes('CẢNH_BÁO_KHÔNG_KHỚP')) {
        const cleanMsg = errMsg
          .replace(/^(Khởi tạo bài đăng thất bại:\s*)?HÌNH ẢNH KHÔNG KHỚP(\s*LOẠI SẢN PHẨM)?:\s*/i, '')
          .trim();
        setMismatchType('item');
        setDetectedBrand('');
        setImageMismatchReason(cleanMsg);
        setShowMismatchModal(true);
        await loadCredits();
      } else if (errMsg.toLowerCase().includes('insufficient') || errMsg.toLowerCase().includes('credit')) {
        showToast(lang === 'vi' ? 'Bạn đã hết lượt dùng AI chat. Vui lòng nạp thêm credit để AI quét hình ảnh sản phẩm.' : 'Insufficient AI chat credits. Please top up.');
        await loadCredits();
      } else {
        showToast('Khởi tạo bài đăng thất bại: ' + (errMsg || 'Lỗi server'));
      }
    } finally {
      setIsInitializingPost(false);
      setInitMode(null);
    }
  };

  // =========================================================================
  // STEP 2: Chat with AI & Finalize (POST /api/v1/ai/chat & /finalize-chat)
  // =========================================================================
  const handleSendChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!chatInput.trim() || isSendingChat || !sessionId || !postId || isSessionCompleted) return;

    const userText = chatInput.trim();
    setChatInput('');
    setChatMessages((prev) => [
      ...prev,
      { role: 'user', text: userText, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    ]);
    setUserChatCount((prev) => prev + 1);
    setIsSendingChat(true);

    try {
      const res = await aiChatService.chat(userText, sessionId, postId);
      const reply = res?.reply || (res as any)?.message || (lang === 'vi' ? 'Đã ghi nhận thông tin sản phẩm của bạn.' : 'Noted your item details.');
      setChatMessages((prev) => [
        ...prev,
        { role: 'ai', text: reply, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
      ]);
      // Tự động gán mô tả nếu người dùng chưa nhập tay
      if (!description.trim() && reply) {
        setDescription(cleanDescriptionFromQuestionTemplate(reply));
      }
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      let displayError = 'Lỗi phản hồi AI: ' + (errMsg || 'Vui lòng thử lại.');
      if (errMsg.includes('Chat limit exceeded') || errMsg.includes('credit')) {
        displayError = 'Bạn đã sử dụng hết 5 tin nhắn miễn phí của bài đăng này. Vui lòng nạp thêm Chat Credit để tiếp tục hoặc bấm "Tiếp tục: Xác nhận mô tả" để tiến hành đăng bài.';
      } else if (errMsg.includes('completed') || errMsg.includes('Conflict')) {
        setIsSessionCompleted(true);
        displayError = 'Phiên hội thoại này đã được tổng hợp thành mô tả sản phẩm. Bạn có thể chỉnh sửa trực tiếp ở ô mô tả bên trên.';
      }
      setChatMessages((prev) => [
        ...prev,
        { role: 'ai', text: displayError, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
      ]);
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleFinalizeChatAndSync = async () => {
    if (!sessionId || !postId) return;
    setIsFinalizingChat(true);
    try {
      const finalizeRes = await postService.finalizeChat(sessionId);
      if (finalizeRes?.description) {
        setDescription(cleanDescriptionFromQuestionTemplate(finalizeRes.description));
      }
      setIsSessionCompleted(true);
      showToast(lang === 'vi' ? 'AI đã tổng hợp cuộc hội thoại và cập nhật mô tả thành công!' : 'AI summarized the chat into your description!');
    } catch (err: any) {
      showToast('Hoàn tất chat thất bại: ' + (err?.message || 'Lỗi kết nối'));
    } finally {
      setIsFinalizingChat(false);
    }
  };

  const handleGoToStep3 = async () => {
    let currentTitle = title.trim();
    let currentDesc = description.trim();

    // 1. Tự động sinh tiêu đề nếu người dùng chưa nhập
    if (!currentTitle) {
      const selectedCat = backendCategories.find(c => c.id === selectedCategoryId);
      const selectedItm = backendItems.find(i => i.id === selectedItemId);
      currentTitle = `${brand ? brand + ' ' : ''}${model ? model + ' ' : ''}${selectedItm?.name || selectedCat?.name || 'Sản phẩm gia dụng'}`.trim();
      setTitle(currentTitle);
    }

    // 1.5. Tự động tổng hợp đầy đủ ngoại hình từ ảnh và câu trả lời khảo sát vào mô tả nếu chưa có
    const currentAnsweredCount = (Object.values(questionAnswers) as string[]).filter((v) => v && typeof v === 'string' && v.trim().length > 0).length;
    if (!currentDesc && (currentAnsweredCount > 0 || aiVisualReport)) {
      currentDesc = buildSmartProductDescription();
      if (currentDesc) {
        setDescription(currentDesc);
      }
    }

    // 2. Tự động lấy mô tả từ tin nhắn AI gần nhất
    if (!currentDesc) {
      const lastAiMsg = [...chatMessages].reverse().find(m => m.role === 'ai' && !m.text.startsWith('Lỗi'));
      if (lastAiMsg?.text) {
        currentDesc = upsertShippingBlockInDescription(cleanDescriptionFromQuestionTemplate(lastAiMsg.text));
        setDescription(currentDesc);
      }
    } else {
      currentDesc = upsertShippingBlockInDescription(cleanDescriptionFromQuestionTemplate(currentDesc));
      setDescription(currentDesc);
    }

    // 3. Nếu vẫn chưa có và có phiên chat, gọi finalizeChat từ BE để tổng hợp
    if (!currentDesc && sessionId && postId) {
      try {
        setIsFinalizingChat(true);
        const finalizeRes = await postService.finalizeChat(sessionId);
        if (finalizeRes?.description) {
          currentDesc = upsertShippingBlockInDescription(cleanDescriptionFromQuestionTemplate(finalizeRes.description));
          setDescription(currentDesc);
        }
        setIsSessionCompleted(true);
      } catch (err) {
        console.warn('Auto finalize chat warning:', err);
      } finally {
        setIsFinalizingChat(false);
      }
    }

    if (!currentTitle) {
      showToast(lang === 'vi' ? 'Vui lòng nhập Tiêu đề bài đăng (tối thiểu 5 ký tự).' : 'Please enter Listing Title.');
      const el = document.getElementById('title-input') || document.querySelector('input[placeholder*="Nồi Cơm"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return;
    }
    if (!currentDesc || currentDesc.length < 10) {
      showToast(lang === 'vi' ? 'Vui lòng nhập Mô tả sản phẩm (tối thiểu 10 ký tự) hoặc trò chuyện với AI để tạo mô tả.' : 'Please provide a Description or chat with AI.');
      const el = document.getElementById('description-input') || document.getElementById('description-field-container') || document.querySelector('textarea');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLElement)?.focus?.();
      return;
    }
    if (!pickupCoords) {
      showToast(
        lang === 'vi'
          ? 'Chưa có địa chỉ lấy hàng có tọa độ GPS. Vui lòng bổ sung địa chỉ kho lấy hàng trong hồ sơ để đối chiếu xe Lalamove.'
          : 'Missing seller pickup address with GPS coordinates.'
      );
      return;
    }
    if (catalogState.status === 'loading') {
      showToast(
        lang === 'vi'
          ? 'Đang tải danh mục xe Lalamove cho điểm lấy hàng, vui lòng chờ trong giây lát...'
          : 'Loading Lalamove vehicle catalogue...'
      );
      return;
    }
    if (catalogState.status === 'error') {
      showToast(
        lang === 'vi'
          ? `Chưa thể xác nhận thông số: ${catalogState.message}`
          : `Vehicle catalogue error: ${catalogState.message}`
      );
      return;
    }
    if (!catalog || !catalog.cities || catalog.cities.length === 0) {
      showToast(
        lang === 'vi'
          ? 'Chưa có danh mục xe cho điểm lấy hàng này.'
          : 'No vehicle catalogue available for this pickup location.'
      );
      return;
    }
    if (!city || !city.vehicles || city.vehicles.length === 0) {
      showToast(
        lang === 'vi'
          ? 'Chưa có thông số xe được xác minh cho khu vực này.'
          : 'No verified vehicle specifications for this area.'
      );
      return;
    }
    if (isLengthLessThanWidth) {
      setIsStep2ShippingExpanded(true);
      showToast(
        lang === 'vi'
          ? 'Kích thước kiện hàng không hợp lệ: Chiều dài phải lớn hơn hoặc bằng chiều rộng (Dài ≥ Rộng).'
          : 'Invalid package dimensions: Length must be greater than or equal to width.'
      );
      setTimeout(() => {
        const el = document.querySelector('input[placeholder*="VD: 30"]') || document.querySelector('input[inputmode="decimal"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }
    if (!parcelIsValid) {
      setIsStep2ShippingExpanded(true);
      showToast(
        lang === 'vi'
          ? `Vui lòng nhập đầy đủ và hợp lệ trọng lượng kiện hàng (≥ 1 g) và kích thước (≥ ${catalog?.minDimensionCm || 1} cm).`
          : `Please enter valid package weight (>= 1g) and dimensions (>= ${catalog?.minDimensionCm || 1} cm).`
      );
      setTimeout(() => {
        const el = document.querySelector('input[inputmode="decimal"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }
    if (fitting.length === 0) {
      setIsStep2ShippingExpanded(true);
      showToast(
        lang === 'vi'
          ? 'Không có loại xe Lalamove đủ tải trọng và kích thước cho kiện hàng tại điểm lấy hàng.'
          : 'No Lalamove vehicle fits this package at pickup location.'
      );
      setTimeout(() => {
        const el = document.querySelector('input[inputmode="decimal"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }

    setStepTransitionWarning({
      targetStep: 3,
      title: lang === 'vi' ? 'Xác nhận chuyển sang bước 3' : 'Confirm Move to Step 3',
      stepName: lang === 'vi' ? 'Bước 3: Xác nhận mô tả & vật phẩm' : 'Step 3: Confirm Description & Item',
      warningMessage:
        lang === 'vi'
          ? 'Kiểm tra tiêu đề, mô tả và thông tin đóng gói ở bước tiếp theo.'
          : 'Review the title, description and parcel details in the next step.',
      confirmButtonText: lang === 'vi' ? 'Xác nhận & sang bước 3' : 'Confirm & Go to Step 3',
      onConfirm: () => {
        setCurrentStep(3);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  };

  // =========================================================================
  // STEP 3: Save Draft & Accept Description (PUT /draft & POST /accept-description)
  // =========================================================================
  const executeSaveAndAcceptDescription = async () => {
    setIsAcceptingDescription(true);
    try {
      const numOrig = typeof originalPriceVnd === 'number' && originalPriceVnd > 0 ? originalPriceVnd : Number(localStorage.getItem(`post_original_price_${postId}`) || 0);
      if (numOrig > 0 && postId) {
        try {
          localStorage.setItem(`post_original_price_${postId}`, String(numOrig));
        } catch { }
      }
      if (postId) {
        try {
          localStorage.setItem(`post_can_disassemble_${postId}`, String(canDisassemble));
        } catch { }
      }
      const cleanDesc = description.replace(/<!--(?:sl_orig_price|ORIGINAL_PRICE):\d+-->/gi, '').trim();
      const descToSend = numOrig > 0 ? `${cleanDesc}\n\n<!--sl_orig_price:${numOrig}-->` : cleanDesc;

      // Cập nhật draft trước, sau đó mới xác nhận mô tả để tránh race condition làm descriptionAccepted bị ghi đè về false
      await postService.updateDraft(postId, {
        title: title.trim(),
        description: descToSend,
        itemCondition: itemCondition || 'USED',
        price: isManualPricingInStep3 ? finalPriceVnd : null,
        shippingWeight: shippingWeight ? Number(shippingWeight) : undefined,
        shippingLength: shippingLength ? Number(shippingLength) : undefined,
        shippingWidth: shippingWidth ? Number(shippingWidth) : undefined,
        shippingHeight: shippingHeight ? Number(shippingHeight) : undefined,
      });

      const acceptRes = await postService.acceptDescription(postId, descToSend);

      setDescriptionAccepted(true);
      setDraftPost(acceptRes);

      if (isManualPricingInStep3) {
        setCurrentStep(5);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        // Chuyển sang Bước 4 ngay lập tức
        setCurrentStep(4);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (credits?.valuationCredits !== undefined && credits.valuationCredits > 0) {
          handleRunAiValuation();
        }
      }
    } catch (err: any) {
      showToast('Xác nhận mô tả thất bại: ' + (err?.message || 'Lỗi server'));
    } finally {
      setIsAcceptingDescription(false);
    }
  };

  const handleSaveAndAcceptDescription = async () => {
    setHasSubmittedStep3(true);
    if (!postId) return;
    if (!title.trim()) {
      showToast(lang === 'vi' ? 'Vui lòng nhập Tiêu đề bài đăng' : 'Please enter Title');
      return;
    }
    if (!description.trim()) {
      showToast(lang === 'vi' ? 'Vui lòng nhập hoặc áp dụng Mô tả sản phẩm' : 'Please enter Description');
      return;
    }

    if (isManualPricingInStep3) {
      if (!finalPriceVnd || finalPriceVnd < 1000) {
        showToast(lang === 'vi' ? 'Vui lòng nhập giá bán hợp lệ (ít nhất 1.000đ)' : 'Please enter a valid price (min 1,000)');
        const el = document.querySelector('input[placeholder*="500.000"]');
        (el as HTMLElement)?.focus?.();
        return;
      }
      if (finalPriceVnd > 1000000000) {
        showToast(lang === 'vi' ? 'Giá bán không được vượt quá 1.000.000.000đ (1 tỷ VNĐ)' : 'Price cannot exceed 1 billion VND');
        const el = document.querySelector('input[placeholder*="500.000"]');
        (el as HTMLElement)?.focus?.();
        return;
      }
    }

    setStepTransitionWarning({
      targetStep: isManualPricingInStep3 ? 5 : 4,
      title: lang === 'vi' ? `Xác nhận mô tả & chuyển sang bước ${isManualPricingInStep3 ? 5 : 4}` : 'Confirm Description & Proceed',
      stepName: lang === 'vi' ? (isManualPricingInStep3 ? 'Bước 5: Xem lại & gửi đăng bài' : 'Bước 4: Định giá AI') : (isManualPricingInStep3 ? 'Step 5: Review & Submit' : 'Step 4: AI Valuation'),
      warningMessage:
        lang === 'vi'
          ? 'Hệ thống sẽ lưu mô tả hiện tại vào bản nháp. Bạn muốn tiếp tục?'
          : 'Save the current description to your draft and continue?',
      confirmButtonText: lang === 'vi' ? 'Xác nhận & tiếp tục' : 'Confirm & Proceed',
      onConfirm: async () => {
        await executeSaveAndAcceptDescription();
      },
    });
  };

  // =========================================================================
  // STEP 4: AI Price Estimation (POST /ai-price-estimation - Trừ 1 VALUATION)
  // =========================================================================
  const handleRunAiValuation = async () => {
    if (!postId) return;
    if (!title?.trim() || !description?.trim()) {
      showToast(lang === 'vi' ? 'Vui lòng nhập tiêu đề và mô tả sản phẩm trước khi định giá AI' : 'Please provide title and description before AI valuation');
      return;
    }

    setValuationInputError(false);
    setIsEstimatingPrice(true);
    const reqId = generateUUID();
    setValuationRequestId(reqId);

    try {
      const numOrig = typeof originalPriceVnd === 'number' && originalPriceVnd > 0 ? originalPriceVnd : Number(localStorage.getItem(`post_original_price_${postId}`) || 0);
      const cleanDesc = (description || '').trim().replace(/<!--(?:sl_orig_price|ORIGINAL_PRICE):\d+-->/gi, '').trim();
      const descToSend = numOrig > 0 ? `${cleanDesc}\n\n<!--sl_orig_price:${numOrig}-->` : cleanDesc;

      // Đảm bảo mô tả đã được chấp nhận trên Backend để tránh lỗi 409 Conflict
      try {
        await postService.acceptDescription(postId, descToSend);
        setDescriptionAccepted(true);
      } catch (acceptErr) {
        console.warn('Đồng bộ xác nhận mô tả trước định giá:', acceptErr);
      }

      let res: AiPriceEstimationResponse;
      try {
        res = await postService.estimatePrice(postId, reqId);
      } catch (firstErr: any) {
        // Nếu backend trả về 409 Conflict (yêu cầu accept description hoặc requestId bị trùng)
        if (

          firstErr?.message?.toLowerCase().includes('accept') ||
          firstErr?.message?.toLowerCase().includes('requestid')
        ) {
          await postService.acceptDescription(postId, descToSend);
          setDescriptionAccepted(true);
          const retryReqId = generateUUID();
          setValuationRequestId(retryReqId);
          res = await postService.estimatePrice(postId, retryReqId);
        } else {
          throw firstErr;
        }
      }

      setValuationResult(res);
      // Re-fetch credits to reflect deduction of 1 VALUATION
      await loadCredits();
    } catch (err: any) {
      if (err?.status === 422) {
        setValuationResult(null);
        setValuationInputError(true);
      } else if (/insufficient valuation credits|không đủ lượt/i.test(err?.message || '')) {
        setShowNoValuationModal(true);
      } else {
        showToast('Định giá AI thất bại: ' + (err?.message || 'Lỗi kết nối tới dịch vụ AI'));
      }
    } finally {
      setIsEstimatingPrice(false);
    }
  };

  const handleLoadValuationHistory = async () => {
    if (!postId) return;
    try {
      const hist = await postService.getPriceEstimateHistory(postId, 0, 10);
      const items = hist?.items || hist?.content || (Array.isArray(hist) ? hist : []);
      setValuationHistory(items);
      setShowValuationHistory(true);
    } catch (err: any) {
      showToast('Không thể tải lịch sử định giá: ' + (err?.message || ''));
    }
  };

  const handleGoToStep5 = () => {
    if (!finalPriceVnd || finalPriceVnd < 1000 || finalPriceVnd > 1000000000) {
      showToast(
        lang === 'vi'
          ? 'Vui lòng chọn hoặc nhập giá bán hợp lệ (từ 1.000đ đến 1 tỷ VNĐ) trước khi tiếp tục!'
          : 'Please enter a valid price before proceeding!'
      );
      return;
    }
    setStepTransitionWarning({
      targetStep: 5,
      title: lang === 'vi' ? 'Xác nhận chuyển sang bước 5' : 'Confirm Move to Step 5',
      stepName: lang === 'vi' ? 'Bước 5: Xem lại & gửi đăng bài' : 'Step 5: Review & Submit Listing',
      warningMessage:
        lang === 'vi'
          ? `Mức giá bạn đã chọn là ${finalPriceVnd.toLocaleString('vi-VN')} đ. Sau khi chuyển sang Bước 5 để xem lại và gửi đăng, bạn sẽ KHÔNG THỂ quay lại Bước 4 để thay đổi giá bán. Bạn có chắc chắn muốn tiếp tục?`
          : `Current selected price is ${finalPriceVnd.toLocaleString('vi-VN')} VND. Once you proceed to Step 5, you will NOT be able to return to Step 4 to change price. Are you sure you want to proceed?`,
      confirmButtonText: lang === 'vi' ? 'Xác nhận & sang bước 5' : 'Confirm & Go to Step 5',
      onConfirm: () => {
        setCurrentStep(5);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  };

  const handleFinishAndExit = (overrideResult?: PostSubmitResponse | null) => {
    if (!postId) return;
    const effectiveSubmitRes = overrideResult || submitResult;
    const catObj = backendCategories.find((c) => c.id === selectedCategoryId);
    const itmObj = backendItems.find((i) => i.id === selectedItemId);
    const catName = catObj?.name || 'Đồ gia dụng';
    const itmName = itmObj?.name || '';
    const finalDisplayCategory = itmName || catName;
    const finalBrand = brand?.trim() || 'Hàng nhập khẩu';

    const numericOrigPrice = typeof originalPriceVnd === 'number' && originalPriceVnd > 0 ? originalPriceVnd : undefined;

    if (purchaseDate) {
      try {
        localStorage.setItem(`post_purchase_date_${postId}`, purchaseDate);
      } catch { }
    }
    if (purchaseTimeNote && purchaseTimeNote.trim()) {
      try {
        localStorage.setItem(`post_purchase_time_note_${postId}`, purchaseTimeNote.trim());
      } catch { }
    }
    try {
      localStorage.setItem(`post_can_disassemble_${postId}`, String(canDisassemble));
    } catch { }
    savePostMetadata({
      postId,
      categoryId: selectedCategoryId,
      itemId: selectedItemId,
      categoryName: catName,
      itemName: itmName,
      category: finalDisplayCategory,
      brand: finalBrand,
      model: model?.trim() || '',
      purchaseYear,
      purchaseDate,
      purchaseTimeNote: purchaseTimeNote.trim() || undefined,
      originalPriceVnd: numericOrigPrice,
      canDisassemble
    });

    const finalSellerAddress = cleanFullAddress(pickupAddressDisplay);
    const finalLocation = extractWardAndCity(finalSellerAddress);

    const newListing: Listing = {
      id: postId,
      categoryId: selectedCategoryId,
      itemId: selectedItemId,
      categoryName: catName,
      itemName: itmName,
      title: title || 'Sản phẩm SecondLife',
      category: finalDisplayCategory as ItemCategory,
      brand: finalBrand,
      model: model || 'Model',
      purchaseYear,
      priceVnd: finalPriceVnd,
      originalPriceVnd: numericOrigPrice,
      conditionGrade: 'Like New',
      declaredConditionText: itemCondition,
      description: description || 'Mô tả bài đăng đã qua kiểm duyệt AI',
      location: finalLocation,
      sellerAddress: finalSellerAddress,
      sellerId: currentUser?.id || 'current-user',
      sellerName: currentUser?.name || 'Người bán SecondLife',
      sellerRating: currentUser?.sellerRating ?? 0,
      sellerCompletedOrders: currentUser?.completedOrdersCount ?? 0,
      sellerVerified: true,
      status: (effectiveSubmitRes?.status === 'ACTIVE'
        ? 'active'
        : effectiveSubmitRes?.status === 'REJECTED'
          ? 'rejected'
          : 'pending'),
      backendStatus: effectiveSubmitRes?.status || 'PENDING',
      rejectionReason: effectiveSubmitRes?.reviewReason || effectiveSubmitRes?.message,
      createdAt: new Date().toISOString(),
      isInspectionGuaranteed: isPostRequiringInspection({ price: finalPriceVnd }, highValueThreshold),
      requiresInspection: isPostRequiringInspection({ price: finalPriceVnd }, highValueThreshold),
      photos: {
        front: photoPreviews[0] || '',
        back: photoPreviews[1] || '',
        screenOrDetails: photoPreviews[2] || '',
        accessoriesOrBox: photoPreviews[3] || '',
        serialOrReceipt: photoPreviews[4] || '',
        extraDetail: photoPreviews[5] || ''
      },
      photoGallery: photoPreviews,
      shippingWeight: Number(shippingWeight) || undefined,
      shippingLength: Number(shippingLength) || undefined,
      shippingWidth: Number(shippingWidth) || undefined,
      shippingHeight: Number(shippingHeight) || undefined,
    };
    try {
      const parsedWeight = Math.round(Number(shippingWeight) || 0);
      const parsedLength = Math.round(Number(shippingLength) || 0);
      const parsedWidth = Math.round(Number(shippingWidth) || 0);
      const parsedHeight = Math.round(Number(shippingHeight) || 0);
      if (parsedWeight > 0) {
        localStorage.setItem(`post_parcel_${postId}`, JSON.stringify({
          weight: parsedWeight,
          length: parsedLength,
          width: parsedWidth,
          height: parsedHeight
        }));
      }
      if (numericOrigPrice) {
        localStorage.setItem(`post_original_price_${postId}`, String(numericOrigPrice));
        if (effectiveSubmitRes?.id) {
          localStorage.setItem(`post_original_price_${effectiveSubmitRes.id}`, String(numericOrigPrice));
        }
        if (effectiveSubmitRes?.postId) {
          localStorage.setItem(`post_original_price_${effectiveSubmitRes.postId}`, String(numericOrigPrice));
        }
      }
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('create_listing_active_draft_') || key === 'create_listing_active_draft')) {
          localStorage.removeItem(key);
        }
      }
    } catch { }
    onListingCreated(newListing);
  };

  // =========================================================================
  // STEP 5: Final Submit (POST /api/v1/posts/submit/{postId})
  // =========================================================================
  const handleSubmitPostFinal = async () => {
    if (!postId) return;
    if (!photoPreviews || photoPreviews.length < 3) {
      showToast(
        lang === 'vi'
          ? 'Bài đăng bắt buộc phải có tối thiểu 3 ảnh sản phẩm thực tế.'
          : 'At least 3 product photos are required.'
      );
      return;
    }
    if (!finalPriceVnd || finalPriceVnd < 1000) {
      showToast(lang === 'vi' ? 'Vui lòng nhập giá bán hợp lệ (tối thiểu 1.000 đ)' : 'Please enter valid price');
      return;
    }

    if (!shippingWeight || !shippingLength || !shippingWidth || !shippingHeight) {
      showToast(lang === 'vi' ? 'Vui lòng nhập đầy đủ thông tin kích thước và trọng lượng kiện hàng' : 'Please enter shipping dimensions and weight');
      return;
    }

    if (!pickupCoords) {
      showToast(lang === 'vi' ? 'Chưa có địa chỉ lấy hàng có tọa độ. Vui lòng bổ sung để xác nhận vận chuyển.' : 'Please provide pickup location with coordinates');
      return;
    }

    if (isLengthLessThanWidth) {
      showToast(
        lang === 'vi'
          ? 'Kích thước kiện hàng không hợp lệ: Chiều dài phải lớn hơn hoặc bằng chiều rộng (Dài ≥ Rộng).'
          : 'Invalid package dimensions: Length must be greater than or equal to width.'
      );
      const el = document.querySelector('input[placeholder*="VD: 30"]') || document.querySelector('input[inputmode="decimal"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!parcelIsValid) {
      showToast(
        lang === 'vi'
          ? `Thông số kiện hàng không hợp lệ (cân nặng từ 1 g, kích thước mỗi chiều từ ${catalog?.minDimensionCm || 1} cm).`
          : 'Package weight or dimensions are invalid.'
      );
      return;
    }

    if (fitting.length === 0) {
      showToast(
        lang === 'vi'
          ? 'Không có loại xe Lalamove đủ tải trọng và kích thước cho kiện hàng tại điểm lấy hàng.'
          : 'No Lalamove vehicle fits this package at pickup location.'
      );
      return;
    }

    const parcelPayload = {
      weight: parcel.weight,
      length: parcel.length,
      width: parcel.width,
      height: parcel.height,
    };

    setIsSubmittingPost(true);
    setSubmitError(null);

    // Lưu thông tin kiện hàng (Shipping Package) trước khi Submit Post
    try {
      await shippingService.updateShippingPackage(postId, parcelPayload);
    } catch (err: any) {
      setSubmitError(
        (lang === 'vi' ? 'Không lưu được thông tin kiện hàng: ' : 'Failed to save shipping package: ') +
        (translateSystemNotification(err?.message || '') || '')
      );
      setIsSubmittingPost(false);
      return;
    }

    try {
      const numericOrigPrice = typeof originalPriceVnd === 'number' && originalPriceVnd > 0 ? originalPriceVnd : Number(localStorage.getItem(`post_original_price_${postId}`) || 0);
      const cleanDesc = description.replace(/<!--(?:sl_orig_price|ORIGINAL_PRICE):\d+-->/gi, '').trim();
      const descToSend = numericOrigPrice > 0 ? `${cleanDesc}\n\n<!--sl_orig_price:${numericOrigPrice}-->` : cleanDesc;

      const submitPayload = {
        title: title.trim(),
        description: descToSend,
        price: finalPriceVnd,
        shippingWeight: parcel.weight,
        shippingLength: parcel.length,
        shippingWidth: parcel.width,
        shippingHeight: parcel.height
      };

      // Đồng bộ và xác nhận nội dung mô tả lên backend trước khi submit để tránh lỗi 409 Conflict
      try {
        await postService.acceptDescription(postId, descToSend);
        setDescriptionAccepted(true);
      } catch (acceptErr) {
        console.warn('Đồng bộ xác nhận mô tả trước submit:', acceptErr);
      }

      let submitRes: PostSubmitResponse;
      try {
        submitRes = await postService.submitPost(postId, submitPayload);
      } catch (firstErr: any) {
        if (
          firstErr?.status === 409 ||
          firstErr?.message?.toLowerCase().includes('accept') ||
          firstErr?.message?.toLowerCase().includes('description') ||
          firstErr?.message?.toLowerCase().includes('mô tả')
        ) {
          await postService.acceptDescription(postId, descToSend);
          setDescriptionAccepted(true);
          submitRes = await postService.submitPost(postId, submitPayload);
        } else {
          throw firstErr;
        }
      }

      if (submitRes.status !== 'INSUFFICIENT_CREDIT') {
        setDraftPost(current => current ? { ...current, status: submitRes.status } : current);
      }
      setSubmitResult(submitRes);
      const opensPreListingInspection =
        submitRes.status === 'PENDING_INSPECTION' ||
        submitRes.status === 'READY_TO_PUBLISH' ||
        submitRes.nextAction === 'SELECT_INSPECTION_METHOD' ||
        submitRes.nextAction === 'PAY_INSPECTION_FEE' ||
        submitRes.nextAction === 'TRACK_INSPECTION' ||
        submitRes.nextAction === 'TRACK_INSPECTION_RETURN';
      if (opensPreListingInspection) {
        setPreListingOrderId(submitRes.inspectionOrderId || null);
        setPreListingNextAction(submitRes.nextAction || 'SELECT_INSPECTION_METHOD');
        setIsPreListingWorkflowOpen(true);
      }
      try {
        localStorage.setItem(`post_parcel_${postId}`, JSON.stringify(parcel));
      } catch { }

      // Đồng bộ metadata bài đăng
      const submitCat = backendCategories.find((c) => c.id === selectedCategoryId);
      const submitItm = backendItems.find((i) => i.id === selectedItemId);
      const submitCatName = submitCat?.name || '';
      const submitItmName = submitItm?.name || '';
      const finalOrigPrice = numericOrigPrice > 0 ? numericOrigPrice : undefined;

      if (purchaseDate) {
        try {
          localStorage.setItem(`post_purchase_date_${postId}`, purchaseDate);
        } catch { }
      }
      if (purchaseTimeNote && purchaseTimeNote.trim()) {
        try {
          localStorage.setItem(`post_purchase_time_note_${postId}`, purchaseTimeNote.trim());
        } catch { }
      }
      try {
        localStorage.setItem(`post_can_disassemble_${postId}`, String(canDisassemble));
      } catch { }
      savePostMetadata({
        postId,
        categoryId: selectedCategoryId,
        itemId: selectedItemId,
        categoryName: submitCatName,
        itemName: submitItmName,
        category: submitItmName || submitCatName,
        brand: brand?.trim() || '',
        model: model?.trim() || '',
        purchaseYear,
        purchaseDate,
        purchaseTimeNote: purchaseTimeNote.trim() || undefined,
        originalPriceVnd: finalOrigPrice,
        canDisassemble
      });

      if (finalOrigPrice) {
        localStorage.setItem(`post_original_price_${postId}`, String(finalOrigPrice));
        if (submitRes?.id) {
          localStorage.setItem(`post_original_price_${submitRes.id}`, String(finalOrigPrice));
          savePostMetadata({
            postId: submitRes.id,
            categoryId: selectedCategoryId,
            itemId: selectedItemId,
            categoryName: submitCatName,
            itemName: submitItmName,
            category: submitItmName || submitCatName,
            brand: brand?.trim() || '',
            model: model?.trim() || '',
            purchaseYear,
            originalPriceVnd: finalOrigPrice
          });
        }
        if (submitRes?.postId) {
          localStorage.setItem(`post_original_price_${submitRes.postId}`, String(finalOrigPrice));
        }
      }

      // Refresh the balance after the backend processes the submission.
      await loadCredits();

      const isFailed = submitRes.status === 'REJECTED' || submitRes.status === 'INSUFFICIENT_CREDIT';
      if (!isFailed && !opensPreListingInspection) {
        handleFinishAndExit(submitRes);
        return;
      }
    } catch (err: any) {
      const photoIssues = err instanceof ApiError ? getListingPhotoUploadIssues(err.errors, [], err.status) : [];
      if (photoIssues.length) {
        const messages = [...new Set(photoIssues.map(({ message }) => message))].join(' ');
        setSubmitError(err.status >= 500 ? messages : (lang === 'vi'
          ? `${messages} Để thay bộ ảnh đã lưu, hãy tạo bản nháp mới.`
          : `${messages} Create a new draft to replace the saved photos.`));
      } else if (/insufficient listing credits|không đủ lượt đăng/i.test(err?.message ?? '')) {
        setShowNoCreditsModal(true);
      } else if (err?.message?.toLowerCase().includes('seller verification')) {
        setSubmitError(lang === 'vi'
          ? 'Tài khoản chưa hoàn tất hồ sơ xác thực người bán (eKYC). Vui lòng xác thực trước khi gửi đăng bài.'
          : 'An approved seller verification is required before publish');
      } else {
        setSubmitError(translateSystemNotification(err?.message) || 'Gửi bài đăng thất bại');
      }
    } finally {
      setIsSubmittingPost(false);
    }
  };

  const hasPhotoServiceError = photoUploadIssues.some((issue) => issue.serviceError);

  const renderShippingPackageSection = ({ showSyncButtons = false }: { showSyncButtons?: boolean } = {}) => (
    <div className="p-4 bg-slate-50/70 border border-slate-200/90 rounded-2xl space-y-3 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-gray-200/70 pb-2.5">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="text-xs font-bold text-[#24263e]">
            Thông tin kiện hàng giao hàng *
          </span>
        </div>
        {showSyncButtons ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSyncShippingToDescription}
              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition cursor-pointer"
              title="Đồng bộ trọng lượng & kích thước xuống Mô tả chi tiết sản phẩm"
            >
              ↓ Đồng bộ vào mô tả
            </button>
            <button
              type="button"
              onClick={handleSyncShippingFromDescription}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition cursor-pointer"
              title="Đọc trọng lượng & kích thước từ Mô tả chi tiết sản phẩm"
            >
              ↑ Lấy từ mô tả
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-500 font-medium">
            {lang === 'vi' ? 'Truyền cho AI tạo mô tả chuẩn & tính xe Lalamove' : 'Passed to AI description & Lalamove check'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Trọng lượng */}
        {(() => {
          const isInvalid = Boolean(rawWeightInput.trim() && toBaseInteger(rawWeightInput, weightUnit === 'kg' ? 3 : 0) === null);
          return (
            <div className="space-y-1.5 flex flex-col justify-between">
              <div className="h-7 flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 uppercase">Trọng lượng *</label>
                <div className="flex items-center bg-gray-200/80 rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleWeightUnitSwitch('kg')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${weightUnit === 'kg' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    kg
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWeightUnitSwitch('g')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${weightUnit === 'g' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    g
                  </button>
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder={weightUnit === 'kg' ? 'VD: 3.5' : 'VD: 3500'}
                value={rawWeightInput}
                onChange={(e) => handleWeightChange(e.target.value)}
                className={`w-full h-10 px-3.5 py-2 bg-white border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none shadow-2xs transition ${isInvalid
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              <div className="h-5 flex items-center pl-1 text-[10px]">
                {isInvalid ? (
                  <span className="font-bold text-rose-600 truncate">
                    Cần nhập số hợp lệ (≥ 1 {weightUnit === 'kg' ? 'g: 0.001 kg' : 'g'})
                  </span>
                ) : typeof shippingWeight === 'number' && shippingWeight >= 1 ? (
                  <span className="font-bold text-emerald-600 truncate">
                    = {shippingWeight.toLocaleString('vi-VN')} gram
                  </span>
                ) : (
                  <span className="text-slate-400 truncate">Nhập cân nặng ({weightUnit})</span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Chiều dài */}
        {(() => {
          const isFormatInvalid = Boolean(rawLengthInput.trim() && toBaseInteger(rawLengthInput, dimensionUnit === 'm' ? 2 : 0) === null);
          const isInvalid = isFormatInvalid || isLengthLessThanWidth;
          return (
            <div className="space-y-1.5 flex flex-col justify-between">
              <div className="h-7 flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 uppercase">Chiều dài *</label>
                <div className="flex items-center bg-gray-200/80 rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('cm')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'cm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('m')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    m
                  </button>
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder={dimensionUnit === 'm' ? 'VD: 0.3' : 'VD: 30'}
                value={rawLengthInput}
                onChange={(e) => handleDimensionChange('length', e.target.value)}
                className={`w-full h-10 px-3.5 py-2 bg-white border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none shadow-2xs transition ${isInvalid
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              <div className="h-5 flex items-center pl-1 text-[10px]">
                {isFormatInvalid ? (
                  <span className="font-bold text-rose-600 truncate">
                    Cần nhập số hợp lệ (≥ 1 {dimensionUnit === 'm' ? 'cm: 0.01 m' : 'cm'})
                  </span>
                ) : isLengthLessThanWidth ? (
                  <span className="font-bold text-rose-600 truncate" title="Chiều dài phải lớn hơn hoặc bằng chiều rộng">
                    Dài phải ≥ rộng
                  </span>
                ) : typeof shippingLength === 'number' && shippingLength >= 1 ? (
                  <span className="font-bold text-emerald-600 truncate">
                    = {shippingLength} cm
                  </span>
                ) : (
                  <span className="text-slate-400 truncate">Dài ({dimensionUnit})</span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Chiều rộng */}
        {(() => {
          const isFormatInvalid = Boolean(rawWidthInput.trim() && toBaseInteger(rawWidthInput, dimensionUnit === 'm' ? 2 : 0) === null);
          const isInvalid = isFormatInvalid || isLengthLessThanWidth;
          return (
            <div className="space-y-1.5 flex flex-col justify-between">
              <div className="h-7 flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 uppercase">Chiều rộng *</label>
                <div className="flex items-center bg-gray-200/80 rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('cm')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'cm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('m')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    m
                  </button>
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder={dimensionUnit === 'm' ? 'VD: 0.25' : 'VD: 25'}
                value={rawWidthInput}
                onChange={(e) => handleDimensionChange('width', e.target.value)}
                className={`w-full h-10 px-3.5 py-2 bg-white border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none shadow-2xs transition ${isInvalid
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              <div className="h-5 flex items-center pl-1 text-[10px]">
                {isFormatInvalid ? (
                  <span className="font-bold text-rose-600 truncate">
                    Cần nhập số hợp lệ (≥ 1 {dimensionUnit === 'm' ? 'cm: 0.01 m' : 'cm'})
                  </span>
                ) : isLengthLessThanWidth ? (
                  <span className="font-bold text-rose-600 truncate" title="Chiều rộng phải nhỏ hơn hoặc bằng chiều dài">
                    Rộng phải ≤ dài
                  </span>
                ) : typeof shippingWidth === 'number' && shippingWidth >= 1 ? (
                  <span className="font-bold text-emerald-600 truncate">
                    = {shippingWidth} cm
                  </span>
                ) : (
                  <span className="text-slate-400 truncate">Rộng ({dimensionUnit})</span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Chiều cao */}
        {(() => {
          const isInvalid = Boolean(rawHeightInput.trim() && toBaseInteger(rawHeightInput, dimensionUnit === 'm' ? 2 : 0) === null);
          return (
            <div className="space-y-1.5 flex flex-col justify-between">
              <div className="h-7 flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 uppercase">Chiều cao *</label>
                <div className="flex items-center bg-gray-200/80 rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('cm')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'cm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDimensionUnitSwitch('m')}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${dimensionUnit === 'm' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    m
                  </button>
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder={dimensionUnit === 'm' ? 'VD: 0.2' : 'VD: 20'}
                value={rawHeightInput}
                onChange={(e) => handleDimensionChange('height', e.target.value)}
                className={`w-full h-10 px-3.5 py-2 bg-white border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none shadow-2xs transition ${isInvalid
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              <div className="h-5 flex items-center pl-1 text-[10px]">
                {isInvalid ? (
                  <span className="font-bold text-rose-600 truncate">
                    Cần nhập số hợp lệ (≥ 1 {dimensionUnit === 'm' ? 'cm: 0.01 m' : 'cm'})
                  </span>
                ) : typeof shippingHeight === 'number' && shippingHeight >= 1 ? (
                  <span className="font-bold text-emerald-600 truncate">
                    = {shippingHeight} cm
                  </span>
                ) : (
                  <span className="text-slate-400 truncate">Cao ({dimensionUnit})</span>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Lựa chọn Hàng có tháo được */}
      <div className="pt-2.5 border-t border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/90 p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#24263e]">
              <Wrench className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Hàng có tháo được không? *</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Chọn <strong>"Có"</strong> nếu sản phẩm có thể tháo rời linh kiện (chân đế, khớp nối, tay cầm...) để đóng gói gọn hơn khi vận chuyển.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleCanDisassembleChange(true)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer select-none ${canDisassemble
                ? 'bg-blue-50 border-blue-500 text-blue-800 shadow-xs ring-2 ring-blue-400/20'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                }`}
            >
              <div
                className={`w-4 h-4 rounded flex items-center justify-center border transition ${canDisassemble
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-300 bg-white'
                  }`}
              >
                {canDisassemble && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
              <span>Có (Tháo rời được)</span>
            </button>

            <button
              type="button"
              onClick={() => handleCanDisassembleChange(false)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer select-none ${!canDisassemble
                ? 'bg-slate-100 border-slate-600 text-slate-900 shadow-xs ring-2 ring-slate-400/20'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                }`}
            >
              <div
                className={`w-4 h-4 rounded flex items-center justify-center border transition ${!canDisassemble
                  ? 'bg-slate-700 border-slate-700 text-white'
                  : 'border-slate-300 bg-white'
                  }`}
              >
                {!canDisassemble && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
              <span>Không (Nguyên khối)</span>
            </button>
          </div>
        </div>
      </div>

      {isLengthLessThanWidth && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 flex items-center gap-2 animate-fadeIn">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="font-semibold">
            Quy chuẩn kích thước: <strong>Chiều dài phải lớn hơn hoặc bằng chiều rộng</strong> (Dài: {shippingLength} cm &lt; Rộng: {shippingWidth} cm). Vui lòng điều chỉnh lại cho đúng.
          </span>
        </div>
      )}

      {/* Trạng thái đối chiếu xe Lalamove */}
      <div className="pt-1">
        {isLoadingPickup ? (
          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
            <span>Đang kiểm tra tọa độ kho lấy hàng của người bán...</span>
          </div>
        ) : !pickupCoords ? (
          <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Chưa có tọa độ điểm lấy hàng: Vui lòng bổ sung địa chỉ kho lấy hàng trong hồ sơ để đối chiếu xe Lalamove.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRefreshVersion((v) => v + 1)}
              className="text-xs font-bold text-blue-700 hover:text-blue-900 underline shrink-0 cursor-pointer self-end sm:self-auto"
            >
              Kiểm tra lại
            </button>
          </div>
        ) : catalogState.status === 'loading' ? (
          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
            <span>Đang tải danh mục xe Lalamove theo điểm lấy hàng...</span>
          </div>
        ) : catalogState.status === 'error' ? (
          <div className="p-3 bg-rose-50/90 border border-rose-300 rounded-xl text-xs text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{catalogState.message || 'Lỗi kết nối danh mục xe Lalamove'}</span>
            </div>
            <button
              type="button"
              onClick={() => setRefreshVersion((v) => v + 1)}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer transition self-end sm:self-auto"
            >
              Thử lại
            </button>
          </div>
        ) : catalog && (!catalog.cities || catalog.cities.length === 0) ? (
          <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Chưa có danh mục xe cho điểm lấy hàng này.</span>
            </div>
            <button
              type="button"
              onClick={() => setRefreshVersion((v) => v + 1)}
              className="text-xs font-bold text-blue-700 hover:text-blue-900 underline shrink-0 cursor-pointer self-end sm:self-auto"
            >
              Tải lại
            </button>
          </div>
        ) : catalog && city && (!city.vehicles || city.vehicles.length === 0) ? (
          <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Chưa có thông số xe được xác minh cho khu vực này.</span>
            </div>
            <button
              type="button"
              onClick={() => setRefreshVersion((v) => v + 1)}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer transition self-end sm:self-auto"
            >
              Thử lại
            </button>
          </div>
        ) : !parcelIsValid ? (
          <div className="p-3 bg-slate-100/90 border border-slate-200 rounded-xl text-xs text-slate-700 flex items-center gap-2">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Vui lòng nhập đầy đủ cân nặng và kích thước để kiểm tra xe Lalamove phù hợp.</span>
          </div>
        ) : fitting.length > 0 ? (
          <div className="p-3 bg-emerald-50/90 border border-emerald-300 rounded-xl text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Có <strong className="font-extrabold text-emerald-800">{fitting.length}</strong> loại xe phù hợp về tải trọng và kích thước.
                {suggested ? ` (Gợi ý: ${suggested.description || formatLalamoveVehicle(suggested.serviceType).name})` : ''}
              </span>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-300 self-start sm:self-auto">
              Đạt thông số
            </span>
          </div>
        ) : (
          <div className="p-3 bg-rose-50/90 border border-rose-300 rounded-xl text-xs text-rose-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-bold text-rose-700">
              Không có loại xe Lalamove đủ tải trọng và kích thước cho kiện hàng tại điểm lấy hàng.
            </span>
          </div>
        )}
      </div>

      {/* Nút Xem / Thu gọn thông tin vận chuyển */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          aria-expanded={isVehicleInfoOpen}
          aria-controls="shipping-vehicle-catalogue"
          onClick={() => setIsVehicleInfoOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-800 transition py-1 px-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400 rounded-lg"
        >
          <span>{isVehicleInfoOpen ? 'Thu gọn thông tin vận chuyển ▲' : 'Xem thông tin vận chuyển ▼'}</span>
          {isVehicleInfoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Bảng danh mục phương tiện Lalamove */}
      {isVehicleInfoOpen && (
        <div
          id="shipping-vehicle-catalogue"
          className="mt-2 p-3.5 bg-white border border-gray-200 rounded-xl space-y-3 shadow-xs animate-fadeIn"
        >
          <div className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-200/70">
            <p className="font-medium">
              * Giữ kiện đứng (chiều cao luôn kiểm tra theo phương thẳng đứng); cho phép đổi chỗ chiều dài và rộng. Cân nặng nhập từ 1 g; tải xe tối đa theo thông số Lalamove.
            </p>
            <p className="mt-0.5 text-slate-400 italic">
              * Tuyến đường, cước phí và loại xe phục vụ thực tế sẽ được xác định ở bước báo giá khi đặt hàng.
            </p>
          </div>

          {!city || city.vehicles.length === 0 ? (
            <div className="text-center py-4 text-xs text-slate-500">
              Chưa có thông số phương tiện cho khu vực này.
            </div>
          ) : (
            <div className="space-y-2">
              {city.vehicles.map((v) => {
                const isFit = catalog ? fitsVehicle(parcel, v, catalog) : false;
                const isSuggested = suggested?.serviceType === v.serviceType;

                const reasons: string[] = [];
                if (parcelIsValid && catalog) {
                  if (parcel.weight < v.minWeightGram || parcel.weight > v.maxWeightGram) {
                    reasons.push(
                      `Vượt tải trọng (Kiện ${(parcel.weight / 1000).toLocaleString('vi-VN')} kg > ${(v.maxWeightGram / 1000).toLocaleString('vi-VN')} kg)`
                    );
                  }
                  if (parcel.height > v.maxHeightCm) {
                    reasons.push(`Vượt chiều cao (Kiện ${parcel.height} cm > ${v.maxHeightCm} cm)`);
                  }
                  const normalFits = parcel.length <= v.maxLengthCm && parcel.width <= v.maxWidthCm;
                  const swappedFits = catalog.allowLengthWidthSwap && parcel.length <= v.maxWidthCm && parcel.width <= v.maxLengthCm;
                  if (!normalFits && !swappedFits) {
                    reasons.push(
                      `Vượt kích thước Dài x Rộng (${parcel.length}×${parcel.width} cm > ${v.maxLengthCm}×${v.maxWidthCm} cm)`
                    );
                  }
                }

                return (
                  <div
                    key={`${city.locode}_${v.serviceType}`}
                    className={`p-3 rounded-xl border transition ${isFit
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : parcelIsValid
                        ? 'bg-rose-50/30 border-rose-200'
                        : 'bg-slate-50/50 border-gray-200'
                      }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isFit ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-2xs">
                            <Check className="w-3.5 h-3.5" /> Phù hợp
                          </span>
                        ) : parcelIsValid ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-300">
                            <X className="w-3.5 h-3.5" /> Không vừa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">
                            Chờ thông số kiện
                          </span>
                        )}

                        <span className="font-bold text-xs text-[#24263e]">
                          {formatLalamoveVehicle(v.serviceType).name || v.description || v.serviceType}
                        </span>

                        {isSuggested && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                            Gợi ý xe nhỏ nhất đủ tải
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-700 flex-wrap">
                        <div>
                          <span className="text-slate-400 text-[10px] font-semibold uppercase mr-1">Tải trọng:</span>
                          <span className="font-bold">
                            1 g – {v.maxWeightGram >= 1000 ? `${(v.maxWeightGram / 1000).toLocaleString('vi-VN')} kg` : `${v.maxWeightGram} g`}
                          </span>
                        </div>
                        <div className="hidden sm:inline text-slate-300">•</div>
                        <div>
                          <span className="text-slate-400 text-[10px] font-semibold uppercase mr-1">Kích thước tối đa:</span>
                          <span className="font-bold">
                            {v.maxLengthCm} × {v.maxWidthCm} × {v.maxHeightCm} cm
                          </span>
                        </div>
                      </div>
                    </div>

                    {!isFit && reasons.length > 0 && (
                      <div className="mt-1.5 pt-1.5 border-t border-rose-200/60 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                        <span>Lý do:</span>
                        <span>{reasons.join(' • ')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full space-y-6 pb-20 px-3 sm:px-5 lg:px-6">
      {/* Top Banner: Credit Status Bar & Navigation */}
      <div className="bg-[#24263e] text-white rounded-3xl p-5 shadow-lg border border-slate-700 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#c34c36] text-white flex items-center justify-center shadow-md shrink-0">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black tracking-wide">
                {lang === 'vi' ? 'Hệ thống đăng tin & định giá AI' : 'AI Listing & Valuation Pipeline'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mt-1.5">
              <span className="text-slate-400 font-medium text-xs">
                {lang === 'vi' ? 'Số dư Credit:' : 'Available Credits:'}
              </span>
              <div className="inline-flex items-center gap-1.5 p-1 bg-white/5 rounded-xl border border-white/10 backdrop-blur-xs">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 font-semibold text-xs">
                  <FileEdit className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="font-bold">{credits?.postCredits ?? 0}</span>
                  <span className="text-[10px] text-amber-200/80 font-normal">{lang === 'vi' ? 'Đăng tin' : 'Listing'}</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-300 font-semibold text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-bold">{credits?.valuationCredits ?? 0}</span>
                  <span className="text-[10px] text-sky-200/80 font-normal">{lang === 'vi' ? 'Định giá' : 'Valuation'}</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-semibold text-xs">
                  <Bot className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-bold">{credits?.chatCredits ?? 0}</span>
                  <span className="text-[10px] text-emerald-200/80 font-normal">{lang === 'vi' ? 'Trợ lý AI' : 'AI Chat'}</span>
                </div>
              </div>
              {onOpenTopUp && (
                <button
                  type="button"
                  onClick={() => onOpenTopUp('packages')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-[#c34c36] hover:from-amber-600 hover:to-[#b03d29] text-white text-xs font-black shadow-sm transition cursor-pointer"
                  title={lang === 'vi' ? 'Nạp thêm lượt đăng bài hoặc credit' : 'Top up credits'}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Mua thêm lượt' : 'Top up'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCheckCreditsManual}
                disabled={isLoadingCredits}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition cursor-pointer"
                title={lang === 'vi' ? 'Làm mới số dư credit' : 'Refresh credits'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCredits ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canDeleteDraft && (
            <button
              type="button"
              onClick={() => setIsConfirmDeleteOpen(true)}
              disabled={isDeletingDraft || isSubmittingPost}
              className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-bold text-rose-300 hover:text-white border border-rose-500/30 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              title={lang === 'vi' ? 'Xóa bản nháp này vĩnh viễn' : 'Delete this draft permanently'}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>{lang === 'vi' ? 'Xóa bản nháp' : 'Delete draft'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRequestCancel}
            disabled={isSubmittingPost || isDeletingDraft}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 hover:text-white border border-white/10 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={lang === 'vi' ? 'Rời khỏi quy trình đăng bài' : 'Leave listing creation'}
          >
            {lang === 'vi' ? 'Hủy bỏ' : 'Cancel'}
          </button>
        </div>
      </div>

      {/* Pipeline Step Progress Bar (5 Steps) */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-200">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs font-bold">
          {[
            { step: 1, label: '1. Sản Phẩm & 3-6 Ảnh' },
            { step: 2, label: '2. Mô tả AI & chat' },
            { step: 3, label: '3. Xác nhận mô tả' },
            { step: 4, label: '4. Định giá AI' },
            { step: 5, label: '5. Gửi đăng bài' }
          ].map((s) => {
            const isActive = currentStep === s.step;
            const isDone = currentStep > s.step;
            return (
              <div
                key={s.step}
                className={`py-2 px-3 rounded-xl flex items-center gap-2 border transition ${isActive
                  ? 'bg-[#24263e] text-white border-[#24263e] shadow-xs'
                  : isDone
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-50 text-slate-400 border-slate-100'
                  }`}
              >
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${isActive
                    ? 'bg-[#c34c36] text-white'
                    : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                    }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : s.step}
                </div>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* STEP 1: CHỌN DANH MỤC, VẬT PHẨM & TẢI 3-6 ẢNH SẢN PHẨM                   */}
      {/* ========================================================================= */}
      {currentStep === 1 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div>
              <h3 className="text-lg font-black text-[#24263e] flex items-center gap-2">
                <Camera className="w-5 h-5 text-[#c34c36]" />
                <span>{lang === 'vi' ? 'Bước 1: Chọn danh mục sản phẩm & tải 3-6 Ảnh' : 'Step 1: Select Category & Upload 3-6 Photos'}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'vi' ? 'Hệ thống kiểm tra bộ ảnh trước khi bạn tiếp tục.'
                  : 'The system checks the photo set before you continue.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsLoadDraftModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer border border-slate-200 shrink-0"
              title={lang === 'vi' ? 'Tải lại bản nháp đã lưu trên hệ thống' : 'Reload saved draft'}
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#c34c36]" />
              <span>{lang === 'vi' ? 'Tải lại bản nháp đã lưu' : 'Load saved draft'}</span>
            </button>
          </div>

          {/* Ô TÌM KIẾM SẢN PHẨM NHANH (TỰ ĐIỀN DANH MỤC & SẢN PHẨM) */}
          <div className="relative space-y-2.5 p-4 sm:p-5 bg-gradient-to-r from-orange-50/80 via-amber-50/50 to-slate-50 rounded-2xl border-2 border-dashed border-[#c34c36]/30 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-black text-[#24263e] flex items-center gap-1.5">
                <Search className="w-4 h-4 text-[#c34c36]" />
                <span>Tìm kiếm sản phẩm nhanh (Khuyên dùng)</span>
                <span className="text-[10px] bg-[#c34c36] text-white px-2 py-0.5 rounded-full font-bold ml-1">
                  Tự động điền danh mục
                </span>
              </label>
              {selectedItemId && (
                <span className="text-[11px] text-emerald-800 font-bold bg-emerald-100/90 border border-emerald-200/80 px-2.5 py-0.5 rounded-lg flex items-center gap-1 self-start sm:self-auto">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Đã tự động điền danh mục & loại thiết bị
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              Bạn không cần nhớ sản phẩm thuộc danh mục nào. Chỉ cần gõ tên sản phẩm (VD: <em>Tủ lạnh, Quạt cây, Nồi chiên, Máy giặt, Robot hút bụi...</em>), hệ thống sẽ <strong>tự động nhận diện và điền luôn danh mục tương ứng</strong> cho bạn.
            </p>

            <div className="relative">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  id="product-quick-search-input"
                  type="text"
                  value={productSearchQuery}
                  onChange={(e) => {
                    setProductSearchQuery(e.target.value);
                    setIsProductSearchOpen(true);
                  }}
                  onFocus={() => setIsProductSearchOpen(true)}
                  placeholder="Gõ tìm tên thiết bị (VD: Tủ lạnh, Quạt điện, Nồi chiên, Lò vi sóng, Máy lọc không khí...)"
                  className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-[#24263e] focus:outline-none focus:border-[#c34c36] focus:ring-2 focus:ring-[#c34c36]/20 transition shadow-xs"
                />
                {productSearchQuery && (
                  <button
                    type="button"
                    onClick={handleClearProductSearch}
                    className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                    title="Xóa tìm kiếm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Dropdown danh sách kết quả tìm kiếm */}
              {isProductSearchOpen && (
                <div
                  className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-30 max-h-72 overflow-y-auto divide-y divide-slate-100 animate-fadeIn"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <div className="p-2.5 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-slate-500 sticky top-0 z-10 border-b border-slate-100">
                    <span>
                      {productSearchQuery
                        ? `Tìm thấy ${filteredProducts.length} sản phẩm phù hợp:`
                        : (isLoadingAllItems ? 'Đang tải danh sách thiết bị...' : 'Sản phẩm phổ biến gợi ý (Bấm để tự điền danh mục):')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsProductSearchOpen(false)}
                      className="text-[10px] text-slate-400 hover:text-slate-600 cursor-pointer font-normal"
                    >
                      Đóng ×
                    </button>
                  </div>

                  {filteredProducts.length > 0 ? (
                    filteredProducts.map((p) => {
                      const isSelected = p.id === selectedItemId;
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectProductFromSearch(p)}
                          className={`p-3 hover:bg-orange-50/70 transition cursor-pointer flex items-center justify-between gap-3 ${isSelected ? 'bg-orange-50 border-l-4 border-l-[#c34c36]' : ''
                            }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs text-[#24263e] flex items-center gap-2">
                              <span>{p.name}</span>
                              {isSelected && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">
                                  Đang chọn
                                </span>
                              )}
                            </div>
                            {p.description && (
                              <p className="text-[11px] text-slate-400 truncate mt-0.5">{p.description}</p>
                            )}
                          </div>

                          <div className="shrink-0 text-right">
                            <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full border border-amber-200/70 inline-flex items-center gap-1">
                              {p.categoryName}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Không tìm thấy thiết bị nào khớp với từ khóa "{productSearchQuery}". Bạn có thể chọn danh mục và loại thiết bị ở bên dưới.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Thẻ trạng thái sản phẩm và danh mục đã được chọn */}
            {selectedItemId && (
              <div className="p-2.5 bg-white rounded-xl border border-emerald-200 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                <div className="flex items-center gap-2 text-xs flex-wrap">
                  <span className="text-slate-500 font-medium">Thiết bị đã chọn:</span>
                  <span className="font-black text-[#24263e]">
                    {allItems.find((i) => i.id === selectedItemId)?.name ||
                      backendItems.find((i) => i.id === selectedItemId)?.name ||
                      'Thiết bị'}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500 font-medium">Thuộc danh mục:</span>
                  <span className="font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 text-[11px]">
                    {backendCategories.find((c) => c.id === selectedCategoryId)?.name || 'Danh mục'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsProductSearchOpen(true);
                    const el = document.getElementById('product-quick-search-input');
                    (el as HTMLElement)?.focus?.();
                  }}
                  className="text-[11px] font-bold text-[#c34c36] hover:underline cursor-pointer"
                >
                  Đổi sản phẩm khác
                </button>
              </div>
            )}
          </div>

          {/* Category & Item Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#24263e]">
                {lang === 'vi' ? 'Danh mục sản phẩm (Category) *' : 'Product Category *'}
              </label>
              <select
                id="category-select"
                value={selectedCategoryId}
                onChange={(e) => {
                  const newCat = e.target.value;
                  setSelectedCategoryId(newCat);
                  setSelectedItemId('');
                }}
                disabled={isLoadingCategories}
                className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none transition ${hasSubmittedStep1 && categoryError
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              >
                <option value="">-- Chọn danh mục sản phẩm --</option>
                {backendCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {hasSubmittedStep1 && categoryError && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{categoryError}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#24263e]">
                {lang === 'vi' ? 'Loại thiết bị (Item/Model thuộc Category)' : 'Item Type'}
              </label>
              <select
                id="item-select"
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                disabled={isLoadingItems || backendItems.length === 0}
                className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none transition ${hasSubmittedStep1 && itemError
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              >
                {backendItems.length > 0 ? (
                  <>
                    <option value="">-- Chọn loại thiết bị --</option>
                    {backendItems.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </>
                ) : (
                  <option value="">{isLoadingItems ? 'Đang tải vật phẩm...' : 'Chung theo danh mục'}</option>
                )}
              </select>
              {hasSubmittedStep1 && itemError && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{itemError}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-bold text-[#24263e]">Thương hiệu (Brand) *</label>
              <input
                id="brand-input"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder={brandSuggestionsData.placeholder}
                className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs text-[#24263e] focus:outline-none transition ${hasSubmittedStep1 && brandError
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              {hasSubmittedStep1 && brandError && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{brandError}</span>
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {brandSuggestionsData.brands.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBrand(b)}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${brand === b ? 'bg-[#c34c36] text-white border border-[#c34c36]' : 'bg-white border border-gray-200 hover:border-[#c34c36] hover:text-[#c34c36] text-slate-700'}`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            {/* THỜI GIAN MUA SẢN PHẨM (CHỈ CHỌN NGÀY TRONG QUÁ KHỨ) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <label className="text-xs font-bold text-[#24263e] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#c34c36]" />
                  <span>Thời gian mua sản phẩm *</span>
                </label>
                <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full font-semibold">
                  Chỉ chọn ngày quá khứ (&lt; hôm nay)
                </span>
              </div>

              {/* Ô nhập ngày hợp nhất: Vừa gõ tay vừa có nút cuộn lịch */}
              <div className="relative">
                <input
                  id="purchase-date-text-input"
                  type="text"
                  value={purchaseDateInputText}
                  onChange={(e) => handleDateTextChange(e.target.value)}
                  placeholder="dd/mm/yyyy (VD: 15/10/2023 hoặc bấm icon lịch)"
                  className={`w-full pl-3.5 pr-11 py-2.5 bg-slate-50 border rounded-xl text-xs font-semibold text-[#24263e] focus:outline-none transition shadow-2xs ${hasSubmittedStep1 && purchaseDateError
                    ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                    : 'border-gray-200 focus:border-[#c34c36]'
                    }`}
                />

                {/* Nút bấm & Input Date ẩn để mở bộ cuộn lịch */}
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
                  <input
                    ref={dateInputRef}
                    id="purchase-date-input"
                    type="date"
                    min="1990-01-01"
                    max={maxAllowedPurchaseDate}
                    value={purchaseDate}
                    onChange={(e) => handleDatePick(e.target.value)}
                    className="w-8 h-8 opacity-0 absolute right-0 top-0 cursor-pointer z-10"
                    title="Bấm để cuộn chọn lịch"
                  />
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 group-hover:text-[#c34c36] hover:bg-slate-200/50 transition pointer-events-none">
                    <Calendar className="w-4 h-4 text-slate-500" />
                  </div>
                </div>
              </div>

              {/* Thông báo hợp lệ / lỗi gọn gàng */}
              {hasSubmittedStep1 && purchaseDateError ? (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{purchaseDateError}</span>
                </p>
              ) : purchaseDate && !purchaseDateError ? (
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                  <span className="flex items-center gap-1 text-emerald-600 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Đã chọn: <strong className="text-slate-800 font-bold">{formatDateDisplayVN(purchaseDate)}</strong> (Năm {purchaseYear})</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-1.5 py-0.2 rounded font-semibold">
                    Hợp lệ
                  </span>
                </div>
              ) : null}

              {/* Chọn nhanh ngày trong quá khứ */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-slate-400 font-medium shrink-0 mr-0.5">Gợi ý nhanh:</span>
                {quickDateShortcuts.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => applyQuickDate(item)}
                    className="px-2 py-0.5 text-[11px] font-medium rounded-lg transition-colors cursor-pointer bg-white border border-gray-200 hover:border-[#c34c36] hover:text-[#c34c36] text-slate-600 shadow-2xs"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#24263e]">
                {initialDraft
                  ? (lang === 'vi' ? 'Giá bán sản phẩm (VNĐ) *' : 'Selling Price (VND) *')
                  : (lang === 'vi' ? 'Giá sản phẩm lúc mua (VNĐ)' : 'Original Purchase Price (VND)')}
              </label>
              <input
                id="original-price-input"
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={originalPriceVnd ? formatVndInput(originalPriceVnd.toString()) : ''}
                onChange={(e) => {
                  handleVndInputChange(e, (numVal) => {
                    const finalVal = numVal > 0 ? numVal : '';
                    setOriginalPriceVnd(finalVal);
                    if (typeof finalVal === 'number' && finalVal > 0) {
                      try {
                        localStorage.setItem('temp_creating_original_price', String(finalVal));
                        if (postId) {
                          localStorage.setItem(`post_original_price_${postId}`, String(finalVal));
                        }
                      } catch { }
                    }
                    if (initialDraft && typeof finalVal === 'number') {
                      setFinalPriceVnd(finalVal);
                    }
                  }, 10);
                }}
                onKeyDown={(e) => {
                  handleVndInputKeyDown(e, (numVal) => {
                    const finalVal = numVal > 0 ? numVal : '';
                    setOriginalPriceVnd(finalVal);
                  });
                }}
                placeholder={initialDraft ? (lang === 'vi' ? 'VD: 600.000' : 'E.g. 600,000') : (lang === 'vi' ? 'VD: 5.000.000' : 'E.g. 5,000,000')}
                className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-medium text-[#24263e] focus:outline-none tabular-nums transition ${originalPriceError
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              {originalPriceVnd !== '' && !originalPriceError && (
                <p className="text-[11px] text-emerald-600 font-medium italic">
                  {numberToVietnameseWords(Number(originalPriceVnd))}
                </p>
              )}
              {originalPriceError && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{originalPriceError}</span>
                </p>
              )}
              {typeof originalPriceVnd === 'number' && originalPriceVnd > 0 && originalPriceVnd < 10000 && !originalPriceError && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'vi' ? 'Giá bạn nhập có vẻ quá thấp (< 10.000đ). Vui lòng kiểm tra lại.' : 'Price seems too low (< 10,000 VND). Please verify.'}</span>
                </p>
              )}
              {typeof originalPriceVnd === 'number' && originalPriceVnd > 100000000 && originalPriceVnd <= 1000000000 && !originalPriceError && (
                <p className="text-[11px] text-amber-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'vi' ? 'Giá bạn nhập có vẻ bất hợp lý (> 100 triệu). Hãy kiểm tra lại số lượng số 0.' : 'Price seems unusually high (> 100M VND). Please check zeros.'}</span>
                </p>
              )}
              <p className="text-[10.5px] text-slate-400 italic mt-1 leading-tight">
                {initialDraft
                  ? (lang === 'vi' ? 'Giá bán niêm yết hiện tại của sản phẩm trên sàn SecondLife.' : 'Current listed selling price of this product on SecondLife.')
                  : (lang === 'vi' ? 'Giá mua là một dữ kiện tham khảo cùng với mô tả, hình ảnh và tình trạng sản phẩm.' : 'Original purchase price is for reference only. AI will estimate fair market price.')}
              </p>
            </div>
          </div>

          {/* Thông tin kiện hàng giao hàng (Bước 1 — truyền cho AI & kiểm tra xe Lalamove từ đầu) */}
          <div id="shipping-package-section">
            {renderShippingPackageSection({ showSyncButtons: false })}
          </div>

          {/* Photo Checklist 3-6 Photos */}
          <div id="photos-section" className={`space-y-3 pt-2 border-t ${hasPhotoServiceError
            ? 'p-3 rounded-2xl border-2 border-amber-300 bg-amber-50/20'
            : photoUploadIssues.length > 0 || (hasSubmittedStep1 && photoError)
              ? 'p-3 rounded-2xl border-2 border-rose-300 bg-rose-50/20'
              : 'border-gray-100'}`}>
            <div>
              <label className="text-xs font-bold text-[#24263e] flex items-center gap-2">
                <span>Ảnh chụp sản phẩm thực tế (Tối thiểu 3 - Tối đa 6 ảnh) *</span>
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${hasPhotoServiceError
                    ? 'bg-amber-100 text-amber-900'
                    : photoUploadIssues.length > 0
                      ? 'bg-rose-100 text-rose-800'
                      : photoPreviews.length >= 3 && photoPreviews.length <= 6
                        ? 'bg-emerald-100 text-emerald-800'
                        : photoPreviews.length > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                >
                  Đã có: {photoPreviews.length}/6 ảnh {hasPhotoServiceError
                    ? (lang === 'vi' ? '· Chưa kiểm duyệt' : '· Review incomplete')
                    : photoUploadIssues.length > 0
                      ? (lang === 'vi' ? '· Cần sửa ảnh' : '· Needs attention')
                      : photoPreviews.length < 3 ? `(Thiếu ${3 - photoPreviews.length} ảnh)` : 'Đủ điều kiện'}
                </span>
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'vi'
                  ? 'Tải 3–6 ảnh thực tế của cùng một sản phẩm. Có thể chụp nhiều góc và ảnh cận chi tiết.'
                  : 'Upload 3–6 photos of the same product. Different angles and close-ups are welcome.'}
              </p>
            </div>

            {photoUploadIssues.length > 0 && (
              <div role="alert" className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${hasPhotoServiceError
                ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 break-words">
                  <p className="font-bold">
                    {hasPhotoServiceError
                      ? (lang === 'vi' ? 'Dịch vụ kiểm duyệt ảnh đang gián đoạn' : 'Photo review is temporarily unavailable')
                      : (lang === 'vi' ? 'Cần kiểm tra lại bộ ảnh' : 'Check the product photos')}
                  </p>
                  {photoUploadIssues.some((issue) => issue.previewUrl) && (
                    <p>{lang === 'vi' ? 'Kiểm tra lỗi bên dưới các ảnh được đánh dấu.' : 'See the error below each marked photo.'}</p>
                  )}
                  {photoUploadIssues.filter((issue) => !issue.previewUrl).map(({ message }, index) => (
                    <p key={index}>{message}</p>
                  ))}
                  {hasPhotoServiceError && (
                    <p className="mt-1">
                      {lang === 'vi'
                        ? 'Các ảnh đã chọn vẫn được giữ. Bấm lại tự đăng bài hoặc chat với AI để thử kiểm duyệt.'
                        : 'Your photos are still selected. Choose manual listing or AI chat again to retry the review.'}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Photos Preview Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {photoPreviews.map((previewUrl, idx) => {
                const issues = photoUploadIssues.filter((issue) => issue.previewUrl === previewUrl);
                const photoLabel = `${lang === 'vi' ? 'Ảnh' : 'Photo'} #${idx + 1}`;
                const hasIssues = issues.length > 0;
                return (
                  <div key={idx} id={`listing-photo-${idx}`} className="min-w-0 space-y-1.5">
                    <div className={`relative group rounded-2xl overflow-hidden border aspect-square bg-slate-50 flex items-center justify-center p-1 shadow-xs ${hasIssues ? 'border-rose-500 ring-1 ring-rose-500' : 'border-gray-200'}`}>
                      <img src={previewUrl} alt={photoLabel} aria-describedby={hasIssues ? `listing-photo-error-${idx}` : undefined} className="w-full h-full object-contain" />
                      <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold">
                        #{idx + 1}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(idx)}
                        disabled={isInitializingPost}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-80 hover:opacity-100 transition shadow-sm cursor-pointer disabled:opacity-50"
                        title={lang === 'vi' ? `Xóa ảnh #${idx + 1}` : `Remove photo #${idx + 1}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {hasIssues && (
                      <div id={`listing-photo-error-${idx}`} className="rounded-lg bg-rose-50 p-2 text-xs leading-snug text-rose-900 break-words">
                        <p className="font-bold">{photoLabel}</p>
                        {issues.map(({ message }, index) => <p key={index}>{message}</p>)}
                      </div>
                    )}
                  </div>
                );
              })}

              {photoPreviews.length < 6 && (
                <label className="border-2 border-dashed border-gray-300 hover:border-[#c34c36] rounded-2xl flex flex-col items-center justify-center gap-1.5 aspect-square bg-slate-50 hover:bg-slate-100 transition cursor-pointer text-slate-500 text-center p-2 group shadow-xs">
                  <div className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center group-hover:scale-105 group-hover:border-[#c34c36] transition shadow-xs">
                    <Camera className="w-4.5 h-4.5 text-slate-500 group-hover:text-[#c34c36] transition" />
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 group-hover:text-[#c34c36] transition">+ Thêm ảnh</span>
                  <input
                    type="file"
                    multiple
                    disabled={isInitializingPost}
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </label>
              )}
            </div>
            {hasSubmittedStep1 && photoError && (
              <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 animate-fadeIn pt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{photoError}</span>
              </p>
            )}
            {!hasSubmittedStep1 && photoPreviews.length > 0 && photoPreviews.length < 3 && (
              <p className="text-[11px] text-amber-700 font-medium flex items-center gap-1 animate-fadeIn pt-1">
                <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                <span>Vui lòng tải thêm ít nhất {3 - photoPreviews.length} ảnh nữa (bắt buộc tối thiểu 3 ảnh sản phẩm).</span>
              </p>
            )}
          </div>

          {/* Action Buttons: Tự Đăng Bài & Chat Với AI */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-4 border-t border-gray-100">
            <div className="text-xs text-slate-500 font-medium">
              <span>
                Đã chọn: <strong className={photoPreviews.length < 3 ? 'text-rose-600' : 'text-emerald-700'}>{photoPreviews.length}/6 ảnh</strong>
                {photoPreviews.length < 3 ? ' (Cần tối thiểu 3 ảnh để tiếp tục).' : '. Bạn có thể chọn tự điền thông tin hoặc để AI hỗ trợ.'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 justify-end">
              {/* Nút 1: Tự đăng bài / Tiếp tục bản nháp */}
              <button
                type="button"
                onClick={handleRequestManualPost}
                disabled={isInitializingPost || photoPreviews.length < 3}
                className="px-6 py-3.5 rounded-2xl font-black text-xs sm:text-sm shadow-xs flex items-center justify-center gap-2 transition cursor-pointer border-2 border-[#24263e]/20 bg-white text-[#24263e] hover:bg-slate-50 hover:border-[#24263e] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                title={
                  photoPreviews.length < 3
                    ? 'Vui lòng tải lên tối thiểu 3 ảnh sản phẩm để tiếp tục'
                    : postId || initialDraft?.id
                      ? 'Tiếp tục chỉnh sửa thông tin bản nháp'
                      : 'Tự nhập tiêu đề, mô tả và đăng bài nhanh chóng'
                }
              >
                {isInitializingPost && initMode === 'manual' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#c34c36]" />
                    <span>{lang === 'vi' ? 'Đang kiểm tra bộ ảnh…' : 'Checking photos…'}</span>
                  </>
                ) : (
                  <>
                    <PenLine className="w-4 h-4 text-[#c34c36]" />
                    <span>{postId || initialDraft?.id ? 'Tiếp tục soạn bản nháp' : 'Tự đăng bài'}</span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                  </>
                )}
              </button>

              {/* Nút 2: Chat với AI / Nhờ AI bổ sung */}
              <button
                type="button"
                onClick={handleTriggerAiChat}
                disabled={isInitializingPost || photoPreviews.length < 3}
                className="px-7 py-3.5 rounded-2xl font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2.5 transition cursor-pointer bg-gradient-to-r from-[#c34c36] to-[#24263e] text-white hover:opacity-95 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                title={
                  photoPreviews.length < 3
                    ? 'Vui lòng tải lên tối thiểu 3 ảnh sản phẩm để tiếp tục'
                    : postId || initialDraft?.id
                      ? 'Nhờ AI tối ưu mô tả cho bản nháp này'
                      : 'Sử dụng trí tuệ nhân tạo để phân tích ảnh và hoàn thiện mô tả'
                }
              >
                {isInitializingPost && initMode === 'ai' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    <span>{lang === 'vi' ? 'Đang kiểm tra và phân tích ảnh…' : 'Reviewing and analyzing photos…'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>{postId || initialDraft?.id ? 'Nhờ AI bổ sung mô tả' : 'Chat với AI'}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/20 text-amber-200 font-bold">
                      -1 credit ({credits?.chatCredits ?? 0})
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 2: MÔ TẢ AI, CHỈNH SỬA & TRỢ LÝ CHAT BỔ SUNG                         */}
      {/* ========================================================================= */}
      {currentStep === 2 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-[#24263e] flex items-center gap-2">
                {postMode === 'ai' ? (
                  <>
                    <Bot className="w-5 h-5 text-[#c34c36]" />
                    <span>{lang === 'vi' ? 'Bước 2: Hoàn thiện mô tả cùng trợ lý AI' : 'Step 2: AI Description & Chat'}</span>
                  </>
                ) : (
                  <>
                    <PenLine className="w-5 h-5 text-[#c34c36]" />
                    <span>{lang === 'vi' ? 'Bước 2: Tự nhập tiêu đề & mô tả sản phẩm' : 'Step 2: Manual Title & Description'}</span>
                  </>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {postMode === 'ai'
                  ? (lang === 'vi' ? 'Trò chuyện với Trợ lý AI để tự động hoàn thiện mô tả hoặc chỉnh sửa trực tiếp bên dưới.' : 'Chat with AI Assistant to refine your description or edit directly below.')
                  : (lang === 'vi' ? 'Bạn đang ở chế độ tự đăng bài. Nhập tiêu đề, mô tả và tình trạng của sản phẩm để tiếp tục.' : 'Manual mode: Enter title, description, and item condition to proceed.')}
              </p>
            </div>

            {/* Mode Switcher Pill */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setPostMode('manual');
                  setShowAiChatDrawer(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${postMode === 'manual' ? 'bg-white text-[#24263e] shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Tự đăng bài</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPostMode('ai');
                  setShowAiChatDrawer(true);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${postMode === 'ai' ? 'bg-[#c34c36] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Chat với AI</span>
              </button>
            </div>
          </div>

          {/* AI Vision Warning: Catalog / Promotional Photo Detected */}
          {postMode === 'ai' && isCatalogPhotoWarning && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3 shadow-xs animate-fadeIn">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-black text-amber-900 uppercase flex items-center gap-1.5 text-[11px]">
                  <span>Nhận định từ AI thị giác (Llava Vision)</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 font-bold text-[10px]">Ảnh catalog / quảng cáo</span>
                </div>
                <p className="leading-relaxed text-slate-700">
                  Hình ảnh bạn cung cấp là <strong>ảnh quảng cáo kỹ thuật số (ảnh catalog)</strong>, không phải ảnh chụp thực tế. Hệ thống AI chưa có cơ sở đánh giá độ hao mòn và tình trạng thực tế của sản phẩm.
                </p>
                <p className="text-[11px] text-amber-800 font-medium">
                  <em>Khuyến nghị:</em> Hãy trả lời các câu hỏi bên dưới hoặc gửi ảnh thực tế qua chat để AI định giá chính xác và viết bài chuẩn nhất.
                </p>
              </div>
            </div>
          )}

          {/* AI Initial Description Suggestion Box (Only shown if AI produced an actual description and not just warning/questions) */}
          {postMode === 'ai' && aiInitialMessage && !isCatalogPhotoWarning && parsedAiQuestions.length === 0 && (
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-slate-800 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-black text-[#24263e] flex items-center gap-1.5 uppercase text-[11px]">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  Gợi ý mô tả từ Gemini / Ollama AI:
                </span>
                <button
                  type="button"
                  onClick={() => setDescription(cleanDescriptionFromQuestionTemplate(aiInitialMessage))}
                  className="px-3 py-1 rounded-lg bg-[#24263e] hover:bg-black text-white text-[11px] font-bold transition cursor-pointer"
                >
                  Dùng mô tả này
                </button>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-700 italic">
                "{cleanDescriptionFromQuestionTemplate(aiInitialMessage)}"
              </p>
            </div>
          )}

          {/* Interactive AI Questionnaire: Hiện các câu hỏi cần người dùng trả lời và dưới mỗi câu thì hiện chỗ để điền */}
          {/* AI Visual Inspection Report: Hiển thị báo cáo nhận diện thị giác từ ảnh chụp */}
          {postMode === 'ai' && aiVisualReport && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50/80 via-slate-50 to-indigo-50/50 border border-blue-200/90 text-slate-800 text-xs space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-black text-blue-900 flex items-center gap-1.5 uppercase text-[11px] tracking-wide">
                  <Eye className="w-4 h-4 text-blue-600" />
                  Kết quả AI thẩm định hình ảnh thực tế:
                </span>
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-md flex items-center gap-1 border border-emerald-200">
                  <Check className="w-3 h-3" /> Ảnh chụp hợp lệ
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed italic">
                "{aiVisualReport}"
              </p>
              <div className="pt-1 border-t border-blue-200/50 text-[10px] text-slate-500">
                <span>* Đây là ghi nhận khách quan của AI qua ảnh để đối chiếu thông số và hỗ trợ định giá.</span>
              </div>
            </div>
          )}

          {effectiveQuestions.length > 0 && (
            <div className="bg-gradient-to-br from-amber-50/90 via-orange-50/30 to-white rounded-3xl p-4 sm:p-6 border-2 border-amber-200/90 shadow-xs space-y-5 overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-amber-200/70 pb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full bg-gradient-to-r from-amber-500 to-[#c34c36] text-white font-black text-xs flex items-center gap-1.5 shadow-xs">
                      <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                      <span>{lang === 'vi' ? 'Khảo sát chi tiết sản phẩm cùng AI' : 'AI Product Questionnaire'}</span>
                    </span>
                    <span className="text-xs font-extrabold text-[#24263e]">
                      {currentCategory?.name || 'Sản phẩm'} • {currentItem?.name || 'Thiết bị'}
                    </span>
                    {brand && (
                      <span className="text-xs font-bold text-slate-700 bg-white px-2 py-0.5 rounded-md border border-gray-200">
                        {brand}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    {lang === 'vi'
                      ? 'AI đã quét hình ảnh và phân tích danh mục. Hãy điền câu trả lời bên dưới mỗi câu hỏi để hệ thống định giá chính xác và tự động hoàn thiện mô tả.'
                      : 'AI analyzed your uploaded photos. Please fill in the answers under each question to help AI generate an accurate valuation and description.'}
                  </p>
                </div>

                {/* Progress Indicator */}
                <div className="flex items-center gap-2.5 bg-white px-3.5 py-2 rounded-2xl border border-amber-200 shadow-2xs self-start sm:self-auto shrink-0">
                  <div className="text-right">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tiến độ điền</div>
                    <div className="text-xs font-black text-[#c34c36]">
                      {answeredCount}/{effectiveQuestions.length} câu đã trả lời
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-900 font-black text-xs flex items-center justify-center border border-amber-300">
                    {Math.round((answeredCount / (effectiveQuestions.length || 1)) * 100)}%
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-amber-100/70 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-amber-500 via-orange-500 to-[#c34c36] h-full transition-all duration-300 rounded-full"
                  style={{ width: `${Math.round((answeredCount / (effectiveQuestions.length || 1)) * 100)}%` }}
                />
              </div>

              {/* Notice Message */}
              {applySuccessNotice && (
                <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold rounded-2xl flex items-center gap-2 animate-fadeIn shadow-2xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{applySuccessNotice}</span>
                </div>
              )}

              {/* List of Questions with Input Fields Underneath */}
              <div className="grid grid-cols-1 gap-3.5">
                {effectiveQuestions.map((q, idx) => {
                  const parsed = parseQuestionItem(q, idx);
                  const currentVal = questionAnswers[idx] || '';
                  const hasAnswer = currentVal.trim().length > 0;

                  return (
                    <div
                      key={idx}
                      className={`p-4 rounded-2xl border transition-all ${hasAnswer
                        ? 'bg-white border-emerald-300 shadow-xs'
                        : 'bg-white/85 border-amber-200/90 hover:border-amber-400 shadow-2xs'
                        }`}
                    >
                      {/* Tiêu đề & Số thứ tự */}
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 mt-0.5 ${hasAnswer ? 'bg-emerald-600 text-white shadow-2xs' : 'bg-[#24263e] text-white'
                              }`}
                          >
                            {hasAnswer ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <div>
                            <h4 className="text-xs font-black text-[#24263e] leading-snug">
                              {parsed.label}
                            </h4>
                            {parsed.hint && (
                              <p className="text-[11px] text-slate-500 italic mt-0.5">
                                {parsed.hint}
                              </p>
                            )}
                          </div>
                        </div>

                        {hasAnswer && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 shrink-0 flex items-center gap-1">
                            <Check className="w-3 h-3" /> Đã điền
                          </span>
                        )}
                      </div>

                      {/* Các nút bấm Gợi ý nhanh (+ 6 tháng, + 1 năm...) */}
                      {parsed.examples.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap mb-2 sm:pl-8">
                          <span className="text-[10px] text-slate-400 font-bold">Gợi ý nhanh (chọn nhiều):</span>
                          {parsed.examples.map((ex, exIdx) => {
                            const isSelected = isSuggestionActive(currentVal, ex);
                            return (
                              <button
                                key={exIdx}
                                type="button"
                                onClick={() => handleToggleSuggestion(idx, ex)}
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 ${isSelected
                                  ? 'bg-[#c34c36] text-white border-[#c34c36] shadow-2xs hover:bg-[#a83c28]'
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200 hover:border-amber-400'
                                  }`}
                                title={isSelected ? `Đã chọn - Bấm để bỏ chọn "${ex}"` : `Bấm để chọn thêm "${ex}"`}
                              >
                                {isSelected ? (
                                  <>
                                    <Check className="w-3 h-3 stroke-[2.5]" />
                                    <span>{ex}</span>
                                  </>
                                ) : (
                                  <span>+ {ex}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Ô Input nhập câu trả lời */}
                      <div className="sm:pl-8">
                        <div className="relative">
                          <input
                            type="text"
                            value={currentVal}
                            onChange={(e) => handleAnswerChange(idx, e.target.value)}
                            placeholder={
                              parsed.examples.length > 0
                                ? `VD: ${parsed.examples.slice(0, 3).join(', ')}...`
                                : 'Nhập câu trả lời cho câu hỏi này...'
                            }
                            className="w-full px-4 py-2.5 bg-slate-50 hover:bg-white focus:bg-white border border-gray-200 focus:border-[#c34c36] rounded-xl text-xs font-semibold text-[#24263e] focus:outline-none transition shadow-2xs"
                          />
                          {currentVal && (
                            <button
                              type="button"
                              onClick={() => handleAnswerChange(idx, '')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-600 flex items-center justify-center text-xs cursor-pointer transition"
                              title="Xóa câu trả lời"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Action Bar for Questionnaire */}
              <div className="mt-4 pt-3.5 border-t border-amber-200/80 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3.5">
                <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-1 min-w-0">
                  <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="leading-relaxed">
                    {answeredCount > 0
                      ? `Đã điền ${answeredCount}/${effectiveQuestions.length} câu trả lời. Bấm nút để AI viết bài mô tả hoàn chỉnh:`
                      : 'Hãy trả lời các câu hỏi phía trên để AI hỗ trợ viết bài mô tả chuẩn xác nhất.'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto shrink-0 justify-start sm:justify-end">
                  <button
                    type="button"
                    onClick={handleSendAnswersToAi}
                    disabled={answeredCount === 0 || isSubmittingAnswersToAi || (credits?.chatCredits ?? 0) < 1}
                    className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#dc4729] hover:opacity-95 text-white text-xs font-black flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer max-w-full"
                    title="Gửi câu trả lời để AI tổng hợp bài mô tả hoàn chỉnh (-1 credit chat)"
                  >
                    {isSubmittingAnswersToAi ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span className="whitespace-nowrap">AI đang viết mô tả...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-amber-200 shrink-0" />
                        <span className="whitespace-nowrap">Gửi AI hoàn thiện mô tả</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-black/30 text-[10px] font-bold text-amber-200 whitespace-nowrap shrink-0">
                          -1 credit (còn {credits?.chatCredits ?? 0})
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Main Editing Fields */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#24263e]">Tiêu đề bài đăng *</label>
                <button
                  type="button"
                  onClick={handleSuggestTitleWithAi}
                  disabled={isSuggestingTitle || (credits?.chatCredits ?? 0) < 1}
                  className="text-[11px] font-bold text-amber-800 hover:text-amber-950 bg-amber-100/90 hover:bg-amber-200 px-3 py-1 rounded-xl border border-amber-300 flex items-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-50"
                  title="Sử dụng AI để đặt tiêu đề hấp dẫn chuẩn sàn TMĐT (-1 credit AI chat)"
                >
                  {isSuggestingTitle ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700" />
                      <span>AI đang tạo tiêu đề...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>AI Gợi Ý Tiêu Đề</span>
                      <span className="text-[10px] bg-amber-200/80 text-amber-900 px-1.5 py-0.5 rounded-md font-bold">
                        -1 credit ({credits?.chatCredits ?? 0})
                      </span>
                    </>
                  )}
                </button>
              </div>
              <input
                id="title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Nồi cơm điện BlueStone 1,8 lít"
                className={`w-full px-4 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-[#24263e] focus:outline-none transition ${hasSubmittedStep2 && (!title || !title.trim())
                  ? 'border-rose-400 bg-rose-50/20 text-rose-700 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  }`}
              />
              <label className="block pt-2 text-xs font-semibold">
                {lang === 'vi' ? 'Tình trạng sản phẩm' : 'Product condition'}
                <select value={itemCondition} onChange={event => setItemCondition(event.target.value)}
                  className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                  {Object.entries(lang === 'vi'
                    ? { NEW: 'Chưa sử dụng', LIKE_NEW: 'Như mới', USED_GOOD: 'Đã dùng, còn tốt', USED_FAIR: 'Có hao mòn' }
                    : { NEW: 'Unused', LIKE_NEW: 'Like new', USED_GOOD: 'Used, good condition', USED_FAIR: 'Visible wear' }
                  ).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  {!['NEW', 'LIKE_NEW', 'USED_GOOD', 'USED_FAIR'].includes(itemCondition) && (
                    <option value={itemCondition}>
                      {itemCondition === 'USED' ? (lang === 'vi' ? 'Đã qua sử dụng' : 'Used') : itemCondition}
                    </option>
                  )}
                </select>
              </label>
              {hasSubmittedStep2 && (!title || !title.trim()) && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Vui lòng nhập tiêu đề bài đăng (tối thiểu 5 ký tự).</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-[#24263e]">Mô tả chi tiết sản phẩm *</label>
                </div>
                <span className="text-[10px] text-slate-400">{description.length}/10.000 ký tự</span>
              </div>
              <MarkdownDescriptionEditor
                id="description-input"
                rows={7}
                value={description}
                onChange={setDescription}
                placeholder="Mô tả chi tiết tình trạng sản phẩm, thông số kỹ thuật, phụ kiện kèm theo (hỗ trợ định dạng Markdown .md như **in đậm**, * gạch đầu dòng)..."
                hasError={Boolean(hasSubmittedStep2 && (!description || description.trim().length < 10))}
              />
              {hasSubmittedStep2 && (!description || description.trim().length < 10) && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Vui lòng nhập mô tả chi tiết sản phẩm (tối thiểu 10 ký tự) hoặc trả lời các câu hỏi khảo sát phía trên rồi bấm 'gửi AI hoàn thiện mô tả'.</span>
                </p>
              )}
              {postMode === 'manual' && (
                <p className="text-[11px] text-slate-500 italic mt-1">
                  * Đối với tự mô tả bài đăng, bạn cần mô tả cụ thể và kỹ càng tình trạng, chức năng, phụ kiện đi kèm để tránh khiếu nại sau này.
                </p>
              )}
            </div>


            {/* Tóm tắt Thông tin kiện hàng đã nhập ở Bước 1 + tùy chọn sửa nhanh */}
            <div className="space-y-3">
              <div className="p-3.5 bg-slate-50/80 border border-slate-200/90 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <Truck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="text-xs min-w-0">
                    <span className="font-bold text-[#24263e]">Thông tin kiện hàng (từ Bước 1): </span>
                    <span className="text-slate-700 font-semibold">
                      {typeof shippingWeight === 'number' && shippingWeight >= 1
                        ? `${Number((shippingWeight / 1000).toFixed(3))} kg (${shippingWeight.toLocaleString('vi-VN')} g)`
                        : 'Chưa có trọng lượng'}
                      {' • '}
                      {hasCompletePackageDimensions()
                        ? `${shippingLength} × ${shippingWidth} × ${shippingHeight} cm`
                        : 'Chưa đủ kích thước'}
                      {' • '}
                      {canDisassemble ? 'Tháo rời được' : 'Nguyên khối'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSyncShippingToDescription}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition cursor-pointer"
                    title="Đồng bộ trọng lượng & kích thước xuống Mô tả chi tiết sản phẩm"
                  >
                    ↓ Đồng bộ vào mô tả
                  </button>
                  <button
                    type="button"
                    onClick={handleSyncShippingFromDescription}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition cursor-pointer"
                    title="Đọc trọng lượng & kích thước từ Mô tả chi tiết sản phẩm"
                  >
                    ↑ Lấy từ mô tả
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsStep2ShippingExpanded((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-[#24263e] border border-slate-300 text-[11px] font-bold transition cursor-pointer"
                  >
                    {isStep2ShippingExpanded ? 'Thu gọn' : 'Chỉnh sửa'}
                  </button>
                </div>
              </div>
              {isStep2ShippingExpanded && renderShippingPackageSection({ showSyncButtons: false })}
            </div>
          </div>

          {/* Navigation Buttons */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-gray-100">
            <div
              className="px-4 py-2.5 rounded-xl border border-gray-200 bg-slate-50 text-slate-400 text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed select-none opacity-70 w-full sm:w-auto"
              title="Không thể quay lại bước trước sau khi đã chuyển bước"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Không thể quay lại Bước 1</span>
            </div>

            <button
              onClick={handleGoToStep3}
              disabled={isFinalizingChat}
              className="px-6 py-2.5 rounded-xl bg-[#24263e] hover:bg-black text-white text-xs font-black shadow-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 w-full sm:w-auto"
            >
              {isFinalizingChat ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tổng hợp mô tả...</span>
                </>
              ) : (
                <>
                  <span>Tiếp tục: Xác nhận mô tả</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 3: LƯU DRAFT & XÁC NHẬN MÔ TẢ (PUT /draft & POST /accept-description)*/}
      {/* ========================================================================= */}
      {currentStep === 3 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div>
            <h3 className="text-lg font-black text-[#24263e] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>{lang === 'vi' ? 'Bước 3: Lưu draft & xác nhận nội dung mô tả' : 'Step 3: Save Draft & Accept Description'}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Theo quy chuẩn hệ thống, mô tả phải được xác nhận trước khi bước vào quy trình định giá AI và đăng bài.
            </p>
          </div>

          {/* Summary Card of Description to Accept */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <span className="text-xs font-bold text-slate-500 uppercase">Nội dung sẽ được xác nhận:</span>
              <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${descriptionAccepted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {descriptionAccepted ? 'Đã xác nhận trước đó' : 'Chờ xác nhận'}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-bold text-slate-500 block">Tiêu đề:</span>
              <h4 className="text-sm font-black text-[#24263e]">{title}</h4>
            </div>

            <div>
              <span className="text-[11px] font-bold text-slate-500 block">Phân loại tình trạng:</span>
              <span className="text-xs font-bold text-slate-800">{formatConditionGrade(itemCondition, lang) || (lang === 'vi' ? 'Đã qua sử dụng' : 'Used')}</span>
            </div>

            <div>
              <span className="text-[11px] font-bold text-slate-500 block mb-1">Mô tả sản phẩm:</span>
              <div className="p-3 bg-white rounded-xl border border-gray-200 max-h-56 overflow-y-auto subtle-scrollbar">
                <MarkdownContent content={description} />
              </div>
            </div>
          </div>

          {/* Responsibility Warning */}
          <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block mb-0.5">Quy định thẩm định nội dung:</span>
              <span>Đối chiếu mô tả với ảnh và tình trạng thực tế. Sửa thông số, bảo hành hoặc tình trạng vận hành chưa được xác nhận trước khi định giá.</span>
            </div>
          </div>

          {/* Manual Pricing Option */}
          <div className="pt-4 border-t border-gray-100 space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer p-2 rounded-xl border border-transparent hover:bg-slate-50 transition">
                <input
                  type="radio"
                  name="pricingMethod"
                  checked={!isManualPricingInStep3}
                  onChange={() => setIsManualPricingInStep3(false)}
                  className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-sm font-bold text-slate-700">Dùng AI định giá (Đề xuất)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer p-2 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100/70 transition shadow-2xs">
                <input
                  type="radio"
                  name="pricingMethod"
                  checked={isManualPricingInStep3}
                  onChange={() => {
                    setIsManualPricingInStep3(true);
                    if (!finalPriceVnd && typeof originalPriceVnd === 'number' && originalPriceVnd > 0) {
                      const fastP = Math.round((originalPriceVnd * 0.5) / 10000) * 10000;
                      setFinalPriceVnd(fastP);
                    }
                  }}
                  className="w-4 h-4 text-amber-600 focus:ring-amber-500"
                />
                <span className="text-sm font-black text-amber-950">Tự định giá</span>
              </label>
            </div>

            {isManualPricingInStep3 && (
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <label className="block text-xs font-bold text-slate-700 mb-1">Nhập giá bán mong muốn (VNĐ) <span className="text-red-500">*</span></label>
                <div className="relative max-w-sm">
                  <input
                    type="text"
                    id="manual-price-step3-input"
                    inputMode="numeric"
                    maxLength={15}
                    value={finalPriceVnd > 0 ? formatVndInput(finalPriceVnd.toString()) : ''}
                    onChange={(e) => {
                      handleVndInputChange(e, (numVal) => {
                        setFinalPriceVnd(numVal);
                      }, 11);
                    }}
                    onKeyDown={(e) => {
                      handleVndInputKeyDown(e, (numVal) => {
                        setFinalPriceVnd(numVal);
                      });
                    }}
                    placeholder="VD: 500.000"
                    className={`w-full pl-4 pr-12 py-3 rounded-xl border ${hasSubmittedStep3 && (!finalPriceVnd || finalPriceVnd < 1000 || finalPriceVnd > 1000000000)
                      ? 'border-rose-500 ring-2 ring-rose-200 bg-rose-50/20'
                      : 'border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20'
                      } outline-none font-black text-slate-800 transition-all tabular-nums`}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">đ</span>
                </div>
                {finalPriceVnd > 0 && finalPriceVnd <= 1000000000 && (
                  <p className="text-[11px] text-emerald-600 font-medium italic mt-1.5">
                    {numberToVietnameseWords(finalPriceVnd)}
                  </p>
                )}
                {hasSubmittedStep3 && (!finalPriceVnd || finalPriceVnd < 1000) && (
                  <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'vi' ? 'Vui lòng nhập giá bán tối thiểu 1.000đ.' : 'Please enter a minimum price of 1,000 VND.'}</span>
                  </p>
                )}
                {finalPriceVnd > 1000000000 && (
                  <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'vi' ? 'Giá bán không được vượt quá 1.000.000.000đ (1 tỷ VNĐ).' : 'Price cannot exceed 1,000,000,000 VND.'}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-gray-100">
            <button type="button" onClick={() => { setDescriptionAccepted(false); setCurrentStep(2); }}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold">
              {lang === 'vi' ? 'Chỉnh sửa nội dung' : 'Edit listing details'}
            </button>

            <button
              onClick={handleSaveAndAcceptDescription}
              disabled={isAcceptingDescription}
              className="px-8 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 w-full sm:w-auto"
            >
              {isAcceptingDescription ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang lưu và xác nhận...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{isManualPricingInStep3 ? 'Lưu, đặt giá & sang bước đăng bài' : 'Xác nhận mô tả & tiếp tục định giá AI'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 4: ĐỊNH GIÁ AI & CHỌN GIÁ BÁN                                        */}
      {/* ========================================================================= */}
      {currentStep === 4 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-[#24263e] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <span>{lang === 'vi' ? 'Bước 4: Định giá bằng AI & chọn giá bán' : 'Step 4: AI Valuation & Set Price'}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                AI ước tính khoảng giá dựa trên thông tin sản phẩm. Bạn có thể áp dụng mức gợi ý hoặc tự nhập giá bán.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLoadValuationHistory}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>Xem lịch sử định giá</span>
            </button>
          </div>

          {/* Credit VALUATION Box & Trigger Button */}
          <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 to-[#24263e] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
            <div>
              <span className="text-[11px] font-bold text-slate-400 block uppercase tracking-wider">Tín dụng định giá AI</span>
              <div className="text-base font-black flex items-center gap-2 mt-0.5">
                <span>Bạn đang có:</span>
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-mono font-black text-sm">
                  {credits?.valuationCredits ?? 0} lượt
                </span>
              </div>
              <span className="text-[11px] text-slate-300 block mt-1">
                * Mỗi lần định giá thành công trừ 1 định giá.
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if ((credits?.valuationCredits ?? 0) < 1) {
                    setShowNoValuationModal(true);
                    return;
                  }
                  handleRunAiValuation();
                }}
                disabled={isEstimatingPrice}
                className="px-5 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                {isEstimatingPrice ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>AI đang phân tích sản phẩm...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{valuationResult ? 'Định giá lại bằng AI (-1 Credit)' : 'Định giá bằng AI (-1 Credit)'}</span>
                    <span className="text-[10px] opacity-80 font-bold bg-black/20 px-1.5 py-0.5 rounded">
                      Còn: {credits?.valuationCredits ?? 0}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {valuationInputError && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <p>{lang === 'vi' ? 'Chưa đủ thông tin để định giá. Hãy bổ sung loại sản phẩm, tình trạng hoạt động hoặc lỗi đã biết.' : 'Add the product type, working condition or known defects to request an estimate.'}</p>
              <button type="button" className="mt-2 font-semibold underline" onClick={() => {
                setValuationInputError(false);
                setDescriptionAccepted(false);
                setCurrentStep(2);
              }}>{lang === 'vi' ? 'Chỉnh sửa mô tả' : 'Edit description'}</button>
            </div>
          )}

          {/* Hộp trạng thái AI đang phân tích */}
          {isEstimatingPrice && (
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-300 animate-fadeIn shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" />
                  <span>AI đang xem xét mô tả và tình trạng sản phẩm...</span>
                </div>
                <span className="text-[10px] text-amber-800 bg-amber-100/90 border border-amber-300 px-2.5 py-0.5 rounded-full font-bold self-start sm:self-auto">
                  Đang xử lý (~5-8s)
                </span>
              </div>
            </div>
          )}

          {/* AI Valuation Result Card */}
          {valuationResult && (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-emerald-900 flex items-center gap-1.5 uppercase">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Kết quả định giá thành công từ mô hình AI
                </span>
                <span className="text-[11px] text-emerald-700 font-bold font-mono">
                  Mã Y/c: {valuationRequestId ? valuationRequestId.slice(0, 8) : 'Live'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-white rounded-xl border border-emerald-100 shadow-xs">
                  <span className="text-[11px] text-slate-500 font-bold block">Khoảng giá hợp lý:</span>
                  <div className="text-sm font-black text-slate-800 mt-1">
                    {formatVND(valuationResult.fairPriceMin)} - {formatVND(valuationResult.fairPriceMax)}
                  </div>
                </div>

                <div className="p-4 bg-gradient-to-br from-amber-50 to-amber-100 rounded-xl border border-amber-300 shadow-sm ring-2 ring-amber-400/30 flex flex-col justify-center items-center text-center">
                  <span className="text-[11px] text-amber-800 font-bold block uppercase tracking-wider mb-1">Giá đề xuất dễ bán nhất:</span>
                  <div className="text-2xl font-black text-[#c34c36]">
                    {formatVND(valuationResult.suggestedPrice)}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setFinalPriceVnd(valuationResult.suggestedPrice)}
                  className="w-full py-3.5 bg-gradient-to-r from-[#c34c36] to-red-600 hover:from-red-600 hover:to-red-700 text-white rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 shadow-md"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>Áp dụng giá gợi ý</span>
                </button>
                <div className="flex items-start gap-2 bg-white/50 p-3 rounded-xl border border-emerald-100">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-emerald-800 italic leading-relaxed">
                    <strong>Lưu ý:</strong> Mức giá trên được AI tính toán độc lập dựa trên tình trạng hao mòn, không phụ thuộc hoàn toàn vào giá mua gốc mà bạn đã nhập.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* History Modal / Drawer */}
          {showValuationHistory && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#24263e]">Lịch sử các lần định giá cho bài đăng này:</span>
                <button
                  onClick={() => setShowValuationHistory(false)}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  × Đóng
                </button>
              </div>
              {valuationHistory.length > 0 ? (
                <div className="space-y-2">
                  {valuationHistory.map((h, i) => (
                    <div key={i} className="p-2.5 bg-white rounded-xl border border-gray-200 text-xs flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-800">{formatVND(h.suggestedPrice)}</span>
                        <span className="text-[10px] text-slate-400 ml-2">Khoảng: {formatVND(h.fairPriceMin)} - {formatVND(h.fairPriceMax)}</span>
                      </div>
                      <span className="text-[10px] text-slate-500">{h.createdAt ? new Date(h.createdAt).toLocaleDateString() : 'Vừa xong'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">Chưa có lịch sử định giá trước đó.</p>
              )}
            </div>
          )}

          {/* Price Input Form */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#24263e] uppercase">
                Giá bán của bạn (VND) *
              </label>
              <span className="text-lg font-black text-[#c34c36]">
                {formatVND(finalPriceVnd)}
              </span>
            </div>

            <div className="relative">
              <input
                type="text"
                id="final-price-step4-input"
                inputMode="numeric"
                maxLength={15}
                value={finalPriceVnd > 0 ? formatVndInput(finalPriceVnd.toString()) : ''}
                onChange={(e) => {
                  handleVndInputChange(e, (numVal) => {
                    setFinalPriceVnd(numVal);
                  }, 11);
                }}
                onKeyDown={(e) => {
                  handleVndInputKeyDown(e, (numVal) => {
                    setFinalPriceVnd(numVal);
                  });
                }}
                className={`w-full px-4 py-3 bg-white border ${!finalPriceVnd || finalPriceVnd < 1000 || finalPriceVnd > 1000000000
                  ? 'border-rose-400 focus:border-rose-500 ring-2 ring-rose-200'
                  : 'border-gray-200 focus:border-[#c34c36]'
                  } rounded-xl text-sm font-black text-slate-900 focus:outline-none tabular-nums`}
              />
            </div>
            {(!finalPriceVnd || finalPriceVnd < 1000) && (
              <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'vi' ? 'Vui lòng nhập giá bán tối thiểu 1.000đ.' : 'Please enter a minimum price of 1,000 VND.'}</span>
              </p>
            )}
            {finalPriceVnd > 0 && finalPriceVnd <= 1000000000 && (
              <p className="text-[11px] text-emerald-600 font-medium italic mt-1">
                {numberToVietnameseWords(finalPriceVnd)}
              </p>
            )}
            {finalPriceVnd > 1000000000 && (
              <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 mt-1 animate-fadeIn">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'vi' ? 'Giá bán không được vượt quá 1.000.000.000đ (1 tỷ VNĐ).' : 'Price cannot exceed 1,000,000,000 VND.'}</span>
              </p>
            )}
            {valuationResult && finalPriceVnd > valuationResult.fairPriceMax * 1.3 && (
              <span></span>
            )}

            {/* High-value threshold notice (> thresholdPrice VND) */}
            {requiresPreListingInspection && (
              <div className="p-3.5 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="font-bold block text-cyan-950">
                    Sản phẩm giá trị cao (trên {formatVND(highValueThreshold)}):
                  </span>
                  <span className="text-cyan-900 block">
                    Sản phẩm có giá cao hơn ngưỡng này phải kiểm định trước khi đăng.
                    1 credit đăng bài chỉ được trừ sau khi sản phẩm kiểm định đạt và bài qua duyệt cuối.
                  </span>
                  <p className="text-[11px] text-cyan-800 bg-white/70 p-2 rounded-lg border border-cyan-200/80 mt-1">
                    <strong>Về bước Chọn hình thức kiểm định.</strong> Màn hình chọn hình thức và nhận báo giá chi tiết sẽ <strong>tự động mở ra ngay sau khi bạn hoàn tất Bước 5 và bấm nút &quot;Gửi bài đăng&quot;</strong>.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-gray-100">
            <div
              className="px-4 py-2.5 rounded-xl border border-gray-200 bg-slate-50 text-slate-400 text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed select-none opacity-70 w-full sm:w-auto"
              title="Không thể quay lại bước trước sau khi đã chuyển bước"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Không thể quay lại Bước 3</span>
            </div>

            <button
              onClick={handleGoToStep5}
              disabled={!finalPriceVnd || finalPriceVnd < 1000 || finalPriceVnd > 1000000000}
              className="px-6 py-2.5 rounded-xl bg-[#24263e] hover:bg-black text-white text-xs font-black shadow-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 w-full sm:w-auto"
            >
              <span>Tiếp tục: Xem lại & Gửi đăng</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 5: XEM LẠI & GỬI ĐĂNG BÀI (POST /api/v1/posts/submit/{postId})       */}
      {/* ========================================================================= */}
      {currentStep === 5 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div>
            <h3 className="text-lg font-black text-[#24263e] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#c34c36]" />
              <span>{lang === 'vi' ? 'Bước 5: Xem lại thông tin & gửi đăng bài' : 'Step 5: Review & Submit Listing'}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Kiểm tra toàn bộ thông tin lần cuối trước khi nộp duyệt bài đăng lên hệ thống SecondLife.
            </p>
          </div>

          {/* Final Summary Card */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tiêu đề bài đăng</span>
                <h4 className="text-base font-black text-[#24263e]">{title}</h4>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Giá niêm yết</span>
                <span className="text-xl font-black text-[#c34c36]">{formatVND(finalPriceVnd)}</span>
              </div>
            </div>

            {/* Photos Preview */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-600">Bộ ảnh sản phẩm đã tải:</span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${photoPreviews.length >= 3 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>
                  {photoPreviews.length}/6 ảnh {photoPreviews.length < 3 ? '(Chưa đủ 3 ảnh tối thiểu)' : 'Đạt chuẩn'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {photoPreviews.map((p, i) => (
                  <img
                    key={i}
                    src={p}
                    alt=""
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&q=80&w=800';
                    }}
                    className="w-16 h-16 rounded-xl object-cover border border-gray-200 shadow-xs"
                  />
                ))}
              </div>
              {photoPreviews.length < 3 && (
                <div className="mt-2.5 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-950 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="font-bold">Bài đăng bắt buộc phải có tối thiểu 3 ảnh sản phẩm thực tế.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer transition"
                  >
                    Bổ sung ảnh (Bước 1)
                  </button>
                </div>
              )}
            </div>

            {/* Description Preview */}
            <div>
              <span className="text-xs font-bold text-slate-600 block mb-1">Mô tả sản phẩm:</span>
              <div className="p-3.5 bg-white rounded-xl border border-gray-200 max-h-48 overflow-y-auto subtle-scrollbar">
                <MarkdownContent content={description} />
              </div>
            </div>

            {/* Thông tin đóng gói Lalamove */}
            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                  <Truck className="w-4 h-4 text-blue-600" />
                  Thông tin kiện hàng (Sử dụng để tính phí vận chuyển):
                </span>
                <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Đã cố định
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-3.5 rounded-xl border border-gray-200">
                <div className="p-2 rounded-lg bg-slate-50/50">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Trọng lượng</label>
                  <div className="mt-1 text-xs font-bold text-[#24263e]">
                    {displayWeight}
                  </div>
                  {weightUnit === 'kg' && typeof shippingWeight === 'number' && shippingWeight >= 1 && (
                    <div className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                      = {shippingWeight.toLocaleString('vi-VN')} gram
                    </div>
                  )}
                </div>

                <div className={`p-2 rounded-lg ${isLengthLessThanWidth ? 'bg-rose-50 border border-rose-200' : 'bg-slate-50/50'}`}>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Chiều dài</label>
                  <div className="mt-1 text-xs font-bold text-[#24263e]">
                    {displayLength}
                  </div>
                  {dimensionUnit === 'm' && typeof shippingLength === 'number' && shippingLength >= 1 && (
                    <div className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                      = {shippingLength} cm
                    </div>
                  )}
                </div>

                <div className={`p-2 rounded-lg ${isLengthLessThanWidth ? 'bg-rose-50 border border-rose-200' : 'bg-slate-50/50'}`}>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Chiều rộng</label>
                  <div className="mt-1 text-xs font-bold text-[#24263e]">
                    {displayWidth}
                  </div>
                  {dimensionUnit === 'm' && typeof shippingWidth === 'number' && shippingWidth >= 1 && (
                    <div className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                      = {shippingWidth} cm
                    </div>
                  )}
                </div>

                <div className="p-2 rounded-lg bg-slate-50/50">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Chiều cao</label>
                  <div className="mt-1 text-xs font-bold text-[#24263e]">
                    {displayHeight}
                  </div>
                  {dimensionUnit === 'm' && typeof shippingHeight === 'number' && shippingHeight >= 1 && (
                    <div className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                      = {shippingHeight} cm
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between px-3 py-2 bg-slate-50/80 rounded-lg border border-slate-200/70 text-xs">
                <span className="text-slate-500 font-medium">Khả năng tháo rời:</span>
                <span className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${canDisassemble
                  ? 'bg-blue-100 text-blue-800 border border-blue-200'
                  : 'bg-slate-200 text-slate-700'
                  }`}>
                  {canDisassemble ? 'Có (Tháo rời được)' : 'Không (Nguyên khối)'}
                </span>
              </div>

              {/* Cảnh báo nếu kích thước kiện hàng không hợp lệ hoặc không có phương tiện phù hợp (ẩn banner thông báo đủ xe Lalamove ở Bước 5) */}
              {isLengthLessThanWidth ? (
                <div className="mt-2.5 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-950 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="font-bold">
                      Kích thước không hợp lệ: Chiều dài phải lớn hơn hoặc bằng chiều rộng.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer transition"
                  >
                    Sửa ngay
                  </button>
                </div>
              ) : fitting.length === 0 ? (
                <div className="mt-2.5 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-950 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="font-bold">
                    Chưa có phương tiện Lalamove nào phù hợp với kiện hàng tại điểm lấy hàng này.
                  </span>
                </div>
              ) : null}
            </div>



          </div>

          {/* Hướng dẫn quy trình Kiểm định trước khi đăng cho sản phẩm giá trị cao */}
          {requiresPreListingInspection && !submitResult && (
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-cyan-50/90 to-blue-50/70 border border-cyan-200 text-cyan-950 text-xs space-y-3 shadow-2xs">
              <div className="flex items-center gap-2 font-black text-cyan-900">
                <ShieldCheck className="w-5 h-5 text-cyan-700 shrink-0" />
                <span className="text-sm">Quy trình kiểm định bắt buộc trước khi đăng bán.</span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                Sản phẩm của bạn có giá <strong className="text-[#c34c36] font-bold">{formatVND(finalPriceVnd)}</strong> (vượt ngưỡng kiểm định bắt buộc {formatVND(highValueThreshold)}).

              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-white border border-cyan-200/80 shadow-2xs">
                  <div className="font-bold text-cyan-950 flex items-center gap-1.5 mb-1">
                    <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[10px] font-black">1</span>
                    <span>Kiểm định tại nhà</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    Kỹ thuật viên sàn đến tận địa chỉ người bán kiểm tra sản phẩm trực tiếp.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-cyan-200/80 shadow-2xs">
                  <div className="font-bold text-cyan-950 flex items-center gap-1.5 mb-1">
                    <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[10px] font-black">2</span>
                    <span>Kiểm định tại Trung tâm</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    Gửi thiết bị đến trung tâm kiểm định kiểm định của SecondLife.
                  </p>
                </div>
              </div>
              <div className="p-2.5 bg-cyan-100/70 rounded-xl text-[11px] text-cyan-950 font-medium flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                <span>Bấm <strong>&quot;Gửi bài đăng&quot;</strong> bên dưới để hệ thống khởi tạo đơn kiểm định và mở màn hình chọn hình thức & nhận báo giá chi tiết.</span>
              </div>
            </div>
          )}

          {/* Submission Result Banner */}
          {submitResult && (
            <div
              className={`p-5 rounded-2xl border space-y-4 animate-fadeIn ${submitResult.status === 'ACTIVE'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : submitResult.status === 'INSUFFICIENT_CREDIT'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : submitResult.status === 'PENDING_INSPECTION'
                    ? 'bg-cyan-50 border-cyan-300 text-cyan-950'
                    : submitResult.status === 'PENDING'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
            >
              <div className="flex items-start gap-3">
                {submitResult.status === 'ACTIVE' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : submitResult.status === 'INSUFFICIENT_CREDIT' ? (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                ) : submitResult.status === 'PENDING_INSPECTION' ? (
                  <ShieldCheck className="w-6 h-6 text-cyan-600 shrink-0 mt-0.5" />
                ) : submitResult.status === 'PENDING' ? (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <h4 className="font-black text-sm uppercase">
                    {submitResult.status === 'ACTIVE'
                      ? 'Đăng bài thành công! (ACTIVE)'
                      : submitResult.status === 'READY_TO_PUBLISH'
                        ? 'Đã đạt kiểm định · Sẵn sàng đăng bán'
                        : submitResult.status === 'INSUFFICIENT_CREDIT'
                          ? 'Cần nạp thêm Credit để thanh toán phí kiểm định'
                          : submitResult.status === 'PENDING_INSPECTION' ||
                            submitResult.nextAction === 'SELECT_INSPECTION_METHOD' ||
                            submitResult.nextAction === 'PAY_INSPECTION_FEE' ||
                            submitResult.nextAction === 'TRACK_INSPECTION' ||
                            submitResult.nextAction === 'TRACK_INSPECTION_RETURN'
                            ? 'Kiểm định bắt buộc trước khi đăng'
                            : submitResult.status === 'PENDING' || submitResult.nextAction === 'WAIT_FOR_LISTING_REVIEW'
                              ? 'Chờ staff kiểm duyệt bài đăng'
                              : 'Bài đăng bị từ chối'}
                  </h4>
                  <p className="text-xs leading-relaxed">
                    {submitResult.message || (
                      submitResult.status === 'ACTIVE'
                        ? 'Bài đăng của bạn đã được xuất bản công khai lên Sàn đồ cũ.'
                        : submitResult.status === 'INSUFFICIENT_CREDIT'
                          ? `Sản phẩm có giá trị cao hơn ngưỡng bắt buộc phải qua kiểm định. Bạn chưa có đủ số dư để nộp phí.`
                          : submitResult.status === 'PENDING_INSPECTION' ||
                            submitResult.nextAction === 'SELECT_INSPECTION_METHOD'
                            ? 'Sản phẩm có giá trị cao cần kiểm định trước khi hiển thị công khai. Vui lòng chọn hình thức kiểm định.'
                            : submitResult.status === 'PENDING' || submitResult.nextAction === 'WAIT_FOR_LISTING_REVIEW'
                              ? `Bài đăng đang chờ nhân viên kiểm duyệt nội dung trước khi xuất bản.${submitResult.inspectionRequired ? ' Lưu ý: Sản phẩm có yêu cầu kiểm định bắt buộc, sau khi nhân viên duyệt nội dung bạn sẽ tiến hành chọn hình thức kiểm định.' : ''}`
                              : (submitResult.reviewReason || 'Bài đăng không đạt tiêu chuẩn nội dung của sàn. Không trừ credit.')
                    )}
                  </p>
                </div>
              </div>

              {/* Fee Breakdown if Inspection is required */}
              {submitResult.inspectionRequired && (
                <div className="p-3.5 bg-white/90 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Phí kiểm định kỹ thuật:</span>
                    <span className="font-black text-slate-800">
                      {formatVND(Number(submitResult.inspectionFee))}
                    </span>
                  </div>

                  {submitResult.creditShortfall != null && Number(submitResult.creditShortfall) > 0 && (
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-rose-600 block text-[11px] font-bold">Số tiền/credit còn thiếu:</span>
                      <span className="font-black text-rose-600 text-sm">
                        {formatVND(Number(submitResult.creditShortfall))}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {submitResult.duplicateMatches && submitResult.duplicateMatches.length > 0 && (
                <div className="p-3 bg-white/80 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-slate-700 block">Danh sách bài đối chiếu trùng khớp:</span>
                  <div className="font-mono text-[11px] text-slate-600">
                    {submitResult.duplicateMatches.join(', ')}
                  </div>
                </div>
              )}

              {/* Thẻ hiển thị số dư Credit hiện tại của người bán */}
              <div className="p-3 bg-white/95 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="font-bold text-slate-800">Số dư Credit hiện tại:</span>
                </div>
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] text-slate-500 font-medium">Đăng bài:</span>
                    <span className="font-mono font-black text-emerald-700 text-xs">
                      {credits?.postCredits ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] text-slate-500 font-medium">Định giá AI:</span>
                    <span className="font-mono font-black text-amber-800 text-xs">
                      {credits?.valuationCredits ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] text-slate-500 font-medium">Chat AI:</span>
                    <span className="font-mono font-black text-cyan-800 text-xs">
                      {credits?.chatCredits ?? 0}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {submitResult.status === 'INSUFFICIENT_CREDIT' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenTopUp ? onOpenTopUp() : showToast('Vui lòng truy cập trang Ví để nạp Credit.')}
                      className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a83c28] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-300" />
                      <span>Nạp thêm Credit ngay</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCheckCreditsManual}
                      disabled={isLoadingCredits}
                      className="px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-2xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCredits ? 'animate-spin text-amber-500' : 'text-slate-500'}`} />
                      <span>{isLoadingCredits ? 'Đang kiểm tra...' : 'Kiểm tra lại số dư credit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitPostFinal}
                      disabled={isSubmittingPost}
                      className="px-4 py-2 rounded-xl bg-[#24263e] hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                    >
                      Thử gửi lại bài đăng
                    </button>
                  </>
                ) : (
                  <>
                    {submitResult.status === 'REJECTED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const reason = ((submitResult.reviewReason || submitResult.message || '') + '').toLowerCase();
                            setSubmitResult(null);
                            if (
                              reason.includes('năm mua') ||
                              reason.includes('mua') ||
                              reason.includes('tương lai') ||
                              reason.includes('ảnh') ||
                              reason.includes('hình ảnh') ||
                              reason.includes('danh mục') ||
                              reason.includes('loại sản phẩm') ||
                              reason.includes('thương hiệu') ||
                              reason.includes('giá gốc')
                            ) {
                              setCurrentStep(1);
                            } else if (
                              reason.includes('mô tả') ||
                              reason.includes('tiêu đề') ||
                              reason.includes('nội dung')
                            ) {
                              setCurrentStep(2);
                            } else if (reason.includes('giá') || reason.includes('price')) {
                              setCurrentStep(4);
                            } else {
                              setCurrentStep(1);
                            }
                          }}
                          className="px-4 py-1.5 rounded-xl bg-[#c34c36] hover:bg-[#a83c28] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Sửa lại thông tin</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setSubmitResult(null);
                            await handleSubmitPostFinal();
                          }}
                          className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Gửi duyệt lại</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleCheckCreditsManual}
                      disabled={isLoadingCredits}
                      className="px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-2xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCredits ? 'animate-spin text-amber-500' : 'text-slate-500'}`} />
                      <span>{isLoadingCredits ? 'Đang kiểm tra...' : 'Kiểm tra lại số dư credit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFinishAndExit()}
                      className="px-4 py-1.5 rounded-xl bg-[#24263e] hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                    >
                      Hoàn tất & Về Sàn đồ cũ
                    </button>
                    {(submitResult.status === 'PENDING_INSPECTION' ||
                      submitResult.nextAction === 'SELECT_INSPECTION_METHOD' ||
                      submitResult.nextAction === 'PAY_INSPECTION_FEE' ||
                      submitResult.nextAction === 'TRACK_INSPECTION' ||
                      submitResult.nextAction === 'TRACK_INSPECTION_RETURN') && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreListingOrderId(submitResult.inspectionOrderId || null);
                            setPreListingNextAction(submitResult.nextAction || 'SELECT_INSPECTION_METHOD');
                            setIsPreListingWorkflowOpen(true);
                          }}
                          className="px-5 py-1.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black transition flex items-center gap-1.5 shadow-md cursor-pointer animate-pulse"
                        >
                          <ShieldCheck className="w-4 h-4 text-cyan-200" />
                          <span>
                            {submitResult.nextAction === 'PAY_INSPECTION_FEE'
                              ? 'Thanh toán phí kiểm định'
                              : submitResult.nextAction === 'TRACK_INSPECTION' || submitResult.nextAction === 'TRACK_INSPECTION_RETURN'
                                ? 'Theo dõi tiến độ kiểm định'
                                : 'Chọn hình thức kiểm định ngay'}
                          </span>
                        </button>
                      )}
                  </>
                )}
              </div>
            </div>
          )}

          {submitError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{submitError}</span>
              </div>
              <button
                type="button"
                onClick={handleSubmitPostFinal}
                disabled={isSubmittingPost}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 transition cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isSubmittingPost ? (lang === 'vi' ? 'Đang gửi...' : 'Submitting...') : (lang === 'vi' ? 'Thử lại' : 'Retry')}
              </button>
            </div>
          )}

          {/* Navigation & Submit Button */}
          {!submitResult && (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-gray-100">
              <div
                className="px-4 py-2.5 rounded-xl border border-gray-200 bg-slate-50 text-slate-400 text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed select-none opacity-70 w-full sm:w-auto"
                title="Không thể quay lại bước trước sau khi đã chuyển bước"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Không thể quay lại Bước 4</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isSubmittingPost) return;
                  if (needsListingCreditToSubmit) {
                    setShowNoCreditsModal(true);
                    return;
                  }
                  setIsConfirmSubmitModalOpen(true);
                }}
                disabled={isSubmittingPost}
                className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#c34c36] to-[#24263e] hover:opacity-95 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 w-full sm:w-auto"
              >
                {isSubmittingPost ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Đang gửi bài...</span>
                  </>
                ) : needsListingCreditToSubmit ? (
                  <>
                    <AlertTriangle className="w-5 h-5 text-amber-400" />
                    <span>Hết lượt đăng (Bấm mua thêm)</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5 text-amber-300" />
                    <span>{lang === 'vi' ? 'Gửi bài đăng' : 'Submit listing'}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Global Toast for CreateListingView (Positioned at top-right below navbar) */}
      {toastMsg && (
        <div className="fixed top-24 sm:top-28 right-4 sm:right-6 lg:right-8 z-[100] max-w-md w-auto px-5 py-3.5 bg-slate-900/95 text-white text-xs sm:text-sm font-bold rounded-2xl shadow-2xl flex items-center gap-2.5 animate-in fade-in slide-in-from-top-3 border border-slate-700/50 backdrop-blur-sm">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="flex-1">{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white flex items-center justify-center text-xs transition cursor-pointer ml-1"
            title="Đóng"
          >
            ×
          </button>
        </div>
      )}

      {/* Modal: Tải Lại Bản Nháp Đã Lưu (GET /api/v1/posts/{postId}/draft) */}
      {isLoadDraftModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl border border-slate-200 animate-scaleIn text-[#24263e]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#c34c36] flex items-center justify-center font-black">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900">
                    {lang === 'vi' ? 'Tải lại bản nháp đã lưu' : 'Load Saved Draft'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {lang === 'vi' ? 'Nhập mã bài đăng để khôi phục toàn bộ tiến trình' : 'Enter Post ID to restore draft progress'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLoadDraftModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  {lang === 'vi' ? 'Mã bài đăng nháp (Post ID / Draft UUID)' : 'Draft Post ID'}
                </label>
                <input
                  type="text"
                  value={draftIdInput}
                  onChange={(e) => setDraftIdInput(e.target.value)}
                  placeholder="VD: 550e8400-e29b-41d4-a716-446655440000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#c34c36] focus:ring-1 focus:ring-[#c34c36] outline-none text-xs font-mono text-slate-900"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-150 text-[11px] text-slate-600 space-y-1">
                <span className="font-bold text-slate-800 block">Mẹo tìm lại bản nháp:</span>
                <p>Bạn có thể xem lại mã bài đăng nháp trong mục <strong>Kênh người bán &gt; tin đăng của tôi &gt; Bản Nháp</strong> hoặc trong URL làm việc trước đó.</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsLoadDraftModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                {lang === 'vi' ? 'Đóng' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isLoadingDraft || !draftIdInput.trim()}
                onClick={() => handleLoadDraftFromBackend(draftIdInput)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#c34c36] hover:bg-[#a63f2d] text-white transition flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
              >
                {isLoadingDraft ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{lang === 'vi' ? 'Đang tải...' : 'Loading...'}</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{lang === 'vi' ? 'Tải bản nháp' : 'Load Draft'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* No Credits Modal */}
      {showNoCreditsModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl animate-scaleIn">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-8 h-8 text-rose-600" />
              </div>
              <h3 className="text-lg font-black text-slate-800 mb-2">
                {lang === 'vi' ? 'Bạn đã hết lượt đăng tin' : 'Out of listing credits'}
              </h3>
              <p className="text-sm text-slate-600 mb-6">
                {lang === 'vi'
                  ? 'Số lượt đăng bài của bạn đã hết. Vui lòng nạp thêm các gói dịch vụ để tiếp tục sử dụng tính năng này.'
                  : 'You have run out of listing credits. Please top up your package to continue.'}
              </p>
              <div className="flex flex-col gap-2.5">
                {onOpenTopUp && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNoCreditsModal(false);
                      onOpenTopUp('packages');
                    }}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-[#c34c36] to-[#dc4729] text-white hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{lang === 'vi' ? 'Mua thêm lượt đăng tin ngay' : 'Buy Listing Credits Now'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNoCreditsModal(false)}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                >
                  {lang === 'vi' ? 'Đóng' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* No Valuation Credits Modal */}
      {/* Modal Xác Nhận Dùng AI Quét Ảnh (-1 Credit) */}
      {showAiScanConfirmModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-amber-200 animate-scaleIn">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-gradient-to-tr from-amber-500 to-[#c34c36] rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-md text-white">
                <Sparkles className="w-8 h-8 text-amber-200 animate-pulse" />
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-black uppercase tracking-wider mb-2 inline-block">
                Chi Phí: 1 Credit AI Chat
              </span>
              <h3 className="text-lg font-black text-slate-900 mb-2">
                {lang === 'vi' ? 'Xác nhận quét hình ảnh bằng AI?' : 'Confirm AI Visual Scan?'}
              </h3>

              {/* Bảng rà soát thông tin trước khi quét */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left my-4 space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Danh mục & Loại:</span>
                  <span className="font-bold text-[#24263e]">
                    {backendItems.find(i => i.id === selectedItemId)?.name || backendCategories.find(c => c.id === selectedCategoryId)?.name || 'Chưa chọn'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Thương hiệu bạn điền:</span>
                  <span className="font-bold text-[#c34c36]">{brand ? brand.trim() : 'Chưa điền thương hiệu'}</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Số lượng ảnh gửi quét:</span>
                  <span className="font-bold text-slate-700">{photoPreviews.length} ảnh</span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">Số dư credit của bạn:</span>
                  <span className="font-bold text-emerald-700">{credits?.chatCredits ?? 0} credit</span>
                </div>
              </div>

              {/* Hộp Cảnh Báo Tiêu Tốn Tài Nguyên */}
              <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-3.5 text-left mb-3 shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-amber-950 font-medium leading-relaxed">
                    {lang === 'vi'
                      ? 'Lưu ý: Quá trình quét ảnh tiêu tốn tài nguyên AI thực tế. Nếu thông tin bạn nhập (loại máy hoặc thương hiệu) không khớp với ảnh, 1 credit vẫn sẽ bị trừ. Vui lòng đảm bảo thông tin trên là chính xác!'
                      : 'Note: Visual scanning consumes AI computing power. If your entered info does not match the photos, 1 credit will still be consumed.'}
                  </p>
                </div>
              </div>

              {/* Cảnh Báo Không Thể Quay Lại */}
              <div className="bg-rose-50 border border-rose-300 rounded-2xl p-3 text-left mb-6 shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-rose-950 font-medium leading-relaxed">
                    {lang === 'vi'
                      ? 'Không thể quay lại: Sau khi xác nhận quét AI và chuyển sang Bước 2, bạn sẽ không thể quay lại Bước 1 để thay đổi danh mục hoặc chọn lại ảnh sản phẩm.'
                      : 'Notice: Once confirmed and moved to Step 2, you cannot return to Step 1 to change categories or photos.'}
                  </p>
                </div>
              </div>

              {/* Buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAiScanConfirmModal(false)}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                >
                  {lang === 'vi' ? 'Kiểm tra lại' : 'Review Again'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAiScanConfirmModal(false);
                    handleInitPost('ai');
                  }}
                  className="flex-1 py-3 px-4 rounded-xl font-black text-xs bg-gradient-to-r from-[#c34c36] to-[#24263e] hover:opacity-95 text-white transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {lang === 'vi' ? 'Xác nhận & quét (-1)' : 'Confirm & Scan (-1)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cảnh báo Hình ảnh không khớp (Loại sản phẩm hoặc Thương hiệu) */}
      {showMismatchModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-rose-200 animate-scaleIn">
            <div className="p-6 text-center">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 border shadow-xs ${mismatchType === 'brand' ? 'bg-amber-100 border-amber-300' : 'bg-rose-100 border-rose-300'
                }`}>
                <AlertTriangle className={`w-8 h-8 ${mismatchType === 'brand' ? 'text-amber-600' : 'text-rose-600'}`} />
              </div>
              <span className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider mb-2 inline-block ${mismatchType === 'brand' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                }`}>
                {mismatchType === 'brand' ? 'AI vision phát hiện khác thương hiệu' : 'AI vision phát hiện khác loại thiết bị'}
              </span>
              <h3 className="text-lg font-black text-slate-900 mb-2">
                {mismatchType === 'brand'
                  ? (lang === 'vi' ? 'Hình ảnh không khớp với Thương hiệu đã nhập!' : 'Image brand mismatch detected!')
                  : (lang === 'vi' ? 'Hình ảnh không khớp với Loại sản phẩm!' : 'Image product type mismatch detected!')}
              </h3>

              {/* Thông tin đối chiếu */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left my-4 space-y-2.5 text-xs">
                {mismatchType === 'brand' ? (
                  <>
                    <div className="flex items-center justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500 font-medium">Thương hiệu bạn đã nhập:</span>
                      <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">{brand || 'Chưa nhập'}</span>
                    </div>
                    {detectedBrand && (
                      <div className="flex items-center justify-between py-1 border-b border-slate-200">
                        <span className="text-slate-500 font-medium">Thương hiệu AI nhìn thấy trong ảnh:</span>
                        <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">{detectedBrand}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-500 font-medium">Loại sản phẩm bạn đã chọn:</span>
                    <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      {backendItems.find(i => i.id === selectedItemId)?.name || 'Chưa xác định'}
                    </span>
                  </div>
                )}

                <div className="pt-1.5 flex items-start gap-2 text-slate-700 leading-relaxed">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[12px] font-medium">
                    {imageMismatchReason || (lang === 'vi'
                      ? 'Hình ảnh bạn tải lên có sự sai lệch với thông tin đã khai báo. Vui lòng kiểm tra lại trước khi tiếp tục.'
                      : 'The uploaded image conflicts with the declared product information.')}
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-500 mb-6">
                {lang === 'vi'
                  ? 'Hệ thống đã hoàn tất lượt quét ảnh và trừ 1 credit AI Chat. Vui lòng điều chỉnh lại thông tin chính xác theo gợi ý bên dưới.'
                  : 'System scanned images and deducted 1 AI credit. Please adjust your information below.'}
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col gap-2">
                {mismatchType === 'brand' && detectedBrand && (
                  <button
                    type="button"
                    onClick={() => {
                      setBrand(detectedBrand);
                      setShowMismatchModal(false);
                      showToast(lang === 'vi' ? `Đã tự động đổi thương hiệu thành ${detectedBrand}` : `Brand updated to ${detectedBrand}`);
                    }}
                    className="w-full py-3 px-4 rounded-xl font-black text-xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-95 text-white transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    {lang === 'vi' ? `Đổi thương hiệu thành "${detectedBrand}"` : `Update brand to "${detectedBrand}"`}
                  </button>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  {mismatchType === 'brand' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMismatchModal(false);
                        const brandEl = document.querySelector('input[placeholder*="Philips"]') as HTMLElement;
                        brandEl?.focus();
                      }}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-[#24263e] hover:bg-black text-white transition shadow-sm cursor-pointer"
                    >
                      {lang === 'vi' ? 'Nhập lại thương hiệu' : 'Change Brand'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMismatchModal(false);
                        const itemEl = document.querySelector('select') as HTMLElement;
                        itemEl?.focus();
                      }}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-[#24263e] hover:bg-black text-white transition shadow-sm cursor-pointer"
                    >
                      {lang === 'vi' ? 'Chọn lại loại thiết bị' : 'Change Product Type'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowMismatchModal(false);
                      window.scrollTo({ top: 400, behavior: 'smooth' });
                    }}
                    className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  >
                    {lang === 'vi' ? 'Tải lại ảnh khác' : 'Upload Other Photos'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showNoValuationModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl animate-scaleIn">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-8 h-8 text-amber-600" />
              </div>
              <h3 className="text-lg font-black text-slate-800 mb-2">
                {lang === 'vi' ? 'Bạn đã hết lượt định giá' : 'Out of valuation credits'}
              </h3>
              <p className="text-sm text-slate-600 mb-6">
                {lang === 'vi'
                  ? 'Số lượt định giá AI của bạn đã hết. Vui lòng nạp thêm gói định giá để tiếp tục.'
                  : 'You have run out of valuation credits. Please top up your package to continue.'}
              </p>
              <div className="flex flex-col gap-2.5">
                {onOpenTopUp && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNoValuationModal(false);
                      onOpenTopUp('packages');
                    }}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-500 to-amber-600 text-white hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{lang === 'vi' ? 'Mua thêm gói định giá ngay' : 'Buy Valuation Credits Now'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNoValuationModal(false)}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                >
                  {lang === 'vi' ? 'Đóng' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Custom Beautiful Confirmation Modal for Draft Deletion */}
      {isConfirmDeleteOpen && canDeleteDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 flex flex-col items-center text-center animate-scaleUp">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4 ring-8 ring-rose-50/50 shadow-inner">
              <Trash2 className="w-7 h-7 text-rose-600" />
            </div>

            <h3 className="text-lg font-black text-slate-900 mb-2">
              {lang === 'vi' ? 'Xác nhận xóa bản nháp' : 'Confirm Draft Deletion'}
            </h3>

            <p className="text-xs text-slate-600 mb-6 leading-relaxed">
              {lang === 'vi'
                ? `Bạn có chắc chắn muốn xóa bản nháp "${title || 'này'}" không? Thao tác này sẽ xóa vĩnh viễn dữ liệu bản nháp và không thể hoàn tác.`
                : `Are you sure you want to delete draft "${title || 'this'}"? This will permanently remove it from the system.`}
            </p>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                type="button"
                onClick={() => setIsConfirmDeleteOpen(false)}
                disabled={isDeletingDraft}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                {lang === 'vi' ? 'Hủy bỏ' : 'Cancel'}
              </button>

              <button
                type="button"
                onClick={handleDeleteCurrentDraft}
                disabled={isDeletingDraft}
                className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-700 hover:to-rose-800 text-white font-bold text-xs shadow-md shadow-rose-200 transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isDeletingDraft ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <Trash2 className="w-4 h-4 text-white" />
                )}
                <span>{lang === 'vi' ? 'Xóa vĩnh viễn' : 'Delete Draft'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Cảnh báo khi người dùng muốn Hủy / Thoát / Quay lại quy trình đăng bài */}
      {isConfirmExitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-amber-200 flex flex-col items-center text-center animate-scaleUp">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4 ring-8 ring-amber-50/50 shadow-inner">
              <AlertTriangle className="w-7 h-7 text-amber-600" />
            </div>

            <h3 className="text-lg font-black text-slate-900 mb-2">
              {lang === 'vi' ? 'Rời khỏi quy trình đăng bài?' : 'Leave Listing Creation?'}
            </h3>

            <p className="text-xs text-slate-600 mb-6 leading-relaxed">
              {lang === 'vi'
                ? 'Bạn đang trong tiến trình tạo bài đăng. Nếu rời khỏi bây giờ, các thông tin đang thao tác có thể bị gián đoạn hoặc hủy bỏ. Bạn có chắc chắn muốn rời đi không?'
                : 'You are currently creating a listing. Leaving now may cause your progress to be lost. Are you sure you want to leave?'}
            </p>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                type="button"
                onClick={() => setIsConfirmExitModalOpen(false)}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
              >
                {lang === 'vi' ? 'Ở lại tiếp tục' : 'Stay Here'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsConfirmExitModalOpen(false);
                  handleCancelCreation();
                }}
                className="py-2.5 px-4 rounded-xl bg-[#24263e] hover:bg-black text-white font-bold text-xs shadow-md transition cursor-pointer"
              >
                {lang === 'vi' ? 'Xác nhận rời khỏi' : 'Confirm Leave'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cảnh báo xác nhận trước khi Gửi Đăng Bài */}
      {isConfirmSubmitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 flex flex-col text-left animate-scaleUp">
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#c34c36] flex items-center justify-center shrink-0 shadow-inner">
                <ShieldCheck className="w-6 h-6 text-[#c34c36]" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {lang === 'vi' ? 'Xác nhận gửi bài đăng' : 'Confirm listing submission'}
                </h3>
                <p className="text-xs text-slate-500">
                  {lang === 'vi' ? 'Kiểm tra lại thông tin trước khi gửi.' : 'Review your details before submitting.'}
                </p>
              </div>
            </div>

            {/* Tóm tắt thông tin */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5 text-xs mb-4">
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 shrink-0">Tiêu đề:</span>
                <span className="font-bold text-[#24263e] text-right line-clamp-1">{title}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500">Giá sản phẩm:</span>
                <span className="font-black text-[#c34c36] text-sm">{formatVND(finalPriceVnd)}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500">Kiện hàng vận chuyển:</span>
                <span className="font-semibold text-slate-700">
                  {displayWeight} • {displayLength} × {displayWidth} × {displayHeight} ({canDisassemble ? 'Tháo rời được' : 'Nguyên khối'})
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-200">
                <span className="text-slate-500">{lang === 'vi' ? 'Phí đăng bài' : 'Listing fee'}</span>
                <div className="space-y-1 text-right">
                  <span className="inline-block rounded-md bg-emerald-100/80 px-2 py-0.5 font-bold text-emerald-800">
                    {requiresPreListingInspection
                      ? (lang === 'vi' ? '0 credit khi gửi bài' : '0 credits on submission')
                      : (lang === 'vi' ? '1 credit đăng bài' : '1 listing credit')}
                  </span>
                  <p className="text-[11px] text-slate-600">
                    {requiresPreListingInspection
                      ? (lang === 'vi' ? 'Trừ 1 credit sau khi kiểm định đạt và qua duyệt cuối.' : '1 credit is charged after inspection and final review pass.')
                      : (lang === 'vi' ? 'Thu khi bài đủ điều kiện xuất bản.' : 'Charged once the listing is approved for publication.')}
                  </p>
                </div>
              </div>
            </div>

            {/* Cảnh báo quan trọng */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 mb-5 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-900 leading-relaxed font-medium">
                {lang === 'vi'
                  ? 'Lưu ý: Khi đang gửi bài, hệ thống sẽ tạm khóa chức năng quay lại để đồng bộ dữ liệu. Bạn hãy chắc chắn mọi thông tin trên đã hoàn toàn chính xác.'
                  : 'Note: Going back will be disabled while submitting to ensure data integrity. Please verify all information.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsConfirmSubmitModalOpen(false)}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
              >
                {lang === 'vi' ? 'Xem lại thông tin' : 'Review Again'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsConfirmSubmitModalOpen(false);
                  handleSubmitPostFinal();
                }}
                className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#24263e] hover:opacity-95 text-white font-bold text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{lang === 'vi' ? 'Xác nhận & Gửi bài' : 'Confirm & Submit'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cảnh Báo Khi Ấn Chuyển Sang Bước Tiếp Theo - Không Thể Quay Lại */}
      {stepTransitionWarning && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-amber-200 animate-scaleUp">
            <div className="p-6 text-center">
              <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner ring-8 ring-amber-50/50">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-black uppercase tracking-wider mb-2 inline-block">
                {stepTransitionWarning.title}
              </span>
              <h3 className="text-base font-black text-slate-900 mb-1">
                {stepTransitionWarning.stepName}
              </h3>

              <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 text-left my-4 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-amber-950 font-bold">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{lang === 'vi' ? 'Cảnh báo không thể quay lại:' : 'Notice: Cannot return to previous step:'}</span>
                </div>
                <p className="text-slate-700 leading-relaxed text-xs">
                  {stepTransitionWarning.warningMessage}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => setStepTransitionWarning(null)}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                >
                  {lang === 'vi' ? 'Kiểm tra lại' : 'Review Again'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = stepTransitionWarning.onConfirm;
                    setStepTransitionWarning(null);
                    await action();
                  }}
                  className="flex-1 py-3 px-4 rounded-xl font-black text-xs bg-gradient-to-r from-amber-600 to-[#c34c36] hover:opacity-95 text-white transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>{stepTransitionWarning.confirmButtonText || (lang === 'vi' ? 'Xác nhận & tiếp tục' : 'Confirm & Proceed')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Quy trình Kiểm định bắt buộc trước khi đăng (Pre-Listing Inspection Workflow) */}
      {isPreListingWorkflowOpen && postId && (
        <div className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col">
            <PreListingInspectionWorkflow
              postId={postId}
              postTitle={title || 'Bài đăng sản phẩm'}
              postPrice={finalPriceVnd}
              initialInspectionOrderId={preListingOrderId}
              initialNextAction={preListingNextAction}
              onClose={() => setIsPreListingWorkflowOpen(false)}
              onPostActivated={async () => {
                setIsPreListingWorkflowOpen(false);
                await loadCredits();
                handleFinishAndExit({ ...submitResult, status: 'ACTIVE', nextAction: null });
              }}
              lang={lang}
            />
          </div>
        </div>
      )}
    </div>
  );
};
