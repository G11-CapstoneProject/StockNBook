"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { ModuleSkeleton } from "@/components/loading/ModuleSkeletons";
import { useCurrentUser } from "@/hooks/useCurrentUser";

export type PlanFeature = "analytics" | "forecasting";

type SubscriptionPlan = {
    name?: string | null;
    has_analytics?: boolean;
    has_forecasting?: boolean;
};

type SubscriptionResponse = {
    subscription?: {
        plan?: SubscriptionPlan;
    };
    can_manage_subscription?: boolean;
};

const FEATURE_COPY: Record<PlanFeature, {
    name: string;
    description: string;
}> = {
    analytics: {
        name: "Analytics",
        description: "business analytics, sales trends, and performance insights",
    },
    forecasting: {
        name: "Forecasting",
        description: "demand forecasts, seasonal analysis, and projected demand",
    },
};

function getToken() {
    if (typeof window === "undefined") return "";
    return sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
}

function LockCard({
                      feature,
                      planName,
                      canManageSubscription,
                  }: {
    feature: PlanFeature;
    planName: string;
    canManageSubscription: boolean;
}) {
    const copy = FEATURE_COPY[feature];

    return (
        <div className="flex min-h-[360px] items-center justify-center px-1 py-6 sm:min-h-[420px] sm:px-4 sm:py-10">
            <section aria-label={`${copy.name} plan restriction`} className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-[#E6DDF0] bg-white text-center shadow-[0_8px_32px_rgba(45,27,78,0.07)]">
                <div aria-hidden="true" className="h-1 bg-[#5A35A5]" />
                <div className="px-5 py-8 sm:px-10 sm:py-10">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[14px] border border-[#E2D6F3] bg-[#F1E9FA] text-[#5E32A7]">
                        <LockKeyhole size={26} strokeWidth={1.9} aria-hidden="true" />
                    </div>
                    <span className="mt-5 inline-flex max-w-full items-center rounded-full border border-[#E9DDB8] bg-[#FFF7DF] px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#8B6B1B]">
                        {planName} plan
                    </span>
                    <h2 className="mt-4 text-xl font-bold leading-tight tracking-tight text-[#1A1220] sm:text-2xl">
                        {copy.name} is not available on your current plan.
                    </h2>
                    <p className="mx-auto mt-3 max-w-[390px] text-sm leading-6 text-[#6D5C79]">
                        {canManageSubscription
                            ? `Upgrade your subscription to access ${copy.description}.`
                            : `Contact your account owner to unlock ${copy.description}.`}
                    </p>
                    <p className="mt-6 border-t border-[#EDE6F1] pt-4 text-xs font-medium text-[#6D5C79]">Premium feature · Access restricted</p>
                </div>
            </section>
        </div>
    );
}

export default function PlanFeatureGate({
                                            feature,
                                            children,
                                            loadingFallback,
                                        }: {
    feature: PlanFeature;
    children: ReactNode;
    /** Optional skeleton shown while plan access is being checked (defaults to the module skeleton). */
    loadingFallback?: ReactNode;
}) {
    const { user, loading: userLoading } = useCurrentUser();
    const [subscription, setSubscription] = useState<SubscriptionResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadSubscription = async () => {
        const token = getToken();

        if (!token) {
            setError("Your session has expired. Please sign in again.");
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError("");

            const response = await fetch("/api/subscription-client", {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
                cache: "no-store",
            });

            const data = (await response.json()) as SubscriptionResponse & {
                error?: string;
            };

            if (!response.ok) {
                throw new Error(data.error || "Unable to verify your plan access.");
            }

            if (!data.subscription?.plan) {
                throw new Error("Subscription plan details are unavailable.");
            }

            setSubscription(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to verify your plan access.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadSubscription();
    }, []);

    if (userLoading || loading) {
        return loadingFallback ?? <ModuleSkeleton variant={feature} />;
    }

    if (error) {
        return (
            <div className="flex min-h-[430px] items-center justify-center px-6 py-8">
                <div className="w-full max-w-[560px] rounded-[16px] border border-[#F0D5D5] bg-white p-8 text-center shadow-sm">
                    <h2 className="text-lg font-bold text-[#1A1220]">Unable to verify plan access</h2>
                    <p className="mt-2 text-sm leading-6 text-[#7A6A84]">{error}</p>
                    <button
                        type="button"
                        onClick={() => void loadSubscription()}
                        className="mt-5 inline-flex h-[42px] items-center gap-2 rounded-xl bg-[#2B174C] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
                    >
                        <RefreshCw size={15} />
                        Try again
                    </button>
                </div>
            </div>
        );
    }

    const plan = subscription?.subscription?.plan;
    const planName = String(plan?.name || "Current");
    const enabled = feature === "analytics"
        ? plan?.has_analytics === true
        : plan?.has_forecasting === true;

    if (!plan) {
        return null;
    }

    if (!enabled) {
        return (
            <LockCard
                feature={feature}
                planName={planName}
                canManageSubscription={subscription?.can_manage_subscription === true && user?.role === "owner"}
            />
        );
    }

    return <>{children}</>;
}