import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  Lock,
  User,
  ChevronRight,
  AlertCircle,
  ScanSearch,
  Radar,
  ShieldCheck,
} from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import { API_URL } from "../lib/api";

export default function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const formData = new URLSearchParams();
      formData.append("username", username);
      formData.append("password", password);

      const res = await axios.post(`${API_URL}/token`, formData);

      localStorage.setItem("token", res.data.access_token);
      localStorage.setItem("role", res.data.role);
      localStorage.setItem("department", res.data.department || "");

      navigate("/dashboard");
    } catch {
      setError("Access denied. Verify your official ID and password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex bg-[#F3F6FA]">
      <div className="hidden lg:flex lg:w-1/2 relative bg-linear-to-br from-[#006DB7] via-[#0061A4] to-[#094A7A] flex-col justify-between p-12 text-white overflow-hidden">
        <div className="absolute inset-0 civiclens-grid-bg pointer-events-none" />

        <div className="relative z-10 max-w-lg">
          <div className="inline-flex items-center gap-2.5 bg-white/10 border border-white/20 rounded-full px-3.5 py-1.5 text-xs font-medium mb-8">
            <ShieldCheck size={14} className="text-blue-200" />
            <span>Municipal Operations Command</span>
          </div>

          <h1 className="text-4xl xl:text-5xl font-bold leading-tight tracking-tight mb-5">
            Civic Infrastructure
            <br />
            <span className="text-blue-200">Triage &amp; Dispatch</span>
          </h1>
          <p className="text-blue-100/90 text-base leading-relaxed">
            Review AI-verified citizen reports, track field resolution SLAs,
            and manage department teams from one unified portal.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-4 max-w-lg">
          <div className="bg-white/10 border border-white/15 rounded-xl p-4">
            <ScanSearch size={18} className="text-blue-200 mb-2" />
            <p className="font-semibold text-sm">YOLOv8 Pre-Screening</p>
            <p className="text-xs text-blue-100/80 mt-0.5">
              Every ticket includes model class and confidence score.
            </p>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl p-4">
            <Radar size={18} className="text-blue-200 mb-2" />
            <p className="font-semibold text-sm">PostGIS Deduplication</p>
            <p className="text-xs text-blue-100/80 mt-0.5">
              100 m radius filtering prevents duplicate crew dispatches.
            </p>
          </div>
        </div>
      </div>

      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <Card className="w-full max-w-md p-7 sm:p-9">
          <div className="mb-7">
            <div className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 mb-4">
              <img
                src="/logo.png"
                alt="CivicLens"
                className="w-7 h-7 object-contain"
              />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Welcome Back
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Sign in with your department credentials to access the console.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2.5 text-red-700 text-sm">
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Official ID
              </label>
              <div className="relative">
                <input
                  type="text"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#006DB7] focus:ring-2 focus:ring-[#006DB7]/15 transition-all"
                  placeholder="admin"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#006DB7] focus:ring-2 focus:ring-[#006DB7]/15 transition-all"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <Button
              className="w-full"
              size="lg"
              isLoading={loading}
              type="submit"
            >
              Sign In to Portal
              <ChevronRight size={17} />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
