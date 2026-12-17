"use client";

import { moneyFieldError } from "@/hooks/useCurrentUser";

import { confirmSensitiveDownload, markSensitiveDownloadStarted } from "@/hooks/useCurrentUser";

import { useEffect, useRef, useState } from "react";
import {
    Download,
    ChevronDown,
    CircleDollarSign,
    Minus,
    Plus,
    Search,
    ReceiptText,
    ShoppingBag,
    Trash2,
    X,
} from "lucide-react";
import type { UsePOSReturn } from "@/hooks/usePOS";
import { createOrderInvoicePdf, fetchOrderInvoiceDetail } from "./OwnerPOS";
import {
    OrdersTable,
    POSLayout,
    SaleSuccessToast,
    StatCard,
    peso,
    type Order,
    type SaleSuccessToastMessage,
} from "./_shared";

function parsePOSExpirationDate(value?: string | null) {
    const rawValue = String(value || "").trim();

    if (!rawValue) return null;

    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawValue)
        ? new Date(`${rawValue}T00:00:00`)
        : new Date(rawValue);

    if (Number.isNaN(parsedDate.getTime())) return null;

    parsedDate.setHours(0, 0, 0, 0);
    return parsedDate;
}

function isPOSItemExpired(value?: string | null) {
    const expirationDate = parsePOSExpirationDate(value);

    if (!expirationDate) return false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return expirationDate.getTime() < today.getTime();
}

function formatPOSExpirationDate(value?: string | null) {
    const expirationDate = parsePOSExpirationDate(value);

    if (!expirationDate) return "";

    return expirationDate.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}


function isWalkInPosOrder(order: Order) {
    if (String(order.customerType || "").toUpperCase() === "WALK_IN") return true;
    const customer = String(order.customer || "").trim().toLowerCase();
    const posOrder = String(order.id || "").toUpperCase().includes("-POS-");
    const posInvoice = String(order.controlNumber || "").toUpperCase().startsWith("INV-");
    return (customer === "walk-in" || customer === "walk-in customer") && (posOrder || posInvoice);
}

export default function StaffPOS({ pos }: { pos: UsePOSReturn }) {
    const [staffPaymentFilter, setStaffPaymentFilter] = useState<"ALL" | "CASH" | "GCASH" | "BANK_TRANSFER">("ALL");
    const staffTodayOrders = pos.todayOrders.filter(isWalkInPosOrder);
    const displayedTodayOrders = staffPaymentFilter === "ALL" ? staffTodayOrders : staffTodayOrders.filter(order =>
        String(order.paymentMode || "").toUpperCase().split(",").map(value => value.trim()).includes(staffPaymentFilter));
    const completedTodayOrders = staffTodayOrders;
    const staffTodaySales = completedTodayOrders.reduce((total, order) => total + Number(order.total || 0), 0);
    // Count product units sold, not the number of orders or distinct products.
    // Avoid reporting an incomplete total as zero when item quantities are unavailable.
    const itemsSoldComplete = completedTodayOrders.every(order =>
        order.items.length > 0 && order.items.every(item =>
            Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0));
    const itemsSoldToday = completedTodayOrders.reduce((total, order) =>
        total + order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0), 0);

    // Retrieve the same database-backed invoice detail as Owner and Manager.
    const downloadStaffInvoice = async (order: Order) => {
        const exportProof = await confirmSensitiveDownload("sales", `Walk-in transaction invoice PDF — ${order.id}`);
        if (!exportProof) return;
        try {
            const detail = await fetchOrderInvoiceDetail(order.id, "WALK_IN", exportProof);
            const pdf = createOrderInvoicePdf(detail);
            const url = URL.createObjectURL(pdf);
            const link = document.createElement("a");
            link.href = url;
            link.download = `stocknbook-order-${order.id.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            await markSensitiveDownloadStarted(exportProof, link.download);
        } catch (error) {
            alert(error instanceof Error ? error.message : "Unable to download the recorded transaction.");
        }
    };

    return (
        <POSLayout
            role={pos.role}
            isOwner={pos.isOwner}
            activeBranchName={pos.activeBranchName}
            onRefresh={() => pos.refreshAll()}
        >
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <StatCard label="Today's Walk-in Sales" value={peso(staffTodaySales)}
                          helper="Completed walk-in sales at your branch today"
                          icon={<CircleDollarSign size={18} />} />
                <StatCard label="Walk-in Transactions" value={completedTodayOrders.length}
                          helper="Completed walk-in POS transactions today"
                          icon={<ReceiptText size={18} />} iconClassName="bg-[#E8F0FF] text-[#2865D9]" />
                <StatCard label="Items Sold Today" value={itemsSoldComplete ? itemsSoldToday : "—"}
                          helper={itemsSoldComplete ? "Product units sold in today's completed walk-in sales" : "Some completed sales lack item quantities"}
                          icon={<ShoppingBag size={18} />} iconClassName="bg-[#FFF2E5] text-[#C8791D]" />
            </div>

            <div className="space-y-4">
                <div className="grid items-stretch gap-3 xl:grid-cols-2">
                    <POSProductTable pos={pos} />

                    <CurrentOrderPanel pos={pos} />
                </div>

                <div className="grid grid-cols-1 gap-3">
                    <OrdersTable
                        title="Today's Orders"
                        subtitle={staffPaymentFilter === "ALL"
                            ? `${staffTodayOrders.length} walk-in POS transaction${staffTodayOrders.length !== 1 ? "s" : ""} recorded today`
                            : `${displayedTodayOrders.length} of ${staffTodayOrders.length} walk-in POS transactions matching payment filter`}
                        orders={displayedTodayOrders}
                        emptyText={staffPaymentFilter === "ALL"
                            ? "No walk-in POS orders recorded today."
                            : "No walk-in POS orders match this payment method."}
                        headerActions={
                            <div className="relative w-full sm:w-[190px]">
                                <ReceiptText size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                                <select aria-label="Filter today's orders by payment method" value={staffPaymentFilter}
                                        onChange={event => setStaffPaymentFilter(event.target.value as "ALL" | "CASH" | "GCASH" | "BANK_TRANSFER")}
                                        className="h-[42px] w-full appearance-none rounded-xl border border-[#E3D8EA] bg-white pl-9 pr-8 text-sm font-medium text-[#2B174C] shadow-sm outline-none focus:border-[#2B174C] focus:ring-4 focus:ring-[#2B174C]/10">
                                    <option value="ALL">All Payments</option>
                                    <option value="CASH">Cash</option>
                                    <option value="GCASH">GCash</option>
                                    <option value="BANK_TRANSFER">Bank Transfer</option>
                                </select>
                                <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#2B174C]" />
                            </div>
                        }
                        containerClassName="min-h-[320px] flex flex-col"
                        scrollAreaClassName="max-h-[380px] flex-1 overflow-y-auto"
                        allowHorizontalScroll={false}
                        stickyHeader
                        showPayment
                        showTimeOnly
                        renderActions={order => {
                            const verified = order.items.length > 0 && order.items.every(item =>
                                Boolean(item.name.trim()) && item.quantity > 0 &&
                                item.unitPrice != null && Number.isFinite(Number(item.unitPrice)) &&
                                item.lineTotal != null && Number.isFinite(Number(item.lineTotal)));
                            return (
                                <button type="button" onClick={() => downloadStaffInvoice(order)} disabled={!verified}
                                        aria-label={`Download transaction invoice for ${order.id}`}
                                        title={verified ? "Download itemized transaction PDF" : "Historical item details must be verified before download"}
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D5C4EB] bg-white text-[#57328E] hover:bg-[#F1EAFF] disabled:cursor-not-allowed disabled:opacity-40">
                                    <Download size={17} />
                                </button>
                            );
                        }}
                    />
                </div>
            </div>

        </POSLayout>
    );
}

/** Package-style quantity editor backed by the existing Staff POS cart handlers. */
function POSQuantityInput({ pos, itemKey, itemName, quantity, stock, disabled = false }: {
    pos: UsePOSReturn;
    itemKey: string;
    itemName: string;
    quantity: number;
    stock: number;
    disabled?: boolean;
}) {
    const maximum = Math.max(0, Math.floor(Number(stock) || 0));
    const [draft, setDraft] = useState(String(quantity));

    useEffect(() => {
        setDraft(String(quantity));
    }, [quantity]);

    const applyQuantity = (raw: string) => {
        const trimmed = raw.trim();
        if (disabled || !/^\d+$/.test(trimmed)) {
            setDraft(String(quantity));
            return;
        }
        const value = Number(trimmed);
        if (!Number.isSafeInteger(value)) {
            setDraft(String(quantity));
            return;
        }
        const next = Math.min(maximum, value);
        setDraft(String(next));
        if (next !== quantity) pos.setQty(itemKey, next);
    };

    const buttonClass = "h-8 w-7 flex shrink-0 items-center justify-center rounded-lg border border-[#E6DDF0] bg-white text-[#2B174C] hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-30";

    return (
        <div className="flex items-center justify-center gap-1">
            <button type="button" disabled={disabled || quantity <= 0}
                    onClick={() => pos.handleQty(itemKey, -1)} className={buttonClass}
                    aria-label={`Decrease ${itemName}`}>
                <Minus size={13} />
            </button>
            <input type="number" min={0} max={maximum} step={1} inputMode="numeric"
                   value={draft} disabled={disabled}
                   onFocus={event => event.currentTarget.select()}
                   onChange={event => {
                       const text = event.target.value;
                       setDraft(text);
                       // Apply valid positive quantities immediately; commit zero on blur.
                       if (!/^\d+$/.test(text)) return;
                       const next = Number(text);
                       if (Number.isSafeInteger(next) && next > 0 && next <= maximum && next !== quantity) {
                           pos.setQty(itemKey, next);
                       }
                   }}
                   onBlur={() => applyQuantity(draft)}
                   onKeyDown={event => {
                       if (event.key === "Enter") {
                           event.preventDefault();
                           event.currentTarget.blur();
                       }
                   }}
                   className="h-8 w-10 min-w-0 rounded-lg border border-[#E6DDF0] bg-white px-1 text-center text-sm font-medium tabular-nums text-[#1A1220] outline-none focus:border-[#2B174C] focus:ring-1 focus:ring-[#2B174C] disabled:bg-[#FAF8FC] disabled:opacity-60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                   aria-label={`Quantity for ${itemName}`}
                   title={`Enter 0–${maximum}; press Enter or click outside to apply`} />
            <button type="button" disabled={disabled || quantity >= maximum || maximum === 0}
                    onClick={() => pos.handleQty(itemKey, 1)} className={buttonClass}
                    aria-label={`Increase ${itemName}`}>
                <Plus size={13} />
            </button>
        </div>
    );
}

function POSProductTable({ pos }: { pos: UsePOSReturn }) {
    // The existing hook supplies flattened consumable product/variant rows,
    // sellable stock and search/category filters. No rental catalog is requested.
    const productGridClass = "grid grid-cols-[minmax(0,1fr)_76px_88px_112px] gap-2";

    return (
        <section className="flex h-[720px] min-w-0 flex-col overflow-hidden rounded-[14px] border border-[#E6DDF0] bg-white p-4 shadow-sm" aria-label="Consumable products">
            <div className="mb-3 flex min-h-[24px] shrink-0 flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-[#1A1220]">Consumable Products</h2>
                <span className="rounded-full bg-[#EFE8F8] px-3 py-1 text-xs font-bold text-[#4E2C66]">{pos.cartItems.length} selected</span>
            </div>
            <div className="mb-3 grid shrink-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(130px,0.45fr)]">
                <label className="relative block">
                    <span className="sr-only">Search consumable items</span>
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                    <input value={pos.search} onChange={event => pos.setSearch(event.target.value)}
                           placeholder="Search items or variants..."
                           className="h-10 w-full rounded-xl border border-[#E3D8EA] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#2B174C]" />
                </label>
                <select value={pos.categoryFilter} onChange={event => pos.setCategoryFilter(event.target.value)}
                        className="h-10 min-w-0 rounded-xl border border-[#E3D8EA] bg-white px-3 text-sm text-[#1A1220] outline-none focus:border-[#2B174C]"
                        aria-label="Filter consumable items by category">
                    {pos.categories.map(category => (
                        <option key={category} value={category}>{category === "All" ? "All Categories" : category}</option>
                    ))}
                </select>
            </div>
            <div className="relative min-h-0 min-w-0 flex-1">
                <div className="absolute inset-0 overflow-auto rounded-xl border border-[#EAE1EF] overscroll-contain"
                     role="region" aria-label="Available consumable products" tabIndex={0}>
                    <div className="min-w-[400px]">
                        <div className={`${productGridClass} sticky top-0 z-10 items-center border-b border-[#EAE1EF] bg-[#F9F6FD] px-3 py-3 text-xs font-semibold text-[#806A8C]`}>
                            <span>Product</span>
                            <span className="text-center">Available Items</span>
                            <span className="text-right">Price</span>
                            <span className="text-center">Qty</span>
                        </div>
                        <div className="divide-y divide-[#EFE7F4]">
                            {pos.filteredProducts.length === 0 ? (
                                <p className="p-6 text-center text-sm text-[#806A8C]">No products match the filters.</p>
                            ) : pos.filteredProducts.map(product => {
                                const name = product.variantName ? `${product.productName} — ${product.variantName}` : product.productName;
                                const stock = Number(product.stock || 0);
                                const expired = isPOSItemExpired(product.expirationDate);
                                const unavailable = expired || stock <= 0;
                                return (
                                    <div key={product.key} className={`${productGridClass} items-center px-3 py-2.5 hover:bg-[#FFFCF7]`}>
                                        <div className="min-w-0">
                                            <p className={`break-words text-sm font-medium ${expired ? "text-[#C32F2F]" : "text-[#1A1220]"}`} title={name}>{name}</p>
                                            <p className="mt-0.5 break-words text-xs text-[#7A6A84]">{product.category || "Uncategorized"}</p>
                                            {expired && <p className="mt-0.5 text-xs font-medium text-[#C32F2F]">Expired {formatPOSExpirationDate(product.expirationDate)} · Cannot be sold</p>}
                                        </div>
                                        <div className="text-center">
                                            <span className={`text-sm tabular-nums ${unavailable ? "text-red-600" : "text-[#1A1220]"}`}>{stock}</span>
                                            {stock <= 0 ? <p className="text-xs font-medium text-red-600">Out of stock</p>
                                                : !expired && stock <= Number(product.alertLevel || 0) ? <p className="text-xs font-medium text-[#B7791F]">Low stock</p> : null}
                                        </div>
                                        <span className="break-words text-right text-sm font-medium tabular-nums text-[#1A1220]">{peso(Number(product.salesPrice || 0))}</span>
                                        <POSQuantityInput pos={pos} itemKey={product.key} itemName={name}
                                                          quantity={pos.cart[product.key] || 0} stock={stock} disabled={unavailable} />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

function CurrentOrderPanel({ pos }: { pos: UsePOSReturn }) {
    const [successToast, setSuccessToast] =
        useState<SaleSuccessToastMessage | null>(null);

    const staffPaymentMode = String(pos.paymentMode || "CASH").toUpperCase();
    const isDigitalPayment = staffPaymentMode === "GCASH" || staffPaymentMode === "BANK_TRANSFER";

    // Digital payments are entered and confirmed by Staff, never auto-filled.
    // Do not generate a completed order before the full received amount is verified.

    const hasExpiredCartItem = pos.cartItems.some((item) =>
        isPOSItemExpired(item.expirationDate)
    );

    const orderGridClass =
        "grid grid-cols-[minmax(0,1fr)_96px_minmax(76px,0.65fr)_minmax(84px,0.7fr)_24px] gap-2";


    const [checkoutConfirmation, setCheckoutConfirmation] = useState<string | null>(null);
    const [checkingOut, setCheckingOut] = useState(false);
    const checkoutInProgress = useRef(false);
    const checkoutSignature = JSON.stringify([pos.cartItems.map(item => [item.key, item.productId, item.variantId, item.branchId, item.name, item.qty, item.price, item.lineTotal]), pos.payment, pos.paymentMode, pos.total, pos.activeBranchName, pos.taxType]);
    const checkoutDialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = checkoutDialog.current;
        if (checkoutConfirmation !== null && dialog && !dialog.open) dialog.showModal();
        else if (checkoutConfirmation === null && dialog?.open) dialog.close();
    }, [checkoutConfirmation]);

    const [paymentAttempted,setPaymentAttempted]=useState(false);
    const paymentTextError = moneyFieldError(String(pos.payment||""),true,Number.MAX_SAFE_INTEGER/100) || (Number(pos.payment)<pos.total?"Amount received must cover the grand total.":isDigitalPayment&&Math.round(Number(pos.payment)*100)!==Math.round(pos.total*100)?"Enter the exact grand total for digital payment.":"");
    const showPaymentError=(paymentAttempted||!!pos.payment)&&!!paymentTextError;
    const handlePlaceOrderClick = async (confirmed = false) => {
        if (checkoutInProgress.current || pos.cartItems.length === 0) return;
        setPaymentAttempted(true);
        if(paymentTextError)return;
        if (confirmed && checkoutConfirmation !== checkoutSignature) {
            setCheckoutConfirmation(null);
            alert("The order or payment changed. Review the current order and confirm checkout again.");
            return;
        }

        const expiredCartItem = pos.cartItems.find((item) =>
            isPOSItemExpired(item.expirationDate)
        );

        if (expiredCartItem) {
            alert(
                `Expired item "${expiredCartItem.name}" cannot be sold. Remove it from the current order first.`
            );
            return;
        }

        if (!confirmed) { setCheckoutConfirmation(checkoutSignature); return; }
        checkoutInProgress.current = true;
        setCheckingOut(true);
        try {
            const placedOrder = await Promise.resolve(pos.handlePlaceOrder());
            if (placedOrder) setSuccessToast({ title: "Order placed successfully", message: "Payment recorded and inventory updated." });
        } catch (error) {
            alert(error instanceof Error ? error.message : "Unable to complete checkout. Review the order and try again.");
        } finally {
            checkoutInProgress.current = false;
            setCheckingOut(false);
            setCheckoutConfirmation(null);
        }

    };

    return (
        <>
            <SaleSuccessToast
                toast={successToast}
                onClose={() => setSuccessToast(null)}
            />

            <aside className="flex h-[720px] min-w-0 flex-col overflow-y-auto rounded-[14px] border border-[#E6DDF0] bg-white p-4 shadow-sm">
                <div className="mb-3 flex min-h-[24px] shrink-0 items-center justify-between">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">
                        Current Order
                    </h2>

                    {pos.cartItems.length > 0 && (
                        <button
                            type="button"
                            onClick={() => pos.resetOrderDraft("Walk-in")}
                            className="text-red-500 hover:text-red-600"
                            title="Clear order"
                        >
                            <Trash2 size={20} />
                        </button>
                    )}
                </div>

                <div className="min-h-[180px] min-w-0 flex-1 overflow-auto rounded-xl border border-[#EAE1EF] overscroll-contain"
                     role="region" aria-label="Current order items" tabIndex={0}>
                    <div className="min-w-[420px]">
                        <div
                            className={`${orderGridClass} sticky top-0 z-10 items-center border-b border-[#EAE1EF] bg-[#F9F6FD] px-3 py-3 text-xs font-semibold text-[#806A8C]`}
                        >
                            <div>Item</div>
                            <div className="text-center">Qty</div>
                            <div className="text-right whitespace-nowrap">Unit Price</div>
                            <div className="text-right whitespace-nowrap">Subtotal</div>
                            <div />
                        </div>

                        <div className="space-y-0">
                            {pos.cartItems.length === 0 ? (
                                <div className="m-2 flex min-h-[150px] items-center justify-center rounded-xl border border-dashed border-[#E6DDF0] bg-[#FFFCF7]">
                                    <p className="text-sm text-[#9B8AAA]">
                                        No items added yet.
                                    </p>
                                </div>
                            ) : (
                                pos.cartItems.map((item) => {
                                    const itemExpired = isPOSItemExpired(item.expirationDate);
                                    const itemOutOfStock = Number(item.stock || 0) <= 0;
                                    const nameParts = item.name.split("/");
                                    const productName = nameParts[0] || item.name;
                                    const variantName = nameParts.slice(1).join(" / ");

                                    return (
                                        <div
                                            key={item.key}
                                            className={`${orderGridClass} items-center border-b border-[#EFE7F4] px-3 py-2.5 last:border-0 hover:bg-[#FFFCF7]`}
                                        >
                                            <div className="min-w-0 pr-1">
                                                <p className="break-words text-sm font-medium text-[#1A1220]">
                                                    {productName}
                                                </p>

                                                {variantName && (
                                                    <p
                                                        className="mt-0.5 break-words text-xs text-[#7A6A84]"
                                                        title={variantName}
                                                    >
                                                        / {variantName}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-center gap-1">
                                                <button
                                                    onClick={() =>
                                                        pos.handleQty(item.key, -1)
                                                    }
                                                    disabled={item.qty <= 0 || itemExpired || itemOutOfStock}
                                                    className="flex h-7 w-6 shrink-0 items-center justify-center rounded-lg border border-[#E6DDF0] bg-white text-[#2B174C] hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-40"
                                                    type="button"
                                                >
                                                    <Minus size={12} />
                                                </button>

                                                <input
                                                    value={String(item.qty)}
                                                    onChange={(e) => {
                                                        const cleanValue =
                                                            e.target.value.replace(
                                                                /[^0-9]/g,
                                                                ""
                                                            );
                                                        const nextQty =
                                                            cleanValue === ""
                                                                ? 0
                                                                : Number(cleanValue);

                                                        pos.setQty(item.key, nextQty);
                                                    }}
                                                    onFocus={(e) => e.target.select()}
                                                    disabled={itemExpired || itemOutOfStock}
                                                    className="h-7 w-9 min-w-0 rounded-lg border border-[#E6DDF0] bg-white text-center text-sm font-medium tabular-nums text-[#1A1220] outline-none focus:border-[#2B174C] focus:ring-1 focus:ring-[#2B174C] disabled:cursor-not-allowed disabled:bg-[#F5F1F7] disabled:text-[#9B8AAA]"
                                                    inputMode="numeric"
                                                />

                                                <button
                                                    onClick={() =>
                                                        pos.handleQty(item.key, 1)
                                                    }
                                                    disabled={itemExpired || itemOutOfStock || item.qty >= item.stock}
                                                    className="flex h-7 w-6 shrink-0 items-center justify-center rounded-lg border border-[#E6DDF0] bg-white text-[#2B174C] hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-40"
                                                    type="button"
                                                >
                                                    <Plus size={12} />
                                                </button>
                                            </div>

                                            <div className="break-words text-right text-sm font-medium tabular-nums text-[#1A1220]">
                                                {peso(item.price)}
                                            </div>

                                            <div className="break-words text-right text-sm font-bold tabular-nums text-[#1A1220]">
                                                {peso(item.lineTotal)}
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    pos.removeItemFromCart(item.key)
                                                }
                                                className="flex h-6 w-6 items-center justify-center rounded-lg text-[#5F4E75] hover:bg-[#F7F1FF] hover:text-red-500"
                                            >
                                                <X size={13} />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                <div className="mt-4 shrink-0 border-t border-dashed border-[#D6CBE0] pt-4">
                    <div className="mb-3 grid grid-cols-1 gap-x-2 gap-y-3 md:grid-cols-2">
                        <div className="flex min-w-0 flex-col justify-end">
                            <label className="mb-1 block text-xs font-medium text-[#5A476A]">Customer Type</label>
                            <div className="flex min-h-[42px] items-center rounded-xl border border-[#E3D8EA] bg-[#F8F5FA] px-4 py-2.5 text-sm font-semibold text-[#1A1220]">Walk-in</div>
                        </div>

                        <div className="flex min-w-0 flex-col justify-end">
                            <label className="mb-1 block text-xs font-medium text-[#5A476A]">
                                Tax Treatment <span className="text-[10px] font-normal text-[#8B7A95]">(System-controlled)</span>
                            </label>
                            <div
                                className="flex min-h-[42px] items-center rounded-xl border border-[#E3D8EA] bg-[#F8F5FA] px-3 py-2.5 text-sm font-semibold text-[#1A1220]"
                                title="Tax treatment is controlled by the business tax registration."
                            >
                                {pos.taxType === "VAT" ? "VAT Registered (12%)" : "Non-VAT Registered"}
                            </div>
                        </div>

                        <div className="flex min-w-0 flex-col justify-end">
                            <label className="mb-1 block text-xs font-medium text-[#5A476A]">Payment Mode</label>
                            <select
                                value={String(pos.paymentMode).toUpperCase()}
                                onChange={(e) => {
                                    const mode = e.target.value as "CASH" | "GCASH" | "BANK_TRANSFER";
                                    // Existing usePOS state is the source for checkout's payment_mode.
                                    // Extend its PaymentMode union to include GCASH and BANK_TRANSFER.
                                    pos.setPaymentMode(mode as Parameters<typeof pos.setPaymentMode>[0]);
                                    pos.setCustomerName("Walk-in");
                                    pos.setCustomerAddress("N/A");
                                    pos.setCustomerContactNumber("");
                                    pos.setPayment("");
                                }}
                                className="min-h-[42px] w-full rounded-xl border border-[#E3D8EA] bg-white px-3 py-2.5 text-sm font-semibold text-[#1A1220] outline-none focus:border-[#2B174C]"
                            >
                                <option value="CASH">Cash</option>
                                <option value="GCASH">GCash</option>
                                <option value="BANK_TRANSFER">Bank Transfer</option>
                            </select>
                        </div>

                        <div className="flex min-w-0 flex-col justify-end">
                            <label className="mb-1 block text-xs font-medium text-[#5A476A]">
                                Amount Received
                            </label>

                            <input
                                value={pos.payment} aria-invalid={showPaymentError}
                                onChange={(e) => pos.setPayment(e.target.value)}
                                title={isDigitalPayment ? "Enter the amount actually verified in GCash or the bank account" : undefined}
                                inputMode="decimal"
                                placeholder="0.00"
                                className={`min-h-[42px] w-full rounded-xl border border-[#E3D8EA] bg-white px-4 py-2.5 text-sm text-[#1A1220] placeholder:text-[#9B8AAA] shadow-sm focus:border-[#2B174C] focus:outline-none ${showPaymentError?"border-red-500":""}`}
                            />
                            {showPaymentError&&<p role="alert" className="mt-1 text-sm text-red-600">{paymentTextError}</p>}
                        </div>
                    </div>

                    <div className="mb-3 flex items-center justify-between">
                        <span className="text-[19px] font-bold text-[#1A1220]">
                            Total
                        </span>
                        <span className="text-[19px] font-bold text-[#1A1220]">
                            {peso(pos.total)}
                        </span>
                    </div>

                    <div className="mb-3 space-y-1.5 rounded-xl border border-[#E6DDF0] bg-[#FCFAFD] px-4 py-3 text-xs">
                        {pos.taxType === "VAT" ? (
                            <>
                                <div className="flex items-center justify-between text-[#6A5D6F]">
                                    <span>VATable Sales</span>
                                    <span className="font-semibold text-[#1A1220]">{peso(pos.vatableSales)}</span>
                                </div>
                                <div className="flex items-center justify-between text-[#6A5D6F]">
                                    <span>VAT Amount (12%)</span>
                                    <span className="font-semibold text-[#1A1220]">{peso(pos.vatAmount)}</span>
                                </div>
                            </>
                        ) : (
                            <div className="flex items-center justify-between text-[#6A5D6F]">
                                <span>Non-VAT Sales</span>
                                <span className="font-semibold text-[#1A1220]">{peso(pos.total)}</span>
                            </div>
                        )}
                        <div className="flex items-center justify-between border-t border-[#E6DDF0] pt-1.5 font-semibold text-[#2B174C]">
                            <span>Grand Total</span>
                            <span>{peso(pos.total)}</span>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between rounded-xl border border-[#D8F0DD] bg-[#EEF9F0] px-4 py-3">
                            <span className="text-sm font-semibold text-green-700">
                                {isDigitalPayment ? "Digital Payment" : "Change"}
                            </span>

                            <span className="text-sm font-semibold text-[#1A1220]">
                                {isDigitalPayment ? "No cash change" : peso(pos.change)}
                            </span>
                        </div>

                        <button
                            onClick={() => void handlePlaceOrderClick()}
                            disabled={
                                (isDigitalPayment
                                    ? pos.cartItems.length === 0 || Math.round(Number(pos.payment || 0) * 100) !== Math.round(pos.total * 100)
                                    : !pos.canPlaceOrder) ||
                                hasExpiredCartItem || checkingOut || checkoutConfirmation !== null || !!paymentTextError
                            }
                            title={
                                hasExpiredCartItem
                                    ? "Remove expired items before placing the order"
                                    : undefined
                            }
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2B174C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-40"
                            type="button"
                        >
                            <ShoppingBag size={20} />
                            Place Order
                        </button>
                    </div>
                </div>
            </aside>
            <dialog ref={checkoutDialog} aria-labelledby="staff-checkout-title" aria-describedby="staff-checkout-description"
                    className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-[#1A1220] shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
                    onCancel={event => { event.preventDefault(); if (!checkoutInProgress.current) setCheckoutConfirmation(null); }}>
                <div className="space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F1EBFF] text-[#2B174C]"><ShoppingBag size={24}/></div>
                    <h3 id="staff-checkout-title" className="text-center text-lg font-bold">Confirm Checkout</h3>
                    <p id="staff-checkout-description" className="text-center text-sm text-[#6A5D6F]">Are you sure you want to place this order? Payment will be recorded and inventory will be updated.</p>
                    <div className="space-y-2 rounded-xl bg-[#F7F1FF] p-3 text-sm">
                        <div className="flex justify-between"><span>Grand total</span><strong>{peso(pos.total)}</strong></div>
                        <div className="flex justify-between"><span>Payment mode</span><strong>{staffPaymentMode.replace(/_/g, " ")}</strong></div>
                        <div className="flex justify-between"><span>Amount received</span><strong>{peso(Number(String(pos.payment || "0").replace(/,/g, "")))}</strong></div>
                        {!isDigitalPayment && <div className="flex justify-between"><span>Change</span><strong>{peso(pos.change)}</strong></div>}
                    </div>
                    <div className="flex justify-end gap-2">
                        <button type="button" autoFocus disabled={checkingOut} onClick={() => setCheckoutConfirmation(null)} className="rounded-xl border border-[#E6DDF0] px-4 py-2 text-sm font-medium text-[#6A5D6F] disabled:opacity-50">Cancel</button>
                        <button type="button" disabled={checkingOut || checkoutConfirmation !== checkoutSignature} onClick={() => void handlePlaceOrderClick(true)} className="rounded-xl bg-[#2B174C] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{checkingOut ? "Processing..." : "Yes, Place Order"}</button>
                    </div>
                </div>
            </dialog>
        </>
    );
}
