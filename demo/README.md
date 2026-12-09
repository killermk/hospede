# Hóspede, vitrine demonstrativa

Demonstração white-label do ecossistema hoteleiro, centrada no **Hotel Consagrado**, em Aparecida-SP. O hóspede navega pelo site e pelo app; a equipe opera PMS, chaves, romarias, rooming, manutenção, financeiro e diretoria. Tudo compartilha o mesmo estado de demonstração no navegador.

**Link público:** https://killermk.github.io/hospede/demo/
**Dossiê:** https://killermk.github.io/hospede/
**Dados dos demos:** https://github.com/killermk/hospede-demos

## Como abrir

**Local, a partir da raiz do projeto:**

```powershell
python -m http.server 8023 --directory showcase
```

Depois abra <http://127.0.0.1:8023/index.html>. Para a experiência de celular, abra `app.html` no aparelho ou use o QR da página do app.

> Evite `--directory` com o caminho absoluto que contém “Padrão”; o Python no Windows pode resolver o caminho errado. Use o caminho relativo acima.

## Páginas

### Público

| Página | O que mostra |
|---|---|
| `site.html` | site do Hotel Consagrado: reserva direta, grupos, experiências, localização e app |
| `app.html` | app de demonstração do hóspede no celular: pré-check-in, chave digital e manual, romaria, solicitações com timeline opcional, conta e check-out como solicitação confirmada |

### Apresentação

| Página | O que mostra |
|---|---|
| `index.html` | apresentação do ecossistema, operação ao vivo, módulos, prova de conexão e dores |

### Operação e retaguarda

| Página | O que mostra |
|---|---|
| `pms.html` | 80 quartos (informado pelo proprietário; ficha pública informa 20), central de solicitações antes do chamado, chegadas, partidas com filtros, vistorias, mapa, governança com tarefas e equipe, chamados unificados com contador por perfil e alerta crítico, tarifas, FNRH e movimento do dia |
| `hospedes.html` | ficha única do hóspede: busca, primeira estadia, histórico, preferências, alertas, notas, consentimentos, auditoria e merge |
| `chaves.html` | quadro de 80 chaves manuais, QR, sensor UHF simulado, chaves digitais e trilha; botão **Escanear chave** e atalho para o modo leitor |
| `scan.html` | modo leitor de chaves no celular: câmera lê o QR da plaqueta, identifica a chave e registra a devolução; aceita código digitado e QR do app do hóspede |
| `romarias.html` | mapa de chegada, ETA, recepção, motorista, manifesto e check-in de grupo |
| `rooming.html` | leitura de TXT/MD/CSV/XLSX/DOCX/PDF/imagem, divisão por família e necessidade e guia no app |
| `manutencao.html` | Manutenção: chamados técnicos, orçamentos, portal do fornecedor com troca de perfil, catálogo de produtos com leitura de código, compras e reparo; link para Chamados no PMS |
| `financeiro.html` | entradas, despesas, pedidos, notas, lançamentos, fornecedores, aprovações, importação de PDF/XML/Excel/CSV/imagens, comprovante em PDF e CSV |
| `diretoria.html` | visão da Camila: ocupação, projeção de receita, romarias do dia, manutenção, financeiro, aprovações com alçada aplicável e rejeição registrada |
| `ai.html` | concierge com permissões, escrita em dois passos e auditoria |
| `studio.html` | lista de clientes, editor, prévia, rascunho local e publicação |
| `equipe.html` | app da governança e manutenção: tarefas no celular, tablet bloqueado até o código 1234, conclusão da limpeza e aviso à recepção só quando há vistoria |

Todas as páginas aceitam `?tenant=<slug>`: `consagrado`, `casa-mare`, `hotel-aurora` ou `serra-clara`. A página pública do hotel e o app não exibem a barra de demonstração; a equipe entra pela Área da equipe no rodapé ou pelo link direto. No PMS, o seletor de acesso alterna Ana (Recepção), Bia e Carla (Governança), Tiago (Manutenção) e Camila (Diretoria). A recepção vê Financeiro; somente Camila vê Diretoria. Cada perfil vê as próprias tarefas e chamados, e o botão “Abrir como responsável” leva ao perfil designado.

## Dados e estado

O shell (`assets/js/shell.js`) usa primeiro o JSON local em `assets/data/tenants/` e, se falhar, tenta `killermk/hospede-demos`. Cada tenant tem marca, contato, quartos, conteúdo, PMS, hóspede, grupos, manutenção, chaves, financeiro e rooming.

O `assets/js/demo-store.js` mantém um estado compartilhado por tenant no `localStorage`: reservas, quartos com fase de vistoria/limpeza/manutenção, tarefas, notificações, romarias, chamados, orçamentos, compras, chaves, financeiro, rooming e eventos. É o que faz a reserva do site aparecer no PMS, o check-in liberar a chave no app, o pedido virar chamado e tarefa, o check-out abrir a vistoria da recepção e a compra da manutenção nascer na diretoria.

Para recomeçar a demonstração, use **Recomeçar** na barra de apresentação ou limpe o `localStorage` do navegador.

## Studio

- Cria, duplica, edita e pré-visualiza clientes.
- Salva rascunho em `localStorage` e abre a prévia com `?preview=1`.
- Exporta JSON.
- Liga e desliga, por cliente, o acompanhamento e os avisos do hóspede no app. Ambos começam desligados; avisos só ligam junto com o acompanhamento.
- Preserva o quarto do hóspede ao salvar; só usa o primeiro quarto do PMS se o quarto atual não existir.
- Publica no repositório de dados via GitHub API com token fine-grained (`Contents: Read and write`).
- O token é usado apenas na sessão e não é persistido; nunca vai para o site.

## Publicação

O `scripts/deploy_pages.py` copia `showcase/` para `demo/` dentro do repositório do site. O link fica `https://killermk.github.io/hospede/demo/`.

```powershell
py -3.11 -X utf8 scripts/deploy_pages.py
py -3.11 -X utf8 scripts/check_pages.py
py -3.11 -X utf8 scripts/security_check.py
```

## Limites

- Sem backend, autenticação real, gateway, channel manager, FNRH real ou fechadura real.
- Dados sintéticos; nenhuma reserva, cobrança, chave ou transmissão real.
- O PMS, as chaves, as romarias, o rooming, a manutenção, o financeiro e a IA são demonstrações de interface e regra, não um backend.
- O sensor UHF e o scanner são simulados no navegador. A arquitetura de hardware está em `docs/11-chaves-hardware.md`.
- O app é um PWA estático; o link com `payload` permite abrir a mesma reserva em outro aparelho sem backend.
- Rooming: XLSX, DOCX, PDF e OCR dependem de bibliotecas de CDN; sem internet restam TXT, MD e CSV. PDF escaneado e foto pedem revisão. Use somente dados fictícios nesta demonstração.
- Financeiro: gerencial e ilustrativo; não substitui nota fiscal, contabilidade ou conciliação bancária. A importação é local, com prévia e revisão; imagem não tem OCR nesta demonstração.
- Duas abas do mesmo navegador usam last-write-wins no `localStorage`; para a demo, evite editar o mesmo registro em duas abas ao mesmo tempo.
- Fotos ilustrativas; ver `CREDITS.md`. Nomes de hotéis, hóspedes e avaliações são fictícios, exceto os dados públicos do Hotel Consagrado usados como referência. A Casa Brasil é um fornecedor fictício para a demonstração.


## Movimento

O site e os módulos usam `assets/js/motion.js` e `assets/css/noir-motion.css`: parallax curto do hero, revelação de seções, stagger de cards, header condensado, diálogos e toasts. Tudo é desligado em `prefers-reduced-motion` e não altera o layout.
