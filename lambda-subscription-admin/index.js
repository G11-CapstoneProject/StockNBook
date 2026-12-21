const mysql = require("mysql2/promise");
const tls = require("node:tls");

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// ===== ENV SECURITY CHANGE: Required JWT environment variable BEGIN =====
function requiredEnv(name) {
    const value = process.env[name];
    if (typeof value !== "string" || !value.trim()) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}

const JWT_SECRET = requiredEnv("JWT_SECRET");
// ===== ENV SECURITY CHANGE: Required JWT environment variable END =====



const PAYMENT_STATUSES = ["PENDING", "APPROVED", "REJECTED"];
const SUBSCRIPTION_STATUSES = ["ACTIVE", "EXPIRING", "EXPIRED", "CANCELLED"];
const CHANGE_TYPES = ["upgrade", "downgrade", "renewal", "cancellation", "admin_override"];
const REJECTION_REASONS = [
    "Payment not found",
    "Incorrect amount",
    "Invalid reference number",
    "Duplicate reference number",
    "Unclear payment proof",
    "Payment details do not match",
    "Other",
];

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "*")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

// Database TLS: local DB_SSL=false; Azure DB_SSL=true requires trusted CA and hostname verification.
function stocknbookDatabaseTlsOptions() {
    const mode = String(process.env.DB_SSL ?? "false").trim().toLowerCase();
    if (mode !== "true" && mode !== "false") {
        throw new Error("DB_SSL must be true or false.");
    }
    if (process.env.NODE_ENV === "production" && mode !== "true") {
        throw new Error("DB_SSL=true is required for production database connections.");
    }
    if (mode === "false") return undefined;

    const caPath = String(process.env.DB_SSL_CA_PATH || "").trim();
    return {
        rejectUnauthorized: true,
        verifyIdentity: true,
        minVersion: "TLSv1.2",
        ...(caPath ? { ca: require("node:fs").readFileSync(caPath, "utf8") } : {}),
    };
}

const dbConfig = {
    // ===== ENV SECURITY CHANGE: MySQL environment configuration BEGIN =====
    host: requiredEnv("DB_HOST"),
    user: requiredEnv("DB_USER"),
    password: requiredEnv("DB_PASSWORD"),
    database: requiredEnv("DB_NAME"),
    port: Number(process.env.DB_PORT || 3306),
    // ===== ENV SECURITY CHANGE: MySQL environment configuration END =====
    ssl: stocknbookDatabaseTlsOptions(),
};

const pool = mysql.createPool({
    ...dbConfig,
    timezone: "+08:00",
    dateStrings: ["DATE"],
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
});
// Keep NOW() and DATETIME defaults on the same Manila clock as the driver.
pool.on("connection", (connection) => {
    connection.query("SET SESSION time_zone = '+08:00'", (error) => {
        if (error) connection.destroy();
    });
});

function httpError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function response(event, statusCode, body) {
    const origin = event.headers?.origin || event.headers?.Origin || "";
    const allowOrigin = allowedOrigins.includes("*")
        ? "*"
        : allowedOrigins.includes(origin)
            ? origin
            : allowedOrigins[0] || "*";

    return {
        statusCode,
        headers: {
            "Access-Control-Allow-Origin": allowOrigin,
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Access-Control-Allow-Methods": "OPTIONS, POST",
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    };
}

function getHttpMethod(event) {
    return (
        event.requestContext?.http?.method ||
        event.httpMethod ||
        "POST"
    ).toUpperCase();
}

function parseBody(event) {
    if (!event.body) return {};

    const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body;

    try {
        return JSON.parse(rawBody);
    } catch {
        throw httpError(400, "Invalid JSON request body.");
    }
}

function text(value, maxLength = 500) {
    return String(value ?? "").trim().slice(0, maxLength);
}

function requiredText(value, label, maxLength = 500) {
    const result = text(value, maxLength);
    if (!result) throw httpError(400, `${label} is required.`);
    return result;
}

function positiveId(value, label) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
        throw httpError(400, `${label} must be a valid positive number.`);
    }
    return parsed;
}

function optionalId(value) {
    if (value === null || value === undefined || value === "") return null;
    return positiveId(value, "ID");
}

function normalizeStatus(value) {
    return String(value || "").trim().toUpperCase();
}

function normalizeDate(value) {
    if (!value) return null;
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw httpError(400, "Invalid date value.");
    return date.toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" });
}

function addMonths(dateOnly, months) {
    const [year, month, day] = String(dateOnly).split("-").map(Number);
    const index = month - 1 + Number(months);
    const targetYear = year + Math.floor(index / 12);
    const targetMonth = ((index % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    const targetDay = Math.min(day, lastDay);
    return new Date(Date.UTC(targetYear, targetMonth, targetDay)).toISOString().slice(0, 10);
}

function addDays(dateOnly, days) {
    const date = new Date(`${dateOnly}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + Number(days));
    return date.toISOString().slice(0, 10);
}

function today() {
    return normalizeDate(new Date());
}

function moneyCents(value) {
    return Math.round(Number(value || 0) * 100);
}

function displaySubscriptionStatus(status, expiresAt) {
    const normalized = normalizeStatus(status);
    if (normalized === "CANCELLED") return "CANCELLED";
    if (!expiresAt) return normalized || "ACTIVE";

    const expiry = normalizeDate(expiresAt);
    const now = today();
    if (expiry < now) return "EXPIRED";
    if (expiry <= addDays(now, 7)) return "EXPIRING";
    return "ACTIVE";
}

function lowerStatus(status) {
    return normalizeStatus(status).toLowerCase();
}

const BUILT_IN_SUBSCRIPTION_PLAN_TIER = {
    starter: 1,
    growth: 2,
    scale: 3,
};

function getSubscriptionPlanTier(plan) {
    if (!plan) return null;

    const explicitTier = Number(plan.tier_order);
    if (Number.isInteger(explicitTier) && explicitTier > 0) {
        return explicitTier;
    }

    return (
        BUILT_IN_SUBSCRIPTION_PLAN_TIER[
            String(plan.name || "").trim().toLowerCase()
            ] ?? null
    );
}

function changeTypeForPlanChange(oldPlan, newPlan) {
    if (!oldPlan) return "upgrade";
    if (Number(newPlan?.id) === Number(oldPlan?.id)) return "renewal";

    const oldTier = getSubscriptionPlanTier(oldPlan);
    const newTier = getSubscriptionPlanTier(newPlan);

    if (oldTier !== null && newTier !== null) {
        return newTier > oldTier ? "upgrade" : "downgrade";
    }

    return Number(newPlan?.price || 0) > Number(oldPlan?.price || 0)
        ? "upgrade"
        : "downgrade";
}

function getBearerToken(headers = {}) {
    const value = headers.Authorization || headers.authorization || "";
    return value.replace(/^Bearer\s+/i, "").trim();
}

async function requirePlatformAdmin(event, connection) {
    const token = getBearerToken(event.headers);
    if (!token) throw httpError(401, "Missing authorization token.");

    let payload;
    try {
        payload = jwt.verify(token, JWT_SECRET);
    } catch {
        throw httpError(401, "Invalid or expired token.");
    }

    if (payload.role !== "PLATFORM_ADMIN") {
        throw httpError(403, "Platform Administrator access is required.");
    }

    const adminId = positiveId(
        payload.platform_admin_id || payload.platformAdminId || payload.user_id || payload.id,
        "Platform Administrator ID"
    );

    const [rows] = await connection.execute(
        `SELECT id AS platform_admin_id, full_name, email, role, status, auth_version,
                CASE WHEN LOWER(status) = 'active' THEN 1 ELSE 0 END AS is_active
         FROM platform_admins
         WHERE id = ?
             LIMIT 1`,
        [adminId]
    );

    const admin = rows[0];
    const activeFlag = admin ? Number(admin.is_active) === 1 : false;
    const statusActive =
        admin ? String(admin.status || "").trim().toLowerCase() === "active" : false;
    const roleIsPlatformAdmin =
        admin ? String(admin.role || "").trim().toLowerCase() === "platform_admin" : false;

    if (!admin || !activeFlag || !statusActive || !roleIsPlatformAdmin ||
        !Number.isSafeInteger(payload.auth_version) || Number(admin.auth_version) !== payload.auth_version ||
        String(admin.email).toLowerCase() !== String(payload.email || "").toLowerCase()) {
        throw httpError(403, "Platform Administrator access is required.");
    }

    return admin;
}

// Subscription payment submissions are stored in subscription_payments.
async function getPaymentColumns() {
    return {
        id: "id",
        storeId: "store_id",
        planId: "plan_id",
        amount: "amount",
        reference: "reference_number",
        receipt: "receipt_storage_key",
        status: "status",
        reviewer: "reviewed_by",
        createdAt: "submitted_at",
        reviewedAt: "reviewed_at",
    };
}

// plans.plan_code is required and unique; derive it from the plan name.
async function nextPlanCode(connection, name) {
    const base = String(name || "plan")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "plan";
    const [rows] = await connection.execute(
        "SELECT plan_code FROM plans WHERE plan_code = ? OR plan_code LIKE ?",
        [base, `${base}_%`]
    );
    const used = new Set(rows.map((row) => String(row.plan_code)));
    if (!used.has(base)) return base;
    for (let suffix = 2; suffix < 1000; suffix += 1) {
        const candidate = `${base}_${suffix}`;
        if (!used.has(candidate)) return candidate;
    }
    throw httpError(409, "Unable to create a unique plan code.");
}

async function listPaymentSubmissions(connection, status, search) {
    const c = await getPaymentColumns(connection);
    const filters = [];
    const values = [];
    const requestedStatus = String(status || "PENDING").toUpperCase();

    if (requestedStatus !== "ALL") {
        if (!PAYMENT_STATUSES.includes(requestedStatus)) throw httpError(400, "Invalid payment status filter.");
        filters.push(`UPPER(p.${c.status}) = ?`);
        values.push(requestedStatus);
    }

    const cleanSearch = text(search, 120);
    if (cleanSearch) {
        const like = `%${cleanSearch}%`;
        filters.push(`(s.store_name LIKE ? OR ou.full_name LIKE ? OR s.email LIKE ? OR p.${c.reference} LIKE ?)`);
        values.push(like, like, like, like);
    }

    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const createdSelect = c.createdAt ? `p.${c.createdAt}` : "NULL";
    const receiptSelect = "(p.receipt_data IS NOT NULL)";
    const reviewerSelect = c.reviewer ? `p.${c.reviewer}` : "NULL";
    const reviewedSelect = c.reviewedAt ? `p.${c.reviewedAt}` : "NULL";

    const [rows] = await connection.execute(
        `SELECT
             p.${c.id} AS payment_id,
             p.${c.storeId} AS store_id,
             p.${c.planId} AS requested_plan_id,
             p.${c.amount} AS amount_submitted,
             p.${c.reference} AS reference_number,
             ${receiptSelect} AS has_receipt,
             p.${c.status} AS raw_status,
             ${createdSelect} AS submitted_at,
             ${reviewedSelect} AS reviewed_at,
             ${reviewerSelect} AS reviewed_by_admin_id,
             s.store_name,
             ou.full_name AS owner_name,
             s.email AS owner_email,
             pl.plan_name AS requested_plan_name,
             pl.price AS plan_price
         FROM subscription_payments p
                  INNER JOIN stores s ON s.id = p.${c.storeId}
                  LEFT JOIN users ou ON ou.store_id = s.id AND ou.role = 'owner'
                  LEFT JOIN plans pl ON pl.id = p.${c.planId}
             ${where}
         ORDER BY
             CASE UPPER(p.${c.status}) WHEN 'PENDING' THEN 1 WHEN 'APPROVED' THEN 2 WHEN 'REJECTED' THEN 3 ELSE 4 END,
        ${createdSelect} DESC,
        p.${c.id} DESC`,
        values
    );

    return rows.map((row) => ({
        payment_submission_id: Number(row.payment_id),
        business_id: Number(row.store_id),
        store_id: Number(row.store_id),
        store_name_snapshot: row.store_name,
        owner_name_snapshot: row.owner_name,
        owner_email: row.owner_email,
        business_code_snapshot: null,
        current_plan_id: null,
        requested_plan_id: row.requested_plan_id == null ? null : Number(row.requested_plan_id),
        current_plan_name_snapshot: null,
        requested_plan_name_snapshot: row.requested_plan_name || "Unknown Plan",
        required_amount: Number(row.plan_price || 0),
        amount_submitted: Number(row.amount_submitted || 0),
        reference_number: row.reference_number,
        payment_date: row.submitted_at,
        // Never return a publicly reachable receipt URL.
        has_receipt: Boolean(row.has_receipt),
        proof_file_url: null,
        status: normalizeStatus(row.raw_status),
        submitted_at: row.submitted_at,
        verified_at: row.reviewed_at,
        verified_by: null,
        rejection_reason: null,
        rejection_explanation: null,
        billing_period: "MONTHLY",
    }));
}

async function getPaymentSubmission(connection, paymentId) {
    const c = await getPaymentColumns(connection);
    const createdSelect = c.createdAt ? `p.${c.createdAt}` : "NULL";
    const receiptSelect = "(p.receipt_data IS NOT NULL)";
    const reviewerSelect = c.reviewer ? `p.${c.reviewer}` : "NULL";
    const reviewedSelect = c.reviewedAt ? `p.${c.reviewedAt}` : "NULL";

    const [rows] = await connection.execute(
        `SELECT
             p.${c.id} AS payment_id,
             p.${c.storeId} AS store_id,
             p.${c.planId} AS requested_plan_id,
             p.${c.amount} AS amount_submitted,
             p.${c.reference} AS reference_number,
             ${receiptSelect} AS has_receipt,
             p.${c.status} AS raw_status,
             ${createdSelect} AS submitted_at,
             ${reviewedSelect} AS reviewed_at,
             ${reviewerSelect} AS reviewed_by_admin_id,
             s.store_name,
             ou.full_name AS owner_name,
             s.email AS owner_email,
             pl.plan_name AS requested_plan_name,
             pl.price AS plan_price,
             sub.id AS subscription_id,
             sub.status AS subscription_status,
             DATE_FORMAT(sub.started_at, '%Y-%m-%dT%H:%i:%s+08:00') AS started_at,
             DATE_FORMAT(sub.expires_at, '%Y-%m-%dT%H:%i:%s+08:00') AS expires_at,
             cur.plan_name AS current_plan_name,
             cur.id AS current_plan_id
         FROM subscription_payments p
                  INNER JOIN stores s ON s.id = p.${c.storeId}
                  LEFT JOIN users ou ON ou.store_id = s.id AND ou.role = 'owner'
                  LEFT JOIN plans pl ON pl.id = p.${c.planId}
                  LEFT JOIN subscriptions sub ON sub.store_id = s.id
                  LEFT JOIN plans cur ON cur.id = sub.plan_id
         WHERE p.${c.id} = ?
             LIMIT 1`,
        [paymentId]
    );

    if (!rows[0]) throw httpError(404, "Payment not found.");
    const row = rows[0];

    return {
        payment_submission_id: Number(row.payment_id),
        business_id: Number(row.store_id),
        store_id: Number(row.store_id),
        store_name_snapshot: row.store_name,
        owner_name_snapshot: row.owner_name,
        owner_email: row.owner_email,
        requested_plan_id: Number(row.requested_plan_id),
        requested_plan_name_snapshot: row.requested_plan_name || "Unknown Plan",
        required_amount: Number(row.plan_price || 0),
        amount_submitted: Number(row.amount_submitted || 0),
        reference_number: row.reference_number,
        // Never return a publicly reachable receipt URL.
        has_receipt: Boolean(row.has_receipt),
        proof_file_url: null,
        status: normalizeStatus(row.raw_status),
        submitted_at: row.submitted_at,
        verified_at: row.reviewed_at,
        verified_by_admin_id: row.reviewed_by_admin_id,
        current_plan_id: row.current_plan_id,
        current_plan_name_snapshot: row.current_plan_name,
        subscription_id: row.subscription_id == null ? null : Number(row.subscription_id),
        subscription_status: row.subscription_status ? displaySubscriptionStatus(row.subscription_status, row.expires_at) : null,
        start_date: row.started_at,
        expiration_date: row.expires_at,
        billing_period: "MONTHLY",
    };
}

async function getSubscriptionSummary(connection) {
    const c = await getPaymentColumns(connection);
    const [paymentRows] = await connection.execute(
        `SELECT
             SUM(CASE WHEN UPPER(${c.status}) = 'PENDING' THEN 1 ELSE 0 END) AS pending_verification,
             SUM(CASE WHEN UPPER(${c.status}) = 'APPROVED' THEN 1 ELSE 0 END) AS approved_payments,
             SUM(CASE WHEN UPPER(${c.status}) = 'REJECTED' THEN 1 ELSE 0 END) AS rejected_payments
         FROM subscription_payments`
    );

    const [subscriptionRows] = await connection.execute(
        `SELECT
             SUM(CASE WHEN LOWER(status) <> 'cancelled' AND expires_at >= CURDATE() THEN 1 ELSE 0 END) AS active_subscriptions,
             SUM(CASE WHEN LOWER(status) <> 'cancelled' AND expires_at BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS expiring_soon,
             SUM(CASE WHEN LOWER(status) = 'expired' OR (LOWER(status) = 'active' AND expires_at < CURDATE()) THEN 1 ELSE 0 END) AS expired_subscriptions
         FROM subscriptions`
    );

    return {
        pending_verification: Number(paymentRows[0]?.pending_verification || 0),
        active_subscriptions: Number(subscriptionRows[0]?.active_subscriptions || 0),
        expiring_soon: Number(subscriptionRows[0]?.expiring_soon || 0),
        expired_subscriptions: Number(subscriptionRows[0]?.expired_subscriptions || 0),
        approved_payments: Number(paymentRows[0]?.approved_payments || 0),
        rejected_payments: Number(paymentRows[0]?.rejected_payments || 0),
    };
}

async function listBusinesses(connection, search) {
    const c = await getPaymentColumns(connection);
    const values = [];
    let where = "";
    const cleanSearch = text(search, 120);

    if (cleanSearch) {
        const like = `%${cleanSearch}%`;
        where = `WHERE (s.store_name LIKE ? OR ou.full_name LIKE ? OR s.email LIKE ?)`;
        values.push(like, like, like);
    }

    const [rows] = await connection.execute(
        `SELECT
             s.id AS business_id,
             s.store_name,
             ou.full_name AS owner_name,
             s.email AS owner_email,
             s.status AS store_status,
             sub.id AS subscription_id,
             sub.status AS raw_subscription_status,
             DATE_FORMAT(sub.started_at, '%Y-%m-%dT%H:%i:%s+08:00') AS started_at,
             DATE_FORMAT(sub.expires_at, '%Y-%m-%dT%H:%i:%s+08:00') AS expires_at,
             0 AS auto_renew,
             pl.id AS plan_id,
             pl.plan_name AS plan_name,
             COALESCE((SELECT SUM(p2.${c.amount}) FROM subscription_payments p2 WHERE p2.${c.storeId} = s.id AND UPPER(p2.${c.status}) = 'APPROVED'), 0) AS lifetime_paid,
             ((SELECT COUNT(*) FROM products prod WHERE prod.store_id = s.id AND prod.deleted_at IS NULL) +
              (SELECT COUNT(*) FROM equipment eq WHERE eq.store_id = s.id AND eq.deleted_at IS NULL)) AS inventory_item_count
         FROM stores s
                  LEFT JOIN users ou ON ou.store_id = s.id AND ou.role = 'owner'
                  LEFT JOIN subscriptions sub ON sub.store_id = s.id
                  LEFT JOIN plans pl ON pl.id = sub.plan_id
             ${where}
         ORDER BY s.store_name ASC`,
        values
    );

    return rows.map((row) => ({
        business_id: Number(row.business_id),
        store_id: Number(row.business_id),
        store_name_snapshot: row.store_name,
        owner_name_snapshot: row.owner_name,
        owner_email: row.owner_email,
        business_code_snapshot: null,
        store_status: String(row.store_status || "").toUpperCase(),
        subscription_id: row.subscription_id == null ? null : Number(row.subscription_id),
        subscription_status: row.subscription_id == null ? null : displaySubscriptionStatus(row.raw_subscription_status, row.expires_at),
        start_date: row.started_at,
        expiration_date: row.expires_at,
        auto_renew: Boolean(row.auto_renew),
        plan_id: row.plan_id == null ? null : Number(row.plan_id),
        plan_name: row.plan_name,
        latest_payment_status: null,
        latest_reference_number: null,
        verified_at: null,
        verified_by: null,
        lifetime_paid: Number(row.lifetime_paid || 0),
    }));
}

async function listSubscriptions(connection, search, statusFilter) {

    const values = [];
    const filters = [];
    const cleanSearch = text(search, 120);

    if (cleanSearch) {
        const like = `%${cleanSearch}%`;
        filters.push("(s.store_name LIKE ? OR ou.full_name LIKE ? OR s.email LIKE ?)");
        values.push(like, like, like);
    }

    const status = String(statusFilter || "ALL").toUpperCase();
    if (status !== "ALL") {
        if (!SUBSCRIPTION_STATUSES.includes(status)) throw httpError(400, "Invalid subscription status filter.");
        if (status === "EXPIRED") {
            filters.push("(LOWER(sub.status) = 'expired' OR (LOWER(sub.status) = 'active' AND sub.expires_at < CURDATE()))");
        } else if (status === "EXPIRING") {
            filters.push("LOWER(sub.status) <> 'cancelled' AND sub.expires_at BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)");
        } else {
            filters.push("LOWER(sub.status) = ?");
            values.push(status.toLowerCase());
        }
    }

    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const [rows] = await connection.execute(
        `SELECT
             sub.id AS subscription_id,
             sub.store_id,
             sub.plan_id,
             sub.status AS raw_status,
             0 AS auto_renew,
             DATE_FORMAT(sub.started_at, '%Y-%m-%dT%H:%i:%s+08:00') AS started_at,
             DATE_FORMAT(sub.expires_at, '%Y-%m-%dT%H:%i:%s+08:00') AS expires_at,
             sub.created_at,
             s.store_name,
             s.status AS store_status,
             ou.full_name AS owner_name,
             s.email AS owner_email,
             pl.plan_name AS plan_name,
             pl.price AS plan_price,
             CASE WHEN sub.scheduled_plan_id IS NULL THEN NULL ELSE sub.id END AS plan_change_id,
             CASE
                 WHEN sub.scheduled_plan_id IS NULL THEN NULL
                 WHEN DATE(sub.scheduled_change_at) <= UTC_DATE() AND COALESCE(target_plan.price, 0) > 0 THEN 'AWAITING_PAYMENT'
             ELSE 'SCHEDULED'
        END AS plan_change_status,
             sub.scheduled_change_at AS plan_change_effective_at,
             sub.scheduled_plan_id AS plan_change_target_plan_id,
             target_plan.plan_name AS plan_change_target_plan_name,
             target_plan.price AS plan_change_target_plan_price,
             (SELECT COUNT(*) FROM subscription_payments sh WHERE sh.store_id = sub.store_id AND UPPER(sh.status) = 'APPROVED') AS history_count
         FROM subscriptions sub
                  INNER JOIN stores s ON s.id = sub.store_id
                  LEFT JOIN users ou ON ou.store_id = s.id AND ou.role = 'owner'
                  INNER JOIN plans pl ON pl.id = sub.plan_id
                  LEFT JOIN plans target_plan ON target_plan.id = sub.scheduled_plan_id
        ${where}
        ORDER BY sub.expires_at ASC, s.store_name ASC`,
        values
    );

    return rows.map((row) => ({
        subscription_id: Number(row.subscription_id),
        business_id: Number(row.store_id),
        store_id: Number(row.store_id),
        store_name: row.store_name,
        owner_name: row.owner_name,
        owner_email: row.owner_email,
        plan_id: Number(row.plan_id),
        plan_name: row.plan_name,
        plan_price: Number(row.plan_price || 0),
        status: displaySubscriptionStatus(row.raw_status, row.expires_at),
        auto_renew: Boolean(row.auto_renew),
        started_at: row.started_at,
        expires_at: row.expires_at,
        created_at: row.created_at,
        history_count: Number(row.history_count || 0),
        store_status: String(row.store_status || "").toUpperCase(),
        scheduled_change: row.plan_change_id
            ? {
                id: Number(row.plan_change_id),
                target_plan_id: Number(row.plan_change_target_plan_id),
                target_plan_name: row.plan_change_target_plan_name,
                target_plan_price: Number(row.plan_change_target_plan_price || 0),
                status: normalizeStatus(row.plan_change_status),
                effective_at: row.plan_change_effective_at,
            }
            : null,
    }));
}

async function getSubscriptionHistory(connection, subscriptionId) {
    const [rows] = await connection.execute(
        `SELECT
             h.id,
             h.subscription_id,
             h.store_id,
             h.old_plan_id,
             old_plan.plan_name AS old_plan_name,
             h.new_plan_id,
             new_plan.plan_name AS new_plan_name,
             CASE
                 WHEN h.old_plan_id IS NULL THEN 'upgrade'
                 WHEN h.old_plan_id = h.new_plan_id THEN 'renewal'
                 WHEN COALESCE(new_plan.price, 0) > COALESCE(old_plan.price, 0) THEN 'upgrade'
                 ELSE 'downgrade'
                 END AS change_type,
             h.changed_by,
             pa.full_name AS changed_by_name,
             h.created_at
         FROM (
                  SELECT
                      sh.id,
                      sub.id AS subscription_id,
                      sh.store_id,
                      LAG(sh.plan_id) OVER (PARTITION BY sh.store_id ORDER BY sh.reviewed_at, sh.id) AS old_plan_id,
                      sh.plan_id AS new_plan_id,
                      sh.reviewed_by AS changed_by,
                      sh.reviewed_at AS created_at
                  FROM subscriptions sub
                           INNER JOIN subscription_payments sh
                                      ON sh.store_id = sub.store_id
                                          AND UPPER(sh.status) = 'APPROVED'
                  WHERE sub.id = ?
              ) h
                  LEFT JOIN plans old_plan ON old_plan.id = h.old_plan_id
                  LEFT JOIN plans new_plan ON new_plan.id = h.new_plan_id
                  LEFT JOIN platform_admins pa ON pa.id = h.changed_by
         ORDER BY h.created_at DESC, h.id DESC`,
        [subscriptionId]
    );
    return rows.map((row) => ({
        id: Number(row.id),
        subscription_id: Number(row.subscription_id),
        store_id: Number(row.store_id),
        old_plan_id: row.old_plan_id == null ? null : Number(row.old_plan_id),
        old_plan_name: row.old_plan_name || "—",
        new_plan_id: row.new_plan_id == null ? null : Number(row.new_plan_id),
        new_plan_name: row.new_plan_name || "—",
        change_type: row.change_type,
        changed_by: row.changed_by == null ? null : Number(row.changed_by),
        changed_by_name: row.changed_by_name || "System",
        created_at: row.created_at,
    }));
}

async function listAuditLogs(connection, businessId) {
    const values = [];
    const where = businessId ? "AND sal.store_id = ?" : "";
    if (businessId) values.push(positiveId(businessId, "business_id"));

    const [rows] = await connection.execute(
        `SELECT
             sal.id AS audit_log_id,
             sal.store_id AS business_id,
             sal.subscription_id,
             sal.id AS payment_submission_id,
             CASE WHEN UPPER(sal.status) = 'APPROVED' THEN 'PAYMENT_APPROVED' ELSE 'PAYMENT_REJECTED' END AS action,
             'PENDING' AS previous_status,
             CASE WHEN UPPER(sal.status) = 'APPROVED' THEN 'ACTIVE' ELSE 'REJECTED' END AS new_status,
             sal.reviewed_by AS performed_by_admin_id,
             CASE
                 WHEN UPPER(sal.status) = 'APPROVED' THEN CONCAT('Approved ', COALESCE(pl.plan_name, ''), ' plan payment.')
                 ELSE sal.rejection_reason
        END AS reason,
             sal.reviewed_at AS created_at,
             pa.full_name AS performed_by
         FROM subscription_payments sal
                  LEFT JOIN plans pl ON pl.id = sal.plan_id
                  LEFT JOIN platform_admins pa ON pa.id = sal.reviewed_by
         WHERE sal.reviewed_at IS NOT NULL
           AND UPPER(sal.status) IN ('APPROVED', 'REJECTED')
        ${where}
        ORDER BY sal.reviewed_at DESC, sal.id DESC
        LIMIT 200`,
        values
    );

    return rows.map((row) => ({
        audit_log_id: Number(row.audit_log_id),
        business_id: Number(row.business_id),
        subscription_id: row.subscription_id == null ? null : Number(row.subscription_id),
        payment_submission_id: row.payment_submission_id == null ? null : Number(row.payment_submission_id),
        action: row.action,
        previous_status: row.previous_status,
        new_status: row.new_status,
        reason: row.reason,
        created_at: row.created_at,
        performed_by: row.performed_by,
    }));
}

async function getPublicPlans() {
    const [rows] = await pool.execute(
        `SELECT
             p.id,
             p.plan_name AS name,
             p.price,
             p.max_inventory,
             p.max_bookings,
             p.max_staff,
             p.max_branches,
             p.has_low_stock_alerts,
             p.has_analytics,
             p.has_forecasting,
             p.has_multi_store
         FROM plans p
         WHERE p.is_archived = 0
         ORDER BY p.price ASC, p.id ASC`
    );

    return rows.map((row) => ({
        id: Number(row.id),
        name: row.name,
        price: Number(row.price || 0),
        max_inventory: row.max_inventory == null || Number(row.max_inventory) === 0 ? null : Number(row.max_inventory),
        max_bookings: row.max_bookings == null || Number(row.max_bookings) === 0 ? null : Number(row.max_bookings),
        max_staff: row.max_staff == null || Number(row.max_staff) === 0 ? null : Number(row.max_staff),
        max_branches: row.max_branches == null || Number(row.max_branches) === 0 ? null : Number(row.max_branches),
        has_low_stock_alerts: Boolean(row.has_low_stock_alerts),
        has_analytics: Boolean(row.has_analytics),
        has_forecasting: Boolean(row.has_forecasting),
        has_multi_store: Boolean(row.has_multi_store),
    }));
}

async function getPlans(connection) {
    const [rows] = await connection.execute(
        `SELECT
             p.id,
             p.plan_name AS name,
             p.price,
             p.max_inventory,
             p.max_bookings,
             p.max_staff,
             p.max_branches,
             p.is_archived,
             p.created_at,
             p.has_low_stock_alerts,
             p.has_analytics,
             p.has_forecasting,
             p.has_multi_store,
             (SELECT COUNT(*) FROM subscriptions s WHERE s.plan_id = p.id AND LOWER(s.status) = 'active' AND (s.expires_at IS NULL OR s.expires_at >= CURDATE())) AS active_subscribers
         FROM plans p
         ORDER BY p.is_archived ASC, p.price ASC, p.id ASC`
    );

    return rows.map((row) => ({
        id: Number(row.id),
        name: row.name,
        price: Number(row.price || 0),
        max_inventory: row.max_inventory == null || Number(row.max_inventory) === 0 ? null : Number(row.max_inventory),
        max_bookings: row.max_bookings == null || Number(row.max_bookings) === 0 ? null : Number(row.max_bookings),
        max_staff: row.max_staff == null || Number(row.max_staff) === 0 ? null : Number(row.max_staff),
        max_branches: row.max_branches == null || Number(row.max_branches) === 0 ? null : Number(row.max_branches),
        is_archived: Boolean(row.is_archived),
        created_at: row.created_at,
        has_low_stock_alerts: Boolean(row.has_low_stock_alerts),
        has_analytics: Boolean(row.has_analytics),
        has_forecasting: Boolean(row.has_forecasting),
        has_multi_store: Boolean(row.has_multi_store),
        active_subscribers: Number(row.active_subscribers || 0),
    }));
}

function normalizeLimit(value, label) {
    if (value === null || value === undefined || value === "") return 0;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) throw httpError(400, `${label} must be a non-negative integer or unlimited.`);
    return parsed;
}

async function createPlan(connection, body) {
    const name = requiredText(body.name, "Plan name", 100);
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) throw httpError(400, "Price must be a non-negative number.");

    const limits = {
        max_inventory: normalizeLimit(body.max_inventory, "Maximum inventory"),
        max_bookings: normalizeLimit(body.max_bookings, "Maximum bookings"),
        max_staff: normalizeLimit(body.max_staff, "Maximum staff"),
        max_branches: normalizeLimit(body.max_branches, "Maximum branches"),
    };

    const [result] = await connection.execute(
        `INSERT INTO plans
         (plan_code, plan_name, price, max_inventory, max_bookings, max_staff, max_branches,
          is_archived, has_low_stock_alerts, has_analytics, has_forecasting, has_multi_store)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        [
            await nextPlanCode(connection, name),
            name,
            price,
            limits.max_inventory,
            limits.max_bookings,
            limits.max_staff,
            limits.max_branches,
            body.has_low_stock_alerts ? 1 : 0,
            body.has_analytics ? 1 : 0,
            body.has_forecasting ? 1 : 0,
            body.has_multi_store ? 1 : 0,
        ]
    );

    return { message: "Plan created.", plan_id: Number(result.insertId) };
}

async function updatePlan(connection, body) {
    const planId = positiveId(body.plan_id, "plan_id");
    const name = requiredText(body.name, "Plan name", 100);
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) throw httpError(400, "Price must be a non-negative number.");

    const limits = {
        max_inventory: normalizeLimit(body.max_inventory, "Maximum inventory"),
        max_bookings: normalizeLimit(body.max_bookings, "Maximum bookings"),
        max_staff: normalizeLimit(body.max_staff, "Maximum staff"),
        max_branches: normalizeLimit(body.max_branches, "Maximum branches"),
    };

    const [result] = await connection.execute(
        `UPDATE plans SET
                          plan_name = ?, price = ?, max_inventory = ?, max_bookings = ?, max_staff = ?, max_branches = ?,
                          has_low_stock_alerts = ?, has_analytics = ?, has_forecasting = ?, has_multi_store = ?
         WHERE id = ?`,
        [
            name,
            price,
            limits.max_inventory,
            limits.max_bookings,
            limits.max_staff,
            limits.max_branches,
            body.has_low_stock_alerts ? 1 : 0,
            body.has_analytics ? 1 : 0,
            body.has_forecasting ? 1 : 0,
            body.has_multi_store ? 1 : 0,
            planId,
        ]
    );

    if (!result.affectedRows) throw httpError(404, "Plan not found.");
    return { message: "Plan updated.", plan_id: planId };
}


// Subscription decision notification emails; database/payment handling remains unchanged.
// ===== ENV SECURITY CHANGE: Subscription SMTP configuration comment BEGIN =====
// Configure SUBSCRIPTION_SMTP_USER and SUBSCRIPTION_SMTP_PASS in the environment.
// ===== ENV SECURITY CHANGE: Subscription SMTP configuration comment END =====
function escapePaymentEmailHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

async function sendSubscriptionDecisionEmail(toEmail, details) {
    // ===== ENV SECURITY CHANGE: Subscription Gmail credentials BEGIN =====
    const smtpUser = (process.env.SUBSCRIPTION_SMTP_USER || "").trim();
    const smtpPass = (process.env.SUBSCRIPTION_SMTP_PASS || "").replace(/\s/g, "");
    // ===== ENV SECURITY CHANGE: Subscription Gmail credentials END =====

    if (!smtpUser || !smtpPass) {
        // ===== ENV SECURITY CHANGE: Subscription SMTP configuration error BEGIN =====
        const error = new Error("SUBSCRIPTION_SMTP_USER and SUBSCRIPTION_SMTP_PASS are required in the environment.");
        // ===== ENV SECURITY CHANGE: Subscription SMTP configuration error END =====
        error.code = "SMTP_NOT_CONFIGURED";
        throw error;
    }
    if (![smtpUser, toEmail].every((value) => /^[^\s@\r\n]+@[^\s@\r\n]+\.[^\s@\r\n]+$/.test(String(value)))) {
        throw new Error("Invalid email address for subscription decision notification.");
    }

    const storeName = escapePaymentEmailHtml(details.store_name || "your business");
    const planName = escapePaymentEmailHtml(details.plan_name || "selected");
    const isRejected = details.status === "REJECTED";
    const isExpiring = details.status === "EXPIRING";
    const isExpired = details.status === "EXPIRED";
    const startDate = escapePaymentEmailHtml(details.start_date || "");
    const expirationDate = escapePaymentEmailHtml(details.expiration_date || "");
    const rejectionReason = escapePaymentEmailHtml(details.rejection_reason || "Payment could not be verified");
    const rejectionExplanation = escapePaymentEmailHtml(details.rejection_explanation || "").replace(/\r?\n/g, "<br />");
    const subject = isExpiring
        ? "StockNBook - Your subscription expires soon"
        : isExpired
            ? "StockNBook - Your subscription has expired"
            : isRejected
                ? "StockNBook - Your subscription payment was rejected"
                : "StockNBook - Your subscription is now active";
    const content = isExpiring ? `
          <h3 style="color:#8B6B1B;">Your ${planName} subscription is expiring soon</h3>
          <p>Hello <strong>${storeName}</strong>,</p>
          <p>Your paid StockNBook subscription is scheduled to expire on <strong>${expirationDate}</strong>
             (within the next seven days). You can continue using your paid features until then.</p>
          <p>Please sign in to StockNBook and select <strong>Renew ${planName}</strong> from Subscription
             to avoid an interruption in paid features. Renewal requires GCash verification and admin approval.</p>
          <p>Your business data will be preserved if the plan expires. Access will be reduced to
             the Starter plan limits until you renew.</p>
          <p>If you already submitted payment proof, no additional payment is necessary while
             the existing submission awaits review.</p>`
        : isExpired ? `
          <h3 style="color:#9C3D24;">Your ${planName} subscription has expired</h3>
          <p>Hello <strong>${storeName}</strong>,</p>
          <p>Your paid subscription expired on <strong>${expirationDate}</strong>.</p>
          <p>Your account remains available and your business records are preserved.
             Your store now uses Starter-level access, unless an eligible payment is temporarily
             under review within the permitted 48-hour grace period.</p>
          <p>To regain ${planName} features, visit StockNBook &gt; Subscription and choose
             <strong>Renew ${planName}</strong>. Follow the GCash checkout instructions.
             The paid plan activates after Platform Admin approval.</p>
          <p>If you have already submitted a payment and it is pending review,
             please wait for the admin's email; do not pay twice.</p>`
            : isRejected
                ? `
          <h3 style="color:#9C3D24;">Your payment could not be verified</h3>
          <p>Hello <strong>${storeName}</strong>,</p>
          <p>Thank you for choosing StockNBook. The Platform Admin has reviewed the payment proof for your
             <strong>${planName}</strong> subscription, but the submission was <strong>rejected</strong>.</p>
          <div style="background:#FFF5F0;border:1px solid #F0D4C8;border-radius:12px;padding:16px;margin:20px 0;">
            <p style="margin:6px 0;">Requested plan: <strong>${planName}</strong></p>
            <p style="margin:6px 0;">Review status: <strong>Rejected</strong></p>
            <p style="margin:6px 0;">Reason: <strong>${rejectionReason}</strong></p>
            ${rejectionExplanation ? `<p style="margin:6px 0;">Additional details: ${rejectionExplanation}</p>` : ""}
          </div>
          <p><strong>What should you do next?</strong> Review the reason above and check the GCash reference
             number, payment amount and receipt. If you believe you completed the payment, contact the
             StockNBook Platform Admin through your usual support channel and provide your reference number
             before sending any additional payment.</p>
          <p>The requested plan has <strong>not</strong> been activated by this submission. Any existing
             subscription is not automatically cancelled by this rejection.</p>
          <p>If you did not submit this payment proof, contact StockNBook support.</p>`
                : `
          <h3 style="color:#17643D;">Your payment has been approved!</h3>
          <p>Hello <strong>${storeName}</strong>,</p>
          <p>Good news! The StockNBook Platform Admin has verified your subscription payment.
             Your <strong>${planName}</strong> plan is now <strong>Active</strong>.</p>
          <div style="background:#F4FBF7;border-radius:12px;padding:16px;margin:20px 0;">
            <p style="margin:6px 0;">Subscription: <strong>${planName}</strong></p>
            <p style="margin:6px 0;">Start date: <strong>${startDate}</strong></p>
            <p style="margin:6px 0;">Expiry date: <strong>${expirationDate}</strong></p>
            <p style="margin:6px 0;">Status: <strong>Active</strong></p>
          </div>
          <p>You can now sign in to StockNBook and use your subscription features.
             Thank you for trusting StockNBook with your business!</p>
          <p>If you did not request this subscription, contact StockNBook support.</p>`;
    const html = `
      <div style="font-family:Arial,sans-serif;background:#FDFAF4;padding:24px;color:#3F354C;">
        <div style="max-width:560px;margin:auto;background:#fff;border:1px solid #E7DCEB;border-radius:16px;padding:28px;">
          <h2 style="margin:0;color:#2D1B4E;">StockNBook</h2>
          ${content}
          <p style="margin-top:24px;color:#2D1B4E;font-weight:bold;">— StockNBook Team</p>
        </div>
      </div>`;

    // Base64 encoding avoids SMTP line/Unicode issues in HTML templates.
    const htmlBase64 = (Buffer.from(html, "utf8").toString("base64").match(/.{1,76}/g) || []).join("\r\n");
    const message = [
        `From: "StockNBook" <${smtpUser}>`,
        `To: ${toEmail}`,
        `Subject: ${subject}`,
        `Date: ${new Date().toUTCString()}`,
        "MIME-Version: 1.0",
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        htmlBase64,
    ].join("\r\n");

    // Built-in Node TLS transport: no new npm dependency or unrelated changes.
    // ===== ENV SECURITY CHANGE: SMTP server configuration BEGIN =====
    const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
    const socket = tls.connect({ host: smtpHost, port: Number(process.env.SMTP_PORT || 465), servername: smtpHost, rejectUnauthorized: true });
    // ===== ENV SECURITY CHANGE: SMTP server configuration END =====

    let pendingText = "";
    const waiters = [];
    function drainResponses() {
        while (waiters.length) {
            const parts = pendingText.split("\r\n");
            let completeAt = -1;
            for (let i = 0; i < parts.length - 1; i += 1) {
                if (/^\d{3} /.test(parts[i])) { completeAt = i; break; }
            }
            if (completeAt < 0) return;
            const responseLines = parts.slice(0, completeAt + 1);
            pendingText = parts.slice(completeAt + 1).join("\r\n");
            const code = Number(responseLines[responseLines.length - 1].slice(0, 3));
            waiters.shift().resolve(code);
        }
    }
    socket.on("data", (data) => { pendingText += data.toString("utf8"); drainResponses(); });
    const failPending = (error) => {
        while (waiters.length) waiters.shift().reject(error);
    };
    socket.on("error", failPending);
    socket.on("close", () => failPending(new Error("SMTP connection closed before email was accepted.")));
    function read(expected) {
        return new Promise((resolve, reject) => {
            waiters.push({
                resolve: (code) => code === expected || (Array.isArray(expected) && expected.includes(code))
                    ? resolve(code) : reject(new Error(`SMTP rejected command (${code}).`)),
                reject,
            });
            drainResponses();
        });
    }
    async function cmd(command, expected) {
        socket.write(command + "\r\n");
        return read(expected);
    }
    try {
        if (!socket.authorized && socket.authorizationError) {
            // The TLS handshake will be verified before sending credentials.
        }
        await new Promise((resolve, reject) => {
            if (socket.encrypted && socket.authorized) return resolve();
            socket.once("secureConnect", resolve);
            socket.once("error", reject);
        });
        await read(220);
        await cmd("EHLO stocknbook.local", 250);
        await cmd("AUTH LOGIN", 334);
        await cmd(Buffer.from(smtpUser).toString("base64"), 334);
        await cmd(Buffer.from(smtpPass).toString("base64"), 235);
        await cmd(`MAIL FROM:<${smtpUser}>`, 250);
        await cmd(`RCPT TO:<${toEmail}>`, [250, 251]);
        await cmd("DATA", 354);
        // This message uses base64 body so dot-stuffing is not needed.
        await cmd(message + "\r\n.", 250);
        socket.write("QUIT\r\n");
    } finally {
        socket.end();
    }
}
/*
 * Subscription plan synchronization (mirrors lambda-auth).
 * subscriptions + plans is the authoritative current plan. stores.plan and
 * users.plan are cached copies of plans.plan_code for the whole business and
 * are updated in the same transaction whenever the effective plan changes.
 */
async function syncStorePlanCode(connection, storeId, planCode) {
    const code = String(planCode || "").trim().toLowerCase();
    if (!code || !Number(storeId)) return;
    await connection.execute(
        "UPDATE stores SET plan = ? WHERE id = ? AND plan <> ?",
        [code, Number(storeId), code]
    );
    // users.updated_at is preserved: the account itself did not change.
    await connection.execute(
        "UPDATE users SET plan = ?, updated_at = updated_at WHERE store_id = ? AND plan <> ?",
        [code, Number(storeId), code]
    );
}

// Reverts every Growth/Scale subscription whose expiration date has passed
// without an approved renewal to the active Starter plan. Each store is
// processed in its own short transaction with the subscription row locked
// (approvePayment locks the same row), and the expired condition is
// re-checked under that lock, so a renewal approved first is never
// overwritten. Payment history is never modified. Safe to run repeatedly.
async function revertExpiredPaidSubscriptions(connection) {
    const results = { reverted: 0 };
    const [starterRows] = await connection.execute(
        `SELECT id, plan_code FROM plans
         WHERE LOWER(plan_code) = 'starter'
         ORDER BY is_archived ASC, id ASC LIMIT 1`
    );
    const starter = starterRows[0];
    if (!starter) {
        console.error("[stocknbook-expiry] Starter plan is not configured; expired subscriptions were not reverted.");
        return results;
    }

    const [candidates] = await connection.execute(
        `SELECT sub.id AS subscription_id, sub.store_id
         FROM subscriptions sub
                  INNER JOIN plans p ON p.id = sub.plan_id
         WHERE p.price > 0
           AND sub.expires_at IS NOT NULL
           AND DATE(sub.expires_at) < CURDATE()
           AND LOWER(sub.status) IN ('active', 'expiring', 'expired')
         ORDER BY sub.id ASC`
    );

    for (const candidate of candidates) {
        await connection.beginTransaction();
        try {
            const [rows] = await connection.execute(
                `SELECT sub.id, sub.store_id, sub.status, sub.expires_at, p.price,
                        CASE WHEN sub.expires_at IS NOT NULL AND DATE(sub.expires_at) < CURDATE()
                     THEN 1 ELSE 0 END AS is_past_expiry
                 FROM subscriptions sub
                          INNER JOIN plans p ON p.id = sub.plan_id
                 WHERE sub.id = ?
                     FOR UPDATE`,
                [candidate.subscription_id]
            );
            const current = rows[0];
            const stillExpiredPaid =
                current &&
                Number(current.price) > 0 &&
                Number(current.is_past_expiry) === 1 &&
                ["active", "expiring", "expired"].includes(String(current.status || "").toLowerCase());

            if (!stillExpiredPaid) {
                await connection.commit();
                continue;
            }

            // Keep the expiry notice for the paid period (sent below).
            await connection.execute(
                `INSERT IGNORE INTO subscription_expiry_notices
                     (subscription_id, expires_on, notice_type, delivery_status)
                SELECT id, DATE(expires_at), 'EXPIRED', 'PENDING'
                FROM subscriptions WHERE id = ? AND expires_at IS NOT NULL`,
                [current.id]
            );
            await connection.execute(
                `UPDATE subscriptions
                 SET plan_id = ?,
                     status = 'active',
                     started_at = DATE_ADD(DATE(expires_at), INTERVAL 1 DAY),
                     expires_at = NULL,
                     last_renewed_at = NULL,
                     scheduled_plan_id = NULL,
                     scheduled_change_at = NULL
                 WHERE id = ?
                   AND expires_at IS NOT NULL
                   AND DATE(expires_at) < CURDATE()`,
                [starter.id, current.id]
            );
            await syncStorePlanCode(connection, current.store_id, starter.plan_code);
            await connection.commit();
            results.reverted++;
        } catch (error) {
            await connection.rollback();
            console.error("[stocknbook-expiry] Unable to revert an expired subscription:", {
                subscription_id: candidate.subscription_id,
                message: error?.message || "unknown error",
            });
        }
    }
    return results;
}

async function runExpiryNotificationJob() {
    const connection = await pool.getConnection();
    const results = { candidates: 0, sent: 0, failed: 0, skipped: 0, reverted: 0 };
    try {
        // Only non-cancelled paid plans. The seven-day email is sent at most
        // once per subscription/expiration date; missed job days are recovered.
        const [subscriptions] = await connection.execute(`
            SELECT sub.id AS subscription_id, sub.expires_at,
                   DATE_FORMAT(sub.expires_at, '%Y-%m-%d') AS expires_on_text,
                   s.store_name, s.email AS owner_email, p.plan_name AS plan_name,
                   DATEDIFF(DATE(sub.expires_at), CURDATE()) AS days_remaining
            FROM subscriptions sub
                     INNER JOIN stores s ON s.id = sub.store_id
                     INNER JOIN plans p ON p.id = sub.plan_id
            WHERE LOWER(sub.status) IN ('active', 'expiring', 'expired')
              AND p.price > 0 AND sub.expires_at IS NOT NULL
              AND DATE(sub.expires_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 7 DAY)
              AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)
            ORDER BY sub.id ASC`);
        // Claims and sends one notice. The atomic claim prevents two
        // simultaneous jobs from duplicating email; an SMTP error can be
        // retried after five minutes.
        const deliverNotice = async (sub, expiry, type) => {
            const [claim] = await connection.execute(`
                        UPDATE subscription_expiry_notices
                        SET delivery_status = 'SENDING', attempts = attempts + 1,
                            last_attempt_at = NOW(), last_error = NULL
                        WHERE subscription_id = ? AND expires_on = ? AND notice_type = ?
                          AND (delivery_status = 'PENDING' OR
                               (delivery_status = 'FAILED' AND
                                last_attempt_at < DATE_SUB(NOW(), INTERVAL 5 MINUTE)) OR
                               (delivery_status = 'SENDING' AND
                                last_attempt_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)))`,
                [sub.subscription_id, expiry, type]);
            if (!claim.affectedRows) { results.skipped++; return; }
            try {
                const email = String(sub.owner_email || '').trim().toLowerCase();
                if (!email) throw new Error('Store owner email is missing.');
                await sendSubscriptionDecisionEmail(email, {
                    status: type === 'EXPIRED' ? 'EXPIRED' : 'EXPIRING',
                    store_name: sub.store_name, plan_name: sub.plan_name,
                    expiration_date: expiry,
                });
                await connection.execute(`
                            UPDATE subscription_expiry_notices
                            SET delivery_status = 'SENT', sent_at = NOW(), last_error = NULL
                            WHERE subscription_id = ? AND expires_on = ? AND notice_type = ?`,
                    [sub.subscription_id, expiry, type]);
                results.sent++;
            } catch (error) {
                console.error('[stocknbook-expiry] Email failed:', {
                    subscription_id: sub.subscription_id, notice_type: type,
                    message: error?.message || 'unknown error',
                });
                await connection.execute(`
                            UPDATE subscription_expiry_notices
                            SET delivery_status = 'FAILED', last_error = ?
                            WHERE subscription_id = ? AND expires_on = ? AND notice_type = ?`,
                    [String(error?.message || 'SMTP failure').slice(0, 500), sub.subscription_id, expiry, type]);
                results.failed++;
            }
        };

        for (const sub of subscriptions) {
            const days = Number(sub.days_remaining);
            // A grace period never postpones the historical expiration notice.
            const type = days < 0 ? 'EXPIRED' : days <= 7 ? 'EXPIRING_7_DAYS' : null;
            if (!type) continue;
            results.candidates++;
            // The calendar date is formatted by MySQL so a non-UTC Node process
            // cannot shift it to the previous day (one notice per expiry date).
            const expiry = sub.expires_on_text || normalizeDate(sub.expires_at);
            await connection.execute(`
                        INSERT IGNORE INTO subscription_expiry_notices
                  (subscription_id, expires_on, notice_type, delivery_status)
                VALUES (?, ?, ?, 'PENDING')`,
                [sub.subscription_id, expiry, type]);
            await deliverNotice(sub, expiry, type);
        }

        // Expired Growth/Scale subscriptions without an approved renewal return
        // to the active Starter plan (also enforced on demand by lambda-auth).
        const reversion = await revertExpiredPaidSubscriptions(connection);
        results.reverted = reversion.reverted;

        // A subscription reverted before this job ran (on demand in lambda-auth)
        // no longer has a paid expires_at, so its queued EXPIRED notice is
        // delivered here. The plan name comes from its last approved payment.
        const [queuedNotices] = await connection.execute(`
            SELECT n.subscription_id, DATE_FORMAT(n.expires_on, '%Y-%m-%d') AS expires_on_text, n.notice_type,
                   s.store_name, s.email AS owner_email,
                   COALESCE((
                                SELECT pl.plan_name
                                FROM subscription_payments sp
                                         INNER JOIN plans pl ON pl.id = sp.plan_id
                                WHERE sp.subscription_id = n.subscription_id
                                  AND LOWER(sp.status) = 'approved'
                                ORDER BY sp.reviewed_at DESC, sp.id DESC
                            LIMIT 1
                       ), 'paid') AS plan_name
            FROM subscription_expiry_notices n
                     INNER JOIN subscriptions sub ON sub.id = n.subscription_id
                     INNER JOIN stores s ON s.id = sub.store_id
            WHERE n.notice_type = 'EXPIRED'
              AND n.delivery_status IN ('PENDING', 'FAILED', 'SENDING')
              AND n.expires_on >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
            ORDER BY n.id ASC`);
        for (const notice of queuedNotices) {
            results.candidates++;
            await deliverNotice(notice, notice.expires_on_text, 'EXPIRED');
        }
        return results;
    } finally {
        connection.release();
    }
}
async function approvePayment(connection, paymentId, admin) {
    const c = await getPaymentColumns(connection);
    await connection.beginTransaction();

    try {
        const [paymentRows] = await connection.execute(
            `SELECT p.*, pl.plan_name AS plan_name, pl.price AS plan_price, s.store_name, s.email AS owner_email
             FROM subscription_payments p
                      INNER JOIN plans pl ON pl.id = p.${c.planId}
                      INNER JOIN stores s ON s.id = p.${c.storeId}
             WHERE p.${c.id} = ?
                 FOR UPDATE`,
            [paymentId]
        );
        const payment = paymentRows[0];
        if (!payment) throw httpError(404, "Payment not found.");
        if (normalizeStatus(payment[c.status]) !== "PENDING") throw httpError(409, "Only pending payments can be approved.");

        const [planRows] = await connection.execute(`SELECT *, plan_name AS name FROM plans WHERE id = ? LIMIT 1`, [payment[c.planId]]);
        const plan = planRows[0];
        if (!plan || Number(plan.is_archived) === 1) throw httpError(409, "The requested plan is unavailable or archived.");

        if (moneyCents(payment[c.amount]) !== moneyCents(plan.price)) {
            throw httpError(409, "Submitted amount does not match the current plan price.");
        }

        const [duplicates] = await connection.execute(
            `SELECT ${c.id} AS payment_id FROM subscription_payments
             WHERE ${c.reference} = ? AND UPPER(${c.status}) = 'APPROVED' AND ${c.id} <> ?
                 LIMIT 1`,
            [payment[c.reference], paymentId]
        );
        if (duplicates.length) throw httpError(409, "This reference number is already used by an approved payment.");

        const [subscriptionRows] = await connection.execute(
            `SELECT * FROM subscriptions WHERE store_id = ? LIMIT 1 FOR UPDATE`,
            [payment[c.storeId]]
        );
        const existing = subscriptionRows[0] || null;
        const approvalDate = today();
        let startDate = approvalDate;
        let expiresAt = addMonths(approvalDate, 1);
        let subscriptionId;
        let previousStatus = "FREE";
        let oldPlanId = null;
        let oldPlan = null;
        let changeType = "upgrade";

        if (existing) {
            previousStatus = normalizeStatus(existing.status);
            oldPlanId = Number(existing.plan_id);
            const [oldPlanRows] = await connection.execute(
                `SELECT *, plan_name AS name FROM plans WHERE id = ? LIMIT 1`,
                [oldPlanId]
            );
            oldPlan = oldPlanRows[0] || null;
            const samePlan = oldPlanId === Number(payment[c.planId]);
            const existingExpiry = existing.expires_at ? normalizeDate(existing.expires_at) : null;
            const usableCurrentPeriod = samePlan && normalizeStatus(existing.status) !== "CANCELLED" && existingExpiry && existingExpiry >= approvalDate;

            if (usableCurrentPeriod) {
                startDate = normalizeDate(existing.started_at) || approvalDate;
                expiresAt = addMonths(existingExpiry, 1);
                changeType = "renewal";
            } else {
                startDate = approvalDate;
                expiresAt = addMonths(approvalDate, 1);
                changeType = changeTypeForPlanChange(oldPlan, plan);
            }

            await connection.execute(
                `UPDATE subscriptions
                 SET plan_id = ?, status = 'active', started_at = ?, expires_at = ?,
                     last_renewed_at = NOW(), scheduled_plan_id = NULL, scheduled_change_at = NULL
                 WHERE id = ?`,
                [payment[c.planId], startDate, expiresAt, existing.id]
            );
            subscriptionId = Number(existing.id);
        } else {
            const [result] = await connection.execute(
                `INSERT INTO subscriptions (store_id, plan_id, status, started_at, expires_at, last_renewed_at)
                 VALUES (?, ?, 'active', ?, ?, NOW())`,
                [payment[c.storeId], payment[c.planId], startDate, expiresAt]
            );
            subscriptionId = Number(result.insertId);
        }

        // Any scheduled plan change is resolved by the approved payment: the
        // subscriptions UPDATE above clears scheduled_plan_id/scheduled_change_at.



        await connection.execute(
            `UPDATE subscription_payments SET
                ${c.status} = 'approved'
                ${c.reviewer ? `, ${c.reviewer} = ?` : ""}
                ${c.reviewedAt ? `, ${c.reviewedAt} = NOW()` : ""}
                                            , subscription_id = COALESCE(subscription_id, ?)
             WHERE ${c.id} = ?`,
            [admin.platform_admin_id, subscriptionId, paymentId]
        );

        // The approved subscription_payments row (reviewed_by, reviewed_at)
        // is the subscription history and audit record in stocknbook_v2.

        // Approval also updates the store-level label atomically with the
        // paid subscription. The payment and audit records remain unchanged.
        // stores.plan and users.plan are cached copies of plans.plan_code for
        // the whole business (Owner, Managers and Staff share one plan).
        await syncStorePlanCode(connection, payment[c.storeId], plan.plan_code);
        await connection.commit();

        // Once committed, an email outage must not undo a genuine approval.
        let approvalEmailStatus = "failed";
        try {
            const ownerEmail = String(payment.owner_email || "").trim().toLowerCase();
            if (ownerEmail) {
                await sendSubscriptionDecisionEmail(ownerEmail, {
                    status: "APPROVED",
                    store_name: payment.store_name,
                    plan_name: payment.plan_name,
                    start_date: startDate,
                    expiration_date: expiresAt,
                });
                approvalEmailStatus = "sent";
            } else {
                approvalEmailStatus = "no_email_on_file";
            }
        } catch (notificationError) {
            approvalEmailStatus = notificationError?.code === "SMTP_NOT_CONFIGURED"
                ? "not_configured" : "failed";
            console.error("[stocknbook-subscription-admin] Payment approved but notification email failed:", {
                payment_id: paymentId,
                message: notificationError?.message || "Unknown email error",
            });
        }
        return {
            message: "Payment Approved",
            store_name: payment.store_name,
            plan_name: payment.plan_name,
            start_date: startDate,
            expiration_date: expiresAt,
            approval_email_status: approvalEmailStatus,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function rejectPayment(connection, paymentId, admin, rejectionReason, explanation) {
    if (!REJECTION_REASONS.includes(rejectionReason)) throw httpError(400, "Select a valid rejection reason.");
    const c = await getPaymentColumns(connection);
    await connection.beginTransaction();

    try {
        const [rows] = await connection.execute(
            `SELECT p.*, s.store_name, s.email AS owner_email, pl.plan_name AS plan_name
             FROM subscription_payments p
                      INNER JOIN stores s ON s.id = p.${c.storeId}
                      LEFT JOIN plans pl ON pl.id = p.${c.planId}
             WHERE p.${c.id} = ?
                 FOR UPDATE`,
            [paymentId]
        );
        const payment = rows[0];
        if (!payment) throw httpError(404, "Payment not found.");
        if (normalizeStatus(payment[c.status]) !== "PENDING") throw httpError(409, "Only pending payments can be rejected.");

        await connection.execute(
            `UPDATE subscription_payments SET
                ${c.status} = 'rejected'
                ${c.reviewer ? `, ${c.reviewer} = ?` : ""}
                ${c.reviewedAt ? `, ${c.reviewedAt} = NOW()` : ""}
                                            , rejection_reason = ?
             WHERE ${c.id} = ?`,
            [
                admin.platform_admin_id,
                [rejectionReason, text(explanation, 500)].filter(Boolean).join(": "),
                paymentId,
            ]
        );


        await connection.commit();

        // The rejection is final in the database before any email is attempted.
        // A temporary SMTP outage must never undo the rejection or cause duplicate decisions.
        let rejectionEmailStatus = "failed";
        try {
            const ownerEmail = String(payment.owner_email || "").trim().toLowerCase();
            if (ownerEmail) {
                await sendSubscriptionDecisionEmail(ownerEmail, {
                    status: "REJECTED",
                    store_name: payment.store_name,
                    plan_name: payment.plan_name,
                    rejection_reason: rejectionReason,
                    rejection_explanation: text(explanation, 500),
                });
                rejectionEmailStatus = "sent";
            } else {
                rejectionEmailStatus = "no_email_on_file";
            }
        } catch (notificationError) {
            rejectionEmailStatus = notificationError?.code === "SMTP_NOT_CONFIGURED"
                ? "not_configured" : "failed";
            console.error("[stocknbook-subscription-admin] Payment rejected but notification email failed:", {
                payment_id: paymentId,
                message: notificationError?.message || "Unknown email error",
            });
        }
        return {
            message: "Payment Verification Rejected",
            store_name: payment.store_name,
            reason: rejectionReason,
            rejection_email_status: rejectionEmailStatus,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function changeSubscriptionStatus(connection, subscriptionId, admin, nextStatus, reason) {
    if (!SUBSCRIPTION_STATUSES.includes(nextStatus)) throw httpError(400, "Invalid subscription status.");
    if (!reason) throw httpError(400, "A reason is required.");

    await connection.beginTransaction();
    try {
        const [rows] = await connection.execute(
            `SELECT sub.*, s.store_name FROM subscriptions sub
                                                 INNER JOIN stores s ON s.id = sub.store_id
             WHERE sub.id = ? FOR UPDATE`,
            [subscriptionId]
        );
        const sub = rows[0];
        if (!sub) throw httpError(404, "Subscription not found.");

        if (nextStatus === "ACTIVE" && sub.expires_at && normalizeDate(sub.expires_at) < today()) {
            throw httpError(409, "An expired subscription must be renewed or extended before it can be reactivated.");
        }

        const previousStatus = normalizeStatus(sub.status);
        await connection.execute("UPDATE subscriptions SET status = ? WHERE id = ?", [lowerStatus(nextStatus), subscriptionId]);

        await connection.commit();
        return { message: `Subscription status changed to ${nextStatus}.`, status: nextStatus };
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function extendSubscription(connection, subscriptionId, admin, extensionDays, reason) {
    const days = Number(extensionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw httpError(400, "extension_days must be from 1 to 365.");
    if (!reason) throw httpError(400, "A reason is required.");

    await connection.beginTransaction();
    try {
        const [rows] = await connection.execute("SELECT * FROM subscriptions WHERE id = ? FOR UPDATE", [subscriptionId]);
        const sub = rows[0];
        if (!sub) throw httpError(404, "Subscription not found.");

        const currentExpiry = sub.expires_at ? normalizeDate(sub.expires_at) : null;
        const baseDate = currentExpiry && currentExpiry >= today() ? currentExpiry : today();
        const expiresAt = addDays(baseDate, days);
        const previousStatus = normalizeStatus(sub.status);

        await connection.execute("UPDATE subscriptions SET expires_at = ?, status = 'active' WHERE id = ?", [expiresAt, subscriptionId]);
        await connection.execute("UPDATE stores SET status = 'active' WHERE id = ?", [sub.store_id]);

        await connection.commit();
        return { message: "Subscription extended.", expires_at: expiresAt };
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

// ===== GCASH QR BLOB CHANGE BEGIN =====
const GCASH_QR_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_GCASH_QR_DATA_URL_BYTES = 2 * 1024 * 1024;

function decodeGcashQrImage(value) {
    if (!value) return { data: null, mimeType: null };
    if (Buffer.byteLength(value, "utf8") > MAX_GCASH_QR_DATA_URL_BYTES) {
        throw httpError(413, "GCash QR image is too large. Choose a smaller QR image (maximum 2 MB after processing).");
    }
    const comma = value.indexOf(",");
    const header = comma >= 0 ? value.slice(0, comma) : "";
    const match = /^data:(image\/(?:png|jpeg|webp));base64$/.exec(header);
    const base64 = comma >= 0 ? value.slice(comma + 1) : "";
    if (!match || !base64 || base64.length % 4 !== 0) {
        throw httpError(400, "Upload a valid PNG, JPG, JPEG, or WEBP GCash QR image.");
    }
    const mimeType = match[1];
    const data = Buffer.from(base64, "base64");
    if (!data.length || data.toString("base64") !== base64) {
        throw httpError(400, "The GCash QR image data is invalid.");
    }
    const validImage = mimeType === "image/png"
        ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : mimeType === "image/jpeg"
            ? data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255
            : data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" &&
            data.toString("ascii", 8, 12) === "WEBP";
    if (!validImage) throw httpError(400, "The selected file is not a valid GCash QR image.");
    return { data, mimeType };
}

async function getPlatformSettings(connection) {
    const [storedRows] = await connection.execute(
        "SELECT `key`, value, image_data, image_mime_type, updated_at FROM platform_settings ORDER BY `key` ASC"
    );
    const rows = storedRows.map(row => ({
        key: row.key,
        value: row.key === "gcash_qr_image" && row.image_data && GCASH_QR_IMAGE_TYPES.includes(row.image_mime_type)
            ? `data:${row.image_mime_type};base64,${Buffer.from(row.image_data).toString("base64")}`
            : row.value,
        updated_at: row.updated_at,
    }));
    const settings = {};
    for (const row of rows) settings[row.key] = row.value;
    return { settings, rows };
}

async function updatePlatformSettings(connection, values) {
    if (!values || typeof values !== "object") throw httpError(400, "settings must be an object.");
    let currentSettingKey = "";
    await connection.beginTransaction();
    try {
        for (const [key, value] of Object.entries(values)) {
            const cleanKey = text(key, 100);
            if (!cleanKey) continue;
            currentSettingKey = cleanKey;
            const settingValue = String(value ?? "");

            if (cleanKey === "gcash_qr_image") {
                const { data, mimeType } = decodeGcashQrImage(settingValue);
                // Bind a Buffer: mysql2 sends binary image bytes, not base64 text.
                // Keep the existing text protocol for compatibility with large QR values.
                await connection.query(
                    "INSERT INTO platform_settings (`key`, value, image_data, image_mime_type, updated_at) " +
                    "VALUES (?, NULL, ?, ?, NOW()) " +
                    "ON DUPLICATE KEY UPDATE value = NULL, image_data = VALUES(image_data), " +
                    "image_mime_type = VALUES(image_mime_type), updated_at = NOW()",
                    [cleanKey, data, mimeType]
                );
                continue;
            }

            await connection.query(
                "INSERT INTO platform_settings (`key`, value, updated_at) " +
                "VALUES (?, ?, NOW()) " +
                "ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
                [cleanKey, settingValue]
            );
        }
        await connection.commit();
        return { message: "Platform settings updated." };
    } catch (error) {
        await connection.rollback();
        if (currentSettingKey === "gcash_qr_image" &&
            (error.code === "ER_DATA_TOO_LONG" || error.errno === 1406)) {
            throw httpError(400, "The GCash QR image exceeds the database column capacity. Verify the MEDIUMBLOB migration.");
        }
        throw error;
    }
}
// ===== GCASH QR BLOB CHANGE END =====

async function listStores(connection, search, planName, storeStatus) {
    const values = [];
    const filters = [];
    const cleanSearch = text(search, 120);

    if (cleanSearch) {
        const like = `%${cleanSearch}%`;
        filters.push("(s.store_name LIKE ? OR ou.full_name LIKE ? OR s.email LIKE ?)");
        values.push(like, like, like);
    }
    if (planName && planName !== "All plans") {
        filters.push("pl.plan_name = ?");
        values.push(planName);
    }
    if (storeStatus && storeStatus !== "All statuses") {
        const normalizedStatus = String(storeStatus).toUpperCase();
        if (normalizedStatus === "ACTIVE") {
            filters.push("(sub.id IS NULL OR (LOWER(sub.status) = 'active' AND (sub.expires_at IS NULL OR sub.expires_at >= CURDATE())))");
        } else if (normalizedStatus === "EXPIRING") {
            filters.push("sub.id IS NOT NULL AND LOWER(sub.status) <> 'cancelled' AND sub.expires_at BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)");
        } else if (normalizedStatus === "EXPIRED") {
            filters.push("sub.id IS NOT NULL AND (LOWER(sub.status) = 'expired' OR (LOWER(sub.status) = 'active' AND sub.expires_at < CURDATE()))");
        } else if (normalizedStatus === "CANCELLED") {
            filters.push("sub.id IS NOT NULL AND LOWER(sub.status) = 'cancelled'");
        } else {
            throw httpError(400, "Invalid subscription status filter.");
        }
    }

    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const c = await getPaymentColumns(connection);
    const [rows] = await connection.execute(
        `SELECT
             s.id,
             s.store_name,
             ou.full_name AS owner_name,
             s.email,
             s.status AS store_status,
             s.created_at AS signup_date,
             sub.id AS subscription_id,
             sub.status AS raw_subscription_status,
             DATE_FORMAT(sub.started_at, '%Y-%m-%dT%H:%i:%s+08:00') AS started_at,
             DATE_FORMAT(sub.expires_at, '%Y-%m-%dT%H:%i:%s+08:00') AS expires_at,
             0 AS auto_renew,
             pl.id AS plan_id,
             pl.plan_name AS plan_name,
             COALESCE((SELECT SUM(p2.${c.amount}) FROM subscription_payments p2 WHERE p2.${c.storeId} = s.id AND UPPER(p2.${c.status}) = 'APPROVED'), 0) AS lifetime_paid
         FROM stores s
                  LEFT JOIN users ou ON ou.store_id = s.id AND ou.role = 'owner'
                  LEFT JOIN subscriptions sub ON sub.store_id = s.id
                  LEFT JOIN plans pl ON pl.id = sub.plan_id
             ${where}
         ORDER BY s.id DESC`,
        values
    );

    return rows.map((row) => ({
        id: Number(row.id),
        store_name: row.store_name,
        owner_name: row.owner_name,
        email: row.email,
        status: row.subscription_id == null
            ? "ACTIVE"
            : displaySubscriptionStatus(row.raw_subscription_status, row.expires_at),
        store_status: String(row.store_status || "").toUpperCase(),
        signup_date: row.signup_date,
        subscription_id: row.subscription_id == null ? null : Number(row.subscription_id),
        plan_id: row.plan_id == null ? null : Number(row.plan_id),
        plan_name: row.plan_name || "Starter",
        subscription_status: row.subscription_id == null
            ? "ACTIVE"
            : displaySubscriptionStatus(row.raw_subscription_status, row.expires_at),
        started_at: row.started_at,
        expires_at: row.expires_at,
        auto_renew: Boolean(row.auto_renew),
        lifetime_paid: Number(row.lifetime_paid || 0),
    }));
}

async function getStorePlanDetails(connection, storeId) {
    const [storeRows] = await connection.execute(
        "SELECT id FROM stores WHERE id = ? LIMIT 1",
        [storeId]
    );
    if (!storeRows[0]) throw httpError(404, "Store not found.");

    const [planRows] = await connection.execute(
        `SELECT
             pl.id,
             pl.plan_name AS name,
             pl.max_inventory,
             pl.max_bookings,
             pl.max_staff,
             pl.max_branches,
             pl.has_low_stock_alerts,
             pl.has_analytics,
             pl.has_forecasting,
             pl.has_multi_store
         FROM subscriptions sub
                  INNER JOIN plans pl ON pl.id = sub.plan_id
         WHERE sub.store_id = ?
           AND LOWER(sub.status) = 'active'
           AND (sub.expires_at IS NULL OR sub.expires_at >= CURDATE())
         ORDER BY sub.id DESC
             LIMIT 1`,
        [storeId]
    );

    let plan = planRows[0];

    if (!plan) {
        // No active paid subscription row yet — the store is on Starter.
        const [starterRows] = await connection.execute(
            `SELECT
                 id,
                 plan_name AS name,
                 max_inventory,
                 max_bookings,
                 max_staff,
                 max_branches,
                 has_low_stock_alerts,
                 has_analytics,
                 has_forecasting,
                 has_multi_store
             FROM plans
             WHERE is_archived = 0
               AND (LOWER(plan_code) = 'starter' OR LOWER(plan_name) = 'starter' OR price = 0)
             ORDER BY price ASC, id ASC
                 LIMIT 1`
        );
        plan = starterRows[0] || null;
    }

    const limitOrNull = (value) =>
        value === null || value === undefined || Number(value) === 0 ? null : Number(value);

    const maxInventory = limitOrNull(plan?.max_inventory);
    const maxBookings = limitOrNull(plan?.max_bookings);
    const maxStaff = limitOrNull(plan?.max_staff);
    const maxBranches = limitOrNull(plan?.max_branches);

    const [inventoryRows] = await connection.execute(
        `SELECT
             (SELECT COUNT(*) FROM products WHERE store_id = ? AND deleted_at IS NULL) +
             (SELECT COUNT(*) FROM equipment WHERE store_id = ? AND deleted_at IS NULL) AS total`,
        [storeId, storeId]
    );

    let bookingCount = 0;
    try {
        const [bookingRows] = await connection.execute(
            `SELECT COUNT(*) AS total FROM bookings WHERE store_id = ?
                                                      AND created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
                                                      AND created_at < DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')`,
            [storeId]
        );
        bookingCount = Number(bookingRows[0]?.total || 0);
    } catch {
        // Keep this action usable if an older database has no bookings table.
        bookingCount = 0;
    }

    let staffCount = 0;
    try {
        const [staffRows] = await connection.execute(
            `SELECT COUNT(*) AS total FROM users WHERE store_id = ? AND role = 'staff' AND status = 'active'`,
            [storeId]
        );
        staffCount = Number(staffRows[0]?.total || 0);
    } catch {
        staffCount = 0;
    }

    let branchCount = 0;
    try {
        const [branchRows] = await connection.execute(
            "SELECT COUNT(*) AS total FROM branches WHERE store_id = ?",
            [storeId]
        );
        branchCount = Number(branchRows[0]?.total || 0);
    } catch {
        branchCount = 0;
    }

    const usageRow = (label, current, limit) => ({
        label,
        current,
        limit: limit === null ? "∞" : limit,
        percent:
            limit === null
                ? 0
                : Math.min(100, Math.round((current / Math.max(limit, 1)) * 100)),
    });

    return {
        plan_name: plan?.name || "Starter",
        features: [
            { label: `${maxInventory ?? "Unlimited"} inventory items (consumables + rentals combined)`, enabled: true },
            { label: `${maxBookings ?? "Unlimited"} new bookings per month`, enabled: true },
            { label: `${maxStaff ?? "Unlimited"} staff accounts`, enabled: true },
            { label: `${maxBranches ?? "Unlimited"} branches`, enabled: true },
            { label: "Low-stock alerts", enabled: Boolean(plan?.has_low_stock_alerts) },
            { label: "Analytics", enabled: Boolean(plan?.has_analytics) },
            { label: "Forecasting", enabled: Boolean(plan?.has_forecasting) },
            { label: "Multi-store management", enabled: Boolean(plan?.has_multi_store) },
        ],
        usage: [
            usageRow("Inventory (consumables + rentals)", Number(inventoryRows[0]?.total || 0), maxInventory),
            usageRow("Bookings this month", bookingCount, maxBookings),
            usageRow("Staff", staffCount, maxStaff),
            usageRow("Branches", branchCount, maxBranches),
        ],
    };
}

async function setStoreStatus(connection, storeId, status, admin, reason) {
    const normalized = String(status || "").trim().toLowerCase();
    if (!["active", "trial", "suspended"].includes(normalized)) throw httpError(400, "Invalid store status.");
    if (!reason) throw httpError(400, "A reason is required.");

    const [rows] = await connection.execute("SELECT id FROM stores WHERE id = ? LIMIT 1", [storeId]);
    if (!rows[0]) throw httpError(404, "Store not found.");

    const previous = "UNKNOWN";

    await connection.execute(
        "UPDATE stores SET status = ? WHERE id = ?",
        [normalized, storeId]
    );
    return { message: `Store status changed to ${normalized}.` };
}

exports.handler = async (event) => {
    let connection;
    try {
        const method = getHttpMethod(event);
        if (method === "OPTIONS") return response(event, 204, {});
        if (method !== "POST") return response(event, 405, { message: "Only POST requests are allowed." });

        const body = parseBody(event);
        const action = text(body.action, 100);
        if (!action) throw httpError(400, "Missing action.");

        connection = await pool.getConnection();
        const admin = await requirePlatformAdmin(event, connection);

        switch (action) {
            case "run_expiry_notification_job":
                // Only the authenticated Platform Administrator can run this
                // manually; regular delivery is performed by the local scheduler.
                return response(event, 200, await runExpiryNotificationJob());

            case "get_subscription_summary":
                return response(event, 200, { summary: await getSubscriptionSummary(connection) });

            case "list_payment_submissions":
                return response(event, 200, { payments: await listPaymentSubmissions(connection, body.status, body.search) });

            case "get_payment_submission":
                return response(event, 200, { payment: await getPaymentSubmission(connection, positiveId(body.payment_submission_id, "payment_submission_id")) });

            case "get_subscription_receipt": {
                const paymentId = positiveId(body.payment_submission_id, "payment_submission_id");
                // requirePlatformAdmin() is called above the switch (JWT + active DB account).
                const [receipts] = await connection.execute(
                    `SELECT receipt_data, receipt_mime_type
                     FROM subscription_payments WHERE id = ? LIMIT 1`,
                    [paymentId]
                );
                const receipt = receipts[0];
                if (!receipt || !receipt.receipt_data) {
                    throw httpError(404, "Receipt not found.");
                }
                const mimeType = String(receipt.receipt_mime_type || "");
                if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
                    throw httpError(500, "Invalid stored receipt format.");
                }
                return response(event, 200, {
                    mime_type: mimeType,
                    receipt_base64: Buffer.from(receipt.receipt_data).toString("base64"),
                });
            }

            case "approve_payment_submission":
                return response(event, 200, await approvePayment(connection, positiveId(body.payment_submission_id, "payment_submission_id"), admin));

            case "reject_payment_submission":
                return response(event, 200, await rejectPayment(
                    connection,
                    positiveId(body.payment_submission_id, "payment_submission_id"),
                    admin,
                    text(body.rejection_reason, 100),
                    text(body.rejection_explanation, 500)
                ));

            case "list_businesses":
                return response(event, 200, { businesses: await listBusinesses(connection, body.search) });

            case "list_subscriptions":
                return response(event, 200, { subscriptions: await listSubscriptions(connection, body.search, body.status) });

            case "get_subscription_history":
                return response(event, 200, { history: await getSubscriptionHistory(connection, positiveId(body.subscription_id, "subscription_id")) });

            case "get_business_subscription": {
                const storeId = positiveId(body.business_id || body.store_id, "business_id");
                const rows = await listSubscriptions(connection, "", "ALL");
                const match = rows.find((row) => row.store_id === storeId) || null;
                return response(event, 200, { subscription: match });
            }

            case "list_audit_logs":
                return response(event, 200, { audit_logs: await listAuditLogs(connection, body.business_id) });

            case "cancel_subscription":
                return response(event, 200, await changeSubscriptionStatus(
                    connection,
                    positiveId(body.subscription_id, "subscription_id"),
                    admin,
                    "CANCELLED",
                    text(body.reason, 500)
                ));

            case "list_plans":
            case "get_plans":
                return response(event, 200, { plans: await getPlans(connection) });

            case "create_plan":
                return response(event, 201, await createPlan(connection, body));

            case "update_plan":
                return response(event, 200, await updatePlan(connection, body));

            case "get_platform_settings":
                return response(event, 200, await getPlatformSettings(connection));

            case "update_platform_settings":
                return response(event, 200, await updatePlatformSettings(connection, body.settings));

            case "list_stores":
                return response(event, 200, { stores: await listStores(connection, body.search, body.plan, body.status) });

            case "get_store_plan_details":
                return response(event, 200, await getStorePlanDetails(connection, positiveId(body.store_id, "store_id")));

            default:
                throw httpError(400, `Unknown action: ${action}`);
        }
    } catch (error) {
        console.error("subscription-admin error:", error);
        return response(event, error.statusCode || 500, {
            message: error.message || "Internal server error.",
        });
    } finally {
        if (connection) connection.release();
    }
};
async function tryPlatformAdminLogin({
                                         connection,
                                         email,
                                         password,
                                     }) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const enteredPassword = String(password || "");

    if (!normalizedEmail || !enteredPassword) {
        return null;
    }

    const [rows] = await connection.execute(
        `SELECT id AS platform_admin_id, full_name, email, password_hash AS password, role, auth_version,
                CASE WHEN LOWER(status) = 'active' THEN 1 ELSE 0 END AS is_active
         FROM platform_admins WHERE email = ? LIMIT 1`,
        [normalizedEmail]
    );

    const admin = rows[0];

    if (!admin) {
        return null;
    }

    if (!admin.is_active) {
        const error = new Error("Platform Administrator account is inactive.");
        error.statusCode = 403;
        throw error;
    }

    const passwordMatches = await bcrypt.compare(
        enteredPassword,
        admin.password
    );

    if (!passwordMatches) {
        const error = new Error("Invalid email or password.");
        error.statusCode = 401;
        throw error;
    }

    const token = jwt.sign(
        {
            platform_admin_id: admin.platform_admin_id,
            email: admin.email,
            full_name: admin.full_name,
            role: "PLATFORM_ADMIN",
            auth_version: Number(admin.auth_version),
        },
        process.env.JWT_SECRET,
        { expiresIn: "8h" }
    );

    return {
        token,
        user: {
            id: admin.platform_admin_id,
            platform_admin_id: admin.platform_admin_id,
            full_name: admin.full_name,
            email: admin.email,
            role: "PLATFORM_ADMIN",
        },
    };
}

module.exports = {
    handler: exports.handler,
    tryPlatformAdminLogin,
    getPublicPlans,
};
// Used by the local task scheduler; email credentials stay in the existing SMTP sender.
module.exports.runExpiryNotificationJob = runExpiryNotificationJob;
module.exports.closeExpiryNotificationPool = () => pool.end();