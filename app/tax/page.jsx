'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, Receipt } from 'lucide-react';
import { RANGE_PRESETS, presetRange } from '@/lib/dates';
import { TAX_LINES, taxLine, taxSummary } from '@/lib/tax';

const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

function Chevron({ open }) {
    return (
        <ChevronRight
            size={14}
            className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}
        />
    );
}

function TransactionItem({ t, line, onSetTaxLine }) {
    const moneyIn = t.amount < 0;
    return (
        <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-xs">
            <span className="w-20 shrink-0 tabular-nums text-gray-400">{t.date}</span>
            <span className="min-w-0 flex-1 truncate text-gray-700" title={t.merchant_name}>
                {t.merchant_name || '—'}
            </span>
            {t.receipts?.image_url && (
                <a
                    href={t.receipts.image_url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open receipt"
                    className="text-blue-600 hover:text-blue-800"
                >
                    <Receipt size={14} />
                </a>
            )}
            <span className={`tabular-nums ${moneyIn ? 'text-green-700' : 'text-gray-800'}`}>
                {moneyIn ? '+' : '−'}{money(Math.abs(t.amount))}
            </span>
            <select
                value={line}
                onChange={(e) => onSetTaxLine(t, e.target.value)}
                title="Tax category for this transaction"
                className="rounded-lg border bg-white px-2 py-1 text-xs"
            >
                {!TAX_LINES.includes(line) && <option value={line} disabled>{line}</option>}
                {TAX_LINES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
        </li>
    );
}

function CategoryGroup({ line, group, overrides, onMove, onSetTaxLine }) {
    const [open, setOpen] = useState(false);
    const movable = group.category !== 'Other/Review' && group.category !== 'Uncategorized';
    // Here because of the category's own line, or because each transaction
    // was put here (its own tax category, or a platform payout counted as income).
    const categoryLine = taxLine(group.category, 1, overrides) === line;
    const perTransaction = group.transactions.some((t) => t.tax_category);

    return (
        <div className="rounded-xl bg-gray-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
                <button
                    onClick={() => setOpen(!open)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                >
                    <Chevron open={open} />
                    <span className="truncate text-gray-700">{group.category}</span>
                    <span className="text-xs text-gray-400">({group.count})</span>
                    <span className="ml-auto tabular-nums text-gray-700">{money(group.total)}</span>
                </button>
                {movable && categoryLine && (
                    <select
                        value={line}
                        onChange={(e) => onMove(group.category, e.target.value)}
                        title="Tax line for every transaction in this category"
                        className="rounded-lg border bg-white px-2 py-1 text-xs text-gray-600"
                    >
                        {TAX_LINES.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                )}
                {movable && !categoryLine && (
                    <span className="text-xs text-gray-400">
                        {perTransaction ? 'set per transaction' : 'payouts count as income'}
                    </span>
                )}
            </div>
            {open && (
                <ul className="mt-1 divide-y divide-gray-200 pl-5">
                    {group.transactions.map((t) => (
                        <TransactionItem key={t.id} t={t} line={line} onSetTaxLine={onSetTaxLine} />
                    ))}
                </ul>
            )}
        </div>
    );
}

function LineRow({ line, amount, ...rest }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="px-4 py-2">
            <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left text-sm">
                <Chevron open={open} />
                <span className="flex-1 text-gray-800">
                    {line.line} <span className="text-xs text-gray-400">({line.count})</span>
                </span>
                <span className="font-medium tabular-nums">{amount ?? money(line.total)}</span>
            </button>
            {open && (
                <div className="mt-2 space-y-1.5 pl-5">
                    {line.categories.map((group) => (
                        <CategoryGroup key={group.category} line={line.line} group={group} {...rest} />
                    ))}
                </div>
            )}
        </div>
    );
}

function Section({ title, children, className = '' }) {
    return (
        <div className={`rounded-2xl border bg-white py-2 shadow-sm ${className}`}>
            <p className="px-4 pt-1 text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</p>
            {children}
        </div>
    );
}

export default function TaxPage() {
    const [range, setRange] = useState(() => presetRange('this-year'));
    // { key, transactions, overrides } or { key, error } for the range in `key`.
    const [result, setResult] = useState(null);
    const [saveError, setSaveError] = useState('');

    const valid = range.start && range.end && range.start <= range.end;
    const key = valid ? `${range.start}_${range.end}` : null;
    const loading = valid && result?.key !== key;

    useEffect(() => {
        if (!key) return;
        let cancelled = false;
        (async () => {
            const [start, end] = key.split('_');
            const params = new URLSearchParams({ start, end, mode: 'business' });
            try {
                const [txRes, lineRes] = await Promise.all([
                    fetch(`/api/bookkeeper/transactions?${params}`),
                    fetch('/api/bookkeeper/tax-lines'),
                ]);
                const [transactions, overrides] = await Promise.all([txRes.json(), lineRes.json()]);
                if (!txRes.ok) throw new Error(transactions.error || 'Could not load transactions.');
                if (!lineRes.ok) throw new Error(overrides.error || 'Could not load tax lines.');
                if (!cancelled) setResult({ key, transactions, overrides });
            } catch (err) {
                if (!cancelled) setResult({ key, error: err.message });
            }
        })();
        return () => { cancelled = true; };
    }, [key]);

    const setTaxLine = async (t, line) => {
        const setLine = (value) => setResult((r) => ({
            ...r,
            transactions: r.transactions.map((x) => x.id === t.id ? { ...x, tax_category: value } : x),
        }));
        setLine(line);
        setSaveError('');
        const res = await fetch(`/api/bookkeeper/transactions/${t.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tax_category: line }),
        });
        if (!res.ok) {
            setLine(t.tax_category);
            setSaveError(`Could not change "${t.merchant_name}" — try again.`);
        }
    };

    const moveCategory = async (category, line) => {
        const before = result.overrides[category];
        const setLine = (value) => setResult((r) => ({ ...r, overrides: { ...r.overrides, [category]: value } }));
        setLine(line);
        setSaveError('');
        const res = await fetch('/api/bookkeeper/tax-lines', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category, tax_line: line }),
        });
        if (!res.ok) {
            setLine(before);
            setSaveError(`Could not move ${category} — try again.`);
        }
    };

    const ready = valid && !loading && !result?.error;
    const s = ready ? taxSummary(result.transactions, result.overrides) : null;
    const edit = { overrides: result?.overrides || {}, onMove: moveCategory, onSetTaxLine: setTaxLine };

    return (
        <main className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-3xl space-y-5 p-6">
                <div className="flex items-center gap-3">
                    <Link href="/bookkeeper" className="rounded-xl p-2 text-gray-600 hover:bg-gray-200">
                        <ArrowLeft size={20} />
                    </Link>
                    <div>
                        <h1 className="text-xl font-bold text-gray-900">Tax Summary</h1>
                        <p className="text-sm text-gray-500">Business transactions by Schedule C line</p>
                    </div>
                </div>

                <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap gap-2">
                        {RANGE_PRESETS.map(([preset, label]) => {
                            const r = presetRange(preset);
                            const active = r.start === range.start && r.end === range.end;
                            return (
                                <button
                                    key={preset}
                                    onClick={() => setRange(r)}
                                    className={`rounded-xl border px-3 py-1.5 text-sm ${
                                        active ? 'border-black bg-black text-white' : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-500">
                        <input
                            type="date"
                            value={range.start}
                            onChange={(e) => setRange({ ...range, start: e.target.value })}
                            className="rounded-xl border bg-white px-3 py-2 text-sm text-gray-800"
                        />
                        to
                        <input
                            type="date"
                            value={range.end}
                            onChange={(e) => setRange({ ...range, end: e.target.value })}
                            className="rounded-xl border bg-white px-3 py-2 text-sm text-gray-800"
                        />
                    </div>
                </div>

                {saveError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{saveError}</p>}
                {result?.error && result.key === key && (
                    <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{result.error}</p>
                )}
                {!valid && <p className="text-sm text-gray-500">Pick a start date on or before the end date.</p>}
                {loading && <p className="p-8 text-center text-sm text-gray-400">Loading…</p>}

                {s && (
                    <>
                        <div className="grid grid-cols-3 divide-x rounded-2xl border bg-white shadow-sm">
                            {[
                                ['Total income', s.totalIncome, 'text-green-700'],
                                ['Total expenses', s.totalExpenses, 'text-red-600'],
                                ['Net', s.net, s.net >= 0 ? 'text-green-700' : 'text-red-600'],
                            ].map(([label, value, color]) => (
                                <div key={label} className="px-3 py-3 sm:px-4">
                                    <p className="text-xs text-gray-500">{label}</p>
                                    <p className={`text-sm font-bold tabular-nums sm:text-xl ${color}`}>{money(value)}</p>
                                </div>
                            ))}
                        </div>

                        {s.review && (
                            <Section title="Needs review — not in the totals" className="border-amber-300">
                                <p className="px-4 pt-1 text-xs text-amber-700">
                                    Pick a tax category for each and it moves into the totals.
                                </p>
                                <LineRow
                                    line={s.review}
                                    amount={`${money(s.review.moneyOut)} out · ${money(s.review.moneyIn)} in`}
                                    {...edit}
                                />
                            </Section>
                        )}

                        <Section title="Income">
                            {s.income.map((line) => <LineRow key={line.line} line={line} {...edit} />)}
                        </Section>

                        <Section title="Expenses">
                            {s.expenses.map((line) => <LineRow key={line.line} line={line} {...edit} />)}
                        </Section>

                        {s.transfers && (
                            <Section title="Not counted — money between your own accounts">
                                <LineRow line={s.transfers} {...edit} />
                            </Section>
                        )}

                        <p className="text-xs text-gray-400">
                            A category’s dropdown moves all of its transactions to another tax line;
                            a transaction’s dropdown moves just that one. Meals are shown in full;
                            usually only half is deductible.
                        </p>
                    </>
                )}
            </div>
        </main>
    );
}
