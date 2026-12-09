# Noir, design system da vitrine

**Escopo:** demonstração white-label do ecossistema hoteleiro, centrada no Hotel Consagrado. Não é o design do dossiê de pesquisa (Back of House) nem o Heritage Ledger do iMoview.

## 1. Ideia

**Noir** é a linguagem de um hotel de autor: tinta, ivory e ouro, fotografia em sangria e tipografia de placa. A vitrine do Consagrado usa o tema `santuario`, com o ouro da marca e a coroa como assinatura. A vitrine deve parecer a recepção de um hotel que alguém quer conhecer, não um painel de software. O PMS, o app e o Studio usam a mesma base, em modo operacional.

Três gestos:

1. **Fotografia grande, tipografia de inscrição.** Cinzel em títulos, Jost no corpo.
2. **Cantos retos e réguas.** Sem cards arredondados, sem vidro fosco, sem sombra decorativa. A hierarquia vem de espaço, linha e contraste.
3. **Marca como configuração.** O tema muda por cliente; o layout, as permissões e as regras permanecem.

## 2. Cores

Base:

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#f4efe5` | fundo principal, ivory quente |
| `--surface` | `#fffaf2` | cards e superfícies |
| `--ink` | `#111411` | texto e seções escuras |
| `--ink-soft` | `#354038` | texto secundário sobre claro |
| `--muted` | `#66685f` | metadados |
| `--line` | `#d8cdbb` | réguas |
| `--line-strong` | `#b9aa92` | réguas de estrutura |
| `--ocean-deep` | `#101711` | barra de demonstração, rodapé, PMS |
| `--brass` | `#b98a5e` | cobre de destaque sobre escuro |
| `--brass-deep` | `#8c5a35` | cobre de texto sobre claro |
| `--copper` | `#b76541` | sinal secundário |

Temas por cliente:

| Tema | Base | Acento | Uso |
|---|---|---|---|
| `praia` | ivory `#f4efe5` | coral `#b14a2e` | Casa Maré |
| `cidade` | cinza claro `#eef1f0` | latão `#8a6424` | Hotel Aurora |
| `serra` | areia esverdeada `#f2ede2` | musgo `#55663c` | Serra Clara |
| `santuario` | ivory quente `#f5f1e8` | ouro `#c9a35a` | Hotel Consagrado |

`--accent-deep` é uma mistura do acento com a tinta para garantir contraste em texto pequeno; há fallback estático para navegadores sem `color-mix`. Botões usam `--action`, que aponta para o acento profundo. O tema também define `--hero-overlay`, um gradiente duplo que garante leitura sobre qualquer foto.

## 3. Tipografia

- **Display:** Cinzel, 400/500/600, `clamp(3rem, 6.5vw, 5.8rem)` no h1 e `clamp(2.1rem, 4vw, 3.4rem)` no h2, caixa alta, tracking 0.025em.
- **Corpo:** Jost, 300/400/500/600/700, 0.98rem/1.6.
- **Dados:** mono do sistema para IDs, horários e valores tabulares.
- **Rótulos:** Jost 0.58–0.72rem, caixa alta, tracking 0.12–0.22em.
- Fontes self-hosted em `assets/fonts/`; nenhuma chamada ao Google Fonts.
- Sem serifa no corpo. Sem fonte de sistema como display.

## 4. Layout

- Container 1240px; leitura 820px.
- Hero de 80–90vh com fotografia, overlay duplo e booking bar encaixada.
- Seções com respiro de 3.5–6.5rem; alternância entre ivory, superfície e tinta.
- Grids de 2, 3 e 4 colunas; no mobile, uma coluna.
- Barra de demonstração fixa no topo, com seletor de hotel e frentes.
- PMS com sidebar escura e conteúdo claro; app com moldura de telefone; Studio com lista, editor e prévia.

## 5. Componentes

- **Demo bar:** fundo tinta, seletor de hotel, links de frentes e retorno ao dossiê.
- **Botão:** retangular, 46px, caixa alta, acento profundo; `--ghost`, `--light` e `--on-dark` para superfícies escuras.
- **Card:** superfície, borda 1px, raio 0, sombra apenas quando separa planos.
- **Photo:** imagem em sangria, proporções 4:5, 4:3, 16:9 ou 3:4, sem raio.
- **Booking bar:** quatro campos e CTA; no mobile, uma coluna.
- **Chip/status:** retângulo com ponto ou barra de estado, nunca só cor.
- **PMS:** KPI, lista, mapa de quartos, filtros, calendário de tarifas, trilha.
- **App:** moldura de telefone, tabs, chave digital, pedidos, folio e check-out.
- **IA:** chat com bolhas, resumo de escopo, cartões de ferramenta, permissões e auditoria.
- **Chaves:** quadro de 80 posições, etiqueta metálica com QR, sensor UHF e lista de chaves digitais.
- **Romarias:** mapa esquemático, cartões de grupo, ETA, manifesto e visão do motorista.
- **Manutenção:** chamados, comparação de orçamentos, ordens de compra e portal do fornecedor.
- **Diretoria:** KPIs, aprovações, agenda e consolidado Hotel + FC Engenharia.
- **Studio:** lista de clientes, formulário, prévia ao vivo e publicação.

## 6. Movimento

- Entrada de 16px, 0.6s, ease-out; revelação por scroll.
- Hero com imagem fixa e overlay; sem parallax pesado.
- Chave digital com timer de 5s; PMS com transições de 0.12s.
- Zoom sutil de 3,5% na foto do card de hotel, desligado em `prefers-reduced-motion`.
- `prefers-reduced-motion`: tudo visível, sem animação.
- Conteúdo visível por padrão; o JS adiciona `.js` e só então esconde.

## 7. Acessibilidade

- Uma `<h1>` por página.
- Foco visível, link de pular, `aria-current` nas tabs e no trilho.
- Formulários com labels; selects com nome acessível.
- Contraste: corpo e metadados acima de 4.5:1; axe WCAG 2.1 AA sem violações nas seis páginas da vitrine.
- Estado nunca só por cor: texto e ponto.
- Tabelas e listas com semântica; filtros com `aria-pressed`.
- Movimento reduzido respeitado.

## 8. Conteúdo

- Dados sintéticos e rotulados como demonstração.
- Nenhuma promessa de disponibilidade real, preço real ou reserva real.
- Fotos do Unsplash, uso sob a Unsplash License; ver `CREDITS.md`.
- Nomes de hotéis, hóspedes e avaliações são fictícios.

## 9. O que não fazer

- Reutilizar o Back of House (ardósia, âmbar, Barlow Condensed) na vitrine.
- Reutilizar o Heritage Ledger (papel bone, verde floresta, latão, Fraunces).
- Gradiente roxo, glassmorphism, ícone de robô, “powered by AI”.
- Card arredondado, pílula, sombra difusa ou vidro fosco.
- Foto de banco de imagens sem crédito ou que sugira um cliente real.
- Prometer que a demonstração cria reservas, cobra ou emite chave real.
- Esconder que os dados são sintéticos.
