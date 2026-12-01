"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import RoleSidebar from "@/components/sidebar/RoleSidebar";
import RequirePermission from "@/components/permissions/RequirePermission";
import PlanFeatureGate from "@/components/permissions/PlanFeatureGate";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import ManagerForecast from "@/components/forecasting/ManagerForecast";
import OwnerForecast from "@/components/forecasting/OwnerForecast";
import {
    ForecastLoadingState,
    useLiveForecasting,
} from "@/components/forecasting/_shared";

export default function ForecastingPage() {
    const { user, loading: userLoading } = useCurrentUser();
    const forecast = useLiveForecasting();
    const router = useRouter();

    const currentUser = user as {
        role?: string;
        permissions?: Record<string, boolean | string>;
    } | null;

    const role = String(currentUser?.role || "").toLowerCase();

    useEffect(() => {
        if (userLoading || !currentUser) return;

        if (role === "staff") {
            router.push("/dashboard");
        }
    }, [userLoading, currentUser, role, router]);

    const subtitle =
        role === "owner"
            ? "Compare customer demand, seasonal patterns, and booking demand across branches"
            : "Review projected product demand, seasonal signals, and upcoming booking demand for your assigned branch";

    if (!userLoading && role === "staff") {
        return null;
    }

    return (
        <RequirePermission permission="forecasting">
            <div className="flex min-h-screen bg-[#FDFAF4] font-sans text-[#1A1220]">
                <RoleSidebar />

                <main className="min-w-0 flex-1 overflow-y-auto">
                    <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                        <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                    <h1 className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-[#1A1220] sm:text-[25px]">
                                        Demand Forecasting
                                    </h1>

                                    <span className="inline-block max-w-full truncate rounded-lg border border-[#E2D6F3] bg-[#F7F1FF] px-3 py-1 align-middle text-sm font-medium text-[#5A35A5]">
                                        Premium Feature
                                    </span>
                                </div>

                                <p className="mt-1 text-sm leading-5 text-[#7A6A84]">
                                    {subtitle}
                                </p>
                            </div>
                        </div>
                    </header>

                    <section className="space-y-4 px-6 py-5">
                        {userLoading ? (
                            <ForecastLoadingState />
                        ) : (
                            <PlanFeatureGate feature="forecasting">
                                {role === "owner" ? (
                                    <OwnerForecast {...forecast} />
                                ) : (
                                    <ManagerForecast {...forecast} />
                                )}
                            </PlanFeatureGate>
                        )}
                    </section>
                </main>
            </div>
        </RequirePermission>
    );
}