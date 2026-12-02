// Money moving between the owner's own accounts, not spending: paying a card
// from checking (the card's purchases are already counted) and owner draws.
const TRANSFER_CATEGORIES = new Set(['Credit Card Payment', 'Owner Withdraw']);

// Money in that is the shop's sales (see lib/categorize.js).
const SALES_CATEGORIES = new Set(['Online Sales', 'Deposit', 'Cash Deposit']);

// transactions: posted bank_transactions ({ amount, custom_category }) in
// Plaid's sign convention, positive = money out. revenueEntries: manually
// logged income ({ amount }).
export function summarizeMonth(transactions, revenueEntries) {
    const expenses = transactions.filter(
        (t) => t.amount > 0 && !TRANSFER_CATEGORIES.has(t.custom_category)
    );

    const byCategory = {};
    for (const t of expenses) {
        const cat = t.custom_category || 'Uncategorized';
        byCategory[cat] = (byCategory[cat] || 0) + Number(t.amount);
    }
    const topCategories = Object.entries(byCategory)
        .map(([category, total]) => ({ category, total }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);

    const bankRevenue = transactions
        .filter((t) => t.amount < 0 && SALES_CATEGORIES.has(t.custom_category))
        .reduce((sum, t) => sum - Number(t.amount), 0);
    const manualRevenue = revenueEntries.reduce((sum, r) => sum + Number(r.amount), 0);

    return {
        total_expenses_month: expenses.reduce((sum, t) => sum + Number(t.amount), 0),
        total_revenue_month: bankRevenue + manualRevenue,
        revenue_bank_month: bankRevenue,
        revenue_entries_month: manualRevenue,
        top_categories: topCategories,
    };
}
