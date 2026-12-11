"use client";

import * as React from "react";

// Rental inventory is intentionally separate from the Sales products controller.
// CONTRACT: implement the actions below in POST /api/rental-inventory, scoped and
// authorized to the manager's branch on the SERVER. The UI never invents stock.

export type RentalEquipment = {
    id: number;
    // Product No. of the rental product type (STORE-BRANCH-PRD-XXXX).
    equipmentNumber: string;
    // Equipment No. of every physical unit currently in the fleet (STORE-BRANCH-EQP-XXXX).
    unitNumbers: string[];
    name: string;
    category: string;
    totalUnits: number;
    bookableToday: number; // after confirmed reservations overlapping today
    rentedOutUnits: number;
    maintenanceUnits: number;
    missingUnits: number;
    alertLevel: number;
    active: boolean;
    // Rental equipment purchase cost and rental charges are different amounts.
    rentalRatePerDay: number | null;
    averageUnitCost: number | null;
    // Cost-based pricing uses an explicit total paid-rental-day recovery target.
    pricingMethod: RentalPricingMethod;
    pricingRecoveryDays: number | null;
    pricingResidualValue: number | null;
    pricingOperatingCostPerDay: number | null;
    pricingMarginPercent: number | null;
    pricingUnitCostBasis: number | null;
};

export type RentalPricingMethod = "manual" | "cost_based";
export type RentalPricingSelection = {
    pricingMethod: RentalPricingMethod;
    pricingRecoveryDays?: number | null;
    pricingResidualValue?: number | null;
    pricingOperatingCostPerDay?: number | null;
    pricingMarginPercent?: number | null;
    // Opt-in recalculation after equipment has been received at a different cost.
    pricingRefreshBasis?: boolean;
};

/** Estimated minimum daily rate, rounded UP to whole pesos.
 * This is a pricing suggestion, NOT book depreciation or a market quotation.
 */
export function calculateCostBasedRentalRate(
    unitCost: number, residual: number, recoveryDays: number,
    operatingPerDay: number, marginPercent: number
): number | null {
    if (![unitCost, residual, recoveryDays, operatingPerDay, marginPercent]
            .every(Number.isFinite) || unitCost < 0 || residual < 0 || residual > unitCost ||
        !Number.isSafeInteger(recoveryDays) || recoveryDays < 1 || recoveryDays > 10980 ||
        operatingPerDay < 0 || marginPercent < 0 || marginPercent > 80) return null;
    const recoveryPerPaidDay = (unitCost - residual) / recoveryDays;
    const raw = (recoveryPerPaidDay + operatingPerDay) / (1 - marginPercent / 100);
    return Number.isFinite(raw) && raw <= 100000000 ? Math.ceil(raw - 1e-9) : null;
}


export type RentalActivityType =
    | "received" | "rented_out" | "returned" | "maintenance_started"
    | "maintenance_completed" | "missing_reported" | "missing_resolved" | "missing_replaced"
    | "adjustment";

export type RentalActivity = {
    id: string;
    equipmentId: number;
    equipmentName: string;
    type: RentalActivityType;
    quantity: number;
    occurredAt: string;
    referenceNumber: string;
    description?: string | null;
};

// One still-open maintenance record per repair/inspection transaction.
// Units reflect quantity_remaining, not quantity originally reported.
export type RentalMaintenanceRecord = {
    id: number;
    equipmentId: number;
    equipmentName: string;
    units: number;
    quantityStarted: number;
    reason: string;
    dateReported: string; // YYYY-MM-DD, reported in the branch's local date
    estimatedCompletion: string | null;
    status: "In Repair" | "For Inspection" | "Routine";
    repairApproved: boolean;
    pendingCompletionId: number | null;
    pendingCompletionUnits: number | null;
    pendingCompletionNotes?: string | null;
    bookingReference?: string | null;
    reportedBy?: string;
};

// Read-only preliminary observations: not Manager-approved repair or billing claims.
export type RentalPendingDamageObservation = {
    allocationId:number; bookingReference:string; equipmentName:string;
    observedDamagedUnits:number; notes:string|null; reportedAt:string;
};

export type RentalMissingReport = {
    id:number; equipmentId:number; equipmentName:string; quantity:number;
    remainingUnits?:number;
    reason:string; reportedAt:string; reportedBy:string; bookingReference?:string|null;
};

// Read-only Manager condition monitoring; no approval or inventory writes.
export type RentalPendingInspection = {
    allocationId:number; equipmentId:number; equipmentName:string;
    bookingReference:string; units:number; observedDamageUnits:number;
    notes:string|null; reportedAt:string; receivedBy?:string|null;
};
export type RentalMaintenanceHistory = {
    id:number; equipmentId:number; equipmentName:string;
    type:'maintenance_completed'|'missing_resolved'|'missing_replaced'; quantity:number;
    occurredAt:string; referenceNumber:string; actorName:string;
    notes:string|null; bookingReference:string|null; conditionStatus?:string|null;
};

export type RentalPendingReceipt = {
    id:number; equipmentId:number; equipmentName:string; purchaseNumber:string;
    quantityExpected:number; quantityReceived:number;
};

export type StaffRentalPendingReceipt = RentalPendingReceipt & {equipmentNumber:string};
export type StaffRentalMissingReport = {
    id:number; equipmentId:number; equipmentName:string; bookingReference:string|null;
    reason:string; remainingUnits:number;
};
export type StaffRentalMaintenanceTask = {
    id:number; equipmentId:number; equipmentName:string; units:number; reason:string;
    repairApproved:boolean; pendingUnits:number;
    conditionStatus: "In Repair" | "For Inspection" | "Routine";
    // Booking the issue was found on (null for issues not linked to a booking).
    bookingReference?:string|null;
};

export type RentalSummary = {
    rentalProducts: number | null;
    totalUnits: number | null;
    availableUnits: number | null;
    rentedOutUnits: number | null;
    maintenanceUnits: number | null;
    missingUnits: number | null;
};

export type RentalAvailability = {
    equipmentId: number;
    availableUnits: number;
    // Confirmed but not yet released units in the selected period (peak simultaneous).
    reservedUnits: number;
};

export type RentalIssue = {
    id: string;
    equipment: RentalEquipment;
    issue: "Stock Discrepancy" | "Missing Units" | "Under Maintenance" | "Low Availability";
    quantity: number;
    action: "Review" | "Manage Repair" | "Receive Equipment";
};

const emptySummary: RentalSummary = {
    rentalProducts: null, totalUnits: null, availableUnits: null,
    rentedOutUnits: null, maintenanceUnits: null, missingUnits: null,
};

function nonnegativeInteger(value: unknown): number {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}
function optionalMoney(value: unknown): number | null {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
}

export type RentalPurchaseDetails = {
    quantity: number;
    unitCost: number;
};

export type RentalImportRow = {
    name: string;
    category: string;
    openingUnits: number;
    unitCost: number;
    rentalRatePerDay: number;
} & RentalPricingSelection;

// Derive this from physical stock, never from reservations or Sales product counts.
export function availableNow(item: RentalEquipment): number {
    return Math.max(0, item.totalUnits - item.rentedOutUnits - item.maintenanceUnits - item.missingUnits);
}

export function hasRentalStockDiscrepancy(item: RentalEquipment): boolean {
    return item.rentedOutUnits + item.maintenanceUnits + item.missingUnits > item.totalUnits;
}

export function calculateRentalSummary(items: readonly RentalEquipment[]): RentalSummary {
    const active = items.filter(item => item.active);
    return {
        rentalProducts: active.length,
        totalUnits: active.reduce((sum, item) => sum + item.totalUnits, 0),
        availableUnits: active.reduce((sum, item) => sum + availableNow(item), 0),
        rentedOutUnits: active.reduce((sum, item) => sum + item.rentedOutUnits, 0),
        maintenanceUnits: active.reduce((sum, item) => sum + item.maintenanceUnits, 0),
        missingUnits: active.reduce((sum, item) => sum + item.missingUnits, 0),
    };
}

export function getRentalIssues(items: readonly RentalEquipment[]): RentalIssue[] {
    const issues: RentalIssue[] = [];
    for (const item of items) {
        if (!item.active) continue;
        if (hasRentalStockDiscrepancy(item)) {
            issues.push({id: `${item.id}-discrepancy`, equipment: item,
                issue: "Stock Discrepancy", quantity: item.rentedOutUnits + item.maintenanceUnits + item.missingUnits - item.totalUnits,
                action: "Review"});
        }
        if (item.missingUnits > 0) {
            issues.push({id: `${item.id}-missing`, equipment: item,
                issue: "Missing Units", quantity: item.missingUnits, action: "Review"});
        }
        if (item.maintenanceUnits > 0) {
            issues.push({id: `${item.id}-maintenance`, equipment: item,
                issue: "Under Maintenance", quantity: item.maintenanceUnits, action: "Manage Repair"});
        }
        if (item.alertLevel > 0 && availableNow(item) <= item.alertLevel) {
            issues.push({id: `${item.id}-shortage`, equipment: item,
                issue: "Low Availability", quantity: availableNow(item), action: "Receive Equipment"});
        }
    }
    const priority: Record<RentalIssue["issue"], number> = {
        "Stock Discrepancy": 0, "Missing Units": 1, "Under Maintenance": 2, "Low Availability": 3,
    };
    return issues.sort((a, b) => priority[a.issue] - priority[b.issue] || a.equipment.name.localeCompare(b.equipment.name));
}

function normalizeEquipment(value: unknown): RentalEquipment | null {
    if (!value || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    const id = Number(raw.id);
    if (!Number.isSafeInteger(id) || id <= 0 || !String(raw.name ?? "").trim()) return null;
    // Reject records with missing physical counters rather than silently asserting zero.
    for (const key of ["totalUnits", "rentedOutUnits", "maintenanceUnits", "missingUnits"]) {
        if (raw[key] === undefined || raw[key] === null ||
            !Number.isSafeInteger(Number(raw[key])) || Number(raw[key]) < 0) return null;
    }
    return {
        id,
        equipmentNumber: String(raw.equipmentNumber ?? "").trim(),
        unitNumbers: Array.isArray(raw.unitNumbers) ? raw.unitNumbers.map(value => String(value)) : [],
        name: String(raw.name).trim(),
        category: String(raw.category ?? "Uncategorized").trim() || "Uncategorized",
        totalUnits: nonnegativeInteger(raw.totalUnits),
        bookableToday: nonnegativeInteger(raw.bookableToday),
        rentedOutUnits: nonnegativeInteger(raw.rentedOutUnits),
        maintenanceUnits: nonnegativeInteger(raw.maintenanceUnits),
        missingUnits: nonnegativeInteger(raw.missingUnits),
        alertLevel: nonnegativeInteger(raw.alertLevel),
        active: raw.active !== false,
        rentalRatePerDay: optionalMoney(raw.rentalRatePerDay),
        averageUnitCost: optionalMoney(raw.averageUnitCost),
        pricingMethod: raw.pricingMethod === "cost_based" ? "cost_based" : "manual",
        pricingRecoveryDays: optionalMoney(raw.pricingRecoveryDays),
        pricingResidualValue: optionalMoney(raw.pricingResidualValue),
        pricingOperatingCostPerDay: optionalMoney(raw.pricingOperatingCostPerDay),
        pricingMarginPercent: optionalMoney(raw.pricingMarginPercent),
        pricingUnitCostBasis: optionalMoney(raw.pricingUnitCostBasis),
    };
}

const ACTIVITY_TYPES: RentalActivityType[] = [
    "received", "rented_out", "returned", "maintenance_started", "maintenance_completed",
    "missing_reported", "missing_resolved", "missing_replaced", "adjustment",
];
function normalizeActivity(value: unknown): RentalActivity | null {
    if (!value || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    const type = String(raw.type ?? "") as RentalActivityType;
    if (!ACTIVITY_TYPES.includes(type) || !raw.id || !raw.occurredAt) return null;
    if (!Number.isFinite(Date.parse(String(raw.occurredAt)))) return null;
    return {
        id: String(raw.id), equipmentId: Number(raw.equipmentId) || 0,
        equipmentName: String(raw.equipmentName ?? "Equipment"),
        type, quantity: nonnegativeInteger(raw.quantity),
        description: typeof raw.description === "string" ? raw.description : null,
        occurredAt: String(raw.occurredAt),
        referenceNumber: String(raw.referenceNumber ?? "").trim(),
    };
}

function normalizeMaintenanceRecord(value: unknown): RentalMaintenanceRecord | null {
    if (!value || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    const id = Number(raw.id), equipmentId = Number(raw.equipmentId);
    const units = Number(raw.units), quantityStarted = Number(raw.quantityStarted);
    const dateReported = String(raw.dateReported ?? "");
    const estimatedCompletion = raw.estimatedCompletion == null ? null : String(raw.estimatedCompletion);
    const status = raw.status === "For Inspection" ? "For Inspection" :
        raw.status === "In Repair" ? "In Repair" :
            raw.status === "Routine" ? "Routine" : null;
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(equipmentId) || equipmentId <= 0 ||
        !Number.isSafeInteger(units) || units <= 0 || !Number.isSafeInteger(quantityStarted) ||
        quantityStarted < units || !status || !/^\d{4}-\d{2}-\d{2}$/.test(dateReported) ||
        (estimatedCompletion !== null && !/^\d{4}-\d{2}-\d{2}$/.test(estimatedCompletion))) return null;
    return { id, equipmentId, equipmentName: String(raw.equipmentName ?? "Equipment"),
        units, quantityStarted, reason: String(raw.reason ?? ""), reportedBy: String(raw.reportedBy ?? ""),
        dateReported, estimatedCompletion, status,
        repairApproved:raw.repairApproved===true || raw.repairApproved===1,
        pendingCompletionId:raw.pendingCompletionId==null?null:Number(raw.pendingCompletionId),
        pendingCompletionUnits:raw.pendingCompletionUnits==null?null:Number(raw.pendingCompletionUnits),
        pendingCompletionNotes:typeof raw.pendingCompletionNotes==="string"?raw.pendingCompletionNotes:null,
        bookingReference:typeof raw.bookingReference==="string"?raw.bookingReference:null };
}

export type RentalMutation =
    | { action: "create_equipment"; name: string; category: string; alertLevel: number;
    rentalRatePerDay: number; initialPurchase?: RentalPurchaseDetails } & RentalPricingSelection
    | { action: "update_equipment"; equipmentId: number; name: string; category: string; alertLevel: number;
    rentalRatePerDay?: number;
    averageUnitCost?: number; expectedAverageUnitCost?: number;
    // Optional verified stock count correction, saved atomically by the same Update Product request.
    totalUnits?: number; expectedTotalUnits?: number; reason?: string; physicalCountVerified?: true } & RentalPricingSelection
    | { action: "correct_equipment_stock"; equipmentId:number; totalUnits:number;
    reason:string; physicalCountVerified:true }
    | { action: "receive_equipment"; equipmentId: number; quantity: number }
    | { action: "start_maintenance"; equipmentId: number; quantity: number; reason: string;
    conditionStatus?: "In Repair" | "For Inspection"; estimatedCompletionDate?: string | null }
    | { action: "complete_maintenance"; equipmentId: number; quantity: number; reason: string }
    | { action: "import_equipment"; rows: RentalImportRow[] }
    | { action: "create_rental_category"; name: string }
    | { action: "rename_rental_category"; previousName: string; name: string }
    | { action: "delete_rental_category"; name: string }
    | { action: "archive_equipment"; equipmentId:number; confirmName:string; reason:string }
    | { action: "approve_maintenance_repair"; maintenanceId:number }
    | { action: "approve_repair_completion"; requestId:number }
    | { action: "resolve_missing_equipment"; reportId:number; resolution:"found"|"writeoff"; notes:string };

type ApiResponse = { success?: boolean; error?: string; equipment?: unknown; activity?: unknown;
    availability?: unknown; referenceNumber?: string; categories?: unknown; bookingSyncConnected?: boolean;
    maintenanceRecords?: unknown; pendingDamageObservations?: unknown;
    maintenanceHistory?: unknown; pendingInspections?: unknown;
    pendingReceipts?: unknown; missingReports?: unknown };

async function requestRental(action: Record<string, unknown>, signal?: AbortSignal): Promise<ApiResponse> {
    const token = typeof window !== "undefined" ? sessionStorage.getItem("stocknbook_session_present") : null;
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    const response = await fetch("/api/rental-inventory", {
        method: "POST", cache: "no-store", signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(action),
    });
    const result = await response.json().catch(() => ({})) as ApiResponse;
    if (!response.ok || result.success !== true) {
        throw new Error(result.error || (response.status === 404
            ? "Rental inventory backend is not connected yet (/api/rental-inventory)."
            : `Rental inventory request failed (HTTP ${response.status}).`));
    }
    return result;
}

export function useRentalInventory(branchId?: number) {
    const validBranchId = Number.isSafeInteger(branchId) && Number(branchId) > 0 ? Number(branchId) : null;
    // A manager may omit branchId because the backend resolves their assigned branch.
    // If a caller explicitly supplies an invalid branch, fail instead of silently
    // dropping it and accidentally falling back to another branch.
    const invalidExplicitBranch = branchId !== undefined && validBranchId === null;
    const [equipment, setEquipment] = React.useState<RentalEquipment[]>([]);
    const [recentActivity, setRecentActivity] = React.useState<RentalActivity[]>([]);
    const [maintenanceRecords, setMaintenanceRecords] = React.useState<RentalMaintenanceRecord[]>([]);
    const [maintenanceHistory,setMaintenanceHistory] = React.useState<RentalMaintenanceHistory[]>([]);
    const [pendingInspections,setPendingInspections] = React.useState<RentalPendingInspection[]>([]);
    const [monitoringDataReady,setMonitoringDataReady] = React.useState(false);
    const [pendingDamageObservations,setPendingDamageObservations] = React.useState<RentalPendingDamageObservation[]>([]);
    const [pendingReceipts,setPendingReceipts] = React.useState<RentalPendingReceipt[]>([]);
    const [missingReports,setMissingReports] = React.useState<RentalMissingReport[]>([]);
    const [maintenanceDataReady, setMaintenanceDataReady] = React.useState(false);
    const [savedCategories, setSavedCategories] = React.useState<string[]>([]);
    const [bookingSyncConnected, setBookingSyncConnected] = React.useState(false);
    const [loading, setLoading] = React.useState(true);
    const [refreshing, setRefreshing] = React.useState(false);
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [connected, setConnected] = React.useState(false);
    const inFlight = React.useRef<AbortController | null>(null);
    const loaded = React.useRef(false);
    const retryAfter = React.useRef(0);

    const refresh = React.useCallback(async (force = false) => {
        // Manager branch is resolved securely from the JWT on the backend.
        // Passing the branch ID is optional for managers (owners must select one).
        if (invalidExplicitBranch) {
            inFlight.current?.abort();
            inFlight.current = null;
            loaded.current = false;
            setError("The selected rental branch is invalid. Choose a valid branch.");
            setLoading(false); setRefreshing(false);
            setConnected(false); setBookingSyncConnected(false);
            setEquipment([]); setRecentActivity([]); setMaintenanceRecords([]);setMaintenanceHistory([]);setPendingInspections([]);setMonitoringDataReady(false);setPendingDamageObservations([]);setPendingReceipts([]);setMissingReports([]);
            setMaintenanceDataReady(false); setSavedCategories([]);
            return;
        }
        if (!force && Date.now() < retryAfter.current) return;
        if (inFlight.current) {
            if (!force) return;
            inFlight.current.abort();
            inFlight.current = null;
        }
        const controller = new AbortController();
        inFlight.current = controller;
        if (!loaded.current) setLoading(true);
        else setRefreshing(true);
        let timedOut = false;
        const timeoutId = window.setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, 45000);
        try {
            const result = await requestRental({action: "get_manager_inventory", ...(validBranchId ? {branch_id: validBranchId} : {})}, controller.signal);
            if (!Array.isArray(result.equipment) || !Array.isArray(result.activity)) {
                throw new Error("Rental inventory API returned an unexpected response.");
            }
            const normalized = result.equipment.map(normalizeEquipment);
            if (normalized.some(item => item === null)) throw new Error("Rental equipment quantities are incomplete or invalid.");
            const maintenanceAvailable = Array.isArray(result.maintenanceRecords);
            const normalizedMaintenance = maintenanceAvailable
                ? (result.maintenanceRecords as unknown[]).map(normalizeMaintenanceRecord) : [];
            if (normalizedMaintenance.some(item => item === null)) {
                throw new Error("The rental API returned an invalid maintenance record.");
            }
            if (!controller.signal.aborted) {
                setEquipment(normalized as RentalEquipment[]);
                setMaintenanceDataReady(maintenanceAvailable);
                setMaintenanceRecords(normalizedMaintenance as RentalMaintenanceRecord[]);
                setMonitoringDataReady(Array.isArray(result.maintenanceHistory) && Array.isArray(result.pendingInspections));
                setMaintenanceHistory(Array.isArray(result.maintenanceHistory) ?
                    (result.maintenanceHistory as RentalMaintenanceHistory[]).filter(row=>
                        row && Number.isSafeInteger(Number(row.id)) && Number(row.id)>0 &&
                        Number.isSafeInteger(Number(row.quantity)) && Number(row.quantity)>0 &&
                        ['maintenance_completed','missing_resolved','missing_replaced'].includes(row.type) &&
                        Number.isFinite(Date.parse(String(row.occurredAt)))) : []);
                setPendingInspections(Array.isArray(result.pendingInspections) ?
                    (result.pendingInspections as RentalPendingInspection[]).filter(row=>
                        row && Number.isSafeInteger(Number(row.allocationId)) && Number(row.allocationId)>0 &&
                        Number.isSafeInteger(Number(row.units)) && Number(row.units)>0 &&
                        typeof row.equipmentName==='string' && typeof row.bookingReference==='string') : []);
                setPendingDamageObservations(Array.isArray(result.pendingDamageObservations)
                    ? (result.pendingDamageObservations as RentalPendingDamageObservation[]).filter(item =>
                        Number.isSafeInteger(Number(item.allocationId)) && Number(item.allocationId)>0 &&
                        Number.isSafeInteger(Number(item.observedDamagedUnits)) && Number(item.observedDamagedUnits)>0 &&
                        typeof item.bookingReference==='string' && typeof item.equipmentName==='string')
                    : []);
                setPendingReceipts(Array.isArray(result.pendingReceipts)
                    ? (result.pendingReceipts as RentalPendingReceipt[]).filter(x => Number.isSafeInteger(x.id) && x.id>0) : []);
                setMissingReports(Array.isArray(result.missingReports)?result.missingReports as RentalMissingReport[]:[]);
                setBookingSyncConnected(result.bookingSyncConnected === true);
                setSavedCategories(Array.isArray(result.categories)
                    ? result.categories.filter((x): x is string => typeof x === "string" && Boolean(x.trim()))
                        .map(x => x.trim())
                    : []);
                setRecentActivity(result.activity.map(normalizeActivity).filter((a): a is RentalActivity => Boolean(a))
                    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)));
                setConnected(true); setError(null); loaded.current = true; retryAfter.current = 0;
            }
        } catch (cause) {
            if (inFlight.current === controller && (!controller.signal.aborted || timedOut)) {
                retryAfter.current = Date.now() + 60000;
                setConnected(false); setBookingSyncConnected(false);
                setError(timedOut ? "Rental inventory request timed out. Please retry."
                    : cause instanceof Error ? cause.message : "Could not load rental inventory.");
                // If a refresh fails, retain previously loaded data, but never show it as live.
                if (!loaded.current) { setConnected(false); setBookingSyncConnected(false); setEquipment([]); setRecentActivity([]);
                    setMaintenanceRecords([]);setMaintenanceHistory([]);setPendingInspections([]);setMonitoringDataReady(false);setPendingDamageObservations([]);setPendingReceipts([]);setMissingReports([]);setMaintenanceDataReady(false); }
            }
        } finally {
            window.clearTimeout(timeoutId);
            if (inFlight.current === controller) {
                inFlight.current = null;
                setLoading(false); setRefreshing(false);
            }
        }
    }, [validBranchId, invalidExplicitBranch]);

    React.useEffect(() => {
        loaded.current = false; retryAfter.current = 0;
        setConnected(false); setBookingSyncConnected(false); setEquipment([]); setRecentActivity([]);
        setMaintenanceRecords([]);setMaintenanceHistory([]);setPendingInspections([]);setMonitoringDataReady(false);setPendingDamageObservations([]);setPendingReceipts([]);setMissingReports([]); setMaintenanceDataReady(false); setSavedCategories([]); setLoading(true);
        void refresh();
        const onFocus = () => { if (document.visibilityState === "visible") void refresh(); };
        window.addEventListener("focus", onFocus);
        window.addEventListener("stocknbook:rental-inventory-refresh", onFocus);
        const interval = window.setInterval(onFocus, 30_000);
        return () => {
            inFlight.current?.abort(); inFlight.current = null;
            window.removeEventListener("focus", onFocus);
            window.removeEventListener("stocknbook:rental-inventory-refresh", onFocus);
            window.clearInterval(interval);
        };
    }, [refresh]);

    const mutate = React.useCallback(async (mutation: RentalMutation) => {
        if (invalidExplicitBranch) throw new Error("The selected rental branch is invalid.");
        setSaving(true);
        try {
            const result = await requestRental({...mutation, ...(validBranchId ? {branch_id: validBranchId} : {}), requestKey: crypto.randomUUID()});
            // All stock writes must be atomic and audited by the backend.
            await refresh(true);
            return result.referenceNumber || "";
        } finally { setSaving(false); }
    }, [validBranchId, invalidExplicitBranch, refresh]);

    const checkAvailability = React.useCallback(async (startDate: string, endDate: string): Promise<RentalAvailability[]> => {
        if (invalidExplicitBranch) throw new Error("The selected rental branch is invalid.");
        if (!startDate || !endDate || endDate < startDate) throw new Error("Select a valid rental date range.");
        // Backend handles overlapping confirmed bookings AND checked-out units exactly once.
        // Date-range availability must not be derived from today's available units.
        const result = await requestRental({action: "check_availability", ...(validBranchId ? {branch_id: validBranchId} : {}),
            start_date: startDate, end_date: endDate});
        if (!Array.isArray(result.availability)) throw new Error("Availability data was not returned.");
        return result.availability
            .filter((v: unknown): v is {equipmentId: number; availableUnits: number; reservedUnits?: number} => Boolean(v && typeof v === "object"))
            .map((v) => ({equipmentId: Number(v.equipmentId), availableUnits: nonnegativeInteger(v.availableUnits),
                reservedUnits: nonnegativeInteger(v.reservedUnits)}))
            .filter(v => Number.isSafeInteger(v.equipmentId) && v.equipmentId > 0);
    }, [validBranchId, invalidExplicitBranch]);

    const summary = React.useMemo(() => connected ? calculateRentalSummary(equipment) : emptySummary, [connected, equipment]);
    const actions = React.useMemo(() => getRentalIssues(equipment), [equipment]);
    const categories = React.useMemo(() => [...new Set([
        ...savedCategories, ...equipment.map(item => item.category),
    ])].sort((a,b) => a.localeCompare(b)), [savedCategories, equipment]);
    return { equipment, recentActivity, maintenanceRecords, maintenanceHistory, pendingInspections,
        pendingDamageObservations, pendingReceipts, missingReports, maintenanceDataReady, monitoringDataReady,
        categories, summary, actions, loading, refreshing, saving,
        connected, bookingSyncConnected, error, refresh, mutate, checkAvailability };
}

// ---------------------------------------------------------------------------
// STAFF RENTAL OPERATIONS: shared in existing hook, no new hook file needed.
// The staff API projection is restricted server-side; never expose manager costs.
// ---------------------------------------------------------------------------
export type StaffRentalEquipment = {
    id: number; equipmentNumber: string; unitNumbers?: string[]; name: string; category: string;
    totalUnits: number; rentedOutUnits: number; maintenanceUnits: number;
    missingUnits: number; alertLevel: number; bookableToday: number; lastStockReceivedDate?: string | null;
};
export type StaffRentalAllocation = {
    allocationId: number; bookingReference: string; equipmentId: number;
    equipmentName: string; equipmentNumber: string; quantity: number;
    startDate: string; endDate: string;
    bookingTotal: number; amountPaid: number; bookingBalance: number;
    status: "reserved" | "checked_out" | "returned" | "cancelled";
    preparedAt: string | null; returnedAt: string | null;
    returnedReceivedUnits: number; // Returned physically (not missing)
    cleaningUnits: number; damagedUnits: number;
    inspectionStatus: "pending" | "cleared" | "cleaning" | "damaged" | null;
    inspectionNotes: string | null;
};
export type StaffRentalEquipmentSchedule = {
    equipmentId:number; date:string; totalUnits:number; rentedOutUnits:number;
    maintenanceUnits:number; missingUnits:number; physicallyAvailableNow:number;
    bookedUnits:number; allocationCount:number; availableOnDate:number;
    bookings: Array<{allocationId:number;bookingReference:string;quantity:number;
        startDate:string;endDate:string;status:"reserved"|"checked_out"}>;
};
export type StaffRentalEquipmentCalendar = {
    equipmentId: number; month: string;
    days: Array<{ date: string; allocationCount: number; bookedUnits: number }>;
};
export type StaffRentalMovement = {
    id: number; equipmentId: number; equipmentName: string;
    type: string; quantity: number; occurredAt: string; referenceNumber: string;
    // Server-classified Stock In / Stock Out (absent on older Lambda deployments).
    direction?: "in" | "out";
};
export type StaffRentalStockAction =
    | { action:"staff_receive_rental_purchase"; taskId:number; quantity:number }
    | { action:"staff_restock_equipment"; equipmentId:number; quantity:number }
    | { action:"staff_report_equipment_issue"; equipmentId:number; quantity:number; reason:string; issueType:"routine"|"damage"|"missing";
    // Booking the issue was found on; saved as stock_issues.booking_id.
    bookingReference?:string }
    | { action:"staff_submit_repair_completion"; maintenanceId:number; quantity:number; notes:string }
    | { action:"staff_complete_routine_maintenance"; maintenanceId:number; quantity:number; notes:string }
    | { action:"staff_mark_repaired_ready"; maintenanceId:number; quantity:number; notes:string; safetyChecked:true }
    | { action:"staff_mark_missing_recovered"; reportId:number; quantity:number; damagedUnits:number;
    notes:string; conditionChecked:true }
    | { action:"staff_mark_missing_replaced"; reportId:number; quantity:number;
    notes:string; conditionChecked:true; replacementNotPreviouslyReceived:true };
export type StaffRentalBookingAction =
    | {action:"release_rental_booking"; bookingReference:string}
    | {action:"return_rental_booking"; bookingReference:string;
    returns:Array<{allocationId:number;missingUnits:number;damagedUnitsObserved?:number}>;notes:string;conditionChecked?:boolean;inspectionDeferred?:boolean};
export type StaffRentalAction =
    "prepare_rental_allocation" | "release_rental_allocation" |
    "return_rental_allocation" | "inspect_rental_allocation" | "clean_rental_allocation";

type ApiResult = {
    success?: boolean; error?: string; equipment?: StaffRentalEquipment[];
    allocations?: StaffRentalAllocation[]; activity?: StaffRentalMovement[];
    pendingReceipts?: StaffRentalPendingReceipt[]; maintenanceTasks?: StaffRentalMaintenanceTask[];
    missingReports?: StaffRentalMissingReport[];
    schedule?: StaffRentalEquipmentSchedule; calendar?: StaffRentalEquipmentCalendar;
    availability?: unknown;
};

async function rentalRequest(body: Record<string, unknown>, signal?: AbortSignal): Promise<ApiResult> {
    const token = sessionStorage.getItem("stocknbook_session_present");
    if (!token) throw new Error("Your session has expired. Sign in again.");
    const result = await fetch("/api/rental-inventory", {
        method: "POST", cache: "no-store", signal,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await result.json().catch(() => ({})) as ApiResult;
    if (!result.ok || data.success !== true) {
        throw new Error(data.error || `Rental request failed (HTTP ${result.status}).`);
    }
    return data;
}

export function useStaffRentalInventory() {
    const [equipment, setEquipment] = React.useState<StaffRentalEquipment[]>([]);
    const [allocations, setAllocations] = React.useState<StaffRentalAllocation[]>([]);
    const [activity, setActivity] = React.useState<StaffRentalMovement[]>([]);
    const [pendingReceipts,setPendingReceipts] = React.useState<StaffRentalPendingReceipt[]>([]);
    const [maintenanceTasks,setMaintenanceTasks] = React.useState<StaffRentalMaintenanceTask[]>([]);
    const [missingReports,setMissingReports] = React.useState<StaffRentalMissingReport[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [refreshing, setRefreshing] = React.useState(false);
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [connected, setConnected] = React.useState(false);
    const controller = React.useRef<AbortController | null>(null);
    const loaded = React.useRef(false);
    const retryAfter = React.useRef(0);

    const refresh = React.useCallback(async (force = false) => {
        // React Strict Mode may abort the initial request during effect cleanup.
        // An aborted controller must not block the next attempt to load the page.
        if (!force && Date.now() < retryAfter.current) return;
        if (controller.current?.signal.aborted) controller.current = null;
        if (controller.current) {
            if (!force) return;
            controller.current.abort();
        }
        const abort = new AbortController();
        controller.current = abort;
        if (loaded.current) setRefreshing(true);
        else setLoading(true);
        let timedOut = false;
        const timeoutId = window.setTimeout(() => {
            timedOut = true;
            abort.abort();
        }, 45000);
        try {
            const response = await rentalRequest({ action: "get_staff_rental_workspace" }, abort.signal);
            if (!Array.isArray(response.equipment) || !Array.isArray(response.allocations) || !Array.isArray(response.activity) ||
                response.equipment.some(item => !Number.isSafeInteger(Number(item.bookableToday)) || Number(item.bookableToday)<0)) {
                throw new Error("Rental inventory returned an invalid response.");
            }
            if (!abort.signal.aborted) {
                setEquipment(response.equipment);
                setAllocations(response.allocations);
                setActivity(response.activity);
                setPendingReceipts(Array.isArray(response.pendingReceipts)?response.pendingReceipts:[]);
                setMaintenanceTasks(Array.isArray(response.maintenanceTasks)?response.maintenanceTasks:[]);
                setMissingReports(Array.isArray(response.missingReports)?response.missingReports:[]);
                setConnected(true); setError(null); loaded.current = true; retryAfter.current = 0;
            }
        } catch (reason) {
            if (controller.current === abort && (!abort.signal.aborted || timedOut)) {
                retryAfter.current = Date.now() + 60000;
                setConnected(false);
                setError(timedOut
                    ? "Rental inventory request timed out. Please retry."
                    : reason instanceof Error ? reason.message : "Unable to load rental inventory.");
                if (!loaded.current) { setEquipment([]); setAllocations([]); setActivity([]);setPendingReceipts([]);setMaintenanceTasks([]); }
            }
        } finally {
            window.clearTimeout(timeoutId);
            // Only the latest active request is allowed to change loading state.
            // This avoids a cancelled request overriding a newer request's UI.
            if (controller.current === abort) {
                controller.current = null;
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, []);

    React.useEffect(() => {
        void refresh();
        const onRefresh = () => { if (document.visibilityState === "visible") void refresh(); };
        window.addEventListener("focus", onRefresh);
        // Allow background refreshes without flooding the backend during a
        // temporary database slowdown. The Retry and manual Refresh remain available.
        const timer = window.setInterval(onRefresh, 30_000);
        return () => {
            controller.current?.abort();
            controller.current = null; // Allow the next effect setup to start a fresh request.
            window.removeEventListener("focus", onRefresh);
            window.clearInterval(timer);
        };
    }, [refresh]);

    const act = React.useCallback(async (action: StaffRentalAction, allocationId: number,
                                         options: { condition?: "good" | "cleaning" | "damaged"; notes?: string;
                                             missingUnits?: number; goodUnits?: number; cleaningUnits?: number; damagedUnits?: number;
                                             useRecordedReturn?: boolean } = {}) => {
        if (saving) throw new Error("Please wait for the current operation to finish.");
        setSaving(true);
        try {
            const response = await rentalRequest({ action, allocationId, ...options, requestKey: crypto.randomUUID() });
            await refresh(true);
            return response;
        } finally { setSaving(false); }
    }, [refresh, saving]);
    // Atomic, idempotent booking-wide handover/return (not per-equipment API loops).
    const actBooking=React.useCallback(async(mutation:StaffRentalBookingAction)=>{
        if(saving)throw new Error("Please wait for the current operation to finish.");
        setSaving(true);
        try {
            const result=await rentalRequest({...mutation,requestKey:crypto.randomUUID()});
            await refresh(true);
            return result;
        } finally {setSaving(false);}
    },[saving,refresh]);
    const actStock=React.useCallback(async (mutation:StaffRentalStockAction)=>{
        if(saving)throw new Error("Please wait for the current operation to finish.");
        setSaving(true);
        try {
            const result=await rentalRequest({...mutation,requestKey:crypto.randomUUID()});
            await refresh(true);
            return result;
        } finally {setSaving(false);}
    },[saving,refresh]);
    // Calendar badges are server-derived from confirmed allocations in this staff member's branch.
    const getEquipmentCalendar=React.useCallback(async(equipmentId:number,month:string,signal?:AbortSignal)=>{
        const response=await rentalRequest({action:"get_staff_equipment_calendar",equipmentId,month},signal);
        if(!response.calendar || response.calendar.equipmentId!==equipmentId || response.calendar.month!==month ||
            !Array.isArray(response.calendar.days))throw new Error("Invalid rental calendar response.");
        return response.calendar;
    },[]);
    const getEquipmentSchedule=React.useCallback(async(equipmentId:number,date:string,signal?:AbortSignal)=>{
        const response=await rentalRequest({action:"get_staff_equipment_schedule",equipmentId,date},signal);
        if(!response.schedule || response.schedule.equipmentId!==equipmentId || response.schedule.date!==date ||
            !Array.isArray(response.schedule.bookings))throw new Error("Invalid rental schedule response.");
        return response.schedule;
    },[]);
    // Read-only booking availability for a date range: the same check_availability Lambda
    // check used by the Manager Branch Rental Equipment List, scoped to the Staff's branch.
    const checkAvailability=React.useCallback(async(startDate:string,endDate:string):Promise<RentalAvailability[]>=>{
        if(!startDate||!endDate||endDate<startDate)throw new Error("Select a valid rental date range.");
        const result=await rentalRequest({action:"check_availability",start_date:startDate,end_date:endDate});
        if(!Array.isArray(result.availability))throw new Error("Availability data was not returned.");
        return result.availability
            .filter((v: unknown): v is {equipmentId: number; availableUnits: number; reservedUnits?: number} => Boolean(v && typeof v === "object"))
            .map((v) => ({equipmentId: Number(v.equipmentId), availableUnits: nonnegativeInteger(v.availableUnits),
                reservedUnits: nonnegativeInteger(v.reservedUnits)}))
            .filter(v => Number.isSafeInteger(v.equipmentId) && v.equipmentId > 0);
    },[]);
    return { equipment, allocations, activity, pendingReceipts, maintenanceTasks, missingReports,
        loading, refreshing, saving, error, connected, refresh, act, actBooking, actStock, getEquipmentSchedule, getEquipmentCalendar,
        checkAvailability };
}