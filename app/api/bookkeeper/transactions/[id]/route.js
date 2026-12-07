import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { TAX_LINES } from '@/lib/tax';

export async function PATCH(request, { params }) {
    try {
        const { id } = await params;
        const updates = await request.json();
        const allowed = ['custom_category', 'tax_category', 'notes', 'merchant_name', 'is_personal'];
        const filtered = Object.fromEntries(
            Object.entries(updates).filter(([k]) => allowed.includes(k))
        );

        // null clears it: the transaction follows its category again.
        if (filtered.tax_category != null && !TAX_LINES.includes(filtered.tax_category)) {
            return NextResponse.json({ error: 'Unknown tax category.' }, { status: 400 });
        }

        if (Object.keys(filtered).length === 0) {
            return NextResponse.json(
                { error: 'No valid fields to update.' },
                { status: 400 }
            );
        }

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        );

        const { error } = await supabase
            .from('bank_transactions')
            .update(filtered)
            .eq('id', id);

        if (error) throw error;
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json(
            { error: error.message || 'Update failed.' },
            { status: 500 }
        );
    }
}
