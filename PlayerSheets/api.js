(function(){
  const { TABLES, FIELDS } = window.ENV;

  const FN_PATH = '/.netlify/functions/airtable';
  const isLocal = typeof location !== 'undefined' && location.hostname === 'localhost';
  const BASE_URL = isLocal ? `http://localhost:8888${FN_PATH}` : FN_PATH;

  const headers = {};

  // Simple 429 backoff
  async function fetchWithRetry(url, opts={}, attempt=0){
    const res = await fetch(url, { ...opts, headers: { ...headers, ...(opts.headers||{}) } });
    if (res.status === 429 && attempt < 5) {
      const wait = 200 * Math.pow(2, attempt); // 200, 400, 800, 1600, 3200
      await new Promise(r => setTimeout(r, wait));
      return fetchWithRetry(url, opts, attempt+1);
    }
    if (!res.ok) {
      const text = await res.text().catch(()=> "");
      throw new Error(`Airtable ${res.status}: ${text || res.statusText}`);
    }
    return res.json();
  }

  async function listRecords(tableId, params = {}){
    // Build query string ensuring arrays (like fields) are encoded as fields[]=...
    const search = new URLSearchParams();
    search.set('pageSize', '100');
    for (const [key, val] of Object.entries(params)) {
      if (val == null) continue;
      if (key === 'fields' && Array.isArray(val)) {
        for (const v of val) search.append('fields[]', v);
      } else {
        search.append(key, String(val));
      }
    }
    const base = `${BASE_URL}?table=${encodeURIComponent(tableId)}`;
    let url = `${base}&${search.toString()}`;
    let all = [];
    let offset;
    do {
      const pageUrl = offset ? `${base}&${search.toString()}&offset=${offset}` : url;
      const json = await fetchWithRetry(pageUrl);
      all = all.concat(json.records || []);
      offset = json.offset;
    } while (offset);
    return all;
  }

  function filterFormulaByIds(ids){
    if (!ids || !ids.length) return 'FALSE()';
    const parts = ids.map(id => `RECORD_ID()="${id}"`);
    return `OR(${parts.join(',')})`;
  }

  async function getRecordsByIds(tableId, ids){
    const formula = filterFormulaByIds(ids);
    return listRecords(tableId, { filterByFormula: formula });
  }

  function getAttachmentUrl(record, fieldName){
    const files = (record.fields && record.fields[fieldName]) || [];
    if (Array.isArray(files) && files.length && files[0].url) return files[0].url;
    return null;
  }

  // Normalize a linked-record cell to an array of record IDs
  function normalizeLinkIds(cell){
    if (!Array.isArray(cell)) return [];
    return cell.map(v => (typeof v === 'string' ? v : (v && v.id) || null)).filter(Boolean);
  }

  // Resolve Hero Type to IDs. Accepts:
  // - array of link IDs
  // - array of link objects
  // - single string hero type name
  // - single link ID
  async function resolveHeroTypeIds(input){
    if (!input) return [];
    // Array input
    if (Array.isArray(input)) {
      return normalizeLinkIds(input);
    }
    // Single link object or ID string
    if (typeof input === 'object' && input.id) {
      return [input.id];
    }
    if (typeof input === 'string' && input.startsWith('rec')) {
      return [input];
    }
    // Otherwise treat as name string: look up in Hero Types table
    if (typeof input === 'string') {
      const recs = await listRecords(TABLES.HERO_TYPES, {
        filterByFormula: `{${FIELDS.HERO_TYPES.NAME}} = "${input}"`,
        fields: [FIELDS.HERO_TYPES.NAME]
      });
      return recs.map(r => r.id);
    }
    return [];
  }

  // Domain helpers
  async function getPlayerById(playerId){
    // Player ID is numeric (from screenshots)
    const formula = `{${FIELDS.PLAYERS.PLAYER_ID}} = ${Number(playerId)}`;
    const recs = await listRecords(TABLES.PLAYERS, { filterByFormula: formula, cellFormat: 'json' });
    return recs[0] || null;
  }

  async function getExpertiseByClass(heroType){
    // Fetch Expertise by linked Hero Type(s)
    // Primary: fetch rows and filter client-side by linked record IDs (most reliable)
    // Fallback: formula by Hero Type names if needed
    try {
      const ids = await resolveHeroTypeIds(heroType);
      if (!ids.length) return [];

      // Primary: client-side filter using linked record IDs present in API payload
      const all = await listRecords(TABLES.EXPERTISE, {
        fields: [FIELDS.EXPERTISE.NAME, FIELDS.EXPERTISE.DESCRIPTION, FIELDS.EXPERTISE.SVG, FIELDS.EXPERTISE.HERO_TYPE]
      });
      const recs = all.filter(rec => {
        const links = normalizeLinkIds((rec.fields || {})[FIELDS.EXPERTISE.HERO_TYPE]);
        return links.some(id => ids.includes(id));
      });
      if (recs.length > 0) return recs;

      // Fallback: filter by Hero Type names (in case API returns names in joined string in formulas)
      const htRecs = await getRecordsByIds(TABLES.HERO_TYPES, ids);
      const names = htRecs.map(r => (r.fields && r.fields[FIELDS.HERO_TYPES.NAME]) || '').filter(Boolean);
      if (names.length) {
        const clauses = names.map(n => `FIND("${n.replace(/"/g, '\\"')}", {${FIELDS.EXPERTISE.HERO_TYPE}})`);
        const formula = `OR(${clauses.join(',')})`;
        const byName = await listRecords(TABLES.EXPERTISE, { filterByFormula: formula });
        if (byName.length) return byName;
      }

      return [];
    } catch (err) {
      console.error('Error fetching expertise:', err);
      return [];
    }
  }

  async function getMovesByClass(heroType){
    // Filter Special Moves where linked Hero Type includes any of the provided heroType IDs
    const ids = await resolveHeroTypeIds(heroType);
    if (!ids.length) return [];
    const clauses = ids.map(id => `FIND("${id}", ARRAYJOIN({${FIELDS.SPECIAL_MOVES.HERO_TYPE}}))`);
    const formula = `OR(${clauses.join(',')})`;
    return listRecords(TABLES.SPECIAL_MOVES, { filterByFormula: formula });
  }

  async function getMovesByIds(ids){
    if (!ids || !ids.length) return [];
    return getRecordsByIds(TABLES.SPECIAL_MOVES, ids);
  }

  async function getItemsByIds(ids){
    if (!ids || !ids.length) return [];
    return getRecordsByIds(TABLES.ITEMS, ids);
  }

  async function grantStarterGear(playerId, heroType){
    try {
      console.log(`Granting starter gear for ${heroType} player ${playerId}`);
      const heroTypeIds = await resolveHeroTypeIds(heroType);

      // Query all items with Cost = 0 (free starter items)
      const records = await listRecords(TABLES.ITEMS, {
        filterByFormula: `{${FIELDS.ITEMS.COST}} = 0`,
        fields: [
          FIELDS.ITEMS.NAME, 
          FIELDS.ITEMS.CATEGORY, 
          FIELDS.ITEMS.COST, 
          FIELDS.ITEMS.HERO_TYPE, 
          FIELDS.ITEMS.DESCRIPTION, 
          FIELDS.ITEMS.QUALITY
        ]
      });

      // Filter by hero type compatibility
      const compatibleItems = records.filter(record => {
        const itemHeroTypeIds = normalizeLinkIds(record.fields[FIELDS.ITEMS.HERO_TYPE]);
        // If an item has no Hero Type constraints, consider it compatible with any
        if (itemHeroTypeIds.length === 0) return true;
        // Otherwise, include if any of the player's hero type IDs is linked
        return heroTypeIds.some(id => itemHeroTypeIds.includes(id));
      });

      if (compatibleItems.length === 0) {
        console.log(`No starter gear found for ${heroType}`);
        return [];
      }

      // Get current player data
      const playerRecord = await getRecordsByIds(TABLES.PLAYERS, [playerId]);
      if (!playerRecord || playerRecord.length === 0) {
        throw new Error(`Player ${playerId} not found`);
      }

      const currentInventory = playerRecord[0].fields[FIELDS.PLAYERS.INVENTORY] || [];
      const currentLoadout = playerRecord[0].fields[FIELDS.PLAYERS.LOADOUT] || [];

      // Add all compatible items to inventory
      const newItemIds = compatibleItems.map(item => item.id);
      const updatedInventory = [...currentInventory, ...newItemIds];

      // Auto-equip logic for loadout
      const updatedLoadout = [...currentLoadout];
      const loadoutCategories = new Set();

      // Check existing loadout categories
      for (const itemId of currentLoadout) {
        const existingItems = await getRecordsByIds(TABLES.ITEMS, [itemId]);
        if (existingItems.length > 0) {
          const category = existingItems[0].fields[FIELDS.ITEMS.CATEGORY];
          if (category) loadoutCategories.add(category);
        }
      }

      // Auto-equip new items if no conflict
      for (const item of compatibleItems) {
        const category = item.fields[FIELDS.ITEMS.CATEGORY];
        if (['Weapon', 'Armor', 'Item'].includes(category) && !loadoutCategories.has(category)) {
          updatedLoadout.push(item.id);
          loadoutCategories.add(category);
        }
      }

      // Update player record
      await fetchWithRetry(`${BASE_URL}?table=${encodeURIComponent(TABLES.PLAYERS)}&recordId=${encodeURIComponent(playerId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            [FIELDS.PLAYERS.INVENTORY]: updatedInventory,
            [FIELDS.PLAYERS.LOADOUT]: updatedLoadout
          }
        })
      });

      console.log(`Granted ${compatibleItems.length} starter items to player ${playerId}`);
      return compatibleItems.map(item => ({ id: item.id, name: item.fields[FIELDS.ITEMS.NAME] }));
      
    } catch (error) {
      console.error(`Error granting starter gear to player ${playerId}:`, error);
      return [];
    }
  }

  async function grantCoreMovesToPlayer(playerId, heroType){
    try {
      console.log(`Granting core moves for ${heroType} player ${playerId}`);
      
      const coreSubclass = `Core ${heroType}`;
      const records = await listRecords(TABLES.SPECIAL_MOVES, {
        filterByFormula: `{${FIELDS.SPECIAL_MOVES.SUBCLASS}} = "${coreSubclass}"`,
        fields: [FIELDS.SPECIAL_MOVES.NAME, FIELDS.SPECIAL_MOVES.DESCRIPTION, FIELDS.SPECIAL_MOVES.SUBCLASS]
      });

      if (records.length === 0) {
        console.log(`No core moves found for ${heroType}`);
        return [];
      }

      // Get current player data
      const playerRecord = await getRecordsByIds(TABLES.PLAYERS, [playerId]);
      if (!playerRecord || playerRecord.length === 0) {
        throw new Error(`Player ${playerId} not found`);
      }

      const currentSpecialMoves = playerRecord[0].fields[FIELDS.PLAYERS.SPECIAL_MOVES] || [];
      const newMoveIds = records.map(record => record.id);
      const updatedSpecialMoves = [...currentSpecialMoves, ...newMoveIds];

      // Update player record
      await fetchWithRetry(`${BASE_URL}?table=${encodeURIComponent(TABLES.PLAYERS)}&recordId=${encodeURIComponent(playerId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            [FIELDS.PLAYERS.SPECIAL_MOVES]: updatedSpecialMoves
          }
        })
      });

      console.log(`Granted ${records.length} core moves to player ${playerId}:`);
      records.forEach(move => console.log(`- ${move.fields[FIELDS.SPECIAL_MOVES.NAME]}`));
      
      return records.map(move => ({ id: move.id, name: move.fields[FIELDS.SPECIAL_MOVES.NAME] }));
      
    } catch (error) {
      console.error(`Error granting core moves to player ${playerId}:`, error);
      return [];
    }
  }

  async function grantEdgeMovesToPlayer(playerId, edge){
    try {
      console.log(`Granting edge move for ${edge} player ${playerId}`);
      
      const records = await listRecords(TABLES.SPECIAL_MOVES, {
        filterByFormula: `AND({${FIELDS.SPECIAL_MOVES.SUBCLASS}} = "Edge Move", {${FIELDS.SPECIAL_MOVES.NAME}} = "${edge}")`,
        fields: [FIELDS.SPECIAL_MOVES.NAME, FIELDS.SPECIAL_MOVES.DESCRIPTION, FIELDS.SPECIAL_MOVES.SUBCLASS]
      });

      if (records.length === 0) {
        console.log(`No edge move found for ${edge}`);
        return [];
      }

      // Get current player data
      const playerRecord = await getRecordsByIds(TABLES.PLAYERS, [playerId]);
      if (!playerRecord || playerRecord.length === 0) {
        throw new Error(`Player ${playerId} not found`);
      }

      const currentSpecialMoves = playerRecord[0].fields[FIELDS.PLAYERS.SPECIAL_MOVES] || [];
      const newMoveIds = records.map(record => record.id);
      const updatedSpecialMoves = [...currentSpecialMoves, ...newMoveIds];

      // Update player record
      await fetchWithRetry(`${BASE_URL}?table=${encodeURIComponent(TABLES.PLAYERS)}&recordId=${encodeURIComponent(playerId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            [FIELDS.PLAYERS.SPECIAL_MOVES]: updatedSpecialMoves
          }
        })
      });

      console.log(`Granted edge move to player ${playerId}: ${records[0].fields[FIELDS.SPECIAL_MOVES.NAME]}`);
      
      return records.map(move => ({ id: move.id, name: move.fields[FIELDS.SPECIAL_MOVES.NAME] }));
      
    } catch (error) {
      console.error(`Error granting edge move to player ${playerId}:`, error);
      return [];
    }
  }

  async function grantExpertiseToPlayer(playerId, heroType){
    try {
      console.log(`Granting expertise for ${heroType} player ${playerId}`);
      
      // First, find the Hero Type record
      const heroTypeRecords = await listRecords(TABLES.HERO_TYPES, {
        filterByFormula: `{${FIELDS.HERO_TYPES.NAME}} = "${heroType}"`,
        fields: [FIELDS.HERO_TYPES.NAME, FIELDS.HERO_TYPES.EXPERTISE]
      });

      if (heroTypeRecords.length === 0) {
        console.log(`No hero type record found for ${heroType}`);
        return [];
      }

      const heroTypeId = heroTypeRecords[0].id;

      // Fetch expertise rows linked to this Hero Type
      const formula = `FIND("${heroTypeId}", ARRAYJOIN({${FIELDS.EXPERTISE.HERO_TYPE}}))`;
      const expertiseRecords = await listRecords(TABLES.EXPERTISE, {
        filterByFormula: formula,
        fields: [FIELDS.EXPERTISE.NAME, FIELDS.EXPERTISE.DESCRIPTION, FIELDS.EXPERTISE.SVG]
      });

      if (expertiseRecords.length === 0) {
        console.log(`No expertise linked to ${heroType}`);
        return [];
      }
      
      console.log(`Granted ${expertiseRecords.length} expertise areas to player ${playerId}:`);
      expertiseRecords.forEach(expertise => console.log(`- ${expertise.fields[FIELDS.EXPERTISE.NAME]}`));
      
      return expertiseRecords.map(expertise => ({ id: expertise.id, name: expertise.fields[FIELDS.EXPERTISE.NAME] }));
      
    } catch (error) {
      console.error(`Error granting expertise to player ${playerId}:`, error);
      return [];
    }
  }

  async function createPlayer(playerData){
    try {
      console.log('Creating player with data:', playerData);
      
      // First, find the Hero Type record to get its ID for linking
      console.log('Searching for Hero Type:', playerData.heroType);
      const heroTypeRecords = await listRecords(TABLES.HERO_TYPES, {
        filterByFormula: `{${FIELDS.HERO_TYPES.NAME}} = "${playerData.heroType}"`,
        fields: [FIELDS.HERO_TYPES.NAME]
      });

      console.log('Hero Type search results:', heroTypeRecords);

      if (heroTypeRecords.length === 0) {
        // Try to create player without Hero Type link first, then use heroType as text
        console.log('Hero Type not found in database, using text value');
      const url = `${BASE_URL}?table=${encodeURIComponent(TABLES.PLAYERS)}`;
      const body = {
        fields: {
          [FIELDS.PLAYERS.NAME]: playerData.name,
          // No Hero Type link if not found by name; avoid writing plain text to a linked field
          [FIELDS.PLAYERS.EDGE]: playerData.edge,
          [FIELDS.PLAYERS.PRONOUNS]: playerData.pronouns || '',
          [FIELDS.PLAYERS.SAFETY]: playerData.safety || '',
          [FIELDS.PLAYERS.COIN]: 0,
          ...(playerData.portrait && { [FIELDS.PLAYERS.PORTRAIT]: [{ url: playerData.portrait }] })
        }
      };
        
        console.log('Creating player with body:', JSON.stringify(body, null, 2));
        
        const response = await fetchWithRetry(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body)
        });
        
        // Immediately perform auto-assignments
        const playerId = response.id;
        const assignmentResults = {
          starterGear: [],
          coreMoves: [],
          edgeMoves: [],
          expertise: []
        };

        try {
          assignmentResults.starterGear = await grantStarterGear(playerId, playerData.heroType);
          assignmentResults.coreMoves = await grantCoreMovesToPlayer(playerId, playerData.heroType);
          assignmentResults.edgeMoves = await grantEdgeMovesToPlayer(playerId, playerData.edge);
          assignmentResults.expertise = await grantExpertiseToPlayer(playerId, playerData.heroType);
        } catch (error) {
          console.error('Error during auto-assignments:', error);
        }

        return {
          ...response,
          assignments: assignmentResults
        };
      }

      const heroTypeId = heroTypeRecords[0].id;
      console.log('Found Hero Type ID:', heroTypeId);

      const url = `${BASE_URL}?table=${encodeURIComponent(TABLES.PLAYERS)}`;
      const body = {
        fields: {
          [FIELDS.PLAYERS.NAME]: playerData.name,
          [FIELDS.PLAYERS.HERO_TYPE]: [heroTypeId], // Link to Hero Types table by ID
          [FIELDS.PLAYERS.EDGE]: playerData.edge,
          [FIELDS.PLAYERS.PRONOUNS]: playerData.pronouns || '',
          [FIELDS.PLAYERS.SAFETY]: playerData.safety || '',
          [FIELDS.PLAYERS.COIN]: 0,
          ...(playerData.portrait && { [FIELDS.PLAYERS.PORTRAIT]: [{ url: playerData.portrait }] })
        }
      };
      
      console.log('Creating player with body:', JSON.stringify(body, null, 2));
      
      const response = await fetchWithRetry(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
      
      // Immediately perform auto-assignments
      const playerId = response.id;
      const assignmentResults = {
        starterGear: [],
        coreMoves: [],
        edgeMoves: [],
        expertise: []
      };

      try {
        assignmentResults.starterGear = await grantStarterGear(playerId, playerData.heroType);
        assignmentResults.coreMoves = await grantCoreMovesToPlayer(playerId, playerData.heroType);
        assignmentResults.edgeMoves = await grantEdgeMovesToPlayer(playerId, playerData.edge);
        assignmentResults.expertise = await grantExpertiseToPlayer(playerId, playerData.heroType);
      } catch (error) {
        console.error('Error during auto-assignments:', error);
      }

      return {
        ...response,
        assignments: assignmentResults
      };
      
    } catch (error) {
      console.error('Error in createPlayer:', error);
      throw error;
    }
  }

  window.api = {
    listRecords,
    getRecordsByIds,
    getAttachmentUrl,
    getPlayerById,
    getExpertiseByClass,
    getMovesByClass,
    getMovesByIds,
    getItemsByIds,
    createPlayer,
  };
})();
