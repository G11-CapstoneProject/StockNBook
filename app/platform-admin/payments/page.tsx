"use client";

import { useEffect, useMemo, useState } from "react";
import PlatformAdminSidebar from "../dashboard/PlatformAdminSidebar";
import { Check, Eye, FileImage } from "lucide-react";
import {
    AdminHeader,
    AdminPageShell,
    AdminSection,
    AvatarBadge,
    Card,
    GhostButton,
    Modal,
    PlanBadge,
    PrimaryButton,
    SearchInput,
    SelectFilter,
    StatusPill,
} from "../_components/AdminUI";
import { SkeletonBlock, TableSkeleton } from "@/components/loading/ModuleSkeletons";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Plan = "Starter" | "Business" | "Enterprise" | string;
type PaymentStatus = "PENDING" | "APPROVED" | "REJECTED";
type ReviewAction = "approve" | "reject" | null;

interface Payment {
    id: string;
    storeName: string;
    ownerEmail: string;
    requestedPlan: Plan;
    amount: number;
    referenceNumber: string;
    paymentDate: string;
    submittedAt: string;
    status: PaymentStatus;
    proofFileName: string;
    rejectionReason?: string;
    initials: string;
    hasReceipt: boolean;
}

const REJECTION_REASONS = [
    "Payment not found",
    "Incorrect amount",
    "Invalid reference number",
    "Duplicate reference number",
    "Unclear payment proof",
    "Payment details do not match",
    "Other"
];

const STATUS_TONE: Record<PaymentStatus, "gold" | "green" | "red"> = {
    PENDING: "gold",
    APPROVED: "green",
    REJECTED: "red",
};

function formatDateTime(iso: string) {
    if (!iso) return "N/A";
    return new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function hoursPending(iso: string) {
    if (!iso) return 0;
    return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60));
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function PaymentsPage() {
    const [payments, setPayments] = useState<Payment[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("PENDING");
    const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
    const [reviewAction, setReviewAction] = useState<ReviewAction>(null);
    const [rejectionReason, setRejectionReason] = useState("");

    // The endpoint that proxies to your lambda-subscription-admin
    const API_ENDPOINT = "/api/subscription-admin";

    const fetchPayments = async () => {
        setIsLoading(true);
        try {
            const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present");
            const res = await fetch(API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ action: "list_payment_submissions", status: "ALL" })
            });
            const data = await res.json();

            if (data.payments) {
                const mappedData: Payment[] = data.payments.map((p: any) => ({
                    id: p.payment_submission_id,
                    storeName: p.store_name_snapshot,
                    ownerEmail: p.owner_email || "Owner",
                    requestedPlan: p.requested_plan_name_snapshot,
                    amount: Number(p.amount_submitted),
                    referenceNumber: p.reference_number,
                    paymentDate: p.payment_date ? new Date(p.payment_date).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" }) : "N/A",
                    submittedAt: p.submitted_at,
                    status: p.status,
                    proofFileName: p.has_receipt ? "View GCash Receipt" : "GCash Receipt",
                    hasReceipt: Boolean(p.has_receipt),
                    initials: (p.store_name_snapshot || "ST").substring(0, 2).toUpperCase(),
                    rejectionReason: p.rejection_reason
                }));
                setPayments(mappedData);
            }
        } catch (error) {
            console.error("Failed to load payments", error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchPayments();
    }, []);

    const filtered = useMemo(() => {
        return payments.filter((p) => {
            const matchesQuery =
                p.storeName.toLowerCase().includes(query.toLowerCase()) || p.referenceNumber.includes(query);
            const matchesStatus = statusFilter === "ALL" || p.status === statusFilter;
            return matchesQuery && matchesStatus;
        });
    }, [payments, query, statusFilter]);

    const pendingCount = payments.filter((p) => p.status === "PENDING").length;

    function openPaymentReview(payment: Payment) {
        setSelectedPayment(payment);
        setReviewAction(null);
        setRejectionReason("");
    }

    function closePaymentReview() {
        setSelectedPayment(null);
        setReviewAction(null);
        setRejectionReason("");
    }

    async function openSecureReceipt(payment: Payment) {
        // Open a tab in the user's click gesture (before the async request),
        // otherwise browser popup blockers can prevent the preview.
        const preview = window.open("", "_blank");
        if (preview) {
            preview.opener = null;
            preview.document.title = "GCash Receipt";
            preview.document.body.textContent = "Loading receipt securely...";
        }
        try {
            const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present");
            const res = await fetch(API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    action: "get_subscription_receipt",
                    payment_submission_id: payment.id,
                }),
                cache: "no-store",
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Unable to open the receipt.");
            if (!["image/png", "image/jpeg", "image/webp"].includes(data.mime_type) ||
                typeof data.receipt_base64 !== "string") {
                throw new Error("Invalid receipt returned by the server.");
            }
            const binary = atob(data.receipt_base64);
            const bytes = new Uint8Array(binary.length);
            for (let index = 0; index < binary.length; index += 1) {
                bytes[index] = binary.charCodeAt(index);
            }
            const url = URL.createObjectURL(new Blob([bytes], { type: data.mime_type }));
            if (preview && !preview.closed) {
                preview.location.replace(url);
                window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
            } else {
                const link = document.createElement("a");
                link.href = url;
                link.download = `subscription-receipt-${payment.id}`;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
            }
        } catch (error) {
            if (preview && !preview.closed) preview.close();
            window.alert(error instanceof Error ? error.message : "Unable to open the receipt.");
        }
    }

    async function confirmApproval() {
        if (!selectedPayment || selectedPayment.status !== "PENDING") return;
        try {
            const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present");
            const res = await fetch(API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                    action: "approve_payment_submission",
                    payment_submission_id: selectedPayment.id
                })
            });

            if (res.ok) {
                await fetchPayments();
                closePaymentReview();
            } else {
                const err = await res.json();
                alert(`Approval failed: ${err.message || 'Unknown error'}`);
            }
        } catch (error) {
            console.error(error);
        }
    }

    async function confirmRejection() {
        if (!selectedPayment || selectedPayment.status !== "PENDING" || !rejectionReason) return;
        try {
            const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present");
            const res = await fetch(API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                    action: "reject_payment_submission",
                    payment_submission_id: selectedPayment.id,
                    rejection_reason: rejectionReason
                })
            });

            if (res.ok) {
                await fetchPayments();
                closePaymentReview();
            } else {
                const err = await res.json();
                alert(`Rejection failed: ${err.message || 'Unknown error'}`);
            }
        } catch (error) {
            console.error(error);
        }
    }

    return (
        <div className="flex min-h-screen bg-[#FFFDF8] font-sans text-[#1A1220]">
            <PlatformAdminSidebar onOpenSettings={() => {}} />

            <AdminPageShell>
                <AdminHeader title="Payments" subtitle="Verify GCash proof before approving a plan" />

                <AdminSection>
                    {/* Toolbar */}
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-[1_1_240px]">
                            <SearchInput
                                value={query}
                                onChange={setQuery}
                                placeholder="Search by store or reference number..."
                            />
                        </div>
                        <SelectFilter
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={["ALL", "PENDING", "APPROVED", "REJECTED"]}
                        />
                        <div className="ml-auto text-[11px]">
                            {isLoading ? <SkeletonBlock className="h-3 w-24" /> : <>
                                <span className="font-semibold text-[#A56607]">{pendingCount}</span>{" "}
                                <span className="text-[#8A7D92]">awaiting review</span>
                            </>}
                        </div>
                    </div>

                    {/* Table */}
                    <Card className="overflow-hidden p-0">
                        {isLoading ? (
                            <TableSkeleton bare rows={6} columns={6} label="Loading payments" />
                        ) : (
                            <table className="w-full text-left text-xs">
                                <thead>
                                <tr className="border-b border-[#EEE8F2] text-[10px] uppercase tracking-wide text-[#8A7D92]">
                                    <th className="px-5 py-3 font-semibold">Store</th>
                                    <th className="px-5 py-3 font-semibold">Plan / Amount</th>
                                    <th className="px-5 py-3 font-semibold">Reference no.</th>
                                    <th className="px-5 py-3 font-semibold">Submitted</th>
                                    <th className="px-5 py-3 font-semibold">Status</th>
                                    <th className="px-5 py-3 text-right font-semibold">Action</th>
                                </tr>
                                </thead>
                                <tbody>
                                {filtered.map((p) => {
                                    const stale = p.status === "PENDING" && hoursPending(p.submittedAt) > 24;
                                    return (
                                        <tr
                                            key={p.id}
                                            className="border-b border-[#F3EFE3] transition last:border-0 hover:bg-[#FAF8FF]"
                                        >
                                            <td className="px-5 py-4">
                                                <div className="flex items-center gap-3">
                                                    <AvatarBadge initials={p.initials} bg="bg-[#F1EBFF]" text="text-[#6D35D4]" />
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[13px] font-semibold leading-5 text-[#30243A]">
                                                            {p.storeName}
                                                        </p>
                                                        <p className="truncate text-[10px] font-medium text-[#806A8C]">{p.ownerEmail}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-5 py-4">
                                                <PlanBadge plan={p.requestedPlan as any} />
                                                <div className="mt-1 text-[10px] text-[#8A7D92]">
                                                    {"\u20B1"}
                                                    {p.amount.toLocaleString("en-PH")}
                                                </div>
                                            </td>
                                            <td className="px-5 py-4 font-mono text-[10px] text-[#4B3E55]">{p.referenceNumber}</td>
                                            <td className="px-5 py-4 text-[#4B3E55]">
                                                {formatDateTime(p.submittedAt)}
                                                {stale && <div className="text-[9px] text-[#C32F2F]">pending 24h+</div>}
                                            </td>
                                            <td className="px-5 py-4">
                                                <StatusPill label={p.status} tone={STATUS_TONE[p.status]} />
                                                {p.status === "REJECTED" && p.rejectionReason && (
                                                    <div className="mt-1 text-[9px] text-[#C32F2F]">{p.rejectionReason}</div>
                                                )}
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <PrimaryButton onClick={() => openPaymentReview(p)}>
                                                    <Eye size={13} /> Review
                                                </PrimaryButton>
                                            </td>
                                        </tr>
                                    );
                                })}
                                </tbody>
                            </table>
                        )}
                        {!isLoading && filtered.length === 0 && (
                            <div className="px-6 py-12 text-center text-xs text-[#B0A2BE]">
                                No payments match these filters.
                            </div>
                        )}
                    </Card>
                </AdminSection>
            </AdminPageShell>

            {selectedPayment && (
                <Modal
                    title="Review Payment"
                    subtitle={`${selectedPayment.storeName} (${selectedPayment.requestedPlan} Plan)`}
                    onClose={closePaymentReview}
                >
                    <div className="space-y-3 text-xs">
                        <p>
                            <span className="font-semibold text-[#8A7D92]">Reference Number:</span>{" "}
                            <strong className="text-[#1A1220]">{selectedPayment.referenceNumber}</strong>
                        </p>
                        <p>
                            <span className="font-semibold text-[#8A7D92]">Amount Submitted:</span>{" "}
                            <strong className="text-[#1A1220]">
                                {"\u20B1"}
                                {selectedPayment.amount}
                            </strong>
                        </p>
                        <p>
                            <span className="font-semibold text-[#8A7D92]">Payment Date:</span>{" "}
                            <strong className="text-[#1A1220]">{selectedPayment.paymentDate}</strong>
                        </p>

                        <div className="rounded-xl border border-dashed border-[#E6DDF0] bg-[#FAF8FF] p-4 text-center">
                            <FileImage size={24} className="mx-auto text-[#6D35D4]" />
                            <p className="mt-1 font-bold text-[#1A1220]">{selectedPayment.proofFileName}</p>
                            <p className="text-[10px] text-[#8A7D92]">GCash Receipt Proof</p>
                            {selectedPayment.hasReceipt && (
                                <button type="button" onClick={() => openSecureReceipt(selectedPayment)} className="mt-2 inline-flex rounded-lg bg-[#F1EBFF] px-3 py-1.5 text-[10px] font-semibold text-[#6D35D4]">Open receipt</button>
                            )}
                        </div>
                    </div>

                    {selectedPayment.status !== "PENDING" && (
                        <div className={`mt-6 rounded-xl p-4 ${selectedPayment.status === "APPROVED" ? "bg-[#E6F7EE]" : "bg-[#FFF0F0]"}`}>
                            <p className={`text-xs font-bold ${selectedPayment.status === "APPROVED" ? "text-[#16834A]" : "text-[#C32F2F]"}`}>
                                This payment has already been {selectedPayment.status.toLowerCase()}.
                            </p>
                        </div>
                    )}

                    {selectedPayment.status === "PENDING" && reviewAction === null && (
                        <div className="mt-6 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setReviewAction("reject")}
                                className="rounded-xl bg-[#FFF0F0] px-4 py-2 text-xs font-semibold text-[#C32F2F]"
                            >
                                Reject Payment
                            </button>
                            <button
                                type="button"
                                onClick={() => setReviewAction("approve")}
                                className="rounded-xl bg-[#16834A] px-4 py-2 text-xs font-semibold text-white"
                            >
                                Approve Payment
                            </button>
                        </div>
                    )}

                    {reviewAction === "approve" && (
                        <div className="mt-6 rounded-xl bg-[#E6F7EE] p-4">
                            <p className="text-xs font-bold text-[#16834A]">Confirm Plan Activation?</p>
                            <div className="mt-3 flex justify-end gap-2">
                                <GhostButton onClick={() => setReviewAction(null)}>Cancel</GhostButton>
                                <button
                                    type="button"
                                    onClick={confirmApproval}
                                    className="rounded-lg bg-[#16834A] px-3 py-1.5 text-xs font-semibold text-white"
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <Check size={13} /> Confirm
                                  </span>
                                </button>
                            </div>
                        </div>
                    )}

                    {reviewAction === "reject" && (
                        <div className="mt-6 space-y-3 rounded-xl bg-[#FFF0F0] p-4">
                            <p className="text-xs font-bold text-[#C32F2F]">Select Rejection Reason</p>
                            <select
                                value={rejectionReason}
                                onChange={(e) => setRejectionReason(e.target.value)}
                                className="w-full rounded-lg border border-[#E6DDF0] bg-white p-2 text-xs outline-none"
                            >
                                <option value="">Select reason...</option>
                                {REJECTION_REASONS.map((r) => (
                                    <option key={r} value={r}>
                                        {r}
                                    </option>
                                ))}
                            </select>
                            <div className="flex justify-end gap-2">
                                <GhostButton onClick={() => setReviewAction(null)}>Cancel</GhostButton>
                                <button
                                    type="button"
                                    disabled={!rejectionReason}
                                    onClick={confirmRejection}
                                    className="rounded-lg bg-[#C32F2F] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                    Confirm Rejection
                                </button>
                            </div>
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
}