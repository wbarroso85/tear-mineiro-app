import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  Platform,
  Image,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useStore } from '../context/StoreContext';
import { supabase } from '../services/supabase';
import {
  formatCurrency,
  formatDateBR,
  getTodayBR,
  parseDateBRToISO,
} from '../utils/formatters';

const CHAVE_PIX = 'thais.schwarz@hotmail.com';

const FORMAS_PAGAMENTO = [
  'Pix',
  'Dinheiro',
  'Cartão de Débito',
  'Cartão de Crédito',
  'Parcelado/Crediário',
];

function getFirstDayOfMonthBR() {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, '0');
  const ano = now.getFullYear();
  return `01/${mes}/${ano}`;
}

function getHojeLocalISO() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function getLabelParcela(parc) {
  if (Number(parc.numeroParcela) === 0) return 'Entrada';
  if (Number(parc.numeroParcela) === -1) return 'Amortização';
  return `Parcela ${parc.numeroParcela}/${parc.totalParcelas}`;
}

const comprimirImagemWeb = (file, maxWidth = 1000, quality = 0.78) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;

        if (width > maxWidth || height > maxWidth) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxWidth) / height);
            height = maxWidth;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Falha ao comprimir imagem'));
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export default function PedidosAgendaScreen() {
  const {
    produtos,
    clientes,
    pedidos,
    parcelas,
    marcarParcelaComoPaga,
    cancelarPagamentoParcela,
    amortizarPedido,
    deletePedido,
    updatePedido,
    updatePedidoFotoEntrega,
  } = useStore();
  const [abaAtiva, setAbaAtiva] = useState('AGENDA');
  const [pedidoDetalheId, setPedidoDetalheId] = useState(null);
  const [buscaParcelas, setBuscaParcelas] = useState('');
  const [filtroStatusParcela, setFiltroStatusParcela] = useState('TODAS'); // TODAS | VENCIDAS | MES_ATUAL
  const [buscaPedidos, setBuscaPedidos] = useState('');
  const [filtroStatusPedido, setFiltroStatusPedido] = useState('TODOS'); // TODOS | EM_ABERTO | QUITADOS

  const [dataInicioBR, setDataInicioBR] = useState(getFirstDayOfMonthBR());
  const [dataFimBR, setDataFimBR] = useState(getTodayBR());
  const [filtroAplicado, setFiltroAplicado] = useState({
    inicioISO: parseDateBRToISO(getFirstDayOfMonthBR()),
    fimISO: parseDateBRToISO(getTodayBR()),
  });

  const [enviandoFotoId, setEnviandoFotoId] = useState(null);
  const [fotoModalUrl, setFotoModalUrl] = useState('');
  const [fotoModalTitulo, setFotoModalTitulo] = useState('');
  const pedidoAlvoFotoRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galeriaInputRef = useRef(null);

  // Estados do modal de edição de pedido
  const [pedidoEmEdicao, setPedidoEmEdicao] = useState(null);
  const [itensEdicao, setItensEdicao] = useState([]);
  const [descontoEdicao, setDescontoEdicao] = useState('');
  const [entradaEdicao, setEntradaEdicao] = useState('');
  const [formaEdicao, setFormaEdicao] = useState('Pix');
  const [numParcelasEdicao, setNumParcelasEdicao] = useState('2');
  const [dataPrimeiraParcelaBR, setDataPrimeiraParcelaBR] = useState(getTodayBR());
  const [buscaProdutoEdicao, setBuscaProdutoEdicao] = useState('');
  const [mostrarListaProdutos, setMostrarListaProdutos] = useState(false);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  // Estados do modal de amortização
  const [pedidoAmortizando, setPedidoAmortizando] = useState(null);
  const [valorAmortizacaoInput, setValorAmortizacaoInput] = useState('');
  const [dataAmortizacaoBR, setDataAmortizacaoBR] = useState(getTodayBR());
  const [modoAmortizacao, setModoAmortizacao] = useState('REDUZIR_PARCELAS'); // REDUZIR_PARCELAS | QUITAR_PROXIMAS
  const [salvandoAmortizacao, setSalvandoAmortizacao] = useState(false);

  const parcelasEmAberto = useMemo(() => {
    return parcelas
      .filter((p) => !p.paga)
      .sort((a, b) => a.vencimentoISO.localeCompare(b.vencimentoISO));
  }, [parcelas]);

  const hojeISO = getHojeLocalISO();
  const mesAtualPrefixo = hojeISO.slice(0, 7);

  const contagensParcelas = useMemo(() => {
    const vencidas = parcelasEmAberto.filter(
      (p) => (p.vencimentoISO || '').slice(0, 10) < hojeISO
    ).length;
    const mesAtual = parcelasEmAberto.filter((p) => {
      const vencISO = (p.vencimentoISO || '').slice(0, 10);
      return vencISO.startsWith(mesAtualPrefixo) && vencISO >= hojeISO;
    }).length;
    return {
      todas: parcelasEmAberto.length,
      vencidas,
      mesAtual,
    };
  }, [parcelasEmAberto, hojeISO, mesAtualPrefixo]);

  const parcelasFiltradas = useMemo(() => {
    const termo = buscaParcelas.trim().toLowerCase();

    return parcelasEmAberto.filter((p) => {
      const vencISO = (p.vencimentoISO || '').slice(0, 10);
      if (filtroStatusParcela === 'VENCIDAS' && vencISO >= hojeISO) {
        return false;
      }
      if (
        filtroStatusParcela === 'MES_ATUAL' &&
        (!vencISO.startsWith(mesAtualPrefixo) || vencISO < hojeISO)
      ) {
        return false;
      }
      if (!termo) return true;
      return (
        (p.clienteNome || '').toLowerCase().includes(termo) ||
        (p.codigoPedido || '').toLowerCase().includes(termo) ||
        formatDateBR(p.vencimentoISO).includes(termo)
      );
    });
  }, [parcelasEmAberto, buscaParcelas, filtroStatusParcela, hojeISO, mesAtualPrefixo]);

  const pedidosFiltrados = useMemo(() => {
    const termo = buscaPedidos.trim().toLowerCase();

    return pedidos.filter((p) => {
      const emAberto = p.statusPagamento === 'Parcelado (Em aberto)';
      if (filtroStatusPedido === 'EM_ABERTO' && !emAberto) {
        return false;
      }
      if (filtroStatusPedido === 'QUITADOS' && emAberto) {
        return false;
      }
      if (!termo) return true;
      const itensTexto = Array.isArray(p.itens)
        ? p.itens.map((i) => `${i.nome || ''} ${i.codigo || ''}`).join(' ').toLowerCase()
        : '';
      return (
        (p.clienteNome || '').toLowerCase().includes(termo) ||
        (p.codigo || '').toLowerCase().includes(termo) ||
        (p.formaPagamento || '').toLowerCase().includes(termo) ||
        formatDateBR(p.dataISO).includes(termo) ||
        itensTexto.includes(termo)
      );
    });
  }, [pedidos, buscaPedidos, filtroStatusPedido]);

  const pedidoDetalhe = useMemo(
    () => pedidos.find((p) => p.id === pedidoDetalheId) || null,
    [pedidos, pedidoDetalheId]
  );

  const abrirCameraPedido = (pedido) => {
    pedidoAlvoFotoRef.current = pedido;
    cameraInputRef.current?.click();
  };

  const abrirGaleriaPedido = (pedido) => {
    pedidoAlvoFotoRef.current = pedido;
    galeriaInputRef.current?.click();
  };

  const handleFotoEntregaSelecionada = async (event) => {
    const file = event?.target?.files?.[0];
    const pedidoAlvo = pedidoAlvoFotoRef.current;
    if (!file || !pedidoAlvo) return;

    try {
      setEnviandoFotoId(pedidoAlvo.id);
      const blobComprimido = await comprimirImagemWeb(file, 1000, 0.78);
      const fileName = `entrega-${pedidoAlvo.codigo}-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('produtos')
        .upload(fileName, blobComprimido, {
          contentType: 'image/jpeg',
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('produtos').getPublicUrl(fileName);
      await updatePedidoFotoEntrega(pedidoAlvo.id, data.publicUrl);
    } catch (err) {
      console.error(err);
      Alert.alert('Erro na foto', err.message || 'Não foi possível enviar a foto de entrega.');
    } finally {
      setEnviandoFotoId(null);
      pedidoAlvoFotoRef.current = null;
      if (event?.target) event.target.value = '';
    }
  };

  const parseValorBR = (val) => {
    if (typeof val === 'number') return val;
    if (!val) return 0;
    const limpo = String(val).replace(/\./g, '').replace(',', '.');
    return Math.max(0, parseFloat(limpo) || 0);
  };

  const getResumoDividaPedido = (pedidoId, totalPedido) => {
    const lista = parcelas.filter((p) => p.pedidoId === pedidoId);
    const totalPago = lista
      .filter((p) => p.paga)
      .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
    const saldoDevedor = lista
      .filter((p) => !p.paga)
      .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
    return {
      totalDivida: Number(totalPedido) || 0,
      totalPago: Number(totalPago.toFixed(2)),
      saldoDevedor: Number(saldoDevedor.toFixed(2)),
      temParcelas: lista.length > 0,
      temEmAberto: lista.some((p) => !p.paga),
    };
  };

  // --- Recibo de Venda (WhatsApp) ---
  const gerarTextoRecibo = (pedido) => {
    const linhasItens = (pedido.itens || []).map((prod) => {
      const subtotalItem = (Number(prod.valorUnitario) || 0) * (Number(prod.quantidade) || 0);
      const sufixoBrinde = prod.isBrinde || Number(prod.valorUnitario) === 0 ? ' (BRINDE)' : '';
      const valorTexto = prod.isBrinde || Number(prod.valorUnitario) === 0
        ? 'R$ 0,00'
        : formatCurrency(subtotalItem);
      const detalhes = prod.medidasCor ? ` (${prod.medidasCor})` : '';
      return `• ${prod.quantidade}x ${prod.nome}${detalhes}${sufixoBrinde} - ${valorTexto}`;
    });

    const subtotal = (pedido.itens || []).reduce(
      (acc, i) => acc + (i.isBrinde ? 0 : (Number(i.valorUnitario) || 0)) * (Number(i.quantidade) || 0),
      0
    );
    const descontoVal = Number(pedido.desconto) || 0;

    const parcelasDoPedido = parcelas
      .filter((p) => p.pedidoId === pedido.id)
      .sort((a, b) => {
        if (a.numeroParcela === 0 && b.numeroParcela !== 0) return -1;
        if (b.numeroParcela === 0 && a.numeroParcela !== 0) return 1;
        return (a.vencimentoISO || '').localeCompare(b.vencimentoISO || '');
      });

    let blocoPagamento = `Pagamento: ${pedido.formaPagamento}\nStatus: ${pedido.statusPagamento}`;
    if (parcelasDoPedido.length > 0) {
      const resumoDiv = getResumoDividaPedido(pedido.id, pedido.total);
      const linhasParc = parcelasDoPedido.map((p) => {
        const statusP = p.paga
          ? `Pago em ${formatDateBR(p.dataPagamentoISO)}`
          : 'Em aberto';
        const rotulo = getLabelParcela(p);
        return `  - ${rotulo}: ${formatCurrency(p.valor)} (Venc. ${formatDateBR(p.vencimentoISO)}) [${statusP}]`;
      });
      blocoPagamento += `\nTotal pago: ${formatCurrency(resumoDiv.totalPago)}`;
      blocoPagamento += `\nSaldo devedor: ${formatCurrency(resumoDiv.saldoDevedor)}`;
      blocoPagamento += `\n\nParcelas / Pagamentos:\n${linhasParc.join('\n')}`;
    }

    const linhas = [
      `*RECIBO DE VENDA - TEAR MINEIRO*`,
      `Pedido: ${pedido.codigo}`,
      `Data: ${formatDateBR(pedido.dataISO)}`,
      `Cliente: ${pedido.clienteNome}`,
      ``,
      `*Itens:*`,
      ...linhasItens,
      ``,
    ];

    if (descontoVal > 0) {
      linhas.push(`Subtotal: ${formatCurrency(subtotal)}`);
      linhas.push(`Desconto: - ${formatCurrency(descontoVal)}`);
    }

    linhas.push(`*Total (Dívida): ${formatCurrency(pedido.total)}*`);
    linhas.push(``);
    linhas.push(blocoPagamento);
    linhas.push(``);
    linhas.push(`*Dados para pagamento via Pix:*`);
    linhas.push(`Chave (e-mail): ${CHAVE_PIX}`);
    linhas.push(``);
    linhas.push(`Obrigado pela preferência!`);

    return linhas.join('\n');
  };

  const compartilharReciboWhatsApp = async (pedido) => {
    const mensagem = gerarTextoRecibo(pedido);
    const clienteObj = (clientes || []).find((c) => c.id === pedido.clienteId);
    const telefoneLimpo = String(clienteObj?.telefone || '').replace(/\D/g, '');
    const numeroWhats = telefoneLimpo
      ? telefoneLimpo.startsWith('55')
        ? telefoneLimpo
        : `55${telefoneLimpo}`
      : '';

    const urlWhats = numeroWhats
      ? `https://wa.me/${numeroWhats}?text=${encodeURIComponent(mensagem)}`
      : `https://wa.me/?text=${encodeURIComponent(mensagem)}`;

    try {
      if (Platform.OS === 'web') {
        window.open(urlWhats, '_blank');
        return;
      }
      const podeAbrir = await Linking.canOpenURL(urlWhats);
      if (podeAbrir) {
        await Linking.openURL(urlWhats);
      } else {
        await Share.share({ message: mensagem });
      }
    } catch (err) {
      Alert.alert('Erro ao compartilhar', 'Não foi possível abrir o WhatsApp.');
    }
  };

  // --- Lógica de Amortização ---
  const abrirModalAmortizacao = (pedido) => {
    setPedidoAmortizando(pedido);
    setValorAmortizacaoInput('');
    setDataAmortizacaoBR(getTodayBR());
    setModoAmortizacao('REDUZIR_PARCELAS');
  };

  const fecharModalAmortizacao = () => {
    setPedidoAmortizando(null);
    setValorAmortizacaoInput('');
    setSalvandoAmortizacao(false);
  };

  const handleConfirmarAmortizacao = async () => {
    if (!pedidoAmortizando) return;
    const valorNum = parseValorBR(valorAmortizacaoInput);
    if (valorNum <= 0) {
      Alert.alert('Valor inválido', 'Informe um valor de amortização maior que zero.');
      return;
    }

    const dataISO = parseDateBRToISO(dataAmortizacaoBR);
    if (!dataISO || dataISO.length < 10) {
      Alert.alert('Data inválida', 'Informe a data do pagamento no formato DD/MM/AAAA.');
      return;
    }

    try {
      setSalvandoAmortizacao(true);
      const res = await amortizarPedido({
        pedidoId: pedidoAmortizando.id,
        valorAmortizado: valorNum,
        dataPagamentoISO: dataISO,
        modo: modoAmortizacao,
      });
      fecharModalAmortizacao();
      Alert.alert(
        res.quitado ? 'Dívida Quitada!' : 'Amortização Registrada',
        res.quitado
          ? `O valor de ${formatCurrency(res.valorAplicado)} quitou todo o saldo restante deste pedido.`
          : `Foi abatido ${formatCurrency(res.valorAplicado)}. Novo saldo devedor: ${formatCurrency(res.novoSaldo)}.`
      );
    } catch (err) {
      console.error(err);
      Alert.alert('Erro ao amortizar', err.message || 'Não foi possível registrar a amortização.');
      setSalvandoAmortizacao(false);
    }
  };

  // --- Lógica de Edição de Pedido ---
  const abrirEdicaoPedido = (pedido) => {
    const parcelasDoPedido = parcelas
      .filter((p) => p.pedidoId === pedido.id)
      .sort((a, b) => a.numeroParcela - b.numeroParcela);

    const entradaReg = parcelasDoPedido.find((p) => Number(p.numeroParcela) === 0);
    const parcelasRegulares = parcelasDoPedido.filter((p) => Number(p.numeroParcela) > 0);

    setPedidoEmEdicao(pedido);
    setItensEdicao(
      (pedido.itens || []).map((i, idx) => ({
        ...i,
        linhaId: i.linhaId || `${i.produtoId}-${i.isBrinde ? 'brinde' : 'normal'}-${idx}`,
        isBrinde: Boolean(i.isBrinde || Number(i.valorUnitario) === 0),
      }))
    );
    setDescontoEdicao(
      pedido.desconto && Number(pedido.desconto) > 0
        ? String(Number(pedido.desconto).toFixed(2)).replace('.', ',')
        : ''
    );
    setEntradaEdicao(
      entradaReg && Number(entradaReg.valor) > 0
        ? String(Number(entradaReg.valor).toFixed(2)).replace('.', ',')
        : ''
    );
    setFormaEdicao(pedido.formaPagamento || 'Pix');
    setNumParcelasEdicao(
      parcelasRegulares.length > 0 ? String(parcelasRegulares.length) : '2'
    );
    setDataPrimeiraParcelaBR(
      parcelasRegulares.length > 0
        ? formatDateBR(parcelasRegulares[0].vencimentoISO)
        : getTodayBR()
    );
    setBuscaProdutoEdicao('');
    setMostrarListaProdutos(false);
  };

  const fecharEdicaoPedido = () => {
    setPedidoEmEdicao(null);
    setItensEdicao([]);
    setDescontoEdicao('');
    setEntradaEdicao('');
    setBuscaProdutoEdicao('');
    setMostrarListaProdutos(false);
    setSalvandoEdicao(false);
  };

  const getEstoqueDisponivelParaEdicao = (produtoId) => {
    const prod = produtos.find((p) => p.id === produtoId);
    const emEstoque = prod ? Number(prod.quantidade) || 0 : 0;
    const qtdNoPedidoOriginal = (pedidoEmEdicao?.itens || [])
      .filter((i) => i.produtoId === produtoId)
      .reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
    return emEstoque + qtdNoPedidoOriginal;
  };

  const getQtdTotalNoPedidoEdicao = (produtoId) => {
    return itensEdicao
      .filter((i) => i.produtoId === produtoId)
      .reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
  };

  const alterarQuantidadeItemEdicao = (linhaId, delta) => {
    setItensEdicao((prev) =>
      prev.map((item) => {
        if (item.linhaId !== linhaId) return item;
        const maxDisponivel = getEstoqueDisponivelParaEdicao(item.produtoId);
        const totalAtualDoProduto = prev
          .filter((i) => i.produtoId === item.produtoId)
          .reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
        const novaQtd = item.quantidade + delta;
        if (novaQtd < 1) return item;
        if (delta > 0 && totalAtualDoProduto + delta > maxDisponivel) {
          Alert.alert(
            'Limite de estoque',
            `Há apenas ${maxDisponivel} un. disponíveis para ${item.nome} (estoque atual + reservado neste pedido).`
          );
          return item;
        }
        return { ...item, quantidade: novaQtd };
      })
    );
  };

  const separarUmComoBrinde = (linhaId) => {
    setItensEdicao((prev) => {
      const alvo = prev.find((i) => i.linhaId === linhaId);
      if (!alvo || alvo.isBrinde) return prev;

      if (alvo.quantidade === 1) {
        return prev.map((i) =>
          i.linhaId === linhaId ? { ...i, isBrinde: true, valorUnitario: 0 } : i
        );
      }

      const jaTemBrinde = prev.find(
        (i) => i.produtoId === alvo.produtoId && i.isBrinde
      );

      return prev
        .map((i) =>
          i.linhaId === linhaId ? { ...i, quantidade: i.quantidade - 1 } : i
        )
        .concat(
          jaTemBrinde
            ? []
            : [
                {
                  linhaId: `${alvo.produtoId}-brinde-${Date.now()}`,
                  produtoId: alvo.produtoId,
                  codigo: alvo.codigo,
                  nome: alvo.nome,
                  medidasCor: alvo.medidasCor || '',
                  quantidade: 1,
                  valorUnitario: 0,
                  isBrinde: true,
                },
              ]
        )
        .map((i) =>
          jaTemBrinde && i.linhaId === jaTemBrinde.linhaId
            ? { ...i, quantidade: i.quantidade + 1 }
            : i
        );
    });
  };

  const removerItemEdicao = (linhaId) => {
    setItensEdicao((prev) => prev.filter((item) => item.linhaId !== linhaId));
  };

  const adicionarProdutoNaEdicao = (produto) => {
    const maxDisponivel = getEstoqueDisponivelParaEdicao(produto.id);
    const totalAtualDoProduto = getQtdTotalNoPedidoEdicao(produto.id);

    if (totalAtualDoProduto + 1 > maxDisponivel) {
      Alert.alert(
        'Limite de estoque',
        `Sem mais unidades disponíveis de ${produto.nome}.`
      );
      return;
    }

    const existenteNormal = itensEdicao.find(
      (i) => i.produtoId === produto.id && !i.isBrinde
    );

    if (existenteNormal) {
      setItensEdicao((prev) =>
        prev.map((i) =>
          i.linhaId === existenteNormal.linhaId
            ? { ...i, quantidade: i.quantidade + 1 }
            : i
        )
      );
      setMostrarListaProdutos(false);
      setBuscaProdutoEdicao('');
      return;
    }

    setItensEdicao((prev) => [
      ...prev,
      {
        linhaId: `${produto.id}-normal-${Date.now()}`,
        produtoId: produto.id,
        codigo: produto.codigo,
        nome: produto.nome,
        medidasCor: produto.medidasCor || '',
        quantidade: 1,
        valorUnitario: Number(produto.valorVenda) || 0,
        isBrinde: false,
      },
    ]);
    setMostrarListaProdutos(false);
    setBuscaProdutoEdicao('');
  };

  const subtotalEdicao = useMemo(() => {
    return itensEdicao.reduce(
      (acc, i) => acc + (i.isBrinde ? 0 : Number(i.valorUnitario) || 0) * (Number(i.quantidade) || 0),
      0
    );
  }, [itensEdicao]);

  const descontoEdicaoNum = useMemo(() => {
    return Math.min(subtotalEdicao, parseValorBR(descontoEdicao));
  }, [subtotalEdicao, descontoEdicao]);

  const totalEdicao = useMemo(() => {
    return Math.max(0, subtotalEdicao - descontoEdicaoNum);
  }, [subtotalEdicao, descontoEdicaoNum]);

  const entradaEdicaoNum = useMemo(() => {
    return Math.min(totalEdicao, parseValorBR(entradaEdicao));
  }, [totalEdicao, entradaEdicao]);

  const temParcelaPagaNoPedido = useMemo(() => {
    if (!pedidoEmEdicao) return false;
    return parcelas.some(
      (p) => p.pedidoId === pedidoEmEdicao.id && p.paga && Number(p.numeroParcela) > 0
    );
  }, [pedidoEmEdicao, parcelas]);

  const produtosFiltradosEdicao = useMemo(() => {
    const termo = buscaProdutoEdicao.trim().toLowerCase();
    return produtos.filter((p) => {
      if (!termo) return true;
      return (
        (p.nome || '').toLowerCase().includes(termo) ||
        (p.codigo || '').toLowerCase().includes(termo) ||
        (p.medidasCor || '').toLowerCase().includes(termo)
      );
    });
  }, [produtos, buscaProdutoEdicao]);

  const handleSalvarEdicaoPedido = async () => {
    if (!pedidoEmEdicao) return;
    if (itensEdicao.length === 0) {
      Alert.alert(
        'Pedido vazio',
        'O pedido precisa ter pelo menos 1 item. Se quiser cancelar tudo, use a lixeira para excluir o pedido.'
      );
      return;
    }

    let dataISOParcela = getHojeLocalISO();
    if (formaEdicao === 'Parcelado/Crediário') {
      const qtdParc = parseInt(numParcelasEdicao, 10);
      if (!qtdParc || qtdParc < 1) {
        Alert.alert('Parcelas inválidas', 'Informe ao menos 1 parcela.');
        return;
      }
      dataISOParcela = parseDateBRToISO(dataPrimeiraParcelaBR);
      if (!dataISOParcela || dataISOParcela.length < 10) {
        Alert.alert('Data inválida', 'Informe o 1º vencimento no formato DD/MM/AAAA.');
        return;
      }
    }

    try {
      setSalvandoEdicao(true);
      await updatePedido({
        pedidoId: pedidoEmEdicao.id,
        itensAtualizados: itensEdicao,
        desconto: descontoEdicaoNum,
        formaPagamento: formaEdicao,
        numParcelas: parseInt(numParcelasEdicao, 10) || 1,
        entrada: formaEdicao === 'Parcelado/Crediário' ? entradaEdicaoNum : 0,
        dataPrimeiraParcelaISO: dataISOParcela,
        recalcularParcelas: true,
      });
      fecharEdicaoPedido();
    } catch (err) {
      console.error(err);
      setSalvandoEdicao(false);
    }
  };
  // --- Fim da Lógica de Edição ---

  const confirmarPagamento = (parcela) => {
    const mensagem = `Marcar ${getLabelParcela(parcela)} de ${parcela.clienteNome} (${formatCurrency(
      parcela.valor
    )}) como PAGA?`;

    if (Platform.OS === 'web') {
      if (window.confirm(mensagem)) {
        marcarParcelaComoPaga(parcela.id);
      }
      return;
    }

    Alert.alert('Confirmar Recebimento', mensagem, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Confirmar Pagamento',
        onPress: () => marcarParcelaComoPaga(parcela.id),
      },
    ]);
  };

  const confirmarCancelamentoPagamento = (parcela) => {
    const mensagem = `Cancelar/estornar o pagamento de ${getLabelParcela(parcela)} de ${parcela.clienteNome} (${formatCurrency(
      parcela.valor
    )})?\n\nA parcela voltará a ficar em aberto na aba Parcelas.`;

    if (Platform.OS === 'web') {
      if (window.confirm(mensagem)) {
        cancelarPagamentoParcela(parcela.id);
      }
      return;
    }

    Alert.alert('Estornar Pagamento', mensagem, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Confirmar Estorno',
        style: 'destructive',
        onPress: () => cancelarPagamentoParcela(parcela.id),
      },
    ]);
  };

  const confirmarExclusaoPedido = (pedido) => {
    const msg = `Excluir o pedido ${pedido.codigo} de ${pedido.clienteNome} (${formatCurrency(
      pedido.total
    )})?\n\nOs itens serão devolvidos ao estoque e as parcelas vinculadas serão removidas.`;

    if (Platform.OS === 'web') {
      if (window.confirm(msg)) {
        if (pedidoDetalheId === pedido.id) setPedidoDetalheId(null);
        deletePedido(pedido.id, true);
      }
      return;
    }

    Alert.alert('Excluir Pedido', msg, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir Pedido',
        style: 'destructive',
        onPress: () => {
          if (pedidoDetalheId === pedido.id) setPedidoDetalheId(null);
          deletePedido(pedido.id, true);
        },
      },
    ]);
  };

  const aplicarFiltroRelatorio = () => {
    const inicioISO = parseDateBRToISO(dataInicioBR);
    const fimISO = parseDateBRToISO(dataFimBR);
    if (!inicioISO || !fimISO || inicioISO.length < 10 || fimISO.length < 10) {
      Alert.alert('Data inválida', 'Informe as datas no formato DD/MM/AAAA.');
      return;
    }
    if (inicioISO > fimISO) {
      Alert.alert('Período inválido', 'A data inicial não pode ser maior que a data final.');
      return;
    }
    setFiltroAplicado({ inicioISO, fimISO });
  };

  const calcularFinanceiroPedido = (pedido) => {
    const itens = Array.isArray(pedido.itens) ? pedido.itens : [];
    let subtotalBruto = 0;
    let custoTotal = 0;
    let custoBrindes = 0;
    let qtdItens = 0;
    let qtdBrindes = 0;

    for (const item of itens) {
      const qtd = Number(item.quantidade) || 0;
      const isBrinde = Boolean(item.isBrinde || Number(item.valorUnitario) === 0);
      const prodRef = produtos.find((p) => p.id === item.produtoId);
      const custoUnit =
        item.valorCustoUnitario !== undefined && item.valorCustoUnitario !== null
          ? Number(item.valorCustoUnitario) || 0
          : Number(prodRef?.valorCusto) || 0;
      const custoLinha = qtd * custoUnit;

      qtdItens += qtd;
      custoTotal += custoLinha;

      if (isBrinde) {
        qtdBrindes += qtd;
        custoBrindes += custoLinha;
      } else {
        subtotalBruto += qtd * (Number(item.valorUnitario) || 0);
      }
    }

    const descontoFinal = Number(pedido.desconto) || 0;
    const valorLiquido = Number(pedido.total) || 0;
    const lucro = valorLiquido - custoTotal;
    const margemPct = valorLiquido > 0 ? (lucro / valorLiquido) * 100 : 0;

    return {
      subtotalBruto,
      descontoFinal,
      valorLiquido,
      custoTotal,
      custoBrindes,
      qtdItens,
      qtdBrindes,
      lucro,
      margemPct,
    };
  };

  const relatorioDados = useMemo(() => {
    const filtrados = pedidos
      .filter((p) => {
        const dataPedido = (p.dataISO || '').split('T')[0];
        return (
          dataPedido >= filtroAplicado.inicioISO &&
          dataPedido <= filtroAplicado.fimISO
        );
      })
      .map((p) => ({
        ...p,
        financeiro: calcularFinanceiroPedido(p),
      }));

    const faturamentoBruto = filtrados.reduce(
      (acc, p) => acc + p.financeiro.subtotalBruto,
      0
    );
    const descontosTotais = filtrados.reduce(
      (acc, p) => acc + p.financeiro.descontoFinal,
      0
    );
    const faturamentoTotal = filtrados.reduce(
      (acc, p) => acc + p.financeiro.valorLiquido,
      0
    );
    const custoTotal = filtrados.reduce(
      (acc, p) => acc + p.financeiro.custoTotal,
      0
    );
    const custoBrindesTotal = filtrados.reduce(
      (acc, p) => acc + p.financeiro.custoBrindes,
      0
    );
    const qtdBrindesTotal = filtrados.reduce(
      (acc, p) => acc + p.financeiro.qtdBrindes,
      0
    );
    const lucroTotal = faturamentoTotal - custoTotal;
    const margemMediaPct =
      faturamentoTotal > 0 ? (lucroTotal / faturamentoTotal) * 100 : 0;
    const qtdVendas = filtrados.length;
    const ticketMedio = qtdVendas > 0 ? faturamentoTotal / qtdVendas : 0;

    const porForma = filtrados.reduce((acc, p) => {
      const forma = p.formaPagamento || 'Outros';
      if (!acc[forma]) {
        acc[forma] = { faturamento: 0, desconto: 0, custo: 0, lucro: 0 };
      }
      acc[forma].faturamento += p.financeiro.valorLiquido;
      acc[forma].desconto += p.financeiro.descontoFinal;
      acc[forma].custo += p.financeiro.custoTotal;
      acc[forma].lucro += p.financeiro.lucro;
      return acc;
    }, {});

    return {
      filtrados,
      faturamentoBruto,
      descontosTotais,
      faturamentoTotal,
      custoTotal,
      custoBrindesTotal,
      qtdBrindesTotal,
      lucroTotal,
      margemMediaPct,
      qtdVendas,
      ticketMedio,
      porForma,
    };
  }, [pedidos, produtos, filtroAplicado]);

  const exportarCSVRelatorio = async () => {
    if (relatorioDados.filtrados.length === 0) {
      Alert.alert('Sem dados', 'Não há pedidos no período selecionado para exportar.');
      return;
    }

    try {
      const formatNumBR = (val) => (Number(val) || 0).toFixed(2).replace('.', ',');

      const cabecalho = [
        'Codigo_Pedido',
        'Data',
        'Cliente',
        'Itens',
        'Qtd_Itens',
        'Qtd_Brindes',
        'Forma_Pagamento',
        'Status',
        'Subtotal_Bruto_R$',
        'Desconto_R$',
        'Valor_Final_R$',
        'Custo_Total_R$',
        'Custo_Brindes_R$',
        'Lucro_R$',
        'Margem_%',
      ].join(';');

      const linhas = relatorioDados.filtrados.map((p) => {
        const fin = p.financeiro || calcularFinanceiroPedido(p);
        const itensTexto = (p.itens || [])
          .map((i) => {
            const tag = i.isBrinde || Number(i.valorUnitario) === 0 ? ' [BRINDE]' : '';
            return `${i.quantidade}x ${i.nome}${tag}`;
          })
          .join(' | ')
          .replace(/;/g, ',');

        return [
          p.codigo,
          formatDateBR(p.dataISO),
          `"${(p.clienteNome || '').replace(/"/g, '')}"`,
          `"${itensTexto}"`,
          fin.qtdItens,
          fin.qtdBrindes,
          `"${p.formaPagamento || ''}"`,
          `"${p.statusPagamento || ''}"`,
          formatNumBR(fin.subtotalBruto),
          formatNumBR(fin.descontoFinal),
          formatNumBR(fin.valorLiquido),
          formatNumBR(fin.custoTotal),
          formatNumBR(fin.custoBrindes),
          formatNumBR(fin.lucro),
          formatNumBR(fin.margemPct),
        ].join(';');
      });

      const csvConteudo = '\uFEFF' + [cabecalho, ...linhas].join('\n');
      const nomeArquivo = `relatorio_vendas_lucro_${filtroAplicado.inicioISO}_a_${filtroAplicado.fimISO}.csv`;

      if (Platform.OS === 'web') {
        const blob = new Blob([csvConteudo], {
          type: 'text/csv;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = nomeArquivo;
        link.click();
        URL.revokeObjectURL(url);
        return;
      }

      const caminho = `${FileSystem.cacheDirectory}${nomeArquivo}`;
      await FileSystem.writeAsStringAsync(caminho, csvConteudo, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      await Sharing.shareAsync(caminho, {
        mimeType: 'text/csv',
        dialogTitle: 'Exportar Relatório Financeiro (Excel / BI)',
      });
    } catch (erro) {
      Alert.alert('Erro ao exportar', erro.message);
    }
  };

  const renderParcela = ({ item }) => {
    const atrasada = !item.paga && (item.vencimentoISO || '').slice(0, 10) < hojeISO;

    return (
      <View
        style={[
          styles.card,
          item.paga && styles.cardPago,
          atrasada && styles.cardAtrasado,
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.vencimentoText}>
            Vencimento: {formatDateBR(item.vencimentoISO)}
          </Text>
          <View
            style={[
              styles.badge,
              item.paga
                ? styles.badgeGreen
                : atrasada
                ? styles.badgeRed
                : styles.badgeYellow,
            ]}
          >
            <Text style={styles.badgeText}>
              {item.paga ? 'PAGA' : atrasada ? 'VENCIDA' : 'A RECEBER'}
            </Text>
          </View>
        </View>

        <Text style={styles.clienteNome}>{item.clienteNome}</Text>
        <Text style={styles.subInfo}>
          Pedido {item.codigoPedido} • {getLabelParcela(item)}
        </Text>

        <View style={styles.footerRow}>
          <Text style={styles.valorParcela}>{formatCurrency(item.valor)}</Text>

          {!item.paga ? (
            <TouchableOpacity
              style={styles.btnPagar}
              onPress={() => confirmarPagamento(item)}
            >
              <Ionicons name="checkmark-done" size={18} color="#FFF" />
              <Text style={styles.btnPagarText}>Marcar como Paga</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.pagoEmText}>
              Pago em {formatDateBR(item.dataPagamentoISO)}
            </Text>
          )}
        </View>
      </View>
    );
  };

  const renderPedido = ({ item }) => {
    const qtdItens = (item.itens || []).reduce(
      (acc, prod) => acc + (Number(prod.quantidade) || 0),
      0
    );
    const parcelasDoPedido = parcelas.filter((p) => p.pedidoId === item.id);
    const parcelasRegulares = parcelasDoPedido.filter((p) => Number(p.numeroParcela) > 0);
    const parcelasPagas = parcelasRegulares.filter((p) => p.paga).length;
    const resumoDiv = getResumoDividaPedido(item.id, item.total);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() => setPedidoDetalheId(item.id)}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.pedidoCodigo}>{item.codigo}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.subInfo}>{formatDateBR(item.dataISO)}</Text>
            <TouchableOpacity
              style={styles.btnEditIcon}
              onPress={(e) => {
                e?.stopPropagation?.();
                abrirEdicaoPedido(item);
              }}
            >
              <Ionicons name="create-outline" size={17} color="#1E5631" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.btnDeleteIcon}
              onPress={(e) => {
                e?.stopPropagation?.();
                confirmarExclusaoPedido(item);
              }}
            >
              <Ionicons name="trash-outline" size={17} color="#D90429" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.clienteNome}>{item.clienteNome}</Text>

        <View style={styles.compactMetaRow}>
          <Text style={styles.subInfo}>
            {item.formaPagamento}
            {qtdItens > 0 ? ` • ${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}` : ''}
            {parcelasRegulares.length > 0
              ? ` • ${parcelasPagas}/${parcelasRegulares.length} pagas`
              : ''}
          </Text>
          {resumoDiv.temParcelas && resumoDiv.saldoDevedor > 0 && (
            <Text style={styles.saldoCardHint}>
              Pago: {formatCurrency(resumoDiv.totalPago)} • Falta:{' '}
              {formatCurrency(resumoDiv.saldoDevedor)}
            </Text>
          )}
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.valorParcela}>{formatCurrency(item.total)}</Text>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View
              style={[
                styles.badge,
                item.statusPagamento === 'Parcelado (Em aberto)'
                  ? styles.badgeYellow
                  : styles.badgeGreen,
              ]}
            >
              <Text style={styles.badgeText}>{item.statusPagamento}</Text>
            </View>
            <View style={styles.verDetalhesHint}>
              <Text style={styles.verDetalhesText}>Ver detalhes</Text>
              <Ionicons name="chevron-forward" size={14} color="#1E5631" />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderDetalhePedido = () => {
    if (!pedidoDetalhe) return null;
    const item = pedidoDetalhe;
    const enviandoEstaFoto = enviandoFotoId === item.id;
    const parcelasDoPedido = parcelas
      .filter((p) => p.pedidoId === item.id)
      .sort((a, b) => {
        if (a.numeroParcela === 0 && b.numeroParcela !== 0) return -1;
        if (b.numeroParcela === 0 && a.numeroParcela !== 0) return 1;
        return (a.vencimentoISO || '').localeCompare(b.vencimentoISO || '');
      });
    const resumoDiv = getResumoDividaPedido(item.id, item.total);

    const subtotal = (item.itens || []).reduce(
      (acc, i) =>
        acc +
        (i.isBrinde ? 0 : (Number(i.valorUnitario) || 0)) *
          (Number(i.quantidade) || 0),
      0
    );

    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={styles.detalheHeader}>
          <TouchableOpacity
            style={styles.btnVoltar}
            onPress={() => setPedidoDetalheId(null)}
          >
            <Ionicons name="arrow-back" size={18} color="#1E5631" />
            <Text style={styles.btnVoltarText}>Voltar</Text>
          </TouchableOpacity>
          <Text style={styles.detalheHeaderTitle}>Pedido {item.codigo}</Text>
          <Text style={styles.subInfo}>{formatDateBR(item.dataISO)}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.clienteNome}>{item.clienteNome}</Text>
            <View
              style={[
                styles.badge,
                item.statusPagamento === 'Parcelado (Em aberto)'
                  ? styles.badgeYellow
                  : styles.badgeGreen,
              ]}
            >
              <Text style={styles.badgeText}>{item.statusPagamento}</Text>
            </View>
          </View>

          {resumoDiv.temParcelas && (
            <View style={styles.dividaBoxDetalhe}>
              <View style={styles.dividaCol}>
                <Text style={styles.dividaBoxLabel}>Dívida (Final)</Text>
                <Text style={styles.dividaBoxVal}>{formatCurrency(resumoDiv.totalDivida)}</Text>
              </View>
              <View style={styles.dividaCol}>
                <Text style={styles.dividaBoxLabel}>Total Pago</Text>
                <Text style={[styles.dividaBoxVal, { color: '#059669' }]}>
                  {formatCurrency(resumoDiv.totalPago)}
                </Text>
              </View>
              <View style={styles.dividaCol}>
                <Text style={styles.dividaBoxLabel}>Saldo Devedor</Text>
                <Text
                  style={[
                    styles.dividaBoxVal,
                    { color: resumoDiv.saldoDevedor > 0 ? '#D90429' : '#059669' },
                  ]}
                >
                  {formatCurrency(resumoDiv.saldoDevedor)}
                </Text>
              </View>
            </View>
          )}

          <Text style={[styles.sectionMiniTitle, { marginTop: 12 }]}>
            Itens do Pedido
          </Text>
          <View style={styles.itensList}>
            {(item.itens || []).map((prod, index) => {
              const isBrinde = prod.isBrinde || Number(prod.valorUnitario) === 0;
              const valorLinha =
                (Number(prod.valorUnitario) || 0) * (Number(prod.quantidade) || 0);
              return (
                <View key={index} style={styles.detalheItemRow}>
                  <Text style={[styles.itemLine, { flex: 1, paddingRight: 8 }]}>
                    • {prod.quantidade}x {prod.nome}
                    {prod.medidasCor ? ` (${prod.medidasCor})` : ''}
                    {isBrinde ? '  [BRINDE]' : ''}
                  </Text>
                  <Text style={styles.detalheItemValor}>
                    {isBrinde ? 'R$ 0,00' : formatCurrency(valorLinha)}
                  </Text>
                </View>
              );
            })}
            {Number(item.desconto) > 0 && (
              <Text style={styles.descontoTagLine}>
                Desconto aplicado: - {formatCurrency(item.desconto)}
              </Text>
            )}
          </View>

          {Platform.OS === 'web' && (
            <View style={styles.fotoEntregaBox}>
              {item.fotoEntregaUrl ? (
                <TouchableOpacity
                  onPress={() => {
                    setFotoModalUrl(item.fotoEntregaUrl);
                    setFotoModalTitulo(`Comprovante • ${item.codigo} (${item.clienteNome})`);
                  }}
                >
                  <Image
                    source={{ uri: item.fotoEntregaUrl }}
                    style={styles.fotoEntregaThumb}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ) : (
                <View style={styles.fotoEntregaPlaceholder}>
                  <Ionicons name="camera-outline" size={20} color="#6B7280" />
                </View>
              )}

              <View style={{ flex: 1 }}>
                <Text style={styles.fotoEntregaLabel}>
                  {item.fotoEntregaUrl ? 'Prova de entrega anexada' : 'Foto de entrega (opcional)'}
                </Text>
                {enviandoEstaFoto ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <ActivityIndicator size="small" color="#1E5631" />
                    <Text style={styles.subInfo}>Enviando foto...</Text>
                  </View>
                ) : (
                  <View style={styles.fotoEntregaBtns}>
                    <TouchableOpacity
                      style={[styles.btnFotoMini, styles.btnFotoCamera]}
                      onPress={() => abrirCameraPedido(item)}
                    >
                      <Ionicons name="camera-outline" size={14} color="#FFF" />
                      <Text style={styles.btnFotoCameraText}>
                        {item.fotoEntregaUrl ? 'Refazer' : 'Tirar Foto'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.btnFotoMini}
                      onPress={() => abrirGaleriaPedido(item)}
                    >
                      <Ionicons name="image-outline" size={14} color="#1E5631" />
                      <Text style={styles.btnFotoMiniText}>Galeria</Text>
                    </TouchableOpacity>

                    {item.fotoEntregaUrl ? (
                      <TouchableOpacity
                        style={styles.btnFotoMini}
                        onPress={() => {
                          setFotoModalUrl(item.fotoEntregaUrl);
                          setFotoModalTitulo(`Comprovante • ${item.codigo} (${item.clienteNome})`);
                        }}
                      >
                        <Ionicons name="expand-outline" size={14} color="#1E5631" />
                        <Text style={styles.btnFotoMiniText}>Ver</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
              </View>
            </View>
          )}

          {parcelasDoPedido.length > 0 && (
            <View style={styles.parcelasPedidoBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.parcelasPedidoTitle}>
                  Parcelas e Pagamentos
                </Text>
                {resumoDiv.temEmAberto && (
                  <TouchableOpacity
                    style={styles.btnAmortizar}
                    onPress={() => abrirModalAmortizacao(item)}
                  >
                    <Ionicons name="cash-outline" size={14} color="#FFF" />
                    <Text style={styles.btnAmortizarText}>Amortizar</Text>
                  </TouchableOpacity>
                )}
              </View>

              {parcelasDoPedido.map((parc) => {
                const atrasada = !parc.paga && (parc.vencimentoISO || '').slice(0, 10) < hojeISO;
                const isExtra = Number(parc.numeroParcela) <= 0;
                return (
                  <View key={parc.id} style={styles.parcelaPedidoRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={[styles.parcelaPedidoLinha, isExtra && { color: '#059669' }]}>
                        {getLabelParcela(parc)} • {formatCurrency(parc.valor)}
                      </Text>
                      <Text
                        style={[
                          styles.parcelaPedidoMeta,
                          atrasada && { color: '#D90429', fontWeight: '600' },
                        ]}
                      >
                        {isExtra ? 'Data' : 'Prazo'}: {formatDateBR(parc.vencimentoISO)}
                        {parc.paga && parc.dataPagamentoISO
                          ? `  •  Pago em: ${formatDateBR(parc.dataPagamentoISO)}`
                          : atrasada
                          ? '  •  VENCIDA'
                          : '  •  Em aberto'}
                      </Text>
                    </View>

                    {parc.paga ? (
                      <TouchableOpacity
                        style={styles.btnEstornarMini}
                        onPress={() => confirmarCancelamentoPagamento(parc)}
                      >
                        <Ionicons
                          name="arrow-undo-outline"
                          size={13}
                          color="#D90429"
                        />
                        <Text style={styles.btnEstornarMiniText}>Estornar</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.btnPagarMini}
                        onPress={() => confirmarPagamento(parc)}
                      >
                        <Ionicons
                          name="checkmark-outline"
                          size={13}
                          color="#FFF"
                        />
                        <Text style={styles.btnPagarMiniText}>Pagar</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          <View style={styles.detalheResumoBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.subInfo}>Forma de pagamento:</Text>
              <Text style={styles.detalheResumoVal}>{item.formaPagamento}</Text>
            </View>
            {Number(item.desconto) > 0 && (
              <>
                <View style={[styles.rowBetween, { marginTop: 4 }]}>
                  <Text style={styles.subInfo}>Subtotal:</Text>
                  <Text style={styles.subInfo}>{formatCurrency(subtotal)}</Text>
                </View>
                <View style={[styles.rowBetween, { marginTop: 2 }]}>
                  <Text style={[styles.subInfo, { color: '#B45309' }]}>Desconto:</Text>
                  <Text style={[styles.subInfo, { color: '#B45309', fontWeight: '600' }]}>
                    - {formatCurrency(item.desconto)}
                  </Text>
                </View>
              </>
            )}
            <View style={[styles.rowBetween, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#D1E7D8' }]}>
              <Text style={styles.novoTotalLabel}>Total (Dívida):</Text>
              <Text style={styles.valorParcela}>{formatCurrency(item.total)}</Text>
            </View>
          </View>

          <View style={styles.detalheActionsRow}>
            <TouchableOpacity
              style={styles.btnDetalheEditar}
              onPress={() => abrirEdicaoPedido(item)}
            >
              <Ionicons name="create-outline" size={16} color="#1E5631" />
              <Text style={styles.btnDetalheEditarText}>Editar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.btnWhatsRecibo}
              onPress={() => compartilharReciboWhatsApp(item)}
            >
              <Ionicons name="logo-whatsapp" size={16} color="#FFF" />
              <Text style={styles.btnWhatsReciboText}>Recibo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.btnDetalheExcluir}
              onPress={() => confirmarExclusaoPedido(item)}
            >
              <Ionicons name="trash-outline" size={16} color="#D90429" />
              <Text style={styles.btnDetalheExcluirText}>Excluir</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    );
  };

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' && (
        <>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={handleFotoEntregaSelecionada}
          />
          <input
            ref={galeriaInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFotoEntregaSelecionada}
          />
        </>
      )}

      {pedidoDetalhe ? (
        renderDetalhePedido()
      ) : (
        <>
      <View style={styles.tabSwitch}>
        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'AGENDA' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('AGENDA')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'AGENDA' && styles.switchTextActive,
            ]}
          >
            Parcelas ({parcelasEmAberto.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'PEDIDOS' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('PEDIDOS')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'PEDIDOS' && styles.switchTextActive,
            ]}
          >
            Pedidos ({pedidos.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'RELATORIO' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('RELATORIO')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'RELATORIO' && styles.switchTextActive,
            ]}
          >
            Relatório
          </Text>
        </TouchableOpacity>
      </View>

      {abaAtiva === 'AGENDA' && (
        <View style={{ flex: 1 }}>
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#6B7280" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar parcela por cliente, código ou data..."
              value={buscaParcelas}
              onChangeText={setBuscaParcelas}
            />
            {buscaParcelas.length > 0 && (
              <TouchableOpacity onPress={() => setBuscaParcelas('')}>
                <Ionicons name="close-circle" size={18} color="#9CA3AF" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.statusFilterRow}>
            {[
              { id: 'TODAS', label: `Todas (${contagensParcelas.todas})` },
              { id: 'VENCIDAS', label: `Vencidas (${contagensParcelas.vencidas})` },
              { id: 'MES_ATUAL', label: `Este mês (${contagensParcelas.mesAtual})` },
            ].map((chip) => {
              const ativo = filtroStatusParcela === chip.id;
              return (
                <TouchableOpacity
                  key={chip.id}
                  style={[styles.statusChip, ativo && styles.statusChipAtivo]}
                  onPress={() => setFiltroStatusParcela(chip.id)}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      ativo && styles.statusChipTextAtivo,
                    ]}
                  >
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <FlatList
            data={parcelasFiltradas}
            keyExtractor={(item) => item.id}
            renderItem={renderParcela}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {buscaParcelas.trim() || filtroStatusParcela !== 'TODAS'
                  ? 'Nenhuma parcela encontrada com esse filtro.'
                  : 'Nenhuma parcela em aberto.'}
              </Text>
            }
          />
        </View>
      )}

      {abaAtiva === 'PEDIDOS' && (
        <View style={{ flex: 1 }}>
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#6B7280" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar pedido por cliente, código ou produto..."
              value={buscaPedidos}
              onChangeText={setBuscaPedidos}
            />
            {buscaPedidos.length > 0 && (
              <TouchableOpacity onPress={() => setBuscaPedidos('')}>
                <Ionicons name="close-circle" size={18} color="#9CA3AF" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.statusFilterRow}>
            {[
              { id: 'TODOS', label: `Todos (${pedidos.length})` },
              {
                id: 'EM_ABERTO',
                label: `Em aberto (${
                  pedidos.filter((p) => p.statusPagamento === 'Parcelado (Em aberto)').length
                })`,
              },
              {
                id: 'QUITADOS',
                label: `Pagos/Quitados (${
                  pedidos.filter((p) => p.statusPagamento !== 'Parcelado (Em aberto)').length
                })`,
              },
            ].map((chip) => {
              const ativo = filtroStatusPedido === chip.id;
              return (
                <TouchableOpacity
                  key={chip.id}
                  style={[styles.statusChip, ativo && styles.statusChipAtivo]}
                  onPress={() => setFiltroStatusPedido(chip.id)}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      ativo && styles.statusChipTextAtivo,
                    ]}
                  >
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <FlatList
            data={pedidosFiltrados}
            keyExtractor={(item) => item.id}
            renderItem={renderPedido}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {buscaPedidos.trim() || filtroStatusPedido !== 'TODOS'
                  ? 'Nenhum pedido encontrado com esse filtro.'
                  : 'Nenhum pedido finalizado ainda.'}
              </Text>
            }
          />
        </View>
      )}

      {abaAtiva === 'RELATORIO' && (
        <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
          <View style={styles.filterBox}>
            <Text style={styles.filterTitle}>Filtrar Vendas por Período</Text>
            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 6 }}>
                <Text style={styles.inputLabel}>Data Inicial</Text>
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  value={dataInicioBR}
                  onChangeText={setDataInicioBR}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 6 }}>
                <Text style={styles.inputLabel}>Data Final</Text>
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  value={dataFimBR}
                  onChangeText={setDataFimBR}
                />
              </View>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.btnFiltrar}
                onPress={aplicarFiltroRelatorio}
              >
                <Ionicons name="search" size={16} color="#FFF" />
                <Text style={styles.btnFiltrarText}>Gerar Relatório</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.btnExportar}
                onPress={exportarCSVRelatorio}
              >
                <Ionicons name="download-outline" size={16} color="#1E5631" />
                <Text style={styles.btnExportarText}>Exportar Excel</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Faturamento Líquido</Text>
              <Text style={styles.kpiValue}>
                {formatCurrency(relatorioDados.faturamentoTotal)}
              </Text>
              <Text style={styles.kpiSub}>
                Bruto: {formatCurrency(relatorioDados.faturamentoBruto)}
              </Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                relatorioDados.lucroTotal >= 0
                  ? styles.kpiCardLucro
                  : styles.kpiCardPrejuizo,
              ]}
            >
              <Text style={styles.kpiLabel}>Lucro Líquido</Text>
              <Text
                style={[
                  styles.kpiValue,
                  relatorioDados.lucroTotal < 0 && { color: '#D90429' },
                ]}
              >
                {formatCurrency(relatorioDados.lucroTotal)}
              </Text>
              <Text style={styles.kpiSub}>
                Margem: {relatorioDados.margemMediaPct.toFixed(1).replace('.', ',')}%
              </Text>
            </View>
          </View>

          <View style={styles.kpiRow}>
            <View style={styles.kpiCardNeutral}>
              <Text style={styles.kpiLabel}>Custo Total (CMV)</Text>
              <Text style={styles.kpiValueSmall}>
                {formatCurrency(relatorioDados.custoTotal)}
              </Text>
              {relatorioDados.qtdBrindesTotal > 0 && (
                <Text style={styles.kpiSub}>
                  Inclui {relatorioDados.qtdBrindesTotal} brinde(s):{' '}
                  {formatCurrency(relatorioDados.custoBrindesTotal)}
                </Text>
              )}
            </View>
            <View style={styles.kpiCardWarn}>
              <Text style={styles.kpiLabel}>Descontos</Text>
              <Text style={[styles.kpiValueSmall, { color: '#B45309' }]}>
                - {formatCurrency(relatorioDados.descontosTotais)}
              </Text>
              <Text style={styles.kpiSub}>
                {relatorioDados.qtdVendas} venda(s) • Ticket{' '}
                {formatCurrency(relatorioDados.ticketMedio)}
              </Text>
            </View>
          </View>

          {Object.keys(relatorioDados.porForma).length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionMiniTitle}>Por Forma de Pagamento</Text>
              {Object.entries(relatorioDados.porForma).map(([forma, dados]) => (
                <View key={forma} style={styles.formaRow}>
                  <Text style={styles.subInfo}>{forma}</Text>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.formaValor}>
                      {formatCurrency(dados.faturamento)}
                    </Text>
                    <Text
                      style={[
                        styles.formaLucroSub,
                        dados.lucro < 0 && { color: '#D90429' },
                      ]}
                    >
                      Lucro: {formatCurrency(dados.lucro)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.sectionMiniTitle}>
            Pedidos no Período ({relatorioDados.filtrados.length})
          </Text>

          {relatorioDados.filtrados.length === 0 ? (
            <Text style={styles.emptyText}>
              Nenhuma venda encontrada nesse intervalo de datas.
            </Text>
          ) : (
            relatorioDados.filtrados.map((item) => {
              const fin = item.financeiro;
              return (
                <View key={item.id} style={styles.relPedidoWrap}>
                  {renderPedido({ item })}
                  <View style={styles.relResumoStrip}>
                    <Text style={styles.relStripText}>
                      Custo: <Text style={styles.relStripBold}>{formatCurrency(fin.custoTotal)}</Text>
                    </Text>
                    <Text style={styles.relStripText}>
                      Desc.:{' '}
                      <Text style={[styles.relStripBold, fin.descontoFinal > 0 && { color: '#B45309' }]}>
                        {formatCurrency(fin.descontoFinal)}
                      </Text>
                    </Text>
                    <Text style={styles.relStripText}>
                      Lucro:{' '}
                      <Text
                        style={[
                          styles.relStripBold,
                          { color: fin.lucro >= 0 ? '#059669' : '#D90429' },
                        ]}
                      >
                        {formatCurrency(fin.lucro)} ({fin.margemPct.toFixed(0)}%)
                      </Text>
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

        </>
      )}

      {/* Modal: Visualizar Foto de Entrega */}
      <Modal
        visible={Boolean(fotoModalUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setFotoModalUrl('')}
      >
        <View style={styles.fotoModalOverlay}>
          <View style={styles.fotoModalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.fotoModalTitle} numberOfLines={1}>
                {fotoModalTitulo}
              </Text>
              <TouchableOpacity
                style={styles.btnFecharModal}
                onPress={() => setFotoModalUrl('')}
              >
                <Ionicons name="close" size={22} color="#1F2937" />
              </TouchableOpacity>
            </View>
            {fotoModalUrl ? (
              <Image
                source={{ uri: fotoModalUrl }}
                style={styles.fotoModalImg}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Modal: Amortizar Dívida */}
      <Modal
        visible={Boolean(pedidoAmortizando)}
        transparent
        animationType="slide"
        onRequestClose={fecharModalAmortizacao}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.editModalOverlay}
        >
          <View style={styles.editModalCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalTitle}>
                  Amortizar Dívida • {pedidoAmortizando?.codigo}
                </Text>
                <Text style={styles.subInfo}>{pedidoAmortizando?.clienteNome}</Text>
              </View>
              <TouchableOpacity
                style={styles.btnFecharModal}
                onPress={fecharModalAmortizacao}
              >
                <Ionicons name="close" size={22} color="#1F2937" />
              </TouchableOpacity>
            </View>

            {pedidoAmortizando && (() => {
              const resumo = getResumoDividaPedido(pedidoAmortizando.id, pedidoAmortizando.total);
              const valInformado = parseValorBR(valorAmortizacaoInput);
              const saldoApos = Math.max(0, resumo.saldoDevedor - valInformado);

              return (
                <View style={{ marginTop: 10 }}>
                  <View style={styles.dividaBoxDetalhe}>
                    <View style={styles.dividaCol}>
                      <Text style={styles.dividaBoxLabel}>Saldo Atual</Text>
                      <Text style={[styles.dividaBoxVal, { color: '#D90429' }]}>
                        {formatCurrency(resumo.saldoDevedor)}
                      </Text>
                    </View>
                    <View style={styles.dividaCol}>
                      <Text style={styles.dividaBoxLabel}>Após Amortizar</Text>
                      <Text style={[styles.dividaBoxVal, { color: '#059669' }]}>
                        {formatCurrency(saldoApos)}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.rowInputs, { marginTop: 12 }]}>
                    <View style={{ flex: 1, marginRight: 6 }}>
                      <Text style={styles.inputLabel}>Valor recebido (R$)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Ex.: 150,00"
                        keyboardType="decimal-pad"
                        value={valorAmortizacaoInput}
                        onChangeText={setValorAmortizacaoInput}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 6 }}>
                      <Text style={styles.inputLabel}>Data do pagamento</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="DD/MM/AAAA"
                        value={dataAmortizacaoBR}
                        onChangeText={setDataAmortizacaoBR}
                      />
                    </View>
                  </View>

                  <Text style={[styles.sectionMiniTitle, { marginTop: 4 }]}>
                    Como abater das parcelas em aberto?
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.modoOption,
                      modoAmortizacao === 'REDUZIR_PARCELAS' && styles.modoOptionAtiva,
                    ]}
                    onPress={() => setModoAmortizacao('REDUZIR_PARCELAS')}
                  >
                    <Ionicons
                      name={modoAmortizacao === 'REDUZIR_PARCELAS' ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={modoAmortizacao === 'REDUZIR_PARCELAS' ? '#1E5631' : '#6B7280'}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modoOptionTitle}>Reduzir valor das próximas parcelas</Text>
                      <Text style={styles.modoOptionSub}>
                        Divide o novo saldo igualmente entre todas as parcelas em aberto.
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.modoOption,
                      modoAmortizacao === 'QUITAR_PROXIMAS' && styles.modoOptionAtiva,
                    ]}
                    onPress={() => setModoAmortizacao('QUITAR_PROXIMAS')}
                  >
                    <Ionicons
                      name={modoAmortizacao === 'QUITAR_PROXIMAS' ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={modoAmortizacao === 'QUITAR_PROXIMAS' ? '#1E5631' : '#6B7280'}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modoOptionTitle}>Quitar próximas parcelas</Text>
                      <Text style={styles.modoOptionSub}>
                        Dá baixa nas próximas parcelas por ordem de vencimento e abate o restante da seguinte.
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              );
            })()}

            <View style={styles.editModalButtons}>
              <TouchableOpacity
                style={[styles.btnModal, styles.btnCancelModal]}
                onPress={fecharModalAmortizacao}
                disabled={salvandoAmortizacao}
              >
                <Text style={styles.btnCancelModalText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btnModal, styles.btnSaveModal]}
                onPress={handleConfirmarAmortizacao}
                disabled={salvandoAmortizacao}
              >
                {salvandoAmortizacao ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.btnSaveModalText}>Confirmar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal: Editar Pedido */}
      <Modal
        visible={Boolean(pedidoEmEdicao)}
        transparent
        animationType="slide"
        onRequestClose={fecharEdicaoPedido}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.editModalOverlay}
        >
          <View style={styles.editModalCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalTitle}>
                  Editar Pedido {pedidoEmEdicao?.codigo}
                </Text>
                <Text style={styles.subInfo}>{pedidoEmEdicao?.clienteNome}</Text>
              </View>
              <TouchableOpacity
                style={styles.btnFecharModal}
                onPress={fecharEdicaoPedido}
              >
                <Ionicons name="close" size={22} color="#1F2937" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ marginTop: 10, maxHeight: 460 }}
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              <Text style={styles.sectionMiniTitle}>Itens do Pedido</Text>

              {itensEdicao.length === 0 ? (
                <Text style={[styles.subInfo, { marginBottom: 10 }]}>
                  Nenhum item. Adicione um produto abaixo ou exclua o pedido.
                </Text>
              ) : (
                itensEdicao.map((item) => (
                  <View
                    key={item.linhaId}
                    style={[
                      styles.editItemRow,
                      item.isBrinde && styles.editItemRowBrinde,
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.editItemNome}>
                        {item.nome}
                        {item.isBrinde ? '  🎁 BRINDE' : ''}
                      </Text>
                      <Text style={styles.editItemSub}>
                        {item.isBrinde
                          ? 'Saiu como brinde (R$ 0,00)'
                          : `${formatCurrency(item.valorUnitario)} un. • Subtotal: ${formatCurrency(
                              item.valorUnitario * item.quantidade
                            )}`}
                      </Text>
                      {!item.isBrinde && (
                        <TouchableOpacity
                          style={styles.btnBrindeMini}
                          onPress={() => separarUmComoBrinde(item.linhaId)}
                        >
                          <Ionicons name="gift-outline" size={13} color="#B45309" />
                          <Text style={styles.btnBrindeMiniText}>
                            {item.quantidade > 1
                              ? 'Dar 1 de brinde'
                              : 'Marcar como brinde'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.qtyControls}>
                      <TouchableOpacity
                        style={styles.qtyBtn}
                        onPress={() => alterarQuantidadeItemEdicao(item.linhaId, -1)}
                      >
                        <Ionicons name="remove" size={16} color="#1E5631" />
                      </TouchableOpacity>
                      <Text style={styles.qtyText}>{item.quantidade}</Text>
                      <TouchableOpacity
                        style={styles.qtyBtn}
                        onPress={() => alterarQuantidadeItemEdicao(item.linhaId, 1)}
                      >
                        <Ionicons name="add" size={16} color="#1E5631" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.removeItemBtn}
                        onPress={() => removerItemEdicao(item.linhaId)}
                      >
                        <Ionicons name="trash-outline" size={16} color="#D90429" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}

              <TouchableOpacity
                style={styles.btnAddProdutoToggle}
                onPress={() => setMostrarListaProdutos((prev) => !prev)}
              >
                <Ionicons
                  name={mostrarListaProdutos ? 'chevron-up' : 'add-circle-outline'}
                  size={18}
                  color="#1E5631"
                />
                <Text style={styles.btnAddProdutoToggleText}>
                  {mostrarListaProdutos
                    ? 'Fechar lista de produtos'
                    : 'Adicionar item do estoque'}
                </Text>
              </TouchableOpacity>

              {mostrarListaProdutos && (
                <View style={styles.addProdutoBox}>
                  <TextInput
                    style={styles.input}
                    placeholder="Buscar produto por nome ou código..."
                    value={buscaProdutoEdicao}
                    onChangeText={setBuscaProdutoEdicao}
                  />
                  {produtosFiltradosEdicao.slice(0, 15).map((prod) => {
                    const disponivel = getEstoqueDisponivelParaEdicao(prod.id);
                    return (
                      <TouchableOpacity
                        key={prod.id}
                        style={styles.addProdutoRow}
                        onPress={() => adicionarProdutoNaEdicao(prod)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.editItemNome}>
                            {prod.codigo} • {prod.nome}
                          </Text>
                          <Text style={styles.editItemSub}>
                            {formatCurrency(prod.valorVenda)} • Disp.: {disponivel} un.
                          </Text>
                        </View>
                        <Ionicons name="add-circle" size={22} color="#1E5631" />
                      </TouchableOpacity>
                    );
                  })}
                  {produtosFiltradosEdicao.length === 0 && (
                    <Text style={styles.subInfo}>Nenhum produto encontrado.</Text>
                  )}
                </View>
              )}

              <Text style={[styles.sectionMiniTitle, { marginTop: 14 }]}>
                Forma de Pagamento
              </Text>
              <View style={styles.formasWrap}>
                {FORMAS_PAGAMENTO.map((forma) => {
                  const ativa = formaEdicao === forma;
                  return (
                    <TouchableOpacity
                      key={forma}
                      style={[styles.formaChip, ativa && styles.formaChipAtiva]}
                      onPress={() => setFormaEdicao(forma)}
                    >
                      <Text
                        style={[
                          styles.formaChipText,
                          ativa && styles.formaChipTextAtiva,
                        ]}
                      >
                        {forma}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {formaEdicao === 'Parcelado/Crediário' && (
                <View style={styles.parcelasEditBox}>
                  {temParcelaPagaNoPedido && (
                    <Text style={styles.avisoParcelaPaga}>
                      Atenção: este pedido já tem parcela(s) paga(s). Ao salvar, as
                      parcelas serão recalculadas com a entrada e o novo total.
                    </Text>
                  )}
                  <View style={styles.rowInputs}>
                    <View style={{ flex: 1, marginRight: 6 }}>
                      <Text style={styles.inputLabel}>Entrada (R$)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="0,00"
                        keyboardType="decimal-pad"
                        value={entradaEdicao}
                        onChangeText={setEntradaEdicao}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 6 }}>
                      <Text style={styles.inputLabel}>Nº de Parcelas</Text>
                      <TextInput
                        style={styles.input}
                        keyboardType="numeric"
                        value={numParcelasEdicao}
                        onChangeText={setNumParcelasEdicao}
                      />
                    </View>
                  </View>
                  <Text style={styles.inputLabel}>1º Vencimento (demais a cada 30 dias)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="DD/MM/AAAA"
                    value={dataPrimeiraParcelaBR}
                    onChangeText={setDataPrimeiraParcelaBR}
                  />
                </View>
              )}

              <View style={styles.descontoBox}>
                <Text style={styles.inputLabel}>
                  Desconto final (R$) — para arredondar
                </Text>
                <TextInput
                  style={[styles.input, { marginBottom: 0 }]}
                  placeholder="Ex.: 7,50"
                  keyboardType="decimal-pad"
                  value={descontoEdicao}
                  onChangeText={setDescontoEdicao}
                />
              </View>

              <View style={styles.resumoTotalBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subInfo}>Subtotal dos itens:</Text>
                  <Text style={styles.subInfo}>
                    {formatCurrency(subtotalEdicao)}
                  </Text>
                </View>
                {descontoEdicaoNum > 0 && (
                  <View style={[styles.rowBetween, { marginTop: 2 }]}>
                    <Text style={[styles.subInfo, { color: '#B45309' }]}>
                      Desconto final:
                    </Text>
                    <Text style={[styles.subInfo, { color: '#B45309', fontWeight: '600' }]}>
                      - {formatCurrency(descontoEdicaoNum)}
                    </Text>
                  </View>
                )}
                <View style={[styles.rowBetween, { marginTop: 4 }]}>
                  <Text style={styles.novoTotalLabel}>Novo total (Dívida):</Text>
                  <Text style={styles.novoTotalValor}>
                    {formatCurrency(totalEdicao)}
                  </Text>
                </View>
                {formaEdicao === 'Parcelado/Crediário' && entradaEdicaoNum > 0 && (
                  <View style={[styles.rowBetween, { marginTop: 2 }]}>
                    <Text style={styles.subInfo}>Saldo a parcelar:</Text>
                    <Text style={[styles.subInfo, { fontWeight: 'bold', color: '#92400E' }]}>
                      {formatCurrency(Math.max(0, totalEdicao - entradaEdicaoNum))}
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>

            <View style={styles.editModalButtons}>
              <TouchableOpacity
                style={[styles.btnModal, styles.btnCancelModal]}
                onPress={fecharEdicaoPedido}
                disabled={salvandoEdicao}
              >
                <Text style={styles.btnCancelModalText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btnModal, styles.btnSaveModal]}
                onPress={handleSalvarEdicaoPedido}
                disabled={salvandoEdicao}
              >
                {salvandoEdicao ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.btnSaveModalText}>Salvar Alterações</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F5', padding: 14 },
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  switchBtnActive: { backgroundColor: '#1E5631' },
  switchText: { fontWeight: 'bold', color: '#4B5563', fontSize: 12 },
  switchTextActive: { color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
    borderLeftWidth: 5,
    borderLeftColor: '#1E5631',
  },
  cardPago: { opacity: 0.75, borderLeftColor: '#10B981' },
  cardAtrasado: { borderLeftColor: '#D90429', backgroundColor: '#FFF8F8' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  btnEditIcon: {
    backgroundColor: '#E8F3EE',
    padding: 5,
    borderRadius: 8,
  },
  btnDeleteIcon: {
    backgroundColor: '#FEE2E2',
    padding: 5,
    borderRadius: 8,
  },
  vencimentoText: { fontWeight: 'bold', fontSize: 14, color: '#1F2937' },
  pedidoCodigo: { fontWeight: 'bold', fontSize: 14, color: '#1E5631' },
  clienteNome: { fontSize: 16, fontWeight: 'bold', color: '#111827', marginTop: 2 },
  subInfo: { fontSize: 13, color: '#6B7280' },
  saldoCardHint: { fontSize: 12, color: '#B45309', fontWeight: '600', marginTop: 2 },
  itensList: {
    backgroundColor: '#F9FAFB',
    padding: 8,
    borderRadius: 8,
    marginVertical: 8,
  },
  itemLine: { fontSize: 13, color: '#374151', marginBottom: 2 },
  fotoEntregaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F4F8F5',
    borderWidth: 1,
    borderColor: '#D1E7D8',
    borderRadius: 10,
    padding: 8,
    marginBottom: 4,
  },
  fotoEntregaThumb: {
    width: 54,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  fotoEntregaPlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fotoEntregaLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E5631',
    marginBottom: 6,
  },
  fotoEntregaBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  btnFotoMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnFotoMiniText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  btnFotoCamera: {
    backgroundColor: '#1E5631',
  },
  btnFotoCameraText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFF',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  valorParcela: { fontSize: 17, fontWeight: 'bold', color: '#1E5631' },
  btnPagar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E5631',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  btnPagarText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  pagoEmText: { color: '#059669', fontWeight: '600', fontSize: 13 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeGreen: { backgroundColor: '#D1FAE5' },
  badgeYellow: { backgroundColor: '#FEF3C7' },
  badgeRed: { backgroundColor: '#FEE2E2' },
  badgeText: { fontSize: 11, fontWeight: 'bold', color: '#1F2937' },
  emptyText: { textAlign: 'center', color: '#6B7280', marginTop: 24, fontSize: 14 },
  filterBox: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 1,
  },
  filterTitle: {
    fontWeight: 'bold',
    fontSize: 14,
    color: '#1E5631',
    marginBottom: 10,
  },
  rowInputs: { flexDirection: 'row' },
  inputLabel: { fontSize: 12, color: '#4B5563', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
    backgroundColor: '#F9FAFB',
    marginBottom: 10,
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  btnFiltrar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#1E5631',
    paddingVertical: 10,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  btnFiltrarText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  btnExportar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#E8F3EE',
    borderWidth: 1,
    borderColor: '#1E5631',
    paddingVertical: 10,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  btnExportarText: { color: '#1E5631', fontWeight: 'bold', fontSize: 13 },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kpiCard: {
    flex: 1,
    backgroundColor: '#E8F3EE',
    padding: 12,
    borderRadius: 10,
  },
  kpiLabel: { fontSize: 12, color: '#374151', fontWeight: '600' },
  kpiValue: { fontSize: 18, fontWeight: 'bold', color: '#1E5631', marginTop: 2 },
  kpiValueSmall: { fontSize: 14, fontWeight: 'bold', color: '#1E5631', marginTop: 4 },
  sectionMiniTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#374151',
    marginBottom: 8,
  },
  formaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  formaValor: { fontWeight: 'bold', color: '#1F2937', fontSize: 13 },
  fotoModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  fotoModalCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    maxHeight: '85%',
  },
  fotoModalTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E5631',
    marginRight: 8,
  },
  btnFecharModal: {
    padding: 4,
  },
  fotoModalImg: {
    width: '100%',
    height: 380,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#111827',
  },
  dividaBoxDetalhe: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  dividaCol: {
    flex: 1,
    alignItems: 'center',
  },
  dividaBoxLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  dividaBoxVal: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E293B',
    marginTop: 2,
  },
  btnAmortizar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnAmortizarText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: 'bold',
  },
  modoOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  modoOptionAtiva: {
    backgroundColor: '#E8F3EE',
    borderColor: '#1E5631',
  },
  modoOptionTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  modoOptionSub: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
  },
  editModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 14,
  },
  editModalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    maxHeight: '90%',
  },
  editModalTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  editItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  editItemNome: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  editItemSub: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#E8F3EE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyText: {
    minWidth: 20,
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 14,
    color: '#111827',
  },
  removeItemBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 2,
  },
  btnAddProdutoToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E8F3EE',
    borderWidth: 1,
    borderColor: '#1E5631',
    borderStyle: 'dashed',
    borderRadius: 8,
    paddingVertical: 9,
    marginTop: 4,
  },
  btnAddProdutoToggleText: {
    color: '#1E5631',
    fontWeight: 'bold',
    fontSize: 13,
  },
  addProdutoBox: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  addProdutoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  formasWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  formaChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  formaChipAtiva: {
    backgroundColor: '#1E5631',
    borderColor: '#1E5631',
  },
  formaChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  formaChipTextAtiva: {
    color: '#FFF',
  },
  parcelasEditBox: {
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE047',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  avisoParcelaPaga: {
    fontSize: 12,
    color: '#854D0E',
    marginBottom: 8,
    fontWeight: '600',
  },
  resumoTotalBox: {
    backgroundColor: '#E8F3EE',
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  novoTotalLabel: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  novoTotalValor: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  editModalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
  },
  btnModal: {
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 8,
    minWidth: 100,
    alignItems: 'center',
  },
  btnCancelModal: {
    backgroundColor: '#E5E7EB',
  },
  btnCancelModalText: {
    color: '#374151',
    fontWeight: '600',
  },
  btnSaveModal: {
    backgroundColor: '#1E5631',
  },
  btnSaveModalText: {
    color: '#FFF',
    fontWeight: 'bold',
  },
  parcelasPedidoBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  parcelasPedidoTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1E5631',
    marginBottom: 6,
  },
  parcelaPedidoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  parcelaPedidoLinha: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  parcelaPedidoMeta: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
  },
  btnEstornarMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnEstornarMiniText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#D90429',
  },
  btnPagarMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#1E5631',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnPagarMiniText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFF',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 8,
    elevation: 1,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#1F2937',
  },
  statusFilterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  statusChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#E5E7EB',
  },
  statusChipAtivo: {
    backgroundColor: '#1E5631',
  },
  statusChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  statusChipTextAtivo: {
    color: '#FFF',
  },
  descontoTagLine: {
    fontSize: 12,
    color: '#B45309',
    fontWeight: '600',
    marginTop: 4,
  },
  btnWhatsRecibo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#25D366',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnWhatsReciboText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 12,
  },
  editItemRowBrinde: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  btnBrindeMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
    marginTop: 6,
  },
  btnBrindeMiniText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#B45309',
  },
  descontoBox: {
    marginTop: 12,
  },
  compactMetaRow: {
    marginTop: 4,
  },
  verDetalhesHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  verDetalhesText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E5631',
  },
  detalheHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  btnVoltar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnVoltarText: {
    color: '#1E5631',
    fontWeight: 'bold',
    fontSize: 13,
  },
  detalheHeaderTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  detalheItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  detalheItemValor: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2937',
  },
  detalheResumoBox: {
    backgroundColor: '#F4F8F5',
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#D1E7D8',
  },
  detalheResumoVal: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2937',
  },
  detalheActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  btnDetalheEditar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#E8F3EE',
    borderWidth: 1,
    borderColor: '#1E5631',
    paddingVertical: 9,
    borderRadius: 8,
  },
  btnDetalheEditarText: {
    color: '#1E5631',
    fontWeight: 'bold',
    fontSize: 13,
  },
  btnDetalheExcluir: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 9,
    borderRadius: 8,
  },
  btnDetalheExcluirText: {
    color: '#D90429',
    fontWeight: 'bold',
    fontSize: 13,
  },
  kpiSub: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
  },
  kpiCardLucro: {
    backgroundColor: '#D1FAE5',
  },
  kpiCardPrejuizo: {
    backgroundColor: '#FEE2E2',
  },
  kpiCardNeutral: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    padding: 12,
    borderRadius: 10,
  },
  kpiCardWarn: {
    flex: 1,
    backgroundColor: '#FEF3C7',
    padding: 12,
    borderRadius: 10,
  },
  formaLucroSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  relPedidoWrap: {
    marginBottom: 4,
  },
  relResumoStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F4F8F5',
    borderWidth: 1,
    borderColor: '#D1E7D8',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: -6,
    marginBottom: 10,
  },
  relStripText: {
    fontSize: 11,
    color: '#4B5563',
  },
  relStripBold: {
    fontWeight: 'bold',
    color: '#1F2937',
  },
});
