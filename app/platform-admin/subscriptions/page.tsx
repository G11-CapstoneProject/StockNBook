"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import PlatformAdminSidebar from "../dashboard/PlatformAdminSidebar";
import {
    AdminHeader,
    AdminPageShell,
    AdminSection,
    AvatarBadge,
    Card,
    GhostButton,
    KpiTile,
    Modal,
    PlanBadge,
    PrimaryButton,
    SearchInput,
    SelectFilter,
    StatusPill,
} from "../_components/AdminUI";
import { TableSkeleton } from "@/components/loading/ModuleSkeletons";
import {
    Building2,
    CalendarDays,
    CheckCircle2,
    Clock3,
    Eye,
    RefreshCw,
    Store,
    Users,
    XCircle,
} from "lucide-react";

interface StoreSubscription {
    id: number;
    store_name: string;
    owner_name: string | null;
    email: string;
    status: string;
    store_status: string;
    signup_date: string | null;
    subscription_id: number | null;
    plan_id: number | null;
    plan_name: string;
    subscription_status: string;
    started_at: string | null;
    expires_at: string | null;
    auto_renew: boolean;
    lifetime_paid: number;
}

interface UsageItem {
    label: string;
    current: number;
    limit: number | string;
    percent: number;
}

interface StorePlanDetails {
    plan_name: string;
    features: { label: string; enabled: boolean }[];
    usage: UsageItem[];
}

function getStoredToken() {
    if (typeof window === "undefined") return "";
    return sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
}

async function adminRequest(
    token: string,
    action: string,
    extra: Record<string, unknown> = {},
) {
    const response = await fetch("/api/subscription-admin", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, ...extra }),
        cache: "no-store",
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(body.message || body.error || "Unable to load subscription information.");
    }
    return body;
}

function statusTone(status: string): "green" | "gold" | "red" | "neutral" {
    switch (String(status || "").toUpperCase()) {
        case "ACTIVE":
            return "green";
        case "EXPIRING":
            return "gold";
        case "EXPIRED":
        case "CANCELLED":
            return "red";
        default:
            return "neutral";
    }
}

function formatDate(value: string | null | undefined) {
    if (!value) return "—";

    const dateOnly = String(value).slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
    const date = match
        ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
        : new Date(String(value));

    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function formatPeso(value: number) {
    return `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function storeInitials(name: string) {
    return String(name || "ST")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0] || "")
        .join("")
        .toUpperCase() || "ST";
}

export default function SubscriptionsPage() {
    const router = useRouter();
    const [stores, setStores] = useState<StoreSubscription[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [selectedStore, setSelectedStore] = useState<StoreSubscription | null>(null);
    const [details, setDetails] = useState<StorePlanDetails | null>(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [detailsError, setDetailsError] = useState("");

    const loadStores = useCallback(async (token: string) => {
        setLoading(true);
        setError("");
        try {
            // list_stores is the Platform Admin endpoint. It returns all registered
            // stores, including stores currently using the default Starter plan.
            const body = await adminRequest(token, "list_stores");
            setStores(Array.isArray(body.stores) ? body.stores : []);
        } catch (loadError) {
            setError(
                loadError instanceof Error
                    ? loadError.message
                    : "Unable to load subscriptions.",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const token = getStoredToken();
        const role = (sessionStorage.getItem("role") || localStorage.getItem("role") || "").toUpperCase();

        if (!token || role !== "PLATFORM_ADMIN") {
            router.replace("/");
            setLoading(false);
            return;
        }

        void loadStores(token);
    }, [loadStores, router]);

    const filteredStores = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();

        return stores.filter((store) => {
            const matchesQuery = !normalizedQuery ||
                String(store.store_name || "").toLowerCase().includes(normalizedQuery) ||
                String(store.owner_name || "").toLowerCase().includes(normalizedQuery) ||
                String(store.email || "").toLowerCase().includes(normalizedQuery);
            const matchesStatus = statusFilter === "ALL" ||
                String(store.status || store.subscription_status || "").toUpperCase() === statusFilter;

            return matchesQuery && matchesStatus;
        });
    }, [stores, query, statusFilter]);

    const counts = useMemo(() => ({
        total: stores.length,
        active: stores.filter((store) => String(store.status).toUpperCase() === "ACTIVE").length,
        expiring: stores.filter((store) => String(store.status).toUpperCase() === "EXPIRING").length,
        expired: stores.filter((store) => ["EXPIRED", "CANCELLED"].includes(String(store.status).toUpperCase())).length,
    }), [stores]);

    async function openStoreDetails(store: StoreSubscription) {
        setSelectedStore(store);
        setDetails(null);
        setDetailsError("");
        setDetailsLoading(true);

        try {
            const token = getStoredToken();
            if (!token) throw new Error("Your administrator session has expired. Please sign in again.");
            const body = await adminRequest(token, "get_store_plan_details", { store_id: store.id });
            setDetails(body as StorePlanDetails);
        } catch (detailError) {
            setDetailsError(
                detailError instanceof Error
                    ? detailError.message
                    : "Unable to load this store's plan and usage details.",
            );
        } finally {
            setDetailsLoading(false);
        }
    }

    function closeStoreDetails() {
        setSelectedStore(null);
        setDetails(null);
        setDetailsError("");
    }

    async function refreshStores() {
        const token = getStoredToken();
        if (!token) {
            router.replace("/");
            return;
        }
        await loadStores(token);
    }

    return (
        <div className="flex min-h-screen bg-[#FFFDF8] font-sans text-[#1A1220]">
            <PlatformAdminSidebar onOpenSettings={() => {}} />

            <AdminPageShell>
                <AdminHeader
                    title="Subscriptions"
                    subtitle="Monitor registered stores, their current plans, subscription status, and usage."
                    action={
                        <PrimaryButton onClick={refreshStores} disabled={loading}>
                            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                            Refresh
                        </PrimaryButton>
                    }
                />

                <AdminSection>
                    {error && (
                        <div className="mb-3 rounded-xl border border-[#F0B9B9] bg-[#FFF0F0] px-4 py-3 text-xs font-medium text-[#C32F2F]">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <KpiTile
                            label="Total registered stores"
                            value={loading ? "—" : counts.total}
                            icon={<Store />}
                            tintBg="bg-[#F1EBFF]"
                            tintText="text-[#6D35D4]"
                        />
                        <KpiTile
                            label="Active subscriptions"
                            value={loading ? "—" : counts.active}
                            icon={<CheckCircle2 />}
                            tintBg="bg-[#E6F7EE]"
                            tintText="text-[#16834A]"
                        />
                        <KpiTile
                            label="Expiring within 7 days"
                            value={loading ? "—" : counts.expiring}
                            icon={<Clock3 />}
                            tintBg="bg-[#FFF8E8]"
                            tintText="text-[#A56607]"
                        />
                        <KpiTile
                            label="Expired / cancelled"
                            value={loading ? "—" : counts.expired}
                            icon={<CalendarDays />}
                            tintBg="bg-[#FFF0F0]"
                            tintText="text-[#C32F2F]"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-[1_1_240px]">
                            <SearchInput
                                value={query}
                                onChange={setQuery}
                                placeholder="Search store, owner, or email..."
                            />
                        </div>
                        <SelectFilter
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={["ALL", "ACTIVE", "EXPIRING", "EXPIRED", "CANCELLED"]}
                        />
                        <div className="ml-auto text-[11px] text-[#8A7D92]">
                            {loading ? "Loading stores..." : `${filteredStores.length} of ${stores.length} stores`}
                        </div>
                    </div>

                    <Card className="overflow-hidden p-0">
                        {loading ? (
                            <TableSkeleton bare rows={6} columns={6} label="Loading subscriptions" />
                        ) : (
                            <>
                                <div className="hidden md:block">
                                    <table className="w-full table-fixed text-left text-xs">
                                        <thead>
                                        <tr className="border-b border-[#EEE8F2] text-[10px] uppercase tracking-wide text-[#8A7D92]">
                                            <th className="w-[31%] px-5 py-3 font-semibold">Store / Owner</th>
                                            <th className="w-[15%] px-3 py-3 font-semibold">Current plan</th>
                                            <th className="w-[14%] px-3 py-3 font-semibold">Status</th>
                                            <th className="w-[16%] px-3 py-3 font-semibold">Expiration</th>
                                            <th className="w-[14%] px-3 py-3 font-semibold">Lifetime paid</th>
                                            <th className="w-[10%] px-3 py-3 text-right font-semibold">Action</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {filteredStores.map((store) => (
                                            <tr key={store.id} className="border-b border-[#F3EFE3] transition last:border-0 hover:bg-[#FAF8FF]">
                                                <td className="px-5 py-4">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <AvatarBadge initials={storeInitials(store.store_name)} bg="bg-[#F1EBFF]" text="text-[#6D35D4]" />
                                                        <div className="min-w-0">
                                                            <p className="truncate text-[13px] font-semibold leading-5 text-[#30243A]">{store.store_name}</p>
                                                            <p className="truncate text-[10px] text-[#806A8C]">{store.owner_name || "Store owner"} · {store.email}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-4">
                                                    <PlanBadge plan={store.plan_name as any} />
                                                </td>
                                                <td className="px-3 py-4">
                                                    <StatusPill label={String(store.status || "ACTIVE").toUpperCase()} tone={statusTone(store.status)} />
                                                </td>
                                                <td className="px-3 py-4 text-[11px] text-[#4B3E55]">{formatDate(store.expires_at)}</td>
                                                <td className="px-3 py-4 text-[11px] font-semibold tabular-nums text-[#4B3E55]">{formatPeso(store.lifetime_paid)}</td>
                                                <td className="px-3 py-4 text-right">
                                                    <PrimaryButton onClick={() => void openStoreDetails(store)}>
                                                        <Eye size={12} /> Details
                                                    </PrimaryButton>
                                                </td>
                                            </tr>
                                        ))}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="divide-y divide-[#F3EFE3] md:hidden">
                                    {filteredStores.map((store) => (
                                        <div key={store.id} className="space-y-3 p-4">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <AvatarBadge initials={storeInitials(store.store_name)} bg="bg-[#F1EBFF]" text="text-[#6D35D4]" />
                                                <div className="min-w-0 flex-1">
                                                    <p className="break-words text-sm font-semibold text-[#30243A]">{store.store_name}</p>
                                                    <p className="break-all text-[10px] text-[#806A8C]">{store.owner_name || "Store owner"} · {store.email}</p>
                                                </div>
                                                <StatusPill label={String(store.status || "ACTIVE").toUpperCase()} tone={statusTone(store.status)} />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 text-[11px]">
                                                <div>
                                                    <p className="text-[#8A7D92]">Plan</p>
                                                    <div className="mt-1"><PlanBadge plan={store.plan_name as any} /></div>
                                                </div>
                                                <div>
                                                    <p className="text-[#8A7D92]">Expiration</p>
                                                    <p className="mt-1 font-semibold text-[#4B3E55]">{formatDate(store.expires_at)}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[#8A7D92]">Lifetime paid</p>
                                                    <p className="mt-1 font-semibold text-[#4B3E55]">{formatPeso(store.lifetime_paid)}</p>
                                                </div>
                                                <div className="flex items-end justify-end">
                                                    <PrimaryButton onClick={() => void openStoreDetails(store)}>
                                                        <Eye size={12} /> View details
                                                    </PrimaryButton>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {filteredStores.length === 0 && (
                                    <div className="px-6 py-12 text-center text-xs text-[#8A7D92]">
                                        No stores match the selected search or status filter.
                                    </div>
                                )}
                            </>
                        )}
                    </Card>
                </AdminSection>
            </AdminPageShell>

            {selectedStore && (
                <Modal
                    title={selectedStore.store_name}
                    subtitle={`${selectedStore.owner_name || "Store owner"} · ${selectedStore.email}`}
                    onClose={closeStoreDetails}
                    maxWidth="max-w-2xl"
                >
                    <div className="space-y-4 text-xs">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div className="rounded-xl bg-[#FAF8FF] p-3">
                                <p className="text-[10px] text-[#8A7D92]">Current plan</p>
                                <p className="mt-1 font-bold text-[#30243A]">{details?.plan_name || selectedStore.plan_name || "Starter"}</p>
                            </div>
                            <div className="rounded-xl bg-[#FAF8FF] p-3">
                                <p className="text-[10px] text-[#8A7D92]">Subscription status</p>
                                <div className="mt-1"><StatusPill label={String(selectedStore.status || "ACTIVE").toUpperCase()} tone={statusTone(selectedStore.status)} /></div>
                            </div>
                            <div className="rounded-xl bg-[#FAF8FF] p-3">
                                <p className="text-[10px] text-[#8A7D92]">Store status</p>
                                <p className="mt-1 font-bold text-[#30243A]">{String(selectedStore.store_status || "UNKNOWN").toUpperCase()}</p>
                            </div>
                            <div className="rounded-xl bg-[#FAF8FF] p-3">
                                <p className="text-[10px] text-[#8A7D92]">Lifetime paid</p>
                                <p className="mt-1 font-bold text-[#30243A]">{formatPeso(selectedStore.lifetime_paid)}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#EEE8F2] p-3 sm:grid-cols-3">
                            <div>
                                <p className="text-[10px] text-[#8A7D92]">Subscription started</p>
                                <p className="mt-1 font-semibold text-[#30243A]">{formatDate(selectedStore.started_at)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-[#8A7D92]">Expiration date</p>
                                <p className="mt-1 font-semibold text-[#30243A]">{formatDate(selectedStore.expires_at)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-[#8A7D92]">Auto-renew</p>
                                <p className="mt-1 font-semibold text-[#30243A]">{selectedStore.auto_renew ? "Enabled" : "Disabled"}</p>
                            </div>
                        </div>

                        {detailsLoading && (
                            <div className="rounded-xl border border-[#EEE8F2] p-4 text-center text-xs text-[#806A8C]">
                                Loading plan and usage details...
                            </div>
                        )}

                        {detailsError && (
                            <div className="rounded-xl border border-[#F0B9B9] bg-[#FFF0F0] px-4 py-3 text-xs text-[#C32F2F]">
                                {detailsError}
                            </div>
                        )}

                        {details && !detailsLoading && (
                            <>
                                <section>
                                    <div className="mb-3 flex items-center gap-2">
                                        <Building2 size={14} className="text-[#6D35D4]" />
                                        <h3 className="font-bold text-[#30243A]">Plan usage</h3>
                                    </div>
                                    <div className="space-y-3 rounded-xl border border-[#EEE8F2] p-4">
                                        {details.usage.map((item) => (
                                            <div key={item.label}>
                                                <div className="mb-1 flex items-center justify-between gap-3">
                                                    <span className="text-[11px] text-[#4B3E55]">{item.label}</span>
                                                    <strong className="shrink-0 text-[11px] tabular-nums text-[#30243A]">{item.current.toLocaleString("en-PH")} / {item.limit}</strong>
                                                </div>
                                                <div className="h-2 overflow-hidden rounded-full bg-[#F1EEF5]">
                                                    <div
                                                        className="h-full rounded-full bg-[#6D35D4] transition-all"
                                                        style={{ width: `${Math.max(0, Math.min(100, Number(item.percent) || 0))}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </section>

                                <section>
                                    <div className="mb-3 flex items-center gap-2">
                                        <Users size={14} className="text-[#6D35D4]" />
                                        <h3 className="font-bold text-[#30243A]">Plan features</h3>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {details.features.map((feature) => (
                                            <div key={feature.label} className="flex items-start gap-2 rounded-lg bg-[#FAF8FF] px-3 py-2.5">
                                                {feature.enabled
                                                    ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#16834A]" />
                                                    : <XCircle size={14} className="mt-0.5 shrink-0 text-[#A69BAE]" />}
                                                <span className="text-[11px] leading-4 text-[#4B3E55]">{feature.label}</span>
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            </>
                        )}

                        <div className="flex justify-end border-t border-[#EEE8F2] pt-3">
                            <GhostButton onClick={closeStoreDetails}>Close</GhostButton>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
