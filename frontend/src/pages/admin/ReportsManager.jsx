import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { useToast } from "../../components/ui/toast-context";
import {
  Search,
  Filter,
  MapPin,
  Clock,
  ExternalLink,
  ChevronDown,
  LayoutList,
  RefreshCw,
} from "lucide-react";
import Card from "../../components/ui/Card";
import { API_URL } from "../../lib/api";

const STATUS_BADGE = {
  Fixed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Fixing: "bg-blue-50 text-[#006DB7] border-blue-200",
  "False Alarm": "bg-slate-100 text-slate-600 border-slate-200",
  Submitted: "bg-amber-50 text-amber-800 border-amber-200",
};

export default function ReportsManager() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterCategory, setFilterCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const { toast } = useToast();
  const navigate = useNavigate();
  const token = localStorage.getItem("token");

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/admin/reports`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setReports(res.data);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/admin");
        return;
      }
      toast.error("Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, [token, toast, navigate]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleStatusChange = async (id, newStatus) => {
    try {
      await axios.patch(
        `${API_URL}/admin/report/${id}/status`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setReports((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r))
      );
      toast.success("Report status updated.");
    } catch {
      toast.error("Failed to update status.");
    }
  };

  const filteredReports = reports.filter((report) => {
    const matchesStatus =
      filterStatus === "All" || report.status === filterStatus;
    const matchesCategory =
      filterCategory === "All" || report.category === filterCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      report.id.toLowerCase().includes(q) ||
      (report.city && report.city.toLowerCase().includes(q)) ||
      (report.department && report.department.toLowerCase().includes(q));

    return matchesStatus && matchesCategory && matchesSearch;
  });

  const categories = ["All", ...new Set(reports.map((r) => r.category))];
  const counts = {
    total: reports.length,
    submitted: reports.filter((r) => r.status === "Submitted").length,
    fixing: reports.filter((r) => r.status === "Fixing").length,
    fixed: reports.filter((r) => r.status === "Fixed").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Reports Management
          </h2>
          <p className="text-slate-500 text-sm">
            Review YOLOv8-verified citizen reports and update resolution status.
          </p>
        </div>
        <button
          onClick={fetchReports}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#006DB7] bg-white border border-slate-200 hover:bg-blue-50 px-4 py-2 rounded-xl transition-colors self-start cursor-pointer"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          Refresh Data
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-l-4 border-l-[#006DB7]">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Reports
          </span>
          <p className="text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {counts.total}
          </p>
        </Card>
        <Card className="p-4 border-l-4 border-l-amber-500">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Pending Review
          </span>
          <p className="text-2xl font-bold tabular-nums text-amber-700 mt-1">
            {counts.submitted}
          </p>
        </Card>
        <Card className="p-4 border-l-4 border-l-blue-500">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            In Progress
          </span>
          <p className="text-2xl font-bold tabular-nums text-[#006DB7] mt-1">
            {counts.fixing}
          </p>
        </Card>
        <Card className="p-4 border-l-4 border-l-emerald-500">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Resolved
          </span>
          <p className="text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            {counts.fixed}
          </p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3.5">
        <div className="relative md:col-span-2">
          <input
            type="text"
            placeholder="Search by Report ID, City, or Department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-2.5 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#006DB7]"
          />
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
        </div>

        <div className="relative">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-10 pr-8 py-2.5 rounded-xl text-sm appearance-none focus:outline-none focus:bg-white focus:border-[#006DB7]"
          >
            <option value="All">All Statuses</option>
            <option value="Submitted">Pending</option>
            <option value="Fixing">In Progress</option>
            <option value="Fixed">Resolved</option>
            <option value="False Alarm">Invalid</option>
          </select>
          <Filter className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <ChevronDown className="absolute right-3 top-3 w-4 h-4 text-slate-500 pointer-events-none" />
        </div>

        <div className="relative">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-10 pr-8 py-2.5 rounded-xl text-sm appearance-none focus:outline-none focus:bg-white focus:border-[#006DB7]"
          >
            <option value="All">All Categories</option>
            {categories
              .filter((c) => c !== "All")
              .map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace("_", " ")}
                </option>
              ))}
          </select>
          <LayoutList className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <ChevronDown className="absolute right-3 top-3 w-4 h-4 text-slate-500 pointer-events-none" />
        </div>
      </Card>

      {/* Reports Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading reports...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No reports match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">ID</th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    Category
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    YOLO Conf
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    Department
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    Location
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    Date
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-slate-600">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReports.map((report) => (
                  <tr key={report.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4 font-mono text-xs text-slate-500">
                      #{report.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="px-5 py-4 capitalize font-semibold text-slate-900">
                      {report.category?.replace("_", " ")}
                    </td>
                    <td className="px-5 py-4">
                      {report.confidence != null ? (
                        <div className="flex items-center gap-2">
                          <div className="w-12 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#006DB7] rounded-full"
                              style={{
                                width: `${Math.min(100, report.confidence * 100)}%`,
                              }}
                            />
                          </div>
                          <span className="font-mono text-xs tabular-nums text-slate-700">
                            {(report.confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs font-medium text-slate-600">
                      {report.department}
                    </td>
                    <td className="px-5 py-4">
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#006DB7] hover:underline font-medium"
                      >
                        <MapPin size={14} />
                        <span>
                          {report.city && report.city !== "Unknown"
                            ? report.city
                            : `${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)}`}
                        </span>
                        <ExternalLink size={11} />
                      </a>
                    </td>
                    <td className="px-5 py-4 text-slate-500 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Clock size={14} />
                        {new Date(report.timestamp).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="relative inline-block">
                        <select
                          value={report.status}
                          onChange={(e) =>
                            handleStatusChange(report.id, e.target.value)
                          }
                          className={`appearance-none rounded-full text-xs font-bold uppercase tracking-wide border pl-3 pr-7 py-1.5 cursor-pointer focus:outline-none ${
                            STATUS_BADGE[report.status] || STATUS_BADGE.Submitted
                          }`}
                        >
                          <option value="Submitted">Pending</option>
                          <option value="Fixing">In Progress</option>
                          <option value="Fixed">Resolved</option>
                          <option value="False Alarm">Invalid</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-70" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
