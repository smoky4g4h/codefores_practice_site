import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from './api/client';
import DashboardView from './components/DashboardView';
import OnboardingView from './components/OnboardingView';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeData, setActiveData] = useState(null);
  const [savedUsers, setSavedUsers] = useState([]);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    api
      .getCurrentUser()
      .then((res) => {
        setActiveData(res.active || null);
        setSavedUsers(res.savedUsers || []);
        setShowOnboarding(!res.active);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleRefreshProfile = async () => {
    const res = await api.refreshProfile();
    setActiveData(res.active);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120] text-slate-300">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          Loading CF Daily...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120] p-4">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-rose-200">Unable to connect to CF Daily server</p>
          <p className="mt-1 text-xs text-rose-300/80">{error}</p>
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
          setActiveData(res.active);
          setSavedUsers(res.savedUsers || []);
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
