"use client";

import type { ReactNode } from "react";

/*
 * StockNBook skeleton loading system.
 *
 * One look everywhere:
 *   - colour:     #EEE8F3 on white cards (white/10 only on the dark sidebar)
 *   - animation:  Tailwind animate-pulse (stopped for prefers-reduced-motion in globals.css)
 *   - radius:     rounded-lg for text lines, rounded-xl for icons, inputs and buttons
 *   - sizes:      the same heights and containers as the real content, so the
 *                 switch from skeleton to data does not shift the layout.
 *
 * Use these building blocks only while data is genuinely loading; keep the
 * existing empty and error states for after the request finishes.
 */

type ModuleSkeletonVariant =
    | "bookings"
    | "inventory"
    | "packages"
    | "pos"
    | "analytics"
    | "forecasting"
    | "reports"
    | "branches"
    | "team"
    | "subscription"
    | "settings";

/** A single skeleton placeholder (line, value, icon, input or button). */
export function SkeletonBlock({ className = "" }: { className?: string }) {
    return <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-[#EEE8F3] ${className}`} />;
}

const Pulse = SkeletonBlock;

/** Visually hidden text so screen readers announce what is loading. */
function LoadingLabel({ label }: { label: string }) {
    return <span className="sr-only">{label}</span>;
}

function CardShell({ children, className = "" }: { children: ReactNode; className?: string }) {
    return (
        <div className={`rounded-[16px] border border-[#E6DDF0] bg-white shadow-sm ${className}`}>
            {children}
        </div>
    );
}

function PanelHeading({ action = false }: { action?: boolean }) {
    return (
        <div className="flex items-start justify-between gap-3 border-b border-[#EEE8F3] px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
                <Pulse className="h-9 w-9 shrink-0 rounded-xl" />
                <div className="space-y-2">
                    <Pulse className="h-3.5 w-32" />
                    <Pulse className="h-2.5 w-48 max-w-[48vw]" />
                </div>
            </div>
            {action ? <Pulse className="h-8 w-24 shrink-0 rounded-xl" /> : null}
        </div>
    );
}

/** Same container as the standard KPI card: square icon, label, value and helper text. */
export function KpiCardSkeleton({ className = "", label = "Loading" }: { className?: string; label?: string }) {
    return (
        <div
            role="status"
            className={`flex min-h-[108px] min-w-0 w-full items-center gap-3 rounded-[16px] border border-[#E6DDF0] bg-white px-3.5 py-3 text-left shadow-sm ${className}`}
        >
            <LoadingLabel label={label} />
            <Pulse className="h-12 w-12 shrink-0 rounded-xl" />
            <span className="block min-w-0 flex-1 space-y-2">
                <Pulse className="h-3.5 w-32 max-w-full" />
                <Pulse className="h-6 w-24 max-w-full" />
                <Pulse className="h-2.5 w-40 max-w-full" />
            </span>
        </div>
    );
}

function MetricCards({ count = 4 }: { count?: number }) {
    return (
        <div className={`grid gap-3 ${count >= 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"}`}>
            {Array.from({ length: count }, (_, index) => (
                <KpiCardSkeleton key={index} />
            ))}
        </div>
    );
}

/** Search bar and filter controls. */
export function ToolbarSkeleton({ filters = 3 }: { filters?: number }) {
    return (
        <CardShell className="p-3">
            <div className="flex flex-wrap items-center gap-2.5">
                <Pulse className="h-10 min-w-[220px] flex-1 rounded-xl" />
                {Array.from({ length: filters }, (_, index) => (
                    <Pulse key={index} className="h-10 w-32 rounded-xl" />
                ))}
                <Pulse className="h-10 w-24 rounded-xl" />
            </div>
        </CardShell>
    );
}

/**
 * Table placeholder with a heading row and aligned rows/columns.
 * `bare` drops the card and panel heading, for use inside an existing table card.
 */
export function TableSkeleton({
                                  rows = 6,
                                  columns = 5,
                                  bare = false,
                                  label = "Loading table",
                              }: {
    rows?: number;
    columns?: number;
    bare?: boolean;
    label?: string;
}) {
    const template = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` };
    const body = (
        <div role="status" className="min-w-0">
            <LoadingLabel label={label} />
            <div className="border-b border-[#EEE8F3] bg-[#FBF9FD] px-4 py-3">
                <div className="grid gap-4" style={template}>
                    {Array.from({ length: columns }, (_, index) => (
                        <Pulse key={index} className="h-2.5 w-16 max-w-full" />
                    ))}
                </div>
            </div>
            <div className="divide-y divide-[#F0EAF4]">
                {Array.from({ length: rows }, (_, row) => (
                    <div key={row} className="grid items-center gap-4 px-4 py-3.5" style={template}>
                        {Array.from({ length: columns }, (_, column) => (
                            <div key={column} className="space-y-1.5">
                                <Pulse className={`h-3 ${column === 0 ? "w-28" : column === columns - 1 ? "w-16" : "w-20"} max-w-full`} />
                                {column === 1 ? <Pulse className="h-2.5 w-24 max-w-full" /> : null}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );

    if (bare) return body;

    return (
        <CardShell className="overflow-hidden">
            <PanelHeading action />
            {body}
        </CardShell>
    );
}

/** Placeholder rows for an existing <tbody>, so the real table header and column widths stay in place. */
export function TableRowsSkeleton({
                                      rows = 5,
                                      columns,
                                      label = "Loading rows",
                                      cellClassName = "px-4 py-3.5",
                                      align = "left",
                                  }: {
    rows?: number;
    columns: number;
    label?: string;
    cellClassName?: string;
    align?: "left" | "center";
}) {
    const center = align === "center" ? "mx-auto" : "";
    return (
        <>
            {Array.from({ length: rows }, (_, row) => (
                <tr key={row} aria-hidden={row > 0 ? true : undefined} className="border-b border-[#F0EAF4] last:border-0">
                    {Array.from({ length: columns }, (_, column) => (
                        <td key={column} className={cellClassName}>
                            {row === 0 && column === 0 ? <LoadingLabel label={label} /> : null}
                            <Pulse className={`${center} h-3 ${column === 0 ? "w-24" : column === columns - 1 ? "w-14" : "w-[70%]"} max-w-full`} />
                            {column === 0 ? <Pulse className={`${center} mt-1.5 h-2.5 w-16 max-w-full`} /> : null}
                        </td>
                    ))}
                </tr>
            ))}
        </>
    );
}

/** Stacked rows (icon, two lines, trailing value) for lists, queues and dialog sections. */
export function ListSkeleton({
                                 rows = 4,
                                 label = "Loading",
                                 className = "",
                             }: {
    rows?: number;
    label?: string;
    className?: string;
}) {
    return (
        <div role="status" className={`space-y-2.5 ${className}`}>
            <LoadingLabel label={label} />
            {Array.from({ length: rows }, (_, index) => (
                <div key={index} className="flex items-center gap-3 rounded-xl border border-[#EEE8F3] bg-white p-3">
                    <Pulse className="h-10 w-10 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <Pulse className="h-3 w-2/5 max-w-[220px]" />
                        <Pulse className="h-2.5 w-3/5 max-w-[320px]" />
                    </div>
                    <Pulse className="h-3 w-14 shrink-0" />
                </div>
            ))}
        </div>
    );
}

/** A few text lines for small loading areas, such as a detail section inside a dialog. */
export function LinesSkeleton({
                                  lines = 3,
                                  label = "Loading",
                                  className = "",
                              }: {
    lines?: number;
    label?: string;
    className?: string;
}) {
    const widths = ["w-11/12", "w-4/5", "w-3/5", "w-2/3", "w-1/2"];
    return (
        <div role="status" className={`space-y-2 ${className}`}>
            <LoadingLabel label={label} />
            {Array.from({ length: lines }, (_, index) => (
                <Pulse key={index} className={`h-3 ${widths[index % widths.length]}`} />
            ))}
        </div>
    );
}

/** Form fields (label + input) and a submit button. */
export function FormSkeleton({
                                 fields = 4,
                                 label = "Loading form",
                                 className = "",
                                 button = true,
                             }: {
    fields?: number;
    label?: string;
    className?: string;
    /** Set to false inside dialogs that already render their own footer buttons. */
    button?: boolean;
}) {
    return (
        <div role="status" className={`space-y-4 ${className}`}>
            <LoadingLabel label={label} />
            {Array.from({ length: fields }, (_, index) => (
                <div key={index} className="space-y-2">
                    <Pulse className="h-3 w-28" />
                    <Pulse className="h-[42px] w-full rounded-xl" />
                </div>
            ))}
            {button ? <Pulse className="h-[42px] w-36 rounded-xl" /> : null}
        </div>
    );
}

/** The plotting area of a chart card (bars and grid lines), sized by the caller. */
export function ChartAreaSkeleton({
                                      className = "h-[210px]",
                                      label = "Loading chart",
                                  }: {
    className?: string;
    label?: string;
}) {
    return (
        <div role="status" className={`relative overflow-hidden rounded-xl border border-[#F0EAF4] bg-[#FCFBFD] ${className}`}>
            <LoadingLabel label={label} />
            <div className="absolute inset-x-4 top-8 space-y-9" aria-hidden="true">
                {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="h-px bg-[#EEE8F3]" />
                ))}
            </div>
            <Pulse className="absolute bottom-9 left-[7%] h-[22%] w-[12%] rounded-b-none" />
            <Pulse className="absolute bottom-9 left-[24%] h-[45%] w-[12%] rounded-b-none" />
            <Pulse className="absolute bottom-9 left-[41%] h-[30%] w-[12%] rounded-b-none" />
            <Pulse className="absolute bottom-9 left-[58%] h-[60%] w-[12%] rounded-b-none" />
            <Pulse className="absolute bottom-9 left-[75%] h-[38%] w-[12%] rounded-b-none" />
        </div>
    );
}

/** Detail cards (heading with icon and status, detail lines, action buttons), e.g. branch cards. */
export function DetailCardsSkeleton({
                                        count = 4,
                                        className = "grid items-start gap-4 xl:grid-cols-2",
                                        label = "Loading",
                                    }: {
    count?: number;
    className?: string;
    label?: string;
}) {
    return (
        <div role="status" className={className}>
            <LoadingLabel label={label} />
            {Array.from({ length: count }, (_, index) => (
                <CardShell key={index} className="p-4">
                    <div className="flex items-center gap-3">
                        <Pulse className="h-10 w-10 shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1 space-y-2">
                            <Pulse className="h-4 w-2/5" />
                            <Pulse className="h-2.5 w-3/5" />
                        </div>
                        <Pulse className="h-6 w-16 shrink-0" />
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {Array.from({ length: 4 }, (_, line) => (
                            <div key={line} className="space-y-1.5">
                                <Pulse className="h-2.5 w-16" />
                                <Pulse className="h-3 w-4/5" />
                            </div>
                        ))}
                    </div>
                    <div className="mt-4 flex justify-end gap-2">
                        <Pulse className="h-9 w-20 rounded-xl" />
                        <Pulse className="h-9 w-20 rounded-xl" />
                    </div>
                </CardShell>
            ))}
        </div>
    );
}

/** Card grid (image, text lines, price and button), e.g. package cards. */
export function GridCardsSkeleton({ count = 8, label }: { count?: number; label?: string }) {
    return (
        <div role={label ? "status" : undefined} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {label ? <LoadingLabel label={label} /> : null}
            {Array.from({ length: count }, (_, index) => (
                <CardShell key={index} className="overflow-hidden p-4">
                    <Pulse className="h-28 w-full rounded-xl" />
                    <div className="mt-4 space-y-2">
                        <Pulse className="h-4 w-3/5" />
                        <Pulse className="h-3 w-4/5" />
                        <Pulse className="h-3 w-2/3" />
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                        <Pulse className="h-7 w-20" />
                        <Pulse className="h-8 w-20 rounded-xl" />
                    </div>
                </CardShell>
            ))}
        </div>
    );
}

function ChartSkeleton() {
    return (
        <CardShell className="min-h-[320px] overflow-hidden">
            <PanelHeading action />
            <div className="px-5 pb-5 pt-4">
                <ChartAreaSkeleton />
                <div className="mt-4 flex justify-center gap-4">
                    <Pulse className="h-3 w-20" />
                    <Pulse className="h-3 w-20" />
                    <Pulse className="h-3 w-20" />
                </div>
            </div>
        </CardShell>
    );
}

function DonutSkeleton() {
    return (
        <CardShell className="min-h-[300px] overflow-hidden">
            <PanelHeading />
            <div className="grid gap-6 p-5 md:grid-cols-[150px_minmax(0,1fr)] md:items-center">
                <div className="mx-auto h-36 w-36 animate-pulse rounded-full border-[24px] border-[#EEE8F3]" />
                <div className="space-y-4">
                    {Array.from({ length: 4 }, (_, index) => (
                        <div key={index} className="flex items-center gap-3">
                            <Pulse className="h-3 w-3 rounded-full" />
                            <Pulse className="h-3 flex-1" />
                            <Pulse className="h-3 w-10" />
                        </div>
                    ))}
                </div>
            </div>
        </CardShell>
    );
}

function ReportsSkeleton() {
    return (
        <div className="space-y-4" aria-hidden="true">
            <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
                {Array.from({ length: 6 }, (_, index) => (
                    <CardShell key={index} className="p-3.5">
                        <div className="flex items-center gap-2.5">
                            <Pulse className="h-9 w-9 rounded-xl" />
                            <div className="flex-1 space-y-2"><Pulse className="h-3 w-20" /><Pulse className="h-2.5 w-full" /></div>
                        </div>
                    </CardShell>
                ))}
            </div>
            <ToolbarSkeleton filters={4} />
            <TableSkeleton rows={7} columns={6} />
        </div>
    );
}

function POSSkeleton() {
    return (
        <div className="space-y-4" aria-hidden="true">
            <MetricCards count={3} />
            <div className="grid gap-3 xl:grid-cols-2">
                <TableSkeleton rows={7} columns={4} />
                <CardShell className="min-h-[520px] overflow-hidden">
                    <PanelHeading />
                    <div className="space-y-3 p-4">
                        {Array.from({ length: 4 }, (_, index) => (
                            <div key={index} className="flex items-center gap-3 rounded-xl border border-[#EEE8F3] p-3">
                                <Pulse className="h-10 w-10 rounded-xl" />
                                <div className="flex-1 space-y-2"><Pulse className="h-3 w-32" /><Pulse className="h-2.5 w-20" /></div>
                                <Pulse className="h-7 w-16" />
                            </div>
                        ))}
                        <div className="mt-6 space-y-3 border-t border-[#EEE8F3] pt-4">
                            <div className="flex justify-between"><Pulse className="h-3 w-24" /><Pulse className="h-4 w-20" /></div>
                            <div className="flex justify-between"><Pulse className="h-3 w-20" /><Pulse className="h-5 w-24" /></div>
                            <Pulse className="h-11 w-full rounded-xl" />
                        </div>
                    </div>
                </CardShell>
            </div>
            <TableSkeleton rows={5} columns={6} />
        </div>
    );
}

export function ModuleSkeleton({ variant, className = "" }: { variant: ModuleSkeletonVariant; className?: string }) {
    let content: ReactNode = null;

    switch (variant) {
        case "bookings":
            content = <><MetricCards count={4} /><ToolbarSkeleton filters={3} /><TableSkeleton rows={7} columns={6} /></>;
            break;
        case "inventory":
            content = <><MetricCards count={4} /><ToolbarSkeleton filters={3} /><TableSkeleton rows={7} columns={7} /></>;
            break;
        case "packages":
            content = <><MetricCards count={3} /><ToolbarSkeleton filters={2} /><GridCardsSkeleton count={8} /></>;
            break;
        case "pos":
            content = <POSSkeleton />;
            break;
        case "analytics":
            content = <><ToolbarSkeleton filters={3} /><MetricCards count={4} /><div className="grid gap-3 xl:grid-cols-2"><ChartSkeleton /><ChartSkeleton /><DonutSkeleton /><ChartSkeleton /></div></>;
            break;
        case "forecasting":
            content = <><MetricCards count={4} /><ToolbarSkeleton filters={2} /><div className="grid gap-3 xl:grid-cols-2"><ChartSkeleton /><TableSkeleton rows={5} columns={4} /></div></>;
            break;
        case "reports":
            content = <ReportsSkeleton />;
            break;
        case "branches":
            content = <><MetricCards count={4} /><ToolbarSkeleton filters={2} /><DetailCardsSkeleton count={4} /></>;
            break;
        case "team":
            content = <><MetricCards count={4} /><ToolbarSkeleton filters={2} /><TableSkeleton rows={7} columns={6} /></>;
            break;
        case "subscription":
            content = <><MetricCards count={3} /><div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]"><CardShell className="min-h-[360px] overflow-hidden"><PanelHeading /><div className="grid gap-3 p-4 sm:grid-cols-2">{Array.from({ length: 8 }, (_, i) => <Pulse key={i} className="h-11 w-full rounded-xl" />)}</div></CardShell><CardShell className="min-h-[360px] overflow-hidden"><PanelHeading /><div className="space-y-5 p-4">{Array.from({ length: 4 }, (_, i) => <div key={i}><div className="mb-2 flex justify-between"><Pulse className="h-3 w-28" /><Pulse className="h-3 w-16" /></div><Pulse className="h-2 w-full rounded-full" /></div>)}</div></CardShell></div><GridCardsSkeleton count={3} /></>;
            break;
        case "settings":
            content = <div className="grid gap-4 xl:grid-cols-2"><CardShell className="overflow-hidden"><PanelHeading /><FormSkeleton fields={3} className="p-4" /></CardShell><CardShell className="overflow-hidden"><PanelHeading /><div className="p-5"><Pulse className="mx-auto h-44 w-44 rounded-xl" /><Pulse className="mx-auto mt-5 h-3 w-48" /><Pulse className="mx-auto mt-3 h-10 w-28 rounded-xl" /></div></CardShell></div>;
            break;
    }

    return (
        <div className={`space-y-4 ${className}`} role="status" aria-busy="true">
            <LoadingLabel label={`Loading ${variant}`} />
            {content}
        </div>
    );
}

/** Module header placeholder with the same height as the real page header. */
function ModuleHeaderSkeleton() {
    return (
        <div className="border-b border-[#E9E0EF] bg-[#FFFDF8]/95">
            <div className="flex min-h-[72px] flex-col justify-center gap-2 px-6 py-3">
                <Pulse className="h-6 w-44 max-w-full" />
                <Pulse className="h-3 w-72 max-w-full" />
            </div>
        </div>
    );
}

export function ModulePageSkeleton({ variant }: { variant: ModuleSkeletonVariant }) {
    return (
        <>
            <ModuleHeaderSkeleton />
            <section className="px-6 py-5">
                <ModuleSkeleton variant={variant} />
            </section>
        </>
    );
}

/**
 * Whole-page placeholder used while the signed-in user is still being resolved and the
 * real sidebar cannot render yet: dark mobile bar, dark desktop sidebar and the content area.
 */
export function AppShellSkeleton({ children, label = "Loading page" }: { children?: ReactNode; label?: string }) {
    return (
        <div role="status" aria-busy="true" className="flex min-h-screen bg-[#FDFAF4] font-sans text-[#1A1220]">
            <LoadingLabel label={label} />
            <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[25] h-14 bg-[#1E1035] lg:hidden" />
            <aside aria-hidden="true" className="hidden w-[216px] shrink-0 bg-[#1E1035] p-5 lg:block">
                <span className="block h-10 w-36 animate-pulse rounded-lg bg-white/10" />
                <span className="mt-10 block space-y-3">
                    {Array.from({ length: 6 }, (_, index) => (
                        <span key={index} className="block h-9 animate-pulse rounded-lg bg-white/10" />
                    ))}
                </span>
            </aside>
            <div className="min-w-0 flex-1 pt-14 lg:pt-0">
                {children ?? (
                    <div aria-hidden="true">
                        <ModuleHeaderSkeleton />
                        <section className="space-y-4 px-6 py-5">
                            <MetricCards count={4} />
                            <TableSkeleton rows={6} columns={5} />
                        </section>
                    </div>
                )}
            </div>
        </div>
    );
}