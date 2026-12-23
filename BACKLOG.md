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

## Outros pontos em aberto

- NDBs e fixos: ficam de fora por enquanto, a pedido (a mesma fonte do DECEA tem as camadas
  `ndb` e `waypoint`, se um dia entrarem).

- Validar o app em um T-Rex 3 Pro real (lista no README).
- Exportar o registro de voo para o celular.
- Alertas de vento cruzado e visibilidade (dependem de METAR em voo).
