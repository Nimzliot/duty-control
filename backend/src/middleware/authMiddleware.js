import { supabaseAdmin } from "../config/supabase.js";

function extractBearerToken(header = "") {
  if (!header.startsWith("Bearer ")) {
    return null;
  }

  return header.slice("Bearer ".length).trim();
}

function normalizeIp(ip = "") {
  if (!ip) {
    return "";
  }

  if (ip.startsWith("::ffff:")) {
    return ip.slice("::ffff:".length);
  }

  return ip;
}

function isPrivateIpv4(ip) {
  if (!ip) {
    return false;
  }

  if (ip === "127.0.0.1") {
    return true;
  }

  if (ip.startsWith("10.")) {
    return true;
  }

  if (ip.startsWith("192.168.")) {
    return true;
  }

  const secondOctet = Number(ip.split(".")[1]);
  return ip.startsWith("172.") && secondOctet >= 16 && secondOctet <= 31;
}

function isTrustedDeviceRequest(req) {
  const requestIp = normalizeIp(req.ip || req.socket?.remoteAddress || "");
  return requestIp === "::1" || isPrivateIpv4(requestIp);
}

async function resolveDeviceOwner(req) {
  const requestedUserId = req.body?.user_id;
  let query = supabaseAdmin.from("user_profiles").select("id").limit(2);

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

  if (!requestedUserId && data.length > 1) {
    const error = new Error(
      "Multiple app users exist. For this mini project, keep one user account or send a user_id when pairing a device.",
    );
    error.statusCode = 409;
    throw error;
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

    if (!isTrustedDeviceRequest(req)) {
      return res.status(403).json({
        error:
          "Device requests without a user token are only allowed from the local network.",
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
