import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import type { UserRole } from "../contexts/AuthContext";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F3F8F3] flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1E462D] border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const normalizedRole = user.role?.trim().toLowerCase() as
    | UserRole
    | undefined;
  const normalizedAllowed = allowedRoles?.map(
    (r) => r.trim().toLowerCase() as UserRole,
  );

  if (
    normalizedAllowed &&
    (!normalizedRole || !normalizedAllowed.includes(normalizedRole))
  ) {
    if (normalizedRole === "sales") {
      return <Navigate to="/admin/orders" replace />;
    }
    if (normalizedRole === "farm_staff") {
      return <Navigate to="/admin/farm/batches" replace />;
    }
    if (normalizedRole === "admin") {
      return <Navigate to="/admin/dashboard" replace />;
    }
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
