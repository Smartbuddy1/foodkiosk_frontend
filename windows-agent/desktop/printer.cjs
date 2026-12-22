// Resolve the Windows queue, never a file dialog or a virtual document printer.
// Include offline queues in selection so a disconnected printer cannot silently
// redirect a receipt to another device.
function receiptPrinter(queues, pinned) {
  const physical = queues.filter(p =>
    p.Name && !/pdf|xps|onenote|fax|print to file|document writer|virtual printer|send to|microsoft shared/i.test(
      [p.Name, p.DriverName].join(" ")
    ) && !/^(?:file|portprompt|nul|shrfax|xpsport|onenote):?$/i.test(p.PortName || "")
  );
  if (pinned) return physical.find(p => p.Name === pinned);
  const thermal = physical.filter(p =>
    /receipt|thermal|esc[ /-]?pos|(?:^|[\s_-])(?:pos|rp|xp|tp)[ -]?(?:58|76|80)|\btm[- ]?(?:t|m|u)\d|tsp(?:100|143|650)|bixolon srp/i.test(
      [p.Name, p.DriverName].join(" ")
    )
  );
  if (thermal.length === 1) return thermal[0];
  return (thermal.length ? thermal : physical).find(p => p.Default === true);
}

function isReady(printer) {
  return !!printer && !printer.WorkOffline &&
    [3, 4, 5].includes(printer.PrinterStatus) &&
    ![4, 6, 7, 8, 9, 10, 11].includes(printer.DetectedErrorState);
}

module.exports = { receiptPrinter, isReady };
