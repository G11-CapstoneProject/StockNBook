"use client";

// Owner Bookings: an all-branches summary of booking sales.
// Trends, averages and forecasts live in Analytics & Forecasting; this page answers
// "how much did each branch sell, how much is collected, and what gets booked?"
// Owners see totals per branch, not individual customer bookings.
// New layout pieces use inline styles so they never depend on newly generated Tailwind classes.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
    BadgeCheck,
    Building2,
    Calculator,
    CalendarDays,
    CircleDollarSign,
    Gift,
    Info,
    RefreshCw,
    Wallet,
    X,
} from "lucide-react";
import { ModuleSkeleton } from "@/components/loading/ModuleSkeletons";
import {
    Booking,
    dateKey,
    getAmountPaid,
    getBalance,
    getBookingTypeDisplay,
    getBranchGroupName,
    getTotalPrice,
    normalizeBooking,
    normalizeBookingStatus,
    peso,
} from "./_shared";

type Period = "month" | "year" | "all";

// A booking counts as a sale once its down payment is paid (Confirmed or later).
const SALES_STATUSES = new Set(["Confirmed", "Preparing", "Released", "Return Inspection", "Pending Settlement", "Completed"]);
const ACTIVE_STATUSES = new Set(["Confirmed", "Preparing", "Released", "Return Inspection", "Pending Settlement"]);
const PERIOD_LABEL: Record<Period, string> = { month: "This month", year: "This year", all: "All time" };
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Summary = { count: number; sales: number; collected: number; toCollect: number; cancelled: number; decided: number };

const statusOf = (b: Booking) => String(normalizeBookingStatus(b.status) ?? b.status ?? "");
const refundedOf = (b: Booking) => {
    const raw = b as Booking & { amountRefunded?: unknown; amount_refunded?: unknown };
    return Number(raw.amountRefunded ?? raw.amount_refunded ?? 0) || 0;
};

// Sales = Collected + To Collect.
function summarize(list: Booking[]): Summary {
    const s: Summary = { count: list.length, sales: 0, collected: 0, toCollect: 0, cancelled: 0, decided: 0 };
    for (const b of list) {
        const status = statusOf(b);
        const received = Math.max(0, getAmountPaid(b) - refundedOf(b));
        if (SALES_STATUSES.has(status)) {
            s.sales += getTotalPrice(b);
            s.collected += received;
            if (ACTIVE_STATUSES.has(status)) s.toCollect += getBalance(b);
        } else if (status === "Cancelled") {
            // Money kept after a cancellation (e.g. the down payment) is a sale that is already collected.
            s.sales += received;
            s.collected += received;
        }
        if (status === "Cancelled") s.cancelled += 1;
        // Cancellation rate counts every booking except ones the store rejected.
        if (status !== "Rejected") s.decided += 1;
    }
    return s;
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function formatCurrentDateTime(value: Date) {
    const dateLabel = value.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const timeLabel = value.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
    return `${dateLabel} | ${timeLabel}`;
}

type BookingKpiKey = "sales" | "collected" | "toCollect" | "cancellation";
type BookingKpiCard = {
    key: BookingKpiKey;
    title: string;
    value: string;
    note: string;
    tip: string;
    icon: ReactNode;
    tone: string;
    surface: string;
};
type BookingKpiDetail = {
    formula: string;
    equation: string;
    unit: "currency" | "count";
    items: [string, number][];
    description: string;
};

// Use the same scoped records and summary helper as the dashboard cards.
// The modal is explanatory only; it does not redefine or change the KPIs.
function getBookingKpiDetail(key: BookingKpiKey, scoped: Booking[], totals: Summary): BookingKpiDetail {
    const confirmed = summarize(scoped.filter(b => SALES_STATUSES.has(statusOf(b))));
    const cancelled = summarize(scoped.filter(b => statusOf(b) === "Cancelled"));
    const count = (value: number) => value.toLocaleString("en-PH");

    switch (key) {
        case "sales":
            return {
                formula: "Booking Sales = Confirmed and later booking prices + Retained payments from cancellations",
                equation: `${peso(confirmed.sales)} + ${peso(cancelled.sales)} = ${peso(totals.sales)}`,
                unit: "currency",
                items: [
                    ["Confirmed and later booking prices", confirmed.sales],
                    ["Retained cancellation payments (after refunds)", cancelled.sales],
                ],
                description: "Adds the total price of Confirmed, Preparing, Released, Return Inspection, Pending Settlement and Completed bookings. Cancelled bookings contribute only the payments retained after refunds (not less than zero). Pending, awaiting down payment and rejected bookings do not count as sales.",
            };
        case "collected":
            return {
                formula: "Collected = Net payments on confirmed and later bookings + Net payments retained from cancellations",
                equation: `${peso(confirmed.collected)} + ${peso(cancelled.collected)} = ${peso(totals.collected)}`,
                unit: "currency",
                items: [
                    ["Net payments on confirmed and later bookings", confirmed.collected],
                    ["Net payments retained from cancelled bookings", cancelled.collected],
                ],
                description: "For each eligible booking, subtract the recorded refunded amount from the amount paid and floor the result at zero before adding it. The security deposit balance is displayed separately and is not added to this KPI.",
            };
        case "toCollect": {
            const items: [string, number][] = Array.from(ACTIVE_STATUSES, (status): [string, number] => [
                `${status} balances`,
                summarize(scoped.filter(b => statusOf(b) === status)).toCollect,
            ]);
            return {
                formula: "To Collect = Sum of unpaid balances of active bookings",
                equation: `${items.map(([, amount]) => peso(amount)).join(" + ")} = ${peso(totals.toCollect)}`,
                unit: "currency",
                items,
                description: "Includes Confirmed, Preparing, Released, Return Inspection and Pending Settlement bookings. Each booking uses its recorded balance if available; otherwise, the balance is the total booking price minus amount paid, with a minimum of zero. Completed, cancelled, rejected and unpaid requests awaiting confirmation are excluded.",
            };
        }
        case "cancellation":
            return {
                formula: "Cancellation Rate = Cancelled bookings ÷ (All bookings − Rejected bookings) × 100",
                equation: totals.decided > 0
                    ? `${count(totals.cancelled)} ÷ ${count(totals.decided)} × 100 = ${percent(totals.cancelled, totals.decided)}% (rounded)`
                    : "No eligible bookings (denominator is zero) → 0%",
                unit: "count",
                items: [
                    ["All bookings in the selected period", totals.count],
                    ["Rejected bookings (excluded)", totals.count - totals.decided],
                    ["Eligible bookings (non-rejected)", totals.decided],
                    ["Cancelled bookings", totals.cancelled],
                ],
                description: "Counts cancelled bookings as a percentage of all non-rejected bookings in the selected period. Pending and awaiting-down-payment requests are included in the denominator, just as in the existing KPI. The result is rounded to the nearest whole percent. When there are no eligible bookings, the rate is 0%.",
            };
    }
}

function BookingKpiDetailModal({ card, detail, period, onClose }: {
    card: BookingKpiCard;
    detail: BookingKpiDetail;
    period: Period;
    onClose: () => void;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const amountText = (amount: number) => detail.unit === "count" ? amount.toLocaleString("en-PH") : peso(amount);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const trigger = document.activeElement;
        if (!dialog.open) dialog.showModal();
        return () => {
            if (dialog.open) dialog.close();
            if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
        };
    }, []);

    return (
        <dialog ref={dialogRef} aria-labelledby="owner-booking-kpi-detail-title"
                aria-describedby="owner-booking-kpi-detail-period"
                onCancel={event => { event.preventDefault(); onClose(); }}
                onClick={event => { if (event.target === event.currentTarget) onClose(); }}
                className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[540px] overflow-y-auto rounded-[20px] border border-[#E6DDF0] bg-white p-0 text-[#25153D] shadow-2xl backdrop:bg-[#170B29]/55 backdrop:backdrop-blur-[2px]">
            <div className="font-sans">
                <header className="flex items-center gap-3 border-b border-[#EEE7F5] px-5 py-4 sm:px-6">
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${card.tone}`} aria-hidden="true">{card.icon}</span>
                    <div className="min-w-0 flex-1">
                        <h2 id="owner-booking-kpi-detail-title" className="text-[18px] font-bold leading-tight text-[#25153D]">{card.title}</h2>
                        <p className="mt-1 text-[11px] text-[#806A8C]">Calculation breakdown</p>
                    </div>
                    <button type="button" aria-label="Close calculation" onClick={onClose}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6DDF0] text-[#806A8C] transition hover:bg-[#F6F0FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7651BA]"><X size={18}/></button>
                </header>
                <div className="space-y-4 px-5 py-5 sm:px-6">
                    <div className={`rounded-2xl border px-4 py-4 ${card.surface}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wide">{card.title}</p>
                            <span className="flex items-center gap-1.5 rounded-lg bg-white/75 px-2 py-1 text-[10px] font-medium"><CalendarDays size={13} aria-hidden="true"/><span id="owner-booking-kpi-detail-period">{PERIOD_LABEL[period]}</span></span>
                        </div>
                        <p className="mt-2 break-words text-[30px] font-bold leading-tight tracking-tight tabular-nums text-[#25153D]">{card.value}</p>
                        <p className="mt-1 text-[11px] text-[#806A8C]">All branches · {period === "all" ? "All event dates" : "Event dates in the selected period"}</p>
                    </div>
                    <section aria-label="Formula" className="rounded-xl border border-[#E9E1EE] bg-[#FAF8FC] px-4 py-3">
                        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#806A8C]"><Calculator size={15} aria-hidden="true"/>Formula</div>
                        <p className="mt-2 break-words text-[13px] font-semibold leading-5 text-[#392648]">{detail.formula}</p>
                        <p className="mt-1 break-words text-[12px] tabular-nums text-[#5F4E75]">{detail.equation}</p>
                    </section>
                    <section aria-label="Calculation details" className="overflow-hidden rounded-xl border border-[#E6DDF0]">
                        <div className="flex justify-between gap-2 bg-[#FFFCF8] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#806A8C]"><span>Breakdown</span><span>{detail.unit === "count" ? "Count" : "Amount"}</span></div>
                        <dl className="divide-y divide-[#F1ECF4]">
                            {detail.items.map(([label, amount]) => (
                                <div key={label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-[12px]">
                                    <dt className="min-w-0 flex-1 break-words text-[#5F4E75]">{label}</dt>
                                    <dd className="break-words text-right font-semibold tabular-nums text-[#25153D]">{amountText(amount)}</dd>
                                </div>
                            ))}
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-[#F8F5FC] px-4 py-3">
                                <dt className="text-[12px] font-bold text-[#25153D]">{card.title}</dt>
                                <dd className="break-words text-right text-[17px] font-bold tabular-nums text-[#25153D]">{card.value}</dd>
                            </div>
                        </dl>
                    </section>
                    <div className="flex items-start gap-2 rounded-xl bg-[#FAF8FC] px-3 py-3">
                        <Info size={15} className="mt-0.5 shrink-0 text-[#806A8C]" aria-hidden="true"/>
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-[#5F4E75]">How this is calculated</p>
                            <p className="mt-1 text-[11px] leading-[1.6] text-[#6C5E76]">{detail.description}</p>
                        </div>
                    </div>
                </div>
                <footer className="flex justify-end border-t border-[#EEE7F5] px-5 py-3 sm:px-6">
                    <button type="button" onClick={onClose} className="rounded-xl bg-[#2B174C] px-5 py-2.5 text-[12px] font-semibold text-white transition hover:bg-[#1B0D31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7651BA]">Close</button>
                </footer>
            </div>
        </dialog>
    );
}

export default function OwnerBookings() {
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [loading, setLoading] = useState(true);
    const [period, setPeriod] = useState<Period>("month");
    const [currentDateTime, setCurrentDateTime] = useState<Date | null>(null);
    const [depositsHeld, setDepositsHeld] = useState<number | null>(null);
    const [selectedKpi, setSelectedKpi] = useState<BookingKpiKey | null>(null);

    async function loadBookings() {
        setLoading(true);
        const token = sessionStorage.getItem("token");
        const storeId = sessionStorage.getItem("store_id") || sessionStorage.getItem("stocknbook_store_id");
        if (!token || !storeId) {
            setBookings([]);
            setLoading(false);
            return;
        }
        try {
            const res = await fetch("/api/bookings", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ action: "get_booking_page_bookings", store_id: Number(storeId), role: "owner" }),
                cache: "no-store",
            });
            const data: { bookings?: unknown } = await res.json();
            if (!res.ok) {
                setBookings([]);
                return;
            }
            const records = Array.isArray(data.bookings)
                ? data.bookings.filter((b): b is Record<string, unknown> => Boolean(b) && typeof b === "object" && !Array.isArray(b))
                : [];
            setBookings(records.map((b) => normalizeBooking(b)));
        } catch (err) {
            console.error("Bookings load failed:", err);
            setBookings([]);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadBookings();
    }, []);

    // Security deposits held right now (store-wide). Refundable, so never counted as sales.
    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                const token = sessionStorage.getItem("token");
                if (!token) return;
                const r = await fetch("/api/bookings", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ action: "get_owner_booking_financial_overview" }),
                });
                const data = await r.json();
                if (r.ok && !cancelled) setDepositsHeld(Number(data.overview?.refundableDepositsHeld ?? 0));
            } catch {
                /* The deposit note simply stays hidden. */
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [bookings.length]);

    useEffect(() => {
        const update = () => setCurrentDateTime(new Date());
        update();
        const timer = window.setInterval(update, 30_000);
        return () => window.clearInterval(timer);
    }, []);

    // Bookings whose event date falls in the chosen period.
    const scoped = useMemo(() => {
        if (period === "all") return bookings;
        const now = new Date();
        const prefix = period === "month"
            ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
            : String(now.getFullYear());
        return bookings.filter((b) => dateKey(b.date).startsWith(prefix));
    }, [bookings, period]);

    const totals = useMemo(() => summarize(scoped), [scoped]);

    const branchRows = useMemo(() => {
        const groups = new Map<string, Booking[]>();
        for (const b of scoped) {
            const name = getBranchGroupName(b);
            groups.set(name, [...(groups.get(name) || []), b]);
        }
        return [...groups.entries()]
            .map(([name, list]) => ({ name, ...summarize(list) }))
            .sort((a, b) => b.sales - a.sales || b.count - a.count || a.name.localeCompare(b.name));
    }, [scoped]);
    const topBranch = branchRows[0] && branchRows[0].sales > 0 ? branchRows[0] : null;
    const maxBranchSales = Math.max(1, ...branchRows.map((row) => row.sales));

    // Top packages by sales (counted bookings only).
    const topPackages = useMemo(() => {
        const map = new Map<string, { sales: number; count: number }>();
        for (const b of scoped) {
            if (getBookingTypeDisplay(b) !== "Package" || !SALES_STATUSES.has(statusOf(b))) continue;
            const name = String(b.packageName || b.package_name || b.package || "").trim();
            if (!name) continue;
            const entry = map.get(name) || { sales: 0, count: 0 };
            entry.sales += getTotalPrice(b);
            entry.count += 1;
            map.set(name, entry);
        }
        return [...map.entries()].map(([name, v]) => ({ name, ...v }))
            .sort((a, b) => b.sales - a.sales || b.count - a.count).slice(0, 5);
    }, [scoped]);

    // Busiest days of the week (by event date; cancelled and rejected bookings left out).
    const busiestDays = useMemo(() => {
        const counts = new Array(7).fill(0) as number[];
        let total = 0;
        for (const b of scoped) {
            if (["Cancelled", "Rejected"].includes(statusOf(b))) continue;
            const key = dateKey(b.date);
            if (!key) continue;
            counts[new Date(`${key}T00:00:00`).getDay()] += 1;
            total += 1;
        }
        return counts.map((count, day) => ({ day: WEEKDAYS[day], count, share: percent(count, total) }))
            .filter((d) => d.count > 0).sort((a, b) => b.count - a.count).slice(0, 4);
    }, [scoped]);

    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const summaryCards: BookingKpiCard[] = [
        { key: "sales", title: "Booking Sales", value: peso(totals.sales), note: "All branches",
            tip: "Price of confirmed bookings and later, plus money kept from cancellations",
            icon: <CircleDollarSign size={23} strokeWidth={1.9} />, tone: "bg-[#F0E9FF] text-[#5A35A5]", surface: "border-[#E6DDF0] bg-[#F8F4FE] text-[#543099]" },
        { key: "collected", title: "Collected", value: peso(totals.collected), note: `${percent(totals.collected, totals.sales)}% of sales`,
            tip: "Paid so far on those sales, after refunds",
            icon: <Wallet size={23} strokeWidth={1.9} />, tone: "bg-[#EAF8EF] text-[#168A48]", surface: "border-[#D7EBDF] bg-[#F0FAF4] text-[#206B49]" },
        { key: "toCollect", title: "To Collect", value: peso(totals.toCollect), note: "Still unpaid",
            tip: "Unpaid balance of active bookings",
            icon: <BadgeCheck size={23} strokeWidth={1.9} />, tone: "bg-[#FFF3D8] text-[#9A6200]", surface: "border-[#F3E2C2] bg-[#FFFAF0] text-[#8C601F]" },
        { key: "cancellation", title: "Cancellation Rate", value: `${percent(totals.cancelled, totals.decided)}%`,
            note: `${totals.cancelled} cancelled`,
            tip: "Cancelled bookings out of all bookings (rejected requests not counted)",
            icon: <X size={23} strokeWidth={1.9} />, tone: "bg-[#FFF0F0] text-[#C32F2F]", surface: "border-[#F2D4D4] bg-[#FFF5F5] text-[#C32F2F]" },
    ];
    const activeKpiCard = summaryCards.find(card => card.key === selectedKpi);
    const head = "px-3 py-3 text-xs font-semibold text-[#75657E]";
    const tone = (n: number, color: string) => (n > 0 ? color : "text-[#75657E]");

    return (
        <div className="font-sans text-[#1A1220]">
            <div className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-4 px-6 py-3">
                    <div className="min-w-0">
                        <h1 className="text-[25px] font-bold text-[#1A1220]">Bookings</h1>
                        <p className="mt-0.5 text-xs text-[#7A6A84]">Monitor booking sales, payments, and performance across all branches.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex h-[42px] items-center whitespace-nowrap rounded-xl border border-[#E6DDF0] bg-white px-3.5 text-sm font-semibold text-[#2B174C] shadow-sm">
                            {currentDateTime ? formatCurrentDateTime(currentDateTime) : "Loading date..."}
                        </span>
                        <button onClick={() => void loadBookings()} disabled={loading} type="button"
                                aria-label="Refresh bookings" title="Refresh bookings"
                                className="inline-flex h-[42px] items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-60">
                            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                            Refresh
                        </button>
                    </div>
                </div>
            </div>

            <section className="px-6 py-4 font-sans">
                {loading && bookings.length === 0 ? (
                    <ModuleSkeleton variant="bookings" />
                ) : (
                    <>
                        {/* 1. Totals across all branches */}
                        <div role="group" aria-label={`Booking totals, ${PERIOD_LABEL[period]}`}
                             style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                            {summaryCards.map((card) => (
                                <button key={card.key} type="button" onClick={() => setSelectedKpi(card.key)}
                                        disabled={loading} aria-busy={loading} aria-haspopup="dialog"
                                        aria-label={`View how ${card.title} is calculated`} title={`${card.tip}. Click to view calculation.`}
                                        className="flex min-h-[108px] min-w-0 w-full items-center gap-3 rounded-[16px] border border-[#E6DDF0] bg-white px-3.5 py-3 text-left shadow-sm transition enabled:cursor-pointer enabled:hover:border-[#B6A1D4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7651BA] disabled:cursor-wait"
                                        style={{ padding: "12px 14px" }}>
                                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${card.tone}`} aria-hidden="true">
                                        {card.icon}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[12px] font-semibold leading-4 text-[#25153D]">{card.title}</span>
                                        <span className="mt-1 block break-words text-[24px] font-bold leading-none tabular-nums text-[#25153D]">{card.value}</span>
                                        <span className="mt-1 block text-[11px] leading-4 text-[#806A8C]">{card.note}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                        {depositsHeld !== null && depositsHeld > 0 && (
                            <p className="mt-2 text-xs text-[#75657E]">
                                Security deposits currently held: <strong className="text-[#2B174C]">{peso(depositsHeld)}</strong> (refundable, not counted in sales).
                            </p>
                        )}

                        {/* 2. Sales by branch — shared card for the title, period filter, and table */}
                        <section aria-labelledby="owner-branch-sales-title" className="mt-4 overflow-hidden rounded-[14px] border border-[#E6DDF0] bg-white shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDF0] px-4 py-3">
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E5F7F5] text-[#147D77]" aria-hidden="true">
                                        <Building2 size={18}/>
                                    </span>
                                    <div className="min-w-0">
                                        <h2 id="owner-branch-sales-title" className="text-[17px] font-bold text-[#1A1220]">Sales by Branch</h2>
                                        <p className="text-xs text-[#7A6A84]">All branches · {PERIOD_LABEL[period]} · highest sales first</p>
                                    </div>
                                </div>
                                <div className="shrink-0">
                                    <label className="sr-only" htmlFor="owner-booking-period">Date range</label>
                                    <select id="owner-booking-period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}
                                            className="h-[42px] rounded-xl border border-[#E6DDF0] bg-white px-3.5 text-sm font-semibold text-[#2B174C] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-[#7651BA]">
                                        <option value="month">This month</option>
                                        <option value="year">This year</option>
                                        <option value="all">All time</option>
                                    </select>
                                </div>
                            </div>
                            {branchRows.length === 0 ? (
                                <div className="px-4 py-10 text-center text-sm text-[#75657E]">
                                    No bookings {period === "all" ? "yet" : `with an event date ${PERIOD_LABEL[period].toLowerCase()}`}.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[930px] border-collapse">
                                        <thead>
                                        <tr className="border-b border-[#E6DDF0] bg-[#FFFCF7]">
                                            <th scope="col" className={`${head} text-left`}>Branch</th>
                                            <th scope="col" className={`${head} text-left`} style={{ width: "30%" }}>Sales</th>
                                            <th scope="col" className={`${head} text-right`}>Collected</th>
                                            <th scope="col" className={`${head} text-right`}>To Collect</th>
                                            <th scope="col" className={`${head} text-center`}>Bookings</th>
                                            <th scope="col" className={`${head} text-center`}>Cancelled</th>
                                            <th scope="col" className={`${head} text-center`}>Cancellation Rate</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {branchRows.map((row) => (
                                            <tr key={row.name} className="border-b border-[#EFE7F4] bg-white">
                                                <td className="px-3 py-3 text-sm font-bold text-[#1A1220]">
                                                    {row.name}
                                                    {topBranch?.name === row.name && <span className="ml-2 rounded-full bg-[#EAF1FF] px-2 py-0.5 text-[11px] font-semibold text-[#245EDB]">Top</span>}
                                                </td>
                                                <td className="px-3 py-3">
                                                    {/* Bar = this branch's sales compared with the best branch */}
                                                    <div className="flex items-center" style={{ gap: 10 }}>
                                                        <div className="overflow-hidden rounded-full bg-[#EFE8F8]" style={{ flex: 1, height: 8 }} aria-hidden="true">
                                                            <div className="rounded-full" style={{ height: 8, width: `${Math.round((row.sales / maxBranchSales) * 100)}%`, background: topBranch?.name === row.name ? "#6C3AD6" : "#B9A3EA" }}/>
                                                        </div>
                                                        <span className="text-sm font-bold text-[#1A1220]" style={{ minWidth: 112, textAlign: "right" }}>{peso(row.sales)}</span>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3 text-right text-sm font-bold text-green-700">{peso(row.collected)}</td>
                                                <td className={`px-3 py-3 text-right text-sm font-bold ${tone(row.toCollect, "text-[#A56607]")}`}>{peso(row.toCollect)}</td>
                                                <td className="px-3 py-3 text-center text-sm font-bold text-[#1A1220]">{row.count}</td>
                                                <td className={`px-3 py-3 text-center text-sm font-semibold ${tone(row.cancelled, "text-red-600")}`}>{row.cancelled}</td>
                                                <td className={`px-3 py-3 text-center text-sm font-semibold ${tone(row.cancelled, "text-red-600")}`}>{percent(row.cancelled, row.decided)}%</td>
                                            </tr>
                                        ))}
                                        </tbody>
                                        {branchRows.length > 1 && (
                                            <tfoot>
                                            <tr className="bg-[#FFFCF7]">
                                                <td className="px-3 py-3 text-sm font-bold text-[#2B174C]">All branches</td>
                                                <td className="px-3 py-3 text-right text-sm font-bold text-[#2B174C]">{peso(totals.sales)}</td>
                                                <td className="px-3 py-3 text-right text-sm font-bold text-[#2B174C]">{peso(totals.collected)}</td>
                                                <td className="px-3 py-3 text-right text-sm font-bold text-[#2B174C]">{peso(totals.toCollect)}</td>
                                                <td className="px-3 py-3 text-center text-sm font-bold text-[#2B174C]">{totals.count}</td>
                                                <td className="px-3 py-3 text-center text-sm font-bold text-[#2B174C]">{totals.cancelled}</td>
                                                <td className="px-3 py-3 text-center text-sm font-bold text-[#2B174C]">{percent(totals.cancelled, totals.decided)}%</td>
                                            </tr>
                                            </tfoot>
                                        )}
                                    </table>
                                </div>
                            )}
                        </section>

                        {/* 3. What gets booked */}
                        <div className="mt-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12, alignItems: "start" }}>
                            <section className="rounded-[14px] border border-[#E6DDF0] bg-white shadow-sm" style={{ padding: "14px 16px" }} aria-label="Top packages">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FFF0E5] text-[#C36A28]" aria-hidden="true">
                                        <Gift size={18}/>
                                    </span>
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-bold text-[#1A1220]">Top Packages</h3>
                                        <p className="text-xs text-[#7A6A84]">By sales · {PERIOD_LABEL[period]}</p>
                                    </div>
                                </div>
                                <ol className="mt-2">
                                    {topPackages.length === 0 ? <li className="py-2 text-xs text-[#75657E]">No package sales yet.</li> :
                                        topPackages.map((pkg, index) => (
                                            <li key={pkg.name} className="flex items-center justify-between border-b border-[#F3EEF7] py-2 text-sm last:border-b-0" style={{ gap: 12 }}>
                                                <span className="flex min-w-0 items-center" style={{ gap: 10 }}>
                                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFE8F8] text-xs font-bold text-[#2B174C]">{index + 1}</span>
                                                    <span className="truncate font-medium text-[#1A1220]">{pkg.name}</span>
                                                </span>
                                                <span className="shrink-0 text-xs text-[#75657E]">{peso(pkg.sales)} · {plural(pkg.count, "booking")}</span>
                                            </li>
                                        ))}
                                </ol>
                            </section>
                            <section className="rounded-[14px] border border-[#E6DDF0] bg-white shadow-sm" style={{ padding: "14px 16px" }} aria-label="Busiest days">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#ECEEFF] text-[#4F57C5]" aria-hidden="true">
                                        <CalendarDays size={18}/>
                                    </span>
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-bold text-[#1A1220]">Busiest Days</h3>
                                        <p className="text-xs text-[#7A6A84]">Events by day of the week · {PERIOD_LABEL[period]}</p>
                                    </div>
                                </div>
                                <ol className="mt-2">
                                    {busiestDays.length === 0 ? <li className="py-2 text-xs text-[#75657E]">No bookings yet.</li> :
                                        busiestDays.map((d) => (
                                            <li key={d.day} className="flex items-center border-b border-[#F3EEF7] py-2 text-sm last:border-b-0" style={{ gap: 12 }}>
                                                <span className="font-medium text-[#1A1220]" style={{ width: 92 }}>{d.day}</span>
                                                <div className="overflow-hidden rounded-full bg-[#EFE8F8]" style={{ flex: 1, height: 8 }} aria-hidden="true">
                                                    <div className="rounded-full" style={{ height: 8, width: `${d.share}%`, background: "#B9A3EA" }}/>
                                                </div>
                                                <span className="shrink-0 text-xs text-[#75657E]" style={{ minWidth: 110, textAlign: "right" }}>{plural(d.count, "booking")} · {d.share}%</span>
                                            </li>
                                        ))}
                                </ol>
                            </section>
                        </div>
                    </>
                )}
            </section>
            {activeKpiCard && (
                <BookingKpiDetailModal
                    card={activeKpiCard}
                    detail={getBookingKpiDetail(activeKpiCard.key, scoped, totals)}
                    period={period}
                    onClose={() => setSelectedKpi(null)}
                />
            )}
        </div>
    );
}
