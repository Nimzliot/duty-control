import { supabase } from "./supabaseClient";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function getAccessToken() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("No active session found.");
  }

  return session.access_token;
}

export async function fetchReadings() {
  const accessToken = await getAccessToken();

  const response = await fetch(`${apiBaseUrl}/api/data`, {
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${accessToken}`,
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

export async function updateControllerMode(controllerMode) {
  const accessToken = await getAccessToken();
  const response = await fetch(`${apiBaseUrl}/api/data/controller`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ controller_mode: controllerMode }),
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new ApiError(payload.error || "Failed to update controller mode.", response.status);
  }

  return payload;
}
