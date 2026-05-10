import { AppLayout } from "../components/AppLayout";
import { useTheme } from "../contexts/ThemeContext";

export function SettingsPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <AppLayout
      title="Settings"
      subtitle="Presentation and deployment settings for the monitoring interface. Authentication remains handled by the existing Supabase login flow."
    >
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="panel p-6">
          <h2 className="text-xl font-semibold tracking-tight">Theme controls</h2>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Switch between the black-and-white light and dark interfaces.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <div className="panel-muted px-4 py-3 text-sm font-medium">
              Current mode: {theme === "dark" ? "Dark" : "Light"}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-2xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              Toggle theme
            </button>
          </div>
        </section>

        <section className="panel p-6">
          <h2 className="text-xl font-semibold tracking-tight">Project alignment</h2>
          <div className="mt-5 grid gap-4">
            {[
              "Login flow preserved and reused from the existing project.",
              "Backend now predicts optimal duty cycle using linear regression only.",
              "ESP32 control loop is structured around GPIO25 PWM and GPIO34 voltage feedback.",
              "UI is reorganized into Dashboard, Analytics, Device Control, History, and Settings.",
            ].map((item) => (
              <div key={item} className="panel-muted p-4 text-sm text-zinc-600 dark:text-zinc-300">
                {item}
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
