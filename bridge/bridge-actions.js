// The actions this site shares with other agent sites, through its action
// bridge. bridge/agent-manifest.json loads this module in the bridge frame,
// which has no Vortex Agent page. So it shares only the public catalog: no
// visitor's quote cart and no locally stored demo requests ever leave the
// page they were made on.
//
// The read has the name the page's own action has (site-actions.js), so the
// network's instructions fit both. Quoting and demo requests stay on this
// site's own page, where the visitor sees and confirms them.
import { App } from "../script.js";

/**
 * Shares one public read with the agent sites that call this network.
 */
class BridgeActions {
  /**
   * Register the shared catalog read with the bridge's registry.
   *
   * :param actions: The runtime registry facade with a register(definition)
   *   method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.getCatalogAction());
  }

  /**
   * Describe the shared read of the public catalog.
   *
   * :return: The action definition.
   */
  static getCatalogAction() {
    return {
      name: "get_catalog",
      description: "Read the public product catalog (ids, names, prices in IDR, units, descriptions). Changes nothing. Call it before answering about products or prices. Quotes and demo requests are done on the Vortex Agent page itself.",
      effect: "read",
      availability: "bridge",
      // This read returns only what the public page shows, so any agent
      // site may call it.
      callerOrigins: ["*"],
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.getCatalog,
    };
  }

  /**
   * Return the public catalog, with no visitor state.
   *
   * :return: The catalog as plain JSON data.
   */
  static getCatalog() {
    return {
      ok: true,
      brand: "Vortex Agent",
      currency: "IDR",
      catalog: App.catalogState(),
      note: "Quotes and demo requests are done on the Vortex Agent page itself. A demo request there is stored only in the visitor's browser and is not sent to a server.",
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
