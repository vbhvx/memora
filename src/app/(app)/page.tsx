'use client';

import { useAuth } from '@/context/AuthContext';
import { Dashboard } from '@/components/dashboard/Dashboard';

// The (app) layout already enforces login and onboarding on the server.
export default function HomePage() {
  const { user, isLoading } = useAuth();
  if (isLoading || !user) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-400">
        Loading Memora...
      </div>
    );
  }
  return <Dashboard />;
}
