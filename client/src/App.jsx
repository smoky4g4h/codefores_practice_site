import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { api } from './api/client';
import { getLastHandle, rememberLastHandle } from './utils/cookies.js';
import DashboardView from './components/DashboardView';
import OnboardingView from './components/OnboardingView';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [activeData, setActiveData] = useState(null);
  const [savedUsers, setSavedUsers] = useState([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const bootStarted = useRef(false);

  const applyCurrent = (res) => {
    setActiveData(res.active || null);
    setSavedUsers(res.savedUsers || []);
    if (res.active?.handle) rememberLastHandle(res.active.handle);
  };

  const loadCurrentUser = async () => {
    const res = await api.getCurrentUser();
    applyCurrent(res);
    return res;
  };

  // Boot: load the active user. If the active record is gone (server restart,
  // new instance) but we remember a saved handle, silently switch back to it —
  // the user's progress still lives in the DB. Never wipe: a failed restore
  // falls through to onboarding, where the saved account remains one click away.
  useEffect(() => {
    if (bootStarted.current) return; // StrictMode double-invoke guard
    bootStarted.current = true;

    (async () => {
      try {
        const res = await api.getCurrentUser();
        applyCurrent(res);
        if (res.active) return;

        const lastHandle = getLastHandle();
        const match = lastHandle
          ? (res.savedUsers || []).find(
              (u) => u.handle.toLowerCase() === lastHandle.toLowerCase()
            )
          : null;

        if (!match) {
          setShowOnboarding(true);
          return;
        }

        setRestoring(true);
        const restored = await api.onboardUser(match.handle, {});
        applyCurrent(restored);
        setShowOnboarding(false);
      } catch (err) {
        setError(err.message);
      } finally {
        setRestoring(false);
        setLoading(false);
      }
    })();
  }, []);

  const handleRefreshProfile = async () => {
    const res = await api.refreshProfile();
    setActiveData(res.active);
    if (res.active?.handle) rememberLastHandle(res.active.handle);
  };

  if (loading || restoring) {
    return (
      <div className="flex min-h-screen items-center justify-center text-ink-2">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          {restoring ? 'Restoring your account…' : 'Loading CF Daily...'}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-rose-200">Unable to connect to CF Daily server</p>
          <p className="mt-1 text-xs text-rose-300/80">{error}</p>
          <button
            type="button"
            onClick={() => {
              setError('');
              setLoading(true);
              loadCurrentUser()
                .then((res) => {
                  if (!res.active) setShowOnboarding(true);
                })
                .catch((err) => setError(err.message))
                .finally(() => setLoading(false));
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (showOnboarding || !activeData) {
    return (
      <OnboardingView
        savedUsers={savedUsers}
        onCancel={activeData ? () => setShowOnboarding(false) : null}
        onComplete={(res) => {
          applyCurrent(res);
          setShowOnboarding(false);
        }}
      />
    );
  }

  return (
    <DashboardView
      activeData={activeData}
      onRefreshProfile={handleRefreshProfile}
      onUpdateActive={(updated) =>
        setActiveData((prev) => ({
          ...prev,
          ...updated,
        }))
      }
      onSwitchHandle={() => setShowOnboarding(true)}
    />
  );
}
