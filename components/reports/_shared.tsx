"use client";

import { confirmSensitiveDownload, markSensitiveDownloadStarted } from "@/hooks/useCurrentUser";

import {
    Fragment,
    type ComponentType,
    type ReactNode,
    useCallback,
    useEffect,
    useMemo,
    useState,
    useRef,
} from "react";
import { ModuleSkeleton, TableRowsSkeleton } from "@/components/loading/ModuleSkeletons";
import {
    CalendarDays,
    ChevronDown,
    ChevronUp,
    DollarSign,
    Download,
    FileSpreadsheet,
    FileText,
    Package,
    RefreshCw,
    RotateCcw,
    Search,
    Store,
    Users,
} from "lucide-react";

export type UserRole = "owner" | "manager" | "staff";

export type ReportsViewConfig = {
    showBranchFilter: boolean;
    showBranchColumn: boolean;
};

export type ReportsWorkspaceProps = {
    initialRole: UserRole;
    assignedBranch: string;
    storeName: string;
    viewConfig: ReportsViewConfig;
};
type ReportKey =
    | "inventory"
    | "restock"
    | "bookings"
    | "sales"
    | "forecasting"
    | "staff"
    | "packages";

type InventoryStatus = "In Stock" | "Low Stock" | "Out of Stock";
type ExpirationStatus = "Good" | "Soon to Expire" | "Expired" | "No Expiry";
type InventoryFilter = "all" | "in" | "low" | "out" | "soon" | "expired";
type BookingFilter = "all" | BookingStatus;
type PackageStatusFilter = "all" | "active" | "inactive";
type BookingStatus =
    | "pending"
    | "confirmed"
    | "preparing"
    | "cancelled"
    | "completed";

type LiveApiRecord = Record<string, unknown>;

type LiveProductsResponse = {
    products?: unknown[];
    error?: string;
};

type LiveInventoryLoadState = {
    ready: boolean;
    items: InventoryItem[];
};

type LiveBranchOption = {
    id: string;
    name: string;
};

type LiveBranchesResponse = {
    branches?: unknown[];
    error?: string;
};

type LiveSalesResponse = {
    orders?: unknown[];
    sales?: unknown[];
    transactions?: unknown[];
    data?: unknown;
    error?: string;
};

type LiveSalesLoadState = {
    ready: boolean;
    items: SaleRecord[];
};

type LiveBookingsResponse = {
    bookings?: unknown[];
    records?: unknown[];
    data?: unknown;
    error?: string;
};

type LiveBookingsLoadState = {
    ready: boolean;
    items: BookingRecord[];
};

type LivePackagesResponse = {
    packages?: unknown[];
    data?: unknown;
    error?: string;
};

type LivePackagesLoadState = {
    ready: boolean;
    items: PackageRecord[];
};

type InventoryVariant = {
    id: string;
    name: string;
    sku?: string;
    stock: number;
    reorderLevel?: number;
    status?: InventoryStatus;
    costPrice?: number;
    salesPrice?: number;
    expiryDate?: string;
    lastUpdated?: string;
    updatedBy?: string;
};

type InventoryItem = {
    id: string;
    product: string;
    category: string;
    branch: string;
    branchId?: string;
    stock: number;
    reorderLevel: number;
    status: InventoryStatus;
    costPrice?: number;
    salesPrice?: number;
    expiryDate?: string;
    lastUpdated?: string;
    updatedBy?: string;
    variants?: InventoryVariant[];
};

type RestockRecord = {
    id: string;
    date: string;
    product: string;
    variantName?: string;
    branch: string;
    branchId?: string;
    quantityAdded: number;
    currentStock: number;
    stockBefore?: number;
    receivedBy?: string;
    reference?: string;
    notes?: string;
};

type BookingRecord = {
    id: string;
    reference: string;
    date: string;
    eventDate: string;
    scheduleTime?: string;
    branch: string;
    branchId?: string;
    customer: string;
    phone?: string;
    venue?: string;
    packageName: string;
    status: BookingStatus;
    statusLabel?: string;
    amount: number;
    amountPaid?: number;
    requiredDownPayment?: number;
    balance?: number;
    paymentStatus?: string;
    notes?: string;
    createdBy?: string;
};

type RevenueSource = "pos" | "booking";

type SaleLineItem = {
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
};

type SaleRecord = {
    id: string;
    reference: string;
    date: string;
    branch: string;
    branchId?: string;
    customer: string;
    product: string;
    itemsText?: string;
    lineItems?: SaleLineItem[];
    category: string;
    quantity: number;
    amount: number;
    revenueSource: RevenueSource;
    linkedBookingId?: string;
    linkedBookingReference?: string;
    statusLabel?: string;
    cashier?: string;
};

type ForecastRecord = {
    id: string;
    item: string;
    type: "Product" | "Package";
    currentValue: string;
    forecastedDemand: string;
    suggestedRestock: string;
    riskLevel: "Low" | "Medium" | "High";
};

type SeasonalInsight = {
    period: string;
    trend: string;
    recommendation: string;
};

type SystemModule = "Bookings" | "Inventory" | "Packages" | "Sales / POS";
type StaffModuleFilter = "all" | SystemModule;

type StaffActivity = {
    id: string;
    date: string;
    time?: string;
    staffName: string;
    role: string;
    action: string;
    module: SystemModule;
    reference?: string;
    details?: string;
    branch: string;
    branchId?: string;
};

// Raw shape returned by /api/reports -> data.employeeActions, sourced directly
// from the employee_actions table (who did what, in which module, when).
type EmployeeAction = {
    id: string;
    employeeName: string;
    employeeRole: string;
    action: string;
    module: string;
    referenceNumber?: string;
    referenceId?: string;
    details?: string;
    branch?: string;
    branchId?: string;
    date: string;
    time?: string;
};

type PackageRecord = {
    id: string;
    name: string;
    category?: string;
    branch: string;
    branchId?: string;

    price: number;
    downPayment?: number;
    discount?: number;
    isDiscountPercentage?: boolean;

    inclusions?: {
        name: string;
        quantity?: number;
        price?: number;
    }[];

    itemCount?: number;

    status: string;

    updatedAt?: string;
    updatedBy?: string;
};

type BookingSummary = {
    totalBookings: number;
    pending: number;
    confirmed?: number;
    preparing?: number;
    cancelled: number;
    completed: number;
};

type ReportData = {
    branch?: string;
    storeName?: string;
    store_name?: string;
    businessName?: string;
    business_name?: string;
    monthLabel?: string;
    dateRange?: {
        startDate: string;
        endDate: string;
    };
    summary?: {
        grossSales: number;
        bookingRevenue: number;
        totalTransactions: number;
        averageOrderValue: number;
    };
    bookingSummary?: BookingSummary;
    branchOptions?: string[];
    access?: {
        role?: UserRole;
        assignedBranch?: string;
        branchLocked?: boolean;
    };
    inventoryList?: InventoryItem[];
    lowStockItems?: InventoryItem[];
    outOfStockItems?: InventoryItem[];
    restockHistory?: RestockRecord[];
    bookingList?: BookingRecord[];
    salesList?: SaleRecord[];
    forecasting?: ForecastRecord[];
    seasonalInsights?: SeasonalInsight[];
    staffActivities?: StaffActivity[];
    employeeActions?: EmployeeAction[];
    packageList?: PackageRecord[];
};

type ReportCard = {
    key: ReportKey;
    title: string;
    subtitle: string;
    icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
    iconClassName: string;
};

type ExportTable = {
    title: string;
    headers: string[];
    rows: string[][];
};

const DEFAULT_BRANCH = "Assigned Branch";
const ALL_BRANCHES = "All Branches";

function isAllBranches(value: string) {
    return value.trim().toLowerCase() === "all branches";
}

const REPORT_CARDS: ReportCard[] = [
    {
        key: "inventory",
        title: "Inventory Report",
        subtitle: "View stock levels, item movement, and inventory valuation.",
        icon: Package,
        iconClassName: "bg-[#F1E8FF] text-[#6F3EE8]",
    },
    {
        key: "restock",
        title: "Restock Report",
        subtitle: "Identify low-stock items and recommended restock quantities.",
        icon: RotateCcw,
        iconClassName: "bg-[#FFF0DF] text-[#F47A18]",
    },
    {
        key: "sales",
        title: "POS Report",
        subtitle: "Analyze sales performance, revenue, and transaction summaries.",
        icon: DollarSign,
        iconClassName: "bg-[#E7F7EE] text-[#0E9A53]",
    },
    {
        key: "bookings",
        title: "Booking Report",
        subtitle: "Review booking activity, status, and revenue over time.",
        icon: CalendarDays,
        iconClassName: "bg-[#E8F2FF] text-[#2F7BEA]",
    },
    {
        key: "packages",
        title: "Packages Report",
        subtitle: "View all package offerings, details, and pricing information.",
        icon: Package,
        iconClassName: "bg-[#FFF3DB] text-[#E9A008]",
    },
    {
        key: "staff",
        title: "Employee Actions",
        subtitle: "Monitor ongoing actions and recent activity by employees.",
        icon: Users,
        iconClassName: "bg-[#F1E8FF] text-[#7A3FF2]",
    },
];

function getManilaDateValue(value: Date) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(value);

    const readPart = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value || "";

    return `${readPart("year")}-${readPart("month")}-${readPart("day")}`;
}

function getToday() {
    return getManilaDateValue(new Date());
}

function getMonthStart(date: string) {
    return `${date.slice(0, 7)}-01`;
}

function formatPeso(value: number) {
    return new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
        minimumFractionDigits: 2,
    }).format(Number(value || 0));
}

function formatNumber(value: number) {
    return new Intl.NumberFormat("en-PH").format(Number(value || 0));
}

function formatDate(value: string) {
    const normalizedDate = toReportDateValue(value);

    if (!normalizedDate) return "—";

    const parsedDate = new Date(`${normalizedDate}T12:00:00+08:00`);

    if (Number.isNaN(parsedDate.getTime())) return "—";

    return new Intl.DateTimeFormat("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "Asia/Manila",
    }).format(parsedDate);
}

function formatDateRange(startDate: string, endDate: string) {
    if (!startDate || !endDate) return "Selected period";
    if (startDate === endDate) return formatDate(startDate);

    return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

function getExpirationStatus(expiryDate?: string): ExpirationStatus {
    const normalizedDate = toReportDateValue(expiryDate);

    if (!normalizedDate) return "No Expiry";

    const today = getToday();

    if (normalizedDate < today) return "Expired";

    const soonLimit = new Date(`${today}T12:00:00`);
    soonLimit.setDate(soonLimit.getDate() + 30);
    const soonLimitValue = soonLimit.toISOString().slice(0, 10);

    return normalizedDate <= soonLimitValue ? "Soon to Expire" : "Good";
}

function expirationStatusClass(status: ExpirationStatus) {
    if (status === "Expired") return "bg-[#FCE9E7] text-[#C7372F]";
    if (status === "Soon to Expire") return "bg-[#FFF4D8] text-[#B66A00]";
    if (status === "Good") return "bg-[#E8F6EC] text-[#17733A]";
    return "bg-[#F2EEF5] text-[#766A7E]";
}

function getEarliestExpiryDate(values: Array<string | undefined>) {
    const dates = values
        .map((value) => toReportDateValue(value))
        .filter(Boolean)
        .sort();

    return dates[0] || "";
}

function getStoredSessionValue(keys: string[]) {
    if (typeof window === "undefined") {
        return "";
    }

    for (const key of keys) {
        const value =
            sessionStorage.getItem(key) ||
            localStorage.getItem(key) ||
            "";

        if (value.trim()) {
            return value.trim();
        }
    }

    return "";
}

function asLiveRecord(value: unknown): LiveApiRecord {
    return value && typeof value === "object"
        ? (value as LiveApiRecord)
        : {};
}

function asLiveNumber(value: unknown) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function asLiveText(...values: unknown[]) {
    for (const value of values) {
        const text = String(value ?? "").trim();

        if (text) {
            return text;
        }
    }

    return "";
}

function getLiveCollection(
    payload: unknown,
    keys: string[]
): unknown[] {
    if (Array.isArray(payload)) {
        return payload;
    }

    const direct = asLiveRecord(payload);

    for (const key of keys) {
        if (Array.isArray(direct[key])) {
            return direct[key] as unknown[];
        }
    }

    const nested = asLiveRecord(direct.data);

    for (const key of keys) {
        if (Array.isArray(nested[key])) {
            return nested[key] as unknown[];
        }
    }

    if (Array.isArray(direct.data)) {
        return direct.data as unknown[];
    }

    return [];
}

function getOrderRevenueSource(
    rawValue: unknown,
    orderId: string
): RevenueSource {
    const raw = asLiveRecord(rawValue);
    const explicitSource = asLiveText(
        raw.revenueSource,
        raw.revenue_source,
        raw.orderSource,
        raw.order_source,
        raw.orderType,
        raw.order_type,
        raw.transactionType,
        raw.transaction_type,
        raw.recordType,
        raw.record_type,
        raw.source,
        raw.module
    ).toLowerCase();

    const hasLinkedBookingField = Boolean(
        raw.bookingId ??
        raw.booking_id ??
        raw.bookingReference ??
        raw.booking_reference ??
        raw.booking_ref ??
        raw.bookingRef
    );

    if (hasLinkedBookingField) {
        return "booking";
    }

    const normalizedOrderId = String(orderId || "")
        .trim()
        .toUpperCase();

    if (
        normalizedOrderId.startsWith("POS-") ||
        normalizedOrderId.includes("-POS-") ||
        normalizedOrderId.includes("_POS_") ||
        // Standardized POS Order ID: STORE-BRANCH-MMDDYY-XXXX (e.g. SPS-B4-110326-0001)
        /^[A-Z0-9]{2,8}-[A-Z0-9]{2,8}-\d{6}-\d{4,}$/.test(normalizedOrderId)
    ) {
        return "pos";
    }

    if (
        explicitSource.includes("booking") ||
        explicitSource.includes("reservation") ||
        explicitSource.includes("package")
    ) {
        return "booking";
    }

    if (explicitSource.includes("pos")) {
        return "pos";
    }

    return "booking";
}

function getBookingReportAmount(raw: LiveApiRecord) {
    const values = [
        raw.agreed_price,
        raw.agreedPrice,
        raw.package_price,
        raw.packagePrice,
        raw.total_price,
        raw.totalPrice,
        raw.total_amount,
        raw.totalAmount,
        raw.amount,
        raw.price,
    ];

    for (const value of values) {
        const amount = asLiveNumber(value);

        if (amount > 0) {
            return amount;
        }
    }

    return 0;
}

function getInventoryStatus(
    stock: number,
    reorderLevel: number
): InventoryStatus {
    if (stock <= 0) {
        return "Out of Stock";
    }

    if (stock <= reorderLevel) {
        return "Low Stock";
    }

    return "In Stock";
}

function getLiveVariantName(variant: LiveApiRecord, index: number) {
    const directName = asLiveText(
        variant.name,
        variant.variantName,
        variant.variant_name,
        variant.label
    );

    if (directName) {
        return directName;
    }

    const rawValues =
        variant.variantValues ??
        variant.variant_values ??
        variant.values ??
        {};

    const values =
        rawValues && typeof rawValues === "object"
            ? Object.values(rawValues as Record<string, unknown>)
                .map((value) => String(value ?? "").trim())
                .filter(Boolean)
            : [];

    return values.join(", ") || `Variant ${index + 1}`;
}

function normalizeLiveInventoryProduct(
    rawValue: unknown,
    index: number,
    fallbackBranch: string
): InventoryItem {
    const raw = asLiveRecord(rawValue);
    const rawVariants = Array.isArray(raw.variants) ? raw.variants : [];
    const productId = asLiveText(raw.id, raw.productId, raw.product_id) || `live-product-${index + 1}`;

    const variants = rawVariants.map((rawVariant, variantIndex) => {
        const variant = asLiveRecord(rawVariant);
        const stock = asLiveNumber(variant.stock);
        const reorderLevel = asLiveNumber(
            variant.alertLevel ?? variant.alert_level ?? variant.reorderLevel ?? variant.reorder_level
        );

        return {
            id:
                asLiveText(variant.id, variant.variantId, variant.variant_id) ||
                `${productId}-variant-${variantIndex + 1}`,
            sku: asLiveText(variant.sku, variant.code) || undefined,
            name: getLiveVariantName(variant, variantIndex),
            stock,
            reorderLevel,
            costPrice: asLiveNumber(
                variant.originalPrice ?? variant.original_price ?? variant.costPrice ?? variant.cost_price
            ),
            salesPrice: asLiveNumber(
                variant.salesPrice ?? variant.sales_price ?? variant.price
            ),
            expiryDate:
                toReportDateValue(
                    variant.expiryDate ??
                    variant.expiry_date ??
                    variant.expirationDate ??
                    variant.expiration_date
                ) || undefined,
            lastUpdated:
                asLiveText(
                    variant.updatedAt,
                    variant.updated_at,
                    variant.lastUpdated,
                    variant.last_updated
                ) || undefined,
            updatedBy:
                asLiveText(
                    variant.updatedByName,
                    variant.updated_by_name,
                    variant.updatedBy,
                    variant.updated_by
                ) || undefined,
            status: getInventoryStatus(stock, reorderLevel),
        } satisfies InventoryVariant;
    });

    const hasVariants = Boolean(
        raw.hasVariants ?? raw.has_variants ?? variants.length > 0
    );

    const stock = hasVariants && variants.length > 0
        ? variants.reduce((total, variant) => total + variant.stock, 0)
        : asLiveNumber(raw.stock);

    const reorderLevel = hasVariants && variants.length > 0
        ? variants.reduce(
            (total, variant) => total + Number(variant.reorderLevel || 0),
            0
        )
        : asLiveNumber(
            raw.alertLevel ??
            raw.alert_level ??
            raw.reorderLevel ??
            raw.reorder_level
        );

    const hasOutOfStockVariant = variants.some(
        (variant) => variant.status === "Out of Stock"
    );
    const hasLowStockVariant = variants.some(
        (variant) => variant.status === "Low Stock"
    );

    const status: InventoryStatus =
        hasVariants && variants.length > 0
            ? hasOutOfStockVariant
                ? "Out of Stock"
                : hasLowStockVariant
                    ? "Low Stock"
                    : "In Stock"
            : getInventoryStatus(stock, reorderLevel);

    return {
        id: productId,
        product: asLiveText(raw.name, raw.productName, raw.product_name) || "Unnamed Product",
        category: asLiveText(raw.category, raw.categoryName, raw.category_name) || "Uncategorized",
        branch:
            asLiveText(raw.branchName, raw.branch_name, raw.branch) ||
            fallbackBranch ||
            "Assigned Branch",
        branchId: asLiveText(raw.branchId, raw.branch_id),
        stock,
        reorderLevel,
        status,
        costPrice: asLiveNumber(
            raw.originalPrice ?? raw.original_price ?? raw.costPrice ?? raw.cost_price
        ),
        salesPrice: asLiveNumber(
            raw.salesPrice ?? raw.sales_price ?? raw.price
        ),
        expiryDate:
            toReportDateValue(
                raw.expiryDate ??
                raw.expiry_date ??
                raw.expirationDate ??
                raw.expiration_date
            ) ||
            getEarliestExpiryDate(variants.map((variant) => variant.expiryDate)) ||
            undefined,
        lastUpdated:
            asLiveText(
                raw.updatedAt,
                raw.updated_at,
                raw.lastUpdated,
                raw.last_updated,
                raw.createdAt,
                raw.created_at
            ) || undefined,
        updatedBy:
            asLiveText(
                raw.updatedByName,
                raw.updated_by_name,
                raw.updatedBy,
                raw.updated_by,
                raw.modifiedBy,
                raw.modified_by
            ) || undefined,
        variants: variants.length > 0 ? variants : undefined,
    };
}

function toReportDateValue(value: unknown) {
    const text = String(value ?? "").trim();

    if (!text || text === "0000-00-00") {
        return "";
    }

    const dateOnlyMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (dateOnlyMatch) {
        return `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
    }

    const parsed = new Date(text);

    if (Number.isNaN(parsed.getTime())) {
        const leadingDate = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        return leadingDate
            ? `${leadingDate[1]}-${leadingDate[2]}-${leadingDate[3]}`
            : "";
    }

    return getManilaDateValue(parsed);
}

function isDateInSelectedRange(
    dateValue: string,
    startDate: string,
    endDate: string
) {
    return Boolean(
        dateValue &&
        (!startDate || dateValue >= startDate) &&
        (!endDate || dateValue <= endDate)
    );
}

function getLiveOrderLineItems(raw: LiveApiRecord): SaleLineItem[] {
    const rawItems = Array.isArray(raw.orderItems)
        ? raw.orderItems
        : Array.isArray(raw.order_items)
            ? raw.order_items
            : Array.isArray(raw.items)
                ? raw.items
                : Array.isArray(raw.lineItems)
                    ? raw.lineItems
                    : Array.isArray(raw.line_items)
                        ? raw.line_items
                        : [];

    return rawItems
        .map((rawItem) => {
            const item = asLiveRecord(rawItem);
            const name =
                asLiveText(
                    item.name,
                    item.itemName,
                    item.item_name,
                    item.productName,
                    item.product_name
                ) || "Item";
            const quantity = Math.max(
                0,
                asLiveNumber(item.quantity ?? item.qty)
            );
            const unitPrice = Math.max(
                0,
                asLiveNumber(
                    item.unitPrice ??
                    item.unit_price ??
                    item.price ??
                    item.salesPrice ??
                    item.sales_price
                )
            );
            const explicitLineTotal = Math.max(
                0,
                asLiveNumber(
                    item.lineTotal ??
                    item.line_total ??
                    item.subtotal ??
                    item.total
                )
            );
            const lineTotal =
                explicitLineTotal > 0
                    ? explicitLineTotal
                    : unitPrice * quantity;

            return {
                name,
                quantity,
                unitPrice,
                lineTotal,
            };
        })
        .filter((item) => item.name && item.quantity > 0);
}

function getLiveOrderItemsText(raw: LiveApiRecord) {
    const directItems = asLiveText(
        raw.item,
        raw.itemsText,
        raw.items_text,
        raw.orderItemsText,
        raw.order_items_text
    );

    if (directItems) {
        return directItems;
    }

    const rawItems = Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.order_items)
            ? raw.order_items
            : [];

    const itemLabels = rawItems
        .map((rawItem) => {
            const item = asLiveRecord(rawItem);
            const name =
                asLiveText(
                    item.name,
                    item.itemName,
                    item.item_name,
                    item.productName,
                    item.product_name
                ) || "Item";
            const quantity = asLiveNumber(item.quantity ?? item.qty);

            return quantity > 0 ? `${name} × ${quantity}` : name;
        })
        .filter(Boolean);

    return itemLabels.join(", ") || "No items recorded";
}

function parseItemsTextToLineItems(itemsText: string): SaleLineItem[] {
    if (!itemsText || itemsText === "No items recorded") return [];

    const matches = Array.from(
        itemsText.matchAll(/(.+?)\s+[×x]\s*(\d+)(?:,\s*|$)/g)
    );

    if (matches.length === 0) return [];

    return matches
        .map((match) => ({
            name: match[1].trim(),
            quantity: Math.max(0, Number(match[2]) || 0),
            unitPrice: 0,
            lineTotal: 0,
        }))
        .filter((item) => item.name && item.quantity > 0);
}

function distributeAmountAcrossLineItems(items: SaleLineItem[], totalAmount: number): SaleLineItem[] {
    const totalQty = sumBy(items, (item) => item.quantity) || 1;
    let remaining = Math.round(totalAmount * 100) / 100;

    return items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        const share = isLast
            ? remaining
            : Math.round(((item.quantity / totalQty) * totalAmount) * 100) / 100;

        remaining = Math.round((remaining - share) * 100) / 100;

        return {
            ...item,
            lineTotal: share,
            unitPrice: item.quantity > 0 ? Math.round((share / item.quantity) * 100) / 100 : 0,
        };
    });
}

function normalizeLivePosOrder(
    rawValue: unknown,
    index: number,
    fallbackBranch: string
): SaleRecord {
    const raw = asLiveRecord(rawValue);
    const orderId =
        asLiveText(
            raw.orderId,
            raw.order_id,
            raw.id,
            raw.reference,
            raw.referenceNo,
            raw.reference_no
        ) || `POS-ORDER-${index + 1}`;
    const date =
        [
            raw.orderDate,
            raw.order_date,
            raw.date,
            raw.createdAt,
            raw.created_at,
            raw.transactionDate,
            raw.transaction_date,
        ]
            .map((value) => toReportDateValue(value))
            .find(Boolean) || "";

    let lineItems = getLiveOrderLineItems(raw);
    const itemText = getLiveOrderItemsText(raw);
    const amount = asLiveNumber(raw.total ?? raw.amount ?? raw.grandTotal ?? raw.grand_total);
    const fallbackQuantity = asLiveNumber(raw.quantity ?? raw.totalQuantity ?? raw.total_quantity) || 1;

    // Automatically fallback to mapping root text as line items if a Cart structure is missing.
    // Try to split the concatenated items text into individual entries first;
    // only collapse into a single fake line item as a last resort.
    if (lineItems.length === 0) {
        const parsedFromText = parseItemsTextToLineItems(itemText);

        if (parsedFromText.length > 1) {
            lineItems = distributeAmountAcrossLineItems(parsedFromText, amount);
        } else {
            const fallbackName = asLiveText(raw.product, raw.productName, raw.product_name) || itemText;
            if (fallbackName && fallbackName !== "No items recorded") {
                lineItems = [{
                    name: fallbackName,
                    quantity: fallbackQuantity,
                    unitPrice: amount / fallbackQuantity,
                    lineTotal: amount,
                }];
            }
        }
    }

    const revenueSource = getOrderRevenueSource(raw, orderId);
    const structuredQuantity = sumBy(
        lineItems,
        (item) => item.quantity
    );

    return {
        id: orderId,
        reference: orderId,
        date,
        branch:
            asLiveText(raw.branchName, raw.branch_name, raw.branch) ||
            fallbackBranch ||
            "Assigned Branch",
        branchId: asLiveText(raw.branchId, raw.branch_id),
        customer:
            asLiveText(raw.customerName, raw.customer_name, raw.customer) ||
            "-",
        product: itemText,
        itemsText: itemText,
        lineItems,
        category: asLiveText(raw.category, raw.categoryName, raw.category_name),
        quantity:
            structuredQuantity || fallbackQuantity,
        amount,
        revenueSource,
        linkedBookingId:
            asLiveText(raw.bookingId, raw.booking_id) || undefined,
        linkedBookingReference:
            asLiveText(
                raw.bookingReference,
                raw.booking_reference,
                raw.booking_ref,
                raw.bookingRef
            ) || undefined,
        statusLabel:
            asLiveText(
                raw.status,
                raw.orderStatus,
                raw.order_status,
                raw.bookingStatus,
                raw.booking_status
            ) || undefined,
        cashier:
            asLiveText(
                raw.cashier,
                raw.cashierName,
                raw.cashier_name,
                raw.processedBy,
                raw.processed_by,
                raw.servedBy,
                raw.served_by,
                raw.staffName,
                raw.staff_name,
                raw.employeeName,
                raw.employee_name,
                raw.createdBy,
                raw.created_by,
                raw.soldBy,
                raw.sold_by
            ) || undefined,
    };
}

function normalizeLiveBookingStatus(value: unknown): BookingStatus {
    const normalized = asLiveText(value).toLowerCase();

    if (normalized === "canceled" || normalized === "cancelled") {
        return "cancelled";
    }

    if (normalized.includes("complete")) {
        return "completed";
    }

    if (normalized.includes("confirm")) {
        return "confirmed";
    }

    if (normalized.includes("prepar")) {
        return "preparing";
    }

    return "pending";
}

function normalizeLiveBooking(
    rawValue: unknown,
    index: number,
    fallbackBranch: string
): BookingRecord {
    const raw = asLiveRecord(rawValue);
    const id =
        asLiveText(raw.id, raw.bookingId, raw.booking_id) ||
        `BOOKING-${index + 1}`;
    const reference =
        asLiveText(
            raw.bookingReference,
            raw.booking_reference,
            raw.reference,
            raw.referenceNo,
            raw.reference_no,
            raw.referenceNumber,
            raw.reference_number
        ) || id;
    const status = normalizeLiveBookingStatus(
        raw.status ?? raw.bookingStatus ?? raw.booking_status
    );
    const statusLabel = asLiveText(
        raw.statusLabel,
        raw.status_label,
        raw.status,
        raw.bookingStatus,
        raw.booking_status
    );

    const date =
        [
            raw.completedAt,
            raw.completed_at,
            raw.eventDate,
            raw.event_date,
            raw.scheduleDate,
            raw.schedule_date,
            raw.bookingDate,
            raw.booking_date,
            raw.date,
            raw.updatedAt,
            raw.updated_at,
            raw.createdAt,
            raw.created_at,
        ]
            .map((value) => toReportDateValue(value))
            .find(Boolean) || "";

    const eventDate =
        [
            raw.eventDate,
            raw.event_date,
            raw.scheduleDate,
            raw.schedule_date,
            raw.bookingDate,
            raw.booking_date,
            raw.date,
        ]
            .map((value) => toReportDateValue(value))
            .find(Boolean) || date;

    return {
        id,
        reference,
        date,
        eventDate,
        scheduleTime:
            asLiveText(
                raw.scheduleTime,
                raw.schedule_time,
                raw.eventTime,
                raw.event_time,
                raw.time
            ) || undefined,
        branch:
            asLiveText(raw.branchName, raw.branch_name, raw.branch) ||
            fallbackBranch ||
            "Assigned Branch",
        branchId: asLiveText(raw.branchId, raw.branch_id) || undefined,
        customer:
            asLiveText(
                raw.customerName,
                raw.customer_name,
                raw.customer,
                raw.name,
                raw.fullName,
                raw.full_name,
                raw.facebookName,
                raw.facebook_name
            ) || "Customer",
        phone:
            asLiveText(raw.phone, raw.contactNumber, raw.contact_number) ||
            undefined,
        venue:
            asLiveText(
                raw.venue,
                raw.location,
                raw.eventVenue,
                raw.event_venue
            ) || undefined,
        packageName:
            asLiveText(
                raw.package,
                raw.packageName,
                raw.package_name,
                raw.packageTitle,
                raw.package_title,
                raw.serviceName,
                raw.service_name,
                raw.customOrder,
                raw.custom_order
            ) || "Custom booking",
        status,
        statusLabel:
            statusLabel ||
            `${status.charAt(0).toUpperCase()}${status.slice(1)}`,
        amount: getBookingReportAmount(raw),
        amountPaid:
            asLiveNumber(
                raw.amount_paid ??
                raw.amountPaid ??
                raw.paid_amount ??
                raw.paidAmount
            ) || undefined,
        requiredDownPayment:
            asLiveNumber(
                raw.required_down_payment ??
                raw.requiredDownPayment ??
                raw.down_payment_amount ??
                raw.downPaymentAmount
            ) || undefined,
        balance:
            asLiveNumber(
                raw.balance ?? raw.remainingBalance ?? raw.remaining_balance
            ) || undefined,
        paymentStatus:
            asLiveText(
                raw.payment_status,
                raw.paymentStatus,
                raw.payment
            ) || undefined,
        notes: asLiveText(raw.notes, raw.note) || undefined,
        createdBy:
            asLiveText(
                raw.createdBy,
                raw.created_by,
                raw.createdByName,
                raw.created_by_name,
                raw.bookedBy,
                raw.booked_by,
                raw.handledBy,
                raw.handled_by,
                raw.staffName,
                raw.staff_name,
                raw.employeeName,
                raw.employee_name,
                raw.updatedBy,
                raw.updated_by
            ) || undefined,
    };
}

function getSaleItemsLabel(sale: SaleRecord) {
    const directItems = String(sale.itemsText ?? "").trim();

    if (directItems) {
        return directItems;
    }

    return sale.quantity > 0
        ? `${sale.product} × ${formatNumber(sale.quantity)}`
        : sale.product || "No items recorded";
}

function sumBy<T>(items: T[], callback: (item: T) => number) {
    return items.reduce((total, item) => total + callback(item), 0);
}

// Normalizes the free-text `module` column from employee_actions into the
// fixed SystemModule union the reports UI (badges/filters) expects.
function normalizeSystemModule(value: string): SystemModule {
    const normalized = value.trim().toLowerCase();

    if (normalized.startsWith("book")) return "Bookings";
    if (normalized.startsWith("package")) return "Packages";
    if (normalized.startsWith("sales") || normalized.includes("pos")) return "Sales / POS";
    return "Inventory";
}

// Maps the real, already-logged rows from the employee_actions table
// (who did what, in which module, with which reference number, when) into
// the shape the Employee Actions History view renders. This is the single
// source of truth for "who added/deleted/ordered what" — nothing here is
// inferred or reconstructed from other report records.
function mapEmployeeActionsToStaffActivities(
    actions: EmployeeAction[]
): StaffActivity[] {
    return actions.map((item) => ({
        id: item.id,
        date: toReportDateValue(item.date) || item.date,
        time: item.time || undefined,
        staffName: item.employeeName || "Unknown Employee",
        role: item.employeeRole || "Staff",
        action: item.action || "Recorded action",
        module: normalizeSystemModule(item.module || "Inventory"),
        reference: item.referenceNumber || item.referenceId || undefined,
        details: item.details || undefined,
        branch: item.branch || "—",
        branchId: item.branchId,
    }));
}

function statusClass(status: string) {
    const value = status.toLowerCase();

    if (value.includes("out") || value === "cancelled") {
        return "bg-[#FCE9E7] text-[#B54235]";
    }

    if (
        value.includes("low") ||
        value === "pending" ||
        value === "preparing"
    ) {
        return "bg-[#FFF5D9] text-[#9A650B]";
    }

    if (value === "confirmed") {
        return "bg-[#F0EAFE] text-[#66429A]";
    }

    return "bg-[#E8F6EC] text-[#176C27]";
}

function riskClass(risk: ForecastRecord["riskLevel"]) {
    if (risk === "High") return "bg-[#FCE9E7] text-[#B54235]";
    if (risk === "Medium") return "bg-[#FFF5D9] text-[#9A650B]";
    return "bg-[#E8F6EC] text-[#176C27]";
}

function escapeHtml(value: string) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function normalizePdfText(value: string) {
    return String(value)
        .replace(/₱/g, "PHP ")
        .replace(/[–—]/g, "-")
        .replace(/•/g, "-")
        .replace(/↳/g, "-")
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[^\x20-\x7E]/g, "");
}

function escapePdf(value: string) {
    return normalizePdfText(value)
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
}

function downloadFile(filename: string, mimeType: string, content: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function getPdfColumnWeight(header: string) {
    const key = header.toLowerCase();

    if (
        key.includes("product") ||
        key.includes("package") ||
        key.includes("customer") ||
        key.includes("details") ||
        key.includes("inclusion")
    ) {
        return 1.7;
    }

    if (
        key.includes("reference") ||
        key.includes("branch") ||
        key.includes("category") ||
        key.includes("suggested")
    ) {
        return 1.35;
    }

    if (key.includes("date") || key.includes("schedule")) return 1.15;
    if (key.includes("current") || key.includes("forecast")) return 1.1;
    if (key.includes("status") || key.includes("risk")) return 0.95;

    return 1;
}

function isPdfNumericColumn(header: string) {
    const key = header.toLowerCase();

    return [
        "stock",
        "level",
        "quantity",
        "sales",
        "revenue",
        "price",
        "value",
        "count",
        "added",
        "amount",
        "bookings",
        "downpayment",
        "discount",
    ].some((word) => key.includes(word));
}

function wrapPdfText(value: string, maxCharacters: number, maxLines = 3) {
    const text = normalizePdfText(value) || "-";
    const words = text.split(" ");
    const lines: string[] = [];
    let currentLine = "";

    for (let word of words) {
        while (word.length > maxCharacters) {
            if (currentLine) {
                lines.push(currentLine);
                currentLine = "";
            }

            lines.push(word.slice(0, maxCharacters));
            word = word.slice(maxCharacters);

            if (lines.length >= maxLines) break;
        }

        if (lines.length >= maxLines) break;

        const candidate = currentLine ? `${currentLine} ${word}` : word;

        if (candidate.length <= maxCharacters) {
            currentLine = candidate;
        } else {
            if (currentLine) lines.push(currentLine);
            currentLine = word;
        }

        if (lines.length >= maxLines) break;
    }

    if (currentLine && lines.length < maxLines) {
        lines.push(currentLine);
    }

    const result = lines.length ? lines.slice(0, maxLines) : ["-"];

    if (
        lines.length > maxLines ||
        result.join(" ").length < text.length
    ) {
        const finalIndex = result.length - 1;
        result[finalIndex] =
            result[finalIndex].slice(0, Math.max(1, maxCharacters - 3)) + "...";
    }

    return result;
}

function createTablePdf({
                            title,
                            storeName,
                            branch,
                            dateRange,
                            headers,
                            rows,
                            maxCellLines = 3,
                        }: {
    title: string;
    storeName: string;
    branch: string;
    dateRange: string;
    headers: string[];
    rows: string[][];
    maxCellLines?: number;
}) {
    const pageWidth = 842;
    const pageHeight = 595;
    const marginX = 28;
    const marginBottom = 28;
    const contentWidth = pageWidth - marginX * 2;
    const regularFont = "F1";
    const boldFont = "F2";
    const fontSize = headers.length >= 8 ? 5.8 : headers.length >= 6 ? 6.5 : 7.2;
    const headerFontSize = Math.max(5.6, fontSize - 0.2);
    const lineHeight = fontSize + 2.2;
    const cellPaddingX = 4.5;
    const cellPaddingY = 4.5;

    const weights = headers.map(getPdfColumnWeight);
    const totalWeight = weights.reduce((total, weight) => total + weight, 0);

    let runningX = marginX;
    const columns = headers.map((header, index) => {
        const width = (contentWidth * weights[index]) / totalWeight;
        const column = {
            header,
            x: runningX,
            width,
            numeric: isPdfNumericColumn(header),
        };

        runningX += width;
        return column;
    });

    const characterLimits = columns.map((column) =>
        Math.max(6, Math.floor((column.width - cellPaddingX * 2) / (fontSize * 0.52)))
    );

    const headerLines = headers.map((header, index) =>
        wrapPdfText(header, characterLimits[index], 2)
    );
    const headerLineCount = Math.max(...headerLines.map((lines) => lines.length));
    const headerHeight = Math.max(
        20,
        headerLineCount * (headerFontSize + 1.8) + cellPaddingY * 2
    );

    const pages: string[] = [];
    let commands: string[] = [];
    let cursorY = 0;

    const point = (value: number) => Number(value.toFixed(2));

    function addText(
        value: string,
        x: number,
        y: number,
        size: number,
        font: string,
        color: [number, number, number]
    ) {
        commands.push(
            `q ${color.join(" ")} rg BT /${font} ${point(size)} Tf 1 0 0 1 ${point(
                x
            )} ${point(y)} Tm (${escapePdf(value)}) Tj ET Q`
        );
    }

    function fillRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: [number, number, number]
    ) {
        commands.push(
            `q ${color.join(" ")} rg ${point(x)} ${point(y)} ${point(width)} ${point(
                height
            )} re f Q`
        );
    }

    function strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: [number, number, number]
    ) {
        commands.push(
            `q ${color.join(" ")} RG 0.45 w ${point(x)} ${point(y)} ${point(
                width
            )} ${point(height)} re S Q`
        );
    }

    function drawTableHeader() {
        const bottomY = cursorY - headerHeight;

        fillRect(marginX, bottomY, contentWidth, headerHeight, [0.17, 0.09, 0.3]);
        strokeRect(marginX, bottomY, contentWidth, headerHeight, [0.77, 0.69, 0.84]);

        columns.forEach((column, index) => {
            if (index > 0) {
                commands.push(
                    `q 0.92 0.87 0.96 RG 0.35 w ${point(column.x)} ${point(
                        bottomY
                    )} m ${point(column.x)} ${point(cursorY)} l S Q`
                );
            }

            const lines = headerLines[index];
            lines.forEach((line, lineIndex) => {
                const textWidth = line.length * headerFontSize * 0.52;
                const textX = column.numeric
                    ? column.x + column.width - cellPaddingX - textWidth
                    : column.x + cellPaddingX;

                addText(
                    line,
                    textX,
                    cursorY - cellPaddingY - headerFontSize - lineIndex * (headerFontSize + 1.8),
                    headerFontSize,
                    boldFont,
                    [1, 1, 1]
                );
            });
        });

        cursorY = bottomY;
    }

    function drawPageTitle(continued: boolean) {
        addText(
            `StockNBook - ${title}${continued ? " (continued)" : ""}`,
            marginX,
            pageHeight - 32,
            14,
            boldFont,
            [0.1, 0.07, 0.13]
        );

        let metadataY = pageHeight - 49;

        addText(
            `Store: ${storeName}`,
            marginX,
            metadataY,
            8.5,
            regularFont,
            [0.21, 0.15, 0.27]
        );

        if (branch) {
            metadataY -= 13;
            addText(
                `Branch: ${branch}`,
                marginX,
                metadataY,
                8.5,
                regularFont,
                [0.21, 0.15, 0.27]
            );
        }

        metadataY -= 13;
        addText(
            `Date range: ${dateRange}`,
            marginX,
            metadataY,
            8.5,
            regularFont,
            [0.21, 0.15, 0.27]
        );

        const dividerY = metadataY - 8;
        commands.push(
            `q 0.84 0.79 0.9 RG 0.6 w ${marginX} ${dividerY} m ${
                pageWidth - marginX
            } ${dividerY} l S Q`
        );

        cursorY = dividerY - 1;
        drawTableHeader();
    }

    function finishPage() {
        if (commands.length > 0) {
            pages.push(commands.join("\n"));
            commands = [];
        }
    }

    function startPage(continued: boolean) {
        if (commands.length > 0) finishPage();
        drawPageTitle(continued);
    }

    function drawTableRow(row: string[], rowIndex: number) {
        const cellLines = columns.map((_, index) =>
            wrapPdfText(row[index] ?? "-", characterLimits[index], maxCellLines)
        );
        const maxLines = Math.max(...cellLines.map((lines) => lines.length));
        const rowHeight = Math.max(20, maxLines * lineHeight + cellPaddingY * 2);

        if (cursorY - rowHeight < marginBottom + 10) {
            startPage(true);
        }

        const rowBottom = cursorY - rowHeight;
        const rowColor: [number, number, number] =
            rowIndex % 2 === 0 ? [1, 1, 1] : [0.985, 0.977, 0.99];

        fillRect(marginX, rowBottom, contentWidth, rowHeight, rowColor);
        strokeRect(marginX, rowBottom, contentWidth, rowHeight, [0.86, 0.81, 0.9]);

        columns.forEach((column, index) => {
            if (index > 0) {
                commands.push(
                    `q 0.9 0.85 0.94 RG 0.3 w ${point(column.x)} ${point(
                        rowBottom
                    )} m ${point(column.x)} ${point(cursorY)} l S Q`
                );
            }

            cellLines[index].forEach((line, lineIndex) => {
                const textWidth = line.length * fontSize * 0.52;
                const textX = column.numeric
                    ? column.x + column.width - cellPaddingX - textWidth
                    : column.x + cellPaddingX;

                addText(
                    line,
                    textX,
                    cursorY - cellPaddingY - fontSize - lineIndex * lineHeight,
                    fontSize,
                    regularFont,
                    [0.1, 0.07, 0.13]
                );
            });
        });

        cursorY = rowBottom;
    }

    startPage(false);

    if (rows.length === 0) {
        addText(
            "No records found for the selected report period.",
            marginX + 8,
            cursorY - 24,
            9,
            regularFont,
            [0.4, 0.35, 0.46]
        );
    } else {
        rows.forEach((row, index) => drawTableRow(row, index));
    }

    finishPage();

    const pageStreams = pages.map(
        (stream, index) =>
            `${stream}\nq 0.42 0.35 0.48 rg BT /F1 7 Tf 1 0 0 1 ${pageWidth - 100} 16 Tm (Page ${
                index + 1
            } of ${pages.length}) Tj ET Q`
    );

    const pageObjectIds = pageStreams.map((_, index) => 5 + index * 2);
    const contentObjectIds = pageStreams.map((_, index) => 6 + index * 2);

    const objects: Record<number, string> = {
        1: "<< /Type /Catalog /Pages 2 0 R >>",
        2: `<< /Type /Pages /Kids [${pageObjectIds
            .map((id) => `${id} 0 R`)
            .join(" ")}] /Count ${pageObjectIds.length} >>`,
        3: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        4: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    };

    pageStreams.forEach((stream, index) => {
        const pageId = pageObjectIds[index];
        const contentId = contentObjectIds[index];

        objects[pageId] =
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
            `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;

        objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });

    const maxObjectId = Math.max(...Object.keys(objects).map(Number));
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [0];

    for (let id = 1; id <= maxObjectId; id += 1) {
        offsets[id] = pdf.length;
        pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }

    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${maxObjectId + 1}\n`;
    pdf += "0000000000 65535 f \n";

    for (let id = 1; id <= maxObjectId; id += 1) {
        pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size ${maxObjectId + 1} /Root 1 0 R >>\n`;
    pdf += `startxref\n${xrefOffset}\n%%EOF`;

    return pdf;
}

function getInventoryVariants(item: InventoryItem) {
    return Array.isArray(item.variants) ? item.variants : [];
}

function getVariantStatus(variant: InventoryVariant): InventoryStatus {
    if (variant.status) return variant.status;

    const reorderLevel = variant.reorderLevel ?? 0;

    if (variant.stock <= 0) return "Out of Stock";
    if (reorderLevel > 0 && variant.stock <= reorderLevel) return "Low Stock";

    return "In Stock";
}

type InventoryPriceRange = {
    min: number;
    max: number;
};

function getInventoryPriceRange(
    item: InventoryItem,
    priceKey: "costPrice" | "salesPrice"
): InventoryPriceRange | null {
    const variantPrices = getInventoryVariants(item)
        .map((variant) => variant[priceKey])
        .filter(
            (price): price is number =>
                typeof price === "number" && Number.isFinite(price) && price > 0
        );

    if (variantPrices.length > 0) {
        return {
            min: Math.min(...variantPrices),
            max: Math.max(...variantPrices),
        };
    }

    const directPrice = item[priceKey];

    if (
        typeof directPrice === "number" &&
        Number.isFinite(directPrice) &&
        directPrice > 0
    ) {
        return { min: directPrice, max: directPrice };
    }

    return null;
}

function getPriceRange(
    item: InventoryItem,
    priceKey: "costPrice" | "salesPrice"
) {
    const range = getInventoryPriceRange(item, priceKey);

    if (!range) return "—";

    return range.min === range.max
        ? formatPeso(range.min)
        : `${formatPeso(range.min)} - ${formatPeso(range.max)}`;
}

function InventoryPriceValue({
                                 item,
                                 priceKey,
                             }: {
    item: InventoryItem;
    priceKey: "costPrice" | "salesPrice";
}) {
    const range = getInventoryPriceRange(item, priceKey);

    if (!range) {
        return (
            <span className="flex w-full items-center justify-center text-center tabular-nums">
                —
            </span>
        );
    }

    if (range.min === range.max) {
        return (
            <span className="flex w-full items-center justify-center whitespace-nowrap text-center tabular-nums">
                {formatPeso(range.min)}
            </span>
        );
    }

    return (
        <span className="flex w-full flex-col items-center justify-center text-center tabular-nums leading-[1.15]">
            <span className="whitespace-nowrap">{formatPeso(range.min)}</span>
            <span className="w-full text-center" aria-hidden="true">
                -
            </span>
            <span className="whitespace-nowrap">{formatPeso(range.max)}</span>
        </span>
    );
}

function getBookingStatusLabel(booking: BookingRecord) {
    return (
        booking.statusLabel ||
        `${booking.status.charAt(0).toUpperCase()}${booking.status.slice(1)}`
    );
}

function getBookingPaymentDetails(booking: BookingRecord) {
    const packagePrice = Number(booking.amount || 0);
    const requiredDownPayment =
        Number(booking.requiredDownPayment ?? Math.round(packagePrice * 0.1)) || 0;

    const defaultAmountPaid =
        booking.status === "completed"
            ? packagePrice
            : booking.status === "confirmed" || booking.status === "preparing"
                ? requiredDownPayment
                : 0;

    const amountPaid = Math.min(
        Math.max(Number(booking.amountPaid ?? defaultAmountPaid) || 0, 0),
        packagePrice
    );

    const balance = Math.max(
        Number(booking.balance ?? packagePrice - amountPaid) || 0,
        0
    );

    const paymentStatus =
        booking.paymentStatus ||
        (amountPaid >= packagePrice && packagePrice > 0
            ? "Fully Paid"
            : amountPaid >= requiredDownPayment && amountPaid > 0
                ? "Down Payment Paid"
                : amountPaid > 0
                    ? "Partial Payment"
                    : "Payment Pending");

    return {
        packagePrice,
        requiredDownPayment,
        amountPaid,
        balance,
        paymentStatus,
    };
}

function StatusBadge({ status }: { status: string }) {
    return (
        <span
            className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${statusClass(
                status
            )}`}
        >
      {status}
    </span>
    );
}

function ActivityModuleBadge({ module }: { module: SystemModule }) {
    const className =
        module === "Bookings"
            ? "bg-[#F0EAFE] text-[#66429A]"
            : module === "Inventory"
                ? "bg-[#FFF5D9] text-[#9A650B]"
                : module === "Packages"
                    ? "bg-[#E8F4FF] text-[#25638A]"
                    : "bg-[#E8F6EC] text-[#176C27]";

    return (
        <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${className}`}>
      {module}
    </span>
    );
}

function StatCard({
                      label,
                      value,
                      helper,
                  }: {
    label: string;
    value: string;
    helper: string;
}) {
    return (
        <article className="rounded-[14px] border border-[#E6DDF0] bg-white p-3 shadow-sm">
            <p className="text-xs font-semibold text-[#806A8C]">
                {label}
            </p>
            <p className="mt-1 text-[19px] font-bold text-[#1A1220]">
                {value}
            </p>
            <p className="mt-1 text-xs text-[#7A6A84]">{helper}</p>
        </article>
    );
}

function StaffModuleFilterCard({
                                   label,
                                   value,
                                   active,
                                   onClick,
                               }: {
    label: string;
    value: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`group h-[82px] cursor-pointer rounded-[14px] border p-3 text-left shadow-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#2B174C]/30 ${
                active
                    ? "border-[#2B174C] bg-[#2B174C] text-white shadow-[0_8px_18px_rgba(43,23,76,0.18)] hover:bg-[#1B0D31] hover:shadow-[0_12px_24px_rgba(43,23,76,0.26)]"
                    : "border-[#E6DDF0] bg-white text-[#1A1220] hover:border-[#BFA3D5] hover:bg-[#FCF9FF] hover:shadow-[0_10px_22px_rgba(43,23,76,0.12)]"
            }`}
        >
            <p
                className={`truncate text-[11px] font-medium tracking-[0.08em] transition-colors ${
                    active
                        ? "text-[#EBDCFF]"
                        : "text-[#9B8AAA] group-hover:text-[#6F4D83]"
                }`}
            >
                {label}
            </p>

            <p className="mt-2 text-[19px] font-bold leading-none">
                {value}
            </p>
        </button>
    );
}

function BookingFilterCard({
                               label,
                               value,
                               active,
                               onClick,
                           }: {
    label: string;
    value: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`group h-[82px] cursor-pointer rounded-[14px] border p-3 text-left shadow-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#2B174C]/30 ${
                active
                    ? "border-[#2B174C] bg-[#2B174C] text-white shadow-[0_8px_18px_rgba(43,23,76,0.18)] hover:bg-[#1B0D31] hover:shadow-[0_12px_24px_rgba(43,23,76,0.26)]"
                    : "border-[#E6DDF0] bg-white text-[#1A1220] hover:border-[#BFA3D5] hover:bg-[#FCF9FF] hover:shadow-[0_10px_22px_rgba(43,23,76,0.12)]"
            }`}
        >
            <p
                className={`truncate text-[11px] font-medium tracking-[0.08em] transition-colors ${
                    active
                        ? "text-[#EBDCFF]"
                        : "text-[#9B8AAA] group-hover:text-[#6F4D83]"
                }`}
            >
                {label}
            </p>

            <p className="mt-2 text-[19px] font-bold leading-none">
                {value}
            </p>
        </button>
    );
}

function SectionCard({
                         title,
                         subtitle,
                         children,
                     }: {
    title: string;
    subtitle: string;
    children: ReactNode;
}) {
    return (
        <section className="overflow-hidden rounded-[14px] border border-[#E6DDF0] bg-white shadow-sm">
            <div className="border-b border-[#E6DDF0] bg-white px-3 py-3">
                <h3 className="text-[16px] font-bold text-[#1A1220]">
                    {title}
                </h3>
                <p className="mt-0.5 text-xs text-[#8A7A91]">{subtitle}</p>
            </div>
            <div className="p-3">{children}</div>
        </section>
    );
}

function InventoryExportMenu({
                                 onExportPdf,
                                 onExportXlsx,
                                 onExportDoc,
                                 label = "Export Filtered Inventory",
                             }: {
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
    label?: string;
}) {
    const [isOpen, setIsOpen] = useState(false);

    const runExport = (callback: () => void) => {
        callback();
        setIsOpen(false);
    };

    return (
        <div
            className="relative mt-4"
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setIsOpen(false);
                }
            }}
        >
            <button
                type="button"
                onClick={() => setIsOpen((current) => !current)}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#7C4DFF] bg-white text-[12px] font-bold text-[#6334D4] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#F4EDFF] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#7C4DFF]/20"
            >
                <FileSpreadsheet size={14} />
                {label}
                <ChevronDown
                    size={14}
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
            </button>

            {isOpen ? (
                <div
                    role="menu"
                    className="absolute bottom-[46px] left-0 right-0 z-30 overflow-hidden rounded-xl border border-[#E2D7EA] bg-white p-1.5 shadow-[0_14px_35px_rgba(43,23,76,0.18)]"
                >
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => runExport(onExportPdf)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] font-semibold text-[#3C2947] transition hover:bg-[#F6F0FC] hover:text-[#6334D4]"
                    >
                        <FileText size={14} />
                        Export as PDF
                    </button>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => runExport(onExportXlsx)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] font-semibold text-[#3C2947] transition hover:bg-[#F6F0FC] hover:text-[#6334D4]"
                    >
                        <FileSpreadsheet size={14} />
                        Export as XLSX
                    </button>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => runExport(onExportDoc)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] font-semibold text-[#3C2947] transition hover:bg-[#F6F0FC] hover:text-[#6334D4]"
                    >
                        <FileText size={14} />
                        Export as DOC
                    </button>
                </div>
            ) : null}
        </div>
    );
}

type SearchableSelectOption<T extends string> = {
    value: T;
    label: string;
};

type SearchableFilterSelectProps<T extends string> = {
    value: T;
    options: ReadonlyArray<SearchableSelectOption<T>>;
    onChange: (value: T) => void;
    icon: ComponentType<{
        size?: number;
        className?: string;
        strokeWidth?: number;
    }>;
    ariaLabel: string;
    className?: string;
};

function SearchableFilterSelect<T extends string>({
                                                      value,
                                                      options,
                                                      onChange,
                                                      icon: Icon,
                                                      ariaLabel,
                                                      className = "",
                                                  }: SearchableFilterSelectProps<T>) {
    const selectedLabel =
        options.find((option) => option.value === value)?.label || "";
    // null means the dropdown is closed; show the current selected label directly.
    const [searchQuery, setSearchQuery] = useState<string | null>(null);
    const isOpen = searchQuery !== null;
    const query = searchQuery ?? selectedLabel;

    const openDropdown = () => setSearchQuery((current) => current ?? selectedLabel);
    const closeDropdown = () => setSearchQuery(null);

    const filteredOptions = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();

        if (!normalizedQuery || normalizedQuery === selectedLabel.toLowerCase()) {
            return options;
        }

        return options.filter((option) =>
            option.label.toLowerCase().includes(normalizedQuery)
        );
    }, [options, query, selectedLabel]);

    const selectOption = (option: SearchableSelectOption<T>) => {
        onChange(option.value);
        closeDropdown();
    };

    return (
        <div
            className={`relative ${className}`}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    closeDropdown();
                }
            }}
        >
            <Icon
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-[#87748F]"
            />

            <input
                type="text"
                role="combobox"
                aria-label={ariaLabel}
                aria-expanded={isOpen}
                aria-autocomplete="list"
                value={query}
                onFocus={(event) => {
                    openDropdown();
                    event.currentTarget.select();
                }}
                onClick={openDropdown}
                onChange={(event) => {
                    setSearchQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && filteredOptions.length > 0) {
                        event.preventDefault();
                        selectOption(filteredOptions[0]);
                    }

                    if (event.key === "Escape") {
                        event.preventDefault();
                        closeDropdown();
                    }
                }}
                className="h-11 w-full rounded-xl border border-[#E3D9E9] bg-white pl-9 pr-8 text-[12px] font-semibold text-[#2D2035] shadow-sm outline-none transition focus:border-[#8D63C8] focus:ring-2 focus:ring-[#8D63C8]/10"
            />

            <button
                type="button"
                tabIndex={-1}
                aria-label={`Open ${ariaLabel}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setSearchQuery((current) => current === null ? selectedLabel : null)}
                className="absolute right-0 top-0 flex h-11 w-9 items-center justify-center text-[#6F5C7C]"
            >
                <ChevronDown
                    size={14}
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
            </button>

            {isOpen ? (
                <div
                    role="listbox"
                    className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-56 overflow-y-auto rounded-xl border border-[#E3D9E9] bg-white p-1.5 shadow-[0_14px_35px_rgba(43,23,76,0.18)]"
                >
                    {filteredOptions.length > 0 ? (
                        filteredOptions.map((option) => {
                            const isSelected = option.value === value;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => selectOption(option)}
                                    className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[12px] font-semibold transition ${
                                        isSelected
                                            ? "bg-[#F1E9FF] text-[#6334D4]"
                                            : "text-[#3C2947] hover:bg-[#F8F3FF] hover:text-[#6334D4]"
                                    }`}
                                >
                                    {option.label}
                                </button>
                            );
                        })
                    ) : (
                        <p className="px-3 py-2 text-[11px] text-[#8A7A91]">
                            No matching option found.
                        </p>
                    )}
                </div>
            ) : null}
        </div>
    );
}

type ReportFilterBarProps = {
    selectedReport: ReportKey | null;
    searchQuery: string;
    onSearchChange: (value: string) => void;
    startDate: string;
    endDate: string;
    onStartDateChange: (value: string) => void;
    onEndDateChange: (value: string) => void;
    categoryFilter: string;
    inventoryCategories: string[];
    onCategoryChange: (value: string) => void;
    bookingStatusFilter: BookingFilter;
    onBookingStatusChange: (value: BookingFilter) => void;
    packageStatusFilter: PackageStatusFilter;
    onPackageStatusChange: (value: PackageStatusFilter) => void;
    staffModuleFilter: StaffModuleFilter;
    onStaffModuleChange: (value: StaffModuleFilter) => void;
    showBranchFilter: boolean;
    branch: string;
    branchOptions: string[];
    onBranchChange: (value: string) => void;
    onClear: () => void;
};

function ReportFilterBar({
                             selectedReport,
                             searchQuery,
                             onSearchChange,
                             startDate,
                             endDate,
                             onStartDateChange,
                             onEndDateChange,
                             categoryFilter,
                             inventoryCategories,
                             onCategoryChange,
                             bookingStatusFilter,
                             onBookingStatusChange,
                             packageStatusFilter,
                             onPackageStatusChange,
                             staffModuleFilter,
                             onStaffModuleChange,
                             showBranchFilter,
                             branch,
                             branchOptions,
                             onBranchChange,
                             onClear,
                         }: ReportFilterBarProps) {
    const isInventory = selectedReport === "inventory";
    const isBooking = selectedReport === "bookings";
    const isPackages = selectedReport === "packages";
    const isStaff = selectedReport === "staff";
    const hasOptionFilter = isInventory || isBooking || isPackages || isStaff;
    const searchSpan = hasOptionFilter
        ? showBranchFilter
            ? "xl:col-span-3"
            : "xl:col-span-5"
        : showBranchFilter
            ? "xl:col-span-5"
            : "xl:col-span-7";
    const optionSpan = "xl:col-span-2";
    const bookingStatusOptions: Array<SearchableSelectOption<BookingFilter>> = [
        { value: "all", label: "All Status" },
        { value: "pending", label: "Pending" },
        { value: "confirmed", label: "Confirmed" },
        { value: "preparing", label: "Preparing" },
        { value: "completed", label: "Completed" },
        { value: "cancelled", label: "Cancelled" },
    ];
    const packageStatusOptions: Array<SearchableSelectOption<PackageStatusFilter>> = [
        { value: "all", label: "All Status" },
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
    ];
    const staffModuleOptions: Array<SearchableSelectOption<StaffModuleFilter>> = [
        { value: "all", label: "All Modules" },
        { value: "Bookings", label: "Bookings" },
        { value: "Inventory", label: "Inventory" },
        { value: "Packages", label: "Packages" },
        { value: "Sales / POS", label: "Sales / POS" },
    ];
    const searchableBranchOptions: Array<SearchableSelectOption<string>> =
        branchOptions.map((option) => ({ value: option, label: option }));

    const placeholder =
        selectedReport === "inventory"
            ? "Search products or variants..."
            : selectedReport === "restock"
                ? "Search restock records..."
                : selectedReport === "sales"
                    ? "Search POS order..."
                    : selectedReport === "bookings"
                        ? "Search booking or customer..."
                        : selectedReport === "staff"
                            ? "Search employee action..."
                            : "Search plans...";

    return (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-12">
            <label className={`relative sm:col-span-2 ${searchSpan}`}>
                <Search
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#887496]"
                />
                <input
                    value={searchQuery}
                    onChange={(event) => onSearchChange(event.target.value)}
                    placeholder={placeholder}
                    className="h-11 w-full rounded-xl border border-[#E3D9E9] bg-white pl-9 pr-3 text-[12px] text-[#1A1220] shadow-sm outline-none transition focus:border-[#8D63C8] focus:ring-2 focus:ring-[#8D63C8]/10"
                />
            </label>

            <label className="relative xl:col-span-2">
                <CalendarDays
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#87748F]"
                />
                <span className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2 text-[9px] font-bold tracking-[0.08em] text-[#8B7695]">
                    FROM
                </span>
                <input
                    type="date"
                    value={startDate}
                    max={endDate}
                    onChange={(event) => onStartDateChange(event.target.value)}
                    aria-label="Report start date"
                    className="h-11 w-full rounded-xl border border-[#E3D9E9] bg-white pb-0 pl-[72px] pr-2 text-[11px] font-semibold text-[#2D2035] shadow-sm outline-none transition focus:border-[#8D63C8]"
                />
            </label>

            <label className="relative xl:col-span-2">
                <CalendarDays
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#87748F]"
                />
                <span className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2 text-[9px] font-bold tracking-[0.08em] text-[#8B7695]">
                    TO
                </span>
                <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(event) => onEndDateChange(event.target.value)}
                    aria-label="Report end date"
                    className="h-11 w-full rounded-xl border border-[#E3D9E9] bg-white pb-0 pl-[58px] pr-2 text-[11px] font-semibold text-[#2D2035] shadow-sm outline-none transition focus:border-[#8D63C8]"
                />
            </label>

            {isInventory ? (
                <label className={`relative ${optionSpan}`}>
                    <Package
                        size={14}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#87748F]"
                    />
                    <select
                        value={categoryFilter}
                        onChange={(event) => onCategoryChange(event.target.value)}
                        className="h-11 w-full appearance-none rounded-xl border border-[#E3D9E9] bg-white pl-9 pr-8 text-[12px] font-semibold text-[#2D2035] shadow-sm outline-none transition focus:border-[#8D63C8]"
                    >
                        <option value="all">All Categories</option>
                        {inventoryCategories.map((category) => (
                            <option key={category} value={category}>
                                {category}
                            </option>
                        ))}
                    </select>
                    <ChevronDown
                        size={14}
                        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#6F5C7C]"
                    />
                </label>
            ) : null}

            {isBooking ? (
                <SearchableFilterSelect
                    className={optionSpan}
                    value={bookingStatusFilter}
                    options={bookingStatusOptions}
                    onChange={onBookingStatusChange}
                    icon={CalendarDays}
                    ariaLabel="Booking status filter"
                />
            ) : null}

            {isPackages ? (
                <SearchableFilterSelect
                    className={optionSpan}
                    value={packageStatusFilter}
                    options={packageStatusOptions}
                    onChange={onPackageStatusChange}
                    icon={Package}
                    ariaLabel="Package status filter"
                />
            ) : null}

            {isStaff ? (
                <SearchableFilterSelect
                    className={optionSpan}
                    value={staffModuleFilter}
                    options={staffModuleOptions}
                    onChange={onStaffModuleChange}
                    icon={Users}
                    ariaLabel="Employee action module filter"
                />
            ) : null}

            {showBranchFilter ? (
                <SearchableFilterSelect
                    className="xl:col-span-2"
                    value={branch}
                    options={searchableBranchOptions}
                    onChange={onBranchChange}
                    icon={Store}
                    ariaLabel="Branch filter"
                />
            ) : null}

            <button
                type="button"
                onClick={onClear}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#E3D9E9] bg-white px-3 text-[11px] font-semibold text-[#4F3B5C] shadow-sm transition-all duration-200 hover:border-[#A77CE8] hover:bg-[#F8F3FF] hover:text-[#5F2DB9] xl:col-span-1"
            >
                <RotateCcw size={14} />
                Clear
            </button>
        </div>
    );
}

type InventoryItemsTableProps = {
    items: InventoryItem[];
    showBranchColumn: boolean;
    expandedInventoryId: string | null;
    onToggleExpanded: (itemId: string) => void;
};

function InventoryItemsTable({
                                 items,
                                 showBranchColumn,
                                 expandedInventoryId,
                                 onToggleExpanded,
                             }: InventoryItemsTableProps) {
    const columnCount = showBranchColumn ? 10 : 9;

    return (
        <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup>
                <col className={showBranchColumn ? "w-[18%]" : "w-[25%]"} />
                {showBranchColumn ? <col className="w-[11%]" /> : null}
                <col className={showBranchColumn ? "w-[9%]" : "w-[13%]"} />
                <col className="w-[8%]" />
                <col className="w-[6%]" />
                <col className="w-[6%]" />
                <col className={showBranchColumn ? "w-[9%]" : "w-[10%]"} />
                <col className={showBranchColumn ? "w-[9%]" : "w-[10%]"} />
                <col className={showBranchColumn ? "w-[13%]" : "w-[12%]"} />
                <col className={showBranchColumn ? "w-[11%]" : "w-[10%]"} />
            </colgroup>

            <thead>
            <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                <th className="px-3 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Product
                </th>
                {showBranchColumn ? (
                    <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                        Branch
                    </th>
                ) : null}
                <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Category
                </th>
                <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Type
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Stock
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Alert
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Cost Price
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Selling Price
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Expiration Date
                </th>
                <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                    Status
                </th>
            </tr>
            </thead>

            <tbody>
            {items.length > 0 ? (
                items.map((item) => {
                    const variants = getInventoryVariants(item);
                    const hasVariants = variants.length > 0;
                    const isExpanded = expandedInventoryId === item.id;
                    const expirationStatus = getExpirationStatus(item.expiryDate);
                    const stockTextClass =
                        item.status === "Out of Stock"
                            ? "text-[#E3322A]"
                            : item.status === "Low Stock"
                                ? "text-[#F07800]"
                                : "text-[#12A150]";
                    const productTextClass =
                        expirationStatus === "Expired"
                            ? "text-[#D7312A]"
                            : "text-[#20152A]";

                    return (
                        <Fragment key={item.id}>
                            <tr
                                className={`border-b border-[#EFE8F2] transition-colors ${
                                    isExpanded
                                        ? "bg-[#F8F2FC]"
                                        : "bg-white hover:bg-[#FCFAFF]"
                                }`}
                            >
                                <td className="px-3 py-3 align-top">
                                    <div className="flex min-w-0 items-start gap-2">
                                        {hasVariants ? (
                                            <button
                                                type="button"
                                                onClick={() => onToggleExpanded(item.id)}
                                                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#4E2C66] transition hover:bg-[#EEE4F7] hover:text-[#6D35D1]"
                                                aria-label={
                                                    isExpanded
                                                        ? `Hide ${item.product} variants`
                                                        : `Show ${item.product} variants`
                                                }
                                            >
                                                {isExpanded ? (
                                                    <ChevronUp size={14} />
                                                ) : (
                                                    <ChevronDown size={14} />
                                                )}
                                            </button>
                                        ) : (
                                            <span className="block h-5 w-5 shrink-0" />
                                        )}

                                        <div className="min-w-0">
                                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                                <p className={`break-words font-semibold ${productTextClass}`}>
                                                    {item.product}
                                                </p>
                                                {expirationStatus === "Expired" ? (
                                                    <span className="shrink-0 rounded-full border border-[#F2B5B0] bg-[#FFF0EF] px-1.5 py-0.5 text-[8px] font-bold text-[#D7312A]">
                                                            Expired
                                                        </span>
                                                ) : null}
                                            </div>
                                            {hasVariants ? (
                                                <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                                    {variants.length} variant{variants.length === 1 ? "" : "s"}
                                                </p>
                                            ) : null}
                                        </div>
                                    </div>
                                </td>

                                {showBranchColumn ? (
                                    <td
                                        className="whitespace-normal break-words px-2 py-3 align-top leading-snug text-[#5F5267]"
                                        title={item.branch}
                                    >
                                        {item.branch}
                                    </td>
                                ) : null}

                                <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                                    {item.category}
                                </td>
                                <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                                    {hasVariants
                                        ? `${variants.length} variant${variants.length === 1 ? "" : "s"}`
                                        : "Regular"}
                                </td>
                                <td className={`px-2 py-3 text-center align-top font-bold ${stockTextClass}`}>
                                    {formatNumber(item.stock)}
                                </td>
                                <td className="px-2 py-3 text-center align-top font-semibold text-[#685674]">
                                    {formatNumber(item.reorderLevel)}
                                </td>
                                <td className="px-2 py-3 text-center align-top font-semibold text-[#5F5267]">
                                    <InventoryPriceValue item={item} priceKey="costPrice" />
                                </td>
                                <td className="px-2 py-3 text-center align-top font-bold text-[#251A2C]">
                                    <InventoryPriceValue item={item} priceKey="salesPrice" />
                                </td>
                                <td
                                    className={`px-2 py-3 text-center align-top text-[10px] font-semibold ${
                                        expirationStatus === "Expired"
                                            ? "text-[#D7312A]"
                                            : expirationStatus === "Soon to Expire"
                                                ? "text-[#D97706]"
                                                : "text-[#685674]"
                                    }`}
                                >
                                    {item.expiryDate ? formatDate(item.expiryDate) : "No Expiry"}
                                </td>
                                <td className="px-2 py-3 text-center align-top">
                                    <StatusBadge status={item.status} />
                                </td>
                            </tr>

                            {hasVariants && isExpanded
                                ? variants.map((variant) => {
                                    const variantExpiration = getExpirationStatus(
                                        variant.expiryDate
                                    );
                                    const variantStatus = getVariantStatus(variant);
                                    const variantStockClass =
                                        variantStatus === "Out of Stock"
                                            ? "text-[#E3322A]"
                                            : variantStatus === "Low Stock"
                                                ? "text-[#F07800]"
                                                : "text-[#12A150]";

                                    return (
                                        <tr
                                            key={variant.id}
                                            className="border-b border-[#E8DDF0] bg-[#FBF7FE] transition hover:bg-[#F6EFFB]"
                                        >
                                            <td className="px-3 py-3 align-top">
                                                <div className="flex min-w-0 items-start gap-3 pl-8">
                                                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#9B65D6]" />
                                                    <div className="min-w-0">
                                                        <p className="break-words font-semibold text-[#3C2947]">
                                                            {variant.name}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>

                                            {showBranchColumn ? (
                                                <td className="px-2 py-3 align-top text-[#9A8CA2]">—</td>
                                            ) : null}
                                            <td className="px-2 py-3 align-top text-[#9A8CA2]">—</td>
                                            <td className="px-2 py-3 align-top text-[#6A5D6F]">Variant</td>
                                            <td className={`px-2 py-3 text-center align-top font-bold ${variantStockClass}`}>
                                                {formatNumber(variant.stock)}
                                            </td>
                                            <td className="px-2 py-3 text-center align-top text-[#6A5D6F]">
                                                {formatNumber(variant.reorderLevel ?? 0)}
                                            </td>
                                            <td className="px-2 py-3 text-center align-top text-[#6A5D6F]">
                                                <span className="flex w-full items-center justify-center whitespace-nowrap text-center tabular-nums">
                                                    {typeof variant.costPrice === "number" && variant.costPrice > 0
                                                        ? formatPeso(variant.costPrice)
                                                        : "—"}
                                                </span>
                                            </td>
                                            <td className="px-2 py-3 text-center align-top font-semibold text-[#251A2C]">
                                                <span className="flex w-full items-center justify-center whitespace-nowrap text-center tabular-nums">
                                                    {typeof variant.salesPrice === "number" && variant.salesPrice > 0
                                                        ? formatPeso(variant.salesPrice)
                                                        : "—"}
                                                </span>
                                            </td>
                                            <td
                                                className={`px-2 py-3 text-center align-top text-[10px] font-semibold ${
                                                    variantExpiration === "Expired"
                                                        ? "text-[#D7312A]"
                                                        : variantExpiration === "Soon to Expire"
                                                            ? "text-[#D97706]"
                                                            : "text-[#685674]"
                                                }`}
                                            >
                                                {variant.expiryDate
                                                    ? formatDate(variant.expiryDate)
                                                    : "No Expiry"}
                                            </td>
                                            <td className="px-2 py-3 text-center align-top">
                                                <StatusBadge status={variantStatus} />
                                            </td>
                                        </tr>
                                    );
                                })
                                : null}
                        </Fragment>
                    );
                })
            ) : (
                <tr>
                    <td
                        colSpan={columnCount}
                        className="px-4 py-14 text-center text-sm text-[#8A7A91]"
                    >
                        No inventory items match the selected filters.
                    </td>
                </tr>
            )}
            </tbody>
        </table>
    );
}

type InventoryReportViewProps = {
    items: InventoryItem[];
    showBranchColumn: boolean;
    expandedInventoryId: string | null;
    onToggleExpanded: (itemId: string) => void;
    inStockCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    soonToExpireCount: number;
    expiredCount: number;
    goodExpirationCount: number;
    categorySummary: Array<{ name: string; count: number }>;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function InventoryReportView({
                                 items,
                                 showBranchColumn,
                                 expandedInventoryId,
                                 onToggleExpanded,
                                 inStockCount,
                                 lowStockCount,
                                 outOfStockCount,
                                 soonToExpireCount,
                                 expiredCount,
                                 goodExpirationCount,
                                 categorySummary,
                                 onExportPdf,
                                 onExportXlsx,
                                 onExportDoc,
                             }: InventoryReportViewProps) {
    const totalStockCounted = inStockCount + lowStockCount + outOfStockCount;
    const totalExpirationCounted =
        goodExpirationCount + soonToExpireCount + expiredCount;

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">
                        Inventory Report History
                    </h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review current stock, prices, variants, and expiration status for every item.
                    </p>
                </div>

                <InventoryItemsTable
                    items={items}
                    showBranchColumn={showBranchColumn}
                    expandedInventoryId={expandedInventoryId}
                    onToggleExpanded={onToggleExpanded}
                />
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">
                    Inventory Summary
                </h2>

                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    <SummaryMetricRow label="In Stock" value={inStockCount} dot="bg-[#22B65B]" />
                    <SummaryMetricRow label="Low Stock" value={lowStockCount} dot="bg-[#F6A800]" />
                    <SummaryMetricRow label="Out of Stock" value={outOfStockCount} dot="bg-[#EF3E38]" />
                    <SummaryMetricRow label="Soon to Expire" value={soonToExpireCount} dot="bg-[#F6A800]" />
                    <SummaryMetricRow label="Expired" value={expiredCount} dot="bg-[#EF3E38]" />
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">
                        Stock Status Breakdown
                    </h3>

                    <div className="mt-3 flex items-center gap-4">
                        <div
                            className="relative h-20 w-20 shrink-0 rounded-full"
                            style={{
                                background: (() => {
                                    const total = Math.max(totalStockCounted, 1);
                                    const inStockEnd = (inStockCount / total) * 100;
                                    const lowStockEnd =
                                        ((inStockCount + lowStockCount) / total) * 100;

                                    return `conic-gradient(
                                        #22B65B 0% ${inStockEnd}%,
                                        #F6A800 ${inStockEnd}% ${lowStockEnd}%,
                                        #EF3E38 ${lowStockEnd}% 100%
                                    )`;
                                })(),
                            }}
                        >
                            <span className="absolute inset-[14px] rounded-full bg-white" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                            {[
                                { label: "In Stock", count: inStockCount, dot: "bg-[#22B65B]" },
                                { label: "Low Stock", count: lowStockCount, dot: "bg-[#F6A800]" },
                                { label: "Out of Stock", count: outOfStockCount, dot: "bg-[#EF3E38]" },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-2 text-[10px]"
                                >
                                    <span className="flex min-w-0 items-center gap-2 text-[#5F5267]">
                                        <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                                        <span className="truncate">{item.label}</span>
                                    </span>
                                    <span className="font-bold text-[#251A2C]">
                                        {formatNumber(item.count)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">
                        Expiration Status Breakdown
                    </h3>

                    <div className="mt-3 flex items-center gap-4">
                        <div
                            className="relative h-20 w-20 shrink-0 rounded-full"
                            style={{
                                background: (() => {
                                    const total = Math.max(totalExpirationCounted, 1);
                                    const goodEnd = (goodExpirationCount / total) * 100;
                                    const soonEnd =
                                        ((goodExpirationCount + soonToExpireCount) / total) * 100;

                                    return `conic-gradient(
                                        #22B65B 0% ${goodEnd}%,
                                        #F6A800 ${goodEnd}% ${soonEnd}%,
                                        #EF3E38 ${soonEnd}% 100%
                                    )`;
                                })(),
                            }}
                        >
                            <span className="absolute inset-[14px] rounded-full bg-white" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                            {[
                                { label: "Good / No Expiry", count: goodExpirationCount, dot: "bg-[#22B65B]" },
                                { label: "Soon to Expire", count: soonToExpireCount, dot: "bg-[#F6A800]" },
                                { label: "Expired", count: expiredCount, dot: "bg-[#EF3E38]" },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-2 text-[10px]"
                                >
                                    <span className="flex min-w-0 items-center gap-2 text-[#5F5267]">
                                        <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                                        <span className="truncate">{item.label}</span>
                                    </span>
                                    <span className="font-bold text-[#251A2C]">
                                        {formatNumber(item.count)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">All Categories</h3>
                    <div className="mt-3">
                        <SummaryBarList
                            items={categorySummary.map((category) => ({
                                name: category.name,
                                value: category.count,
                            }))}
                            emptyText="No category data available."
                        />
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Filtered Inventory"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

type RestockReportViewProps = {
    records: RestockRecord[];
    showBranchColumn: boolean;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function RestockReportView({
                               records,
                               showBranchColumn,
                               onExportPdf,
                               onExportXlsx,
                               onExportDoc,
                           }: RestockReportViewProps) {
    const totalUnitsAdded = sumBy(records, (item) => item.quantityAdded);
    const productsRestocked = new Set(
        records.map((item) => item.product.trim().toLowerCase()).filter(Boolean)
    ).size;
    const variantsRestocked = new Set(
        records
            .map((item) => item.variantName?.trim().toLowerCase() || "")
            .filter(Boolean)
    ).size;

    const restockByProduct = Array.from(
        records.reduce((summary, item) => {
            const product = item.product || "Unnamed Product";
            summary.set(
                product,
                (summary.get(product) || 0) + Number(item.quantityAdded || 0)
            );
            return summary;
        }, new Map<string, number>())
    )
        .map(([name, quantity]) => ({ name, quantity }))
        .sort((left, right) => right.quantity - left.quantity)
        .slice(0, 6);

    const largestRestockQuantity = Math.max(
        1,
        ...restockByProduct.map((item) => item.quantity)
    );
    const columnCount = showBranchColumn ? 8 : 7;

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">
                        Restock Report History
                    </h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review product restocks, quantities added, stock movement, and receiving details.
                    </p>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                        <col className={showBranchColumn ? "w-[13%]" : "w-[14%]"} />
                        <col className={showBranchColumn ? "w-[22%]" : "w-[27%]"} />
                        {showBranchColumn ? <col className="w-[12%]" /> : null}
                        <col className={showBranchColumn ? "w-[10%]" : "w-[11%]"} />
                        <col className={showBranchColumn ? "w-[9%]" : "w-[10%]"} />
                        <col className={showBranchColumn ? "w-[10%]" : "w-[11%]"} />
                        <col className={showBranchColumn ? "w-[10%]" : "w-[11%]"} />
                        <col className={showBranchColumn ? "w-[14%]" : "w-[16%]"} />
                    </colgroup>

                    <thead>
                    <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                        <th className="px-3 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Date
                        </th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Product
                        </th>
                        {showBranchColumn ? (
                            <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                                Branch
                            </th>
                        ) : null}
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Type
                        </th>
                        <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Stock Before
                        </th>
                        <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Qty Added
                        </th>
                        <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Current Stock
                        </th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Received By
                        </th>
                    </tr>
                    </thead>

                    <tbody>
                    {records.length > 0 ? (
                        records.map((item) => {
                            const stockBefore =
                                typeof item.stockBefore === "number"
                                    ? item.stockBefore
                                    : Math.max(
                                        Number(item.currentStock || 0) -
                                        Number(item.quantityAdded || 0),
                                        0
                                    );

                            return (
                                <tr
                                    key={item.id}
                                    className="border-b border-[#EFE8F2] bg-white transition-colors hover:bg-[#FCFAFF]"
                                >
                                    <td className="px-3 py-3 align-top">
                                        <p className="font-semibold text-[#1A1220]">
                                            {formatDate(item.date)}
                                        </p>
                                        <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                            {item.reference || item.id}
                                        </p>
                                    </td>

                                    <td className="px-2 py-3 align-top">
                                        <p className="break-words font-semibold text-[#20152A]">
                                            {item.product}
                                        </p>
                                        <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                            {item.variantName || "Regular product"}
                                        </p>
                                    </td>

                                    {showBranchColumn ? (
                                        <td
                                            className="whitespace-normal break-words px-2 py-3 align-top leading-snug text-[#5F5267]"
                                            title={item.branch}
                                        >
                                            {item.branch}
                                        </td>
                                    ) : null}

                                    <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                                        {item.variantName ? "Variant" : "Regular"}
                                    </td>
                                    <td className="px-2 py-3 text-center align-top font-semibold tabular-nums text-[#685674]">
                                        {formatNumber(stockBefore)}
                                    </td>
                                    <td className="px-2 py-3 text-center align-top font-bold tabular-nums text-[#12A150]">
                                        +{formatNumber(item.quantityAdded)}
                                    </td>
                                    <td className="px-2 py-3 text-center align-top font-bold tabular-nums text-[#1A1220]">
                                        {formatNumber(item.currentStock)}
                                    </td>
                                    <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                                        {item.receivedBy || "Not recorded"}
                                    </td>
                                </tr>
                            );
                        })
                    ) : (
                        <tr>
                            <td
                                colSpan={columnCount}
                                className="px-4 py-14 text-center text-sm text-[#8A7A91]"
                            >
                                No restock records match the selected filters.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">
                    Restock Summary
                </h2>

                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    {[
                        {
                            label: "Restock Records",
                            value: records.length,
                            dot: "bg-[#7A45E8]",
                        },
                        {
                            label: "Units Added",
                            value: totalUnitsAdded,
                            dot: "bg-[#22B65B]",
                        },
                        {
                            label: "Products Restocked",
                            value: productsRestocked,
                            dot: "bg-[#FF8A00]",
                        },
                        {
                            label: "Variants Restocked",
                            value: variantsRestocked,
                            dot: "bg-[#2F80ED]",
                        },
                    ].map((summary) => (
                        <div
                            key={summary.label}
                            className="flex w-full items-center justify-between gap-3 px-1 py-2 text-[#392A42]"
                        >
                            <span className="flex items-center gap-2 text-[11px] font-semibold">
                                <span className={`h-2.5 w-2.5 rounded-full ${summary.dot}`} />
                                {summary.label}
                            </span>
                            <span className="text-[12px] font-bold tabular-nums">
                                {formatNumber(summary.value)}
                            </span>
                        </div>
                    ))}
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">
                        Most Restocked Products
                    </h3>
                    <div className="mt-3 space-y-2">
                        {restockByProduct.length > 0 ? (
                            restockByProduct.map((item) => (
                                <div
                                    key={item.name}
                                    className="grid grid-cols-[72px_1fr_auto] items-center gap-1.5 text-[9px]"
                                >
                                    <span className="truncate text-[#5F5267]" title={item.name}>
                                        {item.name}
                                    </span>
                                    <span className="h-1.5 overflow-hidden rounded-full bg-[#EFE9F4]">
                                        <span
                                            className="block h-full rounded-full bg-[#7041E5]"
                                            style={{
                                                width: `${
                                                    (item.quantity / largestRestockQuantity) * 100
                                                }%`,
                                            }}
                                        />
                                    </span>
                                    <span className="font-bold tabular-nums text-[#251A2C]">
                                        {formatNumber(item.quantity)}
                                    </span>
                                </div>
                            ))
                        ) : (
                            <p className="text-[10px] text-[#8A7A91]">
                                No restock product data available.
                            </p>
                        )}
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Filtered Restock"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

type SummaryMetricRowProps = {
    label: string;
    value: string | number;
    dot: string;
    active?: boolean;
    onClick?: () => void;
};

function SummaryMetricRow({
                              label,
                              value,
                              dot,
                              active = false,
                              onClick,
                          }: SummaryMetricRowProps) {
    const content = (
        <>
            <span className="flex min-w-0 items-center gap-2 text-[11px] font-semibold">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                <span className="truncate">{label}</span>
            </span>
            <span className="shrink-0 text-[12px] font-bold tabular-nums">
                {typeof value === "number" ? formatNumber(value) : value}
            </span>
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                className={`flex w-full items-center justify-between gap-3 px-1 py-2 text-left transition hover:bg-[#FAF6FF] ${
                    active ? "text-[#5C2FC0]" : "text-[#392A42]"
                }`}
            >
                {content}
            </button>
        );
    }

    return (
        <div className="flex w-full items-center justify-between gap-3 px-1 py-2 text-[#392A42]">
            {content}
        </div>
    );
}

type SummaryBarItem = {
    name: string;
    value: number;
    orderCount?: number;
    salesAmount?: number;
};

function SummaryBarList({
                            items,
                            emptyText,
                            interactive = false,
                        }: {
    items: SummaryBarItem[];
    emptyText: string;
    interactive?: boolean;
}) {
    const [expandedItem, setExpandedItem] = useState<string | null>(null);
    const maximum = Math.max(1, ...items.map((item) => item.value));

    if (items.length === 0) {
        return <p className="text-[10px] text-[#8A7A91]">{emptyText}</p>;
    }

    return (
        <div className="space-y-2">
            {items.map((item, index) => {
                const isExpanded = interactive && expandedItem === item.name;
                const percentage = Math.round((item.value / maximum) * 100);

                if (!interactive) {
                    return (
                        <div
                            key={item.name}
                            className="grid grid-cols-[72px_1fr_auto] items-center gap-1.5 text-[9px]"
                        >
                            <span className="truncate text-[#5F5267]" title={item.name}>
                                {item.name}
                            </span>
                            <span className="h-1.5 overflow-hidden rounded-full bg-[#EFE9F4]">
                                <span
                                    className="block h-full rounded-full bg-[#7041E5]"
                                    style={{ width: `${percentage}%` }}
                                />
                            </span>
                            <span className="font-bold tabular-nums text-[#251A2C]">
                                {formatNumber(item.value)}
                            </span>
                        </div>
                    );
                }

                return (
                    <div
                        key={item.name}
                        className={`overflow-hidden rounded-[10px] border transition ${
                            isExpanded
                                ? "border-[#CDB8F8] bg-[#FAF7FF]"
                                : "border-transparent bg-white hover:border-[#E7DCF2] hover:bg-[#FCFAFF]"
                        }`}
                    >
                        <button
                            type="button"
                            onClick={() =>
                                setExpandedItem((current) =>
                                    current === item.name ? null : item.name
                                )
                            }
                            className="w-full px-2 py-2 text-left"
                            aria-expanded={isExpanded}
                            title={`View details for ${item.name}`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F0E9FF] text-[9px] font-bold text-[#6840C6]">
                                        {index + 1}
                                    </span>
                                    <span className="truncate text-[10px] font-semibold text-[#392A42]">
                                        {item.name}
                                    </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                    <span className="text-[10px] font-bold tabular-nums text-[#251A2C]">
                                        {formatNumber(item.value)}
                                    </span>
                                    {isExpanded ? (
                                        <ChevronUp className="h-3.5 w-3.5 text-[#775F86]" />
                                    ) : (
                                        <ChevronDown className="h-3.5 w-3.5 text-[#775F86]" />
                                    )}
                                </div>
                            </div>

                            <div className="mt-2 flex items-center gap-2">
                                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EFE9F4]">
                                    <span
                                        className="block h-full rounded-full bg-[#7041E5] transition-all duration-300"
                                        style={{ width: `${percentage}%` }}
                                    />
                                </span>
                                <span className="w-8 text-right text-[8px] font-semibold tabular-nums text-[#806F89]">
                                    {percentage}%
                                </span>
                            </div>
                        </button>

                        {isExpanded ? (
                            <div className="grid grid-cols-2 gap-2 border-t border-[#E9DFF1] px-2 py-2.5">
                                <div className="rounded-[8px] bg-white px-2 py-2">
                                    <p className="text-[8px] uppercase tracking-[0.05em] text-[#8A7A91]">
                                        Units Sold
                                    </p>
                                    <p className="mt-1 text-[11px] font-bold tabular-nums text-[#251A2C]">
                                        {formatNumber(item.value)}
                                    </p>
                                </div>
                                <div className="rounded-[8px] bg-white px-2 py-2">
                                    <p className="text-[8px] uppercase tracking-[0.05em] text-[#8A7A91]">
                                        Orders
                                    </p>
                                    <p className="mt-1 text-[11px] font-bold tabular-nums text-[#251A2C]">
                                        {formatNumber(item.orderCount || 0)}
                                    </p>
                                </div>
                                <div className="col-span-2 rounded-[8px] bg-white px-2 py-2">
                                    <p className="text-[8px] uppercase tracking-[0.05em] text-[#8A7A91]">
                                        POS Sales
                                    </p>
                                    <p className="mt-1 text-[11px] font-bold tabular-nums text-[#12A150]">
                                        {formatPeso(item.salesAmount || 0)}
                                    </p>
                                </div>
                            </div>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}

function PosRow({ item, showBranchColumn }: { item: SaleRecord; showBranchColumn: boolean }) {
    const [isExpanded, setIsExpanded] = useState(false);
    const lineItems = item.lineItems || [];
    const hasLineItems = lineItems.length > 0;

    return (
        <Fragment>
            <tr className={`border-b border-[#EFE8F2] transition-colors ${isExpanded ? "bg-[#F8F2FC]" : "bg-white hover:bg-[#FCFAFF]"}`}>
                <td className="px-3 py-3 align-top">
                    <div className="flex min-w-0 items-start gap-2">
                        {hasLineItems ? (
                            <button
                                type="button"
                                onClick={() => setIsExpanded(!isExpanded)}
                                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#4E2C66] transition hover:bg-[#EEE4F7] hover:text-[#6D35D1]"
                                aria-label={isExpanded ? "Hide items" : "Show items"}
                            >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                        ) : (
                            <span className="block h-5 w-5 shrink-0" />
                        )}
                        <div className="min-w-0">
                            <p className="break-words font-mono text-[10px] font-semibold text-[#1A1220]">
                                {item.reference || item.id}
                            </p>
                            {hasLineItems ? (
                                <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                    {lineItems.length} item{lineItems.length === 1 ? "" : "s"}
                                </p>
                            ) : null}
                        </div>
                    </div>
                </td>
                {showBranchColumn ? (
                    <td className="break-words px-3 py-3 align-top text-[#5F5267]">
                        {item.branch || "—"}
                    </td>
                ) : null}
                <td className="px-3 py-3 text-center align-top text-[#5F5267]">
                    <span className="font-semibold tabular-nums text-[#1A1220]">
                        {formatNumber(item.quantity || sumBy(lineItems, (line) => line.quantity))}
                    </span>
                </td>
                <td className="px-3 py-3 text-right align-top font-bold tabular-nums text-[#1A1220]">
                    {formatPeso(item.amount)}
                </td>
                <td className="whitespace-nowrap px-3 py-3 align-top font-semibold text-[#1A1220]">
                    {formatDate(item.date)}
                </td>
            </tr>

            {hasLineItems && isExpanded ? (
                lineItems.map((line, idx) => {
                    const qty = line.quantity && line.quantity > 0 ? line.quantity : 1;
                    const unitPrice = line.unitPrice || 0;
                    const lineTotal = line.lineTotal || (unitPrice * qty) || 0;

                    return (
                        <tr key={idx} className="border-b border-[#E8DDF0] bg-[#FBF7FE] transition hover:bg-[#F6EFFB]">
                            <td colSpan={showBranchColumn ? 5 : 4} className="px-3 py-3 align-top">
                                <div className="flex min-w-0 items-start justify-between gap-3 pl-8">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#9B65D6]" />
                                        <div className="min-w-0">
                                            <p className="break-words font-semibold text-[#3C2947]">
                                                {line.name}
                                            </p>
                                            <p className="mt-0.5 text-[10px] text-[#8C7A95]">
                                                {`× ${qty}`}
                                            </p>
                                        </div>
                                    </div>
                                    {lineTotal > 0 ? (
                                        <div className="shrink-0 text-right">
                                            <p className="font-semibold tabular-nums text-[#3C2947]">
                                                {formatPeso(lineTotal)}
                                            </p>
                                            {unitPrice > 0 ? (
                                                <p className="mt-0.5 text-[10px] tabular-nums text-[#9A8CA2]">
                                                    {`${formatPeso(unitPrice)} each`}
                                                </p>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            </td>
                        </tr>
                    );
                })
            ) : null}
        </Fragment>
    );
}

type PosReportViewProps = {
    records: SaleRecord[];
    showBranchColumn: boolean;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function PosReportView({
                           records,
                           showBranchColumn,
                           onExportPdf,
                           onExportXlsx,
                           onExportDoc,
                       }: PosReportViewProps) {
    const totalSalesValue = sumBy(records, (item) => item.amount);
    const totalItemsSold = sumBy(records, (item) => item.quantity);
    const averageTransaction = records.length
        ? totalSalesValue / records.length
        : 0;

    const topSellingSummary = new Map<
        string,
        {
            value: number;
            orderCount: number;
            salesAmount: number;
        }
    >();

    records.forEach((order) => {
        const orderItems =
            Array.isArray(order.lineItems) && order.lineItems.length > 0
                ? order.lineItems
                : [
                    {
                        name:
                            order.product ||
                            order.itemsText ||
                            "Unspecified Item",
                        quantity: Number(order.quantity || 0),
                        unitPrice: 0,
                        lineTotal: Number(order.amount || 0),
                    },
                ];
        const countedInOrder = new Set<string>();

        orderItems.forEach((lineItem) => {
            const name = lineItem.name.trim() || "Unspecified Item";
            const quantity = Math.max(0, Number(lineItem.quantity || 0));

            if (quantity <= 0) {
                return;
            }

            const current =
                topSellingSummary.get(name) || {
                    value: 0,
                    orderCount: 0,
                    salesAmount: 0,
                };

            current.value += quantity;
            current.salesAmount += Math.max(
                0,
                Number(
                    lineItem.lineTotal ||
                    lineItem.unitPrice * quantity ||
                    0
                )
            );

            if (!countedInOrder.has(name)) {
                current.orderCount += 1;
                countedInOrder.add(name);
            }

            topSellingSummary.set(name, current);
        });
    });

    const topSellingItems = Array.from(topSellingSummary.entries())
        .map(([name, summary]) => ({
            name,
            value: summary.value,
            orderCount: summary.orderCount,
            salesAmount: summary.salesAmount,
        }))
        .sort((left, right) =>
            right.value - left.value ||
            right.salesAmount - left.salesAmount ||
            left.name.localeCompare(right.name)
        )
        .slice(0, 6);
    const columnCount = showBranchColumn ? 5 : 4;

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">
                        POS Report History
                    </h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review order IDs, items sold, totals, transaction dates, and branch records.
                    </p>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                        <col className={showBranchColumn ? "w-[20%]" : "w-[22%]"} />
                        {showBranchColumn ? <col className="w-[18%]" /> : null}
                        <col className={showBranchColumn ? "w-[34%]" : "w-[48%]"} />
                        <col className={showBranchColumn ? "w-[14%]" : "w-[15%]"} />
                        <col className={showBranchColumn ? "w-[14%]" : "w-[15%]"} />
                    </colgroup>
                    <thead>
                    <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                        <th className="px-3 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Order ID
                        </th>
                        {showBranchColumn ? (
                            <th className="px-3 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                                Branch
                            </th>
                        ) : null}
                        <th className="px-3 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Items Sold
                        </th>
                        <th className="px-3 py-3 text-right text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Total
                        </th>
                        <th className="px-3 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">
                            Date
                        </th>
                    </tr>
                    </thead>
                    <tbody>
                    {records.length > 0 ? (
                        records.map((item) => (
                            <PosRow key={item.id} item={item} showBranchColumn={showBranchColumn} />
                        ))
                    ) : (
                        <tr>
                            <td colSpan={columnCount} className="px-4 py-14 text-center text-sm text-[#8A7A91]">
                                No POS orders match the selected filters.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">POS Summary</h2>
                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    <SummaryMetricRow label="Total Transactions" value={records.length} dot="bg-[#7A45E8]" />
                    <SummaryMetricRow label="Total POS Sales" value={formatPeso(totalSalesValue)} dot="bg-[#22B65B]" />
                    <SummaryMetricRow label="Average Transaction" value={formatPeso(averageTransaction)} dot="bg-[#FF8A00]" />
                    <SummaryMetricRow label="Items Sold" value={totalItemsSold} dot="bg-[#2F80ED]" />
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">Top Selling Items</h3>
                    <p className="mt-1 text-[9px] text-[#8A7A91]">
                        Click an item to view its sales details.
                    </p>
                    <div className="mt-3">
                        <SummaryBarList
                            items={topSellingItems}
                            emptyText="No item sales data available."
                            interactive
                        />
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Filtered POS"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

type BookingReportViewProps = {
    records: BookingRecord[];
    searchQuery: string;
    activeFilter: BookingFilter;
    onFilterChange: (filter: BookingFilter) => void;
    showBranchColumn: boolean;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function BookingReportView({
                               records,
                               searchQuery,
                               activeFilter,
                               onFilterChange,
                               showBranchColumn,
                               onExportPdf,
                               onExportXlsx,
                               onExportDoc,
                           }: BookingReportViewProps) {
    const query = searchQuery.trim().toLowerCase();
    const searchedRecords = records.filter((item) =>
        !query ||
        [
            item.id,
            item.reference,
            item.customer,
            item.phone,
            item.venue,
            item.packageName,
            item.statusLabel,
            item.paymentStatus,
            item.branch,
        ]
            .join(" ")
            .toLowerCase()
            .includes(query)
    );
    const displayedRecords =
        activeFilter === "all"
            ? searchedRecords
            : searchedRecords.filter((item) => item.status === activeFilter);
    const topPackages = Array.from(
        searchedRecords.reduce((summary, item) => {
            const name = item.packageName || "Custom Booking";
            summary.set(name, (summary.get(name) || 0) + 1);
            return summary;
        }, new Map<string, number>())
    )
        .map(([name, value]) => ({ name, value }))
        .sort((left, right) => right.value - left.value)
        .slice(0, 6);
    const statusRows: Array<{
        label: string;
        filter: BookingFilter;
        dot: string;
        value: number;
    }> = [
        { label: "Total Bookings", filter: "all", dot: "bg-[#7A45E8]", value: searchedRecords.length },
        { label: "Pending", filter: "pending", dot: "bg-[#FF8A00]", value: searchedRecords.filter((item) => item.status === "pending").length },
        { label: "Confirmed", filter: "confirmed", dot: "bg-[#7A45E8]", value: searchedRecords.filter((item) => item.status === "confirmed").length },
        { label: "Preparing", filter: "preparing", dot: "bg-[#F6A800]", value: searchedRecords.filter((item) => item.status === "preparing").length },
        { label: "Completed", filter: "completed", dot: "bg-[#22B65B]", value: searchedRecords.filter((item) => item.status === "completed").length },
        { label: "Cancelled", filter: "cancelled", dot: "bg-[#EF3E38]", value: searchedRecords.filter((item) => item.status === "cancelled").length },
    ];

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">Booking Report History</h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review booking clients, schedules, packages, payments, and status.
                    </p>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                        <col className={showBranchColumn ? "w-[18%]" : "w-[20%]"} />
                        {showBranchColumn ? <col className="w-[12%]" /> : null}
                        <col className={showBranchColumn ? "w-[14%]" : "w-[16%]"} />
                        <col className={showBranchColumn ? "w-[18%]" : "w-[20%]"} />
                        <col className={showBranchColumn ? "w-[15%]" : "w-[17%]"} />
                        <col className={showBranchColumn ? "w-[11%]" : "w-[13%]"} />
                        <col className={showBranchColumn ? "w-[12%]" : "w-[14%]"} />
                    </colgroup>
                    <thead>
                    <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                        {[
                            ["Client", "text-left"],
                            ...(showBranchColumn ? [["Branch", "text-left"]] : []),
                            ["Schedule", "text-left"],
                            ["Package", "text-left"],
                            ["Payment", "text-left"],
                            ["Status", "text-center"],
                            ["Details", "text-right"],
                        ].map(([label, align]) => (
                            <th key={label} className={`px-2 py-3 text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674] ${align}`}>
                                {label}
                            </th>
                        ))}
                    </tr>
                    </thead>
                    <tbody>
                    {displayedRecords.length > 0 ? (
                        displayedRecords.map((item) => {
                            const payment = getBookingPaymentDetails(item);

                            return (
                                <tr
                                    key={item.id}
                                    className="border-b border-[#EFE8F2] bg-white transition-colors hover:bg-[#FCFAFF]"
                                >
                                    <td className="px-2 py-3 align-top">
                                        <div className="min-w-0">
                                            <p className="break-words font-semibold text-[#1A1220]">
                                                {item.customer}
                                            </p>
                                            <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                                {item.phone || item.reference}
                                            </p>
                                        </div>
                                    </td>

                                    {showBranchColumn ? (
                                        <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                                            {item.branch || "—"}
                                        </td>
                                    ) : null}

                                    <td className="px-2 py-3 align-top">
                                        <p className="font-semibold text-[#1A1220]">
                                            {formatDate(item.eventDate)}
                                        </p>
                                        <p className="mt-0.5 text-[9px] text-[#8C7A95]">
                                            {item.scheduleTime || "Time not recorded"}
                                        </p>
                                    </td>

                                    <td className="break-words px-2 py-3 align-top">
                                        <p className="font-semibold text-[#1A1220]">
                                            {item.packageName}
                                        </p>
                                        <p className="mt-0.5 text-[9px] text-[#8C7A95]">
                                            {formatPeso(payment.packagePrice)}
                                        </p>
                                    </td>

                                    <td className="px-2 py-3 align-top">
                                        <StatusBadge status={payment.paymentStatus} />
                                        <p className="mt-1 text-[9px] text-[#8C7A95]">
                                            Paid {formatPeso(payment.amountPaid)}
                                        </p>
                                    </td>

                                    <td className="px-2 py-3 text-center align-top">
                                        <StatusBadge status={getBookingStatusLabel(item)} />
                                    </td>

                                    <td className="break-words px-2 py-3 text-right align-top text-[#5F5267]">
                                        {item.venue || "Venue not recorded"}
                                    </td>
                                </tr>
                            );
                        })
                    ) : (
                        <tr>
                            <td
                                colSpan={showBranchColumn ? 7 : 6}
                                className="px-4 py-14 text-center text-sm text-[#8A7A91]"
                            >
                                No booking records match the selected filters.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">Booking Summary</h2>
                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    {statusRows.map((item) => (
                        <SummaryMetricRow
                            key={item.filter}
                            label={item.label}
                            value={item.value}
                            dot={item.dot}
                            active={activeFilter === item.filter}
                            onClick={() => onFilterChange(item.filter)}
                        />
                    ))}
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">
                        Booking Status Breakdown
                    </h3>

                    <div className="mt-3 flex items-center gap-4">
                        <div
                            className="relative h-20 w-20 shrink-0 rounded-full"
                            style={{
                                background: (() => {
                                    const total = Math.max(searchedRecords.length, 1);

                                    const pending = searchedRecords.filter(
                                        (item) => item.status === "pending"
                                    ).length;

                                    const confirmed = searchedRecords.filter(
                                        (item) => item.status === "confirmed"
                                    ).length;

                                    const preparing = searchedRecords.filter(
                                        (item) => item.status === "preparing"
                                    ).length;

                                    const completed = searchedRecords.filter(
                                        (item) => item.status === "completed"
                                    ).length;

                                    const pendingEnd = (pending / total) * 100;
                                    const confirmedEnd =
                                        ((pending + confirmed) / total) * 100;
                                    const preparingEnd =
                                        ((pending + confirmed + preparing) / total) * 100;
                                    const completedEnd =
                                        ((pending + confirmed + preparing + completed) / total) * 100;

                                    return `conic-gradient(
                                        #FF8A00 0% ${pendingEnd}%,
                                        #7A45E8 ${pendingEnd}% ${confirmedEnd}%,
                                        #F6A800 ${confirmedEnd}% ${preparingEnd}%,
                                        #22B65B ${preparingEnd}% ${completedEnd}%,
                                        #EF3E38 ${completedEnd}% 100%
                                    )`;
                                })(),
                            }}
                        >
                            <span className="absolute inset-[14px] rounded-full bg-white" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                            {[
                                {
                                    label: "Pending",
                                    count: searchedRecords.filter(
                                        (item) => item.status === "pending"
                                    ).length,
                                    dot: "bg-[#FF8A00]",
                                },
                                {
                                    label: "Confirmed",
                                    count: searchedRecords.filter(
                                        (item) => item.status === "confirmed"
                                    ).length,
                                    dot: "bg-[#7A45E8]",
                                },
                                {
                                    label: "Preparing",
                                    count: searchedRecords.filter(
                                        (item) => item.status === "preparing"
                                    ).length,
                                    dot: "bg-[#F6A800]",
                                },
                                {
                                    label: "Completed",
                                    count: searchedRecords.filter(
                                        (item) => item.status === "completed"
                                    ).length,
                                    dot: "bg-[#22B65B]",
                                },
                                {
                                    label: "Cancelled",
                                    count: searchedRecords.filter(
                                        (item) => item.status === "cancelled"
                                    ).length,
                                    dot: "bg-[#EF3E38]",
                                },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-2 text-[10px]"
                                >
                                    <span className="flex min-w-0 items-center gap-2 text-[#5F5267]">
                                        <span
                                            className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`}
                                        />
                                        <span className="truncate">
                                            {item.label}
                                        </span>
                                    </span>

                                    <span className="font-bold text-[#251A2C]">
                                        {formatNumber(item.count)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">Top Packages</h3>
                    <div className="mt-3">
                        <SummaryBarList items={topPackages} emptyText="No package booking data available." />
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Filtered Booking"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

function PackageRow({ item, showBranchColumn }: { item: PackageRecord; showBranchColumn: boolean }) {
    const [isExpanded, setIsExpanded] = useState(false);
    const inclusions = item.inclusions || [];
    const hasInclusions = inclusions.length > 0;

    return (
        <Fragment>
            <tr className={`border-b border-[#EFE8F2] transition-colors ${isExpanded ? "bg-[#F8F2FC]" : "bg-white hover:bg-[#FCFAFF]"}`}>
                <td className="px-2 py-3 align-top">
                    <div className="flex min-w-0 items-start gap-2">
                        {hasInclusions ? (
                            <button
                                type="button"
                                onClick={() => setIsExpanded(!isExpanded)}
                                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#4E2C66] transition hover:bg-[#EEE4F7] hover:text-[#6D35D1]"
                                aria-label={isExpanded ? "Hide inclusions" : "Show inclusions"}
                            >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                        ) : (
                            <span className="block h-5 w-5 shrink-0" />
                        )}
                        <div className="min-w-0">
                            <p className="break-words font-mono text-[10px] font-semibold text-[#1A1220]">
                                {item.id}
                            </p>
                            {hasInclusions ? (
                                <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">
                                    {inclusions.length} item{inclusions.length === 1 ? "" : "s"}
                                </p>
                            ) : null}
                        </div>
                    </div>
                </td>
                <td className="px-2 py-3 align-top">
                    <p className="break-words font-semibold text-[#1A1220]">{item.name}</p>
                </td>
                <td className="break-words px-2 py-3 align-top text-[#5F5267]">
                    {item.category || "Event Package"}
                </td>
                {showBranchColumn ? (
                    <td className="break-words px-2 py-3 align-top text-[#5F5267]">{item.branch}</td>
                ) : null}

                <td className="px-2 py-3 text-right align-top font-bold tabular-nums text-[#1A1220]">
                    {formatPeso(item.price)}
                </td>
                <td className="px-2 py-3 text-right align-top font-semibold tabular-nums text-[#1A1220]">
                    {item.downPayment ? formatPeso(item.downPayment) : "₱0.00"}
                </td>
                <td className="px-2 py-3 text-right align-top font-semibold tabular-nums text-[#1A1220]">
                    {item.discount
                        ? (item.isDiscountPercentage ? `${item.discount}%` : formatPeso(item.discount))
                        : "0%"}
                </td>

                <td className="px-2 py-3 text-center align-top">
                    <StatusBadge status={item.status} />
                </td>
            </tr>

            {hasInclusions && isExpanded ? (
                inclusions.map((inc, idx) => {
                    const qty = inc.quantity && inc.quantity > 0 ? inc.quantity : 1;
                    const unitPrice = inc.price || 0;
                    const lineTotal = unitPrice * qty;

                    return (
                        <tr key={idx} className="border-b border-[#E8DDF0] bg-[#FBF7FE] transition hover:bg-[#F6EFFB]">
                            <td colSpan={showBranchColumn ? 8 : 7} className="px-3 py-3 align-top">
                                <div className="flex min-w-0 items-start justify-between gap-3 pl-8">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#9B65D6]" />
                                        <div className="min-w-0">
                                            <p className="break-words font-semibold text-[#3C2947]">
                                                {inc.name}
                                            </p>
                                            <p className="mt-0.5 text-[10px] text-[#8C7A95]">
                                                {`× ${qty}`}
                                            </p>
                                        </div>
                                    </div>
                                    {unitPrice > 0 ? (
                                        <div className="shrink-0 text-right">
                                            <p className="font-semibold tabular-nums text-[#3C2947]">
                                                {formatPeso(lineTotal)}
                                            </p>
                                            <p className="mt-0.5 text-[10px] tabular-nums text-[#9A8CA2]">
                                                {`${formatPeso(unitPrice)} each`}
                                            </p>
                                        </div>
                                    ) : null}
                                </div>
                            </td>
                        </tr>
                    );
                })
            ) : null}
        </Fragment>
    );
}

type PackagesReportViewProps = {
    records: PackageRecord[];
    showBranchColumn: boolean;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function PackagesReportView({
                                records,
                                showBranchColumn,
                                onExportPdf,
                                onExportXlsx,
                                onExportDoc,
                            }: PackagesReportViewProps) {
    const activePackages = records.filter((item) => item.status.toLowerCase() === "active");
    const inactivePackages = records.filter((item) => item.status.toLowerCase() !== "active");
    const totalPackageItems = sumBy(records, (item) => item.itemCount || 0);
    const averagePrice = records.length
        ? sumBy(records, (item) => item.price) / records.length
        : 0;
    const categorySummary = Array.from(
        records.reduce((summary, item) => {
            const category = item.category || "Event Package";
            summary.set(category, (summary.get(category) || 0) + 1);
            return summary;
        }, new Map<string, number>())
    )
        .map(([name, value]) => ({ name, value }))
        .sort((left, right) => right.value - left.value);
    const columnCount = showBranchColumn ? 8 : 7;

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">Packages Report History</h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review package names, categories, pricing, inclusions, and availability.
                    </p>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                        <col className={showBranchColumn ? "w-[15%]" : "w-[17%]"} />
                        <col className={showBranchColumn ? "w-[18%]" : "w-[22%]"} />
                        <col className={showBranchColumn ? "w-[12%]" : "w-[14%]"} />
                        {showBranchColumn ? <col className="w-[12%]" /> : null}
                        <col className={showBranchColumn ? "w-[11%]" : "w-[12%]"} />
                        <col className={showBranchColumn ? "w-[12%]" : "w-[13%]"} />
                        <col className={showBranchColumn ? "w-[10%]" : "w-[11%]"} />
                        <col className={showBranchColumn ? "w-[10%]" : "w-[11%]"} />
                    </colgroup>
                    <thead>
                    <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Package ID</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Package Name</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Category</th>
                        {showBranchColumn ? <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Branch</th> : null}
                        <th className="px-2 py-3 text-right text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Price</th>
                        <th className="px-2 py-3 text-right text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Downpayment</th>
                        <th className="px-2 py-3 text-right text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Discount</th>
                        <th className="px-2 py-3 text-center text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Status</th>
                    </tr>
                    </thead>
                    <tbody>
                    {records.length > 0 ? (
                        records.map((item) => (
                            <PackageRow key={item.id} item={item} showBranchColumn={showBranchColumn} />
                        ))
                    ) : (
                        <tr>
                            <td colSpan={columnCount} className="px-4 py-14 text-center text-sm text-[#8A7A91]">
                                No packages match the selected filters.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">Packages Summary</h2>
                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    <SummaryMetricRow label="Total Packages" value={records.length} dot="bg-[#7A45E8]" />
                    <SummaryMetricRow label="Active Packages" value={activePackages.length} dot="bg-[#22B65B]" />
                    <SummaryMetricRow label="Inactive Packages" value={inactivePackages.length} dot="bg-[#EF3E38]" />
                    <SummaryMetricRow label="Average Price" value={formatPeso(averagePrice)} dot="bg-[#FF8A00]" />
                    <SummaryMetricRow label="Package Items" value={totalPackageItems} dot="bg-[#2F80ED]" />
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">Package Status Breakdown</h3>
                    <div className="mt-3 flex items-center gap-4">
                        <div
                            className="relative h-20 w-20 shrink-0 rounded-full"
                            style={{
                                background: (() => {
                                    const total = Math.max(records.length, 1);
                                    const activeEnd = (activePackages.length / total) * 100;
                                    return `conic-gradient(
                                        #22B65B 0% ${activeEnd}%,
                                        #EF3E38 ${activeEnd}% 100%
                                    )`;
                                })(),
                            }}
                        >
                            <span className="absolute inset-[14px] rounded-full bg-white" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                            {[
                                {
                                    label: "Active",
                                    count: activePackages.length,
                                    dot: "bg-[#22B65B]",
                                },
                                {
                                    label: "Inactive",
                                    count: inactivePackages.length,
                                    dot: "bg-[#EF3E38]",
                                },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-2 text-[10px]"
                                >
                                    <span className="flex min-w-0 items-center gap-2 text-[#5F5267]">
                                        <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                                        <span className="truncate">{item.label}</span>
                                    </span>
                                    <span className="font-bold text-[#251A2C]">
                                        {formatNumber(item.count)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">Package Categories</h3>
                    <div className="mt-3">
                        <SummaryBarList items={categorySummary} emptyText="No package category data available." />
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Filtered Packages"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

type EmployeeActionsReportViewProps = {
    records: StaffActivity[];
    searchQuery: string;
    activeFilter: StaffModuleFilter;
    onFilterChange: (filter: StaffModuleFilter) => void;
    showBranchColumn: boolean;
    onExportPdf: () => void;
    onExportXlsx: () => void;
    onExportDoc: () => void;
};

function EmployeeActionsReportView({
                                       records,
                                       searchQuery,
                                       activeFilter,
                                       onFilterChange,
                                       showBranchColumn,
                                       onExportPdf,
                                       onExportXlsx,
                                       onExportDoc,
                                   }: EmployeeActionsReportViewProps) {
    const query = searchQuery.trim().toLowerCase();
    const searchedRecords = records.filter((item) =>
        !query ||
        [
            item.id,
            item.staffName,
            item.role,
            item.action,
            item.module,
            item.reference,
            item.details,
            item.branch,
        ]
            .join(" ")
            .toLowerCase()
            .includes(query)
    );
    const displayedRecords =
        activeFilter === "all"
            ? searchedRecords
            : searchedRecords.filter((item) => item.module === activeFilter);
    const employeeSummary = Array.from(
        searchedRecords.reduce((summary, item) => {
            const employee = item.staffName || "Unknown Employee";
            summary.set(employee, (summary.get(employee) || 0) + 1);
            return summary;
        }, new Map<string, number>())
    )
        .map(([name, value]) => ({ name, value }))
        .sort((left, right) => right.value - left.value)
        .slice(0, 6);
    const moduleRows: Array<{
        label: string;
        filter: StaffModuleFilter;
        dot: string;
        value: number;
    }> = [
        { label: "Total Actions", filter: "all", dot: "bg-[#7A45E8]", value: searchedRecords.length },
        { label: "Bookings", filter: "Bookings", dot: "bg-[#7A45E8]", value: searchedRecords.filter((item) => item.module === "Bookings").length },
        { label: "Packages", filter: "Packages", dot: "bg-[#F6A800]", value: searchedRecords.filter((item) => item.module === "Packages").length },
        { label: "Inventory", filter: "Inventory", dot: "bg-[#FF8A00]", value: searchedRecords.filter((item) => item.module === "Inventory").length },
        { label: "Sales / POS", filter: "Sales / POS", dot: "bg-[#22B65B]", value: searchedRecords.filter((item) => item.module === "Sales / POS").length },
    ];
    const columnCount = showBranchColumn ? 6 : 5;

    return (
        <div className="grid grid-cols-1 items-start gap-3 2xl:grid-cols-[minmax(0,1fr)_260px]">
            <section className="min-w-0 self-start overflow-hidden rounded-[14px] border border-[#E5DDEA] bg-white shadow-sm">
                <div className="border-b border-[#ECE5F0] px-4 py-3.5">
                    <h2 className="text-[16px] font-bold text-[#1A1220]">Employee Actions History</h2>
                    <p className="mt-1 text-[11px] text-[#8A7A91]">
                        Review employee actions across Bookings, Inventory, Packages, and Sales / POS.
                    </p>
                </div>

                <table className="w-full table-fixed border-collapse text-[11px]">
                    <colgroup>
                        <col className={showBranchColumn ? "w-[15%]" : "w-[17%]"} />
                        <col className={showBranchColumn ? "w-[18%]" : "w-[20%]"} />
                        <col className={showBranchColumn ? "w-[27%]" : "w-[31%]"} />
                        <col className={showBranchColumn ? "w-[15%]" : "w-[16%]"} />
                        <col className={showBranchColumn ? "w-[15%]" : "w-[16%]"} />
                        {showBranchColumn ? <col className="w-[10%]" /> : null}
                    </colgroup>
                    <thead>
                    <tr className="border-b border-[#E8DFED] bg-[#FCFAFD]">
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Date / Time</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Employee</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Action</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Module</th>
                        <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Reference</th>
                        {showBranchColumn ? <th className="px-2 py-3 text-left text-[9px] font-semibold uppercase tracking-[0.06em] text-[#685674]">Branch</th> : null}
                    </tr>
                    </thead>
                    <tbody>
                    {displayedRecords.length > 0 ? (
                        displayedRecords.map((item) => (
                            <tr key={item.id} className="border-b border-[#EFE8F2] bg-white transition-colors hover:bg-[#FCFAFF]">
                                <td className="px-2 py-3 align-top">
                                    <p className="font-semibold text-[#1A1220]">{formatDate(item.date)}</p>
                                    <p className="mt-0.5 text-[9px] text-[#8C7A95]">{item.time || "Time not recorded"}</p>
                                </td>
                                <td className="px-2 py-3 align-top">
                                    <p className="break-words font-semibold text-[#1A1220]">{item.staffName}</p>
                                    <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">{item.role}</p>
                                </td>
                                <td className="px-2 py-3 align-top">
                                    <p className="break-words font-semibold text-[#1A1220]">{item.action}</p>
                                    <p className="mt-0.5 break-words text-[9px] text-[#8C7A95]">{item.details || "No additional details recorded."}</p>
                                </td>
                                <td className="px-2 py-3 align-top"><ActivityModuleBadge module={item.module} /></td>
                                <td className="break-words px-2 py-3 align-top font-mono text-[10px] font-semibold text-[#5F4E75]">{item.reference || "—"}</td>
                                {showBranchColumn ? <td className="break-words px-2 py-3 align-top text-[#5F5267]">{item.branch}</td> : null}
                            </tr>
                        ))
                    ) : (
                        <tr>
                            <td colSpan={columnCount} className="px-4 py-14 text-center text-sm text-[#8A7A91]">
                                No employee actions match the selected filters.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </section>

            <aside className="self-start rounded-[14px] border border-[#E5DDEA] bg-white p-3 shadow-sm">
                <h2 className="text-[16px] font-bold text-[#1A1220]">Employee Actions Summary</h2>
                <div className="mt-3 divide-y divide-[#EEE7F2]">
                    {moduleRows.map((item) => (
                        <SummaryMetricRow
                            key={item.filter}
                            label={item.label}
                            value={item.value}
                            dot={item.dot}
                            active={activeFilter === item.filter}
                            onClick={() => onFilterChange(item.filter)}
                        />
                    ))}
                </div>

                <div className="mt-4 border-t border-dashed border-[#E4D9EB] pt-4">
                    <h3 className="text-[12px] font-bold text-[#211629]">Most Active Employees</h3>
                    <div className="mt-3">
                        <SummaryBarList items={employeeSummary} emptyText="No employee action data available." />
                    </div>
                </div>

                <InventoryExportMenu
                    label="Export Employee Actions"
                    onExportPdf={onExportPdf}
                    onExportXlsx={onExportXlsx}
                    onExportDoc={onExportDoc}
                />
            </aside>
        </div>
    );
}

export function ReportsWorkspace({
                                     initialRole,
                                     assignedBranch,
                                     storeName,
                                     viewConfig,
                                 }: ReportsWorkspaceProps) {
    const role = initialRole;
    const isOwner = role === "owner";
    const showBranchFilter = isOwner && viewConfig.showBranchFilter;
    const showBranchColumn = isOwner || viewConfig.showBranchColumn;
    const [branch, setBranch] = useState(() =>
        initialRole === "owner"
            ? ALL_BRANCHES
            : assignedBranch || DEFAULT_BRANCH
    );
    const [startDate, setStartDate] = useState(getMonthStart(getToday()));
    const [endDate, setEndDate] = useState(getToday());
    const [selectedReport, setSelectedReport] = useState<ReportKey | null>("inventory");
    const [searchQuery, setSearchQuery] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>("all");
    const [expandedInventoryId, setExpandedInventoryId] = useState<string | null>(null);
    const [bookingFilter, setBookingFilter] = useState<BookingFilter>("all");
    const [packageStatusFilter, setPackageStatusFilter] =
        useState<PackageStatusFilter>("all");
    const [staffModuleFilter, setStaffModuleFilter] =
        useState<StaffModuleFilter>("all");
    const [report, setReport] = useState<ReportData | null>(null);
    const [loading, setLoading] = useState(true);
    const [liveInventoryState, setLiveInventoryState] =
        useState<LiveInventoryLoadState>({
            ready: false,
            items: [],
        });
    const [liveBranchOptions, setLiveBranchOptions] = useState<
        LiveBranchOption[]
    >([]);
    const [liveSalesState, setLiveSalesState] =
        useState<LiveSalesLoadState>({
            ready: false,
            items: [],
        });
    const [liveBookingsState, setLiveBookingsState] =
        useState<LiveBookingsLoadState>({
            ready: false,
            items: [],
        });
    const [livePackagesState, setLivePackagesState] = useState<LivePackagesLoadState>({
        ready: false,
        items: [],
    });

    const storedAssignedBranchId = getStoredSessionValue([
        "branch_id",
        "stocknbook_branch_id",
        "manager_branch_id",
        "staff_branch_id",
    ]);

    const selectedOwnerBranchId = useMemo(() => {
        if (initialRole !== "owner" || isAllBranches(branch)) {
            return "";
        }

        const normalizedBranch = branch.trim().toLowerCase();

        return (
            liveBranchOptions.find(
                (item) => item.name.trim().toLowerCase() === normalizedBranch
            )?.id || ""
        );
    }, [branch, initialRole, liveBranchOptions]);

    const scopedSalesBranchId =
        initialRole === "owner"
            ? selectedOwnerBranchId
            : storedAssignedBranchId;

    const loadReport = useCallback(async () => {
        const query = new URLSearchParams({
            branch: isAllBranches(branch) ? "All branches" : branch,
            month: startDate.slice(0, 7),
            startDate,
            endDate,
            role,
            assignedBranch,
        });

        if (scopedSalesBranchId) {
            query.set("branch_id", scopedSalesBranchId);
        }

        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setReport(null);
            setLoading(false);
            return;
        }

        try {
            setLoading(true);

            const response = await fetch(`/api/reports?${query.toString()}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                cache: "no-store",
            });
            const payload = await response.json();

            setReport(response.ok && payload?.success ? payload.data : null);
        } catch (error) {
            console.warn("Reports API loading failed:", error);
            setReport(null);
        } finally {
            setLoading(false);
        }
    }, [
        assignedBranch,
        branch,
        endDate,
        role,
        scopedSalesBranchId,
        startDate,
    ]);

    const loadLiveBranches = useCallback(async () => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setLiveBranchOptions([]);
            return;
        }

        try {
            const response = await fetch("/api/branches", {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                cache: "no-store",
            });

            const payload = (await response.json()) as LiveBranchesResponse;

            if (!response.ok || !Array.isArray(payload.branches)) {
                throw new Error(payload.error || "Unable to load branches.");
            }

            const normalizedBranches = payload.branches
                .map((rawValue) => {
                    const raw = asLiveRecord(rawValue);
                    const id = asLiveText(
                        raw.id,
                        raw.branchId,
                        raw.branch_id
                    );
                    const name = asLiveText(
                        raw.branchName,
                        raw.branch_name,
                        raw.name
                    );

                    return id && name ? { id, name } : null;
                })
                .filter(
                    (item): item is LiveBranchOption => Boolean(item)
                )
                .filter(
                    (item, index, items) =>
                        items.findIndex(
                            (candidate) =>
                                candidate.name.trim().toLowerCase() ===
                                item.name.trim().toLowerCase()
                        ) === index
                );

            setLiveBranchOptions(normalizedBranches);
        } catch (error) {
            console.warn("Reports branch loading failed:", error);
            setLiveBranchOptions([]);
        }
    }, []);

    const loadLiveSales = useCallback(async () => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setLiveSalesState({
                ready: false,
                items: [],
            });
            return;
        }

        const storeId = getStoredSessionValue([
            "store_id",
            "stocknbook_store_id",
        ]);
        const request: Record<string, unknown> = {
            action: "get_orders",
            // Reports already has an explicit selected date range. Push it to
            // SQL instead of downloading historical POS rows and filtering in React.
            date_from: startDate,
            date_to: endDate,
        };
        const numericBranchId = Number(scopedSalesBranchId);

        if (Number.isFinite(numericBranchId) && numericBranchId > 0) {
            request.branch_id = numericBranchId;
        }

        if (storeId) {
            request.store_id = Number(storeId);
        }

        try {
            const response = await fetch("/api/pos", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(request),
                cache: "no-store",
            });

            const payload = (await response.json()) as LiveSalesResponse;

            if (!response.ok || (payload as { success?: boolean }).success === false) {
                throw new Error(payload.error || "Unable to load POS orders.");
            }

            const fallbackBranch =
                initialRole === "owner" && isAllBranches(branch)
                    ? ALL_BRANCHES
                    : branch || assignedBranch || DEFAULT_BRANCH;

            const rawOrders = getLiveCollection(payload, [
                "orders",
                "sales",
                "transactions",
            ]);

            const normalizedOrders = rawOrders
                .map((order, index) =>
                    normalizeLivePosOrder(order, index, fallbackBranch)
                )
                .filter((order) =>
                    isDateInSelectedRange(order.date, startDate, endDate)
                );

            const ownerBranchScopedOrders =
                initialRole === "owner" &&
                !isAllBranches(branch) &&
                !scopedSalesBranchId
                    ? normalizedOrders.filter(
                        (order) =>
                            order.branch.trim().toLowerCase() ===
                            branch.trim().toLowerCase()
                    )
                    : normalizedOrders;

            setLiveSalesState({
                ready: true,
                items: ownerBranchScopedOrders,
            });
        } catch (error) {
            console.warn("Reports POS order loading failed:", error);
            setLiveSalesState({
                ready: false,
                items: [],
            });
        }
    }, [
        assignedBranch,
        branch,
        endDate,
        initialRole,
        scopedSalesBranchId,
        startDate,
    ]);

    const loadLiveBookings = useCallback(async () => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setLiveBookingsState({
                ready: false,
                items: [],
            });
            return;
        }

        const storeId = getStoredSessionValue([
            "store_id",
            "stocknbook_store_id",
        ]);
        const request: Record<string, unknown> = {
            action: "get_booking_page_bookings",
            role: initialRole,
            // Keep booking reports scalable by applying the selected period in
            // the backend query rather than filtering a full booking history.
            date_from: startDate,
            date_to: endDate,
        };
        const numericBranchId = Number(scopedSalesBranchId);

        if (Number.isFinite(numericBranchId) && numericBranchId > 0) {
            request.branch_id = numericBranchId;
        }

        if (storeId) {
            request.store_id = Number(storeId);
        }

        try {
            const response = await fetch("/api/bookings", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(request),
                cache: "no-store",
            });

            const payload = (await response.json()) as LiveBookingsResponse;

            if (!response.ok || (payload as { success?: boolean }).success === false) {
                throw new Error(payload.error || "Unable to load bookings.");
            }

            const fallbackBranch =
                initialRole === "owner" && isAllBranches(branch)
                    ? ALL_BRANCHES
                    : branch || assignedBranch || DEFAULT_BRANCH;

            const rawBookings = getLiveCollection(payload, [
                "bookings",
                "records",
            ]);

            const normalizedBookings = rawBookings
                .map((booking, index) =>
                    normalizeLiveBooking(booking, index, fallbackBranch)
                )
                .filter((booking) =>
                    isDateInSelectedRange(booking.date, startDate, endDate)
                );

            const ownerBranchScopedBookings =
                initialRole === "owner" &&
                !isAllBranches(branch) &&
                !scopedSalesBranchId
                    ? normalizedBookings.filter(
                        (booking) =>
                            booking.branch.trim().toLowerCase() ===
                            branch.trim().toLowerCase()
                    )
                    : normalizedBookings;

            setLiveBookingsState({
                ready: true,
                items: ownerBranchScopedBookings,
            });
        } catch (error) {
            console.warn("Reports booking loading failed:", error);
            setLiveBookingsState({
                ready: false,
                items: [],
            });
        }
    }, [
        assignedBranch,
        branch,
        endDate,
        initialRole,
        scopedSalesBranchId,
        startDate,
    ]);

    const loadLivePackages = useCallback(async () => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setLivePackagesState({ ready: false, items: [] });
            return;
        }

        const storeId = getStoredSessionValue(["store_id", "stocknbook_store_id"]);
        const request: Record<string, unknown> = { action: "get_packages" };
        const numericBranchId = Number(scopedSalesBranchId);

        if (Number.isFinite(numericBranchId) && numericBranchId > 0) {
            request.branch_id = numericBranchId;
        }
        if (storeId) {
            request.store_id = Number(storeId);
        }

        try {
            const response = await fetch("/api/packages", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(request),
                cache: "no-store",
            });

            const payload = (await response.json()) as LivePackagesResponse;

            if (!response.ok || (payload as { success?: boolean }).success === false) {
                throw new Error(payload.error || "Unable to load plans.");
            }

            const fallbackBranch = initialRole === "owner" && isAllBranches(branch)
                ? ALL_BRANCHES
                : branch || assignedBranch || DEFAULT_BRANCH;

            const rawPackages = getLiveCollection(payload, ["packages", "data", "records"]);

            const normalizedPackages = rawPackages.map((rawValue, index) => {
                const raw = asLiveRecord(rawValue);
                const id = asLiveText(raw.id, raw.packageId, raw.package_id);

                let rawInclusions: unknown[] = [];
                if (Array.isArray(raw.inclusions)) {
                    rawInclusions = raw.inclusions;
                } else if (typeof raw.inclusions === "string" && raw.inclusions.trim().startsWith("[")) {
                    try {
                        rawInclusions = JSON.parse(raw.inclusions) as unknown[];
                    } catch (e) {
                        rawInclusions = [];
                    }
                } else if (Array.isArray(raw.items)) {
                    rawInclusions = raw.items;
                } else if (typeof raw.items === "string" && raw.items.trim().startsWith("[")) {
                    try {
                        rawInclusions = JSON.parse(raw.items) as unknown[];
                    } catch (e) {
                        rawInclusions = [];
                    }
                }

                const normalizedInclusions = rawInclusions.map(inc => {
                    if (typeof inc === "string") return { name: inc, quantity: 1, price: 0 };

                    const incObj = asLiveRecord(inc);
                    return {
                        name: asLiveText(incObj.name, incObj.itemName, incObj.item_name, incObj.productName, incObj.product_name, incObj.item, incObj.title),
                        quantity: asLiveNumber(incObj.quantity ?? incObj.qty) || 1,
                        price: asLiveNumber(
                            incObj.price ?? incObj.unitPrice ?? incObj.unit_price ??
                            incObj.salesPrice ?? incObj.sales_price ?? incObj.itemPrice ??
                            incObj.item_price ?? incObj.lineTotal ?? incObj.line_total
                        ) || 0
                    };
                }).filter(inc => inc.name);

                const extractNumeric = (val: unknown) => {
                    if (typeof val === 'number') return val;
                    if (typeof val === 'string') return Number(val.replace(/[^0-9.-]/g, '')) || 0;
                    return 0;
                };

                const downPaymentVal = raw.downPayment ?? raw.down_payment ?? raw.downpayment ?? raw.downpaymentAmount ?? raw.down_payment_amount;
                const parsedDownPayment = extractNumeric(downPaymentVal);

                const discountVal = raw.discount ?? raw.discountValue ?? raw.discount_value ?? raw.discountAmount ?? raw.discount_amount ?? raw.discountPercentage ?? raw.discount_percentage;
                const parsedDiscount = extractNumeric(discountVal);

                let isDiscountPercentage = false;
                const discountType = String(raw.discountType ?? raw.discount_type ?? "").trim().toLowerCase();

                if (typeof discountVal === 'string' && discountVal.includes('%')) {
                    isDiscountPercentage = true;
                } else if (
                    discountType === 'percentage' ||
                    discountType === 'percent' ||
                    discountType === '%' ||
                    raw.isDiscountPercentage === true ||
                    raw.is_discount_percentage === true ||
                    raw.isPercentage === true
                ) {
                    isDiscountPercentage = true;
                } else if (discountType === 'peso' || discountType === 'fixed' || discountType === 'amount') {
                    isDiscountPercentage = false;
                } else {
                    const origPrice = asLiveNumber(raw.originalPrice ?? raw.original_price ?? raw.originalValue ?? raw.original_value);
                    const pkgPrice = asLiveNumber(raw.price ?? raw.packagePrice ?? raw.package_price);

                    if (origPrice > pkgPrice && pkgPrice > 0 && parsedDiscount > 0) {
                        const diff = origPrice - pkgPrice;
                        if (Math.abs(diff - parsedDiscount) < 1) {
                            isDiscountPercentage = false;
                        } else if (Math.abs((parsedDiscount / 100) * origPrice - diff) < 1) {
                            isDiscountPercentage = true;
                        } else {
                            isDiscountPercentage = parsedDiscount <= 100;
                        }
                    } else {
                        isDiscountPercentage = parsedDiscount > 0 && parsedDiscount <= 100;
                    }
                }

                let pkgBranch = asLiveText(
                    raw.branchName,
                    raw.branch_name,
                    raw.branch,
                    raw.storeBranch,
                    raw.store_branch,
                    raw.assignedBranch,
                    raw.assigned_branch,
                    raw.location
                );

                if (!pkgBranch && Array.isArray(raw.branches)) {
                    pkgBranch = raw.branches.map(b => typeof b === 'object' ? asLiveText((b as Record<string,unknown>).name, (b as Record<string,unknown>).branchName, (b as Record<string,unknown>).branch_name) : String(b)).filter(Boolean).join(", ");
                }
                if (!pkgBranch && Array.isArray(raw.branchNames)) {
                    pkgBranch = raw.branchNames.join(", ");
                }
                if (!pkgBranch && Array.isArray(raw.branch_names)) {
                    pkgBranch = raw.branch_names.join(", ");
                }

                return {
                    id: id.startsWith("PKG-") ? id : `PKG-${String(id || index + 1).padStart(3, "0")}`,
                    name: asLiveText(raw.name, raw.packageName, raw.package_name) || "Unnamed Package",
                    category: asLiveText(raw.category, raw.packageCategory, raw.package_category) || "Event Package",
                    branch: pkgBranch || fallbackBranch,
                    branchId: asLiveText(raw.branchId, raw.branch_id),
                    price: asLiveNumber(raw.price ?? raw.packagePrice ?? raw.package_price),

                    downPayment: parsedDownPayment,
                    discount: parsedDiscount,
                    isDiscountPercentage,

                    inclusions: normalizedInclusions,
                    status: asLiveText(raw.status, raw.packageStatus, raw.package_status) || "Active",

                    itemCount: asLiveNumber(raw.itemCount ?? raw.item_count) || normalizedInclusions.reduce((sum, inc) => sum + (inc.quantity || 1), 0),

                    updatedAt: asLiveText(raw.updatedAt, raw.updated_at),
                    updatedBy: asLiveText(raw.updatedBy, raw.updated_by),
                };
            });

            const ownerBranchScopedPackages =
                initialRole === "owner" &&
                !isAllBranches(branch) &&
                !scopedSalesBranchId
                    ? normalizedPackages.filter(
                        (pkg) =>
                            pkg.branch.toLowerCase().includes(branch.trim().toLowerCase())
                    )
                    : normalizedPackages;

            setLivePackagesState({ ready: true, items: ownerBranchScopedPackages });
        } catch (error) {
            console.warn("Reports plans loading failed:", error);
            setLivePackagesState({ ready: false, items: [] });
        }
    }, [assignedBranch, branch, initialRole, scopedSalesBranchId]);

    const loadLiveInventory = useCallback(async () => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);

        if (!token) {
            setLiveInventoryState({
                ready: false,
                items: [],
            });
            return;
        }

        const storeId = getStoredSessionValue([
            "store_id",
            "stocknbook_store_id",
        ]);

        const assignedBranchId = getStoredSessionValue([
            "branch_id",
            "stocknbook_branch_id",
            "manager_branch_id",
            "staff_branch_id",
        ]);

        const productRequest: Record<string, unknown> = {
            action: "get_products",
            include_variants: true,
        };

        if (storeId) {
            productRequest.store_id = Number(storeId);
        }

        if (role !== "owner" && assignedBranchId) {
            productRequest.branch_id = Number(assignedBranchId);
        }

        try {
            const response = await fetch("/api/products", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(productRequest),
                cache: "no-store",
            });

            const payload = (await response.json()) as LiveProductsResponse;

            if (!response.ok || !Array.isArray(payload.products)) {
                throw new Error(payload.error || "Unable to load live inventory.");
            }

            const normalizedInventory = payload.products.map((product, index) =>
                normalizeLiveInventoryProduct(product, index, assignedBranch)
            );

            const scopedInventory =
                role === "owner" &&
                !isAllBranches(branch) &&
                branch.trim()
                    ? normalizedInventory.filter(
                        (item) =>
                            item.branch.trim().toLowerCase() ===
                            branch.trim().toLowerCase()
                    )
                    : normalizedInventory;

            setLiveInventoryState({
                ready: true,
                items: scopedInventory,
            });
        } catch (error) {
            console.warn("Reports live inventory loading failed:", error);
            setLiveInventoryState({
                ready: false,
                items: [],
            });
        }
    }, [assignedBranch, branch, role]);

    const handleRefresh = useCallback(async () => {
        await Promise.all([
            loadReport(),
            loadLiveBranches(),
            loadLiveInventory(),
            loadLiveSales(),
            loadLiveBookings(),
            loadLivePackages(),
        ]);
    }, [
        loadLiveBookings,
        loadLiveBranches,
        loadLiveInventory,
        loadLiveSales,
        loadLivePackages,
        loadReport,
    ]);

    useEffect(() => {
        void loadReport();
        void loadLiveBranches();
        void loadLiveInventory();
        void loadLiveSales();
        void loadLiveBookings();
        void loadLivePackages();
    }, [
        loadLiveBookings,
        loadLiveBranches,
        loadLiveInventory,
        loadLiveSales,
        loadLivePackages,
        loadReport,
    ]);


    const activeBranch = isOwner
        ? branch
        : assignedBranch || report?.access?.assignedBranch || "Assigned Branch";

    const activeStoreName = useMemo(() => {
        const apiStoreName =
            report?.storeName ||
            report?.store_name ||
            report?.businessName ||
            report?.business_name ||
            "";

        return String(apiStoreName || storeName || "Store").trim() || "Store";
    }, [
        report?.businessName,
        report?.business_name,
        report?.storeName,
        report?.store_name,
        storeName,
    ]);

    const branchOptions = useMemo(() => {
        const apiBranches = liveBranchOptions.map((item) => item.name);
        const reportBranches = report?.branchOptions || [];

        const options = [...apiBranches, ...reportBranches];

        if (assignedBranch && initialRole !== "owner") {
            options.push(assignedBranch);
        }

        const uniqueBranches = options
            .map((item) => String(item || "").trim())
            .filter(Boolean)
            .filter((item) => !isAllBranches(item))
            .filter(
                (item, index, values) =>
                    values.findIndex(
                        (value) => value.toLowerCase() === item.toLowerCase()
                    ) === index
            );

        return [ALL_BRANCHES, ...uniqueBranches];
    }, [assignedBranch, initialRole, liveBranchOptions, report?.branchOptions]);

    const inventory = useMemo(() => {
        const baseItems = liveInventoryState.ready
            ? liveInventoryState.items
            : (report?.inventoryList ?? []);

        return baseItems.map(item => {
            let resolvedBranch = item.branch;
            if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                if (item.branchId) {
                    const matched = liveBranchOptions.find(b => String(b.id) === String(item.branchId));
                    if (matched) resolvedBranch = matched.name;
                }
                if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                    resolvedBranch = "—";
                }
            }
            return { ...item, branch: resolvedBranch };
        });
    }, [liveInventoryState.items, liveInventoryState.ready, report?.inventoryList, liveBranchOptions]);

    const restocks = useMemo(() => {
        return (report?.restockHistory ?? []).map(item => {
            let resolvedBranch = item.branch;
            if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                if (item.branchId) {
                    const matched = liveBranchOptions.find(b => String(b.id) === String(item.branchId));
                    if (matched) resolvedBranch = matched.name;
                }
                if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                    resolvedBranch = "—";
                }
            }
            return { ...item, branch: resolvedBranch };
        });
    }, [report?.restockHistory, liveBranchOptions]);

    const displayedRestocks = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        if (!query) return restocks;

        return restocks.filter((item) =>
            [
                item.id,
                item.reference,
                item.product,
                item.variantName,
                item.branch,
                item.receivedBy,
                item.notes,
            ]
                .join(" ")
                .toLowerCase()
                .includes(query)
        );
    }, [restocks, searchQuery]);

    const bookings = useMemo(() => {
        let baseBookings = [];
        if (liveBookingsState.ready) {
            baseBookings = liveBookingsState.items;
        } else {
            baseBookings = (report?.bookingList ?? []).filter((booking) =>
                isDateInSelectedRange(toReportDateValue(booking.date), startDate, endDate)
            );
        }

        return baseBookings.map(item => {
            let resolvedBranch = item.branch;
            if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                if (item.branchId) {
                    const matched = liveBranchOptions.find(b => String(b.id) === String(item.branchId));
                    if (matched) resolvedBranch = matched.name;
                }
                if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                    resolvedBranch = "—";
                }
            }
            return { ...item, branch: resolvedBranch };
        });
    }, [endDate, liveBookingsState.items, liveBookingsState.ready, report?.bookingList, startDate, liveBranchOptions]);

    const orderRevenueRecords = useMemo(
        () =>
            liveSalesState.ready
                ? liveSalesState.items
                : report?.salesList ?? [],
        [liveSalesState.items, liveSalesState.ready, report?.salesList]
    );

    const sales = useMemo(
        () =>
            orderRevenueRecords.filter(
                (order) => order.revenueSource === "pos"
            ),
        [orderRevenueRecords]
    );


    const packages = useMemo<PackageRecord[]>(() => {
        let basePackages: PackageRecord[] = [];
        if (livePackagesState.ready && livePackagesState.items.length > 0) {
            basePackages = livePackagesState.items;
        } else if (report?.packageList?.length) {
            basePackages = report.packageList;
        } else {
            const packageMap = new Map<string, PackageRecord>();
            bookings.forEach((booking, index) => {
                const key = booking.packageName.trim().toLowerCase();
                if (!key || packageMap.has(key)) return;
                packageMap.set(key, {
                    id: `PKG-${String(index + 1).padStart(3, "0")}`,
                    name: booking.packageName,
                    category: "Event Package",
                    branch: booking.branch,
                    branchId: booking.branchId,
                    price: booking.amount,
                    itemCount: undefined,
                    status: "Active",
                    updatedAt: booking.date,
                    updatedBy: undefined,
                });
            });
            basePackages = Array.from(packageMap.values());
        }

        return basePackages.map(pkg => {
            let finalBranch = pkg.branch;
            if (!finalBranch || finalBranch === ALL_BRANCHES || finalBranch === "Assigned Branch") {
                if (pkg.branchId) {
                    const matched = liveBranchOptions.find(b => String(b.id) === String(pkg.branchId));
                    if (matched) finalBranch = matched.name;
                }
                if (!finalBranch || finalBranch === ALL_BRANCHES || finalBranch === "Assigned Branch") {
                    finalBranch = "—";
                }
            }
            return { ...pkg, branch: finalBranch };
        });
    }, [livePackagesState, report?.packageList, bookings, liveBranchOptions]);

    const forecasts = useMemo(
        () => report?.forecasting ?? [],
        [report?.forecasting]
    );

    const seasons = useMemo(
        () => report?.seasonalInsights ?? [],
        [report?.seasonalInsights]
    );

    const staffActivities = useMemo(() => {
        const loggedActivities = mapEmployeeActionsToStaffActivities(
            report?.employeeActions ?? []
        );

        return loggedActivities
            .map(item => {
                let resolvedBranch = item.branch;
                if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                    if (item.branchId) {
                        const matched = liveBranchOptions.find(b => String(b.id) === String(item.branchId));
                        if (matched) resolvedBranch = matched.name;
                    }
                    if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                        resolvedBranch = "—";
                    }
                }
                return { ...item, branch: resolvedBranch };
            })
            .sort((left, right) => {
                const dateDiff = right.date.localeCompare(left.date);
                return dateDiff || String(right.time || "").localeCompare(String(left.time || ""));
            });
    }, [report?.employeeActions, liveBranchOptions]);

    const bookingStaffActions = useMemo(
        () => staffActivities.filter((item) => item.module === "Bookings").length,
        [staffActivities]
    );

    const packageStaffActions = useMemo(
        () => staffActivities.filter((item) => item.module === "Packages").length,
        [staffActivities]
    );

    const inventoryStaffActions = useMemo(
        () => staffActivities.filter((item) => item.module === "Inventory").length,
        [staffActivities]
    );

    const salesPosStaffActions = useMemo(
        () =>
            staffActivities.filter((item) => item.module === "Sales / POS").length,
        [staffActivities]
    );


    const displayedStaffActivities = useMemo(() => {
        if (staffModuleFilter === "all") return staffActivities;

        return staffActivities.filter(
            (activity) => activity.module === staffModuleFilter
        );
    }, [staffActivities, staffModuleFilter]);

    const staffActionListTitle =
        staffModuleFilter === "all"
            ? "Current Employee Actions"
            : `${staffModuleFilter} Employee Actions`;

    const staffActionListSubtitle =
        staffModuleFilter === "all"
            ? "Track employee actions from Bookings, Inventory, Packages, and Sales / POS."
            : `Showing only employee actions from the ${staffModuleFilter} module.`;

    const lowStock = useMemo(() => {
        if (liveInventoryState.ready) {
            return inventory.filter((item) => item.status === "Low Stock");
        }

        return report?.lowStockItems?.length
            ? report.lowStockItems
            : inventory.filter((item) => item.status === "Low Stock");
    }, [
        inventory,
        liveInventoryState.ready,
        report?.lowStockItems,
    ]);

    const outOfStock = useMemo(() => {
        if (liveInventoryState.ready) {
            return inventory.filter((item) => item.status === "Out of Stock");
        }

        return report?.outOfStockItems?.length
            ? report.outOfStockItems
            : inventory.filter((item) => item.status === "Out of Stock");
    }, [
        inventory,
        liveInventoryState.ready,
        report?.outOfStockItems,
    ]);

    const inStock = useMemo(
        () => inventory.filter((item) => item.status === "In Stock"),
        [inventory]
    );

    const soonToExpire = useMemo(
        () =>
            inventory.filter(
                (item) => getExpirationStatus(item.expiryDate) === "Soon to Expire"
            ),
        [inventory]
    );

    const expiredItems = useMemo(
        () =>
            inventory.filter(
                (item) => getExpirationStatus(item.expiryDate) === "Expired"
            ),
        [inventory]
    );

    const goodExpirationItems = useMemo(
        () =>
            inventory.filter((item) => {
                const status = getExpirationStatus(item.expiryDate);
                return status === "Good" || status === "No Expiry";
            }),
        [inventory]
    );

    const inventoryCategories = useMemo(
        () =>
            Array.from(
                new Set(
                    inventory
                        .map((item) => item.category.trim())
                        .filter(Boolean)
                )
            ).sort((left, right) => left.localeCompare(right)),
        [inventory]
    );


    const displayedInventory = useMemo(() => {
        const normalizedSearch = searchQuery.trim().toLowerCase();

        return inventory.filter((item) => {
            const expirationStatus = getExpirationStatus(item.expiryDate);
            const updatedDate = toReportDateValue(item.lastUpdated);

            const matchesInventoryStatus =
                inventoryFilter === "all" ||
                (inventoryFilter === "in" && item.status === "In Stock") ||
                (inventoryFilter === "low" && item.status === "Low Stock") ||
                (inventoryFilter === "out" && item.status === "Out of Stock") ||
                (inventoryFilter === "soon" &&
                    expirationStatus === "Soon to Expire") ||
                (inventoryFilter === "expired" &&
                    expirationStatus === "Expired");

            const matchesSearch =
                !normalizedSearch ||
                [
                    item.product,
                    item.category,
                    item.branch,
                    ...getInventoryVariants(item).flatMap((variant) => [
                        variant.name,
                        variant.sku,
                    ]),
                ]
                    .join(" ")
                    .toLowerCase()
                    .includes(normalizedSearch);

            const matchesCategory =
                categoryFilter === "all" || item.category === categoryFilter;


            const matchesDate =
                !updatedDate ||
                isDateInSelectedRange(updatedDate, startDate, endDate);

            return (
                matchesInventoryStatus &&
                matchesSearch &&
                matchesCategory &&
                matchesDate
            );
        });
    }, [
        categoryFilter,
        endDate,
        inventory,
        inventoryFilter,
        searchQuery,
        startDate,
    ]);


    const inventoryCategorySummary = useMemo(() => {
        const counts = new Map<string, number>();

        inventory.forEach((item) => {
            const category = item.category || "Uncategorized";
            counts.set(category, (counts.get(category) || 0) + 1);
        });

        return Array.from(counts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((left, right) => {
                const countDifference = right.count - left.count;
                return countDifference || left.name.localeCompare(right.name);
            });
    }, [inventory]);

    const largestInventoryCategoryCount = Math.max(
        1,
        ...inventoryCategorySummary.map((category) => category.count)
    );

    const inventoryListTitle = "Inventory Report History";
    const inventoryListSubtitle =
        "Review current stock, prices, variants, and expiration status for every item.";

    const displayedBookings = useMemo(() => {
        if (bookingFilter === "all") return bookings;
        return bookings.filter((booking) => booking.status === bookingFilter);
    }, [bookingFilter, bookings]);

    const bookingListTitle =
        bookingFilter === "all"
            ? "All Booking Records"
            : `${bookingFilter.charAt(0).toUpperCase()}${bookingFilter.slice(1)} Booking Records`;

    const bookingListSubtitle =
        bookingFilter === "all"
            ? "Booking ID, reference number, customer, package, event date, and status."
            : `Showing only ${bookingFilter} booking records for the selected period.`;

    const bookingFilters: Array<{
        key: BookingFilter;
        label: string;
        count: number;
        helper: string;
    }> = [
        {
            key: "all",
            label: "ALL BOOKINGS",
            count: bookings.length,
            helper: "Show all booking records",
        },
        {
            key: "pending",
            label: "PENDING",
            count: bookings.filter((booking) => booking.status === "pending").length,
            helper: "Show pending bookings",
        },
        {
            key: "confirmed",
            label: "CONFIRMED",
            count: bookings.filter((booking) => booking.status === "confirmed").length,
            helper: "Show confirmed bookings",
        },
        {
            key: "preparing",
            label: "PREPARING",
            count: bookings.filter((booking) => booking.status === "preparing").length,
            helper: "Show bookings in preparation",
        },
        {
            key: "completed",
            label: "COMPLETED",
            count: bookings.filter((booking) => booking.status === "completed").length,
            helper: "Show completed bookings",
        },
        {
            key: "cancelled",
            label: "CANCELLED",
            count: bookings.filter((booking) => booking.status === "cancelled").length,
            helper: "Show cancelled bookings",
        },
    ];

    const posTransactions = useMemo(
        () =>
            [...sales].map(item => {
                let resolvedBranch = item.branch;
                if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                    if (item.branchId) {
                        const matched = liveBranchOptions.find(b => String(b.id) === String(item.branchId));
                        if (matched) resolvedBranch = matched.name;
                    }
                    if (resolvedBranch === ALL_BRANCHES || resolvedBranch === "Assigned Branch") {
                        resolvedBranch = "—";
                    }
                }
                return { ...item, branch: resolvedBranch };
            }).sort((a, b) => {
                const dateDifference = b.date.localeCompare(a.date);

                if (dateDifference !== 0) {
                    return dateDifference;
                }

                return (b.reference || b.id).localeCompare(a.reference || a.id);
            }),
        [sales, liveBranchOptions]
    );

    const displayedPosTransactions = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        if (!query) return posTransactions;

        return posTransactions.filter((item) =>
            [
                item.id,
                item.reference,
                item.customer,
                item.product,
                item.itemsText,
                item.statusLabel,
            ]
                .join(" ")
                .toLowerCase()
                .includes(query)
        );
    }, [posTransactions, searchQuery]);

    const displayedPackages = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        return packages.filter((item) => {
            const searchableText = [
                item.id,
                item.name,
                item.category,
                item.branch,
                item.status,
                item.updatedBy,
            ]
                .join(" ")
                .toLowerCase();
            const normalizedStatus = item.status.trim().toLowerCase();
            const matchesSearch = !query || searchableText.includes(query);
            const matchesStatus =
                packageStatusFilter === "all" ||
                (packageStatusFilter === "active" && normalizedStatus === "active") ||
                (packageStatusFilter === "inactive" && normalizedStatus !== "active");
            const matchesBranch = isAllBranches(branch) || item.branch.toLowerCase().includes(branch.toLowerCase());

            return matchesSearch && matchesStatus && matchesBranch;
        });
    }, [packageStatusFilter, packages, searchQuery, branch]);


    const totalSales = useMemo(() => sumBy(sales, (item) => item.amount), [sales]);

    const currentRange =
        report?.dateRange?.startDate && report?.dateRange?.endDate
            ? formatDateRange(report.dateRange.startDate, report.dateRange.endDate)
            : formatDateRange(startDate, endDate);

    const allowedCards = REPORT_CARDS;


    function getFilteredInventoryExportTable(): ExportTable {
        const headers = [
            "Product Name",
            ...(showBranchColumn ? ["Branch"] : []),
            "Category",
            "Type",
            "Current Stock",
            "Alert Level",
            "Unit Cost",
            "Selling Price",
            "Expiration Date",
            "Status",
        ];

        const rows = displayedInventory.flatMap((item) => {
            const variants = getInventoryVariants(item);
            const parentRow = [
                item.product,
                ...(showBranchColumn ? [item.branch] : []),
                item.category,
                variants.length > 0
                    ? `${variants.length} variant${variants.length === 1 ? "" : "s"}`
                    : "Regular",
                formatNumber(item.stock),
                formatNumber(item.reorderLevel),
                getPriceRange(item, "costPrice"),
                getPriceRange(item, "salesPrice"),
                item.expiryDate
                    ? `${formatDate(item.expiryDate)} (${getExpirationStatus(item.expiryDate)})`
                    : "No expiry",
                item.status,
            ];

            const variantRows = variants.map((variant) => [
                `↳ ${variant.name}`,
                ...(showBranchColumn ? ["—"] : []),
                "—",
                "Variant",
                formatNumber(variant.stock),
                formatNumber(variant.reorderLevel ?? 0),
                typeof variant.costPrice === "number"
                    ? formatPeso(variant.costPrice)
                    : "—",
                typeof variant.salesPrice === "number"
                    ? formatPeso(variant.salesPrice)
                    : "—",
                variant.expiryDate
                    ? `${formatDate(variant.expiryDate)} (${getExpirationStatus(variant.expiryDate)})`
                    : "No expiry",
                getVariantStatus(variant),
            ]);

            return [parentRow, ...variantRows];
        });

        return {
            title: "Filtered Inventory Report",
            headers,
            rows,
        };
    }

    function getFilteredRestockExportTable(): ExportTable {
        const headers = [
            "Date",
            "Reference",
            "Product",
            "Type",
            ...(showBranchColumn ? ["Branch"] : []),
            "Stock Before",
            "Qty Added",
            "Current Stock",
            "Received By",
        ];

        const rows = displayedRestocks.map((item) => {
            const stockBefore =
                typeof item.stockBefore === "number"
                    ? item.stockBefore
                    : Math.max(
                        Number(item.currentStock || 0) -
                        Number(item.quantityAdded || 0),
                        0
                    );

            return [
                formatDate(item.date),
                item.reference || item.id,
                item.variantName
                    ? `${item.product} - ${item.variantName}`
                    : item.product,
                item.variantName ? "Variant" : "Regular",
                ...(showBranchColumn ? [item.branch] : []),
                formatNumber(stockBefore),
                formatNumber(item.quantityAdded),
                formatNumber(item.currentStock),
                item.receivedBy || "Not recorded",
            ];
        });

        return {
            title: "Filtered Restock Report",
            headers,
            rows,
        };
    }

    function getFilteredPosExportTable(): ExportTable {
        const headers = [
            "Order ID",
            ...(showBranchColumn ? ["Branch"] : []),
            "Items",
            "Total",
            "Date",
        ];

        const rows = displayedPosTransactions.map((item) => [
            item.reference || item.id,
            ...(showBranchColumn ? [item.branch || "—"] : []),
            getSaleItemsLabel(item),
            formatPeso(item.amount),
            formatDate(item.date),
        ]);

        return {
            title: "Filtered POS Report",
            headers,
            rows,
        };
    }

    function getFilteredBookingExportTable(): ExportTable {
        const query = searchQuery.trim().toLowerCase();
        const filteredBookings = bookings.filter((item) => {
            const matchesSearch =
                !query ||
                [
                    item.id,
                    item.reference,
                    item.customer,
                    item.phone,
                    item.venue,
                    item.packageName,
                    item.statusLabel,
                    item.paymentStatus,
                    item.branch,
                ]
                    .join(" ")
                    .toLowerCase()
                    .includes(query);

            const matchesStatus =
                bookingFilter === "all" || item.status === bookingFilter;

            return matchesSearch && matchesStatus;
        });

        const headers = [
            "Booking ID",
            "Reference",
            "Client",
            "Phone",
            ...(showBranchColumn ? ["Branch"] : []),
            "Event Date",
            "Time",
            "Package",
            "Package Price",
            "Payment Status",
            "Amount Paid",
            "Balance",
            "Booking Status",
            "Venue",
        ];

        const rows = filteredBookings.map((item) => {
            const payment = getBookingPaymentDetails(item);

            return [
                item.id,
                item.reference || item.id,
                item.customer || "Not recorded",
                item.phone || "Not recorded",
                ...(showBranchColumn ? [item.branch || "—"] : []),
                formatDate(item.eventDate),
                item.scheduleTime || "Time not recorded",
                item.packageName || "Custom Booking",
                formatPeso(payment.packagePrice),
                payment.paymentStatus || "Not recorded",
                formatPeso(payment.amountPaid),
                formatPeso(payment.balance),
                getBookingStatusLabel(item),
                item.venue || "Venue not recorded",
            ];
        });

        return {
            title: "Filtered Booking Report",
            headers,
            rows,
        };
    }

    function getFilteredPackageExportTable(): ExportTable {
        const headers = [
            "Package ID",
            "Package Name",
            "Category",
            ...(showBranchColumn ? ["Branch"] : []),
            "Price",
            "Downpayment",
            "Discount",
            "Inclusions",
            "Status",
        ];

        const rows = displayedPackages.map((item) => [
            item.id,
            item.name,
            item.category || "Event Package",
            ...(showBranchColumn ? [item.branch || "—"] : []),
            formatPeso(item.price),
            item.downPayment ? formatPeso(item.downPayment) : "₱0.00",
            item.discount
                ? (item.isDiscountPercentage ? `${item.discount}%` : formatPeso(item.discount))
                : "0%",
            item.inclusions && item.inclusions.length > 0
                ? item.inclusions.map((i) => `• ${i.name}${i.quantity && i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join("\n")
                : "—",
            item.status,
        ]);

        return {
            title: "Filtered Packages Report",
            headers,
            rows,
        };
    }

    function getFilteredEmployeeActionsExportTable(): ExportTable {
        const query = searchQuery.trim().toLowerCase();
        const searchedActivities = displayedStaffActivities.filter((item) =>
            !query ||
            [
                item.id,
                item.staffName,
                item.role,
                item.action,
                item.module,
                item.reference,
                item.details,
                item.branch,
            ]
                .join(" ")
                .toLowerCase()
                .includes(query)
        );

        const headers = [
            "Date",
            "Time",
            "Employee",
            "Role",
            "Action",
            "Module",
            "Reference",
            ...(showBranchColumn ? ["Branch"] : []),
            "Details",
        ];

        const rows = searchedActivities.map((item) => [
            formatDate(item.date),
            item.time || "—",
            item.staffName,
            item.role,
            item.action,
            item.module,
            item.reference || "—",
            ...(showBranchColumn ? [item.branch || "—"] : []),
            item.details || "—",
        ]);

        return {
            title: "Employee Actions History",
            headers,
            rows,
        };
    }

    async function exportDoc(
        table: ExportTable,
        filenamePrefix = "stocknbook-full-inventory"
    ) {
        const scope = /^(pos|sales)/.test(filenamePrefix) ? "sales" : /^booking/.test(filenamePrefix) ? "bookings" : /^employee-actions/.test(filenamePrefix) ? "audit_logs" : /inventory|restock/.test(filenamePrefix) ? "inventory" : null;
        const exportProof = scope ? await confirmSensitiveDownload(scope, `${table.title} (DOC)`) : null;
        if (scope && !exportProof) return;
        const rows = table.rows
            .map(
                (row) =>
                    `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
            )
            .join("");

        const documentHtml = `
      <html>
        <head>
          <meta charset="UTF-8" />
          <style>
            body { font-family: Arial, sans-serif; color: #1A1220; }
            h1 { color: #2B174C; }
            table { width: 100%; border-collapse: collapse; margin-top: 18px; }
            th { background: #2B174C; color: white; }
            th, td { border: 1px solid #DED3E8; padding: 8px; text-align: left; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(table.title)}</h1>
          <p><strong>Store:</strong> ${escapeHtml(activeStoreName)}</p>
          <p><strong>Branch:</strong> ${escapeHtml(activeBranch || "Assigned Branch")}</p>
          <p><strong>Date range:</strong> ${escapeHtml(currentRange)}</p>
          <table>
            <thead><tr>${table.headers
            .map((header) => `<th>${escapeHtml(header)}</th>`)
            .join("")}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </body>
      </html>
    `;

        downloadFile(
            `${filenamePrefix}-${startDate}.doc`,
            "application/msword;charset=utf-8",
            documentHtml
        );
        if (exportProof) await markSensitiveDownloadStarted(exportProof, `${filenamePrefix}-${startDate}.doc`);
    }

    async function exportExcel(
        table: ExportTable,
        filenamePrefix = "stocknbook-full-inventory",
        sheetName = "Inventory Report"
    ) {
        const scope = /^(pos|sales)/.test(filenamePrefix) ? "sales" : /^booking/.test(filenamePrefix) ? "bookings" : /^employee-actions/.test(filenamePrefix) ? "audit_logs" : /inventory|restock/.test(filenamePrefix) ? "inventory" : null;
        const exportProof = scope ? await confirmSensitiveDownload(scope, `${table.title} (XLSX)`) : null;
        if (scope && !exportProof) return;
        // Spreadsheet generation is an export-only feature. Lazy-load XLSX so
        // normal report viewing does not pay the bundle/parse cost on startup.
        const XLSX = await import("xlsx");
        const worksheet = XLSX.utils.aoa_to_sheet([
            [table.title],
            [`Store: ${activeStoreName}`],
            [`Branch: ${activeBranch || "Assigned Branch"}`],
            [`Date range: ${currentRange}`],
            [],
            table.headers,
            ...table.rows,
        ]);

        worksheet["!cols"] = table.headers.map((header, columnIndex) => {
            const longestValue = Math.max(
                header.length,
                ...table.rows.map((row) => String(row[columnIndex] ?? "").length)
            );

            return { wch: Math.min(Math.max(longestValue + 2, 12), 36) };
        });

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
        XLSX.writeFile(workbook, `${filenamePrefix}-${startDate}.xlsx`);
        if (exportProof) await markSensitiveDownloadStarted(exportProof, `${filenamePrefix}-${startDate}.xlsx`);
    }

    async function exportPdf(
        table: ExportTable,
        filenamePrefix = "stocknbook-full-inventory"
    ) {
        const scope = /^(pos|sales)/.test(filenamePrefix) ? "sales" : /^booking/.test(filenamePrefix) ? "bookings" : /^employee-actions/.test(filenamePrefix) ? "audit_logs" : /inventory|restock/.test(filenamePrefix) ? "inventory" : null;
        const exportProof = scope ? await confirmSensitiveDownload(scope, `${table.title} (PDF)`) : null;
        if (scope && !exportProof) return;
        const pdf = createTablePdf({
            title: table.title,
            storeName: activeStoreName,
            branch: activeBranch || "Assigned Branch",
            dateRange: currentRange,
            headers: table.headers,
            rows: table.rows,
        });

        downloadFile(
            `${filenamePrefix}-${startDate}.pdf`,
            "application/pdf",
            pdf
        );
        if (exportProof) await markSensitiveDownloadStarted(exportProof, `${filenamePrefix}-${startDate}.pdf`);
    }

    return (
        <div className="min-h-screen min-w-0 overflow-x-hidden bg-[#FFFDF8] font-sans">
            <div className="px-4 py-5 sm:px-5 lg:px-6">
                <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <h1 className="text-[27px] font-bold leading-none text-[#1A1220]">
                            Reports
                        </h1>
                        <p className="mt-2 text-sm text-[#7F7188]">
                            View and export business reports and activity history.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void handleRefresh()}
                            disabled={loading}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1B0D31] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <RefreshCw
                                size={15}
                                className={loading ? "animate-spin" : ""}
                            />
                            Refresh
                        </button>
                    </div>
                </header>

                <nav
                    aria-label="Report types"
                    className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
                >
                    {allowedCards.map((card) => {
                        const Icon = card.icon;
                        const active = selectedReport === card.key;

                        return (
                            <button
                                key={card.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                    setSelectedReport(card.key);
                                    setSearchQuery("");
                                    setExpandedInventoryId(null);

                                    if (card.key === "inventory") {
                                        setInventoryFilter("all");
                                        setCategoryFilter("all");
                                    }

                                    if (card.key === "bookings") {
                                        setBookingFilter("all");
                                    }

                                    if (card.key === "packages") {
                                        setPackageStatusFilter("all");
                                    }

                                    if (card.key === "staff") {
                                        setStaffModuleFilter("all");
                                    }
                                }}
                                className={`group flex min-h-[132px] min-w-0 flex-col rounded-[16px] border p-4 text-left transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#7C4DFF]/20 ${
                                    active
                                        ? "border-[#9B6CF3] bg-[#FCF9FF] shadow-[0_0_0_2px_rgba(124,77,255,0.12),0_10px_24px_rgba(62,32,100,0.12)]"
                                        : "border-[#E7DFED] bg-white shadow-sm hover:-translate-y-0.5 hover:border-[#C5A9E8] hover:shadow-[0_10px_24px_rgba(62,32,100,0.12)]"
                                }`}
                            >
                                <span className="flex min-w-0 items-start justify-between gap-2">
                                    <span
                                        className={`min-w-0 break-words pr-1 text-[13px] font-bold leading-5 transition-colors ${
                                            active ? "text-[#5727C8]" : "text-[#20152A]"
                                        }`}
                                    >
                                        {card.title}
                                    </span>

                                    <span
                                        className={`flex h-10 shrink-0 items-center justify-end overflow-hidden rounded-full transition-all duration-200 ${card.iconClassName} ${
                                            active
                                                ? "w-[76px]"
                                                : "w-10 group-hover:w-[76px]"
                                        }`}
                                    >
                                        <span
                                            className={`overflow-hidden whitespace-nowrap text-[11px] font-semibold transition-all duration-200 ${
                                                active
                                                    ? "ml-3 max-w-[34px] opacity-100"
                                                    : "ml-0 max-w-0 opacity-0 group-hover:ml-3 group-hover:max-w-[34px] group-hover:opacity-100"
                                            }`}
                                        >
                                            View
                                        </span>
                                        <Icon
                                            size={19}
                                            strokeWidth={2}
                                            className="mx-2.5 shrink-0"
                                        />
                                    </span>
                                </span>

                                <span className="mt-4 block break-words text-[11px] leading-[1.45] text-[#7F7188]">
                                    {card.subtitle}
                                </span>
                            </button>
                        );
                    })}
                </nav>

                <ReportFilterBar
                    selectedReport={selectedReport}
                    searchQuery={searchQuery}
                    onSearchChange={(value) => {
                        setSearchQuery(value);
                    }}
                    startDate={startDate}
                    endDate={endDate}
                    onStartDateChange={(value) => {
                        setStartDate(value);
                    }}
                    onEndDateChange={(value) => {
                        setEndDate(value);
                    }}
                    categoryFilter={categoryFilter}
                    inventoryCategories={inventoryCategories}
                    onCategoryChange={(value) => {
                        setCategoryFilter(value);
                    }}
                    bookingStatusFilter={bookingFilter}
                    onBookingStatusChange={setBookingFilter}
                    packageStatusFilter={packageStatusFilter}
                    onPackageStatusChange={setPackageStatusFilter}
                    staffModuleFilter={staffModuleFilter}
                    onStaffModuleChange={setStaffModuleFilter}
                    showBranchFilter={showBranchFilter}
                    branch={branch}
                    branchOptions={branchOptions}
                    onBranchChange={setBranch}
                    onClear={() => {
                        setSearchQuery("");
                        setStartDate(getMonthStart(getToday()));
                        setEndDate(getToday());
                        setCategoryFilter("all");
                        setInventoryFilter("all");
                        setBookingFilter("all");
                        setPackageStatusFilter("all");
                        setStaffModuleFilter("all");
                        setBranch(initialRole === "owner" ? ALL_BRANCHES : assignedBranch || DEFAULT_BRANCH);
                        setExpandedInventoryId(null);
                    }}
                />

                <div className="mt-4 pb-12">
                    {loading && !report && !liveSalesState.ready ? (
                        <ModuleSkeleton variant="reports" />
                    ) : (
                        <>
                            {selectedReport === "inventory" && (
                                <InventoryReportView
                                    items={displayedInventory}
                                    showBranchColumn={showBranchColumn}
                                    expandedInventoryId={expandedInventoryId}
                                    onToggleExpanded={(id) => setExpandedInventoryId(current => current === id ? null : id)}
                                    inStockCount={inStock.length}
                                    lowStockCount={lowStock.length}
                                    outOfStockCount={outOfStock.length}
                                    soonToExpireCount={soonToExpire.length}
                                    expiredCount={expiredItems.length}
                                    goodExpirationCount={goodExpirationItems.length}
                                    categorySummary={inventoryCategorySummary}
                                    onExportPdf={() => exportPdf(getFilteredInventoryExportTable(), "inventory-report")}
                                    onExportXlsx={() => exportExcel(getFilteredInventoryExportTable(), "inventory-report")}
                                    onExportDoc={() => exportDoc(getFilteredInventoryExportTable(), "inventory-report")}
                                />
                            )}

                            {selectedReport === "restock" && (
                                <RestockReportView
                                    records={displayedRestocks}
                                    showBranchColumn={showBranchColumn}
                                    onExportPdf={() => exportPdf(getFilteredRestockExportTable(), "restock-report")}
                                    onExportXlsx={() => exportExcel(getFilteredRestockExportTable(), "restock-report")}
                                    onExportDoc={() => exportDoc(getFilteredRestockExportTable(), "restock-report")}
                                />
                            )}

                            {selectedReport === "sales" && (
                                <PosReportView
                                    records={displayedPosTransactions}
                                    showBranchColumn={showBranchColumn}
                                    onExportPdf={() => exportPdf(getFilteredPosExportTable(), "pos-report")}
                                    onExportXlsx={() => exportExcel(getFilteredPosExportTable(), "pos-report")}
                                    onExportDoc={() => exportDoc(getFilteredPosExportTable(), "pos-report")}
                                />
                            )}

                            {selectedReport === "bookings" && (
                                <BookingReportView
                                    records={displayedBookings}
                                    searchQuery={searchQuery}
                                    activeFilter={bookingFilter}
                                    onFilterChange={setBookingFilter}
                                    showBranchColumn={showBranchColumn}
                                    onExportPdf={() => exportPdf(getFilteredBookingExportTable(), "booking-report")}
                                    onExportXlsx={() => exportExcel(getFilteredBookingExportTable(), "booking-report")}
                                    onExportDoc={() => exportDoc(getFilteredBookingExportTable(), "booking-report")}
                                />
                            )}

                            {selectedReport === "packages" && (
                                <PackagesReportView
                                    records={displayedPackages}
                                    showBranchColumn={showBranchColumn}
                                    onExportPdf={() => exportPdf(getFilteredPackageExportTable(), "plans-report")}
                                    onExportXlsx={() => exportExcel(getFilteredPackageExportTable(), "plans-report")}
                                    onExportDoc={() => exportDoc(getFilteredPackageExportTable(), "plans-report")}
                                />
                            )}

                            {selectedReport === "staff" && (
                                <EmployeeActionsReportView
                                    records={displayedStaffActivities}
                                    searchQuery={searchQuery}
                                    activeFilter={staffModuleFilter}
                                    onFilterChange={setStaffModuleFilter}
                                    showBranchColumn={showBranchColumn}
                                    onExportPdf={() => exportPdf(getFilteredEmployeeActionsExportTable(), "employee-actions-report")}
                                    onExportXlsx={() => exportExcel(getFilteredEmployeeActionsExportTable(), "employee-actions-report")}
                                    onExportDoc={() => exportDoc(getFilteredEmployeeActionsExportTable(), "employee-actions-report")}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
// Format audit timestamps for display and exports; preserve the stored time.
function formatAuditClockTime(value: string): string {
    const raw = String(value || "").trim();
    if (!raw) return "—";
    const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
    if (!match) return raw; // Already 12-hour format, or an unknown format.
    const hour = Number(match[1]);
    if (hour < 0 || hour > 23) return raw;
    const hour12 = hour % 12 || 12;
    const seconds = match[3] ? `:${match[3]}` : "";
    return `${hour12}:${match[2]}${seconds} ${hour < 12 ? "AM" : "PM"}`;
}

function auditModuleBadgeClass(module: string): string {
    switch (String(module || "").trim().toLowerCase()) {
        case "bookings": return "bg-[#EAF2FF] text-[#1D4ED8]";
        case "inventory": return "bg-[#FFF1E6] text-[#B45309]";
        case "sales / pos":
        case "pos":
        case "sales": return "bg-[#E8F7EE] text-[#15803D]";
        case "packages": return "bg-[#F1EAFE] text-[#6D28D9]";
        default: return "bg-[#F2EDF6] text-[#594767]";
    }
}

// Audit Logs retains the existing Reports route and role-scoped API.
// The table follows the original column order used by Employee Actions History.
type AuditLogRow = {
    id: string;
    date: string;
    time: string;
    employeeName: string;
    employeeRole: string;
    action: string;
    details: string;
    module: string;
    reference: string;
    branch: string;
};

// Presentation only: the API and database retain the complete audit record.
function formatAuditActionDetails(log: Pick<AuditLogRow, "action" | "details" | "reference">): string {
    const action = (log.action || "").trim().toLowerCase();
    const clean = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
    const sentence = (value: string) => value && !/[.!?]$/.test(value) ? `${value}.` : value;
    const money = (value: unknown) => {
        if (value === null || value === undefined || value === "" || (typeof value !== "number" && typeof value !== "string")) return "";
        const amount = Number(value);
        return Number.isFinite(amount) ? `₱${amount.toLocaleString("en-PH", { maximumFractionDigits: 2 })}` : "";
    };
    const field = (label: string, value: unknown) => {
        const amount = money(value);
        return amount ? `${label}: ${amount}` : "";
    };
    const join = (values: string[]) => values.filter(Boolean).join(" · ");
    const asRecord = (value: unknown): Record<string, unknown> | null =>
        value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

    let decoded: unknown = log.details;
    // Older rows can contain a JSON-encoded string; newer rows may be objects.
    for (let i = 0; i < 2 && typeof decoded === "string"; i++) {
        const raw = decoded.trim();
        if (!raw || !/^[{\["]/.test(raw)) break;
        try { decoded = JSON.parse(raw); } catch { break; }
    }
    const data = asRecord(decoded);
    if (data) {
        const permissions = asRecord(data.permissions);
        if (permissions && (action === "updated staff permissions" || action === "invited staff with permissions")) {
            const modules = [
                ["POS", "pos_access", "pos"],
                ["Bookings", "bookings_access", "bookings"],
                ["Inventory", "inventory_access", "inventory"],
                ["Packages", "package_access", "packages"],
            ];
            const groups: Record<string, string[]> = { "Full access": [], "View only": [], "Enabled": [], "No access": [] };
            for (const [name, accessKey, legacyKey] of modules) {
                const value = permissions[accessKey] ?? permissions[legacyKey];
                const level = String(value ?? "").toLowerCase();
                const label = level === "full" ? "Full access" : ["view", "view_only", "viewonly"].includes(level) ? "View only" : ["true", "1"].includes(level) ? "Enabled" : ["false", "0", "none"].includes(level) ? "No access" : "";
                if (label) groups[label].push(name);
            }
            return Object.entries(groups).filter(([, names]) => names.length).map(([label, names]) => `${names.join(", ")}: ${label.toLowerCase()}.`).join(" ") || "Staff access settings saved.";
        }
        if (action === "settled security deposit / charges") {
            return join([field("Charge", data.charge), field("Deposit applied", data.depositApplied), field("Cash", data.cash), field("Refund", data.refund), clean(data.reason) && `Reason: ${clean(data.reason)}`]);
        }
        if (action.startsWith("financial event:") || action === "booking financial event" || action.includes("damage/missing charge")) {
            const eventType = clean(data.type || data.eventType || action.replace(/^financial event:\s*/i, "")).toLowerCase();
            const labels: Record<string, string> = {
                deposit_received: "Deposit received", deposit_refunded: "Deposit refunded",
                deposit_applied: "Deposit applied", claim_paid: "Claim paid",
            };
            return join([field(labels[eventType] || "Amount", data.amount), clean(data.reason) && `Reason: ${clean(data.reason)}`]);
        }
        if (data.message) {
            const message = clean(data.message);
            const transition = /:\s*([^:]+\s*→\s*.+)$/.exec(message)?.[1];
            return join([transition || message, clean(data.reason) && `Reason: ${clean(data.reason)}`, clean(data.noDpReason) && `Reason: ${clean(data.noDpReason)}`]);
        }
        if ("eventType" in data || "followUpOn" in data) {
            return join([clean(data.notes), clean(data.channel) && `Via ${clean(data.channel)}`, clean(data.followUpOn) && `Follow-up: ${clean(data.followUpOn)}`]);
        }
        // Unknown structured records must not spill a JSON payload into the UI.
        // Prefer human-readable fields without inventing the meaning of other data.
        return join([clean(data.description), clean(data.message), clean(data.notes), clean(data.reason), field("Amount", data.amount)]) || "Additional details recorded.";
    }
    let text = clean(decoded);
    if (!text) return Array.isArray(decoded) ? "Additional details recorded." : "";
    if (/^[{\[]/.test(text)) return "Additional details recorded.";
    // Normalize older rental audit text into the same short, one-line style
    // as consumable inventory. This is display-only; saved audit history is unchanged.
    const rentalActions = new Set([
        "added rental equipment", "imported rental equipment", "updated rental equipment",
        "corrected rental stock count", "restocked rental equipment", "started rental maintenance",
        "approved rental repair", "approved repair completion", "resolved missing rental equipment",
        "wrote off missing rental units", "confirmed recovered rental units", "deleted rental equipment",
        "added rental category", "renamed rental category", "deleted rental category",
        "prepared rental equipment", "released rental equipment", "received rental equipment return",
        "inspected returned rental equipment", "cleaned rental equipment", "released rental booking equipment",
        "received rental booking return", "received rental return", "received rental equipment purchase",
        "reported rental equipment issue", "reported missing rental equipment", "reported rental routine care",
        "reported damaged rental equipment", "reported damaged equipment",
        "completed routine rental maintenance", "submitted rental repair completion",
        "marked repaired rental equipment ready", "marked repaired equipment ready",
        "recovered missing rental equipment", "replaced missing rental equipment",
    ]);
    if (rentalActions.has(action)) {
        // New Lambda records are already formatted as "Product: detail".
        if (/^[^;]+:\s*(?:\+?\d+\s+units?\b|rental rate\b|stock\s+\d+\s*→|details updated\b|added\b|\d+\s+unit)/i.test(text)) return text;
        const parts = text.split(/;\s*/).map(part => part.trim()).filter(Boolean);
        const name = parts.shift() || "";
        if (!parts.length) return name;
        const simple: string[] = [];
        const quantity = /^(\d+) unit\(s\)$/i.exec(parts[0] || "");
        if (quantity) {
            const prefix = /^restocked|^imported|^received rental equipment purchase|^added rental equipment/i.test(action) ? "+" : "";
            simple.push(`${prefix}${quantity[1]} ${quantity[1] === "1" ? "unit" : "units"}`);
            parts.shift();
        }
        const stockIn = /^initially received (\d+) unit\(s\)$/i.exec(parts[0] || "");
        if (stockIn) { simple.push(`+${stockIn[1]} ${stockIn[1] === "1" ? "unit" : "units"}`); parts.shift(); }
        for (const part of parts) {
            const rate = /^rental rate:\s*PHP\s*([\d,.]+)\s*->\s*PHP\s*([\d,.]+)/i.exec(part);
            const stock = /^verified stock:\s*(\d+)\s*->\s*(\d+)/i.exec(part);
            const removed = /^(\d+) unit\(s\) removed from active stock/i.exec(part);
            const reconciled = /^(\d+) unit\(s\) reconciled/i.exec(part);
            const approved = /^(\d+) (?:unit\(s\) approved for repair|repaired unit\(s\) accepted)/i.exec(part);
            const changedName = /^name:\s*(.+?)\s*->\s*(.+)$/i.exec(part);
            if (rate) simple.push(`rental rate ₱${rate[1]} → ₱${rate[2]}`);
            else if (stock) simple.push(`stock ${stock[1]} → ${stock[2]} units`);
            else if (removed) simple.push(`${removed[1]} units removed`);
            else if (reconciled || approved) {
                const count = (reconciled || approved)![1];
                simple.push(`${count} ${count === "1" ? "unit" : "units"}`);
            } else if (changedName) simple.push(`name ${changedName[1]} → ${changedName[2]}`);
            else if (/^booking\s+[^:]+:\s*/i.test(part)) simple.push(part.replace(/^booking\s+[^:]+:\s*/i, ""));
            else if (/^category:\s*/i.test(part) && !simple.length) simple.push(part);
            else if (/^inspection pending$/i.test(part)) simple.push("Inspection pending");
            else if (/^(\d+) (?:booking )?unit\(s\)$/i.test(part) && !simple.some(x => /\bunits?\b/i.test(x)))
                simple.push(part.replace(/unit\(s\)/, "units").replace("booking ", ""));
            // Ignore duplicate receipt numbers, long notes, and empty fields in the display.
        }
        const visible = simple.slice(0, 3).join("; ");
        return name && visible ? `${name}: ${visible}` : name || visible || text;
    }
    let match: RegExpExecArray | null;
    if ((match = /^(Archived|Deleted) variant (.+?) \([^)]*\) of (.+?); sibling variants were not changed\.?$/i.exec(text))) {
        return `${match[3]} – ${match[2]}`;
    }
    if ((match = /^Added (.+?) with (\d+) variant\(s\) to inventory$/i.exec(text))) {
        return `${match[1]} · ${match[2]} ${match[2] === "1" ? "variant" : "variants"}`;
    }
    if ((match = /^Added (.+?) to (?:inventory|packages|categories)$/i.exec(text))) return match[1];
    if ((match = /^Removed (.+?) from (?:packages|categories)$/i.exec(text))) return match[1];
    if ((match = /^Received (\d+) unit\(s\) of (.+?) \(Receipt #([^)]+)\)(.*)$/i.exec(text))) {
        return join([`${match[2]} · +${match[1]} ${match[1] === "1" ? "unit" : "units"}`, /catalog discrepancies/i.test(match[4]) ? "Stock discrepancy noted" : ""]);
    }
    if (action === "completed pos transaction" && (match = /^(.*?)\s+—\s+Grand Total\s+(.+?)\s+—\s+([^—]+?)(?:\s+—|$)/i.exec(text))) {
        const method = match[3].trim();
        const payment = ({ CASH: "Cash", GCASH: "GCash", BANK: "Bank", BANK_TRANSFER: "Bank transfer" } as Record<string, string>)[method.toUpperCase()] || method;
        return join([match[1].replace(/\s+x(\d+)\b/gi, " ×$1"), match[2], payment]);
    }
    if ((match = /^Deleted (.+?) from (?:the active catalog|active rental inventory)(?: because a related record prevented physical deletion)?; (\d+) unit\(s\) recorded as Stock Out;.*$/i.exec(text))) {
        const reason = /\bReason:\s*(.+)$/i.exec(text)?.[1];
        return join([match[1], `${match[2]} ${match[2] === "1" ? "unit" : "units"} removed`, reason ? `Reason: ${reason}` : ""]);
    }
    if ((match = /^Permanently deleted unused product (.+)$/i.exec(text))) return `${match[1]} · Permanently deleted`;
    if ((match = /^Booking payment (₱[\d,.]+); refundable security deposit (₱[\d,.]+)\.?/i.exec(text))) return join([`Payment: ${match[1].replace(/\.$/, "")}`, `Deposit: ${match[2].replace(/\.$/, "")}`]);
    if (action === "automatically confirmed after verified down payment") return "Down payment verified · Inventory reserved";
    if ((match = /^Physically handed over (\d+) (?:Sales|Consumable) product lines?; (stock deducted from branch inventory|inventory was already reserved)\.?$/i.exec(text))) {
        return join([`${match[1]} product ${match[1] === "1" ? "line" : "lines"}`, /^stock deducted/i.test(match[2]) ? "Stock deducted" : "Stock already reserved"]);
    }
    if (/^prepared (?:consumable product|sales booking inclusion)$/i.test(action) && (match = /^Prepared (\d+)\s*[×x]\s*(.+)$/i.exec(text))) {
        return `${match[2]} ×${match[1]}`;
    }
    if (action === "updated booking payment terms") {
        // Keep both old and new amounts. Never split thousands separators.
        const terms = (log.reference && text.startsWith(`${log.reference} (`))
            ? text.replace(/^[^(]+\([^)]*\):\s*/, "") : text;
        const amounts = /^(?:price)\s+(₱[\d,.]+)\s*(?:→|->)\s*(₱[\d,.]+?)\s*,\s*down payment\s+(₱[\d,.]+)\s*(?:→|->)\s*(₱[\d,.]+?)(?:\s*,\s*refundable deposit\s+(₱[\d,.]+?))?(?:\s*,\s*Custom consumables quote:\s*(.*))?\.?$/i.exec(terms);
        if (amounts) return join([`Price: ${amounts[1]} → ${amounts[2]}`, `Down payment: ${amounts[3]} → ${amounts[4]}`, amounts[5] ? `Deposit: ${amounts[5]}` : "", amounts[6] ? `Quote: ${amounts[6]}` : ""]);
        return sentence(terms);
    }
    if (action === "updated product") {
        const product = /^(?:Updated details for|Updated product details for) (.+?)(?:; stock edited:\s*(.+))?$/i.exec(text);
        if (product) {
            const changes = product[2]?.replace(/\s*->\s*/g, " → ")
                .replace(/(^|,\s*)stock\s+(?=\d)/gi, "$1Stock: ")
                .replace(/(^|,\s*)variant (\S+)\s+(?=\d)/gi, "$1Variant $2: ")
                .replace(/(^|,\s*)new variant (\S+) opening stock /gi, "$1New variant $2: ");
            return join([product[1], changes || ""]);
        }
    }
    if (action === "updated package") {
        const rename = /^Renamed (.+?) to (.+)$/i.exec(text);
        if (rename) return `${rename[1]} → ${rename[2]}`;
        text = text.replace(/^(?:Updated details for|Updated package details for) /i, "");
        return text;
    }
    return sentence(text);
}


function formatAuditPdfTitle(title: string) {
    const cleaned = normalizePdfText(title)
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (!cleaned) return "Dashboard Report";

    return cleaned
        .split(" ")
        .map((word) => {
            if (!word) return word;
            return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(" ");
}

/** Independent Audit Logs PDF layout; dashboard exports are not affected. */
type AuditPdfOptions = {
    centerColumns?: boolean;
    totalRow?: string[];
    currencyNote?: boolean;
    // Opt-in two-level, left-aligned cell (title, then newline-separated details).
    stackedTextColumn?: string;
};

function createAuditTablePdf({
                                 title,
                                 storeName,
                                 branch,
                                 dateRange,
                                 headers,
                                 rows,
                                 options,
                             }: {
    title: string;
    storeName: string;
    branch: string;
    dateRange: string;
    headers: string[];
    rows: string[][];
    options?: AuditPdfOptions;
}) {
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const outerMargin = 25;
    const pageInset = 24;
    const marginX = 42;
    const marginBottom = 54;
    const contentWidth = pageWidth - marginX * 2;
    const regularFont = "F1";
    const boldFont = "F2";
    const titleText = formatAuditPdfTitle(title);
    const fontSize = headers.length >= 6 ? 7 : headers.length >= 5 ? 7.6 : 8.2;
    const headerFontSize = Math.max(7, fontSize - 0.1);
    const metaFontSize = 10.2;
    const lineHeight = fontSize + 2.8;
    const cellPaddingX = 5;
    const cellPaddingY = 5;

    const cream: [number, number, number] = [0.992, 0.98, 0.956];
    const white: [number, number, number] = [1, 1, 1];
    const purple: [number, number, number] = [0.169, 0.09, 0.298];
    const purpleText: [number, number, number] = [0.169, 0.09, 0.298];
    const ink: [number, number, number] = [0.102, 0.071, 0.125];
    const muted: [number, number, number] = [0.373, 0.306, 0.459];
    const border: [number, number, number] = [0.902, 0.866, 0.941];
    const tint: [number, number, number] = [0.976, 0.965, 0.992];
    const divider: [number, number, number] = [0.9, 0.86, 0.94];
    const altRow: [number, number, number] = [0.989, 0.984, 0.995];

    const centered = options?.centerColumns === true;
    const weights = headers.map(header => centered && header === options?.stackedTextColumn ? 2.65 : centered && header === "Weeks" ? 2.1 : centered && header === "Rank" ? 0.65 : getPdfColumnWeight(header));
    const totalWeight = weights.reduce((total, weight) => total + weight, 0);

    let runningX = marginX;
    const columns = headers.map((header, index) => {
        const width = (contentWidth * weights[index]) / totalWeight;
        const column = {
            header,
            x: runningX,
            width,
            numeric: isPdfNumericColumn(header),
        };

        runningX += width;
        return column;
    });

    const point = (value: number) => Number(value.toFixed(2));
    const pages: string[] = [];
    let commands: string[] = [];
    let cursorY = 0;

    // Helvetica ASCII glyph widths, for exact centered alignment and wrapping.
    const regularWidths = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
    const boldWidths = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
    function measure(value: string, size: number, font: string) {
        const text = normalizePdfText(value);
        if (!centered) return text.length * size * 0.52;
        const widths = font === boldFont ? boldWidths : regularWidths;
        return Array.from(text).reduce((n,c)=>n+(widths[c.charCodeAt(0)-32] ?? 600),0)*size/1000;
    }
    function wrapCentered(value: string, width: number, size: number, font: string) {
        const text = normalizePdfText(value);
        if (!text) return [""];
        const lines: string[] = [];
        let line = "";
        for(const word of text.split(" ")) {
            if(line && measure(`${line} ${word}`,size,font)>width) {lines.push(line);line="";}
            if(measure(word,size,font)>width) {
                for(const char of word) {
                    if(line && measure(line+char,size,font)>width) {lines.push(line);line="";}
                    line+=char;
                }
            } else line=line ? `${line} ${word}` : word;
        }
        if(line) lines.push(line);
        return lines.length?lines:[""];
    }

    function addText(
        value: string,
        x: number,
        y: number,
        size: number,
        font: string,
        color: [number, number, number],
        align: "left" | "center" | "right" = "left"
    ) {
        const normalized = normalizePdfText(value);
        if (centered && !normalized) return;
        const text = normalized || "-";
        const textWidth = measure(text, size, font);
        const adjustedX =
            align === "center" ? x - textWidth / 2 : align === "right" ? x - textWidth : x;

        commands.push(
            `q ${color.join(" ")} rg BT /${font} ${point(size)} Tf 1 0 0 1 ${point(
                adjustedX
            )} ${point(y)} Tm (${escapePdf(text)}) Tj ET Q`
        );
    }

    function fillRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: [number, number, number]
    ) {
        commands.push(
            `q ${color.join(" ")} rg ${point(x)} ${point(y)} ${point(width)} ${point(
                height
            )} re f Q`
        );
    }

    function strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: [number, number, number],
        lineWidth = 0.7
    ) {
        commands.push(
            `q ${color.join(" ")} RG ${point(lineWidth)} w ${point(x)} ${point(y)} ${point(
                width
            )} ${point(height)} re S Q`
        );
    }

    function drawDivider(y: number, color: [number, number, number] = divider, lineWidth = 0.7) {
        commands.push(
            `q ${color.join(" ")} RG ${point(lineWidth)} w ${point(marginX)} ${point(y)} m ${point(
                pageWidth - marginX
            )} ${point(y)} l S Q`
        );
    }

    function wrapCellText(value: string, columnWidth: number, linesLimit = 4) {
        const headerTightness = headers.length >= 6 ? 0.94 : 1;
        const maxCharacters = Math.max(
            4,
            Math.floor(((columnWidth - cellPaddingX * 2) / (fontSize * 0.52)) * headerTightness)
        );
        return wrapPdfText(value, maxCharacters, linesLimit);
    }

    function drawTableHeader() {
        const headerLines = headers.map((header, index) => {
            const limit = Math.max(
                4,
                Math.floor((columns[index].width - cellPaddingX * 2) / (headerFontSize * 0.52))
            );
            return centered ? wrapCentered(header, columns[index].width - cellPaddingX * 2, headerFontSize, boldFont) : wrapPdfText(header, limit, 3);
        });
        const headerLineCount = Math.max(...headerLines.map((lines) => lines.length));
        const headerHeight = Math.max(26, headerLineCount * (headerFontSize + 2) + cellPaddingY * 2);
        const bottomY = cursorY - headerHeight;

        fillRect(marginX, bottomY, contentWidth, headerHeight, tint);
        strokeRect(marginX, bottomY, contentWidth, headerHeight, border, 0.75);

        columns.forEach((column, index) => {
            if (index > 0) {
                commands.push(
                    `q ${border.join(" ")} RG 0.45 w ${point(column.x)} ${point(bottomY)} m ${point(
                        column.x
                    )} ${point(cursorY)} l S Q`
                );
            }

            const lines = headerLines[index];
            lines.forEach((line, lineIndex) => {
                const textWidth = line.length * headerFontSize * 0.52;
                const textX = centered ? column.x + column.width / 2 : column.numeric
                    ? column.x + column.width - cellPaddingX - textWidth
                    : column.x + cellPaddingX;
                const baseline = centered ? cursorY - (headerHeight - lines.length*(headerFontSize+2))/2 - headerFontSize : cursorY - cellPaddingY - headerFontSize;
                addText(line, textX, baseline - lineIndex*(headerFontSize+2), headerFontSize, boldFont, purpleText, centered ? "center" : "left");
            });
        });

        cursorY = bottomY;
    }

    function drawPageTitle(continued: boolean) {
        const cardX = outerMargin;
        const cardY = pageInset;
        const cardWidth = pageWidth - outerMargin * 2;
        const cardHeight = pageHeight - pageInset * 2;

        fillRect(0, 0, pageWidth, pageHeight, cream);
        fillRect(cardX, cardY, cardWidth, cardHeight, white);
        fillRect(cardX, pageHeight - pageInset - 6, cardWidth, 6, purple);

        let topY = pageHeight - 58;
        addText(storeName || "Store", pageWidth / 2, topY, 21, boldFont, purpleText, "center");
        topY -= 17;

        if (branch) {
            addText(`Branch: ${branch}`, pageWidth / 2, topY, 11.5, boldFont, purpleText, "center");
            topY -= 16;
        }

        addText(`Date range: ${dateRange}`, pageWidth / 2, topY, metaFontSize, regularFont, muted, "center");
        topY -= 12;
        drawDivider(topY, border, 0.7);

        topY -= continued ? 24 : 28;
        addText(
            continued ? `${titleText} (continued)` : titleText,
            pageWidth / 2,
            topY,
            continued ? 16 : 18,
            boldFont,
            purpleText,
            "center"
        );

        topY -= 16;
        addText(
            rows.length
                ? `${rows.length.toLocaleString("en-PH")} row(s) exported${options?.currencyNote ? " | Amounts in Philippine pesos" : ""}`
                : "No records available for the selected period",
            pageWidth / 2,
            topY,
            9,
            regularFont,
            muted,
            "center"
        );

        cursorY = topY - 18;
        drawTableHeader();
    }

    function finishPage() {
        if (commands.length > 0) {
            pages.push(commands.join("\n"));
            commands = [];
        }
    }

    function startPage(continued: boolean) {
        if (commands.length > 0) finishPage();
        drawPageTitle(continued);
    }

    function drawTableRow(row: string[], rowIndex: number, isTotal = false) {
        const rowFont = isTotal ? boldFont : regularFont;
        const isStacked = (index: number) => centered && !isTotal && headers[index] === options?.stackedTextColumn;
        const detailFontSize = Math.max(6.5, fontSize - 0.3);
        const cellLines = columns.map((column, index) => {
            const width = column.width - cellPaddingX * 2;
            if (isStacked(index)) {
                const [heading, ...details] = (row[index] ?? "-").split("\n");
                const titleLines = wrapCentered(heading, width, fontSize, boldFont);
                const detailLines = details.filter(value => value.trim()).flatMap(value => wrapCentered(value, width, detailFontSize, regularFont));
                return [...titleLines.map(text => ({ text, heading: true })), ...detailLines.map(text => ({ text, heading: false }))];
            }
            const lines = centered
                ? wrapCentered(row[index] ?? "-", width, fontSize, rowFont)
                : wrapCellText(row[index] ?? "-", column.width, headers.length >= 6 ? 5 : 4);
            return lines.map(text => ({ text, heading: false }));
        });
        const maxLines = Math.max(...cellLines.map((lines) => lines.length));
        const rowHeight = Math.max(24, maxLines * lineHeight + cellPaddingY * 2);

        if (cursorY - rowHeight < marginBottom + 30) {
            startPage(true);
        }

        const rowBottom = cursorY - rowHeight;
        fillRect(marginX, rowBottom, contentWidth, rowHeight, isTotal ? tint : rowIndex % 2 === 0 ? white : altRow);
        strokeRect(marginX, rowBottom, contentWidth, rowHeight, border, 0.45);

        columns.forEach((column, index) => {
            if (index > 0) {
                commands.push(
                    `q ${border.join(" ")} RG 0.3 w ${point(column.x)} ${point(rowBottom)} m ${point(
                        column.x
                    )} ${point(cursorY)} l S Q`
                );
            }

            cellLines[index].forEach(({ text: line, heading }, lineIndex) => {
                if (isStacked(index)) {
                    const baseline = cursorY - (rowHeight - cellLines[index].length * lineHeight) / 2 - fontSize;
                    addText(line, column.x + cellPaddingX, baseline - lineIndex * lineHeight,
                        heading ? fontSize : detailFontSize, heading ? boldFont : regularFont,
                        heading ? purpleText : muted, "left");
                    return;
                }
                const textWidth = line.length * fontSize * 0.52;
                const textX = centered ? column.x + column.width / 2 : column.numeric
                    ? column.x + column.width - cellPaddingX - textWidth
                    : column.x + cellPaddingX;
                const baseline = centered ? cursorY - (rowHeight - cellLines[index].length*lineHeight)/2 - fontSize : cursorY - cellPaddingY - fontSize;
                addText(line, textX, baseline - lineIndex*lineHeight, fontSize, rowFont, isTotal ? purpleText : ink, centered ? "center" : "left");
            });
        });

        cursorY = rowBottom;
    }

    startPage(false);

    if (rows.length === 0) {
        addText(
            "No records found for the selected report period.",
            pageWidth / 2,
            cursorY - 26,
            10,
            regularFont,
            muted,
            "center"
        );
    } else {
        rows.forEach((row, index) => drawTableRow(row, index));
        if (options?.totalRow) drawTableRow(options.totalRow, rows.length, true);
    }

    finishPage();

    const pageStreams = pages.map((stream, index) => {
        const footerText = `Powered by StockNBook | Page ${index + 1} of ${pages.length}`;
        return `${stream}
q ${divider.join(" ")} RG 0.6 w ${point(marginX)} 42 m ${point(
            pageWidth - marginX
        )} 42 l S Q
q ${muted.join(" ")} rg BT /F1 8 Tf 1 0 0 1 ${point(
            pageWidth / 2 - footerText.length * 2.05
        )} 26 Tm (${escapePdf(footerText)}) Tj ET Q`;
    });

    const pageObjectIds = pageStreams.map((_, index) => 5 + index * 2);
    const contentObjectIds = pageStreams.map((_, index) => 6 + index * 2);

    const objects: Record<number, string> = {
        1: "<< /Type /Catalog /Pages 2 0 R >>",
        2: `<< /Type /Pages /Kids [${pageObjectIds
            .map((id) => `${id} 0 R`)
            .join(" ")}] /Count ${pageObjectIds.length} >>`,
        3: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        4: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    };

    pageStreams.forEach((stream, index) => {
        const pageId = pageObjectIds[index];
        const contentId = contentObjectIds[index];

        objects[pageId] =
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
            `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;

        objects[contentId] = `<< /Length ${stream.length} >>
stream
${stream}
endstream`;
    });

    const maxObjectId = Math.max(...Object.keys(objects).map(Number));
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [0];

    for (let id = 1; id <= maxObjectId; id += 1) {
        offsets[id] = pdf.length;
        pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }

    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${maxObjectId + 1}\n`;
    pdf += "0000000000 65535 f \n";

    for (let id = 1; id <= maxObjectId; id += 1) {
        pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size ${maxObjectId + 1} /Root 1 0 R >>\n`;
    pdf += `startxref\n${xrefOffset}\n%%EOF`;

    return pdf;
}

// Audit PDF only: compact legacy booking descriptions while keeping screen text unchanged.
function formatAuditPdfAction(log: AuditLogRow): string {
    let title = (log.action || "-").trim();
    let details = formatAuditActionDetails(log);
    if (log.module.toLowerCase().trim() === "bookings") {
        if (/^prepared (?:sales booking inclusion|consumable product)$/i.test(title)) {
            title = "Prepared consumable product";
            const prepared = /^Prepared\s+(\d+)\s*[×x✕*]\s*(.+?)\.?$/i.exec(details);
            if (prepared) details = `${prepared[2]} ×${prepared[1]}`;
        } else if (/^released (?:complete sales booking inclusions|consumable products)$/i.test(title)) {
            title = "Released consumable products";
            const released = /^Physically handed over\s+(\d+)\s+(?:Sales|Consumables?)\s+product\s+lines?\s*[;,.–—-]\s*(stock deducted(?: from branch inventory)?|(?:inventory|stock) was already reserved)\s*\.?$/i.exec(details);
            if (released) {
                details = `${released[1]} product ${released[1] === "1" ? "line" : "lines"} · ${/^stock deducted/i.test(released[2]) ? "Stock deducted" : "Stock already reserved"}`;
            }
            details = details.replace(/\bSales product(s| lines?)?\b/gi, "consumable product$1");
        }
    }
    return [title, details].filter(Boolean).join("\n")
        .replace(/·/g, "|").replace(/×/g, "x").replace(/→/g, "->");
}


type AuditLogResponse = {
    success?: boolean;
    error?: string;
    data?: {
        logs: AuditLogRow[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
        modules: string[];
        branches: Array<{ id: number; name: string }>;
    };
};

type AuditDatePeriod = "today" | "month" | "year" | "custom";

function getAuditPresetRange(period: Exclude<AuditDatePeriod, "custom">, today: string) {
    return {
        startDate: period === "today" ? today : period === "month" ? getMonthStart(today) : `${today.slice(0, 4)}-01-01`,
        endDate: today,
    };
}

function getAuditDateRangeError(start: string, end: string, today: string): string {
    if (!start || !end) return "Select both dates.";
    if (start > end) return "Start date must be on or before the end date.";
    if (end > today) return "End date cannot be in the future.";
    const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1;
    if (!Number.isFinite(days) || days < 1) return "Select valid dates.";
    if (days > 366) return "Select a date range of up to 366 days.";
    return "";
}

export function AuditLogsWorkspace({
                                       initialRole,
                                       assignedBranch,
                                       storeName,
                                       viewConfig,
                                   }: ReportsWorkspaceProps) {
    const owner = initialRole === "owner";
    const manager = initialRole === "manager";
    const [search, setSearch] = useState("");
    const [period, setPeriod] = useState<AuditDatePeriod>("today");
    const [range, setRange] = useState(() => getAuditPresetRange("today", getToday()));
    const { startDate, endDate } = range;
    const [draftRange, setDraftRange] = useState(range);
    const today = getToday();
    const rangeError = getAuditDateRangeError(draftRange.startDate, draftRange.endDate, today);
    const [moduleName, setModuleName] = useState("");
    const [branchId, setBranchId] = useState("");
    const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([]);
    const [rows, setRows] = useState<AuditLogRow[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [auditRevision, setAuditRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const scrollLoadPending = useRef(false);
    const tableScrollRef = useRef<HTMLDivElement>(null);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState("");

    const buildAuditQuery = useCallback((requestedPage: number) => {
        const query = new URLSearchParams({
            scope: "audit_logs",
            startDate,
            endDate,
            page: String(requestedPage),
        });
        if (search.trim()) query.set("search", search.trim());
        if (moduleName) query.set("module", moduleName);
        // Branch restrictions for managers and staff remain enforced by /api/reports.
        if (owner && branchId) query.set("branch_id", branchId);
        return query;
    }, [owner, search, startDate, endDate, moduleName, branchId]);

    const requestAuditPage = useCallback(async (requestedPage: number, signal?: AbortSignal) => {
        const token = getStoredSessionValue(["stocknbook_session_present"]);
        if (!token) throw new Error("Your session has expired. Please sign in again.");
        const response = await fetch(`/api/reports?${buildAuditQuery(requestedPage)}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal,
        });
        const result = (await response.json()) as AuditLogResponse;
        if (!response.ok || !result.success || !result.data) {
            throw new Error(result.error || "Unable to load audit logs.");
        }
        return result.data;
    }, [buildAuditQuery]);

    useEffect(() => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => {
            const load = async () => {
                setLoading(true);
                setError("");
                try {
                    const data = await requestAuditPage(page, controller.signal);
                    if (controller.signal.aborted) return;
                    // Keep previous rows visible when the user scrolls to load more.
                    setRows((previous) => page === 1
                        ? (Array.isArray(data.logs) ? data.logs : [])
                        : [...previous, ...(Array.isArray(data.logs) ? data.logs : [])]);
                    setTotal(Number(data.total) || 0);
                    setTotalPages(Math.max(1, Number(data.totalPages) || 1));
                    // Prevent an invalid API page from producing "0–NaN" in pagination.
                    const validPage = Number(data.page);
                    if (Number.isSafeInteger(validPage) && validPage > 0 && validPage !== page) {
                        setPage(validPage);
                    }
                    if (owner) setBranches(Array.isArray(data.branches) ? data.branches : []);
                } catch (caught) {
                    if (controller.signal.aborted) return;
                    setRows([]);
                    setTotal(0);
                    setError(caught instanceof Error ? caught.message : "Unable to load audit logs.");
                } finally {
                    if (!controller.signal.aborted) {
                        scrollLoadPending.current = false;
                        setLoading(false);
                    }
                }
            };
            void load();
        }, search.trim() ? 250 : 0);
        return () => { window.clearTimeout(timeout); controller.abort(); };
    }, [owner, page, requestAuditPage, auditRevision]);

    useEffect(() => {
        const refresh = () => {
            scrollLoadPending.current = false;
            if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
            setPage(1); setRows([]); setTotal(0); setTotalPages(1); setLoading(true);
            setAuditRevision(value => value + 1);
        };
        window.addEventListener("stocknbook:download-audit-refresh", refresh);
        return () => window.removeEventListener("stocknbook:download-audit-refresh", refresh);
    }, []);

    const downloadAuditLogs = async () => {
        if (exporting || loading || total === 0) return;
        const exportProof = await confirmSensitiveDownload("audit_logs", "Audit Logs / Employee Actions PDF");
        if (!exportProof) return;
        setExporting(true);
        setError("");
        try {
            // Get a fresh first page, then download every remaining page using
            // the SAME filters. Never export only the currently visible page.
            // This endpoint applies the role/branch restrictions to every request.
            const firstPage = await requestAuditPage(1);
            const allLogs: AuditLogRow[] = [...(firstPage.logs || [])];
            const numberOfPages = Math.max(1, Number(firstPage.totalPages) || 1);
            for (let first = 2; first <= numberOfPages; first += 6) {
                const last = Math.min(first + 5, numberOfPages);
                const batch = await Promise.all(
                    Array.from({ length: last - first + 1 }, (_, index) =>
                        requestAuditPage(first + index)
                    )
                );
                batch.forEach((result) => allLogs.push(...(result.logs || [])));
            }
            if (allLogs.length === 0) {
                setError("No matching audit logs to download.");
                return;
            }

            const scopeLabel = owner
                ? (branchId ? branches.find((branch) => String(branch.id) === branchId)?.name || "Selected Branch" : "All Branches")
                : assignedBranch || "Assigned Branch";
            // Use the independent audit renderer; do not depend on dashboard source.
            const pdf = createAuditTablePdf({
                title: "Audit Logs / Employee Actions",
                storeName: storeName || "StockNBook",
                branch: scopeLabel,
                dateRange: `${startDate} to ${endDate}`,
                // Keep dashboard styling; the audit action cell has a bold title and muted details.
                options: { centerColumns: true, currencyNote: true, stackedTextColumn: "Action / Details" },
                headers: viewConfig.showBranchColumn
                    ? ["Date / Time", "Employee", "Action / Details", "Module", "Reference", "Branch"]
                    : ["Date / Time", "Employee", "Action / Details", "Module", "Reference"],
                rows: allLogs.map((log) => {
                    const cells = [
                        `${log.date || "-"} ${formatAuditClockTime(log.time)}`.trim(),
                        `${log.employeeName || "Unknown"} (${(log.employeeRole || "Staff").replace(/^./, (letter) => letter.toUpperCase())})`,
                        formatAuditPdfAction(log),
                        log.module || "-",
                        log.reference || "-",
                    ];
                    if (viewConfig.showBranchColumn) cells.push(log.branch || "-");
                    return cells;
                }),
            });
            downloadFile(`stocknbook-audit-logs-${startDate}-to-${endDate}.pdf`, "application/pdf", pdf);
            await markSensitiveDownloadStarted(exportProof, `stocknbook-audit-logs-${startDate}-to-${endDate}.pdf`);
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : "Failed to download audit logs.");
        } finally {
            setExporting(false);
        }
    };

    function resetAuditPage() {
        scrollLoadPending.current = false;
        if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
        setPage(1);
        setRows([]);
        setTotal(0);
        setTotalPages(1);
        setLoading(true);
    }

    // Roll active presets forward at Manila midnight, including after a sleeping tab resumes.
    useEffect(() => {
        if (period === "custom") return;
        const updateDay = () => {
            const day = getToday();
            if (day !== endDate) {
                resetAuditPage();
                setRange(getAuditPresetRange(period, day));
            }
        };
        const nextDay = Date.parse(`${endDate}T00:00:00+08:00`) + 86400000;
        const timer = window.setTimeout(updateDay, Math.max(0, nextDay - Date.now()) + 100);
        document.addEventListener("visibilitychange", updateDay);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", updateDay);
        };
    }, [period, endDate]);

    function changePeriod(next: AuditDatePeriod) {
        setPeriod(next);
        if (next === "custom") {
            setDraftRange(range);
            return;
        }
        const nextRange = getAuditPresetRange(next, getToday());
        if (startDate !== nextRange.startDate || endDate !== nextRange.endDate) {
            resetAuditPage();
            setRange(nextRange);
        }
    }

    function applyCustomRange() {
        if (getAuditDateRangeError(draftRange.startDate, draftRange.endDate, getToday())) return;
        if (startDate !== draftRange.startDate || endDate !== draftRange.endDate) {
            resetAuditPage();
            setRange(draftRange);
        }
    }

    // Same filter and card styling as the Owner / Manager dashboards.
    const inputStyle = "h-9 min-w-0 w-full rounded-xl border border-[#E3D8EA] bg-white px-3 text-xs font-semibold text-[#2B174C] outline-none transition focus:border-[#BFA8E2] focus-visible:ring-2 focus-visible:ring-[#F1EBFF]";
    const customRangePending = draftRange.startDate !== startDate || draftRange.endDate !== endDate;

    return (
        <div className="min-h-screen bg-[#FDFAF4] font-sans text-[#1A1220]">
            <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3">
                    <div className="min-w-0">
                        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-[#1A1220] sm:text-[25px]">Audit Logs</h1>
                        <p className="mt-1 text-sm leading-5 text-[#7A6A84]">
                            {owner ? "Manager and staff actions across your branches."
                                : manager ? `Staff actions in ${assignedBranch || "your assigned branch"}.`
                                    : "Your recorded employee actions."}
                        </p>
                    </div>
                </div>
            </header>

            <section className="px-6 py-5 font-sans" aria-busy={loading}>
                <div className="min-w-0 overflow-hidden rounded-2xl border border-[#E7DFEC] bg-white shadow-sm">
                    <div className="flex items-start justify-between gap-2 px-4 py-3.5 sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F1EBFF] text-[#5A35A5]" aria-hidden="true"><FileText size={18} /></span>
                            <div className="min-w-0">
                                <h2 className="text-[15px] font-bold leading-5 text-[#1A1220]">Employee Action History</h2>
                                <p className="mt-0.5 text-[11px] leading-4 text-[#86778F]">Who performed the action, what changed, where it happened, and when.</p>
                            </div>
                        </div>
                        <button type="button" onClick={() => void downloadAuditLogs()}
                                disabled={loading || exporting || total === 0 || (period === "custom" && customRangePending)}
                                aria-label="Download filtered audit logs as PDF"
                                title="Download filtered audit logs as PDF"
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D9CDF0] bg-white text-[#5A35A5] transition hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-40">
                            <Download size={16} className={exporting ? "animate-pulse" : ""} />
                        </button>
                    </div>

                    <div className={`grid gap-2 px-4 pb-3 sm:grid-cols-2 ${owner && viewConfig.showBranchFilter ? "xl:grid-cols-[minmax(180px,1fr)_150px_165px_165px]" : "xl:grid-cols-[minmax(180px,1fr)_150px_180px]"}`}>
                        <label className="relative block min-w-0">
                            <span className="sr-only">Search employee actions</span>
                            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                            <input value={search} onChange={(event) => { if (event.target.value !== search) { resetAuditPage(); setSearch(event.target.value); } }}
                                   placeholder="Search employee, action or reference..."
                                   className={`${inputStyle} pl-9 font-normal placeholder:text-[#9B8AAA]`} />
                        </label>
                        <label className="relative block min-w-0">
                            <span className="sr-only">Filter audit logs by period</span>
                            <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#806A8C]" />
                            <select value={period} onChange={(event) => changePeriod(event.target.value as AuditDatePeriod)} className={`${inputStyle} pl-9`}>
                                <option value="today">Today</option>
                                <option value="month">This Month</option>
                                <option value="year">This Year</option>
                                <option value="custom">Date Range</option>
                            </select>
                        </label>
                        <select aria-label="Filter audit logs by module" value={moduleName}
                                onChange={(event) => { if (event.target.value !== moduleName) { resetAuditPage(); setModuleName(event.target.value); } }} className={inputStyle}>
                            <option value="">All Modules</option>
                            {["Bookings", "Inventory", "Sales / POS", "Packages", "Authentication", "Audit Logs", "Dashboard"].map((name) => (
                                <option key={name} value={name}>{name}</option>
                            ))}
                        </select>
                        {owner && viewConfig.showBranchFilter && (
                            <select aria-label="Filter audit logs by branch" value={branchId}
                                    onChange={(event) => { if (event.target.value !== branchId) { resetAuditPage(); setBranchId(event.target.value); } }} className={inputStyle}>
                                <option value="">All Branches</option>
                                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                            </select>
                        )}
                    </div>

                    {period === "custom" && (
                        <div className="mx-4 mb-3 rounded-xl border border-[#E7DFEC] bg-[#FFFCF7] p-3">
                            <div className="flex flex-wrap items-end gap-2">
                                <label className="min-w-0 flex-1 sm:max-w-[180px]">
                                    <span className="mb-1 block text-[11px] font-semibold text-[#806A8C]">Start date</span>
                                    <input type="date" value={draftRange.startDate} max={draftRange.endDate || today}
                                           onChange={(event) => setDraftRange(previous => ({ ...previous, startDate: event.target.value }))}
                                           className={inputStyle} />
                                </label>
                                <label className="min-w-0 flex-1 sm:max-w-[180px]">
                                    <span className="mb-1 block text-[11px] font-semibold text-[#806A8C]">End date</span>
                                    <input type="date" value={draftRange.endDate} min={draftRange.startDate} max={today}
                                           onChange={(event) => setDraftRange(previous => ({ ...previous, endDate: event.target.value }))}
                                           className={inputStyle} />
                                </label>
                                <button type="button" onClick={applyCustomRange} disabled={Boolean(rangeError) || !customRangePending}
                                        className="inline-flex h-9 items-center rounded-xl bg-[#2B174C] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-50">Apply</button>
                            </div>
                            {rangeError && <p role="alert" className="mt-2 text-[11px] text-red-700">{rangeError}</p>}
                            <p className="mt-2 text-[11px] text-[#86778F]">Showing: {formatDateRange(startDate, endDate)}{customRangePending ? " · Apply to update the results." : ""}</p>
                        </div>
                    )}

                    {error && <div role="alert" className="mx-5 mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
                    <div
                        ref={tableScrollRef}
                        className="max-h-[580px] overflow-x-auto overflow-y-auto border-t border-[#E9E1EE]"
                        onScroll={(event) => {
                            const element = event.currentTarget;
                            const nearBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 120;
                            if (nearBottom && !loading && !scrollLoadPending.current && page < totalPages) {
                                scrollLoadPending.current = true;
                                setPage((current) => current + 1);
                            }
                        }}
                    >
                        <table className={`w-full border-collapse text-left text-[11px] ${viewConfig.showBranchColumn ? "min-w-[880px]" : "min-w-[740px]"}`}>
                            <thead className="sticky top-0 z-10 bg-[#FFFCF7] text-[10px] font-semibold uppercase tracking-normal text-[#806A8C]">
                            <tr className="border-b border-[#E9E1EE]">
                                <th className="px-3 py-2 font-semibold">Date / Time</th>
                                <th className="px-3 py-2 font-semibold">Employee</th>
                                <th className="px-3 py-2 font-semibold">Action</th>
                                <th className="px-3 py-2 font-semibold">Module</th>
                                <th className="px-3 py-2 font-semibold">Reference</th>
                                {viewConfig.showBranchColumn && <th className="px-3 py-2 font-semibold">Branch</th>}
                            </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1ECF4]">
                            {loading && rows.length === 0 ? (
                                <TableRowsSkeleton rows={6} columns={viewConfig.showBranchColumn ? 6 : 5} label="Loading employee actions" />
                            ) : rows.length === 0 ? (
                                <tr><td colSpan={viewConfig.showBranchColumn ? 6 : 5} className="px-4 py-12 text-center text-sm text-[#806A8C]">No employee actions match the selected filters.</td></tr>
                            ) : rows.map((log) => {
                                const description = formatAuditActionDetails(log);
                                return (
                                    <tr key={log.id} className="align-top transition-colors hover:bg-[#FBF8FE]">
                                        <td className="whitespace-nowrap px-3 py-2.5">
                                            <p className="font-semibold text-[#2B174C]">{formatDate(log.date)}</p>
                                            <p className="mt-0.5 text-[10px] leading-4 text-[#86778F]">{formatAuditClockTime(log.time)}</p>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-semibold text-[#1A1220]">{log.employeeName}</p>
                                            <p className="mt-0.5 text-[10px] leading-4 text-[#86778F]">{log.employeeRole}</p>
                                        </td>
                                        <td className="max-w-[410px] px-3 py-2.5">
                                            <p className="font-semibold text-[#1A1220]">{log.action}</p>
                                            {description && <p title={log.details} className="mt-0.5 break-words text-[11px] leading-4 text-[#86778F]">{description}</p>}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <span className={`inline-block rounded-full px-2 py-1 text-[10px] font-semibold ${auditModuleBadgeClass(log.module)}`}>{log.module}</span>
                                        </td>
                                        <td className="max-w-[155px] break-all px-3 py-2.5 font-medium text-[#4F3A5A]">{log.reference || "—"}</td>
                                        {viewConfig.showBranchColumn && <td className="px-3 py-2.5 text-[#4F3A5A]">{log.branch}</td>}
                                    </tr>
                                );
                            })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>
        </div>
    );
}