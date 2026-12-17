"use client";
import { announceSessionChange } from "@/hooks/useCurrentUser";

import { PolicyDialog, policyAcceptance } from "@/components/landing/AuthModal";

import Image from "next/image";
import { Lora } from "next/font/google";
import { useRouter, useSearchParams } from "next/navigation";
import {
    ArrowLeft,
    ArrowRight,
    CalendarDays,
    Check,
    CheckCircle2,
    Clock3,
    Eye,
    EyeOff,
    Phone,
    LayoutDashboard,
    Loader2,
    Lock,
    Mail,
    MapPin,
    Package,
    ShieldCheck,
    ShoppingCart,
    Store,
    UserRound,
    X,
} from "lucide-react";
import {
    Suspense,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import LandingPage from "../../components/landing/LandingPage";
// Phone formatting stays inside this existing page/component; no helper file is required.
const MOBILE_PHONE_PLACEHOLDER = "0912 345 6789";
const MOBILE_PHONE_HELP = "Enter your personal 11-digit Philippine mobile number starting with 09.";

function normalizeMobileNumber(value: string): string {
    const digits = String(value ?? "").replace(/\D/g, "");
    if (digits.startsWith("63")) return `0${digits.slice(2)}`;
    if (digits.length === 10 && digits.startsWith("9")) return `0${digits}`;
    return digits;
}

function isValidMobileNumber(value: string): boolean {
    return /^09\d{9}$/.test(normalizeMobileNumber(value));
}

function formatMobileInput(value: string): string {
    const digits = normalizeMobileNumber(value).slice(0, 11);
    return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7, 11)]
        .filter(Boolean)
        .join(" ");
}


const lora = Lora({
    subsets: ["latin"],
    weight: ["600", "700"],
    display: "swap",
});

type InviteDetails = {
    staff_id: number;
    staff_name: string;
    staff_phone: string;
    staff_email: string;
    store_id: number;
    store_name: string;
    branch_id: number;
    branch_name: string;
    role: "staff";
    status: string;
    permissions: Record<string, unknown>;
};

type ActivationResult = InviteDetails & {
    token: string;
    message?: string;
    code?: string;
    retry_after_seconds?: number;
};

type ApiError = {
    error?: string;
    message?: string;
    code?: string;
    retry_after_seconds?: number;
};

const steps = [
    "Invitation",
    "Verify email",
    "Confirm details",
    "Create password",
    "Success",
];

// These are display labels only. Actual access checks still use the server's
// original permission keys and modes without alteration.
const invitationPermissionModules = [
    { label: "Dashboard", flag: "dashboard" },
    { label: "Sales / POS", flag: "pos", access: "pos_access" },
    { label: "Bookings", flag: "bookings", access: "bookings_access" },
    { label: "Inventory", flag: "inventory", access: "inventory_access" },
    { label: "Packages", flag: "packages", access: "package_access" },
] as const;

function getVisibleStaffAccess(permissions: Record<string, unknown>) {
    return invitationPermissionModules.flatMap(module => {
        const granular = "access" in module ? permissions[module.access] : undefined;
        const granted = granular !== undefined ? granular : permissions[module.flag];
        if (granted === true || granted === "full" || granted === "true") {
            return [{ label: module.label, accessLabel: module.flag === "dashboard" ? "" : module.flag === "packages" ? "View only" : "Operational access" }];
        }
        if (granted === "view" || granted === "view_only" || granted === "viewOnly") {
            return [{ label: module.label, accessLabel: "View only" }];
        }
        return [];
    });
}

function maskEmail(email: string) {
    const [name, domain] = email.split("@");

    if (!name || !domain) return email;

    const visible = name.slice(0, Math.min(3, name.length));
    return `${visible}${"*".repeat(Math.max(3, name.length - visible.length))}@${domain}`;
}

function formatTimer(totalSeconds: number) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

async function postInviteAction<T>(
    action: string,
    payload: Record<string, unknown>
): Promise<T> {
    const response = await fetch("/api/invite-staff", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            action,
            ...payload,
        }),
    });

    const data = (await response.json()) as T & ApiError;

    if (!response.ok) {
        throw Object.assign(new Error(data.error || data.message || "Unable to process this invitation."), {
            code: data.code, retry_after_seconds: data.retry_after_seconds,
        });
    }

    return data;
}

function PermissionChips({ permissions }: { permissions: Record<string, unknown> }) {
    const enabledPermissions = getVisibleStaffAccess(permissions || {});

    if (enabledPermissions.length === 0) {
        return (
            <p className="text-sm text-[#7A6E88]">
                Your access is assigned by your branch manager.
            </p>
        );
    }

    return (
        <div className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Assigned modules">
            {enabledPermissions.map(({ label, accessLabel }) => (
                <span key={label} className="text-sm font-semibold text-[#5B32C5]">
                    {label}
                    {accessLabel && <span className="ml-1 font-normal text-[#8A7896]">({accessLabel})</span>}
                </span>
            ))}
        </div>
    );
}

function ProgressSteps({ currentStep }: { currentStep: number }) {
    return (
        <div className="mt-6 grid grid-cols-5 gap-1 sm:gap-3">
            {steps.map((label, index) => {
                const stepNumber = index + 1;
                const complete = stepNumber < currentStep || currentStep === 5;
                const active = stepNumber === currentStep && currentStep !== 5;

                return (
                    <div key={label} className="relative flex min-w-0 flex-col items-center">
                        {index > 0 && (
                            <div
                                className={`absolute right-1/2 top-5 h-0.5 w-full -translate-y-1/2 ${
                                    stepNumber <= currentStep
                                        ? "bg-[#2D1B4E]"
                                        : "bg-[#DDD3EC]"
                                }`}
                            />
                        )}

                        <div
                            className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border text-sm font-bold transition sm:h-11 sm:w-11 ${
                                complete || active
                                    ? "border-[#2D1B4E] bg-[#2D1B4E] text-white"
                                    : "border-[#D8CEE8] bg-white text-[#432570]"
                            }`}
                        >
                            {complete ? <Check className="h-5 w-5" /> : stepNumber}
                        </div>

                        <span
                            className={`mt-2 hidden text-center text-xs font-medium sm:block ${
                                active || complete
                                    ? "text-[#2D1B4E]"
                                    : "text-[#756A82]"
                            }`}
                        >
                            {label}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

function DetailGrid({ details }: { details: InviteDetails }) {
    const items = [
        { label: "Store", value: details.store_name, icon: Store },
        { label: "Branch", value: details.branch_name, icon: MapPin },
        { label: "Role", value: "Staff Member", icon: UserRound },
        {
            label: "Invited email",
            value: maskEmail(details.staff_email),
            icon: Mail,
        },
    ];

    return (
        <div className="mt-6 grid gap-3 rounded-2xl border border-[#E3DAEC] bg-white p-4 sm:grid-cols-2 sm:p-5">
            {items.map(({ label, value, icon: Icon }) => (
                <div key={label} className="flex min-w-0 items-center gap-3 rounded-xl p-1">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0E8FA] text-[#2D1B4E]">
                        <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-[#81758C]">{label}</p>
                        <p className="truncate text-sm font-bold text-[#24133F] sm:text-base">
                            {value}
                        </p>
                    </div>
                </div>
            ))}
        </div>
    );
}

function AcceptStaffInviteContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const inviteToken = searchParams.get("token") || "";

    const [currentStep, setCurrentStep] = useState(1);
    const [details, setDetails] = useState<InviteDetails | null>(null);
    const [staffName, setStaffName] = useState("");
    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const otpSendInFlight = useRef(false);
    const [otpTimer, setOtpTimerState] = useState(0);
    const otpTimerDeadline = useRef(0);
    const setOtpTimer = (seconds: number) => {
        otpTimerDeadline.current = Date.now() + Math.max(0, seconds) * 1000;
        setOtpTimerState(seconds);
    };
    const [resendTimer, setResendTimerState] = useState(0);
    const resendTimerDeadline = useRef(0);
    const setResendTimer = (seconds: number) => {
        resendTimerDeadline.current = Date.now() + Math.max(0, seconds) * 1000;
        setResendTimerState(seconds);
    };
    const [otpBlocked, setOtpBlocked] = useState(false);
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [legalDocument, setLegalDocument] = useState<
        "terms" | "privacy" | null
    >(null);
    const [hasViewedTerms, setHasViewedTerms] = useState(false);
    const [hasViewedPrivacy, setHasViewedPrivacy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [activation, setActivation] = useState<ActivationResult | null>(null);

    const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
    const lastOtpAttempt = useRef("");
    const [otpVerifiedAnimation, setOtpVerifiedAnimation] = useState(false);

    useEffect(() => {
        setHasViewedTerms(false);
        setHasViewedPrivacy(false);
        setAcceptedTerms(false);
        setLegalDocument(null);
    }, [inviteToken]);

    useEffect(() => {
        let active = true;

        const loadInvitation = async () => {
            if (!inviteToken) {
                setError("The invitation link is missing its secure token.");
                setLoading(false);
                return;
            }

            try {
                const data = await postInviteAction<InviteDetails>(
                    "get_staff_invite",
                    { invite_token: inviteToken }
                );

                if (!active) return;

                setDetails(data);
                setStaffName(data.staff_name || "");
                setPhone(formatMobileInput(data.staff_phone || ""));
            } catch (loadError) {
                if (!active) return;
                setError(
                    loadError instanceof Error
                        ? loadError.message
                        : "Unable to open the invitation."
                );
            } finally {
                if (active) setLoading(false);
            }
        };

        void loadInvitation();

        return () => {
            active = false;
        };
    }, [inviteToken]);

    useEffect(() => {
        if (currentStep !== 2 || otpTimer <= 0) return;

        const timer = window.setInterval(() => {
            setOtpTimerState(Math.max(0, Math.ceil((otpTimerDeadline.current - Date.now()) / 1000)));
        }, 1000);

        return () => window.clearInterval(timer);
    }, [currentStep, otpTimer]);

    useEffect(() => {
        if (resendTimer <= 0) return;
        const timer = window.setTimeout(() => setResendTimerState(Math.max(0, Math.ceil((resendTimerDeadline.current - Date.now()) / 1000))), 1000);
        return () => window.clearTimeout(timer);
    }, [resendTimer]);

    const passwordChecks = useMemo(
        () => ({
            length: Array.from(password).length >= 8,
            uppercase: /[A-Z]/.test(password),
            lowercase: /[a-z]/.test(password),
            number: /[0-9]/.test(password),
            special: /[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/.test(password),
            bytes: new TextEncoder().encode(password).length <= 72,
        }),
        [password]
    );

    const passwordValid = Object.values(passwordChecks).every(Boolean);

    const handleClose = () => {
        router.push("/");
    };

    const sendVerificationCode = async () => {
        if (otpSendInFlight.current || submitting || otpTimer > 0 || resendTimer > 0) return;
        otpSendInFlight.current = true;
        setError("");
        setSubmitting(true);

        try {
            const data = await postInviteAction<{ expires_in?: number; resend_in?: number }>(
                "send_staff_invite_otp",
                { invite_token: inviteToken }
            );

            setOtp("");
            lastOtpAttempt.current = "";
            setOtpVerifiedAnimation(false);
            setOtpTimer(Number(data.expires_in || 180));
            setResendTimer(Number(data.resend_in || 180));
            setOtpBlocked(false);
            setCurrentStep(2);
            window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
        } catch (sendError) {
            const retry = Number((sendError as { retry_after_seconds?: number })?.retry_after_seconds || 0);
            if (retry > 0) setResendTimer(retry);
            setError(
                sendError instanceof Error
                    ? sendError.message
                    : "Unable to send the verification code."
            );
        } finally {
            otpSendInFlight.current = false;
            setSubmitting(false);
        }
    };

    const handleOtpChange = (index: number, value: string) => {
        const digit = value.replace(/\D/g, "").slice(-1);
        const next = otp.padEnd(6, " ").split("");
        next[index] = digit || " ";
        const normalized = next.join("").replace(/ /g, "").slice(0, 6);
        setOtp(normalized);

        if (digit && index < 5) {
            otpRefs.current[index + 1]?.focus();
        }
    };

    const handleOtpKeyDown = (
        index: number,
        event: React.KeyboardEvent<HTMLInputElement>
    ) => {
        if (event.key === "Backspace" && !otp[index] && index > 0) {
            otpRefs.current[index - 1]?.focus();
        }
    };

    const handleOtpPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
        event.preventDefault();
        const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        setOtp(pasted);
        otpRefs.current[Math.min(pasted.length, 5)]?.focus();
    };

    const verifyOtp = useCallback(async () => {
        if (submitting || otpVerifiedAnimation || otpBlocked || otpTimer <= 0 || !/^\d{6}$/.test(otp)) return;
        const completedCode = otp;
        setError("");
        setSubmitting(true);
        try {
            await postInviteAction("verify_staff_invite_otp", {
                invite_token: inviteToken,
                otp: completedCode,
            });
            setOtpVerifiedAnimation(true);
            await new Promise<void>((resolve) => window.setTimeout(resolve, 1800));
            setCurrentStep(3);
        } catch (verifyError) {
            if (["OTP_ATTEMPTS_EXHAUSTED", "OTP_INVALID"].includes(String((verifyError as { code?: string })?.code))) setOtpBlocked(true);
            setError(verifyError instanceof Error ? verifyError.message : "The verification code is invalid.");
            setOtp("");
            window.setTimeout(() => otpRefs.current[0]?.focus(), 0);
        } finally {
            setSubmitting(false);
        }
    }, [submitting, otpVerifiedAnimation, otpBlocked, otpTimer, otp, inviteToken]);

    // Sending is triggered only when a complete code is entered; repeated
    // renders and timer ticks cannot submit the same six digits again.
    useEffect(() => {
        if (!/^\d{6}$/.test(otp)) {
            lastOtpAttempt.current = "";
            return;
        }
        if (currentStep !== 2 || otpBlocked || otpTimer <= 0 || submitting || otpVerifiedAnimation || lastOtpAttempt.current === otp) return;
        lastOtpAttempt.current = otp;
        void verifyOtp();
    }, [otp, currentStep, otpTimer, otpBlocked, submitting, otpVerifiedAnimation, verifyOtp]);

    const saveStaffDetails = async () => {
        if (!staffName.trim()) {
            setError("Enter your full name before continuing.");
            return;
        }
        if (!isValidMobileNumber(phone)) {
            setError("Enter a valid 11-digit Philippine mobile number starting with 09.");
            return;
        }

        setError("");
        setSubmitting(true);

        try {
            const data = await postInviteAction<InviteDetails>(
                "update_staff_invite_details",
                {
                    invite_token: inviteToken,
                    staff_name: staffName.trim(),
                    phone: normalizeMobileNumber(phone),
                }
            );
            setDetails(data);
            setStaffName(data.staff_name);
            setPhone(formatMobileInput(data.staff_phone || ""));
            setCurrentStep(4);
        } catch (saveError) {
            setError(
                saveError instanceof Error
                    ? saveError.message
                    : "Unable to save your information."
            );
        } finally {
            setSubmitting(false);
        }
    };

    const activateAccount = async () => {
        if (!isValidMobileNumber(phone)) {
            setError("Enter a valid 11-digit Philippine mobile number starting with 09.");
            return;
        }

        if (!passwordValid) {
            setError(!passwordChecks.bytes ? "Your password is too long. Please use a shorter password." : "Create a password that meets all requirements.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match. Try again.");
            return;
        }

        if (!hasViewedTerms || !hasViewedPrivacy) {
            setError(
                "Please view both the Terms of Service and Privacy Policy before continuing."
            );
            return;
        }

        if (!acceptedTerms) {
            setError("Please agree to the Terms of Service and acknowledge the Privacy Policy.");
            return;
        }

        setError("");
        setSubmitting(true);

        try {
            const data = await postInviteAction<ActivationResult>(
                "accept_staff_invite",
                {
                    invite_token: inviteToken,
                    staff_name: staffName.trim(),
                    phone: normalizeMobileNumber(phone),
                    password,
                    ...policyAcceptance("staff", hasViewedTerms, hasViewedPrivacy, acceptedTerms),
                    policy_branch_id: details?.branch_id,
                }
            );

            setActivation(data);
            setDetails(data);
            setCurrentStep(5);

            // As on ordinary login, discard any credentials from the previous account.
            sessionStorage.clear();
            localStorage.removeItem("token");
        } catch (activateError) {
            setError(
                activateError instanceof Error
                    ? activateError.message
                    : "Unable to activate your staff account."
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleGoToDashboard = async () => {
        if (!activation || submitting) return;

        setError("");
        setSubmitting(true);

        try {
            // Sign in with the newly created password through the same endpoint
            // as the regular login modal. Do not reuse the activation response token.
            const loginResponse = await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                cache: "no-store",
                body: JSON.stringify({
                    action: "login",
                    email: activation.staff_email,
                    password,
                }),
            });
            const login = await loginResponse.json();

            if (!loginResponse.ok || !login.session_established) {
                throw new Error(login.error || "Your account is active, but sign-in failed. Please try again.");
            }
            if (login.role !== "staff" ||
                String(login.staff_id) !== String(activation.staff_id) ||
                String(login.store_id) !== String(activation.store_id) ||
                String(login.branch_id) !== String(activation.branch_id)) {
                throw new Error("Your account assignment has changed. Please sign in again.");
            }

            const token = "1";
            const response = await fetch("/api/current-user?refresh=1", {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
                cache: "no-store",
            });
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Your account is active, but the new session could not be verified. Please try again.");
            }
            if (data.role !== "staff" ||
                String(data.staff_id) !== String(activation.staff_id) ||
                String(data.store_id) !== String(activation.store_id) ||
                String(data.branch_id) !== String(activation.branch_id)) {
                throw new Error("Unable to verify your staff account assignment. Please sign in again.");
            }

            // Match the existing login session format using the server-verified identity.
            sessionStorage.clear();
            localStorage.removeItem("token");
            sessionStorage.setItem("stocknbook_session_present", crypto.randomUUID());
            announceSessionChange();
            sessionStorage.setItem("role", "staff");
            sessionStorage.setItem("staff_id", String(data.staff_id));
            sessionStorage.setItem("staff_name", data.staff_name || "");
            sessionStorage.setItem("staff_email", data.staff_email || "");
            sessionStorage.setItem("store_id", String(data.store_id));
            sessionStorage.setItem("store_name", data.store_name || "");
            if (data.store_slug) {
                sessionStorage.setItem("store_slug", data.store_slug);
            }
            sessionStorage.setItem("branch_id", String(data.branch_id));
            sessionStorage.setItem("branch_name", data.branch_name || "");
            sessionStorage.setItem("permissions", JSON.stringify(data.permissions || {}));
            sessionStorage.setItem("packages_manage", String(Boolean(data.permissions?.packages_manage)));
            sessionStorage.setItem("isLoggedIn", "true");

            // A fresh document discards any old dashboard React state or
            // in-flight client navigation. sessionStorage survives this same-tab load.
            window.location.replace("/dashboard");
        } catch (dashboardError) {
            setError(dashboardError instanceof Error
                ? dashboardError.message
                : "Unable to open your dashboard. Please try again.");
        } finally {
            setSubmitting(false);
        }
    };

    const renderBody = () => {
        if (loading) {
            return (
                <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 text-[#5D4D69]">
                    <Loader2 className="h-9 w-9 animate-spin text-[#2D1B4E]" />
                    <p className="font-medium">Opening your secure invitation…</p>
                </div>
            );
        }

        if (!details) {
            return (
                <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-600">
                        <X className="h-8 w-8" />
                    </div>
                    <h2 className="mt-5 text-2xl font-bold text-[#24133F]">
                        Invitation unavailable
                    </h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-[#74687E]">
                        {error || "This invitation is invalid, expired, or already used."}
                    </p>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="mt-6 rounded-xl bg-[#2D1B4E] px-6 py-3 font-semibold text-white"
                    >
                        Return to landing page
                    </button>
                </div>
            );
        }

        if (currentStep === 5) {
            return (
                <div>
                    <div className="text-center">
                        <h1 className="text-3xl font-bold tracking-tight text-[#21113E] sm:text-4xl">
                            You’re all set!
                        </h1>
                        <p className="mt-2 text-sm text-[#665A72] sm:text-base">
                            Your staff account is now active.
                        </p>
                    </div>

                    <ProgressSteps currentStep={5} />

                    <div className="mt-8 flex justify-center">
                        <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-8 border-[#E5DCF0] bg-[#F8F5FF] text-[#2D1B4E] shadow-[0_16px_45px_rgba(45,27,78,.18)]">
                            <Check className="h-14 w-14" strokeWidth={2.5} />
                        </div>
                    </div>

                    <p className="mt-6 text-center text-base leading-7 text-[#594B65]">
                        You now have access to<br />
                        <strong className="text-[#2D1B4E]">
                            {details.store_name} • {details.branch_name}
                        </strong>{" "}
                        as Staff Member.
                    </p>

                    <div className="mt-7 grid gap-4 sm:grid-cols-2">
                        <div className="rounded-2xl border border-[#E3DAEC] bg-[#FCFAFD] p-5">
                            <h3 className="font-bold text-[#2A1748]">What you can do now</h3>
                            <div className="mt-4 space-y-3 text-sm text-[#4D4058]">
                                <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-[#2D1B4E]" /> Review bookings and schedules</p>
                                <p className="flex items-center gap-2"><Package className="h-4 w-4 text-[#2D1B4E]" /> Manage packages and inventory</p>
                                <p className="flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-[#2D1B4E]" /> Track sales and POS activity</p>
                                <p className="flex items-center gap-2"><LayoutDashboard className="h-4 w-4 text-[#2D1B4E]" /> Work with your branch dashboard</p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-[#E3DAEC] bg-white p-5">
                            <div className="space-y-4">
                                <div className="flex items-center gap-3"><MapPin className="h-5 w-5 text-[#2D1B4E]" /><div><p className="text-xs text-[#7D7188]">Branch</p><p className="font-bold text-[#281546]">{details.branch_name}</p></div></div>
                                <div className="flex items-center gap-3"><Store className="h-5 w-5 text-[#2D1B4E]" /><div><p className="text-xs text-[#7D7188]">Store</p><p className="font-bold text-[#281546]">{details.store_name}</p></div></div>
                                <div className="flex items-center gap-3"><UserRound className="h-5 w-5 text-[#2D1B4E]" /><div><p className="text-xs text-[#7D7188]">Role</p><p className="font-bold text-[#281546]">Staff Member</p></div></div>
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleGoToDashboard}
                        disabled={submitting}
                        className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-[#2D1B4E] to-[#3D2560] px-5 py-4 font-bold text-white shadow-lg shadow-[#2D1B4E]/20"
                    >
                        <LayoutDashboard className="h-5 w-5" />
                        {submitting ? "Opening dashboard…" : "Go to Dashboard"}
                        <ArrowRight className="h-5 w-5" />
                    </button>

                    {error && (
                        <p role="alert" className="mt-3 text-center text-sm font-medium text-red-600">
                            {error}
                        </p>
                    )}

                    {activation?.message && (
                        <p className="mt-3 text-center text-xs text-[#81758C]">
                            {activation.message}
                        </p>
                    )}
                </div>
            );
        }

        return (
            <div>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-[#21113E] sm:text-4xl">
                        Accept invitation
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-[#65596F] sm:text-base">
                        You were invited to join{" "}
                        <strong className="text-[#2D1B4E]">{details.store_name}</strong>
                        {" • "}
                        <strong className="text-[#2D1B4E]">{details.branch_name}</strong>
                        {" "}as Staff Member.
                    </p>
                </div>

                <ProgressSteps currentStep={currentStep} />
                <DetailGrid details={details} />

                {error && currentStep !== 2 && !(currentStep === 4 && error === "Passwords do not match. Try again.") && !(currentStep === 3 && error === "This mobile number is already registered.") && (
                    <div className="mt-3 text-sm font-medium text-red-600">
                        {error}
                    </div>
                )}

                {currentStep === 1 && (
                    <div className="mt-6">
                        <div className="flex items-start gap-3 rounded-2xl border border-[#D9D0E2] bg-[#F8F5FF] p-4 text-sm leading-6 text-[#3D2560]">
                            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#2D1B4E]" />
                            <p>
                                Review the invitation details before continuing. You’ll verify your email and create your password in the next steps.
                            </p>
                        </div>

                        <div className="mt-6">
                            <h3 className="text-lg font-bold text-[#291548]">Access you’ll receive</h3>
                            <div className="mt-3">
                                <PermissionChips permissions={details.permissions} />
                            </div>
                        </div>
                    </div>
                )}

                {currentStep === 2 && (
                    <div className="mt-6">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-[#291548]">{otpVerifiedAnimation ? "Verified Successfully" : "Verify your invited email"}</h3>
                                <p className="mt-1 text-sm leading-6 text-[#6A5E75]">
                                    {otpVerifiedAnimation ? "Your email verification was successful." : <>Enter the 6-digit code sent to {maskEmail(details.staff_email)}.</>}
                                </p>
                            </div>
                            <button type="button" disabled={submitting || otpVerifiedAnimation || otpTimer > 0 || resendTimer > 0} onClick={() => void sendVerificationCode()}
                                    aria-label="Resend verification code" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2D1B4E] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                                <Mail className="h-4 w-4" /> Resend
                            </button>
                        </div>

                        <div className="mt-5 flex max-w-md justify-center gap-2 sm:gap-3">
                            {Array.from({ length: 6 }).map((_, index) => (
                                <div key={index} className="relative min-w-0 flex-1">
                                    <input
                                        ref={(element) => { otpRefs.current[index] = element; }}
                                        value={otp[index] || ""}
                                        onChange={(event) => { setError(""); handleOtpChange(index, event.target.value); }}
                                        onKeyDown={(event) => handleOtpKeyDown(index, event)}
                                        onPaste={(event) => { setError(""); handleOtpPaste(event); }}
                                        inputMode="numeric" pattern="[0-9]*" autoComplete={index === 0 ? "one-time-code" : "off"}
                                        maxLength={1} disabled={submitting || otpVerifiedAnimation || otpBlocked || otpTimer <= 0}
                                        aria-label={`Verification digit ${index + 1}`}
                                        style={otpVerifiedAnimation ? { animationDelay: `${index * 65}ms` } : undefined}
                                        className={`snb-invite-otp-box h-12 w-full rounded-xl border bg-white text-center text-lg font-bold text-[#2F1752] outline-none transition-all duration-200 focus:border-[#6F45B8] focus:ring-4 focus:ring-[#6F45B8]/15 sm:h-14 sm:text-xl ${otpVerifiedAnimation ? "snb-invite-otp-done border-[#46A36A] bg-[#F0FBF4]" : otp[index] ? "snb-invite-otp-filled border-[#C9951A] bg-[#FFFBF2]" : "border-[#DCD2E8]"}`}
                                    />
                                    {index < 5 && <span aria-hidden="true" className={`pointer-events-none absolute -right-2 top-1/2 z-10 h-0.5 w-2 -translate-y-1/2 transition-colors duration-200 ${otp[index] ? "bg-[#C9951A]" : "bg-[#E8DFEF]"}`} />}
                                </div>
                            ))}
                        </div>

                        {error && <p role="alert" className="mt-3 max-w-md text-center text-sm font-medium text-red-600">{error}</p>}
                        {otpVerifiedAnimation ? (
                            <p role="status" aria-live="polite" className="snb-invite-otp-confirmed mt-4 flex items-center gap-2 text-sm font-semibold text-[#318653]"><CheckCircle2 className="h-6 w-6" /> Verified and secure</p>
                        ) : (
                            <p role="status" aria-live="polite" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#F0E8FA] px-3 py-1.5 text-sm font-medium tabular-nums text-[#3D2560]"><Clock3 className="h-4 w-4" />{otpTimer > 0 && !otpBlocked ? `Code expires in ${formatTimer(otpTimer)}` : "Code expired"}</p>
                        )}

                        {submitting && !otpVerifiedAnimation && <p role="status" className="mt-3 text-sm font-medium text-[#6F45B8]">Checking your code...</p>}
                        {(otpTimer === 0 || otpBlocked) && !otpVerifiedAnimation && !error && <p className="mt-2 max-w-md text-center text-xs text-red-600">This code is no longer usable. Request another when available.</p>}
                        <style jsx>{`
                            .snb-invite-otp-filled { box-shadow: 0 0 0 2px rgba(201,149,26,.12), 0 0 12px rgba(201,149,26,.14); animation: snbInviteOtpPop .22s ease-out; }
                            .snb-invite-otp-done { box-shadow: 0 0 15px rgba(70,163,106,.25); animation: snbInviteOtpPop .65s ease-out both; }
                            .snb-invite-otp-confirmed { animation: snbInviteOtpPop .8s ease-out .2s both; }
                            @keyframes snbInviteOtpPop { from { transform: scale(.9); opacity: .55; } to { transform: scale(1); opacity: 1; } }
                            @media (prefers-reduced-motion: reduce) { .snb-invite-otp-filled, .snb-invite-otp-done, .snb-invite-otp-confirmed { animation: none; } }
                        `}</style>
                    </div>
                )}

                {currentStep === 3 && (
                    <div className="mt-6">
                        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                            <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-5 w-5" /> Your email has been verified.</p>
                            <p className="mt-1 pl-7">Review your name and enter your personal mobile number before continuing.</p>
                        </div>

                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                            <label className="block">
                                <span className="text-sm font-semibold text-[#2D194D]">Full name</span>
                                <input
                                    value={staffName}
                                    onChange={(event) => setStaffName(event.target.value)}
                                    className="mt-2 h-12 w-full rounded-xl border border-[#DCD2E8] px-4 text-[#261641] outline-none focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10"
                                />
                            </label>

                            <label className="block">
                                <span className="text-sm font-semibold text-[#2D194D]">Verified email</span>
                                <input
                                    value={details.staff_email}
                                    readOnly
                                    className="mt-2 h-12 w-full rounded-xl border border-[#E3DDEA] bg-[#F7F5F9] px-4 text-[#746A7D]"
                                />
                            </label>
                            <label className="block sm:col-span-2">
                                <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2D194D]"><Phone className="h-4 w-4" /> Your mobile number</span>
                                <input
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel-national"
                                    placeholder={MOBILE_PHONE_PLACEHOLDER}
                                    value={phone}
                                    onChange={(event) => { setPhone(formatMobileInput(event.target.value)); if (error === "This mobile number is already registered.") setError(""); }}
                                    className="mt-2 h-12 w-full rounded-xl border border-[#DCD2E8] px-4 text-[#261641] outline-none focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10"
                                />
                                <span className="mt-1.5 block text-xs text-[#74687E]">{MOBILE_PHONE_HELP}</span>
                                {error === "This mobile number is already registered." && <span role="alert" className="mt-1.5 block text-sm text-red-600">{error}</span>}
                            </label>
                        </div>

                        <div className="mt-6">
                            <h3 className="text-lg font-bold text-[#291548]">Access you’ll receive</h3>
                            <div className="mt-3"><PermissionChips permissions={details.permissions} /></div>
                        </div>
                    </div>
                )}

                {currentStep === 4 && (
                    <div className="mt-6">
                        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                            <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-5 w-5" /> Details confirmed.</p>
                            <p className="mt-1 pl-7">Create a password to activate your staff account.</p>
                        </div>

                        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_250px]">
                            <div className="space-y-4">
                                <label className="block">
                                    <span className="text-sm font-semibold text-[#2D194D]">Password</span>
                                    <div className="relative mt-2">
                                        <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#80748B]" />
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            value={password}
                                            onChange={(event) => { setPassword(event.target.value); if (error === "Passwords do not match. Try again.") setError(""); }}
                                            className="h-12 w-full rounded-xl border border-[#DCD2E8] pl-12 pr-12 text-[#261641] outline-none focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10"
                                        />
                                        <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#756A82]">
                                            {showPassword ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                                        </button>
                                    </div>
                                </label>

                                <label className="block">
                                    <span className="text-sm font-semibold text-[#2D194D]">Confirm password</span>
                                    <div className="relative mt-2">
                                        <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#80748B]" />
                                        <input
                                            type={showConfirmPassword ? "text" : "password"}
                                            value={confirmPassword}
                                            onChange={(event) => { setConfirmPassword(event.target.value); if (error === "Passwords do not match. Try again.") setError(""); }}
                                            className="h-12 w-full rounded-xl border border-[#DCD2E8] pl-12 pr-12 text-[#261641] outline-none focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10"
                                        />
                                        <button type="button" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#756A82]">
                                            {showConfirmPassword ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                                        </button>
                                    </div>
                                    {error === "Passwords do not match. Try again." && (
                                        <p role="alert" className="mt-1.5 text-sm text-red-600">{error}</p>
                                    )}
                                </label>

                                <div className="flex items-start gap-3 text-sm">
                                    <input
                                        type="checkbox"
                                        checked={acceptedTerms}
                                        disabled={
                                            !hasViewedTerms ||
                                            !hasViewedPrivacy ||
                                            submitting
                                        }
                                        onChange={(event) =>
                                            setAcceptedTerms(event.target.checked)
                                        }
                                        aria-label="Agree to the Terms of Service and acknowledge the Privacy Policy"
                                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#2D1B4E] disabled:cursor-not-allowed"
                                    />

                                    <p
                                        className={
                                            hasViewedTerms && hasViewedPrivacy
                                                ? "text-[#5C5066]"
                                                : "text-[#A39AA9]"
                                        }
                                    >
                                        I agree to the{" "}
                                        <button
                                            type="button"
                                            onClick={() => setLegalDocument("terms")}
                                            className={[
                                                "underline underline-offset-2 transition hover:text-[#5B35A5] focus-visible:outline focus-visible:outline-2",
                                                hasViewedTerms
                                                    ? "text-[#8060AF] font-medium"
                                                    : "text-[#2D1B4E] font-semibold",
                                            ].join(" ")}
                                        >
                                            Terms of Service
                                        </button>{" "}
                                        and acknowledge the{" "}
                                        <button
                                            type="button"
                                            onClick={() => setLegalDocument("privacy")}
                                            className={[
                                                "underline underline-offset-2 transition hover:text-[#5B35A5] focus-visible:outline focus-visible:outline-2",
                                                hasViewedPrivacy
                                                    ? "text-[#8060AF] font-medium"
                                                    : "text-[#2D1B4E] font-semibold",
                                            ].join(" ")}
                                        >
                                            Privacy Policy
                                        </button>
                                    </p>
                                </div>
                            </div>

                            <div>
                                <p className="text-sm font-semibold text-[#2D1B4E]">Password must include:</p>
                                <div className="mt-2 space-y-1.5 text-sm">
                                    {[
                                        [passwordChecks.length, "At least 8 characters"],
                                        [passwordChecks.uppercase, "At least one uppercase letter (A–Z)"],
                                        [passwordChecks.lowercase, "At least one lowercase letter (a–z)"],
                                        [passwordChecks.number, "At least one number (0–9)"],
                                        [passwordChecks.special, "At least one special character (!, @, #, etc.)"],
                                    ].map(([valid, label]) => (
                                        <p key={String(label)} className={`flex items-center gap-2 ${valid ? "font-medium text-[#168A4A]" : "text-[#7A6E88]"}`}>
                                            <CheckCircle2 className={`h-4 w-4 shrink-0 ${valid ? "text-[#1AA05A]" : "text-[#8E8497]"}`} /> <span>{String(label)}</span>
                                        </p>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <div className="mt-7 flex items-center justify-between gap-3 border-t border-[#EEE8F2] pt-5">
                    <button
                        type="button"
                        onClick={() => {
                            setError("");
                            if (currentStep === 1) handleClose();
                            else setCurrentStep((step) => step === 3 && otpVerifiedAnimation ? 1 : Math.max(1, step - 1));
                        }}
                        disabled={submitting}
                        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#CFC3DE] bg-white px-5 font-semibold text-[#35204F] disabled:opacity-50"
                    >
                        {currentStep === 1 ? <X className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
                        {currentStep === 1 ? "Cancel" : "Back"}
                    </button>

                    {currentStep !== 2 && <button
                        type="button"
                        disabled={submitting || (currentStep === 4 && (!hasViewedTerms || !hasViewedPrivacy || !acceptedTerms))}
                        onClick={() => {
                            if (currentStep === 1) void sendVerificationCode();
                            if (currentStep === 3) void saveStaffDetails();
                            if (currentStep === 4) void activateAccount();
                        }}
                        className="inline-flex h-12 min-w-[180px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2D1B4E] to-[#3D2560] px-6 font-bold text-white shadow-lg shadow-[#2D1B4E]/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {submitting ? (
                            <span role="status" className="snb-invite-loading-text">
                                {currentStep === 1 ? "Sending..." : currentStep === 3 ? "Saving..." : "Activating..."}
                            </span>
                        ) : (
                            <>
                                {currentStep === 1 && "Continue"}
                                {currentStep === 3 && "Save & Continue"}
                                {currentStep === 4 && "Activate account"}
                                <ArrowRight className="h-5 w-5" />
                            </>
                        )}
                    </button>}
                </div>
            </div>
        );
    };

    return (
        <main className="relative min-h-screen overflow-hidden bg-[#F7F4FB] font-sans">
            <style>{`
                @keyframes snbInviteStageIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes snbInviteLoadingFade {
                    0%, 100% { opacity: 1; } 50% { opacity: .4; }
                }
                @keyframes snbInviteDialogFade {
                    from { opacity: 0; transform: translateY(14px) scale(.985); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
                @keyframes snbInviteOtpFade {
                    from { opacity: 0; transform: translateY(14px) scale(.985); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
                .snb-invite-stage-enter { animation: snbInviteStageIn .34s ease-out both; }
                .snb-invite-stage-enter.snb-invite-otp-stage { animation: snbInviteOtpFade .55s cubic-bezier(.2,.75,.2,1) both; }
                .snb-invite-dialog-enter { animation: snbInviteDialogFade .38s cubic-bezier(.2,.75,.2,1) both; }
                .snb-invite-loading-text { animation: snbInviteLoadingFade 1.15s ease-in-out infinite; }
                @media (prefers-reduced-motion: reduce) {
                    .snb-invite-stage-enter, .snb-invite-otp-stage, .snb-invite-dialog-enter, .snb-invite-loading-text { animation: none; }
                }
            `}</style>
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
                <LandingPage onSignupSuccess={() => undefined} />
            </div>

            <div className="fixed inset-0 z-40 bg-[#160A2A]/38 backdrop-blur-[2px]" />

            <div className="relative z-50 flex min-h-screen items-center justify-center p-3 sm:p-6">
                <section
                    role="dialog"
                    aria-modal="true"
                    aria-label="Accept staff invitation"
                    className="snb-invite-dialog-enter flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/80 bg-white shadow-2xl md:h-[min(760px,94vh)] md:min-h-[680px]"
                >
                    <header className="relative z-20 shrink-0 overflow-hidden border-b border-white/10 bg-[linear-gradient(135deg,_#3D2468_0%,_#2D1B4E_52%,_#24143D_100%)] px-5 py-4 sm:px-6">
                        <div className="pointer-events-none absolute -left-16 -top-20 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                        <div className="pointer-events-none absolute -right-10 -top-16 h-36 w-36 rounded-full bg-[#C9951A]/15 blur-2xl" />

                        <div className="relative flex w-full items-center justify-between gap-4">
                            <div className="flex min-w-0 items-center gap-2.5">
                                <Image
                                    src="/logo.png"
                                    alt="StockNBook logo"
                                    width={52}
                                    height={52}
                                    priority
                                    className="h-9 w-9 shrink-0 object-contain"
                                />

                                <div className="min-w-0">
                                    <span
                                        className={`${lora.className} block truncate text-xl font-bold tracking-[-0.04em] text-white`}
                                    >
                                        Stock<span className="text-[#D4A126]">N</span>Book
                                    </span>
                                    <span className="mt-0.5 block text-xs font-medium text-white/65">
                                        Secure staff invitation
                                    </span>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={handleClose}
                                aria-label="Close invitation"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/75 transition hover:bg-white/10 hover:text-white"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                    </header>

                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
                        <div key={currentStep} className={`snb-invite-stage-enter ${currentStep === 2 ? "snb-invite-otp-stage" : ""} mx-auto w-full max-w-[820px] px-5 pb-7 pt-6 sm:px-7 sm:pb-8 lg:px-8`}>
                            {renderBody()}
                        </div>
                    </div>
                </section>
            </div>

            {legalDocument && (
                <PolicyDialog
                    document={legalDocument}
                    role="staff"
                    branchName={details?.branch_name}
                    onClose={() => setLegalDocument(null)}
                    onReviewed={() => {
                        if (legalDocument === "terms") setHasViewedTerms(true);
                        else setHasViewedPrivacy(true);
                        setLegalDocument(null);
                    }}
                />
            )}
        </main>
    );
}

export default function AcceptStaffInvitePage() {
    return (
        <Suspense
            fallback={
                <main className="flex min-h-screen items-center justify-center bg-[#F7F4FB]">
                    <Loader2 className="h-9 w-9 animate-spin text-[#2D1B4E]" />
                </main>
            }
        >
            <AcceptStaffInviteContent />
        </Suspense>
    );
}