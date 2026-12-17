"use client";

import { confirmWorkspaceAction } from "@/hooks/useCurrentUser";

import { useEffect, useState, useId, useRef, type FormEvent, type InputHTMLAttributes } from "react";
import { UserRound, ShieldCheck, Mail, Eye, EyeOff, Lock, Pencil, ChevronRight, CheckCircle2, AlertCircle } from "lucide-react";
import { SkeletonBlock } from "@/components/loading/ModuleSkeletons";

type Profile = { full_name: string; email: string; phone?: string; role: string };
// Same rule as the auth Lambda: 09XXXXXXXXX, +63 9XX..., spaces and dashes are fine.
function normalizeMobile(value = "") {
    const digits = value.replace(/\D/g, "");
    const local = digits.startsWith("63") ? `0${digits.slice(2)}` : (digits.length === 10 && digits.startsWith("9") ? `0${digits}` : digits);
    return /^09\d{9}$/.test(local) ? local : "";
}
function formatMobile(value = "") {
    const p = normalizeMobile(value);
    return p ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : value;
}
const field = "h-12 w-full rounded-lg border border-[#EBE4F0] bg-white px-4 text-sm outline-none transition focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10";
const button = "inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#2B174C] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1B0D31] disabled:opacity-50 disabled:cursor-not-allowed";
const secondary = "inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-[#E6DDF0] bg-white px-3 py-2 text-sm font-semibold text-[#4E2C66] hover:bg-[#F5EFFA] disabled:opacity-50";
const panel = "rounded-[14px] border border-[#E6DDF0] bg-white p-3 sm:px-5 sm:py-3 shadow-sm space-y-2";
// Chrome's password manager fills a saved login into any "email + password"
// form the moment it appears (old email in "New Email", saved password in
// "Current Password"). These fields stay read-only until the person clicks,
// taps or types in them, so nothing is filled in without them choosing it.
function useTypedByUser() {
    const [ready, setReady] = useState(false);
    const arm = () => setReady(true);
    return { locked: !ready, onPointerDown: arm, onKeyDown: arm };
}
function TypedInput(props: InputHTMLAttributes<HTMLInputElement>) {
    const { locked, ...guard } = useTypedByUser();
    return <input {...props} {...guard} readOnly={props.readOnly || locked} />;
}
function PasswordField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
    const [visible, setVisible] = useState(false);
    const { locked, ...guard } = useTypedByUser();
    const id = useId();
    return (
        <div className="w-full max-w-xl">
            <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#1A1220]">{label}</label>
            <div className={`flex items-center gap-3 rounded-lg border px-4 py-3 transition ${props.disabled ? "border-[#EEE8F1] bg-[#F7F4F8]" : "border-[#EBE4F0] bg-white focus-within:border-[#2D1B4E] focus-within:ring-4 focus-within:ring-[#2D1B4E]/10"}`}>
                <Lock className="h-5 w-5 shrink-0 text-[#7A6E88]" aria-hidden="true" />
                <input {...props} {...guard} readOnly={props.readOnly || locked} id={id} type={visible ? "text" : "password"} placeholder={props.placeholder ?? `Enter ${label.toLowerCase()}`} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#7A6E88] disabled:cursor-not-allowed disabled:text-[#8F8498]" />
                {!props.disabled && <button type="button" onClick={() => setVisible(v => !v)} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={visible} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7A6E88] transition hover:bg-[#F3EFF8] hover:text-[#2D1B4E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2D1B4E]">
                    {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>}
            </div>
        </div>
    );
}
async function account(action: string, values: Record<string,string> = {}) {
    const token = sessionStorage.getItem("stocknbook_session_present") || localStorage.getItem("stocknbook_session_present") || "";
    const res = await fetch("/api/auth", { method:"POST", cache:"no-store", headers:{"Content-Type":"application/json", Authorization:`Bearer ${token}`}, body:JSON.stringify({action,...values}) });
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.error || "Unable to complete request."), {code:data.code,retry_after_seconds:data.retry_after_seconds});
    return data;
}
function signOut() {
    sessionStorage.clear();
    localStorage.removeItem("token");
    window.location.replace("/");
}
function validNewPassword(password:string) {
    return Array.from(password).length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/.test(password) && new TextEncoder().encode(password).length <= 72;
}
export default function MyAccount({ onNameChanged }: { onNameChanged: () => Promise<unknown> }) {
    const [editing,setEditing] = useState<"name"|"email"|"password"|null>(null);
    const [profile,setProfile] = useState<Profile|null>(null);
    const [name,setName] = useState("");
    const [phone,setPhone] = useState("");
    const [email,setEmail] = useState("");
    const [emailPassword,setEmailPassword] = useState("");
    const [otp,setOtp] = useState("");
    const [sent,setSent] = useState(false);
    const [current,setCurrent] = useState("");
    const [password,setPassword] = useState("");
    const [confirm,setConfirm] = useState("");
    const [busy,setBusy] = useState("");
    const emailInFlight = useRef(false);
    const [feedback,setFeedback] = useState<{section:string; text:string; error:boolean}|null>(null);
    const [loading,setLoading] = useState(true);
    const [reload,setReload] = useState(0);
    const [otpDeadline,setOtpDeadline] = useState(0);
    const [resendDeadline,setResendDeadline] = useState(0);
    const [now,setNow] = useState(Date.now());
    const otpRemaining = Math.max(0,Math.ceil((otpDeadline-now)/1000));
    const resendRemaining = Math.max(0,Math.ceil((resendDeadline-now)/1000));
    const formatTimer = (seconds:number) => `${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;
    useEffect(()=>{const id=window.setInterval(()=>setNow(Date.now()),250);return ()=>window.clearInterval(id);},[]);
    useEffect(() => {
        let active = true;
        // loading starts true; Retry sets it again before reloading.
        account("self_account_get").then(data => { if(active) { setProfile(data); setName(data.full_name); setPhone(formatMobile(data.phone || "")); setFeedback(null); } }).catch(err => { if(active) setFeedback({section:"load",text:err.message,error:true}); }).finally(() => { if(active) setLoading(false); });
        return () => { active = false; };
    },[reload]);
    async function run(section:string, task:()=>Promise<void>) {
        if(busy || (section === "email" && emailInFlight.current))return;
        if(section === "email") emailInFlight.current = true;
        setBusy(section); setFeedback(null);
        try { await task(); } catch(err) { if(section==="email") { const failure=err as {code?:string;retry_after_seconds?:number}; if(failure.code==="OTP_INVALID" || failure.code==="OTP_ATTEMPTS_EXHAUSTED") setOtpDeadline(0); if(Number(failure.retry_after_seconds)>0) setResendDeadline(Date.now()+Number(failure.retry_after_seconds)*1000); } setFeedback({section,text:err instanceof Error ? err.message : "Something went wrong.",error:true}); }
        finally { if(section === "email") emailInFlight.current = false; setBusy(""); }
    }
    function closeEditor() {
        setEditing(null); setName(profile?.full_name || ""); setPhone(formatMobile(profile?.phone || "")); setEmail(""); setEmailPassword(""); setOtp(""); setSent(false); setCurrent(""); setPassword(""); setConfirm(""); setFeedback(null);
    }
    function openEditor(section:"name"|"email"|"password") { closeEditor(); setEditing(section); }
    function message(section:string) {
        return feedback?.section === section ? <p role={feedback.error ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${feedback.error ? "border-red-200 bg-red-50 text-[#B42318]" : "border-green-200 bg-green-50 text-[#25643E]"}`}>{feedback.error ? <AlertCircle size={18} className="shrink-0"/> : <CheckCircle2 size={18} className="shrink-0"/>}{feedback.text}</p> : null;
    }
    // Owner, Manager and Staff can edit their own name and mobile number. The
    // server only ever changes the signed-in account and records it in Audit Logs.
    function submitName(e:FormEvent) { e.preventDefault(); if(!name.trim()||phoneInvalid||phoneMissing)return; void run("name",async()=>{
        if(!await confirmWorkspaceAction("Save personal details","Are you sure you want to save these changes?"))return;
        const data = await account("self_account_name",{full_name:name,phone}); setProfile(data); setName(data.full_name); setPhone(formatMobile(data.phone || ""));
        setEditing(null); setFeedback({section:"name",text:data.message,error:false});
        try { await onNameChanged(); } catch { /* Saved; normal current-user refresh can retry. */ }
    }); }
    function submitEmail(e:FormEvent) { e.preventDefault(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())||!emailPassword||(sent&&(otpRemaining===0||!/^\d{6}$/.test(otp)))||(!sent&&resendRemaining>0))return; void run("email",async()=>{
        if(sent&&!await confirmWorkspaceAction("Change sign-in email","Are you sure you want to change your sign-in email address?"))return;
        const data = await account(sent ? "self_account_email_confirm" : "self_account_email_request", {new_email:email,current_password:emailPassword,...(sent ? {otp} : {})});
        if(data.sign_in_required) { signOut(); return; }
        // The password was already checked before the code was sent, so it is
        // kept for the confirm step instead of asking the person to type it again.
        setNow(Date.now()); setOtpDeadline(Date.now()+Number(data.expires_in || 180)*1000); setResendDeadline(Date.now()+Number(data.resend_in || 180)*1000); setSent(true); setFeedback({section:"email",text:data.message,error:false});
    }); }
    function submitPassword(e:FormEvent) { e.preventDefault(); if(!current||password!==confirm||!validNewPassword(password))return; void run("password",async()=>{
        if(!await confirmWorkspaceAction("Change password","Are you sure you want to change your password? You will be signed out."))return;
        const data = await account("self_account_password",{current_password:current,new_password:password,confirm_password:confirm});
        if(data.sign_in_required) signOut();
    }); }
    if(loading) return <div role="status" className="flex w-full flex-col gap-3">
        <span className="sr-only">Loading account information</span>
        {[0, 1, 2].map(index => <section key={index} className={panel} aria-hidden="true">
            <div className="flex items-center gap-2"><SkeletonBlock className="h-8 w-8 shrink-0 rounded-lg" /><SkeletonBlock className="h-4 w-40" /></div>
            <SkeletonBlock className="h-3 w-3/4" />
            <div className="grid gap-2 border-t border-[#EFE8F4] pt-2 sm:grid-cols-3"><SkeletonBlock className="h-9 w-full" /><SkeletonBlock className="h-9 w-full" /><SkeletonBlock className="h-9 w-full" /></div>
        </section>)}
    </div>;
    if(!profile) return <section className={panel}>{message("load")}<button type="button" className={button} onClick={()=>{ setLoading(true); setReload(v=>v+1); }}>Retry</button></section>;
    const phoneInvalid = phone.trim() !== "" && !normalizeMobile(phone);
    const phoneMissing = phone.trim() === "" && !!profile.phone;
    const detailsUnchanged = name.trim() === profile.full_name && normalizeMobile(phone) === normalizeMobile(profile.phone || "");
    return <div className="flex w-full flex-col gap-3">
        <section className={panel}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#20162C]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0E8F8]"><UserRound size={18} className="text-[#4E2C66]" aria-hidden="true"/></span>Personal Information</h2>
            <p className="text-sm leading-snug text-[#7A6A84]">Update your name and mobile number. Your role is set by the business. Your mobile number is never shown to customers.</p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8F4] pt-2"><dl className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3">
                <div><dt className="text-xs font-medium text-[#7A6A84]">Full Name</dt><dd className="mt-1 break-words text-sm font-semibold">{profile.full_name}</dd></div>
                <div><dt className="text-xs font-medium text-[#7A6A84]">Mobile Number</dt><dd className={`mt-1 whitespace-nowrap text-sm ${profile.phone ? "font-semibold" : "text-[#7A6A84]"}`}>{profile.phone ? formatMobile(profile.phone) : "Not added"}</dd></div>
                <div><dt className="text-xs font-medium text-[#7A6A84]">Account Role</dt><dd className="mt-1 text-sm font-semibold capitalize">{profile.role}</dd></div>
            </dl>
                {editing!=="name" && <button type="button" className={secondary+" shrink-0"} disabled={!!busy} aria-expanded={false} onClick={()=>openEditor("name")}><Pencil size={15} aria-hidden="true"/> Edit Details</button>}</div>
            {editing==="name" && <form className="space-y-3 rounded-lg border border-[#E6DDF0] bg-[#FCFAFD] p-3 sm:p-4" onSubmit={submitName} noValidate>
                <label className="block w-full max-w-xl text-sm font-medium">Full Name<input autoFocus className={field+" mt-2"} value={name} onChange={e=>setName(e.target.value)} maxLength={150} required autoComplete="name"/></label>
                <label className="block w-full max-w-xl text-sm font-medium">Mobile Number<input className={field+" mt-2"} type="tel" inputMode="tel" value={phone} onChange={e=>setPhone(e.target.value)} onBlur={()=>{ if(normalizeMobile(phone)) setPhone(formatMobile(phone)); }} maxLength={16} placeholder="0912 345 6789" autoComplete="tel" aria-invalid={phoneInvalid || phoneMissing} aria-describedby="my-account-phone-hint"/></label>
                <p id="my-account-phone-hint" className={`text-xs ${phoneInvalid || phoneMissing ? "text-[#B42318]" : "text-[#7A6A84]"}`}>{phoneMissing ? "Enter your mobile number. It can't be left blank." : phoneInvalid ? "Use an 11-digit number that starts with 09, like 0912 345 6789." : "11-digit Philippine mobile number, like 0912 345 6789."}</p>
                {message("name")}
                <div className="flex flex-wrap gap-2"><button className={button} disabled={!!busy || !name.trim() || phoneInvalid || phoneMissing || detailsUnchanged}>{busy==="name"?"Saving...":"Save Changes"}</button><button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
            </form>}
            {editing!=="name" && message("name")}
        </section>
        <section className={panel}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#20162C]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0E8F8]"><Mail size={18} className="text-[#4E2C66]" aria-hidden="true"/></span>Email Address</h2>
            <p className="text-sm leading-snug text-[#7A6A84]">Changing your sign-in email needs your password and a code sent to the new email. We will also notify your old email.</p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8F4] pt-2"><dl className="min-w-0 flex-1"><dt className="text-xs font-medium text-[#7A6A84]">Current Email</dt><dd className="mt-1 break-words [overflow-wrap:anywhere] text-sm font-semibold">{profile.email}</dd></dl>
                {editing!=="email" && <button type="button" className={secondary+" shrink-0"} disabled={!!busy} aria-expanded={false} onClick={()=>openEditor("email")}>Change Email <ChevronRight size={16} aria-hidden="true"/></button>}</div>
            {editing==="email" && <form className="space-y-3 rounded-lg border border-[#E6DDF0] bg-[#FCFAFD] p-3 sm:p-4" onSubmit={submitEmail}>
                <label className="block w-full max-w-xl text-sm font-medium">New Email<TypedInput className={field+" mt-2"} autoFocus type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={255} required readOnly={sent} autoComplete="off"/></label>
                {sent ? <p className="flex items-center gap-2 text-sm font-medium text-[#25643E]"><CheckCircle2 size={16} aria-hidden="true"/> Password confirmed</p>
                    : <PasswordField label="Current Password" value={emailPassword} onChange={e=>setEmailPassword(e.target.value)} required autoComplete="current-password"/>}
                {sent && <label className="block w-full max-w-xl text-sm font-medium">Verification Code<input className={field+" mt-2"} autoFocus value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} disabled={otpRemaining===0 || !!busy} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/></label>}
                {sent && <div role="status" className="text-sm tabular-nums text-[#6F45B8]">{otpRemaining>0 ? <p className="mt-2 text-xs text-[#7A6E88]">Code expires in {formatTimer(otpRemaining)}</p> : <p className="mt-2 text-xs text-red-600">Code expired. Request another when available.</p>}</div>}
                {message("email")}
                <div className="flex flex-wrap gap-3"><button className={button} disabled={!!busy || (sent ? otpRemaining===0 : resendRemaining>0)}>{busy==="email"?"Processing...":sent?"Verify and Change Email":"Send Verification Code"}</button>{sent && <button type="button" disabled={!!busy || otpRemaining>0 || resendRemaining>0} className="text-sm font-semibold text-[#4E2C66] underline disabled:opacity-50" onClick={()=>{setSent(false);setOtp("");setEmailPassword("");setFeedback(null);}}>Resend</button>}<button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
            </form>}
        </section>
        <section className={panel}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#20162C]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0E8F8]"><ShieldCheck size={18} className="text-[#4E2C66]" aria-hidden="true"/></span>Account Security</h2>
            <p className="text-sm leading-snug text-[#7A6A84]">Update your sign-in password.</p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8F4] pt-2"><dl className="min-w-0 flex-1"><dt className="text-xs font-medium text-[#7A6A84]">Password</dt><dd className="mt-1 flex items-center gap-2 text-sm font-semibold"><Lock size={14} className="text-[#7A6E88]" aria-hidden="true"/> Protected</dd></dl>
                {editing!=="password" && <button type="button" className={secondary+" shrink-0"} disabled={!!busy} aria-expanded={false} onClick={()=>openEditor("password")}>Change Password <ChevronRight size={16} aria-hidden="true"/></button>}</div>
            {editing==="password" && <form className="space-y-3 rounded-lg border border-[#E6DDF0] bg-[#FCFAFD] p-3 sm:p-4" onSubmit={submitPassword}>
                <p className="text-sm leading-snug text-[#7A6A84]">Changing your password signs you out. Use at least 8 characters with uppercase, lowercase, a number and a special character.</p>
                <PasswordField label="Current Password" autoFocus value={current} onChange={e=>setCurrent(e.target.value)} required autoComplete="current-password"/>
                <PasswordField label="New Password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete="new-password"/>
                {password&& (!validNewPassword(password))&&<p className="text-sm text-red-600">Use at least 8 characters, uppercase, lowercase, a number and a special character (maximum 72 UTF-8 bytes).</p>}
                <PasswordField label="Confirm New Password" value={confirm} onChange={e=>setConfirm(e.target.value)} required autoComplete="new-password"/>
                {confirm && password!==confirm && <p className="text-sm text-[#B42318]">Passwords do not match.</p>}
                {message("password")}
                <div className="flex flex-wrap gap-2"><button className={button} disabled={!!busy || password!==confirm || !current || !validNewPassword(password)}>{busy==="password"?"Changing...":"Change Password"}</button><button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
            </form>}
        </section>
    </div>;
}