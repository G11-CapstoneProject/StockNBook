"use client";

import { useEffect, useMemo, useState } from "react";

import {
    Armchair,
    BarChart3,
    CalendarDays,
    LineChart as LineChartIcon,
    ListChecks,
    Package,
    Receipt,
    Store,
    Tag,
    Trophy,
    Wallet,
} from "lucide-react";

import { ModuleSkeleton } from "@/components/loading/ModuleSkeletons";
import {
    BarChart,
    BarList,
    BuyingTimes,
    C,
    Card,
    ChangeChip,
    Empty,
    ErrorBox,
    ItemInsightSection,
    MonthComparisonSection,
    RentalMonthHeatmap,
    SERIES,
    Segmented,
    ShareBreakdown,
    StatCard,
    StatRow,
    StatStrip,
    Tabs,
    dateRangeText,
    fmt,
    CARD_SHADOW,
    grid,
    inputStyle,
    peso,
    type Change,
} from "./extras";

/* -------------------------------------------------------
 * TYPES
 * ------------------------------------------------------- */

export type AnalyticsRole = "owner" | "manager" | "staff";

export type AnalyticsBranch = {
    id: number;
    name: string;
};

type MonthlyPoint = {
    key: string;
    label: string;
    value: number;
};

type DemandItem = {
    key: string;
    name: string;
    category: string;
    units: number;
    change: Change;
};

type AnalyticsData = {
    success: boolean;
    version: number;
    generatedAt: string;
    hasData: boolean;
    scope: { storeId: number; branchId: number | null; branchName: string; role: AnalyticsRole; isOverall: boolean };
    period: {
        label: string;
        startDate: string;
        endDate: string;
        previousStartDate: string;
        previousEndDate: string;
        previousYearStartDate: string;
        previousYearEndDate: string;
    };
    sales: {
        totalSales: number;
        previousSales: number;
        previousYearSales: number;
        orderCount: number;
        periodChange: Change;
        yearOverYearChange: Change;
        monthlySales: MonthlyPoint[];
        monthlyPreviousYear: MonthlyPoint[];
    };
    products: {
        totalUnits: number;
        categories: { name: string; units: number; change: Change }[];
        products: DemandItem[];
        hourlyDemand: { hour: number; label: string; units: number }[];
        monthlyDemand: MonthlyPoint[];
        highestDemandProducts: DemandItem[];
        lowestDemandProducts: DemandItem[];
        categoryHourly?: { name: string; units: number; peakHour: number; hours: number[] }[];
        weekdayHourly?: { weekday: number; label: string; units: number; hours: number[] }[];
    };
    bookings: {
        totalBookings: number;
        change: Change;
        monthlyBookings: MonthlyPoint[];
        bookingTypes: { name: string; count: number }[];
        /** What is inside each booking, per type (sent by the updated Analytics Lambda). */
        bookingTypeContents?: { name: string; count: number; consumablesOnly: number; consumablesAndRentals: number; rentalsOnly: number; noItems: number }[];
        bookedItems: { name: string; units: number }[];
        totalBookedItemUnits: number;
    };
    rentals: {
        bookingCount: number;
        bookedUnits: number;
        releasedUnits: number;
        returnedUnits: number;
        damagedUnits: number;
        missingUnits: number;
        returnRecords: number;
        topEquipment: { name: string; units: number }[];
        monthlyBookedUnits: MonthlyPoint[];
        equipmentByMonth?: { months: { key: string; label: string }[]; items: { name: string; units: number[]; total: number }[] };
    } | null;
    packages: {
        totalPackageBookings: number;
        packages: { name: string; bookings: number; change: Change }[];
        monthlyPackageBookings: MonthlyPoint[];
        highestDemandPackages: { name: string; bookings: number; change: Change }[];
        lowestDemandPackages: { name: string; bookings: number; change: Change }[];
    };
    branches: {
        branches: { branchId: number; branchName: string; totalSales: number; monthlySales: MonthlyPoint[] }[];
    } | null;
    insights: { section: string; message: string }[];
};

type Period = "month" | "3" | "6" | "12";
type TabId = "sales" | "products" | "bookings" | "compare" | "item";

const TABS: { id: TabId; label: string }[] = [
    { id: "sales", label: "Sales" },
    { id: "products", label: "Products" },
    { id: "bookings", label: "Bookings & rentals" },
    { id: "compare", label: "Compare with last year" },
    { id: "item", label: "Find an item" },
];

const PERIODS: { id: Period; label: string }[] = [
    { id: "month", label: "This month" },
    { id: "3", label: "Last 3 months" },
    { id: "6", label: "Last 6 months" },
    { id: "12", label: "Last 12 months" },
];

/* -------------------------------------------------------
 * HELPERS
 * ------------------------------------------------------- */

function getToken() {
    if (typeof window === "undefined") return "";
    return sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
}

// "Last N months" means the N complete months before this one.
function getLastCompleteMonths(count: number) {
    const now = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" }) + "T00:00:00Z");
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
}

function getThisMonth() {
    const now = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" }) + "T00:00:00Z");
    return {
        startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10),
        endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).toISOString().slice(0, 10),
    };
}

const TAB_KEY = "stocknbook-analytics-tab";

function readSavedTab(): TabId {
    if (typeof window === "undefined") return "sales";
    try {
        const raw = window.localStorage.getItem(TAB_KEY);
        // Bookings and Rentals are one tab now.
        const saved = (raw === "rentals" ? "bookings" : raw) as TabId | null;
        return saved && TABS.some((t) => t.id === saved) ? saved : "sales";
    } catch {
        return "sales";
    }
}

async function fetchAnalytics(period: Period, branchId: number | null): Promise<AnalyticsData> {
    const authToken = getToken();
    if (!authToken) throw new Error("You are signed out. Please sign in again.");
    const dates = period === "month" ? getThisMonth() : getLastCompleteMonths(Number(period));
    const body: Record<string, string | number> = { action: "get_analytics_v2", start_date: dates.startDate, end_date: dates.endDate };
    if (branchId !== null) body.branch_id = branchId;
    const response = await fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(body),
        cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success || payload.version !== 2) {
        throw new Error(payload.error || "Analytics could not be loaded.");
    }
    return payload as AnalyticsData;
}

function peakAndLow(points: MonthlyPoint[]) {
    if (!points.length) return null;
    const sorted = [...points].sort((a, b) => b.value - a.value);
    const latest = points[points.length - 1];
    const before = points.length > 1 ? points[points.length - 2] : null;
    return { best: sorted[0], worst: sorted[sorted.length - 1], latest, before };
}

/* -------------------------------------------------------
 * LOADING
 * ------------------------------------------------------- */

export function AnalyticsLoadingScreen() {
    // Rendered inside the page section, which already provides the standard px-6 py-5 padding.
    return <ModuleSkeleton variant="analytics" />;
}

/* -------------------------------------------------------
 * TABS
 * ------------------------------------------------------- */

const STACK = { display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" } as const;

function SalesTab({ data, isOwner, onPickBranch }: { data: AnalyticsData; isOwner: boolean; onPickBranch: (id: number) => void }) {
    const months = data.sales.monthlySales;
    const lastYear = data.sales.monthlyPreviousYear;
    const summary = months.length > 1 ? peakAndLow(months) : null;
    const branchRows = [...(data.branches?.branches || [])].sort((a, b) => b.totalSales - a.totalSales);
    const branchTotal = branchRows.reduce((sum, b) => sum + b.totalSales, 0);
    const latestUp = summary?.before ? summary.latest.value >= summary.before.value : false;
    return (
        <div style={STACK}>

            <Card icon={<LineChartIcon size={20} />} title="Sales by month" sub="Completed POS sales. The dashed line is the same months last year.">
                {months.some((m) => m.value > 0) ? (
                    <>
                        <BarChart ariaLabel="Sales per month this period and last year" format={peso}
                                  labels={months.map((m) => m.label)} barName="This period" values={months.map((m) => m.value)}
                                  line={lastYear.length === months.length ? lastYear.map((m) => m.value) : undefined} lineName="Last year" />
                        {summary && (
                            <div style={{ marginTop: 14 }}>
                                <StatStrip items={[
                                    { label: "Best month", value: peso(summary.best.value), sub: summary.best.label, tone: "up" },
                                    { label: "Slowest month", value: peso(summary.worst.value), sub: summary.worst.label, tone: "down" },
                                    summary.before && {
                                        label: `${summary.latest.label} vs ${summary.before.label}`,
                                        value: `${latestUp ? "+" : "−"}${peso(Math.abs(summary.latest.value - summary.before.value))}`,
                                        sub: latestUp ? "More than the month before" : "Less than the month before",
                                    },
                                ]} />
                            </div>
                        )}
                    </>
                ) : <Empty>No sales in this period.</Empty>}
            </Card>



            {isOwner && branchRows.length > 1 && (
                <Card
                    icon={<Store size={20} />}
                    title="Sales by branch"
                    sub="Each branch's share of sales. Click a branch to see only that branch."
                >
                    <div style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: 8,
                        marginBottom: 12,
                    }}>
            <span style={{
                fontSize: 26,
                fontWeight: 700,
                color: "#25153D",
                lineHeight: 1.2,
                fontVariantNumeric: "tabular-nums",
            }}>
                {peso(branchTotal)}
            </span>

                        <span style={{
                            fontSize: 12,
                            color: C.muted,
                        }}>
                total sales
            </span>
                    </div>

                    <div style={{ overflowX: "auto" }}>
                        <div style={{ minWidth: 480 }}>
                            {branchRows.map((branch, index) => {
                                const share = branchTotal > 0
                                    ? (branch.totalSales / branchTotal) * 100
                                    : 0;

                                return (
                                    <button
                                        key={branch.branchId}
                                        type="button"
                                        onClick={() => onPickBranch(branch.branchId)}
                                        title={`Show only ${branch.branchName}`}
                                        aria-label={`Show only ${branch.branchName}, ${peso(branch.totalSales)}, ${Math.round(share)} percent of total sales`}
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns:
                                                "minmax(100px, 20%) minmax(80px, 1fr) minmax(100px, 20%) 48px",
                                            alignItems: "center",
                                            gap: 14,
                                            width: "100%",
                                            minHeight: 40,
                                            padding: "8px 4px",
                                            margin: 0,
                                            border: 0,
                                            borderBottom:
                                                index < branchRows.length - 1
                                                    ? "1px solid #EEE7F3"
                                                    : "none",
                                            borderRadius: 0,
                                            background: "transparent",
                                            boxShadow: "none",
                                            cursor: "pointer",
                                            textAlign: "left",
                                            fontFamily: "inherit",
                                            boxSizing: "border-box",
                                        }}
                                    >
                                        {/* Branch name */}
                                        <span style={{
                                            fontSize: 13,
                                            fontWeight: 500,
                                            color: "#2B174C",
                                            lineHeight: 1.4,
                                            overflowWrap: "anywhere",
                                        }}>
                                {branch.branchName}
                            </span>

                                        {/* Sales bar */}
                                        <span
                                            aria-hidden="true"
                                            style={{
                                                display: "block",
                                                width: "100%",
                                                height: 9,
                                                background: "#E9DFF4",
                                                borderRadius: 999,
                                                overflow: "hidden",
                                            }}
                                        >
                                <span style={{
                                    display: "block",
                                    height: "100%",
                                    width: `${Math.min(100, Math.max(0, share))}%`,
                                    background: "#6C3AD6",
                                    borderRadius: 999,
                                }} />
                            </span>

                                        {/* Sales amount */}
                                        <span style={{
                                            fontSize: 13,
                                            fontWeight: 700,
                                            color: "#25153D",
                                            textAlign: "right",
                                            whiteSpace: "nowrap",
                                            fontVariantNumeric: "tabular-nums",
                                        }}>
                                {peso(branch.totalSales)}
                            </span>

                                        {/* Percentage */}
                                        <span style={{
                                            display: "block",
                                            padding: "3px 0",
                                            borderRadius: 999,
                                            background: "#F0E9FF",
                                            color: "#5A35A5",
                                            fontSize: 11,
                                            fontWeight: 600,
                                            textAlign: "center",
                                            lineHeight: "16px",
                                        }}>
                                {Math.round(share)}%
                            </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </Card>
            )}

        </div>
    );
}

function ProductsTab({ data }: { data: AnalyticsData }) {
    const [category, setCategory] = useState("All");
    const [view, setView] = useState<"best" | "slow">("best");
    const products = useMemo(
        () => data.products.products.filter((p) => category === "All" || p.category === category),
        [data, category]
    );
    const ranked = view === "best" ? products.slice(0, 10) : [...products].reverse().slice(0, 10);
    return (
        <div style={STACK}>
            <div style={grid(340, 16)}>
                <Card icon={<Trophy size={20} />} title="Best and slowest sellers"
                      sub={view === "slow" ? "Only products with at least one sale. Low sales can also mean the item was out of stock." : "Units sold. The % compares with the period before."}
                      action={<Segmented label="Show" value={view} onChange={setView} options={[{ id: "best", label: "Best" }, { id: "slow", label: "Slowest" }]} />}>
                    <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...inputStyle, width: "100%", marginBottom: 12 }}>
                        <option value="All">All categories</option>
                        {data.products.categories.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                    </select>
                    <BarList format={(v) => `${fmt(v)} units`} empty="No sales in this category."
                             items={ranked.map((p) => ({ key: p.key, name: p.name, value: p.units, extra: <ChangeChip change={p.change} compact /> }))} />
                </Card>
                <Card icon={<Tag size={20} />} tone="blue" title="Categories" sub="Units sold. The % compares with the period before.">
                    <BarList format={(v) => `${fmt(v)} units`} color={SERIES[3]}
                             items={data.products.categories.slice(0, 10).map((c) => ({ name: c.name, value: c.units, extra: <ChangeChip change={c.change} compact /> }))} />
                </Card>
            </div>
            <BuyingTimes categoryHourly={data.products.categoryHourly} weekdayHourly={data.products.weekdayHourly} />
        </div>
    );
}

/** Bookings and the rental items they include, in one tab. */
function BookingsTab({ data }: { data: AnalyticsData }) {
    const packages = data.packages.packages;
    const rentals = data.rentals;
    const monthly = data.bookings.monthlyBookings;
    const problems = rentals ? rentals.damagedUnits + rentals.missingUnits : 0;
    // Only two types are shown, like the Bookings page: older "rental" bookings are Custom (rentals only).
    const typeTotals = new Map<string, number>();
    data.bookings.bookingTypes.forEach((t) => {
        const name = /package/i.test(t.name) ? "Package" : "Custom";
        typeTotals.set(name, (typeTotals.get(name) || 0) + t.count);
    });
    const contents = data.bookings.bookingTypeContents;
    const bookingTypes = [...typeTotals.entries()].map(([name, value]) => ({
        name, value, detail: !contents && name === "Custom" ? "Includes rentals-only bookings" : undefined,
    })).sort((a, b) => b.value - a.value);
    // Same labels as the Bookings page.
    const insideColumns = [
        { key: "consumablesOnly", label: "Consumables only" },
        { key: "consumablesAndRentals", label: "Consumables + Rentals" },
        { key: "rentalsOnly", label: "Rentals only" },
    ] as const;
    return (
        <div style={STACK}>

            <Card icon={<CalendarDays size={20} />} title="Bookings by month" sub={`Accepted bookings, counted on the event date. ${fmt(data.packages.totalPackageBookings)} of ${fmt(data.bookings.totalBookings)} were packages · ${fmt(data.bookings.totalBookedItemUnits)} items booked.`}>
                {monthly.some((m) => m.value > 0) ? (
                    <BarChart ariaLabel="Bookings per month" labels={monthly.map((m) => m.label)} barName="All bookings" values={monthly.map((m) => m.value)}
                              line={data.packages.monthlyPackageBookings.length === monthly.length ? data.packages.monthlyPackageBookings.map((m) => m.value) : undefined}
                              lineName="Package bookings" lineColor={SERIES[2]} lineDashed={false} />
                ) : <Empty>No bookings in this period.</Empty>}
            </Card>

            <div style={grid(340, 16)}>
                <Card icon={<Package size={20} />} title="Popular packages" sub="The % compares with the period before.">
                    <BarList format={(v) => `${fmt(v)} booked`} empty="No package bookings in this period."
                             items={packages.slice(0, 8).map((p) => ({ name: p.name, value: p.bookings, extra: <ChangeChip change={p.change} compact /> }))} />
                </Card>
                <Card icon={<ListChecks size={20} />} tone="blue" title="Booking types" sub="Package or Custom (Build Your Own), the same two types as the Bookings page.">
                    {bookingTypes.length ? (
                        <>
                            <ShareBreakdown total={fmt(bookingTypes.reduce((sum, t) => sum + t.value, 0))} totalLabel="bookings" items={bookingTypes} />
                            {contents && contents.length > 0 && (
                                <div style={{ marginTop: 14 }}>
                                    <p style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 600, color: C.ink }}>What&apos;s inside</p>
                                    <div style={{ overflowX: "auto" }}>
                                        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 380 }}>
                                            <thead>
                                            <tr>
                                                <th scope="col" style={{ textAlign: "left", padding: "8px 8px 8px 0", fontSize: 12, fontWeight: 600, color: C.muted }}>Type</th>
                                                {insideColumns.map((c) => (
                                                    <th key={c.key} scope="col" style={{ textAlign: "right", padding: "8px 0 8px 8px", fontSize: 12, fontWeight: 600, color: C.muted, whiteSpace: "nowrap" }}>{c.label}</th>
                                                ))}
                                            </tr>
                                            </thead>
                                            <tbody>
                                            {contents.map((t) => (
                                                <tr key={t.name}>
                                                    <th scope="row" style={{ textAlign: "left", padding: "9px 8px 9px 0", fontSize: 13, fontWeight: 600, color: "#25153D", borderTop: `1px solid ${C.track}` }}>{t.name}</th>
                                                    {insideColumns.map((c) => (
                                                        <td key={c.key} style={{ textAlign: "right", padding: "9px 0 9px 8px", fontSize: 13, borderTop: `1px solid ${C.track}`,
                                                            color: t[c.key] ? "#25153D" : C.muted, fontWeight: t[c.key] ? 600 : 400 }}>{t[c.key] ? fmt(t[c.key]) : "–"}</td>
                                                    ))}
                                                </tr>
                                            ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {contents.some((t) => t.noItems > 0) && (
                                        <p style={{ margin: "6px 0 0", fontSize: 12, color: C.muted }}>
                                            {fmt(contents.reduce((sum, t) => sum + t.noItems, 0))} booking(s) have no items listed yet.
                                        </p>
                                    )}
                                </div>
                            )}
                        </>
                    ) : <Empty>No bookings in this period.</Empty>}
                </Card>
            </div>

            {rentals ? (
                <>
                    <RentalMonthHeatmap data={rentals.equipmentByMonth} />
                    <Card icon={<Armchair size={20} />} tone="amber" title="Most booked rental items" sub={`${fmt(rentals.bookingCount)} bookings with rental items.`}>
                        <div style={{ marginBottom: 16 }}>
                            <StatStrip mid items={[
                                { label: "Units booked", value: fmt(rentals.bookedUnits) },
                                { label: "Units sent out", value: fmt(rentals.releasedUnits) },
                                { label: "Units returned", value: fmt(rentals.returnedUnits) },
                                { label: "Damaged or missing", value: fmt(problems), tone: problems ? "down" : undefined,
                                    sub: problems ? `${fmt(rentals.damagedUnits)} damaged · ${fmt(rentals.missingUnits)} missing` : "None" },
                            ]} />
                        </div>
                        <BarList format={(v) => `${fmt(v)} units`} empty="No rental bookings in this period."
                                 items={rentals.topEquipment.slice(0, 10).map((e) => ({ name: e.name, value: e.units }))} />
                    </Card>
                </>
            ) : <Empty>No rental records in this period.</Empty>}
        </div>
    );
}

/* -------------------------------------------------------
 * PAGE
 * ------------------------------------------------------- */

export function AnalyticsWorkspace({
                                       role,
                                       assignedBranch = "",
                                       ownerBranches = [],
                                       ownerBranchesLoading = false,
                                   }: {
    role: AnalyticsRole;
    assignedBranch?: string;
    ownerBranches?: AnalyticsBranch[];
    ownerBranchesLoading?: boolean;
}) {
    const isOwner = role === "owner";
    const [branchId, setBranchId] = useState<number | null>(null);
    const [period, setPeriod] = useState<Period>("12");
    const [reloadTick, setReloadTick] = useState(0);
    // The tab list only shows after data loads (in the browser), so reading the saved tab here is safe.
    const [tab, setTab] = useState<TabId>(readSavedTab);

    // State changes only when a response arrives; "loading" means the shown data is not for the current filters.
    const scopeBranch = isOwner ? branchId : null;
    const requestKey = `${period}|${scopeBranch ?? "all"}|${reloadTick}`;
    const [result, setResult] = useState<{ key: string; data: AnalyticsData | null; period: Period; error: string }>({ key: "", data: null, period: "12", error: "" });
    const data = result.data;
    const loadedPeriod = result.period;
    const loading = result.key !== requestKey;
    const error = loading ? "" : result.error;
    const reload = () => setReloadTick((t) => t + 1);
    const changeTab = (next: TabId) => {
        setTab(next);
        try { window.localStorage.setItem(TAB_KEY, next); } catch { /* saving the tab is optional */ }
    };

    useEffect(() => {
        let cancelled = false;
        fetchAnalytics(period, scopeBranch)
            .then((payload) => { if (!cancelled) setResult({ key: requestKey, data: payload, period, error: "" }); })
            .catch((err) => {
                if (!cancelled) setResult((r) => ({ ...r, key: requestKey, error: err instanceof Error ? err.message : "Analytics could not be loaded." }));
            });
        return () => { cancelled = true; };
    }, [period, scopeBranch, requestKey]);

    // Other screens can ask Analytics to reload.
    useEffect(() => {
        const onRefresh = () => setReloadTick((t) => t + 1);
        window.addEventListener("stocknbook-refresh-analytics", onRefresh);
        return () => window.removeEventListener("stocknbook-refresh-analytics", onRefresh);
    }, []);

    const scopeName = isOwner
        ? (branchId === null ? "All branches" : ownerBranches.find((b) => b.id === branchId)?.name || data?.scope.branchName || "Branch")
        : assignedBranch || data?.scope.branchName || "Your branch";
    const topProduct = data?.products.products[0];
    const sameComparison = Boolean(data && data.period.previousStartDate === data.period.previousYearStartDate);

    return (
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)", color: C.ink }}>
            {/* Filters */}
            <section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12, border: `1px solid ${C.line}`, borderRadius: 16, background: "#fff", padding: "12px 16px", boxShadow: CARD_SHADOW }}>
                <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: C.ink }}>{scopeName}</p>
                    <p aria-live="polite" style={{ margin: "2px 0 0", fontSize: 13, color: C.muted }}>
                        {data ? dateRangeText(data.period.startDate, data.period.endDate) : "Loading…"}
                        {data && loadedPeriod === "month" ? " · month not over yet" : ""}
                        {loading && data ? " · updating…" : ""}
                    </p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 8 }}>
                    {isOwner && (
                        <label style={{ display: "grid", gap: 4, gridTemplateColumns: "minmax(0, 1fr)", fontSize: 12, fontWeight: 600, color: C.text }}>
                            Branch
                            <select value={branchId ?? ""} disabled={ownerBranchesLoading} style={inputStyle}
                                    onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : null)}>
                                <option value="">All branches</option>
                                {ownerBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </label>
                    )}
                    <label style={{ display: "grid", gap: 4, gridTemplateColumns: "minmax(0, 1fr)", fontSize: 12, fontWeight: 600, color: C.text }}>
                        Period
                        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} style={inputStyle}>
                            {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>
                    </label>
                </div>
            </section>

            {error && <ErrorBox message={error} onRetry={reload} />}

            {!data && loading && <AnalyticsLoadingScreen />}

            {data && (
                <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)", opacity: loading ? 0.6 : 1, transition: "opacity 150ms" }}>
                    {/* At a glance */}
                    <StatRow>
                        <StatCard icon={<Wallet size={22} />} tone="green" title="Sales" value={peso(data.sales.totalSales)}
                                  sub={<><ChangeChip change={data.sales.yearOverYearChange} compact /> vs same period last year</>} />
                        <StatCard icon={<Receipt size={22} />} tone="blue" title="Orders" value={fmt(data.sales.orderCount)}
                                  sub={data.sales.orderCount ? `${peso(data.sales.totalSales / data.sales.orderCount)} per order` : "No orders"} />
                        <StatCard icon={<BarChart3 size={22} />} title="Units sold" value={fmt(data.products.totalUnits)}
                                  sub={topProduct ? <>Top: <span title={topProduct.name}>{topProduct.name}</span></> : "No sales"} />
                        <StatCard icon={<CalendarDays size={22} />} tone="amber" title="Bookings" value={fmt(data.bookings.totalBookings)}
                                  sub={<><ChangeChip change={data.bookings.change} compact /> vs {sameComparison ? "last year" : "the period before"}</>} />
                    </StatRow>

                    {!data.hasData && <Empty>No sales or bookings in this period yet. Try a longer period.</Empty>}

                    <div>
                        <Tabs label="Analytics sections" idPrefix="analytics" tabs={TABS} value={tab} onChange={changeTab} />
                        <div id="analytics-panel" role="tabpanel" aria-labelledby={`analytics-tab-${tab}`} style={{ paddingTop: 16 }}>
                            {tab === "sales" && <SalesTab data={data} isOwner={isOwner} onPickBranch={(id) => setBranchId(id)} />}
                            {tab === "products" && <ProductsTab data={data} />}
                            {tab === "bookings" && <BookingsTab data={data} />}
                            {tab === "compare" && <MonthComparisonSection branchId={isOwner ? branchId : null} />}
                            {tab === "item" && <ItemInsightSection branchId={isOwner ? branchId : null} popular={data.products.products.slice(0, 4).map((p) => p.name)} />}
                        </div>
                    </div>

                    <p style={{ margin: 0, textAlign: "right", fontSize: 12, color: C.muted }}>
                        Updated {new Date(data.generatedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}
                    </p>
                </div>
            )}
        </div>
    );
}