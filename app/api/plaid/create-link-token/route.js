import { NextResponse } from 'next/server';
import { plaidClient } from '@/lib/plaidClient';
import { createClient } from '@supabase/supabase-js';
import { CountryCode, Products } from 'plaid';

// Body { item_id } (a plaid_items id) opens Link in update mode for that bank:
// the user signs in again if needed and can add or remove accounts, and the
// connection keeps its access token and transactions. With no body, Link
// connects a new bank.
export async function POST(request) {
    try {
        const { item_id } = await request.json().catch(() => ({}));

        const linkRequest = {
            user: { client_user_id: 'moontea-owner' },
            client_name: 'Moon Tea Bookkeeper',
            country_codes: [CountryCode.Us],
            language: 'en',
        };

        if (item_id) {
            const supabase = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL,
                process.env.SUPABASE_SERVICE_ROLE_KEY ||
                    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
            );
            const { data: item, error } = await supabase
                .from('plaid_items')
                .select('access_token')
                .eq('id', item_id)
                .single();
            if (error) throw error;
            linkRequest.access_token = item.access_token;
            // Banks with their own (OAuth) account picker always show it.
            linkRequest.update = { account_selection_enabled: true };
        } else {
            linkRequest.products = [Products.Transactions];
            // Plaid's maximum. The default is 90 days, too little for a tax
            // year, and it can't be raised once the bank is connected.
            linkRequest.transactions = { days_requested: 730 };
        }

        const response = await plaidClient.linkTokenCreate(linkRequest);
        return NextResponse.json({ link_token: response.data.link_token });
    } catch (error) {
        return NextResponse.json(
            {
                error:
                    error.response?.data?.error_message ||
                    error.message ||
                    'Failed to create link token.',
            },
            { status: 500 }
        );
    }
}
