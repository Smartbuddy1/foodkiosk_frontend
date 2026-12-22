// Backport UI changes to the Checkout build without changing its payment or pricing code.
// Only run on a temporary source export of ed98264 with the photo changes applied.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const stage = path.resolve(process.argv[2]);
if (stage === root || fs.existsSync(path.join(stage, ".git"))) throw Error("Use a temporary source export.");
const file = "client/src/pages/Kiosk.tsx";
function source(dir) {
  return fs.readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n");
}
const current = source(root);
let old = source(stage);
if (!old.includes('t(issue)}</div>') || !old.includes('className="product-info p-3"'))
  throw Error("Unexpected kiosk source.");
function replaceBlock(begin, end) {
  function range(text) {
    const start = text.indexOf(begin);
    const stop = text.indexOf(end, start);
    if (start < 0 || stop < 0 || text.indexOf(begin, start + 1) >= 0) throw Error("Review kiosk source before backport.");
    return [start, stop];
  }
  const [first,last] = range(old);
  old = old.slice(0,first) + current.slice(...range(current)) + old.slice(last);
}
old = old.replace("  const [menuReady,setMenuReady]=useState(hostedDemo);",
  "  const [menuReady,setMenuReady]=useState(hostedDemo);\n  const loadedMenu = useRef(hostedDemo);");
if (!old.includes("const loadedMenu = useRef(")) throw Error("Missing menu state.");
replaceBlock('  useEffect(()=>{\n    let live=true;\n    if (preview) return;\n', '  // An edit takes effect');
replaceBlock("  const issue=device.issue", "\n  useEffect(");
replaceBlock('      {issue && ', '\n      {(step==="welcome" || step==="menu") && toast');
replaceBlock('        <section className="page-transition kiosk-welcome', '          <footer className="welcome-footer">');
replaceBlock('            <div className="kiosk-products', '\n          </div>\n          {cart.length > 0 && (');
// Request the review total immediately. Keep the existing quote calculation.
old = old.replace("    },250);", "    },0);");
replaceBlock("  const totals=quote ?? estimated;", "\n  useEffect(() => {\n    if (!addition)");
replaceBlock("              <TotalsTable totals={totals} t={t} />", "\n            </aside>");
if (!old.includes("aria-busy={checkingTotal}")) throw Error("Missing review feedback.");
old = old.replace('{(paymentError || qrError) && <p','{!issue && (paymentError || qrError) && <p');
if (!old.includes("data-kiosk-status") || !old.includes("!issue && (paymentError || qrError)"))
  throw Error("Missing kiosk status guard.");
fs.writeFileSync(path.join(stage,file),old);
for (const name of [
  "lib/api.ts", "utils/translations.ts", "index.css", "kiosk-portrait.css",
  "pages/IdleMedia.tsx", "pages/Updates.tsx", "pages/Admin.tsx", "pages/AdminShell.tsx", "pages/ClientDashboard.tsx",
  "pages/DashboardActions.tsx", "pages/DashboardCharts.tsx", "pages/Devices.tsx",
  "pages/Products.tsx", "pages/SuperAdmin.tsx", "pages/dashboard.css", "pages/management.css",
]) {
  const src = path.join("client/src",name);
  fs.copyFileSync(path.join(root,src), path.join(stage,src));
}
