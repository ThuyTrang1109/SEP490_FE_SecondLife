import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  RefreshCw,
  Flashlight,
  FlashlightOff,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Scan,
} from 'lucide-react';
import jsQR from 'jsqr';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import { EscrowOrder, Language } from '../../types';

const SUPPORTED_FORMATS = [
  'qr_code',
  'code_128',
  'code_39',
  'code_93',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'data_matrix',
];

const MAX_SCAN_DIMENSION = 960;

/** Create a native BarcodeDetector instance when supported by the browser. */
function createNativeBarcodeDetector(): any | null {
  const BarcodeDetectorClass = (window as any).BarcodeDetector;
  if (!BarcodeDetectorClass) return null;
  try {
    return new BarcodeDetectorClass({ formats: SUPPORTED_FORMATS });
  } catch {
    try {
      return new BarcodeDetectorClass();
    } catch {
      return null;
    }
  }
}

/** Create a configured ZXing MultiFormatReader for 1D/2D JS fallback decoding. */
function createZxingReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.CODE_93,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.DATA_MATRIX,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return reader;
}

/** Decode a QR code or 1D barcode from ImageData using jsQR first, then ZXing. */
function decodeImageDataWithJs(imageData: ImageData, reader: MultiFormatReader | null): string | null {
  const qr = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  if (qr?.data?.trim()) {
    return qr.data.trim();
  }

  if (!reader) return null;

  const pixelCount = imageData.width * imageData.height;
  const luminances = new Uint8ClampedArray(pixelCount);
  const rgba = imageData.data;
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    // Weighted green-channel luminance matches RGBLuminanceSource expectations
    luminances[i] = (rgba[p] + (rgba[p + 1] << 1) + rgba[p + 2]) >> 2;
  }

  try {
    const source = new RGBLuminanceSource(luminances, imageData.width, imageData.height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = reader.decode(bitmap);
    const text = result?.getText()?.trim();
    return text || null;
  } catch {
    return null;
  }
}

/** Draw a video frame onto canvas and try native BarcodeDetector + pure-JS decoders. */
async function decodeFromVisualSource(
  source: HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number,
  canvas: HTMLCanvasElement,
  nativeDetector: any | null,
  zxingReader: MultiFormatReader | null
): Promise<string | null> {
  if (!sourceWidth || !sourceHeight) return null;

  if (nativeDetector) {
    try {
      const barcodes = await nativeDetector.detect(source);
      const nativeValue = barcodes?.[0]?.rawValue?.trim();
      if (nativeValue) return nativeValue;
    } catch {
      // Fall through to canvas JS decoders
    }
  }

  const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, width, height);
  const fullFrame = ctx.getImageData(0, 0, width, height);
  const fullMatch = decodeImageDataWithJs(fullFrame, zxingReader);
  if (fullMatch) return fullMatch;

  // Retry jsQR and ZXing specifically on the centered targeting-box ROI for small or glared codes
  const roiW = Math.round(width * 0.65);
  const roiH = Math.round(height * 0.72);
  if (roiW >= 80 && roiH >= 80) {
    const roiX = Math.round((width - roiW) / 2);
    const roiY = Math.round((height - roiH) / 2);
    const roiData = ctx.getImageData(roiX, roiY, roiW, roiH);
    const roiMatch = decodeImageDataWithJs(roiData, zxingReader);
    if (roiMatch) {
      return roiMatch;
    }
  }

  return null;
}

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (barcode: string) => void;
  orders?: EscrowOrder[];
  lang?: Language;
}

// Hàm phát tiếng beep ngắn khi quét thành công bằng Web Audio API
export const playScanBeep = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1400, ctx.currentTime); // 1400Hz tiếng bíp thanh chuẩn POS scanner
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch (_) {}
};

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
  lang = 'vi',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zxingReaderRef = useRef<MultiFormatReader | null>(null);
  const hasDetectedRef = useRef<boolean>(false);

  const [, setHasCameraPermission] = useState<boolean | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [hasTorchSupport, setHasTorchSupport] = useState<boolean>(false);
  const [scannedResult, setScannedResult] = useState<string | null>(null);
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>('');

  // Dừng camera và giải phóng tài nguyên
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
    setTorchEnabled(false);
  }, []);

  // Khởi động Camera stream
  const startCamera = useCallback(async (deviceId?: string) => {
    setCameraError(null);
    setScannedResult(null);
    hasDetectedRef.current = false;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        lang === 'vi'
          ? 'Trình duyệt của bạn không hỗ trợ truy cập máy ảnh (WebRTC).'
          : 'Camera access is not supported on this browser.'
      );
      setHasCameraPermission(false);
      return;
    }

    try {
      stopCamera();

      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : {
              facingMode: { ideal: 'environment' }, // Ưu tiên camera sau trên điện thoại/máy tính bảng
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      setHasCameraPermission(true);
      setIsScanning(true);

      // Kiểm tra hỗ trợ Flashlight / Torch
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities: any = track.getCapabilities ? track.getCapabilities() : {};
        if (capabilities.torch) {
          setHasTorchSupport(true);
        }
      }

      // Liệt kê danh sách các camera có sẵn
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      setAvailableDevices(videoDevs);
      if (track && track.getSettings) {
        setCurrentDeviceId(track.getSettings().deviceId || '');
      }
    } catch (err: any) {
      console.warn('Camera stream error:', err);
      let msg =
        lang === 'vi'
          ? 'Không thể mở Camera. Vui lòng cấp quyền truy cập Camera trên trình duyệt.'
          : 'Could not access camera. Please allow camera permissions.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg =
          lang === 'vi'
            ? 'Quyền truy cập Camera bị từ chối. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cấp quyền.'
            : 'Camera permission denied. Please grant permission in browser settings.';
      }
      setCameraError(msg);
      setHasCameraPermission(false);
    }
  }, [lang, stopCamera]);

  // Bật/tắt Flash / Torch
  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const nextState = !torchEnabled;
      await (track as any).applyConstraints({
        advanced: [{ torch: nextState }],
      });
      setTorchEnabled(nextState);
    } catch (err) {
      console.warn('Torch toggle error:', err);
    }
  };

  // Đổi Camera (trước / sau)
  const switchCamera = () => {
    if (availableDevices.length <= 1) return;
    const currentIndex = availableDevices.findIndex((d) => d.deviceId === currentDeviceId);
    const nextIndex = (currentIndex + 1) % availableDevices.length;
    const nextDev = availableDevices[nextIndex];
    if (nextDev) {
      startCamera(nextDev.deviceId);
    }
  };

  // Xử lý khi quét trúng mã vạch
  const handleBarcodeDetected = useCallback(
    (code: string) => {
      if (!code || hasDetectedRef.current) return;
      const cleanCode = code.trim();
      if (!cleanCode) return;

      hasDetectedRef.current = true;
      setScannedResult(cleanCode);
      playScanBeep();

      if (navigator.vibrate) {
        try {
          navigator.vibrate([80, 40, 80]);
        } catch (_) {}
      }

      // Giữ hiệu ứng thành công khoảng 400ms rồi đóng modal và trả về kết quả
      setTimeout(() => {
        stopCamera();
        onScanSuccess(cleanCode);
        onClose();
      }, 400);
    },
    [stopCamera, onScanSuccess, onClose]
  );

  // Vòng lặp nhận diện theo thời gian thực (ưu tiên BarcodeDetector nếu có + fallback JS jsQR/ZXing)
  useEffect(() => {
    if (!isOpen || !isScanning) return;

    if (!zxingReaderRef.current) {
      zxingReaderRef.current = createZxingReader();
    }
    const nativeDetector = createNativeBarcodeDetector();

    let isMounted = true;
    let isDecoding = false;

    const intervalId = setInterval(async () => {
      if (
        !isMounted ||
        isDecoding ||
        hasDetectedRef.current ||
        !videoRef.current ||
        !canvasRef.current ||
        videoRef.current.readyState < 2
      ) {
        return;
      }

      isDecoding = true;
      try {
        const video = videoRef.current;
        const detected = await decodeFromVisualSource(
          video,
          video.videoWidth,
          video.videoHeight,
          canvasRef.current,
          nativeDetector,
          zxingReaderRef.current
        );
        if (isMounted && detected) {
          handleBarcodeDetected(detected);
        }
      } catch (_) {
        // Bỏ qua lỗi từng frame nếu frame bị mờ hoặc đang xoay
      } finally {
        isDecoding = false;
      }
    }, 180);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [isOpen, isScanning, handleBarcodeDetected]);

  // Mở camera khi modal bật
  useEffect(() => {
    if (isOpen) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, startCamera, stopCamera]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#1e2238] text-white rounded-3xl shadow-2xl border border-white/10 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#24263e] to-[#2d2a45] flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#c34c36] text-white flex items-center justify-center shadow-md">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>{lang === 'vi' ? 'Máy quét barcode & QR code' : 'Barcode & QR Scanner'}</span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono">
                  Live Scanner
                </span>
              </h3>
              <p className="text-[11px] text-slate-300">
                {lang === 'vi'
                  ? 'Hướng camera về mã vạch đơn hàng hoặc kiện hàng để nhận máy'
                  : 'Point camera at the order barcode to intake device'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Viewport Area */}
        <div className="relative bg-black w-full aspect-4/3 max-h-[360px] flex items-center justify-center overflow-hidden">
          {cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-sm">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <p className="text-xs text-rose-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera()}
                className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a83d2a] text-white text-xs font-bold transition inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Thử lại camera' : 'Retry Camera'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Video Element */}
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {/* Viewfinder Target Mask */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                {/* Dark Vignette Overlay */}
                <div className="absolute inset-0 bg-black/40" />

                {/* Central Targeting Box */}
                <div
                  className={`relative w-64 h-44 rounded-2xl border-2 transition-all duration-300 ${
                    scannedResult
                      ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_30px_rgba(52,211,153,0.6)]'
                      : 'border-[#c34c36]/90 shadow-[0_0_20px_rgba(195,76,54,0.3)]'
                  }`}
                >
                  {/* Corner Target Accents */}
                  <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-white rounded-tl-lg" />
                  <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-white rounded-tr-lg" />
                  <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-white rounded-bl-lg" />
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-white rounded-br-lg" />

                  {/* Animated Laser Scanning Line */}
                  {!scannedResult && (
                    <div className="absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-[#ff6547] to-transparent shadow-[0_0_12px_#ff6547] animate-[scannerLaser_2s_ease-in-out_infinite]" />
                  )}

                  {/* Success Banner when detected */}
                  {scannedResult && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 rounded-2xl p-2 text-center animate-in zoom-in-95">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mb-1" />
                      <span className="text-[11px] font-bold text-emerald-300">
                        {lang === 'vi' ? 'ĐÃ QUÉT THÀNH CÔNG!' : 'BARCODE DETECTED!'}
                      </span>
                      <span className="text-xs font-mono font-black text-white mt-0.5 truncate max-w-full px-2">
                        {scannedResult}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Floating Camera Controls Toolbar */}
              <div className="absolute top-3 right-3 flex items-center gap-2">
                {hasTorchSupport && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`p-2 rounded-xl backdrop-blur-md transition cursor-pointer ${
                      torchEnabled
                        ? 'bg-amber-400 text-slate-900 shadow-md'
                        : 'bg-black/50 text-white hover:bg-black/70'
                    }`}
                    title={torchEnabled ? 'Tắt đèn Flash' : 'Bật đèn Flash'}
                  >
                    {torchEnabled ? <Flashlight className="w-4 h-4" /> : <FlashlightOff className="w-4 h-4" />}
                  </button>
                )}

                {availableDevices.length > 1 && (
                  <button
                    type="button"
                    onClick={switchCamera}
                    className="p-2 rounded-xl bg-black/50 hover:bg-black/70 text-white backdrop-blur-md transition cursor-pointer"
                    title="Đổi camera"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Scanning status banner */}
              <div className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none">
                <span className="text-[11px] font-semibold bg-black/60 backdrop-blur-md text-white/90 px-3 py-1 rounded-full border border-white/10 flex items-center gap-1.5 shadow-sm">
                  <Scan className="w-3.5 h-3.5 text-[#ff6547] animate-pulse" />
                  <span>
                    {lang === 'vi'
                      ? 'Đang tự động nhận diện mã vạch & QR...'
                      : 'Auto-detecting barcode & QR...'}
                  </span>
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <style>{`
        @keyframes scannerLaser {
          0% { top: 8%; opacity: 0.9; }
          50% { top: 92%; opacity: 1; }
          100% { top: 8%; opacity: 0.9; }
        }
      `}</style>
    </div>
  );
};
