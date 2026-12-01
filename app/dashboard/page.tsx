"use client";

import RoleSidebar from "@/components/sidebar/RoleSidebar";
import RequirePermission from "@/components/permissions/RequirePermission";
import OwnerDashboard from "@/components/dashboard/OwnerDashboard";
import ManagerDashboard from "@/components/dashboard/ManagerDashboard";
import StaffDashboard from "@/components/dashboard/StaffDashboard";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { AppShellSkeleton, SkeletonBlock, KpiCardSkeleton, ChartAreaSkeleton, ListSkeleton } from "@/components/loading/ModuleSkeletons";

export default function DashboardPage() {
    const { user, loading } = useCurrentUser();

    if (loading) {
        return (
            <AppShellSkeleton label="Loading dashboard">
                <div className="border-b border-[#E9E0EF] bg-[#FFFDF8]">
                    <div className="flex min-h-[72px] flex-col justify-center gap-2 px-6 py-3">
                        <SkeletonBlock className="h-6 w-52 max-w-full" />
                        <SkeletonBlock className="h-3 w-72 max-w-full" />
                    </div>
                </div>
                <div aria-hidden="true" className="space-y-4 px-6 py-5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {[0, 1, 2, 3].map((item) => (
                            <KpiCardSkeleton key={item} />
                        ))}
                    </div>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                        <ChartAreaSkeleton className="h-[310px]" />
                        <ListSkeleton rows={5} className="min-h-[310px]" />
                    </div>
                </div>
            </AppShellSkeleton>
        );
    }

    if (!user) {
        return null;
    }

    return (
        <RequirePermission>
            <div
                style={{
                    backgroundColor: "#FDFAF4",
                }}
                className="flex min-h-screen overflow-x-clip font-sans text-[#1A1220]"
            >
                <RoleSidebar />

                <div className="min-w-0 flex-1 overflow-x-clip stocknbook-dashboard-content">
                    {user.role === "owner" && <OwnerDashboard />}
                    {user.role === "manager" && <ManagerDashboard />}
                    {user.role === "staff" && <StaffDashboard />}
                </div>
            </div>
        </RequirePermission>
    );
}