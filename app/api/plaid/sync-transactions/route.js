import { NextResponse } from 'next/server';
import { plaidClient } from '@/lib/plaidClient';
import { createClient } from '@supabase/supabase-js';
import { autoMatchReceipts } from '@/lib/bookkeeperDb';
import { categorizeTransaction } from '@/lib/categorize';
import { editsToCarryOver, pullTransactionUpdates, userMerchantName } from '@/lib/plaidSync';

export async function POST(request) {
    try {
        const body = await request.json().catch(() => ({}));
        const targetItemId = body?.item_id || null;

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        let query = supabase.from('plaid_items').select('*');
        if (targetItemId) query = query.eq('id', targetItemId);
        const { data: items, error: itemsError } = await query;
        if (itemsError) throw itemsError;

        let totalSynced = 0;
        const errors = [];
        const importing = [];

        for (const item of items || []) {
            try {
                const { count, status } = await syncItem(supabase, item);
                totalSynced += count;
                if (status === 'NOT_READY' || status === 'INITIAL_UPDATE_COMPLETE') {
                    importing.push(item.institution_name);
                }
            } catch (error) {
                // One bank needing a re-login shouldn't stop the others from syncing.
                errors.push({
                    institution_name: item.institution_name,
                    error: error.response?.data?.error_code === 'ITEM_LOGIN_REQUIRED'
                        ? 'The bank needs you to sign in again. Use Reconnect next to it.'
                        : error.response?.data?.error_message || error.message,
                });
            }
        }

        await releaseOrphanedReceipts(supabase);
        const matched = await autoMatchReceipts(supabase);

        return NextResponse.json({ synced: totalSynced, matched, errors, importing });
    } catch (error) {
        return NextResponse.json(
            { error: error.message || 'Sync failed.' },
            { status: 500 }
        );
    }
}

async function syncItem(supabase, item) {
    const { added, modified, removed, accounts, cursor, status } = await pullTransactionUpdates(
        plaidClient,
        item.access_token,
        item.cursor || undefined
    );

    // Plaid can update a transaction the user already renamed; keep the rename.
    const renames = await renamedMerchants(supabase, modified.map((t) => t.transaction_id));

    const toUpsert = [...added, ...modified].map((t) => ({
        plaid_transaction_id: t.transaction_id,
        plaid_item_id: item.id,
        account_id: t.account_id,
        amount: t.amount,
        date: t.date,
        raw_name: t.name,
        merchant_name: renames.get(t.transaction_id) || t.name || t.merchant_name,
        category: t.personal_finance_category
            ? [t.personal_finance_category.primary, t.personal_finance_category.detailed].filter(Boolean)
            : (t.category || []),
        pending: t.pending,
    }));

    if (toUpsert.length > 0) {
        const { error: upsertError } = await supabase
            .from('bank_transactions')
            .upsert(toUpsert, { onConflict: 'plaid_transaction_id' });
        if (upsertError) throw upsertError;
    }

    // Must run before the removed (pending) rows are deleted below.
    await carryOverPendingEdits(supabase, added);

    if (removed.length > 0) {
        const ids = removed.map((r) => r.transaction_id);
        const { error: deleteError } = await supabase
            .from('bank_transactions')
            .delete()
            .in('plaid_transaction_id', ids);
        if (deleteError) throw deleteError;
    }

    // The accounts these transactions belong to, as listed in the sync response.
    const accountsToUpsert = accounts.map((a) => ({
        account_id: a.account_id,
        plaid_item_id: item.id,
        name: a.name,
        mask: a.mask,
        type: a.type,
        subtype: a.subtype,
    }));
    if (accountsToUpsert.length > 0) {
        const { error: accountsError } = await supabase
            .from('plaid_accounts')
            .upsert(accountsToUpsert, { onConflict: 'account_id' });
        if (accountsError) throw accountsError;
    }

    const { error: cursorError } = await supabase
        .from('plaid_items')
        .update({ cursor, last_synced_at: new Date().toISOString() })
        .eq('id', item.id);
    if (cursorError) throw cursorError;

    await categorizeUncategorized(supabase, item.id);

    // Detect recurring
    await detectRecurring(supabase, item.id);

    return { count: toUpsert.length, status };
}

// plaid_transaction_id → the user's name for that merchant, for the given
// transactions that were renamed in the app.
async function renamedMerchants(supabase, plaidTransactionIds) {
    const renames = new Map();
    // Chunked to keep the request URL short.
    for (let i = 0; i < plaidTransactionIds.length; i += 200) {
        const { data: rows, error } = await supabase
            .from('bank_transactions')
            .select('plaid_transaction_id, merchant_name, raw_name')
            .in('plaid_transaction_id', plaidTransactionIds.slice(i, i + 200));
        if (error) throw error;
        for (const row of rows) {
            const name = userMerchantName(row);
            if (name) renames.set(row.plaid_transaction_id, name);
        }
    }
    return renames;
}

// See lib/plaidSync.js: copy the user's edits (and receipt link) from each
// pending row onto the posted transaction that replaces it.
async function carryOverPendingEdits(supabase, added) {
    const postedIdByPendingId = new Map(
        added
            .filter((t) => t.pending_transaction_id)
            .map((t) => [t.pending_transaction_id, t.transaction_id])
    );
    if (postedIdByPendingId.size === 0) return;

    const { data: pendingRows, error } = await supabase
        .from('bank_transactions')
        .select('*')
        .in('plaid_transaction_id', [...postedIdByPendingId.keys()]);
    if (error) throw error;

    for (const row of pendingRows) {
        const edits = editsToCarryOver(row);
        if (Object.keys(edits).length === 0) continue;

        const { data: posted, error: updateError } = await supabase
            .from('bank_transactions')
            .update(edits)
            .eq('plaid_transaction_id', postedIdByPendingId.get(row.plaid_transaction_id))
            .select('id')
            .single();
        if (updateError) throw updateError;

        if (edits.matched_receipt_id) {
            const { error: receiptError } = await supabase
                .from('receipts')
                .update({ matched_transaction_id: posted.id })
                .eq('id', edits.matched_receipt_id);
            if (receiptError) throw receiptError;
        }
    }
}

// Gives every transaction without a category one from lib/categorize.js: the
// rows this sync just added, plus any older ones never categorized. A category
// the user picked is never touched.
async function categorizeUncategorized(supabase, plaidItemId) {
    let lastId = null;
    for (;;) {
        let query = supabase
            .from('bank_transactions')
            .select('id, raw_name, merchant_name, amount')
            .eq('plaid_item_id', plaidItemId)
            .is('custom_category', null)
            .order('id')
            .limit(1000);
        if (lastId) query = query.gt('id', lastId);
        const { data: rows, error } = await query;
        if (error) throw error;
        if (rows.length === 0) return;
        lastId = rows[rows.length - 1].id;

        const idsByCategory = {};
        for (const t of rows) {
            const category = categorizeTransaction(t.raw_name || t.merchant_name, t.amount);
            (idsByCategory[category] ||= []).push(t.id);
        }
        for (const [category, ids] of Object.entries(idsByCategory)) {
            // Chunked to keep the request URL short.
            for (let i = 0; i < ids.length; i += 200) {
                const { error: updateError } = await supabase
                    .from('bank_transactions')
                    .update({ custom_category: category })
                    .in('id', ids.slice(i, i + 200));
                if (updateError) throw updateError;
            }
        }
    }
}

// A receipt whose transaction was deleted (Plaid removed it, or the bank was
// disconnected) is left "matched" to nothing. Put it back with the unmatched
// receipts so it can be linked again.
async function releaseOrphanedReceipts(supabase) {
    const { error } = await supabase
        .from('receipts')
        .update({ match_status: 'unmatched', match_confidence: null })
        .is('matched_transaction_id', null)
        .in('match_status', ['auto_matched', 'manually_matched']);
    if (error) throw error;
}

async function detectRecurring(supabase, plaidItemId) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const { data: txs } = await supabase
        .from('bank_transactions')
        .select('id, merchant_name, date, amount')
        .eq('plaid_item_id', plaidItemId)
        .gte('date', ninetyDaysAgo.toISOString().split('T')[0])
        .eq('pending', false)
        .order('date', { ascending: true });

    if (!txs) return;

    // Group by normalized merchant name
    const groups = {};
    for (const tx of txs) {
        const key = (tx.merchant_name || '').toLowerCase().trim();
        if (!key) continue;
        groups[key] = groups[key] || [];
        groups[key].push(tx);
    }

    const recurringIds = [];
    for (const [, group] of Object.entries(groups)) {
        if (group.length < 2) continue;
        // Check if any two transactions are ~7 or ~30 days apart
        for (let i = 1; i < group.length; i++) {
            const days = Math.abs(
                (new Date(group[i].date) - new Date(group[i - 1].date)) /
                    86400000
            );
            if ((days >= 6 && days <= 8) || (days >= 25 && days <= 35)) {
                recurringIds.push(...group.map((t) => t.id));
                break;
            }
        }
    }

    if (recurringIds.length > 0) {
        await supabase
            .from('bank_transactions')
            .update({ is_recurring: true })
            .in('id', [...new Set(recurringIds)]);
    }
}
