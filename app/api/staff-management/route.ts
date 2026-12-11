import { sessionAuthorization, rejectCrossOrigin } from "../_helpers/require-effective-plan-feature";
import { NextRequest, NextResponse } from "next/server";
import { handler } from "../../../lambda-auth/index.js";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const rejected = rejectCrossOrigin(req); if (rejected) return rejected;
    try {
        const body = await req.json();
        if (!["get_staff", "invite_staff", "update_staff_permissions", "deactivate_staff", "reactivate_staff", "resend_staff_invite"].includes(body.action)) return NextResponse.json({error:"Unsupported staff action."},{status:400});

        const event = {
            headers: {
                "Content-Type": "application/json",
                Authorization: sessionAuthorization(req) || "",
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
                { error: "No response from the staff management server." },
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
                    "Invalid response from staff management server",
            };
        }

        return NextResponse.json(data, {
            status: response.statusCode || 200,
        });
    } catch (error) {
        console.error("Local staff management route error:", error);
        return NextResponse.json(
            { error: "Staff management server error" },
            { status: 500 }
        );
    }
}