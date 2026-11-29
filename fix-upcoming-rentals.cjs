/*
 * StockNBook: rental items and handover dates in Forecasting > Upcoming bookings.
 * Edits two files in lambda-forecasting (makes a backup of each first):
 *   forecastingRepository.js  - reads each booking's type, pickup/delivery date, return date and rental equipment
 *                               (the same dates the Bookings Lambda uses)
 *   forecastingEngine.js      - keeps rental equipment per booking instead of dropping it, and passes the dates on
 * Run from the project folder:  node fix-upcoming-rentals.cjs
 * Safe to run again, and safe if you ran the first version: changes already made are skipped.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const folder = process.argv[2] || path.join(process.cwd(), "lambda-forecasting");
const stamp = Date.now();
let failed = false;

// Each step: [what it does, text that shows it is already done, text to find, replacement]
function patch(fileName, steps) {
    const file = path.join(folder, fileName);
    if (!fs.existsSync(file)) { console.log(`MISSING  ${file}`); failed = true; return; }
    const original = fs.readFileSync(file, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    let text = original.replace(/\r\n/g, "\n");
    const done = [];
    for (const [label, marker, from, to] of steps) {
        if (text.includes(marker)) continue;
        const count = text.split(from).length - 1;
        if (count !== 1) {
            console.log(`NOT CHANGED  ${fileName}: could not find "${label}" (${count} matches). Nothing in this file was changed. Send this message to Claude.`);
            failed = true;
            return;
        }
        text = text.replace(from, to);
        done.push(label);
    }
    if (!done.length) { console.log(`SKIPPED  ${fileName} (already updated)`); return; }
    const backup = path.join(folder, fileName.replace(/\.js$/, `.backup-${stamp}.txt`));
    fs.writeFileSync(backup, original);
    fs.writeFileSync(file, text.replace(/\n/g, eol));
    try {
        execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
        console.log(`UPDATED  ${fileName}: ${done.join(", ")}  (backup: ${path.basename(backup)})`);
    } catch (error) {
        fs.writeFileSync(file, original);
        console.log(`RESTORED ${fileName}: the change did not pass a syntax check, so the original was put back.`);
        failed = true;
    }
}

patch("forecastingRepository.js", [
    ["booking type", "LOWER(b.booking_type) AS booking_type,",
        "            b.status,\n            CASE WHEN LOWER(b.booking_type) = 'package' THEN COALESCE(",
        "            b.status,\n            LOWER(b.booking_type) AS booking_type,\n            CASE WHEN LOWER(b.booking_type) = 'package' THEN COALESCE("],
    ["pickup/delivery and return dates", "AS handover_date,",
        "            COALESCE(TIME_FORMAT(b.event_time, '%H:%i'), '') AS event_time,\n",
        "            COALESCE(TIME_FORMAT(b.event_time, '%H:%i'), '') AS event_time,\n" +
        "            LOWER(COALESCE(b.handover_method, 'pickup')) AS handover_method,\n" +
        "            DATE_FORMAT(COALESCE(b.handover_date, b.rental_start_date, b.event_date), '%Y-%m-%d') AS handover_date,\n" +
        "            COALESCE(TIME_FORMAT(COALESCE(b.handover_time, b.event_time), '%H:%i'), '') AS handover_time,\n" +
        "            DATE_FORMAT(b.rental_end_date, '%Y-%m-%d') AS return_date,\n"],
    ["item type in the item query", "            bi.item_type,\n            bi.equipment_id,\n            CASE",
        "            bi.booking_id,\n            pv.product_id,\n            bi.variant_id,\n            CASE",
        "            bi.booking_id,\n            pv.product_id,\n            bi.variant_id,\n            bi.item_type,\n            bi.equipment_id,\n            CASE"],
    ["item grouping", "            bi.item_type,\n            bi.equipment_id,\n            item_name",
        "        GROUP BY\n            bi.booking_id,\n            pv.product_id,\n            bi.variant_id,\n            item_name",
        "        GROUP BY\n            bi.booking_id,\n            pv.product_id,\n            bi.variant_id,\n            bi.item_type,\n            bi.equipment_id,\n            item_name"],
    ["item fields", "equipmentId: toPositiveInteger(row.equipment_id),",
        "        current.push({\n            productId: toPositiveInteger(row.product_id),\n            variantId: toPositiveInteger(row.variant_id),",
        "        current.push({\n            productId: toPositiveInteger(row.product_id),\n            variantId: toPositiveInteger(row.variant_id),\n            itemType: String(row.item_type || \"\").toLowerCase(),\n            equipmentId: toPositiveInteger(row.equipment_id),"],
    ["booking fields", "bookingType: String(row.booking_type || \"\").toLowerCase(),",
        "        allocations: allocationsByBooking.get(Number(row.id)) || [],",
        "        bookingType: String(row.booking_type || \"\").toLowerCase(),\n        allocations: allocationsByBooking.get(Number(row.id)) || [],"],
    ["date fields", "handoverDate: toDateOnly(row.handover_date),",
        "        eventTime: String(row.event_time || \"\"),\n",
        "        eventTime: String(row.event_time || \"\"),\n" +
        "        handoverMethod: row.handover_method === \"delivery\" ? \"delivery\" : \"pickup\",\n" +
        "        handoverDate: toDateOnly(row.handover_date),\n" +
        "        handoverTime: String(row.handover_time || \"\"),\n" +
        "        returnDate: row.return_date ? toDateOnly(row.return_date) : \"\",\n"],
]);

patch("forecastingEngine.js", [
    ["rental items are not product lines", "Rental equipment has no product; it is listed per booking below.",
        "            allocatedUnits += quantity;\n\n            const productId = Number(allocation.productId || 0);",
        "            allocatedUnits += quantity;\n\n            // Rental equipment has no product; it is listed per booking below.\n            if (allocation.itemType === \"rental\" || allocation.equipmentId) {\n                return;\n            }\n\n            const productId = Number(allocation.productId || 0);"],
    ["booking type and rentals per booking", "rentals: (Array.isArray(booking.allocations)",
        "            allocationCount: Array.isArray(booking.allocations)\n                ? booking.allocations.length\n                : 0,\n        })),",
        "            allocationCount: Array.isArray(booking.allocations)\n                ? booking.allocations.length\n                : 0,\n            bookingType: String(booking.bookingType || \"\").toLowerCase(),\n            rentals: (Array.isArray(booking.allocations) ? booking.allocations : [])\n                .filter((allocation) => allocation.itemType === \"rental\" || allocation.equipmentId)\n                .map((allocation) => ({\n                    equipmentId: Number(allocation.equipmentId || 0) || null,\n                    itemName: String(allocation.itemName || \"\").trim() || \"Rental item\",\n                    quantity: Math.max(0, toSafeNumber(allocation.quantity)),\n                }))\n                .filter((rental) => rental.quantity > 0),\n        })),"],
    ["pickup/delivery and return dates per booking", "handoverDateLabel:",
        "            eventTime: String(booking.eventTime || \"\"),\n",
        "            eventTime: String(booking.eventTime || \"\"),\n" +
        "            handoverMethod: booking.handoverMethod === \"delivery\" ? \"delivery\" : \"pickup\",\n" +
        "            handoverDate: toDateKey(booking.handoverDate || booking.eventDate),\n" +
        "            handoverDateLabel: formatDateLabel(booking.handoverDate || booking.eventDate),\n" +
        "            handoverTime: String(booking.handoverTime || \"\"),\n" +
        "            returnDate: booking.returnDate ? toDateKey(booking.returnDate) : \"\",\n" +
        "            returnDateLabel: booking.returnDate ? formatDateLabel(booking.returnDate) : \"\",\n"],
]);

console.log(failed ? "\nSome files were not changed (see above)." : "\nDone. Restart the app (npm run dev) and open Forecasting > Upcoming bookings.");
process.exitCode = failed ? 1 : 0;
