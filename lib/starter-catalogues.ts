import { BUSINESS_TYPES, type Unit } from "./catalogue";

export type BusinessType = (typeof BUSINESS_TYPES)[number];

export type StarterItem = {
  name: string;
  kind: "product" | "service";
  unit: Unit;
  category: string;
  /** Illustrative editable starting price in paise (never forced). */
  pricePaise: number;
};

/**
 * Editable starter catalogues for first-time onboarding.
 * Values are illustrative examples only and vary by location, materials, and complexity.
 */
export const STARTER_CATALOGUES: Partial<Record<BusinessType, StarterItem[]>> = {
  tailoring: [
    { name: "Simple blouse stitching", kind: "service", unit: "piece", category: "Blouses", pricePaise: 80_000 },
    { name: "Lined blouse stitching", kind: "service", unit: "piece", category: "Blouses", pricePaise: 100_000 },
    { name: "Princess-cut blouse", kind: "service", unit: "piece", category: "Blouses", pricePaise: 120_000 },
    { name: "Kurti stitching", kind: "service", unit: "piece", category: "Kurtis & Suits", pricePaise: 70_000 },
    { name: "Salwar suit stitching", kind: "service", unit: "piece", category: "Kurtis & Suits", pricePaise: 120_000 },
    { name: "Saree fall and pico", kind: "service", unit: "piece", category: "Saree work", pricePaise: 20_000 },
    { name: "Saree pre-pleating", kind: "service", unit: "piece", category: "Saree work", pricePaise: 40_000 },
    { name: "Pant alteration", kind: "service", unit: "piece", category: "Alterations", pricePaise: 15_000 },
    { name: "Sleeve alteration", kind: "service", unit: "piece", category: "Alterations", pricePaise: 12_000 },
    { name: "Zip replacement", kind: "service", unit: "piece", category: "Alterations", pricePaise: 15_000 },
    { name: "Minor repair", kind: "service", unit: "piece", category: "Alterations", pricePaise: 10_000 },
  ],
  food: [
    { name: "Home meal tiffin", kind: "product", unit: "order", category: "Meals", pricePaise: 12_000 },
    { name: "Homemade pickle", kind: "product", unit: "kg", category: "Preserves", pricePaise: 40_000 },
    { name: "Snack box", kind: "product", unit: "order", category: "Snacks", pricePaise: 25_000 },
  ],
  beauty: [
    { name: "Eyebrow threading", kind: "service", unit: "piece", category: "Basic care", pricePaise: 5_000 },
    { name: "Facial service", kind: "service", unit: "piece", category: "Skin care", pricePaise: 60_000 },
    { name: "Mehendi application", kind: "service", unit: "order", category: "Bridal & festive", pricePaise: 50_000 },
  ],
  handicraft: [
    { name: "Handmade bag", kind: "product", unit: "piece", category: "Accessories", pricePaise: 45_000 },
    { name: "Custom embroidery work", kind: "service", unit: "order", category: "Custom", pricePaise: 80_000 },
  ],
  shop: [
    { name: "Grocery packet", kind: "product", unit: "piece", category: "Goods", pricePaise: 5_000 },
    { name: "Bangle set", kind: "product", unit: "piece", category: "Goods", pricePaise: 10_000 },
  ],
  services: [
    { name: "Ironing clothes", kind: "service", unit: "dozen", category: "Home services", pricePaise: 12_000 },
    { name: "Tuition, one hour", kind: "service", unit: "hour", category: "Lessons", pricePaise: 15_000 },
  ],
  farming: [
    { name: "Vegetables", kind: "product", unit: "kg", category: "Produce", pricePaise: 4_000 },
    { name: "Milk", kind: "product", unit: "litre", category: "Dairy", pricePaise: 5_000 },
  ],
  manufacturing: [
    { name: "Agarbatti pack", kind: "product", unit: "dozen", category: "Home made", pricePaise: 12_000 },
    { name: "Candles", kind: "product", unit: "dozen", category: "Home made", pricePaise: 15_000 },
  ],
};

export function starterItemsFor(type: BusinessType | null): StarterItem[] {
  if (!type) return [];
  return STARTER_CATALOGUES[type] ?? [];
}
