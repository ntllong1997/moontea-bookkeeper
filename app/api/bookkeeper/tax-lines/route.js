import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { TAX_LINES } from '@/lib/tax';

function db() {
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
}

// { category: tax line } for every category moved off its default line.
export async function GET() {
    try {
        const { data, error } = await db().from('tax_line_overrides').select('category, tax_line');
        if (error) throw error;
        return NextResponse.json(Object.fromEntries(data.map((o) => [o.category, o.tax_line])));
    } catch (error) {
        return NextResponse.json({ error: error.message || 'Failed to load tax lines.' }, { status: 500 });
    }
}

// Body: { category, tax_line } — move a category (and all its transactions).
export async function PUT(request) {
    try {
        const { category, tax_line } = await request.json();
        // Other/Review is the to-do list, not a tax line.
        if (!category || category === 'Other/Review' || !TAX_LINES.includes(tax_line)) {
            return NextResponse.json({ error: 'Unknown category or tax line.' }, { status: 400 });
        }
        const { error } = await db()
            .from('tax_line_overrides')
            .upsert({ category, tax_line, updated_at: new Date().toISOString() });
        if (error) throw error;
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: error.message || 'Failed to save.' }, { status: 500 });
    }
}
