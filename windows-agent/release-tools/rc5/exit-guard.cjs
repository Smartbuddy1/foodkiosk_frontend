const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const isCode = value => typeof value === "string" && /^\d{10}$/.test(value);
function digest(code, salt) {
  return derive(code, Buffer.from(salt, "hex"), 32, { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 });
}

// The encrypted Windows device profile holds only this salted verifier.
async function makeExitVerifier(code) {
  if (!isCode(code)) throw new Error("Enter the 10-digit kiosk passcode.");
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await digest(code, salt)).toString("hex") };
}
function validVerifier(record) {
  return /^[a-f0-9]{32}$/.test(record?.salt) && /^[a-f0-9]{64}$/.test(record?.hash);
}
function exitAttempts(record, now = Date.now) {
  if (!validVerifier(record)) throw new Error("Pair this kiosk to enable operator exit.");
  let failures = 0, retryAt = 0, checking = false;
  return async code => {
    if (checking) return "Checking passcode. Please wait.";
    if (retryAt > now()) return "Try again in " + Math.ceil((retryAt - now()) / 1000) + " seconds.";
    if (!isCode(code)) return "Enter all 10 digits.";
    checking = true;
    try {
      const candidate = await digest(code, record.salt);
      if (timingSafeEqual(candidate, Buffer.from(record.hash, "hex"))) {
        failures = 0;
        return null;
      }
      if (++failures >= 5) {
        retryAt = now() + 60000;
        failures = 0;
        return "Too many attempts. Wait 60 seconds.";
      }
      return "Incorrect kiosk passcode.";
    } finally {
      checking = false;
    }
  };
}

function shortcut(input) {
  const key = (input.key || "").toLowerCase();
  if (input.control && input.shift && !input.alt && !input.meta &&
      (input.code ? input.code === "KeyX" : key === "x") &&
      input.type === "keyDown" && !input.isAutoRepeat && !input.isComposing)
    return "exit";
  if (input.control || input.alt || input.meta ||
      /^(?:Meta|Alt|Control)(?:Left|Right)$/.test(input.code || "") ||
      (input.shift && (key === "insert" || key === "delete")) ||
      /^(?:browser|launch|media|audiovolume)/.test(key) || /^f(?:[1-9]|1\d|2[0-4])$/.test(key) ||
      ["alt","altgraph","control","meta","os","escape","tab","contextmenu","printscreen","apps"].includes(key)) return "block";
  return "allow";
}

// Never interrupt a QR, its cancellation, or the handoff to the receipt queue.
function paymentGuard(now = Date.now) {
  let requests = 0, active, receiptUntil = 0;
  const waiting = () => active && active.until > now();
  return {
    busy: () => requests > 0 || !!waiting() || receiptUntil > now(),
    async run(action, data, request) {
      if (action === "quote") return request();
      if (action === "create" && (requests || waiting()))
        throw new Error("Finish the current payment before starting another.");
      requests++;
      try {
        const result = await request();
        if (action === "create" && result?.id && Number.isFinite(result.expiresAt))
          active = { id: result.id, until: result.expiresAt + 60000 };
        if ((action === "qr-status" || action === "qr-cancel") &&
            (result?.status === "closed" || result?.status === "paid") && active?.id === data.id)
          active = undefined;
        if (result?.status === "paid" || (action === "verify" && result?.order))
          receiptUntil = now() + 12000;
        return result;
      } finally {
        requests--;
      }
    },
  };
}
module.exports = { makeExitVerifier, validVerifier, exitAttempts, shortcut, paymentGuard };
