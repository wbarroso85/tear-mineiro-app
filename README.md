# Tear Mineiro — Gestão de Estoque, Vendas e Dados

O **Tear Mineiro App** nasceu de uma necessidade real de negócio: substituir o controle manual (caderno e planilhas soltas) de uma operação de venda de tapetes e artesanato por um sistema único, acessível pelo celular e pelo navegador. O aplicativo centraliza o controle de estoque, o registro de vendas com margens variáveis por produto, a gestão de parcelas/crediário e a geração de recibos, transformando o dia a dia comercial em dados organizados para acompanhar faturamento, custos e lucro líquido.

## Principais Funcionalidades

- **Catálogo e Estoque:** Cadastro e edição de produtos com upload e compressão de fotos (via câmera ou galeria) e validação automática de estoque disponível antes de finalizar ou editar pedidos.
- **Precificação e Margem Variável:** Suporte a margens individuais por item (em vez de um markup fixo único), além de cálculo automático de custo total (CMV) e lucro líquido por venda.
- **Flexibilidade Comercial:** Registro de descontos para arredondamento de valor e separação de unidades como brinde (R$ 0,00 na venda, mas mantendo a baixa no estoque e a contabilização correta no custo).
- **Edição Completa de Pedidos:** Ajuste de quantidades, inclusão/remoção de itens e alteração da forma de pagamento com recálculo automático de totais e parcelas.
- **Entrada Opcional e Parcelamento Automático:** Ao registrar ou editar uma venda, é possível informar um valor de entrada (salvo como parcela 0 já paga na data da venda). O saldo restante é dividido nas parcelas com ajuste automático de centavos na última, com a 1ª parcela na data escolhida e as demais geradas automaticamente a cada 30 dias corridos.
- **Controle de Parcelas (Agenda Financeira):** Acompanhamento de recebimentos com filtros rápidos por **Todas**, **Vencidas** e **Este mês** (tratando datas no formato local para evitar erros de fuso horário), além de baixa, estorno de pagamentos e visão clara da dívida no pedido (**Valor final**, **Total pago** e **Saldo devedor**).
- **Amortização de Dívida:** Função dedicada no detalhe do pedido para registrar pagamentos parciais em dois modos:
  - **Reduzir parcelas:** registra o valor amortizado como pago e redistribui o saldo restante igualmente entre as parcelas em aberto.
  - **Quitar próximas parcelas:** quita as parcelas em aberto por ordem de vencimento e abate o restante da parcela seguinte.
- **Recibo via WhatsApp:** Geração automática de recibo estruturado com itens, descontos, brindes, entrada/amortização, saldo devedor, situação das parcelas e **chave Pix** para pagamento, pronto para envio direto ao cliente pelo WhatsApp.
- **Prova de Entrega:** Anexo opcional de foto da entrega vinculada ao pedido.
- **Relatórios e Exportação para BI:** Painel de resumo por período (faturamento bruto/líquido, custo total, brindes, descontos, ticket médio e margem por forma de pagamento) com exportação em CSV formatado para análise em Excel e dashboards de BI.

## Tecnologias Utilizadas

- **Frontend (Web e Mobile):** React Native + Expo (`npx expo export -p web`)
- **Backend, Banco de Dados e Storage:** Supabase (PostgreSQL, autenticação de usuários, armazenamento de imagens e políticas de Row-Level Security — RLS)
- **Deploy e Versionamento:** Vercel (aplicação web) e GitHub / GitHub Pages (código-fonte e vitrine/catálogo)
- **Análise de Dados:** Exportação estruturada em CSV (`;`, UTF-8) para acompanhamento em Excel e painéis de BI (como Looker Studio)

## Uso de IA no Desenvolvimento

Este projeto foi construído com o apoio de IA generativa como copiloto para acelerar a escrita de código, queries, ajustes de interface e resolução de bugs. O meu papel direto esteve na parte de negócio, dados e confiabilidade do sistema:

- **Levantamento de requisitos e regras de negócio:** Definição de como tratar margens variáveis, brindes no CMV, descontos, entrada opcional, amortização de dívidas, estorno de parcelas e validação de estoque.
- **Validação de dados e testes reais:** Conferência de cálculos financeiros, correção de bugs práticos do uso diário (como fuso horário em vencimentos, ajuste de centavos e recálculo de parcelas) e validação com o fluxo real da operação.
- **Segurança e boas práticas:** Configuração de autenticação, controle de acesso por linha (RLS no Supabase) e cuidados básicos com privacidade de dados (LGPD).

## Telas do Sistema

<!-- Adicione ou mantenha seus prints aqui -->

## Segurança e Privacidade

Este repositório contém apenas o código-fonte da aplicação. Nenhuma chave sensível, credencial de acesso ou dado real de clientes/vendas está exposto no código público. As variáveis de ambiente e as regras de acesso ao banco de dados são gerenciadas separadamente no Supabase com autenticação e políticas de RLS ativas.
