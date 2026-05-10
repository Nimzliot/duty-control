import { useEffect, useState } from "react";
import { AppLayout } from "../components/AppLayout";
import { StatusPill } from "../components/StatusPill";
import { fetchSystemSnapshot } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

function formatTimestamp(value) {
  return value ? new Date(value).toLocaleString() : "--";
}

export function HistoryPage() {
  const { signOut } = useAuth();
  const [snapshot, setSnapshot] = useState({ readings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const payload = await fetchSystemSnapshot();

        if (!active) {
          return;
        }

        setSnapshot(payload);
        setError("");
      } catch (requestError) {
        if (!active) {
          return;
        }

        if (requestError.status === 401) {
          await signOut();
          return;
        }

        setError(requestError.message);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, [signOut]);

  return (
    <AppLayout
      title="History"
      subtitle="Detailed history of the stored voltage samples and AI-generated duty-cycle actions."
    >
      <section className="panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Stored readings</h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Reviewing the latest 50 readings from Supabase.
            </p>
          </div>
          <StatusPill tone={loading ? "neutral" : "success"}>
            {loading ? "Loading" : `${snapshot.readings?.length || 0} Rows`}
          </StatusPill>
        </div>

        {error ? (
          <div className="mt-5 rounded-3xl border border-zinc-300 bg-zinc-100 px-5 py-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            {error}
          </div>
        ) : null}

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Voltage</th>
                <th className="px-4 py-3 font-medium">Duty Cycle</th>
                <th className="px-4 py-3 font-medium">PWM</th>
                <th className="px-4 py-3 font-medium">AI Status</th>
                <th className="px-4 py-3 font-medium">System Status</th>
                <th className="px-4 py-3 font-medium">Stability</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot.readings || []).map((reading) => (
                <tr key={reading.id} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="px-4 py-3">{formatTimestamp(reading.created_at)}</td>
                  <td className="px-4 py-3">{reading.voltage.toFixed(3)} V</td>
                  <td className="px-4 py-3">{reading.duty_cycle.toFixed(2)} %</td>
                  <td className="px-4 py-3">{reading.pwm_value}</td>
                  <td className="px-4 py-3">{reading.ai_status}</td>
                  <td className="px-4 py-3">{reading.status}</td>
                  <td className="px-4 py-3">{reading.stability_score.toFixed(1)} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppLayout>
  );
}
