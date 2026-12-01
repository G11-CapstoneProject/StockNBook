"use client";

import { Boxes, CheckCircle2, CircleOff, Download, RefreshCw, Search, XCircle } from "lucide-react";
import { ModuleSkeleton } from "@/components/loading/ModuleSkeletons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    getToken,
    downloadPackagesPdf,
    formatText,
    getPackageCategory,
    buildPackageSelectableItems,
    PACKAGE_CATEGORY_OPTIONS,
    Card,
    PackageCard,
    PackageSummaryCard,
    EmptyState,
    PackageFormModal,
    usePackageForm,
    type PackageCategory,
    type PackageItem,
    type Product,
} from "./_shared";

function formatCurrentDateTime(value: Date) {
    const dateLabel = value.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
    });

    const timeLabel = value
        .toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
        })
        .toLowerCase();

    return `${dateLabel} | ${timeLabel}`;
}

type PackageConfirmation = {
    action: "add" | "edit" | "delete";
    packageName: string;
};

type PackageToast = {
    title: string;
    message: string;
    type: "success" | "error";
};

// Native dialog provides modal focus containment and Escape handling, styled
// to match StockNBook rather than the browser's built-in confirmation prompt.
function PackageConfirmationDialog({ confirmation, onResolve }: {
    confirmation: PackageConfirmation;
    onResolve: (confirmed: boolean) => void;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const isDelete = confirmation.action === "delete";
    const isAdd = confirmation.action === "add";

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        return () => { if (dialog.open) dialog.close(); };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="package-confirmation-title"
            aria-describedby="package-confirmation-description"
            onCancel={(event) => { event.preventDefault(); onResolve(false); }}
            className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border-0 bg-white p-5 font-sans shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm sm:p-6"
        >
            <div className="mb-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h3 id="package-confirmation-title" className="text-[19px] font-bold text-[#1A1220]">
                        {isDelete ? "Delete Package" : isAdd ? "Add Package" : "Update Package"}
                    </h3>
                    <p id="package-confirmation-description" className="mt-1 break-words text-sm text-[#6A5D6F]">
                        {isDelete
                            ? <>Are you sure you want to delete <span className="font-semibold text-[#1A1220]">{confirmation.packageName}</span>? This action cannot be undone.</>
                            : isAdd ? "Are you sure you want to add this package?" : "Are you sure you want to save this package?"}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => onResolve(false)}
                    aria-label="Close package confirmation"
                    className="shrink-0 text-[#9B8AAA] hover:text-[#1A1220]"
                >
                    ✕
                </button>
            </div>

            <div className="mt-4 flex justify-end gap-2">
                <button
                    type="button"
                    autoFocus
                    onClick={() => onResolve(false)}
                    className="rounded-xl border border-[#E6DDF0] bg-white px-4 py-2 text-sm font-medium text-[#6A5D6F] hover:bg-[#F7F1FF]"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={() => onResolve(true)}
                    className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${isDelete ? "bg-red-600 hover:bg-red-700" : "bg-[#2B174C] hover:bg-[#1B0D31]"}`}
                >
                    {isDelete ? "Delete Package" : isAdd ? "Add Package" : "Update Package"}
                </button>
            </div>
        </dialog>
    );
}

// Match the Staff POS notification position, size, appearance, and timeout.
function PackageNotification({ toast, onClose }: {
    toast: PackageToast | null;
    onClose: () => void;
}) {
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(onClose, 5600);
        return () => window.clearTimeout(timer);
    }, [toast, onClose]);

    if (!toast) return null;

    const isError = toast.type === "error";
    return (
        <div role={isError ? "alert" : "status"} aria-live={isError ? "assertive" : "polite"}
             className={`fixed bottom-5 right-5 z-[140] flex w-[min(360px,calc(100vw-2.5rem))] items-start gap-3 rounded-2xl border bg-white p-4 shadow-[0_18px_42px_rgba(43,23,76,0.22)] ${isError ? "border-[#F3C4C4]" : "border-[#BCE8CA]"}`}>
            <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${isError ? "bg-[#FEECEC] text-red-600" : "bg-[#E5F8EC] text-[#23834A]"}`}>
                {isError ? <XCircle size={20} strokeWidth={2.4} /> : <CheckCircle2 size={20} strokeWidth={2.4} />}
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#1A1220]">{toast.title}</p>
                <p className="mt-0.5 break-words text-xs leading-5 text-[#6A5D6F]">{toast.message}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Dismiss notification"
                    className="shrink-0 text-lg leading-none text-[#9B8AAA] transition hover:text-[#2B174C]">
                ×
            </button>
        </div>
    );
}

export default function ManagerPackages() {
    const [branchName, setBranchName] = useState("Branch");
    const [storeId, setStoreId] = useState<number | null>(null);
    const [branchId, setBranchId] = useState<number | null>(null);
    const [packages, setPackages] = useState<PackageItem[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [selectedCategory, setSelectedCategory] =
        useState<PackageCategory>("All");
    const [selectedStatus, setSelectedStatus] = useState<"All" | "Active" | "Inactive">("All");
    const [error, setError] = useState("");
    const [currentDateTime, setCurrentDateTime] = useState<Date | null>(null);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [confirmation, setConfirmation] = useState<PackageConfirmation | null>(null);
    const [toast, setToast] = useState<PackageToast | null>(null);
    const confirmResolver = useRef<((confirmed: boolean) => void) | null>(null);
    const deleteInFlight = useRef(false);

    const closeToast = useCallback(() => setToast(null), []);

    function requestConfirmation(action: PackageConfirmation["action"], packageName: string) {
        if (confirmResolver.current) return Promise.resolve(false);
        return new Promise<boolean>((resolve) => {
            confirmResolver.current = resolve;
            setConfirmation({ action, packageName });
        });
    }

    function resolveConfirmation(confirmed: boolean) {
        const resolve = confirmResolver.current;
        confirmResolver.current = null;
        setConfirmation(null);
        resolve?.(confirmed);
    }

    useEffect(() => () => {
        confirmResolver.current?.(false);
        confirmResolver.current = null;
    }, []);

    const form = usePackageForm(storeId, branchId, async () => {
        if (branchId) await fetchPackages(branchId);
    }, {
        confirmCreate: (packageName) => requestConfirmation("add", packageName),
        onCreated: (packageName) => setToast({
            type: "success",
            title: "Package added",
            message: `${formatText(packageName)} was added successfully.`,
        }),
        confirmUpdate: (packageName) => requestConfirmation("edit", packageName),
        onUpdated: (packageName) => setToast({
            type: "success",
            title: "Package updated",
            message: `${formatText(packageName)} was updated successfully.`,
        }),
    });

    const packageProducts = useMemo(
        () => buildPackageSelectableItems(products, branchId),
        [products, branchId]
    );

    useEffect(() => {
        const updateDateTime = () => setCurrentDateTime(new Date());

        updateDateTime();
        const timer = window.setInterval(updateDateTime, 30_000);

        return () => {
            window.clearInterval(timer);
        };
    }, []);

    useEffect(() => {
        const savedBranchName =
            sessionStorage.getItem("branch_name") ||
            sessionStorage.getItem("store_name") ||
            "Branch";
        const savedStoreId = sessionStorage.getItem("store_id");
        const savedBranchId =
            sessionStorage.getItem("branch_id") ||
            sessionStorage.getItem("manager_branch_id");

        setBranchName(savedBranchName);

        if (savedStoreId) {
            const store = Number(savedStoreId);
            const branch = savedBranchId ? Number(savedBranchId) : null;

            setStoreId(store);
            setBranchId(branch);

            void fetchProducts(store, branch);

            if (branch) {
                void fetchPackages(branch);
            } else {
                setLoading(false);
                setError("Missing branch_id. Please check sessionStorage setup.");
            }
        } else {
            setLoading(false);
        }
    }, []);

    async function fetchPackages(branch_id: number) {
        try {
            const res = await fetch("/api/packages", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${getToken()}`,
                },
                body: JSON.stringify({ action: "get_packages", branch_id }),
            });

            const data = await res.json();
            setPackages(Array.isArray(data.packages) ? data.packages : []);
        } catch {
            setPackages([]);
        } finally {
            setLoading(false);
        }
    }

    async function fetchProducts(store_id: number, branch_id?: number | null) {
        try {
            const res = await fetch("/api/products", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${getToken()}`,
                },
                body: JSON.stringify({
                    action: "get_products",
                    store_id,
                    ...(branch_id ? { branch_id } : {}),
                }),
            });

            const data = await res.json();
            setProducts(Array.isArray(data.products) ? data.products : []);
        } catch {
            setProducts([]);
        }
    }

    async function handleRefresh() {
        setIsRefreshing(true);

        try {
            await Promise.all([
                storeId ? fetchProducts(storeId, branchId) : Promise.resolve(),
                branchId ? fetchPackages(branchId) : Promise.resolve(),
            ]);
        } finally {
            setIsRefreshing(false);
        }
    }

    async function handleDelete(pkg: PackageItem) {
        if (deleteInFlight.current) return;
        deleteInFlight.current = true;
        const packageName = formatText(pkg.name);

        try {
            if (!(await requestConfirmation("delete", packageName))) return;
            const deletedId = await form.handleDelete(pkg.id, {
                confirmed: true,
                onError: (message) => setToast({
                    type: "error",
                    title: "Unable to delete package",
                    message,
                }),
            });

            if (deletedId) {
                setPackages((prev) => prev.filter((item) => item.id !== deletedId));
                setToast({
                    type: "success",
                    title: "Package deleted",
                    message: `${packageName} was deleted successfully.`,
                });
            }
        } finally {
            deleteInFlight.current = false;
        }
    }

    const filteredPackages = useMemo(() => {
        const query = search.trim().toLowerCase();

        return packages.filter((pkg) => {
            const matchesSearch =
                !query ||
                pkg.name.toLowerCase().includes(query) ||
                (pkg.description || "").toLowerCase().includes(query) ||
                (pkg.duration || "").toLowerCase().includes(query) ||
                pkg.status.toLowerCase().includes(query);

            const matchesCategory =
                selectedCategory === "All" ||
                getPackageCategory(pkg) === selectedCategory;
            const matchesStatus = selectedStatus === "All" ||
                String(pkg.status || "").toLowerCase() === selectedStatus.toLowerCase();

            return matchesSearch && matchesCategory && matchesStatus;
        });
    }, [packages, search, selectedCategory, selectedStatus]);

    const totalPackages = packages.length;
    const activePackages = packages.filter((pkg) => String(pkg.status || "").toLowerCase() === "active").length;
    const inactivePackages = packages.filter((pkg) => String(pkg.status || "").toLowerCase() === "inactive").length;

    return (
        <>
            <header className="sticky top-0 z-20 shrink-0 border-b border-[#E9E0EF] bg-[#FFFDF8]/95 font-sans backdrop-blur">
                <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-4 px-6 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <h1 className="text-[25px] font-bold text-[#1A1220]">
                            Packages
                        </h1>

                        <span
                            title={branchName}
                            className="max-w-[220px] truncate rounded-lg bg-[#EFE8F8] px-3.5 py-1.5 text-sm font-medium text-[#4E2C66]"
                        >
                            {branchName}
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-[42px] items-center rounded-xl border border-[#E6DDF0] bg-white px-3.5 text-sm font-semibold text-[#2B174C] shadow-sm">
                            {currentDateTime
                                ? formatCurrentDateTime(currentDateTime)
                                : "Loading date..."}
                        </span>

                        <button
                            type="button"
                            onClick={() => void handleRefresh()}
                            disabled={isRefreshing}
                            aria-label="Refresh packages"
                            title="Refresh packages"
                            className="inline-flex h-[42px] items-center gap-2 rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <RefreshCw
                                size={16}
                                className={isRefreshing ? "animate-spin" : ""}
                            />
                            Refresh
                        </button>
                    </div>
                </div>
            </header>

            <section className="flex flex-1 flex-col px-6 py-4 font-sans lg:min-h-[490px]">
                <div className="flex flex-1 flex-col gap-3 lg:min-h-0">
                    <div className="grid shrink-0 gap-3 md:grid-cols-3">
                        <PackageSummaryCard title="Total Packages" value={totalPackages}
                                            detail="Packages in your assigned branch"
                                            icon={<Boxes size={20} />} iconClassName="bg-[#F0E9FF] text-[#5A35A5]" />
                        <PackageSummaryCard title="Active Packages" value={activePackages}
                                            detail="Available for customer booking"
                                            icon={<CheckCircle2 size={20} />} iconClassName="bg-[#E7F7ED] text-[#168447]" />
                        <PackageSummaryCard title="Inactive Packages" value={inactivePackages}
                                            detail="Not currently available"
                                            icon={<CircleOff size={20} />} iconClassName="bg-[#FFF1E5] text-[#C9781B]" />
                    </div>

                    <Card className="flex min-h-[280px] flex-1 flex-col">
                        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                            <h2 className="text-[16px] font-bold text-[#1A1220]">Branch Package List</h2>
                            <button
                                type="button"
                                onClick={() => void downloadPackagesPdf(filteredPackages, {
                                    scopeLabel: branchName,
                                    branchNameForPackage: () => branchName,
                                    fileName: `stocknbook-packages-branch-${branchId || "assigned"}.pdf`,
                                }).catch((reason) => alert(reason instanceof Error ? reason.message : "Unable to download package PDF."))}
                                disabled={loading || filteredPackages.length === 0}
                                className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#E3D8EA] bg-white text-[#5A35A5] shadow-sm transition hover:bg-[#F7F1FF] disabled:cursor-not-allowed disabled:opacity-50"
                                title="Download all matching branch packages as PDF"
                                aria-label="Download all matching branch packages as PDF"
                            >
                                <Download size={18} />
                            </button>
                        </div>

                        <div className="relative z-10 mb-5 grid shrink-0 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_190px_160px_170px]">
                            <div className="relative min-w-0">
                                <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#9B8AAA]" />
                                <input
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search packages..."
                                    className="h-[42px] w-full rounded-xl border border-[#E3D8EA] bg-white px-4 pl-10 text-sm text-[#1A1220] outline-none shadow-sm placeholder:text-[#9B8AAA] focus:border-[#2B174C]"
                                />
                            </div>
                            <select
                                aria-label="Filter packages by category"
                                value={selectedCategory}
                                onChange={(event) => setSelectedCategory(event.target.value as PackageCategory)}
                                className="h-[42px] min-w-0 w-full rounded-xl border border-[#E3D8EA] bg-white px-3 text-sm font-medium text-[#2B174C] outline-none shadow-sm focus:border-[#2B174C]"
                            >
                                {PACKAGE_CATEGORY_OPTIONS.map((category) => (
                                    <option key={category} value={category}>{category === "All" ? "All Categories" : category}</option>
                                ))}
                            </select>
                            <select
                                aria-label="Filter packages by status"
                                value={selectedStatus}
                                onChange={(event) => setSelectedStatus(event.target.value as "All" | "Active" | "Inactive")}
                                className="h-[42px] min-w-0 w-full rounded-xl border border-[#E3D8EA] bg-white px-3 text-sm font-medium text-[#2B174C] outline-none shadow-sm focus:border-[#2B174C]"
                            >
                                <option value="All">All Status</option>
                                <option value="Active">Active</option>
                                <option value="Inactive">Inactive</option>
                            </select>
                            <button type="button" onClick={form.openAdd}
                                    className="inline-flex h-[42px] items-center justify-center rounded-xl bg-[#2B174C] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B0D31]">
                                + Add Package
                            </button>
                        </div>


                        {error && (
                            <div className="mb-3 rounded-xl border border-[#F3C4C4] bg-[#FFF2F2] px-3 py-2.5 text-xs font-medium text-[#9B1C1C]">
                                {error}
                            </div>
                        )}

                        <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain lg:p-1">
                            {loading && packages.length === 0 ? (
                                <ModuleSkeleton variant="packages" />
                            ) : filteredPackages.length === 0 ? (
                                <EmptyState
                                    title={search || selectedCategory !== "All" || selectedStatus !== "All"
                                        ? "No matching packages."
                                        : "No packages yet."}
                                    detail={search || selectedCategory !== "All" || selectedStatus !== "All"
                                        ? "Try different search, category, or status filters."
                                        : "Create your first package using inventory items and discounts."}
                                />
                            ) : (
                                <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                    {filteredPackages.map((pkg, index) => (
                                        <PackageCard
                                            key={pkg.id}
                                            pkg={{
                                                ...pkg,
                                                name: formatText(pkg.name),
                                                description: formatText(
                                                    pkg.description || "No description"
                                                ),
                                            }}
                                            canManage
                                            branchName={branchName}
                                            onEdit={() => form.openEdit(pkg)}
                                            onDelete={() => void handleDelete(pkg)}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    </Card>
                </div>
            </section>

            <PackageFormModal
                show={form.showForm}
                editingId={form.editingId}
                error={form.error}
                submitting={form.submitting}
                name={form.name}
                setName={form.setName}
                description={form.description}
                setDescription={form.setDescription}
                category={form.category}
                setCategory={form.setCategory}
                duration={form.duration}
                setDuration={form.setDuration}
                status={form.status}
                setStatus={form.setStatus}
                discountType={form.discountType}
                setDiscountType={form.setDiscountType}
                discountValue={form.discountValue}
                setDiscountValue={form.setDiscountValue}
                downPaymentAmount={form.downPaymentAmount}
                setDownPaymentAmount={form.setDownPaymentAmount}
                inclusions={form.inclusions}
                products={packageProducts}
                storeId={storeId}
                branchId={branchId}
                selectedProductId={form.selectedProductId}
                setSelectedProductId={form.setSelectedProductId}
                inclusionQty={form.inclusionQty}
                setInclusionQty={form.setInclusionQty}
                originalValue={form.originalValue}
                packagePrice={form.packagePrice}
                onAddInclusion={() => form.addInclusion(packageProducts)}
                onAdjustInclusion={form.adjustInclusion}
                onSetInclusionQuantity={form.setInclusionQuantity}
                managerDirectQuantityInput
                onRemoveInclusion={form.removeInclusion}
                onSubmit={form.handleSubmit}
                onClose={() => {
                    if (form.submitting) return;
                    form.reset();
                    form.setShowForm(false);
                }}
            />

            {confirmation && (
                <PackageConfirmationDialog
                    confirmation={confirmation}
                    onResolve={resolveConfirmation}
                />
            )}
            <PackageNotification toast={toast} onClose={closeToast} />
        </>
    );
}