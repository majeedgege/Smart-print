import type {OrderItemSpec, ServiceCategoryKey, ShopPricing} from './types.ts';

export interface PriceCalculationInputItem {
  itemId: string;
  serviceCategory: ServiceCategoryKey;
  customServiceName?: string;
  pageCount: number;
  copies: number;
  paperSize: 'A4' | 'A3' | 'Legal' | 'Letter' | 'Custom';
  colorMode: 'bw' | 'color';
  sides: 'single' | 'double';
  paperQuality: '70g Standard' | '80g Premium' | '100g Glossy' | 'Photo Paper';
}

export interface PriceBreakdownResult {
  items: Array<{itemId: string; unitRate: number; itemTotal: number}>;
  subtotal: number;
  serviceCharges: number;
  minChargeAdjustment: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function createDefaultShopPricing(shopId: string, shopOwnerUid: string): ShopPricing {
  return {
    shopId,
    shopOwnerUid,
    a4BwSingle: 10,
    a4BwDouble: 16,
    a4ColorSingle: 35,
    a4ColorDouble: 60,
    a3BwSingle: 25,
    a3ColorSingle: 80,
    legalMultiplier: 1.25,
    letterMultiplier: 1.0,
    photocopyBwRate: 6,
    photocopyColorRate: 30,
    cnicFrontBackRate: 40,
    passportPhotoSheetRate: 180,
    scanningPerPageRate: 20,
    pdfToolsRate: 30,
    minOrderCharge: 30,
    taxPercent: 0,
    enabledServices: [
      'document_printing',
      'photocopy',
      'cnic_services',
      'passport_photo',
      'scanning',
      'other_services',
    ],
    customServices: [],
  };
}

export function computeOrderPrice(
  items: PriceCalculationInputItem[],
  pricing: ShopPricing,
  discountAmount = 0,
): PriceBreakdownResult {
  const safeDiscount = Math.max(0, Number(discountAmount) || 0);
  let subtotal = 0;
  let serviceCharges = 0;

  const computedItems = items.map((item) => {
    const pages = Math.max(1, Math.floor(Number(item.pageCount) || 1));
    const copies = Math.max(1, Math.floor(Number(item.copies) || 1));

    let unitRate = pricing.a4BwSingle;
    const isDouble = item.sides === 'double';
    const isColor = item.colorMode === 'color';

    if (item.serviceCategory === 'document_printing') {
      if (item.paperSize === 'A3') {
        unitRate = isColor ? pricing.a3ColorSingle : pricing.a3BwSingle;
        if (isDouble) unitRate = Math.round(unitRate * 1.7);
      } else {
        if (isColor) {
          unitRate = isDouble ? pricing.a4ColorDouble : pricing.a4ColorSingle;
        } else {
          unitRate = isDouble ? pricing.a4BwDouble : pricing.a4BwSingle;
        }
        if (item.paperSize === 'Legal') {
          unitRate = Math.round(unitRate * (pricing.legalMultiplier || 1.25));
        } else if (item.paperSize === 'Letter') {
          unitRate = Math.round(unitRate * (pricing.letterMultiplier || 1));
        } else if (item.paperSize === 'Custom') {
          unitRate = Math.round(unitRate * 1.35);
        }
      }
      if (item.paperQuality === '80g Premium') unitRate += 2;
      if (item.paperQuality === '100g Glossy') unitRate += 10;
      if (item.paperQuality === 'Photo Paper') unitRate += 25;

      const sheetUnits = isDouble ? Math.ceil(pages / 2) : pages;
      const itemTotal = Math.round(sheetUnits * copies * unitRate);
      subtotal += itemTotal;
      return {itemId: item.itemId, unitRate, itemTotal};
    }

    if (item.serviceCategory === 'photocopy') {
      unitRate = isColor ? pricing.photocopyColorRate : pricing.photocopyBwRate;
      if (isDouble) unitRate = Math.round(unitRate * 1.6);
      const sheetUnits = isDouble ? Math.ceil(pages / 2) : pages;
      const itemTotal = Math.round(sheetUnits * copies * unitRate);
      subtotal += itemTotal;
      return {itemId: item.itemId, unitRate, itemTotal};
    }

    if (item.serviceCategory === 'cnic_services') {
      unitRate = pricing.cnicFrontBackRate;
      const itemTotal = Math.round(copies * unitRate);
      serviceCharges += itemTotal;
      return {itemId: item.itemId, unitRate, itemTotal};
    }

    if (item.serviceCategory === 'passport_photo') {
      unitRate = pricing.passportPhotoSheetRate;
      const itemTotal = Math.round(copies * unitRate);
      serviceCharges += itemTotal;
      return {itemId: item.itemId, unitRate, itemTotal};
    }

    if (item.serviceCategory === 'scanning') {
      unitRate = pricing.scanningPerPageRate;
      const itemTotal = Math.round(pages * copies * unitRate);
      serviceCharges += itemTotal;
      return {itemId: item.itemId, unitRate, itemTotal};
    }

    // other_services / custom shop service
    const customMatch = pricing.customServices?.find(
      (cs) => cs.name.toLowerCase() === (item.customServiceName || '').toLowerCase(),
    );
    unitRate = customMatch ? customMatch.pricePkr : pricing.pdfToolsRate;
    const itemTotal = Math.round(copies * unitRate);
    serviceCharges += itemTotal;
    return {itemId: item.itemId, unitRate, itemTotal};
  });

  const rawSum = subtotal + serviceCharges;
  const minChargeAdjustment =
    rawSum > 0 && rawSum < (pricing.minOrderCharge || 0)
      ? Math.round((pricing.minOrderCharge || 0) - rawSum)
      : 0;

  const afterDiscount = Math.max(0, rawSum + minChargeAdjustment - safeDiscount);
  const taxRate = Math.min(50, Math.max(0, Number(pricing.taxPercent) || 0));
  const taxAmount = Math.round((afterDiscount * taxRate) / 100);
  const totalAmount = Math.round(afterDiscount + taxAmount);

  return {
    items: computedItems,
    subtotal,
    serviceCharges,
    minChargeAdjustment,
    discountAmount: safeDiscount,
    taxAmount,
    totalAmount,
  };
}

export function applyPriceBreakdownToItems(
  items: OrderItemSpec[],
  pricing: ShopPricing,
  discountAmount = 0,
): {updatedItems: OrderItemSpec[]; breakdown: PriceBreakdownResult} {
  const breakdown = computeOrderPrice(items, pricing, discountAmount);
  const updatedItems = items.map((item) => {
    const found = breakdown.items.find((b) => b.itemId === item.itemId);
    return found
      ? {...item, unitRate: found.unitRate, itemTotal: found.itemTotal}
      : item;
  });
  return {updatedItems, breakdown};
}
