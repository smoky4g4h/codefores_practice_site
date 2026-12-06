import { Keyboard, X } from 'lucide-react';

const SHORTCUTS = [
  { keys: 's', desc: 'Sync Codeforces submissions now' },
  { keys: 'g then d', desc: 'Go to Dashboard' },
  { keys: 'g then s', desc: 'Go to Sheet View' },
  { keys: 'g then r', desc: 'Go to Revisit Queue' },
  { keys: 'g then w', desc: 'Go to Weekly Summary' },
  { keys: '?', desc: 'Show / hide this shortcuts help' },
];

export default function ShortcutsModal({ onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111a2e] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs"
            >
              <span className="text-slate-300">{s.desc}</span>
              <kbd className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
