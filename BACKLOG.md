# Backlog

Pedidos ainda não implementados, em ordem de chegada.

## Atalho de emergência: aeródromos mais próximos

Um botão lateral do relógio abre direto a lista dos aeródromos mais próximos, para uso em
emergência, e tocar em um deles faz "goto" (Direct-to) imediato para lá.

- A lista de mais próximos e o Direct-to já existem; falta o atalho no botão físico.
- Hoje, escolher um aeródromo na lista o acrescenta ao fim da rota. No atalho de emergência ele
  deve virar o waypoint ativo na hora, sem apagar a rota planejada.
- Decidir: qual botão (hoje cima/baixo trocam o waypoint e SELECT abre a Rota), e se a lista de
  emergência mostra só pistas ou também helipontos.

## VORs brasileiros

Incluir os VORs do Brasil como pontos de navegação, para usar na rota e no Direct-to e ler o
radial deles.

- Achar a fonte oficial (DECEA/AISWEB) com identificador, frequência e coordenadas.
- A base embutida precisa de um tipo de registro novo, e o mapa de um símbolo próprio.
- O HSI já mostra o radial do waypoint ativo; com um VOR como waypoint, passa a ser o radial do VOR.

## Helipontos: retirados por enquanto

Entraram na versão 0.4.0 e foram retirados a pedido na 0.4.1. A implementação está no histórico
(commit "Helipontos na base embutida"): 1.620 helipontos da lista aberta da ANAC, em âmbar na
busca, nos mais próximos e no mapa, com opção de ocultar. Para voltar, basta reaplicar esse commit.
Helidecks não têm coordenadas na lista da ANAC.

## Cartas WAC: adiado

A pedido, a WAC fica para depois. O que existe (download pelo celular, transferência ao relógio e
desenho no mapa) continua no app como está, sem validação no aparelho, e não recebe ajustes por ora.

## Outros pontos em aberto

- Validar o app em um T-Rex 3 Pro real (lista no README).
- Exportar o registro de voo para o celular.
- Alertas de vento cruzado e visibilidade (dependem de METAR em voo).
