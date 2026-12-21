const form = document.querySelector("form");
const output = document.querySelector("output");
const fields = form.elements;
function message(text, error = false) {
  output.textContent = text;
  output.classList.toggle("error", error);
}
window.pairing.read().then(info => {
  if (info.error) return message(info.error, true);
  document.getElementById("product").textContent = info.product + "  /  " + info.version;
  fields.site.value = info.site;
  fields.api.value = info.api;
  fields.startup.checked = info.startup;
  fields.printer.replaceChildren(new Option("Select a printer", ""));
  for (const name of info.printers) fields.printer.add(new Option(name, name));
  fields.printer.value = info.printer;
  if (!info.printers.length) message("No Windows printers found. Install the receipt printer and reopen setup.", true);
}).catch(() => message("Could not read Windows printers. Check the Print Spooler.", true));

async function submit(action) {
  if (!fields.site.reportValidity() || !fields.api.reportValidity()) return;
  const input = Object.fromEntries(new FormData(form));
  if (action === "check") { delete input.key; delete input.passcode; delete input.kioskCode; }
  const buttons = form.querySelectorAll("button");
  buttons.forEach(button => { button.disabled = true; });
  message("Checking the website and API…");
  try {
    const result = await window.pairing[action](input);
    if (result.error) return message(result.error, true);
    if (result.saved) return message("Connected. Starting the kiosk…");
    message(result.enabled ? "Connected. Payments are enabled on the API." :
      "Connected. Ordering is unavailable until the operator enables payments.");
  } catch { message("Could not connect. Check both addresses and the internet connection.", true); }
  finally { buttons.forEach(button => { button.disabled = false; }); }
}
document.getElementById("check").onclick = () => submit("check");
form.onsubmit = event => { event.preventDefault(); submit("save"); };
