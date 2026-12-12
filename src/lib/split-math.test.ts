import test from "node:test";
import assert from "node:assert/strict";
import { expandLineItems, calculateSplit } from "./split-math.ts";

test("expandLineItems expands qty > 1 and preserves exact total cents", () => {
  const expanded = expandLineItems([
    { name: "Margarita", qty: 3, totalPriceCents: 4000 }, // 1334, 1333, 1333
    { name: "Tacos", qty: 1, totalPriceCents: 1500 },
  ]);

  assert.equal(expanded.length, 4);
  assert.deepEqual(
    expanded.slice(0, 3).map((i) => i.priceCents),
    [1334, 1333, 1333]
  );
  assert.equal(
    expanded.reduce((s, i) => s + i.priceCents, 0),
    5500
  );
});

test("calculateSplit absorbs rounding pennies on Main User and computes pre-tip card vs P2P", () => {
  const result = calculateSplit(
    {
      subtotalCents: 1000,
      taxCents: 100,
      surchargeCents: 50,
      discountCents: 0,
      tipPercent: 20,
      hasAutoGratuity: false,
      splitMode: "itemized",
    },
    [
      {
        id: 1,
        priceCents: 1000,
        isSharedEvenly: true,
        claimedByDinerIds: [],
      },
    ],
    [
      { id: 10, firstName: "Host", paymentMethod: "card", isMainUser: true },
      { id: 11, firstName: "Sam", paymentMethod: "venmo" },
      { id: 12, firstName: "Alex", paymentMethod: "card" },
    ]
  );

  // 1000 / 3 = 333 each, Host absorbs +1 -> 334
  assert.equal(result.diners[0].foodCents, 334);
  assert.equal(result.diners[1].foodCents, 333);
  assert.equal(result.diners[2].foodCents, 333);

  // Total pre-tip = 1000 + 100 + 50 = 1150
  assert.equal(result.preTipGrandTotalCents, 1150);
  // Tip = 20% of 1000 = 200; Grand total = 1350
  assert.equal(result.grandTotalCents, 1350);

  // Sum of pre-tip card amounts + venmo pre-tip == 1150
  const sumPreTip = result.diners.reduce((s, d) => s + d.cardAtTableCents, 0);
  assert.equal(sumPreTip, 1150);

  // Sum of full P2P totals == 1350
  const sumWithTip = result.diners.reduce((s, d) => s + d.totalWithTipCents, 0);
  assert.equal(sumWithTip, 1350);

  // Main User card remainder absorbs Alex's pre-tip card share
  assert.equal(
    result.mainUserCardRemainderCents + result.diners[2].cardAtTableCents,
    result.preTipGrandTotalCents
  );
});

test("calculateSplit flags cardLimitWarning when 5+ diners pick card", () => {
  const diners = Array.from({ length: 5 }, (_, i) => ({
    id: i + 1,
    firstName: `Diner${i + 1}`,
    paymentMethod: "card" as const,
    isMainUser: i === 0,
  }));

  const result = calculateSplit(
    {
      subtotalCents: 5000,
      taxCents: 400,
      surchargeCents: 0,
      discountCents: 0,
      tipPercent: 20,
      hasAutoGratuity: false,
      splitMode: "even",
    },
    [],
    diners
  );

  assert.equal(result.cardPayerCount, 5);
  assert.equal(result.cardLimitWarning, true);
});

test("calculateSplit supports per-diner tip override and extra tip on auto-gratuity", () => {
  const result = calculateSplit(
    {
      subtotalCents: 10000,
      taxCents: 800,
      surchargeCents: 1800,
      discountCents: 0,
      tipPercent: 0,
      hasAutoGratuity: true,
      splitMode: "even",
    },
    [],
    [
      { id: 1, firstName: "Host", paymentMethod: "card", isMainUser: true },
      { id: 2, firstName: "Sam", paymentMethod: "venmo", tipPercentOverride: 5 },
    ]
  );

  assert.equal(result.autoGratuityPercent, 18);
  assert.equal(result.diners[0].autoGratuityCents, 900);
  assert.equal(result.diners[0].tipCents, 0);
  assert.equal(result.diners[0].effectiveTipPercent, 0);
  assert.equal(result.diners[0].isTipOverridden, false);

  assert.equal(result.diners[1].autoGratuityCents, 900);
  assert.equal(result.diners[1].tipCents, 250); // 5% of $50.00 = $2.50
  assert.equal(result.diners[1].effectiveTipPercent, 5);
  assert.equal(result.diners[1].isTipOverridden, true);
  assert.equal(result.diners[1].totalWithTipCents, 5000 + 400 + 900 + 250);
  assert.equal(result.tipCents, 250);
  assert.equal(result.grandTotalCents, 10000 + 800 + 1800 + 250);
});
