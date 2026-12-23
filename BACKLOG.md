# Backlog

Pedidos ainda não implementados, em ordem de chegada.

## Helipontos: retirados por enquanto

Entraram na versão 0.4.0 e foram retirados a pedido na 0.4.1. A implementação está no histórico
(commit "Helipontos na base embutida"): 1.620 helipontos da lista aberta da ANAC, em âmbar na
busca, nos mais próximos e no mapa, com opção de ocultar. Para voltar, basta reaplicar esse commit.
Helidecks não têm coordenadas na lista da ANAC.

## Cartas WAC: adiado

A pedido, a WAC fica para depois. O que existe (download pelo celular, transferência ao relógio e
desenho no mapa) continua no app como está, sem validação no aparelho, e não recebe ajustes por ora.

Achado na prévia de 2026-12-23: a folha do Rio de Janeiro veio completa do servidor do DECEA, mas
na região Goiânia/Brasília (folhas 3190 e 3140) o servidor devolveu quase tudo em branco. Falta
descobrir se a cobertura real das folhas é menor que a declarada ou se foi o formato usado no teste.

## Outros pontos em aberto

- NDBs e fixos: ficam de fora por enquanto, a pedido (a mesma fonte do DECEA tem as camadas
  `ndb` e `waypoint`, se um dia entrarem).

- Validar o app em um T-Rex 3 Pro real (lista no README).
- Exportar o registro de voo para o celular.
- Alertas de vento cruzado e visibilidade (dependem de METAR em voo).
