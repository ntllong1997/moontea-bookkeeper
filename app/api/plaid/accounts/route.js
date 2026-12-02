import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { plaidClient } from '@/lib/plaidClient';

export async function GET() {
    try {
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        const { data, error } = await supabase
            .from('plaid_items')
            .select('id, institution_id, institution_name, created_at, access_token')
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Ask Plaid which connections need the user to sign in again (their
        // transactions stop syncing until they do). The access token stays here.
        const items = await Promise.all(
            data.map(async ({ access_token, ...item }) => {
                let code = null;
                try {
                    const { data: res } = await plaidClient.itemGet({ access_token });
                    code = res.item.error?.error_code ?? null;
                } catch (plaidError) {
                    code = plaidError.response?.data?.error_code ?? null;
                }
                return { ...item, login_required: code === 'ITEM_LOGIN_REQUIRED' };
            })
        );
        return NextResponse.json(items);
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
