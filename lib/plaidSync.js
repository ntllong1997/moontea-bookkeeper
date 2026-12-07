// Pulls every page of transaction updates since `cursor` from /transactions/sync.
// If the bank's data changes while paging, Plaid answers
// TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION and the whole pull has to start
// over from the original cursor; nothing is saved until all pages are in.
//
// `accounts` holds the accounts the returned transactions belong to, and
// `status` Plaid's transactions_update_status: HISTORICAL_UPDATE_COMPLETE once
// it has pulled the bank's full history (NOT_READY or INITIAL_UPDATE_COMPLETE
// before that, for a new connection).
export async function pullTransactionUpdates(plaid, accessToken, cursor) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await pullPages(plaid, accessToken, cursor);
        } catch (error) {
            const restart = error.response?.data?.error_code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION';
            if (!restart || attempt === 3) throw error;
        }
    }
}

async function pullPages(plaid, accessToken, cursor) {
    const updates = { added: [], modified: [], removed: [], cursor, status: null };
    const accounts = new Map();
    let hasMore = true;
    while (hasMore) {
        const { data } = await plaid.transactionsSync({
            access_token: accessToken,
            cursor: updates.cursor,
            count: 500, // the maximum; the default of 100 means 5x the requests
        });
        updates.added.push(...data.added);
        updates.modified.push(...data.modified);
        updates.removed.push(...data.removed);
        for (const account of data.accounts || []) accounts.set(account.account_id, account);
        updates.cursor = data.next_cursor;
        updates.status = data.transactions_update_status ?? null;
        hasMore = data.has_more;
    }
    return { ...updates, accounts: [...accounts.values()] };
}

// merchant_name starts out as the bank's raw name; a different value is the
// user's rename. Returns that rename, or null.
export function userMerchantName(row) {
    return row.raw_name && row.merchant_name && row.merchant_name !== row.raw_name
        ? row.merchant_name
        : null;
}

// When a pending charge posts, Plaid removes the pending transaction and adds a
// new posted one with a different transaction_id (linked by
// pending_transaction_id). Anything the user did to the pending row has to be
// copied to the posted row, or it is lost when the pending row is deleted.
//
// Returns the fields of a stored pending row worth copying. Plaid's own fields
// (amount, date, raw name) come fresh from the posted transaction.
export function editsToCarryOver(pendingRow) {
    const edits = {};
    for (const field of ['custom_category', 'tax_category', 'notes', 'is_personal', 'matched_receipt_id']) {
        if (pendingRow[field] != null) edits[field] = pendingRow[field];
    }
    const rename = userMerchantName(pendingRow);
    if (rename) edits.merchant_name = rename;
    return edits;
}
