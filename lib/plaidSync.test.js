import test from 'node:test';
import assert from 'node:assert/strict';

import { editsToCarryOver, pullTransactionUpdates, userMerchantName } from './plaidSync.js';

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

test('a tax category picked while pending is kept', () => {
    const edits = editsToCarryOver({ ...pendingRow, tax_category: 'Supplies' });
    assert.deepEqual(edits, { tax_category: 'Supplies' });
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

test('userMerchantName only returns a name the user changed', () => {
    assert.equal(userMerchantName({ raw_name: 'HEB #123', merchant_name: 'HEB' }), 'HEB');
    assert.equal(userMerchantName({ raw_name: 'HEB #123', merchant_name: 'HEB #123' }), null);
    // Rows saved before raw_name existed can't tell a rename from the bank name.
    assert.equal(userMerchantName({ raw_name: null, merchant_name: 'HEB' }), null);
});

// A fake Plaid client serving /transactions/sync pages keyed by cursor.
function fakePlaid(pages, { failOnce } = {}) {
    const calls = [];
    return {
        calls,
        async transactionsSync({ access_token, cursor, count }) {
            calls.push({ access_token, cursor, count });
            if (failOnce && cursor === failOnce.cursor && !failOnce.done) {
                failOnce.done = failOnce.times === undefined || --failOnce.times === 0;
                const error = new Error('Request failed with status code 400');
                error.response = { data: { error_code: failOnce.code } };
                throw error;
            }
            return { data: pages[cursor ?? ''] };
        },
    };
}

const page = (o) => ({ added: [], modified: [], removed: [], accounts: [], has_more: false, ...o });
const pages = {
    c0: page({ has_more: true, next_cursor: 'c1', added: [{ transaction_id: 'a' }],
        accounts: [{ account_id: 'acc-1', name: 'Checking' }] }),
    c1: page({ next_cursor: 'c2', transactions_update_status: 'HISTORICAL_UPDATE_COMPLETE',
        added: [{ transaction_id: 'b' }], modified: [{ transaction_id: 'm' }],
        removed: [{ transaction_id: 'r' }],
        accounts: [{ account_id: 'acc-1', name: 'Checking' }, { account_id: 'acc-2', name: 'Card' }] }),
};

test('pulls every page, 500 at a time, and returns the last cursor', async () => {
    const plaid = fakePlaid(pages);
    const updates = await pullTransactionUpdates(plaid, 'tok', 'c0');
    assert.deepEqual(updates.added.map((t) => t.transaction_id), ['a', 'b']);
    assert.deepEqual(updates.modified.map((t) => t.transaction_id), ['m']);
    assert.deepEqual(updates.removed.map((t) => t.transaction_id), ['r']);
    assert.equal(updates.cursor, 'c2');
    assert.equal(updates.status, 'HISTORICAL_UPDATE_COMPLETE', 'status of the last page');
    assert.deepEqual(updates.accounts.map((a) => a.account_id), ['acc-1', 'acc-2']);
    assert.deepEqual(plaid.calls, [
        { access_token: 'tok', cursor: 'c0', count: 500 },
        { access_token: 'tok', cursor: 'c1', count: 500 },
    ]);
});

test('a first sync starts without a cursor', async () => {
    const plaid = fakePlaid({ '': page({ next_cursor: 'c1', added: [{ transaction_id: 'a' }] }) });
    const updates = await pullTransactionUpdates(plaid, 'tok', undefined);
    assert.equal(updates.cursor, 'c1');
    assert.equal(plaid.calls[0].cursor, undefined);
});

test('data changing mid-pull restarts from the original cursor, without duplicates', async () => {
    const plaid = fakePlaid(pages, {
        failOnce: { cursor: 'c1', code: 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' },
    });
    const updates = await pullTransactionUpdates(plaid, 'tok', 'c0');
    assert.deepEqual(plaid.calls.map((c) => c.cursor), ['c0', 'c1', 'c0', 'c1']);
    assert.deepEqual(updates.added.map((t) => t.transaction_id), ['a', 'b']);
    assert.equal(updates.cursor, 'c2');
});

test('gives up after three tries', async () => {
    const plaid = fakePlaid(pages, {
        failOnce: { cursor: 'c1', code: 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION', times: 5 },
    });
    await assert.rejects(pullTransactionUpdates(plaid, 'tok', 'c0'), (error) =>
        error.response.data.error_code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION');
    assert.equal(plaid.calls.length, 6);
});

test('other Plaid errors are not retried', async () => {
    const plaid = fakePlaid(pages, { failOnce: { cursor: 'c0', code: 'ITEM_LOGIN_REQUIRED' } });
    await assert.rejects(pullTransactionUpdates(plaid, 'tok', 'c0'), (error) =>
        error.response.data.error_code === 'ITEM_LOGIN_REQUIRED');
    assert.equal(plaid.calls.length, 1);
});
