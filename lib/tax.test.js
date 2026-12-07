import test from 'node:test';
import assert from 'node:assert/strict';

import { TAX_LINES, taxLine, taxSummary, transactionTaxLine } from './tax.js';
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
    assert.deepEqual(summary.expenses[0].categories.map((c) => [c.category, c.total, c.count]), [
        ['Costco', 250, 2],
        ['Restaurant Depot', 200, 1],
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

test('a category moved to another tax line takes its transactions with it', () => {
    const overrides = { Webstaurant: 'Supplies' };
    assert.equal(taxLine('Webstaurant', 120, overrides), 'Supplies');
    assert.equal(taxLine('Costco', 120, overrides), 'Cost of goods sold');

    const summary = taxSummary([{ amount: 120, custom_category: 'Webstaurant' }], overrides);
    assert.deepEqual(summary.expenses.map((l) => l.line), ['Supplies']);
});

test('a move to a tax line that no longer exists is ignored', () => {
    assert.equal(taxLine('Webstaurant', 120, { Webstaurant: 'Old name' }), 'Cost of goods sold');
});

test('platform payouts stay income whatever line the platform is moved to', () => {
    assert.equal(taxLine('Uber', -80, { Uber: 'Car and truck expenses' }), 'Gross receipts');
    assert.equal(taxLine('Uber', 25, { Uber: 'Car and truck expenses' }), 'Car and truck expenses');
});

test('each category lists its transactions, so the page can show them', () => {
    const t1 = { id: 1, amount: 300, custom_category: 'Costco' };
    const t2 = { id: 2, amount: 75, custom_category: 'Other/Review' };
    const summary = taxSummary([t1, t2]);
    assert.deepEqual(summary.expenses[0].categories[0].transactions, [t1]);
    assert.deepEqual(summary.review.categories[0].transactions, [t2]);
});

test('the choice of tax lines covers every line, in form order', () => {
    assert.equal(TAX_LINES[0], 'Gross receipts');
    assert.ok(TAX_LINES.includes('Cost of goods sold'));
    assert.ok(TAX_LINES.includes('Not counted (transfers)'));
    assert.ok(!TAX_LINES.includes('Needs review'));
});

test("a transaction's own tax category wins over its category's line", () => {
    const t = { amount: 120, custom_category: 'Costco', tax_category: 'Supplies' };
    assert.equal(transactionTaxLine(t), 'Supplies');
    assert.equal(transactionTaxLine(t, { Costco: 'Office expense' }), 'Supplies');
    // ... and over the payout rule
    assert.equal(transactionTaxLine({ amount: -80, custom_category: 'Uber', tax_category: 'Other expenses' }), 'Other expenses');
});

test('without its own tax category a transaction follows its category', () => {
    assert.equal(transactionTaxLine({ amount: 120, custom_category: 'Costco', tax_category: null }), 'Cost of goods sold');
    assert.equal(transactionTaxLine({ amount: 120, custom_category: 'Costco', tax_category: 'Old name' }), 'Cost of goods sold');
    assert.equal(transactionTaxLine({ amount: 120, custom_category: 'Costco' }, { Costco: 'Supplies' }), 'Supplies');
});

test('an Other/Review transaction given a tax category is counted', () => {
    const summary = taxSummary([
        { amount: 300, custom_category: 'Other/Review', tax_category: 'Utilities' },
        { amount: 40, custom_category: 'Other/Review' },
    ]);
    assert.deepEqual(summary.expenses.map((l) => [l.line, l.total]), [['Utilities', 300]]);
    assert.equal(summary.review.count, 1);
    assert.equal(summary.totalExpenses, 300);
});
