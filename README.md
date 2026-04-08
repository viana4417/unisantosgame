# Cinco Noites na Unisantos

Jogo em HTML, CSS e JavaScript com ray casting, multiplayer via `socket.io` e servidor em Node.js.

## Como rodar

1. Instale as dependencias:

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

O servidor serve o `index.html`, os arquivos estaticos e o `socket.io` usado pelo jogo. Por isso, para jogar de forma completa, use o servidor e nao abra o HTML direto.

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

O jogo ja sobe com uma sala em memoria no servidor. A tela de salas permite criar, entrar e sair de partidas. O servidor atual tambem:

- mantem a lista de salas
- sincroniza jogadores conectados
- controla o estado da partida
- atualiza o nextbot/professor no mapa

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

## Observacoes

- O backend roda com `node server.js`.
- O comando `npm start` existe no `package.json` e aponta para esse servidor.
- Se o servidor nao estiver rodando, a tela de multiplayer nao consegue carregar as salas.
