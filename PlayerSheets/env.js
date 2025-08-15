/**
 * Public environment/config (safe for browser). Do NOT put secrets here.
 * Airtable secrets (API key, Base ID, webhook secret) are now server-side in Netlify.
 */
window.ENV = {
  TABLES: {
    PLAYERS: "tblgcivRaSpDUpt3h",
    HERO_TYPES: "tblHozKid6S53egnJ",
    EXPERTISE: "tblqlJyMerJNEhYGp",
    SPECIAL_MOVES: "tblBL8GVPGfuT6E2t",
    ITEMS: "tbly2RrLxm202Z4Yi"
  },
  FIELDS: {
    PLAYERS: {
      PLAYER_ID: "Player ID",
      NAME: "Player Name",
      HERO_TYPE: "Hero Type",
      EDGE: "Edge",
      PORTRAIT: "Portrait",
      PRONOUNS: "Pronouns",
      SAFETY: "Safety",
      LOADOUT: "Loadout",
      SPECIAL_MOVES: "Special Moves",
      INVENTORY: "Inventory",
      COIN: "Coin"
    },
    HERO_TYPES: {
      NAME: "Name",
      EXPERTISE: "Expertise"
    },
    EXPERTISE: {
      NAME: "Name",
      DESCRIPTION: "Description",
      HERO_TYPE: "Hero Type",
      SVG: "SVG"
    },
    SPECIAL_MOVES: {
      NAME: "Name",
      DESCRIPTION: "Description",
      SUBCLASS: "Subclass",
      HERO_TYPE: "Hero Type"
    },
    ITEMS: {
      SKU: "SKU",
      NAME: "Item Name",
      DESCRIPTION: "Description",
      CATEGORY: "Category",
      QUALITY: "Quality",
      COST: "Cost",
      HERO_TYPE: "Hero Type",
      IN_STOCK: "In Stock"
    }
  },
  // UI constants
  DOUBLE_TAP_MS: 250
};
