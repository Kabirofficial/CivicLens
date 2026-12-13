import { Outlet, NavLink, Link, useNavigate } from "react-router-dom";
import {
  FileText,
  Users,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import { useState } from "react";
import { useToast } from "../../components/ui/toast-context";

export default function AdminLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();
  const role = localStorage.getItem("role");
  const department = localStorage.getItem("department");

  const userDept =
    department || (role === "super_admin" ? "Central Command" : "Admin");

  const handleLogout = () => {
    localStorage.clear();
    toast.info("Signed out successfully.");
    navigate("/admin");
  };

  const navItems = [
    { name: "Reports", path: "/dashboard/reports", icon: FileText },
    ...(role === "super_admin"
      ? [{ name: "Team", path: "/dashboard/users", icon: Users }]
      : []),
  ];

  return (
    <div className="flex h-screen bg-[#F3F6FA] text-slate-900 overflow-hidden">
      <aside
        className={`fixed inset-y-0 left-0 bg-linear-to-b from-[#006DB7] to-[#094A7A] text-white w-64 transform ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        } transition-transform duration-200 md:relative md:translate-x-0 z-50 shadow-xl flex flex-col`}
      >
        <div className="p-5 border-b border-white/15 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="bg-white p-1.5 rounded-xl shadow-sm">
              <img
                src="/logo.png"
                alt="CivicLens"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight leading-tight">
                CivicLens
              </h1>
              <p className="text-blue-200 text-[11px] font-medium uppercase tracking-wider">
                Admin Portal
              </p>
            </div>
          </Link>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-blue-100 hover:text-white"
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setIsSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all text-sm font-semibold ${
                  isActive
                    ? "bg-white text-[#006DB7] shadow-md"
                    : "text-blue-100 hover:bg-white/10 hover:text-white"
                }`
              }
            >
              <item.icon size={18} />
              {item.name}
            </NavLink>
          ))}

          <Link
            to="/"
            className="flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium text-blue-100 hover:bg-white/10 hover:text-white transition-colors"
          >
            <span>Public Portal</span>
            <ArrowUpRight size={15} className="opacity-75" />
          </Link>
        </nav>

        <div className="p-4 border-t border-white/15 bg-black/10 space-y-3">
          <div className="flex items-center gap-3 px-1">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck size={18} className="text-blue-100" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{userDept}</p>
              <p className="text-[11px] text-emerald-300 font-medium">
                {role === "super_admin" ? "Super Admin" : "Department Admin"}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 text-white rounded-xl py-2 transition-colors text-xs font-semibold cursor-pointer"
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </aside>

      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 md:hidden backdrop-blur-xs"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-slate-200 h-16 flex items-center px-4 md:px-8 justify-between md:justify-end shrink-0">
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="md:hidden text-slate-600 hover:text-[#006DB7]"
            aria-label="Open navigation"
          >
            <Menu size={22} />
          </button>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-bold text-slate-900 leading-tight">
                {userDept}
              </p>
              <p className="text-[11px] text-slate-500 uppercase tracking-wider font-medium">
                {role === "super_admin" ? "Administrator" : "Dept. Head"}
              </p>
            </div>
            <div className="w-9 h-9 bg-blue-50 rounded-full flex items-center justify-center border border-blue-100 text-[#006DB7]">
              <ShieldCheck size={18} />
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
