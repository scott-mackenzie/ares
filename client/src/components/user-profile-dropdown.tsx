import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  User,
  Settings,
  Key,
  Shield,
  LogOut,
  ChevronDown,
  AlertCircle,
} from "lucide-react";
import { RBAC_ROLE_LABELS, type RbacRole } from "@shared/schema";

export default function UserProfileDropdown() {
  const { user, effectiveRole, isImpersonating } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [profileDialog, setProfileDialog] = useState(false);
  const [settingsDialog, setSettingsDialog] = useState(false);
  const [passwordDialog, setPasswordDialog] = useState(false);
  const [permissionsDialog, setPermissionsDialog] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [organization, setOrganization] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName || "");
      setLastName(user.lastName || "");
      setOrganization(user.organization || "");
    }
  }, [user]);

  // Prompt user to change password on first login
  useEffect(() => {
    if (user?.mustChangePassword && !isImpersonating) {
      setPasswordDialog(true);
    }
  }, [user?.mustChangePassword, isImpersonating]);

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    },
    onSuccess: () => {
      queryClient.setQueryData(["/api/auth/user"], null);
      queryClient.clear();
      window.location.href = "/";
    },
  });

  const profileMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ firstName, lastName, organization }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to update profile" }));
        throw new Error(err.message || "Failed to update profile");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      setProfileDialog(false);
      toast({
        title: "Profile Updated",
        description: "Your profile changes have been saved.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Update failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to update password" }));
        throw new Error(err.message || "Failed to update password");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (data.user) {
        queryClient.setQueryData(["/api/auth/user"], data.user);
      } else {
        queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");
      setPasswordDialog(false);
      toast({
        title: "Password Changed",
        description: "Your password has been updated successfully.",
      });
    },
    onError: (err: Error) => {
      setPasswordError(err.message);
    },
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError("");
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    passwordMutation.mutate();
  };

  const getRoleBadgeVariant = (role: RbacRole) => {
    switch (role) {
      case "admin":
        return "destructive";
      case "partner":
        return "secondary";
      default:
        return "outline";
    }
  };

  const rolePermissionsSummary: Record<RbacRole, string[]> = {
    admin: [
      "Full platform and user management",
      "Impersonate any RBAC role or user",
      "Create, edit, and delete clients, reports, and findings",
      "Access Purple Team, API, and Database consoles",
    ],
    partner: [
      "Manage partner client organizations",
      "Create and update assessments and findings",
      "No user management or system administration",
    ],
    direct_client: [
      "View and download assigned security reports",
      "Direct communication with the ARES security team",
      "No administrative or client-creation access",
    ],
    partner_client: [
      "View and download partner-delivered security reports",
      "Communicate through your assigned security partner",
      "No administrative or client-creation access",
    ],
    end_user: [
      "Read-only access to assigned reports and remediation tasks",
      "No write, client, or user management permissions",
    ],
  };

  if (!user) return null;

  const roleLabel = RBAC_ROLE_LABELS[effectiveRole];

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="flex items-center gap-2 hover:bg-gray-100">
            <Avatar className="h-8 w-8">
              <AvatarImage src={user.profileImageUrl || ""} />
              <AvatarFallback>
                {user.firstName?.[0]}
                {user.lastName?.[0] || user.email?.[0]}
              </AvatarFallback>
            </Avatar>
            <div className="hidden md:flex items-center gap-2">
              <div className="text-left">
                <div className="text-sm font-medium">
                  {user.firstName} {user.lastName || user.email}
                </div>
                <Badge variant={getRoleBadgeVariant(effectiveRole)} className="text-xs">
                  {roleLabel}
                </Badge>
              </div>
              <ChevronDown className="h-4 w-4" />
            </div>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuItem onClick={() => setProfileDialog(true)}>
            <User className="mr-2 h-4 w-4" />
            <span>Profile</span>
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => setSettingsDialog(true)}>
            <Settings className="mr-2 h-4 w-4" />
            <span>Settings</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => {
              setPasswordError("");
              setPasswordDialog(true);
            }}
          >
            <Key className="mr-2 h-4 w-4" />
            <span>Change Password</span>
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => setPermissionsDialog(true)}>
            <Shield className="mr-2 h-4 w-4" />
            <span>RBAC Permissions</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => logoutMutation.mutate()}
            className="text-red-600"
          >
            <LogOut className="mr-2 h-4 w-4" />
            <span>Sign Out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Profile Dialog */}
      <Dialog open={profileDialog} onOpenChange={setProfileDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>User Profile</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              profileMutation.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="profile-firstName">First Name</Label>
                <Input
                  id="profile-firstName"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="profile-lastName">Last Name</Label>
                <Input
                  id="profile-lastName"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="profile-email">Email</Label>
              <Input id="profile-email" value={user.email || ""} disabled />
            </div>

            <div>
              <Label htmlFor="profile-org">Organization</Label>
              <Input
                id="profile-org"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
              />
            </div>

            <div>
              <Label>Current RBAC Role</Label>
              <div className="mt-1">
                <Badge variant={getRoleBadgeVariant(effectiveRole)}>{roleLabel}</Badge>
              </div>
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setProfileDialog(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={profileMutation.isPending}>
                {profileMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Settings Dialog */}
      <Dialog open={settingsDialog} onOpenChange={setSettingsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Email Notifications</Label>
              <div className="space-y-2 mt-2">
                <label className="flex items-center space-x-2">
                  <input type="checkbox" defaultChecked />
                  <span className="text-sm">New report notifications</span>
                </label>
                <label className="flex items-center space-x-2">
                  <input type="checkbox" defaultChecked />
                  <span className="text-sm">Security alerts</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setSettingsDialog(false)}>
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* RBAC Permissions Dialog */}
      <Dialog open={permissionsDialog} onOpenChange={setPermissionsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>RBAC Permissions — {roleLabel}</DialogTitle>
            <DialogDescription>
              Active role-based access controls for your current view.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-sm text-gray-700 list-disc pl-5">
            {rolePermissionsSummary[effectiveRole].map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setPermissionsDialog(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Change Password Dialog */}
      <Dialog open={passwordDialog} onOpenChange={setPasswordDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change Password</DialogTitle>
            {user.mustChangePassword && !isImpersonating && (
              <DialogDescription className="text-amber-700 font-medium">
                First-time sign-in detected. Please change your temporary password now.
              </DialogDescription>
            )}
          </DialogHeader>
          <form className="space-y-4" onSubmit={handlePasswordSubmit}>
            {passwordError && (
              <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <div>
              <Label htmlFor="currentPassword">Current Password</Label>
              <Input
                id="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="newPassword">New Password (min 8 characters)</Label>
              <Input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <div>
              <Label htmlFor="confirmPassword">Confirm New Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPasswordDialog(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={passwordMutation.isPending}>
                {passwordMutation.isPending ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
