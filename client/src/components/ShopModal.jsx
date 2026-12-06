import { useState } from 'react';
import { Gem, Loader2, ShoppingBag, Snowflake, X } from 'lucide-react';
import { api } from '../api/client';

export default function ShopModal({ rewards, onClose, onPurchased }) {
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState('');

  if (!rewards) return null;

  const atCap = rewards.freezes >= rewards.maxFreezes;
  const cantAfford = rewards.gems < rewards.freezePrice;
  const disabledReason = atCap
    ? `At max capacity (${rewards.maxFreezes}/${rewards.maxFreezes} freezes)`
    : cantAfford
    ? `Need ${rewards.freezePrice - rewards.gems} more gems`
    : '';

  const handleBuy = async () => {
    setBuying(true);
    setError('');
    try {
      const res = await api.buyStreakFreeze();
      onPurchased(res.rewards);
    } catch (err) {
      setError(err.message);
    } finally {
      setBuying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-[#111a2e] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-semibold text-white">Gem Shop</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-200">
              <Gem className="h-3.5 w-3.5 text-cyan-400" />
              {rewards.gems} Gems
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-5 p-5">
          {/* Streak Freeze Item */}
          <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-400">
                  <Snowflake className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">Streak Freeze</h3>
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                      Held: {rewards.freezes}/{rewards.maxFreezes}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Protects your streak if you miss a day (0 solved). Auto-applied if enabled or used manually within 2 days.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-cyan-300">
                <Gem className="h-4 w-4 text-cyan-400" />
                {rewards.freezePrice} Gems
              </span>

              <div className="flex items-center gap-2">
                {disabledReason && (
                  <span className="text-[11px] text-amber-300/90">{disabledReason}</span>
                )}
                <button
                  type="button"
                  disabled={atCap || cantAfford || buying}
                  onClick={handleBuy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {buying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Buy Freeze
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Recent Reward Ledger */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Activity
            </h4>
            {rewards.recentEvents?.length ? (
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {rewards.recentEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs"
                  >
                    <span className="text-slate-300">{ev.reason}</span>
                    <span
                      className={`font-semibold ${
                        ev.type === 'gem'
                          ? ev.amount >= 0
                            ? 'text-cyan-300'
                            : 'text-rose-300'
                          : 'text-amber-300'
                      }`}
                    >
                      {ev.amount >= 0 ? `+${ev.amount}` : ev.amount}{' '}
                      {ev.type === 'gem' ? 'Gems' : 'XP'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Complete daily problems and sets to earn XP and Gems!
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
