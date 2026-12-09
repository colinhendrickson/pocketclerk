/* eslint-disable @typescript-eslint/no-unused-expressions */
/**
 * Runs inside the page: turns the rendered DOM into static, self-contained
 * markup with the computed styles written inline, so a mockup canvas frame
 * looks exactly like the live screen and each element stays editable.
 * Plain JS (no imports) because it is passed to page.evaluate as source.
 */
(function serialize({ width, height }) {
  const INHERITED = new Set([
    "color", "font-family", "font-size", "font-weight", "font-style", "line-height",
    "letter-spacing", "text-align", "text-transform", "white-space", "list-style-type",
    "font-variant-numeric", "text-wrap", "word-break", "text-decoration-line",
  ]);
  const PROPS = [
    "display", "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis",
    "align-items", "align-self", "align-content", "justify-content", "justify-items", "justify-self",
    "row-gap", "column-gap", "grid-template-columns", "grid-template-rows", "grid-column-start",
    "grid-column-end", "grid-row-start", "grid-row-end", "grid-auto-flow", "position", "top", "right",
    "bottom", "left", "z-index", "box-sizing", "width", "height", "min-width", "min-height",
    "max-width", "max-height", "margin-top", "margin-right", "margin-bottom", "margin-left",
    "padding-top", "padding-right", "padding-bottom", "padding-left",
    "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
    "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
    "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius",
    "background-color", "background-image", "color", "font-family", "font-size", "font-weight",
    "font-style", "line-height", "letter-spacing", "text-align", "text-transform", "text-decoration-line",
    "white-space", "overflow-x", "overflow-y", "text-overflow", "opacity", "box-shadow", "transform",
    "list-style-type", "vertical-align", "font-variant-numeric", "text-wrap", "word-break",
    "object-fit", "aspect-ratio", "container-type", "container-name",
  ];
  const DEFAULT = {
    "flex-direction": "row", "flex-wrap": "nowrap", "flex-grow": "0", "flex-shrink": "1", "flex-basis": "auto",
    "align-items": "normal", "align-self": "auto", "align-content": "normal", "justify-content": "normal",
    "justify-items": "normal", "justify-self": "auto", "row-gap": "normal", "column-gap": "normal",
    "grid-template-columns": "none", "grid-template-rows": "none", "grid-column-start": "auto",
    "grid-column-end": "auto", "grid-row-start": "auto", "grid-row-end": "auto", "grid-auto-flow": "row",
    position: "static", top: "auto", right: "auto", bottom: "auto", left: "auto", "z-index": "auto",
    "box-sizing": "border-box", "min-width": "0px", "min-height": "0px", "max-width": "none", "max-height": "none",
    "margin-top": "0px", "margin-right": "0px", "margin-bottom": "0px", "margin-left": "0px",
    "padding-top": "0px", "padding-right": "0px", "padding-bottom": "0px", "padding-left": "0px",
    "border-top-width": "0px", "border-right-width": "0px", "border-bottom-width": "0px", "border-left-width": "0px",
    "border-top-style": "none", "border-right-style": "none", "border-bottom-style": "none", "border-left-style": "none",
    "border-top-left-radius": "0px", "border-top-right-radius": "0px", "border-bottom-right-radius": "0px",
    "border-bottom-left-radius": "0px", "background-color": "rgba(0, 0, 0, 0)", "background-image": "none",
    "text-decoration-line": "none", "overflow-x": "visible", "overflow-y": "visible", "text-overflow": "clip",
    opacity: "1", "box-shadow": "none", transform: "none", "vertical-align": "baseline",
    "font-variant-numeric": "normal", "text-wrap": "wrap", "word-break": "normal", "text-transform": "none",
    "object-fit": "fill", "aspect-ratio": "auto", "container-type": "normal", "container-name": "none", "letter-spacing": "normal",
  };
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "LINK", "META", "TEMPLATE", "NEXTJS-PORTAL", "NEXT-ROUTE-ANNOUNCER", "TITLE", "HEAD"]);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "{ {");
  const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/\{\{/g, "{ {");
  const font = (v) => (/manrope/i.test(v) ? "Manrope, system-ui, sans-serif" : v);

  // A width or height is written only where authored CSS constrains it: the
  // element is a different size when forced to auto. Everything else is left
  // to layout, so edited text can reflow and fonts cannot clip it.
  function constrained(el, dim) {
    const before = el.getBoundingClientRect()[dim];
    const prev = el.style.getPropertyValue(dim);
    const prio = el.style.getPropertyPriority(dim);
    el.style.setProperty(dim, "auto", "important");
    const after = el.getBoundingClientRect()[dim];
    if (prev) el.style.setProperty(dim, prev, prio);
    else el.style.removeProperty(dim);
    return Math.abs(before - after) > 0.5;
  }

  function styleOf(el, parentValues, pseudo) {
    const cs = getComputedStyle(el, pseudo || null);
    const out = {};
    const own = {};
    const specified = !pseudo && el.computedStyleMap ? el.computedStyleMap() : null;
    const BUTTONISH = /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
    for (const p of PROPS) {
      let v = cs.getPropertyValue(p);
      // getComputedStyle resolves "auto" margins to pixels; keep them auto.
      if (specified && p.startsWith("margin-") && String(specified.get(p)) === "auto") v = "auto";
      if (p === "font-family") v = font(v);
      // Chrome reports Tailwind's "items-start" as "flow-start" under some grids.
      if (/^(align|justify)-/.test(p)) v = v.replace(/\bflow-(start|end)\b/g, "$1");
      own[p] = v;
      if (p in DEFAULT && v === DEFAULT[p]) continue;
      // Form controls do not inherit text styles in the browser's own sheet.
      if (INHERITED.has(p) && !BUTTONISH && parentValues && parentValues[p] === v) continue;
      if (!v || v === "auto" && !p.startsWith("margin-") && !["width", "height"].includes(p)) continue;
      if (p === "width" || p === "height") {
        if (v === "auto" || el === document.body) continue;
        if (!pseudo && !constrained(el, p)) continue;
      }
      out[p] = v;
    }
    // Preflight gives every element "border: 0 solid"; without the width the
    // static page would draw default 3px borders.
    for (const side of ["top", "right", "bottom", "left"]) {
      if (!out[`border-${side}-width`]) {
        delete out[`border-${side}-style`];
        delete out[`border-${side}-color`];
      }
    }
    // Flex and grid children only matter when the parent is one; drop noise.
    if (out["flex-direction"] && !/flex/.test(out.display || "")) delete out["flex-direction"];
    const css = Object.entries(out).map(([k, v]) => `${k}:${v.replace(/"/g, "'")}`).join(";");
    return { css, own };
  }

  function svgNode(el) {
    const tag = el.tagName.toLowerCase();
    let s = "<" + tag;
    for (const a of el.attributes) {
      if (a.name === "class" || a.name === "style" || a.name.startsWith("data-")) continue;
      s += ` ${a.name}="${attr(a.value)}"`;
    }
    if (/^(path|rect|circle|ellipse|line|polyline|polygon)$/.test(tag)) {
      // Theme classes (fill-primary, stroke-primary) colour shapes; inline the result.
      const g = getComputedStyle(el);
      s += ` style="fill:${g.fill};stroke:${g.stroke};stroke-width:${g.strokeWidth};stroke-linecap:${g.strokeLinecap};stroke-linejoin:${g.strokeLinejoin}"`;
    }
    if (tag === "svg") {
      const cs = getComputedStyle(el);
      s += ` style="color:${cs.color};width:${cs.width};height:${cs.height};display:${cs.display === "inline" ? "inline-block" : cs.display};flex-shrink:0"`;
      if (!el.hasAttribute("role") && !el.hasAttribute("aria-label")) s += ' aria-hidden="true"';
    }
    s += ">";
    for (const c of el.childNodes) {
      if (c.nodeType === 1) s += svgNode(c);
      else if (c.nodeType === 3 && /\S/.test(c.textContent)) s += esc(c.textContent);
    }
    return s + `</${tag}>`;
  }

  // ::before and ::after (daisyUI draws step circles, badges and rules with
  // them) become real spans so they survive as editable elements.
  function pseudoNode(el, which, parentValues) {
    const cs = getComputedStyle(el, which);
    const content = cs.content;
    if (!content || content === "none" || content === "normal" || cs.display === "none") return "";
    const m = /^"([\s\S]*)"$/.exec(content);
    let text = m ? m[1].replace(/\\"/g, '"').replace(/\\a/g, " ") : "";
    if (/^counter\(/.test(content)) {
      // Step strips count their siblings; the position is the number.
      text = String([...el.parentElement.children].filter((c) => c.tagName === el.tagName).indexOf(el) + 1);
    } else if (/^attr\(/.test(content)) {
      text = el.getAttribute(content.slice(5, -1)) || "";
    }
    const { css } = styleOf(el, parentValues, which);
    return `<span aria-hidden="true" style="${attr(css)}">${esc(text)}</span>`;
  }

  function node(el, parentValues) {
    if (SKIP_TAGS.has(el.tagName)) return "";
    if (el.tagName.toLowerCase() === "svg") return svgNode(el);
    if (el.classList && el.classList.contains("sr-only")) return "";
    const cs = getComputedStyle(el);
    if (cs.display === "none") return "";
    let tag = el.tagName.toLowerCase();
    if (tag === "summary" || tag === "details" || tag === "form" || tag === "main" || tag === "header" ||
        tag === "aside" || tag === "nav" || tag === "section" || tag === "footer" || tag === "li" && false) {
      // Keep semantics where they are safe; details/summary become divs (static).
      if (tag === "summary" || tag === "details") tag = "div";
    }
    const { css, own } = styleOf(el, parentValues);
    let attrs = "";
    const keep = ["aria-label", "aria-hidden", "alt", "placeholder", "type", "value", "for", "id"];
    for (const k of keep) {
      if (el.hasAttribute(k)) attrs += ` ${k}="${attr(el.getAttribute(k))}"`;
    }
    if (tag === "input") {
      if (el.type === "checkbox" || el.type === "radio") { if (el.checked) attrs += " checked"; }
      else attrs += ` value="${attr(el.value || "")}"`;
      attrs += " readonly";
    }
    if (tag === "button") attrs += ' type="button"';
    if (tag === "img") {
      return `<div data-picture-slot style="${css};background:#E2D9CC"></div>`;
    }
    if (tag === "select" || tag === "textarea") {
      const label = tag === "select" ? (el.selectedOptions[0] && el.selectedOptions[0].text) || "" : el.value;
      return `<div style="${css};display:flex;align-items:center">${esc(label)}</div>`;
    }
    let inner = "";
    if (tag !== "input" && !/^(svg|img)$/.test(tag)) inner += pseudoNode(el, "::before", own);
    const isClosedDetails = el.tagName === "DETAILS" && !el.open;
    for (const c of el.childNodes) {
      if (c.nodeType === 3) {
        if (/\S/.test(c.textContent) || tag === "span" || tag === "button" || tag === "a" || tag === "label" || tag === "p" || /^h[1-6]$/.test(tag)) {
          const t = c.textContent;
          if (t.trim() === "" && /^(div|ul|ol|main|section|header|form|aside|nav|li)$/.test(tag)) continue;
          inner += esc(t.replace(/\s+/g, " "));
        }
      } else if (c.nodeType === 1) {
        if (isClosedDetails && c.tagName !== "SUMMARY") continue;
        inner += node(c, own);
      }
    }
    if (tag !== "input") inner += pseudoNode(el, "::after", own);
    const void_ = tag === "input" || tag === "br" || tag === "hr";
    const style = css ? ` style="${attr(css)}"` : "";
    if (tag === "a") { return `<a${attrs}${style}>${inner}</a>`; }
    if (void_) return tag === "input" ? `<input${attrs}${style}>` : `<${tag}${style}>`;
    return `<${tag}${attrs}${style}>${inner}</${tag}>`;
  }

  const portal = document.querySelector("nextjs-portal");
  if (portal) portal.remove();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const body = document.body;
  const bodyCs = getComputedStyle(body);
  let bg = bodyCs.backgroundColor;
  if (bg === "rgba(0, 0, 0, 0)") bg = getComputedStyle(document.documentElement).backgroundColor;
  const root = styleOf(body, null);
  const innerHtml = [...body.childNodes].map((c) => (c.nodeType === 1 ? node(c, root.own) : "")).join("");
  const rootStyle =
    `${root.css};width:${width}px;height:${height}px;min-height:0;box-sizing:border-box;overflow:hidden;position:relative;background-color:${bg};` +
    "font-family:Manrope, system-ui, sans-serif";
  return `<div style="${attr(rootStyle)}">${innerHtml}</div>`;
})
