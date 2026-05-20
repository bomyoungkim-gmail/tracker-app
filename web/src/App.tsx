import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./ctx/AuthContext.js";
import { LoginPage } from "./pages/Login.js";
import { DayView } from "./pages/timetrack/DayView.js";
import { WeekView } from "./pages/timetrack/WeekView.js";
import { MonthView } from "./pages/timetrack/MonthView.js";
import { MatterView } from "./pages/timetrack/MatterView.js";
import { TeamsPage } from "./pages/settings/TeamsPage.js";
import { OrgSettingsPage } from "./pages/settings/OrgSettingsPage.js";
import { SubmissionsPage } from "./pages/submissions/SubmissionsPage.js";
import { ManagerPanel } from "./pages/manager/ManagerPanel.js";
import { PrivacyPage } from "./pages/account/PrivacyPage.js";
import { DownloadPage } from "./pages/DownloadPage.js";
import { Shell } from "./components/Shell.js";

function ProtectedRoutes() {
  const { auth } = useAuth();
  if (!auth) return <Navigate to="/login" replace />;
  const isManager = auth.user.role === "MANAGER" || auth.user.role === "FIRM_ADMIN";
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Navigate to="/timetrack/day" replace />} />
        <Route path="/timetrack/day" element={<DayView />} />
        <Route path="/timetrack/week" element={<WeekView />} />
        <Route path="/timetrack/month" element={<MonthView />} />
        <Route path="/timetrack/matter" element={<MatterView />} />
        <Route path="/submissions" element={<SubmissionsPage />} />
        {isManager && <Route path="/manager" element={<ManagerPanel />} />}
        {isManager && <Route path="/settings/teams" element={<TeamsPage />} />}
        {auth.user.role === "FIRM_ADMIN" && <Route path="/settings/org" element={<OrgSettingsPage />} />}
        <Route path="/account/privacy" element={<PrivacyPage />} />
        <Route path="/download" element={<DownloadPage />} />
        <Route path="*" element={<Navigate to="/timetrack/day" replace />} />
      </Routes>
    </Shell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/*" element={<ProtectedRoutes />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
