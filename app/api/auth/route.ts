import { NextRequest, NextResponse } from "next/server";
import { handler } from "../../../lambda-auth/index.js";
import { sessionAuthorization, rejectCrossOrigin } from "../_helpers/require-effective-plan-feature";
export const runtime = "nodejs";
// Emergency signing-key rotation: stop public traffic; generate a new high-entropy
// JWT_SECRET in the secret manager; update every Lambda and Next.js runtime using it;
// redeploy together, drain old instances, verify old JWTs fail, then reopen traffic.
// Outstanding OTPs, invitation links and verification tokens may need reissue.
// Never retain the compromised signing key as a fallback or log the new key.
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/" };
export async function POST(req: NextRequest) {
  const rejected = rejectCrossOrigin(req); if (rejected) return rejected;
  try {
    const body = await req.json();
    const action = ["register", "signup"].includes(body.action) ? "send_signup_otp" : body.action;
    // Never replace a valid browser session with another login or signup.
    if (["login", "platform_admin_login", "verify_signup_otp", "send_signup_otp"].includes(action)) {
      for (const name of ["stocknbook_session", "admin_token"]) {
        const existing = req.cookies.get(name)?.value;
        if (!existing) continue;
        const check = await handler({ headers: { Authorization: `Bearer ${existing}` }, body: JSON.stringify({action:"get_current_user"}), requestContext:{http:{method:"POST"}} });
        const status = check?.statusCode || 503;
        if (status === 200) return NextResponse.json({code:"ACTIVE_SESSION", error:"You are already signed in. Sign out of your current account before signing in to another account."}, {status:409, headers:{"Cache-Control":"no-store"}});
        if (status !== 401) return NextResponse.json({error:"Unable to confirm the current session. Please try again."}, {status:503});
      }
    }
    const logout = ["logout", "admin_logout"].includes(action);
    const authorization = ["login", "platform_admin_login", "send_signup_otp", "verify_signup_otp", "request_password_reset", "verify_password_reset_otp", "reset_password", "get_store_by_slug", "get_public_branches"].includes(action) ? "" : sessionAuthorization(req);
    const response = await handler({ headers: { "Content-Type": "application/json", Authorization: authorization }, body: JSON.stringify({...body, action}), requestContext: {http:{method:"POST"}} });
    if (!response) return NextResponse.json({error:"Authentication server error"},{status:502});
    const data = JSON.parse(response.body || "{}");
    const status = response.statusCode || 200;
    const token = data.token;
    delete data.token;
    const issued = status >= 200 && status < 300 && typeof token === "string" && ["login", "platform_admin_login", "verify_signup_otp"].includes(action);
    if (issued) data.session_established = true;
    if (logout && status === 401) { delete data.error; data.success = true; }
    const result = NextResponse.json(data, {status: logout && status === 401 ? 200 : status, headers:{"Cache-Control":"no-store"}});
    if (issued) {
      const admin = String(data.role).toLowerCase() === "platform_admin";
      result.cookies.set(admin ? "admin_token" : "stocknbook_session", token, {...cookieOptions,maxAge:admin?28800:604800});
      result.cookies.set(admin ? "stocknbook_session" : "admin_token", "", {...cookieOptions,maxAge:0});
    }
    if ((logout && (status === 200 || status === 401)) || (status === 200 && ["self_account_password", "self_account_email_confirm"].includes(action))) {
      for (const name of ["admin_token", "stocknbook_session"]) result.cookies.set(name,"",{...cookieOptions,maxAge:0});
    }
    return result;
  } catch { return NextResponse.json({error:"Authentication server error"},{status:500}); }
}
