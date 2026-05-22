// Lógica Principal da Aplicação POS (Estilo Portucale)

// Estado Global da Aplicação (Carrega do localStorage ou inicia com sementes)
let state = {
  categories: [],
  articles: [],
  tables: [],
  clients: [],
  settings: {},
  orders: [],
  reservations: [],
  sales: []
};

let knownOrderIds = null;
let knownReservationIds = null;

// Guardar e Carregar do LocalStorage com Sincronização entre Janelas
const STATE_VERSION = 'v1.9';

function updateOperatorHeader() {
  const opDisplay = document.getElementById('active-operator-display');
  if (opDisplay) {
    if (state && state.activeEmployee) {
      opDisplay.textContent = `👤 ${state.activeEmployee.name} (${state.activeEmployee.role})`;
    } else {
      opDisplay.textContent = '👤 Sem Operador';
    }
  }

  const cashDisplay = document.getElementById('cash-register-header-status');
  if (cashDisplay) {
    if (state && state.cashSession && state.cashSession.isOpen) {
      cashDisplay.textContent = `💰 Caixa: Aberta`;
      cashDisplay.style.color = 'var(--success)';
    } else {
      cashDisplay.textContent = `💰 Caixa: Fechada`;
      cashDisplay.style.color = 'var(--danger)';
    }
  }
}

function loadState() {
  // Limpar dados legados do POS antigo "Agora"
  localStorage.removeItem('agora_pos_state');
  localStorage.removeItem('agora_pos_sync_trigger');
  localStorage.removeItem('agora_pos_lang');
  localStorage.removeItem('agora_pos_auth');

  const localData = localStorage.getItem('portucale_pos_state');
  if (localData) {
    try {
      state = JSON.parse(localData);
      if (state.version === STATE_VERSION && 
          state.articles && 
          state.articles.length > 0 && 
          state.settings && 
          state.settings.restaurantName === 'RESTAURANTE PORTUCALE') {
        if (!state.employees) state.employees = [...DEFAULT_EMPLOYEES];
        if (!state.timeLogs) state.timeLogs = [];
        if (!state.cashSession) {
          state.cashSession = { isOpen: false, openedAt: null, openedBy: null, initialCash: 0, history: [] };
        }
        if (state.activeEmployee === undefined) state.activeEmployee = null;
        if (!state.settings.operatingHours) {
          state.settings.operatingHours = DEFAULT_SETTINGS.operatingHours;
        }

        // Sync new default articles and categories to localStorage state
        let stateUpdated = false;
        if (!state.categories) {
          state.categories = [...DEFAULT_CATEGORIES];
          stateUpdated = true;
        } else {
          DEFAULT_CATEGORIES.forEach(defaultCat => {
            const exists = state.categories.some(c => c.id === defaultCat.id);
            if (!exists) {
              state.categories.push(defaultCat);
              stateUpdated = true;
            }
          });
        }

        DEFAULT_ARTICLES.forEach(defaultArt => {
          const exists = state.articles.some(a => a.id === defaultArt.id);
          if (!exists) {
            state.articles.push(defaultArt);
            stateUpdated = true;
          }
        });

        if (!state.tables) {
          state.tables = [...DEFAULT_TABLES];
          stateUpdated = true;
        } else {
          DEFAULT_TABLES.forEach(defaultTable => {
            const exists = state.tables.some(t => t.id === defaultTable.id);
            if (!exists) {
              state.tables.push(defaultTable);
              stateUpdated = true;
            }
          });
        }

        if (stateUpdated) {
          saveState();
        }

        updateOperatorHeader();
        return;
      }
      console.log('Versão do estado desatualizada, inexistente ou nome incorreto. A atualizar dados padrão de Andorra...');
    } catch (e) {
      console.error('Erro ao ler dados do localStorage. A reiniciar com dados padrão.', e);
    }
  }

  // Se não houver dados ou versão for diferente, semeia com os padrões do mockData.js
  state = {
    version: STATE_VERSION,
    categories: DEFAULT_CATEGORIES,
    articles: DEFAULT_ARTICLES,
    tables: DEFAULT_TABLES,
    clients: DEFAULT_CLIENTS,
    settings: DEFAULT_SETTINGS,
    orders: [], // Pedidos ativos (Cozinha/Takeaway)
    reservations: INITIAL_RESERVATIONS,
    sales: INITIAL_SALES,
    employees: [...DEFAULT_EMPLOYEES],
    timeLogs: [],
    cashSession: {
      isOpen: false,
      openedAt: null,
      openedBy: null,
      initialCash: 0,
      history: []
    },
    activeEmployee: null
  };
  saveState();
  updateOperatorHeader();
}

function saveState() {
  localStorage.setItem('portucale_pos_state', JSON.stringify(state));
  // Despoleta o evento de armazenamento para outras janelas abertas
  localStorage.setItem('portucale_pos_sync_trigger', Date.now().toString());
}

// Ouvinte para Sincronização em Tempo Real entre Múltiplos Ecrãs/Separadores
window.addEventListener('storage', (event) => {
  if (event.key === 'portucale_pos_sync_trigger') {
    const localData = localStorage.getItem('portucale_pos_state');
    if (localData) {
      const newState = JSON.parse(localData);
      
      // Apenas no ecrã de POS principal (index.html) mostramos o aviso visual
      const isPOSPage = document.getElementById('pos-tables-grid') !== null;
      if (isPOSPage && knownOrderIds && knownReservationIds) {
        // Verificar novos pedidos online
        (newState.orders || []).forEach(order => {
          if (order.type === 'online-takeaway' && !knownOrderIds.has(order.id)) {
            showOnlineNoticeModal('pedido', order);
            knownOrderIds.add(order.id);
          }
        });
        
        // Verificar novas reservas online
        (newState.reservations || []).forEach(res => {
          if (res.source === 'online' && !knownReservationIds.has(res.id)) {
            showOnlineNoticeModal('reserva', res);
            knownReservationIds.add(res.id);
          }
        });
      }
      
      // Atualizar conjuntos locais para a janela atual para não repetir
      if (knownOrderIds) (newState.orders || []).forEach(o => knownOrderIds.add(o.id));
      if (knownReservationIds) (newState.reservations || []).forEach(r => knownReservationIds.add(r.id));
      
      state = newState;
      renderActiveView();
      if (typeof translatePage === 'function') translatePage();
      updateOperatorHeader();
      showToast(TRANSLATIONS[currentLang]['sync_done'] || 'Sincronização em tempo real efetuada!', 'info');
    }
  }
  if (event.key === 'portucale_pos_lang') {
    const lang = localStorage.getItem('portucale_pos_lang') || 'pt';
    if (lang !== currentLang) {
      setLanguage(lang);
    }
  }
});

// --- ESTADO TÉCNICO E SELEÇÕES DO TERMINAL POS ---
let currentSelectedTable = null; // Mesa ativa no POS
let currentCart = [];            // Itens do carrinho ativo (para Mesa ou Takeaway)
let currentPOSMode = 'restaurant'; // 'restaurant' ou 'takeaway'
let currentTakeawayDetails = null; // Detalhes do pedido takeaway ativo (Nome, Telefone, Data, Hora)
let currentEditingOrderId = null; // ID do pedido takeaway em edição
let activeCategoryFilter = 'all'; // Categoria ativa na grelha de artigos
let selectedClientForCart = 'cli-consumidor'; // Cliente associado ao carrinho

// Estado do Ecrã de Definições
let activeTicketPreviewType = 'table'; // 'table', 'takeaway', 'invoice'

// Estado do Ecrã de Base de Dados
let activeDBView = 'articles'; // 'articles' ou 'clients'

// Estado do Portal de Clientes
let clientActiveTab = 'pedidos'; // 'pedidos' ou 'reservas'
let clientSelectedCategory = 'all';
let clientCart = [];

// --- CONFIGURAÇÃO DE TRADUÇÃO E AUXILIARES ---
let currentLang = localStorage.getItem('portucale_pos_lang') || 'pt';

function translatePage() {
  if (typeof TRANSLATIONS === 'undefined') return;
  const t = TRANSLATIONS[currentLang];
  if (!t) return;
  
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const translation = t[key];
    if (translation) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        if (el.hasAttribute('placeholder')) {
          el.setAttribute('placeholder', translation);
        } else {
          el.value = translation;
        }
      } else {
        const iconSpan = el.querySelector('span');
        if (iconSpan) {
          const spanClone = iconSpan.cloneNode(true);
          el.innerHTML = '';
          el.appendChild(spanClone);
          el.appendChild(document.createTextNode(' ' + translation));
        } else {
          el.textContent = translation;
        }
      }
    }
  });
  document.documentElement.lang = currentLang;
}

function setLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('portucale_pos_lang', lang);
  translatePage();
  const langSelect = document.getElementById('lang-selector');
  if (langSelect) langSelect.value = lang;
  localStorage.setItem('portucale_pos_sync_trigger', Date.now().toString());
  localStorage.setItem('portucale_pos_lang', lang); // trigger storage event for other windows
}

function safeAddListener(id, event, callback) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, callback);
}

function safeQueryAddListener(selector, event, callback) {
  const el = document.querySelector(selector);
  if (el) el.addEventListener(event, callback);
}

let currentImportedOrderId = null;

function openImportTakeawayModal() {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');
  if (!modal || !title || !body || !btnSave) return;

  title.textContent = TRANSLATIONS[currentLang]['import_takeaway_title'] || 'Importar Takeaway Pronto';
  btnSave.style.display = 'none';
  modal.classList.add('active');

  const readyOrders = state.orders.filter(o => o.status === 'ready' && (o.type === 'takeaway' || o.type === 'online-takeaway'));

  if (readyOrders.length === 0) {
    body.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px;">
        <span style="font-size: 2.5rem;">🥡</span>
        <p style="margin-top: 10px;" data-i18n="no_ready_takeaway">${TRANSLATIONS[currentLang]['no_ready_takeaway'] || 'Sem pedidos prontos para cobrança.'}</p>
      </div>
    `;
    return;
  }

  let listHTML = `
    <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:15px;" data-i18n="select_order_to_bill">${TRANSLATIONS[currentLang]['select_order_to_bill'] || 'Selecione um pedido para faturar no POS:'}</p>
    <div style="display:flex; flex-direction:column; gap:10px; max-height:300px; overflow-y:auto;">
  `;

  readyOrders.forEach(order => {
    const itemsText = order.items.map(i => `${i.qty}x ${i.name}`).join(', ');
    const totalOrder = order.items.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const originLabel = order.type === 'online-takeaway' ? '[Online]' : '[POS]';

    listHTML += `
      <div class="payment-method-card" data-order-id="${order.id}" style="display:flex; flex-direction:column; align-items:flex-start; padding:12px; gap:6px; cursor:pointer;">
        <div style="display:flex; justify-content:space-between; width:100%; font-weight:bold;">
          <span>Pedido Nº ${order.orderNumber} ${originLabel}</span>
          <span style="color:var(--success); font-family:var(--font-title); font-weight:800;">${totalOrder.toFixed(2)} ${state.settings.currency}</span>
        </div>
        <div style="font-size:0.8rem; color:var(--text-main); font-weight:500;">Cliente: ${order.clientName}</div>
        <div style="font-size:0.75rem; color:var(--text-muted); text-align:left;">${itemsText}</div>
      </div>
    `;
  });

  listHTML += `</div>`;
  body.innerHTML = listHTML;

  body.querySelectorAll('.payment-method-card').forEach(card => {
    card.addEventListener('click', () => {
      const orderId = card.dataset.orderId;
      const order = state.orders.find(o => o.id === orderId);
      if (order) {
        currentCart = order.items.map(i => ({ ...i }));
        let client = state.clients.find(c => c.nif === order.clientNif);
        if (!client) {
          client = state.clients.find(c => c.name === order.clientName) || state.clients[0];
        }
        selectedClientForCart = client.id;
        currentPOSMode = 'takeaway';
        const modeMesa = document.getElementById('pos-mode-mesa');
        const modeTakeaway = document.getElementById('pos-mode-takeaway');
        if (modeMesa) modeMesa.classList.remove('active');
        if (modeTakeaway) modeTakeaway.classList.add('active');
        currentImportedOrderId = order.id;
        syncCartWithActiveTable();
        modal.classList.remove('active');
        btnSave.style.display = 'inline-block';
        renderPOS();
        showToast(`Pedido Nº ${order.orderNumber} importado com sucesso!`, 'success');
      }
    });
  });

  const resetBtn = () => {
    btnSave.style.display = 'inline-block';
  };
  const modalClose = modal.querySelector('.btn-close');
  const modalSec = modal.querySelector('.btn-secondary');
  if (modalClose) modalClose.addEventListener('click', resetBtn);
  if (modalSec) modalSec.addEventListener('click', resetBtn);
}

// --- INICIALIZAÇÃO DA APLICAÇÃO ---
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  knownOrderIds = new Set((state.orders || []).map(o => o.id));
  knownReservationIds = new Set((state.reservations || []).map(r => r.id));
  
  const path = window.location.pathname.toLowerCase();
  
  if (path.includes('kds.html')) {
    setupKDSListeners();
    switchView('kds-view');
  } else if (path.includes('takeaway.html')) {
    setupTakeawayListeners();
    switchView('takeaway-view');
  } else if (path.includes('publicidade.html')) {
    setupPromotionalListeners();
    switchView('promo-view');
  } else if (path.includes('cliente.html')) {
    switchView('client-portal');
    const urlParams = new URLSearchParams(window.location.search);
    const clientMode = urlParams.get('mode') || 'pedidos';
    switchClientTab(clientMode);
  } else {
    // Standard back-office (index.html)
    const urlParams = new URLSearchParams(window.location.search);
    const isClientPortal = urlParams.get('view') === 'client-portal';
    
    if (isClientPortal) {
      const headerEl = document.querySelector('.app-header');
      const containerEl = document.getElementById('app-container');
      if (headerEl) headerEl.style.display = 'none';
      if (containerEl) containerEl.style.gridTemplateRows = '1fr';
      switchView('client-portal');
      const clientMode = urlParams.get('mode') || 'pedidos';
      switchClientTab(clientMode);
    } else {
      setupNavigation();
      setupPOSListeners();
      setupKDSListeners();
      setupTakeawayListeners();
      setupConfigListeners();
      setupDBListeners();
      setupModalListeners();
      renderPOSQRShortcut();
      
      const defaultView = urlParams.get('view') || 'pos-view';
      switchView(defaultView);
    }
  }

  // Setup language selector
  const langSelect = document.getElementById('lang-selector');
  if (langSelect) {
    langSelect.value = currentLang;
    langSelect.addEventListener('change', (e) => {
      setLanguage(e.target.value);
    });
  }
  
  translatePage();

  // Iniciar relógio do sistema
  setInterval(updateSystemTime, 1000);
  updateSystemTime();

  // Iniciar ciclo de slides no Ecrã Promocional
  startPromotionalSignage();

  // Atualizador do tempo na cozinha (a cada 10 segundos)
  setInterval(() => {
    const kdsView = document.getElementById('kds-view');
    if (kdsView && kdsView.classList.contains('active')) {
      renderKitchen();
    }
  }, 10000);
});

// Atualizar Relógio da Barra Superior
function updateSystemTime() {
  const clockElements = document.querySelectorAll('.system-time');
  const now = new Date();
  const timeStr = now.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = now.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  clockElements.forEach(el => {
    el.textContent = `${dateStr} ${timeStr}`;
  });
}

// Gestão de Notificações Toast
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'warning') icon = '⚠️';
  if (type === 'danger') icon = '❌';

  toast.innerHTML = `<span>${icon}</span> <div>${message}</div>`;
  container.appendChild(toast);

  // Remover após 3.5 segundos
  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3500);
}

// Navegação entre Monitores
function setupNavigation() {
  const navButtons = document.querySelectorAll('.nav-monitors button');
  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.view;
      if (targetView) {
        // Remover classe ativa de todos os botões e adicionar neste
        navButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        switchView(targetView);
      }
    });
  });
}

function switchView(viewId) {
  const views = document.querySelectorAll('.monitor-view');
  views.forEach(v => {
    v.classList.remove('active');
  });
  
  const targetView = document.getElementById(viewId);
  if (targetView) {
    targetView.classList.add('active');
    
    // Executar renderizações específicas ao carregar a vista
    if (viewId === 'pos-view') renderPOS();
    if (viewId === 'kds-view') renderKitchen();
    if (viewId === 'takeaway-view') renderTakeaway();
    if (viewId === 'promo-view') renderPromotionalView();
    if (viewId === 'client-portal') renderClientPortal();
    if (viewId === 'db-view') renderDB();
    if (viewId === 'config-view') renderConfig();
    if (viewId === 'reports-view') renderReports();
  }
}

function renderActiveView() {
  const activeView = document.querySelector('.monitor-view.active');
  if (activeView) {
    const viewId = activeView.id;
    if (viewId === 'pos-view') renderPOS();
    if (viewId === 'kds-view') renderKitchen();
    if (viewId === 'takeaway-view') renderTakeaway();
    if (viewId === 'promo-view') renderPromotionalView();
    if (viewId === 'client-portal') renderClientPortal();
    if (viewId === 'db-view') renderDB();
    if (viewId === 'config-view') renderConfig();
    if (viewId === 'reports-view') renderReports();
  }
}

// ----------------------------------------------------
// MÓDULO: TERMINAL POS (LÓGICA E RENDER)
// ----------------------------------------------------
function setupPOSListeners() {
  safeAddListener('pos-mode-mesa', 'click', () => setPOSMode('restaurant'));
  safeAddListener('pos-mode-takeaway', 'click', () => setPOSMode('takeaway'));
  safeQueryAddListener('.cart-action-btn.send-kitchen', 'click', () => {
    checkTakeawayDetails(sendActiveOrderToKitchen);
  });
  safeQueryAddListener('.cart-action-btn.request-bill', 'click', requestTableBill);
  safeQueryAddListener('.btn-pay-now', 'click', () => {
    checkTakeawayDetails(openCheckoutModal);
  });
  safeAddListener('cart-client-select', 'click', openClientSelectModal);
  safeAddListener('pos-btn-import-takeaway', 'click', openImportTakeawayModal);
}

function setPOSMode(mode) {
  currentPOSMode = mode;
  document.getElementById('pos-mode-mesa').classList.toggle('active', mode === 'restaurant');
  document.getElementById('pos-mode-takeaway').classList.toggle('active', mode === 'takeaway');
  
  if (mode === 'takeaway') {
    currentSelectedTable = null;
    document.querySelectorAll('.table-card').forEach(c => c.classList.remove('active-table'));
    
    // Carrega carrinho de takeaway se houver em rascunho
    const takeawayDraft = localStorage.getItem('draft_takeaway_cart');
    currentCart = takeawayDraft ? JSON.parse(takeawayDraft) : [];
    selectedClientForCart = 'cli-consumidor';
  } else {
    // Modo restaurante, carrega mesa anterior se houver
    currentCart = [];
  }
  
  renderPOS();
}

function renderPOS() {
  const categoriesContainer = document.getElementById('pos-categories-tabs');
  if (!categoriesContainer) return;
  // 1. Renderizar Grelha de Categorias
  categoriesContainer.innerHTML = '';
  
  // Opção "Todos"
  const allBtn = document.createElement('button');
  allBtn.className = `category-tab-btn ${activeCategoryFilter === 'all' ? 'active' : ''}`;
  allBtn.innerHTML = `🍽️ Todos`;
  allBtn.addEventListener('click', () => {
    activeCategoryFilter = 'all';
    renderPOSArticles();
  });
  categoriesContainer.appendChild(allBtn);

  state.categories.forEach(cat => {
    const btn = document.createElement('button');
    btn.className = `category-tab-btn ${activeCategoryFilter === cat.id ? 'active' : ''}`;
    btn.innerHTML = `${cat.icon} ${cat.name}`;
    btn.addEventListener('click', () => {
      activeCategoryFilter = cat.id;
      renderPOSArticles();
    });
    categoriesContainer.appendChild(btn);
  });

  // 2. Renderizar Artigos
  renderPOSArticles();

  // 3. Renderizar Lista de Mesas
  const tablesContainer = document.getElementById('pos-tables-grid');
  tablesContainer.innerHTML = '';
  
  const activeTablesCount = state.tables.filter(t => t.status !== 'free').length;
  document.getElementById('pos-tables-count').textContent = `${activeTablesCount}/${state.tables.length}`;

  state.tables.forEach(table => {
    const card = document.createElement('div');
    card.className = `table-card ${table.status}`;
    if (currentSelectedTable && currentSelectedTable.id === table.id) {
      card.classList.add('active-table');
    }

    let statusText = 'Livre';
    if (table.status === 'occupied') statusText = 'Ocupada';
    if (table.status === 'ready-serving') statusText = 'Pronto p/ Servir';
    if (table.status === 'bill-requested') statusText = 'Pediu Conta';

    card.innerHTML = `
      <div class="table-name">${table.name}</div>
      <div class="table-info">${table.seats} Pax • ${statusText}</div>
    `;

    card.addEventListener('click', () => {
      if (currentPOSMode !== 'restaurant') {
        // Mudar para modo restaurante se clicar numa mesa
        setPOSMode('restaurant');
      }
      selectPOSTable(table);
    });

    tablesContainer.appendChild(card);
  });

  // 4. Renderizar Carrinho
  renderPOSCart();
}

function renderPOSArticles() {
  const articlesContainer = document.getElementById('pos-articles-grid');
  articlesContainer.innerHTML = '';

  const filteredArticles = activeCategoryFilter === 'all' 
    ? state.articles 
    : state.articles.filter(art => art.category === activeCategoryFilter);

  filteredArticles.forEach(art => {
    const card = document.createElement('div');
    card.className = 'article-card';
    
    let specialBadge = art.isDailySpecial ? `<span class="daily-special-badge">Dia</span>` : '';
    
    const sellB = art.sellBottle !== false;
    const sellG = !!art.sellGlass;
    let priceText = '';
    if (sellB && sellG) {
      priceText = `${art.priceGlass.toFixed(2)} / ${art.price.toFixed(2)} ${state.settings.currency || '€'}`;
    } else if (sellG) {
      priceText = `${art.priceGlass.toFixed(2)} ${state.settings.currency || '€'} (Copo)`;
    } else {
      priceText = `${art.price.toFixed(2)} ${state.settings.currency || '€'}`;
    }

    card.innerHTML = `
      <div class="article-img-container">
        <img src="${art.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=300'}" alt="${art.name}">
        ${specialBadge}
      </div>
      <div class="article-details">
        <div class="article-name">${art.name}</div>
        <div class="article-price">${priceText}</div>
      </div>
    `;

    card.addEventListener('click', () => {
      addArticleToCart(art);
    });

    articlesContainer.appendChild(card);
  });
}

function selectPOSTable(table) {
  currentSelectedTable = table;
  
  // Guardar carrinho do takeaway em rascunho se estivéssemos em takeaway
  if (currentPOSMode === 'takeaway' && currentCart.length > 0) {
    localStorage.setItem('draft_takeaway_cart', JSON.stringify(currentCart));
  }

  // Carregar dados da mesa
  if (table.currentOrder) {
    currentCart = table.currentOrder.items || [];
    selectedClientForCart = table.currentOrder.clientId || 'cli-consumidor';
  } else {
    currentCart = [];
    selectedClientForCart = 'cli-consumidor';
  }

  // Atualizar visual
  document.querySelectorAll('.table-card').forEach(c => c.classList.remove('active-table'));
  renderPOS();
}

function openPollastrePreparationModal(article, onSelect) {
  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
  const titleText = dict['pollastre_format_title'] || 'Como prefere o pollastre?';
  const sencerText = dict['format_inteiro'] || 'Inteiro';
  const tallatText = dict['format_cortado'] || 'Cortado';
  const closeText = dict['close'] || 'Fechar';

  const overlay = document.createElement('div');
  overlay.className = 'format-select-overlay';
  overlay.id = 'pollastre-prep-modal-container';

  overlay.innerHTML = `
    <div class="format-select-modal">
      <div class="format-select-title">${titleText}</div>
      <div class="format-select-desc">${article.name}</div>
      <div class="format-options-list">
        <button class="format-option-btn" data-prep="Inteiro">
          <span>🍗 ${sencerText}</span>
        </button>
        <button class="format-option-btn" data-prep="Cortado">
          <span>✂️ ${tallatText}</span>
        </button>
      </div>
      <button class="format-close-btn">${closeText}</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const btns = overlay.querySelectorAll('.format-option-btn');
  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      const prep = btn.getAttribute('data-prep');
      onSelect(prep);
      document.body.removeChild(overlay);
    });
  });

  overlay.querySelector('.format-close-btn').addEventListener('click', () => {
    document.body.removeChild(overlay);
  });
}

function openFormatSelectorModal(article, onSelect) {
  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
  const titleText = dict['select_format'] || 'Selecionar Formato';
  const closeText = dict['close'] || 'Fechar';
  const glassText = dict['format_glass'] || 'Copo';
  const bottleText = dict['format_bottle'] || 'Garrafa';

  const overlay = document.createElement('div');
  overlay.className = 'format-select-overlay';
  overlay.id = 'format-select-modal-container';

  overlay.innerHTML = `
    <div class="format-select-modal">
      <div class="format-select-title">${titleText}</div>
      <div class="format-select-desc">${article.name}</div>
      <div class="format-options-list">
        <button class="format-option-btn" data-format="glass">
          <span>🍷 ${glassText}</span>
          <span>${article.priceGlass.toFixed(2)} ${state.settings.currency}</span>
        </button>
        <button class="format-option-btn" data-format="bottle">
          <span>🍾 ${bottleText}</span>
          <span>${article.price.toFixed(2)} ${state.settings.currency}</span>
        </button>
      </div>
      <button class="format-close-btn">${closeText}</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const btns = overlay.querySelectorAll('.format-option-btn');
  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      const format = btn.getAttribute('data-format');
      onSelect(format);
      document.body.removeChild(overlay);
    });
  });

  overlay.querySelector('.format-close-btn').addEventListener('click', () => {
    document.body.removeChild(overlay);
  });
}

function addArticleToCart(article) {
  // Verificar se há uma mesa selecionada no modo restaurante
  if (currentPOSMode === 'restaurant' && !currentSelectedTable) {
    showToast('Selecione primeiro uma mesa!', 'warning');
    return;
  }

  // Intercetar pollastre no restaurante e takeaway
  if (article.id === 'art-pollastre-a-la-brasa') {
    openPollastrePreparationModal(article, (prep) => {
      addArticleToCartWithFormat(article, 'bottle', prep);
    });
    return;
  }

  const sellB = article.sellBottle !== false;
  const sellG = !!article.sellGlass;

  if (sellB && sellG) {
    openFormatSelectorModal(article, (format) => {
      addArticleToCartWithFormat(article, format);
    });
  } else if (sellG) {
    addArticleToCartWithFormat(article, 'glass');
  } else {
    addArticleToCartWithFormat(article, 'bottle');
  }
}

function addArticleToCartWithFormat(article, format, preparation = null) {
  const compositeId = article.id + '-' + format + (preparation ? '-' + preparation.toLowerCase() : '');
  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
  
  let formatSuffix = '';
  if (article.id === 'art-pollastre-a-la-brasa' && preparation) {
    const prepLabel = preparation === 'Inteiro' ? (dict['format_inteiro'] || 'Inteiro') : (dict['format_cortado'] || 'Cortado');
    formatSuffix = ` (${prepLabel})`;
  } else {
    formatSuffix = format === 'glass' ? ` (${dict['format_glass'] || 'Copo'})` : ` (${dict['format_bottle'] || 'Garrafa'})`;
  }
  
  const itemName = article.name + formatSuffix;
  const itemPrice = format === 'glass' ? article.priceGlass : article.price;

  const existingItem = currentCart.find(item => item.id === compositeId);
  if (existingItem) {
    existingItem.qty++;
  } else {
    currentCart.push({
      id: compositeId,
      name: itemName,
      price: itemPrice,
      vatRate: article.vatRate,
      qty: 1,
      notes: '',
      preparation: preparation,
      producao: article.producao || 'Cozinha'
    });
  }

  // Persistir no estado temporário da mesa
  syncCartWithActiveTable();
  renderPOSCart();
}

function syncCartWithActiveTable() {
  if (currentPOSMode === 'restaurant' && currentSelectedTable) {
    const tableIndex = state.tables.findIndex(t => t.id === currentSelectedTable.id);
    if (tableIndex !== -1) {
      if (currentCart.length > 0) {
        state.tables[tableIndex].status = state.tables[tableIndex].status === 'free' ? 'occupied' : state.tables[tableIndex].status;
        state.tables[tableIndex].currentOrder = {
          clientId: selectedClientForCart,
          items: currentCart
        };
      } else {
        // Se esvaziar carrinho
        state.tables[tableIndex].status = 'free';
        state.tables[tableIndex].currentOrder = null;
      }
      saveState();
    }
  } else if (currentPOSMode === 'takeaway') {
    localStorage.setItem('draft_takeaway_cart', JSON.stringify(currentCart));
  }
}

function renderPOSCart() {
  const container = document.getElementById('pos-cart-items');
  container.innerHTML = '';

  const clientInfo = state.clients.find(c => c.id === selectedClientForCart) || state.clients[0];
  document.getElementById('cart-client-name').textContent = clientInfo.name;

  const typeBadge = document.getElementById('pos-cart-type');
  if (currentPOSMode === 'restaurant') {
    typeBadge.textContent = currentSelectedTable ? `Mesa: ${currentSelectedTable.name}` : 'Mesa: Nenhuma';
    typeBadge.className = 'order-type-badge restaurant';
  } else {
    if (currentEditingOrderId) {
      const editingOrder = state.orders.find(o => o.id === currentEditingOrderId);
      const orderNum = editingOrder ? editingOrder.orderNumber : '';
      typeBadge.innerHTML = `Takeaway (Editar #${orderNum}) <span id="btn-cancel-edit-tk" style="background:#ef4444; color:#fff; padding:1px 5px; border-radius:3px; margin-left:6px; cursor:pointer; font-size:0.7rem; font-weight:bold; vertical-align:middle;">X</span>`;
      typeBadge.className = 'order-type-badge takeaway editing';
      
      setTimeout(() => {
        const btnCancel = document.getElementById('btn-cancel-edit-tk');
        if (btnCancel) {
          btnCancel.addEventListener('click', (e) => {
            e.stopPropagation();
            const confirmMsg = {
              pt: 'Deseja cancelar a edição deste pedido takeaway? O carrinho será limpo.',
              es: '¿Desea cancelar la edición de este pedido de takeaway? Se limpiará el carrito.',
              ca: 'Voleu cancel·lar l\'edició d\'aquesta comanda de takeaway? Es netejarà el carretó.'
            };
            if (confirm(confirmMsg[currentLang] || confirmMsg.pt)) {
              currentEditingOrderId = null;
              currentCart = [];
              currentTakeawayDetails = null;
              localStorage.removeItem('draft_takeaway_cart');
              renderPOS();
            }
          });
        }
      }, 0);
    } else {
      typeBadge.textContent = 'Takeaway';
      typeBadge.className = 'order-type-badge takeaway';
    }
  }

  if (currentCart.length === 0) {
    container.innerHTML = `
      <div class="cart-empty-state">
        <div class="icon">🛒</div>
        <div>Carrinho vazio</div>
        <div style="font-size: 0.75rem; margin-top: 4px;">Selecione artigos para adicionar</div>
      </div>
    `;
    updateCartTotals(0);
    return;
  }

  let subtotal = 0;
  currentCart.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'cart-item-row';
    
    const totalItemPrice = item.price * item.qty;
    subtotal += totalItemPrice;

    row.innerHTML = `
      <div class="cart-item-info">
        <div class="item-name">${item.name}</div>
        <div class="item-meta">${item.price.toFixed(2)} ${state.settings.currency}</div>
      </div>
      <div class="cart-item-controls">
        <div class="cart-item-qty-selector">
          <button class="btn-qty-minus">-</button>
          <span class="qty-val">${item.qty}</span>
          <button class="btn-qty-plus">+</button>
        </div>
        <div class="cart-item-price">${totalItemPrice.toFixed(2)} ${state.settings.currency}</div>
      </div>
    `;

    // Eventos de alterar quantidade
    row.querySelector('.btn-qty-minus').addEventListener('click', () => {
      item.qty--;
      if (item.qty <= 0) {
        currentCart.splice(index, 1);
      }
      syncCartWithActiveTable();
      renderPOSCart();
    });

    row.querySelector('.btn-qty-plus').addEventListener('click', () => {
      item.qty++;
      syncCartWithActiveTable();
      renderPOSCart();
    });

    container.appendChild(row);
  });

  updateCartTotals(subtotal);
}

function updateCartTotals(subtotal) {
  const vatAmount = subtotal * 4.5 / 104.5; // IGI Andorra 4.5%
  const total = subtotal;

  document.getElementById('cart-subtotal').textContent = `${subtotal.toFixed(2)} ${state.settings.currency}`;
  document.getElementById('cart-vat').textContent = `${vatAmount.toFixed(2)} ${state.settings.currency}`;
  document.getElementById('cart-total').textContent = `${total.toFixed(2)} ${state.settings.currency}`;
}

function editTakeawayOrder(order) {
  currentEditingOrderId = order.id;
  currentPOSMode = 'takeaway';
  currentSelectedTable = null;

  selectedClientForCart = order.clientId || 'cli-consumidor';

  if (order.takeawayDetails) {
    currentTakeawayDetails = { ...order.takeawayDetails };
  } else {
    currentTakeawayDetails = {
      name: order.clientName || '',
      phone: order.clientPhone || '',
      date: order.pickupDate || '',
      time: order.pickupTime || ''
    };
  }

  currentCart = order.items.map(item => ({ ...item }));

  switchView('pos-view');

  const modeMesa = document.getElementById('pos-mode-mesa');
  const modeTakeaway = document.getElementById('pos-mode-takeaway');
  if (modeMesa) modeMesa.classList.remove('active');
  if (modeTakeaway) modeTakeaway.classList.add('active');

  renderPOS();

  const msg = {
    pt: `A editar pedido takeaway nº ${order.orderNumber}`,
    es: `Editando pedido de takeaway nº ${order.orderNumber}`,
    ca: `Editant comanda de takeaway nº ${order.orderNumber}`
  };
  showToast(msg[currentLang] || msg.pt, 'info');
}

// Ajudante para recolha de dados de Takeaway
function checkTakeawayDetails(callback) {
  if (currentPOSMode !== 'takeaway' || currentImportedOrderId !== null) {
    callback();
    return;
  }

  if (currentTakeawayDetails) {
    callback();
    return;
  }

  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');
  if (!modal || !title || !body || !btnSave) return;

  title.textContent = 'Detalhes do Pedido Takeaway';
  btnSave.textContent = 'Confirmar Detalhes';
  btnSave.style.display = 'inline-block';
  modal.classList.add('active');

  const todayStr = new Date().toISOString().split('T')[0];
  const now = new Date();
  now.setMinutes(now.getMinutes() + 30);
  const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

  body.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px;">
      <div class="form-group">
        <label style="font-weight:bold;">Nome do Cliente *</label>
        <input type="text" id="tk-client-name" required placeholder="Ex: Maria Silva" style="width:100%; padding:8px; box-sizing:border-box;">
      </div>
      <div class="form-group">
        <label style="font-weight:bold;">Nº de Telemóvel *</label>
        <input type="tel" id="tk-client-phone" required placeholder="Ex: 912345678" style="width:100%; padding:8px; box-sizing:border-box;">
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="form-group">
          <label style="font-weight:bold;">Data de Recolha *</label>
          <input type="date" id="tk-pickup-date" required min="${todayStr}" value="${todayStr}" style="width:100%; padding:8px; box-sizing:border-box;">
        </div>
        <div class="form-group">
          <label style="font-weight:bold;">Hora de Recolha *</label>
          <input type="time" id="tk-pickup-time" required value="${timeStr}" style="width:100%; padding:8px; box-sizing:border-box;">
        </div>
      </div>
    </div>
  `;

  btnSave.onclick = () => {
    const nameInput = document.getElementById('tk-client-name');
    const phoneInput = document.getElementById('tk-client-phone');
    const dateInput = document.getElementById('tk-pickup-date');
    const timeInput = document.getElementById('tk-pickup-time');

    if (!nameInput || !phoneInput || !dateInput || !timeInput) return;

    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const date = dateInput.value;
    const time = timeInput.value;

    if (!name || !phone || !date || !time) {
      showToast('Por favor, preencha todos os campos obrigatórios (*)!', 'warning');
      return;
    }

    currentTakeawayDetails = { name, phone, date, time };
    modal.classList.remove('active');
    callback();
  };
}

// Visualizador de Senha Térmica de Takeaway após envio para cozinha
function showSimulatedPrintReceipt(order) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  if (!modal || !title || !body || !btnSave) return;

  btnSave.style.display = 'none';
  title.textContent = 'Impressão de Senha (Takeaway)';
  modal.classList.add('active');

  const ticket = document.createElement('div');
  ticket.className = 'thermal-ticket';

  const orderTime = new Date(order.date).toLocaleDateString('pt-PT') + ' ' + new Date(order.date).toLocaleTimeString('pt-PT', {hour:'2-digit', minute:'2-digit'});
  
  let clientNameText = order.clientName;
  let clientPhoneText = order.clientPhone || 'N/A';
  let pickupText = 'Imediato';

  if (order.takeawayDetails) {
    clientNameText = order.takeawayDetails.name || order.clientName;
    clientPhoneText = order.takeawayDetails.phone || 'N/A';
    pickupText = `${order.takeawayDetails.date} às ${order.takeawayDetails.time}`;
  } else if (order.pickupDate && order.pickupTime) {
    pickupText = `${order.pickupDate} às ${order.pickupTime}`;
  }
  clientNameText = (clientNameText || '').trim() || 'Consumidor Final';

  let itemsHTML = '';
  (order.items || []).forEach(item => {
    let prepSuffix = '';
    if (item.preparation) {
      prepSuffix = `<div style="font-size:0.75rem; color:var(--text-muted); margin-left: 10px;">* Prep: ${item.preparation}</div>`;
    }
    itemsHTML += `
      <div class="ticket-item-row" style="margin-bottom: 6px;">
        <div>
          <div class="ticket-item-name" style="font-weight: bold;">${item.qty}x ${item.name}</div>
          ${prepSuffix}
        </div>
      </div>
    `;
  });

  const logoHTML = `
    <div class="ticket-logo" style="text-align: center; margin-bottom: 8px;">
      <svg width="40" height="40" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" style="display: inline-block;">
        <path d="M50 5 C25 5 15 20 15 45 C15 75 50 95 50 95 C50 95 85 75 85 45 C85 20 75 5 50 5Z" fill="#0077B6"></path>
        <circle cx="50" cy="30" r="5" fill="white"></circle>
        <circle cx="35" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="45" r="5" fill="white"></circle>
        <circle cx="65" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="60" r="5" fill="white"></circle>
      </svg>
    </div>
  `;

  ticket.innerHTML = `
    ${logoHTML}
    <div class="ticket-header" style="font-size: 1.2rem; font-weight: 800; text-align: center; text-transform: uppercase;">Portucale Takeaway</div>
    <div class="ticket-divider" style="border-top: 1px dashed var(--text-muted); margin: 10px 0;"></div>
    
    <div style="text-align: center; margin: 10px 0;">
      <span style="font-size: 1.5rem; font-weight: 900; font-family: var(--font-title);">SENHA Nº ${order.orderNumber}</span>
    </div>
    
    <div style="border: 2px solid #000; padding: 8px; margin: 10px 0; text-align: center; font-size: 1.3rem; font-weight: bold; text-transform: uppercase;">
      ${clientNameText}
    </div>
    
    <div style="background: #000; color: #fff; padding: 6px; margin: 10px 0; text-align: center; font-size: 1rem; font-weight: bold;">
      📅 RECOLHA: ${pickupText.toUpperCase()}
    </div>
    
    <div class="ticket-divider" style="border-top: 1px dashed var(--text-muted); margin: 10px 0;"></div>
    
    <div class="ticket-details-grid" style="font-size: 0.8rem; display: flex; flex-direction: column; gap: 4px;">
      <div style="display: flex; justify-content: space-between;"><span>CLIENTE:</span><strong>${clientNameText}</strong></div>
      <div style="display: flex; justify-content: space-between;"><span>TELEFONE:</span><strong>${clientPhoneText}</strong></div>
      <div style="display: flex; justify-content: space-between;"><span>PREV. RECOLHA:</span><strong style="color:var(--primary);">${pickupText}</strong></div>
      <div style="display: flex; justify-content: space-between;"><span>DATA PEDIDO:</span><span>${orderTime}</span></div>
    </div>
    
    <div class="ticket-divider" style="border-top: 1px dashed var(--text-muted); margin: 10px 0;"></div>
    
    <div class="ticket-items" style="display: flex; flex-direction: column; gap: 6px; padding: 5px 0;">
      ${itemsHTML}
    </div>
    
    <div class="ticket-divider" style="border-top: 1px dashed var(--text-muted); margin: 10px 0;"></div>
    
    <div class="ticket-footer" style="text-align: center; font-size: 0.8rem; color: var(--text-muted); margin-top: 10px;">
      ${state.settings.ticketTakeawayConfig.footer || 'Obrigado pela sua preferência!'}
    </div>
  `;

  body.innerHTML = '';
  body.appendChild(ticket);

  // Adicionar botão de impressão dinamicamente
  const footer = modal.querySelector('.modal-footer');
  let btnPrint = footer.querySelector('.btn-modal-print');
  if (!btnPrint) {
    btnPrint = document.createElement('button');
    btnPrint.className = 'btn-modal btn-primary btn-modal-print';
    btnPrint.style.backgroundColor = 'var(--primary)';
    btnPrint.style.marginRight = 'auto';
    btnPrint.innerHTML = '🖨️ Imprimir';
    btnPrint.addEventListener('click', () => {
      window.print();
    });
    footer.appendChild(btnPrint);
  }
  btnPrint.style.display = 'inline-block';
}

// Cozinha: Enviar pedido para preparação
function sendActiveOrderToKitchen() {
  if (currentCart.length === 0) {
    showToast('Não é possível enviar um carrinho vazio!', 'warning');
    return;
  }

  if (currentEditingOrderId) {
    const existingOrderIndex = state.orders.findIndex(o => o.id === currentEditingOrderId);
    if (existingOrderIndex !== -1) {
      const existingOrder = state.orders[existingOrderIndex];
      existingOrder.items = currentCart.map(i => ({ ...i, completed: false }));
      existingOrder.clientId = selectedClientForCart;
      existingOrder.clientName = (state.clients.find(c => c.id === selectedClientForCart) || {}).name || 'Consumidor Final';
      existingOrder.clientNif = (state.clients.find(c => c.id === selectedClientForCart) || {}).nif || '999999990';
      if (currentPOSMode === 'takeaway' && currentTakeawayDetails) {
        existingOrder.takeawayDetails = { ...currentTakeawayDetails };
      }
      existingOrder.status = 'pending';
      
      currentCart = [];
      currentTakeawayDetails = null;
      currentEditingOrderId = null;
      localStorage.removeItem('draft_takeaway_cart');
      
      saveState();
      showToast(`Pedido atualizado! nº ${existingOrder.orderNumber}`, 'success');
      
      renderPOS();
      showSimulatedPrintReceipt(existingOrder);
      return;
    }
  }

  const orderId = 'ord-' + Date.now();
  const newOrder = {
    id: orderId,
    orderNumber: state.orders.length + 101,
    date: new Date().toISOString(),
    type: currentPOSMode,
    tableName: currentPOSMode === 'restaurant' ? currentSelectedTable.name : 'Takeaway Staff',
    tableId: currentPOSMode === 'restaurant' ? currentSelectedTable.id : null,
    status: 'pending',
    items: currentCart.map(i => ({ ...i, completed: false })),
    clientId: selectedClientForCart,
    clientName: (state.clients.find(c => c.id === selectedClientForCart) || {}).name || 'Consumidor Final',
    clientNif: (state.clients.find(c => c.id === selectedClientForCart) || {}).nif || '999999990'
  };

  if (currentPOSMode === 'takeaway' && currentTakeawayDetails) {
    newOrder.takeawayDetails = { ...currentTakeawayDetails };
  }

  state.orders.push(newOrder);

  // Mudar estado da mesa no restaurante
  if (currentPOSMode === 'restaurant' && currentSelectedTable) {
    const tableIndex = state.tables.findIndex(t => t.id === currentSelectedTable.id);
    if (tableIndex !== -1) {
      state.tables[tableIndex].status = 'occupied';
      state.tables[tableIndex].currentOrder.orderId = orderId;
    }
  } else if (currentPOSMode === 'takeaway') {
    currentCart = [];
    currentTakeawayDetails = null;
    localStorage.removeItem('draft_takeaway_cart');
  }

  saveState();
  showToast(`Pedido enviado para a cozinha! nº ${newOrder.orderNumber}`, 'success');
  
  if (currentPOSMode === 'restaurant') {
    selectPOSTable(currentSelectedTable);
  } else {
    renderPOS();
    showSimulatedPrintReceipt(newOrder);
  }
}

// Mesa: Pedir Conta (Mudar estado)
function requestTableBill() {
  if (currentPOSMode !== 'restaurant' || !currentSelectedTable) {
    showToast('Esta ação requer uma mesa selecionada no modo Restaurante.', 'warning');
    return;
  }

  if (currentSelectedTable.status === 'free') {
    showToast('Esta mesa está livre.', 'warning');
    return;
  }

  const tableIndex = state.tables.findIndex(t => t.id === currentSelectedTable.id);
  if (tableIndex !== -1) {
    state.tables[tableIndex].status = 'bill-requested';
    saveState();
    selectPOSTable(state.tables[tableIndex]);
    showToast(`Conta solicitada para a ${currentSelectedTable.name}`, 'info');
  }
}

// ----------------------------------------------------
// MÓDULO: MONITOR DE COZINHA (KDS)
// ----------------------------------------------------
// --- Setores de Produção e Lógica de Conclusão ---
function isKitchenItem(item) {
  if (item.visibleInKDS === false) return false;
  const prod = item.producao || 'Cozinha';
  return prod === 'Cozinha' || prod === 'Cozinha Sala';
}

function isTakeawayItem(item) {
  if (item.visibleInTakeaway === false) return false;
  const prod = item.producao || 'Cozinha';
  return prod === 'Grelha / Takeaway' || prod === 'Balcão';
}

function allKitchenItemsCompleted(order) {
  const kitchenItems = order.items.filter(isKitchenItem);
  return kitchenItems.length === 0 || kitchenItems.every(i => i.completed);
}

function allTakeawayItemsCompleted(order) {
  const takeawayItems = order.items.filter(isTakeawayItem);
  return takeawayItems.length === 0 || takeawayItems.every(i => i.completed);
}

function updateOrderStatusAfterToggle(order) {
  const anyCompleted = order.items.some(i => i.completed);
  const allCompleted = order.items.every(i => i.completed);
  if (allCompleted) {
    order.status = 'ready';
    if (order.tableId) {
      const tIdx = state.tables.findIndex(t => t.id === order.tableId);
      if (tIdx !== -1) state.tables[tIdx].status = 'ready-serving';
    }
    showToast(`Pedido Nº ${order.orderNumber} pronto!`, 'success');
  } else if (anyCompleted) {
    order.status = 'preparing';
  } else {
    order.status = 'pending';
  }
}

function setupKDSListeners() {
  // Sem botões de controlo global adicionais, KDS é reativo
}

function renderKitchen() {
  const grid = document.getElementById('kds-orders-grid');
  if (!grid) return;
  grid.innerHTML = '';

  // Filtra pedidos ativos que tenham pelo menos um artigo de cozinha e que não estejam todos concluídos para a cozinha
  const activeOrders = state.orders.filter(o => {
    if (o.status === 'ready' || o.status === 'completed' || o.status === 'delivered') return false;
    return o.items.some(isKitchenItem) && !allKitchenItemsCompleted(o);
  });

  const elPending = document.getElementById('kds-count-pending');
  if (elPending) elPending.textContent = activeOrders.filter(o => o.status === 'pending').length;
  const elPrep = document.getElementById('kds-count-prep');
  if (elPrep) elPrep.textContent = activeOrders.filter(o => o.status === 'preparing').length;

  if (activeOrders.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 40px;">
        <span style="font-size: 3rem;">🍳</span>
        <h3 style="margin-top: 10px;">Sem pedidos ativos na cozinha</h3>
        <p style="font-size: 0.8rem;">Os novos pedidos do POS e Online aparecerão aqui.</p>
      </div>
    `;
    return;
  }

  activeOrders.forEach(order => {
    const card = document.createElement('div');
    
    // Calcular tempo decorrido
    const orderDate = new Date(order.date);
    const now = new Date();
    const elapsedMinutes = Math.floor((now - orderDate) / 60000);
    
    let timeClass = 'time-green';
    if (elapsedMinutes >= 10 && elapsedMinutes < 20) timeClass = 'time-yellow';
    if (elapsedMinutes >= 20) timeClass = 'time-red';

    card.className = `kds-card ${timeClass}`;
    
    let itemsHTML = '';
    order.items.forEach((item, index) => {
      if (item.visibleInKDS === false) return; // Ocultar do KDS se explicitamente desativado
      
      const isKitchen = isKitchenItem(item);
      const styleAttr = isKitchen ? '' : 'style="opacity: 0.5; pointer-events: none;"';
      
      itemsHTML += `
        <div class="kds-item-row ${item.completed ? 'item-completed' : ''}" data-item-idx="${index}" ${styleAttr}>
          <span class="kds-item-qty">${item.qty}x</span>
          <div class="kds-item-details">
            <div class="kds-item-name">${item.name}</div>
            ${item.notes ? `<div class="kds-item-notes">${item.notes}</div>` : ''}
          </div>
          <div class="kds-item-done-checkbox">
            ${item.completed ? '✅' : '⬜'}
          </div>
        </div>
      `;
    });

    const isTakeaway = order.type === 'takeaway' || order.type === 'online-takeaway';

    card.innerHTML = `
      <div class="kds-card-header">
        <span>${order.tableName}</span>
        <span class="kds-timer">${elapsedMinutes} min</span>
      </div>
      <div class="kds-card-meta">
        <span>Nº ${order.orderNumber}</span>
        <span>${isTakeaway ? 'TAKEAWAY 🥡' : 'MESA 🍽️'}</span>
      </div>
      <div class="kds-card-items">
        ${itemsHTML}
      </div>
      <div class="kds-card-footer">
        <button class="kds-btn-complete">
          <span>🔔</span> Marcar Tudo Pronto
        </button>
      </div>
    `;

    // Eventos nos itens individuais para riscar (apenas nos itens do próprio setor)
    card.querySelectorAll('.kds-item-row').forEach(row => {
      row.addEventListener('click', (e) => {
        const idx = parseInt(row.dataset.itemIdx);
        if (!isKitchenItem(order.items[idx])) return; // salvaguarda
        
        order.items[idx].completed = !order.items[idx].completed;
        
        updateOrderStatusAfterToggle(order);
        
        saveState();
        renderKitchen();
      });
    });

    // Botão de conclusão total do setor de cozinha do pedido
    card.querySelector('.kds-btn-complete').addEventListener('click', () => {
      order.items.forEach(i => {
        if (isKitchenItem(i)) i.completed = true;
      });
      updateOrderStatusAfterToggle(order);
      
      saveState();
      renderKitchen();
      showToast(`Artigos de cozinha do Pedido Nº ${order.orderNumber} prontos!`, 'success');
    });

    grid.appendChild(card);
  });
}

// ----------------------------------------------------
// MÓDULO: MONITOR DE TAKEAWAY (STAFF)
// ----------------------------------------------------
function setupTakeawayListeners() {
  // Atualizado dinamicamente
}

function getOrderPickupDateTime(order) {
  let dateStr = '';
  let timeStr = '';
  
  if (order.takeawayDetails) {
    dateStr = order.takeawayDetails.date || '';
    timeStr = order.takeawayDetails.time || '';
  } else if (order.pickupDate && order.pickupTime) {
    dateStr = order.pickupDate;
    timeStr = order.pickupTime;
  }
  
  // Fallback to order date if dateStr or timeStr is missing
  if (!dateStr || !timeStr) {
    const d = new Date(order.date || Date.now());
    if (!dateStr) {
      dateStr = d.toISOString().split('T')[0];
    }
    if (!timeStr) {
      timeStr = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }
  
  // Clean up date string if format is DD/MM/YYYY
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      if (parts[2].length === 4) {
        dateStr = `${parts[2]}-${parts[1]}-${parts[0]}`;
      } else if (parts[0].length === 4) {
        dateStr = `${parts[0]}-${parts[1]}-${parts[2]}`;
      }
    }
  }
  
  let parsedDate = new Date(`${dateStr}T${timeStr}`);
  if (isNaN(parsedDate.getTime())) {
    parsedDate = new Date(order.date || Date.now());
  }
  
  return parsedDate;
}

function formatGroupHeader(dateStr, period, lang) {
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];
  
  let dayLabel = dateStr;
  if (dateStr === todayStr) {
    if (lang === 'pt') dayLabel = 'Hoje';
    else if (lang === 'es') dayLabel = 'Hoy';
    else dayLabel = 'Avui';
  } else if (dateStr === tomorrowStr) {
    if (lang === 'pt') dayLabel = 'Amanhã';
    else if (lang === 'es') dayLabel = 'Mañana';
    else dayLabel = 'Demà';
  } else {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      dayLabel = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  
  let periodLabel = '';
  if (period === 'lunch') {
    if (lang === 'pt') periodLabel = 'Almoço';
    else if (lang === 'es') periodLabel = 'Almuerzo';
    else periodLabel = 'Dinar';
  } else {
    if (lang === 'pt') periodLabel = 'Jantar';
    else if (lang === 'es') periodLabel = 'Cena';
    else periodLabel = 'Sopar';
  }
  
  return `${dayLabel} — ${periodLabel}`;
}

function renderTakeaway() {
  const grid = document.getElementById('tk-orders-grid');
  if (!grid) return;
  grid.innerHTML = '';

  // Filtra pedidos ativos para o takeaway (que tenham pelo menos um artigo de takeaway e não estejam todos concluídos)
  const takeawayOrders = state.orders.filter(o => {
    if (o.status === 'ready' || o.status === 'completed' || o.status === 'delivered') return false;
    return o.items.some(isTakeawayItem) && !allTakeawayItemsCompleted(o);
  });

  // Calcular estatísticas do Pollastre a la brasa por período (Almoço vs Jantar)
  let almocoPorFazer = 0;
  let jantarPorFazer = 0;
  
  state.orders.forEach(o => {
    const isActiveTakeaway = (o.type === 'takeaway' || o.type === 'online-takeaway') && 
                             (o.status !== 'ready' && o.status !== 'completed' && o.status !== 'delivered');
    if (isActiveTakeaway) {
      const pickupDateTime = getOrderPickupDateTime(o);
      const isLunch = pickupDateTime.getHours() < 16;
      
      o.items.forEach(item => {
        if (item.id === 'art-pollastre-a-la-brasa' && !item.completed) {
          const qty = item.qty || 0;
          if (isLunch) {
            almocoPorFazer += qty;
          } else {
            jantarPorFazer += qty;
          }
        }
      });
    }
  });

  // Atualizar ou criar o pill de resumo do Pollastre no ecran de takeaway
  const summaryContainer = document.querySelector('#takeaway-view .kds-summary');
  if (summaryContainer) {
    let pollastrePill = summaryContainer.querySelector('.pollastre-summary-pill');
    if (!pollastrePill) {
      pollastrePill = document.createElement('div');
      pollastrePill.className = 'kds-summary-pill pollastre-summary-pill';
      pollastrePill.style.background = 'linear-gradient(135deg, #f59e0b, #d97706)';
      pollastrePill.style.color = '#fff';
      pollastrePill.style.fontWeight = 'bold';
      pollastrePill.style.display = 'flex';
      pollastrePill.style.alignItems = 'center';
      pollastrePill.style.gap = '8px';
      pollastrePill.style.borderRadius = '20px';
      pollastrePill.style.padding = '4px 12px';
      pollastrePill.style.fontSize = '0.9rem';
      pollastrePill.style.border = '1px solid rgba(255,255,255,0.2)';
      summaryContainer.appendChild(pollastrePill);
    }
    
    const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
    let labelPollastre = "Pollastre";
    let labelPorFazer = "per fer";
    let labelAlmoco = "Dinar";
    let labelJantar = "Sopar";

    if (lang === 'pt') {
      labelPollastre = "Frango";
      labelPorFazer = "por fazer";
      labelAlmoco = "Almoço";
      labelJantar = "Jantar";
    } else if (lang === 'es') {
      labelPollastre = "Pollo";
      labelPorFazer = "por hacer";
      labelAlmoco = "Almuerzo";
      labelJantar = "Cena";
    }
    
    pollastrePill.innerHTML = `
      <span>🍗 ${labelPollastre}:</span>
      <span style="background:rgba(0,0,0,0.25); padding:2px 6px; border-radius:4px; margin-right: 6px;">${labelAlmoco}: ${almocoPorFazer} ${labelPorFazer}</span>
      <span style="background:rgba(0,0,0,0.25); padding:2px 6px; border-radius:4px;">${labelJantar}: ${jantarPorFazer} ${labelPorFazer}</span>
    `;
  }

  const elTkPending = document.getElementById('tk-count-pending');
  if (elTkPending) elTkPending.textContent = takeawayOrders.filter(o => o.status === 'pending').length;
  const elTkPrep = document.getElementById('tk-count-prep');
  if (elTkPrep) elTkPrep.textContent = takeawayOrders.filter(o => o.status === 'preparing').length;

  if (takeawayOrders.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 40px;">
        <span style="font-size: 3rem;">🍳</span>
        <h3 style="margin-top: 10px;">Sem pedidos ativos no takeaway</h3>
        <p style="font-size: 0.8rem;">Os novos pedidos para recolha aparecerão aqui.</p>
      </div>
    `;
    return;
  }

  // Preparar os pedidos ativos com datas e períodos, calculando a distância até o momento atual
  const now = new Date();
  const parsedOrders = takeawayOrders.map(order => {
    const pickupDateTime = getOrderPickupDateTime(order);
    const dateStr = pickupDateTime.toISOString().split('T')[0];
    const period = pickupDateTime.getHours() < 16 ? 'lunch' : 'dinner';
    const diff = Math.abs(pickupDateTime.getTime() - now.getTime());
    return {
      order,
      pickupDateTime,
      dateStr,
      period,
      diff
    };
  });

  // Agrupar por dateStr e period
  const groups = {};
  parsedOrders.forEach(item => {
    const key = `${item.dateStr}_${item.period}`;
    if (!groups[key]) {
      groups[key] = {
        dateStr: item.dateStr,
        period: item.period,
        items: [],
        minDiff: Infinity
      };
    }
    groups[key].items.push(item);
    if (item.diff < groups[key].minDiff) {
      groups[key].minDiff = item.diff;
    }
  });

  // Ordenar os grupos por minDiff (o grupo que tem o pedido mais perto da hora actual vem primeiro)
  const sortedGroups = Object.values(groups).sort((a, b) => a.minDiff - b.minDiff);

  sortedGroups.forEach(group => {
    // Ordenar os pedidos dentro do grupo pelo diff individual (mais perto da hora actual primeiro)
    group.items.sort((a, b) => a.diff - b.diff);

    // Renderizar o cabeçalho do grupo
    const headerDiv = document.createElement('div');
    headerDiv.className = 'tk-group-header';
    headerDiv.style.gridColumn = '1 / -1';
    headerDiv.style.marginTop = '20px';
    headerDiv.style.marginBottom = '5px';
    headerDiv.style.display = 'flex';
    headerDiv.style.alignItems = 'center';
    headerDiv.style.gap = '12px';
    
    const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
    const headerText = formatGroupHeader(group.dateStr, group.period, lang);
    
    headerDiv.innerHTML = `
      <span style="font-size: 1rem; font-weight: 800; color: #f8fafc; background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(59, 130, 246, 0.3); padding: 6px 14px; border-radius: 20px; font-family: var(--font-title); display: inline-flex; align-items: center; gap: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
        <span>📅</span> ${headerText}
      </span>
      <div style="flex-grow: 1; height: 1px; background: linear-gradient(90deg, rgba(59, 130, 246, 0.3), transparent);"></div>
    `;
    grid.appendChild(headerDiv);

    // Renderizar os pedidos do grupo
    group.items.forEach(wrapper => {
      const order = wrapper.order;
      const card = document.createElement('div');
      
      // Calcular tempo decorrido
      const orderDate = new Date(order.date);
      const elapsedMinutes = Math.floor((now - orderDate) / 60000);
      
      let timeClass = 'time-green';
      if (elapsedMinutes >= 10 && elapsedMinutes < 20) timeClass = 'time-yellow';
      if (elapsedMinutes >= 20) timeClass = 'time-red';

      card.className = `kds-card ${timeClass}`;
      
      let itemsHTML = '';
      order.items.forEach((item, index) => {
        if (item.visibleInTakeaway === false) return; // Ocultar do Takeaway se configurado
        
        const isTakeaway = isTakeawayItem(item);
        const styleAttr = isTakeaway ? '' : 'style="opacity: 0.5; pointer-events: none;"';
        
        let prepSuffix = item.preparation ? ` (${item.preparation})` : '';
        
        itemsHTML += `
          <div class="kds-item-row ${item.completed ? 'item-completed' : ''}" data-item-idx="${index}" ${styleAttr}>
            <span class="kds-item-qty">${item.qty}x</span>
            <div class="kds-item-details">
              <div class="kds-item-name">${item.name}${prepSuffix}</div>
              ${item.notes ? `<div class="kds-item-notes">${item.notes}</div>` : ''}
            </div>
            <div class="kds-item-done-checkbox">
              ${item.completed ? '✅' : '⬜'}
            </div>
          </div>
        `;
      });

      const isTakeawayType = order.type === 'takeaway' || order.type === 'online-takeaway';
      const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
      const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
      
      // Consolidar informações do cliente para pedidos takeaway
      let clientInfoHTML = '';
      let nameText = order.clientName || 'Consumidor Final';
      
      if (isTakeawayType) {
        let separator = ' às ';
        if (lang === 'ca') separator = ' a les ';
        else if (lang === 'es') separator = ' a las ';

        let phoneText = order.clientPhone || '';
        let pickupText = '';
        if (order.takeawayDetails) {
          nameText = order.takeawayDetails.name || nameText;
          phoneText = order.takeawayDetails.phone || phoneText;
          if (order.takeawayDetails.date && order.takeawayDetails.time) {
            pickupText = `${order.takeawayDetails.date}${separator}${order.takeawayDetails.time}`;
          }
        } else if (order.pickupDate && order.pickupTime) {
          pickupText = `${order.pickupDate}${separator}${order.pickupTime}`;
        }
        
        const badgeStyle = `
          background: rgba(59, 130, 246, 0.15);
          border: 1px solid rgba(59, 130, 246, 0.4);
          color: #60a5fa;
          font-weight: 700;
          padding: 6px 10px;
          border-radius: 6px;
          margin-top: 6px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.8rem;
          width: fit-content;
        `;
        
        clientInfoHTML = `
          <div style="font-size:0.75rem; color:var(--text-muted); border-top:1px dashed rgba(255,255,255,0.1); padding-top:8px; margin-top:8px; display:flex; flex-direction:column; gap:2px;">
            <div style="font-weight:700; color:var(--text-main);">${nameText} ${phoneText ? `(${phoneText})` : ''}</div>
            ${pickupText ? `<div style="${badgeStyle}">📅 ${dict['pickup_date'] || 'Recolha'}: ${pickupText}</div>` : ''}
          </div>
        `;
      }

      const headerTitle = isTakeawayType ? nameText : (order.tableName || 'Mesa');
      const headerTitleHTML = isTakeawayType 
        ? `<span style="color: #eab308; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px;">${headerTitle}</span>`
        : `<span>${headerTitle}</span>`;

      if (isTakeawayType) {
        card.innerHTML = `
          <div class="kds-card-header">
            ${headerTitleHTML}
            <div style="display: flex; align-items: center; gap: 8px;">
              <button class="kds-card-header-btn btn-edit-tk" title="${dict['btn_edit'] || 'Editar'}" style="background: none; border: none; cursor: pointer; font-size: 0.95rem; padding: 2px 4px; display: inline-flex; align-items: center; justify-content: center; color: inherit; transition: opacity 0.2s;">✏️</button>
              <button class="kds-card-header-btn btn-delete-tk" title="${dict['btn_delete'] || 'Eliminar'}" style="background: none; border: none; cursor: pointer; font-size: 0.95rem; padding: 2px 4px; display: inline-flex; align-items: center; justify-content: center; color: inherit; transition: opacity 0.2s;">🗑️</button>
              <span class="kds-timer">${elapsedMinutes} min</span>
            </div>
          </div>
          <div class="kds-card-meta">
            <span>Nº ${order.orderNumber}</span>
            <span>TAKEAWAY 🥡</span>
          </div>
          <div class="kds-card-items">
            ${itemsHTML}
            ${clientInfoHTML}
          </div>
          <div class="kds-card-footer">
            <button class="kds-btn-complete">
              <span>🔔</span> Marcar Tudo Pronto
            </button>
          </div>
        `;
        
        // Bind Edit and Delete event listeners
        setTimeout(() => {
          const btnEdit = card.querySelector('.btn-edit-tk');
          if (btnEdit) {
            btnEdit.addEventListener('click', (e) => {
              e.stopPropagation();
              editTakeawayOrder(order);
            });
          }
          const btnDelete = card.querySelector('.btn-delete-tk');
          if (btnDelete) {
            btnDelete.addEventListener('click', (e) => {
              e.stopPropagation();
              const rawTpl = dict['confirm_delete_order'] || 'Deseja mesmo eliminar o pedido takeaway nº {num}?';
              const confirmMsg = rawTpl.replace('{num}', order.orderNumber);
              if (confirm(confirmMsg)) {
                state.orders = state.orders.filter(o => o.id !== order.id);
                if (typeof knownOrderIds !== 'undefined') knownOrderIds.delete(order.id);
                saveState();
                renderTakeaway();
                showToast(`Pedido Nº ${order.orderNumber} eliminado.`, 'info');
              }
            });
          }
        }, 0);
      } else {
        card.innerHTML = `
          <div class="kds-card-header">
            ${headerTitleHTML}
            <span class="kds-timer">${elapsedMinutes} min</span>
          </div>
          <div class="kds-card-meta">
            <span>Nº ${order.orderNumber}</span>
            <span>MESA 🍽️</span>
          </div>
          <div class="kds-card-items">
            ${itemsHTML}
            ${clientInfoHTML}
          </div>
          <div class="kds-card-footer">
            <button class="kds-btn-complete">
              <span>🔔</span> Marcar Tudo Pronto
            </button>
          </div>
        `;
      }

      // Eventos nos itens individuais para riscar (apenas nos itens de takeaway)
      card.querySelectorAll('.kds-item-row').forEach(row => {
        row.addEventListener('click', () => {
          const idx = parseInt(row.dataset.itemIdx);
          if (!isTakeawayItem(order.items[idx])) return; // salvaguarda
          
          order.items[idx].completed = !order.items[idx].completed;
          
          updateOrderStatusAfterToggle(order);
          
          saveState();
          renderTakeaway();
        });
      });

      // Botão de conclusão do takeaway do pedido
      card.querySelector('.kds-btn-complete').addEventListener('click', () => {
        order.items.forEach(i => {
          if (isTakeawayItem(i)) i.completed = true;
        });
        updateOrderStatusAfterToggle(order);
        
        saveState();
        renderTakeaway();
        showToast(`Artigos de takeaway do Pedido Nº ${order.orderNumber} marcados como PRONTOS!`, 'success');
      });

      grid.appendChild(card);
    });
  });
}

// ----------------------------------------------------
// MÓDULO: ECRÃ PROMOCIONAL (DIGITAL SIGNAGE CLIENTE)
// ----------------------------------------------------
let promoInterval = null;
let currentPromoSlideIndex = 0;

function setupPromotionalListeners() {
  // Ecrã passivo para o cliente, sem inputs do staff
}

function startPromotionalSignage() {
  if (promoInterval) clearInterval(promoInterval);
  
  promoInterval = setInterval(() => {
    const slides = document.querySelectorAll('.promo-slide');
    if (slides.length <= 1) return;

    slides[currentPromoSlideIndex].classList.remove('active');
    currentPromoSlideIndex = (currentPromoSlideIndex + 1) % slides.length;
    slides[currentPromoSlideIndex].classList.add('active');
  }, 6000);
}

function renderPromotionalView() {
  const slideshow = document.getElementById('promo-slideshow');
  if (!slideshow) return;
  
  // 0. Update operating hours in the footer
  const promoHours = document.getElementById('promo-operating-hours');
  if (promoHours) {
    promoHours.textContent = state.settings.operatingHours || '';
  }
  
  // Translate view elements
  translatePage();

  // 1. Renderizar Slideshow
  slideshow.innerHTML = '';

  // Filtrar pratos diários ou pratos da carta com imagens bonitas (e que não estejam ocultos no ecrã promocional)
  const featuredArticles = state.articles.filter(a => (a.isDailySpecial || a.category === 'cat-peixe' || a.category === 'cat-carne' || a.category === 'cat-sobremesas') && a.visibleInPromo !== false);

  if (featuredArticles.length === 0) {
    slideshow.innerHTML = `
      <div class="promo-slide active">
        <img src="https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=1000" alt="Restaurante">
        <div class="promo-info-overlay">
          <div class="promo-title">Bem-vindo ao ${state.settings.restaurantName}</div>
          <div class="promo-desc">Dispomos do melhor serviço de sala e takeaway da região.</div>
        </div>
      </div>
    `;
  } else {
    featuredArticles.forEach((art, idx) => {
      const slide = document.createElement('div');
      slide.className = `promo-slide ${idx === 0 ? 'active' : ''}`;
      
      const catName = (state.categories.find(c => c.id === art.category) || {}).name || 'Menu';
      const labelBadge = art.isDailySpecial ? 'PRATO DO DIA' : 'RECOMENDAÇÃO DO CHEF';

      slide.innerHTML = `
        <img src="${art.image}" alt="${art.name}">
        <div class="promo-info-overlay">
          <div class="promo-category">${labelBadge} • ${catName}</div>
          <div class="promo-title">${art.name}</div>
          <div class="promo-desc">${art.description || ''}</div>
          <div class="promo-price-tag">${art.price.toFixed(2)} ${state.settings.currency}</div>
        </div>
      `;
      slideshow.appendChild(slide);
    });
    currentPromoSlideIndex = 0;
  }

  // 2. Renderizar Pedidos Prontos e Preparação (Takeaway)
  const readyGrid = document.getElementById('promo-grid-ready');
  const prepGrid = document.getElementById('promo-grid-preparing');

  if (!readyGrid || !prepGrid) return;

  readyGrid.innerHTML = '';
  prepGrid.innerHTML = '';

  const activeTakeaway = state.orders.filter(o => o.type === 'takeaway' || o.type === 'online-takeaway');

  const readyOrders = activeTakeaway.filter(o => o.status === 'ready');
  const prepOrders = activeTakeaway.filter(o => o.status === 'preparing' || o.status === 'pending');

  if (readyOrders.length === 0) {
    readyGrid.innerHTML = '<div style="grid-column: span 2; font-size:0.8rem; color:var(--text-muted); text-align:center;">Sem pedidos prontos.</div>';
  } else {
    readyOrders.forEach(o => {
      const badge = document.createElement('div');
      badge.className = 'ticket-promo-badge';
      badge.style.display = 'flex';
      badge.style.flexDirection = 'column';
      badge.style.gap = '2px';
      
      let clientName = o.clientName;
      if (o.takeawayDetails && o.takeawayDetails.name) {
        clientName = o.takeawayDetails.name;
      }
      clientName = (clientName || '').trim() || 'Consumidor Final';
      
      badge.innerHTML = `
        <span style="font-weight: 800;">Nº ${o.orderNumber}</span>
        <span style="font-size: 0.75em; opacity: 0.9; text-transform: uppercase;">${clientName.toUpperCase()}</span>
      `;
      readyGrid.appendChild(badge);
    });
  }

  if (prepOrders.length === 0) {
    prepGrid.innerHTML = '<div style="grid-column: span 2; font-size:0.8rem; color:var(--text-muted); text-align:center;">Sem mais pedidos.</div>';
  } else {
    prepOrders.forEach(o => {
      const badge = document.createElement('div');
      badge.className = 'ticket-promo-badge';
      badge.style.display = 'flex';
      badge.style.flexDirection = 'column';
      badge.style.gap = '2px';
      
      let clientName = o.clientName;
      if (o.takeawayDetails && o.takeawayDetails.name) {
        clientName = o.takeawayDetails.name;
      }
      clientName = (clientName || '').trim() || 'Consumidor Final';
      
      badge.innerHTML = `
        <span style="font-weight: 800;">Nº ${o.orderNumber}</span>
        <span style="font-size: 0.75em; opacity: 0.9; text-transform: uppercase;">${clientName.toUpperCase()}</span>
      `;
      prepGrid.appendChild(badge);
    });
  }
}

// ----------------------------------------------------
// MÓDULO: PORTAL DO CLIENTE (SIMULAÇÃO QR CODE)
// ----------------------------------------------------
function renderClientPortal() {
  const btnMenu = document.getElementById('client-btn-menu');
  if (!btnMenu) return;
  // Alternadores de aba (Pedidos vs Reservas vs Consultar)
  const btnReserva = document.getElementById('client-btn-reserva');
  const btnConsultar = document.getElementById('client-btn-consultar');

  if (btnMenu) btnMenu.classList.toggle('active', clientActiveTab === 'pedidos');
  if (btnReserva) btnReserva.classList.toggle('active', clientActiveTab === 'reservas');
  if (btnConsultar) btnConsultar.classList.toggle('active', clientActiveTab === 'consultar');

  const container = document.getElementById('phone-dynamic-content');
  if (!container) return;
  container.innerHTML = '';

  if (clientActiveTab === 'pedidos') {
    // 1. Mostrar Menu de Pedidos
    container.innerHTML = `
      <div class="phone-menu-categories" id="phone-cats"></div>
      <div class="phone-articles-list" id="phone-arts"></div>
    `;
    
    // Grelha de categorias móvel
    const catsDiv = document.getElementById('phone-cats');
    
    if (catsDiv) {
      const allPill = document.createElement('div');
      allPill.className = `phone-cat-pill ${clientSelectedCategory === 'all' ? 'active' : ''}`;
      allPill.textContent = '🍽️ Todos';
      allPill.addEventListener('click', () => {
        clientSelectedCategory = 'all';
        renderClientPortalArticles();
      });
      catsDiv.appendChild(allPill);

      state.categories.forEach(c => {
        const pill = document.createElement('div');
        pill.className = `phone-cat-pill ${clientSelectedCategory === c.id ? 'active' : ''}`;
        pill.textContent = `${c.icon} ${c.name}`;
        pill.addEventListener('click', () => {
          clientSelectedCategory = c.id;
          renderClientPortalArticles();
        });
        catsDiv.appendChild(pill);
      });
    }

    renderClientPortalArticles();
    renderClientFloatingCart();

  } else if (clientActiveTab === 'reservas') {
    // 2. Mostrar Formulário de Reserva
    // Esconder o carrinho flutuante se houver
    const flCart = document.getElementById('phone-floating-cart');
    if (flCart) flCart.style.display = 'none';

    container.innerHTML = `
      <form class="reservation-form" id="res-online-form">
        <div class="form-group">
          <label>Nome Completo</label>
          <input type="text" id="res-nome" required placeholder="Ex: João Silva">
        </div>
        <div class="form-group">
          <label>Nº de Telemóvel</label>
          <input type="tel" id="res-telef" required placeholder="Ex: 912345678">
        </div>
        <div class="config-row-2col">
          <div class="form-group">
            <label>Data</label>
            <input type="date" id="res-data" required min="${new Date().toISOString().split('T')[0]}">
          </div>
          <div class="form-group">
            <label>Hora</label>
            <select id="res-hora" required>
              <option value="12:00">12:00 (Almoço)</option>
              <option value="12:30">12:30</option>
              <option value="13:00">13:00</option>
              <option value="13:30">13:30</option>
              <option value="14:00">14:00</option>
              <option value="19:30">19:30 (Jantar)</option>
              <option value="20:00">20:00</option>
              <option value="20:30">20:30</option>
              <option value="21:00">21:00</option>
              <option value="21:30">21:30</option>
              <option value="22:00">22:00</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Nº de Pessoas (Pax)</label>
          <select id="res-pax" required>
            <option value="1">1 Pessoa</option>
            <option value="2" selected>2 Pessoas</option>
            <option value="3">3 Pessoas</option>
            <option value="4">4 Pessoas</option>
            <option value="5">5 Pessoas</option>
            <option value="6">6 Pessoas</option>
            <option value="8">8 Pessoas</option>
            <option value="10">Mais de 8</option>
          </select>
        </div>
        <div class="form-group">
          <label>Observações</label>
          <textarea id="res-obs" placeholder="Ex: Cadeira de bebé, mesa esplanada..."></textarea>
        </div>
        <button type="submit" class="phone-btn-submit">Confirmar Reserva Online</button>
      </form>
    `;

    document.getElementById('res-online-form').addEventListener('submit', (e) => {
      e.preventDefault();
      submitOnlineReservation();
    });
  } else if (clientActiveTab === 'consultar') {
    // 3. Mostrar Consulta de Reserva
    const flCart = document.getElementById('phone-floating-cart');
    if (flCart) flCart.style.display = 'none';

    container.innerHTML = `
      <div class="reservation-search">
        <h2 style="font-size:1.1rem; margin-bottom:12px; font-weight:700; font-family:var(--font-title);" data-i18n="client_res_search_title">Consultar Estado da Reserva</h2>
        <div class="form-group" style="display:flex; flex-direction:row; gap:8px;">
          <input type="tel" id="res-search-phone" style="flex:1;" data-i18n="client_res_search_placeholder" placeholder="Introduza o nº de telemóvel da reserva...">
          <button class="phone-btn-submit" style="margin:0; width:auto; padding:0 16px;" onclick="performReservationCheck()" data-i18n="client_res_search_btn">Pesquisar</button>
        </div>
        <div id="res-search-results" style="margin-top:16px;"></div>
      </div>
    `;

    // Listen to Enter key on search input
    const searchInput = document.getElementById('res-search-phone');
    if (searchInput) {
      searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          performReservationCheck();
        }
      });
    }
  }
  
  translatePage();
  renderClientPortalQR();
}

function performReservationCheck() {
  const inputEl = document.getElementById('res-search-phone');
  const resultsEl = document.getElementById('res-search-results');
  if (!inputEl || !resultsEl) return;

  const query = inputEl.value.trim();
  const cleanQuery = query.replace(/\D/g, '');
  if (!cleanQuery) {
    resultsEl.innerHTML = '';
    return;
  }

  // Suffix matching logic: compare ends of strings of digits
  const matches = state.reservations.filter(r => {
    const cleanPhone = r.phone.replace(/\D/g, '');
    return cleanPhone.endsWith(cleanQuery) || cleanQuery.endsWith(cleanPhone);
  });

  if (matches.length === 0) {
    const notFoundText = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang]['client_res_not_found']) || 'Nenhuma reserva encontrada para este telemóvel.';
    resultsEl.innerHTML = `
      <div style="padding: 12px; background: rgba(239, 68, 68, 0.05); color: var(--danger); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: var(--radius-md); font-size: 0.85rem; font-weight: 600; text-align: center;">
        ${notFoundText}
      </div>
    `;
    return;
  }

  resultsEl.innerHTML = matches.map(r => {
    let statusText = '';
    let statusClass = '';
    
    if (r.status === 'confirmed') {
      const table = state.tables.find(t => t.id === r.tableId);
      const tableName = table ? table.name : (r.tableId || '');
      let confirmedTpl = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang]['res_status_confirmed']) || 'Confirmada (Mesa: {table})';
      statusText = confirmedTpl.replace('{table}', tableName);
      statusClass = 'confirmed';
    } else if (r.status === 'pending') {
      statusText = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang]['res_status_pending']) || 'Pendente (Aguardar Confirmação)';
      statusClass = 'pending';
    } else {
      statusText = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang]['res_status_cancelled']) || 'Cancelada / Recusada';
      statusClass = 'cancelled';
    }

    const guestsText = r.guests === 1 ? '1 Pessoa' : `${r.guests} Pessoas`;

    return `
      <div class="res-search-card status-${statusClass}">
        <div style="font-weight:700; font-size:0.95rem; color:var(--text-main);">${r.clientName}</div>
        <div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">
          📅 ${r.date} às ${r.time} | 👥 ${guestsText}
        </div>
        <div style="font-size:0.8rem; color:var(--text-muted);">
          📞 ${r.phone}
        </div>
        <div class="res-badge ${statusClass}">
          ${statusText}
        </div>
      </div>
    `;
  }).join('');
}

window.performReservationCheck = performReservationCheck;

function renderClientPortalQR() {
  const container = document.getElementById('client-portal-qr-container');
  const link = document.getElementById('client-portal-qr-link');
  if (!container) return;
  
  const targetUrl = `${window.location.origin}${window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/'))}/cliente.html?mode=pedidos`;
  const qrImgUrl = QRCodeHelper.getQRUrl(targetUrl, 180);
  
  container.innerHTML = `<img src="${qrImgUrl}" alt="Código QR Portal Cliente" style="width: 100%; height: 100%; object-fit: contain;">`;
  
  if (link) {
    link.href = targetUrl;
  }
}

function switchClientTab(tabName) {
  clientActiveTab = tabName;
  renderClientPortal();
}

function renderClientPortalArticles() {
  const artsDiv = document.getElementById('phone-arts');
  if (!artsDiv) return;
  artsDiv.innerHTML = '';

  const filtered = (clientSelectedCategory === 'all'
    ? state.articles
    : state.articles.filter(a => a.category === clientSelectedCategory)
  ).filter(a => a.visibleInMenu !== false);

  filtered.forEach(art => {
    const card = document.createElement('div');
    card.className = 'phone-article-card';
    
    const sellB = art.sellBottle !== false;
    const sellG = !!art.sellGlass;
    let priceText = '';
    if (sellB && sellG) {
      priceText = `${art.priceGlass.toFixed(2)} / ${art.price.toFixed(2)} ${state.settings.currency}`;
    } else if (sellG) {
      priceText = `${art.priceGlass.toFixed(2)} ${state.settings.currency} (Copo)`;
    } else {
      priceText = `${art.price.toFixed(2)} ${state.settings.currency}`;
    }

    const allergenEmojis = {
      gluten: { emoji: '🌾', label: TRANSLATIONS[currentLang]['db_allergen_gluten'] || 'Glúten' },
      lactose: { emoji: '🥛', label: TRANSLATIONS[currentLang]['db_allergen_lactose'] || 'Lactose' },
      eggs: { emoji: '🥚', label: TRANSLATIONS[currentLang]['db_allergen_eggs'] || 'Ovos' },
      fish: { emoji: '🐟', label: TRANSLATIONS[currentLang]['db_allergen_fish'] || 'Peixe' },
      peanuts: { emoji: '🥜', label: TRANSLATIONS[currentLang]['db_allergen_peanuts'] || 'Amendoins' },
      nuts: { emoji: '🌰', label: TRANSLATIONS[currentLang]['db_allergen_nuts'] || 'Frutos Secos' }
    };

    let allergenHtml = '';
    if (art.allergens && art.allergens.length > 0) {
      allergenHtml = `
        <div class="phone-article-allergens" style="display:flex; gap:4px; margin-top:4px; font-size: 0.9rem;">
          ${art.allergens.map(alg => {
            const item = allergenEmojis[alg];
            if (item) {
              return `<span title="${item.label}" style="cursor:help;">${item.emoji}</span>`;
            }
            return '';
          }).join('')}
        </div>
      `;
    }

    card.innerHTML = `
      <img class="phone-article-img" src="${art.image}" alt="${art.name}">
      <div class="phone-article-info" style="display:flex; flex-direction:column; justify-content:space-between; flex:1;">
        <div>
          <div class="phone-article-name">${art.name}</div>
          <div class="phone-article-desc" style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">${art.description || ''}</div>
          ${allergenHtml}
        </div>
        <div class="phone-article-bottom" style="margin-top:6px;">
          <div class="phone-article-price">${priceText}</div>
          <div class="phone-btn-add">+</div>
        </div>
      </div>
    `;

    card.querySelector('.phone-btn-add').addEventListener('click', () => {
      addArticleToClientCart(art);
    });

    artsDiv.appendChild(card);
  });
}

function addArticleToClientCart(article) {
  // Intercetar pollastre no portal do cliente (takeaway)
  if (article.id === 'art-pollastre-a-la-brasa') {
    openPollastrePreparationModal(article, (prep) => {
      addArticleToClientCartWithFormat(article, 'bottle', prep);
    });
    return;
  }

  const sellB = article.sellBottle !== false;
  const sellG = !!article.sellGlass;

  if (sellB && sellG) {
    openFormatSelectorModal(article, (format) => {
      addArticleToClientCartWithFormat(article, format);
    });
  } else if (sellG) {
    addArticleToClientCartWithFormat(article, 'glass');
  } else {
    addArticleToClientCartWithFormat(article, 'bottle');
  }
}

function addArticleToClientCartWithFormat(article, format, preparation = null) {
  const compositeId = article.id + '-' + format + (preparation ? '-' + preparation.toLowerCase() : '');
  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
  
  let formatSuffix = '';
  if (article.id === 'art-pollastre-a-la-brasa' && preparation) {
    const prepLabel = preparation === 'Inteiro' ? (dict['format_inteiro'] || 'Inteiro') : (dict['format_cortado'] || 'Cortado');
    formatSuffix = ` (${prepLabel})`;
  } else {
    formatSuffix = format === 'glass' ? ` (${dict['format_glass'] || 'Copo'})` : ` (${dict['format_bottle'] || 'Garrafa'})`;
  }
  
  const itemName = article.name + formatSuffix;
  const itemPrice = format === 'glass' ? article.priceGlass : article.price;

  const existing = clientCart.find(i => i.id === compositeId);
  if (existing) {
    existing.qty++;
  } else {
    clientCart.push({
      id: compositeId,
      name: itemName,
      price: itemPrice,
      vatRate: article.vatRate,
      qty: 1,
      preparation: preparation,
      producao: article.producao || 'Cozinha'
    });
  }
  renderClientFloatingCart();
  showToast(`${itemName} adicionado ao cesto!`, 'success');
}

function renderClientFloatingCart() {
  let flCart = document.getElementById('phone-floating-cart');
  if (!flCart) {
    flCart = document.createElement('div');
    flCart.id = 'phone-floating-cart';
    flCart.className = 'phone-cart-summary';
    const phoneViewport = document.querySelector('.phone-viewport');
    if (phoneViewport) phoneViewport.appendChild(flCart);
  }

  if (clientCart.length === 0) {
    flCart.style.display = 'none';
    return;
  }

  flCart.style.display = 'flex';
  const totalItems = clientCart.reduce((sum, item) => sum + item.qty, 0);
  const totalPrice = clientCart.reduce((sum, item) => sum + (item.price * item.qty), 0);

  flCart.innerHTML = `
    <div class="details">
      <div>${totalItems} ${totalItems === 1 ? 'item' : 'itens'} no cesto</div>
      <span>Total: ${totalPrice.toFixed(2)} ${state.settings.currency}</span>
    </div>
    <button class="phone-cart-btn" id="phone-btn-checkout">Ver Pedido</button>
  `;

  const btnCheckout = document.getElementById('phone-btn-checkout');
  if (btnCheckout) {
    btnCheckout.addEventListener('click', openClientCheckoutOverlay);
  }
}

function openClientCheckoutOverlay() {
  let overlay = document.getElementById('phone-cart-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'phone-cart-overlay';
    overlay.className = 'phone-cart-overlay';
    const phoneViewport = document.querySelector('.phone-viewport');
    if (phoneViewport) phoneViewport.appendChild(overlay);
  }

  overlay.style.display = 'flex';
  const totalPrice = clientCart.reduce((sum, item) => sum + (item.price * item.qty), 0);

  let itemsHTML = '';
  clientCart.forEach((item, index) => {
    itemsHTML += `
      <div class="phone-cart-item">
        <span>${item.qty}x ${item.name}</span>
        <span style="font-weight:bold;">${(item.price * item.qty).toFixed(2)} ${state.settings.currency}</span>
      </div>
    `;
  });

  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};
  const now = new Date();
  const defaultDate = now.toISOString().split('T')[0];
  const defaultTime = now.toTimeString().split(' ')[0].substring(0, 5);

  overlay.innerHTML = `
    <div class="phone-cart-content">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-color); padding-bottom:10px;">
        <h3 style="font-family:var(--font-title); font-weight:800;">O meu Pedido</h3>
        <button id="phone-close-cart" style="background:transparent; border:none; color:var(--text-muted); font-size:1.2rem; cursor:pointer;">✕</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; padding:10px 0; max-height:250px; overflow-y:auto;">
        ${itemsHTML}
      </div>
      <div style="border-top:1px dashed var(--border-color); padding-top:10px; display:flex; justify-content:space-between; font-weight:bold; font-size:1.1rem;">
        <span>Total:</span>
        <span style="color:var(--success);">${totalPrice.toFixed(2)} ${state.settings.currency}</span>
      </div>
      <form id="phone-checkout-form" style="display:flex; flex-direction:column; gap:10px; margin-top:10px;">
        <div class="form-group">
          <label>${dict['client_name'] || 'Nome p/ Chamada'} *</label>
          <input type="text" id="phone-chk-nome" required placeholder="Ex: João Ferreira">
        </div>
        <div class="form-group">
          <label>${dict['client_phone'] || 'Telemóvel'} *</label>
          <input type="tel" id="phone-chk-phone" required placeholder="Ex: 912345678">
        </div>
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
          <div class="form-group">
            <label>${dict['pickup_date'] || 'Data'} *</label>
            <input type="date" id="phone-chk-date" value="${defaultDate}" required>
          </div>
          <div class="form-group">
            <label>${dict['pickup_time'] || 'Hora'} *</label>
            <input type="time" id="phone-chk-time" value="${defaultTime}" required>
          </div>
        </div>
        <div class="form-group">
          <label>NIF (Opcional)</label>
          <input type="text" id="phone-chk-nif" placeholder="Contribuinte">
        </div>
        <button type="submit" class="phone-btn-submit" style="background:var(--success); color:var(--text-dark);">Submeter Pedido Online</button>
      </form>
    </div>
  `;

  document.getElementById('phone-close-cart').addEventListener('click', () => {
    overlay.style.display = 'none';
  });

  document.getElementById('phone-checkout-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitOnlineTakeawayOrder();
  });
}

// Submeter Pedido Takeaway Cliente via QR Code
function submitOnlineTakeawayOrder() {
  const nome = document.getElementById('phone-chk-nome').value;
  const phone = document.getElementById('phone-chk-phone').value;
  const date = document.getElementById('phone-chk-date').value;
  const time = document.getElementById('phone-chk-time').value;
  const nif = document.getElementById('phone-chk-nif').value || '999999990';
  
  const orderNumber = state.orders.length + 101;
  const orderId = 'ord-' + Date.now();
  
  const onlineOrder = {
    id: orderId,
    orderNumber: orderNumber,
    date: new Date().toISOString(),
    type: 'online-takeaway', // Identificador separado
    tableName: 'Online - QR',
    tableId: null,
    status: 'pending',
    items: clientCart.map(i => ({ ...i, completed: false })),
    clientId: 'cli-consumidor',
    clientName: nome,
    clientPhone: phone,
    pickupDate: date,
    pickupTime: time,
    clientNif: nif
  };

  state.orders.push(onlineOrder);
  saveState();
  
  // Limpar carrinho de cliente
  clientCart = [];
  document.getElementById('phone-cart-overlay').style.display = 'none';
  renderClientFloatingCart();
  
  // Mostrar ecrã de sucesso temporário
  const container = document.getElementById('phone-dynamic-content');
  container.innerHTML = `
    <div class="phone-order-success">
      <div class="success-icon">🥡</div>
      <h2 style="font-family:var(--font-title); font-weight:800;">Pedido Submetido!</h2>
      <p style="font-size:0.9rem; color:var(--text-muted);">Por favor, dirija-se ao balcão e aguarde a sua vez.</p>
      <div style="background:var(--bg-panel); padding:15px; border-radius:10px; width:100%; border:1px solid var(--border-color);">
        <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Senha do Pedido</div>
        <div style="font-family:var(--font-title); font-size:2rem; font-weight:800; color:var(--primary); margin:5px 0;">Nº ${orderNumber}</div>
        <div style="font-size:0.7rem; color:var(--warning);">Fique atento ao monitor promocional!</div>
      </div>
      <button class="phone-btn-submit" id="phone-btn-reset-order" style="width:100%;">Fazer Novo Pedido</button>
    </div>
  `;

  document.getElementById('phone-btn-reset-order').addEventListener('click', () => {
    clientActiveTab = 'pedidos';
    renderClientPortal();
  });

  showToast(`Novo pedido online recebido! Nº ${orderNumber}`, 'info');
}

// Submeter Reserva Cliente via QR Code
function submitOnlineReservation() {
  const nome = document.getElementById('res-nome').value;
  const telef = document.getElementById('res-telef').value;
  const data = document.getElementById('res-data').value;
  const hora = document.getElementById('res-hora').value;
  const pax = parseInt(document.getElementById('res-pax').value);
  const obs = document.getElementById('res-obs').value;

  const newRes = {
    id: 'res-' + Date.now(),
    clientName: nome,
    phone: telef,
    date: data,
    time: hora,
    guests: pax,
    tableId: null, // Pendente de atribuição pelo staff local
    status: 'pending',
    source: 'online'
  };

  state.reservations.push(newRes);
  saveState();

  const lang = typeof currentLang !== 'undefined' ? currentLang : 'pt';
  const dict = (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[lang]) ? TRANSLATIONS[lang] : {};

  // Mostrar mensagem de sucesso
  const container = document.getElementById('phone-dynamic-content');
  container.innerHTML = `
    <div class="phone-order-success">
      <div class="success-icon">📅</div>
      <h2 style="font-family:var(--font-title); font-weight:800;" data-i18n="res_success_title">${dict['res_success_title'] || 'Pedido de Reserva Enviado!'}</h2>
      <p style="font-size:0.9rem; color:var(--text-muted);" data-i18n="res_success_text">${dict['res_success_text'] || 'A sua reserva foi registada e está a aguardar confirmação pela nossa equipa.'}</p>
      <div style="background:var(--bg-panel); padding:15px; border-radius:10px; width:100%; border:1px solid var(--border-color); text-align:left; font-size:0.85rem; display:flex; flex-direction:column; gap:6px;">
        <div><strong>Cliente:</strong> ${nome}</div>
        <div><strong>Data/Hora:</strong> ${data} às ${hora}</div>
        <div><strong>Pessoas:</strong> ${pax} pax</div>
        ${obs ? `<div><strong>Notas:</strong> ${obs}</div>` : ''}
      </div>
      <button class="phone-btn-submit" id="phone-btn-reset-res" style="width:100%;">Voltar ao Início</button>
    </div>
  `;

  document.getElementById('phone-btn-reset-res').addEventListener('click', () => {
    clientActiveTab = 'pedidos';
    renderClientPortal();
  });

  showToast(`Nova reserva online recebida: ${nome}!`, 'info');
}

// ----------------------------------------------------
// MÓDULO: GESTÃO DE BASE DE DADOS (ARTIGOS E CLIENTES)
// ----------------------------------------------------
function setupDBListeners() {
  const tabs = [
    { id: 'db-tab-articles', view: 'articles' },
    { id: 'db-tab-clients', view: 'clients' },
    { id: 'db-tab-reservations', view: 'reservations' },
    { id: 'db-tab-employees', view: 'employees' },
    { id: 'db-tab-timelogs', view: 'timelogs' }
  ];

  tabs.forEach(tab => {
    safeAddListener(tab.id, 'click', () => {
      activeDBView = tab.view;
      tabs.forEach(t => {
        const el = document.getElementById(t.id);
        if (el) el.classList.toggle('active', t.id === tab.id);
      });
      renderDB();
    });
  });

  safeAddListener('db-btn-create-new', 'click', openCreateDBModal);
  
  safeAddListener('db-search-input', 'input', (e) => {
    renderDBTable(e.target.value.toLowerCase());
  });

  safeAddListener('db-category-filter', 'change', () => {
    const searchTerm = document.getElementById('db-search-input').value.toLowerCase();
    renderDBTable(searchTerm);
  });
}

function renderDB() {
  const title = document.getElementById('db-view-title');
  if (!title) return;
  const btnAddText = document.getElementById('db-btn-create-new-text');
  const catFilter = document.getElementById('db-category-filter');
  
  if (activeDBView === 'articles') {
    title.textContent = TRANSLATIONS[currentLang]['db_articles'] || 'Base de Dados de Artigos';
    btnAddText.textContent = currentLang === 'pt' ? 'Adicionar Artigo' : (currentLang === 'ca' ? 'Afegir Article' : 'Añadir Artículo');
    
    // Populate family/category filter
    if (catFilter) {
      catFilter.innerHTML = '';
      
      const optAll = document.createElement('option');
      optAll.value = 'all';
      optAll.textContent = currentLang === 'pt' ? 'Todas as Famílias' : (currentLang === 'ca' ? 'Totes les Famílies' : 'Todas las Familias');
      catFilter.appendChild(optAll);
      
      state.categories.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = cat.name;
        catFilter.appendChild(opt);
      });
      
      catFilter.style.display = 'block';
      catFilter.value = 'all';
    }
  } else {
    if (catFilter) {
      catFilter.style.display = 'none';
    }
    
    if (activeDBView === 'clients') {
      title.textContent = TRANSLATIONS[currentLang]['db_clients'] || 'Base de Dados de Clientes';
      btnAddText.textContent = currentLang === 'pt' ? 'Adicionar Cliente' : (currentLang === 'ca' ? 'Afegir Client' : 'Añadir Cliente');
    } else if (activeDBView === 'reservations') {
      title.textContent = TRANSLATIONS[currentLang]['db_reservations'] || 'Livro de Reservas';
      btnAddText.textContent = currentLang === 'pt' ? 'Adicionar Reserva' : (currentLang === 'ca' ? 'Afegir Reserva' : 'Añadir Reserva');
    } else if (activeDBView === 'employees') {
      title.textContent = TRANSLATIONS[currentLang]['db_employees'] || 'Funcionários';
      btnAddText.textContent = currentLang === 'pt' ? 'Adicionar Funcionário' : (currentLang === 'ca' ? 'Afegir Empleat' : 'Añadir Empleado');
    } else if (activeDBView === 'timelogs') {
      title.textContent = TRANSLATIONS[currentLang]['db_timelogs'] || 'Registo de Ponto';
      btnAddText.textContent = currentLang === 'pt' ? 'Adicionar Registo' : (currentLang === 'ca' ? 'Afegir Registre' : 'Añadir Registro');
    }
  }

  document.getElementById('db-search-input').value = '';
  renderDBTable();
}

function renderDBTable(searchTerm = '') {
  const container = document.getElementById('db-table-data');
  container.innerHTML = '';

  if (activeDBView === 'articles') {
    // Render de Tabela de Artigos
    let arts = state.articles;
    if (searchTerm) {
      arts = arts.filter(a => a.name.toLowerCase().includes(searchTerm) || a.description.toLowerCase().includes(searchTerm));
    }
    const catFilter = document.getElementById('db-category-filter');
    if (catFilter && catFilter.value !== 'all') {
      arts = arts.filter(a => a.category === catFilter.value);
    }

    const table = document.createElement('table');
    table.className = 'db-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Imagem</th>
          <th>Nome</th>
          <th>Preço</th>
          <th>IVA</th>
          <th>Prato Dia</th>
          <th data-i18n="db_col_digital_menu">${TRANSLATIONS[currentLang]['db_col_digital_menu'] || 'Menu Digital'}</th>
          <th data-i18n="db_col_promo">${TRANSLATIONS[currentLang]['db_col_promo'] || 'TV/Promo'}</th>
          <th data-i18n="db_col_kds">${TRANSLATIONS[currentLang]['db_col_kds'] || 'Cozinha'}</th>
          <th data-i18n="db_col_takeaway">${TRANSLATIONS[currentLang]['db_col_takeaway'] || 'Takeaway'}</th>
          <th>Ações</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    arts.forEach(art => {
      const tr = document.createElement('tr');
      const sellB = art.sellBottle !== false;
      const sellG = !!art.sellGlass;
      let priceStr = '';
      if (sellB && sellG) {
        priceStr = `${art.price.toFixed(2)} ${state.settings.currency} (Garrafa) / ${art.priceGlass ? art.priceGlass.toFixed(2) : '0.00'} ${state.settings.currency} (Copo)`;
      } else if (sellG) {
        priceStr = `${art.priceGlass ? art.priceGlass.toFixed(2) : '0.00'} ${state.settings.currency} (Copo)`;
      } else {
        priceStr = `${art.price.toFixed(2)} ${state.settings.currency}`;
      }

      tr.innerHTML = `
        <td><img src="${art.image}" style="width:40px; height:40px; object-fit:cover; border-radius:4px;"></td>
        <td><strong>${art.name}</strong><div style="font-size:0.75rem; color:var(--text-muted);">${art.description || ''}</div></td>
        <td>${priceStr}</td>
        <td>${art.vatRate}%</td>
        <td>${art.isDailySpecial ? 'Sim ✅' : 'Não'}</td>
        <td>${art.visibleInMenu !== false ? (TRANSLATIONS[currentLang]['yes'] || 'Sim') + ' ✅' : (TRANSLATIONS[currentLang]['no'] || 'Não')}</td>
        <td>${art.visibleInPromo !== false ? '✅' : '❌'}</td>
        <td>${art.visibleInKDS !== false ? '✅' : '❌'}</td>
        <td>${art.visibleInTakeaway !== false ? '✅' : '❌'}</td>
        <td class="db-actions">
          <button class="db-btn-action edit" title="Editar">✏️</button>
          <button class="db-btn-action delete" title="Eliminar">🗑️</button>
        </td>
      `;

      tr.querySelector('.edit').addEventListener('click', () => editArticle(art));
      tr.querySelector('.delete').addEventListener('click', () => deleteArticle(art));
      tbody.appendChild(tr);
    });

    container.appendChild(table);

  } else if (activeDBView === 'clients') {
    // Render de Tabela de Clientes
    let clis = state.clients;
    if (searchTerm) {
      clis = clis.filter(c => c.name.toLowerCase().includes(searchTerm) || c.nif.includes(searchTerm));
    }

    const table = document.createElement('table');
    table.className = 'db-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Nome</th>
          <th>NIF</th>
          <th>Telemóvel</th>
          <th>Pontos</th>
          <th>Ações</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    clis.forEach(cli => {
      // O consumidor final não pode ser editado/eliminado
      const isSystem = cli.id === 'cli-consumidor';
      
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${cli.name}</strong></td>
        <td>${cli.nif}</td>
        <td>${cli.phone || '-'}</td>
        <td>${cli.points} pts</td>
        <td class="db-actions">
          ${isSystem ? '<span style="font-size:0.75rem; color:var(--text-muted);">Sistema</span>' : `
            <button class="db-btn-action edit" title="Editar">✏️</button>
            <button class="db-btn-action delete" title="Eliminar">🗑️</button>
          `}
        </td>
      `;

      if (!isSystem) {
        tr.querySelector('.edit').addEventListener('click', () => editClient(cli));
        tr.querySelector('.delete').addEventListener('click', () => deleteClient(cli));
      }
      tbody.appendChild(tr);
    });

    container.appendChild(table);

  } else if (activeDBView === 'reservations') {
    let resList = state.reservations || [];
    if (searchTerm) {
      resList = resList.filter(r => 
        (r.clientName && r.clientName.toLowerCase().includes(searchTerm)) || 
        (r.phone && r.phone.includes(searchTerm))
      );
    }

    // Sort pending first, then by date/time desc
    resList.sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return new Date(`${b.date}T${b.time}`) - new Date(`${a.date}T${a.time}`);
    });

    const headers = {
      pt: ['Cliente', 'Contacto', 'Data / Hora', 'Pax', 'Mesa Atribuída', 'Estado', 'Ações'],
      ca: ['Client', 'Contacte', 'Data / Hora', 'Pax', 'Taula Assignada', 'Estat', 'Accions'],
      es: ['Cliente', 'Contacto', 'Fecha / Hora', 'Pax', 'Mesa Asignada', 'Estado', 'Acciones']
    };
    const h = headers[currentLang] || headers['pt'];

    const table = document.createElement('table');
    table.className = 'db-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>${h[0]}</th>
          <th>${h[1]}</th>
          <th>${h[2]}</th>
          <th>${h[3]}</th>
          <th>${h[4]}</th>
          <th>${h[5]}</th>
          <th>${h[6]}</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    resList.forEach(res => {
      const tr = document.createElement('tr');
      if (res.status === 'pending') {
        tr.className = 'db-row-pending';
      }

      let statusClass = 'pending';
      let statusText = 'Pendente';
      if (res.status === 'confirmed') {
        statusClass = 'confirmed';
        statusText = currentLang === 'pt' ? 'Confirmada' : (currentLang === 'ca' ? 'Confirmada' : 'Confirmada');
      } else if (res.status === 'cancelled') {
        statusClass = 'cancelled';
        statusText = currentLang === 'pt' ? 'Cancelada' : (currentLang === 'ca' ? 'Cancel·lada' : 'Cancelada');
      } else {
        statusText = currentLang === 'pt' ? 'Pendente' : (currentLang === 'ca' ? 'Pendent' : 'Pendiente');
      }

      const optionsHtml = state.tables.map(t => 
        `<option value="${t.id}" ${res.tableId === t.id ? 'selected' : ''}>${t.name} (${t.seats} Pax)</option>`
      ).join('');

      const semMesaText = currentLang === 'pt' ? '-- Sem Mesa --' : (currentLang === 'ca' ? '-- Sense Taula --' : '-- Sin Mesa --');

      tr.innerHTML = `
        <td><strong>${res.clientName}</strong><div style="font-size:0.75rem; color:var(--text-muted);">${res.source === 'online' ? 'Reserva Online' : 'Manual/Local'}</div></td>
        <td>${res.phone || '-'}</td>
        <td>${res.date} às ${res.time}</td>
        <td>${res.guests} Pax</td>
        <td>
          <select class="db-select-table" style="width:100%; max-width:180px;">
            <option value="">${semMesaText}</option>
            ${optionsHtml}
          </select>
        </td>
        <td>
          <span class="badge-status ${statusClass}">${statusText}</span>
        </td>
        <td class="db-actions">
          ${res.status === 'pending' ? `
            <button class="db-btn-action confirm-btn" style="background:#10b981; color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer;" title="Confirmar">✓</button>
            <button class="db-btn-action refuse-btn" style="background:#ef4444; color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer;" title="Recusar">✗</button>
          ` : ''}
          <button class="db-btn-action edit" title="Editar">✏️</button>
          <button class="db-btn-action delete" title="Eliminar">🗑️</button>
        </td>
      `;

      const tableSelect = tr.querySelector('.db-select-table');
      tableSelect.addEventListener('change', (e) => {
        res.tableId = e.target.value;
        saveState();
        showToast(`Mesa alterada para a reserva de ${res.clientName}.`, 'info');
      });

      if (res.status === 'pending') {
        tr.querySelector('.confirm-btn').addEventListener('click', () => {
          const selectedTable = tableSelect.value;
          if (!selectedTable) {
            showToast('Por favor, atribua uma mesa antes de confirmar a reserva!', 'warning');
            return;
          }
          res.status = 'confirmed';
          res.tableId = selectedTable;
          saveState();
          renderDBTable();
          showToast(`Reserva de ${res.clientName} confirmada com sucesso!`, 'success');
        });

        tr.querySelector('.refuse-btn').addEventListener('click', () => {
          res.status = 'cancelled';
          saveState();
          renderDBTable();
          showToast(`Reserva de ${res.clientName} recusada.`, 'warning');
        });
      }

      tr.querySelector('.edit').addEventListener('click', () => editReservation(res));
      tr.querySelector('.delete').addEventListener('click', () => deleteReservation(res));
      tbody.appendChild(tr);
    });

    container.appendChild(table);

  } else if (activeDBView === 'employees') {
    let empList = state.employees || [];
    if (searchTerm) {
      empList = empList.filter(e => e.name.toLowerCase().includes(searchTerm) || e.role.toLowerCase().includes(searchTerm));
    }

    const headersEmp = {
      pt: ['Nome', 'Cargo / Função', 'PIN', 'Estado', 'Ações'],
      ca: ['Nom', 'Càrrec / Funció', 'PIN', 'Estat', 'Accions'],
      es: ['Nombre', 'Cargo / Función', 'PIN', 'Estado', 'Acciones']
    };
    const hE = headersEmp[currentLang] || headersEmp['pt'];

    const table = document.createElement('table');
    table.className = 'db-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>${hE[0]}</th>
          <th>${hE[1]}</th>
          <th>${hE[2]}</th>
          <th>${hE[3]}</th>
          <th>${hE[4]}</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    empList.forEach(emp => {
      const tr = document.createElement('tr');
      const stateText = emp.active ? (currentLang === 'ca' ? 'Actiu' : 'Ativo') : (currentLang === 'ca' ? 'Inactiu' : 'Inativo');
      const stateStyle = emp.active ? 'color:#10b981; font-weight:bold;' : 'color:#ef4444; font-weight:bold;';

      tr.innerHTML = `
        <td><strong>${emp.name}</strong></td>
        <td>${emp.role}</td>
        <td><code>${emp.pin}</code></td>
        <td><span style="${stateStyle}">${stateText}</span></td>
        <td class="db-actions">
          <button class="db-btn-action edit" title="Editar">✏️</button>
          <button class="db-btn-action delete" title="Eliminar">🗑️</button>
        </td>
      `;

      tr.querySelector('.edit').addEventListener('click', () => editEmployee(emp));
      tr.querySelector('.delete').addEventListener('click', () => deleteEmployee(emp));
      tbody.appendChild(tr);
    });

    container.appendChild(table);

  } else if (activeDBView === 'timelogs') {
    // Render do widget de picagem rápido
    const widget = document.createElement('div');
    widget.className = 'timelogs-widget';
    widget.style.cssText = `
      background: var(--bg-panel);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
      padding: 16px;
      margin-bottom: 20px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 15px;
    `;

    const activeEmps = (state.employees || []).filter(e => e.active);
    const optionsHtml = activeEmps.map(e => `<option value="${e.id}">${e.name} (${e.role})</option>`).join('');

    const titleW = currentLang === 'pt' ? '⏱️ Registar Ponto Rápido' : (currentLang === 'ca' ? '⏱️ Registre de Punt Ràpid' : '⏱️ Registro de Punto Rápido');
    const descW = currentLang === 'pt' ? 'Efetue a picagem de entrada ou saída instantaneamente.' : (currentLang === 'ca' ? "Efectueu el marcatge d'entrada o sortida a l'instant." : 'Efectúe el marcaje de entrada o salida al instante.');
    const selectW = currentLang === 'pt' ? '-- Selecionar Funcionário --' : (currentLang === 'ca' ? '-- Seleccionar Empleat --' : '-- Seleccionar Empleado --');
    const btnW = currentLang === 'pt' ? 'Registar Entrada / Saída' : (currentLang === 'ca' ? 'Registrar Entrada / Sortida' : 'Registrar Entrada / Salida');

    widget.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:4px;">
        <h4 style="margin:0; font-family:var(--font-title); font-weight:700; color:var(--text-main);">${titleW}</h4>
        <p style="margin:0; font-size:0.8rem; color:var(--text-muted);">${descW}</p>
      </div>
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
        <select id="quick-clock-emp-select" class="db-select-table" style="padding:8px 12px; font-size:0.9rem; min-width:200px;">
          <option value="">${selectW}</option>
          ${optionsHtml}
        </select>
        <button id="quick-clock-btn" class="btn-modal btn-primary" style="padding:8px 20px; border-radius:var(--radius-sm); font-size:0.9rem; cursor:pointer;">
          ${btnW}
        </button>
      </div>
    `;

    container.appendChild(widget);

    const clockBtn = widget.querySelector('#quick-clock-btn');
    clockBtn.addEventListener('click', () => {
      const empSelect = widget.querySelector('#quick-clock-emp-select');
      const empId = empSelect.value;
      if (!empId) {
        showToast(currentLang === 'pt' ? 'Selecione um funcionário!' : (currentLang === 'ca' ? 'Seleccioneu un empleat!' : '¡Seleccione un empleado!'), 'warning');
        return;
      }
      quickClockInOut(empId);
    });

    // Tabela de Time Logs
    let logs = state.timeLogs || [];
    if (searchTerm) {
      logs = logs.filter(l => {
        const emp = (state.employees || []).find(e => e.id === l.employeeId);
        return emp && emp.name.toLowerCase().includes(searchTerm);
      });
    }

    logs.sort((a, b) => new Date(b.clockIn) - new Date(a.clockIn));

    const headersLog = {
      pt: ['Funcionário', 'Entrada (Clock In)', 'Saída (Clock Out)', 'Duração', 'Ações'],
      ca: ['Empleat', 'Entrada (Clock In)', 'Sortida (Clock Out)', 'Durada', 'Accions'],
      es: ['Empleado', 'Entrada (Clock In)', 'Salida (Clock Out)', 'Duración', 'Acciones']
    };
    const hL = headersLog[currentLang] || headersLog['pt'];

    const table = document.createElement('table');
    table.className = 'db-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>${hL[0]}</th>
          <th>${hL[1]}</th>
          <th>${hL[2]}</th>
          <th>${hL[3]}</th>
          <th>${hL[4]}</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    logs.forEach(log => {
      const tr = document.createElement('tr');
      const emp = (state.employees || []).find(e => e.id === log.employeeId);
      const empName = emp ? emp.name : 'Desconhecido';
      
      const inFormatted = formatDateTime(log.clockIn);
      const outFormatted = log.clockOut ? formatDateTime(log.clockOut) : `<span style="color:#eab308; font-weight:bold;">${currentLang === 'pt' ? 'Trabalhando...' : (currentLang === 'ca' ? 'Treballant...' : 'Trabajando...')} ⏱️</span>`;
      
      const duration = calculateDuration(log.clockIn, log.clockOut);

      tr.innerHTML = `
        <td><strong>${empName}</strong></td>
        <td>${inFormatted}</td>
        <td>${outFormatted}</td>
        <td>${log.clockOut ? duration : `<span style="color:#eab308; font-weight:bold;">${currentLang === 'pt' ? 'Em curso...' : (currentLang === 'ca' ? 'En curs...' : 'En curso...')}</span>`}</td>
        <td class="db-actions">
          ${!log.clockOut ? `<button class="db-btn-action clock-out-btn" style="background:#eab308; color:black; border:none; padding:4px 8px; border-radius:4px; font-weight:bold; cursor:pointer;" title="Registar Saída">⏱️ ${currentLang === 'pt' ? 'Saída' : 'Sortida'}</button>` : ''}
          <button class="db-btn-action delete" title="Eliminar">🗑️</button>
        </td>
      `;

      if (!log.clockOut) {
        tr.querySelector('.clock-out-btn').addEventListener('click', () => {
          log.clockOut = new Date().toISOString();
          saveState();
          renderDBTable();
          showToast(`Saída registada para ${empName}!`, 'success');
        });
      }

      tr.querySelector('.delete').addEventListener('click', () => {
        const confirmMsg = currentLang === 'pt' ? 'Tem a certeza de que deseja eliminar este registo de ponto?' :
                           (currentLang === 'ca' ? 'Segur que voleu eliminar aquest registre de punt?' :
                           '¿Está seguro de que desea eliminar este registro de punto?');
        if (confirm(confirmMsg)) {
          state.timeLogs = state.timeLogs.filter(l => l.id !== log.id);
          saveState();
          renderDBTable();
          showToast(currentLang === 'pt' ? 'Registo de ponto eliminado.' : (currentLang === 'ca' ? 'Registre de punt eliminat.' : 'Registro de punto eliminado.'), 'warning');
        }
      });

      tbody.appendChild(tr);
    });

    container.appendChild(table);
  }
}

// Modal de Criação / Edição BD
function openCreateDBModal() {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  btnSave.style.display = 'block';
  body.innerHTML = '';
  modal.classList.add('active');

  if (activeDBView === 'articles') {
    title.textContent = 'Novo Artigo';
    body.innerHTML = `
      <form id="db-form-article" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label>Nome do Artigo *</label>
          <input type="text" id="db-art-name" required>
        </div>
        <div class="form-group">
          <label>Preço Garrafa/Unid. (${state.settings.currency}) *</label>
          <input type="number" step="0.05" id="db-art-price" required>
        </div>
        <div class="config-row-2col">
          <div class="form-group" style="flex-direction:row; gap:8px; align-items:center;">
            <input type="checkbox" id="db-art-sell-bottle" style="width:auto;" checked>
            <label for="db-art-sell-bottle">Venda a Garrafa/Unid.</label>
          </div>
          <div class="form-group" style="flex-direction:row; gap:8px; align-items:center;">
            <input type="checkbox" id="db-art-sell-glass" style="width:auto;">
            <label for="db-art-sell-glass">Venda a Copo</label>
          </div>
        </div>
        <div class="form-group" id="db-art-price-glass-container" style="display:none;">
          <label>Preço do Copo (${state.settings.currency}) *</label>
          <input type="number" step="0.05" id="db-art-price-glass">
        </div>
        <div class="config-row-2col">
          <div class="form-group">
            <label>Taxa IVA (%) *</label>
            <select id="db-art-vat" required>
              <option value="4.5" selected>4.5% (IGI General)</option>
              <option value="1">1.0% (IGI Reduït)</option>
              <option value="9.5">9.5% (IGI Incrementat)</option>
              <option value="0">0% (Superreduït/Exempt)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Categoria *</label>
            <select id="db-art-category" required>
              ${state.categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Local de Preparação *</label>
          <select id="db-art-producao" required>
            <option value="Cozinha" selected>Cozinha</option>
            <option value="Cozinha Sala">Cozinha Sala</option>
            <option value="Grelha / Takeaway">Grelha / Takeaway</option>
            <option value="Balcão">Balcão</option>
          </select>
        </div>
        <div class="form-group">
          <label>URL da Imagem</label>
          <input type="url" id="db-art-img" value="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=300">
        </div>
        <div class="form-group">
          <label>Descrição</label>
          <textarea id="db-art-desc" placeholder="Ingredientes ou detalhes..."></textarea>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-art-dailyspecial" style="width:auto;">
          <label for="db-art-dailyspecial">Definir como Prato do Dia (Destaque Promo)</label>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-art-visible-menu" style="width:auto;" checked>
          <label for="db-art-visible-menu">${TRANSLATIONS[currentLang]['db_visible_in_menu'] || 'Aparecer no Menu Digital'}</label>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-art-visible-promo" style="width:auto;" checked>
          <label for="db-art-visible-promo">${TRANSLATIONS[currentLang]['db_visible_in_promo'] || 'Aparecer no Ecrã Promocional (TV)'}</label>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-art-visible-kds" style="width:auto;" checked>
          <label for="db-art-visible-kds">${TRANSLATIONS[currentLang]['db_visible_in_kds'] || 'Aparecer na Cozinha (KDS)'}</label>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-art-visible-takeaway" style="width:auto;" checked>
          <label for="db-art-visible-takeaway">${TRANSLATIONS[currentLang]['db_visible_in_takeaway'] || 'Aparecer no Takeaway'}</label>
        </div>
        <div class="form-group">
          <label>${TRANSLATIONS[currentLang]['db_allergen_title'] || 'Alérgenos'} *</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; background:rgba(255,255,255,0.05); padding:10px; border-radius:4px;">
            <div style="display:flex; align-items:center; gap:6px; grid-column: 1 / span 2;">
              <input type="checkbox" id="db-art-allergen-none" style="width:auto;" checked>
              <label for="db-art-allergen-none" style="font-weight:bold; color:var(--success);">${TRANSLATIONS[currentLang]['db_allergen_none'] || 'Nenhum / Sem alérgenos'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-gluten" data-allergen="gluten" style="width:auto;">
              <label for="db-art-allergen-gluten">🌾 ${TRANSLATIONS[currentLang]['db_allergen_gluten'] || 'Glúten'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-lactose" data-allergen="lactose" style="width:auto;">
              <label for="db-art-allergen-lactose">🥛 ${TRANSLATIONS[currentLang]['db_allergen_lactose'] || 'Lactose'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-eggs" data-allergen="eggs" style="width:auto;">
              <label for="db-art-allergen-eggs">🥚 ${TRANSLATIONS[currentLang]['db_allergen_eggs'] || 'Ovos'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-fish" data-allergen="fish" style="width:auto;">
              <label for="db-art-allergen-fish">🐟 ${TRANSLATIONS[currentLang]['db_allergen_fish'] || 'Peixe'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-peanuts" data-allergen="peanuts" style="width:auto;">
              <label for="db-art-allergen-peanuts">🥜 ${TRANSLATIONS[currentLang]['db_allergen_peanuts'] || 'Amendoins'}</label>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-nuts" data-allergen="nuts" style="width:auto;">
              <label for="db-art-allergen-nuts">🌰 ${TRANSLATIONS[currentLang]['db_allergen_nuts'] || 'Frutos Secos'}</label>
            </div>
          </div>
        </div>
      </form>
    `;

    // Setup allergen mutual exclusion toggles
    const chkNone = document.getElementById('db-art-allergen-none');
    const chkItems = document.querySelectorAll('.db-art-allergen-item');
    if (chkNone) {
      chkNone.addEventListener('change', (e) => {
        if (e.target.checked) {
          chkItems.forEach(item => item.checked = false);
        }
      });
      chkItems.forEach(item => {
        item.addEventListener('change', (e) => {
          if (e.target.checked) {
            chkNone.checked = false;
          }
        });
      });
    }

    const sellGlassCheck = document.getElementById('db-art-sell-glass');
    const priceGlassContainer = document.getElementById('db-art-price-glass-container');
    if (sellGlassCheck && priceGlassContainer) {
      sellGlassCheck.addEventListener('change', (e) => {
        priceGlassContainer.style.display = e.target.checked ? 'flex' : 'none';
      });
    }

    btnSave.onclick = () => {
      const name = document.getElementById('db-art-name').value;
      const price = parseFloat(document.getElementById('db-art-price').value);
      const sellBottle = document.getElementById('db-art-sell-bottle').checked;
      const sellGlass = document.getElementById('db-art-sell-glass').checked;
      const priceGlass = sellGlass ? (parseFloat(document.getElementById('db-art-price-glass').value) || 0) : 0;
      const vat = parseFloat(document.getElementById('db-art-vat').value);
      const category = document.getElementById('db-art-category').value;
      const producao = document.getElementById('db-art-producao').value;
      const image = document.getElementById('db-art-img').value;
      const desc = document.getElementById('db-art-desc').value;
      const special = document.getElementById('db-art-dailyspecial').checked;
      const visibleInMenu = document.getElementById('db-art-visible-menu').checked;
      const visibleInPromo = document.getElementById('db-art-visible-promo').checked;
      const visibleInKDS = document.getElementById('db-art-visible-kds').checked;
      const visibleInTakeaway = document.getElementById('db-art-visible-takeaway').checked;

      // Allergens
      const chkNoneVal = document.getElementById('db-art-allergen-none').checked;
      const allergens = [];
      if (!chkNoneVal) {
        document.querySelectorAll('.db-art-allergen-item').forEach(item => {
          if (item.checked) {
            allergens.push(item.getAttribute('data-allergen'));
          }
        });
      }

      if (!name || isNaN(price)) {
        showToast('Preencha os campos obrigatórios!', 'danger');
        return;
      }
      if (!sellBottle && !sellGlass) {
        showToast('Selecione pelo menos um formato de venda (Garrafa ou Copo)!', 'danger');
        return;
      }
      if (sellGlass && isNaN(priceGlass)) {
        showToast('Introduza o preço do copo!', 'danger');
        return;
      }
      if (!chkNoneVal && allergens.length === 0) {
        showToast(TRANSLATIONS[currentLang]['db_allergen_validation_error'] || 'Selecione pelo menos um alérgeno ou a opção \'Nenhum\'!', 'danger');
        return;
      }

      state.articles.push({
        id: 'art-' + Date.now(),
        name,
        price,
        sellBottle,
        sellGlass,
        priceGlass,
        vatRate: vat,
        category,
        producao,
        image,
        description: desc,
        isDailySpecial: special,
        visibleInMenu,
        visibleInPromo,
        visibleInKDS,
        visibleInTakeaway,
        allergens
      });

      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Artigo criado com sucesso!', 'success');
    };

  } else if (activeDBView === 'clients') {
    title.textContent = 'Novo Cliente';
    body.innerHTML = `
      <form id="db-form-client" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label>Nome Completo *</label>
          <input type="text" id="db-cli-name" required>
        </div>
        <div class="form-group">
          <label>NIF / Contribuinte *</label>
          <input type="text" id="db-cli-nif" required pattern="[a-zA-Z0-9\\-]{5,15}" title="NIF/NRT deve conter de 5 a 15 caracteres alfanuméricos">
        </div>
        <div class="form-group">
          <label>Telefone</label>
          <input type="tel" id="db-cli-phone">
        </div>
      </form>
    `;

    btnSave.onclick = () => {
      const name = document.getElementById('db-cli-name').value;
      const nif = document.getElementById('db-cli-nif').value;
      const phone = document.getElementById('db-cli-phone').value;

      if (!name || !nif) {
        showToast('Preencha os campos obrigatórios!', 'danger');
        return;
      }

      state.clients.push({
        id: 'cli-' + Date.now(),
        name,
        nif,
        phone,
        points: 0
      });

      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Cliente registado com sucesso!', 'success');
    };

  } else if (activeDBView === 'reservations') {
    title.textContent = currentLang === 'pt' ? 'Nova Reserva' : (currentLang === 'ca' ? 'Nova Reserva' : 'Nueva Reserva');
    const today = new Date().toISOString().split('T')[0];
    const timeNow = new Date().toTimeString().split(' ')[0].substring(0, 5);
    
    body.innerHTML = `
      <form id="db-form-reservation" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label>Nome do Cliente *</label>
          <input type="text" id="db-res-name" required>
        </div>
        <div class="form-group">
          <label>Contacto Telefónico *</label>
          <input type="tel" id="db-res-phone" required>
        </div>
        <div class="config-row-2col">
          <div class="form-group">
            <label>Data *</label>
            <input type="date" id="db-res-date" value="${today}" required>
          </div>
          <div class="form-group">
            <label>Hora *</label>
            <input type="time" id="db-res-time" value="${timeNow}" required>
          </div>
        </div>
        <div class="config-row-2col">
          <div class="form-group">
            <label>Nº Pessoas (Pax) *</label>
            <input type="number" id="db-res-guests" min="1" value="2" required>
          </div>
          <div class="form-group">
            <label>Mesa *</label>
            <select id="db-res-table">
              <option value="">-- Sem Mesa --</option>
              ${state.tables.map(t => `<option value="${t.id}">${t.name} (${t.seats} Pax)</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Estado</label>
          <select id="db-res-status">
            <option value="confirmed" selected>Confirmada</option>
            <option value="pending">Pendente</option>
            <option value="cancelled">Cancelada</option>
          </select>
        </div>
      </form>
    `;

    btnSave.onclick = () => {
      const clientName = document.getElementById('db-res-name').value;
      const phone = document.getElementById('db-res-phone').value;
      const date = document.getElementById('db-res-date').value;
      const time = document.getElementById('db-res-time').value;
      const guests = parseInt(document.getElementById('db-res-guests').value);
      const tableId = document.getElementById('db-res-table').value;
      const status = document.getElementById('db-res-status').value;

      if (!clientName || !phone || !date || !time || isNaN(guests)) {
        showToast('Preencha os campos obrigatórios!', 'danger');
        return;
      }

      const newRes = {
        id: 'res-' + Date.now(),
        clientName,
        phone,
        date,
        time,
        guests,
        tableId,
        status,
        source: 'local'
      };

      if (!state.reservations) state.reservations = [];
      state.reservations.push(newRes);
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Reserva criada com sucesso!', 'success');
    };

  } else if (activeDBView === 'employees') {
    title.textContent = currentLang === 'pt' ? 'Novo Funcionário' : (currentLang === 'ca' ? 'Novo Empleat' : 'Nuevo Empleado');
    body.innerHTML = `
      <form id="db-form-employee" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label>Nome Completo *</label>
          <input type="text" id="db-emp-name" required>
        </div>
        <div class="form-group">
          <label>Cargo / Função *</label>
          <input type="text" id="db-emp-role" placeholder="Ex: Atendimento, Cozinha, Gerente" required>
        </div>
        <div class="form-group">
          <label>PIN de Acesso (4 dígitos) *</label>
          <input type="text" id="db-emp-pin" maxlength="4" pattern="\\d{4}" placeholder="Ex: 1234" required>
        </div>
        <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
          <input type="checkbox" id="db-emp-active" style="width:auto;" checked>
          <label for="db-emp-active">Funcionário Ativo</label>
        </div>
      </form>
    `;

    btnSave.onclick = () => {
      const name = document.getElementById('db-emp-name').value;
      const role = document.getElementById('db-emp-role').value;
      const pin = document.getElementById('db-emp-pin').value;
      const active = document.getElementById('db-emp-active').checked;

      if (!name || !role || !pin) {
        showToast('Preencha os campos obrigatórios!', 'danger');
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        showToast('O PIN deve conter exatamente 4 dígitos numéricos!', 'danger');
        return;
      }

      const pinExists = (state.employees || []).some(e => e.pin === pin);
      if (pinExists) {
        showToast('Este PIN já está atribuído a outro funcionário!', 'danger');
        return;
      }

      const newEmp = {
        id: 'emp-' + Date.now(),
        name,
        role,
        pin,
        active
      };

      if (!state.employees) state.employees = [];
      state.employees.push(newEmp);
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Funcionário adicionado com sucesso!', 'success');
    };

  } else if (activeDBView === 'timelogs') {
    title.textContent = currentLang === 'pt' ? 'Novo Registo de Ponto' : (currentLang === 'ca' ? 'Nou Registre de Punt' : 'Nuevo Registro de Punto');
    const nowLocal = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const localNowStr = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())}T${pad(nowLocal.getHours())}:${pad(nowLocal.getMinutes())}`;

    body.innerHTML = `
      <form id="db-form-timelog" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label>Funcionário *</label>
          <select id="db-log-emp" required>
            ${(state.employees || []).map(e => `<option value="${e.id}">${e.name} (${e.role})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Entrada (Clock In) *</label>
          <input type="datetime-local" id="db-log-in" value="${localNowStr}" required>
        </div>
        <div class="form-group">
          <label>Saída (Clock Out) - Deixe em branco se ainda estiver em curso</label>
          <input type="datetime-local" id="db-log-out">
        </div>
      </form>
    `;

    btnSave.onclick = () => {
      const employeeId = document.getElementById('db-log-emp').value;
      const inVal = document.getElementById('db-log-in').value;
      const outVal = document.getElementById('db-log-out').value;

      if (!employeeId || !inVal) {
        showToast('Preencha os campos obrigatórios!', 'danger');
        return;
      }

      const clockIn = new Date(inVal).toISOString();
      let clockOut = null;
      if (outVal) {
        clockOut = new Date(outVal).toISOString();
        if (new Date(clockOut) < new Date(clockIn)) {
          showToast('A hora de saída não pode ser anterior à hora de entrada!', 'danger');
          return;
        }
      }

      const newLog = {
        id: 'log-' + Date.now(),
        employeeId,
        clockIn,
        clockOut
      };

      if (!state.timeLogs) state.timeLogs = [];
      state.timeLogs.push(newLog);
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Registo de ponto criado!', 'success');
    };
  }
}

function editArticle(art) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  btnSave.style.display = 'block';
  title.textContent = `Editar: ${art.name}`;
  modal.classList.add('active');

  body.innerHTML = `
    <form id="db-form-article" style="display:flex; flex-direction:column; gap:12px;">
      <div class="form-group">
        <label>Nome do Artigo *</label>
        <input type="text" id="db-art-name" value="${art.name}" required>
      </div>
      <div class="form-group">
        <label>Preço Garrafa/Unid. (${state.settings.currency}) *</label>
        <input type="number" step="0.05" id="db-art-price" value="${art.price}" required>
      </div>
      <div class="config-row-2col">
        <div class="form-group" style="flex-direction:row; gap:8px; align-items:center;">
          <input type="checkbox" id="db-art-sell-bottle" style="width:auto;" ${art.sellBottle !== false ? 'checked' : ''}>
          <label for="db-art-sell-bottle">Venda a Garrafa/Unid.</label>
        </div>
        <div class="form-group" style="flex-direction:row; gap:8px; align-items:center;">
          <input type="checkbox" id="db-art-sell-glass" style="width:auto;" ${art.sellGlass ? 'checked' : ''}>
          <label for="db-art-sell-glass">Venda a Copo</label>
        </div>
      </div>
      <div class="form-group" id="db-art-price-glass-container" style="display:${art.sellGlass ? 'flex' : 'none'};">
        <label>Preço do Copo (${state.settings.currency}) *</label>
        <input type="number" step="0.05" id="db-art-price-glass" value="${art.priceGlass || ''}">
      </div>
      <div class="config-row-2col">
        <div class="form-group">
          <label>Taxa IVA (%) *</label>
          <select id="db-art-vat" required>
            <option value="4.5" ${art.vatRate === 4.5 ? 'selected' : ''}>4.5% (IGI General)</option>
            <option value="1" ${art.vatRate === 1 ? 'selected' : ''}>1.0% (IGI Reduït)</option>
            <option value="9.5" ${art.vatRate === 9.5 ? 'selected' : ''}>9.5% (IGI Incrementat)</option>
            <option value="0" ${art.vatRate === 0 ? 'selected' : ''}>0% (Superreduït/Exempt)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Categoria *</label>
          <select id="db-art-category" required>
            ${state.categories.map(c => `<option value="${c.id}" ${art.category === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>Local de Preparação *</label>
        <select id="db-art-producao" required>
          <option value="Cozinha" ${art.producao === 'Cozinha' ? 'selected' : ''}>Cozinha</option>
          <option value="Cozinha Sala" ${art.producao === 'Cozinha Sala' ? 'selected' : ''}>Cozinha Sala</option>
          <option value="Grelha / Takeaway" ${art.producao === 'Grelha / Takeaway' ? 'selected' : ''}>Grelha / Takeaway</option>
          <option value="Balcão" ${art.producao === 'Balcão' ? 'selected' : ''}>Balcão</option>
        </select>
      </div>
      <div class="form-group">
        <label>URL da Imagem</label>
        <input type="url" id="db-art-img" value="${art.image}">
      </div>
      <div class="form-group">
        <label>Descrição</label>
        <textarea id="db-art-desc">${art.description || ''}</textarea>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-art-dailyspecial" style="width:auto;" ${art.isDailySpecial ? 'checked' : ''}>
        <label for="db-art-dailyspecial">Definir como Prato do Dia (Destaque Promo)</label>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-art-visible-menu" style="width:auto;" ${art.visibleInMenu !== false ? 'checked' : ''}>
        <label for="db-art-visible-menu">${TRANSLATIONS[currentLang]['db_visible_in_menu'] || 'Aparecer no Menu Digital'}</label>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-art-visible-promo" style="width:auto;" ${art.visibleInPromo !== false ? 'checked' : ''}>
        <label for="db-art-visible-promo">${TRANSLATIONS[currentLang]['db_visible_in_promo'] || 'Aparecer no Ecrã Promocional (TV)'}</label>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-art-visible-kds" style="width:auto;" ${art.visibleInKDS !== false ? 'checked' : ''}>
        <label for="db-art-visible-kds">${TRANSLATIONS[currentLang]['db_visible_in_kds'] || 'Aparecer na Cozinha (KDS)'}</label>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-art-visible-takeaway" style="width:auto;" ${art.visibleInTakeaway !== false ? 'checked' : ''}>
        <label for="db-art-visible-takeaway">${TRANSLATIONS[currentLang]['db_visible_in_takeaway'] || 'Aparecer no Takeaway'}</label>
      </div>
      <div class="form-group">
        <label>${TRANSLATIONS[currentLang]['db_allergen_title'] || 'Alérgenos'} *</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; background:rgba(255,255,255,0.05); padding:10px; border-radius:4px;">
          <div style="display:flex; align-items:center; gap:6px; grid-column: 1 / span 2;">
            <input type="checkbox" id="db-art-allergen-none" style="width:auto;" ${!(art.allergens && art.allergens.length > 0) ? 'checked' : ''}>
            <label for="db-art-allergen-none" style="font-weight:bold; color:var(--success);">${TRANSLATIONS[currentLang]['db_allergen_none'] || 'Nenhum / Sem alérgenos'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-gluten" data-allergen="gluten" style="width:auto;" ${(art.allergens && art.allergens.includes('gluten')) ? 'checked' : ''}>
            <label for="db-art-allergen-gluten">🌾 ${TRANSLATIONS[currentLang]['db_allergen_gluten'] || 'Glúten'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-lactose" data-allergen="lactose" style="width:auto;" ${(art.allergens && art.allergens.includes('lactose')) ? 'checked' : ''}>
            <label for="db-art-allergen-lactose">🥛 ${TRANSLATIONS[currentLang]['db_allergen_lactose'] || 'Lactose'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-eggs" data-allergen="eggs" style="width:auto;" ${(art.allergens && art.allergens.includes('eggs')) ? 'checked' : ''}>
            <label for="db-art-allergen-eggs">🥚 ${TRANSLATIONS[currentLang]['db_allergen_eggs'] || 'Ovos'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-fish" data-allergen="fish" style="width:auto;" ${(art.allergens && art.allergens.includes('fish')) ? 'checked' : ''}>
            <label for="db-art-allergen-fish">🐟 ${TRANSLATIONS[currentLang]['db_allergen_fish'] || 'Peixe'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-peanuts" data-allergen="peanuts" style="width:auto;" ${(art.allergens && art.allergens.includes('peanuts')) ? 'checked' : ''}>
            <label for="db-art-allergen-peanuts">🥜 ${TRANSLATIONS[currentLang]['db_allergen_peanuts'] || 'Amendoins'}</label>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="checkbox" class="db-art-allergen-item" id="db-art-allergen-nuts" data-allergen="nuts" style="width:auto;" ${(art.allergens && art.allergens.includes('nuts')) ? 'checked' : ''}>
            <label for="db-art-allergen-nuts">🌰 ${TRANSLATIONS[currentLang]['db_allergen_nuts'] || 'Frutos Secos'}</label>
          </div>
        </div>
      </div>
    </form>
  `;

  // Setup allergen mutual exclusion toggles
  const chkNone = document.getElementById('db-art-allergen-none');
  const chkItems = document.querySelectorAll('.db-art-allergen-item');
  if (chkNone) {
    chkNone.addEventListener('change', (e) => {
      if (e.target.checked) {
        chkItems.forEach(item => item.checked = false);
      }
    });
    chkItems.forEach(item => {
      item.addEventListener('change', (e) => {
        if (e.target.checked) {
          chkNone.checked = false;
        }
      });
    });
  }

  const sellGlassCheck = document.getElementById('db-art-sell-glass');
  const priceGlassContainer = document.getElementById('db-art-price-glass-container');
  if (sellGlassCheck && priceGlassContainer) {
    sellGlassCheck.addEventListener('change', (e) => {
      priceGlassContainer.style.display = e.target.checked ? 'flex' : 'none';
    });
  }

  btnSave.onclick = () => {
    const name = document.getElementById('db-art-name').value;
    const price = parseFloat(document.getElementById('db-art-price').value);
    const sellBottle = document.getElementById('db-art-sell-bottle').checked;
    const sellGlass = document.getElementById('db-art-sell-glass').checked;
    const priceGlass = sellGlass ? (parseFloat(document.getElementById('db-art-price-glass').value) || 0) : 0;
    const vat = parseFloat(document.getElementById('db-art-vat').value);
    const category = document.getElementById('db-art-category').value;
    const producao = document.getElementById('db-art-producao').value;
    const image = document.getElementById('db-art-img').value;
    const desc = document.getElementById('db-art-desc').value;
    const special = document.getElementById('db-art-dailyspecial').checked;
    const visibleInMenu = document.getElementById('db-art-visible-menu').checked;
    const visibleInPromo = document.getElementById('db-art-visible-promo').checked;
    const visibleInKDS = document.getElementById('db-art-visible-kds').checked;
    const visibleInTakeaway = document.getElementById('db-art-visible-takeaway').checked;

    // Allergens
    const chkNoneVal = document.getElementById('db-art-allergen-none').checked;
    const allergens = [];
    if (!chkNoneVal) {
      document.querySelectorAll('.db-art-allergen-item').forEach(item => {
        if (item.checked) {
          allergens.push(item.getAttribute('data-allergen'));
        }
      });
    }

    if (!name || isNaN(price)) {
      showToast('Preencha os campos obrigatórios!', 'danger');
      return;
    }
    if (!sellBottle && !sellGlass) {
      showToast('Selecione pelo menos um formato de venda (Garrafa ou Copo)!', 'danger');
      return;
    }
    if (sellGlass && isNaN(priceGlass)) {
      showToast('Introduza o preço do copo!', 'danger');
      return;
    }
    if (!chkNoneVal && allergens.length === 0) {
      showToast(TRANSLATIONS[currentLang]['db_allergen_validation_error'] || 'Selecione pelo menos um alérgeno ou a opção \'Nenhum\'!', 'danger');
      return;
    }

    const artIdx = state.articles.findIndex(a => a.id === art.id);
    if (artIdx !== -1) {
      state.articles[artIdx] = {
        ...art,
        name,
        price,
        sellBottle,
        sellGlass,
        priceGlass,
        vatRate: vat,
        category,
        producao,
        image,
        description: desc,
        isDailySpecial: special,
        visibleInMenu,
        visibleInPromo,
        visibleInKDS,
        visibleInTakeaway,
        allergens
      };
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Artigo atualizado!', 'success');
    }
  };
}

function deleteArticle(art) {
  if (confirm(`Tem a certeza de que deseja eliminar o artigo "${art.name}"?`)) {
    state.articles = state.articles.filter(a => a.id !== art.id);
    saveState();
    renderDB();
    showToast('Artigo removido da base de dados.', 'warning');
  }
}

function editClient(cli) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  title.textContent = `Editar: ${cli.name}`;
  modal.classList.add('active');

  body.innerHTML = `
    <form id="db-form-client" style="display:flex; flex-direction:column; gap:12px;">
      <div class="form-group">
        <label>Nome Completo *</label>
        <input type="text" id="db-cli-name" value="${cli.name}" required>
      </div>
      <div class="form-group">
        <label>NIF / Contribuinte *</label>
        <input type="text" id="db-cli-nif" value="${cli.nif}" required pattern="[a-zA-Z0-9\\-]{5,15}" title="NIF/NRT deve conter de 5 a 15 caracteres alfanuméricos">
      </div>
      <div class="form-group">
        <label>Telefone</label>
        <input type="tel" id="db-cli-phone" value="${cli.phone || ''}">
      </div>
      <div class="form-group">
        <label>Pontos de Fidelidade</label>
        <input type="number" id="db-cli-points" value="${cli.points}">
      </div>
    </form>
  `;

  btnSave.onclick = () => {
    const cliIdx = state.clients.findIndex(c => c.id === cli.id);
    if (cliIdx !== -1) {
      state.clients[cliIdx] = {
        ...cli,
        name: document.getElementById('db-cli-name').value,
        nif: document.getElementById('db-cli-nif').value,
        phone: document.getElementById('db-cli-phone').value,
        points: parseInt(document.getElementById('db-cli-points').value) || 0
      };
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Cliente atualizado!', 'success');
    }
  };
}

function deleteClient(cli) {
  if (confirm(`Eliminar o registo do cliente "${cli.name}"?`)) {
    state.clients = state.clients.filter(c => c.id !== cli.id);
    saveState();
    renderDB();
    showToast('Cliente removido da base de dados.', 'warning');
  }
}

// ----------------------------------------------------
// MÓDULO: CONFIGURAÇÕES E DESENHO DE TICKET
// ----------------------------------------------------
function setupConfigListeners() {
  safeAddListener('cfg-restaurant-name', 'input', updateConfigState);
  safeAddListener('cfg-restaurant-nif', 'input', updateConfigState);
  safeAddListener('cfg-restaurant-address', 'input', updateConfigState);
  safeAddListener('cfg-restaurant-phone', 'input', updateConfigState);
  safeAddListener('cfg-restaurant-hours', 'input', updateConfigState);
  safeAddListener('cfg-staff-pin', 'input', updateConfigState);

  safeAddListener('cfg-tables-interior-count', 'change', updateTablesConfig);
  safeAddListener('cfg-tables-terrace-count', 'change', updateTablesConfig);
  
  safeAddListener('cfg-ticket-table-head', 'input', updateConfigState);
  safeAddListener('cfg-ticket-table-foot', 'input', updateConfigState);
  safeAddListener('cfg-ticket-takeaway-head', 'input', updateConfigState);
  safeAddListener('cfg-ticket-takeaway-foot', 'input', updateConfigState);
  safeAddListener('cfg-ticket-invoice-head', 'input', updateConfigState);
  safeAddListener('cfg-ticket-invoice-foot', 'input', updateConfigState);

  safeAddListener('cfg-btn-prev-table', 'click', () => switchTicketPreview('table'));
  safeAddListener('cfg-btn-prev-takeaway', 'click', () => switchTicketPreview('takeaway'));
  safeAddListener('cfg-btn-prev-invoice', 'click', () => switchTicketPreview('invoice'));

  safeAddListener('cfg-btn-qr-reserva', 'click', () => openQRViewerModal('reservas'));
  safeAddListener('cfg-btn-qr-pedidos', 'click', () => openQRViewerModal('pedidos'));

  // Standalone monitors and portal launch
  safeAddListener('cfg-btn-open-promo', 'click', () => window.open('publicidade.html', '_blank'));
  safeAddListener('cfg-btn-open-takeaway', 'click', () => window.open('takeaway.html', '_blank'));
  safeAddListener('cfg-btn-open-kds', 'click', () => window.open('kds.html', '_blank'));
  safeAddListener('cfg-btn-open-client', 'click', () => window.open('cliente.html', '_blank'));
}

function updateConfigState() {
  state.settings.restaurantName = document.getElementById('cfg-restaurant-name').value;
  state.settings.nif = document.getElementById('cfg-restaurant-nif').value;
  state.settings.address = document.getElementById('cfg-restaurant-address').value;
  state.settings.phone = document.getElementById('cfg-restaurant-phone').value;
  state.settings.operatingHours = document.getElementById('cfg-restaurant-hours').value;

  const staffPinEl = document.getElementById('cfg-staff-pin');
  if (staffPinEl) {
    state.settings.staffPin = staffPinEl.value;
  }

  state.settings.ticketTableConfig.header = document.getElementById('cfg-ticket-table-head').value;
  state.settings.ticketTableConfig.footer = document.getElementById('cfg-ticket-table-foot').value;
  
  state.settings.ticketTakeawayConfig.header = document.getElementById('cfg-ticket-takeaway-head').value;
  state.settings.ticketTakeawayConfig.footer = document.getElementById('cfg-ticket-takeaway-foot').value;

  state.settings.invoiceConfig.header = document.getElementById('cfg-ticket-invoice-head').value;
  state.settings.invoiceConfig.footer = document.getElementById('cfg-ticket-invoice-foot').value;

  saveState();
  renderTicketPreview();
}

function switchTicketPreview(type) {
  activeTicketPreviewType = type;
  document.getElementById('cfg-btn-prev-table').classList.toggle('active', type === 'table');
  document.getElementById('cfg-btn-prev-takeaway').classList.toggle('active', type === 'takeaway');
  document.getElementById('cfg-btn-prev-invoice').classList.toggle('active', type === 'invoice');
  renderTicketPreview();
}

function renderConfig() {
  const restName = document.getElementById('cfg-restaurant-name');
  if (!restName) return;
  // Preencher formulários com os dados do estado
  document.getElementById('cfg-restaurant-name').value = state.settings.restaurantName || '';
  document.getElementById('cfg-restaurant-nif').value = state.settings.nif || '';
  document.getElementById('cfg-restaurant-address').value = state.settings.address || '';
  document.getElementById('cfg-restaurant-phone').value = state.settings.phone || '';
  
  const restHours = document.getElementById('cfg-restaurant-hours');
  if (restHours) {
    restHours.value = state.settings.operatingHours || '';
  }

  const staffPinEl = document.getElementById('cfg-staff-pin');
  if (staffPinEl) {
    staffPinEl.value = state.settings.staffPin || '1234';
  }

  document.getElementById('cfg-ticket-table-head').value = state.settings.ticketTableConfig.header || '';
  document.getElementById('cfg-ticket-table-foot').value = state.settings.ticketTableConfig.footer || '';
  
  document.getElementById('cfg-ticket-takeaway-head').value = state.settings.ticketTakeawayConfig.header || '';
  document.getElementById('cfg-ticket-takeaway-foot').value = state.settings.ticketTakeawayConfig.footer || '';

  document.getElementById('cfg-ticket-invoice-head').value = state.settings.invoiceConfig.header || '';
  document.getElementById('cfg-ticket-invoice-foot').value = state.settings.invoiceConfig.footer || '';

  // Preencher mesas e esplanada
  const interiorCountEl = document.getElementById('cfg-tables-interior-count');
  if (interiorCountEl) {
    const interiorCount = state.tables.filter(t => t.name.startsWith('Mesa')).length;
    const terraceCount = state.tables.filter(t => t.name.startsWith('Terrassa')).length;
    
    interiorCountEl.value = interiorCount;
    document.getElementById('cfg-tables-terrace-count').value = terraceCount;
    
    const seatsContainer = document.getElementById('cfg-tables-seats-container');
    if (seatsContainer) {
      seatsContainer.innerHTML = state.tables.map(table => `
        <div style="display:flex; flex-direction:column; gap:4px; padding: 8px; background: var(--bg-body); border-radius: 6px; border: 1px solid var(--border-color); text-align: center;">
          <span style="font-size: 0.75rem; font-weight: bold; color: var(--text-main);">${table.name}</span>
          <input type="number" class="cfg-table-seats-input" data-table-id="${table.id}" value="${table.seats}" min="1" max="20" style="padding: 4px; width: 100%; border: 1px solid var(--border-color); background: var(--bg-panel); color: var(--text-main); border-radius: 4px; text-align: center; font-weight: bold;">
        </div>
      `).join('');
      
      // Adicionar ouvintes para quando mudar o número de lugares de uma mesa
      seatsContainer.querySelectorAll('.cfg-table-seats-input').forEach(input => {
        input.addEventListener('change', (e) => {
          const tableId = e.target.getAttribute('data-table-id');
          const seats = parseInt(e.target.value) || 4;
          const table = state.tables.find(t => t.id === tableId);
          if (table) {
            table.seats = seats;
            saveState();
            renderPOS(); // update POS view
          }
        });
      });
    }
  }

  renderTicketPreview();
}

function renderTicketPreview() {
  const container = document.getElementById('cfg-ticket-preview-container');
  container.innerHTML = '';

  const ticket = document.createElement('div');
  ticket.className = 'thermal-ticket';

  const now = new Date();
  const dateStr = now.toLocaleDateString('pt-PT');
  const timeStr = now.toLocaleTimeString('pt-PT', {hour:'2-digit', minute:'2-digit'});

  // Dados de teste para simulação do ticket (Andorra IGI 4.5%)
  const simulatedItems = [
    { name: 'Bacalhau à Braga', qty: 2, price: 22.50, vatRate: 4.5 },
    { name: 'Água das Pedras (0.33l)', qty: 1, price: 2.00, vatRate: 4.5 },
    { name: 'Mousse de Chocolate', qty: 2, price: 3.85, vatRate: 4.5 }
  ];
  const subtotal = 54.70;

  let headerText = '';
  let footerText = '';
  let titleRowHTML = '';

  if (activeTicketPreviewType === 'table') {
    headerText = state.settings.ticketTableConfig.header;
    footerText = state.settings.ticketTableConfig.footer;
    titleRowHTML = `
      <div class="ticket-details-row"><span>MESA: Mesa 3</span><span>ATEND: Staff</span></div>
      <div class="ticket-details-row"><span>REF: TB-982</span><span>PAX: 4</span></div>
    `;
  } else if (activeTicketPreviewType === 'takeaway') {
    headerText = state.settings.ticketTakeawayConfig.header;
    footerText = state.settings.ticketTakeawayConfig.footer;
    titleRowHTML = `
      <div class="ticket-details-row"><span>PEDIDO TAKEAWAY</span><span>Nº 124</span></div>
      <div class="ticket-details-row"><span>TIPO: Balcão</span><span>CLIENTE: Maria F.</span></div>
    `;
  } else {
    headerText = state.settings.invoiceConfig.header;
    footerText = state.settings.invoiceConfig.footer;
    titleRowHTML = `
      <div class="ticket-details-row"><span>FATURA SIMPLIFICADA</span><span>Nº FS/3482</span></div>
      <div class="ticket-details-row"><span>NIF CLIENTE: 234567890</span><span>METODO: Bizum</span></div>
    `;
  }

  let itemsHTML = '';
  simulatedItems.forEach(item => {
    const totalItem = item.qty * item.price;
    itemsHTML += `
      <div class="ticket-item-row">
        <div>
          <div class="ticket-item-name">${item.name}</div>
          <div class="ticket-item-price-calc">${item.qty}x ${item.price.toFixed(2)} [IVA ${item.vatRate}%]</div>
        </div>
        <div class="ticket-item-total">${totalItem.toFixed(2)}</div>
      </div>
    `;
  });

  // Tabela IVA
  let vatTableHTML = '';
  if (activeTicketPreviewType === 'invoice') {
    vatTableHTML = `
      <div class="ticket-divider"></div>
      <table class="ticket-vat-table">
        <thead>
          <tr>
            <th>Taxa</th>
            <th>Base</th>
            <th>Valor IGI</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>4.5%</td><td>${(subtotal * 100 / 104.5).toFixed(2)}</td><td>${(subtotal * 4.5 / 104.5).toFixed(2)}</td><td>${subtotal.toFixed(2)}</td></tr>
        </tbody>
      </table>
    `;
  }

  // Código QR de verificação de Andorra em faturas simplificadas
  let qrCodeHTML = '';
  if (activeTicketPreviewType === 'invoice') {
    const qrUrl = QRCodeHelper.getQRUrl('https://www.portucale.ad/verify?sim=1', 80);
    qrCodeHTML = `
      <div class="ticket-qr-sim">
        <img src="${qrUrl}" alt="Verify QR Code">
        <span>Verificació de Factura - Govern d'Andorra</span>
      </div>
    `;
  }

  const logoHTML = `
    <div class="ticket-logo" style="text-align: center; margin-bottom: 8px;">
      <svg width="40" height="40" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" style="display: inline-block;">
        <path d="M50 5 C25 5 15 20 15 45 C15 75 50 95 50 95 C50 95 85 75 85 45 C85 20 75 5 50 5Z" fill="#0077B6"></path>
        <circle cx="50" cy="30" r="5" fill="white"></circle>
        <circle cx="35" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="45" r="5" fill="white"></circle>
        <circle cx="65" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="60" r="5" fill="white"></circle>
      </svg>
    </div>
  `;

  ticket.innerHTML = `
    ${logoHTML}
    <div class="ticket-header">${headerText}</div>
    <div class="ticket-divider"></div>
    <div class="ticket-details-grid">
      ${titleRowHTML}
      <div class="ticket-details-row"><span>DATA: ${dateStr}</span><span>HORA: ${timeStr}</span></div>
    </div>
    <div class="ticket-divider"></div>
    <div class="ticket-items">
      ${itemsHTML}
    </div>
    <div class="ticket-divider"></div>
    <div class="ticket-totals-section">
      <div class="ticket-totals-row">
        <span>SUBTOTAL (amb IGI incl.):</span>
        <span>${subtotal.toFixed(2)} ${state.settings.currency}</span>
      </div>
      <div class="ticket-totals-row grand-total">
        <span>TOTAL A PAGAR:</span>
        <span>${subtotal.toFixed(2)} ${state.settings.currency}</span>
      </div>
    </div>
    ${vatTableHTML}
    <div class="ticket-divider"></div>
    <div class="ticket-footer">${footerText}</div>
    ${qrCodeHTML}
  `;

  container.appendChild(ticket);
}

// Pop-up do Visualizador de Código QR Dinâmico para Clientes
function openQRViewerModal(mode) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  // Esconder botão Guardar no visualizador de QR Code
  btnSave.style.display = 'none';
  modal.classList.add('active');

  // Construir o link dinâmico funcional para o cliente testar na mesma máquina
  const targetUrl = `${window.location.origin}${window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/'))}/cliente.html?mode=${mode}`;
  const qrImgUrl = QRCodeHelper.getQRUrl(targetUrl, 250);

  if (mode === 'reservas') {
    title.textContent = 'Código QR para Reservas Online';
    body.innerHTML = `
      <div class="qr-modal-body">
        <p style="font-size:0.85rem; color:var(--text-muted);">Disponibilize este código na ementa ou balcão para que os clientes efetuem reservas através dos seus smartphones.</p>
        <div class="qr-modal-image-wrapper">
          <img src="${qrImgUrl}" alt="Código QR Reservas">
        </div>
        <a href="${targetUrl}" target="_blank" style="color:var(--primary); font-size:0.85rem; font-weight:600; text-decoration:underline;">Abrir Link no Navegador</a>
      </div>
    `;
  } else {
    title.textContent = 'Código QR para Pedidos Online (Takeaway)';
    body.innerHTML = `
      <div class="qr-modal-body">
        <p style="font-size:0.85rem; color:var(--text-muted);">Cole este código QR na esplanada ou na porta do estabelecimento para acesso imediato ao menu digital e submissão de pedidos rápidos.</p>
        <div class="qr-modal-image-wrapper">
          <img src="${qrImgUrl}" alt="Código QR Pedidos">
        </div>
        <a href="${targetUrl}" target="_blank" style="color:var(--primary); font-size:0.85rem; font-weight:600; text-decoration:underline;">Abrir Link no Navegador</a>
      </div>
    `;
  }

  // Restaurar comportamento ao fechar modal
  modal.querySelector('.btn-close').addEventListener('click', () => {
    btnSave.style.display = 'inline-block';
  });
  modal.querySelector('.btn-secondary').addEventListener('click', () => {
    btnSave.style.display = 'inline-block';
  });
}

function renderPOSQRShortcut() {
  const container = document.getElementById('pos-qr-shortcut-container');
  if (!container) return;
  
  // Construir o link dinâmico funcional para o cliente testar na mesma máquina
  const targetUrl = `${window.location.origin}${window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/'))}/cliente.html?mode=pedidos`;
  const qrImgUrl = QRCodeHelper.getQRUrl(targetUrl, 100);
  
  container.innerHTML = `<img src="${qrImgUrl}" alt="Código QR Pedidos" style="width: 100%; height: 100%; object-fit: contain;">`;
  
  container.addEventListener('click', () => {
    openQRViewerModal('pedidos');
  });
}

// ----------------------------------------------------
// MÓDULO: RELATÓRIOS E REGISTOS DE VENDAS
// ----------------------------------------------------
function renderReports() {
  const repTotal = document.getElementById('rep-total-billing');
  if (!repTotal) return;
  const sales = state.sales || [];
  
  // Separar Vendas
  const salesRestaurante = sales.filter(s => s.type === 'restaurant');
  const salesTakeaway = sales.filter(s => s.type === 'takeaway');

  // Faturações totais
  const billingTotal = sales.reduce((sum, s) => sum + s.total, 0);
  const billingRestaurante = salesRestaurante.reduce((sum, s) => sum + s.total, 0);
  const billingTakeaway = salesTakeaway.reduce((sum, s) => sum + s.total, 0);

  // Preencher Painéis de Dados
  const elTotalBilling = document.getElementById('rep-total-billing');
  if (elTotalBilling) elTotalBilling.textContent = `${billingTotal.toFixed(2)} ${state.settings.currency}`;
  
  const elTotalOrders = document.getElementById('rep-total-orders');
  if (elTotalOrders) elTotalOrders.textContent = sales.length;

  const elRestBilling = document.getElementById('rep-rest-billing');
  if (elRestBilling) elRestBilling.textContent = `${billingRestaurante.toFixed(2)} ${state.settings.currency}`;

  const elRestCount = document.getElementById('rep-rest-count');
  if (elRestCount) elRestCount.textContent = `${salesRestaurante.length} pedidos`;

  const elTakeBilling = document.getElementById('rep-take-billing');
  if (elTakeBilling) elTakeBilling.textContent = `${billingTakeaway.toFixed(2)} ${state.settings.currency}`;

  const elTakeCount = document.getElementById('rep-take-count');
  if (elTakeCount) elTakeCount.textContent = `${salesTakeaway.length} pedidos`;

  const elAvgTicket = document.getElementById('rep-avg-ticket');
  if (elAvgTicket) {
    const avgTicket = sales.length > 0 ? billingTotal / sales.length : 0;
    elAvgTicket.textContent = `${avgTicket.toFixed(2)} ${state.settings.currency}`;
  }

  // 1. Gráficos de Vendas (Barras CSS Puro)
  const chartSalesContainer = document.getElementById('rep-chart-sales-compare');
  chartSalesContainer.innerHTML = '';

  const maxBilling = Math.max(billingRestaurante, billingTakeaway, 100); // 100 como base mínima
  const pctRest = (billingRestaurante / maxBilling) * 100;
  const pctTake = (billingTakeaway / maxBilling) * 100;

  chartSalesContainer.innerHTML = `
    <div class="pure-css-bar-chart">
      <div class="chart-bar-row bar-restaurante">
        <span class="bar-label">Sala/Restaurante</span>
        <div class="bar-container">
          <div class="bar-fill" style="width: ${pctRest}%"></div>
        </div>
        <span class="bar-value">${billingRestaurante.toFixed(2)} ${state.settings.currency}</span>
      </div>
      <div class="chart-bar-row bar-takeaway">
        <span class="bar-label">Takeaway</span>
        <div class="bar-container">
          <div class="bar-fill" style="width: ${pctTake}%"></div>
        </div>
        <span class="bar-value">${billingTakeaway.toFixed(2)} ${state.settings.currency}</span>
      </div>
    </div>
  `;

  // 2. Artigos Mais Vendidos (Contar a partir das vendas)
  const articleSalesCount = {};
  sales.forEach(sale => {
    (sale.items || []).forEach(item => {
      if (articleSalesCount[item.name]) {
        articleSalesCount[item.name] += item.qty;
      } else {
        articleSalesCount[item.name] = item.qty;
      }
    });
  });

  // Ordenar e obter top 5
  const topArticles = Object.entries(articleSalesCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const topArtsContainer = document.getElementById('rep-chart-top-articles');
  topArtsContainer.innerHTML = '';

  if (topArticles.length === 0) {
    topArtsContainer.innerHTML = '<div style="font-size:0.8rem; color:var(--text-muted); text-align:center;">Ainda sem dados de vendas.</div>';
  } else {
    const maxQty = Math.max(...topArticles.map(a => a[1]), 1);
    
    let topHTML = '<div class="pure-css-bar-chart">';
    topArticles.forEach(([name, qty]) => {
      const pct = (qty / maxQty) * 100;
      topHTML += `
        <div class="chart-bar-row bar-restaurante">
          <span class="bar-label" title="${name}">${name}</span>
          <div class="bar-container">
            <div class="bar-fill" style="width: ${pct}%; background:var(--primary);"></div>
          </div>
          <span class="bar-value">${qty} un.</span>
        </div>
      `;
    });
    topHTML += '</div>';
    topArtsContainer.innerHTML = topHTML;
  }

  // 3. Tabela de Registos de Faturação Recentes
  const salesTableBody = document.getElementById('rep-sales-table-body');
  salesTableBody.innerHTML = '';

  if (sales.length === 0) {
    salesTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Nenhum registo de venda encontrado.</td></tr>';
  } else {
    // Mostrar mais recentes primeiro
    [...sales].reverse().slice(0, 8).forEach(sale => {
      const tr = document.createElement('tr');
      const time = new Date(sale.date).toLocaleDateString('pt-PT') + ' ' + new Date(sale.date).toLocaleTimeString('pt-PT', {hour:'2-digit', minute:'2-digit'});
      const typeLabel = sale.type === 'restaurant' ? 'Sala/Mesa 🍽️' : 'Takeaway 🥡';
      
      tr.innerHTML = `
        <td><strong>${time}</strong></td>
        <td>${typeLabel}</td>
        <td>${sale.clientName} (NIF: ${sale.clientNif})</td>
        <td>${sale.paymentMethod || 'Dinheiro'}</td>
        <td style="font-family:var(--font-mono); font-weight:700; color:var(--success);">${sale.total.toFixed(2)} ${state.settings.currency}</td>
        <td><button class="db-btn-action" title="Reimprimir Ticket" style="font-size:0.9rem;">🖨️</button></td>
      `;

      tr.querySelector('button').addEventListener('click', () => reprintSaleTicket(sale));
      salesTableBody.appendChild(tr);
    });
  }
}

function reprintSaleTicket(sale) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  btnSave.style.display = 'none';
  title.textContent = 'Visualizador de Fatura';
  modal.classList.add('active');

  const ticket = document.createElement('div');
  ticket.className = 'thermal-ticket';

  const time = new Date(sale.date).toLocaleDateString('pt-PT') + ' ' + new Date(sale.date).toLocaleTimeString('pt-PT', {hour:'2-digit', minute:'2-digit'});
  
  let itemsHTML = '';
  (sale.items || []).forEach(item => {
    const totalItem = item.qty * item.price;
    itemsHTML += `
      <div class="ticket-item-row">
        <div>
          <div class="ticket-item-name">${item.name}</div>
          <div class="ticket-item-price-calc">${item.qty}x ${item.price.toFixed(2)} [IVA ${item.vatRate}%]</div>
        </div>
        <div class="ticket-item-total">${totalItem.toFixed(2)}</div>
      </div>
    `;
  });

  const qrUrl = QRCodeHelper.getQRUrl('https://www.portucale.ad/verify?id=' + sale.id, 80);

  const logoHTML = `
    <div class="ticket-logo" style="text-align: center; margin-bottom: 8px;">
      <svg width="40" height="40" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" style="display: inline-block;">
        <path d="M50 5 C25 5 15 20 15 45 C15 75 50 95 50 95 C50 95 85 75 85 45 C85 20 75 5 50 5Z" fill="#0077B6"></path>
        <circle cx="50" cy="30" r="5" fill="white"></circle>
        <circle cx="35" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="45" r="5" fill="white"></circle>
        <circle cx="65" cy="45" r="5" fill="white"></circle>
        <circle cx="50" cy="60" r="5" fill="white"></circle>
      </svg>
    </div>
  `;

  ticket.innerHTML = `
    ${logoHTML}
    <div class="ticket-header">${state.settings.invoiceConfig.header}</div>
    <div class="ticket-divider"></div>
    <div class="ticket-details-grid">
      <div class="ticket-details-row"><span>FATURA SIMPLIFICADA</span><span>Nº FS/${sale.id.split('-')[1]}</span></div>
      <div class="ticket-details-row"><span>CLIENTE: ${sale.clientName}</span><span>NIF: ${sale.clientNif}</span></div>
      <div class="ticket-details-row"><span>MÉTODO: ${sale.paymentMethod}</span><span>DATA: ${time}</span></div>
    </div>
    <div class="ticket-divider"></div>
    <div class="ticket-items">
      ${itemsHTML}
    </div>
    <div class="ticket-divider"></div>
    <div class="ticket-totals-section">
      <div class="ticket-totals-row">
        <span>SUBTOTAL:</span>
        <span>${sale.subtotal.toFixed(2)} ${state.settings.currency}</span>
      </div>
      ${sale.discount > 0 ? `<div class="ticket-totals-row"><span>DESCONTO:</span><span>-${sale.discount.toFixed(2)} ${state.settings.currency}</span></div>` : ''}
      <div class="ticket-totals-row grand-total">
        <span>TOTAL PAGO:</span>
        <span>${sale.total.toFixed(2)} ${state.settings.currency}</span>
      </div>
    </div>
    <div class="ticket-divider"></div>
    <table class="ticket-vat-table">
      <thead>
        <tr><th>Taxa</th><th>Base</th><th>Valor IGI</th><th>Total</th></tr>
      </thead>
      <tbody>
        <tr><td>4.5%</td><td>${(sale.total * 100 / 104.5).toFixed(2)}</td><td>${(sale.total * 4.5 / 104.5).toFixed(2)}</td><td>${sale.total.toFixed(2)}</td></tr>
      </tbody>
    </table>
    <div class="ticket-divider"></div>
    <div class="ticket-footer">${state.settings.invoiceConfig.footer}</div>
    <div class="ticket-qr-sim">
      <img src="${qrUrl}" alt="Verify QR Code">
      <span>Verificació de Factura - Govern d'Andorra</span>
    </div>
  `;

  body.innerHTML = '';
  body.appendChild(ticket);

  // Adicionar botão de impressão dinamicamente
  const footer = modal.querySelector('.modal-footer');
  let btnPrint = footer.querySelector('.btn-modal-print');
  if (!btnPrint) {
    btnPrint = document.createElement('button');
    btnPrint.className = 'btn-modal btn-primary btn-modal-print';
    btnPrint.style.backgroundColor = 'var(--primary)';
    btnPrint.style.marginRight = 'auto';
    btnPrint.innerHTML = '🖨️ Imprimir';
    btnPrint.addEventListener('click', () => {
      window.print();
    });
    footer.appendChild(btnPrint);
  }
  btnPrint.style.display = 'inline-block';
}

// ----------------------------------------------------
// MÓDULO: MODAL DO CARRINHO E SELEÇÃO DE CLIENTE (POS)
// ----------------------------------------------------
function setupModalListeners() {
  const modal = document.getElementById('common-modal');
  if (modal) {
    const btnClose = modal.querySelector('.btn-close');
    const btnSec = modal.querySelector('.btn-secondary');
    if (btnClose) btnClose.addEventListener('click', () => modal.classList.remove('active'));
    if (btnSec) btnSec.addEventListener('click', () => modal.classList.remove('active'));

    // Reset visibility of custom buttons and restore defaults when modal is closed
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.attributeName === 'class') {
            const isActive = modal.classList.contains('active');
            if (!isActive) {
              const btnPrint = modal.querySelector('.btn-modal-print');
              if (btnPrint) {
                btnPrint.style.display = 'none';
              }
              const btnSave = document.getElementById('modal-btn-save');
              if (btnSave) {
                btnSave.style.display = 'inline-block';
              }
            }
          }
        });
      });
      observer.observe(modal, { attributes: true });
    }
  }
}

function openClientSelectModal() {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  title.textContent = 'Associar Cliente ao Pedido';
  modal.classList.add('active');

  let listHTML = `
    <div class="form-group" style="margin-bottom:15px;">
      <label>Procurar Cliente por NIF ou Nome</label>
      <input type="text" id="modal-cli-search" placeholder="Escreva para pesquisar...">
    </div>
    <div style="display:flex; flex-direction:column; gap:8px; max-height:220px; overflow-y:auto;" id="modal-cli-list">
    </div>
  `;

  body.innerHTML = listHTML;

  const renderList = (searchVal = '') => {
    const listDiv = document.getElementById('modal-cli-list');
    listDiv.innerHTML = '';

    const filtered = state.clients.filter(c => c.name.toLowerCase().includes(searchVal) || c.nif.includes(searchVal));

    filtered.forEach(cli => {
      const card = document.createElement('div');
      card.className = `payment-method-card ${selectedClientForCart === cli.id ? 'active' : ''}`;
      card.style.display = 'flex';
      card.style.justifyContent = 'space-between';
      card.style.alignItems = 'center';
      card.style.padding = '12px';
      
      card.innerHTML = `
        <div style="text-align:left;">
          <div style="font-weight:bold;">${cli.name}</div>
          <div style="font-size:0.75rem; color:var(--text-muted);">NIF: ${cli.nif} ${cli.phone ? `• Tel: ${cli.phone}` : ''}</div>
        </div>
        <div>${cli.points} pts</div>
      `;

      card.addEventListener('click', () => {
        selectedClientForCart = cli.id;
        syncCartWithActiveTable();
        modal.classList.remove('active');
        renderPOSCart();
        showToast(`Cliente "${cli.name}" associado ao pedido!`, 'success');
      });

      listDiv.appendChild(card);
    });
  };

  renderList();

  document.getElementById('modal-cli-search').addEventListener('input', (e) => {
    renderList(e.target.value.toLowerCase());
  });

  // Botão guardar desnecessário aqui, fecho direto por clique no card
  btnSave.style.display = 'none';
  modal.querySelector('.btn-close').addEventListener('click', () => btnSave.style.display = 'inline-block');
  modal.querySelector('.btn-secondary').addEventListener('click', () => btnSave.style.display = 'inline-block');
}

// Modal de Checkout / Recebimento de Venda
let activePaymentMethod = 'Multibanco';
let checkoutDiscount = 0; // percentagem ou valor direto? vamos usar valor fixo em EUR

function openCheckoutModal() {
  if (currentCart.length === 0) {
    showToast('Adicione artigos para faturar!', 'warning');
    return;
  }

  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  title.textContent = 'Finalizar e Emitir Fatura';
  btnSave.textContent = 'Confirmar Fatura (Emitir)';
  modal.classList.add('active');

  const cartTotal = currentCart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  activePaymentMethod = 'Multibanco';
  checkoutDiscount = 0;

  const renderCheckoutBody = () => {
    const finalToPay = Math.max(cartTotal - checkoutDiscount, 0);

    body.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:15px;">
        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-input); padding:15px; border-radius:10px; border:1px solid var(--border-color);">
          <div style="font-family:var(--font-title); font-size:1.1rem; color:var(--text-muted);">Total Bruto:</div>
          <div style="font-family:var(--font-title); font-size:1.3rem; font-weight:700;">${cartTotal.toFixed(2)} ${state.settings.currency}</div>
        </div>
        
        <div>
          <label style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:600; margin-bottom:5px; display:block;">Método de Pagamento</label>
          <div class="payment-grid">
            <div class="payment-method-card ${activePaymentMethod === 'Multibanco' ? 'active' : ''}" data-method="Multibanco">💳 Multibanco</div>
            <div class="payment-method-card ${activePaymentMethod === 'Dinheiro' ? 'active' : ''}" data-method="Dinheiro">💵 Dinheiro</div>
            <div class="payment-method-card ${activePaymentMethod === 'Bizum' ? 'active' : ''}" data-method="Bizum">📱 Bizum</div>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 120px; gap:10px; align-items:end;">
          <div class="form-group">
            <label>Desconto Direto (${state.settings.currency})</label>
            <input type="number" step="0.5" id="checkout-discount-input" value="${checkoutDiscount}" style="font-size:1.1rem; font-weight:bold; font-family:var(--font-mono);">
          </div>
          <button id="btn-apply-disc" class="phone-btn-submit" style="margin-top:0; padding:10px;">Aplicar</button>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.25); padding:15px; border-radius:10px; margin-top:5px;">
          <div style="font-family:var(--font-title); font-size:1.2rem; font-weight:700; color:var(--success);">Valor Final Pago:</div>
          <div style="font-family:var(--font-title); font-size:1.6rem; font-weight:800; color:var(--success);">${finalToPay.toFixed(2)} ${state.settings.currency}</div>
        </div>
      </div>
    `;

    // Eventos de clique nos métodos de pagamento
    body.querySelectorAll('.payment-method-card').forEach(card => {
      card.addEventListener('click', () => {
        activePaymentMethod = card.dataset.method;
        renderCheckoutBody();
      });
    });

    document.getElementById('btn-apply-disc').addEventListener('click', () => {
      const val = parseFloat(document.getElementById('checkout-discount-input').value) || 0;
      if (val >= 0 && val <= cartTotal) {
        checkoutDiscount = val;
        renderCheckoutBody();
        showToast('Desconto aplicado com sucesso!', 'success');
      } else {
        showToast('Desconto inválido.', 'danger');
      }
    });
  };

  renderCheckoutBody();

  btnSave.onclick = () => {
    // Finalizar venda e guardar no histórico
    const finalToPay = Math.max(cartTotal - checkoutDiscount, 0);
    const client = state.clients.find(c => c.id === selectedClientForCart) || state.clients[0];
    
    // Registar na contabilidade
    const saleId = 'sale-' + Date.now();
    const newSale = {
      id: saleId,
      date: new Date().toISOString(),
      type: currentPOSMode,
      tableName: currentPOSMode === 'restaurant' ? (currentSelectedTable ? currentSelectedTable.name : 'Esplanada') : 'Takeaway Balcão',
      items: currentCart,
      subtotal: cartTotal,
      discount: checkoutDiscount,
      total: finalToPay,
      vatAmount: finalToPay * 4.5 / 104.5, // IGI Andorra 4.5%
      paymentMethod: activePaymentMethod,
      clientName: client.name,
      clientNif: client.nif,
      takeawayDetails: currentPOSMode === 'takeaway' && currentTakeawayDetails ? { ...currentTakeawayDetails } : undefined
    };

    state.sales.push(newSale);

    // Se veio de um takeaway importado ou editado, concluir o pedido no takeaway monitor
    if (currentImportedOrderId || currentEditingOrderId) {
      const targetId = currentImportedOrderId || currentEditingOrderId;
      const tOrder = state.orders.find(o => o.id === targetId);
      if (tOrder) {
        tOrder.items = currentCart.map(i => ({ ...i, completed: true }));
        tOrder.status = 'delivered';
        tOrder.clientId = selectedClientForCart;
        tOrder.clientName = client.name;
        tOrder.clientNif = client.nif;
        if (currentPOSMode === 'takeaway' && currentTakeawayDetails) {
          tOrder.takeawayDetails = { ...currentTakeawayDetails };
        }
      }
      currentImportedOrderId = null;
      currentEditingOrderId = null;
    }

    // Dar pontos de fidelidade ao cliente (1 ponto por cada 2 EUR gastos)
    if (client.id !== 'cli-consumidor') {
      const earnedPoints = Math.floor(finalToPay / 2);
      client.points += earnedPoints;
    }

    // Se for mesa de restaurante, libertar a mesa
    if (currentPOSMode === 'restaurant' && currentSelectedTable) {
      const tableIndex = state.tables.findIndex(t => t.id === currentSelectedTable.id);
      if (tableIndex !== -1) {
        state.tables[tableIndex].status = 'free';
        state.tables[tableIndex].currentOrder = null;
      }
      currentSelectedTable = null;
    } else {
      // Limpar rascunho takeaway
      localStorage.removeItem('draft_takeaway_cart');
    }

    currentCart = [];
    selectedClientForCart = 'cli-consumidor';
    currentTakeawayDetails = null;
    
    saveState();
    modal.classList.remove('active');
    renderPOS();
    
    showToast('Fatura emitida e venda registada com sucesso!', 'success');
    
    // Abrir pré-visualização do recibo simulado para impressão imediata
    setTimeout(() => {
      reprintSaleTicket(newSale);
    }, 500);
  };
}

// ----------------------------------------------------
// MÓDULO ADICIONAL: AJUDANTES E OPERAÇÕES CRUD BD
// ----------------------------------------------------
function formatDateTime(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hrs = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hrs}:${mins}`;
}

function calculateDuration(inStr, outStr) {
  if (!inStr) return '-';
  const start = new Date(inStr);
  const end = outStr ? new Date(outStr) : new Date();
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return '-';
  const diffMs = end - start;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return `${hrs}h ${mins}m`;
}

function quickClockInOut(employeeId) {
  const emp = (state.employees || []).find(e => e.id === employeeId);
  if (!emp) {
    showToast('Funcionário não encontrado!', 'danger');
    return;
  }

  const activeLog = (state.timeLogs || []).find(l => l.employeeId === employeeId && !l.clockOut);

  if (activeLog) {
    activeLog.clockOut = new Date().toISOString();
    saveState();
    renderDBTable();
    showToast(`Saída registada para ${emp.name}!`, 'success');
  } else {
    const newLog = {
      id: 'log-' + Date.now(),
      employeeId: employeeId,
      clockIn: new Date().toISOString(),
      clockOut: null
    };
    if (!state.timeLogs) state.timeLogs = [];
    state.timeLogs.push(newLog);
    saveState();
    renderDBTable();
    showToast(`Entrada registada para ${emp.name}!`, 'success');
  }
}

function deleteReservation(res) {
  const confirmMsg = currentLang === 'pt' ? `Tem a certeza de que deseja eliminar a reserva de "${res.clientName}"?` :
                     (currentLang === 'ca' ? `Segur que voleu eliminar la reserva de "${res.clientName}"?` :
                     `¿Está seguro de que deseja eliminar la reserva de "${res.clientName}"?`);
  const toastMsg = currentLang === 'pt' ? 'Reserva eliminada da base de dados.' :
                   (currentLang === 'ca' ? 'Reserva eliminada de la base de dades.' :
                   'Reserva eliminada de la base de datos.');

  if (confirm(confirmMsg)) {
    state.reservations = (state.reservations || []).filter(r => r.id !== res.id);
    saveState();
    renderDBTable();
    showToast(toastMsg, 'warning');
  }
}

function editReservation(res) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  btnSave.style.display = 'block';
  title.textContent = currentLang === 'pt' ? `Editar Reserva: ${res.clientName}` :
                      (currentLang === 'ca' ? `Editar Reserva: ${res.clientName}` :
                      `Editar Reserva: ${res.clientName}`);
  modal.classList.add('active');

  body.innerHTML = `
    <form id="db-form-reservation" style="display:flex; flex-direction:column; gap:12px;">
      <div class="form-group">
        <label>Nome do Cliente *</label>
        <input type="text" id="db-res-name" value="${res.clientName}" required>
      </div>
      <div class="form-group">
        <label>Contacto Telefónico *</label>
        <input type="tel" id="db-res-phone" value="${res.phone}" required>
      </div>
      <div class="config-row-2col">
        <div class="form-group">
          <label>Data *</label>
          <input type="date" id="db-res-date" value="${res.date}" required>
        </div>
        <div class="form-group">
          <label>Hora *</label>
          <input type="time" id="db-res-time" value="${res.time}" required>
        </div>
      </div>
      <div class="config-row-2col">
        <div class="form-group">
          <label>Nº Pessoas (Pax) *</label>
          <input type="number" id="db-res-guests" min="1" value="${res.guests}" required>
        </div>
        <div class="form-group">
          <label>Mesa *</label>
          <select id="db-res-table">
            <option value="">-- Sem Mesa --</option>
            ${state.tables.map(t => `<option value="${t.id}" ${res.tableId === t.id ? 'selected' : ''}>${t.name} (${t.seats} Pax)</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>Estado</label>
        <select id="db-res-status">
          <option value="confirmed" ${res.status === 'confirmed' ? 'selected' : ''}>Confirmada</option>
          <option value="pending" ${res.status === 'pending' ? 'selected' : ''}>Pendente</option>
          <option value="cancelled" ${res.status === 'cancelled' ? 'selected' : ''}>Cancelada</option>
        </select>
      </div>
    </form>
  `;

  btnSave.onclick = () => {
    const clientName = document.getElementById('db-res-name').value;
    const phone = document.getElementById('db-res-phone').value;
    const date = document.getElementById('db-res-date').value;
    const time = document.getElementById('db-res-time').value;
    const guests = parseInt(document.getElementById('db-res-guests').value);
    const tableId = document.getElementById('db-res-table').value;
    const status = document.getElementById('db-res-status').value;

    if (!clientName || !phone || !date || !time || isNaN(guests)) {
      showToast('Preencha os campos obrigatórios!', 'danger');
      return;
    }

    const idx = state.reservations.findIndex(r => r.id === res.id);
    if (idx !== -1) {
      state.reservations[idx] = {
        ...res,
        clientName,
        phone,
        date,
        time,
        guests,
        tableId,
        status
      };
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Reserva atualizada!', 'success');
    }
  };
}

function deleteEmployee(emp) {
  const confirmMsg = currentLang === 'pt' ? `Tem a certeza de que deseja eliminar o funcionário "${emp.name}"?` :
                     (currentLang === 'ca' ? `Segur que voleu eliminar l'empleat "${emp.name}"?` :
                     `¿Está seguro de que deseja eliminar al empleado "${emp.name}"?`);
  const toastMsg = currentLang === 'pt' ? 'Funcionário removido da base de dados.' :
                   (currentLang === 'ca' ? 'Empleat eliminat de la base de dades.' :
                   'Empleado eliminado de la base de datos.');

  if (confirm(confirmMsg)) {
    state.employees = (state.employees || []).filter(e => e.id !== emp.id);
    saveState();
    renderDBTable();
    showToast(toastMsg, 'warning');
  }
}

function editEmployee(emp) {
  const modal = document.getElementById('common-modal');
  const title = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  const btnSave = document.getElementById('modal-btn-save');

  btnSave.style.display = 'block';
  title.textContent = currentLang === 'pt' ? `Editar Funcionário: ${emp.name}` :
                      (currentLang === 'ca' ? `Editar Empleat: ${emp.name}` :
                      `Editar Empleado: ${emp.name}`);
  modal.classList.add('active');

  body.innerHTML = `
    <form id="db-form-employee" style="display:flex; flex-direction:column; gap:12px;">
      <div class="form-group">
        <label>Nome Completo *</label>
        <input type="text" id="db-emp-name" value="${emp.name}" required>
      </div>
      <div class="form-group">
        <label>Cargo / Função *</label>
        <input type="text" id="db-emp-role" value="${emp.role}" required>
      </div>
      <div class="form-group">
        <label>PIN de Acesso (4 dígitos) *</label>
        <input type="text" id="db-emp-pin" value="${emp.pin}" maxlength="4" pattern="\\d{4}" required>
      </div>
      <div class="form-group" style="flex-direction:row; gap:10px; align-items:center;">
        <input type="checkbox" id="db-emp-active" style="width:auto;" ${emp.active ? 'checked' : ''}>
        <label for="db-emp-active">Funcionário Ativo</label>
      </div>
    </form>
  `;

  btnSave.onclick = () => {
    const name = document.getElementById('db-emp-name').value;
    const role = document.getElementById('db-emp-role').value;
    const pin = document.getElementById('db-emp-pin').value;
    const active = document.getElementById('db-emp-active').checked;

    if (!name || !role || !pin) {
      showToast('Preencha os campos obrigatórios!', 'danger');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      showToast('O PIN deve conter exatamente 4 dígitos numéricos!', 'danger');
      return;
    }

    const pinExists = (state.employees || []).some(e => e.pin === pin && e.id !== emp.id);
    if (pinExists) {
      showToast('Este PIN já está atribuído a outro funcionário!', 'danger');
      return;
    }

    const idx = state.employees.findIndex(e => e.id === emp.id);
    if (idx !== -1) {
      state.employees[idx] = {
        ...emp,
        name,
        role,
        pin,
        active
      };
      saveState();
      modal.classList.remove('active');
      renderDB();
      showToast('Funcionário atualizado!', 'success');
    }
  };
}

// Mesas e Esplanada
function updateTablesConfig() {
  const interiorInput = document.getElementById('cfg-tables-interior-count');
  const terraceInput = document.getElementById('cfg-tables-terrace-count');
  if (!interiorInput || !terraceInput) return;

  const N = parseInt(interiorInput.value) || 0;
  const M = parseInt(terraceInput.value) || 0;

  const currentInterior = state.tables.filter(t => t.name.startsWith('Mesa'));
  const currentTerrace = state.tables.filter(t => t.name.startsWith('Terrassa'));
  const currentBalcao = state.tables.filter(t => t.name.startsWith('Balcão') || t.name.startsWith('Balcao'));

  // Ajustar interior
  if (N > currentInterior.length) {
    for (let i = currentInterior.length + 1; i <= N; i++) {
      currentInterior.push({
        id: `tab-${i}`,
        name: `Mesa ${i}`,
        seats: 4,
        status: 'free',
        currentOrder: null
      });
    }
  } else if (N < currentInterior.length) {
    currentInterior.splice(N);
  }

  // Ajustar esplanada
  if (M > currentTerrace.length) {
    for (let i = currentTerrace.length + 1; i <= M; i++) {
      const newId = 50 + i;
      currentTerrace.push({
        id: `tab-${newId}`,
        name: `Terrassa ${i}`,
        seats: 4,
        status: 'free',
        currentOrder: null
      });
    }
  } else if (M < currentTerrace.length) {
    currentTerrace.splice(M);
  }

  state.tables = [...currentInterior, ...currentTerrace, ...currentBalcao];
  saveState();
  renderConfig();
  renderPOS();
}

// Som de Notificação
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    osc.start();
    
    setTimeout(() => {
      osc.frequency.setValueAtTime(880.00, ctx.currentTime); // A5
    }, 150);
    
    setTimeout(() => {
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.1);
      osc.stop(ctx.currentTime + 0.15);
    }, 300);
  } catch (e) {
    console.error('AudioContext not allowed or failed:', e);
  }
}

// Mostrar Alerta de Pedido/Reserva Online no POS
function showOnlineNoticeModal(type, data) {
  const modal = document.getElementById('online-notification-modal');
  const title = document.getElementById('online-notification-title');
  const body = document.getElementById('online-notification-body');
  const actionBtn = document.getElementById('online-notification-action-btn');
  const closeBtn = document.getElementById('online-notification-close-btn');
  const closeX = document.getElementById('online-notification-close-x');
  
  if (!modal) return;
  
  playNotificationSound();
  
  if (type === 'pedido') {
    title.innerHTML = `🔔 Novo Pedido Online!`;
    title.style.color = 'var(--success)';
    modal.querySelector('.modal-box').style.borderColor = 'var(--success)';
    modal.querySelector('.modal-box').style.boxShadow = '0 0 25px rgba(16, 185, 129, 0.5)';
    
    body.innerHTML = `
      <div style="font-size: 3rem; animation: pulse 1s infinite;">🥡</div>
      <div style="font-size: 1.1rem; font-weight: bold; color: var(--text-main); margin-top: 10px;">Pedido Online Recebido!</div>
      <div style="font-size: 1.4rem; font-family: var(--font-title); font-weight: 800; color: var(--success); margin: 5px 0;">Senha Nº ${data.orderNumber}</div>
      <div style="font-size: 0.9rem; color: var(--text-muted); text-align: left; width: 100%; background: var(--bg-body); padding: 10px; border-radius: 6px; border: 1px solid var(--border-color); display:flex; flex-direction:column; gap:4px; margin-top: 10px;">
        <div><strong>Cliente:</strong> ${data.clientName || 'Consumidor'}</div>
        <div><strong>Itens:</strong> ${data.items ? data.items.length : 0} artigo(s)</div>
        <div><strong>Hora:</strong> ${data.pickupTime || ''}</div>
      </div>
    `;
    
    actionBtn.textContent = 'Ver Takeaway Staff';
    actionBtn.onclick = () => {
      switchView('takeaway-view');
      modal.classList.remove('active');
    };
  } else {
    title.innerHTML = `🔔 Nova Reserva Online!`;
    title.style.color = 'var(--primary)';
    modal.querySelector('.modal-box').style.borderColor = 'var(--primary)';
    modal.querySelector('.modal-box').style.boxShadow = '0 0 25px rgba(59, 130, 246, 0.5)';
    
    body.innerHTML = `
      <div style="font-size: 3rem; animation: pulse 1s infinite;">📅</div>
      <div style="font-size: 1.1rem; font-weight: bold; color: var(--text-main); margin-top: 10px;">Pedido de Reserva Recebido!</div>
      <div style="font-size: 0.9rem; color: var(--text-muted); text-align: left; width: 100%; background: var(--bg-body); padding: 10px; border-radius: 6px; border: 1px solid var(--border-color); display:flex; flex-direction:column; gap:4px; margin-top: 10px;">
        <div><strong>Cliente:</strong> ${data.clientName}</div>
        <div><strong>Pessoas:</strong> ${data.guests} Pax</div>
        <div><strong>Data/Hora:</strong> ${data.date} às ${data.time}</div>
      </div>
    `;
    
    actionBtn.textContent = 'Ver Livro de Reservas';
    actionBtn.onclick = () => {
      switchView('db-view');
      activeDBView = 'reservas';
      renderDB();
      modal.classList.remove('active');
    };
  }
  
  const closeModal = () => modal.classList.remove('active');
  closeBtn.onclick = closeModal;
  closeX.onclick = closeModal;
  
  modal.classList.add('active');
}
