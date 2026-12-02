// When a pending charge posts, Plaid removes the pending transaction and adds a
// new posted one with a different transaction_id (linked by
// pending_transaction_id). Anything the user did to the pending row has to be
// copied to the posted row, or it is lost when the pending row is deleted.
//
// Returns the fields of a stored pending row worth copying. Plaid's own fields
// (amount, date, raw name) come fresh from the posted transaction.
export function editsToCarryOver(pendingRow) {
    const edits = {};
    for (const field of ['custom_category', 'notes', 'is_personal', 'matched_receipt_id']) {
        if (pendingRow[field] != null) edits[field] = pendingRow[field];
    }
    // merchant_name starts out as the bank's raw name; only a rename is the user's.
    if (pendingRow.raw_name && pendingRow.merchant_name && pendingRow.merchant_name !== pendingRow.raw_name) {
        edits.merchant_name = pendingRow.merchant_name;
    }
    return edits;
}
