// Sistema de Autenticação Local para Monitores Administrativos (POS, KDS, Takeaway)
(function() {
  const path = window.location.pathname.toLowerCase();
  // Páginas públicas (Portal de Clientes e TV/Publicidade) não necessitam de autenticação
  if (path.includes('cliente.html') || path.includes('publicidade.html')) {
    return;
  }

  // Verificar se já está autenticado nesta sessão do navegador
  const isAuth = sessionStorage.getItem('portucale_pos_auth') === 'true';
  if (isAuth) return; // Acesso permitido

  // Injetar CSS do Lockscreen imediatamente para evitar piscar de ecrã
  const style = document.createElement('style');
  style.id = 'auth-lockscreen-styles';
  style.innerHTML = `
    #app-container {
      display: none !important;
    }
    .lockscreen-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: linear-gradient(135deg, #f1f5f9 0%, #cbd5e1 100%);
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 999999;
      font-family: 'Outfit', 'Inter', system-ui, sans-serif;
      color: #0f172a;
    }
    .lockscreen-box {
      background: rgba(255, 255, 255, 0.85);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.5);
      border-radius: 24px;
      padding: 40px 30px;
      width: 360px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.06);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
    }
    .lockscreen-logo h2 {
      margin: 0;
      font-size: 1.6rem;
      font-weight: 800;
      color: #3b82f6;
      letter-spacing: 1px;
    }
    .lockscreen-logo p {
      margin: 4px 0 0 0;
      font-size: 0.8rem;
      color: #64748b;
      font-weight: 500;
    }
    .pin-display {
      width: 100%;
      height: 50px;
      background: #edf2f7;
      border-radius: 12px;
      border: 1px solid rgba(0, 0, 0, 0.08);
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 15px;
    }
    .pin-dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #cbd5e1;
      transition: all 0.15s ease;
    }
    .pin-dot.filled {
      background: #3b82f6;
      transform: scale(1.15);
    }
    .pin-keypad {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      width: 100%;
    }
    .pin-btn {
      height: 60px;
      border: none;
      background: #ffffff;
      border-radius: 16px;
      font-size: 1.4rem;
      font-weight: 700;
      color: #0f172a;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.02);
      transition: all 0.15s ease;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .pin-btn:active {
      transform: scale(0.95);
      background: #edf2f7;
    }
    .pin-btn.btn-action {
      font-size: 1rem;
      font-weight: 600;
      background: rgba(59, 130, 246, 0.05);
      color: #3b82f6;
    }
    .pin-btn.btn-action:active {
      background: rgba(59, 130, 246, 0.15);
    }
    .pin-message {
      font-size: 0.85rem;
      height: 20px;
      color: #ef4444;
      font-weight: 600;
    }
  `;
  document.head.appendChild(style);

  // Executar a criação do overlay quando o DOM estiver pronto
  document.addEventListener('DOMContentLoaded', () => {
    // Garantir novamente que o app-container está escondido
    const appContainer = document.getElementById('app-container');
    if (appContainer) appContainer.style.display = 'none';

    // Criar overlay do Lockscreen
    const overlay = document.createElement('div');
    overlay.className = 'lockscreen-overlay';
    overlay.id = 'auth-lockscreen';

    overlay.innerHTML = `
      <div class="lockscreen-box">
        <div class="lockscreen-logo">
          <h2>PORTUCALE</h2>
          <p id="lock-sub-title">Terminal Protegido / Staff Only</p>
        </div>
        <div class="pin-display">
          <div class="pin-dot" id="dot-0"></div>
          <div class="pin-dot" id="dot-1"></div>
          <div class="pin-dot" id="dot-2"></div>
          <div class="pin-dot" id="dot-3"></div>
        </div>
        <div class="pin-message" id="pin-msg"></div>
        <div class="pin-keypad">
          <button class="pin-btn" data-val="1">1</button>
          <button class="pin-btn" data-val="2">2</button>
          <button class="pin-btn" data-val="3">3</button>
          <button class="pin-btn" data-val="4">4</button>
          <button class="pin-btn" data-val="5">5</button>
          <button class="pin-btn" data-val="6">6</button>
          <button class="pin-btn" data-val="7">7</button>
          <button class="pin-btn" data-val="8">8</button>
          <button class="pin-btn" data-val="9">9</button>
          <button class="pin-btn btn-action" data-val="clear">Limpar</button>
          <button class="pin-btn" data-val="0">0</button>
          <button class="pin-btn btn-action" data-val="back">⌫</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Ajustar o texto com base no idioma do localStorage ou padrão
    const lang = localStorage.getItem('portucale_pos_lang') || 'ca';
    const subTitle = document.getElementById('lock-sub-title');
    const btnClear = overlay.querySelector('[data-val="clear"]');
    
    const TRANSLATIONS_LOCK = {
      pt: { sub: 'Terminal Protegido / Acesso Staff', clear: 'Limpar', wrong: 'PIN Incorreto! Tente novamente.' },
      ca: { sub: 'Terminal Protegit / Accés Staff', clear: 'Netejar', wrong: 'PIN Incorrecte! Torneu-ho a provar.' },
      es: { sub: 'Terminal Protegido / Acceso Staff', clear: 'Limpiar', wrong: '¡PIN Incorrecto! Inténtelo de nuevo.' }
    };
    
    const t = TRANSLATIONS_LOCK[lang] || TRANSLATIONS_LOCK['ca'];
    if (subTitle) subTitle.textContent = t.sub;
    if (btnClear) btnClear.textContent = t.clear;

    let enteredPin = '';

    // Ler PIN configurado do estado local
    function getStaffPin() {
      try {
        const localData = localStorage.getItem('portucale_pos_state');
        if (localData) {
          const parsed = JSON.parse(localData);
          if (parsed.settings && parsed.settings.staffPin) {
            return parsed.settings.staffPin.toString();
          }
        }
      } catch (e) {
        console.error('Erro ao ler PIN do localStorage', e);
      }
      return '1234'; // Padrão
    }

    const pinTarget = getStaffPin();

    function updateDots() {
      for (let i = 0; i < 4; i++) {
        const dot = document.getElementById(`dot-${i}`);
        if (dot) {
          if (i < enteredPin.length) {
            dot.classList.add('filled');
          } else {
            dot.classList.remove('filled');
          }
        }
      }
    }

    function handleKey(val) {
      const msg = document.getElementById('pin-msg');
      if (msg) msg.textContent = '';

      if (val === 'clear') {
        enteredPin = '';
      } else if (val === 'back') {
        enteredPin = enteredPin.slice(0, -1);
      } else {
        if (enteredPin.length < 4) {
          enteredPin += val;
        }
      }

      updateDots();

      if (enteredPin.length === 4) {
        if (enteredPin === pinTarget) {
          // Autenticado com sucesso!
          sessionStorage.setItem('portucale_pos_auth', 'true');
          
          // Remover overlay e estilos de lock
          overlay.remove();
          style.remove();
          
          // Reexibir o app container
          if (appContainer) {
            appContainer.style.display = '';
            // Forçar re-renderização para garantir que tudo carrega bem
            if (typeof renderActiveView === 'function') renderActiveView();
            if (typeof translatePage === 'function') translatePage();
          }
        } else {
          // PIN errado
          enteredPin = '';
          setTimeout(() => {
            updateDots();
            if (msg) msg.textContent = t.wrong;
          }, 200);
        }
      }
    }

    // Event listeners para botões virtuais
    overlay.querySelectorAll('.pin-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        handleKey(btn.dataset.val);
      });
    });

    // Teclado físico suporte
    const handlePhysicalKeyboard = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        handleKey(e.key);
      } else if (e.key === 'Backspace') {
        handleKey('back');
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        handleKey('clear');
      }
    };
    
    document.addEventListener('keydown', handlePhysicalKeyboard);
  });
})();
