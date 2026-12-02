import test from 'node:test';
import assert from 'node:assert/strict';

import { categorizeTransaction } from './categorize.js';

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

test('anything unrecognised is flagged for review', () => {
    assert.equal(categorizeTransaction('SOMETHING NEW', 10), 'Other/Review');
    assert.equal(categorizeTransaction(null, 10), 'Other/Review');
});
