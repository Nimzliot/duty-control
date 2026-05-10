import { useEffect, useState } from "react";
import { AppLayout } from "../components/AppLayout";
import { ChartCard } from "../components/ChartCard";
import { MetricCard } from "../components/MetricCard";
import { fetchSystemSnapshot } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

export function AnalyticsPage() {
  const { signOut } = useAuth();
  const [snapshot, setSnapshot] = useState({
    readings: [],
    chartData: [],
    analytics: null,
    comparison: null,
  });
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const payload = await fetchSystemSnapshot();

        if (active) {
          setSnapshot(payload);
          setError("");
        }
      } catch (requestError) {
        if (!active) {
          return;
        }

        if (requestError.status === 401) {
          await signOut();
          return;
        }

        setError(requestError.message);
      }
    }

    loadData();
    const intervalId = window.setInterval(loadData, 4000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [signOut]);

  const analytics = snapshot.analytics || {};
  const comparison = snapshot.comparison || {};
  const linearRegression = comparison.linearRegression;
  const pid = comparison.pid;

  return (
    <AppLayout
      title="Analytics"
      subtitle="Longer-view monitoring for voltage regulation, system stability, and real comparison between the PID controller and backend linear-regression controller."
    >
      {error ? (
        <div className="rounded-3xl border border-zinc-300 bg-zinc-100 px-5 py-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          {error}
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Average Voltage"
          value={`${analytics.averageVoltage?.toFixed?.(3) ?? "0.000"} V`}
          hint="Mean voltage across the latest stored readings."
        />
        <MetricCard
          label="Average Duty"
          value={`${analytics.averageDutyCycle?.toFixed?.(2) ?? "0.00"} %`}
          hint="Mean duty cycle applied by the controller."
        />
        <MetricCard
          label="Average PWM"
          value={analytics.averagePwmValue ?? "--"}
          hint="Average raw PWM register value."
        />
        <MetricCard
          label="Stability Rate"
          value={`${analytics.stabilityRate?.toFixed?.(1) ?? "0.0"} %`}
          hint="Share of stored samples marked Stable."
        />
        <MetricCard
          label="Voltage Window"
          value={`${analytics.minVoltage?.toFixed?.(2) ?? "0.00"} - ${analytics.maxVoltage?.toFixed?.(2) ?? "0.00"} V`}
          hint="Observed min and max output voltages."
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Comparison Status"
          value={comparison.comparisonReady ? "Ready" : "Collect More Data"}
          hint="Run both controller modes to unlock a real PID vs linear-regression comparison."
        />
        <MetricCard
          label="Linear Avg Error"
          value={`${linearRegression?.averageVoltageError?.toFixed?.(3) ?? "--"} V`}
          hint="Mean absolute voltage error from real linear-regression runs."
        />
        <MetricCard
          label="PID Avg Error"
          value={`${pid?.averageVoltageError?.toFixed?.(3) ?? "--"} V`}
          hint="Mean absolute voltage error from real PID runs."
        />
        <MetricCard
          label="Preferred Controller"
          value={comparison.preferredController?.replaceAll("_", " ") || "--"}
          hint="Lower voltage error wins when both controller datasets exist."
        />
      </section>

      <div className="grid gap-6 2xl:grid-cols-2">
        <ChartCard
          title="Voltage and stability"
          subtitle="Voltage regulation quality and stability score across recent readings."
          data={snapshot.chartData || []}
          lines={[
            { label: "Voltage", color: "#18181b", accessor: (item) => item.voltage },
            { label: "Stability", color: "#52525b", accessor: (item) => item.stabilityScore },
          ]}
        />

        <ChartCard
          title="Duty cycle and PWM value"
          subtitle="Duty-cycle output and PWM count chosen by the adaptive loop."
          data={snapshot.chartData || []}
          lines={[
            { label: "Duty Cycle", color: "#18181b", accessor: (item) => item.dutyCycle },
            { label: "PWM", color: "#a1a1aa", accessor: (item) => item.pwmValue },
          ]}
        />
      </div>

      <div className="grid gap-6 2xl:grid-cols-2">
        <ChartCard
          title="Controller comparison: voltage error"
          subtitle="Real stored results from PID runs versus linear-regression runs."
          data={comparison.chartData || []}
          lines={[
            {
              label: "Linear Regression Error",
              color: "#18181b",
              accessor: (item) => item.linearVoltageError,
            },
            {
              label: "PID Error",
              color: "#a16207",
              accessor: (item) => item.pidVoltageError,
            },
          ]}
        />

        <ChartCard
          title="Controller comparison: duty cycle"
          subtitle="Duty-cycle behavior recorded from both controller modes."
          data={comparison.chartData || []}
          lines={[
            {
              label: "Linear Regression Duty",
              color: "#52525b",
              accessor: (item) => item.linearDutyCycle,
            },
            {
              label: "PID Duty",
              color: "#ca8a04",
              accessor: (item) => item.pidDutyCycle,
            },
          ]}
        />
      </div>
    </AppLayout>
  );
}
