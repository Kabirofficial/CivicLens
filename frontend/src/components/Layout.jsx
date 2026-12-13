import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck, LogOut, LayoutDashboard } from "lucide-react";

export default function Layout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem("token");
  const isAdminRoute =
    location.pathname.startsWith("/admin") ||
    location.pathname.startsWith("/dashboard");

  const handleLogout = () => {
    localStorage.clear();
    navigate("/admin");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6FA] text-slate-900">
      <header className="sticky top-0 z-40 bg-[#006DB7] text-white border-b border-white/15 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-bold text-xl tracking-tight hover:opacity-90 transition-opacity"
          >
            <div className="bg-white p-1 rounded-lg shadow-xs">
              <img
                src="/logo.png"
                alt="CivicLens"
                className="w-6 h-6 object-contain"
              />
            </div>
            <span>CivicLens</span>
          </Link>

          <nav className="flex items-center gap-2">
            {isAdminRoute ? (
              <>
                <Link
                  to="/"
                  className="px-3.5 py-1.5 text-sm font-medium text-blue-50 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  Citizen Portal
                </Link>
                {token && (
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                )}
              </>
            ) : (
              <Link
                to={token ? "/dashboard" : "/admin"}
                className="flex items-center gap-2 px-3.5 py-1.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg transition-colors"
              >
                {token ? (
                  <>
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Dashboard</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Admin</span>
                  </>
                )}
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#094A7A] text-blue-100 py-5 px-4 sm:px-8 border-t border-white/10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          <span>
            &copy; {new Date().getFullYear()} CivicLens Municipal Reporting Portal
          </span>
          <span className="text-blue-200/80">
            YOLOv8 Computer Vision · PostGIS 100 m Duplicate Screening
          </span>
        </div>
      </footer>
    </div>
  );
}
