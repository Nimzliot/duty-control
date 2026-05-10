import { useEffect, useState } from "react";
import { AppLayout } from "../components/AppLayout";
import { ChartCard } from "../components/ChartCard";
import { MetricCard } from "../components/MetricCard";
import { StatusPill } from "../components/StatusPill";
import { fetchSystemSnapshot } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

function formatTimestamp(value) {
  return value ? new Date(value).toLocaleString() : "--";
}

function getReadingAgeSeconds(value) {
  if (!value) {
    return null;
  }

  return Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
}

function getStatusTone(status) {
  return status === "Stable" ? "success" : "warning";
}

export function DashboardPage() {
  const { signOut } = useAuth();
  const [snapshot, setSnapshot] = useState({
    latest: null,
    readings: [],
    chartData: [],
    analytics: null,
    device: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSnapshot() {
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

    loadSnapshot();
    const intervalId = window.setInterval(loadSnapshot, 2000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [signOut]);

  const latest = snapshot.latest;
  const chartData = snapshot.chartData || [];
  const hardware = snapshot.device?.hardware;
  const readingAgeSeconds = getReadingAgeSeconds(latest?.created_at);
  const readingIsStale = Boolean(hardware?.connected && readingAgeSeconds !== null && readingAgeSeconds > 8);

  return (
    <AppLayout
      title="Dashboard"
      subtitle="Real-time feedback from the ESP32 closed-loop controller. The backend chooses the duty cycle with the selected control mode and the device applies it to PWM output."
    >
      {error ? (
        <div className="rounded-3xl border border-zinc-300 bg-zinc-100 px-5 py-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          {error}
        </div>
      ) : null}

      {readingIsStale ? (
        <div className="rounded-3xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          Hardware heartbeat is live, but the last stored reading is stale. Check the ESP32 Serial Monitor for
          `Sensor Saturated`, `HTTP Error`, or bad divider wiring before trusting the dashboard value.
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <MetricCard
          label="Real-Time Voltage"
          value={latest ? `${latest.voltage.toFixed(3)} V` : "--"}
          hint="Measured output voltage from GPIO34 feedback."
        />
        <MetricCard
          label="Duty Cycle"
          value={latest ? `${latest.duty_cycle.toFixed(2)} %` : "--"}
          hint="Predicted by the backend linear regression model."
        />
        <MetricCard
          label="PWM Value"
          value={latest ? latest.pwm_value : "--"}
          hint={`Mapped PWM count based on ${snapshot.device?.pwmResolutionBits ?? 8}-bit resolution.`}
        />
        <MetricCard
          label="Controller Mode"
          value={snapshot.device?.controllerMode?.replaceAll?.("_", " ") || "--"}
          hint="The backend controller currently driving the boost converter."
        />
        <MetricCard
          label="System Stability"
          value={latest ? `${latest.stability_score.toFixed(1)} %` : "--"}
          hint="Computed from voltage error versus the target output."
        />
        <MetricCard
          label="Last Update"
          value={formatTimestamp(latest?.created_at)}
          hint="Auto-refreshed every 2 seconds."
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.9fr)]">
        <ChartCard
          title="Live control chart"
          subtitle="Voltage and duty-cycle behavior over the latest samples."
          data={chartData.slice(-18)}
          lines={[
            { label: "Voltage", color: "#18181b", accessor: (item) => item.voltage },
            { label: "Duty Cycle", color: "#71717a", accessor: (item) => item.dutyCycle },
          ]}
        />

        <section className="panel p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Control state</h2>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                Latest backend decision and device health.
              </p>
            </div>
            <StatusPill tone={getStatusTone(latest?.status)}>{latest?.status || "Idle"}</StatusPill>
          </div>

          <dl className="mt-6 grid gap-4">
            {[
              ["Target voltage", latest ? `${latest.target_voltage.toFixed(2)} V` : "--"],
              ["System mode", snapshot.device?.controllerMode?.replaceAll?.("_", " ") || "Waiting"],
              ["Status", latest?.status || "--"],
              ["Sample count", snapshot.readings?.length || 0],
            ].map(([label, value]) => (
              <div key={label} className="panel-muted flex items-center justify-between p-4">
                <dt className="text-sm text-zinc-500 dark:text-zinc-400">{label}</dt>
                <dd className="text-sm font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 rounded-3xl bg-zinc-950 p-5 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950">
            <p className="metric-label text-zinc-300 dark:text-zinc-600">Closed-loop flow</p>
            <ol className="mt-3 grid gap-2 text-sm leading-6">
              <li>1. ESP32 reads output voltage from GPIO34.</li>
              <li>2. Voltage sample is posted to the backend every 2 seconds.</li>
              <li>3. The backend controller selects the next duty cycle.</li>
              <li>4. ESP32 updates PWM on GPIO25 and repeats.</li>
            </ol>
          </div>
        </section>
      </div>

      <section className="panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Recent samples</h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              The latest readings captured by the control loop.
            </p>
          </div>
          <StatusPill tone={loading ? "neutral" : "success"}>
            {loading ? "Syncing" : "Live"}
          </StatusPill>
        </div>

        <div className="mt-5 grid gap-3">
          {(snapshot.readings || []).slice(0, 5).map((reading) => (
            <article
              key={reading.id}
              className="panel-muted flex flex-wrap items-center justify-between gap-4 p-4"
            >
              <div>
                <p className="font-semibold">{reading.voltage.toFixed(3)} V</p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {formatTimestamp(reading.created_at)}
                </p>
              </div>
              <div className="grid gap-1 text-right text-sm text-zinc-500 dark:text-zinc-400">
                <span>{reading.duty_cycle.toFixed(2)} % duty cycle</span>
                <span>PWM {reading.pwm_value}</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </AppLayout>
  );
}
