import { useEffect, useState } from "react";
import { AppLayout } from "../components/AppLayout";
import { MetricCard } from "../components/MetricCard";
import { StatusPill } from "../components/StatusPill";
import { fetchSystemSnapshot } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

export function DeviceControlPage() {
  const { signOut } = useAuth();
  const [snapshot, setSnapshot] = useState({ latest: null, device: null });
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
    const intervalId = window.setInterval(loadData, 3000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [signOut]);

  const latest = snapshot.latest;
  const pwmMaxValue = snapshot.device?.pwmMaxValue ?? 255;

  return (
    <AppLayout
      title="Device Control"
      subtitle="Operational view of how the ESP32 uses backend predictions to update PWM duty cycle and stabilize the boost converter output."
    >
      {error ? (
        <div className="rounded-3xl border border-zinc-300 bg-zinc-100 px-5 py-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          {error}
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Target Voltage"
          value={latest ? `${latest.target_voltage.toFixed(2)} V` : "--"}
          hint="Configured backend target for closed-loop control."
        />
        <MetricCard
          label="Applied PWM"
          value={latest ? `${latest.pwm_value} / ${pwmMaxValue}` : "--"}
          hint="Raw PWM register value written to GPIO25."
        />
        <MetricCard
          label="Applied Duty"
          value={latest ? `${latest.duty_cycle.toFixed(2)} %` : "--"}
          hint="Backend AI output mapped onto the PWM channel."
        />
        <MetricCard
          label="System Status"
          value={latest?.status || "--"}
          hint="Feedback-driven controller state."
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <section className="panel p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Control loop sequence</h2>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                Matches the poster workflow for adaptive duty-cycle control.
              </p>
            </div>
            <StatusPill tone={latest?.status === "Stable" ? "success" : "warning"}>
              {latest?.status || "Idle"}
            </StatusPill>
          </div>

          <div className="mt-6 grid gap-4">
            {[
              ["1. Voltage sensing", "ESP32 reads output voltage using GPIO34."],
              ["2. Backend inference", "The measured voltage is sent to the Node backend every 2 seconds."],
              ["3. Linear regression", "Backend predicts the optimal duty cycle using historical voltage and duty-cycle samples."],
              ["4. PWM update", "ESP32 applies the new PWM output on GPIO25 using ledcWrite()."],
              ["5. Closed-loop repeat", "The loop repeats continuously to maintain target voltage."],
            ].map(([title, description]) => (
              <div key={title} className="panel-muted p-4">
                <p className="font-semibold">{title}</p>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel p-6">
          <h2 className="text-xl font-semibold tracking-tight">Latest device snapshot</h2>
          <div className="mt-5 grid gap-4">
            {[
              ["Measured voltage", latest ? `${latest.voltage.toFixed(3)} V` : "--"],
              ["AI mode", latest?.ai_status || "--"],
              ["Stability score", latest ? `${latest.stability_score.toFixed(1)} %` : "--"],
              ["PWM resolution", `${snapshot.device?.pwmResolutionBits ?? 8} bits`],
            ].map(([label, value]) => (
              <div key={label} className="panel-muted flex items-center justify-between p-4">
                <span className="text-sm text-zinc-500 dark:text-zinc-400">{label}</span>
                <span className="text-sm font-semibold">{value}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
