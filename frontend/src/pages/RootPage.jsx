import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export function RootPage() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="panel px-6 py-4 text-sm font-medium text-zinc-500 dark:text-zinc-400">
          Loading application...
        </div>
      </div>
    );
  }

  return <Navigate to={session ? "/dashboard" : "/auth"} replace />;
}
