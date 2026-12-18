// Registers Vortex Agent's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the
// names in "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object script.js exports,
// so the assistant and the page's own buttons and forms share one set of
// rules. This module imports script.js by the same URL index.html loads it
// from, so both use the same page state.
import { App } from "./script.js";

/**
 * Describes the Vortex Agent page's operations as actions agents can call.
 *
 * The runtime checks arguments against inputSchema before execute runs, and
 * asks the visitor to confirm "irreversible" actions first. Operations
 * refuse bad input by returning {ok: false, reason, field} and change
 * nothing then.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition)
   *   method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.getCatalogAction());
    actions.register(SiteActions.calculateQuoteAction());
    actions.register(SiteActions.submitDemoRequestAction());
  }

  /**
   * Describe the read action that returns the catalog and page state.
   *
   * :return: The action definition.
   */
  static getCatalogAction() {
    return {
      name: "get_catalog",
      description: "Read the product catalog (ids, names, prices in IDR, units, descriptions), the current quote cart with its version and total, how many demo requests are stored locally in this browser, and the page's facts. Call it before answering about products or prices, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.getCatalog,
    };
  }

  /**
   * Return a fresh copy of the catalog and page state.
   *
   * :return: The catalog state as plain JSON data.
   */
  static getCatalog() {
    return App.page.getCatalog();
  }

  /**
   * Describe the write that calculates a quote and sets the cart.
   *
   * :return: The action definition.
   */
  static calculateQuoteAction() {
    return {
      name: "calculate_quote",
      description: "Call it only when the visitor asks for a quote or a total. Sets the visible quote cart to exactly the listed products and quantities (0 removes a product) and returns each line and the total in IDR with the new version, or ok false with a reason. Use product ids from website_get_catalog. It does not place an order or take payment.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: App.CATALOG.length,
            description: "One line per product in the quote.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "quantity"],
              properties: {
                id: {
                  type: "string",
                  enum: App.page.catalogIds(),
                  description: "Product id from website_get_catalog.",
                },
                quantity: {
                  type: "integer",
                  minimum: 0,
                  maximum: 99,
                  description: "How many of this product; 0 removes it.",
                },
              },
            },
          },
        },
      },
      execute: SiteActions.calculateQuote,
    };
  }

  /**
   * Calculate the quote through the page's own operation.
   *
   * :param args: The validated arguments with items.
   * :return: The quote, or a refusal.
   */
  static calculateQuote(args) {
    return App.page.calculateQuote(args.items);
  }

  /**
   * Describe the irreversible demo request the visitor must confirm.
   *
   * :return: The action definition.
   */
  static submitDemoRequestAction() {
    return {
      name: "submit_demo_request",
      description: "Submit a demo request for one product. First ask for the visitor's name, email and which product, and an optional message. In the turn you call it, first call website_get_catalog and wait for its result: this needs its current version, and results from earlier turns are not kept. The browser asks the visitor to confirm. The site refuses a stale expectedVersion. The request is stored only in this browser and is not sent to a server; tell the visitor that, and that nobody is notified. Returns the stored request with its local id.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "email", "productId", "expectedVersion"],
        properties: {
          name: {
            type: "string",
            maxLength: 80,
            description: "The name the visitor gave.",
          },
          email: {
            type: "string",
            maxLength: 120,
            description: "The email address the visitor gave.",
          },
          productId: {
            type: "string",
            enum: App.page.catalogIds(),
            description: "Product id from website_get_catalog.",
          },
          message: {
            type: "string",
            maxLength: 500,
            description: "An optional message from the visitor.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "The latest version in this turn: from website_get_catalog, or from a quote calculated after that read.",
          },
        },
      },
      execute: SiteActions.submitDemoRequest,
    };
  }

  /**
   * Submit the demo request through the same operation the page's form uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The stored request, or {ok: false, reason} when refused.
   * :raises Error: Only on an unexpected failure; the runtime then reports
   *   "unknown".
   */
  static submitDemoRequest(args) {
    return App.page.submitDemoRequest(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
