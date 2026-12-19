import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Users,
  UserPlus,
  Edit,
  Trash2,
  Eye,
  Search,
  Shield,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  normalizeRole,
  RBAC_ROLES,
  RBAC_ROLE_LABELS,
  type PublicUser,
  type RbacRole,
} from "@shared/schema";

interface UserFormState {
  email: string;
  firstName: string;
  lastName: string;
  role: RbacRole;
  organization: string;
  password: string;
  mustChangePassword: boolean;
  isActive: boolean;
}

const emptyForm: UserFormState = {
  email: "",
  firstName: "",
  lastName: "",
  role: "direct_client",
  organization: "",
  password: "",
  mustChangePassword: true,
  isActive: true,
};

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyForm);

  const { data: usersList = [], isLoading } = useQuery<PublicUser[]>({
    queryKey: ["/api/users"],
  });

  const createMutation = useMutation({
    mutationFn: async (payload: UserFormState) => {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to create user" }));
        throw new Error(err.message || "Failed to create user");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setCreateOpen(false);
      setForm(emptyForm);
      toast({
        title: "User Created",
        description: "The new user account is ready.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create user",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<UserFormState> }) => {
      const body: Record<string, any> = {
        email: payload.email,
        firstName: payload.firstName,
        lastName: payload.lastName,
        role: payload.role,
        organization: payload.organization,
        mustChangePassword: payload.mustChangePassword,
        isActive: payload.isActive,
      };
      if (payload.password && payload.password.trim()) {
        body.password = payload.password;
      }
      const res = await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to update user" }));
        throw new Error(err.message || "Failed to update user");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setEditingUser(null);
      setForm(emptyForm);
      toast({
        title: "User Updated",
        description: "User details and RBAC role saved.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update user",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/users/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to delete user" }));
        throw new Error(err.message || "Failed to delete user");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({
        title: "User Deleted",
        description: "The user account has been removed.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not delete user",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const impersonateUserMutation = useMutation({
    mutationFn: async (target: PublicUser) => {
      const res = await fetch("/api/auth/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ userId: target.id }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to impersonate user" }));
        throw new Error(err.message || "Failed to impersonate user");
      }
      return res.json();
    },
    onSuccess: (data, target) => {
      queryClient.setQueryData(["/api/auth/user"], data);
      queryClient.invalidateQueries();
      toast({
        title: "Impersonating User",
        description: `Now viewing MARS as ${target.firstName} ${target.lastName} (${RBAC_ROLE_LABELS[normalizeRole(target.role)]}).`,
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

  const openEdit = (u: PublicUser) => {
    setEditingUser(u);
    setForm({
      email: u.email || "",
      firstName: u.firstName || "",
      lastName: u.lastName || "",
      role: normalizeRole(u.role),
      organization: u.organization || "",
      password: "",
      mustChangePassword: !!u.mustChangePassword,
      isActive: u.isActive !== false,
    });
  };

  const filteredUsers = usersList.filter((u) => {
    const role = normalizeRole(u.role);
    if (roleFilter !== "all" && role !== roleFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (u.email || "").toLowerCase().includes(q) ||
      (u.firstName || "").toLowerCase().includes(q) ||
      (u.lastName || "").toLowerCase().includes(q) ||
      (u.organization || "").toLowerCase().includes(q)
    );
  });

  const getRoleBadgeClass = (role: RbacRole) => {
    switch (role) {
      case "admin":
        return "bg-red-100 text-red-800 border-red-200";
      case "partner":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "direct_client":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "partner_client":
        return "bg-indigo-100 text-indigo-800 border-indigo-200";
      case "end_user":
        return "bg-slate-100 text-slate-800 border-slate-200";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold text-gray-900">User Management</h2>
          <p className="text-gray-600">
            Manage accounts, RBAC roles, password resets, and impersonate any user view
          </p>
        </div>
        <Button
          onClick={() => {
            setForm(emptyForm);
            setCreateOpen(true);
          }}
        >
          <UserPlus className="w-4 h-4 mr-2" />
          Add User
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{usersList.length}</div>
            <p className="text-xs text-muted-foreground">Across all 5 RBAC roles</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Accounts</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {usersList.filter((u) => u.isActive !== false).length}
            </div>
            <p className="text-xs text-muted-foreground">Enabled for sign-in</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Administrators</CardTitle>
            <Shield className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {usersList.filter((u) => normalizeRole(u.role) === "admin").length}
            </div>
            <p className="text-xs text-muted-foreground">Full platform access</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="Search by name, email, or organization..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-full sm:w-52">
              <SelectValue placeholder="Filter by role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All RBAC Roles</SelectItem>
              {RBAC_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {RBAC_ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-gray-500">Loading users...</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>RBAC Role</TableHead>
                  <TableHead>Organization</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => {
                  const role = normalizeRole(u.role);
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {u.firstName} {u.lastName}
                          {isSelf && (
                            <span className="ml-2 text-xs text-purple-600 font-normal">(You)</span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500">{u.email}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={getRoleBadgeClass(role)}>
                          {RBAC_ROLE_LABELS[role]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-gray-600">
                        {u.organization || "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {u.isActive !== false ? (
                            <span className="inline-flex items-center text-xs text-green-700 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-xs text-red-700 font-medium">
                              <XCircle className="h-3.5 w-3.5 mr-1" />
                              Disabled
                            </span>
                          )}
                          {u.mustChangePassword && (
                            <span className="text-xs text-amber-700">Password reset required</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {!isSelf && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => impersonateUserMutation.mutate(u)}
                              disabled={impersonateUserMutation.isPending}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Impersonate
                            </Button>
                          )}
                          <Button variant="outline" size="sm" onClick={() => openEdit(u)}>
                            <Edit className="h-3.5 w-3.5 mr-1" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isSelf || deleteMutation.isPending}
                            className="text-red-600 hover:text-red-700"
                            onClick={() => {
                              if (window.confirm(`Delete user ${u.email}?`)) {
                                deleteMutation.mutate(u.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New User</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate(form);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="create-firstName">First Name</Label>
                <Input
                  id="create-firstName"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="create-lastName">Last Name</Label>
                <Input
                  id="create-lastName"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="create-email">Email</Label>
              <Input
                id="create-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="create-org">Organization</Label>
              <Input
                id="create-org"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                placeholder="e.g. Athena Group"
              />
            </div>
            <div>
              <Label>RBAC Role</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm({ ...form, role: v as RbacRole })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RBAC_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {RBAC_ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="create-password">Temporary Password (min 8 characters)</Label>
              <Input
                id="create-password"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                minLength={8}
                required
              />
            </div>
            <label className="flex items-center space-x-2 text-sm">
              <input
                type="checkbox"
                checked={form.mustChangePassword}
                onChange={(e) => setForm({ ...form, mustChangePassword: e.target.checked })}
              />
              <span>Require password change on first sign-in</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create User"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingUser) return;
              updateMutation.mutate({ id: editingUser.id, payload: form });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-firstName">First Name</Label>
                <Input
                  id="edit-firstName"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="edit-lastName">Last Name</Label>
                <Input
                  id="edit-lastName"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="edit-email">Email</Label>
              <Input
                id="edit-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="edit-org">Organization</Label>
              <Input
                id="edit-org"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
              />
            </div>
            <div>
              <Label>RBAC Role</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm({ ...form, role: v as RbacRole })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RBAC_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {RBAC_ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-password">Reset Password (leave blank to keep current)</Label>
              <Input
                id="edit-password"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 8 characters"
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center space-x-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                <span>Account active</span>
              </label>
              <label className="flex items-center space-x-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.mustChangePassword}
                  onChange={(e) => setForm({ ...form, mustChangePassword: e.target.checked })}
                />
                <span>Require password change on next sign-in</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
