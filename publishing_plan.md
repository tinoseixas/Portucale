# Plano de Publicação e Arquitetura Portucale POS

Este documento descreve as opções de alojamento (hosting) para colocar a aplicação estática do **Portucale POS** em produção, bem como o funcionamento detalhado do seu mecanismo descentralizado de sincronização em tempo real.

---

## 1. Opções de Alojamento Recomendadas

O Portucale POS é uma aplicação web totalmente baseada no cliente (HTML, CSS e JavaScript), sem dependências ativas de um servidor backend próprio (serverless). Isto permite que seja alojada gratuitamente ou a custos extremamente reduzidos em plataformas de alojamento estático modernas.

### Opção A: GitHub Pages (Recomendado para Desenvolvimento/Portfólio)
Permite servir o site diretamente a partir de um repositório Git no GitHub.

1. **Passo a Passo**:
   - Crie um repositório público ou privado no GitHub.
   - Envie os ficheiros do projeto para a branch principal (`main`).
   - Aceda às **Settings** (Definições) do repositório.
   - No menu lateral, selecione **Pages**.
   - Sob **Build and deployment**, defina a fonte (*Source*) como **Deploy from a branch** e selecione a branch `main` (ou `/root`).
   - Clique em **Save**. Em poucos minutos, a aplicação estará disponível num URL do tipo `https://<utilizador>.github.io/<repositorio>/`.

> [!NOTE]
> Pode associar um domínio personalizado (ex: `pos.portucale.pt`) nas definições do GitHub Pages de forma gratuita.

---

### Opção B: Netlify (Recomendado para Produção Simples)
Excelente para projetos estáticos com deploys rápidos através de *drag-and-drop* ou integração contínua (CI/CD).

1. **Passo a Passo (Drag-and-Drop)**:
   - Aceda a [netlify.com](https://www.netlify.com/) e crie uma conta.
   - Vá para a secção **Sites**.
   - Arraste e largue a pasta local `Portucale` para a zona de carregamento no painel da Netlify.
   - O Netlify publicará o site instantaneamente e gerará um URL aleatório (ex: `https://portucale-pos.netlify.app/`).
2. **Passo a Passo (Git)**:
   - Ligue a sua conta do GitHub/GitLab ao Netlify.
   - Selecione o repositório do projeto.
   - Defina o diretório de build como vazio (já que o projeto é puramente estático).
   - Clique em **Deploy**. Qualquer atualização no Git atualizará o site automaticamente.

---

### Opção C: Vercel (Recomendado pela Performance e Integração Git)
A Vercel oferece uma rede de entrega de conteúdos (CDN) global de altíssima velocidade.

1. **Passo a Passo**:
   - Instale a CLI do Vercel (`npm i -g vercel`) ou ligue a sua conta GitHub em [vercel.com](https://vercel.com/).
   - Corra o comando `vercel` na raiz da pasta do projeto.
   - Responda às perguntas no terminal (utilize as opções predefinidas).
   - O projeto será compilado e publicado em segundos.

---

## 2. Arquitetura de Sincronização em Tempo Real (Offline-First)

Como o Portucale POS funciona sem um servidor central de base de dados, a partilha de informação entre os diferentes ecrãs (Terminal POS, Monitor de Cozinha - KDS, Monitor de Takeaway, Portal do Cliente e Ecrã Publicitário) utiliza um padrão de sincronização reativa descentralizada suportada pelas APIs nativas do navegador.

### Mecanismo de Armazenamento: LocalStorage
Toda a informação da aplicação (pedidos, mesas, configurações, histórico de vendas e catálogo de artigos) é persistida localmente na chave `portucale_pos_state` do `localStorage` do navegador.

```mermaid
graph TD
    subgraph Browser Context (Same Domain / Origin)
        POS[Terminal Staff POS] <--> LS[(localStorage)]
        KDS[Monitor KDS] <--> LS
        TKW[Monitor Takeaway] <--> LS
        CLI[Ecrã de Cliente] <--> LS
    end
```

### Protocolo de Sincronização por Eventos (`storage`)
Para evitar polling constante (pedidos repetitivos que consomem CPU e bateria), a aplicação utiliza o evento nativo `storage` da API `Window`.

1. **Registo de Alterações**:
   Sempre que um terminal POS ou monitor executa uma ação que altera o estado do negócio (ex: marcar um hambúrguer como pronto no KDS ou criar um novo pedido no portal do cliente), o estado é guardado no `localStorage` e é atualizado um gatilho de sincronização:
   ```javascript
   localStorage.setItem('portucale_pos_state', JSON.stringify(state));
   localStorage.setItem('portucale_pos_sync_trigger', Date.now().toString());
   ```

2. **Propagação Reativa**:
   O navegador deteta que a chave `portucale_pos_sync_trigger` foi modificada noutro separador/janela e dispara o evento `storage` em todas as outras janelas abertas no mesmo domínio:
   ```javascript
   window.addEventListener('storage', (e) => {
     if (e.key === 'portucale_pos_sync_trigger') {
       // 1. Recarregar o estado mais recente do localStorage
       loadState();
       // 2. Redesenhar a interface do ecrã correspondente em tempo real
       renderActiveView();
     }
   });
   ```

### Vantagens Desta Arquitetura
- **Zero Custos de Servidor**: Não há custos com servidores web ou de base de dados em tempo real (como Firebase ou WebSockets).
- **Sem Latência de Rede**: A sincronização entre ecrãs na mesma máquina ou rede local é praticamente instantânea (<10ms).
- **Funcionamento Totalmente Offline**: O sistema funciona a 100% sem acesso à Internet, ideal para carrinhas de comida (Food Trucks), feiras ou eventos temporários.
- **Topologia Flexível**: Basta ligar um computador/tablet à rede local, abrir o browser no mesmo domínio, e todos os ecrãs sincronizam instantaneamente.
