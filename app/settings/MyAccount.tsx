"use client";

import { useEffect, useState, useId, type FormEvent, type InputHTMLAttributes } from "react";
import { UserRound, ShieldCheck, Mail, Eye, EyeOff, Lock, Pencil, ChevronRight, CheckCircle2, AlertCircle } from "lucide-react";

type Profile = { full_name: string; email: string; role: string };
const field = "h-12 w-full rounded-lg border border-[#EBE4F0] bg-white px-4 text-sm outline-none transition focus:border-[#2D1B4E] focus:ring-4 focus:ring-[#2D1B4E]/10";
const button = "inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#2B174C] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1B0D31] disabled:opacity-50 disabled:cursor-not-allowed";
const secondary = "inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-[#E6DDF0] bg-white px-3 py-2 text-sm font-semibold text-[#4E2C66] hover:bg-[#F5EFFA] disabled:opacity-50";
const panel = "rounded-[14px] border border-[#E6DDF0] bg-white p-3 sm:px-5 sm:py-3 shadow-sm space-y-2";
function PasswordField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
    const [visible, setVisible] = useState(false);
    const id = useId();
    return (
        <div className="w-full max-w-xl">
            <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#1A1220]">{label}</label>
            <div className={`flex items-center gap-3 rounded-lg border px-4 py-3 transition ${props.disabled ? "border-[#EEE8F1] bg-[#F7F4F8]" : "border-[#EBE4F0] bg-white focus-within:border-[#2D1B4E] focus-within:ring-4 focus-within:ring-[#2D1B4E]/10"}`}>
                <Lock className="h-5 w-5 shrink-0 text-[#7A6E88]" aria-hidden="true" />
                <input {...props} id={id} type={visible ? "text" : "password"} placeholder={props.placeholder ?? `Enter ${label.toLowerCase()}`} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#7A6E88] disabled:cursor-not-allowed disabled:text-[#8F8498]" />
                {!props.disabled && <button type="button" onClick={() => setVisible(v => !v)} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={visible} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7A6E88] transition hover:bg-[#F3EFF8] hover:text-[#2D1B4E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2D1B4E]">
                    {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>}
            </div>
        </div>
    );
}
async function account(action: string, values: Record<string,string> = {}) {
    const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
    const res = await fetch("/api/auth", { method:"POST", cache:"no-store", headers:{"Content-Type":"application/json", Authorization:`Bearer ${token}`}, body:JSON.stringify({action,...values}) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Unable to complete request.");
    return data;
}
function signOut() {
    sessionStorage.clear();
    localStorage.removeItem("token");
    window.location.replace("/");
}
export default function MyAccount({ onNameChanged }: { onNameChanged: () => Promise<unknown> }) {
    const [editing,setEditing] = useState<"name"|"email"|"password"|null>(null);
    const [profile,setProfile] = useState<Profile|null>(null);
    const [name,setName] = useState("");
    const [email,setEmail] = useState("");
    const [emailPassword,setEmailPassword] = useState("");
    const [otp,setOtp] = useState("");
    const [sent,setSent] = useState(false);
    const [current,setCurrent] = useState("");
    const [password,setPassword] = useState("");
    const [confirm,setConfirm] = useState("");
    const [busy,setBusy] = useState("");
    const [feedback,setFeedback] = useState<{section:string; text:string; error:boolean}|null>(null);
    const [loading,setLoading] = useState(true);
    const [reload,setReload] = useState(0);
    useEffect(() => {
        let active = true;
        setLoading(true);
        account("self_account_get").then(data => { if(active) { setProfile(data); setName(data.full_name); setFeedback(null); } }).catch(err => { if(active) setFeedback({section:"load",text:err.message,error:true}); }).finally(() => { if(active) setLoading(false); });
        return () => { active = false; };
    },[reload]);
    async function run(section:string, task:()=>Promise<void>) {
        setBusy(section); setFeedback(null);
        try { await task(); } catch(err) { setFeedback({section,text:err instanceof Error ? err.message : "Something went wrong.",error:true}); }
        finally { setBusy(""); }
    }
    function closeEditor() {
        setEditing(null); setName(profile?.full_name || ""); setEmail(""); setEmailPassword(""); setOtp(""); setSent(false); setCurrent(""); setPassword(""); setConfirm(""); setFeedback(null);
    }
    function openEditor(section:"name"|"email"|"password") { closeEditor(); setEditing(section); }
    function message(section:string) {
        return feedback?.section === section ? <p role={feedback.error ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${feedback.error ? "border-red-200 bg-red-50 text-[#B42318]" : "border-green-200 bg-green-50 text-[#25643E]"}`}>{feedback.error ? <AlertCircle size={18} className="shrink-0"/> : <CheckCircle2 size={18} className="shrink-0"/>}{feedback.text}</p> : null;
    }
    function submitName(e:FormEvent) { e.preventDefault(); if(profile?.role !== "owner") return; void run("name",async()=>{
        const data = await account("self_account_name",{full_name:name}); setProfile(data); setName(data.full_name);
        setEditing(null); setFeedback({section:"name",text:data.message,error:false});
        try { await onNameChanged(); } catch { /* Saved; normal current-user refresh can retry. */ }
    }); }
    function submitEmail(e:FormEvent) { e.preventDefault(); if(profile?.role !== "owner") return; void run("email",async()=>{
        const data = await account(sent ? "self_account_email_confirm" : "self_account_email_request", {new_email:email,current_password:emailPassword,...(sent ? {otp} : {})});
        if(data.sign_in_required) { signOut(); return; }
        setSent(true); setEmailPassword(""); setFeedback({section:"email",text:data.message+" Enter the code within 5 minutes and re-enter your current password.",error:false});
    }); }
    function submitPassword(e:FormEvent) { e.preventDefault(); void run("password",async()=>{
        const data = await account("self_account_password",{current_password:current,new_password:password,confirm_password:confirm});
        if(data.sign_in_required) signOut();
    }); }
    if(loading) return <p role="status" className="text-sm text-[#7A6A84]">Loading account information...</p>;
    if(!profile) return <section className={panel}>{message("load")}<button type="button" className={button} onClick={()=>setReload(v=>v+1)}>Retry</button></section>;
    const canEditIdentity = profile.role === "owner";
    return <div className="flex w-full flex-col gap-3">
        <section className={panel}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#20162C]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0E8F8]"><UserRound size={18} className="text-[#4E2C66]" aria-hidden="true"/></span>Personal Information</h2>
            <p className="text-sm leading-snug text-[#7A6A84]">{canEditIdentity ? "Update your name. Your role is assigned by the system." : "Your name and role are managed by the business. Contact your administrator for corrections."}</p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8F4] pt-2"><dl className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <div><dt className="text-xs font-medium text-[#7A6A84]">Full Name</dt><dd className="mt-1 break-words text-sm font-semibold">{profile.full_name}</dd></div>
                <div><dt className="text-xs font-medium text-[#7A6A84]">Account Role</dt><dd className="mt-1 text-sm font-semibold capitalize">{profile.role}</dd></div>
            </dl>
                {canEditIdentity && editing!=="name" && <button type="button" className={secondary+" shrink-0"} disabled={!!busy} aria-expanded={false} onClick={()=>openEditor("name")}><Pencil size={15} aria-hidden="true"/> Edit Name</button>}</div>
            {canEditIdentity && editing==="name" && <form className="space-y-3 rounded-lg border border-[#E6DDF0] bg-[#FCFAFD] p-3 sm:p-4" onSubmit={submitName}>
                <label className="block w-full max-w-xl text-sm font-medium">Full Name<input autoFocus className={field+" mt-2"} value={name} onChange={e=>setName(e.target.value)} maxLength={150} required autoComplete="name"/></label>
                <div className="flex flex-wrap gap-2"><button className={button} disabled={!!busy || !name.trim() || name.trim()===profile.full_name}>{busy==="name"?"Saving...":"Save Changes"}</button><button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
            </form>}
            {message("name")}
        </section>
        <section className={panel}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#20162C]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0E8F8]"><Mail size={18} className="text-[#4E2C66]" aria-hidden="true"/></span>Email Address</h2>
            <p className="text-sm leading-snug text-[#7A6A84]">{canEditIdentity ? "Verify your new email, then sign in again." : "Your login email is managed by the business. Contact your administrator for changes."}</p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8F4] pt-2"><dl className="min-w-0 flex-1"><dt className="text-xs font-medium text-[#7A6A84]">Current Email</dt><dd className="mt-1 break-words [overflow-wrap:anywhere] text-sm font-semibold">{profile.email}</dd></dl>
                {canEditIdentity && editing!=="email" && <button type="button" className={secondary+" shrink-0"} disabled={!!busy} aria-expanded={false} onClick={()=>openEditor("email")}>Change Email <ChevronRight size={16} aria-hidden="true"/></button>}</div>
            {canEditIdentity && editing==="email" && <form className="space-y-3 rounded-lg border border-[#E6DDF0] bg-[#FCFAFD] p-3 sm:p-4" onSubmit={submitEmail}>
                <label className="block w-full max-w-xl text-sm font-medium">New Email<input className={field+" mt-2"} autoFocus type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={255} required readOnly={sent} autoComplete="email"/></label>
                <PasswordField label="Current Password" value={emailPassword} onChange={e=>setEmailPassword(e.target.value)} required autoComplete="current-password"/>
                {sent && <label className="block w-full max-w-xl text-sm font-medium">Verification Code<input className={field+" mt-2"} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/></label>}
                {message("email")}
                <div className="flex flex-wrap gap-3"><button className={button} disabled={!!busy}>{busy==="email"?"Processing...":sent?"Verify and Change Email":"Send Verification Code"}</button>{sent && <button type="button" disabled={!!busy} className="text-sm font-semibold text-[#4E2C66] underline" onClick={()=>{setSent(false);setOtp("");setEmailPassword("");setFeedback(null);}}>Start over / resend code</button>}<button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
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
                <PasswordField label="Confirm New Password" value={confirm} onChange={e=>setConfirm(e.target.value)} required autoComplete="new-password"/>
                {message("password")}
                <div className="flex flex-wrap gap-2"><button className={button} disabled={!!busy || password!==confirm}>{busy==="password"?"Changing...":"Change Password"}</button><button type="button" className={secondary} disabled={!!busy} onClick={closeEditor}>Cancel</button></div>
                {confirm && password!==confirm && <p className="text-sm text-[#B42318]">Passwords do not match.</p>}
            </form>}
        </section>
    </div>;
}
