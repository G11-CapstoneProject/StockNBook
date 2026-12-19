"use client";

import RoleSidebar from "@/components/sidebar/RoleSidebar";
import RequirePermission from "@/components/permissions/RequirePermission";
import { DetailCardsSkeleton, KpiCardSkeleton, SkeletonBlock } from "@/components/loading/ModuleSkeletons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    Building2,
    CheckCircle2,
    AlertCircle,
    MapPin,
    Pencil,
    Phone,
    Plus,
    Search,
    Trash2,
    UserRoundCheck,
    UsersRound,
    X,
    XCircle,
    LockKeyhole, ArrowUpRight,
} from "lucide-react";


function normalizeBranchContact(value: string): string {
    if (typeof value !== "string") return "";
    const raw = value.trim();
    // Check the whole input before removing separators. Never discard letters.
    if (!/^\+?\d+(?:[ -]\d+)*$/.test(raw) &&
        !/^(?:\+?63 ?\([2-8]\d?\)|\(0[2-8]\d?\))[ -]?\d+(?:[ -]\d+)*$/.test(raw)) return "";
    const digits = raw.replace(/[ ()-]/g, "");
    if (!raw.includes("(") && /^(?:0|\+?63)?9\d{9}$/.test(digits)) {
        return "0" + digits.slice(-10);
    }
    // Local landlines, or landlines with a domestic or international area code.
    if (/^[1-9]\d{6,7}$/.test(digits) && !raw.includes("(")) return raw;
    if (/^(?:0|\+?63)[2-8]\d{8}$/.test(digits)) return raw;
    return "";
}

function formatBranchContact(value: string): string {
    const partial = value.replace(/ /g, "");
    if (/^09\d{0,8}$/.test(partial)) {
        return [partial.slice(0, 4), partial.slice(4, 7), partial.slice(7)].filter(Boolean).join(" ");
    }
    const phone = normalizeBranchContact(value);
    if (!/^09\d{9}$/.test(phone)) return value;
    return [phone.slice(0, 4), phone.slice(4, 7), phone.slice(7)].join(" ");
}

function branchInputErrors(name: string, contact: string, address: string) {
    function textError(value: string, field: string) {
        if (!value.trim()) return "Enter the branch " + field + ".";
        if (!/\p{L}/u.test(value)) return "Include at least one letter.";
        if (/[\p{Cc}<>]/u.test(value)) return "Remove angle brackets and control characters.";
        return "";
    }

    return {
        name: textError(name, "name"),
        contact: !contact.trim() ? "Enter the branch contact number."
            : !normalizeBranchContact(contact) ? "Use a mobile number like 0912 345 6789 or a landline like (02) 8123 4567." : "",
        address: textError(address, "address"),
    };
}

type Permissions = {
    dashboard: boolean;
    bookings: boolean;
    packages: boolean;
    packages_manage: boolean;
    inventory: boolean;
    pos: boolean;
    reports: boolean;
    staff_management: boolean;
};

type Branch = {
    id: number;
    branch_name: string;
    contact_number?: string;
    address?: string;
    manager_name?: string;
    manager_email?: string;
    manager_status?: string;

    // Actual branch operating status returned by the API.
    branch_status?: string;
    status?: string;
    inactive_reason?: string;
    branch_inactive_reason?: string;

    permissions?: Partial<Permissions>;
    staff_count: number;
    revenue: number;
    bookings: number;

    // Supported API field names for branch-level sales totals.
    total_pos_sales?: number | string;
    pos_sales?: number | string;
    pos_revenue?: number | string;
    totalPosSales?: number | string;

    total_booking_sales?: number | string;
    booking_sales?: number | string;
    booking_revenue?: number | string;
    totalBookingSales?: number | string;
};

type BranchStatus = "active" | "inactive";

type BranchOrder = {
    branchId: number | null;
    branchName: string;
    total: number;
    status: string;
    orderType: string;
};

type BranchBooking = {
    branchId: number | null;
    branchName: string;
    status: string;
    bookingType: string;
    customOrder: string;
    agreedPrice: number | string | null;
    packagePrice: number | string | null;
    total: number;
};

type ApiRecord = Record<string, unknown>;

type SubscriptionResponse = {
    subscription?: {
        plan?: {
            name?: string | null;
        };
    };
};

const inactiveReasonOptions = [
    "Temporarily closed",
    "Under renovation",
    "Maintenance issue",
    "Staffing shortage",
    "Seasonal closure",
    "Relocating",
    "Safety or compliance review",
    "Other",
] as const;

const predefinedInactiveReasons = inactiveReasonOptions.filter(
    (reason) => reason !== "Other"
);

function getBranchStatus(branch: Branch): BranchStatus {
    const branchStatus = String(
        branch.branch_status || branch.status || ""
    )
        .trim()
        .toLowerCase();

    if (branchStatus === "inactive") return "inactive";
    if (branchStatus === "active") return "active";

    // Existing branches without a saved status remain active by default.
    return "active";
}

function getBranchInactiveReason(branch: Branch) {
    return String(
        branch.branch_inactive_reason ||
        branch.inactive_reason ||
        ""
    ).trim();
}

function resolveInactiveReason(
    selectedReason: string,
    otherReason: string
) {
    if (selectedReason === "Other") {
        return otherReason.trim();
    }

    return selectedReason.trim();
}

function splitInactiveReason(reason: string) {
    const normalizedReason = reason.trim();

    if (!normalizedReason) {
        return {
            selectedReason: "",
            otherReason: "",
        };
    }

    if (
        predefinedInactiveReasons.some(
            (option) => option === normalizedReason
        )
    ) {
        return {
            selectedReason: normalizedReason,
            otherReason: "",
        };
    }

    return {
        selectedReason: "Other",
        otherReason: normalizedReason,
    };
}

function toRecord(value: unknown): ApiRecord {
    return value && typeof value === "object" && !Array.isArray(value)
        ? (value as ApiRecord)
        : {};
}

function firstDefined(record: ApiRecord, keys: string[]) {
    for (const key of keys) {
        const value = record[key];

        if (value !== null && value !== undefined) {
            return value;
        }
    }

    return undefined;
}

function readText(record: ApiRecord, keys: string[], fallback = "") {
    const value = firstDefined(record, keys);

    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);

    return fallback;
}

function readNumber(record: ApiRecord, keys: string[], fallback = 0) {
    const value = firstDefined(record, keys);
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : fallback;
}

function readNullableNumber(record: ApiRecord, keys: string[]) {
    const value = firstDefined(record, keys);

    if (value === null || value === undefined || value === "") {
        return null;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
}

function normalizeBranchOrder(value: unknown): BranchOrder {
    const raw = toRecord(value);

    return {
        branchId: readNullableNumber(raw, ["branchId", "branch_id"]),
        branchName: readText(raw, ["branchName", "branch_name"]),
        total: readNumber(raw, [
            "total",
            "total_amount",
            "grand_total",
            "amount",
        ]),
        status: readText(raw, ["status", "order_status"]),
        orderType: readText(raw, [
            "orderType",
            "order_type",
            "type",
            "source",
        ]),
    };
}

function normalizeBranchBooking(value: unknown): BranchBooking {
    const raw = toRecord(value);

    return {
        branchId: readNullableNumber(raw, ["branchId", "branch_id"]),
        branchName: readText(raw, ["branchName", "branch_name"]),
        status: readText(raw, ["status"]),
        bookingType: readText(raw, ["bookingType", "booking_type"]),
        customOrder: readText(raw, ["customOrder", "custom_order"]),
        agreedPrice:
            (firstDefined(raw, ["agreed_price", "agreedPrice"]) as
                | number
                | string
                | null
                | undefined) ?? null,
        packagePrice:
            (firstDefined(raw, ["package_price", "packagePrice"]) as
                | number
                | string
                | null
                | undefined) ?? null,
        total: readNumber(raw, [
            "total",
            "total_amount",
            "booking_total",
            "amount",
            "grand_total",
        ]),
    };
}

function normalizedComparableName(value: string) {
    return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function belongsToBranch(
    record: { branchId: number | null; branchName: string },
    branch: Branch
) {
    if (record.branchId !== null) {
        return Number(record.branchId) === Number(branch.id);
    }

    if (!record.branchName) return false;

    return (
        normalizedComparableName(record.branchName) ===
        normalizedComparableName(branch.branch_name)
    );
}

function normalizeDashboardBookingStatus(value: string) {
    const status = value.trim().toLowerCase();

    if (status === "confirmed") return "confirmed";
    if (status === "completed") return "completed";
    if (status === "cancelled" || status === "canceled") {
        return "cancelled";
    }

    return status;
}

function getBranchBookingTotal(booking: BranchBooking) {
    const bookingType = booking.bookingType.trim().toLowerCase();
    const customOrder = booking.customOrder.trim();

    const isCustomBooking =
        bookingType.includes("custom") || Boolean(customOrder);

    const rawValue = isCustomBooking
        ? booking.agreedPrice
        : booking.packagePrice ??
        booking.agreedPrice ??
        booking.total;

    const amount = Number(rawValue || 0);

    return Number.isFinite(amount) ? amount : 0;
}

function calculateBranchPosSales(
    branch: Branch,
    orders: BranchOrder[]
) {
    const scheduledTypes = [
        "scheduled",
        "schedule",
        "scheduled-order",
        "future",
        "future-order",
        "advance-order",
        "pre-order",
        "preorder",
    ];

    const excludedStatuses = [
        "pending",
        "pending payment",
        "unpaid",
        "cancelled",
        "canceled",
        "refunded",
        "void",
        "draft",
        "failed",
    ];

    return orders
        .filter((order) => belongsToBranch(order, branch))
        .filter((order) => {
            const type = order.orderType
                .trim()
                .toLowerCase()
                .replace(/_/g, "-");

            const status = order.status.trim().toLowerCase();

            return (
                !scheduledTypes.includes(type) &&
                !excludedStatuses.includes(status)
            );
        })
        .reduce((total, order) => total + Number(order.total || 0), 0);
}

function calculateBranchBookingSales(
    branch: Branch,
    bookings: BranchBooking[]
) {
    return bookings
        .filter((booking) => belongsToBranch(booking, branch))
        .filter((booking) => {
            const status = normalizeDashboardBookingStatus(
                booking.status
            );

            return status === "confirmed" || status === "completed";
        })
        .reduce(
            (total, booking) =>
                total + getBranchBookingTotal(booking),
            0
        );
}

type SubscriptionPlan = "starter" | "growth" | "scale";

function normalizeSubscriptionPlan(value: unknown): SubscriptionPlan {
    const plan = String(value || "").trim().toLowerCase();

    if (plan.includes("scale")) return "scale";
    if (plan.includes("growth")) return "growth";
    return "starter";
}

function getStoredSubscriptionPlan(): SubscriptionPlan {
    if (typeof window === "undefined") return "starter";

    const keys = [
        "subscription_plan",
        "current_plan",
        "plan",
        "plan_name",
        "planName",
        "store_plan",
    ];

    for (const storage of [sessionStorage, localStorage]) {
        for (const key of keys) {
            const value = storage.getItem(key);
            if (value) return normalizeSubscriptionPlan(value);
        }

        for (const key of ["subscription", "current_subscription", "active_subscription", "subscriptionData"]) {
            const raw = storage.getItem(key);
            if (!raw) continue;
            try {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                const plan = parsed.plan ?? parsed.plan_name ?? parsed.planName ?? parsed.name;
                if (plan) return normalizeSubscriptionPlan(plan);
            } catch {
                // Ignore non-JSON storage values.
            }
        }
    }

    return "starter";
}

function getBranchLimit(plan: SubscriptionPlan) {
    if (plan === "scale") return Number.POSITIVE_INFINITY;
    if (plan === "growth") return 3;
    return 1;
}

export default function BranchesPage() {
    const router = useRouter();
    const { toast, setToast, notify, confirmation, confirmAction, resolveConfirmation } = useModuleFeedback();

    const [branches, setBranches] = useState<Branch[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");

    const [showAddModal, setShowAddModal] = useState(false);
    const [addBranchName, setAddBranchName] = useState("");
    const [addContactNumber, setAddContactNumber] = useState("");
    const [addAddress, setAddAddress] = useState("");
    const [addBranchStatus, setAddBranchStatus] = useState<
        "active" | "inactive"
    >("active");
    const [addInactiveReason, setAddInactiveReason] = useState("");
    const [addOtherInactiveReason, setAddOtherInactiveReason] =
        useState("");
    const [adding, setAdding] = useState(false);
    const [showPlanLimitDialog, setShowPlanLimitDialog] = useState(false);
    const [subscriptionPlan, setSubscriptionPlan] = useState<SubscriptionPlan>("starter");

    const [showEditModal, setShowEditModal] = useState(false);
    const [editingBranch, setEditingBranch] = useState<Branch | null>();
    const [editBranchName, setEditBranchName] = useState("");
    const [editContactNumber, setEditContactNumber] = useState("");
    const [editAddress, setEditAddress] = useState("");
    const [editBranchStatus, setEditBranchStatus] = useState<
        BranchStatus
    >("active");
    const [editInactiveReason, setEditInactiveReason] = useState("");
    const [editOtherInactiveReason, setEditOtherInactiveReason] =
        useState("");
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const deletionInFlight = useRef(false);

    const loadSubscriptionPlan = useCallback(async () => {
        const token =
            sessionStorage.getItem("stocknbook_session_present") ||
            localStorage.getItem("stocknbook_session_present");

        if (!token) {
            setSubscriptionPlan(getStoredSubscriptionPlan());
            return;
        }

        try {
            const response = await fetch("/api/subscription-client", {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
                cache: "no-store",
            });

            const rawText = await response.text();

            let data: SubscriptionResponse = {};
            try {
                data = rawText ? (JSON.parse(rawText) as SubscriptionResponse) : {};
            } catch {
                data = {};
            }

            if (!response.ok) {
                setSubscriptionPlan(getStoredSubscriptionPlan());
                return;
            }

            const planName = data.subscription?.plan?.name;
            if (planName) {
                const normalized = normalizeSubscriptionPlan(planName);
                setSubscriptionPlan(normalized);
                sessionStorage.setItem("subscription_plan", normalized);
                localStorage.setItem("subscription_plan", normalized);
                return;
            }

            setSubscriptionPlan(getStoredSubscriptionPlan());
        } catch {
            setSubscriptionPlan(getStoredSubscriptionPlan());
        }
    }, []);

    const loadBranches = useCallback(async () => {
        const token =
            sessionStorage.getItem("stocknbook_session_present") ||
            localStorage.getItem("stocknbook_session_present");

        if (!token) {
            router.push("/");
            return;
        }

        const storeId =
            sessionStorage.getItem("store_id") ||
            localStorage.getItem("store_id");

        setLoading(true);
        setError("");

        try {
            const branchesResponse = await fetch("/api/branches", {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
            });

            const branchesData = await branchesResponse.json();

            if (!branchesResponse.ok) {
                setBranches([]);
                setError(
                    branchesData.error ||
                    "Unable to load branches."
                );
                return;
            }

            const branchRows: Branch[] = Array.isArray(
                branchesData.branches
            )
                ? branchesData.branches
                : [];

            const [ordersResult, bookingsResult] =
                await Promise.allSettled([
                    fetch("/api/pos", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                            action: "get_orders",
                        }),
                        cache: "no-store",
                    }),
                    fetch("/api/bookings", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                            action: "get_booking_page_bookings",
                            role: "owner",
                            store_id: storeId
                                ? Number(storeId)
                                : undefined,
                        }),
                        cache: "no-store",
                    }),
                ]);

            let orders: BranchOrder[] = [];
            let bookings: BranchBooking[] = [];

            if (ordersResult.status === "fulfilled") {
                const ordersResponse = ordersResult.value;
                const ordersData = await ordersResponse
                    .json()
                    .catch(() => ({}));

                if (
                    ordersResponse.ok &&
                    Array.isArray(ordersData.orders)
                ) {
                    orders = ordersData.orders.map(
                        normalizeBranchOrder
                    );
                } else {
                    console.warn(
                        "Branch directory POS sales request failed:",
                        ordersData
                    );
                }
            } else {
                console.warn(
                    "Branch directory POS sales request failed:",
                    ordersResult.reason
                );
            }

            if (bookingsResult.status === "fulfilled") {
                const bookingsResponse = bookingsResult.value;
                const bookingsData = await bookingsResponse
                    .json()
                    .catch(() => ({}));

                if (
                    bookingsResponse.ok &&
                    Array.isArray(bookingsData.bookings)
                ) {
                    bookings = bookingsData.bookings.map(
                        normalizeBranchBooking
                    );
                } else {
                    console.warn(
                        "Branch directory booking sales request failed:",
                        bookingsData
                    );
                }
            } else {
                console.warn(
                    "Branch directory booking sales request failed:",
                    bookingsResult.reason
                );
            }

            const branchesWithSales = branchRows.map((branch) => ({
                ...branch,
                total_pos_sales: calculateBranchPosSales(
                    branch,
                    orders
                ),
                total_booking_sales:
                    calculateBranchBookingSales(
                        branch,
                        bookings
                    ),
            }));

            setBranches(branchesWithSales);
        } catch {
            setBranches([]);
            setError(
                "Unable to load branches. Please try again."
            );
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        setSubscriptionPlan(getStoredSubscriptionPlan());
        void loadSubscriptionPlan();
    }, [loadSubscriptionPlan]);

    useEffect(() => {
        void loadBranches();
    }, [loadBranches]);

    const filteredBranches = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return branches;

        return branches.filter((branch) => {
            const searchableValue = [
                branch.branch_name,
                branch.manager_name,
                branch.manager_email,
                branch.contact_number,
                branch.address,
                getBranchInactiveReason(branch),
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return searchableValue.includes(query);
        });
    }, [branches, search]);

    const summary = useMemo(() => {
        const activeBranches = branches.filter(
            (branch) => getBranchStatus(branch) === "active"
        ).length;

        const inactiveBranches = branches.filter(
            (branch) => getBranchStatus(branch) === "inactive"
        ).length;

        const totalStaff = branches.reduce(
            (total, branch) => total + Number(branch.staff_count || 0),
            0
        );

        return {
            totalBranches: branches.length,
            activeBranches,
            inactiveBranches,
            totalStaff,
        };
    }, [branches]);

    const [showAddErrors, setShowAddErrors] = useState(false);
    const [showEditErrors, setShowEditErrors] = useState(false);
    const [conflict, setConflict] = useState<{ field: string; value: string; message: string } | null>(null);
    const addErrors = branchInputErrors(addBranchName, addContactNumber, addAddress);
    const editErrors = branchInputErrors(editBranchName, editContactNumber, editAddress);

    const resetAddForm = () => {
        setShowAddErrors(false);
        setConflict(null);
        setAddBranchName("");
        setAddContactNumber("");
        setAddAddress("");
        setAddBranchStatus("active");
        setAddInactiveReason("");
        setAddOtherInactiveReason("");
    };

    const openAddModal = () => {
        const limit = getBranchLimit(subscriptionPlan);

        if (Number.isFinite(limit) && branches.length >= limit) {
            setShowPlanLimitDialog(true);
            return;
        }

        resetAddForm();
        setShowAddModal(true);
    };

    const closeAddModal = () => {
        if (adding) return;

        setShowAddModal(false);
        resetAddForm();
    };

    const handleCreateBranch = async () => {
        if (adding || saving || deleting) return;
        const branchLimit = getBranchLimit(subscriptionPlan);

        if (Number.isFinite(branchLimit) && branches.length >= branchLimit) {
            setShowAddModal(false);
            setShowPlanLimitDialog(true);
            return;
        }

        setShowAddErrors(true);
        if (Object.values(addErrors).some(Boolean)) return;

        const finalInactiveReason =
            addBranchStatus === "inactive"
                ? resolveInactiveReason(
                    addInactiveReason,
                    addOtherInactiveReason
                )
                : "";

        if (
            addBranchStatus === "inactive" &&
            !finalInactiveReason
        ) {
            return;
        }

        const token =
            sessionStorage.getItem("stocknbook_session_present") ||
            localStorage.getItem("stocknbook_session_present");

        if (!token) {
            router.push("/");
            return;
        }

        const confirmed = await confirmAction({
            title: "Create branch?",
            message: `Create "${addBranchName.trim()}" as an ${addBranchStatus} branch?`,
            confirmLabel: "Create Branch",
        });
        if (!confirmed) return;

        setAdding(true);

        try {
            const response = await fetch("/api/branches", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    branches: [
                        {
                            branch_name: addBranchName.trim(),
                            contact_number: normalizeBranchContact(addContactNumber),
                            address: addAddress.trim(),
                            status: addBranchStatus,
                            branch_status: addBranchStatus,
                            inactive_reason: finalInactiveReason,
                            branch_inactive_reason:
                            finalInactiveReason,
                        },
                    ],
                }),
            });

            const data = await response.json();

            if (!response.ok) {
                if (data.code === "BRANCH_NAME_EXISTS" || data.code === "BRANCH_PHONE_EXISTS") {
                    const isName = data.code === "BRANCH_NAME_EXISTS";
                    setConflict({ field: isName ? "add-name" : "add-contact",
                        value: isName ? addBranchName : addContactNumber, message: data.error });
                    return;
                }
                notify("error", "Unable to create branch", data.error || data.message || "Please try again.");
                return;
            }

            setShowAddModal(false);
            resetAddForm();
            await loadBranches();
            notify("success", "Branch created successfully", `${addBranchName.trim()} was added to your branch directory. Assign a manager in Branch Managers when ready.`);
        } catch {
            notify("error", "Unable to create branch", "Something went wrong. Please try again.");
        } finally {
            setAdding(false);
        }
    };

    const openEditModal = (branch: Branch) => {
        setShowEditErrors(false);
        setConflict(null);
        setEditingBranch(branch);
        setEditBranchName(branch.branch_name || "");
        setEditContactNumber(formatBranchContact(branch.contact_number || ""));
        setEditAddress(branch.address || "");
        setEditBranchStatus(getBranchStatus(branch));

        const savedInactiveReason =
            getBranchInactiveReason(branch);
        const splitReason =
            splitInactiveReason(savedInactiveReason);

        setEditInactiveReason(splitReason.selectedReason);
        setEditOtherInactiveReason(splitReason.otherReason);
        setShowEditModal(true);
    };

    const closeEditModal = () => {
        if (saving) return;

        setShowEditModal(false);
        setEditingBranch(null);
    };

    const handleUpdateBranch = async () => {
        if (!editingBranch || adding || saving || deleting) return;

        setShowEditErrors(true);
        if (Object.values(editErrors).some(Boolean)) return;

        const finalInactiveReason =
            editBranchStatus === "inactive"
                ? resolveInactiveReason(
                    editInactiveReason,
                    editOtherInactiveReason
                )
                : "";

        if (
            editBranchStatus === "inactive" &&
            !finalInactiveReason
        ) {
            return;
        }

        const token =
            sessionStorage.getItem("stocknbook_session_present") ||
            localStorage.getItem("stocknbook_session_present");

        if (!token) {
            router.push("/");
            return;
        }

        const confirmed = await confirmAction({
            title: "Save branch changes?",
            message: `Save the updated details for "${editBranchName.trim()}"?${getBranchStatus(editingBranch) !== editBranchStatus ? ` Its operating status will change to ${editBranchStatus}.` : ""}`,
            confirmLabel: "Save Changes",
            danger: getBranchStatus(editingBranch) !== editBranchStatus && editBranchStatus === "inactive",
        });
        if (!confirmed) return;

        setSaving(true);

        try {
            const res = await fetch("/api/branches", {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    branch_id: editingBranch.id,
                    branch_name: editBranchName.trim(),
                    contact_number: normalizeBranchContact(editContactNumber),
                    address: editAddress.trim(),
                    status: editBranchStatus,
                    branch_status: editBranchStatus,
                    inactive_reason: finalInactiveReason,
                    branch_inactive_reason:
                    finalInactiveReason,
                }),
            });

            const data = await res.json();

            if (!res.ok) {
                if (data.code === "BRANCH_NAME_EXISTS" || data.code === "BRANCH_PHONE_EXISTS") {
                    const isName = data.code === "BRANCH_NAME_EXISTS";
                    setConflict({ field: isName ? "edit-name" : "edit-contact",
                        value: isName ? editBranchName : editContactNumber, message: data.error });
                    return;
                }
                notify("error", "Unable to update branch", data.error || "Please try again.");
                return;
            }

            setShowEditModal(false);
            setEditingBranch(null);
            await loadBranches();
            notify("success", "Branch updated successfully", `Changes to ${editBranchName.trim()} have been saved.`);
        } catch {
            notify("error", "Unable to update branch", "Something went wrong. Please try again.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteBranch = async (branch: Branch) => {
        if (deletionInFlight.current || adding || saving) return;
        const confirmed = await confirmAction({
            title: "Delete branch?",
            message: `Delete "${branch.branch_name}"? This will also remove its assigned manager and staff accounts. This action cannot be undone.`,
            confirmLabel: "Delete Branch",
            danger: true,
        });

        if (!confirmed) return;

        const token =
            sessionStorage.getItem("stocknbook_session_present") ||
            localStorage.getItem("stocknbook_session_present");

        if (!token) {
            router.push("/");
            return;
        }

        if (deletionInFlight.current) return;
        deletionInFlight.current = true;
        setDeleting(true);
        try {
            const res = await fetch("/api/branches", {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ branch_id: branch.id }),
            });

            const data = await res.json();

            if (!res.ok) {
                notify("error", "Unable to delete branch", data.error || "Please try again.");
                return;
            }

            await loadBranches();
            notify("success", "Branch deleted successfully", `${branch.branch_name} was removed from your branch directory.`);
        } catch {
            notify("error", "Unable to delete branch", "Something went wrong. Please try again.");
        } finally {
            deletionInFlight.current = false;
            setDeleting(false);
        }
    };

    return (
        <RequirePermission ownerOnly>
            <div
                className="flex min-h-screen font-sans text-[#1A1220]"
                style={{ backgroundColor: "#FDFAF4" }}
            >
                <RoleSidebar />

                <main className="min-w-0 flex-1 overflow-y-auto">
                    <header className="sticky top-0 z-20 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                        <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3">
                            <div className="min-w-0">
                                <h1 className="text-[22px] font-bold leading-tight tracking-[-0.025em] text-[#1A1220] sm:text-[25px]">
                                    Branches
                                </h1>
                                <p className="mt-1 text-sm leading-5 text-[#7A6A84]">Manage your business branches and store locations.</p>
                            </div>
                        </div>
                    </header>

                    <section className="space-y-4 px-6 py-5">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <SummaryCard
                                loading={loading && branches.length === 0}
                                title="Total Branches"
                                value={summary.totalBranches}
                                description="All registered business locations"
                                icon={<Building2 className="h-5 w-5" />}
                                iconClassName="bg-[#F0E8FA] text-[#5B35A5]"
                            />
                            <SummaryCard
                                loading={loading && branches.length === 0}
                                title="Active Branches"
                                value={summary.activeBranches}
                                description="Branches currently operating"
                                icon={<CheckCircle2 className="h-5 w-5" />}
                                iconClassName="bg-[#EAF7EF] text-[#21844A]"
                            />
                            <SummaryCard
                                loading={loading && branches.length === 0}
                                title="Inactive Branches"
                                value={summary.inactiveBranches}
                                description="Branches currently inactive"
                                icon={<XCircle className="h-5 w-5" />}
                                iconClassName="bg-[#FFF0F0] text-[#C32F2F]"
                            />
                            <SummaryCard
                                loading={loading && branches.length === 0}
                                title="Total Staff"
                                value={summary.totalStaff}
                                description="Staff assigned across branches"
                                icon={<UserRoundCheck className="h-5 w-5" />}
                                iconClassName="bg-[#EEF4FF] text-[#3367D6]"
                            />
                        </div>

                        {error && (
                            <div className="rounded-xl border border-[#F3C4C4] bg-[#FFF2F2] px-3 py-2.5 text-sm font-medium text-[#9B1C1C]">
                                {error}
                            </div>
                        )}

                        <section className="overflow-hidden rounded-[20px] border border-[#E8E0EF] bg-white shadow-[0_2px_6px_rgba(45,27,78,0.10)]">
                            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
                                <div className="min-w-0">
                                    <h2 className="text-[16px] font-bold leading-[22px] text-[#1A1220]">
                                        Branch Directory
                                    </h2>
                                    <p className="mt-1 text-[13px] leading-5 text-[#806A8C]">
                                        View branch contact information, staff, and assigned managers.
                                    </p>
                                </div>

                                {loading && branches.length === 0 ? (
                                    <SkeletonBlock className="h-3.5 w-20" />
                                ) : (
                                    <span className="text-[13px] font-medium text-[#806A8C]">
                                        {filteredBranches.length} {filteredBranches.length === 1 ? "branch" : "branches"}
                                    </span>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3 px-5 pb-4">
                                <div className="relative min-w-0 flex-1 basis-full sm:basis-[260px]">
                                    <Search
                                        size={16}
                                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9B8AAA]"
                                    />
                                    <input
                                        value={search}
                                        onChange={(event) => setSearch(event.target.value)}
                                        placeholder="Search branch, manager, address, or contact..."
                                        className="h-[46px] w-full rounded-xl border border-[#E6DDF0] bg-white px-4 pl-10 text-sm text-[#1A1220] outline-none shadow-sm placeholder:text-[#9B8AAA] transition focus:border-[#2B174C] focus:ring-4 focus:ring-[#2B174C]/10"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            onClick={() => setSearch("")}
                                            aria-label="Clear branch search"
                                            className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#806A8C] transition hover:bg-[#F1E9FF] hover:text-[#2B174C]"
                                        >
                                            <X size={14} />
                                        </button>
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={openAddModal}
                                    className="inline-flex h-[46px] shrink-0 items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
                                >
                                    <Plus size={16} />
                                    Add Branch
                                </button>
                            </div>

                            <div className="border-t border-[#EEE7F2] p-4">
                                {loading && branches.length === 0 ? (
                                    <DetailCardsSkeleton count={4} label="Loading branches" />
                                ) : branches.length === 0 ? (
                                    <EmptyBranches
                                        title="No branches added yet."
                                        detail="Add your first branch to start assigning managers and staff."
                                        actionLabel="Add branch"
                                        onAction={openAddModal}
                                    />
                                ) : filteredBranches.length === 0 ? (
                                    <EmptyBranches
                                        title="No matching branches found."
                                        detail="Try another branch name, manager, address, or contact number."
                                        actionLabel="Clear search"
                                        onAction={() => setSearch("")}
                                    />
                                ) : (
                                    <div className="grid items-start gap-4 xl:grid-cols-2">
                                        {filteredBranches.map((branch) => (
                                            <BranchCard
                                                key={branch.id}
                                                branch={branch}
                                                onEdit={() => openEditModal(branch)}
                                                onDelete={() => void handleDeleteBranch(branch)}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        </section>
                    </section>
                </main>

                {showAddModal && (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm"
                        onMouseDown={closeAddModal}
                    >
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="add-branch-dialog-title"
                            className="max-h-[78vh] w-full max-w-[1120px] overflow-y-auto rounded-[22px] border border-[#E6DDF0] bg-white shadow-2xl"
                            onMouseDown={(event) => event.stopPropagation()}
                        >
                            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#E6DDF0] bg-white px-6 py-5">
                                <div>
                                    <h2
                                        id="add-branch-dialog-title"
                                        className="text-[22px] font-bold tracking-[-0.02em] text-[#1A1220]"
                                    >
                                        Add Branch
                                    </h2>
                                    <p className="mt-1 text-sm leading-6 text-[#7A6A84]">
                                        Add a new business location to your store.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={closeAddModal}
                                    disabled={adding}
                                    aria-label="Close add branch form"
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6DDF0] text-[#806A8C] transition hover:bg-[#F7F1FF] hover:text-[#2B174C] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <X size={17} />
                                </button>
                            </div>

                            <div className="space-y-5 px-6 py-5">
                                <div className="rounded-2xl border border-[#E8DFF0] bg-[#FFFDF8] p-5">
                                    <div className="mb-4 flex items-center gap-3">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0E8FA] text-[#5B35A5]">
                                        <Building2 className="h-5 w-5" />
                                    </span>

                                        <div>
                                            <h3 className="font-bold text-[#1A1220]">
                                                Branch information
                                            </h3>
                                            <p className="mt-0.5 text-xs text-[#7A6A84]">
                                                Enter the required location details.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <TextInput
                                            label="Branch name"
                                            id="add-name"
                                            error={addErrors.name}
                                            submitted={showAddErrors}
                                            serverError={conflict?.field === "add-name" && conflict.value === addBranchName ? conflict.message : ""}
                                            value={addBranchName}
                                            onChange={setAddBranchName}
                                            placeholder="Main Branch"
                                        />

                                        <TextInput
                                            label="Branch contact number"
                                            id="add-contact"
                                            error={addErrors.contact}
                                            submitted={showAddErrors}
                                            serverError={conflict?.field === "add-contact" && conflict.value === addContactNumber ? conflict.message : ""}
                                            value={addContactNumber}
                                            onChange={(value) => setAddContactNumber(formatBranchContact(value))}
                                            placeholder="0912 345 6789"
                                        />
                                    </div>

                                    <TextInput
                                        label="Address"
                                        id="add-address"
                                        error={addErrors.address}
                                        submitted={showAddErrors}
                                        value={addAddress}
                                        onChange={setAddAddress}
                                        placeholder="Complete branch address"
                                    />

                                    <div className="mt-1">
                                        <p className="mb-2 block text-sm font-medium text-[#1A1220]">
                                            Branch status
                                        </p>

                                        <div
                                            className="grid gap-3 sm:grid-cols-2"
                                            role="radiogroup"
                                            aria-label="Branch status"
                                        >
                                            <button
                                                type="button"
                                                role="radio"
                                                aria-checked={
                                                    addBranchStatus === "active"
                                                }
                                                onClick={() => {
                                                    setAddBranchStatus("active");
                                                    setAddInactiveReason("");
                                                    setAddOtherInactiveReason("");
                                                }}
                                                className={[
                                                    "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                                                    addBranchStatus === "active"
                                                        ? "border-[#55B978] bg-[#EDFBF1] ring-2 ring-[#55B978]/10"
                                                        : "border-[#E6DDF0] bg-white hover:border-[#9ED9B3] hover:bg-[#F7FCF8]",
                                                ].join(" ")}
                                            >
                                            <span
                                                className={[
                                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                                    addBranchStatus === "active"
                                                        ? "bg-[#DDF6E6] text-[#168344]"
                                                        : "bg-[#F1F4F2] text-[#6F7D74]",
                                                ].join(" ")}
                                            >
                                                <CheckCircle2 className="h-5 w-5" />
                                            </span>

                                                <span>
                                                <span className="block text-sm font-semibold text-[#1A1220]">
                                                    Active
                                                </span>
                                                <span className="mt-0.5 block text-xs leading-5 text-[#7A6A84]">
                                                    The branch is currently operating.
                                                </span>
                                            </span>
                                            </button>

                                            <button
                                                type="button"
                                                role="radio"
                                                aria-checked={
                                                    addBranchStatus === "inactive"
                                                }
                                                onClick={() =>
                                                    setAddBranchStatus("inactive")
                                                }
                                                className={[
                                                    "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                                                    addBranchStatus === "inactive"
                                                        ? "border-[#E08A8A] bg-[#FFF2F2] ring-2 ring-[#E08A8A]/10"
                                                        : "border-[#E6DDF0] bg-white hover:border-[#E8B4B4] hover:bg-[#FFF8F8]",
                                                ].join(" ")}
                                            >
                                            <span
                                                className={[
                                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                                    addBranchStatus === "inactive"
                                                        ? "bg-[#FFE0E0] text-[#C32F2F]"
                                                        : "bg-[#F5F1F1] text-[#857777]",
                                                ].join(" ")}
                                            >
                                                <XCircle className="h-5 w-5" />
                                            </span>

                                                <span>
                                                <span className="block text-sm font-semibold text-[#1A1220]">
                                                    Inactive
                                                </span>
                                                <span className="mt-0.5 block text-xs leading-5 text-[#7A6A84]">
                                                    The branch is temporarily not operating.
                                                </span>
                                            </span>
                                            </button>
                                        </div>

                                        {addBranchStatus === "inactive" && (
                                            <InactiveReasonFields
                                                idPrefix="add-branch"
                                                submitted={showAddErrors}
                                                selectedReason={
                                                    addInactiveReason
                                                }
                                                onReasonChange={
                                                    setAddInactiveReason
                                                }
                                                otherReason={
                                                    addOtherInactiveReason
                                                }
                                                onOtherReasonChange={
                                                    setAddOtherInactiveReason
                                                }
                                            />
                                        )}
                                    </div>
                                </div>

                                <p className="text-xs leading-5 text-[#7A6A84]">Assign managers from the Branch Managers module after creating this branch.</p>
                            </div>

                            <div className="sticky bottom-0 flex gap-3 border-t border-[#E6DDF0] bg-white px-6 py-4">
                                <button
                                    type="button"
                                    onClick={closeAddModal}
                                    disabled={adding}
                                    className="flex-1 rounded-xl border border-[#E6DDF0] bg-white px-5 py-2.5 text-sm font-semibold text-[#2B174C] transition hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    onClick={() => void handleCreateBranch()}
                                    disabled={adding}
                                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2B174C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    <Plus size={16} />
                                    {adding ? "Adding branch..." : "Add branch"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {showPlanLimitDialog && (
                    <PlanLimitDialog
                        title="Branch limit reached"
                        plan={subscriptionPlan}
                        currentCount={branches.length}
                        limit={getBranchLimit(subscriptionPlan)}
                        onClose={() => setShowPlanLimitDialog(false)}
                        onViewPlans={() => router.push("/subscription")}
                    />
                )}

                {showEditModal && editingBranch && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
                        <div className="max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-[18px] border border-[#E6DDF0] bg-white shadow-2xl">
                            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#E6DDF0] bg-white px-6 py-5">
                                <div>
                                    <h2 className="text-[20px] font-bold text-[#1A1220]">
                                        Edit Branch
                                    </h2>
                                    <p className="mt-1 text-sm text-[#7A6A84]">
                                        Update branch information and operating status.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={closeEditModal}
                                    disabled={saving}
                                    aria-label="Close edit branch form"
                                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6DDF0] text-[#806A8C] transition hover:bg-[#F7F1FF] hover:text-[#2B174C] disabled:cursor-not-allowed"
                                >
                                    <X size={17} />
                                </button>
                            </div>

                            <div className="space-y-5 px-6 py-5">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <TextInput
                                        label="Branch name"
                                        id="edit-name"
                                        error={editErrors.name}
                                        submitted={showEditErrors}
                                        serverError={conflict?.field === "edit-name" && conflict.value === editBranchName ? conflict.message : ""}
                                        value={editBranchName}
                                        onChange={setEditBranchName}
                                    />
                                    <TextInput
                                        label="Branch contact number"
                                        id="edit-contact"
                                        error={editErrors.contact}
                                        submitted={showEditErrors}
                                        serverError={conflict?.field === "edit-contact" && conflict.value === editContactNumber ? conflict.message : ""}
                                        value={editContactNumber}
                                        onChange={(value) => setEditContactNumber(formatBranchContact(value))}
                                    />
                                </div>

                                <TextInput
                                    label="Address"
                                    id="edit-address"
                                    error={editErrors.address}
                                    submitted={showEditErrors}
                                    value={editAddress}
                                    onChange={setEditAddress}
                                />

                                <div className="border-t border-[#E6DDF0] pt-5">
                                    <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#806A8C]">
                                        Branch Status
                                    </p>

                                    <div
                                        className="grid gap-3 sm:grid-cols-2"
                                        role="radiogroup"
                                        aria-label="Edit branch status"
                                    >
                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={
                                                editBranchStatus === "active"
                                            }
                                            onClick={() => {
                                                setEditBranchStatus("active");
                                                setEditInactiveReason("");
                                                setEditOtherInactiveReason("");
                                            }}
                                            className={[
                                                "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                                                editBranchStatus === "active"
                                                    ? "border-[#55B978] bg-[#EDFBF1] ring-2 ring-[#55B978]/10"
                                                    : "border-[#E6DDF0] bg-white hover:border-[#9ED9B3] hover:bg-[#F7FCF8]",
                                            ].join(" ")}
                                        >
                                        <span
                                            className={[
                                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                                editBranchStatus === "active"
                                                    ? "bg-[#DDF6E6] text-[#168344]"
                                                    : "bg-[#F1F4F2] text-[#6F7D74]",
                                            ].join(" ")}
                                        >
                                            <CheckCircle2 className="h-5 w-5" />
                                        </span>

                                            <span>
                                            <span className="block text-sm font-semibold text-[#1A1220]">
                                                Active
                                            </span>
                                            <span className="mt-0.5 block text-xs leading-5 text-[#7A6A84]">
                                                The branch is currently operating.
                                            </span>
                                        </span>
                                        </button>

                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={
                                                editBranchStatus === "inactive"
                                            }
                                            onClick={() =>
                                                setEditBranchStatus("inactive")
                                            }
                                            className={[
                                                "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                                                editBranchStatus === "inactive"
                                                    ? "border-[#E08A8A] bg-[#FFF2F2] ring-2 ring-[#E08A8A]/10"
                                                    : "border-[#E6DDF0] bg-white hover:border-[#E8B4B4] hover:bg-[#FFF8F8]",
                                            ].join(" ")}
                                        >
                                        <span
                                            className={[
                                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                                editBranchStatus === "inactive"
                                                    ? "bg-[#FFE0E0] text-[#C32F2F]"
                                                    : "bg-[#F5F1F1] text-[#857777]",
                                            ].join(" ")}
                                        >
                                            <XCircle className="h-5 w-5" />
                                        </span>

                                            <span>
                                            <span className="block text-sm font-semibold text-[#1A1220]">
                                                Inactive
                                            </span>
                                            <span className="mt-0.5 block text-xs leading-5 text-[#7A6A84]">
                                                The branch is temporarily not operating.
                                            </span>
                                        </span>
                                        </button>
                                    </div>

                                    {editBranchStatus === "inactive" && (
                                        <InactiveReasonFields
                                            idPrefix="edit-branch"
                                            submitted={showEditErrors}
                                            selectedReason={
                                                editInactiveReason
                                            }
                                            onReasonChange={
                                                setEditInactiveReason
                                            }
                                            otherReason={
                                                editOtherInactiveReason
                                            }
                                            onOtherReasonChange={
                                                setEditOtherInactiveReason
                                            }
                                        />
                                    )}
                                </div>
                            </div>

                            <div className="sticky bottom-0 flex gap-3 border-t border-[#E6DDF0] bg-white px-6 py-4">
                                <button
                                    type="button"
                                    onClick={closeEditModal}
                                    disabled={saving}
                                    className="flex-1 rounded-xl border border-[#E6DDF0] bg-white px-5 py-2.5 text-sm font-semibold text-[#2B174C] transition hover:bg-[#F7F1FF] disabled:cursor-not-allowed"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    onClick={() => void handleUpdateBranch()}
                                    disabled={saving}
                                    className="flex-1 rounded-xl bg-[#2B174C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {saving ? "Saving..." : "Save changes"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
                {confirmation && <ModuleConfirmationDialog confirmation={confirmation} onResolve={resolveConfirmation} />}
                {toast && <ModuleNotification toast={toast} onClose={() => setToast(null)} />}
            </div>
        </RequirePermission>
    );
}

function SummaryCard({
                         loading = false,
                         title,
                         value,
                         description,
                         icon,
                         iconClassName,
                     }: {
    loading?: boolean;
    title: string;
    value: number;
    description: string;
    icon: React.ReactNode;
    iconClassName: string;
}) {
    if (loading) return <KpiCardSkeleton label={`Loading ${title}`} />;

    return (
        <div className="flex min-h-[108px] min-w-0 w-full items-center gap-3 rounded-[16px] border border-[#E6DDF0] bg-white px-3.5 py-3 text-left shadow-sm">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl [&_svg]:h-5 [&_svg]:w-5 ${iconClassName}`}>
                {icon}
            </span>
            <div className="min-w-0 flex-1">
                <p className="block text-[12px] font-semibold leading-4 text-[#25153D]">
                    {title}
                </p>
                <p className="mt-1 block break-words text-[24px] font-bold leading-none tabular-nums text-[#25153D]">
                    {value}
                </p>
                <p className="mt-1 block text-[11px] leading-4 text-[#806A8C]">
                    {description}
                </p>
            </div>
        </div>
    );
}

function BranchCard({
                        branch,
                        onEdit,
                        onDelete,
                    }: {
    branch: Branch;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const status = getBranchStatus(branch);

    const inactiveReason = getBranchInactiveReason(branch);

    return (
        <article
            className="overflow-hidden rounded-[18px] border bg-white transition-shadow duration-200 hover:shadow-md"
            style={{
                borderColor: "#E7DFF0",
                boxShadow:
                    "0 3px 12px rgba(45, 27, 78, 0.08)",
            }}
        >
            <div className="flex items-start justify-between gap-4 px-4 pb-3 pt-4">
                <div className="flex min-w-0 items-center gap-3">
                    <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        style={{
                            backgroundColor: "#F2ECFF",
                            color: "#6D3CC7",
                        }}
                    >
                        <Building2
                            size={21}
                            strokeWidth={2}
                            aria-hidden="true"
                        />
                    </span>

                    <div className="min-w-0">
                        <h3 className="truncate text-[18px] font-bold tracking-[-0.015em] text-[#1A1220]">
                            {branch.branch_name}
                        </h3>

                        <p className="mt-1 truncate text-[13px] text-[#7A6A84]">
                            Manager:{" "}
                            {branch.manager_name || "Not assigned"}
                        </p>
                    </div>
                </div>

                <div className="max-w-[230px] shrink-0 text-right">
                    <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold"
                        style={
                            status === "active"
                                ? {
                                    borderColor: "#CBEBD5",
                                    backgroundColor: "#EDF9F1",
                                    color: "#168344",
                                }
                                : {
                                    borderColor: "#F4CCCC",
                                    backgroundColor: "#FFF1F1",
                                    color: "#D13D3D",
                                }
                        }
                    >
                        {status === "active" ? (
                            <CheckCircle2
                                size={13}
                                strokeWidth={2.4}
                                aria-hidden="true"
                            />
                        ) : (
                            <XCircle
                                size={13}
                                strokeWidth={2.4}
                                aria-hidden="true"
                            />
                        )}

                        {status === "active"
                            ? "Active"
                            : "Inactive"}
                    </span>

                    {status === "inactive" && inactiveReason && (
                        <div className="mt-2">
                            <span
                                className="inline-flex rounded-full border px-3 py-1 text-[10px] font-semibold"
                                style={{
                                    borderColor: "#F5C9C9",
                                    backgroundColor: "#FFF1F1",
                                    color: "#E05555",
                                }}
                                title={inactiveReason}
                            >
                                Reason: {inactiveReason}
                            </span>
                        </div>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-3 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-3">
                <div>
                    <Metric
                        value={branch.address || "No address provided"}
                        label="Address"
                        icon={<MapPin size={18} strokeWidth={2} aria-hidden="true" />}
                        iconBackground="#F1E9FF"
                        iconColor="#6D3CC7"
                        wrapValue
                    />
                </div>
                <Metric
                    value={formatBranchContact(branch.contact_number || "") || "No contact number"}
                    label="Branch Contact Number"
                    icon={<Phone size={18} strokeWidth={2} aria-hidden="true" />}
                    iconBackground="#EAF3FF"
                    iconColor="#2E78DA"
                    wrapValue
                />
                <Metric
                    value={Number(branch.staff_count || 0)}
                    label="Total Staff"
                    icon={<UsersRound size={18} strokeWidth={2} aria-hidden="true" />}
                    iconBackground="#EAF8EF"
                    iconColor="#188348"
                />
            </div>

            <div className="flex items-center justify-end border-t border-[#EEE7F2] px-4 py-3">
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        onClick={onEdit}
                        className="inline-flex h-[30px] items-center gap-1 rounded-lg bg-[#F1EBFF] px-3 text-[10px] font-semibold text-[#5734B3] transition hover:bg-[#E7DCFF]"
                    >
                        <Pencil size={11} />
                        Edit
                    </button>

                    <button
                        type="button"
                        onClick={onDelete}
                        className="inline-flex h-[30px] items-center gap-1 rounded-lg bg-[#FFF0F0] px-3 text-[10px] font-semibold text-[#D83A45] transition hover:bg-[#FFE2E2]"
                    >
                        <Trash2 size={11} />
                        Delete
                    </button>
                </div>
            </div>
        </article>
    );
}

function Metric({
                    value,
                    label,
                    icon,
                    iconBackground,
                    iconColor,
                    wrapValue = false,
                }: {
    value: string | number;
    label: string;
    icon: React.ReactNode;
    iconBackground: string;
    iconColor: string;
    wrapValue?: boolean;
}) {
    return (
        <div
            className="flex h-full min-w-0 items-center gap-2.5 rounded-xl border bg-white px-3 py-3"
            style={{
                borderColor: "#EEE6F3",
                boxShadow:
                    "0 1px 4px rgba(45, 27, 78, 0.04)",
            }}
        >
            <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                    backgroundColor: iconBackground,
                    color: iconColor,
                }}
            >
                {icon}
            </span>

            <div className="min-w-0">
                <p
                    className={`${wrapValue ? "break-words text-[13px]" : "truncate text-[15px]"} font-bold leading-5 text-[#1A1220]`}
                    title={String(value)}
                >
                    {value}
                </p>

                <p className="mt-0.5 text-[10px] font-medium leading-4 text-[#7A6A84] sm:text-[11px]">
                    {label}
                </p>
            </div>
        </div>
    );
}

function EmptyBranches({
                           title,
                           detail,
                           actionLabel,
                           onAction,
                       }: {
    title: string;
    detail: string;
    actionLabel: string;
    onAction: () => void;
}) {
    return (
        <div className="rounded-[14px] border border-[#E6DDF0] bg-white px-5 py-14 text-center shadow-sm">
            <h2 className="text-[16px] font-bold text-[#1A1220]">{title}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#7A6A84]">
                {detail}
            </p>

            <button
                type="button"
                onClick={onAction}
                className="mt-5 inline-flex h-[42px] items-center rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
            >
                {actionLabel}
            </button>
        </div>
    );
}

function InactiveReasonFields({
                                  idPrefix,
                                  submitted,
                                  selectedReason,
                                  onReasonChange,
                                  otherReason,
                                  onOtherReasonChange,
                              }: {
    idPrefix: string;
    submitted: boolean;
    selectedReason: string;
    onReasonChange: (value: string) => void;
    otherReason: string;
    onOtherReasonChange: (value: string) => void;
}) {
    const invalid = submitted && !resolveInactiveReason(selectedReason, otherReason);
    const errorId = idPrefix + "-reason-error";
    return (
        <div className="mt-4 rounded-xl border border-[#F0D4D4] bg-[#FFF8F8] p-4">
            <label
                htmlFor={`${idPrefix}-inactive-reason`}
                className="mb-2 block text-sm font-semibold text-[#7F2424]"
            >
                Reason for marking this branch inactive
            </label>

            <select
                id={`${idPrefix}-inactive-reason`}
                value={selectedReason}
                aria-invalid={invalid && !selectedReason}
                aria-describedby={invalid && !selectedReason ? errorId : undefined}
                onChange={(event) => {
                    const value = event.target.value;
                    onReasonChange(value);

                    if (value !== "Other") {
                        onOtherReasonChange("");
                    }
                }}
                className="h-[42px] w-full rounded-xl border border-[#E7CACA] bg-white px-3 text-sm text-[#1A1220] outline-none transition focus:border-[#C24B4B] focus:ring-4 focus:ring-[#C24B4B]/10"
            >
                <option value="">
                    Select an inactive reason
                </option>

                {inactiveReasonOptions.map((reason) => (
                    <option key={reason} value={reason}>
                        {reason}
                    </option>
                ))}
            </select>

            {selectedReason === "Other" && (
                <div className="mt-3">
                    <label
                        htmlFor={`${idPrefix}-other-inactive-reason`}
                        className="mb-2 block text-sm font-medium text-[#1A1220]"
                    >
                        Other reason
                    </label>

                    <input
                        id={`${idPrefix}-other-inactive-reason`}
                        value={otherReason}
                        aria-invalid={invalid && selectedReason === "Other"}
                        aria-describedby={invalid && selectedReason === "Other" ? errorId : undefined}
                        maxLength={255}
                        placeholder="Enter the reason"
                        onChange={(event) =>
                            onOtherReasonChange(event.target.value)
                        }
                        className="h-[42px] w-full rounded-xl border border-[#E7CACA] bg-white px-3 text-sm text-[#1A1220] outline-none placeholder:text-[#A88E8E] transition focus:border-[#C24B4B] focus:ring-4 focus:ring-[#C24B4B]/10"
                    />
                </div>
            )}

            {invalid && (
                <p id={errorId} role="alert" className="mt-1 text-sm text-red-700">
                    {selectedReason === "Other" ? "Enter the reason." : "Select an inactive reason."}
                </p>
            )}
            <p className="mt-2 text-xs leading-5 text-[#8B5B5B]">
                This reason will appear beside the Inactive label
                in the Branch Directory.
            </p>
        </div>
    );
}

function TextInput({
                       id,
                       error,
                       submitted,
                       serverError = "",
                       label,
                       value,
                       onChange,
                       placeholder = "",
                       type = "text",
                   }: {
    id: string;
    error: string;
    submitted: boolean;
    serverError?: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    type?: string;
}) {
    const [touched, setTouched] = useState(false);
    const message = serverError || (submitted || touched ? error : "");
    return (
        <div>
            <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#1A1220]">
                {label}
            </label>

            <input
                id={id}
                aria-invalid={!!message}
                aria-describedby={message ? id + "-error" : undefined}
                onBlur={() => setTouched(true)}
                style={message ? { borderColor: "#B91C1C" } : undefined}
                type={type}
                value={value}
                placeholder={placeholder}
                onChange={(event) => onChange(event.target.value)}
                className="h-[42px] w-full rounded-xl border border-[#E6DDF0] bg-[#FFFDF8] px-3 text-sm text-[#1A1220] outline-none placeholder:text-[#9B8AAA] transition focus:border-[#2B174C] focus:ring-4 focus:ring-[#2B174C]/10"
            />
            {message && (
                <p id={id + "-error"} role="alert" className="mt-1 text-sm text-red-700">
                    {message}
                </p>
            )}
        </div>
    );
}

function PlanLimitDialog({
                             title,
                             plan,
                             currentCount,
                             limit,
                             onClose,
                             onViewPlans,
                         }: {
    title: string;
    plan: SubscriptionPlan;
    currentCount: number;
    limit: number;
    onClose: () => void;
    onViewPlans: () => void;
}) {
    const planLabel = plan.charAt(0).toUpperCase() + plan.slice(1);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#120A1F]/45 px-4 backdrop-blur-[2px]">
            <div className="w-full max-w-[620px] rounded-[16px] border border-[#E6DDF0] bg-[#FFFCF7] p-8 text-center shadow-[0_24px_60px_rgba(20,10,35,0.22)] sm:p-10">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F1E9FA] text-[#5E32A7]">
                    <LockKeyhole size={28} strokeWidth={1.9} />
                </div>

                <div className="mt-5">
                    <span className="inline-flex items-center rounded-full border border-[#E9DDB8] bg-[#FFF7DF] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8B6B1B]">
                        {planLabel} plan
                    </span>

                    <h2 className="mt-4 text-[24px] font-bold tracking-[-0.02em] text-[#1A1220]">
                        {title}
                    </h2>

                    <p className="mx-auto mt-3 max-w-[500px] text-sm leading-6 text-[#7A6A84]">
                        Your current <span className="font-semibold text-[#4A315E]">{planLabel}</span> plan allows up to{" "}
                        <span className="font-semibold text-[#4A315E]">{Number.isFinite(limit) ? limit : "unlimited"}</span>{" "}
                        {Number.isFinite(limit) ? "branch" : "branches"}. You are currently using{" "}
                        <span className="font-semibold text-[#4A315E]">{currentCount}</span>.
                    </p>

                    <div className="mx-auto mt-6 max-w-[500px] rounded-xl border border-[#E9E0EF] bg-[#FDFAF4] px-5 py-4 text-left">
                        <p className="text-sm font-semibold text-[#2B174C]">Want to add more?</p>
                        <p className="mt-1 text-xs leading-5 text-[#7A6A84]">
                            Upgrade your store plan to increase your branch limit.
                        </p>
                    </div>

                    <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                        <button
                            type="button"
                            onClick={onViewPlans}
                            className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[#2B174C] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]"
                        >
                            View plans
                            <ArrowUpRight size={15} />
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            className="inline-flex h-[42px] items-center justify-center rounded-xl border border-[#E6DDF0] bg-white px-5 text-sm font-semibold text-[#2B174C] shadow-sm transition hover:bg-[#FBF8FF]"
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// Local UI feedback keeps API operations, permissions and business rules unchanged.
type ModuleToast = {
    kind: "success" | "error" | "warning";
    title: string;
    message: string;
};

type ModuleConfirmation = {
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
};

function useModuleFeedback() {
    const [toast, setToast] = useState<ModuleToast | null>(null);
    const [confirmation, setConfirmation] = useState<ModuleConfirmation | null>(null);
    const pendingConfirmation = useRef<((confirmed: boolean) => void) | null>(null);

    const confirmAction = useCallback((details: ModuleConfirmation): Promise<boolean> => {
        if (pendingConfirmation.current) return Promise.resolve(false);
        return new Promise<boolean>((resolve) => {
            pendingConfirmation.current = resolve;
            setConfirmation(details);
        });
    }, []);

    const resolveConfirmation = useCallback((confirmed: boolean) => {
        const resolve = pendingConfirmation.current;
        pendingConfirmation.current = null;
        setConfirmation(null);
        resolve?.(confirmed);
    }, []);

    useEffect(() => () => {
        pendingConfirmation.current?.(false);
        pendingConfirmation.current = null;
    }, []);

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), toast.kind === "success" ? 5600 : 10000);
        return () => window.clearTimeout(timer);
    }, [toast]);

    const notify = useCallback((kind: ModuleToast["kind"], title: string, message: unknown) => {
        setToast({ kind, title, message: String(message || "Please try again.") });
    }, []);

    return { toast, setToast, notify, confirmation, confirmAction, resolveConfirmation };
}

function ModuleConfirmationDialog({ confirmation, onResolve }: {
    confirmation: ModuleConfirmation;
    onResolve: (confirmed: boolean) => void;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        dialog.querySelector<HTMLButtonElement>("[data-confirm-cancel]")?.focus();
        return () => { if (dialog.open) dialog.close(); };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="module-confirmation-title"
            aria-describedby="module-confirmation-description"
            onCancel={(event) => { event.preventDefault(); onResolve(false); }}
            onClick={(event) => { if (event.target === event.currentTarget) onResolve(false); }}
            className="fixed inset-0 m-auto max-h-[85vh] w-[min(480px,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-[22px] border border-[#E6DDF0] bg-white p-0 text-[#1A1220] shadow-2xl backdrop:bg-[#120A1F]/45 backdrop:backdrop-blur-sm"
        >
            <div onClick={(event) => event.stopPropagation()}>
                <div className="flex items-start gap-3 border-b border-[#E9E1EE] px-5 py-5">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${confirmation.danger ? "bg-[#FDEDED] text-[#C13333]" : "bg-[#F1EBFF] text-[#6D35D4]"}`}>
                        {confirmation.danger ? <AlertCircle size={22} /> : <CheckCircle2 size={22} />}
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 id="module-confirmation-title" className="text-lg font-bold text-[#1A1220]">{confirmation.title}</h2>
                        <p className="mt-1 text-xs text-[#806A8C]">Please confirm before continuing.</p>
                    </div>
                    <button type="button" aria-label="Close confirmation" onClick={() => onResolve(false)}
                            className="rounded-lg p-1 text-[#806A8C] hover:bg-[#F7F1FF]"><X size={19} /></button>
                </div>
                <p id="module-confirmation-description" className="break-words px-5 py-5 text-sm leading-6 text-[#4F3E5E]">{confirmation.message}</p>
                <div className="flex flex-wrap justify-end gap-2 border-t border-[#E9E1EE] px-5 py-4">
                    <button type="button" data-confirm-cancel onClick={() => onResolve(false)}
                            className="rounded-xl border border-[#DCCFE8] bg-white px-4 py-2.5 text-sm font-semibold text-[#2B174C] hover:bg-[#F7F1FF]">Cancel</button>
                    <button type="button" onClick={() => onResolve(true)}
                            className={`rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition ${confirmation.danger ? "bg-[#A33E20] hover:bg-[#883117]" : "bg-[#2B174C] hover:bg-[#1B0D31]"}`}>{confirmation.confirmLabel}</button>
                </div>
            </div>
        </dialog>
    );
}

function ModuleNotification({ toast, onClose }: { toast: ModuleToast; onClose: () => void }) {
    const tone = toast.kind === "success"
        ? { border: "border-[#BCE8CA]", icon: "bg-[#E5F8EC] text-[#23834A]" }
        : toast.kind === "warning"
            ? { border: "border-[#F2D49C]", icon: "bg-[#FFF5DF] text-[#A76C16]" }
            : { border: "border-[#F2C4C4]", icon: "bg-[#FDEDED] text-[#C13333]" };
    return (
        <div role={toast.kind === "error" ? "alert" : "status"} aria-live={toast.kind === "error" ? "assertive" : "polite"}
             className={`fixed bottom-5 right-5 z-[140] flex w-[min(360px,calc(100vw-2.5rem))] items-start gap-3 rounded-2xl border ${tone.border} bg-white p-4 shadow-[0_18px_42px_rgba(43,23,76,0.22)]`}>
            <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
                {toast.kind === "success" ? <CheckCircle2 size={20} strokeWidth={2.4} /> : <AlertCircle size={20} strokeWidth={2.4} />}
            </span>
            <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-bold text-[#1A1220]">{toast.title}</p>
                <p className="mt-0.5 max-h-[40vh] overflow-y-auto break-words text-xs leading-5 text-[#6A5D6F]">{toast.message}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Dismiss notification"
                    className="shrink-0 text-lg leading-none text-[#9B8AAA] transition hover:text-[#2B174C]">×</button>
        </div>
    );
}