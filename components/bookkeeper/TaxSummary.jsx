import { taxSummary } from '@/lib/tax';

const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

function Line({ line }) {
    return (
        <details className="group px-4 py-2">
            <summary className="flex cursor-pointer list-none justify-between gap-3 text-sm text-gray-800">
                <span>
                    <span className="mr-1 inline-block text-gray-400 transition-transform group-open:rotate-90">›</span>
                    {line.line}
                </span>
                <span className="font-medium tabular-nums">{money(line.total)}</span>
            </summary>
            <ul className="mt-1 space-y-0.5 pl-4">
                {line.categories.map((c) => (
                    <li key={c.category} className="flex justify-between gap-3 text-xs text-gray-500">
                        <span>{c.category} ({c.count})</span>
                        <span className="tabular-nums">{money(c.total)}</span>
                    </li>
                ))}
            </ul>
        </details>
    );
}

// Totals for the transactions on screen, by tax line.
export default function TaxSummary({ transactions }) {
    const s = taxSummary(transactions);
    const totals = [
        ['Total income', s.totalIncome, 'text-green-700'],
        ['Total expenses', s.totalExpenses, 'text-red-600'],
        ['Net', s.net, s.net >= 0 ? 'text-green-700' : 'text-red-600'],
    ];

    return (
        <div className="rounded-2xl border bg-white shadow-sm">
            <div className="grid grid-cols-3 divide-x">
                {totals.map(([label, value, color]) => (
                    <div key={label} className="px-3 py-3 sm:px-4">
                        <p className="text-xs text-gray-500">{label}</p>
                        <p className={`text-sm font-bold tabular-nums sm:text-xl ${color}`}>{money(value)}</p>
                    </div>
                ))}
            </div>

            <details className="border-t">
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-700">
                    Totals by tax category
                </summary>
                <div className="pb-2">
                    <p className="px-4 pt-1 text-xs font-semibold uppercase tracking-wider text-gray-400">Income</p>
                    {s.income.map((line) => <Line key={line.line} line={line} />)}
                    <p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wider text-gray-400">Expenses</p>
                    {s.expenses.map((line) => <Line key={line.line} line={line} />)}
                    {s.transfers && (
                        <p className="px-4 pt-3 text-xs text-gray-400">
                            Not counted: {s.transfers.count} credit card payments and owner draws
                            (money moving between your own accounts).
                        </p>
                    )}
                </div>
            </details>

            {s.review && (
                <p className="border-t px-4 py-2 text-xs text-amber-700">
                    {s.review.count} transactions still need a category ({money(s.review.moneyOut)} out,{' '}
                    {money(s.review.moneyIn)} in) and are not in these totals.
                </p>
            )}
        </div>
    );
}
