// Tax lines (IRS Schedule C) for the categories in lib/constants.js, listed in
// the form's order. Gross receipts is income; the next lines are expenses.
const LINES = {
    'Gross receipts': ['Online Sales', 'Deposit', 'Cash Deposit'],
    'Cost of goods sold': [
        'Restaurant Depot', "Sam's Club", 'Costco', 'Tan Binh', 'Viet Hoa', 'Webstaurant',
        'Amazon', 'Juniors Supermarket', 'Lollicup', 'Bossen', 'HMart', 'Hong Kong Market',
        'VegeMarket', "Sun's Wholesale", 'KingSeal', 'Alcohol', 'Cambie', 'Ben E. Keith',
        'Walmart', 'HEB', 'Target', 'AliExpress',
    ],
    'Advertising': ['Facebook/Meta'],
    'Car and truck expenses': [
        'Costco Gas', "Sam's Club Gas", 'AutoZone', 'BlueWave', "Buc-ee's", "Love's",
        'Phillips 66', 'Shell', 'Texan', '7-Eleven', 'Circle K', 'Exxon', 'GEICO',
    ],
    'Commissions and fees': ['Merchant Fee', 'Square', 'DoorDash', 'Grubhub', 'Amex', 'Discover'],
    'Insurance': ['Hartford'],
    'Office expense': [
        'Office Depot', 'Printing', 'QuickBooks', 'OpenAI', 'Claude', 'Apple', 'Menusifu',
        'Subscription',
    ],
    'Rent or lease': ['Rent', 'U-Haul', 'Enterprise', 'Event Vendor Fees'],
    'Repairs and maintenance': ['Home Depot', "Lowe's", 'Maintenance', 'Locksmith'],
    'Supplies': ['Supplies', 'Decorations & Ambience', 'Uniform'],
    'Taxes and licenses': [
        'Sales Tax', 'Payroll Tax', 'TDLR', 'Food Handler', 'City of Edinburg', 'McAllen TX',
    ],
    'Travel': ['Booking/Hotel', 'Uber'],
    'Meals': ['Meal'],
    'Utilities': ['Electricity', 'Spectrum', 'Texas Gas', 'AT&T'],
    'Wages': ['Payroll'],
    'Other expenses': ['Bank Fee', 'Payroll Fee', 'ADT Security', 'Greater PHA', 'The Touch On'],
    // Money moving between the owner's own accounts: neither income nor expense.
    'Not counted (transfers)': ['Credit Card Payment', 'Owner Withdraw'],
};

const INCOME = 'Gross receipts';
const TRANSFERS = 'Not counted (transfers)';
const REVIEW = 'Needs review';

// The lines a category can be moved to on the Tax Summary page.
export const TAX_LINES = Object.keys(LINES);

const LINE_BY_CATEGORY = Object.fromEntries(
    Object.entries(LINES).flatMap(([line, categories]) => categories.map((c) => [c, line]))
);

// Same platform both pays the shop (payouts) and charges it (fees, rides).
const PLATFORMS = new Set(['Uber', 'DoorDash', 'Grubhub', 'Square', 'Menusifu']);

export const categoryOf = (t) => t.custom_category || t.category?.[0] || 'Uncategorized';

// amount: Plaid sign, positive = money out. overrides: { category: tax line }
// saved on the Tax Summary page (table tax_line_overrides).
export function taxLine(category, amount, overrides = {}) {
    if (PLATFORMS.has(category) && amount < 0) return INCOME;
    const moved = overrides[category];
    if (LINES[moved]) return moved;
    return LINE_BY_CATEGORY[category] || REVIEW;
}

// A tax category picked for this one transaction (bank_transactions.tax_category)
// wins; otherwise it follows its category.
export function transactionTaxLine(t, overrides = {}) {
    if (LINES[t.tax_category]) return t.tax_category;
    return taxLine(categoryOf(t), Number(t.amount), overrides);
}

const cents = (n) => Math.round(n * 100) / 100;

// Totals per tax line for bank transactions ({ amount, custom_category }).
// Money back on a line (a refund, a returned deposit) nets against it.
// Transfers and transactions still to categorize stay out of the totals.
export function taxSummary(transactions, overrides = {}) {
    const lines = new Map();
    for (const t of transactions) {
        const category = categoryOf(t);
        const amount = Number(t.amount);
        const name = transactionTaxLine(t, overrides);
        if (!lines.has(name)) {
            lines.set(name, { line: name, total: 0, count: 0, moneyIn: 0, moneyOut: 0, categories: new Map() });
        }
        const line = lines.get(name);
        const signed = name === INCOME ? -amount : amount;
        line.total += signed;
        line.count += 1;
        if (amount < 0) line.moneyIn -= amount;
        else line.moneyOut += amount;
        const cat = line.categories.get(category) || { category, total: 0, count: 0, transactions: [] };
        cat.total += signed;
        cat.count += 1;
        cat.transactions.push(t);
        line.categories.set(category, cat);
    }

    const order = [...Object.keys(LINES), REVIEW];
    const finished = [...lines.values()]
        .sort((a, b) => order.indexOf(a.line) - order.indexOf(b.line))
        .map((l) => ({
            ...l,
            total: cents(l.total),
            moneyIn: cents(l.moneyIn),
            moneyOut: cents(l.moneyOut),
            categories: [...l.categories.values()]
                .map((c) => ({ ...c, total: cents(c.total) }))
                .sort((a, b) => b.total - a.total),
        }));

    const income = finished.filter((l) => l.line === INCOME);
    const expenses = finished.filter((l) => ![INCOME, TRANSFERS, REVIEW].includes(l.line));
    const totalIncome = cents(income.reduce((sum, l) => sum + l.total, 0));
    const totalExpenses = cents(expenses.reduce((sum, l) => sum + l.total, 0));

    return {
        income,
        expenses,
        transfers: finished.find((l) => l.line === TRANSFERS) || null,
        review: finished.find((l) => l.line === REVIEW) || null,
        totalIncome,
        totalExpenses,
        net: cents(totalIncome - totalExpenses),
    };
}
