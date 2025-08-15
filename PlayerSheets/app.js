(function(){
  const { TABLES, FIELDS, DOUBLE_TAP_MS } = window.ENV;

  // State
  const state = {
    player: null,
    hearts: [true, true, true], // filled, filled, filled
    expertise: [],
    moves: [], // { id, name, description, used:false, hasOptions:boolean, selected:null }
    gear: [],  // { id, name, description, category, quality, icon }
    selections: {} // moveId -> selected option
  };

  // Hardcoded move options (dropdowns and text inputs)
  const MOVE_OPTIONS = {
    "Elemental Affinity": ["Water","Fire","Earth","Air"],
    "Roguish Talent": ["Sneaking","Climbing","Lying","Stealing"],
    "Signature Feat": ["Reach","Overpower","Smash","Pierce"],
    "Vice": ["Starting fights","Breaking rules","Showing off","Demanding attention"],
    "Magic Specialty": ["Enchant Objects","Reanimate the Dead","Create Illusions","Manipulate Minds"],
    "Blessed One": ["God of Light and Truth","God of Shadow and Deceit","God of Storm and Chaos","God of Fate and Time"],
    "Arcane Art": ["Music","Theatre","Poetry","Movement"],
    "Virtuous": ["Peace","Loyalty","Mercy"],
    "Animal Companion": "text", // Special case for text input
    // The rest listed are plain-text only (Mastermind, Backstab, Animal Whisperer,
    // Shape Shift, Boon, Always Alert, Trusty Bow, Bold Gambit, Face Me, Rage,
    // Charge, Protector, Magic Bolt, Wise One, Holy Ward, Been There, Places, Everyone)
  };

  // Elements
  const el = {
    overlay: document.getElementById('login-overlay'),
    input: document.getElementById('player-id-input'),
    btn: document.getElementById('load-player-btn'),
    error: document.getElementById('login-error'),
    loading: document.getElementById('loading-screen'),

    card: document.getElementById('character-card'),
    portrait: document.getElementById('portrait'),
    name: document.getElementById('player-name'),
    classEdge: document.getElementById('player-class-edge'),
    playerClass: document.getElementById('player-class'),
    playerEdge: document.getElementById('player-edge'),
    hearts: document.getElementById('hearts'),

    expertiseGrid: document.getElementById('expertise-grid'),
    expertiseAnchor: document.getElementById('expertise-expanded-anchor'),

    movesList: document.getElementById('moves-list'),

    gearGrid: document.getElementById('gear-grid'),
    gearAnchor: document.getElementById('gear-expanded-anchor'),

    toast: document.getElementById('toast')
  };

  // Utilities
  function showToast(msg){
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(()=> el.toast.hidden = true, 1500);
  }

  function sanitize(text){
    return (text == null ? '' : String(text));
  }

  // Normalize Airtable linked-record cells to array of record IDs
  function linkIdsFromCell(val){
    if (!Array.isArray(val)) return [];
    if (val.length === 0) return [];
    const first = val[0];
    if (typeof first === 'string') return val;          // already record IDs
    if (first && typeof first === 'object' && first.id) return val.map(v => v.id);
    return [];
  }

  // Double-tap helper with single tap fallback
  const lastTapMap = new WeakMap();
  const singleTimerMap = new WeakMap();
  function attachTapHandlers(node, onSingle, onDouble){
    node.addEventListener('pointerup', (e) => {
      const now = Date.now();
      const last = lastTapMap.get(node) || 0;
      const delta = now - last;

      if (delta <= DOUBLE_TAP_MS) {
        // Double-tap
        const timer = singleTimerMap.get(node);
        if (timer) clearTimeout(timer);
        singleTimerMap.delete(node);
        lastTapMap.set(node, 0);
        onDouble && onDouble(e);
      } else {
        // Schedule single-tap
        const t = setTimeout(() => {
          onSingle && onSingle(e);
          singleTimerMap.delete(node);
        }, DOUBLE_TAP_MS + 20);
        singleTimerMap.set(node, t);
        lastTapMap.set(node, now);
      }
    }, { passive: true });

    // Desktop dblclick support
    node.addEventListener('dblclick', (e) => {
      const timer = singleTimerMap.get(node);
      if (timer) clearTimeout(timer);
      singleTimerMap.delete(node);
      onDouble && onDouble(e);
    });
  }

  // Hearts
  function renderHearts(){
    el.hearts.innerHTML = '';
    
    // Count filled hearts
    const filledCount = state.hearts.filter(h => h).length;
    
    // Create heart ticker container
    const ticker = document.createElement('div');
    ticker.className = 'heart-ticker';
    ticker.style.display = 'flex';
    ticker.style.alignItems = 'center';
    ticker.style.gap = '8px';
    
    // Minus button
    const minusBtn = document.createElement('button');
    minusBtn.textContent = '−';
    minusBtn.className = 'heart-btn heart-minus';
    minusBtn.style.cssText = `
      background: rgba(255,255,255,0.2);
      border: 1px solid rgba(255,255,255,0.5);
      color: white;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 16px;
      font-weight: bold;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
    `;
    minusBtn.disabled = filledCount === 0;
    if (minusBtn.disabled) {
      minusBtn.style.opacity = '0.3';
      minusBtn.style.cursor = 'not-allowed';
    }
    
    minusBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (filledCount > 0) {
        // Find the last filled heart and empty it
        for (let i = state.hearts.length - 1; i >= 0; i--) {
          if (state.hearts[i]) {
            state.hearts[i] = false;
            break;
          }
        }
        renderHearts();
      }
    });
    
    // Heart display
    const heartsDisplay = document.createElement('span');
    heartsDisplay.className = 'hearts-display';
    heartsDisplay.style.cssText = `
      font-size: 16px;
      font-weight: 600;
      color: white;
      background: rgba(255,255,255,0.1);
      padding: 4px 12px;
      border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.3);
      min-width: 50px;
      text-align: center;
    `;
    
    // Display as HP: current/total format
    heartsDisplay.textContent = `HP: ${filledCount}/${state.hearts.length}`;
    
    // Plus button
    const plusBtn = document.createElement('button');
    plusBtn.textContent = '+';
    plusBtn.className = 'heart-btn heart-plus';
    plusBtn.style.cssText = `
      background: rgba(255,255,255,0.2);
      border: 1px solid rgba(255,255,255,0.5);
      color: white;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 16px;
      font-weight: bold;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
    `;
    plusBtn.disabled = filledCount === state.hearts.length;
    if (plusBtn.disabled) {
      plusBtn.style.opacity = '0.3';
      plusBtn.style.cursor = 'not-allowed';
    }
    
    plusBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (filledCount < state.hearts.length) {
        // Find the first empty heart and fill it
        for (let i = 0; i < state.hearts.length; i++) {
          if (!state.hearts[i]) {
            state.hearts[i] = true;
            break;
          }
        }
        renderHearts();
      }
    });
    
    // Add hover effects
    [minusBtn, plusBtn].forEach(btn => {
      btn.addEventListener('mouseenter', () => {
        if (!btn.disabled) {
          btn.style.background = 'rgba(255,255,255,0.3)';
          btn.style.transform = 'scale(1.1)';
        }
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.background = 'rgba(255,255,255,0.2)';
        btn.style.transform = 'scale(1)';
      });
    });
    
    ticker.appendChild(minusBtn);
    ticker.appendChild(heartsDisplay);
    ticker.appendChild(plusBtn);
    el.hearts.appendChild(ticker);
  }

  // Expertise
  function clearExpertiseExpanded(){
    el.expertiseAnchor.innerHTML = '';
    const activeBoxes = el.expertiseGrid.querySelectorAll('.skill-box.active');
    activeBoxes.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.info-panel').forEach(p => p.classList.remove('show'));
  }

  function renderExpertise(){
    el.expertiseGrid.innerHTML = '';
    el.expertiseAnchor.innerHTML = '';
    clearExpertiseExpanded();

    state.expertise.forEach((exp, index) => {
      const box = document.createElement('div');
      box.className = 'skill-box';
      box.setAttribute('data-skill', `expertise-${index}`);
      box.style.touchAction = 'manipulation';

      // Icon or emoji
      if (exp.icon) {
        const img = document.createElement('img');
        img.className = 'gear-icon';
        img.src = exp.icon;
        img.alt = `${exp.name} icon`;
        box.appendChild(img);
      } else {
        box.textContent = '★';
      }

      // Create info panel
      const panel = document.createElement('div');
      panel.className = 'info-panel';
      panel.id = `expertise-${index}-panel`;
      panel.innerHTML = `
        <div class="info-panel-title">${sanitize(exp.name)}</div>
        <div>${sanitize(exp.description)}</div>
      `;

      const onSingle = () => {
        handlePanelToggle(box, `expertise-${index}`);
      };

      const onDouble = () => {
        onSingle();
      };

      attachTapHandlers(box, onSingle, onDouble);
      el.expertiseGrid.appendChild(box);
      el.expertiseAnchor.appendChild(panel);
    });
  }

  // Special Moves
  function renderMoves(){
    el.movesList.innerHTML = '';

    state.moves.forEach((mv, index) => {
      const btn = document.createElement('button');
      btn.className = 'move-button' + (mv.used ? ' used' : '');
      btn.style.touchAction = 'manipulation';
      btn.setAttribute('aria-pressed', String(!!mv.used));
      btn.setAttribute('data-move', `move-${index}`);
      
      const titleSpan = document.createElement('span');
      titleSpan.className = 'move-title';
      titleSpan.textContent = sanitize(mv.name);
      btn.appendChild(titleSpan);

      // Create move info panel (separate from button)
      const panel = document.createElement('div');
      panel.className = 'info-panel';
      panel.id = `move-${index}-panel`;
      
      let contentHTML = `
        <div>${sanitize(mv.description || '')}</div>
      `;
      
      if (MOVE_OPTIONS[mv.name]) {
        if (MOVE_OPTIONS[mv.name] === "text") {
          // Text inputs for Animal Companion
          const currentSelection = state.selections[mv.id] || {};
          contentHTML += `
            <input type="text" class="dropdown" placeholder="Companion name" value="${currentSelection.name || ''}" data-field="name" />
            <input type="text" class="dropdown" placeholder="Animal type" value="${currentSelection.type || ''}" data-field="type" />
          `;
        } else {
          // Dropdown for other options
          contentHTML += `
            <select class="dropdown">
              ${MOVE_OPTIONS[mv.name].map(opt => `<option ${state.selections[mv.id]===opt?'selected':''}>${opt}</option>`).join('')}
            </select>
          `;
        }
      }
      
      panel.innerHTML = contentHTML;

      // Handle option changes
      if (MOVE_OPTIONS[mv.name]) {
        panel.addEventListener('change', (e) => {
          const target = e.target;
          if (target && target.tagName === 'SELECT') {
            state.selections[mv.id] = target.value;
          } else if (target && target.tagName === 'INPUT') {
            if (MOVE_OPTIONS[mv.name] === "text") {
              if (!state.selections[mv.id]) state.selections[mv.id] = {};
              state.selections[mv.id][target.dataset.field] = target.value;
            }
          }
          e.stopPropagation();
        });
        
        panel.addEventListener('input', (e) => {
          const target = e.target;
          if (target && target.tagName === 'INPUT') {
            if (MOVE_OPTIONS[mv.name] === "text") {
              if (!state.selections[mv.id]) state.selections[mv.id] = {};
              state.selections[mv.id][target.dataset.field] = target.value;
            }
          }
          e.stopPropagation();
        });
      }

      const onSingle = () => {
        handlePanelToggle(btn, `move-${index}`);
      };
      
      const onDouble = () => {
        mv.used = !mv.used;
        btn.classList.toggle('used', mv.used);
        btn.setAttribute('aria-pressed', String(mv.used));
      };

      attachTapHandlers(btn, onSingle, onDouble);
      
      // Add button and panel to moves list in sequence
      el.movesList.appendChild(btn);
      el.movesList.appendChild(panel);
    });
  }

  // Gear
  const CATEGORY_ICON = {
    'weapon': 'weapon 3.png',
    'armor':  'armor 3.png',
    'item':   'item.svg'
  };

  function clearGearExpanded(){
    el.gearAnchor.innerHTML = '';
    const activeBoxes = el.gearGrid.querySelectorAll('.gear-box.active');
    activeBoxes.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.info-panel').forEach(p => p.classList.remove('show'));
  }

  function renderGear(){
    el.gearGrid.innerHTML = '';
    el.gearAnchor.innerHTML = '';
    clearGearExpanded();

    state.gear.forEach((g, index) => {
      const box = document.createElement('div');
      box.className = 'gear-box' + (g.quality <= 0 ? ' disabled' : '');
      box.setAttribute('data-gear', `gear-${index}`);
      box.style.touchAction = 'manipulation';

      // Icon
      const img = document.createElement('img');
      img.className = 'gear-icon';
      img.alt = `${sanitize(g.category)} icon`;
      img.src = CATEGORY_ICON[g.category.toLowerCase()] || CATEGORY_ICON.item;
      box.appendChild(img);

      // Quality badge
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = String(Math.max(0, g.quality|0));
      box.appendChild(badge);

      // Create info panel
      const panel = document.createElement('div');
      panel.className = 'info-panel';
      panel.id = `gear-${index}-panel`;
      panel.innerHTML = `
        <div class="info-panel-title">${sanitize(g.name)}</div>
        <div>${sanitize(g.description || '')}</div>
        ${g.quality <= 0 ? '<div style="color:#c22;font-weight:700;margin-top:8px">This item is broken/expended.</div>' : ''}
      `;

      const onSingle = () => {
        handlePanelToggle(box, `gear-${index}`);
      };

      const onDouble = () => {
        if (g.quality > 0) {
          g.quality -= 1;
          badge.textContent = String(g.quality);
          if (g.quality <= 0) {
            box.classList.add('disabled');
            showToast(`${g.name} reduced to ${g.quality}`);
          } else {
            showToast(`${g.name} reduced to ${g.quality}`);
          }
        }
      };

      attachTapHandlers(box, onSingle, onDouble);
      el.gearGrid.appendChild(box);
      el.gearAnchor.appendChild(panel);
    });
  }

  function setHeader(playerRec, heroTypeName){
    const f = playerRec.fields || {};
    const name = sanitize(f[FIELDS.PLAYERS.NAME] || 'Unnamed');
    const edge = sanitize(f[FIELDS.PLAYERS.EDGE] || '');
    const portraitUrl = window.api.getAttachmentUrl(playerRec, FIELDS.PLAYERS.PORTRAIT);

    el.name.textContent = name;
    el.playerClass.textContent = sanitize(heroTypeName) || '—';
    el.playerEdge.textContent = edge ? `• ${edge}` : '';
    if (portraitUrl) {
      el.portrait.src = portraitUrl;
    } else {
      // Fallback avatar (tiny inline svg)
      el.portrait.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Ccircle cx='40' cy='40' r='40' fill='%23E0F0FF'/%3E%3Ccircle cx='40' cy='32' r='14' fill='%239BC8FF'/%3E%3Cpath d='M18 70 C18 52, 28 48, 40 48 C52 48, 62 52, 62 70' fill='%239BC8FF'/%3E%3C/svg%3E";
    }
  }

  async function loadForPlayer(playerRec){
    state.player = playerRec;

    const heroTypeIds = linkIdsFromCell((playerRec.fields || {})[FIELDS.PLAYERS.HERO_TYPE]);
    // Fallback for legacy data that might still have a text field (pre-migration)
    const legacyHeroTypeName = (playerRec.fields && (playerRec.fields['Class'] || playerRec.fields['Hero Type Name'] || playerRec.fields['HeroType'])) || '';
    let heroTypeName = '';
    if (heroTypeIds.length) {
      const htRecs = await window.api.getRecordsByIds(TABLES.HERO_TYPES, heroTypeIds);
      heroTypeName = htRecs.map(r => r.fields[FIELDS.HERO_TYPES.NAME]).filter(Boolean).join(', ');
    } else if (legacyHeroTypeName) {
      // Show legacy value if no link present
      heroTypeName = legacyHeroTypeName;
    }
    setHeader(playerRec, heroTypeName);
    state.hearts = [true,true,true];
    renderHearts();

    const f = playerRec.fields || {};
    const heroTypes = f[FIELDS.PLAYERS.HERO_TYPE];
    const heroTypesInput = (heroTypes && heroTypes.length) ? heroTypes : (legacyHeroTypeName || heroTypeName);

    // Expertise
    console.log('[loadForPlayer] heroTypeIds:', heroTypeIds);
    let expRecs = await window.api.getExpertiseByClass(heroTypesInput);
    if ((!expRecs || expRecs.length === 0) && heroTypeIds.length) {
      try {
        // Fallback: traverse via Hero Types -> Expertise link IDs
        const htRecs2 = await window.api.getRecordsByIds(TABLES.HERO_TYPES, heroTypeIds);
        const expIds = htRecs2.flatMap(r => (r.fields && r.fields[FIELDS.HERO_TYPES.EXPERTISE]) || []);
        if (expIds.length) {
          expRecs = await window.api.getRecordsByIds(TABLES.EXPERTISE, expIds);
        }
      } catch (e) {
        console.warn('Fallback expertise fetch failed:', e);
      }
    }
    console.log('[loadForPlayer] expertise count:', expRecs ? expRecs.length : 0);
    state.expertise = (expRecs || []).map(r => ({
      id: r.id,
      name: r.fields[FIELDS.EXPERTISE.NAME],
      description: r.fields[FIELDS.EXPERTISE.DESCRIPTION],
      icon: window.api.getAttachmentUrl(r, FIELDS.EXPERTISE.SVG)
    }));
    renderExpertise();

    // Special Moves - only load moves that are specifically assigned to the player
    const moveIds = linkIdsFromCell(f[FIELDS.PLAYERS.SPECIAL_MOVES]);
    let moveRecs = [];
    if (moveIds.length > 0) {
      moveRecs = await window.api.getMovesByIds(moveIds);
    }
    // If no moves are assigned to the player, show no moves (don't fallback to class moves)
    state.moves = moveRecs.map(r => ({
      id: r.id,
      name: r.fields[FIELDS.SPECIAL_MOVES.NAME],
      description: r.fields[FIELDS.SPECIAL_MOVES.DESCRIPTION],
      used: false
    }));
    renderMoves();

    // Gear
    const itemIds = linkIdsFromCell(f[FIELDS.PLAYERS.LOADOUT]);
    const itemRecs = await window.api.getItemsByIds(itemIds);
    state.gear = itemRecs.map(r => ({
      id: r.id,
      sku: r.fields[FIELDS.ITEMS.SKU],
      name: r.fields[FIELDS.ITEMS.NAME],
      description: r.fields[FIELDS.ITEMS.DESCRIPTION],
      category: r.fields[FIELDS.ITEMS.CATEGORY] || 'Item',
      quality: Number(r.fields[FIELDS.ITEMS.QUALITY] ?? 0) || 0
    }));
    
    // Sort gear by category priority: Weapon, Armor, Item
    const categoryOrder = { 'Weapon': 0, 'Armor': 1, 'Item': 2 };
    state.gear.sort((a, b) => {
      const orderA = categoryOrder[a.category] ?? 3;
      const orderB = categoryOrder[b.category] ?? 3;
      return orderA - orderB;
    });
    
    renderGear();
  }

  async function handleLogin(){
    el.error.textContent = '';
    const raw = (el.input.value || '').trim();
    if (!raw) {
      el.error.textContent = 'Please enter a Player ID.';
      return;
    }
    const idNum = Number(raw);
    if (!Number.isFinite(idNum)) {
      el.error.textContent = 'Player ID must be a number.';
      return;
    }

    el.btn.disabled = true;
    try {
      const rec = await window.api.getPlayerById(idNum);
      if (!rec) {
        el.error.textContent = 'Player not found.';
        el.btn.disabled = false;
        return;
      }
      
      // Show loading screen
      el.overlay.style.display = 'none';
      el.loading.classList.add('show');
      
      // Load player data
      await loadForPlayer(rec);
      
      // Hide loading, show card
      el.loading.classList.remove('show');
      el.card.hidden = false;
    } catch (err){
      console.error(err);
      el.error.textContent = 'Error loading player. Please try again.';
      el.btn.disabled = false;
      el.loading.classList.remove('show');
      el.overlay.style.display = 'flex';
    }
  }

  // Panel toggle function for expertise, moves, and gear
  function handlePanelToggle(element, panelKey) {
    const panelId = `${panelKey}-panel`;
    const panel = document.getElementById(panelId);
    
    if (!panel) return;
    
    const isCurrentlyActive = element.classList.contains('active');
    
    // Close all panels and remove active states
    document.querySelectorAll('.skill-box, .gear-box, .move-button').forEach(el => {
      el.classList.remove('active');
    });
    document.querySelectorAll('.info-panel').forEach(p => {
      p.classList.remove('show');
    });
    
    // If it wasn't active, open it
    if (!isCurrentlyActive) {
      element.classList.add('active');
      panel.classList.add('show');
    }
  }

  // Close panels when clicking outside
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.skill-box, .gear-box, .info-panel, .move-button, .dropdown, select')) {
      document.querySelectorAll('.skill-box, .gear-box, .move-button').forEach(element => {
        element.classList.remove('active');
      });
      document.querySelectorAll('.info-panel').forEach(panel => {
        panel.classList.remove('show');
      });
    }
  });

  // Wire up
  document.addEventListener('DOMContentLoaded', () => {
    // Ensure loading screen is hidden on page load
    if (el.loading) {
      el.loading.classList.remove('show');
    }
    
    el.btn.addEventListener('click', handleLogin);
    el.input.addEventListener('keyup', (e) => {
      if (e.key === 'Enter') handleLogin();
    });
    // Focus input on load for convenience
    setTimeout(()=> el.input && el.input.focus && el.input.focus(), 200);
  });
})();
