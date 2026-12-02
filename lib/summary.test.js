import test from 'node:test';
import assert from 'node:assert/strict';

import { summarizeMonth } from './summary.js';

const tx = (amount, custom_category) => ({ amount, custom_category });

test('money coming in is not counted as an expense', () => {
    const s = summarizeMonth([tx(120, 'Costco'), tx(-812.4, 'Online Sales')], []);
    assert.equal(s.total_expenses_month, 120);
});

test('paying a card from checking and owner draws are transfers, not expenses', () => {
    const s = summarizeMonth(
        [tx(80, 'Costco'), tx(500, 'Credit Card Payment'), tx(1000, 'Owner Withdraw')],
        []
    );
    assert.equal(s.total_expenses_month, 80);
    assert.deepEqual(s.top_categories, [{ category: 'Costco', total: 80 }]);
});

test('unreviewed and uncategorized spending still counts', () => {
    const s = summarizeMonth([tx(30, 'Other/Review'), tx(5, null)], []);
    assert.equal(s.total_expenses_month, 35);
    assert.deepEqual(s.top_categories.map((c) => c.category), ['Other/Review', 'Uncategorized']);
});

test('revenue is bank sales plus manual entries, reported separately too', () => {
    const s = summarizeMonth(
        [tx(-300, 'Online Sales'), tx(-200, 'Deposit'), tx(-50, 'Cash Deposit'), tx(-25, 'Costco')],
        [{ amount: 40 }]
    );
    assert.equal(s.revenue_bank_month, 550);
    assert.equal(s.revenue_entries_month, 40);
    assert.equal(s.total_revenue_month, 590);
});

test('top categories are the five biggest, largest first', () => {
    const s = summarizeMonth(
        ['A', 'B', 'C', 'D', 'E', 'F'].map((c, i) => tx(10 * (i + 1), c)).concat(tx(5, 'A')),
        []
    );
    assert.deepEqual(s.top_categories.map((c) => c.category), ['F', 'E', 'D', 'C', 'B']);
});
