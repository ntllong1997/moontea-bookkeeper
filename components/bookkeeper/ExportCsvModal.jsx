'use client';
import { useState } from 'react';
import { X, Download, Loader } from 'lucide-react';
import { presetRange } from '@/lib/dates';

const PRESETS = [
    ['this-month', 'This month'],
    ['last-month', 'Last month'],
    ['this-quarter', 'This quarter'],
    ['last-quarter', 'Last quarter'],
    ['this-year', 'This year'],
    ['last-year', 'Last year'],
];

export default function ExportCsvModal({ initialStart, initialEnd, onExport, onClose }) {
    const [start, setStart] = useState(initialStart);
    const [end, setEnd] = useState(initialEnd);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');

    const isActive = (preset) => {
        const range = presetRange(preset);
        return range.start === start && range.end === end;
    };

    const pick = (preset) => {
        const range = presetRange(preset);
        setStart(range.start);
        setEnd(range.end);
    };

    const handleExport = async () => {
        setWorking(true);
        setError('');
        try {
            await onExport(start, end);
            onClose();
        } catch (err) {
            setError(err.message);
            setWorking(false);
        }
    };

    const invalid = !start || !end || start > end;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={onClose}
        >
            <div
                className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-gray-900">Export CSV</h2>
                    <button onClick={onClose} className="rounded-xl p-2 hover:bg-gray-100">
                        <X size={20} />
                    </button>
                </div>

                <div className="mb-4 grid grid-cols-3 gap-2">
                    {PRESETS.map(([preset, label]) => (
                        <button
                            key={preset}
                            onClick={() => pick(preset)}
                            className={`rounded-xl border px-2 py-2 text-sm ${
                                isActive(preset)
                                    ? 'border-black bg-black text-white'
                                    : 'text-gray-600 hover:bg-gray-100'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                <div className="mb-4 flex gap-3">
                    <div className="flex-1">
                        <label className="text-xs font-medium text-gray-500">From</label>
                        <input
                            type="date"
                            value={start}
                            onChange={(e) => setStart(e.target.value)}
                            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-blue-400"
                        />
                    </div>
                    <div className="flex-1">
                        <label className="text-xs font-medium text-gray-500">To</label>
                        <input
                            type="date"
                            value={end}
                            onChange={(e) => setEnd(e.target.value)}
                            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-blue-400"
                        />
                    </div>
                </div>

                <p className="mb-4 text-xs text-gray-400">
                    Uses the search, category, status and personal filters set on the page.
                </p>

                {error && <p className="mb-3 text-xs text-red-500">{error}</p>}

                <button
                    onClick={handleExport}
                    disabled={invalid || working}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-black py-3 text-sm font-semibold text-white hover:opacity-80 disabled:opacity-50"
                >
                    {working
                        ? <><Loader size={16} className="animate-spin" /> Exporting…</>
                        : <><Download size={16} /> Download CSV</>}
                </button>
            </div>
        </div>
    );
}
