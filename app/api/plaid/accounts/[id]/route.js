import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { plaidClient } from '@/lib/plaidClient';

// Plaid error codes meaning the Item is already gone on Plaid's side.
const ALREADY_REMOVED = new Set(['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN']);

export async function DELETE(request, { params }) {
    try {
        const { id } = await params;

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        const { data: item, error: itemError } = await supabase
            .from('plaid_items')
            .select('access_token')
            .eq('id', id)
            .single();
        if (itemError) throw itemError;

        // Without this the connection stays active (and billed) at Plaid.
        try {
            await plaidClient.itemRemove({ access_token: item.access_token });
        } catch (error) {
            if (!ALREADY_REMOVED.has(error.response?.data?.error_code)) {
                throw new Error(
                    `Plaid could not remove this connection: ${error.response?.data?.error_message || error.message}`
                );
            }
        }

        // Also deletes this bank's transactions and accounts (ON DELETE CASCADE).
        const { error } = await supabase
            .from('plaid_items')
            .delete()
            .eq('id', id);

        if (error) throw error;
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
