/*
 * What runs inside an Artboard's frame besides the Agent's page, and the
 * messages it trades with the board.
 *
 * The frame is sandboxed with scripts but never `allow-same-origin`, so
 * the page, with whatever it loads from a CDN, runs on an opaque origin
 * and can't reach the Workbench or the Host. The price is that the board
 * can't reach into it either: everything it needs from the page (where a
 * Design Comment was pinned, a text edit, an error) and everything it
 * tells the page (the tool, the Tweak values, the pins) is a
 * `postMessage`, through this script, which `srcdocOf` puts first in the
 * page's `<head>` so it hears the page's own errors.
 *
 * Pins are drawn by the bridge, in the page, at document coordinates, so
 * they scroll with what they are on.
 *
 * Ported from driver's design `gui/bridge.ts`.
 */

import type { ElementRef } from "./design.ts"

/** How a frame takes the pointer: as a page, picking an element to comment on, or editing text in place. */
export type FrameMode = "interact" | "comment" | "edit"

export type Pin = {
  id: string
  n: number
  x: number
  y: number
  resolved: boolean
  active: boolean
}

/** What the board tells a frame. */
export type ToFrame =
  | { type: "mode"; mode: FrameMode }
  | {
      type: "tweaks"
      values: Record<string, unknown>
      vars: Record<string, string>
    }
  | { type: "pins"; pins: Pin[] }

/** What a frame tells the board. `clientX`/`clientY` are in the frame's viewport. */
export type FromFrame =
  | { type: "ready" }
  | { type: "error"; message: string }
  | {
      type: "pick"
      x: number
      y: number
      clientX: number
      clientY: number
      element: ElementRef
    }
  | { type: "pin"; id: string; clientX: number; clientY: number }
  | { type: "text"; before: string; after: string; element: ElementRef }

/** Every message carries this, so a page's own `postMessage` traffic isn't mistaken for the bridge's. */
export const TAG = "__design"

export function isFromFrame(data: unknown): data is FromFrame {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as Record<string, unknown>)[TAG] === true &&
    typeof (data as { type?: unknown }).type === "string"
  )
}

/** The page as the frame loads it: the bridge first in its head. */
export function srcdocOf(html: string): string {
  return withHead(html, `<script>${BRIDGE}</script>`)
}

/** `script` first in the page's head, or first after its doctype, or first. */
function withHead(html: string, script: string): string {
  const head = /<head\b[^>]*>/i.exec(html)
  if (head) {
    const at = head.index + head[0].length
    return html.slice(0, at) + script + html.slice(at)
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  if (doctype) return doctype[0] + script + html.slice(doctype[0].length)
  return script + html
}

/*
 * Plain ES2017 in a string: it runs in the page, not through the
 * Workbench's bundler. No closing script tag inside it, or the page's
 * parser would end it early.
 */
const BRIDGE = String.raw`(function () {
  var TAG = "${TAG}";
  var mode = "interact";
  var post = function (message) { message[TAG] = true; try { parent.postMessage(message, "*"); } catch (e) {} };
  var say = function (value) {
    if (value instanceof Error) return value.message;
    if (typeof value === "string") return value;
    try { return JSON.stringify(value); } catch (e) { return String(value); }
  };
  window.designTweaks = {};

  window.addEventListener("error", function (e) {
    post({ type: "error", message: (e.message || "error") + (e.lineno ? " (line " + e.lineno + ")" : "") });
  });
  window.addEventListener("unhandledrejection", function (e) { post({ type: "error", message: "Unhandled rejection: " + say(e.reason) }); });
  var consoleError = console.error;
  console.error = function () {
    post({ type: "error", message: Array.prototype.map.call(arguments, say).join(" ") });
    return consoleError.apply(console, arguments);
  };

  function describe(el) {
    var parts = [];
    for (var node = el; node && node.nodeType === 1 && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      var part = node.tagName.toLowerCase();
      if (node.id) { parts.unshift(part + "#" + node.id); break; }
      var classes = Array.prototype.filter.call(node.classList, function (c) { return !/[:\[\]\/]/.test(c); }).slice(0, 2);
      if (classes.length) part += "." + classes.join(".");
      var parent = node.parentElement;
      if (parent) {
        var same = Array.prototype.filter.call(parent.children, function (c) { return c.tagName === node.tagName; });
        if (same.length > 1) part += ":nth-of-type(" + (same.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
    }
    var text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    var labelled = el.closest && el.closest("[data-screen-label]");
    var ref = { selector: parts.join(" > ") || el.tagName.toLowerCase(), tag: el.tagName.toLowerCase() };
    if (text) ref.text = text.length > 80 ? text.slice(0, 79) + "…" : text;
    if (labelled) ref.label = labelled.getAttribute("data-screen-label");
    return ref;
  }

  var hover, pins, editing;
  function layer() {
    if (pins) return;
    hover = document.createElement("div");
    hover.setAttribute("data-design-bridge", "");
    hover.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #4f8cff;display:none;box-sizing:border-box";
    pins = document.createElement("div");
    pins.setAttribute("data-design-bridge", "");
    pins.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647";
    document.documentElement.appendChild(hover);
    document.documentElement.appendChild(pins);
  }
  function ours(el) { return el && el.closest && el.closest("[data-design-bridge]"); }

  document.addEventListener("mouseover", function (e) {
    if (mode === "interact" || editing || ours(e.target)) { if (hover) hover.style.display = "none"; return; }
    layer();
    var r = e.target.getBoundingClientRect();
    hover.style.cssText += ";display:block;left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px";
  }, true);
  document.addEventListener("mouseleave", function () { if (hover) hover.style.display = "none"; });

  document.addEventListener("click", function (e) {
    if (mode === "interact" || ours(e.target) || (editing && editing.contains(e.target))) return;
    e.preventDefault();
    e.stopPropagation();
    if (mode === "comment") {
      post({ type: "pick", x: e.pageX, y: e.pageY, clientX: e.clientX, clientY: e.clientY, element: describe(e.target) });
    }
  }, true);

  document.addEventListener("dblclick", function (e) {
    if (mode !== "edit" || ours(e.target)) return;
    var el = e.target;
    if (!el || !(el.innerText || "").trim()) return;
    e.preventDefault();
    var before = el.innerText;
    editing = el;
    if (hover) hover.style.display = "none";
    el.setAttribute("contenteditable", "plaintext-only");
    if (el.contentEditable !== "plaintext-only") el.setAttribute("contenteditable", "true");
    el.focus();
    var done = function (keep) {
      el.removeEventListener("blur", blur);
      el.removeEventListener("keydown", key);
      el.removeAttribute("contenteditable");
      editing = undefined;
      var after = el.innerText;
      if (!keep) { el.innerText = before; return; }
      if (after !== before) post({ type: "text", before: before, after: after, element: describe(el) });
    };
    var blur = function () { done(true); };
    var key = function (k) {
      if (k.key === "Escape") { k.preventDefault(); done(false); el.blur(); }
      else if (k.key === "Enter" && !k.shiftKey) { k.preventDefault(); el.blur(); }
    };
    el.addEventListener("blur", blur);
    el.addEventListener("keydown", key);
  }, true);

  window.addEventListener("message", function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m[TAG] !== true) return;
    if (m.type === "mode") {
      mode = m.mode;
      document.documentElement.style.cursor = mode === "comment" ? "crosshair" : "";
      if (hover && mode === "interact") hover.style.display = "none";
      if (pins) pins.style.display = mode === "comment" ? "" : "none";
    } else if (m.type === "tweaks") {
      for (var name in m.vars) document.documentElement.style.setProperty(name, m.vars[name]);
      window.designTweaks = m.values;
      window.dispatchEvent(new CustomEvent("tweaks", { detail: m.values }));
    } else if (m.type === "pins") {
      layer();
      pins.style.display = mode === "comment" ? "" : "none";
      pins.innerHTML = "";
      m.pins.forEach(function (p) {
        var pin = document.createElement("button");
        pin.type = "button";
        pin.textContent = String(p.n);
        pin.title = "Design Comment " + p.n;
        pin.style.cssText = "position:absolute;left:" + (p.x - 12) + "px;top:" + (p.y - 24) + "px;width:24px;height:24px;border:1px solid #fff;font:500 12px/22px system-ui,sans-serif;color:#fff;cursor:pointer;padding:0;background:" + (p.resolved ? "#8a8a8a" : "#ad4137") + (p.active ? ";outline:2px solid rgba(173,65,55,.45)" : "");
        pin.addEventListener("click", function (c) {
          c.preventDefault(); c.stopPropagation();
          var r = pin.getBoundingClientRect();
          post({ type: "pin", id: p.id, clientX: r.left + r.width / 2, clientY: r.bottom });
        });
        pins.appendChild(pin);
      });
    }
  });

  if (document.readyState === "complete") post({ type: "ready" });
  else window.addEventListener("load", function () { post({ type: "ready" }); });
})();`
