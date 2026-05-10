import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { fetchSystemSnapshot } from "../lib/api";

const navigationItems = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/analytics", label: "Analytics" },
  { to: "/device-control", label: "Device Control" },
  { to: "/history", label: "History" },
  { to: "/settings", label: "Settings" },
];

function navClassName({ isActive }) {
  return [
    "rounded-2xl px-4 py-3 text-sm font-medium transition-colors duration-200",
    isActive
      ? "bg-zinc-950 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950"
      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900",
  ].join(" ");
}

export function AppLayout({ title, subtitle, children }) {
  const { user, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [hardware, setHardware] = useState({
    connected: false,
    label: "Checking...",
    deviceName: "ESP32 Boost Converter",
    lastHeartbeatAt: null,
    ageSeconds: null,
  });
  const [simulationMode, setSimulationMode] = useState(false);

  const initials = useMemo(() => {
    const source = user?.email || "AI";
    return source.slice(0, 2).toUpperCase();
  }, [user?.email]);

  useEffect(() => {
    let active = true;

    async function loadHardwareStatus() {
      try {
        const payload = await fetchSystemSnapshot();
        const nextHardware = payload?.device?.hardware;
        setSimulationMode(Boolean(payload?.device?.simulationMode));

        if (active && nextHardware) {
          setHardware(nextHardware);
        }
      } catch {
        if (active) {
          setHardware((currentHardware) => ({
            ...currentHardware,
            connected: false,
            label: "Disconnected",
          }));
        }
      }
    }

    loadHardwareStatus();
    const intervalId = window.setInterval(loadHardwareStatus, 5000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  async function handleSignOut() {
    await signOut();
    navigate("/auth", { replace: true });
  }

  async function handleRefreshHardware() {
    try {
      const payload = await fetchSystemSnapshot();
      const nextHardware = payload?.device?.hardware;
      setSimulationMode(Boolean(payload?.device?.simulationMode));

      if (nextHardware) {
        setHardware(nextHardware);
      }
    } catch {
      setHardware((currentHardware) => ({
        ...currentHardware,
        connected: false,
        label: "Disconnected",
      }));
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 transition-colors duration-300 dark:bg-zinc-950 dark:text-zinc-50">
      <div className="mx-auto grid min-h-screen max-w-[1800px] gap-6 px-4 py-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-6">
        <aside className="panel flex h-full flex-col p-5 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
          <Link to="/dashboard" className="flex items-center gap-3 border-b border-zinc-200 pb-5 dark:border-zinc-800">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-sm font-semibold text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950">
              BC
            </div>
            <div>
              <p className="text-lg font-semibold tracking-tight">Boost Control</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">AI duty cycle console</p>
            </div>
          </Link>

          <nav className="mt-6 grid gap-2" aria-label="Primary">
            {navigationItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={navClassName}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="panel-muted mt-6 space-y-3 p-4">
            <p className="metric-label">Theme</p>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex w-full items-center justify-between rounded-2xl border border-zinc-200 px-4 py-3 text-left text-sm font-medium hover:bg-white dark:border-zinc-800 dark:hover:bg-zinc-900"
            >
              <span>{theme === "dark" ? "Dark mode" : "Light mode"}</span>
              <span className="text-zinc-500 dark:text-zinc-400">
                {theme === "dark" ? "Switch to light" : "Switch to dark"}
              </span>
            </button>
          </div>

          <div className="mt-auto rounded-3xl bg-zinc-950 p-5 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-sm font-semibold dark:bg-zinc-900/10">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user?.email || "Signed in"}</p>
                <p className="text-xs uppercase tracking-[0.2em] opacity-70">Supabase login</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-4 w-full rounded-2xl border border-white/20 px-4 py-3 text-sm font-medium hover:bg-white/10 dark:border-zinc-900/20 dark:hover:bg-zinc-900/10"
            >
              Sign out
            </button>
          </div>
        </aside>

        <div className="flex min-h-full flex-col gap-6">
          <header className="panel p-6 lg:sticky lg:top-4 lg:z-10">
            <p className="metric-label">Adaptive PWM Control</p>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
                <p className="mt-2 max-w-3xl text-sm text-zinc-500 dark:text-zinc-400">
                  {subtitle}
                </p>
                {simulationMode ? (
                  <p className="mt-3 text-xs font-medium uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
                    Simulation Active
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={handleRefreshHardware}
                className={[
                  "inline-flex min-w-[240px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition",
                  hardware.connected
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                    : "border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800",
                ].join(" ")}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={[
                      "h-3 w-3 rounded-full",
                      hardware.connected ? "bg-emerald-500" : "bg-zinc-400",
                    ].join(" ")}
                  />
                  <span className="grid">
                    <span className="font-semibold">
                      Hardware {hardware.connected ? "Connected" : hardware.label}
                    </span>
                    <span className="text-xs text-current/70">
                      {hardware.lastHeartbeatAt
                        ? `${hardware.deviceName} · ${hardware.ageSeconds ?? 0}s ago`
                        : "Waiting for ESP32 heartbeat"}
                    </span>
                  </span>
                </span>
                <span className="text-xs uppercase tracking-[0.2em] text-current/70">Refresh</span>
              </button>
            </div>
          </header>

          <main className="grid gap-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
