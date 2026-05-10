import { env } from "../config/env.js";
import { supabaseAdmin } from "../config/supabase.js";

function extractBearerToken(header = "") {
  if (!header.startsWith("Bearer ")) {
    return null;
  }

  return header.slice("Bearer ".length).trim();
}

async function resolveDeviceOwner(req) {
  const requestedUserId = req.body?.user_id;
  let query = supabaseAdmin.from("user_profiles").select("id").limit(1);

  if (requestedUserId) {
    query = query.eq("id", requestedUserId);
  } else {
    query = query.order("created_at", { ascending: true });
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  const resolvedUser = data?.[0];

  if (!resolvedUser) {
    return null;
  }

  return resolvedUser.id;
}

export async function verifySupabaseToken(req, res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization);

    if (!token) {
      return res.status(401).json({ error: "Missing Supabase access token." });
    }

    const { data, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({ error: "Invalid or expired token." });
    }

    req.auth = {
      mode: "user",
      token,
      user: data.user,
    };

    next();
  } catch (error) {
    next(error);
  }
}

export async function verifySupabaseTokenOrDevice(req, res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization);

    if (token) {
      const { data, error } = await supabaseAdmin.auth.getUser(token);

      if (error || !data.user) {
        return res.status(401).json({ error: "Invalid or expired token." });
      }

      req.auth = {
        mode: "user",
        token,
        user: data.user,
      };

      return next();
    }

    const deviceApiKey = req.headers["x-device-api-key"];

    if (!deviceApiKey || deviceApiKey !== env.deviceApiKey) {
      return res.status(401).json({
        error: "Provide a Supabase token or a valid device API key.",
      });
    }

    const deviceOwnerId = await resolveDeviceOwner(req);

    if (!deviceOwnerId) {
      return res.status(400).json({
        error:
          "No app user profile is available for this device yet. Create a Supabase user first.",
      });
    }

    req.auth = {
      mode: "device",
      token: null,
      user: {
        id: deviceOwnerId,
      },
    };

    next();
  } catch (error) {
    next(error);
  }
}
