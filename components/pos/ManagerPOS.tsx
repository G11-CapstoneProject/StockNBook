"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
    Download,
    ChevronDown,
    ChevronRight,
    Search,
    ReceiptText,
    ShoppingBag,
    Trash2,
} from "lucide-react";
import type { UsePOSReturn } from "@/hooks/usePOS";
import {
    BookingBillingPreview,
    TransactionItemsPreview,
    createVatReportPdf,
    createOrderInvoicePdf,
    fetchOrderInvoiceDetail,
    POSKpiCard,
    POSKpiDetailModal,
    POSPeriodFilter,
    usePOSDatePeriod,
    type POSKpiDetail,
    type POSKpiKey,
    type OwnerOrderInvoice,
} from "./OwnerPOS";
import {
    formatPOSOrderTime,
    POSLayout,
    SaleSuccessToast,
    type SaleSuccessToastMessage,
    peso,
    type Order,
} from "./_shared";

/** Management view: verified sales and transactions from the signed-in manager's branch only. */
export default function ManagerPOS({ pos }: { pos: UsePOSReturn }) {
    const orders = pos.orders;
    const sales = pos.managerOrderSummary.sales;
    const bookingSales = pos.managerOrderSummary.bookingSales;
    const walkInSales = pos.managerOrderSummary.walkInSales;
    const transactions = pos.managerOrderSummary.transactions;
    const [expandedOrderKey, setExpandedOrderKey] = useState<string | null>(null);
    const [details, setDetails] = useState<Record<string, OwnerOrderInvoice>>({});
    const [loadingDetail, setLoadingDetail] = useState<string | null>(null);
    const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
    const [downloadingInvoice, setDownloadingInvoice] = useState<string | null>(null);
    const [downloadingReport, setDownloadingReport] = useState(false);
    const [reportError, setReportError] = useState<string | null>(null);
    const [voidOrder, setVoidOrder] = useState<Order | null>(null);
    const [voidReason, setVoidReason] = useState("");
    const [voiding, setVoiding] = useState(false);
    const [voidError, setVoidError] = useState<string | null>(null);
    const [voidToast, setVoidToast] = useState<SaleSuccessToastMessage | null>(null);
    const closeVoidToast = useCallback(() => setVoidToast(null), []);
    const voidingRef = useRef(false);
    const voidDialogRef = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (voidOrder && !voidDialogRef.current?.open) voidDialogRef.current?.showModal();
        if (!voidOrder && voidDialogRef.current?.open) voidDialogRef.current.close();
    }, [voidOrder]);
    const openVoidDialog = (order: Order) => {
        if (!pos.canVoidWalkIn || order.salesSource !== "WALK_IN") return;
        setVoidReason("");
        setVoidError(null);
        setVoidToast(null);
        setVoidOrder(order);
    };
    const confirmVoid = async () => {
        if (!voidOrder || !pos.canVoidWalkIn || voidOrder.salesSource !== "WALK_IN" || !voidReason.trim() || voidingRef.current) return;
        voidingRef.current = true;
        setVoiding(true);
        setVoidError(null);
        try {
            const token = sessionStorage.getItem("token");
            if (!token) throw new Error("Please log in again.");
            const response = await fetch("/api/pos", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ action: "void_order", order_id: voidOrder.id, sales_source: "WALK_IN", reason: voidReason.trim() }),
            });
            const data = await response.json() as { success?: boolean; error?: string; salesReversed?: number; returnedUnits?: number };
            if (!response.ok || !data.success) {
                if (response.status === 409) void pos.refreshAll({ silent: true });
                throw new Error(data.error || "Unable to void the transaction.");
            }
            const key = orderKey(voidOrder);
            setDetails(previous => { const next = { ...previous }; delete next[key]; return next; });
            setExpandedOrderKey(null);
            setVoidOrder(null);
            const returnedUnits = Number(data.returnedUnits ?? 0);
            setVoidToast({
                title: "Transaction voided successfully",
                message: `${returnedUnits} ${returnedUnits === 1 ? "unit" : "units"} returned to inventory. ${peso(Number(data.salesReversed ?? 0))} deducted from sales.`,
            });
            await pos.refreshAll();
        } catch (error) {
            setVoidError(error instanceof Error ? error.message : "Unable to void the transaction.");
        } finally {
            voidingRef.current = false;
            setVoiding(false);
        }
    };
    const [selectedKpi, setSelectedKpi] = useState<POSKpiKey | null>(null);
    // The Owner/Manager period selector uses Philippine calendar dates and also
    // applies the initial "Today" filter on first render.
    const dateFilter = usePOSDatePeriod(
        pos.managerOrderStartDate,
        pos.managerOrderEndDate,
        pos.setManagerOrderDateRange,
    );
    const period = pos.managerOrderStartDate && pos.managerOrderEndDate
        ? `${pos.managerOrderStartDate} to ${pos.managerOrderEndDate}`
        : pos.managerOrderStartDate ? `From ${pos.managerOrderStartDate}`
            : pos.managerOrderEndDate ? `Through ${pos.managerOrderEndDate}` : "All time";
    const scope = pos.activeBranchName || "Assigned Branch";
    const filters = [
        pos.managerSalesSource === "BOOKING" ? "Booking only" : pos.managerSalesSource === "WALK_IN" ? "Walk-in only" : "All Sales",
        pos.managerPaymentFilter === "ALL" ? "All Payments" : pos.managerPaymentFilter === "BANK_TRANSFER" ? "Bank Transfer" :
            pos.managerPaymentFilter === "GCASH" ? "GCash" : "Cash",
        ...(pos.managerOrderSearch.trim() ? [`Search: ${pos.managerOrderSearch.trim()}`] : []),
    ].join(" · ");
    const kpiDetails: Record<POSKpiKey, POSKpiDetail> = {
        sales: {
            title: "Branch Sales", amount: pos.managerOrderError ? null : bookingSales === null ? null : sales,
            period, scope, scopeNote: filters,
            formula: "Branch Sales = Booking Sales + Walk-in Sales",
            items: [["Booking Sales", bookingSales], ["Walk-in Sales", pos.managerOrderError ? null : walkInSales]],
            description: "Total completed booking and walk-in sales in your assigned branch, matching the selected date, source, payment and search filters. Values come from the backend across all matching records, not only this table page. Security deposits and separate booking settlements are excluded.",
        },
        booking: {
            title: "Booking Sales", amount: pos.managerOrderError ? null : bookingSales,
            period, scope, scopeNote: filters,
            formula: "Booking Sales = Sum of completed booking prices",
            items: [["Completed booking sales", pos.managerOrderError ? null : bookingSales]],
            description: "Completed booking amounts for your assigned branch and current filters. Uses the saved agreed price (or package price fallback), excluding refundable deposits and separate settlement adjustments. A dash means the booking total could not be verified.",
        },
        walk: {
            title: "Walk-in Sales", amount: pos.managerOrderError ? null : walkInSales,
            period, scope, scopeNote: filters,
            formula: "Walk-in Sales = Sum of completed POS order totals",
            items: [["Completed walk-in sales", pos.managerOrderError ? null : walkInSales]],
            description: "Sums recorded completed walk-in POS order totals, including any recorded VAT, for your assigned branch and current filters. Values are based on all matching orders, not just the visible table page.",
        },
        transactions: {
            title: "Transactions", amount: pos.managerOrderError ? null : transactions,
            period, scope, scopeNote: filters,
            formula: "Transactions = Count of matching completed bookings and walk-in orders",
            items: [["Completed branch transactions", pos.managerOrderError ? null : transactions]],
            description: "Counts completed booking and walk-in transactions matching your selected filters across all pages of branch sales history. It counts transactions, not products or rental units.",
        },
    };

    const orderKey = (order: Order) => `${order.salesSource === "BOOKING" ? "BOOKING" : "WALK_IN"}:${order.id}`;
    const salesSourceLabel = (order: Order) => order.salesSource === "BOOKING" ? "Booking" : "Walk-in";
    const paymentLabel = (mode?: string | null): string => {
        const value = String(mode || "").toUpperCase();
        if (value.includes(",")) return value.split(",").map(method => paymentLabel(method)).join(", ");
        return ({ CASH: "Cash", GCASH: "GCash", BANK_TRANSFER: "Bank Transfer" } as Record<string, string>)[value]
            || (mode ? mode.replace(/_/g, " ") : "—");
    };
    const downloadFile = (blob: Blob, name: string) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const loadDetail = async (order: Order, key: string) => {
        if (details[key]) return;
        setLoadingDetail(key);
        setDetailErrors(previous => { const updated = { ...previous }; delete updated[key]; return updated; });
        try {
            const token = sessionStorage.getItem("token");
            if (!token) throw new Error("Please log in again to view transaction details.");
            const response = await fetch("/api/pos", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    action: "get_branch_order_detail",
                    order_id: order.id,
                    sales_source: order.salesSource === "BOOKING" ? "BOOKING" : "WALK_IN",
                }),
            });
            const data = await response.json() as { success?: boolean; error?: string; detail?: OwnerOrderInvoice };
            if (!response.ok || !data.success || !data.detail) {
                throw new Error(data.error || "Unable to retrieve the recorded transaction items.");
            }
            setDetails(previous => ({ ...previous, [key]: data.detail! }));
        } catch (error) {
            setDetailErrors(previous => ({ ...previous,
                [key]: error instanceof Error ? error.message : "Unable to retrieve the transaction." }));
        } finally {
            setLoadingDetail(current => current === key ? null : current);
        }
    };
    const toggleOrder = (order: Order) => {
        const key = orderKey(order);
        if (expandedOrderKey === key) { setExpandedOrderKey(null); return; }
        setExpandedOrderKey(key);
        if (!details[key]) void loadDetail(order, key);
    };
    const downloadInvoice = async (detail: OwnerOrderInvoice, key: string) => {
        if (downloadingInvoice || !detail.itemsAvailable) return;
        setDownloadingInvoice(key);
        try {
            const invoiceDetail = await fetchOrderInvoiceDetail(detail.orderId, detail.salesSource);
            downloadFile(createOrderInvoicePdf(invoiceDetail),
                `stocknbook-order-${detail.orderId.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`);
        } catch (error) {
            setDetailErrors(previous => ({ ...previous,
                [key]: error instanceof Error ? error.message : "Unable to download the receipt." }));
        } finally {
            setDownloadingInvoice(null);
        }
    };
    const downloadFilteredReport = async () => {
        if (downloadingReport) return;
        setDownloadingReport(true);
        setReportError(null);
        const dateFrom = pos.managerOrderStartDate;
        const dateTo = pos.managerOrderEndDate;
        const search = pos.managerOrderSearch.trim();
        const source = pos.managerSalesSource;
        const payment = pos.managerPaymentFilter;
        try {
            const token = sessionStorage.getItem("token");
            if (!token) throw new Error("Please log in again to download transactions.");
            const response = await fetch("/api/pos", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    action: "get_branch_sales_report", vat_export: true, sales_source: source,
                    ...(payment !== "ALL" ? { payment_method: payment } : {}),
                    ...(dateFrom ? { date_from: dateFrom } : {}),
                    ...(dateTo ? { date_to: dateTo } : {}),
                    ...(search ? { search } : {}),
                }),
            });
            const data = await response.json() as {
                success?: boolean; export?: boolean; error?: string; taxRegistration?: string;
                rows?: Array<{
                    orderId: string; date: string; createdAt?: string; branchName: string; salesSource: string;
                    paymentMode: string; taxType: string; totalInclusive: number;
                    vatableSales: number | null; outputVat: number | null; vatStatus: string;
                }>;
                transactionSummary?: { count: number; totalSales: number };
                vatSummary?: { vatableSales: number; outputVat: number; customerTotal: number;
                    coverage: string; coverageReason: string | null; unverifiedRecords: number } | null;
                bookingIntegration?: { available: boolean };
            };
            if (!response.ok || !data.success || !data.export || !Array.isArray(data.rows)) {
                throw new Error(data.error || "Unable to download the filtered branch report.");
            }
            const storeName = sessionStorage.getItem("business_name") ||
                sessionStorage.getItem("store_name") ||
                sessionStorage.getItem("stocknbook_store_name") || "StockNBook Store";
            const sourceName = source === "ALL" ? "All Sales" : source === "BOOKING" ? "Booking" : "Walk-in";
            const pdf = createVatReportPdf({
                    rows: data.rows, transactionSummary: data.transactionSummary,
                    vatSummary: data.vatSummary, bookingIntegration: data.bookingIntegration,
                }, storeName, pos.activeBranchName || "Assigned Branch", dateFrom, dateTo,
                sourceName, data.taxRegistration || "UNKNOWN",
                [
                    `Payment: ${payment === "ALL" ? "All Payments" : paymentLabel(payment)}`,
                    ...(search ? [`Search: ${search}`] : []),
                ]);
            downloadFile(pdf,
                `stocknbook-branch-transactions-${source.toLowerCase()}-${payment.toLowerCase()}-${dateFrom || "all"}-to-${dateTo || "all"}.pdf`);
        } catch (error) {
            setReportError(error instanceof Error ? error.message : "Transaction download failed.");
        } finally {
            setDownloadingReport(false);
        }
    };

    const filterClass = "h-[42px] w-full min-w-0 rounded-xl border border-[#E3D8EA] bg-white px-3 text-sm text-[#1A1220] outline-none shadow-sm transition focus:border-[#2B174C] focus:ring-4 focus:ring-[#2B174C]/10";
    const tableGrid = `grid w-full min-w-0 gap-3 ${pos.canVoidWalkIn
        ? "grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,.9fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(72px,.7fr)]"
        : "grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,.9fr)_minmax(0,.7fr)_minmax(0,1.45fr)_minmax(0,1fr)]"}`;

    return (
        <POSLayout role="manager" isOwner={false} activeBranchName={pos.activeBranchName} onRefresh={() => pos.refreshAll()}>
            <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <POSKpiCard manager kpiKey="sales" detail={kpiDetails.sales}
                                helper="Completed branch sales matching the filters"
                                onClick={() => setSelectedKpi("sales")} />
                    <POSKpiCard manager kpiKey="booking" detail={kpiDetails.booking}
                                helper="Completed booking sales matching the filters"
                                onClick={() => setSelectedKpi("booking")} />
                    <POSKpiCard manager kpiKey="walk" detail={kpiDetails.walk}
                                helper="Completed walk-in sales matching the filters"
                                onClick={() => setSelectedKpi("walk")} />
                    <POSKpiCard manager kpiKey="transactions" detail={kpiDetails.transactions}
                                helper="Completed branch transactions matching the filters"
                                onClick={() => setSelectedKpi("transactions")} />
                </div>
                <section className="rounded-[14px] border border-[#E6DDF0] bg-white p-4 shadow-sm">
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                            <h2 className="text-[16px] font-bold text-[#1A1220]">Branch Transaction List</h2>
                            <p className="mt-0.5 text-xs text-[#7A6A84]">{pos.managerOrderTotal} matching branch transactions · {pos.managerSalesSource === "ALL" ? "All Sales" : pos.managerSalesSource === "BOOKING" ? "Booking" : "Walk-in"}</p>
                        </div>
                        <button type="button" onClick={() => void downloadFilteredReport()} disabled={downloadingReport}
                                title="Download all matching branch transactions as PDF" aria-label="Download all matching branch transactions as PDF"
                                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-[#D5C4EB] bg-white text-[#57328E] transition hover:bg-[#F1EAFF] disabled:cursor-wait disabled:opacity-50">
                            <Download size={18} strokeWidth={2} />
                        </button>
                    </div>
                    {reportError && <p role="alert" className="mb-3 text-xs font-medium text-[#B42318]">{reportError}</p>}
                    {pos.managerOrderError && <p role="alert" className="mb-3 text-xs font-medium text-[#B42318]">{pos.managerOrderError}</p>}
                    {pos.managerBookingAvailable === false && pos.managerSalesSource !== "WALK_IN" && (
                        <p className="mb-3 text-xs text-[#806A8C]">Booking sales could not be verified from the available records. Only verified transactions are listed.</p>
                    )}
                    <div className="mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_minmax(160px,200px)_minmax(145px,175px)_minmax(150px,190px)]">
                        <div className="relative min-w-0">
                            <label className="sr-only" htmlFor="manager-pos-search">Search transactions by Order ID or customer</label>
                            <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                            <input id="manager-pos-search" value={pos.managerOrderSearch} onChange={e => pos.setManagerOrderSearch(e.target.value)}
                                   placeholder="Search Order ID or customer..." className={`${filterClass} pl-10 placeholder:text-[#9B8AAA]`} />
                        </div>
                        <POSPeriodFilter filter={dateFilter} />
                        <div className="relative min-w-0">
                            <ShoppingBag size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                            <select aria-label="Sales Source" value={pos.managerSalesSource}
                                    onChange={event => pos.setManagerSalesSource(event.target.value as "ALL" | "BOOKING" | "WALK_IN")}
                                    className={`${filterClass} appearance-none pl-9 pr-8 font-medium`}>
                                <option value="ALL">All Sales</option>
                                <option value="BOOKING">Booking</option>
                                <option value="WALK_IN">Walk-in</option>
                            </select>
                            <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#2B174C]" />
                        </div>
                        <div className="relative min-w-0">
                            <ReceiptText size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                            <select aria-label="Payment Method" value={pos.managerPaymentFilter}
                                    onChange={event => pos.setManagerPaymentFilter(event.target.value as "ALL" | "CASH" | "GCASH" | "BANK_TRANSFER")}
                                    className={`${filterClass} appearance-none pl-9 pr-8 font-medium`}>
                                <option value="ALL">All Payments</option>
                                <option value="CASH">Cash</option>
                                <option value="GCASH">GCash</option>
                                <option value="BANK_TRANSFER">Bank Transfer</option>
                            </select>
                            <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#2B174C]" />
                        </div>
                    </div>
                    {(pos.managerOrderSearch || pos.managerOrderStartDate || pos.managerOrderEndDate || pos.managerSalesSource !== "ALL" || pos.managerPaymentFilter !== "ALL") && (
                        <div className="mb-3 text-right">
                            <button type="button" onClick={() => {
                                pos.setManagerOrderSearch(""); dateFilter.selectPeriod("today");
                                pos.setManagerSalesSource("ALL"); pos.setManagerPaymentFilter("ALL");
                            }} className="text-xs font-semibold text-[#2B174C] hover:text-[#5B2FC6]">Clear filters</button>
                        </div>
                    )}
                    <div className="max-h-[560px] min-h-0 overflow-y-auto overscroll-contain rounded-xl border border-[#E6DDF0]">
                        <div className={`${tableGrid} sticky top-0 z-10 border-b border-[#E6DDF0] bg-[#F9F6FD] px-4 py-3 text-xs font-semibold text-[#5F4E75]`}>
                            <div>Order ID</div><div>Date / Time</div><div>Payment</div><div>Sales Source</div><div>Sales</div><div>Processed By</div>{pos.canVoidWalkIn && <div className="text-center">Action</div>}
                        </div>
                        {orders.length === 0 ? (
                            <div className="px-4 py-12 text-center text-sm text-[#9B8AAA]">No branch transactions match these filters.</div>
                        ) : orders.map(order => {
                            const key = orderKey(order);
                            const expanded = expandedOrderKey === key;
                            const detail = details[key];
                            const recordedVat = ["VAT", "VAT_REGISTERED"].includes(String(detail?.taxType || "").toUpperCase());
                            const cashier = order.cashierName || (order.cashierId ? `Staff #${order.cashierId}` : "—");
                            return (
                                <div key={key} className="border-b border-[#EFE7F4] last:border-0">
                                    <div className={`${tableGrid} items-start px-4 py-3 text-xs hover:bg-[#FFFCF7]`}>
                                        <div className="flex min-w-0 items-start gap-2">
                                            <button type="button" onClick={() => toggleOrder(order)} aria-expanded={expanded}
                                                    aria-label={`${expanded ? "Collapse" : "Expand"} receipt for order ${order.id}`}
                                                    title="View purchased items and receipt"
                                                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#684B87] hover:bg-[#F1E9FF]">
                                                <ChevronRight size={16} className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
                                            </button>
                                            <span className="min-w-0 break-all pt-1 font-bold text-[#2B174C]">{order.id}</span>
                                        </div>
                                        <div><p className="font-semibold text-[#2B174C]">{order.date}</p>
                                            <p className="mt-1 text-[11px] text-[#806A8C]">{order.salesSource === "BOOKING" && formatPOSOrderTime(order) === "—" ? "" : formatPOSOrderTime(order)}</p></div>
                                        <p className="break-words font-medium text-[#2B174C]">{paymentLabel(order.paymentMode)}</p>
                                        <p className="font-semibold text-[#4F3572]">{salesSourceLabel(order)}</p>
                                        <p className="font-bold text-[#2B174C]">{peso(order.total)}</p>
                                        <p className="break-words text-[#2B174C]">{cashier}</p>
                                        {pos.canVoidWalkIn && <div className="flex justify-center">
                                            {order.salesSource === "WALK_IN" ? (
                                                <button type="button" disabled={voiding} onClick={() => openVoidDialog(order)}
                                                        aria-label={`Void walk-in transaction ${order.id}`}
                                                        title="Void walk-in transaction"
                                                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#F3C7C4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B42318] transition hover:bg-[#FEF0EF] disabled:opacity-50">
                                                    <Trash2 size={13} /> Void
                                                </button>
                                            ) : <span className="text-[#9B8AAA]">—</span>}
                                        </div>}
                                    </div>
                                    {expanded && (
                                        <div className="bg-[#FBF9FF] px-4 py-4 sm:pl-12">
                                            {loadingDetail === key && <p role="status" className="text-xs text-[#806A8C]">Loading original transaction details...</p>}
                                            {detailErrors[key] && <div className="flex items-center gap-3">
                                                <p role="alert" className="text-xs text-[#B42318]">{detailErrors[key]}</p>
                                                {!detail && <button type="button" className="text-xs font-semibold text-[#5A35A5] underline"
                                                                    onClick={() => void loadDetail(order, key)}>Try again</button>}
                                            </div>}
                                            {detail && (
                                                <section aria-label={`Details for order ${order.id}`} className="overflow-hidden rounded-xl border border-[#E3D8EA] bg-white shadow-sm">
                                                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8DFF0] px-4 py-3">
                                                        <div className="space-y-1">
                                                            <h3 className="text-sm font-bold text-[#2B174C]">Transaction details</h3>
                                                            <p className="text-[11px] text-[#806A8C]">{detail.storeName} · {detail.branchName} · {detail.salesSource === "BOOKING" && !/[T ]\d{2}:\d{2}/.test(detail.createdAt || "") ? `${detail.date} (event date; completion time unavailable)` : detail.createdAt || detail.date}</p>
                                                            <p className="text-[11px] text-[#806A8C]">Customer: {detail.customerName || "Walk-in"} · Payment: {paymentLabel(detail.paymentMode)} · Tax: {detail.taxType || "Unverified"}</p>
                                                        </div>
                                                        <button type="button" onClick={() => downloadInvoice(detail, key)}
                                                                disabled={!detail.itemsAvailable || downloadingInvoice === key}
                                                                title={detail.itemsAvailable ? "Download itemized order PDF" : "Original items must be verified before export"}
                                                                aria-label={`Download receipt for ${order.id}`}
                                                                className="inline-flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-xl border border-[#D5C4EB] bg-white text-[#57328E] hover:bg-[#F1EAFF] disabled:cursor-not-allowed disabled:opacity-40">
                                                            <Download size={17} />
                                                        </button>
                                                    </div>
                                                    <TransactionItemsPreview detail={detail} />
                                                    <div className="space-y-1 border-t border-[#E8DFF0] bg-[#FAF7FF] px-4 py-3 text-xs">
                                                        {recordedVat && detail.vatAmount != null && detail.total != null && <>
                                                            <p className="flex justify-between gap-4"><span className="text-[#806A8C]">VATable Sales (recorded)</span><strong>{peso(detail.total - detail.vatAmount)}</strong></p>
                                                            <p className="flex justify-between gap-4"><span className="text-[#806A8C]">Output VAT (recorded)</span><strong>{peso(detail.vatAmount)}</strong></p>
                                                        </>}
                                                        <p className="flex justify-between gap-4 font-bold text-[#2B174C]"><span>Total Sales</span><span>{detail.total == null ? "—" : peso(detail.total)}</span></p>
                                                        {detail.bookingBilling && <BookingBillingPreview billing={detail.bookingBilling} />}
                                                        <p className="pt-2 text-[10px] text-[#806A8C]">Internal transaction record only. Order ID is not a BIR-issued invoice number.</p>
                                                    </div>
                                                </section>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        {pos.managerOrderTotalPages > 1 && <div className="flex gap-2">
                            <button type="button" disabled={pos.managerOrderPage <= 1}
                                    onClick={() => pos.setManagerOrderPage(Math.max(1, pos.managerOrderPage - 1))}
                                    className="rounded-lg border border-[#D8CBE7] px-3.5 py-2 text-xs font-semibold text-[#2B174C] disabled:opacity-40">Previous</button>
                            <button type="button" disabled={pos.managerOrderPage >= pos.managerOrderTotalPages}
                                    onClick={() => pos.setManagerOrderPage(Math.min(pos.managerOrderTotalPages, pos.managerOrderPage + 1))}
                                    className="rounded-lg bg-[#2B174C] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40">Next</button>
                        </div>}
                    </div>
                </section>
            </div>
            <SaleSuccessToast toast={voidToast} onClose={closeVoidToast} />
            <dialog ref={voidDialogRef} aria-labelledby="void-title"
                    onCancel={event => { event.preventDefault(); if (!voidingRef.current) setVoidOrder(null); }}
                    className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[#E6DDF0] bg-white p-0 text-[#1A1220] shadow-2xl backdrop:bg-black/40">
                {voidOrder && <div className="p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FEEBEA] text-[#B42318]"><Trash2 size={20} /></span>
                        <div>
                            <h2 id="void-title" className="text-base font-bold text-[#2B174C]">Void Walk-in Transaction?</h2>
                            <p className="mt-1 break-all text-xs text-[#7A6A84]">{voidOrder.id}</p>
                        </div>
                    </div>
                    <div className="rounded-xl border border-[#E6DDF0] bg-[#FAF7FF] p-3 text-sm">
                        <p className="flex justify-between gap-3 font-semibold"><span>Sales to reverse</span><span>{peso(voidOrder.total)}</span></p>
                        <p className="mt-1 text-xs text-[#7A6A84]">All purchased quantities will be returned to this branch's inventory. This transaction will no longer count toward sales.</p>
                    </div>
                    <p className="text-xs leading-5 text-[#806A8C]">Confirm only after the products are returned and any actual customer payment reversal is arranged. This action does not automatically refund cash, GCash or bank transfers.</p>
                    <label htmlFor="void-reason" className="block text-xs font-semibold text-[#2B174C]">
                        Reason for voiding
                        <textarea id="void-reason" value={voidReason} rows={3} maxLength={250} disabled={voiding}
                                  onChange={event => setVoidReason(event.target.value)}
                                  placeholder="Enter reason..." required
                                  className="mt-1.5 w-full resize-none rounded-xl border border-[#E3D8EA] p-3 text-sm font-normal outline-none focus:border-[#2B174C]" />
                    </label>
                    {voidError && <p role="alert" className="text-xs font-medium text-[#B42318]">{voidError}</p>}
                    <div className="flex justify-end gap-2">
                        <button type="button" disabled={voiding} onClick={() => setVoidOrder(null)}
                                className="rounded-xl border border-[#D8CBE7] px-4 py-2 text-sm font-semibold text-[#2B174C] disabled:opacity-50">Cancel</button>
                        <button type="button" disabled={voiding || !voidReason.trim() || !pos.canVoidWalkIn} onClick={() => void confirmVoid()}
                                className="rounded-xl bg-[#B42318] px-4 py-2 text-sm font-semibold text-white hover:bg-[#922019] disabled:cursor-not-allowed disabled:opacity-50">{voiding ? "Voiding..." : "Confirm Void"}</button>
                    </div>
                </div>}
            </dialog>
            {selectedKpi && (
                <POSKpiDetailModal manager kpiKey={selectedKpi} detail={kpiDetails[selectedKpi]}
                                   onClose={() => setSelectedKpi(null)} />
            )}
        </POSLayout>
    );
}
