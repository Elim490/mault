import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CARDKINGDOM_PRICE_CURRENCY,
  PRICE_SOURCE_FIELDS,
  PRICING_INPUT_CURRENCIES,
  cardPriceSortSource,
  formatPrice,
} from "@magic-vault/shared";
import { convertedPositivePrice } from "../src/lib/cardkingdom-price-sync";

test("Card Kingdom prices are stored in AUD", () => {
  assert.equal(CARDKINGDOM_PRICE_CURRENCY, "AUD");
  assert.equal(PRICE_SOURCE_FIELDS.cardkingdom.currency, "AUD");
  assert.equal(PRICING_INPUT_CURRENCIES.ckRetail, "AUD");
  assert.equal(formatPrice(12.5, "cardkingdom"), "A$12.50 AUD");
});

test("converted Card Kingdom prices round to cents and drop missing prices", () => {
  assert.equal(convertedPositivePrice("10.00", 1.546), 15.46);
  assert.equal(convertedPositivePrice("0.25", 1.546), 0.39);
  assert.equal(convertedPositivePrice("0", 1.546), null);
  assert.equal(convertedPositivePrice(null, 1.546), null);
  assert.equal(convertedPositivePrice("abc", 1.546), null);
});

test("the AUD price sort uses Card Kingdom", () => {
  assert.equal(cardPriceSortSource("AUD", "cardkingdom"), "cardkingdom");
  assert.equal(cardPriceSortSource("AUD", "tcgplayer"), "cardkingdom");
  assert.equal(cardPriceSortSource("USD", "cardkingdom"), "tcgplayer");
});
