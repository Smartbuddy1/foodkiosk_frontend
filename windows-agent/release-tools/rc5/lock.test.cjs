const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { makeExitVerifier, exitAttempts, shortcut, paymentGuard } = require("./exit-guard.cjs");
const { protectKiosk } = require("./operator.cjs");

const passcode = "0123401234";
const combo = { key: "X", code: "KeyX", type: "keyDown", control: true, shift: true };
test("Only an exact Ctrl Shift X opens staff exit", () => {
  assert.equal(shortcut(combo), "exit");
  for (const change of [{ alt: true }, { meta: true }, { isAutoRepeat: true },
    { type: "keyUp" }, { shift: false }]) assert.equal(shortcut({...combo,...change}), "block");
  for (const key of ["Escape", "Tab", "F1", "F5", "F11", "F12", "BrowserBack", "ContextMenu"])
    assert.equal(shortcut({key}), "block");
  for (const key of ["r", "p", "l", "a", "+", "-", "u", "i", "w", "q", "c", "v"])
    assert.equal(shortcut({key, control: true}), "block");
  for (const key of ["Meta","Alt","Control","LaunchMail","BrowserSearch","MediaPlayPause"])
    assert.equal(shortcut({key}),"block");
  for (const key of ["Insert","Delete"]) assert.equal(shortcut({key,shift:true}),"block");
  for (const input of [{...combo,isComposing:true},{...combo,code:"KeyC"},
    {key:"F4",alt:true},{key:"Escape",control:true,shift:true},{code:"MetaRight"},
    {key:"Delete",control:true,alt:true},{key:"Tab",alt:true},{key:"L",meta:true}])
    assert.equal(shortcut(input),"block");
  for (const key of ["e","1","4","Backspace","Enter","Shift"]) assert.equal(shortcut({key}),"allow");
});

test("Verifier keeps leading zeroes, uses a distinct salt and limits guesses", async () => {
  let now = 0;
  const record = await makeExitVerifier(passcode);
  assert.notEqual(record.hash, (await makeExitVerifier(passcode)).hash);
  assert.throws(() => exitAttempts({}), /Pair/);
  const check = exitAttempts(record, () => now);
  assert.match(await check(Number(passcode)), /10 digits/);
  for (let i = 0; i < 4; i++) assert.match(await check("9999999999"), /Incorrect/);
  assert.match(await check("9999999999"), /60 seconds/);
  assert.match(await check(passcode), /60 seconds/);
  now += 60001;
  const good = check(passcode);
  assert.match(await check(passcode), /wait/);
  assert.equal(await good, null);
});

test("QR creation, polling, cancellation, receipt handoff and failures", async () => {
  let time = 0;
  const guard = paymentGuard(() => time);
  const create = () => guard.run("create", {}, async () => ({id:"one",expiresAt:60000}));
  const pending = create();
  assert.equal(guard.busy(), true);
  await assert.rejects(create(), /Finish/);
  await pending;
  await assert.rejects(create(), /Finish/);
  await guard.run("qr-status", {id:"other"}, async () => ({status:"closed"}));
  assert.equal(guard.busy(), true);
  await guard.run("qr-cancel", {id:"one"}, async () => ({status:"closed"}));
  assert.equal(guard.busy(), false);
  await assert.rejects(guard.run("create", {}, async () => {throw new Error("offline");}));
  assert.equal(guard.busy(), false);
  await create();
  await guard.run("qr-status", {id:"one"}, async () => ({status:"paid"}));
  assert.equal(guard.busy(), true);
  time += 13000;
  assert.equal(guard.busy(), false);
  await create();
  time += 120000;
  assert.equal(guard.busy(), false);
});

test("Window close stays locked, operator IPC trusts only its own local frame and rechecks busy state", async () => {
  const dialogs = [];
  class Window extends EventEmitter {
    constructor(options) {
      super();
      if (options) dialogs.push(this);
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: {}, setWindowOpenHandler(){}, setIgnoreMenuShortcuts(){},
      });
    }
    focus() {this.focused=true;}
    show() {this.visible=true;}
    isVisible() {return this.visible;}
    setResizable(value) {this.resizable=value;}
    setMovable(value) {this.movable=value;}
    setSkipTaskbar(value) {this.skip=value;}
    setAlwaysOnTop(value) {this.top=value;}
    isKiosk() {return this.lock;}
    setKiosk(value) {this.lock=value;}
    isFullScreen() {return this.full;}
    setFullScreen(value) {this.full=value;}
    isMinimized() {return this.min;}
    restore() {this.min=false;}
    removeMenu() {}
    setMenuBarVisibility() {}
    isDestroyed() {return false;}
    async loadURL(url) {this.webContents.mainFrame.url = url;}
    close() {this.emit("closed");}
  }
  const app = new EventEmitter();
  let quit = false, invoke, busy = false;
  app.quit = () => {quit = true;};
  const ipcMain = { handle(name, handler) { assert.equal(name, "operator:exit"); invoke = handler; } };
  const kiosk = new Window();
  const active = protectKiosk({app, ipcMain, BrowserWindow:Window}, kiosk, await makeExitVerifier(passcode), () => busy);
  let blocked = 0;
  const event = { preventDefault: () => blocked++ };
  assert.equal(kiosk.skip,true);
  assert.equal(kiosk.top,true);
  assert.equal(kiosk.resizable,false);
  assert.equal(kiosk.movable,false);
  kiosk.min=true;
  kiosk.emit("minimize");
  assert.equal(kiosk.min,false);
  assert.equal(kiosk.lock,true);
  kiosk.full=false;
  kiosk.emit("leave-full-screen");
  assert.equal(kiosk.full,true);
  kiosk.emit("system-context-menu",event);
  kiosk.emit("app-command",event,"browser-backward");
  app.emit("before-quit",event);
  kiosk.emit("close",event);
  assert.equal(blocked,4);
  assert.equal(active(),false);
  blocked=1;
  kiosk.webContents.emit("before-input-event",event,combo);
  kiosk.webContents.emit("before-input-event",event,combo);
  assert.equal(blocked,3);
  assert.equal(dialogs.length,1);
  assert.equal(active(),true);
  const sender = dialogs[0].webContents;
  const frame = {sender,senderFrame:sender.mainFrame};
  await assert.rejects(invoke({...frame,sender:kiosk.webContents},passcode),/Unknown/);
  await assert.rejects(invoke({...frame,senderFrame:{...frame.senderFrame}},passcode),/Unknown/);
  assert.match(await invoke(frame,"9876543210"),/Incorrect/);
  const pending = invoke(frame, passcode);
  busy = true;
  assert.match(await pending,/printing/);
  assert.equal(quit,false);
  busy = false;
  const cancelled = invoke(frame,passcode);
  await invoke(frame,null);
  await cancelled;
  assert.equal(quit,false);
  assert.equal(active(),false);
  kiosk.webContents.emit("before-input-event",event,combo);
  const next = dialogs[1].webContents;
  assert.equal(await invoke({sender:next,senderFrame:next.mainFrame},passcode),null);
  assert.equal(quit,true);
  blocked=0;
  app.emit("before-quit",event);
  kiosk.emit("close",event);
  assert.equal(blocked,0);
});
