import { useState } from 'react';
import { X } from 'lucide-react';

export default function TagPicker({ label, availableTags, selectedTags, onChange, accent = 'sky' }) {
  const [query, setQuery] = useState('');

  const filtered = availableTags
    .filter((t) => !selectedTags.includes(t.tag) && t.tag.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 12);

  const badgeClass =
    accent === 'rose'
      ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
      : 'border-sky-500/40 bg-sky-500/15 text-sky-200';

  const addTag = (tag) => {
    if (!selectedTags.includes(tag)) {
      onChange([...selectedTags, tag]);
    }
    setQuery('');
  };

  const removeTag = (tag) => {
    onChange(selectedTags.filter((t) => t !== tag));
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-slate-300">{label}</label>
      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedTags.map((tag) => (
            <span
              key={tag}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${badgeClass}`}
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="opacity-75 hover:opacity-100"
                aria-label={`Remove ${tag}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search tags (e.g. dp, greedy, graphs)..."
        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
      />
      {query.trim() && filtered.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-800 bg-slate-950/80 p-2">
          {filtered.map((t) => (
            <button
              key={t.tag}
              type="button"
              onClick={() => addTag(t.tag)}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white"
            >
              + {t.tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
