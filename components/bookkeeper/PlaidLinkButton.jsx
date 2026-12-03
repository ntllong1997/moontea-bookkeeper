'use client';
import { useState, useCallback, useEffect } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import { Plus, Loader, KeyRound } from 'lucide-react';

// Without itemId: connects a new bank. With itemId (a plaid_items id): Link's
// update mode, where the user signs in to that bank again and can choose which
// of its accounts to sync. `urgent` highlights it when the bank needs a sign-in.
// onSuccess gets the plaid_items id of the bank connected or reconnected.
export default function PlaidLinkButton({ itemId, urgent = false, onSuccess }) {
    const [token, setToken] = useState(null);
    const [loading, setLoading] = useState(false);

    const { open, ready } = usePlaidLink({
        token,
        onSuccess: async (publicToken, metadata) => {
            setToken(null);
            // Update mode keeps the existing access token: nothing to exchange.
            if (itemId) {
                onSuccess?.(itemId);
                return;
            }
            setLoading(true);
            try {
                const res = await fetch('/api/plaid/exchange-token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        public_token: publicToken,
                        institution_id: metadata.institution?.institution_id,
                        institution_name: metadata.institution?.name,
                    }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    alert(`Could not save the bank connection: ${data.error || res.statusText}`);
                    return;
                }
                onSuccess?.(data.id);
            } finally {
                setLoading(false);
            }
        },
        onExit: () => setToken(null),
    });

    // Open Link as soon as it has loaded the new token, so one click is enough.
    useEffect(() => {
        if (token && ready) open();
    }, [token, ready, open]);

    const start = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/plaid/create-link-token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(itemId ? { item_id: itemId } : {}),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.link_token) {
                alert(`Could not open Plaid: ${data.error || res.statusText}`);
                return;
            }
            setToken(data.link_token);
        } finally {
            setLoading(false);
        }
    }, [itemId]);

    const busy = loading || Boolean(token);

    if (itemId) {
        return (
            <button
                onClick={start}
                disabled={busy}
                className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium disabled:opacity-50 ${
                    urgent
                        ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                        : 'text-gray-500 hover:bg-gray-50'
                }`}
                title="Sign in again, or choose which accounts to sync"
            >
                {busy ? <Loader size={14} className="animate-spin" /> : <KeyRound size={14} />}
                <span className="hidden sm:inline">Reconnect</span>
            </button>
        );
    }

    return (
        <button
            onClick={start}
            disabled={busy}
            className="flex items-center gap-2 rounded-2xl bg-black px-5 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-80 disabled:opacity-50"
        >
            {busy ? (
                <Loader size={16} className="animate-spin" />
            ) : (
                <Plus size={16} />
            )}
            Connect Bank Account
        </button>
    );
}
