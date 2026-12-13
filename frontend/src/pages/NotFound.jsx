import { useNavigate } from "react-router-dom";
import { AlertCircle, Home } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="max-w-lg mx-auto px-4 py-20">
      <Card className="p-10 text-center">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#006DB7] flex items-center justify-center mx-auto mb-5">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-2 tracking-tight">
          404 — Page Not Found
        </h1>
        <p className="text-sm text-slate-500 mb-7">
          The page you requested could not be located on this portal.
        </p>
        <Button onClick={() => navigate("/")}>
          <Home className="w-4 h-4" />
          Return to Citizen Portal
        </Button>
      </Card>
    </div>
  );
}
