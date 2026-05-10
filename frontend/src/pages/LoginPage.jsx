import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export function LoginPage() {
  const location = useLocation();
  const { session } = useAuth();

  if (session) {
    return <Navigate to={location.state?.from?.pathname || "/dashboard"} replace />;
  }

  return <Navigate to="/auth" replace state={location.state} />;
}
