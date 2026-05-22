// Auxiliar para Geração de Códigos QR

const QRCodeHelper = {
  /**
   * Obtém o URL de uma imagem de Código QR a partir de uma API gratuita.
   * @param {string} data - O texto ou link a codificar.
   * @param {number} size - Tamanho da imagem (largura/altura).
   * @returns {string} - URL da imagem do Código QR.
   */
  getQRUrl: function(data, size = 200) {
    const encodedData = encodeURIComponent(data);
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodedData}&color=0f172a&bgcolor=ffffff&margin=10`;
  },

  /**
   * Desenha um Código QR estilizado num Canvas (como plano de contingência ou para maior controlo visual).
   * @param {HTMLCanvasElement} canvas - O elemento canvas onde desenhar.
   * @param {string} data - O texto a codificar.
   */
  drawMockQR: function(canvas, data) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width || 200;
    
    // Limpar e desenhar fundo branco
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    
    // Desenhar margem
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    
    // Desenhar quadrados de posicionamento nos cantos
    const drawFinderPattern = (x, y) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, y, 40, 40);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 5, y + 5, 30, 30);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 10, y + 10, 20, 20);
    };
    
    drawFinderPattern(20, 20); // Canto Superior Esquerdo
    drawFinderPattern(size - 60, 20); // Canto Superior Direito
    drawFinderPattern(20, size - 60); // Canto Inferior Esquerdo
    
    // Desenhar "dados" simulados (ruído de código QR)
    ctx.fillStyle = '#0f172a';
    const cellSize = 6;
    const offset = 20;
    
    // Usar uma semente determinística baseada na string de dados para que o QR pareça constante
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      hash = data.charCodeAt(i) + ((hash << 5) - hash);
    }
    
    const random = (seed) => {
      const x = Math.sin(seed++) * 10000;
      return x - Math.floor(x);
    };
    
    let seed = hash;
    for (let x = offset; x < size - offset; x += cellSize) {
      for (let y = offset; y < size - offset; y += cellSize) {
        // Ignorar as áreas dos quadrados de posicionamento
        if (x < 70 && y < 70) continue;
        if (x > size - 70 && y < 70) continue;
        if (x < 70 && y > size - 70) continue;
        
        if (random(seed++) > 0.55) {
          ctx.fillRect(x, y, cellSize - 1, cellSize - 1);
        }
      }
    }
    
    // Adicionar um logótipo no centro para parecer ultra profissional
    const center = size / 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(center - 18, center - 18, 36, 36);
    ctx.fillStyle = '#2563eb'; // Cor de destaque do POS
    ctx.fillRect(center - 14, center - 14, 28, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px Inter, system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('QR', center, center);
  }
};
