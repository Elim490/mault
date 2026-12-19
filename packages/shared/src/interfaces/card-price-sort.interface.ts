export type CardPriceSortCurrency = "USD" | "EUR" | "AUD";

export type CardPriceSortLabels = Record<CardPriceSortCurrency, string> & {
  priceChange?: string;
  priceChangeAmount?: string;
  duplicates?: string;
};
