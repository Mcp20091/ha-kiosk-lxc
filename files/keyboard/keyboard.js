// On-screen keyboard for the kiosk, which has a touchscreen and no keyboard.
// Loaded into every page by Chromium (see manifest.json): shows when a text box is selected, hides on Done.
(() => {
  const ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "\u21e7zxcvbnm\u232b", ":/.-_ \u21b5\u2713"];
  const SHIFTED = {"1":"!", "2":"@", "3":"#", "4":"$", "5":"%", "6":"^", "7":"&", "8":"*", "9":"(", "0":")",
                   ":":";", "/":"?", ".":",", "-":"+", "_":"="};
  const NAMES = {"\u21e7":"Shift", "\u232b":"Backspace", " ":"Space", "\u21b5":"Enter", "\u2713":"Done"};
  const TEXT = /^(text|password|email|search|url|tel|number)$/;
  let field = null, shift = 0;  // shift: 0 off, 1 next key, 2 caps lock

  const host = document.createElement("div");
  host.setAttribute("popover", "manual");
  host.style.cssText = "position:fixed;inset:auto 0 0 0;margin:0;width:100%;max-width:none;height:auto;padding:0;border:0;background:transparent;overflow:visible;z-index:2147483647";
  const root = host.attachShadow({mode: "closed"});
  root.innerHTML = `<style>
    .kb{background:#1f1f1f;border-top:1px solid #333;padding:8px;font:18px system-ui,sans-serif;color-scheme:dark}
    .row{display:flex;gap:6px;max-width:900px;margin:0 auto 6px}
    button{flex:1;height:52px;border:1px solid #333;border-radius:8px;background:#2a2a2a;color:#ececec;font:inherit;padding:0;touch-action:manipulation}
    button:active{background:#3a3a3a}.wide{flex:1.6}.space{flex:4}.on{background:#6c9cf0;color:#fff}
  </style><div class="kb" part="kb"></div>`;
  const kb = root.querySelector(".kb");

  // Keep the text box focused while keys are pressed, and keep taps from reaching the page.
  for (const t of ["pointerdown", "mousedown", "touchstart"])
    host.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); }, {passive: false});
  for (const t of ["pointerup", "mouseup", "touchend", "click"])
    host.addEventListener(t, ev => ev.stopPropagation());
  kb.addEventListener("pointerdown", ev => { const b = ev.target.closest("button"); if (b) press(b.dataset.k); });

  const label = c => NAMES[c] ? (c === "\u21e7" && shift === 2 ? "\u21ea" : c === " " ? "Space" : c === "\u2713" ? "Done" : c)
                              : shift ? (SHIFTED[c] || c.toUpperCase()) : c;
  function draw() {
    kb.textContent = "";
    for (const r of ROWS) {
      const row = document.createElement("div"); row.className = "row";
      for (const c of r) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.k = c; b.textContent = label(c); b.setAttribute("aria-label", NAMES[c] || label(c));
        b.className = c === " " ? "space" : NAMES[c] ? "wide" : "";
        if (c === "\u21e7" && shift) b.classList.add("on");
        row.append(b);
      }
      kb.append(row);
    }
  }

  function insert(text) {
    // execCommand types like a real key press: it reaches inputs inside shadow DOM and fires input events.
    if (document.execCommand("insertText", false, text)) return;
    if (field.setRangeText) {
      field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
      field.dispatchEvent(new InputEvent("input", {bubbles: true, composed: true, data: text, inputType: "insertText"}));
    }
  }

  function press(k) {
    if (!field) return;
    if (k === "\u2713") { field.blur(); hide(); return; }
    if (k === "\u21e7") { shift = (shift + 1) % 3; draw(); return; }
    if (k === "\u232b") {
      if (!document.execCommand("delete") && field.setRangeText) {
        const a = field.selectionStart, z = field.selectionEnd;
        field.setRangeText("", a === z ? Math.max(0, a - 1) : a, z, "end");
        field.dispatchEvent(new InputEvent("input", {bubbles: true, composed: true, inputType: "deleteContentBackward"}));
      }
      return;
    }
    if (k === "\u21b5") {
      if (field.tagName === "TEXTAREA" || field.isContentEditable) { insert("\n"); return; }
      const opts = {key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, composed: true, cancelable: true};
      const go = field.dispatchEvent(new KeyboardEvent("keydown", opts));
      field.dispatchEvent(new KeyboardEvent("keyup", opts));
      if (go && field.form) field.form.requestSubmit();
      return;
    }
    insert(shift ? (SHIFTED[k] || k.toUpperCase()) : k);
    if (shift === 1) { shift = 0; draw(); }
  }

  const editable = el => el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" && TEXT.test(el.type) && !el.readOnly && !el.disabled));
  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  // A modal <dialog> makes everything outside it inert, so the keyboard has to live inside it.
  // Walk the flat tree (slots included): Home Assistant puts dialog content in a slot of the dialog.
  function modalDialogOf(el) {
    for (let n = el; n; n = n.assignedSlot || n.parentNode || (n instanceof ShadowRoot ? n.host : null))
      if (n.tagName === "DIALOG" && n.open && n.matches(":modal")) return n;
    return null;
  }

  function show(el) {
    field = el;
    const parent = modalDialogOf(el) || document.body || document.documentElement;
    if (host.parentNode !== parent) { if (host.matches(":popover-open")) host.hidePopover(); parent.append(host); }
    draw();
    if (!host.matches(":popover-open")) host.showPopover();
    setTimeout(() => el.scrollIntoView({block: "center"}), 50);
  }
  function hide() {
    field = null; shift = 0;
    if (host.isConnected && host.matches(":popover-open")) host.hidePopover();
  }

  function check() {
    const el = deepActive();
    if (editable(el)) { if (el !== field || !host.matches(":popover-open")) show(el); }
    else if (field) hide();
  }
  // focusin catches most focus changes at once. Home Assistant also moves focus inside its dialogs
  // without an event reaching the document (focus goes to the <dialog>, then quietly to its text box),
  // so also look at what has focus a few times a second.
  document.addEventListener("focusin", ev => { const el = ev.composedPath()[0]; if (editable(el)) show(el); }, true);
  document.addEventListener("focusout", () => setTimeout(check, 100), true);
  setInterval(check, 300);
})();
