// Reading a statement file: what it understands, what it asks about, and what it refuses.
import { describe, expect, it } from "vitest";
import { hidePrivate, MAX_ROWS, MAX_STATEMENT_BYTES, nameInside, readMoney, readStatement, readText, type Statement } from "@/lib/statement";

const today = "2026-12-29";
const read = (lines: string[], more: object = {}) => readStatement(lines.join("\n"), { today, ...more });
const good = (lines: string[], more: object = {}): Statement => {
  const statement = read(lines, more);
  if ("problem" in statement) throw new Error(statement.problem);
  return statement;
};
const HEAD = "Date,Narration,Ref No,Debit,Credit";
const why = (line: string) => good([HEAD, "01/12/2026,shop,,10.00,", "28/12/2026,x,,1,", line]).skipped[0]?.why;

describe("the file", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  it("FIN-24 says what is wrong with a file that is no CSV", () => {
    expect(readText(new Uint8Array())).toEqual({ problem: "empty" });
    expect(readText(bytes("  \n "))).toEqual({ problem: "empty" });
    expect(readText(Uint8Array.of(0x50, 0x4b, 3, 4))).toEqual({ problem: "excel" });
    expect(readText(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0))).toEqual({ problem: "excel" });
    expect(readText(bytes("%PDF-1.7 statement"))).toEqual({ problem: "not_csv" });
    expect(readText(bytes("<html><table>"))).toEqual({ problem: "not_csv" });
    expect(readText(Uint8Array.of(65, 0, 1, 2, 3))).toEqual({ problem: "not_csv" });
    expect(readText(new Uint8Array(MAX_STATEMENT_BYTES + 1))).toEqual({ problem: "too_big" });
    expect(read(["just a sentence without a table"])).toEqual({ problem: "not_csv" });
    expect(read([HEAD, '01/12/2026,"never closed,,10,'])).toEqual({ problem: "not_csv" });
    expect(read([HEAD, ...Array.from({ length: MAX_ROWS + 1 }, () => "01/12/2026,x,,1.00,")])).toEqual({ problem: "too_many" });
  });

  it("reads UTF-16 and old Windows files, and a mark at the start", () => {
    const text = `\uFEFF${HEAD}`;
    expect(readText(Uint8Array.from([0xff, 0xfe, ...Buffer.from(HEAD, "utf16le")]))).toEqual({ text: HEAD });
    expect(readText(bytes(text))).toEqual({ text: HEAD });
    expect(readText(Uint8Array.of(65, 0xa3, 66))).toEqual({ text: "A£B" });
  });

  it("finds the table below the address of the bank, and leaves the closing lines out", () => {
    const statement = good(["ANY BANK", "Account of: Test,,,,", "", HEAD, "13/12/2026,UPI/CR/412345678901/SHAKER/YESB/x@ybl/Payment,,,90.00", ",,,Total,90.00"]);
    expect(statement.rows).toEqual([expect.objectContaining({ line: 5, on: "2026-12-13", direction: "in", amountPaise: 9_000, reference: "412345678901", counterparty: "SHAKER" })]);
    expect(statement.skipped).toEqual([]);
  });

  it("reads semicolons and tabs, commas inside quotes and doubled quotes", () => {
    expect(good(["Date;Details;Amount;Type", "2026-12-01;tea;1,250.50;DR"]).rows[0]).toMatchObject({ amountPaise: 125_050, direction: "out" });
    expect(good(["Date\tDetails\tAmount\tType", "2026-12-01\ttea\t20\tCR"]).rows[0]).toMatchObject({ amountPaise: 2_000, direction: "in" });
    expect(good([HEAD, '13/12/2026,"cloth, ""silk""",,"1,00,000.00",']).rows[0]).toMatchObject({ description: 'cloth, "silk"', amountPaise: 10_000_000 });
  });
});

describe("nothing is guessed in silence", () => {
  it("FIN-26 asks which way round 01/02/2026 is, and follows the answer", () => {
    const lines = [HEAD, "01/02/2026,x,,10.00,", "03/04/2026,y,,10.00,"];
    expect(good(lines)).toMatchObject({ needs: ["date_order"], rows: [] });
    expect(good(lines, { dateOrder: "dmy" }).rows.map(({ on }) => on)).toEqual(["2026-02-01", "2026-04-03"]);
    expect(good(lines, { dateOrder: "mdy" }).rows.map(({ on }) => on)).toEqual(["2026-01-02", "2026-03-04"]);
    // One day above twelve settles it for the whole file.
    expect(good([...lines, "25/12/2026,z,,10.00,"])).toMatchObject({ needs: [], dateOrder: "dmy" });
  });

  it("FIN-25 asks for the direction and for columns it does not know", () => {
    expect(good(["Date,Details,Amount", "2026-12-01,x,20"])).toMatchObject({ needs: ["direction"], rows: [] });
    const unknown = ["When,What,How much,Way", "13/12/2026,cloth,20,CR"];
    expect(good(unknown).needs).toEqual(["date", "amount"]);
    expect(good(unknown, { mapping: { date: 0, description: 1, amount: 2, type: 3 } }).rows).toEqual([expect.objectContaining({ direction: "in", amountPaise: 2_000 })]);
    expect(good(["Date,Details,Amount", "2026-12-01,x,-20", "2026-12-01,y,30"]).rows.map(({ direction }) => direction)).toEqual(["out", "in"]);
  });
});

describe("single lines", () => {
  it.each([
    ["FIN-26 a day that does not exist", "31/02/2026,x,,10,", "bad_date"],
    ["FIN-26 a day in words", "someday soon,x,abcd,10,", "bad_date"],
    ["FIN-26 a day that has not come", "30/12/2026,x,,10,", "future_date"],
    ["FIN-25 no amount", "13/12/2026,x,abcd,,", "no_amount"],
    ["FIN-27 zero", "13/12/2026,x,,0.00,0.00", "zero_amount"],
    ["FIN-27 letters", "13/12/2026,x,,ten,", "bad_amount"],
    ["FIN-28 three places after the point", "13/12/2026,x,,10.005,", "bad_amount"],
    ["FIN-27 more than the app can hold", "13/12/2026,x,,99999999999,", "too_large"],
    ["FIN-27 in and out together", "13/12/2026,x,,10,20", "both_ways"],
    ["FIN-25 cells missing", "13/12/2026,x", "columns"],
  ])("names the problem: %s", (_name, line, problem) => {
    // Two filled cells and no date would be a closing line, so "columns" needs its date.
    expect(why(line)).toBe(problem);
  });

  it("leaves failed payments out", () => {
    const statement = good(["Date,Paid to,Amount,Type,Status", "2026-12-01,Ravi,20,DR,FAILED", "2026-12-01,Ravi,20,DR,SUCCESS"]);
    expect([statement.rows.length, statement.skipped]).toEqual([1, [{ line: 2, why: "failed_payment" }]]);
  });

  it("FIN-10 the same reference counts once in a file, and FIN-9 gives the same mark in another file", () => {
    const [upi, bank] = [good(["Date,Paid to,UTR,Amount,Type", "2026-12-13,Shaker,412345678901,90,CR"]), good([HEAD, "13/12/2026,UPI/CR/412345678901/SHAKER/YESB/x/y,,,90.00"])];
    expect(upi.rows[0]!.fingerprint).toBe(bank.rows[0]!.fingerprint);
    const twice = good(["Date,Paid to,UTR,Amount,Type", "2026-12-13,Shaker,412345678901,90,CR", "2026-12-13,Shaker,412345678901,90,CR"]);
    expect([twice.rows.length, twice.skipped]).toEqual([1, [{ line: 3, why: "same_in_file" }]]);
  });

  it("two equal lines without a reference are two payments, and are marked for her to look at", () => {
    const { rows } = good([HEAD, "13/12/2026,cash deposit,,,90.00", "13/12/2026,cash deposit,,,90.00"]);
    expect(rows.map(({ twin }) => twin)).toEqual([false, true]);
    expect(new Set(rows.map(({ fingerprint }) => fingerprint)).size).toBe(2);
  });
});

it("FIN-28 turns written money into whole paise, exactly", () => {
  const paise = (text: string) => readMoney(text)?.paise;
  expect(["0.1", "0.29", "1.15", "1,234.56", "12,34,567.89", "₹ 90", "Rs. 90.5", "90 Cr"].map(paise)).toEqual([10, 29, 115, 123_456, 123_456_789, 9_000, 9_050, 9_000]);
  expect([readMoney("(500)"), readMoney("-20"), readMoney("+20"), readMoney("20 DR")].map((one) => one?.sign)).toEqual(["out", "out", "in", "out"]);
  expect([readMoney("1,2,3"), readMoney("1.2.3"), readMoney("=1+1"), readMoney("1e5")]).toEqual([null, null, null, null]);
  expect([readMoney(""), readMoney("-")]).toEqual([undefined, undefined]);
});

it("SEC hides phone and account numbers, and keeps a UPI reference", () => {
  expect(hidePrivate("to 9876543210 ref 412345678901 acct 123456789012345")).toBe("to ••••3210 ref 412345678901 acct ••••2345");
  const { rows } = good([HEAD, "13/12/2026,Paid to 9876543210 from 50100123456789,,10.00,"]);
  expect(JSON.stringify(rows)).not.toMatch(/9876543210|50100123456789/);
});

it("finds the name in the usual lines, and none where there is none", () => {
  expect(nameInside("UPI/CR/412345678901/SHAKER/YESB/shaker@ybl/Payment")).toBe("SHAKER");
  expect(nameInside("Received from Lakshmi Devi")).toBe("Lakshmi Devi");
  expect(nameInside("NEFT-N12345-PRIYA TEXTILES-HDFC")).toBe("PRIYA TEXTILES");
  expect([nameInside("CASH DEPOSIT"), nameInside("UPI/CR/412345678901//YESB/98@ybl/")]).toEqual([null, null]);
});

it("keeps a formula in the file as plain text that nobody calculates", () => {
  const { rows } = good([HEAD, '13/12/2026,"=HYPERLINK(""http://x"",""y"")",,10.00,']);
  expect(rows[0]).toMatchObject({ description: '=HYPERLINK("http://x","y")', amountPaise: 1_000 });
});

it("the practice files are read as intended, and the bank repeats the payments of the UPI app", async () => {
  const { SAMPLES } = await import("@/lib/samples");
  const [upi, bank] = Object.values(SAMPLES).map((make) => good(make(today).replace(/^\uFEFF/, "").split("\r\n"))) as [Statement, Statement];
  expect([upi.needs, upi.rows.length, upi.skipped.map(({ why: reason }) => reason)]).toEqual([[], 10, ["same_in_file", "failed_payment", "zero_amount"]]);
  expect([bank.needs, bank.rows.length, bank.skipped]).toEqual([[], 10, []]);
  const marks = new Set(upi.rows.map(({ fingerprint }) => fingerprint));
  expect(bank.rows.filter(({ fingerprint }) => marks.has(fingerprint))).toHaveLength(7);
  expect(bank.rows.find(({ amountPaise }) => amountPaise === 43_050)).toMatchObject({ direction: "out" });
});
