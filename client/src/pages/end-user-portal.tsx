import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import UserProfileDropdown from "@/components/user-profile-dropdown";
import {
  Shield,
  BarChart3,
  FileText,
  CheckSquare,
  AlertTriangle,
  Lock,
} from "lucide-react";
import type { Finding } from "@shared/schema";

export default function EndUserPortal() {
  const { isAuthenticated, isLoading } = useAuth();
  const [activeView, setActiveView] = useState("dashboard");

  const { data: reports = [] } = useQuery<any[]>({
    queryKey: ["/api/reports"],
    enabled: isAuthenticated,
  });

  const { data: findings = [] } = useQuery<Finding[]>({
    queryKey: ["/api/findings"],
    enabled: isAuthenticated,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const navigationItems = [
    { id: "dashboard", label: "Overview", icon: BarChart3 },
    { id: "reports", label: "Assigned Reports", icon: FileText },
    { id: "remediation", label: "Remediation Tasks", icon: CheckSquare },
  ];

  const openFindings = findings.filter((f) => f.status !== "fixed");

  return (
    <div className="flex flex-1 min-h-0 bg-slate-50">
      <div className="w-64 bg-black text-white flex flex-col">
        <div className="p-6 border-b border-purple-800">
          <div className="flex items-center space-x-2">
            <Shield className="h-8 w-8 text-primary" />
            <span className="text-xl font-bold">ARES</span>
          </div>
          <div className="text-sm text-purple-300 mt-1">End User Portal</div>
        </div>

        <nav className="flex-1 mt-6 px-4 space-y-2">
          {navigationItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`sidebar-nav-item w-full ${
                  activeView === item.id ? "active" : ""
                }`}
              >
                <Icon className="w-5 h-5 mr-3" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-purple-900/60 text-xs text-slate-400 flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-purple-400 shrink-0" />
          <span>Read-only End User RBAC</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-gray-900">End User Portal</h1>
                <Badge variant="outline" className="bg-slate-100 text-slate-700">
                  End User (Read-Only)
                </Badge>
              </div>
              <p className="text-gray-600">
                Review assigned security findings and remediation guidance for your systems
              </p>
            </div>
            <UserProfileDropdown />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {activeView === "dashboard" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Shared Reports</CardTitle>
                    <FileText className="h-4 w-4 text-purple-600" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{reports.length}</div>
                    <p className="text-xs text-muted-foreground">View-only access</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Open Remediation Tasks</CardTitle>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{openFindings.length}</div>
                    <p className="text-xs text-muted-foreground">Action items to review</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Access Level</CardTitle>
                    <Lock className="h-4 w-4 text-slate-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">Read-Only</div>
                    <p className="text-xs text-muted-foreground">No administrative write access</p>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {activeView === "reports" && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold text-gray-900">Assigned Reports</h2>
              {reports.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-gray-500">
                    No reports have been shared with your account yet.
                  </CardContent>
                </Card>
              ) : (
                reports.map((report: any) => (
                  <Card key={report.id}>
                    <CardContent className="p-6 flex items-center justify-between">
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900">{report.title}</h3>
                        <p className="text-sm text-gray-600">
                          {report.assessmentType} • Status: {report.status}
                        </p>
                      </div>
                      <Badge variant="outline">View Only</Badge>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}

          {activeView === "remediation" && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold text-gray-900">Remediation Tasks</h2>
              {findings.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-gray-500">
                    No findings assigned.
                  </CardContent>
                </Card>
              ) : (
                findings.map((finding) => (
                  <Card key={finding.id}>
                    <CardContent className="p-6 space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-gray-900">{finding.title}</h3>
                        <div className="flex gap-2">
                          <Badge variant="destructive" className="uppercase text-xs">
                            {finding.severity}
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            {finding.status}
                          </Badge>
                        </div>
                      </div>
                      {finding.description && (
                        <p className="text-sm text-gray-600">{finding.description}</p>
                      )}
                      {finding.recommendation && (
                        <div className="text-sm bg-slate-50 border rounded p-3 text-gray-700">
                          <span className="font-medium">Recommendation: </span>
                          {finding.recommendation}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
