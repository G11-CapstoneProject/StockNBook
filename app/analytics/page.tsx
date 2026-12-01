"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import RoleSidebar from "@/components/sidebar/RoleSidebar";
import { useCurrentUser } from "@/hooks/useCurrentUser";

import OwnerAnalytics from "@/components/analytics/OwnerAnalytics";
import ManagerAnalytics from "@/components/analytics/ManagerAnalytics";
import StaffAnalytics from "@/components/analytics/StaffAnalytics";

import RequirePermission from "@/components/permissions/RequirePermission";
import PlanFeatureGate from "@/components/permissions/PlanFeatureGate";
import { AppShellSkeleton, ModulePageSkeleton } from "@/components/loading/ModuleSkeletons";

export default function AnalyticsPage() {
    const router = useRouter();
    const { user, loading } = useCurrentUser();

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

    if (loading) {
        return (
            <AppShellSkeleton label="Loading analytics">
                <div aria-hidden="true"><ModulePageSkeleton variant="analytics" /></div>
            </AppShellSkeleton>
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
            <PlanFeatureGate
                feature="analytics"
                loadingFallback={
                    <AppShellSkeleton label="Checking your analytics plan access">
                        <div aria-hidden="true"><ModulePageSkeleton variant="analytics" /></div>
                    </AppShellSkeleton>
                }
            >
                <div className="flex min-h-screen bg-[#FDFAF4]">
                    <RoleSidebar />

                    <main className="min-w-0 flex-1">
                        {/* PAGE HEADER: same layout as Bookings and Forecasting */}
                        <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-[#1A1220] sm:text-[25px]">Analytics</h1>

                                        <span className="inline-block max-w-full truncate rounded-lg border border-[#E2D6F3] bg-[#F7F1FF] px-3 py-1 align-middle text-sm font-medium text-[#5A35A5]">
                                            Premium Feature
                                        </span>
                                    </div>

                                    <p className="mt-1 text-sm leading-5 text-[#7A6A84]">{subtitle}</p>
                                </div>
                            </div>
                        </header>

                        {/* ROLE-SPECIFIC ANALYTICS */}
                        <section className="px-6 py-5">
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