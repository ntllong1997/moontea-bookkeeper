import test from 'node:test';
import assert from 'node:assert/strict';

import { editsToCarryOver } from './plaidSync.js';

const pendingRow = {
    id: 'row-1',
    plaid_transaction_id: 'pending-1',
    amount: 12.5,
    date: '2026-06-17',
    raw_name: 'COSTCO WHSE #1234',
    merchant_name: 'COSTCO WHSE #1234',
    custom_category: null,
    notes: null,
    matched_receipt_id: null,
};

test('a receipt linked while the charge was pending follows it to the posted row', () => {
    const edits = editsToCarryOver({ ...pendingRow, matched_receipt_id: 'receipt-9' });
    assert.deepEqual(edits, { matched_receipt_id: 'receipt-9' });
});

test('category, notes and the personal flag are kept', () => {
    const edits = editsToCarryOver({
        ...pendingRow,
        custom_category: 'Costco',
        notes: 'party supplies',
        is_personal: true,
    });
    assert.deepEqual(edits, { custom_category: 'Costco', notes: 'party supplies', is_personal: true });
});

test('a renamed merchant is kept, the bank name is not copied over', () => {
    assert.deepEqual(editsToCarryOver({ ...pendingRow, merchant_name: 'Costco' }), { merchant_name: 'Costco' });
    assert.deepEqual(editsToCarryOver(pendingRow), {});
});

test('Plaid fields and the row identity are never copied', () => {
    const edits = editsToCarryOver({ ...pendingRow, custom_category: 'Costco' });
    for (const field of ['id', 'plaid_transaction_id', 'amount', 'date', 'raw_name']) {
        assert.equal(field in edits, false, field);
    }
});
