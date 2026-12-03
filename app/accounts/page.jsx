'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Trash2, Building2 } from 'lucide-react';
import PlaidLinkButton from '@/components/bookkeeper/PlaidLinkButton';

// "Dec 3, 6:03 PM" for a timestamp; "Dec 2" for a YYYY-MM-DD date, which is
// read as a local date (as UTC it would show the day before in Texas).
const when = (ts) =>
    ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
const day = (d) =>
    new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
// Banks often end account names with the last 4 digits ("... - 1464",
// "Signature・1506"); drop them there, they are shown on their own.
const accountName = (a) =>
    a.mask ? a.name?.replace(new RegExp(`[\\s\\-·・]*${a.mask}$`), '') || a.name : a.name;

// What Plaid says about the connection (see lib/connectionStatus.js).
function ConnectionStatus({ acc }) {
    const [color, text] = {
        login: ['text-amber-600', "Sign-in needed: new transactions aren't syncing. Use Reconnect."],
        stale: ['text-amber-600', `No new data from the bank since ${when(acc.bank_updated_at)}. Try Reconnect.`],
        error: ['text-red-600', `Plaid: ${acc.status_message || 'connection error'}`],
        importing: ['text-gray-500', 'Plaid is still importing from the bank. Sync again in a few minutes.'],
        ok: ['text-green-600', `Bank data as of ${when(acc.bank_updated_at)}`],
    }[acc.status] || [];
    return text ? <p className={`text-xs font-medium ${color}`}>{text}</p> : null;
}

export default function AccountsPage() {
    const [accounts, setAccounts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/plaid/accounts');
            const data = await res.json();
            setAccounts(Array.isArray(data) ? data : []);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const runSync = async (body) => {
        setSyncing(true);
        try {
            const res = await fetch('/api/plaid/sync-transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const data = await res.json();
            if (!res.ok) {
                alert(`Sync failed: ${data.error}`);
                return;
            }
            const failures = (data.errors || [])
                .map((e) => `\n• ${e.institution_name || 'Bank'}: ${e.error}`)
                .join('');
            const importing = (data.importing || []).join(', ');
            alert(
                `Synced ${data.synced} transactions, matched ${data.matched} receipts.` +
                    (importing
                        ? `\n\nStill importing older history: ${importing}. Sync again in a few minutes for the rest.`
                        : '') +
                    (failures ? `\n\nCould not sync:${failures}` : '')
            );
        } finally {
            setSyncing(false);
        }
        await load(); // new sync times, counts and statuses
    };

    const syncAll = () => runSync({});
    const syncOne = (itemId) => runSync({ item_id: itemId });

    const remove = async (acc) => {
        const count = (acc.transaction_count ?? 0).toLocaleString();
        if (
            !confirm(
                `Remove ${acc.institution_name || 'this bank'}?\n\n` +
                    `This deletes its ${count} transactions, with your categories, notes and receipt links on them.\n\n` +
                    'To fix the connection or add accounts, cancel and use Reconnect instead.'
            )
        )
            return;
        const res = await fetch(`/api/plaid/accounts/${acc.id}`, { method: 'DELETE' });
        if (!res.ok) {
            const data = await res.json();
            alert(`Could not remove: ${data.error}`);
        }
        load();
    };

    return (
        <main className="min-h-screen bg-gray-50 p-6">
            <div className="mx-auto max-w-2xl space-y-5">
                {/* Header */}
                <div className="flex items-center gap-3">
                    <Link href="/bookkeeper" className="rounded-xl p-2 hover:bg-gray-200 text-gray-600">
                        <ArrowLeft size={20} />
                    </Link>
                    <h1 className="text-xl font-bold text-gray-900 flex-1">
                        Bank Accounts
                    </h1>
                    {accounts.length > 0 && (
                        <button
                            onClick={syncAll}
                            disabled={syncing}
                            className="flex items-center gap-1 rounded-xl border px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50"
                        >
                            <RefreshCw
                                size={14}
                                className={syncing ? 'animate-spin' : ''}
                            />
                            Sync All
                        </button>
                    )}
                </div>

                {/* Connect Button */}
                <PlaidLinkButton onSuccess={(id) => (id ? syncOne(id) : load())} />

                {/* Account List */}
                {loading && accounts.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-400">
                        Loading…
                    </p>
                ) : accounts.length === 0 ? (
                    <div className="rounded-2xl border-2 border-dashed border-gray-300 p-10 text-center">
                        <Building2 className="mx-auto mb-3 text-gray-300" size={40} />
                        <p className="text-sm font-medium text-gray-500">
                            No bank accounts connected yet.
                        </p>
                        <p className="mt-1 text-xs text-gray-400">
                            Click "Connect Bank Account" to get started.
                        </p>
                    </div>
                ) : (
                    <ul className="space-y-3">
                        {accounts.map((acc) => (
                            <li
                                key={acc.id}
                                className="rounded-2xl border bg-white p-4 shadow-sm"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-2xl sm:flex">
                                        🏦
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="font-semibold text-gray-800">
                                            {acc.institution_name || 'Bank'}
                                        </p>
                                        <ConnectionStatus acc={acc} />
                                        <p className="text-xs text-gray-400">
                                            Last synced {when(acc.last_synced_at) || 'never'} · Connected{' '}
                                            {new Date(acc.created_at).toLocaleDateString()}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 gap-2">
                                        <PlaidLinkButton
                                            itemId={acc.id}
                                            urgent={['login', 'stale', 'error'].includes(acc.status)}
                                            onSuccess={syncOne}
                                        />
                                        <button
                                            onClick={() => syncOne(acc.id)}
                                            disabled={syncing}
                                            className="rounded-xl border p-2 text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                                            title="Sync"
                                        >
                                            <RefreshCw
                                                size={16}
                                                className={
                                                    syncing ? 'animate-spin' : ''
                                                }
                                            />
                                        </button>
                                        <button
                                            onClick={() => remove(acc)}
                                            className="rounded-xl border border-red-100 p-2 text-red-400 hover:bg-red-50"
                                            title="Remove"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                                {acc.accounts?.length > 0 && (
                                    <ul className="mt-3 space-y-1 border-t pt-3 text-xs text-gray-500">
                                        {acc.accounts.map((a) => (
                                            <li key={a.account_id} className="flex flex-col sm:flex-row sm:justify-between sm:gap-3">
                                                <span className="flex min-w-0 font-medium text-gray-600">
                                                    <span className="truncate">{accountName(a)}</span>
                                                    {a.mask && <span className="shrink-0">&nbsp;··{a.mask}</span>}
                                                </span>
                                                <span className="shrink-0">
                                                    {a.transactions.toLocaleString()} transactions
                                                    {a.newest_date ? ` · latest ${day(a.newest_date)}` : ''}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </main>
    );
}
