"use client";

import { useEffect, useMemo, useState, useRef, type ChangeEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { confirmWorkspaceAction } from "@/hooks/useCurrentUser";
import PlatformAdminSidebar from "./PlatformAdminSidebar";
import {
    Activity,
    CheckCircle2,
    Clock3,
    DollarSign,
    Eye,
    FileImage,
    Package,
    Pencil,
    PieChart,
    QrCode,
    RefreshCw,
    Sparkles,
    TrendingUp,
    Users,
    X,
} from "lucide-react";
import { AppShellSkeleton, SkeletonBlock, KpiCardSkeleton, ListSkeleton, LinesSkeleton } from "@/components/loading/ModuleSkeletons";

type Plan = "Starter" | "Growth" | "Scale" | string;
type PaymentStatus = "PENDING" | "APPROVED" | "REJECTED";

type GCashPaymentSettings = {
    accountName: string;
    gcashNumber: string;
    instruction: string;
    qrImage: string;
};

const PAYMENT_SETTINGS_STORAGE_KEY = "stocknbook_platform_gcash_settings";
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeSubscriptionStatus(value: unknown) {
    return String(value ?? "").trim().toUpperCase();
}

function getDaysUntilExpiration(value: unknown): number | null {
    if (!value) return null;

    const expiration = new Date(String(value));
    if (Number.isNaN(expiration.getTime())) return null;

    const now = new Date();
    const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const expirationDay = Date.UTC(
        expiration.getFullYear(),
        expiration.getMonth(),
        expiration.getDate()
    );

    return Math.round((expirationDay - todayDay) / DAY_MS);
}

const defaultGcashPaymentSettings: GCashPaymentSettings = {
    accountName: "StockNBook Admin",
    gcashNumber: "0917 123 4567",
    instruction: "Include your store name",
    qrImage: "",
};

type PaymentRequest = {
    id: string;
    storeName: string;
    ownerName: string;
    ownerEmail: string;
    requestedPlan: Plan;
    amount: number;
    referenceNumber: string;
    paymentDate: string;
    submittedAt: string;
    status: PaymentStatus;
    proofFileName: string;
};

type ExpiringSubscription = {
    storeName: string;
    ownerEmail: string;
    plan: Plan;
    expirationDate: string;
    daysLeft: number;
    initials: string;
};

type ActivityTone = "purple" | "green" | "gold" | "red";

type ActivityItem = {
    id: string;
    title: string;
    detail: string;
    time: string;
    tone: ActivityTone;
    icon: ReactNode;
};

const ACTIVITY_TONE_STYLE: Record<ActivityTone, { bg: string; text: string }> = {
    purple: { bg: "bg-[#F1EBFF]", text: "text-[#6D35D4]" },
    green: { bg: "bg-[#E6F7EE]", text: "text-[#16834A]" },
    gold: { bg: "bg-[#FFF8E8]", text: "text-[#A56607]" },
    red: { bg: "bg-[#FFF0F0]", text: "text-[#C32F2F]" }
};

function PlanBadge({ plan }: { plan: Plan }) {
    const badgeStyle =
        plan === "Starter"
            ? "border-[#B7E5C2] bg-[#E6F6EA] text-[#226B36]"
            : plan === "Growth"
                ? "border-[#D8C5F3] bg-[#F1EBFF] text-[#6D35D4]"
                : plan === "Scale"
                    ? "border-[#F4D79A] bg-[#FFF8E8] text-[#A56607]"
                    : "border-[#D8C5F3] bg-[#F1EBFF] text-[#6D35D4]";

    return (
        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${badgeStyle}`}>
            {plan}
        </span>
    );
}

function TopKpiCard({
                        loading = false,
                        title,
                        value,
                        trend,
                        icon,
                        iconClass,
                    }: {
    loading?: boolean;
    title: string;
    value: string | number;
    trend?: string;
    icon: ReactNode;
    iconClass: string;
}) {
    if (loading) return <KpiCardSkeleton label={`Loading ${title}`} />;

    return (
        <article className="flex min-h-[108px] min-w-0 w-full items-center gap-3 rounded-[16px] border border-[#E6DDF0] bg-white px-3.5 py-3 text-left shadow-sm">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl [&_svg]:h-5 [&_svg]:w-5 ${iconClass}`}>
                {icon}
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold leading-4 text-[#25153D]">{title}</p>
                <p className="mt-1 block break-words text-[24px] font-bold leading-none tabular-nums text-[#25153D]">{value}</p>
                {trend && (
                    <div className="mt-2 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#E6F7EE] px-2 py-0.5 text-[11px] font-bold text-[#16834A]">
                            <TrendingUp size={12} /> {trend}
                        </span>
                        <span className="text-[11px] text-[#8A7D92]">vs last period</span>
                    </div>
                )}
            </div>
        </article>
    );
}

export default function PlatformAdminDashboardPage() {
    const router = useRouter();
    const [authChecked, setAuthChecked] = useState(false);

    // Dynamic Backend Data States
    const [stats, setStats] = useState({ pending: 0, active: 0, expired: 0, approved: 0 });
    // UI only: show skeletons until the first dashboard request finishes (success or error).
    const [dashboardLoading, setDashboardLoading] = useState(true);
    const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
    const [expiringSubscriptions, setExpiringSubscriptions] = useState<ExpiringSubscription[]>([]);
    const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
    const [planDistribution, setPlanDistribution] = useState<any[]>([]);

    const [gcashSettings, setGcashSettings] = useState<GCashPaymentSettings>(defaultGcashPaymentSettings);
    const [gcashSettingsForm, setGcashSettingsForm] = useState<GCashPaymentSettings>(defaultGcashPaymentSettings);
    const [isGcashSettingsOpen, setIsGcashSettingsOpen] = useState(false);
    const [gcashSaving,setGcashSaving]=useState(false);
    const gcashSaveLock=useRef(false);

    // Provide your actual API Route here
    const API_ENDPOINT = "/api/subscription-admin";

    useEffect(() => {
        const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present");
        const role = sessionStorage.getItem("role") || localStorage.getItem("role");

        if (!token || role !== "PLATFORM_ADMIN") {
            router.replace("/");
            return;
        }

        // 1. Verify Auth Token
        fetch("/api/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ action: "get_current_user" }),
        })
            .then(async (response) => {
                if (!response.ok) throw new Error("Session invalid");
                const data = await response.json();
                if (data.role !== "PLATFORM_ADMIN") throw new Error("Not an admin session");
                setAuthChecked(true);

                // 2. Load Real Backend Dashboard Data
                loadDashboardData(token);
            })
            .catch(() => {
                sessionStorage.clear();
                localStorage.clear();
                router.replace("/");
            });
    }, [router]);

    const loadDashboardData = async (token: string) => {
        try {
            const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

            // Fetch KPI Summary
            const summaryRes = await fetch(API_ENDPOINT, {
                method: "POST", headers, body: JSON.stringify({ action: "get_subscription_summary" })
            });
            const summaryData = await summaryRes.json();
            if (summaryData.summary) {
                setStats({
                    pending: summaryData.summary.pending_verification,
                    active: summaryData.summary.active_subscriptions,
                    expired: summaryData.summary.expired_subscriptions,
                    approved: summaryData.summary.approved_payments
                });
            }

            // Fetch Pending Payments
            const paymentsRes = await fetch(API_ENDPOINT, {
                method: "POST", headers, body: JSON.stringify({ action: "list_payment_submissions", status: "PENDING" })
            });
            const paymentsData = await paymentsRes.json();
            if (paymentsData.payments) {
                setPaymentRequests(paymentsData.payments.map((p: any) => ({
                    id: p.payment_submission_id,
                    storeName: p.store_name_snapshot,
                    ownerName: p.owner_name_snapshot,
                    ownerEmail: p.owner_email || "Owner",
                    requestedPlan: p.requested_plan_name_snapshot,
                    amount: Number(p.amount_submitted),
                    referenceNumber: p.reference_number,
                    paymentDate: p.payment_date,
                    submittedAt: p.submitted_at,
                    status: p.status,
                    proofFileName: "Receipt File"
                })));
            }

            // Fetch Subscriptions / Businesses to determine expiring & distribution
            const bizRes = await fetch(API_ENDPOINT, {
                method: "POST", headers, body: JSON.stringify({ action: "list_businesses" })
            });
            const bizData = await bizRes.json();
            if (bizData.businesses) {
                // Renewal Watch
                // Backend may return "EXPIRING" for subscriptions that are
                // within 7 days of expiration. Keep both ACTIVE and EXPIRING.
                const expiring = bizData.businesses
                    .map((b: any) => {
                        const subscriptionStatus = normalizeSubscriptionStatus(
                            b.subscription_status
                        );
                        const expirationValue =
                            b.expiration_date ?? b.expires_at ?? null;
                        const daysLeft = getDaysUntilExpiration(expirationValue);

                        return {
                            ...b,
                            subscriptionStatus,
                            expirationValue,
                            daysLeft,
                        };
                    })
                    .filter((b: any) => {
                        const watchableStatus =
                            b.subscriptionStatus === "ACTIVE" ||
                            b.subscriptionStatus === "EXPIRING";

                        return (
                            watchableStatus &&
                            b.daysLeft !== null &&
                            b.daysLeft >= 0 &&
                            b.daysLeft <= 7
                        );
                    })
                    .sort((a: any, b: any) => Number(a.daysLeft) - Number(b.daysLeft))
                    .map((b: any) => ({
                        storeName: b.store_name_snapshot,
                        ownerEmail: b.owner_email || "Owner",
                        plan: b.plan_name,
                        expirationDate: new Date(b.expirationValue).toLocaleDateString(),
                        daysLeft: Number(b.daysLeft),
                        initials: (b.store_name_snapshot || "ST")
                            .substring(0, 2)
                            .toUpperCase(),
                    }));

                setExpiringSubscriptions(expiring);

                // Plan Distribution Calculator
                const distMap: Record<string, number> = {};
                bizData.businesses.forEach((b: any) => {
                    const subscriptionStatus = normalizeSubscriptionStatus(
                        b.subscription_status
                    );

                    if (
                        (subscriptionStatus === "ACTIVE" ||
                            subscriptionStatus === "EXPIRING") &&
                        b.plan_name
                    ) {
                        distMap[b.plan_name] = (distMap[b.plan_name] || 0) + 1;
                    }
                });

                const planColors: Record<string, {bar: string, track: string}> = {
                    "Starter": { bar: "#16834A", track: "#E6F7EE" },
                    "Growth": { bar: "#6D35D4", track: "#F1EBFF" },
                    "Scale": { bar: "#A56607", track: "#FFF8E8" }
                };

                setPlanDistribution(Object.entries(distMap).map(([plan, count]) => ({
                    plan, count,
                    barColor: planColors[plan]?.bar || "#2B174C",
                    trackColor: planColors[plan]?.track || "#E9E0EF"
                })));
            }

            // Fetch Audit Logs for Recent Activity
            const auditRes = await fetch(API_ENDPOINT, {
                method: "POST", headers, body: JSON.stringify({ action: "list_audit_logs" })
            });
            const auditData = await auditRes.json();
            if (auditData.audit_logs) {
                setRecentActivity(auditData.audit_logs.map((log: any) => ({
                    id: log.audit_log_id,
                    title: log.action.replace(/_/g, ' '),
                    detail: log.reason || "Action performed by admin",
                    time: new Date(log.created_at).toLocaleString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: 'numeric', month: 'short', day: 'numeric' }),
                    tone: String(log.action || "").toUpperCase().includes("APPROVED")
                        ? "green"
                        : String(log.action || "").toUpperCase().includes("REJECTED")
                            ? "red"
                            : "purple",
                    icon: <Activity size={15} />
                })));
            }

            // Load platform-wide GCash settings from platform_settings.
            const settingsRes = await fetch(API_ENDPOINT, {
                method: "POST",
                headers,
                body: JSON.stringify({ action: "get_platform_settings" }),
            });
            const settingsData = await settingsRes.json();
            if (settingsData.settings) {
                const settings = settingsData.settings as Record<string, string>;
                const resolvedSettings: GCashPaymentSettings = {
                    accountName: settings.gcash_account_name || defaultGcashPaymentSettings.accountName,
                    gcashNumber: settings.gcash_number || defaultGcashPaymentSettings.gcashNumber,
                    instruction: settings.gcash_instruction || defaultGcashPaymentSettings.instruction,
                    qrImage: settings.gcash_qr_image || defaultGcashPaymentSettings.qrImage,
                };
                setGcashSettings(resolvedSettings);
                setGcashSettingsForm(resolvedSettings);
            }
        } catch (error) {
            console.error("Dashboard fetch error:", error);
        } finally {
            setDashboardLoading(false);
        }
    };

    // GCash settings are loaded by loadDashboardData from platform_settings.
    useEffect(() => {
        window.localStorage.removeItem(PAYMENT_SETTINGS_STORAGE_KEY);
    }, []);

    function openGcashSettings() {
        setGcashSettingsForm(gcashSettings);
        setIsGcashSettingsOpen(true);
    }

    function closeGcashSettings() {
        setGcashSettingsForm(gcashSettings);
        setIsGcashSettingsOpen(false);
    }

    function handleGcashQrUpload(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        // Reset so re-selecting the same image after an error still triggers onChange.
        event.currentTarget.value = "";
        if (!file) return;

        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
            window.alert("Please select a PNG, JPG, JPEG, or WEBP GCash QR image.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            window.alert("The QR image must be 5 MB or smaller. Please select a smaller image.");
            return;
        }

        // Store a reasonably sized, PNG-based QR image rather than the original
        // full-resolution phone screenshot. Keep edges sharp for QR scanning.
        const fileReader = new FileReader();
        fileReader.onerror = () => window.alert("Unable to read the QR image. Please try again.");
        fileReader.onload = () => {
            const image = new Image();
            image.onerror = () => window.alert("The selected QR image could not be opened.");
            image.onload = () => {
                let scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
                for (let attempt = 0; attempt < 5; attempt++) {
                    const canvas = document.createElement("canvas");
                    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
                    const context = canvas.getContext("2d");
                    if (!context) {
                        window.alert("Image processing is unavailable in this browser.");
                        return;
                    }
                    context.fillStyle = "#FFFFFF";
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.imageSmoothingEnabled = false;
                    context.drawImage(image, 0, 0, canvas.width, canvas.height);
                    const uploadedImage = canvas.toDataURL("image/png");
                    if (uploadedImage.length <= 1_500_000) {
                        setGcashSettingsForm((current) => ({ ...current, qrImage: uploadedImage }));
                        return;
                    }
                    scale *= 0.8;
                }
                window.alert("This QR image is too detailed to process. Please upload a cropped QR image instead of a full-screen screenshot.");
            };
            image.src = String(fileReader.result || "");
        };
        fileReader.readAsDataURL(file);
    }

    async function saveGcashSettings() {
        if(gcashSaveLock.current)return;
        gcashSaveLock.current=true;setGcashSaving(true);
        try {
            const savedSettings: GCashPaymentSettings = {
                accountName: gcashSettingsForm.accountName.trim() || defaultGcashPaymentSettings.accountName,
                gcashNumber: gcashSettingsForm.gcashNumber.trim() || defaultGcashPaymentSettings.gcashNumber,
                instruction: gcashSettingsForm.instruction.trim() || defaultGcashPaymentSettings.instruction,
                qrImage: gcashSettingsForm.qrImage,
            };

            if(!await confirmWorkspaceAction("Save payment settings?","Are you sure you want to update the GCash payment settings?"))return;
            const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
            const response = await fetch(API_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    action: "update_platform_settings",
                    settings: {
                        gcash_account_name: savedSettings.accountName,
                        gcash_number: savedSettings.gcashNumber,
                        gcash_instruction: savedSettings.instruction,
                        gcash_qr_image: savedSettings.qrImage,
                    },
                }),
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                window.alert(error.message || "Unable to save GCash settings.");
                return;
            }

            setGcashSettings(savedSettings);
            setGcashSettingsForm(savedSettings);
            setIsGcashSettingsOpen(false);
        } catch { window.alert("Unable to save GCash settings."); }
        finally { gcashSaveLock.current=false;setGcashSaving(false); }
    }

    if (!authChecked) {
        return (
            <AppShellSkeleton label="Checking admin session">
                <div aria-hidden="true">
                    <div className="border-b border-[#E9E0EF] px-6 py-3">
                        <div className="flex min-h-[48px] flex-col justify-center gap-2">
                            <SkeletonBlock className="h-6 w-48 max-w-full" />
                            <SkeletonBlock className="h-3 w-64 max-w-full" />
                        </div>
                    </div>
                    <div className="space-y-3.5 px-6 py-5">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {[0, 1, 2, 3].map(index => <KpiCardSkeleton key={index} />)}
                        </div>
                        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
                            <ListSkeleton rows={4} />
                            <ListSkeleton rows={4} />
                        </div>
                    </div>
                </div>
            </AppShellSkeleton>
        );
    }

    const totalPlanCount = planDistribution.reduce((acc, curr) => acc + curr.count, 0);

    return (
        <div className="flex min-h-screen bg-[#FFFDF8] font-sans text-[#1A1220]">
            <PlatformAdminSidebar onOpenSettings={openGcashSettings} />

            <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
                <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                    <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3">
                        <div className="min-w-0">
                            <h1 className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-[#1A1220] sm:text-[25px]">Admin Dashboard</h1>
                            <p className="mt-1 text-sm leading-5 text-[#7A6A84]">Overview of your SaaS platform</p>
                        </div>
                    </div>
                </header>

                <section className="flex-1 overflow-y-auto px-6 py-5 font-sans">
                    <div className="mx-auto max-w-none space-y-3.5">

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <TopKpiCard
                                loading={dashboardLoading}
                                title="Active Subscriptions"
                                value={stats.active}
                                icon={<Package size={22} />}
                                iconClass="bg-[#E6F7EE] text-[#16834A]"
                            />
                            <TopKpiCard
                                loading={dashboardLoading}
                                title="Approved Payments"
                                value={stats.approved}
                                icon={<CheckCircle2 size={22} />}
                                iconClass="bg-[#FFF8E8] text-[#A56607]"
                            />
                            <TopKpiCard
                                loading={dashboardLoading}
                                title="Expired Subscriptions"
                                value={stats.expired}
                                icon={<RefreshCw size={22} />}
                                iconClass="bg-[#F1EBFF] text-[#6D35D4]"
                            />
                            <TopKpiCard
                                loading={dashboardLoading}
                                title="Pending Verifications"
                                value={stats.pending}
                                icon={<Clock3 size={22} />}
                                iconClass="bg-[#FFF0F0] text-[#C32F2F]"
                            />
                        </div>

                        <div className="grid gap-3.5 lg:grid-cols-2">
                            <div className="rounded-[16px] border border-[#E6DDF0] bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between gap-3 border-b border-[#EEE8F2] pb-4">
                                    <div className="min-w-0">
                                        <h2 className="break-words text-[16px] font-bold leading-[22px] text-[#1A1220]">Payment Verification</h2>
                                        <p className="mt-0.5 text-[12px] leading-[18px] text-[#806A8C]">Verify GCash proof for new plan approvals</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => router.push('/platform-admin/payments')}
                                        className="shrink-0 rounded-lg border border-[#E6DDF0] bg-[#FAF8FF] px-4 py-2 text-[10px] font-semibold text-[#6D35D4] transition hover:bg-[#F3EEFF]"
                                    >
                                        View all
                                    </button>
                                </div>

                                <div className="mt-4 space-y-3">
                                    {dashboardLoading ? <ListSkeleton rows={3} label="Loading payment requests" /> : paymentRequests.length === 0 && <p className="text-xs text-center text-[#8A7D92] py-4">No pending payments.</p>}
                                    {paymentRequests.slice(0, 4).map((item) => (
                                        <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#E6DDF0] p-3 transition hover:bg-[#FAF8FF]">
                                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F1EBFF] text-xs font-bold text-[#6D35D4]">
                                                {(item.storeName || "ST").substring(0, 2).toUpperCase()}
                                            </span>
                                                <div className="min-w-0">
                                                    <p className="truncate text-[13px] font-semibold leading-5 text-[#30243A]">{item.storeName}</p>
                                                    <p className="truncate text-[10px] font-medium text-[#806A8C]">{item.ownerEmail}</p>
                                                </div>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-3">
                                                <PlanBadge plan={item.requestedPlan} />
                                                <button
                                                    type="button"
                                                    onClick={() => router.push('/platform-admin/payments')}
                                                    className="inline-flex items-center gap-1 rounded-xl bg-[#2B174C] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
                                                >
                                                    <Eye size={13} /> Review
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="rounded-[16px] border border-[#E6DDF0] bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between gap-3 border-b border-[#EEE8F2] pb-4">
                                    <div className="min-w-0">
                                        <h2 className="break-words text-[16px] font-bold leading-[22px] text-[#1A1220]">Renewal Watch</h2>
                                        <p className="mt-0.5 text-[12px] leading-[18px] text-[#806A8C]">Stores expiring within the next 7 days</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => router.push('/platform-admin/subscriptions')}
                                        className="shrink-0 rounded-lg border border-[#E6DDF0] bg-[#FAF8FF] px-4 py-2 text-[10px] font-semibold text-[#6D35D4] transition hover:bg-[#F3EEFF]"
                                    >
                                        View all
                                    </button>
                                </div>

                                <div className="mt-4 space-y-3">
                                    {dashboardLoading ? <ListSkeleton rows={3} label="Loading expiring subscriptions" /> : expiringSubscriptions.length === 0 && <p className="text-xs text-center text-[#8A7D92] py-4">No subscriptions expiring soon.</p>}
                                    {expiringSubscriptions.map((sub, i) => (
                                        <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-[#E6DDF0] p-3 transition hover:bg-[#FAF8FF]">
                                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF8E8] text-xs font-bold text-[#A56607]">
                                                {sub.initials}
                                            </span>
                                                <div className="min-w-0">
                                                    <p className="truncate text-[13px] font-semibold leading-5 text-[#30243A]">{sub.storeName}</p>
                                                    <p className="truncate text-[10px] font-medium text-[#806A8C]">Expires {sub.expirationDate}</p>
                                                </div>
                                            </div>
                                            <span className="shrink-0 rounded-full bg-[#FFF0F0] px-2.5 py-1 text-[10px] font-bold text-[#C32F2F]">
                                            {sub.daysLeft}d left
                                        </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-3.5 lg:grid-cols-2">
                            <div className="rounded-[16px] border border-[#E6DDF0] bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between gap-3 border-b border-[#EEE8F2] pb-4">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F1EBFF] text-[#6D35D4]">
                                            <PieChart size={18} />
                                        </span>
                                        <div className="min-w-0">
                                            <h2 className="break-words text-[16px] font-bold leading-[22px] text-[#1A1220]">Plan Distribution</h2>
                                            <p className="mt-0.5 text-[12px] leading-[18px] text-[#806A8C]">Breakdown of active plans</p>
                                        </div>
                                    </div>
                                    {dashboardLoading ? <SkeletonBlock className="h-5 w-14 shrink-0 rounded-full" /> : <span className="shrink-0 rounded-full bg-[#FAF8FF] px-3 py-1 text-[10px] font-bold text-[#6D35D4]">
                                        {totalPlanCount} total
                                    </span>}
                                </div>

                                <div className="mt-5 space-y-4">
                                    {dashboardLoading && <LinesSkeleton lines={4} label="Loading plan distribution" className="space-y-4" />}
                                    {planDistribution.map((row) => {
                                        const percent = totalPlanCount > 0 ? Math.round((row.count / totalPlanCount) * 100) : 0;
                                        return (
                                            <div key={row.plan}>
                                                <div className="flex items-center justify-between text-[12px]">
                                                    <span className="font-semibold text-[#30243A]">{row.plan}</span>
                                                    <span className="font-bold text-[#1A1220]">
                                                        {row.count} <span className="font-medium text-[#8A7D92]">({percent}%)</span>
                                                    </span>
                                                </div>
                                                <div
                                                    className="mt-1.5 h-2.5 w-full rounded-full"
                                                    style={{ backgroundColor: row.trackColor }}
                                                >
                                                    <div
                                                        className="h-2.5 rounded-full transition-all"
                                                        style={{ width: `${percent}%`, backgroundColor: row.barColor }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="rounded-[16px] border border-[#E6DDF0] bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between gap-3 border-b border-[#EEE8F2] pb-4">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F7EE] text-[#16834A]">
                                            <Activity size={18} />
                                        </span>
                                        <div className="min-w-0">
                                            <h2 className="break-words text-[16px] font-bold leading-[22px] text-[#1A1220]">Recent Activity</h2>
                                            <p className="mt-0.5 text-[12px] leading-[18px] text-[#806A8C]">Latest actions across the platform</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-4 space-y-3">
                                    {dashboardLoading && <ListSkeleton rows={4} label="Loading recent activity" />}
                                    {recentActivity.slice(0, 5).map((item, index) => (
                                        <div key={item.id} className="relative flex gap-3">
                                            <div className="flex flex-col items-center">
                                                <span
                                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ACTIVITY_TONE_STYLE[item.tone].bg} ${ACTIVITY_TONE_STYLE[item.tone].text}`}
                                                >
                                                    {item.icon}
                                                </span>
                                                {index < Math.min(recentActivity.length, 5) - 1 && (
                                                    <span className="mt-1 w-px flex-1 bg-[#EEE8F2]" />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1 pb-3">
                                                <div className="flex items-start justify-between gap-2">
                                                    <p className="truncate text-[13px] font-semibold leading-5 text-[#30243A]">{item.title}</p>
                                                    <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-[#8A7D92]">{item.time}</span>
                                                </div>
                                                <p className="truncate text-[11px] text-[#8A7D92]">{item.detail}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="rounded-[16px] border border-[#E6DDF0] bg-white p-6 shadow-sm">
                            <div className="flex items-center justify-between border-b border-[#EEE8F2] pb-4">
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EBFF] text-[#6D35D4]">
                                    <QrCode size={22} />
                                </span>
                                    <div className="min-w-0">
                                        <h3 className="break-words text-[16px] font-bold leading-[22px] text-[#1A1220]">GCash Platform Payment Settings</h3>
                                        <p className="mt-0.5 text-[12px] leading-[18px] text-[#806A8C]">Owners see these payment details, the admin note, and clear checkout instructions</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={openGcashSettings}
                                    className="inline-flex h-[42px] shrink-0 items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
                                >
                                    <Pencil size={14} /> Edit GCash Settings
                                </button>
                            </div>

                            <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
                                {gcashSettings.qrImage ? (
                                    <img
                                        src={gcashSettings.qrImage}
                                        alt="GCash QR Code"
                                        className="h-28 w-28 rounded-xl border border-[#E6DDF0] bg-[#FAF8FF] p-2 object-contain"
                                    />
                                ) : (
                                    <div className="flex h-28 w-28 flex-col items-center justify-center rounded-xl border border-dashed border-[#D8CDE2] bg-[#FAF8FF] text-center text-[#8A7D92]">
                                        <QrCode size={28} className="text-[#6D35D4]" />
                                        <span className="mt-2 px-2 text-[9px] leading-4">No QR uploaded</span>
                                    </div>
                                )}
                                <div className="space-y-2 text-xs">
                                    <p><span className="font-semibold text-[#8A7D92]">Account Name:</span> <strong className="text-[#1A1220]">{gcashSettings.accountName}</strong></p>
                                    <p><span className="font-semibold text-[#8A7D92]">GCash Number:</span> <strong className="text-[#1A1220]">{gcashSettings.gcashNumber}</strong></p>
                                    <p className="break-words whitespace-pre-wrap"><span className="font-semibold text-[#8A7D92]">Additional Payment Note:</span> <strong className="text-[#1A1220]">{gcashSettings.instruction}</strong></p>
                                </div>
                            </div>
                        </div>

                    </div>
                </section>
            </div>

            {isGcashSettingsOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
                    <div className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-[18px] border border-[#E6DDF0] bg-white p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-[#EEE8F2] pb-4">
                            <h3 className="text-lg font-bold text-[#1A1220]">Edit GCash Details</h3>
                            <button type="button" onClick={closeGcashSettings} className="text-[#806A8C] hover:text-[#1A1220]">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-4 text-xs">
                            <div className="flex items-center gap-4">
                                {gcashSettingsForm.qrImage ? (
                                    <img src={gcashSettingsForm.qrImage} alt="Preview" className="h-20 w-20 rounded-lg border border-[#E6DDF0] p-1 object-contain" />
                                ) : (
                                    <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-[#D8CDE2] bg-[#FAF8FF] text-[#6D35D4]">
                                        <QrCode size={24} />
                                    </div>
                                )}
                                <label className="cursor-pointer rounded-xl border border-[#E6DDF0] bg-[#FAF8FF] px-3.5 py-2 text-xs font-semibold text-[#6D35D4] transition hover:bg-[#F1EBFF]">
                                    Upload New QR
                                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleGcashQrUpload} className="hidden" />
                                </label>
                            </div>

                            <label className="block space-y-1">
                                <span className="font-semibold text-[#1A1220]">Account Name</span>
                                <input
                                    value={gcashSettingsForm.accountName}
                                    onChange={(e) => setGcashSettingsForm((c) => ({ ...c, accountName: e.target.value }))}
                                    className="w-full rounded-xl border border-[#E6DDF0] p-2.5 outline-none transition focus:border-[#2B174C]"
                                />
                            </label>

                            <label className="block space-y-1">
                                <span className="font-semibold text-[#1A1220]">GCash Number</span>
                                <input
                                    value={gcashSettingsForm.gcashNumber}
                                    onChange={(e) => setGcashSettingsForm((c) => ({ ...c, gcashNumber: e.target.value }))}
                                    className="w-full rounded-xl border border-[#E6DDF0] p-2.5 outline-none transition focus:border-[#2B174C]"
                                />
                            </label>

                            <label className="block space-y-1">
                                <span className="font-semibold text-[#1A1220]">Additional Payment Note</span>
                                <textarea
                                    value={gcashSettingsForm.instruction}
                                    onChange={(e) => setGcashSettingsForm((c) => ({ ...c, instruction: e.target.value }))}
                                    rows={3}
                                    placeholder="Enter any special payment instructions for store owners."
                                    className="w-full resize-y rounded-xl border border-[#E6DDF0] p-2.5 outline-none transition focus:border-[#2B174C]"
                                />
                                <p className="text-[11px] leading-4 text-[#8A7D92]">This note appears below the GCash account details. Owners will always see the standard step-by-step payment guide as well.</p>
                            </label>
                        </div>

                        <div className="mt-6 flex justify-end gap-3">
                            <button type="button" onClick={closeGcashSettings} className="rounded-xl border border-[#E6DDF0] px-4 py-2 text-xs font-semibold text-[#7A6A84] hover:bg-[#FAF8FF]">
                                Cancel
                            </button>
                            <button type="button" onClick={saveGcashSettings} disabled={gcashSaving} className="rounded-xl bg-[#2B174C] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#1B0D31]">
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}