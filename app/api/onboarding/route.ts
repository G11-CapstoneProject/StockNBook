import { sessionAuthorization, rejectCrossOrigin } from "../_helpers/require-effective-plan-feature";
import { NextRequest, NextResponse } from "next/server";
import { handler } from "../../../lambda-auth/index.js";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const rejected = rejectCrossOrigin(req); if (rejected) return rejected;
    try {
        const body = await req.json();

        const event = {
            headers: {
                "Content-Type": "application/json",
                Authorization: sessionAuthorization(req) || "",
            },
            body: JSON.stringify({
                action: "save_onboarding",
                send_invitation_emails: true,
                ...body,
            }),
            requestContext: {
                http: {
                    method: "POST",
                },
            },
        };

        const response = await handler(event);

        if (!response) {
            return NextResponse.json(
                { error: "Invalid response from onboarding server" },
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
                    "Invalid response from onboarding server",
            };
        }

        return NextResponse.json(data, {
            status: response.statusCode || 200,
        });
    } catch (error) {
        console.error("Local onboarding route error:", error);

        return NextResponse.json(
            { error: "Onboarding server error" },
            { status: 500 }
        );
    }
}