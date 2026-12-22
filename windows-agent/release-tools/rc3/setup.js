const form = document.querySelector("form");
const button = form.querySelector("button");
const output = document.querySelector("output");
const { kioskCode, passcode } = form.elements;
if (location.search === "?resume") {
  document.querySelector("h1").textContent = "Reconnect this Mini PC";
  document.querySelector("p").textContent = "Enter the same Kiosk ID and staff exit passcode to use the saved pairing on this Windows account.";
} else if (location.search === "?upgrade") {
  document.querySelector("h1").textContent = "Pair again for staff exit";
  document.querySelector("p").textContent = "In Super Admin, open Kiosks > Service > Reconnect Mini PC. Renew setup, then enter the same ID and 10 digits here.";
}

form.onsubmit = async event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = kioskCode.readOnly = passcode.readOnly = true;
  button.textContent = "Connecting…";
  output.textContent = "";
  output.classList.remove("error");
  try {
    const result = await window.pairing.save({
      kioskCode: kioskCode.value.trim().toUpperCase(),
      passcode: passcode.value,
    });
    if (result.saved) {
      passcode.value = "";
      button.textContent = "Starting kiosk…";
      return;
    }
    output.textContent = result.error || "Could not connect. Try again.";
  } catch {
    output.textContent = "Could not connect. Check your internet connection and try again.";
  }
  output.classList.add("error");
  button.disabled = kioskCode.readOnly = passcode.readOnly = false;
  button.textContent = "Connect kiosk";
  passcode.select();
};
