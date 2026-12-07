import test from 'node:test';
import assert from 'node:assert/strict';

import { taxLine, taxSummary } from './tax.js';
import { EXPENSE_CATEGORIES } from './constants.js';

test('every category in the dropdown has a tax line', () => {
    const unmapped = EXPENSE_CATEGORIES
        .filter((c) => c !== 'Other/Review')
        .filter((c) => taxLine(c, 10) === 'Needs review');
    assert.deepEqual(unmapped, []);
});

test('gas is a vehicle expense, the warehouse is cost of goods sold', () => {
    assert.equal(taxLine('Costco', 300), 'Cost of goods sold');
    assert.equal(taxLine('Costco Gas', 60), 'Car and truck expenses');
    assert.equal(taxLine("Sam's Club Gas", 60), 'Car and truck expenses');
});

test('a delivery platform payout is income, its charges are expenses', () => {
    assert.equal(taxLine('Uber', -80), 'Gross receipts');
    assert.equal(taxLine('Uber', 25), 'Travel');
    assert.equal(taxLine('DoorDash', -120), 'Gross receipts');
    assert.equal(taxLine('DoorDash', 5), 'Commissions and fees');
});

test('totals: refunds net out, card payments and uncategorized stay out', () => {
    // Plaid sign: positive = money out.
    const summary = taxSummary([
        { amount: -1000, custom_category: 'Deposit' },
        { amount: -250, custom_category: 'Cash Deposit' },
        { amount: 300, custom_category: 'Costco' },
        { amount: 200, custom_category: 'Restaurant Depot' },
        { amount: -50, custom_category: 'Costco' }, // return
        { amount: 60, custom_category: 'Costco Gas' },
        { amount: 900, custom_category: 'Credit Card Payment' },
        { amount: 75, custom_category: 'Other/Review' },
        { amount: -20, custom_category: 'Other/Review' },
    ]);

    assert.equal(summary.totalIncome, 1250);
    assert.equal(summary.totalExpenses, 510);
    assert.equal(summary.net, 740);

    assert.deepEqual(summary.income.map((l) => [l.line, l.total]), [['Gross receipts', 1250]]);
    assert.deepEqual(summary.expenses.map((l) => [l.line, l.total]), [
        ['Cost of goods sold', 450],
        ['Car and truck expenses', 60],
    ]);
    assert.deepEqual(summary.expenses[0].categories, [
        { category: 'Costco', total: 250, count: 2 },
        { category: 'Restaurant Depot', total: 200, count: 1 },
    ]);

    assert.equal(summary.transfers.count, 1);
    assert.deepEqual(
        [summary.review.count, summary.review.moneyOut, summary.review.moneyIn],
        [2, 75, 20]
    );
});

test('totals are in cents, not floating-point dust', () => {
    const summary = taxSummary([
        { amount: 0.1, custom_category: 'Meal' },
        { amount: 0.2, custom_category: 'Meal' },
    ]);
    assert.equal(summary.totalExpenses, 0.3);
});
