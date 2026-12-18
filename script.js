// Vortex Agent's page: the product catalog, the quote calculator and the demo
// request form. The page's own buttons and forms, and the assistant
// (site-actions.js and site.js), call the same methods on App.page, so both
// follow one set of rules.
//
// This is a static site. A demo request is stored only in this browser
// (local storage when available, page memory otherwise) and is never sent to
// a server. No payment is taken here.

/**
 * Runs the Vortex Agent page and keeps its state in the browser.
 *
 * One instance, App.page, exists per page. Its operations check their whole
 * input first, refuse by returning {ok: false, reason, field} and change
 * nothing then. Focus moves and form clearing stay in the page's own
 * handlers, so the assistant never moves focus or erases what the visitor
 * typed.
 */
export class App {
  /**
   * The catalog. Prices are integer rupiah. This is the data the assistant
   * reads; it is not copied into the agent's instructions.
   */
  static CATALOG = [
    {
      id: "wa-gateway-starter",
      name: "WA Gateway Starter",
      priceIdr: 99000,
      unit: "starter package",
      description: "WhatsApp gateway starter package by CV Medan Digital Inovasi.",
    },
    {
      id: "qris-dinamis-500",
      name: "QRIS Dinamis 500 transactions",
      priceIdr: 75000,
      unit: "500 transactions",
      description: "Dynamic QRIS package for 500 transactions by CV Medan Digital Inovasi.",
    },
  ];

  /**
   * Facts that only the page's HTML holds, by topic, with the id of the
   * element that holds each one.
   */
  static FACTS = {
    localOnly: "local-note",
    catalogNote: "catalog-note",
    demoNote: "demo-note",
  };

  /**
   * A plain email shape check. The site sends no email; this only catches
   * obvious typos before a request is stored locally.
   */
  static EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /**
   * The local-storage key for demo requests stored in this browser.
   */
  static STORAGE_KEY = "vortex-agent-demo-requests";

  /**
   * The page object that the page, site-actions.js and site.js share. Set
   * once below.
   */
  static page = null;

  /**
   * Find a catalog product by id.
   *
   * :param id: The product id.
   * :return: The product, or null when no product has that id.
   */
  static findProduct(id) {
    for (const product of App.CATALOG) {
      if (product.id === id) {
        return product;
      }
    }
    return null;
  }

  /**
   * Format integer rupiah as the page shows it, such as "Rp99.000".
   *
   * :param amountIdr: The amount in rupiah.
   * :return: The amount as text.
   */
  static money(amountIdr) {
    return `Rp${String(amountIdr).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  }

  /**
   * Build a refusal: nothing changed, and the reason says what to fix.
   *
   * :param reason: The message for the visitor.
   * :param field: The input the message is about.
   * :return: The refusal.
   */
  static refusal(reason, field) {
    return {
      ok: false,
      reason: reason,
      field: field,
    };
  }

  /**
   * Collapse the white space in page text, as a reader sees it.
   *
   * :param text: The text.
   * :return: The text on one line, trimmed.
   */
  static plain(text) {
    return String(text).replace(/\s+/g, " ").trim();
  }

  /**
   * Create an element with optional text and class. textContent keeps
   * visitor input as data.
   *
   * :param tag: The tag name.
   * :param text: The text, or undefined for none.
   * :param className: The class, or undefined for none.
   * :return: The new element.
   */
  static element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) {
      node.textContent = text;
    }
    if (className) {
      node.className = className;
    }
    return node;
  }

  /**
   * Describe the public catalog with prices as the page shows them. The
   * action bridge shares exactly this with other agent sites.
   *
   * :return: One entry per product.
   */
  static catalogState() {
    const catalog = [];
    for (const product of App.CATALOG) {
      catalog.push({
        id: product.id,
        name: product.name,
        priceIdr: product.priceIdr,
        price: App.money(product.priceIdr),
        unit: product.unit,
        description: product.description,
      });
    }
    return catalog;
  }

  /**
   * Read the facts from a document of the page: the page itself, or a copy.
   *
   * :param doc: The page's document.
   * :return: The facts by topic, each with its text.
   */
  static factsIn(doc) {
    const facts = {};
    for (const [topic, id] of Object.entries(App.FACTS)) {
      const element = doc.querySelector(`#${id}`);
      facts[topic] = element ? App.plain(element.textContent) : "";
    }
    return facts;
  }

  /**
   * Find the page's elements and start with an empty quote.
   */
  constructor() {
    // Quote cart: product id -> quantity, in first-added order.
    this.cart = new Map();
    // Goes up on every cart or demo-request change, so a demo request never
    // uses a quote the visitor did not see.
    this.version = 0;
    this.demoRequests = App.loadStoredRequests();
    this.nextDemoSeq = this.demoRequests.length + 1;
    this.quoteForm = document.querySelector("#quote-form");
    this.qtyFields = {
      "wa-gateway-starter": document.querySelector("#qty-wa-gateway-starter"),
      "qris-dinamis-500": document.querySelector("#qty-qris-dinamis-500"),
    };
    this.demoForm = document.querySelector("#demo-form");
    this.nameField = document.querySelector("#demo-name");
    this.emailField = document.querySelector("#demo-email");
    this.productField = document.querySelector("#demo-product");
    this.messageField = document.querySelector("#demo-message");
  }

  /**
   * Load demo requests stored in this browser, if local storage is usable.
   *
   * :return: The stored requests, or an empty list.
   */
  static loadStoredRequests() {
    try {
      if (typeof localStorage === "undefined") {
        return [];
      }
      const parsed = JSON.parse(localStorage.getItem(App.STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  /**
   * Save demo requests to this browser's local storage, when usable.
   * Nothing is sent to a server.
   */
  storeRequests() {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(App.STORAGE_KEY, JSON.stringify(this.demoRequests));
      }
    } catch (error) {
      // Page memory still holds the request for this visit.
    }
  }

  /**
   * Connect the forms and render the catalog, quote and stored requests.
   */
  start() {
    this.quoteForm.addEventListener("submit", this.onQuoteSubmit.bind(this));
    this.demoForm.addEventListener("submit", this.onDemoSubmit.bind(this));
    this.demoForm.addEventListener("input", this.clearMessage.bind(this));
    this.renderCatalog();
    this.renderQuote();
    this.renderDemoList();
  }

  /**
   * List the product ids, for the assistant's action schemas.
   *
   * :return: The ids in catalog order.
   */
  catalogIds() {
    const ids = [];
    for (const product of App.CATALOG) {
      ids.push(product.id);
    }
    return ids;
  }

  /**
   * Render one card per product, each with an Add to quote button.
   */
  renderCatalog() {
    const list = document.querySelector("#catalog-items");
    for (const product of App.CATALOG) {
      const article = App.element("article", undefined, "catalog-item");
      const heading = App.element("div", undefined, "item-heading");
      heading.append(App.element("h3", product.name),
        App.element("strong", App.money(product.priceIdr)));
      const button = App.element("button", "Add to quote");
      button.type = "button";
      button.setAttribute("aria-label", `Add ${product.name} to quote`);
      button.addEventListener("click", this.addFromButton.bind(this, product.id));
      article.append(heading,
        App.element("p", product.description),
        App.element("p", `Unit: ${product.unit}`, "note"),
        button);
      list.append(article);
    }
  }

  /**
   * Add one of a product to the quote from its catalog button, keeping the
   * quantity fields in step.
   *
   * :param id: The product id.
   */
  addFromButton(id) {
    const items = [];
    for (const product of App.CATALOG) {
      const quantity = (this.cart.get(product.id) || 0) + (product.id === id ? 1 : 0);
      if (quantity > 0) {
        items.push({id: product.id, quantity: quantity});
      }
    }
    const result = this.calculateQuote(items);
    if (result.ok) {
      this.syncQtyFields();
      document.querySelector("#quote-status").textContent =
        `Quote updated. Total ${result.quote.total}.`;
    }
  }

  /**
   * Copy the cart quantities into the calculator's fields. Only the page's
   * own handlers call this, so the assistant never overwrites typing.
   */
  syncQtyFields() {
    for (const product of App.CATALOG) {
      this.qtyFields[product.id].value = String(this.cart.get(product.id) || 0);
    }
  }

  /**
   * Add up the cart.
   *
   * :return: The total in rupiah.
   */
  cartTotalIdr() {
    let total = 0;
    for (const [id, quantity] of this.cart) {
      total += App.findProduct(id).priceIdr * quantity;
    }
    return total;
  }

  /**
   * List the cart's lines in first-added order.
   *
   * :return: One entry per line, with id, name, quantity and line total.
   */
  cartLines() {
    const lines = [];
    for (const [id, quantity] of this.cart) {
      const product = App.findProduct(id);
      lines.push({
        id: id,
        name: product.name,
        quantity: quantity,
        unitPriceIdr: product.priceIdr,
        unitPrice: App.money(product.priceIdr),
        lineTotalIdr: product.priceIdr * quantity,
        lineTotal: App.money(product.priceIdr * quantity),
      });
    }
    return lines;
  }

  /**
   * Describe the cart: its version, each line and the total.
   *
   * :return: The cart as plain JSON.
   */
  cartState() {
    const totalIdr = this.cartTotalIdr();
    return {
      version: this.version,
      items: this.cartLines(),
      totalIdr: totalIdr,
      total: App.money(totalIdr),
    };
  }

  /**
   * Read the page's data and state for the assistant: the catalog, the
   * current quote cart with its version, how many demo requests are stored
   * locally, and the page's own facts. Stored requests' personal details
   * are not read back to the assistant.
   *
   * :return: The state as plain JSON.
   */
  getCatalog() {
    const latest = this.demoRequests[this.demoRequests.length - 1] || null;
    return {
      ok: true,
      brand: "Vortex Agent",
      currency: "IDR",
      catalog: App.catalogState(),
      cart: this.cartState(),
      version: this.version,
      demoRequestsStoredLocally: {
        count: this.demoRequests.length,
        latestId: latest ? latest.id : null,
        latestProductId: latest ? latest.productId : null,
        sentToServer: false,
      },
      pageFacts: App.factsIn(document),
    };
  }

  /**
   * Check quote lines without changing anything.
   *
   * :param lines: A list of {id, quantity}.
   * :return: A refusal, or null when every line is valid.
   */
  static checkLines(lines) {
    if (!Array.isArray(lines) || lines.length === 0) {
      return App.refusal("Choose at least one product for the quote.", "items");
    }
    const seen = new Set();
    let anyPositive = false;
    for (const line of lines) {
      if (App.findProduct(line.id) === null) {
        return App.refusal(`The catalog has no product with the id "${line.id}".`, "id");
      }
      if (seen.has(line.id)) {
        return App.refusal("List each product only once.", "id");
      }
      seen.add(line.id);
      if (!Number.isInteger(line.quantity) || line.quantity < 0 || line.quantity > 99) {
        return App.refusal("Give each quantity as a whole number from 0 to 99.", "quantity");
      }
      if (line.quantity > 0) {
        anyPositive = true;
      }
    }
    if (!anyPositive) {
      return App.refusal("Choose at least one product for the quote.", "items");
    }
    return null;
  }

  /**
   * Calculate a quote: set the cart to exactly these lines (0 removes a
   * product) and return the total. Every line is checked before any
   * changes. This is a write the visitor can undo by calculating again.
   *
   * :param lines: A list of {id, quantity}.
   * :return: {ok: true, quote, cart, version}, or a refusal.
   */
  calculateQuote(lines) {
    const refused = App.checkLines(lines);
    if (refused !== null) {
      return refused;
    }
    this.cart.clear();
    for (const line of lines) {
      if (line.quantity > 0) {
        this.cart.set(line.id, line.quantity);
      }
    }
    this.version += 1;
    this.renderQuote();
    const cart = this.cartState();
    return {
      ok: true,
      quote: {
        items: cart.items,
        totalIdr: cart.totalIdr,
        total: cart.total,
        currency: "IDR",
      },
      cart: cart,
      version: this.version,
    };
  }

  /**
   * Rebuild the quote list and total. It moves no focus and touches no
   * form field.
   */
  renderQuote() {
    const list = document.querySelector("#quote-items");
    const rows = [];
    for (const line of this.cartLines()) {
      rows.push(App.element("li",
        `${line.quantity} × ${line.name} (${line.unitPrice} each) — ${line.lineTotal}`));
    }
    list.replaceChildren(...rows);
    document.querySelector("#empty-quote").hidden = this.cart.size > 0;
    document.querySelector("#quote-total").textContent = App.money(this.cartTotalIdr());
  }

  /**
   * Handle the quote calculator form with the quantities the visitor chose.
   *
   * :param event: The submit event.
   */
  onQuoteSubmit(event) {
    event.preventDefault();
    const items = [];
    for (const product of App.CATALOG) {
      const quantity = Number(this.qtyFields[product.id].value);
      items.push({id: product.id, quantity: quantity});
    }
    const result = this.calculateQuote(items);
    document.querySelector("#quote-status").textContent = result.ok
      ? `Quote calculated. Total ${result.quote.total}.`
      : result.reason;
  }

  /**
   * Check a demo request without storing anything. The confirmation dialog
   * calls this too, so it shows exactly what would be stored.
   *
   * :param details: name, email, productId, optional message and
   *   expectedVersion (the cart version the visitor last saw).
   * :return: A refusal, or {ok: true} with the cleaned details and the
   *   current quote total.
   */
  checkDemoRequest(details) {
    if (details.expectedVersion !== this.version) {
      return App.refusal("The quote has changed since it was read. Read it again and check it with the visitor before submitting.", "expectedVersion");
    }
    const name = String(details.name || "").trim();
    if (!name) {
      return App.refusal("Please enter your name.", "name");
    }
    const email = String(details.email || "").trim();
    if (!App.EMAIL.test(email)) {
      return App.refusal("Please enter a valid email address.", "email");
    }
    const product = App.findProduct(details.productId);
    if (product === null) {
      return App.refusal(`The catalog has no product with the id "${details.productId}".`, "productId");
    }
    const message = String(details.message || "").trim();
    if (message.length > 500) {
      return App.refusal("Please keep the message to 500 characters or fewer.", "message");
    }
    return {
      ok: true,
      name: name,
      email: email,
      productId: product.id,
      productName: product.name,
      message: message,
      quoteItems: this.cartLines(),
      quoteTotalIdr: this.cartTotalIdr(),
      quoteTotal: App.money(this.cartTotalIdr()),
    };
  }

  /**
   * Store a demo request in this browser only. Nothing is sent to a server
   * and nobody is notified; the receipt says so. It leaves the page's form
   * and focus alone.
   *
   * :param details: The same details as checkDemoRequest().
   * :return: {ok: true, demoRequest, version}, or a refusal.
   */
  submitDemoRequest(details) {
    const check = this.checkDemoRequest(details);
    if (!check.ok) {
      return check;
    }
    const request = {
      id: `LOCAL-DEMO-${this.nextDemoSeq}`,
      name: check.name,
      email: check.email,
      productId: check.productId,
      productName: check.productName,
      message: check.message,
      quoteTotalIdr: check.quoteTotalIdr,
      quoteTotal: check.quoteTotal,
      stored: "local-only",
      sentToServer: false,
    };
    this.nextDemoSeq += 1;
    this.demoRequests.push(request);
    this.storeRequests();
    this.version += 1;
    document.querySelector("#demo-summary").textContent =
      `${request.name}, your demo request ${request.id} for ${request.productName} is stored in this browser. Quote total at submission: ${request.quoteTotal}.`;
    document.querySelector("#demo-confirmation").hidden = false;
    this.renderDemoList();
    return {
      ok: true,
      demoRequest: JSON.parse(JSON.stringify(request)),
      version: this.version,
    };
  }

  /**
   * Rebuild the list of demo requests stored in this browser.
   */
  renderDemoList() {
    const list = document.querySelector("#demo-list");
    const rows = [];
    for (const request of this.demoRequests) {
      rows.push(App.element("li",
        `${request.id} — ${request.productName} — ${request.name} (${request.email}) — stored locally, not sent`));
    }
    list.replaceChildren(...rows);
    document.querySelector("#empty-demo-list").hidden = this.demoRequests.length > 0;
  }

  /**
   * Find the form field a refusal is about.
   *
   * :param field: The refusal's field name.
   * :return: The form field, or null when the refusal is not about one.
   */
  formField(field) {
    if (field === "name") {
      return this.nameField;
    }
    if (field === "email") {
      return this.emailField;
    }
    if (field === "productId") {
      return this.productField;
    }
    if (field === "message") {
      return this.messageField;
    }
    return null;
  }

  /**
   * Handle the demo form: check it, ask the visitor to confirm in a dialog
   * (this cannot be undone from the page), then store it locally.
   *
   * :param event: The submit event.
   */
  async onDemoSubmit(event) {
    event.preventDefault();
    const details = {
      name: this.nameField.value,
      email: this.emailField.value,
      productId: this.productField.value,
      message: this.messageField.value,
      expectedVersion: this.version,
    };
    const check = this.checkDemoRequest(details);
    if (!check.ok) {
      this.showDemoRefusal(check);
      return;
    }
    const confirmed = await App.confirmDemoDialog(check);
    if (!confirmed) {
      document.querySelector("#demo-status").textContent =
        "Demo request not submitted. Nothing was stored.";
      return;
    }
    const result = this.submitDemoRequest(details);
    if (!result.ok) {
      this.showDemoRefusal(result);
      return;
    }
    this.nameField.value = "";
    this.emailField.value = "";
    this.messageField.value = "";
    document.querySelector("#demo-status").textContent =
      "Demo request stored in this browser only. It was not sent to a server.";
    document.querySelector("#demo-confirmation").focus();
  }

  /**
   * Show a demo refusal on its field, or in the status line.
   *
   * :param refusal: The {ok: false, reason, field} result.
   */
  showDemoRefusal(refusal) {
    const field = this.formField(refusal.field);
    if (field !== null) {
      field.setCustomValidity(refusal.reason);
      this.demoForm.reportValidity();
    } else {
      document.querySelector("#demo-status").textContent = refusal.reason;
    }
  }

  /**
   * Ask the visitor to confirm a demo request from the page's own form.
   *
   * :param check: The passing checkDemoRequest() result to show.
   * :return: A promise of true when the visitor confirms.
   */
  static confirmDemoDialog(check) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "assistant-review";
      dialog.setAttribute("aria-labelledby", "demo-review-title");
      const heading = App.element("h2", "Submit this demo request?");
      heading.id = "demo-review-title";
      heading.tabIndex = -1;
      heading.autofocus = true;
      const sentence = App.element("p",
        "It will be stored only in this browser and not sent to a server. Nobody will be notified, and it cannot be undone from this page.");
      const list = document.createElement("dl");
      const entries = [
        ["Product", check.productName],
        ["Name", check.name],
        ["Email", check.email],
        ["Quote total", check.quoteTotal],
      ];
      if (check.message) {
        entries.push(["Message", check.message]);
      }
      for (const [label, value] of entries) {
        list.append(App.element("dt", label), App.element("dd", value));
      }
      const confirmButton = App.element("button", "Store demo request locally");
      confirmButton.addEventListener("click", () => dialog.close("confirm"));
      const declineButton = App.element("button", "Don't submit", "assistant-decline");
      declineButton.addEventListener("click", () => dialog.close("decline"));
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve(dialog.returnValue === "confirm");
      });
      dialog.append(heading, sentence, list, confirmButton, declineButton);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  /**
   * Clear a field's message as soon as the visitor edits it.
   *
   * :param event: The input event.
   */
  clearMessage(event) {
    event.target.setCustomValidity("");
  }
}

// Start only on the site's page. The action bridge (bridge/bridge-actions.js)
// imports this file for the catalog, in a frame that has none of the page's
// elements.
if (typeof document !== "undefined" && document.querySelector("#catalog-items")) {
  App.page = new App();
  App.page.start();
}
