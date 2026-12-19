import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Shield, 
  BarChart3, 
  FileText, 
  Users, 
  Bug, 
  User, 
  Handshake,
  LogOut
} from "lucide-react";

interface PartnerSidebarProps {
  activeView: string;
  setActiveView: (view: string) => void;
}

export default function PartnerSidebar({ activeView, setActiveView }: PartnerSidebarProps) {
  const { user } = useAuth();

  const handleLogout = () => {
    window.location.href = "/api/logout";
  };

  const navigationItems = [
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    { id: "assessments", label: "Assessments", icon: FileText },
    { id: "clients", label: "Client Management", icon: Users },
    { id: "findings", label: "Security Findings", icon: Bug },
  ];

  const portals = [
    { id: "partner", label: "Partner Portal", icon: Handshake },
    { id: "admin", label: "Admin Portal", icon: Shield },
    { id: "client", label: "Client Portal", icon: User },
  ];

  return (
    <div className="w-64 bg-black text-white flex flex-col">
      {/* Logo */}
      <div className="p-6 border-b border-purple-800">
        <div className="flex items-center space-x-2">
          <Shield className="h-8 w-8 text-primary" />
          <span className="text-xl font-bold">MARS</span>
        </div>
        <div className="text-sm text-purple-300 mt-1">Partner Portal</div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 mt-6">
        <div className="px-4 space-y-2">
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
        </div>

      </nav>
    </div>
  );
}