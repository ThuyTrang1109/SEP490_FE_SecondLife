import React, { useState } from 'react';
import {
  ShieldCheck,
  Sparkles,
  ShoppingBag,
  ArrowRight,
  Building2,
  Lock,
  CheckCircle2,
  Cpu,
  Award,
  RefreshCw,
  Move3d,
  Store
} from 'lucide-react';
import { Language, UserRole } from '../types';
import { soundFx } from '../utils/soundEffects';
import { LazyAppliance3DViewer } from '../components/3d/LazyAppliance3DViewer';
import logoImg from '../assets/logo.png';

interface HomePageViewProps {
  lang: Language;
  onExploreMarketplace: () => void;
  onCreateListing: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  currentUser?: { id: string; name: string; email: string; role: UserRole } | null;
}

export const HomePageView: React.FC<HomePageViewProps> = ({
  lang,
  onExploreMarketplace,
  onCreateListing,
  onOpenAuth,
  currentUser
}) => {
  const [heroAppliance, setHeroAppliance] = useState<'fridge' | 'washer'>('fridge');
  const [autoRotate, setAutoRotate] = useState(true);

  return (
    <div className="space-y-16 sm:space-y-24 pb-20 text-[#24263e]">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden rounded-3xl bg-[#fce5da] text-[#24263e] p-6 sm:p-8 lg:p-10 border border-[#24263e]/15 shadow-xl">
        <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-white/40 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-[400px] h-[400px] bg-[#c34c36]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Header & Model Controls */}
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-[#24263e]/15">
          <div className="flex items-center gap-3">
            <div className="logo-badge bg-white p-1.5 rounded-xl shadow-xs border border-[#24263e]/10 flex items-center justify-center shrink-0">
              <img
                src={logoImg}
                alt="SecondLife Logo"
                className="h-8 sm:h-9 w-auto object-contain"
              />
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 border border-[#24263e]/15 text-[#24263e] text-xs font-bold backdrop-blur-md shadow-xs">
              <ShieldCheck className="w-4 h-4 text-[#c34c36]" />
              <span className="text-[#24263e] font-bold">{lang === 'vi' ? 'Sàn thương mại đồ cũ thế hệ mới • Đạt chuẩn kiểm định' : 'Next-Gen Certified Recommerce Platform'}</span>
            </div>
          </div>

          {/* Model Switcher & 360 Auto-Rotate Toggle */}
          <div className="flex items-center gap-1.5 bg-[#24263e]/10 backdrop-blur-md p-1 rounded-xl border border-[#24263e]/10 text-xs shadow-xs">
            <button
              onClick={() => {
                soundFx.playChime();
                setHeroAppliance('fridge');
              }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${heroAppliance === 'fridge'
                ? 'bg-[#24263e] text-white shadow-md font-black'
                : 'text-[#24263e]/80 hover:text-[#24263e] hover:bg-white/60'
                }`}
            >
              {lang === 'vi' ? 'Tủ lạnh Hitachi' : 'Hitachi Fridge'}
            </button>
            <button
              onClick={() => {
                soundFx.playChime();
                setHeroAppliance('washer');
              }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${heroAppliance === 'washer'
                ? 'bg-[#24263e] text-white shadow-md font-black'
                : 'text-[#24263e]/80 hover:text-[#24263e] hover:bg-white/60'
                }`}
            >
              {lang === 'vi' ? 'Máy giặt Electrolux' : 'Electrolux Washer'}
            </button>
            <button
              onClick={() => {
                soundFx.playChime();
                setAutoRotate((prev) => !prev);
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${autoRotate ? 'text-[#24263e] bg-white/80 shadow-xs' : 'text-[#24263e]/70 hover:text-[#24263e]'
                }`}
              title={lang === 'vi' ? 'Bật / tắt tự động xoay' : 'Toggle auto-rotate'}
            >
              <RefreshCw className={`w-3 h-3 ${autoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
              <span>{lang === 'vi' ? 'Tự động' : 'Auto'}</span>
            </button>
          </div>
        </div>

        {/* 3-Column Studio Display: Left Text | Center 3D Appliance | Right Hub Verified Card */}
        <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-6 pt-4">
          {/* 1. Cột chữ bên trái */}
          <div className="w-full lg:w-[420px] xl:w-[450px] shrink-0 space-y-3.5">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight leading-[1.15] text-[#24263e]">
              {lang === 'vi' ? (
                <>
                  Mua bán đồ cũ <br />
                  <span className="text-[#c34c36] font-black drop-shadow-xs">
                    AI định giá & kiểm định thật.
                  </span>
                </>
              ) : (
                <>
                  Trade Second-Hand <br />
                  <span className="text-[#c34c36] font-black drop-shadow-xs">
                    With AI Valuation & Certified Hardware.
                  </span>
                </>
              )}
            </h1>

            <p className="text-[#24263e]/85 text-xs sm:text-sm leading-relaxed font-medium">
              {lang === 'vi'
                ? 'Xóa bỏ hoàn toàn nỗi lo mua phải hàng dựng, hàng nhái, tráo linh kiện hoặc lừa cọc. SecondLife bảo vệ người mua & người bán bằng mô hình AI định giá chuẩn, kiểm định trực tiếp tại trung tâm kiểm định và giữ tiền an toàn qua Quỹ tín thác Escrow.'
                : 'Eliminate counterfeit and scam risks with calibrated AI valuation, physical hardware inspection hubs, and buyer-seller protection via Escrow.'}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                onClick={() => {
                  soundFx.playChime();
                  onExploreMarketplace();
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#24263e] hover:bg-[#1a1b2d] text-white font-black text-xs sm:text-sm shadow-xl shadow-black/10 transition-all cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 text-[#fce5da]" />
                <span>{lang === 'vi' ? 'Khám phá sàn sản phẩm' : 'Explore Marketplace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  soundFx.playChime();
                  onCreateListing();
                }}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#faf8f5] text-[#24263e] font-extrabold text-xs sm:text-sm border border-[#24263e]/15 transition cursor-pointer shadow-md"
              >
                {currentUser && currentUser.role !== 'seller' && currentUser.role !== 'staff' ? (
                  <>
                    <Store className="w-4 h-4 text-[#c34c36]" />
                    <span>{lang === 'vi' ? 'ĐĂNG KÝ NGƯỜI BÁN' : 'Register as Seller'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#c34c36]" />
                    <span>{lang === 'vi' ? 'Đăng bán' : 'Post Listing'}</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-4 border-t border-[#24263e]/15 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-lg sm:text-xl font-black text-[#24263e]">
                  {lang === 'vi' ? 'Bảo đảm' : 'Protected'}
                </div>
                <div className="text-[11px] text-[#24263e]/70 font-semibold mt-0.5">
                  {lang === 'vi' ? 'Cơ chế Escrow' : 'Escrow Protection'}
                </div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-[#24263e]">
                  {lang === 'vi' ? 'Chuyên nghiệp' : 'Certified'}
                </div>
                <div className="text-[11px] text-[#24263e]/70 font-semibold mt-0.5">
                  {lang === 'vi' ? 'Trung tâm kiểm định' : 'Inspection Centers'}
                </div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-[#24263e]">
                  {lang === 'vi' ? 'Thông minh' : 'Smart AI'}
                </div>
                <div className="text-[11px] text-[#24263e]/70 font-semibold mt-0.5">
                  {lang === 'vi' ? 'Định giá hỗ trợ AI' : 'AI Price Valuation'}
                </div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-[#24263e]">
                  {lang === 'vi' ? 'Minh bạch' : 'Verified'}
                </div>
                <div className="text-[11px] text-[#24263e]/70 font-semibold mt-0.5">
                  {lang === 'vi' ? 'Tem niêm phong điện tử' : 'Digital Tamper Seal'}
                </div>
              </div>
            </div>
          </div>

          {/* 2. CHÍNH LÀ CHỖ NÀY: Khoảng trống ở giữa nhúng Appliance3DViewer */}
          <div className="flex-1 w-full h-[360px] sm:h-[430px] mx-0 lg:mx-4 relative flex items-center justify-center z-10">
            <LazyAppliance3DViewer type={heroAppliance} autoRotate={autoRotate} />
          </div>

          {/* 3. Thẻ thông tin SecondLife Hub bên phải */}
          <div className="w-full sm:w-auto lg:w-[260px] shrink-0 z-10 flex flex-col gap-3">
            <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-2xl p-4 space-y-2.5 w-full text-xs shadow-2xl text-[#24263e]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-extrabold text-[#24263e] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#c34c36]" />
                  <span>SecondLife Hub</span>
                </span>
                <span className="text-[10px] bg-[#c34c36] text-white px-2 py-0.5 rounded-full font-black tracking-wider shadow-xs">{lang === 'vi' ? 'ĐÃ XÁC THỰC' : 'VERIFIED'}</span>
              </div>
              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#24263e]/70 font-semibold">{lang === 'vi' ? 'Thiết bị:' : 'Appliance:'}</span>
                  <span className="text-[#24263e] font-bold">
                    {heroAppliance === 'fridge'
                      ? (lang === 'vi' ? 'Tủ lạnh Hitachi 540L' : 'Hitachi Refrigerator 540L')
                      : (lang === 'vi' ? 'Máy giặt Electrolux 10kg' : 'Electrolux Washer 10kg')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#24263e]/70 font-semibold">{lang === 'vi' ? 'Tình trạng:' : 'Condition:'}</span>
                  <span className="text-[#24263e] font-bold">
                    {heroAppliance === 'fridge'
                      ? (lang === 'vi' ? 'Như mới (99%)' : 'Like New (99%)')
                      : (lang === 'vi' ? 'Nguyên bản (98%)' : 'Original (98%)')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#24263e]/70 font-semibold">{heroAppliance === 'fridge' ? (lang === 'vi' ? 'Máy nén/Gas:' : 'Compressor/Gas:') : (lang === 'vi' ? 'Động cơ/Lồng:' : 'Motor/Drum:')}</span>
                  <span className="text-[#24263e] font-bold">
                    {heroAppliance === 'fridge' ? 'Gas R600a (-19°C)' : 'EcoInverter (1400 RPM)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#24263e]/70 font-semibold">{lang === 'vi' ? 'Tem niêm phong:' : 'Tamper Seal:'}</span>
                  <span className="text-[#24263e] font-bold">
                    {heroAppliance === 'fridge' ? '#SL-HOME-8839' : '#SL-WASH-9912'}
                  </span>
                </div>
              </div>
              <div className="pt-2 border-t border-[#24263e]/10 flex items-center justify-between">
                <span className="text-[#24263e]/70 font-bold">{lang === 'vi' ? 'AI định giá:' : 'AI Valuation:'}</span>
                <span className="text-[#c34c36] font-black font-mono text-sm">
                  {heroAppliance === 'fridge' ? '14.800.000đ' : '7.950.000đ'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-black/20 border border-white/20 text-white font-bold text-xs shadow-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-[#fce5da]" />
              <span>{lang === 'vi' ? 'Kiểm định phần cứng & niêm phong trung tâm kiểm định' : 'Hardware Inspected & Sealed'}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. THREE CORE PILLARS OF SECONDLIFE */}
      <section className="space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FFFFFF] text-[#24263e] text-xs font-semibold border border-slate-200 shadow-xs">
            <Award className="w-3.5 h-3.5 text-[#24263e]" />
            <span>{lang === 'vi' ? 'Nền tảng công nghệ đột phá' : 'Breakthrough Architecture'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#24263e] tracking-tight">
            {lang === 'vi' ? '3 trụ cột xây dựng niềm tin tuyệt đối' : '3 Pillars of Absolute Trust'}
          </h2>
          <p className="text-xs sm:text-sm text-[#24263e]/70">
            {lang === 'vi'
              ? 'Giải quyết triệt để 3 vấn đề lớn nhất của thị trường đồ cũ: Mù mờ về giá, gian lận linh kiện và rủi ro chuyển khoản bùng cọc.'
              : 'Solving price ambiguity, component swapping, and fraudulent non-delivery.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white flex items-center justify-center shadow-md">
              <Cpu className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-[#24263e] text-base">
              {lang === 'vi' ? '1. Định giá sản phẩm bằng AI' : 'AI Price Valuation'}
            </h3>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Mô hình Machine Learning (LightGBM) đối chiếu hàng ngàn giao dịch thực tế trên thị trường Việt Nam kết hợp số năm sử dụng và tình trạng hao mòn để đưa ra mức giá công bằng nhất.'
                : 'Machine Learning algorithms calibrate with verified transactions to provide an objective, real-time market fair price.'}
            </p>
          </div>

          <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white flex items-center justify-center shadow-md">
              <Building2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-[#24263e] text-base">
              {lang === 'vi' ? '2. Kiểm định trước khi giao hàng' : 'Physical Inspection Hubs'}
            </h3>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Hàng hóa gửi qua Trung tâm giám định SecondLife Home Trung tâm kiểm định tại Hà Nội và TP.HCM.'
                : 'Hardware engineers thoroughly inspect compressor, gas pressure, washer drum, and control circuit before sealing with tamper-proof NFC tags.'}
            </p>
          </div>

          <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white flex items-center justify-center shadow-md">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-[#24263e] text-base">
              {lang === 'vi' ? '3. Quỹ tín thác Escrow' : 'Escrow Fund Protection'}
            </h3>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Tiền mua hàng được giữ an toàn trong quỹ tín thác của hệ thống. Người bán không nhận tiền trước; chỉ giải ngân sau khi đơn hàng được hoàn thành.'
                : 'Buyer payment is locked safely in Escrow. Funds are released only after inspection passes and buyer confirms satisfaction.'}
            </p>
          </div>
        </div>
      </section>

      {/* 3. HOW IT WORKS */}
      <section className="bg-[#FFFFFF] rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-sm space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <div className="text-xs uppercase font-bold text-[#24263e] tracking-wider">
            {lang === 'vi' ? 'Quy trình chuẩn hóa' : 'Standard Workflow'}
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#24263e]">
            {lang === 'vi' ? 'Cách thức giao dịch tại SecondLife' : 'How SecondLife Works'}
          </h2>
          <p className="text-xs sm:text-sm text-[#24263e]/70">
            {lang === 'vi' ? 'Minh bạch, bảo vệ tối đa lợi ích của cả người mua và người bán.' : 'Transparent and safe for both buyers and sellers.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-[#faf8f5] rounded-2xl p-5 border border-slate-200 space-y-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white font-bold text-xs flex items-center justify-center shadow-md">
              1
            </div>
            <h4 className="font-bold text-[#24263e] text-sm">
              {lang === 'vi' ? 'Người bán đăng tin + AI' : 'Seller Posts with AI'}
            </h4>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Tải lên 3–6 ảnh thực tế sản phẩm. AI phân tích ngoại quan, hỗ trợ tạo mô tả chuẩn hóa và gợi ý khoảng giá tham khảo.'
                : 'Upload 3–6 real appliance photos. AI analyzes visual condition, synthesizes structured descriptions, and suggests an advisory price range.'}
            </p>
          </div>

          <div className="bg-[#faf8f5] rounded-2xl p-5 border border-slate-200 space-y-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white font-bold text-xs flex items-center justify-center shadow-md">
              2
            </div>
            <h4 className="font-bold text-[#24263e] text-sm">
              {lang === 'vi' ? 'Kiểm định linh hoạt' : 'Flexible Inspection (Optional)'}
            </h4>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Chọn kiểm định tận nơi (tại nhà người bán, dán tem niêm phong QR) hoặc tại Trung tâm kiểm định SecondLife theo bộ checklist kỹ thuật từng loại thiết bị gia dụng.'
                : 'Choose on-site inspection (at the seller’s home with a Tamper QR Seal) or center-based diagnostics following category-specific appliance checklists.'}
            </p>
          </div>

          <div className="bg-[#faf8f5] rounded-2xl p-5 border border-slate-200 space-y-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white font-bold text-xs flex items-center justify-center shadow-md">
              3
            </div>
            <h4 className="font-bold text-[#24263e] text-sm">
              {lang === 'vi' ? 'Thanh toán an toàn qua Escrow' : 'Secure Escrow Payment'}
            </h4>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Người mua xác nhận mua (trong 6 giờ sau kiểm định Đạt hoặc mua trực tiếp) và thanh toán qua VietQR / ví nội bộ. Tiền được giữ an toàn trong Quỹ ký quỹ Escrow.'
                : 'Buyers confirm purchase (within 6 hours after PASSED inspection or direct buy) and pay via VietQR or internal wallet. Funds remain safely held in Escrow.'}
            </p>
          </div>

          <div className="bg-[#faf8f5] rounded-2xl p-5 border border-slate-200 space-y-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-[#c34c36] to-[#fce5da] text-white font-bold text-xs flex items-center justify-center shadow-md">
              4
            </div>
            <h4 className="font-bold text-[#24263e] text-sm">
              {lang === 'vi' ? 'Nhận hàng 48h & giải ngân' : '48h Delivery Check & Payout'}
            </h4>
            <p className="text-xs text-[#24263e]/70 leading-relaxed">
              {lang === 'vi'
                ? 'Giao hàng qua đơn vị vận chuyển; người mua có 48 giờ kiểm tra thực tế. Khi xác nhận hài lòng (hoặc hết 48 giờ không khiếu nại), sẽ tiến hành giải ngân cho người bán.'
                : 'Delivered via shipping partner with a 48-hour operational testing window. Upon confirmation (or after 48 hours without disputes), net proceeds are credited to the seller’s wallet.'}
            </p>
          </div>
        </div>
      </section>

      {/* 4. COMPARISON TABLE */}
      <section className="space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#24263e]">
            {lang === 'vi' ? 'Tại sao nên chọn SecondLife?' : 'Why Choose SecondLife?'}
          </h2>
          <p className="text-xs sm:text-sm text-[#24263e]/70">
            {lang === 'vi' ? 'Bảng so sánh trải nghiệm giao dịch thực tế' : 'Comparison against traditional second-hand classifieds'}
          </p>
        </div>

        <div className="bg-[#FFFFFF] rounded-3xl border border-slate-200 shadow-xl overflow-hidden relative">
          <div className="h-1 w-full bg-gradient-to-r from-[#c34c36] via-[#fce5da] to-[#c34c36]" />
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#24263e]/15 bg-[#fce5da] text-[#24263e]">
                <th className="p-4 sm:p-5 font-black text-[#24263e] text-xs sm:text-sm bg-[#fce5da] border-r border-[#24263e]/15 w-1/4">
                  {lang === 'vi' ? 'Tiêu chí so sánh' : 'Comparison Criteria'}
                </th>
                <th className="p-4 sm:p-5 font-black text-[#24263e] text-xs sm:text-sm bg-[#fce5da] border-r border-[#24263e]/15 text-center w-1/4">
                  {lang === 'vi' ? 'SecondLife Đã xác thực' : 'SecondLife Verified'}
                </th>
                <th className="p-4 sm:p-5 font-extrabold text-[#24263e]/90 text-xs sm:text-sm bg-[#fce5da] border-r border-[#24263e]/15 text-center w-1/4">
                  {lang === 'vi' ? 'Hội nhóm Facebook / Diễn đàn' : 'Facebook Groups / Forums'}
                </th>
                <th className="p-4 sm:p-5 font-extrabold text-[#24263e]/90 text-xs sm:text-sm bg-[#fce5da] text-center w-1/4">
                  {lang === 'vi' ? 'Sàn rao vặt tự do thông thường' : 'Unverified Classifieds'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-[#24263e]">
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="p-4 sm:p-5 font-bold text-[#24263e] bg-slate-50/50">
                  {lang === 'vi' ? 'Bảo vệ tiền thanh toán' : 'Payment Protection'}
                </td>
                <td className="p-4 sm:p-5 font-extrabold text-[#24263e] bg-gradient-to-r from-[#c34c36]/10 to-[#fce5da]/10 border-x border-[#c34c36]/30 text-center">
                  <div className="inline-flex items-center justify-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 rounded-full shadow-xs border border-[#c34c36]/40 text-[#24263e] font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-[#24263e] shrink-0" />
                    <span>{lang === 'vi' ? 'Quỹ tín thác Escrow bảo đảm' : 'Protected Escrow Trust Fund'}</span>
                  </div>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center border-r border-slate-200">
                  <span className="inline-flex items-center gap-1 text-rose-600 bg-rose-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-rose-200">
                    <span>×</span> {lang === 'vi' ? 'Không có (Chuyển khoản trực tiếp)' : 'None (Direct bank transfer)'}
                  </span>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center">
                  <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-amber-200">
                    <span>!</span> {lang === 'vi' ? 'Ship COD (Rủi ro tráo hàng)' : 'COD (High swapping risk)'}
                  </span>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="p-4 sm:p-5 font-bold text-[#24263e] bg-slate-50/50">
                  {lang === 'vi' ? 'Kiểm định chất lượng phần cứng' : 'Hardware Inspection'}
                </td>
                <td className="p-4 sm:p-5 font-extrabold text-[#24263e] bg-gradient-to-r from-[#c34c36]/10 to-[#fce5da]/10 border-x border-[#c34c36]/30 text-center">
                  <div className="inline-flex items-center justify-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 rounded-full shadow-xs border border-[#c34c36]/40 text-[#24263e] font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-[#24263e] shrink-0" />
                    <span>{lang === 'vi' ? 'Kiểm định tận nơi & trung tâm' : 'Hub engineers seal NFC tag'}</span>
                  </div>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center border-r border-slate-200">
                  <span className="inline-flex items-center gap-1 text-rose-600 bg-rose-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-rose-200">
                    <span>×</span> {lang === 'vi' ? 'Tự giao dịch ngoài quán cafe' : 'Manual meetup at cafe'}
                  </span>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center">
                  <span className="inline-flex items-center gap-1 text-rose-600 bg-rose-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-rose-200">
                    <span>×</span> {lang === 'vi' ? 'Không kiểm định phần cứng' : 'No hardware inspection'}
                  </span>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="p-4 sm:p-5 font-bold text-[#24263e] bg-slate-50/50">
                  {lang === 'vi' ? 'Độ chính xác về giá bán' : 'Pricing Accuracy'}
                </td>
                <td className="p-4 sm:p-5 font-extrabold text-[#24263e] bg-gradient-to-r from-[#c34c36]/10 to-[#fce5da]/10 border-x border-[#c34c36]/30 text-center">
                  <div className="inline-flex items-center justify-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 rounded-full shadow-xs border border-[#c34c36]/40 text-[#24263e] font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-[#24263e] shrink-0" />
                    <span>{lang === 'vi' ? 'AI định giá khách quan' : 'Objective ML price valuation'}</span>
                  </div>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center border-r border-slate-200">
                  <span className="inline-flex items-center gap-1 text-rose-600 bg-rose-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-rose-200">
                    <span>×</span> {lang === 'vi' ? 'Hét giá tự do, ép giá tiêu cực' : 'Arbitrary pricing & lowballing'}
                  </span>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center">
                  <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-amber-200">
                    <span>!</span> {lang === 'vi' ? 'Tự định giá theo cảm tính' : 'Subjective estimations'}
                  </span>
                </td>
              </tr>
              <tr className="hover:bg-slate-50 transition-colors">
                <td className="p-4 sm:p-5 font-bold text-[#24263e] bg-slate-50/50">
                  {lang === 'vi' ? 'Trực quan hóa sản phẩm' : 'Product Visualization'}
                </td>
                <td className="p-4 sm:p-5 font-extrabold text-[#24263e] bg-gradient-to-r from-[#c34c36]/10 to-[#fce5da]/10 border-x border-[#c34c36]/30 text-center">
                  <div className="inline-flex items-center justify-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 rounded-full shadow-xs border border-[#c34c36]/40 text-[#24263e] font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-[#24263e] shrink-0" />
                    <span>{lang === 'vi' ? 'Ảnh thực tế rõ nét, ảnh biên bản kiểm định' : '5 Verified Angles & Hardware Certified'}</span>
                  </div>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center border-r border-slate-200">
                  <span className="inline-flex items-center gap-1 text-rose-600 bg-rose-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-rose-200">
                    <span>×</span> {lang === 'vi' ? 'Ảnh chụp mờ giấu lỗi' : 'Blurry photos hiding defects'}
                  </span>
                </td>
                <td className="p-4 sm:p-5 text-slate-700 font-medium text-center">
                  <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-3 py-1 rounded-full text-[11px] font-semibold border border-amber-200">
                    <span>!</span> {lang === 'vi' ? 'Ảnh tĩnh 2D cơ bản' : 'Basic static 2D photos'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. CALL TO ACTION BANNER */}
      {!currentUser && (
        <section className="rounded-3xl bg-[#fce5da] text-[#24263e] p-8 sm:p-12 text-center space-y-5 border border-[#24263e]/15 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-white/40 rounded-full blur-3xl pointer-events-none" />
          <div className="max-w-2xl mx-auto space-y-3 relative z-10">
            <h2 className="text-2xl sm:text-3xl font-black text-[#24263e]">
              {lang === 'vi' ? 'Sẵn sàng mua bán đồ cũ không rủi ro?' : 'Ready for Risk-Free Recommerce?'}
            </h2>
            <p className="text-[#24263e]/80 text-xs sm:text-sm leading-relaxed max-w-lg mx-auto font-medium">
              {lang === 'vi'
                ? 'Tham gia cùng hàng ngàn người dùng thông minh tại Việt Nam. Khám phá các thiết bị đồ gia dụng chính hãng đã qua kiểm định với giá hợp lý nhất.'
                : 'Join smart second-hand shoppers across Vietnam. Explore certified home appliances with guaranteed escrow protection.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={() => {
                  soundFx.playChime();
                  onExploreMarketplace();
                }}
                className="px-6 py-3 rounded-xl bg-[#c34c36] hover:bg-[#a83d2a] text-white font-black text-xs sm:text-sm shadow-md transition cursor-pointer"
              >
                {lang === 'vi' ? 'Vào sàn mua sắm ngay' : 'Browse Marketplace'}
              </button>
              <button
                onClick={() => onOpenAuth('register')}
                className="px-6 py-3 rounded-xl bg-white text-[#24263e] border border-[#24263e]/20 hover:bg-[#faf8f5] font-bold text-xs sm:text-sm transition cursor-pointer shadow-xs"
              >
                {lang === 'vi' ? 'Đăng ký tài khoản miễn phí' : 'Create Free Account'}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
