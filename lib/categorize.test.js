import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { categorizeTransaction } from './categorize.js';
import { EXPENSE_CATEGORIES } from './constants.js';

test('every category the categorizer can assign is in the category dropdown', () => {
    // Otherwise auto-categorized transactions can't be filtered by category,
    // and the edit dropdown shows them as uncategorized.
    const source = readFileSync(new URL('./categorize.js', import.meta.url), 'utf8');
    const returned = [...source.matchAll(/return\s+(['"])(.+?)\1/g)].map((m) => m[2]);
    assert.ok(returned.length > 50, 'found the return statements');
    const missing = returned.filter((c) => !EXPENSE_CATEGORIES.includes(c));
    assert.deepEqual([...new Set(missing)], []);
});

// Plaid sign convention: positive = money out, negative = money in.

test('delivery platforms are sales when they pay us and vendors when we pay them', () => {
    assert.equal(categorizeTransaction('DOORDASH, INC. PAYMENTS', -812.4), 'Online Sales');
    assert.equal(categorizeTransaction('DOORDASH*DASHPASS', 9.99), 'DoorDash');
    assert.equal(categorizeTransaction('SQUARE INC DEPOSIT', -150), 'Online Sales');
});

test('paying a credit card from checking is a card payment, not spending', () => {
    assert.equal(categorizeTransaction('DISCOVER E-PAYMENT 1234', 500), 'Credit Card Payment');
    assert.equal(categorizeTransaction('AMERICAN EXPRESS ACH PMT', 300), 'Credit Card Payment');
});

test('vendors map to their own category', () => {
    assert.equal(categorizeTransaction('RESTAURANT DEPOT #12', 245.1), 'Restaurant Depot');
    assert.equal(categorizeTransaction("SAM'S CLUB #8231", 80), "Sam's Club");
});

test('Costco gas is vehicle fuel, the warehouse stays a vendor (COGS)', () => {
    assert.equal(categorizeTransaction('COSTCO GAS #1108 PHARR TX', 62.41), 'Costco Gas');
    assert.equal(categorizeTransaction('COSTCO WHSE #1108 PHARR TX', 327.26), 'Costco');
});

test("Sam's Club gas is vehicle fuel, the club stays a vendor (COGS)", () => {
    assert.equal(categorizeTransaction('SAMSCLUB 8250 GAS', 72.03), "Sam's Club Gas");
    assert.equal(categorizeTransaction("SAM'S CLUB #8250", 247.06), "Sam's Club");
});

test('anything unrecognised is flagged for review', () => {
    assert.equal(categorizeTransaction('SOMETHING NEW', 10), 'Other/Review');
    assert.equal(categorizeTransaction(null, 10), 'Other/Review');
});
