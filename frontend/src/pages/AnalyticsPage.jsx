import { useEffect, useState } from "react";
import { AppLayout } from "../components/AppLayout";
import { ChartCard } from "../components/ChartCard";
import { MetricCard } from "../components/MetricCard";
import { fetchSystemSnapshot } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

export function AnalyticsPage() {
  const { signOut } = useAuth();
  const [snapshot, setSnapshot] = useState({ readings: [], chartData: [], analytics: null });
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

  return (
    <AppLayout
      title="Analytics"
      subtitle="Longer-view monitoring for how the AI controller is shaping duty-cycle behavior, voltage regulation, and system stability."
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
    </AppLayout>
  );
}
