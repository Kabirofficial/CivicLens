/* eslint-disable react-hooks/exhaustive-deps */
import { useState, useEffect, useRef } from "react";
import axios from "axios";
import {
  Camera,
  MapPin,
  Upload,
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  ShieldCheck,
  RotateCw,
  ArrowRight,
  ExternalLink,
  SlidersHorizontal,
  X,
  ScanSearch,
  Radar,
  Clock,
} from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import { API_URL } from "../lib/api";

const STATUS_BADGE = {
  Fixed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Fixing: "bg-blue-50 text-[#006DB7] border-blue-200",
  "False Alarm": "bg-slate-100 text-slate-600 border-slate-200",
  Submitted: "bg-amber-50 text-amber-800 border-amber-200",
};

function formatFileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CitizenHome() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [jobStatus, setJobStatus] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [location, setLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState("Acquiring GPS...");
  const [editingCoords, setEditingCoords] = useState(false);
  const [manualLat, setManualLat] = useState("19.0760");
  const [manualLon, setManualLon] = useState("72.8777");

  const [nearbyReports, setNearbyReports] = useState([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [radius, setRadius] = useState(1000);

  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    getLocation();
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const fetchNearbyReports = async (lat, lon, searchRadius = radius) => {
    setNearbyLoading(true);
    try {
      const res = await axios.get(`${API_URL}/public/nearby`, {
        params: { lat, lon, radius: searchRadius },
      });
      setNearbyReports(res.data);
    } catch {
      console.error("Could not fetch nearby reports");
    } finally {
      setNearbyLoading(false);
    }
  };

  const getLocation = () => {
    setLocationStatus("Acquiring GPS...");
    if (!navigator.geolocation) {
      setLocationStatus("Manual Location Mode");
      setEditingCoords(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setLocation({ latitude, longitude, source: "gps" });
        setManualLat(latitude.toFixed(6));
        setManualLon(longitude.toFixed(6));
        setLocationStatus("GPS Locked");
        setEditingCoords(false);
        fetchNearbyReports(latitude, longitude);
      },
      () => {
        setLocationStatus("Set Location Manually");
        setEditingCoords(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const applyManualCoordinates = (e) => {
    e.preventDefault();
    const lat = parseFloat(manualLat);
    const lon = parseFloat(manualLon);
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      setError("Enter valid latitude (-90 to 90) and longitude (-180 to 180).");
      return;
    }
    setError(null);
    setLocation({ latitude: lat, longitude: lon, source: "manual" });
    setLocationStatus("Location Set");
    setEditingCoords(false);
    fetchNearbyReports(lat, lon);
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelection(e.target.files[0]);
    }
  };

  const handleFileSelection = (selected) => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
    setResult(null);
    setError(null);
  };

  const clearSelection = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
  };

  const handleSubmit = async () => {
    if (!file) return;

    const lat = location ? location.latitude : parseFloat(manualLat);
    const lon = location ? location.longitude : parseFloat(manualLon);

    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      setError("Please enable GPS or apply valid coordinates before submitting.");
      setEditingCoords(true);
      return;
    }

    setLoading(true);
    setJobStatus("pending");
    setError(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("latitude", lat);
    formData.append("longitude", lon);

    try {
      const submitRes = await axios.post(`${API_URL}/report`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const jobId = submitRes.data.job_id;
      if (!jobId) {
        setResult(submitRes.data);
        fetchNearbyReports(lat, lon);
        return;
      }

      const maxAttempts = 60;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const statusRes = await axios.get(`${API_URL}/report/status/${jobId}`);
        const data = statusRes.data;
        setJobStatus(data.status);

        if (data.status === "pending" || data.status === "processing") {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }

        if (data.status === "rejected") {
          const confNote =
            data.confidence > 0
              ? ` (peak confidence: ${(data.confidence * 100).toFixed(1)}%)`
              : "";
          setError(
            `${data.detail || "No qualifying infrastructure issue detected by YOLOv8."}${confNote}`
          );
          return;
        }

        if (data.status === "failed") {
          setError(data.detail || "Validation worker failed. Please try again.");
          return;
        }

        setResult({
          ...data,
          id: data.id || data.report_id || jobId,
        });
        fetchNearbyReports(lat, lon);
        return;
      }

      setError("Validation timed out while waiting for the background worker.");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Submission failed. Ensure the backend API is running.");
    } finally {
      setLoading(false);
      setJobStatus(null);
    }
  };

  const handleRadiusChange = (nextRadius) => {
    setRadius(nextRadius);
    const lat = location ? location.latitude : parseFloat(manualLat);
    const lon = location ? location.longitude : parseFloat(manualLon);
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      fetchNearbyReports(lat, lon, nextRadius);
    }
  };

  const activeStep =
    jobStatus === "pending" ? 1 : jobStatus === "processing" ? 2 : 0;

  return (
    <div>
      {/* Full-bleed CivicLens Hero */}
      <section className="bg-linear-to-br from-[#006DB7] via-[#0061A4] to-[#094A7A] text-white relative overflow-hidden pb-24 pt-10">
        <div className="absolute inset-0 civiclens-grid-bg pointer-events-none" />
        <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-3 py-1 text-xs font-medium tracking-wide uppercase mb-4">
            <ShieldCheck size={14} className="text-blue-200" />
            <span>Official Civic Portal</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight mb-3">
            Report. Verify. <span className="text-blue-200">Resolve.</span>
          </h1>
          <p className="text-blue-100/95 text-base sm:text-lg max-w-2xl leading-relaxed mb-7">
            Submit neighborhood road or sanitation issues in seconds. Photos are
            validated asynchronously via YOLOv8 and screened within a 100 m
            geospatial radius.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2.5 bg-slate-950/25 border border-white/15 rounded-full px-4 py-2 text-sm">
              <span
                className={`w-2 h-2 rounded-full ${
                  location ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="font-medium">
                {location
                  ? `Location Active: ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`
                  : locationStatus}
              </span>
              <button
                type="button"
                onClick={getLocation}
                className="p-1 hover:bg-white/15 rounded-full transition-colors"
                title="Retry GPS lock"
              >
                <RotateCw size={13} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setEditingCoords((v) => !v)}
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-full px-4 py-2 text-xs font-semibold transition-colors"
            >
              <SlidersHorizontal size={13} />
              <span>{editingCoords ? "Hide Coordinates" : "Set Coordinates"}</span>
            </button>
          </div>

          {editingCoords && (
            <form
              onSubmit={applyManualCoordinates}
              className="mt-4 max-w-xl bg-white/10 border border-white/20 backdrop-blur-sm rounded-xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
            >
              <div className="flex-1">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-blue-100 mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  className="w-full font-mono text-sm bg-white text-slate-900 rounded-lg px-3 py-2 focus:outline-none"
                  required
                />
              </div>
              <div className="flex-1">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-blue-100 mb-1">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                  className="w-full font-mono text-sm bg-white text-slate-900 rounded-lg px-3 py-2 focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-white text-[#006DB7] hover:bg-blue-50 font-semibold text-sm rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                Apply
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Overlapping Two-Column Workspace */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 -mt-14 pb-14 relative z-20">
        <div className="grid lg:grid-cols-12 gap-7 items-start">
          {/* Left: Submission Card */}
          <div className="lg:col-span-7">
            <Card className="overflow-hidden">
              <div className="bg-slate-50/80 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-[#006DB7] flex items-center justify-center">
                    <Camera size={20} />
                  </div>
                  <div>
                    <h2 className="font-bold text-slate-900 text-base">
                      Submit New Report
                    </h2>
                    <p className="text-xs text-slate-500">
                      Photo evidence required for AI verification
                    </p>
                  </div>
                </div>
                {file && !loading && !result && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 transition-colors"
                  >
                    <X size={14} /> Clear
                  </button>
                )}
              </div>

              <div className="p-6 sm:p-7">
                {result ? (
                  <div className="space-y-6">
                    <div
                      className={`p-5 rounded-2xl border flex items-start gap-4 ${
                        result.status === "duplicate"
                          ? "bg-amber-50/80 border-amber-200 text-amber-950"
                          : "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                      }`}
                    >
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                          result.status === "duplicate"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {result.status === "duplicate" ? (
                          <CopyCheck size={22} />
                        ) : (
                          <CheckCircle2 size={22} />
                        )}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold">
                          {result.status === "duplicate"
                            ? "Duplicate Blocked Within 100 m"
                            : "Report Verified & Routed"}
                        </h3>
                        <p className="text-sm mt-1 opacity-90">
                          {result.status === "duplicate" ? (
                            <>
                              Matched existing ticket{" "}
                              <span className="font-mono font-bold">
                                #{(result.original_id || result.id).slice(0, 8)}
                              </span>{" "}
                              already assigned to{" "}
                              <span className="font-semibold">
                                {result.assigned_to}
                              </span>
                              .
                            </>
                          ) : (
                            <>
                              Created ticket{" "}
                              <span className="font-mono font-bold">
                                #{result.id.slice(0, 8)}
                              </span>{" "}
                              and dispatched to{" "}
                              <span className="font-semibold">
                                {result.assigned_to}
                              </span>
                              .
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
                        <span className="block text-[11px] uppercase text-slate-400 font-bold tracking-wider">
                          Issue
                        </span>
                        <span className="mt-1 block font-semibold text-slate-900 capitalize">
                          {result.issue?.replace("_", " ")}
                        </span>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
                        <span className="block text-[11px] uppercase text-slate-400 font-bold tracking-wider">
                          YOLO Conf
                        </span>
                        <span className="mt-1 block font-mono font-semibold tabular-nums text-[#006DB7]">
                          {result.confidence != null
                            ? `${(result.confidence * 100).toFixed(1)}%`
                            : "N/A"}
                        </span>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
                        <span className="block text-[11px] uppercase text-slate-400 font-bold tracking-wider">
                          Department
                        </span>
                        <span className="mt-1 block font-semibold text-slate-900 truncate">
                          {result.assigned_to}
                        </span>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
                        <span className="block text-[11px] uppercase text-slate-400 font-bold tracking-wider">
                          Status
                        </span>
                        <span className="mt-1 block font-semibold text-slate-900 capitalize">
                          {result.status}
                        </span>
                      </div>
                    </div>

                    {result.confidence != null && (
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                        <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
                          <span>YOLOv8 Detection Confidence</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {(result.confidence * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#006DB7] rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(100, Math.max(5, result.confidence * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <Button variant="outline" onClick={clearSelection}>
                        Submit Another Report
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {error && (
                      <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-3 text-sm">
                        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                        <span className="font-medium leading-relaxed">{error}</span>
                      </div>
                    )}

                    {preview ? (
                      <div className="space-y-2.5">
                        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200 group">
                          <img
                            src={preview}
                            alt="Selected issue"
                            className="w-full h-full object-contain"
                          />
                          {!loading && (
                            <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent p-4 opacity-0 group-hover:opacity-100 transition-opacity flex justify-center">
                              <button
                                type="button"
                                onClick={clearSelection}
                                className="bg-white/20 backdrop-blur-md text-white px-4 py-1.5 rounded-full text-xs font-semibold hover:bg-white/30 transition-colors flex items-center gap-1.5"
                              >
                                <RotateCw size={13} /> Replace Photo
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                          <span className="truncate font-medium text-slate-700">
                            {file?.name}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatFileSize(file?.size)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
                          dragActive ? "opacity-60" : ""
                        }`}
                        onDragEnter={handleDrag}
                        onDragLeave={handleDrag}
                        onDragOver={handleDrag}
                        onDrop={handleDrop}
                      >
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="group cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#006DB7] hover:bg-blue-50/40 transition-all bg-slate-50/60 aspect-4/3 sm:aspect-square flex flex-col items-center justify-center text-center p-6"
                        >
                          <div className="w-14 h-14 bg-white shadow-sm border border-slate-100 rounded-full flex items-center justify-center mb-3.5 text-[#006DB7] group-hover:scale-105 transition-transform">
                            <Camera size={26} />
                          </div>
                          <span className="font-bold text-slate-800 text-base">
                            Take Photo
                          </span>
                          <span className="text-xs text-slate-400 mt-1">
                            Open Camera
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="group cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#006DB7] hover:bg-blue-50/40 transition-all bg-slate-50/60 aspect-4/3 sm:aspect-square flex flex-col items-center justify-center text-center p-6"
                        >
                          <div className="w-14 h-14 bg-white shadow-sm border border-slate-100 rounded-full flex items-center justify-center mb-3.5 text-[#006DB7] group-hover:scale-105 transition-transform">
                            <Upload size={26} />
                          </div>
                          <span className="font-bold text-slate-800 text-base">
                            Upload File
                          </span>
                          <span className="text-xs text-slate-400 mt-1">
                            Drag &amp; Drop or Browse
                          </span>
                        </button>

                        <input
                          ref={cameraInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </div>
                    )}

                    {loading && jobStatus && (
                      <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#006DB7]">
                          <span>
                            {jobStatus === "pending"
                              ? "Queued in background worker..."
                              : "Running YOLOv8 & 100 m PostGIS duplicate check..."}
                          </span>
                          <span className="font-mono uppercase">{jobStatus}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] font-semibold">
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-center ${
                              activeStep >= 1
                                ? "bg-white border-[#006DB7]/40 text-[#006DB7]"
                                : "bg-white/60 border-slate-200 text-slate-400"
                            }`}
                          >
                            1. Queued
                          </div>
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-center ${
                              activeStep >= 2
                                ? "bg-white border-[#006DB7]/40 text-[#006DB7]"
                                : "bg-white/60 border-slate-200 text-slate-400"
                            }`}
                          >
                            2. YOLOv8 Check
                          </div>
                          <div className="px-2.5 py-1.5 rounded-lg border text-center bg-white/60 border-slate-200 text-slate-400">
                            3. 100 m Dedup
                          </div>
                        </div>
                      </div>
                    )}

                    <Button
                      onClick={handleSubmit}
                      disabled={!file || loading}
                      isLoading={loading}
                      size="lg"
                      className="w-full"
                    >
                      {loading ? (
                        "Verifying Report..."
                      ) : (
                        <>
                          Submit Report
                          <ArrowRight size={18} />
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Right: Nearby Feed + Charter */}
          <div className="lg:col-span-5 space-y-6">
            <Card className="p-6">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <MapPin size={18} className="text-[#006DB7]" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      Nearby Reports
                    </h3>
                    <p className="text-xs text-slate-400">
                      {nearbyReports.length} active within{" "}
                      {radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={radius}
                    onChange={(e) => handleRadiusChange(Number(e.target.value))}
                    className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#006DB7]"
                    aria-label="Nearby radius"
                  >
                    <option value={500}>500 m</option>
                    <option value={1000}>1 km</option>
                    <option value={5000}>5 km</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const lat = location
                        ? location.latitude
                        : parseFloat(manualLat);
                      const lon = location
                        ? location.longitude
                        : parseFloat(manualLon);
                      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
                        fetchNearbyReports(lat, lon, radius);
                      }
                    }}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:text-[#006DB7] hover:bg-slate-50 transition-colors"
                    title="Refresh nearby reports"
                  >
                    <RotateCw
                      size={14}
                      className={nearbyLoading ? "animate-spin" : ""}
                    />
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {nearbyReports.length === 0 ? (
                  <div className="text-center py-10 px-4 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                    <p className="text-slate-500 text-sm font-medium">
                      No active reports found in your immediate vicinity.
                    </p>
                    <p className="text-slate-400 text-xs mt-1">
                      Be the first to report an issue!
                    </p>
                  </div>
                ) : (
                  nearbyReports.map((report) => (
                    <div
                      key={report.id}
                      className="p-3.5 bg-white border border-slate-200/80 rounded-xl hover:border-[#006DB7]/40 hover:shadow-xs transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 capitalize text-sm">
                            {report.category?.replace("_", " ")}
                          </span>
                          <span className="font-mono text-[11px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                            #{report.id.slice(0, 6)}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${
                            STATUS_BADGE[report.status] || STATUS_BADGE.Submitted
                          }`}
                        >
                          {report.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-[#006DB7] truncate"
                        >
                          <MapPin size={12} className="shrink-0" />
                          <span className="truncate">
                            {report.city && report.city !== "Unknown"
                              ? report.city
                              : `${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)}`}
                          </span>
                          <ExternalLink size={10} className="shrink-0" />
                        </a>
                        {report.confidence != null && (
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0 ml-2">
                            {(report.confidence * 100).toFixed(0)}% conf
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <div className="bg-linear-to-br from-[#006DB7] to-[#094A7A] text-white p-6 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="absolute inset-0 civiclens-grid-bg opacity-60 pointer-events-none" />
              <div className="relative z-10 space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                    <ShieldCheck size={20} className="text-blue-100" />
                  </div>
                  <div>
                    <h4 className="font-bold text-base">Citizen&apos;s Charter</h4>
                    <p className="text-xs text-blue-200">
                      Automated Verification Pipeline
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 text-xs text-blue-100">
                  <div className="flex items-center gap-2.5">
                    <ScanSearch size={15} className="text-blue-200 shrink-0" />
                    <span>YOLOv8 inspects photo evidence asynchronously</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Radar size={15} className="text-blue-200 shrink-0" />
                    <span>100 m geospatial radius blocks duplicate tickets</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Clock size={15} className="text-blue-200 shrink-0" />
                    <span>90% critical issue resolution target within 48 hours</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
