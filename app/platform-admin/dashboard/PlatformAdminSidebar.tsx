"use client";
import { announceSessionChange, clearBrowserAccount } from "@/hooks/useCurrentUser";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lora } from "next/font/google";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
    CreditCard,
    LayoutDashboard,
    LogOut,
    Menu,
    X,
    Package,
    ReceiptText,
    Settings,
    Users,
} from "lucide-react";

const lora = Lora({
    subsets: ["latin"],
    weight: ["600", "700"],
});

interface SidebarProps {
    onOpenSettings?: () => void;
}

type AdminNavItem = {
    label: string;
    href: string;
    icon: LucideIcon;
    exact?: boolean;
};

function isCurrentPath(pathname: string, href: string, exact = false) {
    if (exact) {
        return pathname === href;
    }

    return pathname === href || pathname.startsWith(`${href}/`);
}

function NavItem({
                     item,
                     pathname,
                 }: {
    item: AdminNavItem;
    pathname: string;
}) {
    const Icon = item.icon;
    const active = isCurrentPath(pathname, item.href, item.exact);

    return (
        <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[11px] font-medium leading-none transition-colors duration-150 ${
                active
                    ? "bg-[#5634BF] text-white shadow-[0_5px_12px_rgba(41,15,104,0.30)] hover:bg-[#633BCE]"
                    : "text-white/70 hover:bg-white/[0.09] hover:text-white"
            }`}
        >
            <Icon
                size={14}
                strokeWidth={active ? 2.2 : 1.85}
                className={`shrink-0 transition-colors duration-150 ${
                    active
                        ? "text-[#E8C15B] drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
                        : "text-white/65 group-hover:text-[#E8C15B]"
                }`}
            />

            <span className="truncate">{item.label}</span>
        </Link>
    );
}

function SidebarSection({
                            label,
                            children,
                        }: {
    label: string;
    children: ReactNode;
}) {
    return (
        <section className="mt-3.5">
            <p className="mb-1.5 px-2.5 text-[8px] font-semibold uppercase tracking-[0.19em] text-white/40">
                {label}
            </p>

            <div className="space-y-0.5">{children}</div>
        </section>
    );
}

export default function PlatformAdminSidebar({ onOpenSettings }: SidebarProps) {
    const pathname = usePathname();
    const [logoFailed, setLogoFailed] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        if (!mobileMenuOpen) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMobileMenuOpen(false);
        };
        const desktopLayout = window.matchMedia("(min-width: 1024px)");
        const onDesktopResize = () => {
            if (desktopLayout.matches) setMobileMenuOpen(false);
        };
        window.addEventListener("keydown", onEscape);
        desktopLayout.addEventListener("change", onDesktopResize);
        return () => {
            document.body.style.overflow = previous;
            window.removeEventListener("keydown", onEscape);
            desktopLayout.removeEventListener("change", onDesktopResize);
        };
    }, [mobileMenuOpen]);

    // Logout asks for confirmation first, so a stray click cannot end the session.
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const logoutButtonRef = useRef<HTMLButtonElement>(null);
    const cancelLogoutRef = useRef<HTMLButtonElement>(null);

    const closeLogoutDialog = () => {
        if (loggingOut) return;
        setConfirmLogout(false);
        logoutButtonRef.current?.focus();
    };

    useEffect(() => {
        if (!confirmLogout) return;
        cancelLogoutRef.current?.focus();
        const onEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !loggingOut) {
                setConfirmLogout(false);
                logoutButtonRef.current?.focus();
            }
        };
        window.addEventListener("keydown", onEscape);
        return () => window.removeEventListener("keydown", onEscape);
    }, [confirmLogout, loggingOut]);

    async function handleLogout() {
        try {
            const response = await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                cache: "no-store",
                body: JSON.stringify({ action: "admin_logout" }),
            });

            if (!response.ok) {
                throw new Error("Admin logout failed");
            }
        } catch {
            window.alert("Unable to log out. Please try again.");
            return;
        }

        const sessionKeys = [
            "token",
            "stocknbook_session_present",
            "accessToken",
            "admin_token",
            "platform_admin_token",
            "user",
            "userData",
            "platformAdmin",
            "platform_admin",
            "role",
            "permissions",
            "profile",
            "stocknbook_user",
        ];

        sessionKeys.forEach((key) => {
            window.localStorage.removeItem(key);
            window.sessionStorage.removeItem(key);
        });

        clearBrowserAccount();
        announceSessionChange();
        window.location.replace("/");
    }

    async function confirmAndLogout() {
        setLoggingOut(true);
        try {
            await handleLogout();
        } finally {
            // Only reached on screen when logout failed; the dialog stays open to retry or cancel.
            setLoggingOut(false);
        }
    }

    const overviewItems: AdminNavItem[] = [
        {
            label: "Dashboard",
            href: "/platform-admin/dashboard",
            icon: LayoutDashboard,
            exact: true,
        },
    ];

    const managementItems: AdminNavItem[] = [
        { label: "Users", href: "/platform-admin/users", icon: Users },
        { label: "Plans", href: "/platform-admin/plans", icon: Package },
        { label: "Payments", href: "/platform-admin/payments", icon: CreditCard },
        {
            label: "Subscriptions",
            href: "/platform-admin/subscriptions",
            icon: ReceiptText,
        },
    ];

    return (
        <>
            <header className="fixed inset-x-0 top-0 z-[25] flex h-14 items-center gap-3 border-b border-[#422B64] bg-[#1E1035] px-3 text-white shadow-sm lg:hidden">
                <button
                    type="button"
                    aria-label="Open administrator navigation"
                    aria-expanded={mobileMenuOpen}
                    aria-controls="stocknbook-admin-navigation"
                    onClick={() => setMobileMenuOpen(true)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#E8C15B]"
                >
                    <Menu size={21}/>
                </button>
                <span className={`${lora.className} min-w-0 truncate text-[16px] font-bold tracking-[-0.045em]`}>Stock<span className="text-[#E2A61A]">N</span>Book · Admin</span>
            </header>
            {mobileMenuOpen && (
                <button
                    type="button"
                    aria-label="Close administrator navigation"
                    onClick={() => setMobileMenuOpen(false)}
                    className="fixed inset-0 z-[30] bg-[#140B24]/65 lg:hidden"
                />
            )}
            {/* Logout confirmation. Kept before the <aside> so the sidebar stays
                directly next to the page content (layout rule in globals.css). */}
            {confirmLogout && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 font-sans"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) closeLogoutDialog();
                    }}
                >
                    <div
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="admin-logout-dialog-title"
                        aria-describedby="admin-logout-dialog-message"
                        className="w-full max-w-md rounded-[20px] border border-[#E6DDF0] bg-white p-6 text-left shadow-2xl"
                    >
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3EBFF] text-[#6C3AD6]">
                                    <LogOut size={20}/>
                                </span>
                                <div className="min-w-0">
                                    <h2 id="admin-logout-dialog-title" className="text-lg font-bold text-[#1A1220]">
                                        Log out of StockNBook?
                                    </h2>
                                    <p id="admin-logout-dialog-message" className="mt-2 text-sm leading-6 text-[#7A6A84]">
                                        Are you sure you want to log out of the administrator console? You will need to sign in again to access it.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="Close"
                                disabled={loggingOut}
                                onClick={closeLogoutDialog}
                                className="shrink-0 rounded-lg p-1 text-[#7A6A84] hover:bg-[#F7F1FF] disabled:opacity-50"
                            >
                                <X size={18}/>
                            </button>
                        </div>
                        <div className="mt-6 flex justify-end gap-2">
                            <button
                                ref={cancelLogoutRef}
                                type="button"
                                disabled={loggingOut}
                                onClick={closeLogoutDialog}
                                className="rounded-xl border border-[#E6DDF0] px-4 py-2 text-sm font-semibold text-[#2B174C] hover:bg-[#F7F1FF] disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={loggingOut}
                                onClick={() => void confirmAndLogout()}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B174C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1B0D31] disabled:opacity-50"
                            >
                                <LogOut size={15}/>
                                {loggingOut ? "Logging out..." : "Log Out"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <aside
                id="stocknbook-admin-navigation"
                data-stocknbook-admin-sidebar
                aria-label="Platform administrator navigation"
                className={`fixed inset-y-0 left-0 z-[35] flex max-h-dvh w-[min(85vw,280px)] shrink-0 flex-col overflow-hidden bg-[#1E1035] font-sans text-white shadow-[2px_0_12px_rgba(19,8,44,0.10)] transition-transform duration-200 lg:sticky lg:top-0 lg:self-start lg:z-auto lg:h-dvh lg:w-[216px] lg:translate-x-0 ${mobileMenuOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible"}`}
            >
                <button
                    type="button"
                    aria-label="Close administrator navigation"
                    onClick={() => setMobileMenuOpen(false)}
                    className="absolute right-2 top-5 flex h-9 w-9 items-center justify-center rounded-md text-white/80 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#E8C15B] lg:hidden"
                >
                    <X size={19}/>
                </button>
                {/* StockNBook logo */}
                <div className="shrink-0 border-b border-white/[0.08] px-4 py-4">
                    <Link
                        href="/platform-admin/dashboard"
                        className="flex items-center gap-3 rounded-lg outline-none transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-[#E8C15B]"
                    >
                        {logoFailed ? (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E2A61A] text-[13px] font-extrabold tracking-[-0.08em] text-[#241142]">
                                SN
                            </div>
                        ) : (
                            <Image
                                src="/logo.png"
                                alt="StockNBook logo"
                                width={48}
                                height={48}
                                priority
                                onError={() => setLogoFailed(true)}
                                className="h-12 w-12 shrink-0 rounded-xl object-contain"
                            />
                        )}

                        <span
                            className={`${lora.className} block min-w-0 truncate text-[18px] font-bold leading-none tracking-[-0.045em]`}
                        >
                        <span className="text-white">Stock</span>
                        <span className="text-[#E2A61A]">N</span>
                        <span className="text-white">Book</span>
                    </span>
                    </Link>
                </div>

                {/* Console identity */}
                <div className="shrink-0 border-b border-white/[0.08] px-4 py-4">
                    <div className="min-w-0">
                        <p className="w-full whitespace-normal break-words text-[15px] font-extrabold leading-snug tracking-[-0.02em] text-white [overflow-wrap:anywhere]">
                            Platform Admin
                        </p>

                        <p className="mt-1.5 w-full whitespace-normal break-words text-[11px] font-semibold leading-snug text-white [overflow-wrap:anywhere]">
                            System Console
                        </p>

                        <span className="mt-1.5 inline-flex rounded-md bg-[#B77D1B] px-2.5 py-0.5 text-[8px] font-semibold leading-none text-white shadow-sm">
                        Admin
                    </span>
                    </div>
                </div>

                {/* Navigation */}
                <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 [scrollbar-color:rgba(255,255,255,0.22)_transparent] [scrollbar-width:thin]" onClickCapture={() => setMobileMenuOpen(false)}>
                    <SidebarSection label="Overview">
                        {overviewItems.map((item) => (
                            <NavItem key={item.href} item={item} pathname={pathname} />
                        ))}
                    </SidebarSection>

                    <SidebarSection label="Management">
                        {managementItems.map((item) => (
                            <NavItem key={item.href} item={item} pathname={pathname} />
                        ))}
                    </SidebarSection>

                    {/* Settings and Logout */}
                    <SidebarSection label="System">
                        <button
                            type="button"
                            onClick={onOpenSettings}
                            className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[11px] font-medium leading-none text-white/70 transition-colors duration-150 hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C15B]"
                        >
                            <Settings
                                size={14}
                                strokeWidth={1.85}
                                className="shrink-0 text-white/65 transition-colors duration-150 group-hover:text-[#E8C15B]"
                            />

                            <span>Settings</span>
                        </button>

                        <button
                            ref={logoutButtonRef}
                            type="button"
                            onClick={() => setConfirmLogout(true)}
                            className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[11px] font-medium leading-none text-white/75 transition-colors duration-150 hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C15B]"
                        >
                            <LogOut
                                size={14}
                                strokeWidth={1.85}
                                className="shrink-0 text-white/65 transition-colors duration-150 group-hover:text-[#E8C15B]"
                            />

                            <span>Logout</span>
                        </button>
                    </SidebarSection>
                </nav>
            </aside>
        </>
    );
}