import type { Language } from '../types';

export type ShippingCarrierCode = 'DEFAULT';

interface CarrierCopy {
  displayName: Record<Language, string>;
  lowerName: Record<Language, string>;
  driverLabel: Record<Language, string>;
}

const CARRIER_COPY: Record<ShippingCarrierCode, CarrierCopy> = {
  DEFAULT: {
    displayName: { vi: 'Đơn vị vận chuyển', en: 'Shipping Partner' },
    lowerName: { vi: 'đơn vị vận chuyển', en: 'shipping partner' },
    driverLabel: { vi: 'tài xế giao hàng', en: 'delivery driver' },
  },
};

export function getShippingCarrierName(lang: Language = 'vi', lower = false): string {
  const entry = CARRIER_COPY.DEFAULT;
  return lower ? entry.lowerName[lang] : entry.displayName[lang];
}

export function getShippingDriverName(lang: Language = 'vi'): string {
  return CARRIER_COPY.DEFAULT.driverLabel[lang];
}
