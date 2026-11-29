"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

import RoleSidebar from "@/components/sidebar/RoleSidebar";
import { useCurrentUser } from "@/hooks/useCurrentUser";

import OwnerAnalytics from "@/components/analytics/OwnerAnalytics";
import ManagerAnalytics from "@/components/analytics/ManagerAnalytics";
import StaffAnalytics from "@/components/analytics/StaffAnalytics";

import RequirePermission from "@/components/permissions/RequirePermission";
import PlanFeatureGate from "@/components/permissions/PlanFeatureGate";

// "November 30, 2026 | 12:55 am", the same as the Bookings and Forecasting headers.
function formatCurrentDateTime(value: Date) {
    const dateLabel = value.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const timeLabel = value.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
    return `${dateLabel} | ${timeLabel}`;
}

export default function AnalyticsPage() {
    const router = useRouter();
    const { user, loading } = useCurrentUser();

    const [refreshing, setRefreshing] = useState(false);
    const [now, setNow] = useState<Date | null>(null);

    const role = String(user?.role || "").toLowerCase();

    const canViewAnalytics =
        role === "owner" ||
        role === "manager" ||
        (role === "staff" && user?.permissions?.analytics === true);

    useEffect(() => {
        if (loading || !user) return;

        if (!canViewAnalytics) {
            router.replace("/dashboard");
        }
    }, [loading, user, canViewAnalytics, router]);

    // The date and time in the header update every 30 seconds.
    useEffect(() => {
        const update = () => setNow(new Date());
        const first = window.setTimeout(update, 0);
        const timer = window.setInterval(update, 30_000);

        return () => {
            window.clearTimeout(first);
            window.clearInterval(timer);
        };
    }, []);

    const handleRefresh = useCallback(() => {
        setRefreshing(true);

        // The Analytics sections listen for this event and reload their data.
        window.dispatchEvent(new Event("stocknbook-refresh-analytics"));

        // Spin the icon briefly so the click is visible.
        window.setTimeout(() => setRefreshing(false), 800);
    }, []);

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFAF4]">
                <p className="text-sm text-[#81718D]">Loading Analytics...</p>
            </div>
        );
    }

    if (!user || !canViewAnalytics) {
        return null;
    }

    const subtitle =
        role === "owner"
            ? "Compare sales, product demand, bookings, and rentals across your branches"
            : "Review sales, product demand, bookings, and rentals for your assigned branch";

    return (
        <RequirePermission permission="analytics">
            <PlanFeatureGate feature="analytics">
                <div className="flex min-h-screen bg-[#FDFAF4]">
                    <RoleSidebar />

                    <main className="min-w-0 flex-1">
                        {/* PAGE HEADER: same layout as Bookings and Forecasting */}
                        <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-4 px-6 py-3">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <h1 className="text-[25px] font-bold text-[#1A1220]">Analytics</h1>

                                        <span className="rounded-lg border border-[#E2D6F3] bg-[#F7F1FF] px-3 py-1 text-sm font-medium text-[#5A35A5]">
                                            Premium Feature
                                        </span>
                                    </div>

                                    <p className="mt-1 text-sm text-[#7A6A84]">{subtitle}</p>
                                </div>

                                <div className="flex items-center gap-2.5">
                                    <span className="inline-flex h-[42px] items-center whitespace-nowrap rounded-xl border border-[#E6DDF0] bg-white px-3.5 text-sm font-semibold text-[#2B174C] shadow-sm">
                                        {now ? formatCurrentDateTime(now) : "Loading date..."}
                                    </span>

                                    <button
                                        type="button"
                                        onClick={handleRefresh}
                                        disabled={refreshing}
                                        aria-label="Refresh analytics"
                                        title="Refresh analytics"
                                        className="inline-flex h-[42px] items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                                        Refresh
                                    </button>
                                </div>
                            </div>
                        </header>

                        {/* ROLE-SPECIFIC ANALYTICS */}
                        <section className="px-4 py-5 sm:px-6">
                            {role === "owner" && <OwnerAnalytics />}
                            {role === "manager" && <ManagerAnalytics />}
                            {role === "staff" && <StaffAnalytics />}
                        </section>
                    </main>
                </div>
            </PlanFeatureGate>
        </RequirePermission>
    );
}
