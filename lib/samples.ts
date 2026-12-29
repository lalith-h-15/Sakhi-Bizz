import { csv } from "./files/csv";
import { addDays, type Day } from "./dates";

// Statement files to practise with. All people, shops and references in them are invented, and the file names say so.
// The days are counted back from today, so the files fit to entries that are saved while practising.

type Line = [ago: number, name: string, note: string, reference: string, direction: "CR" | "DR", rupees: number, status?: string];
const LINES: Line[] = [
  [12, "LAKSHMI", "blouse", "900000000101", "CR", 1000],
  [9, "SHAKER", "payment", "900000000102", "CR", 90],
  [8, "RAVI KIRANA STORE", "groceries", "900000000103", "DR", 640],
  [7, "MEENA", "blouse part", "900000000104", "CR", 200],
  [6, "PRIYA TEXTILES", "lining cloth", "900000000105", "DR", 850],
  [6, "", "", "900000000106", "CR", 350],
  [5, "FATIMA", "saree fall", "900000000107", "CR", 500],
  [4, "ANU SISTER", "family", "900000000108", "DR", 1000],
  [3, "FATIMA", "", "900000000109", "CR", 300],
  [3, "FATIMA", "", "900000000109", "CR", 300],
  [2, "PRIYA TEXTILES", "thread", "900000000110", "DR", 120, "FAILED"],
  [1, "ANITA", "zip repair", "900000000111", "CR", 90],
  [1, "TEST", "", "900000000112", "CR", 0],
];
const indian = (day: Day) => day.split("-").toReversed().join("/");
const named = (day: Day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export const SAMPLES: Record<string, (today: Day) => string> = {
  "SYNTHETIC-upi-history.csv": (today) =>
    csv([["Date", "Transaction ID", "Paid to / Received from", "Type", "Amount (INR)", "Status", "Note"],
      ...LINES.map(([ago, name, note, reference, direction, rupees, status = "SUCCESS"]) => [named(addDays(today, -ago)), reference, name, direction === "CR" ? "Received" : "Paid", rupees, status, note])]),
  // The bank writes the same payments in its own way, so the two files show how a payment is recognised again.
  "SYNTHETIC-bank-statement.csv": (today) =>
    csv([["SYNTHETIC STATEMENT, INVENTED FOR PRACTICE"], ["Date", "Narration", "Ref No", "Withdrawal Amt", "Deposit Amt"],
      ...LINES.filter(([ago, , , , , rupees, status]) => !status && rupees > 0 && ago > 4).map(([ago, name, , reference, direction, rupees]) =>
        [indian(addDays(today, -ago)), `UPI/${direction}/${reference}/${name || "NA"}/TEST/practice`, reference, direction === "DR" ? rupees : null, direction === "CR" ? rupees : null]),
      [indian(addDays(today, -14)), "CASH DEPOSIT", "", null, 2500],
      [indian(addDays(today, -13)), "ELECTRICITY BILL", "900000000201", 430.5, null],
      [indian(addDays(today, -13)), "SAVINGS INTEREST", "", null, 12.25]]),
};
