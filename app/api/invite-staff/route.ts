import { sessionAuthorization, rejectCrossOrigin } from "../_helpers/require-effective-plan-feature";
import { NextRequest, NextResponse } from "next/server";
import { handler } from "../../../lambda-auth/index.js";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const rejected = rejectCrossOrigin(req); if (rejected) return rejected;
    try {
        const body = await req.json();
        if (!["get_staff_invite", "send_staff_invite_otp", "verify_staff_invite_otp", "update_staff_invite_details", "accept_staff_invite"].includes(body.action)) return NextResponse.json({error:"Unsupported invitation action."},{status:400});

        const event = {
            headers: {
                "Content-Type": "application/json",
                Authorization: ["get_staff_invite", "send_staff_invite_otp", "verify_staff_invite_otp", "update_staff_invite_details", "accept_staff_invite"].includes(body.action) ? "" : sessionAuthorization(req),
            },
            body: JSON.stringify(body),
            requestContext: {
                http: {
                    method: "POST",
                },
            },
        };

        const response = await handler(event);

        if (!response) {
            return NextResponse.json(
                { error: "Invalid response from staff invitation server" },
                { status: 502 }
            );
        }

        let data: unknown = {};

        try {
            data = response.body ? JSON.parse(response.body) : {};
        } catch {
            data = {
                error:
                    response.body ||
                    "Invalid response from staff invitation server",
            };
        }

        if (data && typeof data === "object" && "token" in data) delete (data as { token?: unknown }).token;
        return NextResponse.json(data, {
            status: response.statusCode || 200,
        });
    } catch (error) {
        console.error("Local staff invitation route error:", error);
        return NextResponse.json(
            { error: "Staff invitation server error" },
            { status: 500 }
        );
    }
}