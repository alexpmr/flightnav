# Backlog

Pedidos ainda não implementados, em ordem de chegada.

## Atalho de emergência: aeródromos mais próximos

Um botão lateral do relógio abre direto a lista dos aeródromos mais próximos, para uso em
emergência, e tocar em um deles faz "goto" (Direct-to) imediato para lá.

- A lista de mais próximos e o Direct-to já existem; falta o atalho no botão físico.
- Hoje, escolher um aeródromo na lista o acrescenta ao fim da rota. No atalho de emergência ele
  deve virar o waypoint ativo na hora, sem apagar a rota planejada.
- Decidir qual botão (hoje cima/baixo trocam o waypoint e SELECT abre a Rota).

## Helipontos: retirados por enquanto

Entraram na versão 0.4.0 e foram retirados a pedido na 0.4.1. A implementação está no histórico
(commit "Helipontos na base embutida"): 1.620 helipontos da lista aberta da ANAC, em âmbar na
busca, nos mais próximos e no mapa, com opção de ocultar. Para voltar, basta reaplicar esse commit.
Helidecks não têm coordenadas na lista da ANAC.

## Cartas WAC: adiado

A pedido, a WAC fica para depois. O que existe (download pelo celular, transferência ao relógio e
desenho no mapa) continua no app como está, sem validação no aparelho, e não recebe ajustes por ora.

## Outros pontos em aberto

- NDBs e fixos (a mesma fonte do DECEA tem as camadas `ndb` e `waypoint`).

- Validar o app em um T-Rex 3 Pro real (lista no README).
- Exportar o registro de voo para o celular.
- Alertas de vento cruzado e visibilidade (dependem de METAR em voo).
