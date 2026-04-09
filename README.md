# Cinco Noites na Unisantos

Jogo em HTML, CSS e JavaScript com ray casting, multiplayer em tempo real e servidor em Node.js.

## O jogo usa socket?

Sim. Este projeto usa `socket.io` para a comunicação em tempo real entre navegador e servidor.

Na prática, isso significa:

1. O navegador carrega o cliente do Socket.IO com `<script src="/socket.io/socket.io.js"></script>`.
2. O `game.js` cria a conexão com `io()`.
3. O `server.js` cria o servidor Socket.IO com `new Server(server, { cors: { origin: "*" } })`.
4. Cliente e servidor trocam eventos para sincronizar salas, jogadores, estado da partida e movimentos.

Ou seja, não é um jogo offline local: a lógica multiplayer depende de socket para manter tudo sincronizado.

## Como a comunicação funciona

O jogo segue um modelo cliente-servidor.

O servidor é a autoridade principal sobre:

- criação e entrada em salas
- lista de salas disponíveis
- início da partida
- posições dos jogadores
- estado do inimigo/professor
- fim de partida e remoção da sala

O cliente fica responsável por:

- interface do menu, lobby e HUD
- captura de teclado e mouse
- envio dos comandos de movimento
- renderização 3D em ray casting
- reprodução de áudio e efeitos visuais

Em outras palavras, o navegador não decide sozinho o estado global do jogo. Ele envia intenções, e o servidor processa e distribui o resultado para todos.

## Fluxo da partida

1. O jogador abre o jogo no navegador.
2. O cliente conecta no servidor via Socket.IO.
3. O servidor responde com a lista de salas existentes.
4. O jogador cria uma sala ou entra em uma já criada.
5. Quando o host inicia a partida, o servidor troca o estado da sala para `playing`.
6. Cada jogador envia continuamente `player:input` e `player:look`.
7. O servidor atualiza movimentação, colisão, inimigo e mortes.
8. O servidor emite `game:state` para manter a visão sincronizada em todos os clientes.
9. Se todos morrerem, o servidor emite `game:over` e encerra a sala.

## Eventos Socket.IO usados

### Do cliente para o servidor

- `player:setName` - atualiza o nome do jogador
- `room:create` - cria uma sala
- `room:join` - entra em uma sala existente
- `room:leave` - sai da sala atual
- `game:start` - inicia a partida, se o jogador for host
- `player:input` - envia movimento do teclado
- `player:look` - envia a rotação da câmera

### Do servidor para o cliente

- `rooms:list` - lista salas disponíveis
- `room:state` - estado atual da sala e dos jogadores
- `game:state` - estado sincronizado da partida
- `game:over` - informa fim da partida
- `room:left` - confirma saída da sala
- `server:error` - envia mensagens de erro

## Rodando localmente

1. Instale as dependências:

```bash
npm install
```

2. Inicie o servidor:

```bash
npm start
```

3. Abra o navegador em:

```text
http://localhost:3080
```

O servidor entrega o `index.html`, os arquivos estáticos e o Socket.IO necessário para o multiplayer. Por isso, para jogar corretamente, use o servidor e não abra o HTML direto no navegador.

Se quiser trocar a porta, defina `PORT` antes de iniciar:

```bash
PORT=3000 npm start
```

## Controles

- `W`, `A`, `S`, `D` para mover
- `Mouse` para olhar ao redor
- `Clique` para capturar o mouse
- `M` para alternar o minimapa

## Multiplayer

O jogo mantém salas em memória no servidor. A tela de lobby permite criar, entrar, sair e iniciar partidas.

O backend também:

- controla o número máximo de salas
- sincroniza os jogadores conectados
- atualiza o nextbot/professor em tempo real
- remove a sala quando todos morrem ou quando ela fica vazia

## Estrutura

```text
unisantosgame/
├── index.html
├── styles.css
├── game.js
├── server.js
├── package.json
├── package-lock.json
├── assets/
└── README.md
```

## Observações técnicas

- O backend roda com `node server.js`.
- O comando `npm start` já aponta para esse servidor.
- O arquivo `server.js` usa `socket.io` e também serve conteúdo estático via HTTP.
- A lógica de colisão, movimentação e inteligência do inimigo fica no servidor, o que ajuda a evitar divergência entre clientes.
