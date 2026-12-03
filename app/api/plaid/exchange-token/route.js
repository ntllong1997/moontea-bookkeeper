import { NextResponse } from 'next/server';
import { plaidClient } from '@/lib/plaidClient';
import { createClient } from '@supabase/supabase-js';

export async function POST(request) {
    try {
        const { public_token, institution_id, institution_name } =
            await request.json();

        if (!public_token) {
            return NextResponse.json(
                { error: 'Missing public_token.' },
                { status: 400 }
            );
        }

        const exchangeResponse = await plaidClient.itemPublicTokenExchange({
            public_token,
        });
        const { access_token, item_id } = exchangeResponse.data;

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        // Connecting a login that is already connected would import all of
        // its transactions a second time. Undo it and point to Reconnect.
        const shared = await alreadyConnected(supabase, institution_id, access_token);
        if (shared) {
            await plaidClient.itemRemove({ access_token }).catch(() => {});
            return NextResponse.json(
                {
                    error:
                        `${institution_name || 'This bank'} ··${shared.mask} is already connected. ` +
                        'To sign in again or add accounts, use Reconnect next to it instead.',
                },
                { status: 409 }
            );
        }

        const { data: saved, error } = await supabase
            .from('plaid_items')
            .upsert(
                {
                    item_id,
                    access_token,
                    institution_id,
                    institution_name,
                },
                { onConflict: 'item_id' }
            )
            .select('id')
            .single();

        if (error) throw error;

        return NextResponse.json({ success: true, id: saved.id, institution_name });
    } catch (error) {
        return NextResponse.json(
            {
                error:
                    error.response?.data?.error_message ||
                    error.message ||
                    'Token exchange failed.',
            },
            { status: 500 }
        );
    }
}

// An account of the new connection (by its last 4 digits) that a connection
// already saved for the same bank has too, or null. A separate login at the
// same bank (e.g. business vs personal) has different accounts and is fine.
async function alreadyConnected(supabase, institutionId, accessToken) {
    if (!institutionId) return null;
    const { data: existing, error } = await supabase
        .from('plaid_items')
        .select('id')
        .eq('institution_id', institutionId);
    if (error) throw error;
    if (existing.length === 0) return null;

    const { data: savedAccounts, error: accountsError } = await supabase
        .from('plaid_accounts')
        .select('mask, type')
        .in('plaid_item_id', existing.map((i) => i.id));
    if (accountsError) throw accountsError;

    const { data } = await plaidClient.accountsGet({ access_token: accessToken });
    return (
        data.accounts.find((a) =>
            savedAccounts.some((s) => a.mask && s.mask === a.mask && s.type === a.type)
        ) || null
    );
}
