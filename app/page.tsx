"use client";

import { useEffect, useState } from "react";
import LandingPage from "@/components/landing/LandingPage";
import SetupScreen from "@/components/landing/SetupScreen";
import { clearBrowserAccount } from "@/hooks/useCurrentUser";

export default function Home() {
  const [showSetup, setShowSetup] = useState(false);
  const [sessionState, setSessionState] = useState<"checking" | "anonymous">("checking");

  // Check the server-side cookie on entry, even in a newly opened tab.
  // Do not poll here: signup can establish a session before setup finishes.
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setSessionState("anonymous");
    }, 8000);
    const checkSession = async () => {
      setSessionState("checking");
      try {
        const response = await fetch("/api/current-user?refresh=1", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (response.status === 401) {
          clearBrowserAccount();
          setSessionState("anonymous");
          return;
        }
        if (!response.ok) {
          setSessionState("anonymous");
          return;
        }

        const user = await response.json();
        if (controller.signal.aborted) return;
        const role = String(user?.role || "").toLowerCase();
        if (typeof user?.session_identity !== "string" || !user.session_identity ||
            !["owner", "manager", "staff", "platform_admin"].includes(role)) {
          setSessionState("anonymous");
          return;
        }

        // The existing SessionBoundary revalidates the cookie and restores
        // account details before rendering the protected dashboard.
        const previous = sessionStorage.getItem("stocknbook_verified_identity");
        if (previous && previous !== user.session_identity) clearBrowserAccount();
        window.location.replace(role === "platform_admin" ? "/platform-admin/dashboard" : "/dashboard");
      } catch {
        if (!controller.signal.aborted) setSessionState("anonymous");
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void checkSession();
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, []);

  if (sessionState === "checking") {
    return (
        <main className="flex min-h-screen items-center justify-center bg-white p-6 text-center">
          <p role="status" className="text-sm text-[#2D1B4E]">Verifying your session…</p>
        </main>
    );
  }

  if (showSetup) {
    return <SetupScreen />;
  }

  return <LandingPage onSignupSuccess={() => setShowSetup(true)} />;
}