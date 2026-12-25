import { Navigate, Route, Routes } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import ClerkAuthProvider, { AuthBridge } from "@/components/auth/ClerkAuthProvider";
import { ProjectProvider } from "@/components/ProjectContext";
import Layout from "@/components/Layout";
import AuthPage from "@/pages/AuthPage";
import Dashboard from "@/pages/Dashboard";
import Repository from "@/pages/Repository";
import Requirements from "@/pages/Requirements";
import Planning from "@/pages/Planning";
import TestCases from "@/pages/TestCases";
import Automation from "@/pages/Automation";
import Execution from "@/pages/Execution";
import Analysis from "@/pages/Analysis";
import Reports from "@/pages/Reports";
import SettingsPage from "@/pages/Settings";

// Signed-in users see the studio; everyone else is sent to /sign-in.
function Protected() {
  return (
    <>
      <Show when="signed-in">
        <AuthBridge>
          <ProjectProvider>
            <Layout />
          </ProjectProvider>
        </AuthBridge>
      </Show>
      <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
    </>
  );
}

export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<AuthPage><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthPage>} />
        <Route path="/sign-up/*" element={<AuthPage><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></AuthPage>} />
        <Route element={<Protected />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/repo" element={<Repository />} />
          <Route path="/requirements" element={<Requirements />} />
          <Route path="/planning" element={<Planning />} />
          <Route path="/test-cases" element={<TestCases />} />
          <Route path="/automation" element={<Automation />} />
          <Route path="/execution" element={<Execution />} />
          <Route path="/ai-analysis" element={<Analysis />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ClerkAuthProvider>
  );
}
