import { useQuery } from "@tanstack/react-query";
import { normalizeRole, type AuthUserResponse, type RbacRole } from "@shared/schema";
import { getQueryFn } from "@/lib/queryClient";

export function useAuth() {
  const { data: user, isLoading } = useQuery<AuthUserResponse | null>({
    queryKey: ["/api/auth/user"],
    queryFn: getQueryFn({ on401: "returnNull" }),
    retry: false,
  });

  const effectiveRole: RbacRole = normalizeRole(user?.role);
  const isImpersonating = !!user?.impersonation?.active;
  const realRole: RbacRole = user?.impersonation?.realUser
    ? normalizeRole(user.impersonation.realUser.role)
    : effectiveRole;
  const isRealAdmin = !!user && realRole === "admin";

  return {
    user: user ?? undefined,
    isLoading,
    isAuthenticated: !!user,
    effectiveRole,
    realRole,
    isRealAdmin,
    isImpersonating,
    impersonation: user?.impersonation ?? null,
  };
}
