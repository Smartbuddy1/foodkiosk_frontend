const fs = require("node:fs");
const path = require("node:path");
const rc = require("./rc-protocol.cjs");

function readFiles(dir) {
  return Object.fromEntries(
    rc.names.map((name) => [
      name,
      fs.readFileSync(path.join(dir, name), "utf8"),
    ]),
  );
}
function atomic(file, data) {
  fs.writeFileSync(file + ".tmp", JSON.stringify(data), { flush: true });
  fs.renameSync(file + ".tmp", file);
}

// A running release is never overwritten. The only mutable boot decision is
// a small journal. Each local slot is checked against its signed manifest.
function createRuntime({ root, embedded, restart, now = Date.now }) {
  fs.mkdirSync(root, { recursive: true });
  const journal = path.join(root, "boot.json");
  let state = {};
  if (fs.existsSync(journal))
    state = JSON.parse(fs.readFileSync(journal, "utf8"));
  function save(changes) {
    const next = { ...state, ...changes };
    atomic(journal, next);
    state = next;
  }
  function resolve(ref) {
    if (!ref)
      return {
        dir: embedded,
        version: rc.baseline,
        hash: rc.digest(readFiles(embedded)),
      };
    if (
      !/^[a-f0-9]{64}$/.test(ref.hash) ||
      !/^1\.2\.3-rc\.[1-9]\d{0,5}$/.test(ref.version)
    )
      throw Error("Invalid slot");
    const dir = path.join(root, ref.version + "-" + ref.hash);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
    );
    const info = rc.validate({ ...manifest, files: readFiles(dir) });
    if (info.hash !== ref.hash || info.version !== ref.version)
      throw Error("Wrong local build");
    return { dir, version: info.version, hash: info.hash };
  }
  function stage(offer) {
    const info = rc.validate(offer.release);
    if (
      info.from !== current.version ||
      info.baseHash !== current.hash ||
      info.version !== offer.version ||
      info.hash === current.hash
    )
      throw Error("Wrong upgrade path");
    const dir = path.join(root, info.version + "-" + info.hash);
    fs.mkdirSync(dir, { recursive: true });
    const { files, ...manifest } = offer.release;
    for (const name of rc.names)
      fs.writeFileSync(path.join(dir, name), files[name], { flush: true });
    atomic(path.join(dir, "manifest.json"), manifest);
    const ref = { id: offer.id, version: info.version, hash: info.hash };
    resolve(ref);
    return ref;
  }

  function rollBack() {
    save({
      trial: null,
      started: false,
      report: { id: state.trial.id, status: "Rolled back" },
    });
  }
  if (state.claim)
    save({ report: { id: state.claim, status: "Deferred" }, claim: null });
  if (state.trial && state.started) rollBack();
  let current;
  if (state.trial) {
    try {
      current = resolve(state.trial);
      save({ started: true });
    } catch {
      rollBack();
      current = undefined;
    }
  }
  if (!current) {
    try {
      current = resolve(state.current);
    } catch {
      // A damaged installed slot must not execute even on a subsequent boot.
      try {
        current = resolve(state.previous);
        save({ current: state.previous, previous: null });
      } catch {
        current = resolve(null);
        save({ current: null, previous: null });
      }
    }
  }
  const identity = { version: current.version, hash: current.hash };
  let staged,
    ready = false,
    syncing = false,
    switching = false,
    nextPoll = 0;
  function failedStart() {
    if (!state.trial) return false;
    rollBack();
    restart();
    return true;
  }
  const timer = state.trial ? setTimeout(failedStart, 90000) : undefined;
  function healthy() {
    if (!state.trial) return;
    clearTimeout(timer);
    save({
      previous: state.current,
      current: state.trial,
      trial: null,
      started: false,
      report: { id: state.trial.id, status: "Installed" },
    });
    nextPoll = 0;
  }
  async function poll(post) {
    if (syncing || switching || state.trial || now() < nextPoll) return;
    syncing = true;
    nextPoll = now() + 30000;
    try {
      const report =
        state.report ||
        (staged ? { id: staged.id, status: "Ready" } : undefined);
      const { offer } = await post("/devices/rc/poll", { ...identity, report });
      if (state.report) save({ report: null });
      if (!offer) {
        staged = undefined;
        ready = false;
        return;
      }
      if (!Number.isSafeInteger(offer.id) || offer.id <= 0)
        throw Error("Invalid target");
      if (staged?.id === offer.id && staged.version === offer.version) {
        ready = report?.status === "Ready";
        if (!ready) nextPoll = 0;
        return;
      }
      ready = false;
      staged = undefined;
      try {
        staged = stage(offer);
      } catch {
        save({ report: { id: offer.id, status: "Failed" } });
      }
      nextPoll = 0;
    } finally {
      syncing = false;
    }
  }
  async function install(post, stillIdle) {
    if (!staged || !ready || state.trial || switching || syncing) return false;
    switching = true;
    try {
      // Persist an interrupted claim so the previous app can retry it safely.
      resolve(staged);
      const id = staged.id;
      save({ claim: id });
      const answer = await post("/devices/rc/claim", { ...identity, id });
      if (!answer.granted || !(await stillIdle())) {
        save({ claim: null, report: { id, status: "Deferred" } });
        ready = false;
        return false;
      }
      save({ trial: staged, started: false, claim: null });
      restart();
      return true;
    } catch {
      if (state.trial) rollBack();
      else if (state.claim)
        save({ claim: null, report: { id: state.claim, status: "Deferred" } });
      else save({ report: { id: staged.id, status: "Failed" } });
      staged = undefined;
      ready = false;
      return false;
    } finally {
      nextPoll = 0;
      switching = false;
    }
  }
  return {
    ...identity,
    dir: current.dir,
    healthy,
    failedStart,
    poll,
    install,
    trial: () => !!state.trial,
    check: () => {
      nextPoll = 0;
    },
    status: () =>
      state.report?.status === "Failed"
        ? "Update failed"
        : ready
          ? "Ready to install"
          : "Current",
  };
}
module.exports = { createRuntime, readFiles };
