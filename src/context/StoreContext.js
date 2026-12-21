import React, { createContext, useState, useEffect, useContext } from 'react';
import { Alert } from 'react-native';
import { supabase } from '../services/supabase';

const StoreContext = createContext();

export function StoreProvider({ children }) {
  const [produtos, setProdutos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [parcelas, setParcelas] = useState([]);
  const [loading, setLoading] = useState(true);

  const mapProdutoFromDB = (row) => ({
    id: row.id,
    codigo: row.codigo,
    nome: row.nome,
    medidasCor: row.medidas_cor || '',
    valorCusto: Number(row.valor_custo) || 0,
    valorVenda: Number(row.valor_venda) || 0,
    quantidade: Number(row.quantidade) || 0,
    imagemUrl: row.imagem_url || '',
    descricao: row.descricao || '',
    ativoCatalogo: row.ativo_catalogo !== false,
  });

  const mapClienteFromDB = (row, idx = 0) => ({
    id: row.id,
    codigo: row.codigo || `CLI-${String(idx + 1).padStart(3, '0')}`,
    nome: row.nome,
    telefone: row.telefone,
    observacao: row.observacao || '',
  });

  const mapPedidoFromDB = (row) => ({
    id: row.id,
    codigo: row.codigo,
    clienteId: row.cliente_id,
    clienteNome: row.cliente_nome,
    dataISO: row.data_iso,
    formaPagamento: row.forma_pagamento,
    statusPagamento: row.status_pagamento,
    total: Number(row.total) || 0,
    desconto: Number(row.desconto) || 0,
    itens: Array.isArray(row.itens) ? row.itens : [],
    fotoEntregaUrl: row.foto_entrega_url || '',
  });

  const mapParcelaFromDB = (row) => ({
    id: row.id,
    pedidoId: row.pedido_id,
    codigoPedido: row.codigo_pedido,
    clienteId: row.cliente_id,
    clienteNome: row.cliente_nome,
    numeroParcela: Number(row.numero_parcela) || 1,
    totalParcelas: Number(row.total_parcelas) || 1,
    valor: Number(row.valor) || 0,
    vencimentoISO: row.vencimento_iso,
    paga: Boolean(row.paga),
    dataPagamentoISO: row.data_pagamento_iso || null,
  });

  const carregarDados = async () => {
    try {
      const [resProd, resCli, resPed, resParc] = await Promise.all([
        supabase.from('produtos').select('*').order('codigo', { ascending: true }),
        supabase.from('clientes').select('*').order('nome', { ascending: true }),
        supabase.from('pedidos').select('*').order('created_at', { ascending: false }),
        supabase.from('parcelas').select('*').order('vencimento_iso', { ascending: true }),
      ]);

      if (resProd.error) throw resProd.error;
      if (resCli.error) throw resCli.error;
      if (resPed.error) throw resPed.error;
      if (resParc.error) throw resParc.error;

      setProdutos((resProd.data || []).map(mapProdutoFromDB));
      setClientes((resCli.data || []).map((r, i) => mapClienteFromDB(r, i)));
      setPedidos((resPed.data || []).map(mapPedidoFromDB));
      setParcelas((resParc.data || []).map(mapParcelaFromDB));
    } catch (error) {
      console.error('Erro ao carregar dados do Supabase:', error);
      Alert.alert('Erro de conexão', 'Não foi possível carregar os dados online.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarDados();

    const channel = supabase
      .channel('tear-mineiro-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'produtos' }, carregarDados)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clientes' }, carregarDados)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, carregarDados)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parcelas' }, carregarDados)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const gerarProximoCodigoProduto = () => {
    const maiorNumero = produtos.reduce((max, item) => {
      const match = String(item.codigo || '').match(/^TM(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        return num > max ? num : max;
      }
      return max;
    }, 0);
    return `TM${String(maiorNumero + 1).padStart(3, '0')}`;
  };

  const parseValorBR = (val) => {
    if (typeof val === 'number') return val;
    if (!val) return 0;
    const limpo = String(val).replace(/\./g, '').replace(',', '.');
    return parseFloat(limpo) || 0;
  };

  const addProduto = async (novoProduto) => {
    const id = String(Date.now());
    const codigo = novoProduto.codigo?.trim()
      ? novoProduto.codigo.trim().toUpperCase()
      : gerarProximoCodigoProduto();

    const custoNum = parseValorBR(novoProduto.valorCusto);
    const vendaInformada = parseValorBR(novoProduto.valorVenda);
    const vendaCalculada = vendaInformada > 0
      ? vendaInformada
      : Number((custoNum * 2.2).toFixed(2));

    const registroDB = {
      id,
      codigo,
      nome: novoProduto.nome.trim(),
      medidas_cor: (novoProduto.medidasCor || '').trim(),
      valor_custo: custoNum,
      valor_venda: vendaCalculada,
      quantidade: parseInt(novoProduto.quantidade, 10) || 0,
      imagem_url: (novoProduto.imagemUrl || '').trim() || null,
      descricao: (novoProduto.descricao || '').trim() || null,
      ativo_catalogo: novoProduto.ativoCatalogo !== false,
    };

    const { error } = await supabase.from('produtos').insert([registroDB]);
    if (error) {
      Alert.alert('Erro ao salvar item', error.message);
      throw error;
    }

    const itemLocal = mapProdutoFromDB(registroDB);
    setProdutos((prev) => [...prev, itemLocal]);
    return itemLocal;
  };

  const updateProduto = async (produtoAtualizado) => {
    const custoNum = parseValorBR(produtoAtualizado.valorCusto);
    const vendaInformada = parseValorBR(produtoAtualizado.valorVenda);
    const vendaFinal = vendaInformada > 0
      ? vendaInformada
      : Number((custoNum * 2.2).toFixed(2));

    const registroDB = {
      codigo: produtoAtualizado.codigo,
      nome: produtoAtualizado.nome,
      medidas_cor: produtoAtualizado.medidasCor || '',
      valor_custo: custoNum,
      valor_venda: vendaFinal,
      quantidade: parseInt(produtoAtualizado.quantidade, 10) || 0,
      imagem_url: produtoAtualizado.imagemUrl || null,
      descricao: produtoAtualizado.descricao || null,
      ativo_catalogo: produtoAtualizado.ativoCatalogo !== false,
    };

    const { error } = await supabase
      .from('produtos')
      .update(registroDB)
      .eq('id', produtoAtualizado.id);

    if (error) {
      Alert.alert('Erro ao atualizar item', error.message);
      throw error;
    }

    setProdutos((prev) =>
      prev.map((p) =>
        p.id === produtoAtualizado.id
          ? { ...p, ...produtoAtualizado, valorCusto: custoNum, valorVenda: vendaFinal }
          : p
      )
    );
  };

  const updateEstoqueQuantidade = async (id, novaQuantidade) => {
    const qtdFinal = Math.max(0, parseInt(novaQuantidade, 10) || 0);
    const { error } = await supabase
      .from('produtos')
      .update({ quantidade: qtdFinal })
      .eq('id', id);

    if (error) {
      Alert.alert('Erro ao atualizar estoque', error.message);
      return;
    }

    setProdutos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, quantidade: qtdFinal } : p))
    );
  };

  const deleteProduto = async (id) => {
    const produtoAlvo = produtos.find((p) => p.id === id);

    const { error } = await supabase.from('produtos').delete().eq('id', id);
    if (error) {
      Alert.alert('Erro ao excluir item', error.message);
      throw error;
    }

    if (produtoAlvo?.imagemUrl) {
      try {
        const partes = produtoAlvo.imagemUrl.split('/storage/v1/object/public/produtos/');
        if (partes.length === 2 && partes[1]) {
          await supabase.storage.from('produtos').remove([partes[1]]);
        }
      } catch (errStorage) {
        console.warn('Aviso: não foi possível remover imagem do Storage:', errStorage);
      }
    }

    setProdutos((prev) => prev.filter((p) => p.id !== id));
  };

  const addCliente = async (novoCliente) => {
    const id = String(Date.now());
    const registroDB = {
      id,
      nome: novoCliente.nome.trim(),
      telefone: novoCliente.telefone.trim(),
      observacao: (novoCliente.observacao || '').trim(),
    };

    const { error } = await supabase.from('clientes').insert([registroDB]);
    if (error) {
      Alert.alert('Erro ao cadastrar cliente', error.message);
      throw error;
    }

    const cliLocal = mapClienteFromDB(registroDB, clientes.length);
    setClientes((prev) => [...prev, cliLocal]);
    return cliLocal;
  };

  const updateCliente = async (clienteAtualizado) => {
    const registroDB = {
      nome: clienteAtualizado.nome.trim(),
      telefone: clienteAtualizado.telefone.trim(),
      observacao: (clienteAtualizado.observacao || '').trim(),
    };

    const { error } = await supabase
      .from('clientes')
      .update(registroDB)
      .eq('id', clienteAtualizado.id);

    if (error) {
      Alert.alert('Erro ao atualizar cliente', error.message);
      throw error;
    }

    setClientes((prev) =>
      prev.map((c) => (c.id === clienteAtualizado.id ? { ...c, ...clienteAtualizado } : c))
    );
  };

  const deleteCliente = async (id) => {
    const { error } = await supabase.from('clientes').delete().eq('id', id);
    if (error) {
      Alert.alert('Erro ao excluir cliente', error.message);
      throw error;
    }
    setClientes((prev) => prev.filter((c) => c.id !== id));
  };

  const deletePedido = async (pedidoId, devolverEstoque = true) => {
    const pedidoAlvo = pedidos.find((p) => p.id === pedidoId);

    if (devolverEstoque && pedidoAlvo && Array.isArray(pedidoAlvo.itens)) {
      for (const item of pedidoAlvo.itens) {
        const prodAtual = produtos.find((p) => p.id === item.produtoId);
        if (prodAtual) {
          const novaQtd = prodAtual.quantidade + (Number(item.quantidade) || 0);
          await supabase
            .from('produtos')
            .update({ quantidade: novaQtd })
            .eq('id', item.produtoId);
        }
      }
    }

    const { error: errParc } = await supabase
      .from('parcelas')
      .delete()
      .eq('pedido_id', pedidoId);

    if (errParc) {
      Alert.alert('Erro ao excluir parcelas do pedido', errParc.message);
      throw errParc;
    }

    const { error: errPed } = await supabase
      .from('pedidos')
      .delete()
      .eq('id', pedidoId);

    if (errPed) {
      Alert.alert('Erro ao excluir pedido', errPed.message);
      throw errPed;
    }

    if (pedidoAlvo?.fotoEntregaUrl) {
      try {
        const partes = pedidoAlvo.fotoEntregaUrl.split('/storage/v1/object/public/produtos/');
        if (partes.length === 2 && partes[1]) {
          await supabase.storage.from('produtos').remove([partes[1]]);
        }
      } catch (errStorage) {
        console.warn('Aviso: não foi possível remover foto de entrega do Storage:', errStorage);
      }
    }

    await carregarDados();
  };

  const updatePedido = async ({
    pedidoId,
    itensAtualizados,
    desconto = 0,
    formaPagamento,
    numParcelas,
    dataPrimeiraParcelaISO,
    recalcularParcelas = true,
  }) => {
    const pedidoAlvo = pedidos.find((p) => p.id === pedidoId);
    if (!pedidoAlvo) {
      throw new Error('Pedido não encontrado.');
    }

    const itensAntigos = Array.isArray(pedidoAlvo.itens) ? pedidoAlvo.itens : [];
    const itensNovos = (itensAtualizados || []).map((i) => {
      const prodRef = produtos.find((p) => p.id === i.produtoId);
      const custoSnap =
        i.valorCustoUnitario !== undefined && i.valorCustoUnitario !== null
          ? Number(i.valorCustoUnitario) || 0
          : i.valorCusto !== undefined && i.valorCusto !== null
          ? Number(i.valorCusto) || 0
          : Number(prodRef?.valorCusto) || 0;
      return {
        linhaId: i.linhaId || `${i.produtoId}-${i.isBrinde ? 'brinde' : 'normal'}`,
        produtoId: i.produtoId,
        codigo: i.codigo,
        nome: i.nome,
        medidasCor: i.medidasCor || '',
        quantidade: Math.max(1, parseInt(i.quantidade, 10) || 1),
        valorUnitario: i.isBrinde ? 0 : Math.max(0, Number(i.valorUnitario) || 0),
        valorCustoUnitario: custoSnap,
        isBrinde: Boolean(i.isBrinde),
      };
    });

    // Calcula diferença de estoque por produto (qtdNova - qtdAntiga)
    const mapaAntigo = {};
    for (const item of itensAntigos) {
      if (!item.produtoId) continue;
      mapaAntigo[item.produtoId] = (mapaAntigo[item.produtoId] || 0) + (Number(item.quantidade) || 0);
    }

    const mapaNovo = {};
    for (const item of itensNovos) {
      if (!item.produtoId) continue;
      mapaNovo[item.produtoId] = (mapaNovo[item.produtoId] || 0) + (Number(item.quantidade) || 0);
    }

    const todosProdutoIds = new Set([...Object.keys(mapaAntigo), ...Object.keys(mapaNovo)]);
    for (const prodId of todosProdutoIds) {
      const delta = (mapaNovo[prodId] || 0) - (mapaAntigo[prodId] || 0);
      if (delta === 0) continue;
      const prodAtual = produtos.find((p) => p.id === prodId);
      if (prodAtual) {
        const novaQtdEstoque = Math.max(0, prodAtual.quantidade - delta);
        const { error: errEst } = await supabase
          .from('produtos')
          .update({ quantidade: novaQtdEstoque })
          .eq('id', prodId);
        if (errEst) {
          Alert.alert('Erro ao ajustar estoque', errEst.message);
          throw errEst;
        }
      }
    }

    const subtotal = itensNovos.reduce(
      (acc, item) => acc + item.valorUnitario * item.quantidade,
      0
    );
    const descontoFinal = Math.max(0, Math.min(subtotal, parseValorBR(desconto)));
    const novoTotal = Number(Math.max(0, subtotal - descontoFinal).toFixed(2));

    const formaFinal = formaPagamento || pedidoAlvo.formaPagamento;
    const isParcelado = formaFinal === 'Parcelado/Crediário';
    let novoStatus = isParcelado ? 'Parcelado (Em aberto)' : 'Pago';

    if (isParcelado && !recalcularParcelas) {
      const parcelasDoPedido = parcelas.filter((p) => p.pedidoId === pedidoId);
      if (parcelasDoPedido.length > 0 && parcelasDoPedido.every((p) => p.paga)) {
        novoStatus = 'Quitado';
      }
    }

    const { error: errPed } = await supabase
      .from('pedidos')
      .update({
        itens: itensNovos,
        total: novoTotal,
        desconto: descontoFinal,
        forma_pagamento: formaFinal,
        status_pagamento: novoStatus,
      })
      .eq('id', pedidoId);

    if (errPed) {
      Alert.alert('Erro ao atualizar pedido', errPed.message);
      throw errPed;
    }

    if (!isParcelado) {
      await supabase.from('parcelas').delete().eq('pedido_id', pedidoId);
    } else if (recalcularParcelas) {
      const { error: errDelParc } = await supabase
        .from('parcelas')
        .delete()
        .eq('pedido_id', pedidoId);

      if (errDelParc) {
        Alert.alert('Erro ao atualizar parcelas antigas', errDelParc.message);
        throw errDelParc;
      }

      const qtdParc = Math.max(1, parseInt(numParcelas, 10) || 1);
      const valorParcela = Number((novoTotal / qtdParc).toFixed(2));
      const dataBaseISO = dataPrimeiraParcelaISO || new Date().toISOString().split('T')[0];
      const [anoBase, mesBase, diaBase] = dataBaseISO.split('-').map(Number);

      const novasParcelasDB = [];
      for (let i = 0; i < qtdParc; i++) {
        const dataVenc = new Date(anoBase, (mesBase - 1) + i, diaBase);
        const vencISO = dataVenc.toISOString().split('T')[0];

        novasParcelasDB.push({
          id: `${pedidoId}-P${i + 1}-${Date.now()}`,
          pedido_id: pedidoId,
          codigo_pedido: pedidoAlvo.codigo,
          cliente_id: pedidoAlvo.clienteId,
          cliente_nome: pedidoAlvo.clienteNome,
          numero_parcela: i + 1,
          total_parcelas: qtdParc,
          valor: valorParcela,
          vencimento_iso: vencISO,
          paga: false,
          data_pagamento_iso: null,
        });
      }

      if (novasParcelasDB.length > 0) {
        const { error: errInsParc } = await supabase.from('parcelas').insert(novasParcelasDB);
        if (errInsParc) {
          Alert.alert('Erro ao recriar parcelas', errInsParc.message);
          throw errInsParc;
        }
      }
    }

    await carregarDados();
  };

  const updatePedidoFotoEntrega = async (pedidoId, fotoEntregaUrl) => {
    const urlLimpa = (fotoEntregaUrl || '').trim() || null;

    const { error } = await supabase
      .from('pedidos')
      .update({ foto_entrega_url: urlLimpa })
      .eq('id', pedidoId);

    if (error) {
      Alert.alert('Erro ao salvar foto da entrega', error.message);
      throw error;
    }

    setPedidos((prev) =>
      prev.map((ped) =>
        ped.id === pedidoId ? { ...ped, fotoEntregaUrl: urlLimpa || '' } : ped
      )
    );
  };

  const registrarVenda = async ({
    cliente,
    itensCarrinho,
    desconto = 0,
    formaPagamento,
    numParcelas,
    dataPrimeiraParcelaISO,
    fotoEntregaUrl,
  }) => {
    const agora = new Date();
    const pedidoId = String(agora.getTime());
    const codigoPedido = `PED-${String(pedidos.length + 1).padStart(3, '0')}`;
    const dataHojeISO = agora.toISOString().split('T')[0];

    const subtotalVenda = itensCarrinho.reduce(
      (acc, item) =>
        acc + (item.isBrinde ? 0 : (Number(item.valorUnitario) || 0)) * item.quantidade,
      0
    );
    const descontoFinal = Math.max(0, Math.min(subtotalVenda, parseValorBR(desconto)));
    const totalVenda = Number(Math.max(0, subtotalVenda - descontoFinal).toFixed(2));

    const isParcelado = formaPagamento === 'Parcelado/Crediário';
    const statusPagamento = isParcelado ? 'Parcelado (Em aberto)' : 'Pago';

    const itensResumo = itensCarrinho.map((i) => {
      const prodRef = produtos.find((p) => p.id === i.produtoId);
      const custoSnap =
        i.valorCustoUnitario !== undefined && i.valorCustoUnitario !== null
          ? Number(i.valorCustoUnitario) || 0
          : i.valorCusto !== undefined && i.valorCusto !== null
          ? Number(i.valorCusto) || 0
          : Number(prodRef?.valorCusto) || 0;
      return {
        linhaId: i.linhaId || `${i.produtoId}-${i.isBrinde ? 'brinde' : 'normal'}`,
        produtoId: i.produtoId,
        codigo: i.codigo,
        nome: i.nome,
        medidasCor: i.medidasCor,
        quantidade: i.quantidade,
        valorUnitario: i.isBrinde ? 0 : Number(i.valorUnitario) || 0,
        valorCustoUnitario: custoSnap,
        isBrinde: Boolean(i.isBrinde),
      };
    });

    const pedidoDB = {
      id: pedidoId,
      codigo: codigoPedido,
      cliente_id: cliente.id,
      cliente_nome: cliente.nome,
      data_iso: dataHojeISO,
      forma_pagamento: formaPagamento,
      status_pagamento: statusPagamento,
      total: totalVenda,
      desconto: descontoFinal,
      itens: itensResumo,
      foto_entrega_url: (fotoEntregaUrl || '').trim() || null,
    };

    const { error: errPedido } = await supabase.from('pedidos').insert([pedidoDB]);
    if (errPedido) {
      Alert.alert('Erro ao registrar pedido', errPedido.message);
      throw errPedido;
    }

    const mapaBaixa = {};
    for (const item of itensCarrinho) {
      if (!item.produtoId) continue;
      mapaBaixa[item.produtoId] = (mapaBaixa[item.produtoId] || 0) + (Number(item.quantidade) || 0);
    }
    for (const [prodId, qtdBaixar] of Object.entries(mapaBaixa)) {
      const prodAtual = produtos.find((p) => p.id === prodId);
      if (prodAtual) {
        const novaQtd = Math.max(0, prodAtual.quantidade - qtdBaixar);
        await supabase
          .from('produtos')
          .update({ quantidade: novaQtd })
          .eq('id', prodId);
      }
    }

    const novasParcelasDB = [];
    if (isParcelado) {
      const qtdParc = Math.max(1, parseInt(numParcelas, 10) || 1);
      const valorParcela = Number((totalVenda / qtdParc).toFixed(2));
      const [anoBase, mesBase, diaBase] = (dataPrimeiraParcelaISO || dataHojeISO)
        .split('-')
        .map(Number);

      for (let i = 0; i < qtdParc; i++) {
        const dataVenc = new Date(anoBase, (mesBase - 1) + i, diaBase);
        const vencISO = dataVenc.toISOString().split('T')[0];

        novasParcelasDB.push({
          id: `${pedidoId}-P${i + 1}`,
          pedido_id: pedidoId,
          codigo_pedido: codigoPedido,
          cliente_id: cliente.id,
          cliente_nome: cliente.nome,
          numero_parcela: i + 1,
          total_parcelas: qtdParc,
          valor: valorParcela,
          vencimento_iso: vencISO,
          paga: false,
          data_pagamento_iso: null,
        });
      }

      if (novasParcelasDB.length > 0) {
        const { error: errParc } = await supabase.from('parcelas').insert(novasParcelasDB);
        if (errParc) {
          Alert.alert('Erro ao gerar parcelas', errParc.message);
          throw errParc;
        }
      }
    }

    await carregarDados();
  };

  const marcarParcelaComoPaga = async (parcelaId) => {
    const hojeISO = new Date().toISOString().split('T')[0];
    const parcelaAlvo = parcelas.find((p) => p.id === parcelaId);
    if (!parcelaAlvo) return;

    const { error } = await supabase
      .from('parcelas')
      .update({ paga: true, data_pagamento_iso: hojeISO })
      .eq('id', parcelaId);

    if (error) {
      Alert.alert('Erro ao baixar parcela', error.message);
      return;
    }

    const parcelasAtualizadas = parcelas.map((p) =>
      p.id === parcelaId ? { ...p, paga: true, dataPagamentoISO: hojeISO } : p
    );
    setParcelas(parcelasAtualizadas);

    const parcelasDoPedido = parcelasAtualizadas.filter(
      (p) => p.pedidoId === parcelaAlvo.pedidoId
    );
    const todasPagas = parcelasDoPedido.every((p) => p.paga);

    if (todasPagas) {
      await supabase
        .from('pedidos')
        .update({ status_pagamento: 'Quitado' })
        .eq('id', parcelaAlvo.pedidoId);

      setPedidos((prev) =>
        prev.map((ped) =>
          ped.id === parcelaAlvo.pedidoId ? { ...ped, statusPagamento: 'Quitado' } : ped
        )
      );
    }
  };

  const cancelarPagamentoParcela = async (parcelaId) => {
    const parcelaAlvo = parcelas.find((p) => p.id === parcelaId);
    if (!parcelaAlvo) return;

    const { error } = await supabase
      .from('parcelas')
      .update({ paga: false, data_pagamento_iso: null })
      .eq('id', parcelaId);

    if (error) {
      Alert.alert('Erro ao estornar pagamento', error.message);
      return;
    }

    const parcelasAtualizadas = parcelas.map((p) =>
      p.id === parcelaId ? { ...p, paga: false, dataPagamentoISO: null } : p
    );
    setParcelas(parcelasAtualizadas);

    const { error: errPed } = await supabase
      .from('pedidos')
      .update({ status_pagamento: 'Parcelado (Em aberto)' })
      .eq('id', parcelaAlvo.pedidoId);

    if (!errPed) {
      setPedidos((prev) =>
        prev.map((ped) =>
          ped.id === parcelaAlvo.pedidoId
            ? { ...ped, statusPagamento: 'Parcelado (Em aberto)' }
            : ped
        )
      );
    }
  };

  return (
    <StoreContext.Provider
      value={{
        produtos,
        clientes,
        pedidos,
        parcelas,
        loading,
        recarregarDados: carregarDados,
        gerarProximoCodigoProduto,
        addProduto,
        updateProduto,
        updateEstoqueQuantidade,
        deleteProduto,
        addCliente,
        updateCliente,
        deleteCliente,
        deletePedido,
        updatePedido,
        updatePedidoFotoEntrega,
        registrarVenda,
        marcarParcelaComoPaga,
        cancelarPagamentoParcela,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  return useContext(StoreContext);
}
