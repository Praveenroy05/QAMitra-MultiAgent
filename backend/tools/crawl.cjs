// QA Mitra page crawler: opens the application URL in headless Chromium and lists the real
// interactive elements (with the best locator for each) so generated tests map to real UI.
// Usage: node crawl.cjs <url> [maxPages]
const path = require("path");
const pwPath = path.join(process.env.PW_NODE_MODULES || "/app/tests/node_modules", "@playwright/test");
const { chromium } = require(pwPath);

const start = process.argv[2];
const maxPages = Number(process.argv[3] || 6);

function locatorFor(el) {
  if (el.testid) return `page.getByTestId('${el.testid}')`;
  if (el.dataTest) return `page.locator('[data-test="${el.dataTest}"]')`;
  if (el.role && el.name) return `page.getByRole('${el.role}', { name: '${el.name.replace(/'/g, "\\'")}' })`;
  if (el.label) return `page.getByLabel('${el.label.replace(/'/g, "\\'")}')`;
  if (el.placeholder) return `page.getByPlaceholder('${el.placeholder.replace(/'/g, "\\'")}')`;
  if (el.id) return `page.locator('#${el.id}')`;
  if (el.nameAttr) return `page.locator('[name="${el.nameAttr}"]')`;
  return null;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const origin = new URL(start).origin;
  const queue = [start];
  const seen = new Set();
  const pages = [];
  while (queue.length && pages.length < maxPages) {
    const url = queue.shift();
    const key = url.split("#")[0] + (url.includes("#/") ? url.slice(url.indexOf("#")) : "");
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForTimeout(1500);
    } catch (e) {
      pages.push({ url, error: String(e.message || e).slice(0, 200), elements: [] });
      continue;
    }
    const data = await page.evaluate(() => {
      const out = [];
      const sel = "a[href],button,input,select,textarea,[role=button],[role=link],[role=checkbox],[data-testid],[data-test],h1,h2";
      document.querySelectorAll(sel).forEach((n) => {
        const r = n.getBoundingClientRect();
        if (out.length > 80) return;
        const tag = n.tagName.toLowerCase();
        const type = n.getAttribute("type") || "";
        let role = n.getAttribute("role") || "";
        if (!role) {
          if (tag === "a") role = "link";
          else if (tag === "button" || ["submit", "button"].includes(type)) role = "button";
          else if (tag === "input" && type === "checkbox") role = "checkbox";
          else if (tag === "input" || tag === "textarea") role = "textbox";
          else if (tag === "select") role = "combobox";
          else if (tag === "h1" || tag === "h2") role = "heading";
        }
        const labelEl = n.id ? document.querySelector(`label[for="${n.id}"]`) : null;
        const text = (n.innerText || n.value || "").trim().replace(/\s+/g, " ").slice(0, 60);
        out.push({
          tag, type, role, visible: r.width > 0 && r.height > 0,
          name: (n.getAttribute("aria-label") || text || "").slice(0, 60),
          label: labelEl ? labelEl.innerText.trim().slice(0, 60) : "",
          placeholder: n.getAttribute("placeholder") || "",
          id: n.id || "", nameAttr: n.getAttribute("name") || "",
          testid: n.getAttribute("data-testid") || "", dataTest: n.getAttribute("data-test") || "",
          href: tag === "a" ? n.href : "",
        });
      });
      return { title: document.title, elements: out };
    });
    const elements = data.elements.map((e) => ({ ...e, locator: locatorFor(e) }));
    pages.push({ url: page.url(), title: data.title, elements });
    for (const e of data.elements) {
      if (e.href && e.href.startsWith(origin) && !seen.has(e.href)) queue.push(e.href);
    }
  }
  await browser.close();
  process.stdout.write(JSON.stringify({ start, pages }));
})().catch((e) => {
  process.stdout.write(JSON.stringify({ start, error: String(e.message || e).slice(0, 300), pages: [] }));
});
