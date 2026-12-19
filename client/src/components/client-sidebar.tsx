import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Shield, 
  BarChart3, 
  FileText, 
  MessageSquare, 
  Download,
  User, 
  Handshake,
  ShieldX,
  LogOut
} from "lucide-react";

interface ClientSidebarProps {
  activeView: string;
  setActiveView: (view: string) => void;
  portalLabel?: string;
}

export default function ClientSidebar({
  activeView,
  setActiveView,
  portalLabel = "Direct Client Portal",
}: ClientSidebarProps) {
  const { user } = useAuth();

  const handleLogout = () => {
    window.location.href = "/api/logout";
  };

  const navigationItems = [
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    { id: "reports", label: "My Reports", icon: FileText },
    { id: "downloads", label: "Downloads", icon: Download },
    { id: "messages", label: "Messages", icon: MessageSquare },
  ];

  const portals = [
    { id: "client", label: "Client Portal", icon: User },
    { id: "partner", label: "Partner Portal", icon: Handshake },
    { id: "admin", label: "Admin Portal", icon: ShieldX },
  ];

  return (
    <div className="w-64 bg-black text-white flex flex-col">
      {/* Logo */}
      <div className="p-6 border-b border-purple-800">
        <div className="flex items-center space-x-2">
          <Shield className="h-8 w-8 text-primary" />
          <span className="text-xl font-bold">ARES</span>
        </div>
        <div className="text-sm text-purple-300 mt-1">{portalLabel}</div>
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