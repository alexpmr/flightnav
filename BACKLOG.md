# Backlog

Pedidos ainda não implementados, em ordem de chegada.

## Cartas WAC: adiado

A pedido, a WAC fica para depois. O que existe (download pelo celular, transferência ao relógio e
desenho no mapa) continua no app como está, sem validação no aparelho, e não recebe ajustes por ora.

Achado na prévia de 2026-12-23: a folha do Rio de Janeiro veio completa do servidor do DECEA, mas
na região Goiânia/Brasília (folhas 3190 e 3140) o servidor devolveu quase tudo em branco. Falta
descobrir se a cobertura real das folhas é menor que a declarada ou se foi o formato usado no teste.

Verificado em 2026-12-23, pedindo a folha 3140 (Brasília) inteira ao servidor: ela declara cobrir
de 12°S a 16°S, mas a imagem só tem conteúdo de 12°S a 15°S (e de 49°W a 43°W, como declarado).
A faixa de 15°S a 16°S, onde fica a cidade de Brasília, vem vazia. Não é erro do app nem do formato
do teste: falta no servidor do DECEA. Nessa faixa o mapa mostra só o fundo vetorial. A folha 3190
(Goiânia) não foi reverificada.

## Outros pontos em aberto

- NDBs: ficam de fora por enquanto (a mesma fonte do DECEA tem a camada `ndb`).
- Fixos de procedimentos de terminal (4.182 na base do DECEA): ficaram de fora; só entraram os
  fixos nomeados de rota.
- Validar o app em um T-Rex 3 Pro real (lista no README).
- Exportar o registro de voo para o celular.
- Alertas de vento cruzado e visibilidade (dependem de METAR em voo).
