const input = document.querySelector("input");
const output = document.querySelector("output");
const unlock = document.querySelector("#exit");
let timer, checking = false;
function cancel() {
  input.value = "";
  clearTimeout(timer);
  window.operator.exit(null).catch(() => window.close());
}
function resetTimer() {
  clearTimeout(timer);
  timer = setTimeout(cancel, 45000);
}
function enter(key) {
  if (checking) return;
  resetTimer();
  output.textContent = "";
  if (key === "Delete") input.value = input.value.slice(0, -1);
  else if (key === "Clear") input.value = "";
  else if (/^\d$/.test(key) && input.value.length < 10) input.value += key;
  unlock.disabled = input.value.length !== 10;
}
async function submit() {
  if (checking || unlock.disabled) return;
  checking = unlock.disabled = true;
  const code = input.value;
  input.value = "";
  output.textContent = "Checking…";
  try {
    output.textContent = await window.operator.exit(code) || "Closing…";
  } catch {
    output.textContent = "Unable to check. Please try again.";
  } finally {
    checking = false;
  }
}
document.querySelector("section").onclick = event => {
  if (event.target.tagName === "BUTTON") enter(event.target.textContent);
};
unlock.onclick = submit;
document.getElementById("cancel").onclick = cancel;
document.addEventListener("keydown", event => {
  event.preventDefault();
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === "Escape") cancel();
  else if (event.key === "Enter") submit();
  else if (event.key === "Backspace") enter("Delete");
  else if (/^\d$/.test(event.key)) enter(event.key);
});
resetTimer();
