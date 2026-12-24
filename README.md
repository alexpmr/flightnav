# PT2VHF Flight Nav

Navegação aeronáutica entre aeródromos do Brasil para o **Amazfit T-Rex 3 Pro** (Zepp OS 5).
Inspirado nas telas de HSI e mapa dos relógios de aviação.

| HSI | Mapa | Rota |
|---|---|---|
| ![HSI](docs/hsi.png) | ![Mapa](docs/mapa.png) | ![Rota](docs/rota.png) |

*Imagens geradas pela prévia de layout (`npm run preview`), não por um relógio real.*

> **Aviso.** Este aplicativo é um auxílio à consciência situacional. Não é certificado, não
> substitui os instrumentos da aeronave, as cartas oficiais nem o planejamento do voo.

## Estado atual

Versão 0.14.0. O pacote compila com a ferramenta oficial (`zeus build`), a lógica de navegação
tem testes automatizados e o layout foi conferido numa prévia em navegador. **Ainda não foi
executado em um T-Rex 3 Pro nem no simulador da Zepp.** Os pontos que dependem de validação
no relógio estão listados em [O que falta validar no relógio](#o-que-falta-validar-no-relógio).

## O que faz

- **HSI**: rosa dos ventos girando com o rumo, agulha de curso magenta com CDI (1 ponto = 1 NM),
  proa no topo, desvio lateral (XTE, com D/E para direita/esquerda), identificador e distância do
  waypoint ativo, ETE, velocidade no solo, rumo para o waypoint (BRG) e radial do waypoint (R-).
- **Rota**: destino mais quantos waypoints intermediários quiser. Tocar num waypoint faz
  Direct-to a partir da posição atual. Ao passar por um waypoint o app segue para o próximo.
- **Base embutida**: 4.462 aeródromos e 1.620 helipontos das listas abertas da ANAC (496
  aeródromos públicos e os privados registrados), mais os 73 VORs e 3.746 fixos de rota da base
  do DECEA. Busca por código, nome ou município, e lista dos mais próximos. Funciona sem celular
  e sem Internet.
- **Mapa móvel** (norte verdadeiro para cima): aeródromos, VORs, rota e aeronave sobre um
  **mapa de fundo embutido** (litoral, fronteiras, divisas de estado, rios e cidades), que
  funciona sem celular. A **carta WAC** do DECEA pode ser baixada pelo celular por cima dele.
- **METAR/TAF** do waypoint ativo, do destino e dos aeródromos públicos mais próximos.
- Rumos **magnéticos** (declinação pelo modelo WMM2025, calculada no relógio) ou verdadeiros.
- **Registro de voo** automático: origem, destino, horário, duração, distância e velocidade máxima.
- **Alertas configuráveis**, com vibração e faixa na tela: troca de tanque, aproximação do
  waypoint, fora da rota e GPS perdido.

Helidecks (plataformas e embarcações) não entram: a lista da ANAC não traz coordenadas.

### Helipontos e fixos

Helipontos aparecem em âmbar: com um `H` na busca e nos mais próximos, e como quadrado no mapa.
Fixos de rota (os nomeados, de cinco letras, como `TOKIM`) aparecem na busca como `FIXO` e no
mapa como triângulos. Os dois só são desenhados no mapa a partir do zoom 9, porque são muitos, e
o código só aparece no zoom mais próximo. No menu da Rota, **Helipontos: MOSTRAR / OCULTAR** tira
os helipontos do mapa e dos mais próximos (a lista de emergência só traz pistas); **Fixos** tira os fixos
do mapa. A busca por código ou nome sempre encontra os dois. Fixos de procedimentos de terminal
(como `CY006`) ficaram de fora. No registro de voo, uma pista a até 3 NM tem preferência; sem
pista por perto, vale um heliponto a até 1 NM.

### Planos de voo

Em **Rota > Planos de voo** ficam até 30 planos guardados no relógio, cada um com
até 40 pontos (aeródromos, helipontos, VORs e fixos).

- **Criar**: "Guardar rota atual" copia a rota em uso; "Plano novo" começa vazio.
- **Editar**: adicionar ponto (pela busca), subir um ponto na ordem (seta), tirar (X),
  inverter e renomear. Sem nome escolhido, o plano se chama origem-destino.
- **Abrir**: o app pergunta **Do início** (vai ao primeiro ponto) ou **De onde estou**
  (acha a perna mais próxima da posição atual e segue para o fim dela). Abrir
  substitui a rota em uso e volta ao HSI; o plano guardado não é alterado.
- **Apagar**: dois toques, para não apagar sem querer.

## Orientação do mapa

O mapa mostra a **proa para cima**: gira em torno da aeronave, que fica um pouco abaixo
do centro para sobrar mais mapa à frente. Em voo vale o rumo no solo (GPS); parado, a
bússola. Um "N" vermelho na borda indica o norte. **Rota → Mapa: PROA P/ CIMA / NORTE
P/ CIMA** troca o modo. As cartas WAC são imagens e não giram: só aparecem com o norte
para cima.

## Aerovias de baixa (carta vetorial)

O mapa desenha as aerovias do espaço aéreo inferior como linhas, a partir do zoom 7:
azuis as RNAV, cinzas as convencionais, com o nome no meio de cada trecho e, de perto
(zoom 10 em diante), o nível mínimo. Junto com os VORs e os fixos, forma uma carta de
baixa vetorial, embutida no relógio e sem depender do celular. **Rota → Aerovias:
MOSTRAR / OCULTAR** liga e desliga. Fonte: DECEA, camada `vw_aerovia_baixa_v2`
(`tools/build_airways.py` gera `awy.bin`).

## Programar pelo celular

No app Zepp, na página do Flight Nav, **Configurações** abre uma tela para:

- **Planos de voo**: nome e pontos de cada plano, digitando os códigos na ordem
  (`SBBR BSI SBUL`), com inverter, apagar e novo plano.
- **Alertas e mapa**: troca de tanque, waypoint, fora da rota, GPS perdido, rumos
  magnéticos, helipontos, fixos e cartas WAC.

A troca com o relógio acontece por Bluetooth quando se abre **Rota** ou **Rota >
Planos de voo** no relógio (há também o botão "Sincronizar celular"). Vale o
lado editado por último, para os planos como um todo e para as configurações como
um todo. O celular guarda só os códigos; o relógio procura cada um na base embutida
e avisa, nos dois lados, os que não encontrou.

## Sobre

**Rota > Sobre** mostra a versão, quantos aeródromos, helipontos, VORs e fixos há na
base embutida e as datas dos dados: a emenda do DECEA e a lista da ANAC.

## Emergência

No HSI, o **botão de baixo** abre a lista dos aeródromos mais próximos da posição atual, com
rumo, distância, comprimento e piso da pista mais longa (da ANAC nos privados e do DECEA nos
públicos). Tocar em um deles faz Direct-to na hora: ele entra
na rota antes do waypoint ativo e o resto da rota planejada continua depois dele. O mesmo atalho
está em **Rota → EMERGÊNCIA**. A lista usa a última posição GPS conhecida e só traz aeródromos
(não VORs); a escolha do local de pouso continua sendo do piloto.

### VORs

Digite o identificador de três letras (ex.: `CGO`) ou o nome na busca: o VOR aparece em verde,
com a frequência, e entra na rota ou no Direct-to como qualquer waypoint. Com um VOR ativo, o
`R-` do HSI é o radial do VOR em que a aeronave está, calculado pela posição GPS e pela
declinação que o DECEA registra para a estação. O relógio **não recebe o sinal do VOR**; é uma
referência por GPS, não substitui o receptor da aeronave. No mapa, VORs são anéis verdes. A
lista de mais próximos e o registro de voo só consideram aeródromos.

## Como usar

| Onde | Ação | Resultado |
|---|---|---|
| HSI | tocar no waypoint / botão SELECT | abre a Rota |
| HSI | tocar no avião | abre o Mapa |
| HSI | tocar na proa | alterna rumos magnéticos / verdadeiros |
| HSI | botão de cima | Direct-to para o próximo waypoint da rota (dá a volta no fim) |
| HSI | **botão de baixo** | **Emergência**: aeródromos mais próximos; tocar em um faz Direct-to imediato |
| Mapa | `+` `-` ou botões de cima / baixo | zoom |
| Mapa | arrastar com o dedo | desloca o mapa; **CENTRAR** ou SELECT volta a seguir a aeronave |
| Mapa | botão SELECT (mapa centrado) | volta |

A proa mostrada é o **rumo no solo** (TRK) calculado pelo GPS quando a velocidade passa de 5 kt;
parado, usa a bússola do relógio (HDG). Em voo, o rumo no solo não é a proa da aeronave: a
diferença é a correção de deriva.

A tela fica acesa enquanto o HSI ou o Mapa estão abertos, o que consome bateria.

### Alertas

Em **Rota → Alertas**, cada botão percorre os valores possíveis:

| Alerta | Opções | Padrão | Comportamento |
|---|---|---|---|
| Tanque | 15, 20, 30, 45, 60 min | desligado | conta a partir da decolagem (40 kt) e repete; fica na tela e vibra a cada 10 s até tocar |
| Waypoint | 2, 5, 10 NM | 5 NM | uma vez por waypoint, ao chegar à distância |
| Fora da rota | 1, 2, 5 NM | desligado | ao passar do desvio lateral; rearma ao voltar para a rota |
| GPS perdido | ligado / desligado | ligado | sem posição por 10 s seguidos; some sozinho quando a posição volta |

Os alertas só funcionam com o **HSI ou o Mapa abertos**: o app não roda em segundo plano. A
contagem do tanque recomeça se o app for fechado. Alertas de vento cruzado e visibilidade
dependeriam de METAR em voo e não foram incluídos.

![Alerta de waypoint](docs/alerta.png)

### Registro de voo

O registro é automático, sem botão de iniciar:

- **Decolagem**: 5 s seguidos acima de 40 kt. O horário gravado é o do início da corrida.
- **Pouso**: 30 s seguidos abaixo de 25 kt. Toque e arremetida não encerra o voo.
- **Origem e destino**: o aeródromo da base a até 3 NM do ponto; fora disso fica `----`.

Em **Rota → Registro de voo** aparecem o voo em andamento, o total de horas e os últimos 50
voos, com horários em UTC. O registro fica só no relógio; ainda não há exportação.

Como os alertas, o registro só acompanha o voo com o **HSI ou o Mapa abertos**. Se o app for
fechado em voo e reaberto em até 10 minutos, o voo continua; depois disso ele é encerrado no
último instante conhecido. A distância é a soma do trajeto percorrido enquanto o app esteve aberto.

![Registro de voo](docs/registro.png)

### Cartas WAC

O relógio não tem espaço para as 46 cartas WAC do Brasil dentro do aplicativo. Elas são baixadas
do serviço público do DECEA (GeoAISWEB) **pelo celular** e transferidas ao relógio por Bluetooth:

1. No solo, com o relógio conectado ao app Zepp e o celular com Internet, monte a rota.
2. Em **Rota → Baixar WAC da rota**, o app baixa um corredor ao longo da rota nos zooms
   8 e 9 e mostra o progresso (`WAC 12/36`). Mantenha a tela do mapa aberta até terminar.
3. Em voo, as cartas baixadas aparecem sem celular. Trechos não baixados ficam com fundo liso,
   e os aeródromos e a rota continuam aparecendo.

Com o celular conectado, o mapa também busca sozinho os pedaços que faltam na área visível
(zooms 7 a 12; o mapa vai até o zoom 14, só com o fundo vetorial). **Rota → Apagar cartas** zera o índice de cartas.

## Compilar e instalar

Requisitos: Node 20+ e, para regenerar dados e imagens, Python 3 com Pillow.

```bash
npm install
```

```bash
npm test
```

```bash
npx zeus build
```

O pacote sai em `dist/*.zab`. Para instalar no relógio em modo desenvolvedor:

1. Crie o aplicativo no [console da Zepp](https://console.zepp.com/) e troque o `appId` em
   `app.json` pelo número recebido (o valor atual, `1099901`, é provisório).
2. Ative o modo desenvolvedor no app Zepp (Perfil → Configurações → Sobre → tocar 7 vezes no ícone).
3. Rode `npx zeus login` e depois `npx zeus preview`, escolha o T-Rex 3 Pro e leia o QR Code
   em Perfil → seu relógio → Modo desenvolvedor.

Para atualizar depois, no Windows, rode `.\atualizar.ps1` dentro da pasta do projeto: ele baixa a
versão mais recente do GitHub, copia por cima e chama o `zeus preview`.

O GitHub Actions roda os testes e gera o `.zab` como artefato a cada push.

### Prévia do layout

```bash
npm run preview
```

Gera imagens das telas em `tools/preview/out/` usando as páginas reais e imitações dos módulos
do Zepp OS. Serve para conferir layout; não substitui o simulador nem o relógio.
`SCREEN=466 npm run preview` gera a versão de 44 mm.

## Dados

| Dado | Fonte | Como atualizar |
|---|---|---|
| Aeródromos | [Dados abertos da ANAC](https://sistemas.anac.gov.br/dadosabertos/Aerodromos/), listas de 2026-12-22 | substituir os CSV em `data/anac/` e rodar `npm run data` |
| Pistas dos aeródromos públicos | Camadas `ICA:runway` e `ICA:airport` do [GeoAISWEB do DECEA](https://geoaisweb.decea.mil.br/), baixadas em 2026-12-23 | substituir `data/decea/pistas.json` e rodar `npm run data` |
| Helipontos | `Helipontos.csv` dos [dados abertos da ANAC](https://sistemas.anac.gov.br/dadosabertos/Aerodromos/), lista de 2026-12-22 | substituir o CSV em `data/anac/` e rodar `npm run data` |
| Fixos | Camada `ICA:waypoint` do GeoAISWEB do DECEA (só os fixos nomeados de rota), baixada em 2026-12-23 | substituir `data/decea/fixos.json` e rodar `npm run data` |
| VORs | Camada `ICA:vor` do [GeoAISWEB do DECEA](https://geoaisweb.decea.mil.br/), baixada em 2026-12-23 | substituir `data/decea/vor.geojson` (endereço em `tools/build_airports.py`) e rodar `npm run data` |
| Mapa de fundo | [Natural Earth](https://www.naturalearthdata.com/) 1:10m (domínio público): litoral, fronteiras, divisas de estado, rios, lagos e cidades | baixar os GeoJSON em `data/naturalearth/` e rodar `python3 tools/build_basemap.py` |
| Cartas WAC | WMS do GeoAISWEB/DECEA (`geoaisweb.decea.mil.br/geoserver/ICA/wms`) | baixadas sob demanda |
| METAR/TAF | `aviationweather.gov/api/data/metar` | consultado sob demanda |
| Declinação | World Magnetic Model 2025 (NOAA/NCEI), válido até 2030 | `lib/wmm.js` |

As imagens do HSI são desenhadas por `npm run assets`.

Ideias para as próximas versões estão em [BACKLOG.md](BACKLOG.md).

## Organização

```
app.json, app.js      configuração e ponto de entrada
page/hsi|map|route|search|wx|alerts|log   telas do relógio
app-side/             serviço que roda no celular (cartas e meteorologia)
lib/                  geo, nav, db, tiles, wmm, wms, alerts, flightlog: JavaScript puro, com testes
lib/platform.js       tudo o que depende do Zepp OS
tools/                geradores de dados e imagens, e a prévia de layout
```

## O que falta validar no relógio

Sem acesso ao aparelho, estes pontos seguem a documentação da Zepp mas não foram vistos funcionando:

- Sinal das coordenadas do GPS no hemisfério sul/oeste e a cadência de atualização da posição.
- Rotação das imagens do HSI e desempenho do redesenho a cada segundo.
- No mapa, o desenho no `CANVAS` de imagens recebidas do celular (`data://download/...`).
- O fluxo completo das cartas: download pelo app Zepp, conversão e transferência por Bluetooth,
  e o tempo que leva para um corredor de rota.
- Teclado do sistema na busca e os botões físicos.
- Intensidade da vibração dos alertas e se ela é perceptível em voo.
- Fonte do relógio: tamanhos e quebras de texto podem diferir da prévia.
