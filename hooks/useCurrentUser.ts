"use client";

import { createElement, useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppShellSkeleton, ModulePageSkeleton } from "@/components/loading/ModuleSkeletons";

export type CurrentUser = {
    session_identity?: string;
    manager_email?: string;
    staff_email?: string;
    email?: string;
    role: "owner" | "manager" | "staff";
    store_id?: number | string;
    store_name?: string;
    store_slug?: string;
    owner_name?: string;
    branch_id?: number | string;
    branch_name?: string;
    manager_id?: number | string;
    manager_name?: string;
    staff_id?: number | string;
    staff_name?: string;
    permissions?: Record<string, boolean | string>;
};

const REFRESH_INTERVAL = 15000;
const SHARED_RESPONSE_TTL = 2_000;

type CurrentUserResponse = {
    ok: boolean;
    status: number;
    data: CurrentUser & { error?: string };
};

/*
 * useCurrentUser is mounted by the dashboard page, role sidebar, permission
 * gates, and role dashboard components. A ref inside the hook only protects a
 * single component instance, so several instances could still request
 * /api/current-user at the same time. Keep one module-level request/result so
 * all hook instances share the same network call during a render/focus burst.
 */
let sharedRequest: Promise<CurrentUserResponse> | null = null;
let sharedRequestToken = "";
let sharedResult: CurrentUserResponse | null = null;
let sharedResultToken = "";
let sharedResultAt = 0;

function getToken() {
    if (typeof window === "undefined") return "";
    sessionStorage.removeItem("token"); localStorage.removeItem("token");
    return sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
}

function getSessionUser(): CurrentUser | null {
    if (typeof window === "undefined") return null;

    const role = sessionStorage.getItem("role") as CurrentUser["role"] | null;

    if (!role) return null;

    let permissions: Record<string, boolean | string> = {};

    try {
        permissions = JSON.parse(sessionStorage.getItem("permissions") || "{}");
    } catch {
        permissions = {};
    }

    return {
        role,
        store_id: sessionStorage.getItem("store_id") || "",
        store_name: sessionStorage.getItem("store_name") || "",
        store_slug: sessionStorage.getItem("store_slug") || "",
        owner_name: sessionStorage.getItem("owner_name") || "",
        branch_id: sessionStorage.getItem("branch_id") || "",
        branch_name: sessionStorage.getItem("branch_name") || "",
        manager_id: sessionStorage.getItem("manager_id") || "",
        manager_name: sessionStorage.getItem("manager_name") || "",
        staff_id: sessionStorage.getItem("staff_id") || "",
        staff_name: sessionStorage.getItem("staff_name") || "",
        permissions,
    };
}

function syncUserToSession(user: CurrentUser) {
    if (typeof window === "undefined") return;

    for (const key of ["store_id","store_name","store_slug","stocknbook_store_name","business_name","slug","owner_name","branch_id","branch_name","manager_id","manager_name","manager_email","staff_id","staff_name","staff_email","permissions","packages_manage"]) {
        sessionStorage.removeItem(key); localStorage.removeItem(key);
    }
    sessionStorage.setItem("role", user.role || "");
    sessionStorage.setItem("stocknbook_session_present", user.session_identity || "present");
    sessionStorage.setItem("isLoggedIn", "true");

    if (user.store_id) sessionStorage.setItem("store_id", String(user.store_id));
    if (user.store_name) {
        sessionStorage.setItem("store_name", user.store_name);
        sessionStorage.setItem("stocknbook_store_name", user.store_name);
        sessionStorage.setItem("business_name", user.store_name);
    }
    if (user.store_slug) {
        sessionStorage.setItem("store_slug", user.store_slug);
        sessionStorage.setItem("slug", user.store_slug);
    }
    if (user.owner_name) sessionStorage.setItem("owner_name", user.owner_name);

    if (user.branch_id) sessionStorage.setItem("branch_id", String(user.branch_id));
    if (user.branch_name) sessionStorage.setItem("branch_name", user.branch_name);

    if (user.manager_id) sessionStorage.setItem("manager_id", String(user.manager_id));
    if (user.manager_name) sessionStorage.setItem("manager_name", user.manager_name);
    if (user.manager_email) sessionStorage.setItem("manager_email", user.manager_email);

    if (user.staff_id) sessionStorage.setItem("staff_id", String(user.staff_id));
    if (user.staff_name) sessionStorage.setItem("staff_name", user.staff_name);
    if (user.staff_email) sessionStorage.setItem("staff_email", user.staff_email);

    sessionStorage.setItem("permissions", JSON.stringify(user.permissions || {}));
    sessionStorage.setItem("packages_manage", String(Boolean(user.permissions?.packages_manage)));
}

function hasUserChanged(oldUser: CurrentUser | null, newUser: CurrentUser) {
    if (!oldUser) return true;
    return JSON.stringify(oldUser) !== JSON.stringify(newUser);
}

async function requestCurrentUser(
    token: string,
    force = false,
): Promise<CurrentUserResponse> {
    const now = Date.now();

    if (
        !force &&
        sharedResult &&
        sharedResultToken === token &&
        now - sharedResultAt < SHARED_RESPONSE_TTL
    ) {
        return sharedResult;
    }

    if (sharedRequest && sharedRequestToken === token) {
        return sharedRequest;
    }

    sharedRequestToken = token;

    const request = (async () => {
        const res = await fetch(force ? "/api/current-user?refresh=1" : "/api/current-user", {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
            },
            cache: "no-store",
        });

        let data: CurrentUser & { error?: string };

        try {
            data = await res.json();
        } catch {
            throw new Error(
                `Current-user API returned an invalid response (${res.status})`,
            );
        }

        return {
            ok: res.ok,
            status: res.status,
            data,
        };
    })();

    sharedRequest = request;

    try {
        const result = await request;

        // Cache only successful identity responses. Authentication failures
        // should remain authoritative and network/server errors are handled by
        // the caller without replacing a valid session snapshot.
        if (result.ok) {
            sharedResult = result;
            sharedResultToken = token;
            sharedResultAt = Date.now();
        }

        return result;
    } finally {
        if (sharedRequest === request) {
            sharedRequest = null;
            sharedRequestToken = "";
        }
    }
}

export function useCurrentUser() {
    const [user, setUser] = useState<CurrentUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadUser = useCallback(async (silent = false, force = false) => {
        const cachedUser = getSessionUser();

        if (!silent) setLoading(true);
        const token = getToken() || "cookie";

        try {
            const result = await requestCurrentUser(token, force);
            // Signup and invitation activation may replace a tab's token while an
            // older current-user request is still in flight. Ignore that old reply.
            if ((getToken() || "cookie") !== token && getToken() !== result.data.session_identity) return;
            const data = result.data;

            if (!result.ok) {
                /*
                 * A real 401/403 means the server rejected the token.
                 * Other server failures should not erase a valid cached user.
                 */
                if (result.status === 401) {
                    setUser(null);
                    setError(data.error || "Your session has expired. Please sign in again.");
                    clearBrowserAccount();
                    sharedResult = null;
                    sharedResultToken = "";
                    window.location.replace("/");
                } else {
                    setError(
                        data.error ||
                        `Failed to refresh user (${result.status})`,
                    );
                }

                return;
            }

            const verified = sessionStorage.getItem("stocknbook_verified_identity");
            if (verified && verified !== data.session_identity) { clearBrowserAccount(); window.location.replace("/"); return; }
            syncUserToSession(data);

            setUser((previousUser) => {
                if (hasUserChanged(previousUser, data)) {
                    window.dispatchEvent(
                        new Event("stocknbook-current-user-refreshed"),
                    );

                    return data;
                }

                return previousUser;
            });

            setError("");
        } catch (err) {
            /*
             * Network errors such as "Failed to fetch" should not wipe out
             * the cached logged-in user. Keep the cached session so pages can
             * continue using the correct account data.
             */
            const message =
                err instanceof Error
                    ? err.message
                    : "Failed to load user";

            console.warn("current-user refresh unavailable:", message);

            if (!silent || !cachedUser) {
                setUser(null);
                setError("Failed to load user");
            } else {
                setUser(cachedUser);
                setError("");
            }
        } finally {
            if (!silent) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        void loadUser(false);

        const refreshSilently = () => {
            void loadUser(true);
        };

        const refreshPermissions = () => {
            void loadUser(true, true);
        };

        const interval = window.setInterval(refreshSilently, REFRESH_INTERVAL);

        window.addEventListener("stocknbook-permissions-updated", refreshPermissions);
        window.addEventListener("stocknbook-business-updated", refreshPermissions);
        window.addEventListener("focus", refreshPermissions);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener("stocknbook-permissions-updated", refreshPermissions);
            window.removeEventListener("stocknbook-business-updated", refreshPermissions);
            window.removeEventListener("focus", refreshPermissions);
        };
    }, [loadUser]);

    return { user, loading, error, refreshUser: loadUser };
}

const SESSION_EVENT = "stocknbook_session_change";
export function clearBrowserAccount() {
    sessionStorage.clear();
    for (const key of ["token","accessToken","admin_token","platform_admin_token","stocknbook_session_present","role","user","userData","profile","permissions","store_id","store_name","store_slug","branch_id","branch_name","manager_id","manager_name","staff_id","staff_name","owner_name","full_name","isLoggedIn","business_name","slug","stocknbook_store_name","packages_manage"]) localStorage.removeItem(key);
    sharedResult = null;
    sharedResultToken = "";
}
export function announceSessionChange() {
    try { localStorage.setItem(SESSION_EVENT, crypto.randomUUID()); } catch { /* focus checks remain available */ }
}

// Mount once above protected workspaces. Never use a browser role as authorization.
export function SessionBoundary({children}: {children: ReactNode}) {
    const path = usePathname();
    const publicPage = path === "/" || path.startsWith("/book/") || path.startsWith("/accept-invite") || path.startsWith("/accept-staff-invite");
    const [readyPath, setReadyPath] = useState("");
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (publicPage) return;
        let alive = true;
        let sequence = 0;
        const check = async () => {
            const id = ++sequence;
            try {
                const res = await fetch("/api/current-user?refresh=1", {cache:"no-store", credentials:"same-origin"});
                if (!alive || id !== sequence) return;
                if (res.status === 401) { clearBrowserAccount(); window.location.replace("/"); return; }
                if (!res.ok) { setReadyPath(""); setFailed(true); return; }
                const user = await res.json();
                if (!alive || id !== sequence) return;
                if (!user.session_identity || !user.role) { setReadyPath(""); setFailed(true); return; }
                const previous = sessionStorage.getItem("stocknbook_verified_identity");
                if (previous && previous !== user.session_identity) { clearBrowserAccount(); window.location.replace("/"); return; }
                if (!previous) {
                    const priorRole = sessionStorage.getItem("role");
                    if (priorRole && priorRole.toLowerCase() !== String(user.role).toLowerCase()) clearBrowserAccount();
                }
                const admin = String(user.role).toLowerCase() === "platform_admin";
                if (admin !== path.startsWith("/platform-admin")) { window.location.replace(admin ? "/platform-admin/dashboard" : "/dashboard"); return; }
                syncUserToSession(user);
                if (admin) { sessionStorage.setItem("full_name", user.full_name || ""); sessionStorage.setItem("user", JSON.stringify(user)); }
                sessionStorage.setItem("stocknbook_verified_identity", user.session_identity);
                setFailed(false); setReadyPath(path);
            } catch { if (alive && id === sequence) { setReadyPath(""); setFailed(true); } }
        };
        const changed = (event: StorageEvent) => {
            if (event.key === SESSION_EVENT || event.key === null) { setReadyPath(""); clearBrowserAccount(); window.location.replace("/"); }
        };
        const visible = () => { if (document.visibilityState === "visible") void check(); };
        void check();
        const timer = window.setInterval(check, REFRESH_INTERVAL);
        window.addEventListener("storage", changed);
        window.addEventListener("focus", check);
        window.addEventListener("pageshow", check);
        document.addEventListener("visibilitychange", visible);
        return () => { alive = false; window.clearInterval(timer); window.removeEventListener("storage", changed); window.removeEventListener("focus", check); window.removeEventListener("pageshow", check); document.removeEventListener("visibilitychange", visible); };
    }, [path, publicPage]);
    if (publicPage || readyPath === path) return createElement("div", {style:{display:"contents"}}, children);
    if (failed) return createElement("div", {role:"alert", className:"min-h-screen bg-[#FDFAF4] p-6 text-sm text-[#2B174C]"}, "Unable to verify your session. Please refresh to try again.");
    const route = path.split("/")[1];
    const variants = {inventory:"inventory",bookings:"bookings",packages:"packages",pos:"pos",analytics:"analytics",reports:"reports",branches:"branches",manager:"team","branch-managers":"team",subscription:"subscription",settings:"settings"} as const;
    const variant = path.startsWith("/dashboard/forecasting") ? "forecasting" : variants[route as keyof typeof variants];
    return createElement(AppShellSkeleton, {label:"Loading workspace", children: variant ? createElement(ModulePageSkeleton, {variant}) : undefined});
}


// Per-download confirmation for the existing browser-generated sensitive reports.
// The password stays in this input/request only. Never cache it or a successful
// confirmation, and never authorize from localStorage or a browser role value.
type SensitiveDownloadScope = "inventory" | "sales" | "bookings" | "audit_logs" | "dashboard";
let sensitiveDownloadDialogOpen = false;
export function confirmSensitiveDownload(scope: SensitiveDownloadScope, reportLabel?: string): Promise<string | null> {
    if (typeof document === "undefined" || sensitiveDownloadDialogOpen) return Promise.resolve(null);
    if (typeof HTMLDialogElement === "undefined" || typeof HTMLDialogElement.prototype.showModal !== "function") {
        window.alert("Password confirmation is unavailable in this browser. Download cancelled.");
        return Promise.resolve(null);
    }
    sensitiveDownloadDialogOpen = true;
    const labels: Record<SensitiveDownloadScope, string> = {
        inventory: "inventory", sales: "sales", bookings: "booking", audit_logs: "audit log", dashboard: "dashboard",
    };
    return new Promise<string | null>((resolve) => {
        const dialog = document.createElement("dialog");
        dialog.className = "m-auto w-[calc(100%-2rem)] max-w-[420px] rounded-2xl border border-[#E3D8EA] bg-white p-0 text-[#21132E] shadow-2xl backdrop:bg-[#21132E]/60";
        dialog.setAttribute("aria-labelledby", "snb-export-password-title");
        dialog.setAttribute("aria-describedby", "snb-export-password-description");
        // Static markup only: no interpolated account data or HTML from the server.
        dialog.innerHTML = `<form class="space-y-4 p-6" autocomplete="off" novalidate>
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F1EBFF] text-[#2B174C]" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></div>
            <h2 id="snb-export-password-title" class="text-center text-xl font-bold text-[#2B174C]">Confirm your password</h2>
            <p id="snb-export-password-description" class="text-center text-sm text-[#75657E]"></p>
            <div>
                <label class="mb-2 block text-sm font-medium text-[#1A1220]" for="snb-export-password">Current account password</label>
                <div class="snb-auth-input flex items-center gap-3 rounded-lg border border-[#EBE4F0] bg-white px-4 py-3 transition focus-within:border-[#2D1B4E] focus-within:ring-4 focus-within:ring-[#2D1B4E]/10">
                    <svg aria-hidden="true" class="h-5 w-5 shrink-0 text-[#7A6E88]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <input id="snb-export-password" type="password" autocomplete="current-password" required aria-describedby="snb-export-password-error" class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#7A6E88] disabled:cursor-not-allowed disabled:text-[#8F8498]" placeholder="Enter your password" />
                    <button type="button" data-toggle-password aria-label="Show current account password" aria-pressed="false" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7A6E88] transition hover:bg-[#F3EFF8] hover:text-[#2D1B4E]">
                        <svg data-eye-off aria-hidden="true" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 2 20 20M10.7 10.7a2 2 0 0 0 2.6 2.6M9.9 5.2A10.9 10.9 0 0 1 12 5c6 0 10 7 10 7a16.7 16.7 0 0 1-3.1 3.9M6.5 6.5C3.6 8.4 2 12 2 12s4 7 10 7a10 10 0 0 0 4.2-.9"/></svg>
                        <svg data-eye aria-hidden="true" class="hidden h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                </div>
                <p id="snb-export-password-error" role="alert" aria-live="polite" class="mt-1.5 hidden text-left text-sm text-red-600" data-export-error></p>
            </div>
            <div class="flex flex-col gap-2">
                <button type="submit" class="rounded-xl bg-[#2B174C] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Verify and Download</button>
                <button type="button" data-cancel class="rounded-xl border border-[#D9C9EB] px-4 py-3 text-sm font-semibold text-[#2B174C]">Cancel</button>
            </div>
            <p class="text-center text-xs text-[#86778F]">Your password is required for each sensitive download.</p>
        </form>`;
        const form = dialog.querySelector("form")!;
        const input = dialog.querySelector<HTMLInputElement>("input")!;
        const submit = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        const error = dialog.querySelector<HTMLElement>("[data-export-error]")!;
        const cancel = dialog.querySelector<HTMLButtonElement>("[data-cancel]")!;
        const toggle = dialog.querySelector<HTMLButtonElement>("[data-toggle-password]")!;
        const setVisible = (visible: boolean) => {
            input.type = visible ? "text" : "password";
            toggle.setAttribute("aria-pressed", String(visible));
            toggle.setAttribute("aria-label", `${visible ? "Hide" : "Show"} current account password`);
            toggle.querySelector("[data-eye]")!.classList.toggle("hidden", !visible);
            toggle.querySelector("[data-eye-off]")!.classList.toggle("hidden", visible);
        };
        const showError = (message: string) => {
            error.textContent = message;
            error.classList.remove("hidden");
            input.setAttribute("aria-invalid", "true");
        };
        let lockedUntil = 0;
        let lockTimer: number | undefined;
        const clearError = () => {
            if (Date.now() < lockedUntil) return;
            error.textContent = ""; error.classList.add("hidden"); input.removeAttribute("aria-invalid");
        };
        const startLockNotice = (seconds: number, count: number, recovery: boolean) => {
            lockedUntil = Date.now() + seconds * 1000;
            if (lockTimer !== undefined) window.clearInterval(lockTimer);
            const tick = () => {
                const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
                if (!remaining) {
                    lockedUntil = 0;
                    if (lockTimer !== undefined) window.clearInterval(lockTimer);
                    lockTimer = undefined;
                    showError("You can try verifying your password again now.");
                    submit.disabled = false;
                    return;
                }
                const clock = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
                const advice = count >= 2 ? (recovery ? (count === 2 ? " You can also reset your password." : " We recommend resetting your password.") : " Contact your administrator for account recovery.") : "";
                showError(`${count >= 5 ? "Your account is temporarily locked due to repeated unsuccessful attempts." : "Your account is temporarily locked."} Try again in ${clock}.${advice}`);
                submit.disabled = true;
            };
            tick();
            lockTimer = window.setInterval(tick, 1000);
        };
        toggle.addEventListener("click", () => setVisible(input.type === "password"));
        input.addEventListener("input", clearError);
        dialog.querySelector("#snb-export-password-description")!.textContent = `For your security, confirm your signed-in account password to download this ${labels[scope]} report.`;
        const previousFocus = document.activeElement as HTMLElement | null;
        const originalPath = window.location.pathname;
        const originalIdentity = sessionStorage.getItem("stocknbook_verified_identity");
        const controller = new AbortController();
        let settled = false;
        let verifying = false;
        let navigationTimer: number | undefined;
        const sameContext = () => window.location.pathname === originalPath &&
            sessionStorage.getItem("stocknbook_verified_identity") === originalIdentity;
        const finish = (proof: string | null) => {
            if (settled) return;
            settled = true;
            controller.abort();
            input.value = "";
            if (navigationTimer !== undefined) window.clearInterval(navigationTimer);
            if (lockTimer !== undefined) window.clearInterval(lockTimer);
            window.removeEventListener("pagehide", close);
            window.removeEventListener("storage", sessionChanged);
            if (dialog.open) dialog.close();
            dialog.remove();
            sensitiveDownloadDialogOpen = false;
            if (previousFocus?.isConnected) previousFocus.focus();
            resolve(sameContext() ? proof : null);
        };
        const close = () => finish(null);
        const sessionChanged = (event: StorageEvent) => {
            if (event.key === SESSION_EVENT || event.key === null) close();
        };
        cancel.addEventListener("click", close);
        dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
        dialog.addEventListener("close", close);
        window.addEventListener("pagehide", close);
        window.addEventListener("storage", sessionChanged);
        navigationTimer = window.setInterval(() => { if (!sameContext()) close(); }, 250);
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (settled || verifying || Date.now() < lockedUntil) return;
            if (!input.value) { showError("Enter your current account password."); input.focus(); return; }
            verifying = true;
            const currentPassword = input.value;
            input.value = "";
            setVisible(false);
            toggle.disabled = true;
            input.disabled = true;
            submit.disabled = true;
            submit.textContent = "Verifying…";
            clearError();
            try {
                const response = await fetch("/api/auth", {
                    method: "POST", credentials: "same-origin", cache: "no-store",
                    headers: { "Content-Type": "application/json" }, signal: controller.signal,
                    body: JSON.stringify({ action: "verify_sensitive_export_password", scope, report_label: reportLabel, current_password: currentPassword }),
                });
                const data = await response.json();
                if (settled) return;
                if (response.ok && data.success === true && data.scope === scope && typeof data.export_proof === "string" && data.export_proof) { finish(data.export_proof); return; }
                const retry = Number(data.retry_after_seconds);
                if (data.code === "ACCOUNT_LOCKED" && Number.isFinite(retry) && retry > 0) {
                    startLockNotice(Math.ceil(retry), Math.max(1, Number(data.lockout_count) || 1), data.password_recovery_available === true);
                } else {
                    showError(data.code === "EXPORT_PASSWORD_INCORRECT" ? "Invalid password. Please try again." :
                        typeof data.error === "string" ? data.error : "Password verification failed. Download not authorized.");
                }
            } catch {
                if (!settled) showError("Unable to verify your password. Please try again.");
            } finally {
                if (!settled) { verifying = false; submit.disabled = Date.now() < lockedUntil; toggle.disabled = false; input.disabled = false; submit.textContent = "Verify and Download"; input.focus(); }
            }
        });
        document.body.appendChild(dialog);
        try { dialog.showModal(); input.focus(); } catch { finish(null); }
    });
}

// Call only after the existing renderer hands the file to the browser. The
// server verifies the same session-bound export proof and updates its audit row.
export async function markSensitiveDownloadStarted(proof: string, filename?: string): Promise<void> {
    try {
        const response = await fetch("/api/auth", {
            method: "POST", credentials: "same-origin", cache: "no-store", keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "record_sensitive_download", export_proof: proof, filename }),
        });
        const data = await response.json();
        if (!response.ok || data.success !== true) throw new Error("Download audit update failed.");
        window.dispatchEvent(new Event("stocknbook:download-audit-refresh"));
    } catch {
        // The authorization record is already stored. Do not claim that a file
        // failed to download when only the follow-up audit update failed.
        window.alert("The download was initiated, but its audit confirmation could not be recorded. The password authorization remains in Audit Logs.");
    }
}


// Reuse the native dialog shell and styling of sensitive-download confirmation.
// No action is performed here; callers validate first, then await the user's choice.
let actionConfirmationOpen = false;
export function confirmWorkspaceAction(title: string, message: string, danger = false): Promise<boolean> {
    if (typeof document === "undefined" || actionConfirmationOpen || typeof HTMLDialogElement === "undefined" || typeof HTMLDialogElement.prototype.showModal !== "function") return Promise.resolve(false);
    actionConfirmationOpen = true;
    return new Promise<boolean>(resolve => {
        const dialog = document.createElement("dialog");
        dialog.className = "m-auto w-[calc(100%-2rem)] max-w-[420px] rounded-2xl border border-[#E3D8EA] bg-white p-0 text-[#21132E] shadow-2xl backdrop:bg-[#21132E]/60";
        dialog.setAttribute("aria-labelledby", "snb-action-confirm-title");
        dialog.setAttribute("aria-describedby", "snb-action-confirm-description");
        dialog.innerHTML = `<div class="space-y-4 p-6"><h2 id="snb-action-confirm-title" class="text-lg font-bold text-[#2B174C]"></h2><p id="snb-action-confirm-description" class="text-sm leading-6 text-[#75657E]"></p><div class="flex justify-end gap-2"><button type="button" data-no autofocus class="rounded-xl border border-[#D9C9EB] px-5 py-2.5 text-sm font-semibold text-[#2B174C]">No</button><button type="button" data-yes class="rounded-xl bg-[#2B174C] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Yes</button></div></div>`;
        dialog.querySelector("h2")!.textContent = title;
        dialog.querySelector("p")!.textContent = message;
        const yes = dialog.querySelector<HTMLButtonElement>("[data-yes]")!;
        const no = dialog.querySelector<HTMLButtonElement>("[data-no]")!;
        if (danger) { yes.classList.remove("bg-[#2B174C]"); yes.classList.add("bg-[#A33E20]"); }
        let finished = false;
        const finish = (accepted: boolean) => {
            if (finished) return;
            finished = true; yes.disabled = true; no.disabled = true;
            dialog.remove(); actionConfirmationOpen = false; resolve(accepted);
        };
        yes.addEventListener("click", () => finish(true));
        no.addEventListener("click", () => finish(false));
        dialog.addEventListener("cancel", e => {e.preventDefault(); finish(false);});
        dialog.addEventListener("close", () => finish(false));
        document.body.appendChild(dialog);
        try { dialog.showModal(); no.focus(); } catch { finish(false); }
    });
}

// Preserve the original text until it has passed the whole-number check.
export function wholeQuantityError(value: unknown, max = 2147483647, positive = false, required = true): string {
    const raw = String(value ?? "");
    if (!raw) return required ? "Quantity is required." : "";
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return "Please enter a valid whole number.";
    if (positive && Number(raw) === 0) return "Quantity must be greater than zero.";
    if (Number(raw) > max) return `Quantity must not exceed ${max.toLocaleString("en-PH")}.`;
    return "";
}

export function moneyFieldError(value: unknown, required = true, max = 100000000): string {
    const raw = String(value ?? "");
    if (!raw) return required ? "Amount is required." : "";
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || !Number.isFinite(Number(raw))) return "Enter a valid nonnegative amount (up to 2 decimal places).";
    return Number(raw)>max ? "Amount exceeds the permitted maximum." : "";
}
