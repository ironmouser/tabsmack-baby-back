import assert from "node:assert/strict";
import {
  collapseSpokenCurrencyWords,
  normalizeCurrencyForTts,
} from "./currency-tts.ts";

// English cases
assert.equal(normalizeCurrencyForTts("$29.32", "en"), "29 dollars and 32 cents");
assert.equal(normalizeCurrencyForTts("$1.01", "en"), "1 dollar and 1 cent");
assert.equal(normalizeCurrencyForTts("$20.00", "en"), "20 dollars");
assert.equal(normalizeCurrencyForTts("$20", "en"), "20 dollars");
assert.equal(normalizeCurrencyForTts("$1", "en"), "1 dollar");
assert.equal(normalizeCurrencyForTts("$0.56", "en"), "56 cents");
assert.equal(normalizeCurrencyForTts("$0.01", "en"), "1 cent");
assert.equal(normalizeCurrencyForTts("$1,250.05", "en"), "1250 dollars and 5 cents");
assert.equal(normalizeCurrencyForTts("spent $29.32.", "en"), "spent 29 dollars and 32 cents.");
assert.equal(normalizeCurrencyForTts("Wait ($4.5)!", "en"), "Wait (4 dollars and 50 cents)!");
assert.equal(normalizeCurrencyForTts("No price here 3.14", "en"), "No price here 3.14");

// Spanish cases
assert.equal(normalizeCurrencyForTts("$29.32", "es"), "29 dólares con 32 centavos");
assert.equal(normalizeCurrencyForTts("$1.01", "es"), "1 dólar con 1 centavo");
assert.equal(normalizeCurrencyForTts("$20.00", "es"), "20 dólares");
assert.equal(normalizeCurrencyForTts("$20", "es"), "20 dólares");
assert.equal(normalizeCurrencyForTts("$1", "es"), "1 dólar");
assert.equal(normalizeCurrencyForTts("$0.56", "es"), "56 centavos");
assert.equal(normalizeCurrencyForTts("$0.01", "es"), "1 centavo");
assert.equal(normalizeCurrencyForTts("$1,250.05", "es"), "1250 dólares con 5 centavos");
assert.equal(normalizeCurrencyForTts("gastó $29.32.", "es"), "gastó 29 dólares con 32 centavos.");

// Caption collapse cases (preserves $29.32 display & full spoken timestamp span)
const collapsedEn = collapseSpokenCurrencyWords([
  { word: "spent", start: 0.0, end: 0.4 },
  { word: "29", start: 0.4, end: 0.7 },
  { word: "dollars", start: 0.7, end: 1.0 },
  { word: "and", start: 1.0, end: 1.1 },
  { word: "32", start: 1.1, end: 1.4 },
  { word: "cents.", start: 1.4, end: 1.8 },
]);
assert.deepEqual(collapsedEn, [
  { word: "spent", start: 0.0, end: 0.4 },
  { word: "$29.32.", start: 0.4, end: 1.8 },
]);

const collapsedEs = collapseSpokenCurrencyWords([
  { word: "gastó", start: 0.0, end: 0.4 },
  { word: "29", start: 0.4, end: 0.7 },
  { word: "dólares", start: 0.7, end: 1.0 },
  { word: "con", start: 1.0, end: 1.1 },
  { word: "32", start: 1.1, end: 1.4 },
  { word: "centavos.", start: 1.4, end: 1.8 },
]);
assert.deepEqual(collapsedEs, [
  { word: "gastó", start: 0.0, end: 0.4 },
  { word: "$29.32.", start: 0.4, end: 1.8 },
]);

console.log("ALL currency-tts tests passed!");
