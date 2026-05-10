import { supabase } from "./supabaseClient";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function fetchReadings() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("No active session found.");
  }

  const response = await fetch(`${apiBaseUrl}/api/data`, {
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new ApiError(payload.error || "Failed to fetch data.", response.status);
  }

  return payload;
}

export async function fetchSystemSnapshot() {
  return fetchReadings();
}
