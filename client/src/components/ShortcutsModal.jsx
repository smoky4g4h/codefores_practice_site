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
      <div className="w-full max-w-md rounded-2xl border border-line-2 bg-panel p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-ink">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="rounded-lg p-1 text-ink-3 hover:bg-panel-hover hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs"
            >
              <span className="text-ink-2">{s.desc}</span>
              <kbd className="rounded border border-line-2 bg-panel-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
