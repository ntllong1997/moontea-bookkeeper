import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { plaidClient } from '@/lib/plaidClient';
import { connectionStatus } from '@/lib/connectionStatus';

// Every bank connection with its accounts, how many transactions each holds,
// when the app last synced it and when Plaid last reached the bank.
export async function GET() {
    try {
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        const [itemsResult, accountsResult, activityResult] = await Promise.all([
            supabase
                .from('plaid_items')
                .select('id, institution_id, institution_name, created_at, last_synced_at, access_token')
                .order('created_at', { ascending: false }),
            supabase
                .from('plaid_accounts')
                .select('account_id, plaid_item_id, name, mask, type, subtype')
                .order('name'),
            supabase
                .from('bank_account_activity')
                .select('plaid_item_id, account_id, transactions, newest_date'),
        ]);
        for (const result of [itemsResult, accountsResult, activityResult]) {
            if (result.error) throw result.error;
        }
        const activity = activityResult.data;

        const items = await Promise.all(
            itemsResult.data.map(async ({ access_token, ...item }) => {
                // The access token stays on the server.
                const plaid = await plaidItemState(access_token);
                const own = activity.filter((a) => a.plaid_item_id === item.id);
                return {
                    ...item,
                    status: plaid && connectionStatus(plaid),
                    status_message: plaid?.errorMessage ?? null,
                    bank_updated_at: plaid?.lastSuccessfulUpdate ?? null,
                    transaction_count: own.reduce((sum, a) => sum + Number(a.transactions), 0),
                    accounts: accountsResult.data
                        .filter((a) => a.plaid_item_id === item.id)
                        .map(({ plaid_item_id, ...account }) => {
                            const stats = own.find((a) => a.account_id === account.account_id);
                            return {
                                ...account,
                                transactions: Number(stats?.transactions ?? 0),
                                newest_date: stats?.newest_date ?? null,
                            };
                        }),
                };
            })
        );
        return NextResponse.json(items);
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// What Plaid's /item/get says about a connection, or null if Plaid couldn't
// be asked (the page then shows no status rather than a wrong one).
async function plaidItemState(accessToken) {
    try {
        const { data } = await plaidClient.itemGet({ access_token: accessToken });
        return {
            errorCode: data.item.error?.error_code ?? null,
            errorMessage: data.item.error?.error_message ?? null,
            lastSuccessfulUpdate: data.status?.transactions?.last_successful_update ?? null,
        };
    } catch (error) {
        const plaidError = error.response?.data;
        if (!plaidError?.error_code) return null;
        return { errorCode: plaidError.error_code, errorMessage: plaidError.error_message ?? null };
    }
}
