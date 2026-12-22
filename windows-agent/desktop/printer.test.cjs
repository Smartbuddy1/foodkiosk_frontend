const test = require("node:test");
const assert = require("node:assert/strict");
const { receiptPrinter, isReady } = require("./printer.cjs");
const ready = { Name: "EPSON TM-T82", PrinterStatus: 3, WorkOffline: false };
const other = { ...ready, Name: "POS-80" };
const office = { ...ready, Name: "Office", Default: true };

test("Auto selection prefers receipt printers and uses the Windows default to break ties", () => {
  assert.equal(receiptPrinter([office, ready]), ready);
  assert.equal(receiptPrinter([office, other, ready]), undefined);
  assert.equal(receiptPrinter([ready, { ...other, Default: true }]).Name, other.Name);
  assert.equal(receiptPrinter([office]), office);
  assert.equal(receiptPrinter([{ ...office, Default: false }]), undefined);
  assert.equal(receiptPrinter([]), undefined);
});

test("Virtual printers and file prompts are excluded even when default", () => {
  for (const p of [
    { Name: "Microsoft Print to PDF" },
    { DriverName: "Microsoft XPS Document Writer" },
    { PortName: "PORTPROMPT:" },
    { PortName: "FILE:" },
    { Name: "OneNote" },
    { Name: "Fax" },
  ]) assert.equal(receiptPrinter([{ ...office, ...p }]), undefined);
});

test("An assigned or in-use printer never falls back to another queue", () => {
  assert.equal(receiptPrinter([ready, office], "Office"), office);
  assert.equal(receiptPrinter([ready], "Office"), undefined);
  const offline = { ...ready, WorkOffline: true };
  assert.equal(isReady(receiptPrinter([office, offline])), false);
  assert.equal(isReady(undefined), false);
  assert.equal(isReady(ready), true);
  assert.equal(isReady({ ...ready, DetectedErrorState: 4 }), false);
  assert.equal(isReady({ ...ready, PrinterStatus: 7 }), false);
});
