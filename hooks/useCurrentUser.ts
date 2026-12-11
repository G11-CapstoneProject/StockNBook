"use client";

import { createElement, useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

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
    return createElement("div", {role:"status", className:"p-6 text-sm"}, failed ? "Unable to verify your session. Please refresh to try again." : "Verifying your session…");
}
