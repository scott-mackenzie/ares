import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Eye, RotateCcw, Shield } from "lucide-react";
import { RBAC_ROLES, RBAC_ROLE_LABELS, type RbacRole } from "@shared/schema";

export default function ImpersonationBanner() {
  const { isRealAdmin, isImpersonating, effectiveRole, impersonation, user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const impersonateMutation = useMutation({
    mutationFn: async (role: RbacRole) => {
      const res = await fetch("/api/auth/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to switch view" }));
        throw new Error(err.message || "Failed to switch view");
      }
      return res.json();
    },
    onSuccess: (data, role) => {
      queryClient.setQueryData(["/api/auth/user"], data);
      queryClient.invalidateQueries();
      toast({
        title: role === "admin" ? "Returned to Admin View" : `Impersonating ${RBAC_ROLE_LABELS[role]}`,
        description:
          role === "admin"
            ? "You are back in your full administrator view."
            : `Viewing ARES with ${RBAC_ROLE_LABELS[role]} RBAC permissions.`,
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Impersonation failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/impersonate/stop", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to exit impersonation");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/auth/user"], data);
      queryClient.invalidateQueries();
      toast({
        title: "Exited Impersonation",
        description: "Returned to your Administrator account.",
      });
    },
  });

  if (!isRealAdmin) return null;

  return (
    <div
      className={`w-full px-4 py-2 border-b flex flex-wrap items-center justify-between gap-3 text-sm ${
        isImpersonating
          ? "bg-amber-950 text-amber-100 border-amber-700"
          : "bg-slate-900 text-slate-100 border-purple-800/60"
      }`}
    >
      <div className="flex items-center gap-2 flex-wrap">
        {isImpersonating ? (
          <Eye className="h-4 w-4 text-amber-400 shrink-0" />
        ) : (
          <Shield className="h-4 w-4 text-purple-400 shrink-0" />
        )}
        <span className="font-medium">
          {isImpersonating ? "Impersonation Active:" : "RBAC View Switcher:"}
        </span>
        <Badge
          variant="outline"
          className={
            isImpersonating
              ? "border-amber-400 text-amber-200 bg-amber-900/50"
              : "border-purple-400 text-purple-200 bg-purple-900/40"
          }
        >
          {RBAC_ROLE_LABELS[effectiveRole]}
        </Badge>
        {isImpersonating && impersonation?.mode === "user" && user?.email && (
          <span className="text-amber-200/90 text-xs">
            Acting as {user.firstName} {user.lastName} ({user.email})
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-300 hidden sm:inline">Preview RBAC View:</span>
        <Select
          value={effectiveRole}
          onValueChange={(value) => impersonateMutation.mutate(value as RbacRole)}
          disabled={impersonateMutation.isPending}
        >
          <SelectTrigger className="h-8 w-44 bg-black/40 border-white/20 text-white text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-slate-900 border-purple-500/40 text-white">
            {RBAC_ROLES.map((role) => (
              <SelectItem key={role} value={role} className="text-white focus:bg-purple-700">
                {RBAC_ROLE_LABELS[role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isImpersonating && (
          <Button
            size="sm"
            variant="secondary"
            className="h-8 text-xs bg-amber-500 hover:bg-amber-400 text-black font-medium"
            onClick={() => stopMutation.mutate()}
            disabled={stopMutation.isPending}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Exit Impersonation
          </Button>
        )}
      </div>
    </div>
  );
}
